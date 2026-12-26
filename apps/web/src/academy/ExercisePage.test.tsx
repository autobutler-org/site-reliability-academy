import type { Course, RunsIn } from '@sra/domain/course'
import {
  parseActId,
  parseAlertId,
  parseAttemptId,
  parseExerciseId,
  parseLectureId,
  parseModuleId,
  type ExerciseId,
} from '@sra/domain/ids'
import { err, isOk, ok, type Result } from '@sra/domain/result'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiProvider, createMemoryApiClient, type ApiClient, type MemoryExercise } from '../api'
import type { ExerciseRuntimeProfile, ExternalBrowserK8sProvider } from '../runtime'
import { AppStateProvider, type AppState, type StorageLike } from '../state'
import { axeViolations } from '../test/axe'
import { ExercisePage, type ExercisePageProps } from './ExercisePage'

vi.hoisted(() => {
  // jsdom swaps in its own Uint8Array, which fails just-bash's instanceof checks; restore Node's
  globalThis.Uint8Array = new TextEncoder().encode('').constructor as Uint8ArrayConstructor
})

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected ok test fixture')
  return result.value
}

const PRACTICE_ID = must(parseExerciseId('practice-1-1'))
const BROWSER_OUTAGE_ID = must(parseExerciseId('outage-browser-1'))
const CLUSTER_OUTAGE_ID = must(parseExerciseId('outage-cluster-1'))
const BOTH_OUTAGE_ID = must(parseExerciseId('outage-both-1'))
const ACT_FINAL_ID = must(parseExerciseId('final-custom-1'))

const TEST_COURSE: Course = {
  acts: [
    {
      id: must(parseActId('act-custom-1')),
      number: 1,
      title: 'Custom Foundations',
      modules: [
        {
          id: must(parseModuleId('module-custom-1')),
          number: 1,
          title: 'Browser Basics',
          runsIn: 'browser',
          lectures: [
            {
              id: must(parseLectureId('lecture-custom-1')),
              title: 'Pods and probes',
              exercise: {
                pressure: 'practice',
                id: PRACTICE_ID,
                title: 'Probe inspection practice',
              },
            },
          ],
          outage: {
            pressure: 'module_final',
            id: BROWSER_OUTAGE_ID,
            title: 'Browser outage',
            summary: 'A pod fails its readiness probe',
          },
        },
        {
          id: must(parseModuleId('module-custom-2')),
          number: 2,
          title: 'Hybrid Triage',
          runsIn: 'both',
          lectures: [],
          outage: {
            pressure: 'module_final',
            id: BOTH_OUTAGE_ID,
            title: 'Hybrid outage',
            summary: 'DNS fails between browser and cluster',
          },
        },
        {
          id: must(parseModuleId('module-custom-3')),
          number: 3,
          title: 'Cluster Operations',
          runsIn: 'cluster',
          lectures: [],
          outage: {
            pressure: 'module_final',
            id: CLUSTER_OUTAGE_ID,
            title: 'Cluster outage',
            summary: 'A deployment stalls in the cluster',
          },
        },
      ],
      final: {
        pressure: 'act_final',
        id: ACT_FINAL_ID,
        title: 'Custom Act I final',
      },
    },
  ],
}

const TEST_EXERCISES: readonly MemoryExercise[] = [
  { id: PRACTICE_ID, policy: { pressure: 'practice' }, variants: ['variant-a', 'variant-b'] },
  {
    id: BROWSER_OUTAGE_ID,
    policy: { pressure: 'module_final' },
    variants: ['variant-a', 'variant-b', 'variant-c'],
  },
  {
    id: BOTH_OUTAGE_ID,
    policy: { pressure: 'module_final' },
    variants: ['variant-a', 'variant-b'],
  },
  {
    id: CLUSTER_OUTAGE_ID,
    policy: { pressure: 'module_final' },
    variants: ['variant-a', 'variant-b'],
  },
  {
    id: ACT_FINAL_ID,
    policy: { pressure: 'act_final', restartLimit: 2 },
    variants: ['variant-a', 'variant-b', 'variant-c'],
  },
]

type RenderOptions = {
  readonly exerciseId: string
  readonly api?: ApiClient
  readonly signInUrl?: string
  readonly outline?: ExercisePageProps['outline']
  readonly now?: () => number
  readonly initialState?: AppState
  readonly storage?: StorageLike
  readonly runtimeCapabilities?: ExercisePageProps['runtimeCapabilities']
  readonly runtimeProfileFor?: ExercisePageProps['runtimeProfileFor']
  readonly hintsFor?: ExercisePageProps['hintsFor']
  readonly sloFor?: ExercisePageProps['sloFor']
  readonly externalK8sProvider?: ExercisePageProps['externalK8sProvider']
}

function renderExercise({
  exerciseId,
  api = createMemoryApiClient({ exercises: TEST_EXERCISES }),
  signInUrl,
  outline = ok(TEST_COURSE),
  now,
  initialState,
  storage,
  runtimeCapabilities,
  runtimeProfileFor,
  hintsFor,
  sloFor,
  externalK8sProvider,
}: RenderOptions) {
  return render(
    <ApiProvider client={api} signInUrl={signInUrl}>
      <AppStateProvider initialState={initialState} storage={storage}>
        <MemoryRouter initialEntries={[`/exercise/${exerciseId}`]}>
          <Routes>
            <Route
              path="/exercise/:exerciseId"
              element={
                <ExercisePage
                  outline={outline}
                  now={now}
                  runtimeCapabilities={runtimeCapabilities}
                  runtimeProfileFor={runtimeProfileFor}
                  hintsFor={hintsFor}
                  sloFor={sloFor}
                  externalK8sProvider={externalK8sProvider}
                />
              }
            />
            <Route path="/acts" element={<h1>Course map destination</h1>} />
          </Routes>
        </MemoryRouter>
      </AppStateProvider>
    </ApiProvider>
  )
}

function readDefinition(term: string): string {
  const dt = screen.getByText(term, { selector: 'dt' })
  const dd = dt.nextElementSibling
  if (!dd) throw new Error(`Expected <dd> next to <dt>${term}</dt>`)
  return dd.textContent ?? ''
}

afterEach(() => {
  vi.useRealTimers()
})

