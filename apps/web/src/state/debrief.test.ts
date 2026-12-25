import { notStarted, replay } from '@sra/domain/attempt'
import type {
  Alert,
  ApiError,
  Attempt,
  AttemptId,
  ExerciseId,
  Message,
  Outcome,
  PreventionStatus,
} from '@sra/domain/contract'
import {
  parseAlertId,
  parseAttemptId,
  parseExerciseId,
  parseLectureId,
  parseMessageId,
  parseStakeholderId,
} from '@sra/domain/ids'
import { err } from '@sra/domain/result'
import { describe, expect, it } from 'vitest'

import type { ApiClient } from '../api/client'
import { createMemoryApiClient, type MemoryApiClientOptions } from '../api/memory'
import { createAppRuntime } from './interpreter'
import {
  emptyPostmortemDraft,
  hydrateAppState,
  parseAppState,
  serializeAppState,
  toPersistedState,
} from './persistence'
import {
  emptyExerciseState,
  findBlameLanguage,
  initialAppState,
  replayAppEvents,
  update,
} from './reducer'
import {
  debriefStepsForAct,
  getExerciseState,
  selectDebriefAttempt,
  selectHandoff,
  selectPostmortemRecord,
  selectRematchBundle,
  selectSavedAttempts,
  selectSavedGradeRecords,
} from './selectors'
import type { AppEvent, AppState, DebriefState, ExerciseState, PostmortemDraft } from './types'

const must = <T>(
  result: { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'err' }
): T => {
  if (result.kind === 'ok') return result.value
  throw new Error('Expected ok fixture')
}

const OUTAGE_ID: ExerciseId = must(parseExerciseId('ex-outage-3-1'))
const NEXT_OUTAGE_ID: ExerciseId = must(parseExerciseId('ex-outage-3-2'))
const PRACTICE_ID: ExerciseId = must(parseExerciseId('ex-practice-3-1'))
const ATTEMPT_ID: AttemptId = must(parseAttemptId('attempt-1'))
const OTHER_ATTEMPT_ID: AttemptId = must(parseAttemptId('attempt-9'))
const STARTED_AT = 1_800_000_000_000
const SHA = 'a'.repeat(40)
const NETWORK_ERROR: ApiError = { code: 'network', message: 'offline' }

const gradedAttempt = (
  outcome: Outcome = 'passed',
  pressure: 'module_final' | 'practice' = 'module_final',
  id: AttemptId = ATTEMPT_ID
): Attempt => ({
  id,
  state: must(
    replay(notStarted(OUTAGE_ID, { pressure }, 'variant-a'), [
      { type: 'started', at: STARTED_AT },
      { type: 'submitted', at: STARTED_AT + 600_000 },
      { type: 'graded', at: STARTED_AT + 601_000, outcome },
    ])
  ),
})

const withAttempt = (attempt: Attempt): AppState =>
  update(initialAppState(), { type: 'attempt_loaded', exerciseId: OUTAGE_ID, attempt }).state

const debriefOf = (state: AppState): DebriefState => getExerciseState(state, OUTAGE_ID).debrief

const DRAFT: PostmortemDraft = {
  summary: 'Checkout returned errors for ten minutes.',
  impact: 'About 300 shoppers could not pay. 12% of the error budget was spent.',
  timeline: [
    { minutesIn: 0, description: 'First failed checkout.' },
    { minutesIn: 4, description: 'Alert paged the on-call.' },
    { minutesIn: 0, description: '  ' },
  ],
  contributingFactors: ['The readiness probe pointed at the wrong port.', ''],
  actionItems: [
    ' Kai: add a probe test. Done when it fails today. Due May 8. ',
    '',
    'Sam: runbook',
  ],
  commitSha: ` ${SHA.toUpperCase()} `,
  handoffNote: 'Probe test is half written.',
}

const run = (state: AppState, events: readonly AppEvent[]): AppState =>
  replayAppEvents(state, events)

const checked = (outcome: Outcome): AppEvent => ({
  type: 'postmortem_checked',
  exerciseId: OUTAGE_ID,
  attemptId: ATTEMPT_ID,
  result: {
    attemptId: ATTEMPT_ID,
    checkedAt: STARTED_AT + 700_000,
    outcome,
    checks: [{ id: 'summary', passed: outcome === 'passed', message: 'Says what happened' }],
  },
})

const drafted = (draft: PostmortemDraft = DRAFT): AppEvent => ({
  type: 'postmortem_draft_changed',
  exerciseId: OUTAGE_ID,
  draft,
})

const confirmed = (actNumber: number): AppEvent => ({
  type: 'postmortem_review_confirmed',
  exerciseId: OUTAGE_ID,
  actNumber,
})

const RECORD = {
  attemptId: ATTEMPT_ID,
  submittedAt: STARTED_AT + 800_000,
  comparison: { whereAiWasFaster: 'Reading logs.', whereAiWasWrong: 'It named DNS.' },
}

const recorded: AppEvent = {
  type: 'rematch_recorded',
  exerciseId: OUTAGE_ID,
  attemptId: ATTEMPT_ID,
  record: RECORD,
}

