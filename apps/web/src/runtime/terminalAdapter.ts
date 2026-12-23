import type { Fault, Symptom } from '@sra/domain/contract'
import { err, ok, type Result } from '@sra/domain/result'
import {
  isDone,
  type GoalPart,
  type Mission,
  type Observed,
  type Seeded,
} from '@sra/engine/terminal'
import { CONFIG_HUNT, DISK_FULL, findMission } from '@sra/engine/terminal/missions'

import {
  createLinuxRuntime,
  type LinuxHost,
  type LinuxRuntime,
} from '../features/terminal/linuxRuntime'
import type { ShellResult, ShellRuntime } from '../features/terminal/shellRuntime'
import {
  createDeterministicClock,
  toSymptomSlug,
  type LabBaseline,
  type LabRuntimeAdapter,
  type LabRuntimeError,
  type LabSessionSnapshot,
  type LabSessionStatus,
  type LabStartContext,
  type LabSymptomReport,
} from './adapter'

export type ShellMissionAdapter = LabRuntimeAdapter & {
  readonly getMission: () => Mission
  readonly getSeeded: () => Seeded | null
  readonly getObserved: () => Observed | null
  readonly getGoalParts: () => readonly GoalPart[]
  readonly exec: (command: string) => Promise<Result<ShellResult, LabRuntimeError>>
  readonly cwd: () => string
}

export type ShellMissionAdapterOptions = {
  readonly missionId?: string
  readonly mission?: Mission
  readonly now?: () => number
}

function resolveShellMission(options: ShellMissionAdapterOptions): Mission {
  if (options.mission) return options.mission
  if (options.missionId) {
    const found = findMission(options.missionId)
    if (found && found.runtime === 'shell') return found
  }
  return CONFIG_HUNT
}

function goalPartsToSymptoms(parts: readonly GoalPart[], symptomId?: string): readonly Symptom[] {
  const mapped: readonly Symptom[] = parts.map((part) => ({
    id: toSymptomSlug(part.id),
    state: part.met ? 'absent' : 'present',
  }))
  if (!symptomId) return mapped
  const slug = toSymptomSlug(symptomId)
  const matching = mapped.filter((item) => item.id === slug)
  return matching.length > 0 ? matching : [{ id: slug, state: 'unknown' }]
}

async function runOperation<T>(
  operation: () => Promise<T>,
  fallbackMessage: string
): Promise<Result<T, LabRuntimeError>> {
  try {
    return ok(await operation())
  } catch (error) {
    return err({
      code: 'operation_failed',
      message: error instanceof Error ? error.message : fallbackMessage,
    })
  }
}

