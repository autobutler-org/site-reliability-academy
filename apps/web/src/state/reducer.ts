import { transition } from '@sra/domain/attempt'
import type {
  Alert,
  AlertId,
  Attempt,
  ExerciseId,
  Grade,
  LectureId,
  LectureQuizChoice,
  SignedPlaybackResponse,
} from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'

import { toPersistedState } from './persistence'
import type {
  AccountAction,
  AppEffect,
  AppEvent,
  AppState,
  ExerciseAlertsState,
  ExerciseState,
  LectureQuizState,
  LectureState,
  PauseState,
  PendingAlertAction,
  SignedPlaybackState,
  UpdateResult,
} from './types'

const runningPause = (totalPausedMs = 0): PauseState => ({
  status: 'running',
  totalPausedMs,
})

export const emptyAlertsState = (): ExerciseAlertsState => ({
  sync: { status: 'idle' },
  pendingActions: [],
  error: null,
})

export const emptyExerciseState = (exerciseId: ExerciseId): ExerciseState => ({
  exerciseId,
  phase: { status: 'idle' },
  history: [],
  draftNote: '',
  clockPreference: 'timed',
  lastError: null,
  alerts: emptyAlertsState(),
})

export const emptyLectureQuizState = (): LectureQuizState => ({
  answers: [],
  phase: { status: 'idle' },
  error: null,
})

export const emptyLectureState = (lectureId: LectureId): LectureState => ({
  lectureId,
  positionSeconds: 0,
  playback: { status: 'idle' },
  quiz: emptyLectureQuizState(),
})

export const initialAppState = (): AppState => ({
  session: { status: 'anonymous' },
  grades: [],
  exercises: [],
  videoManifest: { status: 'idle' },
  lectures: [],
  storage: { status: 'ok' },
})

const noEffects = (state: AppState): UpdateResult => ({ state, effects: [] })

const withSave = (state: AppState, extra: readonly AppEffect[] = []): UpdateResult => {
  const next: AppState =
    state.storage.status === 'save_failed' ? { ...state, storage: { status: 'ok' } } : state
  return {
    state: next,
    effects: [...extra, { type: 'storage_save', snapshot: toPersistedState(next) }],
  }
}

const findOrCreateExercise = (state: AppState, exerciseId: ExerciseId): ExerciseState =>
  state.exercises.find((entry) => entry.exerciseId === exerciseId) ?? emptyExerciseState(exerciseId)

const replaceExercise = (
  exercises: readonly ExerciseState[],
  next: ExerciseState
): readonly ExerciseState[] => {
  const exists = exercises.some((entry) => entry.exerciseId === next.exerciseId)
  return exists
    ? exercises.map((entry) => (entry.exerciseId === next.exerciseId ? next : entry))
    : [...exercises, next]
}

const withExercise = (state: AppState, next: ExerciseState): AppState => ({
  ...state,
  exercises: replaceExercise(state.exercises, next),
})

const findOrCreateLecture = (state: AppState, lectureId: LectureId): LectureState =>
  state.lectures.find((entry) => entry.lectureId === lectureId) ?? emptyLectureState(lectureId)

const replaceLecture = (
  lectures: readonly LectureState[],
  next: LectureState
): readonly LectureState[] => {
  const exists = lectures.some((entry) => entry.lectureId === next.lectureId)
  return exists
    ? lectures.map((entry) => (entry.lectureId === next.lectureId ? next : entry))
    : [...lectures, next]
}

const withLecture = (state: AppState, next: LectureState): AppState => ({
  ...state,
  lectures: replaceLecture(state.lectures, next),
})

const previousPlayback = (playback: SignedPlaybackState): SignedPlaybackResponse | null => {
  switch (playback.status) {
    case 'idle':
      return null
    case 'loading':
    case 'error':
      return playback.previous
    case 'ready':
      return playback.playback
    default:
      return assertNever(playback)
  }
}

const upsertQuizAnswer = (
  answers: readonly LectureQuizChoice[],
  questionId: string,
  selectedOptionId: string
): readonly LectureQuizChoice[] => {
  const exists = answers.some((entry) => entry.questionId === questionId)
  return exists
    ? answers.map((entry) =>
        entry.questionId === questionId ? { questionId, selectedOptionId } : entry
      )
    : [...answers, { questionId, selectedOptionId }]
}

const appendHistory = (
  history: readonly Attempt[],
  previous: Attempt | null,
  currentId: Attempt['id']
): readonly Attempt[] => {
  if (previous === null || previous.id === currentId) return history
  if (history.some((item) => item.id === previous.id)) return history
  return [...history, previous]
}