const CAUGHT: PreventionStatus = {
  exerciseId: OUTAGE_ID,
  status: 'caught',
  commitSha: SHA,
  submittedAt: STARTED_AT + 900_000,
  verifiedAt: STARTED_AT + 950_000,
}

const atRematch = (actNumber: number): AppState =>
  run(withAttempt(gradedAttempt()), [drafted(), checked('passed'), confirmed(actNumber)])

const atPrevention = (): AppState =>
  run(atRematch(3), [
    {
      type: 'rematch_draft_changed',
      exerciseId: OUTAGE_ID,
      comparison: RECORD.comparison,
    },
    recorded,
  ])

describe('debrief stages', () => {
  it('opens the debrief only when a no-AI outage is passed, and keeps it linked to that attempt', () => {
    expect(emptyExerciseState(OUTAGE_ID).debrief).toEqual({ stage: 'outage' })
    expect(debriefOf(withAttempt(gradedAttempt('failed')))).toEqual({ stage: 'outage' })
    expect(debriefOf(withAttempt(gradedAttempt('passed', 'practice')))).toEqual({
      stage: 'outage',
    })

    const opened = withAttempt(gradedAttempt())
    expect(debriefOf(opened)).toEqual({
      stage: 'debrief',
      attemptId: ATTEMPT_ID,
      draft: emptyPostmortemDraft(),
      submit: { status: 'idle' },
      result: null,
      error: null,
    })

    const later = update(opened, {
      type: 'attempt_loaded',
      exerciseId: OUTAGE_ID,
      attempt: gradedAttempt('passed', 'module_final', OTHER_ATTEMPT_ID),
    }).state
    expect(debriefOf(later)).toMatchObject({ stage: 'debrief', attemptId: ATTEMPT_ID })
    expect(selectDebriefAttempt(getExerciseState(later, OUTAGE_ID))).toBeNull()
    expect(selectDebriefAttempt(getExerciseState(opened, OUTAGE_ID))?.id).toBe(ATTEMPT_ID)
    expect(selectDebriefAttempt(emptyExerciseState(OUTAGE_ID))).toBeNull()
  })

  it('opens the debrief when the attempt is graded through submit or a domain event', () => {
    const submitted = update(initialAppState(), {
      type: 'attempt_submitted',
      exerciseId: OUTAGE_ID,
      attempt: gradedAttempt(),
    })
    expect(debriefOf(submitted.state).stage).toBe('debrief')
    expect(submitted.effects.some((effect) => effect.type === 'storage_save')).toBe(true)

    const submittedOnly: Attempt = {
      id: ATTEMPT_ID,
      state: must(
        replay(notStarted(OUTAGE_ID, { pressure: 'module_final' }, 'variant-a'), [
          { type: 'started', at: STARTED_AT },
          { type: 'submitted', at: STARTED_AT + 1 },
        ])
      ),
    }
    const graded = run(withAttempt(submittedOnly), [
      {
        type: 'attempt_domain_event',
        exerciseId: OUTAGE_ID,
        event: { type: 'graded', at: STARTED_AT + 2, outcome: 'passed' },
      },
    ])
    expect(debriefOf(graded).stage).toBe('debrief')
  })

  it('names the steps an act has: rematch from Act II, prevention from Act III', () => {
    expect(debriefStepsForAct(1)).toEqual(['outage', 'debrief'])
    expect(debriefStepsForAct(2)).toEqual(['outage', 'debrief', 'rematch'])
    expect(debriefStepsForAct(3)).toEqual(['outage', 'debrief', 'rematch', 'prevention'])
    expect(debriefStepsForAct(6)).toEqual(['outage', 'debrief', 'rematch', 'prevention'])
  })

  it('ignores debrief events in a stage they do not belong to', () => {
    const idle = initialAppState()
    const events: readonly AppEvent[] = [
      drafted(),
      { type: 'postmortem_submit_requested', exerciseId: OUTAGE_ID },
      checked('passed'),
      confirmed(3),
      { type: 'rematch_draft_changed', exerciseId: OUTAGE_ID, comparison: RECORD.comparison },
      { type: 'rematch_submit_requested', exerciseId: OUTAGE_ID },
      recorded,
      {
        type: 'debrief_request_failed',
        exerciseId: OUTAGE_ID,
        attemptId: ATTEMPT_ID,
        error: NETWORK_ERROR,
      },
      { type: 'prevention_status_requested', exerciseId: OUTAGE_ID },
      { type: 'prevention_status_loaded', exerciseId: OUTAGE_ID, prevention: CAUGHT },
      { type: 'prevention_status_failed', exerciseId: OUTAGE_ID, error: NETWORK_ERROR },
      { type: 'action_item_toggled', exerciseId: OUTAGE_ID, index: 0, done: true },
      { type: 'debrief_error_dismissed', exerciseId: OUTAGE_ID },
    ]
    for (const event of events) {
      expect(update(idle, event)).toEqual({ state: idle, effects: [] })
    }

    const opened = withAttempt(gradedAttempt())
    for (const event of [
      { ...checked('passed'), attemptId: OTHER_ATTEMPT_ID } as AppEvent,
      confirmed(3),
      { type: 'action_item_toggled', exerciseId: OUTAGE_ID, index: 0, done: true } as AppEvent,
      { type: 'debrief_error_dismissed', exerciseId: OUTAGE_ID } as AppEvent,
      {
        type: 'debrief_request_failed',
        exerciseId: OUTAGE_ID,
        attemptId: OTHER_ATTEMPT_ID,
        error: NETWORK_ERROR,
      } as AppEvent,
    ]) {
      expect(update(opened, event)).toEqual({ state: opened, effects: [] })
    }

    const rematch = atRematch(2)
    expect(update(rematch, { ...recorded, attemptId: OTHER_ATTEMPT_ID })).toEqual({
      state: rematch,
      effects: [],
    })
    expect(update(rematch, { type: 'debrief_error_dismissed', exerciseId: OUTAGE_ID })).toEqual({
      state: rematch,
      effects: [],
    })
  })
})

