import { notStarted, transition, type AlertDetails } from '@sra/domain/attempt'
import {
  VideoManifestEntrySchema,
  type Alert,
  type Attempt,
  type AttemptId,
  type ExerciseId,
  type Learner,
} from '@sra/domain/contract'
import {
  parseAlertId,
  parseAttemptId,
  parseExerciseId,
  parseLearnerId,
  parseLectureId,
} from '@sra/domain/ids'
import { parseWith } from '@sra/domain/parse'
import { seedFromKey } from '@sra/domain/random'
import { err } from '@sra/domain/result'
import { describe, expect, it } from 'vitest'

import type { ApiClient } from '../api/client'
import { createMemoryApiClient } from '../api/memory'
import { createAppRuntime } from './interpreter'
import { emptyExerciseState, initialAppState, replayAppEvents, update } from './reducer'
import {
  canAcknowledgeAlert,
  canPauseExercise,
  canRestartExercise,
  canSilenceAlert,
  getExerciseState,
  getLectureState,
  selectActiveAttempt,
  selectAlertCounts,
  selectAlertFiringDurationMs,
  selectAttemptAlerts,
  selectEffectiveElapsedMs,
  selectFilteredAlerts,
  selectLecturePlaybackExpired,
  selectLectureQuizAnswer,
  selectLectureQuizQuestionResult,
  selectPendingAlertAction,
  selectSilenceRemainingMs,
  selectVideoManifestEntry,
} from './selectors'
import type { AppEvent, AppState, SessionState } from './types'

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

const GITHUB = { id: 7, login: 'ada', avatarUrl: 'https://avatars.example.test/ada.png' }

const SESSION_LOADED: AppEvent = {
  type: 'session_loaded',
  learner: LEARNER,
  github: GITHUB,
  grades: [{ exerciseId: PRACTICE_ID, outcome: 'passed' }],
}

