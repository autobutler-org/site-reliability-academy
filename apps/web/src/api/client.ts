import type {
  ApiError,
  Attempt,
  AttemptId,
  ExerciseId,
  MeResponse,
  StartAttemptRequest,
  SubmitAttemptRequest,
} from '@sra/domain/contract'
import type { Result } from '@sra/domain/result'

export type ApiClient = {
  readonly getMe: () => Promise<Result<MeResponse, ApiError>>
  readonly startAttempt: (
    exerciseId: ExerciseId,
    request?: StartAttemptRequest
  ) => Promise<Result<Attempt, ApiError>>
  readonly getAttempt: (attemptId: AttemptId) => Promise<Result<Attempt, ApiError>>
  readonly submitAttempt: (
    attemptId: AttemptId,
    request?: SubmitAttemptRequest
  ) => Promise<Result<Attempt, ApiError>>
}