describe('the blameless postmortem', () => {
  it('saves the draft, normalizing timeline minutes', () => {
    const { state, effects } = update(
      withAttempt(gradedAttempt()),
      drafted({
        ...DRAFT,
        timeline: [
          { minutesIn: 2.7, description: 'a' },
          { minutesIn: -3, description: 'b' },
          { minutesIn: Number.NaN, description: 'c' },
        ],
      })
    )
    expect(debriefOf(state)).toMatchObject({
      stage: 'debrief',
      draft: {
        timeline: [
          { minutesIn: 2, description: 'a' },
          { minutesIn: 0, description: 'b' },
          { minutesIn: 0, description: 'c' },
        ],
      },
    })
    expect(effects.map((effect) => effect.type)).toEqual(['storage_save'])
  })

  it('finds each blaming phrase of the rubric in the section it is in', () => {
    expect(findBlameLanguage(DRAFT)).toEqual([])
    expect(
      findBlameLanguage({
        ...DRAFT,
        summary: 'Kai SHOULD HAVE checked. It was human error.',
        impact: 'Support forgot to reply.',
        timeline: [{ minutesIn: 1, description: 'The team failed to roll back.' }],
        contributingFactors: ['A careless review.'],
        actionItems: ['Nobody forgot anything.'],
        handoffNote: 'We should have paged sooner.',
      })
    ).toEqual([
      { section: 'summary', phrase: 'should have' },
      { section: 'summary', phrase: 'human error' },
      { section: 'impact', phrase: 'forgot' },
      { section: 'timeline', phrase: 'failed to' },
      { section: 'contributingFactors', phrase: 'careless' },
      { section: 'actionItems', phrase: 'forgot' },
      { section: 'handoffNote', phrase: 'should have' },
    ])
  })

  it('refuses to submit a postmortem that blames someone or carries a malformed commit SHA', () => {
    const opened = withAttempt(gradedAttempt())
    const submit: AppEvent = { type: 'postmortem_submit_requested', exerciseId: OUTAGE_ID }

    const blaming = update(
      run(opened, [drafted({ ...DRAFT, summary: 'Kai should have checked.' })]),
      submit
    )
    expect(blaming.effects).toEqual([])
    expect(debriefOf(blaming.state)).toMatchObject({
      submit: { status: 'idle' },
      error: { code: 'bad_request', message: expect.stringContaining('never a person to blame') },
    })

    const badSha = update(run(opened, [drafted({ ...DRAFT, commitSha: 'abc123' })]), submit)
    expect(badSha.effects).toEqual([])
    expect(debriefOf(badSha.state)).toMatchObject({
      error: { code: 'bad_request', message: expect.stringContaining('commit SHA') },
    })

    const dismissed = update(badSha.state, {
      type: 'debrief_error_dismissed',
      exerciseId: OUTAGE_ID,
    })
    expect(debriefOf(dismissed.state)).toMatchObject({ error: null })
    expect(debriefOf(run(badSha.state, [drafted()]))).toMatchObject({ error: null })
  })

  it('submits the trimmed sections with clock times from the linked attempt', () => {
    const { state, effects } = update(run(withAttempt(gradedAttempt()), [drafted()]), {
      type: 'postmortem_submit_requested',
      exerciseId: OUTAGE_ID,
    })
    expect(debriefOf(state)).toMatchObject({ submit: { status: 'submitting' }, error: null })
    expect(effects).toEqual([
      {
        type: 'api_submit_postmortem',
        exerciseId: OUTAGE_ID,
        attemptId: ATTEMPT_ID,
        request: {
          summary: DRAFT.summary,
          impact: DRAFT.impact,
          timeline: [
            { at: STARTED_AT, description: 'First failed checkout.' },
            { at: STARTED_AT + 240_000, description: 'Alert paged the on-call.' },
          ],
          contributingFactors: ['The readiness probe pointed at the wrong port.'],
          actionItems: [
            { description: 'Kai: add a probe test. Done when it fails today. Due May 8.' },
            { description: 'Sam: runbook' },
          ],
          commitSha: SHA,
        },
      },
    ])

    for (const event of [
      drafted({ ...DRAFT, summary: 'changed' }),
      { type: 'postmortem_submit_requested', exerciseId: OUTAGE_ID } as AppEvent,
      confirmed(3),
    ]) {
      expect(update(state, event)).toEqual({ state, effects: [] })
    }

    const failed = update(state, {
      type: 'debrief_request_failed',
      exerciseId: OUTAGE_ID,
      attemptId: ATTEMPT_ID,
      error: NETWORK_ERROR,
    })
    expect(failed.effects).toEqual([])
    expect(debriefOf(failed.state)).toMatchObject({
      submit: { status: 'idle' },
      error: NETWORK_ERROR,
    })
  })

  it('leaves the commit out when none was typed, and counts from zero when the attempt is gone', () => {
    const superseded = run(withAttempt(gradedAttempt()), [
      {
        type: 'attempt_loaded',
        exerciseId: OUTAGE_ID,
        attempt: gradedAttempt('failed', 'module_final', OTHER_ATTEMPT_ID),
      },
      drafted({ ...DRAFT, commitSha: '' }),
    ])
    const { effects } = update(superseded, {
      type: 'postmortem_submit_requested',
      exerciseId: OUTAGE_ID,
    })
    expect(effects).toMatchObject([
      {
        type: 'api_submit_postmortem',
        request: { timeline: [{ at: 0 }, { at: 240_000 }] },
      },
    ])
    expect(effects[0]).not.toHaveProperty('request.commitSha')
  })

  it('keeps failed structure feedback while the learner revises, and asks for a new check after a pass is edited', () => {
    const failed = run(withAttempt(gradedAttempt()), [drafted(), checked('failed')])
    expect(debriefOf(failed)).toMatchObject({ result: { outcome: 'failed' } })
    expect(update(failed, confirmed(3))).toEqual({ state: failed, effects: [] })
    expect(debriefOf(run(failed, [drafted({ ...DRAFT, summary: 'More.' })]))).toMatchObject({
      result: { outcome: 'failed' },
    })

    const passed = run(failed, [checked('passed')])
    expect(debriefOf(run(passed, [drafted({ ...DRAFT, summary: 'More.' })]))).toMatchObject({
      result: null,
    })
  })

  it('closes the debrief after the review in Act I, with the action items open', () => {
    const { state, effects } = update(
      run(withAttempt(gradedAttempt()), [drafted(), checked('passed')]),
      confirmed(1)
    )
    expect(effects.map((effect) => effect.type)).toEqual(['storage_save'])
    expect(debriefOf(state)).toMatchObject({
      stage: 'closed',
      attemptId: ATTEMPT_ID,
      rematch: null,
      postmortem: {
        draft: DRAFT,
        result: { outcome: 'passed' },
        actionItems: [
          {
            description: 'Kai: add a probe test. Done when it fails today. Due May 8.',
            status: 'open',
          },
          { description: 'Sam: runbook', status: 'open' },
        ],
      },
    })
    expect(update(state, { type: 'debrief_error_dismissed', exerciseId: OUTAGE_ID })).toEqual({
      state,
      effects: [],
    })
  })
})

