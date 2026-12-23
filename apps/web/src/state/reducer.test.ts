import { notStarted, transition, type AlertDetails } from '@sra/domain/attempt'
import type { Attempt, AttemptId, ExerciseId, Learner, MeResponse } from '@sra/domain/contract'
import { parseAlertId, parseAttemptId, parseExerciseId, parseLearnerId } from '@sra/domain/ids'
import { seedFromKey } from '@sra/domain/random'
import { describe, expect, it } from 'vitest'

import { emptyExerciseState, initialAppState, replayAppEvents, update } from './reducer'
import {
  canPauseExercise,
  canRestartExercise,
  getExerciseState,
  selectActiveAttempt,
  selectEffectiveElapsedMs,
} from './selectors'
import type { AppEvent, AppState } from './types'

const must = <T>(
  result: { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'err' }
): T => {
  if (result.kind === 'ok') return result.value
  throw new Error('Expected ok fixture')
}

const PRACTICE_ID: ExerciseId = must(parseExerciseId('ex-practice-1'))
const MODULE_FINAL_ID: ExerciseId = must(parseExerciseId('ex-outage-1'))
const ACT_FINAL_ID: ExerciseId = must(parseExerciseId('ex-act-final-1'))
const ATTEMPT_1_ID: AttemptId = must(parseAttemptId('attempt-1'))
const ATTEMPT_2_ID: AttemptId = must(parseAttemptId('attempt-2'))

const scriptedAlert = (name: string): AlertDetails => ({
  id: must(parseAlertId(`alert-${name}`)),
  name,
  labels: { alertname: name },
  annotations: { summary: name, description: '' },
  severity: 'warning',
  source: 'scripted',
})

const LEARNER: Learner = {
  id: must(parseLearnerId('learner-1')),
  displayName: 'Ada Lovelace',
  seed: seedFromKey('learner-1'),
}

const ME_RESPONSE: MeResponse = {
  learner: LEARNER,
  grades: [{ exerciseId: PRACTICE_ID, outcome: 'passed' }],
}

const runningAttempt = (
  id: AttemptId,
  exerciseId: ExerciseId,
  pressure: 'practice' | 'module_final' | 'act_final',
  options: {
    readonly variant?: string
    readonly restarts?: number
    readonly restartLimit?: number
  } = {}
): Attempt => {
  const policy =
    pressure === 'act_final'
      ? ({ pressure: 'act_final', restartLimit: options.restartLimit ?? 2 } as const)
      : ({ pressure } as const)
  const initial = {
    ...notStarted(exerciseId, policy, options.variant ?? 'variant-a'),
    restarts: options.restarts ?? 0,
  }
  const started = must(transition(initial, { type: 'started', at: 1_000 }))
  return { id, state: started }
}

const gradedAttempt = (
  id: AttemptId,
  exerciseId: ExerciseId,
  outcome: 'passed' | 'failed'
): Attempt => {
  const running = runningAttempt(id, exerciseId, 'practice')
  const submitted = must(transition(running.state, { type: 'submitted', at: 2_000 }))
  const graded = must(transition(submitted, { type: 'graded', at: 2_500, outcome }))
  return { id, state: graded }
}

