import { useEffect } from 'react'

import type { ExerciseId } from '@sra/domain/contract'

import type { LabWorkspaceState } from '../runtime'
import type { AppDispatch, ExerciseState } from '../state'

export function useRoomSymptomSync(
  exerciseId: ExerciseId,
  exercise: ExerciseState,
  runtimeState: LabWorkspaceState,
  dispatch: AppDispatch
): void {
  const attemptId =
    exercise.phase.status === 'active' && exercise.phase.attempt.state.status === 'running'
      ? exercise.phase.attempt.id
      : null
  const readyForAttempt =
    attemptId !== null && runtimeState.phase === 'ready' && runtimeState.attemptId === attemptId
  const cleared =
    readyForAttempt &&
    runtimeState.symptoms.symptoms.length > 0 &&
    runtimeState.symptoms.symptoms.every((symptom) => symptom.state === 'absent')
  const checkedAt = readyForAttempt ? runtimeState.symptoms.checkedAt : null
  const recordedCleared = exercise.room.symptomCleared

  useEffect(() => {
    if (!readyForAttempt || attemptId === null || checkedAt === null) return
    if (recordedCleared === cleared) return
    dispatch({
      type: 'room_symptom_changed',
      exerciseId,
      attemptId,
      cleared,
      at: checkedAt,
    })
  }, [readyForAttempt, attemptId, checkedAt, recordedCleared, cleared, dispatch, exerciseId])
}