describe('the grade records the app state keeps', () => {
  it('records a checked postmortem without a commit when none was typed, and forgets it on reset', () => {
    const state = run(withAttempt(gradedAttempt()), [
      drafted({ ...DRAFT, commitSha: '' }),
      checked('passed'),
    ])

    expect(selectSavedGradeRecords(state)).toEqual([
      {
        component: 'postmortem',
        exerciseId: OUTAGE_ID,
        outcome: 'passed',
        gradedBy: 'api',
        gradedAt: STARTED_AT + 700_000,
      },
    ])
    expect(selectSavedGradeRecords(update(state, { type: 'app_reset' }).state)).toEqual([])
    expect(selectSavedGradeRecords(update(state, { type: 'session_ended' }).state)).toEqual([])
  })

  it('records nothing for a check that answers another attempt', () => {
    const state = run(withAttempt(gradedAttempt()), [
      drafted(),
      {
        type: 'postmortem_checked',
        exerciseId: OUTAGE_ID,
        attemptId: OTHER_ATTEMPT_ID,
        result: {
          attemptId: OTHER_ATTEMPT_ID,
          checkedAt: STARTED_AT,
          outcome: 'passed',
          checks: [],
        },
      },
    ])

    expect(selectSavedGradeRecords(state)).toEqual([])
  })
})

