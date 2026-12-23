import type { AttemptId, ExerciseId, Fault, Seed } from '@sra/domain/contract'
import { parseAttemptId, parseExerciseId } from '@sra/domain/ids'
import { seedFromKey } from '@sra/domain/random'
import { err, isOk, ok, type Result } from '@sra/domain/result'
import { DISK_FULL } from '@sra/engine/terminal/missions'
import { describe, expect, it, vi } from 'vitest'

import type { ExerciseEntry } from '../academy/exerciseModel'
import { createMemoryApiClient, type MemoryExercise } from '../api'
import type { LinuxBox, LinuxHost } from '../features/terminal/linuxRuntime'
import {
  createClusterRunnerAdapter,
  createDeterministicClock,
  createExternalBrowserK8sAdapter,
  createFeauxbernetesAdapter,
  createLabRuntimeAdapter,
  createShellMissionAdapter,
  createUnsupportedBrowserK8sProvider,
  createV86LinuxAdapter,
  detectBrowserCapabilities,
  formatFallbackNotice,
  formatRuntimeError,
  formatRuntimeLabel,
  formatSelectionError,
  resolveExerciseRuntimeProfile,
  toSymptomSlug,
  type ExternalBrowserK8sProvider,
  type LabStartContext,
} from './index'

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected ok result in test fixture')
  return result.value
}

const EXERCISE_ID: ExerciseId = must(parseExerciseId('outage-1-1'))
const ATTEMPT_ID: AttemptId = must(parseAttemptId('attempt-1'))
const SEED: Seed = seedFromKey('test-seed')

function makeContext(overrides: Partial<LabStartContext> = {}): LabStartContext {
  return {
    exerciseId: EXERCISE_ID,
    attemptId: ATTEMPT_ID,
    variant: 'variant-a',
    seed: SEED,
    spec: {
      requiredCapabilities: [],
      memoryBudgetMb: 256,
      telemetry: 'simulated',
      fallbackOrder: ['feauxbernetes'],
    },
    ...overrides,
  }
}

describe('adapter formatting and helpers', () => {
  it('formats labels, errors, fallback notices, selection errors, slugs, and deterministic clocks', () => {
    expect(formatRuntimeLabel('feauxbernetes')).toBe('Feauxbernetes browser simulator')
    expect(formatRuntimeLabel('cluster-runner')).toBe('Cluster lab runner')
    expect(formatRuntimeError({ code: 'not_started', message: 'Not started' })).toBe('Not started')
    expect(
      formatRuntimeError({
        code: 'api_error',
        error: { code: 'network', message: 'Offline' },
      })
    ).toBe('Offline')

    expect(
      formatFallbackNotice({
        runtime: 'feauxbernetes',
        mode: 'browser',
        memoryBudgetMb: 256,
        telemetry: 'simulated',
        usedFallback: false,
        skipped: [],
      })
    ).toBeNull()

    expect(
      formatFallbackNotice({
        runtime: 'cluster-runner',
        mode: 'cluster',
        memoryBudgetMb: 4096,
        telemetry: 'live',
        usedFallback: true,
        skipped: [
          {
            runtime: 'browser-k8s',
            mode: 'browser',
            missingCapabilities: ['browser-k8s'],
            telemetryUnsupported: true,
          },
          {
            runtime: 'feauxbernetes',
            mode: 'browser',
            missingCapabilities: [],
            telemetryUnsupported: true,
          },
        ],
      })
    ).toContain('Browser Kubernetes does not support live telemetry and is missing browser-k8s')

    expect(formatSelectionError({ kind: 'no_runtime_candidates' })).toMatch(
      /does not declare any compatible/
    )
    expect(
      formatSelectionError({
        kind: 'no_compatible_runtime',
        attempts: [
          {
            runtime: 'browser-k8s',
            mode: 'browser',
            missingCapabilities: ['browser-k8s'],
            telemetryUnsupported: false,
          },
        ],
      })
    ).toContain('Browser Kubernetes is not available in this browser')

    expect(toSymptomSlug('Web_Health Check!')).toBe('web-health-check')
    expect(toSymptomSlug('---')).toBe('symptom')

    const clock = createDeterministicClock(100, 50)
    expect(clock()).toBe(100)
    expect(clock()).toBe(150)
  })
})