export function createShellMissionAdapter(
  options: ShellMissionAdapterOptions = {}
): ShellMissionAdapter {
  const mission = resolveShellMission(options)
  const readNow = options.now ?? createDeterministicClock()

  let shell: ShellRuntime | null = null
  let seeded: Seeded | null = null
  let observed: Observed | null = null
  let goalParts: readonly GoalPart[] = []
  let status: LabSessionStatus = 'disposed'

  const requireStarted = (): Result<
    { readonly shell: ShellRuntime; readonly seeded: Seeded },
    LabRuntimeError
  > =>
    shell && seeded
      ? ok({ shell, seeded })
      : err({ code: 'not_started', message: 'Linux shell runtime has not been started.' })

  const snapshot = (summaryText: string): LabSessionSnapshot => ({
    runtime: 'linux-shell',
    mode: 'browser',
    status,
    summary: summaryText,
    details: [
      `Mission: ${mission.title}`,
      ...goalParts.map((part) => `${part.met ? 'Done' : 'Pending'}: ${part.text}`),
    ],
  })

  const refreshProbes = async (): Promise<Result<Observed, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    const probed = await runOperation(
      () => active.value.shell.probe(mission.probes(active.value.seeded)),
      'Failed to probe shell mission state.'
    )
    if (probed.kind === 'err') return probed
    observed = probed.value
    goalParts = mission.goal(active.value.seeded, probed.value)
    return probed
  }

  const start = async (
    context: LabStartContext
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    if (mission.runtime !== 'shell') {
      return err({
        code: 'invalid_config',
        message: `Mission ${mission.id} requires ${mission.runtime}, not linux-shell.`,
      })
    }

    shell?.destroy()
    const nextSeeded = mission.seed(context.seed)
    const { createShellRuntime } = await import('../features/terminal/shellRuntime')
    const nextShell = createShellRuntime()
    const booted = await runOperation(
      () => nextShell.start(nextSeeded),
      'Could not start Linux shell runtime.'
    )
    if (booted.kind === 'err') {
      nextShell.destroy()
      return booted
    }

    shell = nextShell
    seeded = nextSeeded
    status = 'ready'
    const probed = await refreshProbes()
    if (probed.kind === 'err') return probed
    return ok(snapshot(`Linux shell ready for ${mission.title}.`))
  }

  const applyBaseline = async (
    baseline: LabBaseline
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    const applied = await runOperation(async () => {
      await active.value.shell.reset()
      if (baseline.parameters?.['setupCommand']) {
        await active.value.shell.exec(baseline.parameters['setupCommand'])
      }
    }, 'Could not apply shell baseline.')
    if (applied.kind === 'err') return applied
    status = 'running'
    const probed = await refreshProbes()
    if (probed.kind === 'err') return probed
    return ok(snapshot(`Baseline applied: ${baseline.description}`))
  }

  const injectFault = async (
    fault: Fault
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    const injected = await runOperation(async () => {
      if (fault.parameters['command']) {
        await active.value.shell.exec(fault.parameters['command'])
      }
    }, 'Could not inject shell fault.')
    if (injected.kind === 'err') return injected
    status = 'fault_injected'
    const probed = await refreshProbes()
    if (probed.kind === 'err') return probed
    return ok(snapshot(`Mission active: ${mission.title} (${fault.kind}).`))
  }

  const checkSymptom = async (
    symptomId?: string
  ): Promise<Result<LabSymptomReport, LabRuntimeError>> => {
    const probed = await refreshProbes()
    if (probed.kind === 'err') return probed
    const symptoms = goalPartsToSymptoms(goalParts, symptomId)
    const solved = isDone(goalParts)
    if (solved && status === 'fault_injected') {
      status = 'running'
    }
    return ok({
      checkedAt: readNow(),
      symptoms,
      summary: solved
        ? `Mission solved: ${mission.title}.`
        : `${symptoms.filter((item) => item.state === 'present').length} shell checks still pending.`,
    })
  }

  const exec = async (command: string): Promise<Result<ShellResult, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    const executed = await runOperation(
      () => active.value.shell.exec(command),
      'Shell command execution failed.'
    )
    if (executed.kind === 'err') return executed
    await refreshProbes()
    return executed
  }

  const reset = async (): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    const resetResult = await runOperation(
      () => active.value.shell.reset(),
      'Could not reset shell runtime.'
    )
    if (resetResult.kind === 'err') return resetResult
    status = 'ready'
    const probed = await refreshProbes()
    if (probed.kind === 'err') return probed
    return ok(snapshot(`Linux shell reset for ${mission.title}.`))
  }

  const dispose = async (): Promise<Result<void, LabRuntimeError>> => {
    shell?.destroy()
    shell = null
    seeded = null
    observed = null
    goalParts = []
    status = 'disposed'
    return ok(undefined)
  }

  return {
    kind: 'linux-shell',
    mode: 'browser',
    capabilities: ['linux-shell'],
    start,
    applyBaseline,
    injectFault,
    checkSymptom,
    reset,
    dispose,
    getMission: () => mission,
    getSeeded: () => seeded,
    getObserved: () => observed,
    getGoalParts: () => goalParts,
    exec,
    cwd: () => shell?.cwd() ?? '/home/user',
  }
}

export type V86LinuxAdapterOptions = {
  readonly host?: LinuxHost
  readonly mission?: Mission
  readonly now?: () => number
}