describe('the rematch', () => {
  it('unlocks only after the postmortem review, and only from Act II', () => {
    expect(debriefOf(atRematch(2))).toMatchObject({
      stage: 'rematch',
      preventionFollows: false,
      draft: { whereAiWasFaster: '', whereAiWasWrong: '' },
      submit: { status: 'idle' },
      error: null,
    })
    expect(debriefOf(atRematch(3))).toMatchObject({ stage: 'rematch', preventionFollows: true })
  })

  it('asks for both sides of the comparison before recording it', () => {
    const submit: AppEvent = { type: 'rematch_submit_requested', exerciseId: OUTAGE_ID }
    const oneSided = run(atRematch(2), [
      {
        type: 'rematch_draft_changed',
        exerciseId: OUTAGE_ID,
        comparison: { whereAiWasFaster: 'Reading logs.', whereAiWasWrong: '  ' },
      },
    ])
    const refused = update(oneSided, submit)
    expect(refused.effects).toEqual([])
    expect(debriefOf(refused.state)).toMatchObject({
      error: { code: 'bad_request', message: expect.stringContaining('both sides') },
    })
    expect(
      debriefOf(run(refused.state, [{ type: 'debrief_error_dismissed', exerciseId: OUTAGE_ID }]))
    ).toMatchObject({ error: null })

    const emptyFaster = update(
      run(atRematch(2), [
        {
          type: 'rematch_draft_changed',
          exerciseId: OUTAGE_ID,
          comparison: { whereAiWasFaster: '', whereAiWasWrong: 'It named DNS.' },
        },
      ]),
      submit
    )
    expect(emptyFaster.effects).toEqual([])
  })

  it('records the comparison, then closes in Act II and moves to prevention from Act III', () => {
    const drafted2 = run(atRematch(2), [
      {
        type: 'rematch_draft_changed',
        exerciseId: OUTAGE_ID,
        comparison: { whereAiWasFaster: ' Reading logs. ', whereAiWasWrong: ' It named DNS. ' },
      },
    ])
    const submitting = update(drafted2, { type: 'rematch_submit_requested', exerciseId: OUTAGE_ID })
    expect(submitting.effects).toEqual([
      {
        type: 'api_submit_rematch',
        exerciseId: OUTAGE_ID,
        attemptId: ATTEMPT_ID,
        request: RECORD.comparison,
      },
    ])
    for (const event of [
      { type: 'rematch_submit_requested', exerciseId: OUTAGE_ID } as AppEvent,
      {
        type: 'rematch_draft_changed',
        exerciseId: OUTAGE_ID,
        comparison: RECORD.comparison,
      } as AppEvent,
    ]) {
      expect(update(submitting.state, event)).toEqual({ state: submitting.state, effects: [] })
    }

    const failed = update(submitting.state, {
      type: 'debrief_request_failed',
      exerciseId: OUTAGE_ID,
      attemptId: ATTEMPT_ID,
      error: NETWORK_ERROR,
    })
    expect(debriefOf(failed.state)).toMatchObject({
      stage: 'rematch',
      submit: { status: 'idle' },
      error: NETWORK_ERROR,
    })

    expect(debriefOf(run(submitting.state, [recorded]))).toMatchObject({
      stage: 'closed',
      rematch: RECORD,
    })
    expect(debriefOf(atPrevention())).toMatchObject({
      stage: 'prevention',
      rematch: RECORD,
      check: { status: 'idle' },
    })
  })

  it('builds an evidence bundle from alerts and the incident room, without anything of the learner', () => {
    const alert = (name: string, firedAt: number, description: string): Alert => ({
      id: must(parseAlertId(`alert-${name}`)),
      name,
      labels: { alertname: name, variant: 'variant-a' },
      annotations: { summary: `${name} is firing`, description },
      severity: 'critical',
      status: 'firing',
      source: 'scripted',
      firedAt,
    })
    const message = (id: string, at: number, sender: Message['sender'], body: string): Message => ({
      id: must(parseMessageId(id)),
      at,
      sender,
      body,
    })
    const base = gradedAttempt()
    if (base.state.status !== 'graded') throw new Error('Expected a graded attempt')
    const attempt: Attempt = {
      id: base.id,
      state: {
        ...base.state,
        alerts: [
          alert('LatencyHigh', STARTED_AT + 180_000, ''),
          alert('CheckoutErrors', STARTED_AT - 5_000, '5xx above 2%'),
        ],
        messages: [
          message('m-2', STARTED_AT + 120_000, { kind: 'learner' }, 'I think it is the probe port'),
        ],
      },
    }
    const exercise: ExerciseState = {
      ...getExerciseState(withAttempt(attempt), OUTAGE_ID),
      draftNote: 'my private notes',
      room: {
        ...emptyExerciseState(OUTAGE_ID).room,
        scriptedMessages: [
          message(
            'm-1',
            STARTED_AT + 61_000,
            {
              kind: 'stakeholder',
              id: must(parseStakeholderId('taylor-brooks')),
              name: 'Taylor Brooks',
              role: 'Support Lead',
            },
            'Customers report errors.'
          ),
          message('m-0', STARTED_AT, { kind: 'system' }, 'Incident room opened.'),
        ],
      },
    }
    const incident = { title: 'Checkout outage', summary: 'Checkout is failing for shoppers' }

    const bundle = selectRematchBundle(exercise, incident)
    expect(bundle).toContain('Incident: Checkout outage\nCheckout is failing for shoppers')
    expect(bundle).toContain(
      [
        'Alerts (time after the incident began)',
        '- +0 min [critical] CheckoutErrors: CheckoutErrors is firing 5xx above 2%',
        '- +3 min [critical] LatencyHigh: LatencyHigh is firing',
      ].join('\n')
    )
    expect(bundle).toContain(
      [
        'Incident room (time after the incident began)',
        '- +0 min System: Incident room opened.',
        '- +1 min Taylor Brooks (Support Lead): Customers report errors.',
      ].join('\n')
    )
    for (const secret of ['probe port', 'private notes', ATTEMPT_ID, 'variant-a']) {
      expect(bundle).not.toContain(secret)
    }

    const inHistory: ExerciseState = {
      ...exercise,
      phase: { status: 'idle' },
      history: [gradedAttempt()],
    }
    const quiet = selectRematchBundle(inHistory, { title: 'Act final', summary: null })
    expect(quiet).toContain('Incident: Act final\n\nAlerts')
    expect(quiet).toContain('- No alerts fired.')
    expect(quiet).toContain('- Nobody wrote in the incident room.')

    expect(selectRematchBundle(emptyExerciseState(OUTAGE_ID), incident)).toBeNull()
    expect(
      selectRematchBundle(
        {
          ...exercise,
          phase: {
            status: 'active',
            attempt: {
              id: ATTEMPT_ID,
              state: notStarted(OUTAGE_ID, { pressure: 'module_final' }, 'v'),
            },
            pause: { status: 'running', totalPausedMs: 0 },
          },
        },
        incident
      )
    ).toBeNull()
  })
})

