import type { Attempt, ExerciseId } from '@sra/domain/contract'
import { parseExerciseId } from '@sra/domain/ids'
import { err, isOk, ok, type Result } from '@sra/domain/result'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { createMemoryApiClient, type ApiClient, type MemoryExercise } from '../api'
import { axeViolations } from '../test/axe'
import {
  createDeterministicClock,
  detectBrowserCapabilities,
  LabWorkspace,
  useLabRuntime,
  type ExerciseRuntimeProfile,
  type ExternalBrowserK8sProvider,
} from './index'

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected ok fixture')
  return result.value
}

const EXERCISE_ID: ExerciseId = must(parseExerciseId('outage-workspace-1'))

const EXERCISES: readonly MemoryExercise[] = [
  { id: EXERCISE_ID, policy: { pressure: 'practice' }, variants: ['variant-a'] },
]

function Harness({
  profile,
  attempt,
  api,
  paused = false,
  externalK8sProvider,
  capabilities,
}: {
  readonly profile: ExerciseRuntimeProfile
  readonly attempt: Attempt | null
  readonly api: ApiClient
  readonly paused?: boolean
  readonly externalK8sProvider?: ExternalBrowserK8sProvider
  readonly capabilities?: ReturnType<typeof detectBrowserCapabilities>
}) {
  const controller = useLabRuntime({
    exerciseId: EXERCISE_ID,
    profile,
    activeAttempt: attempt,
    api,
    availableCapabilities: capabilities ?? detectBrowserCapabilities({ externalK8sProvider }),
    externalK8sProvider,
    now: createDeterministicClock(10_000, 100),
  })
  return (
    <>
      <LabWorkspace controller={controller} paused={paused} />
      <button
        type="button"
        onClick={() =>
          void controller.reportRunnerSymptoms([{ id: 'cluster-health', state: 'absent' }])
        }
      >
        Simulate runner report
      </button>
    </>
  )
}