export function createV86LinuxAdapter(options: V86LinuxAdapterOptions = {}): LabRuntimeAdapter {
  const mission = options.mission ?? DISK_FULL
  const readNow = options.now ?? createDeterministicClock()
  const host = options.host

  let linux: LinuxRuntime | null = null
  let seeded: Seeded | null = null
  let status: LabSessionStatus = 'disposed'

  const unsupported = (): Result<never, LabRuntimeError> =>
    err({
      code: 'unsupported',
      capability: 'v86-linux',
      message:
        'Real-Linux v86 snapshots are not served in the browser; fall back to the Linux shell runtime.',
    })

  const requireLinux = (): Result<
    { readonly linux: LinuxRuntime; readonly seeded: Seeded },
    LabRuntimeError
  > => {
    if (!host) return unsupported()
    return linux && seeded
      ? ok({ linux, seeded })
      : err({ code: 'not_started', message: 'v86 Linux runtime has not been started.' })
  }

  const snapshot = (summaryText: string): LabSessionSnapshot => ({
    runtime: 'v86-linux',
    mode: 'browser',
    status,
    summary: summaryText,
    details: [`Mission: ${mission.title}`],
  })

  const start = async (
    context: LabStartContext
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    if (!host) return unsupported()
    if (mission.runtime !== 'linux') {
      return err({
        code: 'invalid_config',
        message: `Mission ${mission.id} requires ${mission.runtime}, not v86-linux.`,
      })
    }
    linux?.destroy()
    const nextSeeded = mission.seed(context.seed)
    const nextLinux = createLinuxRuntime(host)
    const booted = await runOperation(
      () => nextLinux.start(nextSeeded),
      'Could not boot v86 Linux snapshot.'
    )
    if (booted.kind === 'err') {
      nextLinux.destroy()
      return booted
    }
    linux = nextLinux
    seeded = nextSeeded
    status = 'ready'
    return ok(snapshot(`v86 Linux box ready for ${mission.title}.`))
  }

  const applyBaseline = async (
    baseline: LabBaseline
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireLinux()
    if (active.kind === 'err') return active
    const applied = await runOperation(
      () => active.value.linux.reset(),
      'Could not apply v86 Linux baseline.'
    )
    if (applied.kind === 'err') return applied
    status = 'running'
    return ok(snapshot(`Baseline applied: ${baseline.description}`))
  }

  const injectFault = async (
    fault: Fault
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireLinux()
    if (active.kind === 'err') return active
    const injected = await runOperation(async () => {
      if (fault.parameters['command']) {
        await active.value.linux.run(fault.parameters['command'])
      }
    }, 'Could not inject fault in v86 Linux.')
    if (injected.kind === 'err') return injected
    status = 'fault_injected'
    return ok(snapshot(`Mission active: ${mission.title} (${fault.kind}).`))
  }

  const checkSymptom = async (
    symptomId?: string
  ): Promise<Result<LabSymptomReport, LabRuntimeError>> => {
    const active = requireLinux()
    if (active.kind === 'err') return active
    const probed = await runOperation(
      () => active.value.linux.probe(mission.probes(active.value.seeded)),
      'Failed to probe v86 Linux box.'
    )
    if (probed.kind === 'err') return probed
    const parts = mission.goal(active.value.seeded, probed.value)
    const symptoms = goalPartsToSymptoms(parts, symptomId)
    const solved = isDone(parts)
    return ok({
      checkedAt: readNow(),
      symptoms,
      summary: solved
        ? `Mission solved: ${mission.title}.`
        : `${symptoms.filter((item) => item.state === 'present').length} Linux checks still pending.`,
    })
  }

  const reset = async (): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireLinux()
    if (active.kind === 'err') return active
    const resetResult = await runOperation(
      () => active.value.linux.reset(),
      'Failed to reset v86 Linux box.'
    )
    if (resetResult.kind === 'err') return resetResult
    status = 'ready'
    return ok(snapshot(`v86 Linux box reset for ${mission.title}.`))
  }

  const dispose = async (): Promise<Result<void, LabRuntimeError>> => {
    linux?.destroy()
    linux = null
    seeded = null
    status = 'disposed'
    return ok(undefined)
  }

  return {
    kind: 'v86-linux',
    mode: 'browser',
    capabilities: host ? ['v86-linux'] : [],
    start,
    applyBaseline,
    injectFault,
    checkSymptom,
    reset,
    dispose,
  }
}