describe('prevention and continuity', () => {
  it('loads the prevention status and keeps the last known one through a reload or a failure', () => {
    const request: AppEvent = { type: 'prevention_status_requested', exerciseId: OUTAGE_ID }
    const loading = update(atPrevention(), request)
    expect(loading.effects).toEqual([{ type: 'api_get_prevention_status', exerciseId: OUTAGE_ID }])
    expect(debriefOf(loading.state)).toMatchObject({ check: { status: 'loading', previous: null } })
    expect(update(loading.state, request)).toEqual({ state: loading.state, effects: [] })

    const firstFailure = run(loading.state, [
      { type: 'prevention_status_failed', exerciseId: OUTAGE_ID, error: NETWORK_ERROR },
    ])
    expect(debriefOf(firstFailure)).toMatchObject({
      check: { status: 'error', error: NETWORK_ERROR, previous: null },
    })
    expect(
      debriefOf(run(firstFailure, [{ type: 'debrief_error_dismissed', exerciseId: OUTAGE_ID }]))
    ).toMatchObject({ check: { status: 'idle' } })

    const loaded = update(firstFailure, {
      type: 'prevention_status_loaded',
      exerciseId: OUTAGE_ID,
      prevention: CAUGHT,
    })
    expect(loaded.effects.map((effect) => effect.type)).toEqual(['storage_save'])
    expect(debriefOf(loaded.state)).toMatchObject({
      check: { status: 'loaded', prevention: CAUGHT },
    })
    expect(
      update(loaded.state, { type: 'debrief_error_dismissed', exerciseId: OUTAGE_ID })
    ).toEqual({ state: loaded.state, effects: [] })

    const reloading = run(loaded.state, [request])
    expect(debriefOf(reloading)).toMatchObject({ check: { status: 'loading', previous: CAUGHT } })
    const failedAgain = run(reloading, [
      { type: 'prevention_status_failed', exerciseId: OUTAGE_ID, error: NETWORK_ERROR },
    ])
    expect(debriefOf(failedAgain)).toMatchObject({ check: { status: 'error', previous: CAUGHT } })
    expect(
      debriefOf(run(failedAgain, [{ type: 'debrief_error_dismissed', exerciseId: OUTAGE_ID }]))
    ).toMatchObject({ check: { status: 'loaded', prevention: CAUGHT } })
  })

  it('carries the handoff note and the open action items forward, and drops an item once done', () => {
    expect(selectHandoff(initialAppState(), OUTAGE_ID)).toBeNull()
    expect(selectHandoff(withAttempt(gradedAttempt()), OUTAGE_ID)).toBeNull()
    expect(selectPostmortemRecord({ stage: 'outage' })).toBeNull()

    const prevention = atPrevention()
    expect(selectHandoff(prevention, OUTAGE_ID)).toEqual({
      handoffNote: 'Probe test is half written.',
      openActionItems: [
        { index: 0, description: 'Kai: add a probe test. Done when it fails today. Due May 8.' },
        { index: 1, description: 'Sam: runbook' },
      ],
    })
    expect(selectHandoff(prevention, NEXT_OUTAGE_ID)).toBeNull()

    const toggle = (index: number, done: boolean): AppEvent => ({
      type: 'action_item_toggled',
      exerciseId: OUTAGE_ID,
      index,
      done,
    })
    const firstDone = update(prevention, toggle(0, true))
    expect(firstDone.effects.map((effect) => effect.type)).toEqual(['storage_save'])
    expect(selectHandoff(firstDone.state, OUTAGE_ID)?.openActionItems).toEqual([
      { index: 1, description: 'Sam: runbook' },
    ])
    for (const event of [toggle(0, true), toggle(7, true), toggle(1, false)]) {
      expect(update(firstDone.state, event)).toEqual({ state: firstDone.state, effects: [] })
    }
    expect(
      selectHandoff(run(firstDone.state, [toggle(0, false)]), OUTAGE_ID)?.openActionItems
    ).toHaveLength(2)

    const nothingLeft = run(
      run(withAttempt(gradedAttempt()), [
        drafted({ ...DRAFT, handoffNote: ' ' }),
        checked('passed'),
        confirmed(1),
      ]),
      [toggle(0, true), toggle(1, true)]
    )
    expect(selectHandoff(nothingLeft, OUTAGE_ID)).toBeNull()
    expect(selectHandoff(run(atRematch(2), [toggle(0, true), toggle(1, true)]), OUTAGE_ID)).toEqual(
      { handoffNote: 'Probe test is half written.', openActionItems: [] }
    )
  })
})

