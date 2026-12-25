import { notStarted, replay } from '@sra/domain/attempt'
import type {
  ApiError,
  Attempt,
  AttemptId,
  ExerciseId,
  Outcome,
  PreventionStatus,
} from '@sra/domain/contract'
import { parseAttemptId, parseExerciseId } from '@sra/domain/ids'
import { isOk, type Result } from '@sra/domain/result'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  emptyExerciseState,
  getExerciseState,
  initialAppState,
  replayAppEvents,
  type AppEvent,
  type ExerciseState,
  type PostmortemDraft,
} from '../state'
import { axeViolations } from '../test/axe'
import { DebriefPanel, HandoffCard, type DebriefPanelProps } from './DebriefPanel'

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected ok test fixture')
  return result.value
}

const EXERCISE_ID: ExerciseId = must(parseExerciseId('outage-debrief-1'))
const ATTEMPT_ID: AttemptId = must(parseAttemptId('attempt-1'))
const STARTED_AT = Date.UTC(2026, 11, 23, 14, 0, 0)
const SHA = 'abc1234'.padEnd(40, '0')
const NETWORK_ERROR: ApiError = { code: 'network', message: 'The API could not be reached.' }

const ATTEMPT: Attempt = {
  id: ATTEMPT_ID,
  state: must(
    replay(notStarted(EXERCISE_ID, { pressure: 'module_final' }, 'variant-a'), [
      { type: 'started', at: STARTED_AT },
      { type: 'submitted', at: STARTED_AT + 605_000 },
      { type: 'graded', at: STARTED_AT + 606_000, outcome: 'passed' },
    ])
  ),
}

const DRAFT: PostmortemDraft = {
  summary: 'Checkout returned errors for ten minutes.',
  impact: 'About 300 shoppers could not pay.',
  timeline: [
    { minutesIn: 0, description: 'First failed checkout.' },
    { minutesIn: 4, description: 'Alert paged the on-call.' },
  ],
  contributingFactors: ['The readiness probe pointed at the wrong port.'],
  actionItems: ['Kai: add a probe test.', 'Sam: update the runbook.'],
  commitSha: SHA,
  handoffNote: 'Probe test is half written.',
}

const drafted = (draft: PostmortemDraft = DRAFT): AppEvent => ({
  type: 'postmortem_draft_changed',
  exerciseId: EXERCISE_ID,
  draft,
})

const checked = (outcome: Outcome): AppEvent => ({
  type: 'postmortem_checked',
  exerciseId: EXERCISE_ID,
  attemptId: ATTEMPT_ID,
  result: {
    attemptId: ATTEMPT_ID,
    checkedAt: STARTED_AT + 700_000,
    outcome,
    checks: [
      { id: 'summary', passed: true, message: 'Says what happened in a sentence or two' },
      {
        id: 'action-items',
        passed: outcome === 'passed',
        message: 'Lists at least one concrete action item',
      },
    ],
  },
})

const confirmed = (actNumber: number): AppEvent => ({
  type: 'postmortem_review_confirmed',
  exerciseId: EXERCISE_ID,
  actNumber,
})

const recorded: AppEvent = {
  type: 'rematch_recorded',
  exerciseId: EXERCISE_ID,
  attemptId: ATTEMPT_ID,
  record: {
    attemptId: ATTEMPT_ID,
    submittedAt: STARTED_AT + 800_000,
    comparison: { whereAiWasFaster: 'Reading the logs.', whereAiWasWrong: 'It named DNS.' },
  },
}

const loaded = (prevention: PreventionStatus): AppEvent => ({
  type: 'prevention_status_loaded',
  exerciseId: EXERCISE_ID,
  prevention,
})

const replayed = { commitSha: SHA, submittedAt: STARTED_AT + 900_000 }

function exerciseAfter(events: readonly AppEvent[]): ExerciseState {
  return getExerciseState(
    replayAppEvents(initialAppState(), [
      { type: 'attempt_loaded', exerciseId: EXERCISE_ID, attempt: ATTEMPT },
      ...events,
    ]),
    EXERCISE_ID
  )
}

function renderPanel(exercise: ExerciseState, actNumber = 3) {
  const handlers = {
    onPostmortemChange: vi.fn(),
    onSubmitPostmortem: vi.fn(),
    onConfirmReview: vi.fn(),
    onRematchChange: vi.fn(),
    onSubmitRematch: vi.fn(),
    onCheckPrevention: vi.fn(),
    onToggleActionItem: vi.fn(),
    onDismissError: vi.fn(),
  } satisfies Partial<DebriefPanelProps>
  render(
    <DebriefPanel
      exercise={exercise}
      actNumber={actNumber}
      incident={{ title: 'Checkout outage', summary: 'Checkout is failing for shoppers' }}
      {...handlers}
    />
  )
  return handlers
}