describe('createFeauxbernetesAdapter', () => {
  it('runs the full lifecycle: start, applyBaseline, injectFault, checkSymptom, remediate, reset, dispose', async () => {
    const adapter = createFeauxbernetesAdapter({ now: createDeterministicClock(1_000, 100) })

    expect((await adapter.checkSymptom()).kind).toBe('err')
    expect((await adapter.reset()).kind).toBe('err')

    const started = must(await adapter.start(makeContext()))
    expect(started.runtime).toBe('feauxbernetes')
    expect(started.status).toBe('ready')
    expect(adapter.getClusterState()).not.toBeNull()

    const badBaseline = await adapter.applyBaseline({
      id: 'bad',
      description: 'invalid copies',
      parameters: { app: 'web', version: '1.2.0', copies: '-1' },
    })
    expect(badBaseline.kind).toBe('err')

    const baselineApplied = must(
      await adapter.applyBaseline({
        id: 'baseline-web',
        description: 'web healthy',
        parameters: { app: 'web', version: '1.2.0', copies: '2' },
      })
    )
    expect(baselineApplied.status).toBe('running')

    const fault: Fault = {
      kind: 'bad-config-rollout',
      target: 'deployment/web',
      parameters: { version: '1.2.1-broken' },
    }
    const faulted = must(await adapter.injectFault(fault))
    expect(faulted.status).toBe('fault_injected')
    expect(adapter.getActiveFault()).toEqual(fault)

    const presentReport = must(await adapter.checkSymptom())
    expect(presentReport.symptoms).toContainEqual({ id: 'web-health', state: 'present' })
    expect(must(await adapter.checkSymptom('web-health')).symptoms).toEqual([
      { id: 'web-health', state: 'present' },
    ])
    expect(must(await adapter.checkSymptom('nonexistent')).symptoms).toEqual([
      { id: 'nonexistent', state: 'unknown' },
    ])

    const invalidRollback = await adapter.applyRemediation({ type: 'rollback', app: 'unknown' })
    expect(invalidRollback.kind).toBe('err')

    must(await adapter.applyRemediation({ type: 'rollback', app: 'web' }))
    const clearedReport = must(await adapter.checkSymptom())
    expect(clearedReport.symptoms.every((item) => item.state === 'absent')).toBe(true)

    must(await adapter.injectFault({ kind: 'box-offline', target: 'box-a', parameters: {} }))
    expect(must(await adapter.checkSymptom()).symptoms).toContainEqual({
      id: 'node-offline',
      state: 'present',
    })
    must(await adapter.applyRemediation({ type: 'restore_box', boxId: 'box-a' }))
    expect(must(await adapter.checkSymptom()).symptoms.every((s) => s.state === 'absent')).toBe(
      true
    )

    must(await adapter.injectFault({ kind: 'unplug-copy', target: 'web', parameters: {} }))
    must(await adapter.applyRemediation({ type: 'reconcile' }))

    must(await adapter.injectFault({ kind: 'pending-pods', target: 'search', parameters: {} }))
    expect(must(await adapter.checkSymptom()).symptoms).toContainEqual({
      id: 'search-health',
      state: 'present',
    })
    must(
      await adapter.applyRemediation({
        type: 'set_wish',
        app: 'search',
        version: '1.0.0',
        copies: 1,
      })
    )
    expect(adapter.getRecentEvents().length).toBeGreaterThan(0)

    const reset = must(await adapter.reset())
    expect(reset.status).toBe('ready')
    expect(adapter.getActiveFault()).toBeNull()

    must(await adapter.dispose())
    expect(adapter.getClusterState()).toBeNull()
    expect((await adapter.applyBaseline({ id: 'x', description: 'y' })).kind).toBe('err')
  })
})