describe('debrief persistence', () => {
  const roundTrip = (state: AppState): AppState =>
    hydrateAppState(must(parseAppState(serializeAppState(toPersistedState(state)))))

  it('round-trips every stage and drops in-flight requests and errors', () => {
    const debriefing = run(withAttempt(gradedAttempt()), [drafted(), checked('failed')])
    const submitting = update(debriefing, {
      type: 'postmortem_submit_requested',
      exerciseId: OUTAGE_ID,
    }).state
    expect(debriefOf(roundTrip(submitting))).toEqual(debriefOf(debriefing))

    const rematch = atRematch(3)
    const rematchRefused = update(rematch, {
      type: 'rematch_submit_requested',
      exerciseId: OUTAGE_ID,
    }).state
    expect(debriefOf(roundTrip(rematchRefused))).toEqual(debriefOf(rematch))

    const prevention = atPrevention()
    expect(debriefOf(roundTrip(prevention))).toEqual(debriefOf(prevention))

    const loaded = run(prevention, [
      { type: 'prevention_status_loaded', exerciseId: OUTAGE_ID, prevention: CAUGHT },
    ])
    expect(debriefOf(roundTrip(loaded))).toEqual(debriefOf(loaded))
    const reloading = run(loaded, [{ type: 'prevention_status_requested', exerciseId: OUTAGE_ID }])
    expect(debriefOf(roundTrip(reloading))).toEqual(debriefOf(loaded))
    const failed = run(reloading, [
      { type: 'prevention_status_failed', exerciseId: OUTAGE_ID, error: NETWORK_ERROR },
    ])
    expect(debriefOf(roundTrip(failed))).toEqual(debriefOf(loaded))

    const closed = run(atRematch(2), [recorded])
    expect(debriefOf(roundTrip(closed))).toEqual(debriefOf(closed))

    const waiting = withAttempt(gradedAttempt('failed'))
    expect(debriefOf(roundTrip(waiting))).toEqual({ stage: 'outage' })
  })

  it('opens the debrief for a save written before debriefs existed, when its outage was passed', () => {
    const { exercises, ...rest } = toPersistedState(withAttempt(gradedAttempt()))
    const older = {
      ...rest,
      exercises: exercises.map((exercise) => ({ ...exercise, debrief: undefined })),
    }
    const hydrated = hydrateAppState(must(parseAppState(JSON.stringify(older))))
    expect(debriefOf(hydrated)).toMatchObject({
      stage: 'debrief',
      attemptId: ATTEMPT_ID,
      draft: emptyPostmortemDraft(),
    })

    const practice = toPersistedState(
      update(initialAppState(), {
        type: 'draft_note_changed',
        exerciseId: PRACTICE_ID,
        note: 'x',
      }).state
    )
    expect(
      getExerciseState(hydrateAppState(must(parseAppState(JSON.stringify(practice)))), PRACTICE_ID)
        .debrief
    ).toEqual({ stage: 'outage' })
  })
})