const SIGNED_IN: SessionState = {
  status: 'signed_in',
  learner: LEARNER,
  github: GITHUB,
  action: { status: 'idle' },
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
  it('manages session loading, absence, failure, and error dismissal', () => {
    const start = initialAppState()
    expect(start.session).toEqual({ status: 'anonymous' })

    const requested = update(start, { type: 'session_requested' })
    expect(requested.state.session).toEqual({ status: 'loading' })
    expect(requested.effects).toEqual([{ type: 'api_load_session' }])

    const duplicate = update(requested.state, { type: 'session_requested' })
    expect(duplicate.state).toBe(requested.state)
    expect(duplicate.effects).toEqual([])

    const absent = update(requested.state, { type: 'session_absent' })
    expect(absent.state.session).toEqual({ status: 'anonymous' })
    expect(absent.effects).toEqual([])

    const failed = update(requested.state, {
      type: 'session_failed',
      error: { code: 'network', message: 'offline' },
    })
    expect(failed.state.session).toEqual({
      status: 'error',
      error: { code: 'network', message: 'offline' },
    })

    const dismissed = update(failed.state, { type: 'session_error_dismissed' })
    expect(dismissed.state.session).toEqual({ status: 'anonymous' })
    expect(update(dismissed.state, { type: 'session_error_dismissed' }).state).toBe(dismissed.state)

    const retried = update(failed.state, { type: 'session_requested' })
    expect(retried.state.session).toEqual({ status: 'loading' })
    expect(retried.effects).toEqual([{ type: 'api_load_session' }])

    const loaded = update(retried.state, SESSION_LOADED)
    expect(loaded.state.session).toEqual(SIGNED_IN)
    expect(loaded.state.grades).toEqual(SESSION_LOADED.grades)
    expect(loaded.effects).toHaveLength(1)
    expect(loaded.effects[0]?.type).toBe('storage_save')

    const again = update(loaded.state, { type: 'session_requested' })
    expect(again.state).toBe(loaded.state)
    expect(again.effects).toEqual([])
  })

  it('signs out of this device or all of them, and reports a failure without ending the session', () => {
    const signedIn = update(initialAppState(), SESSION_LOADED).state

    const thisDevice = update(signedIn, { type: 'sign_out_requested', scope: 'this_device' })
    expect(thisDevice.state.session).toEqual({
      ...SIGNED_IN,
      action: { status: 'pending', action: 'sign_out' },
    })
    expect(thisDevice.effects).toEqual([{ type: 'api_sign_out', scope: 'this_device' }])

    const second = update(thisDevice.state, { type: 'sign_out_requested', scope: 'all_devices' })
    expect(second.state).toBe(thisDevice.state)
    expect(second.effects).toEqual([])

    const allDevices = update(signedIn, { type: 'sign_out_requested', scope: 'all_devices' })
    expect(allDevices.state.session).toEqual({
      ...SIGNED_IN,
      action: { status: 'pending', action: 'sign_out_all' },
    })
    expect(allDevices.effects).toEqual([{ type: 'api_sign_out', scope: 'all_devices' }])

    const failed = update(allDevices.state, {
      type: 'account_action_failed',
      error: { code: 'network', message: 'offline' },
    })
    expect(failed.state.session).toEqual({
      ...SIGNED_IN,
      action: {
        status: 'failed',
        action: 'sign_out_all',
        error: { code: 'network', message: 'offline' },
      },
    })

    const dismissed = update(failed.state, { type: 'account_action_error_dismissed' })
    expect(dismissed.state.session).toEqual(SIGNED_IN)
    expect(update(dismissed.state, { type: 'account_action_error_dismissed' }).state).toBe(
      dismissed.state
    )

    const retried = update(failed.state, { type: 'sign_out_requested', scope: 'this_device' })
    expect(retried.effects).toEqual([{ type: 'api_sign_out', scope: 'this_device' }])
  })

  it('deletes the account only when the typed login is the signed-in one', () => {
    const signedIn = update(initialAppState(), SESSION_LOADED).state

    const wrong = update(signedIn, { type: 'account_delete_requested', confirmLogin: 'grace' })
    expect(wrong.state).toBe(signedIn)
    expect(wrong.effects).toEqual([])

    const confirmed = update(signedIn, { type: 'account_delete_requested', confirmLogin: 'ada' })
    expect(confirmed.state.session).toEqual({
      ...SIGNED_IN,
      action: { status: 'pending', action: 'delete_account' },
    })
    expect(confirmed.effects).toEqual([{ type: 'api_delete_account', confirmLogin: 'ada' }])
  })

  it('ignores account actions and their outcomes when nobody is signed in', () => {
    const anonymous = initialAppState()
    const events: readonly AppEvent[] = [
      { type: 'sign_out_requested', scope: 'this_device' },
      { type: 'account_delete_requested', confirmLogin: 'ada' },
      { type: 'account_action_failed', error: { code: 'network', message: 'offline' } },
      { type: 'account_action_error_dismissed' },
    ]

    for (const event of events) {
      expect(update(anonymous, event)).toEqual({ state: anonymous, effects: [] })
    }

    const signedIn = update(anonymous, SESSION_LOADED).state
    expect(
      update(signedIn, {
        type: 'account_action_failed',
        error: { code: 'network', message: 'offline' },
      }).state
    ).toBe(signedIn)
  })

  it('ends the session by clearing the account state it cached and nothing else', () => {
    const attempt = runningAttempt(ATTEMPT_1_ID, PRACTICE_ID, 'practice')
    const working = replayAppEvents(initialAppState(), [
      SESSION_LOADED,
      { type: 'attempt_loaded', exerciseId: PRACTICE_ID, attempt },
      { type: 'storage_save_failed', message: 'storage full' },
    ])

    const ended = update(working, { type: 'session_ended' })

    expect(ended.state).toEqual({
      ...initialAppState(),
      storage: { status: 'save_failed', message: 'storage full' },
    })
    expect(ended.effects).toEqual([{ type: 'storage_clear' }])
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
      SESSION_LOADED,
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
    expect(firstReplay.session).toEqual(SIGNED_IN)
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

  it('loads, merges, acknowledges, and silences alerts deterministically with guards and selectors', () => {
    const attempt1 = runningAttempt(ATTEMPT_1_ID, MODULE_FINAL_ID, 'module_final')
    const alertAId = must(parseAlertId('alert-error-rate'))
    const alertBId = must(parseAlertId('alert-disk-full'))
    const alertCId = must(parseAlertId('c3a1b2d4e5f60718'))

    const firingA: Alert = {
      id: alertAId,
      name: 'HighErrorRate',
      labels: { alertname: 'HighErrorRate', service: 'checkout' },
      annotations: { summary: 'Errors elevated', description: '5xx > 5%' },
      severity: 'critical',
      status: 'firing',
      source: 'scripted',
      firedAt: 1_000,
    }
    const firingB: Alert = {
      id: alertBId,
      name: 'DiskFull',
      labels: { alertname: 'DiskFull' },
      annotations: { summary: 'Disk at 95%', description: '' },
      severity: 'warning',
      status: 'firing',
      source: 'scripted',
      firedAt: 1_500,
    }
    const clusterC: Alert = {
      id: alertCId,
      name: 'PodCrashLoop',
      labels: { alertname: 'PodCrashLoop', namespace: 'payments' },
      annotations: { summary: 'Pod restarting', description: '' },
      severity: 'info',
      status: 'resolved',
      source: 'alertmanager',
      firedAt: 1_200,
      resolvedAt: 2_700,
    }

    expect(
      update(initialAppState(), { type: 'alerts_load_requested', exerciseId: MODULE_FINAL_ID })
        .effects
    ).toEqual([])
    expect(selectAttemptAlerts(emptyExerciseState(MODULE_FINAL_ID))).toEqual([])

    const loadedAttempt = update(initialAppState(), {
      type: 'attempt_loaded',
      exerciseId: MODULE_FINAL_ID,
      attempt: {
        ...attempt1,
        state:
          attempt1.state.status === 'running'
            ? { ...attempt1.state, alerts: [firingA] }
            : attempt1.state,
      },
    }).state

    const loadRequested = update(loadedAttempt, {
      type: 'alerts_load_requested',
      exerciseId: MODULE_FINAL_ID,
    })
    expect(loadRequested.effects).toEqual([
      { type: 'api_list_alerts', exerciseId: MODULE_FINAL_ID, attemptId: ATTEMPT_1_ID },
    ])
    expect(
      update(loadRequested.state, { type: 'alerts_load_requested', exerciseId: MODULE_FINAL_ID })
        .effects
    ).toEqual([])

    const staleLoad = update(loadRequested.state, {
      type: 'alerts_loaded',
      exerciseId: MODULE_FINAL_ID,
      attemptId: ATTEMPT_2_ID,
      alerts: [firingB],
    })
    expect(staleLoad.state).toBe(loadRequested.state)

    const merged = update(loadRequested.state, {
      type: 'alerts_loaded',
      exerciseId: MODULE_FINAL_ID,
      attemptId: ATTEMPT_1_ID,
      alerts: [firingB, clusterC],
    })
    const mergedExercise = getExerciseState(merged.state, MODULE_FINAL_ID)
    const alerts = selectAttemptAlerts(mergedExercise)
    expect(alerts).toEqual([firingA, firingB, clusterC])
    expect(selectAlertCounts(alerts)).toEqual({
      firing: 2,
      acknowledged: 0,
      silenced: 0,
      resolved: 1,
      all: 3,
    })
    expect(selectFilteredAlerts(alerts, 'firing')).toEqual([firingA, firingB])
    expect(selectFilteredAlerts(alerts, 'resolved')).toEqual([clusterC])
    expect(selectFilteredAlerts(alerts, 'all')).toEqual([firingA, firingB, clusterC])
    expect(selectAlertFiringDurationMs(firingA, 4_000)).toBe(3_000)
    expect(selectAlertFiringDurationMs(clusterC, 9_000)).toBe(1_500)
    expect(selectSilenceRemainingMs(firingA, 4_000)).toBeNull()
    expect(canAcknowledgeAlert(mergedExercise, firingA)).toBe(true)
    expect(canAcknowledgeAlert(mergedExercise, clusterC)).toBe(false)
    expect(canSilenceAlert(mergedExercise, firingA)).toBe(true)
    expect(canSilenceAlert(mergedExercise, clusterC)).toBe(false)

    const ackRequested = update(merged.state, {
      type: 'alert_ack_requested',
      exerciseId: MODULE_FINAL_ID,
      alertId: alertAId,
    })
    expect(ackRequested.effects).toEqual([
      {
        type: 'api_acknowledge_alert',
        exerciseId: MODULE_FINAL_ID,
        attemptId: ATTEMPT_1_ID,
        alertId: alertAId,
      },
    ])
    expect(
      selectPendingAlertAction(getExerciseState(ackRequested.state, MODULE_FINAL_ID), alertAId)
    ).toBe('ack')
    expect(
      update(ackRequested.state, {
        type: 'alert_ack_requested',
        exerciseId: MODULE_FINAL_ID,
        alertId: alertAId,
      }).effects
    ).toEqual([])

    const ackedAlert: Alert = {
      ...firingA,
      status: 'acknowledged',
      acknowledgedAt: 2_500,
    }
    const acked = update(ackRequested.state, {
      type: 'alert_acknowledged',
      exerciseId: MODULE_FINAL_ID,
      attemptId: ATTEMPT_1_ID,
      alert: ackedAlert,
    })
    expect(
      selectPendingAlertAction(getExerciseState(acked.state, MODULE_FINAL_ID), alertAId)
    ).toBeNull()
    expect(
      selectFilteredAlerts(
        selectAttemptAlerts(getExerciseState(acked.state, MODULE_FINAL_ID)),
        'acknowledged'
      )
    ).toEqual([ackedAlert])
    expect(
      update(acked.state, {
        type: 'alert_ack_requested',
        exerciseId: MODULE_FINAL_ID,
        alertId: alertAId,
      }).effects
    ).toEqual([])

    const badSilence = update(acked.state, {
      type: 'alert_silence_requested',
      exerciseId: MODULE_FINAL_ID,
      alertId: alertAId,
      durationMs: 60_000,
      reason: '   ',
    })
    expect(badSilence.effects).toEqual([])
    expect(getExerciseState(badSilence.state, MODULE_FINAL_ID).alerts.error).toEqual({
      code: 'bad_request',
      message: 'Silence requires a positive duration and a reason.',
    })

    const dismissedAlertError = update(badSilence.state, {
      type: 'alerts_error_dismissed',
      exerciseId: MODULE_FINAL_ID,
    })
    expect(getExerciseState(dismissedAlertError.state, MODULE_FINAL_ID).alerts.error).toBeNull()
    expect(
      update(dismissedAlertError.state, {
        type: 'alerts_error_dismissed',
        exerciseId: MODULE_FINAL_ID,
      }).state
    ).toBe(dismissedAlertError.state)

    const silenceRequested = update(dismissedAlertError.state, {
      type: 'alert_silence_requested',
      exerciseId: MODULE_FINAL_ID,
      alertId: alertAId,
      durationMs: 300_000,
      reason: '  Known rollback  ',
    })
    expect(silenceRequested.effects).toEqual([
      {
        type: 'api_silence_alert',
        exerciseId: MODULE_FINAL_ID,
        attemptId: ATTEMPT_1_ID,
        alertId: alertAId,
        request: { durationMs: 300_000, reason: 'Known rollback' },
      },
    ])
    expect(
      selectPendingAlertAction(getExerciseState(silenceRequested.state, MODULE_FINAL_ID), alertAId)
    ).toBe('silence')

    const silencedAlert: Alert = {
      ...firingA,
      status: 'silenced',
      acknowledgedAt: 2_500,
      silencedUntil: 303_000,
    }
    const silenced = update(silenceRequested.state, {
      type: 'alert_silenced',
      exerciseId: MODULE_FINAL_ID,
      attemptId: ATTEMPT_1_ID,
      alert: silencedAlert,
    })
    expect(selectSilenceRemainingMs(silencedAlert, 103_000)).toBe(200_000)
    expect(selectSilenceRemainingMs(silencedAlert, 400_000)).toBe(0)
    expect(
      selectFilteredAlerts(
        selectAttemptAlerts(getExerciseState(silenced.state, MODULE_FINAL_ID)),
        'silenced'
      )
    ).toEqual([silencedAlert])

    const resolvedSilence = update(silenced.state, {
      type: 'alert_silence_requested',
      exerciseId: MODULE_FINAL_ID,
      alertId: alertCId,
      durationMs: 60_000,
      reason: 'Already resolved',
    })
    expect(resolvedSilence.effects).toEqual([])

    const loadFailed = update(silenced.state, {
      type: 'alerts_load_failed',
      exerciseId: MODULE_FINAL_ID,
      attemptId: ATTEMPT_1_ID,
      error: { code: 'network', message: 'Alert sync failed' },
    })
    expect(getExerciseState(loadFailed.state, MODULE_FINAL_ID).alerts.error).toEqual({
      code: 'network',
      message: 'Alert sync failed',
    })
    expect(
      update(loadFailed.state, {
        type: 'alerts_load_failed',
        exerciseId: MODULE_FINAL_ID,
        attemptId: ATTEMPT_2_ID,
        error: { code: 'network', message: 'Stale error' },
      }).state
    ).toBe(loadFailed.state)

    const actionFailed = update(ackRequested.state, {
      type: 'alert_action_failed',
      exerciseId: MODULE_FINAL_ID,
      attemptId: ATTEMPT_1_ID,
      alertId: alertAId,
      error: { code: 'conflict', message: 'Already acknowledged' },
    })
    expect(
      selectPendingAlertAction(getExerciseState(actionFailed.state, MODULE_FINAL_ID), alertAId)
    ).toBeNull()
    expect(getExerciseState(actionFailed.state, MODULE_FINAL_ID).alerts.error).toEqual({
      code: 'conflict',
      message: 'Already acknowledged',
    })
    expect(
      update(actionFailed.state, {
        type: 'alert_action_failed',
        exerciseId: MODULE_FINAL_ID,
        attemptId: ATTEMPT_2_ID,
        alertId: alertAId,
        error: { code: 'conflict', message: 'Stale' },
      }).state
    ).toBe(actionFailed.state)
  })

  it('runs alert load, ack, silence, and Alertmanager ingest effects through createMemoryApiClient and replays deterministically', async () => {
    let clock = 1_700_000_000_000
    const errorRateId = must(parseAlertId('alert-error-rate'))
    const noiseId = must(parseAlertId('alert-disk-filling'))
    const api = createMemoryApiClient({
      now: () => {
        clock += 1_000
        return clock
      },
      exercises: [
        {
          id: MODULE_FINAL_ID,
          policy: { pressure: 'module_final' },
          variants: ['variant-a', 'variant-b'],
          scriptedAlerts: [
            {
              id: errorRateId,
              name: 'HighErrorRate',
              labels: { alertname: 'HighErrorRate', service: 'checkout' },
              annotations: { summary: 'Checkout 5xx elevated', description: 'Error rate > 5%' },
              severity: 'critical',
            },
            {
              id: noiseId,
              name: 'DiskFilling',
              labels: { alertname: 'DiskFilling' },
              annotations: { summary: 'Disk usage above 80%', description: '' },
              severity: 'info',
            },
          ],
        },
      ],
    })

    const recordedEvents: AppEvent[] = []
    const runtime = createAppRuntime({
      env: { api, storage: undefined },
      onEvent: (event) => {
        recordedEvents.push(event)
      },
    })

    await runtime.dispatch({ type: 'attempt_start_requested', exerciseId: MODULE_FINAL_ID })
    const startedAttempt = selectActiveAttempt(runtime.getState(), MODULE_FINAL_ID)
    if (!startedAttempt) throw new Error('Expected started attempt')

    await runtime.dispatch({
      type: 'alert_ack_requested',
      exerciseId: MODULE_FINAL_ID,
      alertId: errorRateId,
    })
    await runtime.dispatch({
      type: 'alert_silence_requested',
      exerciseId: MODULE_FINAL_ID,
      alertId: noiseId,
      durationMs: 300_000,
      reason: 'Scheduled log rotation',
    })

    const tokenResult = await api.issueRunnerToken(startedAttempt.id)
    if (tokenResult.kind !== 'ok') throw new Error('Expected runner token')
    await api.ingestAlertmanager(tokenResult.value.token, {
      version: '4',
      status: 'firing',
      alerts: [
        {
          status: 'firing',
          labels: { alertname: 'HighLatency', severity: 'warning', service: 'api' },
          annotations: { summary: 'p99 latency above 1s', description: 'Check DB pool' },
          startsAt: '2026-12-23T09:52:26.000Z',
          endsAt: '0001-01-01T00:00:00Z',
          fingerprint: must(parseAlertId('c3a1b2d4e5f60718')),
        },
      ],
    })

    await runtime.dispatch({ type: 'alerts_load_requested', exerciseId: MODULE_FINAL_ID })

    const alerts = selectAttemptAlerts(getExerciseState(runtime.getState(), MODULE_FINAL_ID))
    expect(alerts.map((alert) => [alert.name, alert.status, alert.source])).toEqual([
      ['HighErrorRate', 'acknowledged', 'scripted'],
      ['DiskFilling', 'silenced', 'scripted'],
      ['HighLatency', 'firing', 'alertmanager'],
    ])

    const replayed = replayAppEvents(initialAppState(), recordedEvents)
    expect(replayed).toEqual(runtime.getState())

    const failingApi: ApiClient = {
      ...api,
      listAlerts: async () => err({ code: 'network', message: 'Offline' }),
      acknowledgeAlert: async () => err({ code: 'conflict', message: 'Already acked' }),
      silenceAlert: async () => err({ code: 'server_error', message: 'Alertmanager down' }),
    }
    const failingRuntime = createAppRuntime({
      env: { api: failingApi, storage: undefined },
      initialState: runtime.getState(),
    })

    await failingRuntime.dispatch({ type: 'alerts_load_requested', exerciseId: MODULE_FINAL_ID })
    expect(getExerciseState(failingRuntime.getState(), MODULE_FINAL_ID).alerts.error).toEqual({
      code: 'network',
      message: 'Offline',
    })

    await failingRuntime.dispatch({
      type: 'alert_ack_requested',
      exerciseId: MODULE_FINAL_ID,
      alertId: must(parseAlertId('c3a1b2d4e5f60718')),
    })
    expect(getExerciseState(failingRuntime.getState(), MODULE_FINAL_ID).alerts.error).toEqual({
      code: 'conflict',
      message: 'Already acked',
    })

    await failingRuntime.dispatch({
      type: 'alert_silence_requested',
      exerciseId: MODULE_FINAL_ID,
      alertId: must(parseAlertId('c3a1b2d4e5f60718')),
      durationMs: 60_000,
      reason: 'Testing failure path',
    })
    expect(getExerciseState(failingRuntime.getState(), MODULE_FINAL_ID).alerts.error).toEqual({
      code: 'server_error',
      message: 'Alertmanager down',
    })
  })

  it('handles lecture video manifest, signed playback refresh, remembered position, and lecture quizzes', async () => {
    const lectureId = must(parseLectureId('lecture-1-1-1'))
    const videoEntry = must(
      parseWith(VideoManifestEntrySchema)({
        kind: 'video',
        lectureId,
        durationMs: 600_000,
        chapters: [{ title: 'Hook', startMs: 0 }],
        captionsUrl: 'https://video.example.test/l1/captions.vtt',
        transcriptUrl: 'https://video.example.test/l1/transcript.md',
      })
    )
    const api = createMemoryApiClient({
      videos: [videoEntry],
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
    })

    const recordedEvents: AppEvent[] = []
    const runtime = createAppRuntime({
      env: { api, storage: undefined },
      onEvent: (event) => {
        recordedEvents.push(event)
      },
    })

    await runtime.dispatch({ type: 'video_manifest_requested' })
    expect(selectVideoManifestEntry(runtime.getState(), lectureId)).toEqual(videoEntry)

    await runtime.dispatch({ type: 'lecture_playback_requested', lectureId })
    const loadedPlayback = getLectureState(runtime.getState(), lectureId).playback
    expect(loadedPlayback.status).toBe('ready')
    if (loadedPlayback.status !== 'ready') return

    expect(
      selectLecturePlaybackExpired(loadedPlayback, loadedPlayback.playback.expiresAt - 1)
    ).toBe(false)
    expect(selectLecturePlaybackExpired(loadedPlayback, loadedPlayback.playback.expiresAt)).toBe(
      true
    )

    await runtime.dispatch({
      type: 'lecture_video_position_changed',
      lectureId,
      positionSeconds: 95.9,
    })
    expect(getLectureState(runtime.getState(), lectureId).positionSeconds).toBe(95)

    await runtime.dispatch({
      type: 'lecture_quiz_answer_selected',
      lectureId,
      questionId: 'q-1',
      optionId: 'opt-b',
    })
    expect(
      selectLectureQuizAnswer(getLectureState(runtime.getState(), lectureId).quiz, 'q-1')
    ).toBe('opt-b')

    await runtime.dispatch({ type: 'lecture_quiz_submit_requested', lectureId })
    const failedQuiz = getLectureState(runtime.getState(), lectureId).quiz
    expect(failedQuiz.phase).toMatchObject({
      status: 'graded',
      result: { outcome: 'failed', correctCount: 0, totalCount: 1 },
    })
    expect(selectLectureQuizQuestionResult(failedQuiz, 'q-1')).toMatchObject({
      correct: false,
      explanation: 'An SLO is a reliability target over an SLI.',
    })

    await runtime.dispatch({
      type: 'lecture_quiz_answer_selected',
      lectureId,
      questionId: 'q-1',
      optionId: 'opt-a',
    })
    await runtime.dispatch({ type: 'lecture_quiz_submit_requested', lectureId })
    expect(getLectureState(runtime.getState(), lectureId).quiz.phase).toMatchObject({
      status: 'graded',
      result: { outcome: 'passed', correctCount: 1, totalCount: 1 },
    })

    expect(replayAppEvents(initialAppState(), recordedEvents)).toEqual(runtime.getState())

    await runtime.dispatch({ type: 'lecture_quiz_reset', lectureId })
    expect(getLectureState(runtime.getState(), lectureId).quiz).toEqual({
      answers: [],
      phase: { status: 'idle' },
      error: null,
    })

    const failingApi: ApiClient = {
      ...api,
      getVideoManifest: async () => err({ code: 'network', message: 'Manifest unavailable' }),
      signPlayback: async () => err({ code: 'server_error', message: 'Signer down' }),
      submitLectureQuiz: async () => err({ code: 'network', message: 'Quiz grader unreachable' }),
    }
    const failingRuntime = createAppRuntime({
      env: { api: failingApi, storage: undefined },
    })

    await failingRuntime.dispatch({ type: 'video_manifest_requested' })
    expect(failingRuntime.getState().videoManifest).toEqual({
      status: 'error',
      error: { code: 'network', message: 'Manifest unavailable' },
    })

    await failingRuntime.dispatch({ type: 'lecture_playback_requested', lectureId })
    expect(getLectureState(failingRuntime.getState(), lectureId).playback).toEqual({
      status: 'error',
      error: { code: 'server_error', message: 'Signer down' },
      previous: null,
    })

    await failingRuntime.dispatch({
      type: 'lecture_quiz_answer_selected',
      lectureId,
      questionId: 'q-1',
      optionId: 'opt-a',
    })
    await failingRuntime.dispatch({ type: 'lecture_quiz_submit_requested', lectureId })
    expect(getLectureState(failingRuntime.getState(), lectureId).quiz.error).toEqual({
      code: 'network',
      message: 'Quiz grader unreachable',
    })
    await failingRuntime.dispatch({ type: 'lecture_quiz_error_dismissed', lectureId })
    expect(getLectureState(failingRuntime.getState(), lectureId).quiz.error).toBeNull()
  })
})
