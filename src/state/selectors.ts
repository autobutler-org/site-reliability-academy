import type { Attempt, ExerciseId } from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'

import { emptyExerciseState } from './reducer'
import type { AppState, ExerciseState } from './types'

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