describe('the debrief against the in-memory ApiClient', () => {
  const start = async (api: ApiClient) => {
    const runtime = createAppRuntime({ env: { api, storage: undefined } })
    await runtime.dispatch({ type: 'attempt_start_requested', exerciseId: OUTAGE_ID })
    await runtime.dispatch({ type: 'attempt_submit_requested', exerciseId: OUTAGE_ID })
    return runtime
  }

  const memoryApi = (prevention: readonly PreventionStatus[] = []): ApiClient => {
    let now = STARTED_AT
    return createMemoryApiClient({
      exercises: [{ id: OUTAGE_ID, policy: { pressure: 'module_final' }, variants: ['variant-a'] }],
      prevention,
      now: () => {
        now += 1_000
        return now
      },
    })
  }

  it('moves from the outage through debrief and rematch to a verified prevention status', async () => {
    const runtime = await start(memoryApi([CAUGHT]))
    const debrief = () => debriefOf(runtime.getState())
    expect(debrief().stage).toBe('debrief')

    await runtime.dispatch(drafted({ ...DRAFT, actionItems: [''] }))
    await runtime.dispatch({ type: 'postmortem_submit_requested', exerciseId: OUTAGE_ID })
    expect(debrief()).toMatchObject({
      stage: 'debrief',
      submit: { status: 'idle' },
      result: { outcome: 'failed' },
    })

    await runtime.dispatch(drafted())
    await runtime.dispatch({ type: 'postmortem_submit_requested', exerciseId: OUTAGE_ID })
    expect(debrief()).toMatchObject({ stage: 'debrief', result: { outcome: 'passed' } })

    await runtime.dispatch(confirmed(3))
    expect(debrief().stage).toBe('rematch')

    await runtime.dispatch({
      type: 'rematch_draft_changed',
      exerciseId: OUTAGE_ID,
      comparison: RECORD.comparison,
    })
    await runtime.dispatch({ type: 'rematch_submit_requested', exerciseId: OUTAGE_ID })
    expect(debrief()).toMatchObject({
      stage: 'prevention',
      rematch: { comparison: RECORD.comparison },
    })

    await runtime.dispatch({ type: 'prevention_status_requested', exerciseId: OUTAGE_ID })
    expect(debrief()).toMatchObject({ check: { status: 'loaded', prevention: CAUGHT } })
  })

  it('saves every postmortem and lecture-quiz grade, so a client built after a reload lists what the first one did', async () => {
    const lectureId = must(parseLectureId('lecture-3-1-1'))
    const ticking = (): (() => number) => {
      let now = STARTED_AT
      return () => {
        now += 1_000
        return now
      }
    }
    const options: MemoryApiClientOptions = {
      exercises: [{ id: OUTAGE_ID, policy: { pressure: 'module_final' }, variants: ['variant-a'] }],
      quizzes: [
        {
          lectureId,
          questions: [
            {
              id: 'q-1',
              prompt: 'What is an SLO?',
              options: [
                { id: 'opt-a', label: 'A target over an SLI' },
                { id: 'opt-b', label: 'A deploy freeze' },
              ],
              correctOptionId: 'opt-a',
              explanation: 'An SLO is a reliability target over an SLI.',
            },
          ],
        },
      ],
    }
    const before = createMemoryApiClient({ ...options, now: ticking() })
    const runtime = await start(before)

    await runtime.dispatch(drafted({ ...DRAFT, actionItems: [''] }))
    await runtime.dispatch({ type: 'postmortem_submit_requested', exerciseId: OUTAGE_ID })
    await runtime.dispatch(drafted())
    await runtime.dispatch({ type: 'postmortem_submit_requested', exerciseId: OUTAGE_ID })
    await runtime.dispatch({
      type: 'lecture_quiz_answer_selected',
      lectureId,
      questionId: 'q-1',
      optionId: 'opt-a',
    })
    await runtime.dispatch({ type: 'lecture_quiz_submit_requested', lectureId })

    const reloaded = hydrateAppState(
      must(parseAppState(serializeAppState(toPersistedState(runtime.getState()))))
    )
    expect(selectSavedGradeRecords(reloaded)).toEqual([
      {
        component: 'postmortem',
        exerciseId: OUTAGE_ID,
        outcome: 'failed',
        commitSha: SHA,
        gradedBy: 'api',
        gradedAt: expect.any(Number),
      },
      {
        component: 'postmortem',
        exerciseId: OUTAGE_ID,
        outcome: 'passed',
        commitSha: SHA,
        gradedBy: 'api',
        gradedAt: expect.any(Number),
      },
      {
        component: 'lecture_quiz',
        lectureId,
        outcome: 'passed',
        gradedBy: 'api',
        gradedAt: expect.any(Number),
      },
    ])

    const after = createMemoryApiClient({
      ...options,
      now: ticking(),
      attempts: selectSavedAttempts(reloaded),
      savedGradeRecords: selectSavedGradeRecords(reloaded),
    })
    const listed = must(await before.listGradeRecords()).grades
    expect(listed.map((record) => record.component)).toEqual([
      'outage',
      'postmortem',
      'postmortem',
      'lecture_quiz',
    ])
    expect(must(await after.listGradeRecords()).grades).toEqual(listed)
  })

  it('reports API failures at each step without losing the stage', async () => {
    const working = memoryApi()
    const failing: ApiClient = {
      ...working,
      submitPostmortem: async () => err(NETWORK_ERROR),
      submitRematch: async () => err(NETWORK_ERROR),
      getPreventionStatus: async () => err(NETWORK_ERROR),
    }
    const runtime = await start(failing)
    await runtime.dispatch(drafted())
    await runtime.dispatch({ type: 'postmortem_submit_requested', exerciseId: OUTAGE_ID })
    expect(debriefOf(runtime.getState())).toMatchObject({
      stage: 'debrief',
      submit: { status: 'idle' },
      error: NETWORK_ERROR,
    })

    const rematch = createAppRuntime({
      env: { api: failing, storage: undefined },
      initialState: atRematch(3),
    })
    await rematch.dispatch({
      type: 'rematch_draft_changed',
      exerciseId: OUTAGE_ID,
      comparison: RECORD.comparison,
    })
    await rematch.dispatch({ type: 'rematch_submit_requested', exerciseId: OUTAGE_ID })
    expect(debriefOf(rematch.getState())).toMatchObject({ stage: 'rematch', error: NETWORK_ERROR })

    const prevention = createAppRuntime({
      env: { api: failing, storage: undefined },
      initialState: atPrevention(),
    })
    await prevention.dispatch({ type: 'prevention_status_requested', exerciseId: OUTAGE_ID })
    expect(debriefOf(prevention.getState())).toMatchObject({
      stage: 'prevention',
      check: { status: 'error', error: NETWORK_ERROR },
    })
  })
})