describe('createShellMissionAdapter and createV86LinuxAdapter', () => {
  it('runs a real just-bash Week 5 shell mission, probes symptoms, executes commands, and resets cleanly', async () => {
    const adapter = createShellMissionAdapter({
      missionId: 'config-hunt',
      now: createDeterministicClock(2_000, 100),
    })

    expect((await adapter.exec('pwd')).kind).toBe('err')
    expect((await adapter.reset()).kind).toBe('err')

    const started = must(await adapter.start(makeContext()))
    expect(started.runtime).toBe('linux-shell')
    expect(adapter.getMission().id).toBe('config-hunt')
    expect(adapter.cwd()).toBe('/home/user')

    must(
      await adapter.applyBaseline({
        id: 'baseline-shell',
        description: 'Seeded Inkwell config host',
      })
    )
    must(
      await adapter.injectFault({
        kind: 'missing-handoff-config',
        target: '/home/user/handoff/billing.conf',
        parameters: {},
      })
    )

    const before = must(await adapter.checkSymptom())
    expect(before.symptoms).toEqual([
      { id: 'copied', state: 'present' },
      { id: 'live', state: 'present' },
    ])

    const serviceOut = must(await adapter.exec('cat /etc/inkwell/services/billing'))
    expect(serviceOut.exitCode).toBe(0)
    const configPath = /config = (\S+)/.exec(serviceOut.stdout)?.[1]
    expect(configPath).toBeTruthy()

    must(await adapter.exec(`mkdir -p ~/handoff && cp ${configPath} ~/handoff/billing.conf`))
    const after = must(await adapter.checkSymptom())
    expect(after.symptoms).toEqual([
      { id: 'copied', state: 'absent' },
      { id: 'live', state: 'absent' },
    ])
    expect(must(await adapter.checkSymptom('live')).symptoms).toEqual([
      { id: 'live', state: 'absent' },
    ])
    expect(must(await adapter.checkSymptom('missing-check')).symptoms).toEqual([
      { id: 'missing-check', state: 'unknown' },
    ])

    must(await adapter.reset())
    const afterReset = must(await adapter.checkSymptom())
    expect(afterReset.symptoms).toEqual([
      { id: 'copied', state: 'present' },
      { id: 'live', state: 'present' },
    ])

    must(await adapter.dispose())
    expect(adapter.getSeeded()).toBeNull()
  })

  it('rejects a non-shell mission in createShellMissionAdapter', async () => {
    const adapter = createShellMissionAdapter({ mission: DISK_FULL })
    const started = await adapter.start(makeContext())
    expect(started.kind).toBe('err')
  })

  it('reports v86-linux as unsupported when no LinuxHost is provided and adapts a provided host', async () => {
    const unsupported = createV86LinuxAdapter()
    expect(unsupported.capabilities).toEqual([])
    const startResult = await unsupported.start(makeContext())
    expect(startResult).toMatchObject({
      kind: 'err',
      error: { code: 'unsupported', capability: 'v86-linux' },
    })

    let agentListener: ((byte: number) => void) | undefined
    const emit = (text: string) => {
      for (const byte of new TextEncoder().encode(text)) {
        agentListener?.(byte)
      }
    }
    const fakeBox: LinuxBox = {
      onOutput: (port, listener) => {
        if (port === 1) agentListener = listener
      },
      send: (port, bytes) => {
        if (port !== 1) return
        const line = new TextDecoder().decode(bytes).trim()
        const [id = 'r1', verb = 'run'] = line.split(' ')
        if (verb === 'disk') {
          emit(`${id} BEGIN\n4096 1000 100 100\n${id} END 0\n`)
        } else {
          emit(`${id} BEGIN\n${id} END 0\n`)
        }
      },
      restore: async () => {},
      destroy: async () => {},
    }
    const fakeHost: LinuxHost = {
      snapshot: async () => new ArrayBuffer(8),
      boot: async () => fakeBox,
    }

    const supported = createV86LinuxAdapter({ host: fakeHost, mission: DISK_FULL })
    expect(supported.capabilities).toEqual(['v86-linux'])
    must(await supported.start(makeContext()))
    must(await supported.applyBaseline({ id: 'b', description: 'baseline' }))
    must(await supported.injectFault({ kind: 'disk-full', target: '/var/log', parameters: {} }))
    const report = must(await supported.checkSymptom())
    expect(report.symptoms.length).toBeGreaterThan(0)
    must(await supported.reset())
    must(await supported.dispose())
  })
})

