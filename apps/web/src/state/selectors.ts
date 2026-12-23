import type {
  Alert,
  AlertId,
  Attempt,
  ExerciseId,
  LectureId,
  LectureQuizQuestionResult,
  VideoManifestEntry,
} from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'

import { emptyExerciseState, emptyLectureState } from './reducer'
import type {
  AlertActionKind,
  AlertFilter,
  AppState,
  ExerciseState,
  LectureQuizState,
  LectureState,
  SignedPlaybackState,
} from './types'

export const getExerciseState = (state: AppState, exerciseId: ExerciseId): ExerciseState =>
  state.exercises.find((entry) => entry.exerciseId === exerciseId) ?? emptyExerciseState(exerciseId)

export const selectActiveAttempt = (state: AppState, exerciseId: ExerciseId): Attempt | null => {
  const { phase } = getExerciseState(state, exerciseId)
  switch (phase.status) {
    case 'idle':
      return null
    case 'starting':
    case 'loading':
      return phase.previous
    case 'active':
    case 'restarting':
    case 'submitting':
      return phase.attempt
    default:
      return assertNever(phase)
  }
}

export const canPauseExercise = (exercise: ExerciseState): boolean =>
  exercise.phase.status === 'active' &&
  exercise.phase.attempt.state.status === 'running' &&
  exercise.phase.attempt.state.policy.pressure === 'practice'

export const canRestartExercise = (exercise: ExerciseState): boolean => {
  if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
    return false
  }
  const { policy, restarts } = exercise.phase.attempt.state
  switch (policy.pressure) {
    case 'practice':
    case 'module_final':
      return true
    case 'act_final':
      return restarts < policy.restartLimit
    default:
      return assertNever(policy)
  }
}

export const selectEffectiveElapsedMs = (exercise: ExerciseState, now: number): number | null => {
  if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
    return null
  }
  if (
    exercise.phase.attempt.state.policy.pressure === 'practice' ||
    exercise.clockPreference === 'untimed'
  ) {
    return null
  }
  return Math.max(
    0,
    now - exercise.phase.attempt.state.startedAt - exercise.phase.pause.totalPausedMs
  )
}

const attemptFromPhase = (phase: ExerciseState['phase']): Attempt | null => {
  switch (phase.status) {
    case 'idle':
      return null
    case 'starting':
    case 'loading':
      return phase.previous
    case 'active':
    case 'restarting':
    case 'submitting':
      return phase.attempt
    default:
      return assertNever(phase)
  }
}

export const selectAttemptAlerts = (exercise: ExerciseState): readonly Alert[] => {
  const attempt = attemptFromPhase(exercise.phase)
  if (attempt === null || attempt.state.status === 'not_started') return []
  return attempt.state.alerts
}

export const selectFilteredAlerts = (
  alerts: readonly Alert[],
  filter: AlertFilter
): readonly Alert[] => {
  switch (filter) {
    case 'all':
      return alerts
    case 'firing':
    case 'acknowledged':
    case 'silenced':
    case 'resolved':
      return alerts.filter((alert) => alert.status === filter)
    default:
      return assertNever(filter)
  }
}

export const selectAlertCounts = (
  alerts: readonly Alert[]
): Readonly<Record<AlertFilter, number>> => ({
  firing: alerts.filter((alert) => alert.status === 'firing').length,
  acknowledged: alerts.filter((alert) => alert.status === 'acknowledged').length,
  silenced: alerts.filter((alert) => alert.status === 'silenced').length,
  resolved: alerts.filter((alert) => alert.status === 'resolved').length,
  all: alerts.length,
})

export const selectAlertFiringDurationMs = (alert: Alert, now: number): number =>
  alert.status === 'resolved'
    ? Math.max(0, alert.resolvedAt - alert.firedAt)
    : Math.max(0, now - alert.firedAt)

export const selectSilenceRemainingMs = (alert: Alert, now: number): number | null =>
  alert.status === 'silenced' ? Math.max(0, alert.silencedUntil - now) : null

export const selectPendingAlertAction = (
  exercise: ExerciseState,
  alertId: AlertId
): AlertActionKind | null =>
  exercise.alerts.pendingActions.find((entry) => entry.alertId === alertId)?.kind ?? null

export const canAcknowledgeAlert = (exercise: ExerciseState, alert: Alert): boolean =>
  exercise.phase.status === 'active' &&
  exercise.phase.attempt.state.status === 'running' &&
  alert.status === 'firing' &&
  selectPendingAlertAction(exercise, alert.id) === null

export const canSilenceAlert = (exercise: ExerciseState, alert: Alert): boolean =>
  exercise.phase.status === 'active' &&
  exercise.phase.attempt.state.status === 'running' &&
  alert.status !== 'resolved' &&
  selectPendingAlertAction(exercise, alert.id) === null

export const getLectureState = (state: AppState, lectureId: LectureId): LectureState =>
  state.lectures.find((entry) => entry.lectureId === lectureId) ?? emptyLectureState(lectureId)

export const selectVideoManifestEntry = (
  state: AppState,
  lectureId: LectureId
): VideoManifestEntry | null =>
  state.videoManifest.status === 'ready'
    ? (state.videoManifest.entries.find((entry) => entry.lectureId === lectureId) ?? null)
    : null

export const selectLecturePlaybackExpired = (playback: SignedPlaybackState, now: number): boolean =>
  playback.status === 'ready' && now >= playback.playback.expiresAt

export const selectLectureQuizAnswer = (
  quiz: LectureQuizState,
  questionId: string
): string | undefined =>
  quiz.answers.find((entry) => entry.questionId === questionId)?.selectedOptionId

export const selectLectureQuizQuestionResult = (
  quiz: LectureQuizState,
  questionId: string
): LectureQuizQuestionResult | null => {
  switch (quiz.phase.status) {
    case 'idle':
      return null
    case 'submitting':
      return quiz.phase.lastResult?.results.find((entry) => entry.questionId === questionId) ?? null
    case 'graded':
      return quiz.phase.result.results.find((entry) => entry.questionId === questionId) ?? null
    default:
      return assertNever(quiz.phase)
  }
}
