import type { HumorBank } from '@sra/content/schema'
import { notStarted, replay, type AttemptEvent } from '@sra/domain/attempt'
import type { Attempt, AttemptId, ExerciseId, Message, Pressure } from '@sra/domain/contract'
import {
  parseAttemptId,
  parseExerciseId,
  parseMessageId,
  parseStakeholderId,
} from '@sra/domain/ids'
import { isOk, type Result } from '@sra/domain/result'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { emptyExerciseState, emptyRoomState, type ExerciseState } from '../state'
import { axeViolations } from '../test/axe'
import { IncidentRoom } from './IncidentRoom'

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected ok test fixture')
  return result.value
}

const EXERCISE_ID: ExerciseId = must(parseExerciseId('outage-room-1'))
const ATTEMPT_ID: AttemptId = must(parseAttemptId('attempt-1'))
const STARTED_AT = Date.UTC(2026, 11, 23, 14, 0, 0)

const SYSTEM_OPENED: Message = {
  id: must(parseMessageId('scripted-open')),
  at: STARTED_AT,
  sender: { kind: 'system' },
  body: 'Incident room opened.',
}

const TAYLOR_REPORT: Message = {
  id: must(parseMessageId('scripted-taylor')),
  at: STARTED_AT + 1_000,
  sender: {
    kind: 'stakeholder',
    id: must(parseStakeholderId('taylor-brooks')),
    name: 'Taylor Brooks',
    role: 'Support Lead',
  },
  body: 'Customers are reporting 500s on checkout.',
}

const LEARNER_UPDATE: Message = {
  id: must(parseMessageId('msg-learner-1')),
  at: STARTED_AT + 30_000,
  sender: { kind: 'learner' },
  body: 'Investigating elevated checkout 5xx responses.',
  statusUpdate: { status: 'investigating' },
}

const TEST_HUMOR_BANK: HumorBank = {
  entries: [
    {
      id: 'calm-graphs',
      moment: 'incident_resolved',
      speaker: 'Kai Nakamura',
      role: 'Senior SRE',
      line: 'The graphs are flat again.',
      altText: 'Kai notes with relief that the monitoring graphs have returned to normal.',
    },
    {
      id: 'all-clear-coffee',
      moment: 'status_all_clear',
      speaker: 'Alex Chen',
      role: 'Software Engineer',
      line: 'Status page is green. Bringing coffee to the review.',
      altText: 'Alex celebrates the green status page and offers coffee for the postmortem.',
    },
  ],
}

function buildExercise(
  options: {
    readonly pressure?: Pressure
    readonly attemptStatus?: 'running' | 'submitted' | 'graded'
    readonly paused?: boolean
    readonly apiMessages?: readonly Message[]
    readonly scriptedMessages?: readonly Message[]
    readonly symptomCleared?: boolean
    readonly roomError?: ExerciseState['room']['error']
    readonly posting?: boolean
  } = {}
): ExerciseState {
  const pressure = options.pressure ?? 'module_final'
  const policy =
    pressure === 'act_final' ? { pressure: 'act_final' as const, restartLimit: 2 } : { pressure }
  const events: AttemptEvent[] = [{ type: 'started', at: STARTED_AT }]
  if (options.attemptStatus === 'submitted' || options.attemptStatus === 'graded') {
    events.push({ type: 'submitted', at: STARTED_AT + 120_000 })
  }
  if (options.attemptStatus === 'graded') {
    events.push({ type: 'graded', at: STARTED_AT + 121_000, outcome: 'passed' })
  }
  const state = must(replay(notStarted(EXERCISE_ID, policy, 'variant-a'), events))
  if (state.status === 'not_started') throw new Error('Expected started attempt')
  const attempt: Attempt = {
    id: ATTEMPT_ID,
    state: {
      ...state,
      messages: options.apiMessages ?? [],
    },
  }
  return {
    ...emptyExerciseState(EXERCISE_ID),
    phase: {
      status: 'active',
      attempt,
      pause: options.paused
        ? { status: 'paused', pausedAt: STARTED_AT + 15_000, totalPausedMs: 0 }
        : { status: 'running', totalPausedMs: 0 },
    },
    room: {
      ...emptyRoomState(),
      scriptedMessages: options.scriptedMessages ?? [SYSTEM_OPENED, TAYLOR_REPORT],
      symptomCleared: options.symptomCleared ?? false,
      error: options.roomError ?? null,
      post: options.posting ? { status: 'posting' } : { status: 'idle' },
    },
  }
}