function stepNames(): readonly string[] {
  return within(screen.getByRole('list', { name: 'Stages of this outage' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '')
}

describe('DebriefPanel', () => {
  it('shows the stages an act has and waits for the outage to be passed', async () => {
    renderPanel(emptyExerciseState(EXERCISE_ID), 1)

    expect(screen.getByRole('heading', { level: 2, name: 'After the outage' })).toBeInTheDocument()
    expect(stepNames()).toEqual(['1. Outage', '2. Debrief'])
    expect(screen.getByText('1. Outage')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText(/Pass the outage first/)).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it.each([
    [2, ['1. Outage', '2. Debrief', '3. Rematch']],
    [3, ['1. Outage', '2. Debrief', '3. Rematch', '4. Prevention']],
  ])('adds the rematch from Act II and prevention from Act III (act %i)', (actNumber, steps) => {
    renderPanel(emptyExerciseState(EXERCISE_ID), actNumber)
    expect(stepNames()).toEqual(steps)
  })

  it('edits every section of the postmortem, linked to the attempt, and submits it', async () => {
    const user = userEvent.setup()
    const handlers = renderPanel(exerciseAfter([drafted()]))

    expect(screen.getByText('2. Debrief')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('Linked attempt').nextElementSibling).toHaveTextContent('attempt-1')
    expect(screen.getByText(/AI assistants stay off for the postmortem/)).toBeInTheDocument()
    expect(
      screen.getByText(/Blaming a colleague is never an acceptable root cause/)
    ).toBeInTheDocument()
    expect(
      screen.getByText('Is there no sentence that blames a person, a team or a customer?')
    ).toBeInTheDocument()
    expect(screen.getByText(/nothing flagged/)).toBeInTheDocument()
    expect(screen.getByText('14:04 UTC')).toBeInTheDocument()

    const change = (name: string | RegExp, value: string) =>
      fireEvent.change(
        screen.getByRole(name === 'minutes' ? 'spinbutton' : 'textbox', {
          name: name === 'minutes' ? 'Entry 2: minutes after the start' : name,
        }),
        { target: { value } }
      )

    change('Commit SHA (optional)', 'abc')
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({ ...DRAFT, commitSha: 'abc' })
    change('Summary', 'New summary')
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      summary: 'New summary',
    })
    change('User impact and error budget spent', 'New impact')
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({ ...DRAFT, impact: 'New impact' })
    change('minutes', '6')
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      timeline: [DRAFT.timeline[0], { minutesIn: 6, description: 'Alert paged the on-call.' }],
    })
    change('Entry 1: what happened, was seen or was decided', 'Errors began.')
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      timeline: [{ minutesIn: 0, description: 'Errors began.' }, DRAFT.timeline[1]],
    })
    change('Contributing factor 1', 'No probe test.')
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      contributingFactors: ['No probe test.'],
    })
    change('Action item 2', 'Sam: runbook by Friday.')
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      actionItems: ['Kai: add a probe test.', 'Sam: runbook by Friday.'],
    })
    change('Handoff note', 'Nothing pending.')
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      handoffNote: 'Nothing pending.',
    })

    await user.click(screen.getByRole('button', { name: 'Add timeline entry' }))
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      timeline: [...DRAFT.timeline, { minutesIn: 4, description: '' }],
    })
    await user.click(screen.getByRole('button', { name: 'Remove timeline entry 1' }))
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      timeline: [DRAFT.timeline[1]],
    })
    await user.click(screen.getByRole('button', { name: 'Add contributing factor' }))
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      contributingFactors: [...DRAFT.contributingFactors, ''],
    })
    expect(
      screen.queryByRole('button', { name: 'Remove contributing factor 1' })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove action item 1' }))
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      actionItems: ['Sam: update the runbook.'],
    })

    expect(screen.queryByRole('button', { name: /Continue|Close the debrief/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Submit postmortem' }))
    expect(handlers.onSubmitPostmortem).toHaveBeenCalledTimes(1)
    expect(await axeViolations()).toEqual([])
  })

  it('starts a new timeline at minute zero and shows no clock time without the attempt', async () => {
    const user = userEvent.setup()
    const exercise = exerciseAfter([drafted({ ...DRAFT, timeline: [] })])
    const handlers = renderPanel({ ...exercise, phase: { status: 'idle' } })

    expect(screen.queryByText(/UTC$/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add timeline entry' }))
    expect(handlers.onPostmortemChange).toHaveBeenLastCalledWith({
      ...DRAFT,
      timeline: [{ minutesIn: 0, description: '' }],
    })
  })

  it('flags blaming language by section, and shows a refused submission until it is dismissed', async () => {
    const user = userEvent.setup()
    const blaming = exerciseAfter([
      drafted({
        ...DRAFT,
        summary: 'Kai should have checked the port.',
        contributingFactors: ['Human error in review.'],
      }),
      { type: 'postmortem_submit_requested', exerciseId: EXERCISE_ID },
    ])
    const handlers = renderPanel(blaming)

    const check = screen.getByRole('status', { name: 'Blameless language check' })
    expect(within(check).getByText('“should have” in Summary')).toBeInTheDocument()
    expect(within(check).getByText('“human error” in Contributing factors')).toBeInTheDocument()

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(/never a person to blame/)
    await user.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(handlers.onDismissError).toHaveBeenCalledTimes(1)
    expect(await axeViolations()).toEqual([])
  })

  it('locks the form while the postmortem is being checked', () => {
    renderPanel(
      exerciseAfter([drafted(), { type: 'postmortem_submit_requested', exerciseId: EXERCISE_ID }])
    )

    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Summary' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add action item' })).toBeDisabled()
  })

  it('shows failed structure checks beside the rubric and offers no way past them', async () => {
    renderPanel(exerciseAfter([drafted(), checked('failed')]))

    const checks = screen
      .getByRole('heading', { level: 4, name: 'Structure checks' })
      .closest('[role="status"]')
    if (!(checks instanceof HTMLElement)) throw new Error('Expected the structure checks region')
    expect(within(checks).getByText('Structure incomplete')).toBeInTheDocument()
    expect(within(checks).getByText('Not yet')).toBeInTheDocument()
    expect(within(checks).getByText('Lists at least one concrete action item')).toBeInTheDocument()
    expect(within(checks).getByText(/Checked 2026-12-23 14:11 UTC/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit postmortem again' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it.each([
    [1, 'Close the debrief'],
    [2, 'Continue to the rematch'],
  ])(
    'asks for the blameless review before moving on from a passed check (act %i)',
    async (actNumber, buttonName) => {
      const user = userEvent.setup()
      const handlers = renderPanel(exerciseAfter([drafted(), checked('passed')]), actNumber)

      expect(screen.getByText('Structure complete')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: buttonName }))
      expect(handlers.onConfirmReview).not.toHaveBeenCalled()
      const box = screen.getByRole('checkbox', {
        name: /no sentence blames a person, a team or a customer/,
      })
      expect(box).toHaveAccessibleDescription(/tick the box before moving on/)
      expect(await axeViolations()).toEqual([])

      await user.click(box)
      expect(screen.queryByText(/tick the box before moving on/)).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: buttonName }))
      expect(handlers.onConfirmReview).toHaveBeenCalledTimes(1)
    }
  )

  it('hands over a sanitized evidence bundle for the rematch and records the comparison', async () => {
    const user = userEvent.setup()
    const handlers = renderPanel(exerciseAfter([drafted(), checked('passed'), confirmed(2)]), 2)

    expect(screen.getByText('3. Rematch')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText(/The academy never\s+calls an AI model/)).toBeInTheDocument()
    expect(screen.getByText('Your recorded time').nextElementSibling).toHaveTextContent('10:05')

    const bundle = screen.getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Incident evidence for your assistant',
    })
    expect(bundle).toHaveAttribute('readonly')
    expect(bundle.value).toContain('Incident: Checkout outage')
    expect(bundle.value).not.toContain('attempt-1')
    expect(bundle.value).not.toContain(DRAFT.summary)

    fireEvent.change(screen.getByRole('textbox', { name: 'Where the assistant was faster' }), {
      target: { value: 'Logs' },
    })
    expect(handlers.onRematchChange).toHaveBeenLastCalledWith({
      whereAiWasFaster: 'Logs',
      whereAiWasWrong: '',
    })
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Where the assistant was confidently wrong' }),
      { target: { value: 'DNS' } }
    )
    expect(handlers.onRematchChange).toHaveBeenLastCalledWith({
      whereAiWasFaster: '',
      whereAiWasWrong: 'DNS',
    })
    await user.click(screen.getByRole('button', { name: 'Record comparison' }))
    expect(handlers.onSubmitRematch).toHaveBeenCalledTimes(1)

    await user.click(screen.getByText('Your postmortem'))
    expect(screen.getByText(DRAFT.summary)).toBeInTheDocument()
    expect(screen.getByText(SHA)).toBeInTheDocument()
    expect(screen.getByText('Probe test is half written.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Structure checks' })).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Sam: update the runbook.' }))
    expect(handlers.onToggleActionItem).toHaveBeenCalledWith(1, true)
    expect(await axeViolations()).toEqual([])
  })

  it('keeps the clock out of the rematch for a learner who took the outage untimed, and reports a refused comparison', async () => {
    const user = userEvent.setup()
    const exercise = exerciseAfter([
      drafted({ ...DRAFT, commitSha: '', handoffNote: '', actionItems: [''] }),
      checked('passed'),
      confirmed(2),
      { type: 'rematch_submit_requested', exerciseId: EXERCISE_ID },
    ])
    const handlers = renderPanel({ ...exercise, clockPreference: 'untimed' }, 2)

    expect(screen.queryByText('Your recorded time')).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Action items' })).not.toBeInTheDocument()
    expect(screen.queryByText('Commit')).not.toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(/both sides of the comparison/)
    await user.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(handlers.onDismissError).toHaveBeenCalledTimes(1)
  })

  it('locks the comparison while it is being recorded, and hides the bundle when the attempt is gone', () => {
    const exercise = exerciseAfter([
      drafted(),
      checked('passed'),
      confirmed(2),
      {
        type: 'rematch_draft_changed',
        exerciseId: EXERCISE_ID,
        comparison: { whereAiWasFaster: 'Logs', whereAiWasWrong: 'DNS' },
      },
      { type: 'rematch_submit_requested', exerciseId: EXERCISE_ID },
    ])
    renderPanel({ ...exercise, phase: { status: 'idle' } }, 2)

    expect(screen.getByRole('button', { name: 'Recording…' })).toBeDisabled()
    expect(
      screen.queryByRole('textbox', { name: 'Incident evidence for your assistant' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Your recorded time')).not.toBeInTheDocument()
  })

  const atPrevention: readonly AppEvent[] = [drafted(), checked('passed'), confirmed(3), recorded]

  it('checks the prevention status on request and shows the recorded comparison', async () => {
    const user = userEvent.setup()
    const handlers = renderPanel(exerciseAfter(atPrevention))

    expect(screen.getByText('4. Prevention')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('Reading the logs.')).toBeInTheDocument()
    expect(screen.getByText('It named DNS.')).toBeInTheDocument()
    expect(screen.getByText(/never ranked against anyone else/)).toBeInTheDocument()
    expect(
      screen.getByRole('status', { name: 'Prevention verification status' })
    ).toHaveTextContent('Not checked yet.')
    await user.click(screen.getByRole('button', { name: 'Check prevention status' }))
    expect(handlers.onCheckPrevention).toHaveBeenCalledTimes(1)
    expect(await axeViolations()).toEqual([])
  })

  it.each<[PreventionStatus, string, RegExp]>([
    [
      { exerciseId: EXERCISE_ID, status: 'not_submitted' },
      'No commit yet',
      /No prevention commit has been submitted/,
    ],
    [
      { exerciseId: EXERCISE_ID, status: 'pending', ...replayed },
      'Replay pending',
      /Commit abc1234 was submitted 2026-12-23 14:15 UTC\. The outage has not been replayed/,
    ],
    [
      { exerciseId: EXERCISE_ID, status: 'caught', ...replayed, verifiedAt: STARTED_AT + 960_000 },
      'Caught',
      /replayed against commit abc1234 and what you built caught it\. Verified 2026-12-23 14:16 UTC/,
    ],
    [
      { exerciseId: EXERCISE_ID, status: 'missed', ...replayed, verifiedAt: STARTED_AT + 960_000 },
      'Not caught',
      /replayed against commit abc1234 and it got through\. Verified 2026-12-23 14:16 UTC/,
    ],
  ])('shows the commit-linked prevention status %#', async (prevention, badge, text) => {
    renderPanel(exerciseAfter([...atPrevention, loaded(prevention)]))

    const status = screen.getByRole('status', { name: 'Prevention verification status' })
    expect(within(status).getByText(badge)).toBeInTheDocument()
    expect(status).toHaveTextContent(text)
    expect(
      screen.getByRole('button', { name: 'Check prevention status again' })
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('keeps the last known prevention status while checking again and after a failure', async () => {
    const user = userEvent.setup()
    const caught: PreventionStatus = {
      exerciseId: EXERCISE_ID,
      status: 'caught',
      ...replayed,
      verifiedAt: STARTED_AT + 960_000,
    }
    const loading = [
      ...atPrevention,
      loaded(caught),
      { type: 'prevention_status_requested', exerciseId: EXERCISE_ID } as AppEvent,
    ]
    const { unmount } = render(
      <DebriefPanel
        exercise={exerciseAfter(loading)}
        actNumber={3}
        incident={{ title: 'Checkout outage', summary: null }}
        onPostmortemChange={vi.fn()}
        onSubmitPostmortem={vi.fn()}
        onConfirmReview={vi.fn()}
        onRematchChange={vi.fn()}
        onSubmitRematch={vi.fn()}
        onCheckPrevention={vi.fn()}
        onToggleActionItem={vi.fn()}
        onDismissError={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled()
    expect(screen.getByText('Caught')).toBeInTheDocument()
    unmount()

    const handlers = renderPanel(
      exerciseAfter([
        ...loading,
        { type: 'prevention_status_failed', exerciseId: EXERCISE_ID, error: NETWORK_ERROR },
      ])
    )
    expect(screen.getByText('Caught')).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('The API could not be reached.')
    await user.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(handlers.onDismissError).toHaveBeenCalledTimes(1)
    expect(await axeViolations()).toEqual([])
  })

  it('closes the debrief after the postmortem in Act I and after the rematch in Act II', async () => {
    const { unmount } = render(
      <DebriefPanel
        exercise={exerciseAfter([drafted(), checked('passed'), confirmed(1)])}
        actNumber={1}
        incident={{ title: 'Checkout outage', summary: null }}
        onPostmortemChange={vi.fn()}
        onSubmitPostmortem={vi.fn()}
        onConfirmReview={vi.fn()}
        onRematchChange={vi.fn()}
        onSubmitRematch={vi.fn()}
        onCheckPrevention={vi.fn()}
        onToggleActionItem={vi.fn()}
        onDismissError={vi.fn()}
      />
    )
    expect(screen.getAllByText('Debrief complete')).toHaveLength(1)
    expect(screen.getByText(/This debrief is complete/)).toBeInTheDocument()
    expect(screen.queryByText('Your rematch comparison')).not.toBeInTheDocument()
    expect(document.querySelector('[aria-current]')).toBeNull()
    expect(await axeViolations()).toEqual([])
    unmount()

    renderPanel(exerciseAfter([drafted(), checked('passed'), confirmed(2), recorded]), 2)
    expect(
      screen.getByRole('heading', { level: 3, name: 'Your rematch comparison' })
    ).toBeInTheDocument()
    expect(screen.getByText(/Recorded 2026-12-23 14:13 UTC/)).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })
})

describe('HandoffCard', () => {
  it('shows the previous handoff note and the open action items, and marks one done', async () => {
    const user = userEvent.setup()
    const onToggleActionItem = vi.fn()
    render(
      <HandoffCard
        from="Module 1: Pipelines"
        handoff={{
          handoffNote: 'Probe test is half written.',
          openActionItems: [{ index: 1, description: 'Sam: update the runbook.' }],
        }}
        onToggleActionItem={onToggleActionItem}
      />
    )

    expect(
      screen.getByRole('heading', { level: 2, name: 'Carried over from Module 1: Pipelines' })
    ).toBeInTheDocument()
    expect(screen.getByText('Probe test is half written.')).toBeInTheDocument()
    const items = screen.getByRole('group', { name: 'Open action items from your postmortem' })
    await user.click(within(items).getByRole('checkbox', { name: 'Sam: update the runbook.' }))
    expect(onToggleActionItem).toHaveBeenCalledWith(1, true)
    expect(await axeViolations()).toEqual([])
  })

  it('leaves out the part that is empty', () => {
    const { rerender } = render(
      <HandoffCard
        from="Module 1: Pipelines"
        handoff={{ handoffNote: 'Only a note.', openActionItems: [] }}
        onToggleActionItem={vi.fn()}
      />
    )
    expect(screen.queryByRole('group')).not.toBeInTheDocument()

    rerender(
      <HandoffCard
        from="Module 1: Pipelines"
        handoff={{ handoffNote: '', openActionItems: [{ index: 0, description: 'Kai: test.' }] }}
        onToggleActionItem={vi.fn()}
      />
    )
    expect(screen.queryByText('Your handoff note')).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Kai: test.' })).not.toBeChecked()
  })
})