const appendGradeFromAttempt = (grades: readonly Grade[], attempt: Attempt): readonly Grade[] =>
  attempt.state.status === 'graded'
    ? [...grades, { exerciseId: attempt.state.exerciseId, outcome: attempt.state.outcome }]
    : grades

const mergeAlerts = (existing: readonly Alert[], incoming: readonly Alert[]): readonly Alert[] => {
  const byId = new Map(incoming.map((alert) => [alert.id, alert] as const))
  const updated = existing.map((alert) => byId.get(alert.id) ?? alert)
  const knownIds = new Set(existing.map((alert) => alert.id))
  const added = incoming.filter((alert) => !knownIds.has(alert.id))
  return [...updated, ...added]
}

const replaceAttemptAlerts = (attempt: Attempt, alerts: readonly Alert[]): Attempt => {
  switch (attempt.state.status) {
    case 'not_started':
      return attempt
    case 'running':
    case 'submitted':
    case 'graded':
    case 'abandoned':
      return {
        ...attempt,
        state: {
          ...attempt.state,
          alerts,
        },
      }
    default:
      return assertNever(attempt.state)
  }
}

const withoutPendingAlert = (
  pending: readonly PendingAlertAction[],
  alertId: AlertId
): readonly PendingAlertAction[] => pending.filter((entry) => entry.alertId !== alertId)

const isAlertPending = (pending: readonly PendingAlertAction[], alertId: AlertId): boolean =>
  pending.some((entry) => entry.alertId === alertId)

const previousAttemptForStart = (exercise: ExerciseState): Attempt | null => {
  switch (exercise.phase.status) {
    case 'idle':
      return null
    case 'starting':
    case 'loading':
      return exercise.phase.previous
    case 'active':
    case 'restarting':
    case 'submitting':
      return exercise.phase.attempt
    default:
      return assertNever(exercise.phase)
  }
}

const restoreAfterFailedRequest = (exercise: ExerciseState): ExerciseState['phase'] => {
  switch (exercise.phase.status) {
    case 'idle':
      return { status: 'idle' }
    case 'starting':
    case 'loading':
      return exercise.phase.previous === null
        ? { status: 'idle' }
        : { status: 'active', attempt: exercise.phase.previous, pause: runningPause() }
    case 'active':
    case 'restarting':
    case 'submitting':
      return { status: 'active', attempt: exercise.phase.attempt, pause: exercise.phase.pause }
    default:
      return assertNever(exercise.phase)
  }
}

const requestAccountAction = (
  state: AppState,
  action: AccountAction,
  effect: AppEffect
): UpdateResult =>
  state.session.status === 'signed_in' && state.session.action.status !== 'pending'
    ? {
        state: { ...state, session: { ...state.session, action: { status: 'pending', action } } },
        effects: [effect],
      }
    : noEffects(state)

