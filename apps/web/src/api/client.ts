import type {
  ActId,
  ActReviewSummary,
  Alert,
  AlertId,
  AlertListResponse,
  ApiError,
  Attempt,
  AttemptId,
  BillingPortalResponse,
  CheckoutSessionRequest,
  CheckoutSessionResponse,
  DeleteAccountRequest,
  DeleteAccountResponse,
  EntitlementListResponse,
  ExerciseId,
  FavorListResponse,
  GradeRecordListResponse,
  IngestAlertmanagerRequest,
  IngestAlertmanagerResponse,
  LectureId,
  LectureQuizResult,
  LogoutResponse,
  MeResponse,
  Message,
  PostmortemCheckResult,
  PostmortemSubmission,
  PostRoomMessageRequest,
  PreventionStatus,
  RematchRecord,
  RematchSubmission,
  RunnerReportRequest,
  RunnerReportResponse,
  RunnerTokenResponse,
  Session,
  SignedPlaybackResponse,
  SilenceAlertRequest,
  StartAttemptRequest,
  SubmitAttemptRequest,
  SubmitLectureQuizRequest,
  VideoManifestResponse,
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
  readonly getSession: () => Promise<Result<Session, ApiError>>
  readonly logout: () => Promise<Result<LogoutResponse, ApiError>>
  readonly logoutAll: () => Promise<Result<LogoutResponse, ApiError>>
  readonly deleteAccount: (
    request: DeleteAccountRequest
  ) => Promise<Result<DeleteAccountResponse, ApiError>>
  readonly listGradeRecords: () => Promise<Result<GradeRecordListResponse, ApiError>>
  readonly submitPostmortem: (
    attemptId: AttemptId,
    request: PostmortemSubmission
  ) => Promise<Result<PostmortemCheckResult, ApiError>>
  readonly submitRematch: (
    attemptId: AttemptId,
    request: RematchSubmission
  ) => Promise<Result<RematchRecord, ApiError>>
  readonly getPreventionStatus: (
    exerciseId: ExerciseId
  ) => Promise<Result<PreventionStatus, ApiError>>
  readonly getActReview: (actId: ActId) => Promise<Result<ActReviewSummary, ApiError>>
  readonly listFavors: () => Promise<Result<FavorListResponse, ApiError>>
  readonly getVideoManifest: () => Promise<Result<VideoManifestResponse, ApiError>>
  readonly signPlayback: (lectureId: LectureId) => Promise<Result<SignedPlaybackResponse, ApiError>>
  readonly submitLectureQuiz: (
    lectureId: LectureId,
    request: SubmitLectureQuizRequest
  ) => Promise<Result<LectureQuizResult, ApiError>>
  readonly listEntitlements: () => Promise<Result<EntitlementListResponse, ApiError>>
  readonly createCheckoutSession: (
    request: CheckoutSessionRequest
  ) => Promise<Result<CheckoutSessionResponse, ApiError>>
  readonly createBillingPortalSession: () => Promise<Result<BillingPortalResponse, ApiError>>
}