describe('createClusterRunnerAdapter', () => {
  const clusterExerciseId = must(parseExerciseId('outage-cluster-1'))
  const exercises: readonly MemoryExercise[] = [
    {
      id: clusterExerciseId,
      policy: { pressure: 'module_final' },
      variants: ['variant-a', 'variant-b'],
    },
  ]

  it('issues a short-lived token, builds copyable CLI commands, reports symptoms via ApiClient, and rotates on reset', async () => {
    const api = createMemoryApiClient({
      exercises,
      now: createDeterministicClock(5_000, 100),
    })
    const attempt = must(await api.startAttempt(clusterExerciseId))
    const adapter = createClusterRunnerAdapter(api, { now: createDeterministicClock(6_000, 100) })

    expect((await adapter.checkSymptom()).kind).toBe('err')
    expect((await adapter.rotateToken()).kind).toBe('err')

    const started = must(
      await adapter.start(makeContext({ exerciseId: clusterExerciseId, attemptId: attempt.id }))
    )
    expect(started.runtime).toBe('cluster-runner')
    const state = adapter.getRunnerState()
    expect(state.token?.attemptId).toBe(attempt.id)
    expect(state.commands?.start).toContain('lab start')
    expect(state.commands?.verify).toContain('lab verify')
    expect(state.commands?.reset).toContain('lab reset')
    expect(state.commands?.start).not.toMatch(/kubeconfig|aws|gcp|secret/i)

    must(await adapter.applyBaseline({ id: 'b', description: 'cluster baseline' }))
    must(await adapter.injectFault({ kind: 'retry-storm', target: 'checkout', parameters: {} }))

    const pending = must(await adapter.checkSymptom())
    expect(pending.symptoms).toEqual([{ id: 'runner-report', state: 'unknown' }])

    const reported = must(
      await adapter.submitRunnerReport([
        { id: 'checkout-errors', state: 'present' },
        { id: 'orders-latency', state: 'absent' },
      ])
    )
    expect(reported.summary).toContain('1 active symptom')

    const checked = must(await adapter.checkSymptom())
    expect(checked.symptoms).toEqual([
      { id: 'checkout-errors', state: 'present' },
      { id: 'orders-latency', state: 'absent' },
    ])
    expect(must(await adapter.checkSymptom('checkout-errors')).symptoms).toEqual([
      { id: 'checkout-errors', state: 'present' },
    ])

    const firstToken = state.token?.token
    const rotated = must(await adapter.rotateToken())
    expect(rotated.token).not.toBe(firstToken)

    must(await adapter.reset())
    expect(adapter.getRunnerState().token?.token).not.toBe(rotated.token)
    expect(adapter.getRunnerState().lastReport).toBeNull()

    must(await adapter.dispose())
    expect(adapter.getRunnerState().token).toBeNull()
  })

  it('surfaces API failures as Result errors without throwing', async () => {
    const api = {
      ...createMemoryApiClient({ exercises }),
      issueRunnerToken: async () => err({ code: 'server_error' as const, message: 'Token down' }),
    }
    const adapter = createClusterRunnerAdapter(api)
    const result = await adapter.start(makeContext({ exerciseId: clusterExerciseId }))
    expect(result).toEqual({
      kind: 'err',
      error: { code: 'api_error', error: { code: 'server_error', message: 'Token down' } },
    })
  })
})