export const update = (state: AppState, event: AppEvent): UpdateResult => {
  switch (event.type) {
    case 'session_requested': {
      switch (state.session.status) {
        case 'loading':
        case 'signed_in':
          return noEffects(state)
        case 'anonymous':
        case 'error':
          return {
            state: { ...state, session: { status: 'loading' } },
            effects: [{ type: 'api_load_session' }],
          }
        default:
          return assertNever(state.session)
      }
    }

    case 'session_loaded':
      return withSave({
        ...state,
        session: {
          status: 'signed_in',
          learner: event.learner,
          github: event.github,
          action: { status: 'idle' },
        },
        grades: event.grades,
      })

    case 'session_absent':
      return noEffects({ ...state, session: { status: 'anonymous' } })

    case 'session_failed':
      return noEffects({
        ...state,
        session: { status: 'error', error: event.error },
      })

    case 'session_error_dismissed':
      return state.session.status === 'error'
        ? noEffects({ ...state, session: { status: 'anonymous' } })
        : noEffects(state)

    case 'sign_out_requested':
      return requestAccountAction(
        state,
        event.scope === 'all_devices' ? 'sign_out_all' : 'sign_out',
        { type: 'api_sign_out', scope: event.scope }
      )

    case 'account_delete_requested':
      return state.session.status === 'signed_in' &&
        event.confirmLogin === state.session.github.login
        ? requestAccountAction(state, 'delete_account', {
            type: 'api_delete_account',
            confirmLogin: event.confirmLogin,
          })
        : noEffects(state)

    case 'account_action_failed':
      return state.session.status === 'signed_in' && state.session.action.status === 'pending'
        ? noEffects({
            ...state,
            session: {
              ...state.session,
              action: {
                status: 'failed',
                action: state.session.action.action,
                error: event.error,
              },
            },
          })
        : noEffects(state)

    case 'account_action_error_dismissed':
      return state.session.status === 'signed_in' && state.session.action.status === 'failed'
        ? noEffects({ ...state, session: { ...state.session, action: { status: 'idle' } } })
        : noEffects(state)

    case 'session_ended':
      return {
        state: { ...initialAppState(), storage: state.storage },
        effects: [{ type: 'storage_clear' }],
      }

    case 'attempt_start_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const canStart =
        exercise.phase.status === 'idle' ||
        (exercise.phase.status === 'active' &&
          (exercise.phase.attempt.state.status === 'graded' ||
            exercise.phase.attempt.state.status === 'abandoned'))
      if (!canStart) return noEffects(state)

      const previous = exercise.phase.status === 'active' ? exercise.phase.attempt : null
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'starting', previous },
        lastError: null,
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_start_attempt',
            exerciseId: event.exerciseId,
            request: { mode: 'start' },
          },
        ],
      }
    }

    case 'attempt_restart_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          status: 'restarting',
          attempt: exercise.phase.attempt,
          pause: exercise.phase.pause,
        },
        lastError: null,
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_start_attempt',
            exerciseId: event.exerciseId,
            request: { mode: 'restart' },
          },
        ],
      }
    }

    case 'attempt_started': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const previous = previousAttemptForStart(exercise)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'active', attempt: event.attempt, pause: runningPause() },
        history: appendHistory(exercise.history, previous, event.attempt.id),
        lastError: null,
        alerts: emptyAlertsState(),
      }
      return withSave(withExercise(state, nextExercise))
    }

    case 'attempt_load_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'idle' && exercise.phase.status !== 'active') {
        return noEffects(state)
      }
      const previous = exercise.phase.status === 'active' ? exercise.phase.attempt : null
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'loading', attemptId: event.attemptId, previous },
        lastError: null,
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_get_attempt',
            exerciseId: event.exerciseId,
            attemptId: event.attemptId,
          },
        ],
      }
    }

    case 'attempt_loaded': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'active', attempt: event.attempt, pause: runningPause() },
        lastError: null,
        alerts: emptyAlertsState(),
      }
      return withSave(withExercise(state, nextExercise))
    }

    case 'attempt_submit_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          status: 'submitting',
          attempt: exercise.phase.attempt,
          pause: exercise.phase.pause,
        },
        lastError: null,
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_submit_attempt',
            exerciseId: event.exerciseId,
            attemptId: exercise.phase.attempt.id,
            request: { note: exercise.draftNote },
          },
        ],
      }
    }

    case 'attempt_submitted': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'active', attempt: event.attempt, pause: runningPause() },
        lastError: null,
        alerts: emptyAlertsState(),
      }
      const nextState: AppState = {
        ...withExercise(state, nextExercise),
        grades: appendGradeFromAttempt(state.grades, event.attempt),
      }
      return withSave(nextState)
    }

    case 'attempt_request_failed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: restoreAfterFailedRequest(exercise),
        lastError: { source: 'api', error: event.error },
      }
      return noEffects(withExercise(state, nextExercise))
    }

    case 'attempt_domain_event': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active') return noEffects(state)

      const transitioned = transition(exercise.phase.attempt.state, event.event)
      if (transitioned.kind === 'err') {
        const failedExercise: ExerciseState = {
          ...exercise,
          lastError: { source: 'transition', error: transitioned.error },
        }
        return noEffects(withExercise(state, failedExercise))
      }

      const nextAttempt: Attempt = {
        id: exercise.phase.attempt.id,
        state: transitioned.value,
      }
      const nextPause: PauseState =
        nextAttempt.state.status === 'running' ? exercise.phase.pause : runningPause()
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'active', attempt: nextAttempt, pause: nextPause },
        lastError: null,
      }
      const nextState: AppState = {
        ...withExercise(state, nextExercise),
        grades: appendGradeFromAttempt(state.grades, nextAttempt),
      }
      return withSave(nextState)
    }

    case 'attempt_paused': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.state.status !== 'running' ||
        exercise.phase.attempt.state.policy.pressure !== 'practice' ||
        exercise.phase.pause.status === 'paused'
      ) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          ...exercise.phase,
          pause: {
            status: 'paused',
            pausedAt: event.at,
            totalPausedMs: exercise.phase.pause.totalPausedMs,
          },
        },
      }
      return withSave(withExercise(state, nextExercise))
    }

    case 'attempt_resumed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.pause.status !== 'paused') {
        return noEffects(state)
      }
      const pausedDuration = Math.max(0, event.at - exercise.phase.pause.pausedAt)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          ...exercise.phase,
          pause: runningPause(exercise.phase.pause.totalPausedMs + pausedDuration),
        },
      }
      return withSave(withExercise(state, nextExercise))
    }

    case 'draft_note_changed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.draftNote === event.note) return noEffects(state)
      return withSave(withExercise(state, { ...exercise, draftNote: event.note }))
    }

    case 'clock_preference_changed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.clockPreference === event.preference) return noEffects(state)
      return withSave(withExercise(state, { ...exercise, clockPreference: event.preference }))
    }

    case 'exercise_error_dismissed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.lastError === null) return noEffects(state)
      return noEffects(withExercise(state, { ...exercise, lastError: null }))
    }

    case 'alerts_load_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.state.status === 'not_started' ||
        exercise.alerts.sync.status === 'loading'
      ) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          sync: { status: 'loading' },
          error: null,
        },
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_list_alerts',
            exerciseId: event.exerciseId,
            attemptId: exercise.phase.attempt.id,
          },
        ],
      }
    }

    case 'alerts_loaded': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.id !== event.attemptId ||
        exercise.phase.attempt.state.status === 'not_started'
      ) {
        return noEffects(state)
      }
      const merged = mergeAlerts(exercise.phase.attempt.state.alerts, event.alerts)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          ...exercise.phase,
          attempt: replaceAttemptAlerts(exercise.phase.attempt, merged),
        },
        alerts: {
          ...exercise.alerts,
          sync: { status: 'idle' },
          error: null,
        },
      }
      return withSave(withExercise(state, nextExercise))
    }

    case 'alerts_load_failed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.id !== event.attemptId) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          sync: { status: 'idle' },
          error: event.error,
        },
      }
      return noEffects(withExercise(state, nextExercise))
    }

    case 'alert_ack_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
        return noEffects(state)
      }
      const target = exercise.phase.attempt.state.alerts.find((alert) => alert.id === event.alertId)
      if (
        target === undefined ||
        target.status !== 'firing' ||
        isAlertPending(exercise.alerts.pendingActions, event.alertId)
      ) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          pendingActions: [
            ...exercise.alerts.pendingActions,
            { alertId: event.alertId, kind: 'ack' },
          ],
          error: null,
        },
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_acknowledge_alert',
            exerciseId: event.exerciseId,
            attemptId: exercise.phase.attempt.id,
            alertId: event.alertId,
          },
        ],
      }
    }

    case 'alert_silence_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
        return noEffects(state)
      }
      const target = exercise.phase.attempt.state.alerts.find((alert) => alert.id === event.alertId)
      if (
        target === undefined ||
        target.status === 'resolved' ||
        isAlertPending(exercise.alerts.pendingActions, event.alertId)
      ) {
        return noEffects(state)
      }
      const trimmedReason = event.reason.trim()
      if (
        !Number.isInteger(event.durationMs) ||
        event.durationMs <= 0 ||
        trimmedReason.length === 0
      ) {
        return noEffects(
          withExercise(state, {
            ...exercise,
            alerts: {
              ...exercise.alerts,
              error: {
                code: 'bad_request',
                message: 'Silence requires a positive duration and a reason.',
              },
            },
          })
        )
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          pendingActions: [
            ...exercise.alerts.pendingActions,
            { alertId: event.alertId, kind: 'silence' },
          ],
          error: null,
        },
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_silence_alert',
            exerciseId: event.exerciseId,
            attemptId: exercise.phase.attempt.id,
            alertId: event.alertId,
            request: { durationMs: event.durationMs, reason: trimmedReason },
          },
        ],
      }
    }

    case 'alert_acknowledged':
    case 'alert_silenced': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.id !== event.attemptId ||
        exercise.phase.attempt.state.status === 'not_started'
      ) {
        return noEffects(state)
      }
      const merged = mergeAlerts(exercise.phase.attempt.state.alerts, [event.alert])
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          ...exercise.phase,
          attempt: replaceAttemptAlerts(exercise.phase.attempt, merged),
        },
        alerts: {
          ...exercise.alerts,
          pendingActions: withoutPendingAlert(exercise.alerts.pendingActions, event.alert.id),
          error: null,
        },
      }
      return withSave(withExercise(state, nextExercise))
    }

    case 'alert_action_failed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.id !== event.attemptId) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          pendingActions: withoutPendingAlert(exercise.alerts.pendingActions, event.alertId),
          error: event.error,
        },
      }
      return noEffects(withExercise(state, nextExercise))
    }

    case 'alerts_error_dismissed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.alerts.error === null) return noEffects(state)
      return noEffects(
        withExercise(state, {
          ...exercise,
          alerts: { ...exercise.alerts, error: null },
        })
      )
    }

    case 'video_manifest_requested': {
      if (state.videoManifest.status === 'loading') return noEffects(state)
      return {
        state: { ...state, videoManifest: { status: 'loading' } },
        effects: [{ type: 'api_get_video_manifest' }],
      }
    }

    case 'video_manifest_loaded':
      return noEffects({
        ...state,
        videoManifest: { status: 'ready', entries: event.entries },
      })

    case 'video_manifest_failed':
      return noEffects({
        ...state,
        videoManifest: { status: 'error', error: event.error },
      })

    case 'lecture_playback_requested': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.playback.status === 'loading') return noEffects(state)
      return {
        state: withLecture(state, {
          ...lecture,
          playback: { status: 'loading', previous: previousPlayback(lecture.playback) },
        }),
        effects: [{ type: 'api_sign_playback', lectureId: event.lectureId }],
      }
    }

    case 'lecture_playback_loaded': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      return noEffects(
        withLecture(state, {
          ...lecture,
          playback: { status: 'ready', playback: event.playback },
        })
      )
    }

    case 'lecture_playback_failed': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      return noEffects(
        withLecture(state, {
          ...lecture,
          playback: {
            status: 'error',
            error: event.error,
            previous: previousPlayback(lecture.playback),
          },
        })
      )
    }

    case 'lecture_video_position_changed': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      const normalized = Number.isFinite(event.positionSeconds)
        ? Math.max(0, Math.floor(event.positionSeconds))
        : 0
      if (lecture.positionSeconds === normalized) return noEffects(state)
      return withSave(withLecture(state, { ...lecture, positionSeconds: normalized }))
    }

    case 'lecture_quiz_answer_selected': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.quiz.phase.status === 'submitting') return noEffects(state)
      const nextAnswers = upsertQuizAnswer(lecture.quiz.answers, event.questionId, event.optionId)
      return noEffects(
        withLecture(state, {
          ...lecture,
          quiz: {
            ...lecture.quiz,
            answers: nextAnswers,
            error: null,
          },
        })
      )
    }

    case 'lecture_quiz_submit_requested': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.quiz.phase.status === 'submitting' || lecture.quiz.answers.length === 0) {
        return noEffects(state)
      }
      const lastResult = lecture.quiz.phase.status === 'graded' ? lecture.quiz.phase.result : null
      return {
        state: withLecture(state, {
          ...lecture,
          quiz: {
            ...lecture.quiz,
            phase: { status: 'submitting', lastResult },
            error: null,
          },
        }),
        effects: [
          {
            type: 'api_submit_lecture_quiz',
            lectureId: event.lectureId,
            request: { answers: lecture.quiz.answers },
          },
        ],
      }
    }

    case 'lecture_quiz_submitted': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      return withSave(
        withLecture(state, {
          ...lecture,
          quiz: {
            ...lecture.quiz,
            phase: { status: 'graded', result: event.result },
            error: null,
          },
        })
      )
    }

    case 'lecture_quiz_submit_failed': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      const restoredPhase =
        lecture.quiz.phase.status === 'submitting'
          ? lecture.quiz.phase.lastResult === null
            ? ({ status: 'idle' } as const)
            : ({ status: 'graded', result: lecture.quiz.phase.lastResult } as const)
          : lecture.quiz.phase
      return noEffects(
        withLecture(state, {
          ...lecture,
          quiz: {
            ...lecture.quiz,
            phase: restoredPhase,
            error: event.error,
          },
        })
      )
    }

    case 'lecture_quiz_reset': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.quiz.phase.status === 'submitting') return noEffects(state)
      const hadSavedResult = lecture.quiz.phase.status === 'graded'
      const next = withLecture(state, {
        ...lecture,
        quiz: emptyLectureQuizState(),
      })
      return hadSavedResult ? withSave(next) : noEffects(next)
    }

    case 'lecture_quiz_error_dismissed': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.quiz.error === null) return noEffects(state)
      return noEffects(
        withLecture(state, {
          ...lecture,
          quiz: { ...lecture.quiz, error: null },
        })
      )
    }

    case 'storage_save_failed':
      return noEffects({
        ...state,
        storage: { status: 'save_failed', message: event.message },
      })

    case 'app_reset':
      return {
        state: initialAppState(),
        effects: [{ type: 'storage_clear' }],
      }

    default:
      return assertNever(event)
  }
}

export const replayAppEvents = (initial: AppState, events: readonly AppEvent[]): AppState =>
  events.reduce((state, event) => update(state, event).state, initial)
