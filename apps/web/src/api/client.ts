import type {
  Alert,
  AlertId,
  AlertListResponse,
  ApiError,
  Attempt,
  AttemptId,
  ExerciseId,
  IngestAlertmanagerRequest,
  IngestAlertmanagerResponse,
  MeResponse,
  Message,
  PostRoomMessageRequest,
  RunnerReportRequest,
  RunnerReportResponse,
  RunnerTokenResponse,
  SilenceAlertRequest,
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
  readonly listAlerts: (attemptId: AttemptId) => Promise<Result<AlertListResponse, ApiError>>
  readonly acknowledgeAlert: (
    attemptId: AttemptId,
    alertId: AlertId
  ) => Promise<Result<Alert, ApiError>>
  readonly silenceAlert: (
    attemptId: AttemptId,
    alertId: AlertId,
    request: SilenceAlertRequest
  ) => Promise<Result<Alert, ApiError>>
  readonly postRoomMessage: (
    attemptId: AttemptId,
    request: PostRoomMessageRequest
  ) => Promise<Result<Message, ApiError>>
  readonly issueRunnerToken: (
    attemptId: AttemptId
  ) => Promise<Result<RunnerTokenResponse, ApiError>>
  readonly reportRunner: (
    token: string,
    request: RunnerReportRequest
  ) => Promise<Result<RunnerReportResponse, ApiError>>
  readonly ingestAlertmanager: (
    token: string,
    request: IngestAlertmanagerRequest
  ) => Promise<Result<IngestAlertmanagerResponse, ApiError>>
}