describe('createExternalBrowserK8sAdapter and registry', () => {
  it('returns clean unsupported fallback errors when no supported provider is available', async () => {
    const defaultAdapter = createExternalBrowserK8sAdapter()
    expect(defaultAdapter.capabilities).toEqual([])
    expect(defaultAdapter.unsupportedMessage).toMatch(/k8s\.now|webernetes/)
    expect(await defaultAdapter.start(makeContext())).toMatchObject({
      kind: 'err',
      error: { code: 'unsupported', capability: 'browser-k8s' },
    })

    const unsupportedProvider = createUnsupportedBrowserK8sProvider('k8s.now', 'k8s.now')
    const namedAdapter = createExternalBrowserK8sAdapter({ provider: unsupportedProvider })
    expect(namedAdapter.providerName).toBe('k8s.now')
    expect(await namedAdapter.applyBaseline({ id: 'b', description: 'base' })).toMatchObject({
      kind: 'err',
      error: { code: 'unsupported' },
    })
    expect(detectBrowserCapabilities({ externalK8sProvider: unsupportedProvider })).not.toContain(
      'browser-k8s'
    )
  })

  it('delegates cleanly to a supported external browser-k8s provider', async () => {
    const disposeSpy = vi.fn(async () => ok(undefined))
    const provider: ExternalBrowserK8sProvider = {
      id: 'webernetes',
      displayName: 'webernetes',
      isSupported: () => true,
      unsupportedReason: () => '',
      createSession: async () =>
        ok({
          applyBaseline: async () => ok(['baseline applied']),
          injectFault: async () => ok(['fault active']),
          checkSymptom: async () => ok([{ id: 'pod-ready', state: 'present' }]),
          reset: async () => ok(['reset complete']),
          dispose: disposeSpy,
        }),
    }

    expect(detectBrowserCapabilities({ externalK8sProvider: provider })).toContain('browser-k8s')

    const adapter = createExternalBrowserK8sAdapter({ provider })
    expect((await adapter.checkSymptom()).kind).toBe('err')
    must(await adapter.start(makeContext()))
    must(await adapter.applyBaseline({ id: 'b', description: 'base' }))
    must(await adapter.injectFault({ kind: 'bad-probe', target: 'pod/web', parameters: {} }))
    const report = must(await adapter.checkSymptom())
    expect(report.symptoms).toEqual([{ id: 'pod-ready', state: 'present' }])
    must(await adapter.reset())
    must(await adapter.dispose())
    expect(disposeSpy).toHaveBeenCalledOnce()
  })

  it('resolves exercise profiles and creates adapters for every RuntimeKind', () => {
    const api = createMemoryApiClient()
    const entry = {
      exercise: {
        pressure: 'module_final',
        id: must(parseExerciseId('outage-1-2')),
        title: 'Module 1.2 outage',
        summary: 'Disk issue',
      },
      act: { id: 'act-1', number: 1, title: 'Foundations', modules: [], final: {} },
      module: null,
      lecture: null,
      runsIn: 'browser',
    } as unknown as ExerciseEntry

    const linuxProfile = resolveExerciseRuntimeProfile(entry)
    expect(linuxProfile.spec.fallbackOrder).toEqual(['v86-linux', 'linux-shell'])
    expect(linuxProfile.terminalMissionId).toBe('config-hunt')

    expect(createLabRuntimeAdapter('feauxbernetes', { api, profile: linuxProfile }).kind).toBe(
      'feauxbernetes'
    )
    expect(createLabRuntimeAdapter('linux-shell', { api, profile: linuxProfile }).kind).toBe(
      'linux-shell'
    )
    expect(createLabRuntimeAdapter('v86-linux', { api, profile: linuxProfile }).kind).toBe(
      'v86-linux'
    )
    expect(createLabRuntimeAdapter('browser-k8s', { api, profile: linuxProfile }).kind).toBe(
      'browser-k8s'
    )
    expect(createLabRuntimeAdapter('cluster-runner', { api, profile: linuxProfile }).kind).toBe(
      'cluster-runner'
    )
  })
})