describe('ExercisePage', () => {
  it.each<[ExerciseId, RunsIn, string]>([
    [BROWSER_OUTAGE_ID, 'browser', 'Browser — Runs in your browser with no cluster setup.'],
    [CLUSTER_OUTAGE_ID, 'cluster', 'Cluster — Runs on your cluster.'],
    [BOTH_OUTAGE_ID, 'both', 'Browser and cluster — Runs in your browser and on your cluster.'],
  ])('clearly displays where %s runs (%s)', async (id, _runsIn, expectedText) => {
    renderExercise({ exerciseId: id })

    expect(readDefinition('Runs in')).toBe(expectedText)
    expect(await axeViolations()).toEqual([])
  })

  it('runs a practice exercise with no clock, pause and resume, restart dialog preserving notes, and submit', async () => {
    const user = userEvent.setup()
    let currentTime = 1_700_000_000_000
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => currentTime,
    })

    renderExercise({ exerciseId: PRACTICE_ID, api, now: () => currentTime })

    expect(
      screen.getByRole('heading', { level: 1, name: 'Probe inspection practice' })
    ).toBeInTheDocument()
    expect(readDefinition('Pressure')).toMatch(/^Practice/)
    expect(readDefinition('Status')).toBe('Not started')
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /without a clock/i })).not.toBeInTheDocument()

    const notes = screen.getByRole('textbox', { name: 'Investigation notes' })
    await user.type(notes, 'Checked readiness probe path')

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    const firstAttemptId = readDefinition('Attempt ID')

    currentTime += 5_000
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    expect(readDefinition('Status')).toBe('Paused')
    expect(screen.getByText(/Practice is paused/)).toBeInTheDocument()

    currentTime += 10_000
    await user.click(screen.getByRole('button', { name: 'Resume' }))
    expect(readDefinition('Status')).toBe('Running')

    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    const dialog = screen.getByRole('dialog', { name: 'Restart this exercise?' })
    expect(within(dialog).getByText(/What will be reset/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/What will not be reset/i)).toBeInTheDocument()
    expect(
      within(dialog).getByText(/notes are kept and will not be destroyed/i)
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(readDefinition('Attempt ID')).toBe(firstAttemptId)

    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm restart' })
    )
    await waitFor(() => {
      expect(readDefinition('Attempt ID')).not.toBe(firstAttemptId)
    })
    expect(notes).toHaveValue('Checked readiness probe path')

    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Passed')
    })
    expect(screen.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('status')).getByText('Checked readiness probe path')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start new attempt' })).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('shows a ticking clock on a module final, supports untimed opt-in for the same grade, and preserves notes on restart', async () => {
    vi.useFakeTimers({
      now: new Date('2026-12-21T12:00:00.000Z'),
      shouldAdvanceTime: true,
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => Date.now(),
    })

    renderExercise({ exerciseId: BROWSER_OUTAGE_ID, api })

    expect(screen.getByRole('heading', { level: 1, name: 'Browser outage' })).toBeInTheDocument()
    expect(screen.getByText('A pod fails its readiness probe')).toBeInTheDocument()
    expect(screen.getByRole('timer', { name: 'Elapsed time' })).toHaveTextContent('00:00')

    const notes = screen.getByRole('textbox', { name: 'Investigation notes' })
    await user.type(notes, 'Readiness probe hits wrong port 8081')

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument()

    const firstVariant = readDefinition('Variant')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    expect(screen.getByRole('timer', { name: 'Elapsed time' })).toHaveTextContent('00:05')

    const untimedCheckbox = screen.getByRole('checkbox', {
      name: 'Take this final without a clock',
    })
    await user.click(untimedCheckbox)
    expect(untimedCheckbox).toBeChecked()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(
      screen.getByText(/Untimed mode is on\. No clock is shown, for the same grade\./)
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    const dialog = screen.getByRole('dialog', { name: 'Restart this exercise?' })
    expect(within(dialog).getByText(/new variant is assigned/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/Untimed mode stays active/i)).toBeInTheDocument()
    expect(
      within(dialog).getByText(/notes are kept and will not be destroyed/i)
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm restart' }))

    await waitFor(() => {
      expect(readDefinition('Variant')).not.toBe(firstVariant)
    })
    expect(notes).toHaveValue('Readiness probe hits wrong port 8081')
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Attempt history' })).toBeInTheDocument()

    await user.click(untimedCheckbox)
    expect(screen.getByRole('timer', { name: 'Elapsed time' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Passed')
    })
    expect(screen.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeInTheDocument()
  })

  it('enforces restart limits on an act final and supports failed grading and starting a new attempt', async () => {
    const user = userEvent.setup()
    let clock = 1_700_000_000_000
    let submissions = 0
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => {
        clock += 1_000
        return clock
      },
      gradeAttempt: () => {
        submissions += 1
        return submissions === 1 ? 'failed' : 'passed'
      },
    })

    renderExercise({ exerciseId: ACT_FINAL_ID, api, now: () => clock })

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Restarts')).toBe('0 of 2 used')
    })

    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    expect(screen.getByText(/uses restart 1 of 2/i)).toBeInTheDocument()
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm restart' })
    )
    await waitFor(() => {
      expect(readDefinition('Restarts')).toBe('1 of 2 used')
    })

    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    expect(screen.getByText(/uses restart 2 of 2/i)).toBeInTheDocument()
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm restart' })
    )
    await waitFor(() => {
      expect(readDefinition('Restarts')).toBe('2 of 2 used')
    })

    expect(screen.getByRole('button', { name: 'Restart exercise' })).toBeDisabled()
    expect(screen.getByText(/Restart limit reached \(2 of 2 restarts used\)/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Failed')
    })
    expect(screen.getByRole('heading', { level: 2, name: 'Attempt failed' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start new attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })
    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Passed')
    })
    expect(await axeViolations()).toEqual([])
  })

  it('displays and dismisses API errors cleanly', async () => {
    const user = userEvent.setup()
    const failingApi: ApiClient = {
      ...createMemoryApiClient(),
      getMe: async () => err({ code: 'network', message: 'Offline' }),
      startAttempt: async () => err({ code: 'server_error', message: 'Cluster controller busy' }),
      getAttempt: async () => err({ code: 'not_found', message: 'Missing' }),
      submitAttempt: async () => err({ code: 'server_error', message: 'Submit failed' }),
    }

    renderExercise({ exerciseId: BROWSER_OUTAGE_ID, api: failingApi })

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('Cluster controller busy')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('renders an exercise-not-found state for unknown or invalid IDs and an alert if the outline fails', async () => {
    const { unmount } = renderExercise({ exerciseId: 'does-not-exist' })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Exercise not found' })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'course map' })).toHaveAttribute('href', '/acts')
    expect(await axeViolations()).toEqual([])
    unmount()

    const invalid = renderExercise({ exerciseId: 'BAD ID!' })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Exercise not found' })
    ).toBeInTheDocument()
    invalid.unmount()

    renderExercise({
      exerciseId: BROWSER_OUTAGE_ID,
      outline: err([
        {
          file: 'packages/content/outline/act-1.json',
          field: 'modules.0.outage',
          message: 'invalid',
        },
      ]),
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'packages/content/outline/act-1.json: modules.0.outage: invalid'
    )
    expect(await axeViolations()).toEqual([])
  })

  it('mounts the browser simulation adapter, allows remediation, and resets cleanly on Restart without losing notes', async () => {
    const user = userEvent.setup()
    let clock = 1_700_000_000_000
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => {
        clock += 1_000
        return clock
      },
    })

    renderExercise({ exerciseId: BROWSER_OUTAGE_ID, api, now: () => clock })

    expect(screen.getByRole('heading', { level: 2, name: 'Lab environment' })).toBeInTheDocument()
    expect(readDefinition('Runtime')).toBe('Feauxbernetes browser simulator')
    expect(screen.getByText(/Start the exercise to launch the lab environment/)).toBeInTheDocument()

    const notes = screen.getByRole('textbox', { name: 'Investigation notes' })
    await user.type(notes, 'Bad rollout broke web deployment')

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: 'Simulated cluster' })).toBeVisible()
    })
    expect(screen.getByText(/1 simulated cluster symptom is still active/i)).toBeVisible()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Roll back web' }))
    await waitFor(() => {
      expect(screen.getByText(/All simulated cluster symptoms have cleared/i)).toBeVisible()
    })

    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm restart' })
    )

    await waitFor(() => {
      expect(screen.getByText(/1 simulated cluster symptom is still active/i)).toBeVisible()
    })
    expect(notes).toHaveValue('Bad rollout broke web deployment')
    expect(await axeViolations()).toEqual([])
  })

  it('mounts the Linux shell terminal mission with v86 fallback, runs commands, and resets cleanly on Restart', async () => {
    const user = userEvent.setup()
    let clock = 1_700_000_000_000
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => {
        clock += 1_000
        return clock
      },
    })
    const terminalProfile: ExerciseRuntimeProfile = {
      spec: {
        requiredCapabilities: [],
        memoryBudgetMb: 256,
        telemetry: 'none',
        fallbackOrder: ['v86-linux', 'linux-shell'],
      },
      baseline: {
        id: 'baseline-config-hunt',
        description: 'Inkwell service host with billing configs',
      },
      fault: {
        kind: 'missing-handoff-config',
        target: '/home/user/handoff/billing.conf',
        parameters: {},
      },
      terminalMissionId: 'config-hunt',
    }

    renderExercise({
      exerciseId: PRACTICE_ID,
      api,
      now: () => clock,
      runtimeProfileFor: () => terminalProfile,
    })

    expect(readDefinition('Runtime')).toBe('Linux shell (just-bash)')
    expect(
      screen.getByText(/Using Linux shell \(just-bash\) instead: Linux VM \(v86\) is not available/)
    ).toBeInTheDocument()

    const notes = screen.getByRole('textbox', { name: 'Investigation notes' })
    await user.type(notes, 'Found billing service file in /etc/inkwell/services/billing')

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 3, name: 'Terminal mission: Find the real config' })
      ).toBeVisible()
    })

    const commandInput = screen.getByRole('textbox', { name: /Shell command/i })
    await user.type(commandInput, 'cat /etc/inkwell/services/billing')
    await user.click(screen.getByRole('button', { name: 'Run command' }))

    await waitFor(() => {
      expect(screen.getByText(/service = billing/)).toBeVisible()
    })
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm restart' })
    )

    await waitFor(() => {
      expect(screen.queryByText(/service = billing/)).not.toBeInTheDocument()
    })
    expect(notes).toHaveValue('Found billing service file in /etc/inkwell/services/billing')
  })

  it('tells the learner before and after starting that the cluster lab runner is not available yet when no API is configured, shows no lab commands, and disables submitting', async () => {
    const user = userEvent.setup()
    let clock = 1_700_000_000_000
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => {
        clock += 1_000
        return clock
      },
    })

    renderExercise({ exerciseId: CLUSTER_OUTAGE_ID, api, now: () => clock })

    const notice = screen.getByRole('region', { name: 'Lab runner not available yet' })
    expect(notice).toBeVisible()
    expect(
      within(notice).getByText(/needs the lab runner on your own Kubernetes cluster/i)
    ).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: 'Cluster runner handoff' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/lab start --exercise/)).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })

    expect(screen.getByRole('region', { name: 'Lab runner not available yet' })).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: 'Cluster runner handoff' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/lab start --exercise/)).not.toBeInTheDocument()
    expect(screen.queryByText(/lab verify --attempt/)).not.toBeInTheDocument()
    expect(screen.queryByText(/lab reset --attempt/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit attempt' })).toBeDisabled()
    expect(screen.getByText(/cannot submit.*cluster lab runner.*not available yet/i)).toBeVisible()
    expect(await axeViolations()).toEqual([])
  })

  it('shows the same unavailable notice when a runsIn: both exercise falls back to the cluster runner without an API', async () => {
    const user = userEvent.setup()
    renderExercise({
      exerciseId: BOTH_OUTAGE_ID,
      runtimeCapabilities: ['telemetry'],
    })

    expect(
      screen.getByRole('heading', { level: 2, name: 'Lab runner not available yet' })
    ).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: 'Cluster runner handoff' })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })

    expect(screen.getByRole('button', { name: 'Submit attempt' })).toBeDisabled()
    expect(screen.queryByText(/lab start --exercise/)).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('mounts the cluster runner handoff with short-lived token commands, no credential prompts, fresh tokens on Restart, and requires a runner report to pass when an API is configured', async () => {
    const user = userEvent.setup()
    let clock = 1_700_000_000_000
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES.map((exercise) =>
        exercise.id === CLUSTER_OUTAGE_ID ? { ...exercise, runnerReport: 'required' } : exercise
      ),
      now: () => {
        clock += 1_000
        return clock
      },
    })

    renderExercise({
      exerciseId: CLUSTER_OUTAGE_ID,
      api,
      signInUrl: 'https://api.example.test/auth/github',
      now: () => clock,
    })

    expect(readDefinition('Runtime')).toBe('Cluster lab runner')
    expect(readDefinition('Execution mode')).toBe('Cluster')
    expect(readDefinition('Telemetry')).toBe('Live')

    const notes = screen.getByRole('textbox', { name: 'Investigation notes' })
    await user.type(notes, 'Waiting on cluster runner verify output')

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 3, name: 'Cluster runner handoff' })
      ).toBeVisible()
    })

    expect(
      screen.getByText(/never asks for your kubeconfig or cloud credentials/i)
    ).toBeInTheDocument()
    expect(screen.getByText(/lab start --exercise outage-cluster-1/)).toBeVisible()
    expect(screen.getByText(/lab verify --attempt/)).toBeVisible()
    expect(screen.getByText(/lab reset --attempt/)).toBeVisible()
    expect(screen.getAllByText(/runner-token-1/)).toHaveLength(3)

    await user.click(screen.getByRole('button', { name: 'Copy start lab' }))
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm restart' })
    )

    await waitFor(() => {
      expect(screen.getAllByText(/runner-token-2/)).toHaveLength(3)
    })
    expect(notes).toHaveValue('Waiting on cluster runner verify output')

    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Failed')
    })

    await user.click(screen.getByRole('button', { name: 'Start new attempt' }))
    await waitFor(() => {
      expect(screen.getAllByText(/runner-token-3/)).toHaveLength(3)
    })
    must(
      await api.reportRunner('runner-token-3', {
        observedAt: clock,
        symptoms: [{ id: 'deployment-stalled', state: 'absent' }],
      })
    )
    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Passed')
    })
  }, 30_000)

  it('shows clean fallback messaging for unsupported browser-k8s and mounts a supported external provider when injected', async () => {
    const user = userEvent.setup()
    const unsupportedRender = renderExercise({ exerciseId: BOTH_OUTAGE_ID })
    expect(readDefinition('Runtime')).toBe('Feauxbernetes browser simulator')
    expect(
      screen.getByText(/Using Feauxbernetes browser simulator instead: Browser Kubernetes/)
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    unsupportedRender.unmount()

    const noRuntimeRender = renderExercise({
      exerciseId: BROWSER_OUTAGE_ID,
      runtimeCapabilities: [],
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      /No supported runtime is available for this exercise/
    )
    expect(await axeViolations()).toEqual([])
    noRuntimeRender.unmount()

    const externalProvider: ExternalBrowserK8sProvider = {
      id: 'k8s.now',
      displayName: 'k8s.now',
      isSupported: () => true,
      unsupportedReason: () => '',
      createSession: async () =>
        ok({
          applyBaseline: async () => ok(['k8s.now baseline ready']),
          injectFault: async () => ok(['k8s.now fault injected']),
          checkSymptom: async () => ok([{ id: 'dns-resolution', state: 'present' }]),
          reset: async () => ok(['k8s.now reset']),
          dispose: async () => ok(undefined),
        }),
    }

    renderExercise({
      exerciseId: BOTH_OUTAGE_ID,
      externalK8sProvider: externalProvider,
    })

    expect(readDefinition('Runtime')).toBe('Browser Kubernetes')
    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 3, name: 'External browser cluster: k8s.now' })
      ).toBeVisible()
    })
    expect(screen.getByText('dns-resolution')).toBeVisible()
    expect(await axeViolations()).toEqual([])
  })

  it('wires the AlertsInbox into ExercisePage for active attempts with scripted and Alertmanager alerts', async () => {
    const user = userEvent.setup()
    let clock = 1_700_000_000_000
    const errorRateId = must(parseAlertId('alert-checkout-5xx'))
    const diskNoiseId = must(parseAlertId('alert-disk-noise'))
    const clusterFingerprint = must(parseAlertId('a1b2c3d4e5f60718'))

    const api = createMemoryApiClient({
      now: () => clock,
      exercises: [
        {
          id: BROWSER_OUTAGE_ID,
          policy: { pressure: 'module_final' },
          variants: ['variant-a', 'variant-b'],
          scriptedAlerts: [
            {
              id: errorRateId,
              name: 'CheckoutHighErrorRate',
              labels: { alertname: 'CheckoutHighErrorRate', service: 'checkout' },
              annotations: {
                summary: 'Checkout 5xx rate above 5%',
                description: 'Users see payment failures.',
              },
              severity: 'critical',
            },
            {
              id: diskNoiseId,
              name: 'LogDiskUsageHigh',
              labels: { alertname: 'LogDiskUsageHigh', host: 'worker-2' },
              annotations: {
                summary: 'Worker log disk above 80%',
                description: 'Rotates at top of the hour.',
              },
              severity: 'info',
            },
          ],
        },
      ],
    })

    renderExercise({ exerciseId: BROWSER_OUTAGE_ID, api, now: () => clock })

    expect(
      screen.queryByRole('heading', { level: 2, name: 'Alerts inbox' })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Alerts inbox' })).toBeInTheDocument()
    })

    expect(screen.getByText('2 firing')).toBeInTheDocument()
    expect(screen.getByText('CheckoutHighErrorRate')).toBeInTheDocument()
    expect(screen.getByText('service=checkout')).toBeInTheDocument()
    expect(screen.getByText('LogDiskUsageHigh')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    clock += 30_000
    const ackButton = screen.getByRole('button', { name: 'Acknowledge CheckoutHighErrorRate' })
    ackButton.focus()
    await user.keyboard('{Enter}')

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Firing (1)' })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: 'Acknowledged (1)' })).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Silence LogDiskUsageHigh' }))
    const dialog = screen.getByRole('dialog', { name: 'Silence LogDiskUsageHigh' })
    await user.selectOptions(within(dialog).getByLabelText('Duration'), String(5 * 60_000))
    await user.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Routine log rotation')
    await user.click(within(dialog).getByRole('button', { name: 'Create silence' }))

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Firing (0)' })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: 'Silenced (1)' })).toBeInTheDocument()
    })

    const attemptId = must(parseAttemptId(readDefinition('Attempt ID')))
    const token = must(await api.issueRunnerToken(attemptId))
    must(
      await api.ingestAlertmanager(token.token, {
        version: '4',
        status: 'firing',
        alerts: [
          {
            status: 'firing',
            labels: { alertname: 'PodNotReady', severity: 'warning', namespace: 'web' },
            annotations: {
              summary: 'Web pod failed readiness probe',
              description: 'Endpoint /healthz returned 503.',
            },
            startsAt: new Date(clock).toISOString(),
            endsAt: '0001-01-01T00:00:00Z',
            fingerprint: clusterFingerprint,
          },
        ],
      })
    )

    const refreshButton = screen.getByRole('button', { name: 'Refresh alerts' })
    await user.click(refreshButton)

    await waitFor(() => {
      expect(screen.getByText('PodNotReady')).toBeInTheDocument()
    })
    expect(screen.getByText('Cluster')).toBeInTheDocument()
    expect(screen.getByRole('log', { name: 'Alert notifications' })).toHaveTextContent(
      'New warning alert firing: PodNotReady.'
    )
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Passed')
    })
    expect(screen.getByText('Read-only')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  }, 30_000)

  it('wires the IncidentRoom into ExercisePage with scripted stakeholders, persisted status updates, symptom clearing reactions, and optional closing humor', async () => {
    const user = userEvent.setup()
    let clock = 1_700_000_000_000
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => {
        clock += 1_000
        return clock
      },
    })

    renderExercise({ exerciseId: BROWSER_OUTAGE_ID, api, now: () => clock })

    expect(
      screen.queryByRole('heading', { level: 2, name: 'Incident room' })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Incident room' })).toBeInTheDocument()
    })

    const timeline = screen.getByRole('list', { name: 'Incident room timeline' })
    expect(within(timeline).getByText('Taylor Brooks')).toBeInTheDocument()
    expect(within(timeline).getByText('Support Lead')).toBeInTheDocument()
    expect(screen.getByText('Status page: No update yet')).toBeInTheDocument()

    // Learner posts a room reply and publishes a structured investigating status-page update
    await user.type(
      screen.getByRole('textbox', { name: 'Room message' }),
      'Looking at the recent web rollout now.'
    )
    await user.click(screen.getByRole('button', { name: 'Send message' }))

    await waitFor(() => {
      expect(
        within(timeline).getByText('Looking at the recent web rollout now.')
      ).toBeInTheDocument()
    })
    expect(within(timeline).getByText('Morgan Diaz')).toBeInTheDocument()

    await user.type(
      screen.getByRole('textbox', { name: 'Status-page summary' }),
      'Investigating elevated errors after a recent web rollout.'
    )
    await user.click(screen.getByRole('button', { name: 'Publish status update' }))

    await waitFor(() => {
      expect(screen.getByText('Status page: Investigating')).toBeInTheDocument()
    })
    expect(
      within(timeline).getByText(/Thanks for posting the investigating update/)
    ).toBeInTheDocument()

    // Verify communication is persisted on the attempt via ApiClient for rubric grading
    const attemptId = must(parseAttemptId(readDefinition('Attempt ID')))
    const persisted = must(await api.getAttempt(attemptId))
    expect(
      persisted.state.status === 'running' &&
        persisted.state.messages.some((message) => message.statusUpdate?.status === 'investigating')
    ).toBe(true)

    // Clearing the lab symptom triggers Alex Chen's deterministic scripted response
    await user.click(screen.getByRole('button', { name: 'Roll back web' }))
    await waitFor(() => {
      expect(within(timeline).getByText('Alex Chen')).toBeInTheDocument()
    })
    expect(
      within(timeline).getByText('Lab symptom checks report all symptoms cleared.')
    ).toBeInTheDocument()

    // Publishing resolved after symptom clearance triggers Taylor's all-clear and optional closing note
    await user.selectOptions(screen.getByLabelText('Status'), 'resolved')
    await user.type(
      screen.getByRole('textbox', { name: 'Status-page summary' }),
      'Rolled back web deployment and verified error rates returned to normal.'
    )
    await user.click(screen.getByRole('button', { name: 'Publish status update' }))

    await waitFor(() => {
      expect(screen.getByText('Status page: Resolved')).toBeInTheDocument()
    })
    expect(within(timeline).getByText(/Status page is green/)).toBeInTheDocument()

    // On a final, optional closing humor starts collapsed so it never obstructs readability
    const closingToggle = screen.getByRole('button', { name: 'Show closing note' })
    expect(closingToggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(closingToggle)
    expect(screen.getByText(/Plain-text description:/)).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('stops scripted stakeholder timers while practice is paused and resumes them cleanly', async () => {
    vi.useFakeTimers({
      now: new Date('2026-12-23T14:00:00.000Z'),
      shouldAdvanceTime: true,
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => Date.now(),
    })

    renderExercise({ exerciseId: PRACTICE_ID, api })

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Incident room' })).toBeInTheDocument()
    })

    // Practice starts with scripted stakeholders off by default
    expect(screen.getByRole('checkbox', { name: 'Enable scripted stakeholders' })).not.toBeChecked()
    expect(screen.getByText('No incident room messages yet.')).toBeInTheDocument()

    // Turning stakeholders on activates Taylor Brooks and starts timed check-ins
    await user.click(screen.getByRole('checkbox', { name: 'Enable scripted stakeholders' }))
    const timeline = screen.getByRole('list', { name: 'Incident room timeline' })
    expect(within(timeline).getByText('Taylor Brooks')).toBeInTheDocument()

    // Pause after 20s and let 3 minutes pass: no scripted stakeholder check-in should arrive while paused
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000)
    })
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    expect(
      screen.getByText(
        'Incident timeline is paused. Stakeholder timers are stopped until you resume.'
      )
    ).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000)
    })
    expect(within(timeline).queryByText('Morgan Diaz')).not.toBeInTheDocument()

    // Resume and advance the remaining 40s: Morgan Diaz's 60s active-time check-in arrives
    await user.click(screen.getByRole('button', { name: 'Resume' }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40_000)
    })
    await waitFor(() => {
      expect(within(timeline).getByText('Morgan Diaz')).toBeInTheDocument()
    })
  })

  it('supports progressive hints and same-vs-new variant restart in practice while hiding finals-only banners', async () => {
    const user = userEvent.setup()
    const currentTime = 1_700_000_000_000
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => currentTime,
    })

    renderExercise({
      exerciseId: PRACTICE_ID,
      api,
      now: () => currentTime,
      hintsFor: () => [
        { id: 'hint-1', text: 'Inspect the readiness probe endpoint first.' },
        { id: 'hint-2', text: 'Compare the container port with the probe port.' },
      ],
    })

    expect(
      screen.queryByRole('heading', { level: 2, name: 'No AI during outages' })
    ).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Hint ladder' })).toBeInTheDocument()
    expect(screen.getByText('0 of 2 hints used')).toBeInTheDocument()
    expect(
      screen.queryByText('Inspect the readiness probe endpoint first.')
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })

    const initialVariant = readDefinition('Variant')
    expect(readDefinition('Hints used')).toBe('0 of 2')

    // Reveal one hint at a time
    await user.click(screen.getByRole('button', { name: 'Reveal hint 1 of 2' }))
    expect(screen.getByText('Inspect the readiness probe endpoint first.')).toBeInTheDocument()
    expect(
      screen.queryByText('Compare the container port with the probe port.')
    ).not.toBeInTheDocument()
    expect(readDefinition('Hints used')).toBe('1 of 2')

    await user.click(screen.getByRole('button', { name: 'Reveal hint 2 of 2' }))
    expect(screen.getByText('Compare the container port with the probe port.')).toBeInTheDocument()
    expect(screen.getByText('All 2 hints revealed.')).toBeInTheDocument()
    expect(readDefinition('Hints used')).toBe('2 of 2')
    expect(await axeViolations()).toEqual([])

    // Restart with SAME variant keeps the variant and resets revealed hints
    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    const sameDialog = screen.getByRole('dialog', { name: 'Restart this exercise?' })
    const sameRadio = within(sameDialog).getByRole('radio', { name: /Same variant/i })
    const newRadio = within(sameDialog).getByRole('radio', { name: /New variant/i })
    expect(sameRadio).toBeChecked()
    expect(newRadio).not.toBeChecked()
    await user.click(within(sameDialog).getByRole('button', { name: 'Confirm restart' }))

    await waitFor(() => {
      expect(readDefinition('Hints used')).toBe('0 of 2')
    })
    expect(readDefinition('Variant')).toBe(initialVariant)

    // Restart with NEW variant assigns a different variant
    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    const newDialog = screen.getByRole('dialog', { name: 'Restart this exercise?' })
    await user.click(within(newDialog).getByRole('radio', { name: /New variant/i }))
    await user.click(within(newDialog).getByRole('button', { name: 'Confirm restart' }))

    await waitFor(() => {
      expect(readDefinition('Variant')).not.toBe(initialVariant)
    })
    expect(await axeViolations()).toEqual([])
  })

  it('enforces final norms (No AI banner, no hints, stakeholders on, remaining restarts, identical-grade untimed toggle, and live error-budget meter)', async () => {
    const user = userEvent.setup()
    let currentTime = Date.UTC(2026, 5, 15, 14, 0, 0)
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => currentTime,
    })

    const { rerender } = render(
      <ApiProvider client={api}>
        <AppStateProvider>
          <MemoryRouter initialEntries={[`/exercise/${ACT_FINAL_ID}`]}>
            <Routes>
              <Route
                path="/exercise/:exerciseId"
                element={
                  <ExercisePage
                    outline={ok(TEST_COURSE)}
                    now={() => currentTime}
                    sloFor={() => ({ target: 0.999, windowMs: 30 * 24 * 60 * 60 * 1_000 })}
                  />
                }
              />
            </Routes>
          </MemoryRouter>
        </AppStateProvider>
      </ApiProvider>
    )

    // No AI during outages banner is shown; hints and stakeholder opt-out are absent
    expect(
      screen.getByRole('heading', { level: 2, name: 'No AI during outages' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Hint ladder' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('checkbox', { name: 'Enable scripted stakeholders' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('Your grade is identical with or without the clock.')
    ).toBeInTheDocument()

    // Error-budget meter starts at 0.0%
    const initialMeter = screen.getByRole('meter', { name: 'Error budget spent' })
    expect(initialMeter).toHaveAttribute('aria-valuetext', expect.stringContaining('0.0%'))

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })
    expect(readDefinition('Remaining restarts')).toBe('2 restarts remaining')

    // Advance fixed clock by 259,200 ms (10.0% of 30-day 99.9% budget = 2,592,000 ms)
    currentTime += 259_200
    rerender(
      <ApiProvider client={api}>
        <AppStateProvider>
          <MemoryRouter initialEntries={[`/exercise/${ACT_FINAL_ID}`]}>
            <Routes>
              <Route
                path="/exercise/:exerciseId"
                element={
                  <ExercisePage
                    outline={ok(TEST_COURSE)}
                    now={() => currentTime}
                    sloFor={() => ({ target: 0.999, windowMs: 30 * 24 * 60 * 60 * 1_000 })}
                  />
                }
              />
            </Routes>
          </MemoryRouter>
        </AppStateProvider>
      </ApiProvider>
    )

    const updatedMeter = screen.getByRole('meter', { name: 'Error budget spent' })
    expect(updatedMeter).toHaveAttribute('aria-valuetext', expect.stringContaining('10.0%'))
    expect(screen.getByText('10.0%')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    // Restart dialog on finals offers no same-variant choice and decrements remaining restarts
    const firstVariant = readDefinition('Variant')
    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    const dialog = screen.getByRole('dialog', { name: 'Restart this exercise?' })
    expect(within(dialog).queryByRole('radio', { name: /Same variant/i })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Confirm restart' }))
    await waitFor(() => {
      expect(readDefinition('Remaining restarts')).toBe('1 restart remaining')
    })
    expect(readDefinition('Variant')).not.toBe(firstVariant)
  })

  it('configures opt-in paging window preferences with validation and deterministic open/quiet status', async () => {
    const user = userEvent.setup()
    // 2026-06-15 03:00 UTC = 23:00 EDT in America/New_York (outside 09:00-18:00)
    const fixedTime = Date.UTC(2026, 5, 15, 3, 0, 0)
    const api = createMemoryApiClient({
      exercises: TEST_EXERCISES,
      now: () => fixedTime,
    })

    renderExercise({ exerciseId: PRACTICE_ID, api, now: () => fixedTime })

    expect(
      screen.getByRole('heading', { level: 2, name: 'Paging window preferences' })
    ).toBeInTheDocument()
    expect(screen.getByText('Opt-in paging off')).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Enable opt-in paging window' }))
    await user.selectOptions(screen.getByLabelText('Time zone'), 'America/New_York')
    await user.selectOptions(screen.getByLabelText('Allowed from'), '9')
    await user.selectOptions(screen.getByLabelText('Allowed until'), '18')

    expect(screen.getByText('Quiet hours')).toBeInTheDocument()
    expect(
      screen.getByText(/Outside your paging window \(09:00–18:00 America\/New_York/)
    ).toBeInTheDocument()

    // Selecting an invalid end hour <= start hour shows an accessible alert
    await user.selectOptions(screen.getByLabelText('Allowed until'), '8')
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Allowed until must be later than allowed from/
    )

    // Adjusting start hour to 0 and end hour to 24 places 23:00 EDT inside the window
    await user.selectOptions(screen.getByLabelText('Allowed from'), '0')
    await user.selectOptions(screen.getByLabelText('Allowed until'), '24')
    expect(screen.getByText('Within paging window')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('leads a passed Act III outage through a blameless postmortem, the rematch and prevention, then carries the handoff into the next module', async () => {
    const user = userEvent.setup()
    const pipelineOutageId = must(parseExerciseId('outage-pipelines-1'))
    const rolloutPracticeId = must(parseExerciseId('practice-rollouts-1'))
    const rolloutOutageId = must(parseExerciseId('outage-rollouts-1'))
    const course: Course = {
      acts: [
        {
          id: must(parseActId('act-change')),
          number: 3,
          title: 'Change',
          modules: [
            {
              id: must(parseModuleId('module-pipelines')),
              number: 1,
              title: 'Pipelines',
              runsIn: 'cluster',
              lectures: [],
              outage: {
                pressure: 'module_final',
                id: pipelineOutageId,
                title: 'Pipeline outage',
                summary: 'A release stalls halfway through its rollout',
              },
            },
            {
              id: must(parseModuleId('module-rollouts')),
              number: 2,
              title: 'Rollouts',
              runsIn: 'cluster',
              lectures: [
                {
                  id: must(parseLectureId('lecture-rollouts')),
                  title: 'Canaries',
                  exercise: {
                    pressure: 'practice',
                    id: rolloutPracticeId,
                    title: 'Canary practice',
                  },
                },
              ],
              outage: {
                pressure: 'module_final',
                id: rolloutOutageId,
                title: 'Rollout outage',
                summary: 'A canary takes all the traffic',
              },
            },
          ],
          final: {
            pressure: 'act_final',
            id: must(parseExerciseId('final-change')),
            title: 'Act III final',
          },
        },
      ],
    }
    const startedAt = Date.UTC(2026, 11, 23, 14, 0, 0)
    let clock = startedAt
    const api = createMemoryApiClient({
      exercises: [
        { id: pipelineOutageId, policy: { pressure: 'module_final' }, variants: ['variant-a'] },
        { id: rolloutPracticeId, policy: { pressure: 'practice' }, variants: ['variant-a'] },
        { id: rolloutOutageId, policy: { pressure: 'module_final' }, variants: ['variant-a'] },
      ],
      prevention: [
        {
          exerciseId: pipelineOutageId,
          status: 'caught',
          commitSha: 'abc1234'.padEnd(40, '0'),
          submittedAt: startedAt + 3_600_000,
          verifiedAt: startedAt + 3_660_000,
        },
      ],
      now: () => {
        clock += 1_000
        return clock
      },
    })
    const saved = new Map<string, string>()
    const storage: StorageLike = {
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => {
        saved.set(key, value)
      },
      removeItem: (key) => {
        saved.delete(key)
      },
    }
    const open = (exerciseId: ExerciseId) =>
      renderExercise({
        exerciseId,
        api,
        signInUrl: 'https://api.example.test/auth/github',
        storage,
        outline: ok(course),
        now: () => clock,
      })
    const debriefPanel = () => {
      const section = screen
        .getByRole('heading', { level: 2, name: 'After the outage' })
        .closest('section')
      if (!section) throw new Error('Expected the debrief section')
      return within(section)
    }
    const fill = (name: string, value: string) =>
      fireEvent.change(debriefPanel().getByRole('textbox', { name }), { target: { value } })

    const outagePage = open(pipelineOutageId)
    expect(debriefPanel().getByText('Opens when you pass the outage')).toBeInTheDocument()
    expect(debriefPanel().queryByRole('textbox')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })
    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Passed')
    })
    expect(
      debriefPanel().getByRole('heading', { level: 3, name: 'Blameless postmortem' })
    ).toBeInTheDocument()
    expect(debriefPanel().getByText('Linked attempt').nextElementSibling).toHaveTextContent(
      readDefinition('Attempt ID')
    )

    fill('Summary', 'Kai should have checked the rollout.')
    expect(debriefPanel().getByText('“should have” in Summary')).toBeInTheDocument()
    await user.click(debriefPanel().getByRole('button', { name: 'Submit postmortem' }))
    expect(debriefPanel().getByRole('alert')).toHaveTextContent(/never a person to blame/)
    expect(debriefPanel().queryByText('Structure checks')).not.toBeInTheDocument()

    fill('Summary', 'A release stalled and checkout was slow for ten minutes.')
    expect(debriefPanel().queryByRole('alert')).not.toBeInTheDocument()
    fill('User impact and error budget spent', 'About 300 shoppers waited. 12% of the budget.')
    fill('Entry 1: what happened, was seen or was decided', 'The rollout stalled at 50%.')
    fill('Contributing factor 1', 'The pipeline has no rollout timeout.')
    await user.click(debriefPanel().getByRole('button', { name: 'Submit postmortem' }))
    expect(await debriefPanel().findByText('Structure incomplete')).toBeInTheDocument()
    expect(
      debriefPanel().queryByRole('button', { name: 'Continue to the rematch' })
    ).not.toBeInTheDocument()

    fill('Action item 1', 'Kai: add a rollout timeout. Done when a stalled test release fails.')
    fill('Handoff note', 'The timeout change is drafted but not merged.')
    await user.click(debriefPanel().getByRole('button', { name: 'Submit postmortem again' }))
    expect(await debriefPanel().findByText('Structure complete')).toBeInTheDocument()

    await user.click(debriefPanel().getByRole('checkbox', { name: /no sentence blames a person/ }))
    await user.click(debriefPanel().getByRole('button', { name: 'Continue to the rematch' }))
    expect(
      debriefPanel().getByRole('heading', {
        level: 3,
        name: 'Rematch: the same incident, with your assistant',
      })
    ).toBeInTheDocument()
    expect(
      debriefPanel().getByRole<HTMLTextAreaElement>('textbox', {
        name: 'Incident evidence for your assistant',
      }).value
    ).toContain('Incident: Pipeline outage\nA release stalls halfway through its rollout')

    fill('Where the assistant was faster', 'It read the rollout history at once.')
    fill('Where the assistant was confidently wrong', 'It was sure the registry was down.')
    await user.click(debriefPanel().getByRole('button', { name: 'Record comparison' }))
    expect(
      await debriefPanel().findByRole('heading', { level: 3, name: 'Prevention' })
    ).toBeInTheDocument()
    expect(debriefPanel().getByText('It was sure the registry was down.')).toBeInTheDocument()

    await user.click(debriefPanel().getByRole('button', { name: 'Check prevention status' }))
    const prevention = await debriefPanel().findByRole('status', {
      name: 'Prevention verification status',
    })
    await waitFor(() => {
      expect(prevention).toHaveTextContent(/commit abc1234 and what you built caught it/)
    })
    expect(await axeViolations()).toEqual([])
    outagePage.unmount()

    const practicePage = open(rolloutPracticeId)
    const carried = screen
      .getByRole('heading', { level: 2, name: 'Carried over from Module 1: Pipelines' })
      .closest('section')
    if (!carried) throw new Error('Expected the carried-over section')
    expect(
      within(carried).getByText('The timeout change is drafted but not merged.')
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { level: 2, name: 'After the outage' })
    ).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    await user.click(
      within(carried).getByRole('checkbox', {
        name: 'Kai: add a rollout timeout. Done when a stalled test release fails.',
      })
    )
    expect(within(carried).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(
      within(carried).getByText('The timeout change is drafted but not merged.')
    ).toBeInTheDocument()
    practicePage.unmount()

    open(rolloutOutageId)
    expect(screen.queryByRole('heading', { name: /Carried over/ })).not.toBeInTheDocument()
    expect(debriefPanel().getByText('Opens when you pass the outage')).toBeInTheDocument()
  }, 30_000)

  it('shows the matching AI MODE banner and copyable make mode/<name> command for practice learn and build stages', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)

    renderExercise({ exerciseId: PRACTICE_ID })

    const modeSection = () => screen.getByRole('region', { name: /AI rules MODE:/ })

    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: learn' })
    ).toBeInTheDocument()
    expect(within(modeSection()).getByText('make mode/learn')).toBeInTheDocument()
    expect(within(modeSection()).getByText('AI allowed')).toBeInTheDocument()

    const copyLearn = within(modeSection()).getByRole('button', { name: 'Copy make mode/learn' })
    copyLearn.focus()
    expect(copyLearn).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(writeText).toHaveBeenCalledWith('make mode/learn')
    expect(within(modeSection()).getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(
      within(modeSection()).getByText('Copied make mode/learn to your clipboard.')
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })

    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: build' })
    ).toBeInTheDocument()
    expect(within(modeSection()).getByText('make mode/build')).toBeInTheDocument()
    expect(
      within(modeSection()).getByRole('button', { name: 'Copy make mode/build' })
    ).toBeInTheDocument()

    await user.click(within(modeSection()).getByRole('button', { name: 'Copy make mode/build' }))
    expect(writeText).toHaveBeenCalledWith('make mode/build')
    expect(within(modeSection()).getByRole('button', { name: 'Copied' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Passed')
    })

    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: learn' })
    ).toBeInTheDocument()
    expect(within(modeSection()).getByText('make mode/learn')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    writeText.mockRestore()
  })

  it('tracks outage, debrief, rematch, and prevent AI MODE stages across a full Act III outage lifecycle', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    const outageId = must(parseExerciseId('outage-mode-3-1'))
    const actFinalId = must(parseExerciseId('final-mode-3'))
    const course: Course = {
      acts: [
        {
          id: must(parseActId('act-mode-3')),
          number: 3,
          title: 'Change',
          modules: [
            {
              id: must(parseModuleId('module-mode-3-1')),
              number: 1,
              title: 'Pipelines',
              runsIn: 'browser',
              lectures: [],
              outage: {
                pressure: 'module_final',
                id: outageId,
                title: 'Pipeline mode outage',
                summary: 'A pipeline blocks rollouts.',
              },
            },
          ],
          final: { pressure: 'act_final', id: actFinalId, title: 'Act III final' },
        },
      ],
    }
    const api = createMemoryApiClient({
      exercises: [{ id: outageId, policy: { pressure: 'module_final' }, variants: ['variant-a'] }],
    })
    renderExercise({ exerciseId: outageId, api, outline: ok(course) })

    const modeSection = () => screen.getByRole('region', { name: /AI rules MODE:/ })
    const debriefSection = () => {
      const section = screen
        .getByRole('heading', { level: 2, name: 'After the outage' })
        .closest('section')
      if (!section) throw new Error('Expected debrief section')
      return within(section)
    }

    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: outage' })
    ).toBeInTheDocument()
    expect(within(modeSection()).getByText('make mode/outage')).toBeInTheDocument()
    expect(within(modeSection()).getByText('AI off')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })
    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: outage' })
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Passed')
    })

    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: debrief' })
    ).toBeInTheDocument()
    expect(within(modeSection()).getByText('make mode/debrief')).toBeInTheDocument()
    expect(within(modeSection()).getByText('AI off')).toBeInTheDocument()

    const fill = (name: string, value: string) =>
      fireEvent.change(debriefSection().getByRole('textbox', { name }), { target: { value } })
    fill('Summary', 'Rollouts stalled for ten minutes.')
    fill('User impact and error budget spent', '2% budget spent.')
    fill('Entry 1: what happened, was seen or was decided', 'Canary timed out.')
    fill('Contributing factor 1', 'Missing rollout timeout.')
    fill('Action item 1', 'Add a rollout timeout check in CI.')
    await user.click(debriefSection().getByRole('button', { name: 'Submit postmortem' }))
    expect(await debriefSection().findByText('Structure complete')).toBeInTheDocument()
    await user.click(
      debriefSection().getByRole('checkbox', { name: /no sentence blames a person/ })
    )
    await user.click(debriefSection().getByRole('button', { name: 'Continue to the rematch' }))

    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: rematch' })
    ).toBeInTheDocument()
    expect(within(modeSection()).getByText('make mode/rematch')).toBeInTheDocument()
    expect(within(modeSection()).getByText('AI on for rematch')).toBeInTheDocument()
    await user.click(within(modeSection()).getByRole('button', { name: 'Copy make mode/rematch' }))
    expect(writeText).toHaveBeenCalledWith('make mode/rematch')

    fill('Where the assistant was faster', 'Parsed timeline quickly.')
    fill('Where the assistant was confidently wrong', 'Blamed DNS instead of the rollout gate.')
    await user.click(debriefSection().getByRole('button', { name: 'Record comparison' }))

    expect(
      await screen.findByRole('heading', { level: 2, name: 'AI rules MODE: prevent' })
    ).toBeInTheDocument()
    expect(within(modeSection()).getByText('make mode/prevent')).toBeInTheDocument()
    expect(within(modeSection()).getByText('AI on for prevention')).toBeInTheDocument()
    await user.click(within(modeSection()).getByRole('button', { name: 'Copy make mode/prevent' }))
    expect(writeText).toHaveBeenCalledWith('make mode/prevent')
    expect(await axeViolations()).toEqual([])
    writeText.mockRestore()
  }, 30_000)

  it('returns to learn mode when an Act I debrief closes and switches back to outage if a new attempt starts', async () => {
    const user = userEvent.setup()
    renderExercise({ exerciseId: BROWSER_OUTAGE_ID })

    const modeSection = () => screen.getByRole('region', { name: /AI rules MODE:/ })
    const debriefSection = () => {
      const section = screen
        .getByRole('heading', { level: 2, name: 'After the outage' })
        .closest('section')
      if (!section) throw new Error('Expected debrief section')
      return within(section)
    }

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })
    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Passed')
    })
    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: debrief' })
    ).toBeInTheDocument()

    const fill = (name: string, value: string) =>
      fireEvent.change(debriefSection().getByRole('textbox', { name }), { target: { value } })
    fill('Summary', 'Readiness probe pointed to a removed endpoint.')
    fill('User impact and error budget spent', '1% budget spent.')
    fill('Entry 1: what happened, was seen or was decided', 'Pods failed readiness.')
    fill('Contributing factor 1', 'Endpoint rename skipped probe config.')
    fill('Action item 1', 'Add probe path check to CI.')
    await user.click(debriefSection().getByRole('button', { name: 'Submit postmortem' }))
    expect(await debriefSection().findByText('Structure complete')).toBeInTheDocument()
    await user.click(
      debriefSection().getByRole('checkbox', { name: /no sentence blames a person/ })
    )
    await user.click(debriefSection().getByRole('button', { name: 'Close the debrief' }))

    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: learn' })
    ).toBeInTheDocument()
    expect(within(modeSection()).getByText('make mode/learn')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start new attempt' }))
    await waitFor(() => {
      expect(readDefinition('Status')).toBe('Running')
    })
    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: outage' })
    ).toBeInTheDocument()
    expect(within(modeSection()).getByText('make mode/outage')).toBeInTheDocument()
  })

  it('tells the learner to copy manually when clipboard access fails', async () => {
    const user = userEvent.setup()
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValueOnce(new Error('denied'))

    renderExercise({ exerciseId: ACT_FINAL_ID })

    const modeSection = screen.getByRole('region', { name: /AI rules MODE:/ })
    expect(
      screen.getByRole('heading', { level: 2, name: 'AI rules MODE: outage' })
    ).toBeInTheDocument()

    await user.click(within(modeSection).getByRole('button', { name: 'Copy make mode/outage' }))
    expect(
      within(modeSection).getByText('Clipboard unavailable — copy make mode/outage manually.')
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    writeText.mockRestore()
  })
})