describe('application state reducer', () => {
  it('manages session loading, refreshing, failure, and error dismissal', () => {
    const start = initialAppState()

    const requested = update(start, { type: 'session_requested' })
    expect(requested.state.session).toEqual({ status: 'loading' })
    expect(requested.effects).toEqual([{ type: 'api_get_me' }])

    const duplicate = update(requested.state, { type: 'session_requested' })
    expect(duplicate.state).toBe(requested.state)
    expect(duplicate.effects).toEqual([])

    const failed = update(requested.state, {
      type: 'session_failed',
      error: { code: 'network', message: 'offline' },
    })
    expect(failed.state.session).toEqual({
      status: 'error',
      error: { code: 'network', message: 'offline' },
    })

    const dismissed = update(failed.state, { type: 'session_error_dismissed' })
    expect(dismissed.state.session).toEqual({ status: 'idle' })
    expect(update(dismissed.state, { type: 'session_error_dismissed' }).state).toBe(dismissed.state)

    const retried = update(failed.state, { type: 'session_requested' })
    expect(retried.state.session).toEqual({ status: 'loading' })
    expect(retried.effects).toEqual([{ type: 'api_get_me' }])

    const loaded = update(retried.state, { type: 'session_loaded', response: ME_RESPONSE })
    expect(loaded.state.session).toEqual({ status: 'ready', learner: LEARNER })
    expect(loaded.state.grades).toEqual(ME_RESPONSE.grades)
    expect(loaded.effects).toHaveLength(1)
    expect(loaded.effects[0]?.type).toBe('storage_save')

    const refreshing = update(loaded.state, { type: 'session_requested' })
    expect(refreshing.state.session).toEqual({ status: 'refreshing', learner: LEARNER })
    expect(refreshing.effects).toEqual([{ type: 'api_get_me' }])
    expect(update(refreshing.state, { type: 'session_requested' }).effects).toEqual([])
  })

  it('starts, restarts while preserving draft note, loads, and submits attempts', () => {
    const attempt1 = runningAttempt(ATTEMPT_1_ID, PRACTICE_ID, 'practice', { variant: 'variant-a' })
    const attempt2 = runningAttempt(ATTEMPT_2_ID, PRACTICE_ID, 'practice', { variant: 'variant-b' })
    const graded = gradedAttempt(ATTEMPT_2_ID, PRACTICE_ID, 'passed')

    let state = initialAppState()
    state = update(state, {
      type: 'draft_note_changed',
      exerciseId: PRACTICE_ID,
      note: 'Checked pod restarts',
    }).state
    expect(
      update(state, {
        type: 'draft_note_changed',
        exerciseId: PRACTICE_ID,
        note: 'Checked pod restarts',
      }).effects
    ).toEqual([])

    state = update(state, {
      type: 'clock_preference_changed',
      exerciseId: PRACTICE_ID,
      preference: 'untimed',
    }).state
    expect(
      update(state, {
        type: 'clock_preference_changed',
        exerciseId: PRACTICE_ID,
        preference: 'untimed',
      }).effects
    ).toEqual([])

    const starting = update(state, { type: 'attempt_start_requested', exerciseId: PRACTICE_ID })
    expect(getExerciseState(starting.state, PRACTICE_ID).phase).toEqual({
      status: 'starting',
      previous: null,
    })
    expect(starting.effects).toEqual([
      { type: 'api_start_attempt', exerciseId: PRACTICE_ID, request: { mode: 'start' } },
    ])
    expect(
      update(starting.state, { type: 'attempt_start_requested', exerciseId: PRACTICE_ID }).effects
    ).toEqual([])

    const started = update(starting.state, {
      type: 'attempt_started',
      exerciseId: PRACTICE_ID,
      mode: 'start',
      attempt: attempt1,
    })
    expect(selectActiveAttempt(started.state, PRACTICE_ID)).toEqual(attempt1)
    expect(
      update(started.state, { type: 'attempt_start_requested', exerciseId: PRACTICE_ID }).effects
    ).toEqual([])

    const restarting = update(started.state, {
      type: 'attempt_restart_requested',
      exerciseId: PRACTICE_ID,
    })
    expect(getExerciseState(restarting.state, PRACTICE_ID).phase.status).toBe('restarting')
    expect(restarting.effects).toEqual([
      { type: 'api_start_attempt', exerciseId: PRACTICE_ID, request: { mode: 'restart' } },
    ])

    const restarted = update(restarting.state, {
      type: 'attempt_started',
      exerciseId: PRACTICE_ID,
      mode: 'restart',
      attempt: attempt2,
    })
    const afterRestart = getExerciseState(restarted.state, PRACTICE_ID)
    expect(selectActiveAttempt(restarted.state, PRACTICE_ID)).toEqual(attempt2)
    expect(afterRestart.history).toEqual([attempt1])
    expect(afterRestart.draftNote).toBe('Checked pod restarts')
    expect(afterRestart.clockPreference).toBe('untimed')

    const submitting = update(restarted.state, {
      type: 'attempt_submit_requested',
      exerciseId: PRACTICE_ID,
    })
    expect(submitting.effects).toEqual([
      {
        type: 'api_submit_attempt',
        exerciseId: PRACTICE_ID,
        attemptId: ATTEMPT_2_ID,
        request: { note: 'Checked pod restarts' },
      },
    ])

    const submitted = update(submitting.state, {
      type: 'attempt_submitted',
      exerciseId: PRACTICE_ID,
      attempt: graded,
    })
    expect(selectActiveAttempt(submitted.state, PRACTICE_ID)).toEqual(graded)
    expect(submitted.state.grades).toEqual([{ exerciseId: PRACTICE_ID, outcome: 'passed' }])

    const restartAfterGraded = update(submitted.state, {
      type: 'attempt_restart_requested',
      exerciseId: PRACTICE_ID,
    })
    expect(restartAfterGraded.effects).toEqual([])

    const submitAfterGraded = update(submitted.state, {
      type: 'attempt_submit_requested',
      exerciseId: PRACTICE_ID,
    })
    expect(submitAfterGraded.effects).toEqual([])

    const startAgain = update(submitted.state, {
      type: 'attempt_start_requested',
      exerciseId: PRACTICE_ID,
    })
    expect(getExerciseState(startAgain.state, PRACTICE_ID).phase).toEqual({
      status: 'starting',
      previous: graded,
    })
  })

  it('restores prior attempt phase when an API request fails and supports loading attempts', () => {
    const attempt1 = runningAttempt(ATTEMPT_1_ID, PRACTICE_ID, 'practice')

    const startFailed = update(
      update(initialAppState(), { type: 'attempt_start_requested', exerciseId: PRACTICE_ID }).state,
      {
        type: 'attempt_request_failed',
        exerciseId: PRACTICE_ID,
        error: { code: 'network', message: 'timeout' },
      }
    )
    expect(getExerciseState(startFailed.state, PRACTICE_ID).phase).toEqual({ status: 'idle' })
    expect(getExerciseState(startFailed.state, PRACTICE_ID).lastError).toEqual({
      source: 'api',
      error: { code: 'network', message: 'timeout' },
    })

    const dismissed = update(startFailed.state, {
      type: 'exercise_error_dismissed',
      exerciseId: PRACTICE_ID,
    })
    expect(getExerciseState(dismissed.state, PRACTICE_ID).lastError).toBeNull()
    expect(
      update(dismissed.state, { type: 'exercise_error_dismissed', exerciseId: PRACTICE_ID }).state
    ).toBe(dismissed.state)

    const loadingFromIdle = update(initialAppState(), {
      type: 'attempt_load_requested',
      exerciseId: PRACTICE_ID,
      attemptId: ATTEMPT_1_ID,
    })
    expect(loadingFromIdle.effects).toEqual([
      { type: 'api_get_attempt', exerciseId: PRACTICE_ID, attemptId: ATTEMPT_1_ID },
    ])
    expect(
      update(loadingFromIdle.state, {
        type: 'attempt_load_requested',
        exerciseId: PRACTICE_ID,
        attemptId: ATTEMPT_1_ID,
      }).effects
    ).toEqual([])

    const loaded = update(loadingFromIdle.state, {
      type: 'attempt_loaded',
      exerciseId: PRACTICE_ID,
      attempt: attempt1,
    })
    expect(selectActiveAttempt(loaded.state, PRACTICE_ID)).toEqual(attempt1)

    const paused = update(loaded.state, {
      type: 'attempt_paused',
      exerciseId: PRACTICE_ID,
      at: 3_000,
    }).state

    const failedRestart = update(
      update(paused, { type: 'attempt_restart_requested', exerciseId: PRACTICE_ID }).state,
      {
        type: 'attempt_request_failed',
        exerciseId: PRACTICE_ID,
        error: { code: 'server_error', message: 'boom' },
      }
    )
    expect(getExerciseState(failedRestart.state, PRACTICE_ID).phase).toEqual({
      status: 'active',
      attempt: attempt1,
      pause: { status: 'paused', pausedAt: 3_000, totalPausedMs: 0 },
    })

    const loadingWithPrevious = update(loaded.state, {
      type: 'attempt_load_requested',
      exerciseId: PRACTICE_ID,
      attemptId: ATTEMPT_2_ID,
    })
    const failedLoadWithPrevious = update(loadingWithPrevious.state, {
      type: 'attempt_request_failed',
      exerciseId: PRACTICE_ID,
      error: { code: 'not_found', message: 'missing' },
    })
    expect(selectActiveAttempt(failedLoadWithPrevious.state, PRACTICE_ID)).toEqual(attempt1)
  })

  it('delegates attempt_domain_event to packages/domain/attempt transition', () => {
    const attempt = runningAttempt(ATTEMPT_1_ID, MODULE_FINAL_ID, 'module_final', {
      variant: 'variant-a',
    })
    const idleResult = update(initialAppState(), {
      type: 'attempt_domain_event',
      exerciseId: MODULE_FINAL_ID,
      event: { type: 'alert_fired', at: 1_200, alert: scriptedAlert('HighLatency') },
    })
    expect(idleResult.state).toEqual(initialAppState())
    expect(idleResult.effects).toEqual([])

    const active = update(initialAppState(), {
      type: 'attempt_loaded',
      exerciseId: MODULE_FINAL_ID,
      attempt,
    }).state

    const withAlert = update(active, {
      type: 'attempt_domain_event',
      exerciseId: MODULE_FINAL_ID,
      event: { type: 'alert_fired', at: 1_500, alert: scriptedAlert('HighLatency') },
    })
    expect(selectActiveAttempt(withAlert.state, MODULE_FINAL_ID)?.state).toMatchObject({
      status: 'running',
      alerts: [{ ...scriptedAlert('HighLatency'), status: 'firing', firedAt: 1_500 }],
    })

    const badRestart = update(withAlert.state, {
      type: 'attempt_domain_event',
      exerciseId: MODULE_FINAL_ID,
      event: { type: 'restarted', at: 1_600, variant: 'variant-a' },
    })
    expect(getExerciseState(badRestart.state, MODULE_FINAL_ID).lastError).toEqual({
      source: 'transition',
      error: { reason: 'restart_needs_new_variant', variant: 'variant-a' },
    })
    expect(badRestart.effects).toEqual([])

    const submitted = update(withAlert.state, {
      type: 'attempt_domain_event',
      exerciseId: MODULE_FINAL_ID,
      event: { type: 'submitted', at: 2_000 },
    })
    const graded = update(submitted.state, {
      type: 'attempt_domain_event',
      exerciseId: MODULE_FINAL_ID,
      event: { type: 'graded', at: 2_500, outcome: 'passed' },
    })
    expect(graded.state.grades).toEqual([{ exerciseId: MODULE_FINAL_ID, outcome: 'passed' }])
  })

  it('pauses and resumes only running practice exercises and computes elapsed clock time', () => {
    const practice = runningAttempt(ATTEMPT_1_ID, PRACTICE_ID, 'practice')
    const outage = runningAttempt(ATTEMPT_2_ID, MODULE_FINAL_ID, 'module_final')
    const actFinalLimitHit = runningAttempt(ATTEMPT_2_ID, ACT_FINAL_ID, 'act_final', {
      restarts: 2,
      restartLimit: 2,
    })

    let state = update(initialAppState(), {
      type: 'attempt_loaded',
      exerciseId: PRACTICE_ID,
      attempt: practice,
    }).state
    state = update(state, {
      type: 'attempt_loaded',
      exerciseId: MODULE_FINAL_ID,
      attempt: outage,
    }).state
    state = update(state, {
      type: 'attempt_loaded',
      exerciseId: ACT_FINAL_ID,
      attempt: actFinalLimitHit,
    }).state

    expect(canPauseExercise(getExerciseState(state, PRACTICE_ID))).toBe(true)
    expect(canPauseExercise(getExerciseState(state, MODULE_FINAL_ID))).toBe(false)
    expect(canRestartExercise(getExerciseState(state, PRACTICE_ID))).toBe(true)
    expect(canRestartExercise(getExerciseState(state, MODULE_FINAL_ID))).toBe(true)
    expect(canRestartExercise(getExerciseState(state, ACT_FINAL_ID))).toBe(false)
    expect(canRestartExercise(emptyExerciseState(PRACTICE_ID))).toBe(false)

    expect(selectEffectiveElapsedMs(getExerciseState(state, PRACTICE_ID), 5_000)).toBeNull()
    expect(selectEffectiveElapsedMs(getExerciseState(state, MODULE_FINAL_ID), 5_000)).toBe(4_000)

    const untimedOutage = update(state, {
      type: 'clock_preference_changed',
      exerciseId: MODULE_FINAL_ID,
      preference: 'untimed',
    }).state
    expect(
      selectEffectiveElapsedMs(getExerciseState(untimedOutage, MODULE_FINAL_ID), 5_000)
    ).toBeNull()

    expect(
      update(state, { type: 'attempt_paused', exerciseId: MODULE_FINAL_ID, at: 2_000 }).effects
    ).toEqual([])
    expect(
      update(state, { type: 'attempt_resumed', exerciseId: PRACTICE_ID, at: 2_000 }).effects
    ).toEqual([])

    const paused = update(state, {
      type: 'attempt_paused',
      exerciseId: PRACTICE_ID,
      at: 2_000,
    })
    expect(getExerciseState(paused.state, PRACTICE_ID).phase).toMatchObject({
      status: 'active',
      pause: { status: 'paused', pausedAt: 2_000, totalPausedMs: 0 },
    })

    const resumed = update(paused.state, {
      type: 'attempt_resumed',
      exerciseId: PRACTICE_ID,
      at: 5_500,
    })
    expect(getExerciseState(resumed.state, PRACTICE_ID).phase).toMatchObject({
      status: 'active',
      pause: { status: 'running', totalPausedMs: 3_500 },
    })
  })

  it('tracks storage failure recovery and app_reset', () => {
    const failed = update(initialAppState(), {
      type: 'storage_save_failed',
      message: 'QuotaExceededError',
    })
    expect(failed.state.storage).toEqual({
      status: 'save_failed',
      message: 'QuotaExceededError',
    })

    const recovered = update(failed.state, {
      type: 'draft_note_changed',
      exerciseId: PRACTICE_ID,
      note: 'retry',
    })
    expect(recovered.state.storage).toEqual({ status: 'ok' })

    const reset = update(recovered.state, { type: 'app_reset' })
    expect(reset.state).toEqual(initialAppState())
    expect(reset.effects).toEqual([{ type: 'storage_clear' }])
  })

  it('replays a recorded list of events deterministically with no network and no DOM', () => {
    const attempt1 = runningAttempt(ATTEMPT_1_ID, PRACTICE_ID, 'practice', { variant: 'variant-a' })
    const attempt2 = runningAttempt(ATTEMPT_2_ID, PRACTICE_ID, 'practice', { variant: 'variant-b' })
    const graded = gradedAttempt(ATTEMPT_2_ID, PRACTICE_ID, 'passed')

    const recordedEvents: readonly AppEvent[] = [
      { type: 'session_requested' },
      { type: 'session_loaded', response: ME_RESPONSE },
      {
        type: 'draft_note_changed',
        exerciseId: PRACTICE_ID,
        note: 'Investigating readiness probe',
      },
      { type: 'attempt_start_requested', exerciseId: PRACTICE_ID },
      { type: 'attempt_started', exerciseId: PRACTICE_ID, mode: 'start', attempt: attempt1 },
      {
        type: 'attempt_domain_event',
        exerciseId: PRACTICE_ID,
        event: { type: 'alert_fired', at: 1_500, alert: scriptedAlert('PodCrashLoop') },
      },
      { type: 'attempt_paused', exerciseId: PRACTICE_ID, at: 2_000 },
      { type: 'attempt_resumed', exerciseId: PRACTICE_ID, at: 4_000 },
      { type: 'attempt_restart_requested', exerciseId: PRACTICE_ID },
      { type: 'attempt_started', exerciseId: PRACTICE_ID, mode: 'restart', attempt: attempt2 },
      { type: 'attempt_submit_requested', exerciseId: PRACTICE_ID },
      { type: 'attempt_submitted', exerciseId: PRACTICE_ID, attempt: graded },
    ]

    const firstReplay: AppState = replayAppEvents(initialAppState(), recordedEvents)
    const secondReplay: AppState = replayAppEvents(initialAppState(), recordedEvents)

    expect(firstReplay).toEqual(secondReplay)
    expect(firstReplay.session).toEqual({ status: 'ready', learner: LEARNER })
    expect(firstReplay.grades).toEqual([
      { exerciseId: PRACTICE_ID, outcome: 'passed' },
      { exerciseId: PRACTICE_ID, outcome: 'passed' },
    ])
    expect(getExerciseState(firstReplay, PRACTICE_ID).draftNote).toBe(
      'Investigating readiness probe'
    )
    expect(getExerciseState(firstReplay, PRACTICE_ID).history).toEqual([
      {
        id: ATTEMPT_1_ID,
        state: {
          ...attempt1.state,
          alerts: [{ ...scriptedAlert('PodCrashLoop'), status: 'firing', firedAt: 1_500 }],
        },
      },
    ])
    expect(selectActiveAttempt(firstReplay, PRACTICE_ID)).toEqual(graded)
  })
})