describe('LabWorkspace and useLabRuntime', () => {
  it('supports resetting the lab, bringing offline boxes online, reconciling, and checking symptoms', async () => {
    const user = userEvent.setup()
    const api = createMemoryApiClient({
      exercises: EXERCISES,
      now: createDeterministicClock(1_000, 100),
    })
    const attempt = must(await api.startAttempt(EXERCISE_ID))
    const boxOfflineProfile: ExerciseRuntimeProfile = {
      spec: {
        requiredCapabilities: [],
        memoryBudgetMb: 256,
        telemetry: 'simulated',
        fallbackOrder: ['feauxbernetes'],
      },
      baseline: {
        id: 'baseline-box',
        description: 'Both boxes online',
      },
      fault: {
        kind: 'box-offline',
        target: 'box-a',
        parameters: {},
      },
    }

    render(<Harness profile={boxOfflineProfile} attempt={attempt} api={api} />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Bring Box A online' })).toBeVisible()
    })
    expect(screen.getByText('node-offline')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Bring Box A online' }))
    await waitFor(() => {
      expect(screen.getByText(/All simulated cluster symptoms have cleared/)).toBeVisible()
    })

    await user.click(screen.getByRole('button', { name: 'Reconcile cluster' }))
    await user.click(screen.getByRole('button', { name: 'Check symptoms' }))

    await user.click(screen.getByRole('button', { name: 'Reset lab' }))
    await waitFor(() => {
      expect(screen.getByText('node-offline')).toBeVisible()
    })
    expect(await axeViolations()).toEqual([])
  })

  it('plays a follow-the-packet scenario in the lab: a wrong hop, the right hop, the fault named, and a reset', async () => {
    const user = userEvent.setup()
    const api = createMemoryApiClient({
      exercises: EXERCISES,
      now: createDeterministicClock(1_000, 100),
    })
    const attempt = must(await api.startAttempt(EXERCISE_ID))
    const packetProfile: ExerciseRuntimeProfile = {
      spec: {
        requiredCapabilities: [],
        memoryBudgetMb: 256,
        telemetry: 'simulated',
        fallbackOrder: ['netpath'],
      },
      baseline: { id: 'baseline-path', description: 'The request path at its usual error rate' },
      fault: { kind: 'service-refusing', target: 'hop/search', parameters: {} },
      scenarioId: 'search-unavailable',
    }

    const { rerender } = render(<Harness profile={packetProfile} attempt={attempt} api={api} />)

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 3, name: '1. Search is unavailable' })
      ).toBeVisible()
    })
    expect(screen.getByText('Follow the packet (request-path simulator)')).toBeVisible()
    expect(screen.getByText('2 request-path checks are still pending.')).toBeVisible()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('radio', { name: /^database:/ }))
    await user.click(screen.getByRole('button', { name: 'Place it here' }))
    await waitFor(() => {
      expect(screen.getByRole('list', { name: 'Placements so far' })).toBeVisible()
    })
    expect(screen.getByText('2 request-path checks are still pending.')).toBeVisible()

    await user.click(screen.getByRole('radio', { name: /^search:/ }))
    await user.click(screen.getByRole('button', { name: 'Place it here' }))
    await waitFor(() => {
      expect(screen.getByText('1 request-path check is still pending.')).toBeVisible()
    })

    rerender(<Harness profile={packetProfile} attempt={attempt} api={api} paused />)
    expect(screen.getByRole('button', { name: 'That is what failed' })).toBeDisabled()
    rerender(<Harness profile={packetProfile} attempt={attempt} api={api} />)

    await user.click(screen.getByRole('radio', { name: 'It is refusing connections' }))
    await user.click(screen.getByRole('button', { name: 'That is what failed' }))
    await waitFor(() => {
      expect(
        screen.getAllByText('Failure placed and named: Search is unavailable.').length
      ).toBeGreaterThan(0)
    })
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Reset lab' }))
    await waitFor(() => {
      expect(screen.getByText('2 request-path checks are still pending.')).toBeVisible()
    })
    expect(screen.getByRole('button', { name: 'Place it here' })).toBeVisible()
  })

  it('tells the learner when a cluster exercise needs the unavailable lab runner and shows no lab commands', async () => {
    const api = createMemoryApiClient({
      exercises: EXERCISES,
      now: createDeterministicClock(2_000, 100),
    })
    const attempt = must(await api.startAttempt(EXERCISE_ID))
    const clusterProfile: ExerciseRuntimeProfile = {
      spec: {
        requiredCapabilities: [],
        memoryBudgetMb: 4096,
        telemetry: 'live',
        fallbackOrder: ['cluster-runner'],
      },
      baseline: { id: 'b', description: 'Cluster baseline' },
      fault: { kind: 'retry-storm', target: 'orders', parameters: {} },
    }

    render(<Harness profile={clusterProfile} attempt={attempt} api={api} />)

    expect(
      screen.getByRole('heading', { level: 3, name: 'Cluster lab runner unavailable' })
    ).toBeVisible()
    expect(screen.getByText('Not available yet')).toBeVisible()
    expect(screen.getByText(/needs the lab runner on your own Kubernetes cluster/i)).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: 'Cluster runner handoff' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/lab start --exercise/)).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('supports cluster runner token rotation, symptom report updates via ApiClient, and paused lockouts', async () => {
    const user = userEvent.setup()
    const api = createMemoryApiClient({
      exercises: EXERCISES,
      now: createDeterministicClock(2_000, 100),
    })
    const attempt = must(await api.startAttempt(EXERCISE_ID))
    const clusterProfile: ExerciseRuntimeProfile = {
      spec: {
        requiredCapabilities: [],
        memoryBudgetMb: 4096,
        telemetry: 'live',
        fallbackOrder: ['cluster-runner'],
      },
      baseline: { id: 'b', description: 'Cluster baseline' },
      fault: { kind: 'retry-storm', target: 'orders', parameters: {} },
    }
    const runnerCapabilities = detectBrowserCapabilities({ includeClusterRunner: true })

    const { rerender } = render(
      <Harness
        profile={clusterProfile}
        attempt={attempt}
        api={api}
        capabilities={runnerCapabilities}
      />
    )

    await waitFor(() => {
      expect(screen.getAllByText(/runner-token-1/)).toHaveLength(3)
    })

    await user.click(screen.getByRole('button', { name: 'Rotate token' }))
    await waitFor(() => {
      expect(screen.getAllByText(/runner-token-2/)).toHaveLength(3)
    })

    await user.click(screen.getByRole('button', { name: 'Simulate runner report' }))
    await waitFor(() => {
      expect(screen.getByText('cluster-health')).toBeVisible()
      expect(screen.getByText('Cleared')).toBeVisible()
    })

    rerender(
      <Harness
        profile={clusterProfile}
        attempt={attempt}
        api={api}
        capabilities={runnerCapabilities}
        paused
      />
    )
    expect(screen.getByRole('button', { name: 'Reset lab' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Rotate token' })).toBeDisabled()
    expect(await axeViolations()).toEqual([])
  })

  it('displays an adapter error when starting the runtime fails', async () => {
    const baseApi = createMemoryApiClient({
      exercises: EXERCISES,
      now: createDeterministicClock(3_000, 100),
    })
    const attempt = must(await baseApi.startAttempt(EXERCISE_ID))
    const failingApi: ApiClient = {
      ...baseApi,
      issueRunnerToken: async () => err({ code: 'server_error', message: 'Runner broker offline' }),
    }
    const clusterProfile: ExerciseRuntimeProfile = {
      spec: {
        requiredCapabilities: [],
        memoryBudgetMb: 4096,
        telemetry: 'live',
        fallbackOrder: ['cluster-runner'],
      },
      baseline: { id: 'b', description: 'Cluster baseline' },
      fault: { kind: 'retry-storm', target: 'orders', parameters: {} },
    }

    render(
      <Harness
        profile={clusterProfile}
        attempt={attempt}
        api={failingApi}
        capabilities={detectBrowserCapabilities({ includeClusterRunner: true })}
      />
    )

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Runner broker offline')
    expect(await axeViolations()).toEqual([])
  })

  it('surfaces external browser-k8s provider session failures cleanly', async () => {
    const api = createMemoryApiClient({
      exercises: EXERCISES,
      now: createDeterministicClock(4_000, 100),
    })
    const attempt = must(await api.startAttempt(EXERCISE_ID))
    const failingProvider: ExternalBrowserK8sProvider = {
      id: 'k8s.now',
      displayName: 'k8s.now',
      isSupported: () => true,
      unsupportedReason: () => '',
      createSession: async () =>
        ok({
          applyBaseline: async () =>
            err({ code: 'operation_failed', message: 'Baseline manifest rejected' }),
          injectFault: async () => ok([]),
          checkSymptom: async () => ok([]),
          reset: async () => ok([]),
          dispose: async () => ok(undefined),
        }),
    }
    const k8sProfile: ExerciseRuntimeProfile = {
      spec: {
        requiredCapabilities: [],
        memoryBudgetMb: 512,
        telemetry: 'simulated',
        fallbackOrder: ['browser-k8s'],
      },
      baseline: { id: 'b', description: 'Manifests' },
      fault: { kind: 'bad-probe', target: 'pod/web', parameters: {} },
    }

    render(
      <Harness
        profile={k8sProfile}
        attempt={attempt}
        api={api}
        externalK8sProvider={failingProvider}
      />
    )

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Baseline manifest rejected')
    expect(await axeViolations()).toEqual([])
  })
})