describe('IncidentRoom', () => {
  it('renders chronological system, stakeholder, and learner messages with names, roles, timestamps, and status badges', async () => {
    const exercise = buildExercise({
      scriptedMessages: [SYSTEM_OPENED, TAYLOR_REPORT],
      apiMessages: [LEARNER_UPDATE],
    })

    render(
      <IncidentRoom
        exercise={exercise}
        pressure="module_final"
        humorBank={TEST_HUMOR_BANK}
        onPostMessage={vi.fn()}
      />
    )

    expect(screen.getByRole('heading', { level: 2, name: 'Incident room' })).toBeInTheDocument()
    expect(screen.getByText('Status page: Investigating')).toBeInTheDocument()
    expect(screen.getByText('3 messages')).toBeInTheDocument()

    const list = screen.getByRole('list', { name: 'Incident room timeline' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)

    expect(within(items[0]!).getByText('System')).toBeInTheDocument()
    expect(within(items[0]!).getByText('14:00:00 UTC')).toBeInTheDocument()

    expect(within(items[1]!).getByText('Taylor Brooks')).toBeInTheDocument()
    expect(within(items[1]!).getByText('Support Lead')).toBeInTheDocument()
    expect(within(items[1]!).getByText('14:00:01 UTC')).toBeInTheDocument()

    expect(within(items[2]!).getByText('You')).toBeInTheDocument()
    expect(within(items[2]!).getByText('On-call')).toBeInTheDocument()
    expect(within(items[2]!).getByText('Status: Investigating')).toBeInTheDocument()
    expect(within(items[2]!).getByText('14:00:30 UTC')).toBeInTheDocument()

    expect(await axeViolations()).toEqual([])
  })

  it('validates and posts plain room replies and structured status-page updates via keyboard', async () => {
    const user = userEvent.setup()
    const onPostMessage = vi.fn()

    render(
      <IncidentRoom
        exercise={buildExercise()}
        pressure="practice"
        humorBank={TEST_HUMOR_BANK}
        onPostMessage={onPostMessage}
      />
    )

    // Blank submission shows inline validation error without calling onPostMessage
    await user.click(screen.getByRole('button', { name: 'Send message' }))
    expect(screen.getByText('Enter a message to post to the incident room.')).toBeInTheDocument()
    expect(onPostMessage).not.toHaveBeenCalled()

    const replyInput = screen.getByRole('textbox', { name: 'Room message' })
    await user.type(replyInput, 'Checking checkout deployment history.')
    await user.click(screen.getByRole('button', { name: 'Send message' }))

    expect(onPostMessage).toHaveBeenNthCalledWith(1, 'Checking checkout deployment history.')
    expect(replyInput).toHaveValue('')

    // Status-page composer validates blank summary and posts structured status updates
    await user.click(screen.getByRole('button', { name: 'Publish status update' }))
    expect(
      screen.getByText('Enter a customer-facing summary for the status-page update.')
    ).toBeInTheDocument()

    const statusSelect = screen.getByLabelText('Status')
    await user.selectOptions(statusSelect, 'identified')
    const summaryInput = screen.getByRole('textbox', { name: 'Status-page summary' })
    await user.type(summaryInput, 'Identified faulty coupon validation in checkout v2.4.1.')
    await user.click(screen.getByRole('button', { name: 'Publish status update' }))

    expect(onPostMessage).toHaveBeenNthCalledWith(
      2,
      'Identified faulty coupon validation in checkout v2.4.1.',
      { status: 'identified' }
    )
    expect(summaryInput).toHaveValue('')
    expect(await axeViolations()).toEqual([])
  })

  it('announces incoming stakeholder messages politely without stealing focus', async () => {
    const user = userEvent.setup()
    const initial = buildExercise({ scriptedMessages: [SYSTEM_OPENED] })
    const { rerender } = render(
      <IncidentRoom
        exercise={initial}
        pressure="module_final"
        humorBank={TEST_HUMOR_BANK}
        onPostMessage={vi.fn()}
      />
    )

    const replyInput = screen.getByRole('textbox', { name: 'Room message' })
    await user.click(replyInput)
    expect(replyInput).toHaveFocus()

    const updated = buildExercise({ scriptedMessages: [SYSTEM_OPENED, TAYLOR_REPORT] })
    rerender(
      <IncidentRoom
        exercise={updated}
        pressure="module_final"
        humorBank={TEST_HUMOR_BANK}
        onPostMessage={vi.fn()}
      />
    )

    expect(screen.getByRole('log', { name: 'Incident room notifications' })).toHaveTextContent(
      'Taylor Brooks (Support Lead): Customers are reporting 500s on checkout.'
    )
    expect(replyInput).toHaveFocus()
  })

  it('keeps closing humor hidden during active outages, collapsed by default on finals, and shows required plain-text description when opened', async () => {
    const user = userEvent.setup()

    // Active unresolved outage: no closing humor shown
    const { rerender } = render(
      <IncidentRoom
        exercise={buildExercise({ pressure: 'module_final', symptomCleared: false })}
        pressure="module_final"
        humorBank={TEST_HUMOR_BANK}
        onPostMessage={vi.fn()}
      />
    )
    expect(
      screen.queryByRole('complementary', { name: 'Optional closing note' })
    ).not.toBeInTheDocument()

    // Resolved + symptom cleared on a final: optional disclosure starts collapsed to protect readability
    const resolvedMessage: Message = {
      id: must(parseMessageId('msg-resolved')),
      at: STARTED_AT + 90_000,
      sender: { kind: 'learner' },
      body: 'Checkout error rate back to baseline.',
      statusUpdate: { status: 'resolved' },
    }
    rerender(
      <IncidentRoom
        exercise={buildExercise({
          pressure: 'module_final',
          symptomCleared: true,
          apiMessages: [resolvedMessage],
        })}
        pressure="module_final"
        humorBank={TEST_HUMOR_BANK}
        onPostMessage={vi.fn()}
      />
    )
    const toggle = screen.getByRole('button', { name: 'Show closing note' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/Plain-text description:/)).not.toBeInTheDocument()

    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Hide closing note' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(
      screen.getByText('Status page is green. Bringing coffee to the review.')
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /Alex celebrates the green status page and offers coffee for the postmortem\./
      )
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    // Submitted practice attempt shows closing humor expanded by default and read-only notice
    rerender(
      <IncidentRoom
        exercise={buildExercise({
          pressure: 'practice',
          attemptStatus: 'graded',
        })}
        pressure="practice"
        humorBank={TEST_HUMOR_BANK}
        onPostMessage={vi.fn()}
      />
    )
    expect(screen.getByText(/Incident room is read-only after submission/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send message' })).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('renders error banners with dismiss control, paused notice, and empty state cleanly', async () => {
    const user = userEvent.setup()
    const onDismissError = vi.fn()

    render(
      <IncidentRoom
        exercise={buildExercise({
          pressure: 'practice',
          paused: true,
          scriptedMessages: [],
          roomError: { code: 'network', message: 'Could not send message.' },
        })}
        pressure="practice"
        humorBank={null}
        onPostMessage={vi.fn()}
        onDismissError={onDismissError}
      />
    )

    expect(screen.getByText('No incident room messages yet.')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Incident timeline is paused. Stakeholder timers are stopped until you resume.'
      )
    ).toBeInTheDocument()

    const alert = screen.getByRole('alert')
    expect(within(alert).getByText('Could not send message.')).toBeInTheDocument()
    await user.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(onDismissError).toHaveBeenCalledTimes(1)
    expect(await axeViolations()).toEqual([])
  })
})
