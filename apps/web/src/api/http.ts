import {
  ActReviewSummarySchema,
  AlertListResponseSchema,
  AlertSchema,
  AttemptSchema,
  BillingPortalResponseSchema,
  CheckoutSessionResponseSchema,
  DeleteAccountResponseSchema,
  EntitlementListResponseSchema,
  FavorListResponseSchema,
  GradeRecordListResponseSchema,
  IngestAlertmanagerResponseSchema,
  LogoutResponseSchema,
  MeResponseSchema,
  MessageSchema,
  PostmortemCheckResultSchema,
  PreventionStatusSchema,
  RematchRecordSchema,
  RunnerReportResponseSchema,
  RunnerTokenResponseSchema,
  SessionSchema,
  SignedPlaybackResponseSchema,
  VideoManifestResponseSchema,
  WireErrorSchema,
  type ActId,
  type ActReviewSummary,
  type Alert,
  type AlertId,
  type AlertListResponse,
  type ApiError,
  type Attempt,
  type AttemptId,
  type BillingPortalResponse,
  type CheckoutSessionRequest,
  type CheckoutSessionResponse,
  type DeleteAccountRequest,
  type DeleteAccountResponse,
  type EntitlementListResponse,
  type ExerciseId,
  type FavorListResponse,
  type GradeRecordListResponse,
  type IngestAlertmanagerRequest,
  type IngestAlertmanagerResponse,
  type LectureId,
  type LogoutRequest,
  type LogoutResponse,
  type MeResponse,
  type Message,
  type PostmortemCheckResult,
  type PostmortemSubmission,
  type PostRoomMessageRequest,
  type PreventionStatus,
  type RematchRecord,
  type RematchSubmission,
  type RunnerReportRequest,
  type RunnerReportResponse,
  type RunnerTokenResponse,
  type Session,
  type SignedPlaybackResponse,
  type SilenceAlertRequest,
  type StartAttemptRequest,
  type SubmitAttemptRequest,
  type VideoManifestResponse,
} from '@sra/domain/contract'
import { parseWith, type ParseIssue } from '@sra/domain/parse'
import { err, ok, type Result } from '@sra/domain/result'
import type { z } from 'zod'

import type { ApiClient } from './client'

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type HttpApiClientOptions = {
  readonly baseUrl: string
  readonly fetch: FetchLike
  readonly headers?: Readonly<Record<string, string>>
}

type NormalizedHttpConfig = {
  readonly baseUrl: string
  readonly fetch: FetchLike
  readonly headers: Readonly<Record<string, string>>
}

const DEFAULT_START_REQUEST: StartAttemptRequest = { mode: 'start' }
const DEFAULT_SUBMIT_REQUEST: SubmitAttemptRequest = { note: '' }
const LOGOUT_REQUEST: LogoutRequest = {}

const errorMessage = (cause: unknown, fallback: string): string =>
  cause instanceof Error && cause.message.length > 0 ? cause.message : fallback

const formatIssues = (issues: readonly ParseIssue[]): string =>
  issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join('.') : '(root)'}: ${issue.message}`)
    .join('; ')

const normalizeBaseUrl = (baseUrl: string): string => baseUrl.replace(/\/+$/, '')

const safeFetch = async (
  fetchFn: FetchLike,
  url: string,
  init: RequestInit
): Promise<Result<Response, ApiError>> => {
  try {
    return ok(await fetchFn(url, init))
  } catch (cause) {
    return err({ code: 'network', message: errorMessage(cause, 'Network request failed') })
  }
}

const safeReadJson = async (response: Response): Promise<Result<unknown, ApiError>> => {
  try {
    const text = await response.text()
    const parsed: unknown = JSON.parse(text)
    return ok(parsed)
  } catch (cause) {
    return err({
      code: 'invalid_response',
      status: response.status,
      message: errorMessage(cause, `Response was not valid JSON (HTTP ${response.status})`),
    })
  }
}

const requestJson = async <S extends z.ZodType>(
  config: NormalizedHttpConfig,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  schema: S,
  body?: unknown,
  bearerToken?: string
): Promise<Result<z.output<S>, ApiError>> => {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...config.headers,
    ...(bearerToken !== undefined ? { Authorization: `Bearer ${bearerToken}` } : {}),
  }
  const init: RequestInit =
    body === undefined ? { method, headers } : { method, headers, body: JSON.stringify(body) }

  const fetched = await safeFetch(config.fetch, `${config.baseUrl}${path}`, init)
  if (fetched.kind === 'err') return fetched

  const response = fetched.value
  const payload = await safeReadJson(response)
  if (payload.kind === 'err') return payload

  if (!response.ok) {
    const parsedError = parseWith(WireErrorSchema)(payload.value)
    return parsedError.kind === 'ok'
      ? err(parsedError.value)
      : err({
          code: 'invalid_response',
          status: response.status,
          message: `Error response did not match API error contract (HTTP ${response.status})`,
        })
  }

  const parsed = parseWith(schema)(payload.value)
  return parsed.kind === 'ok'
    ? ok(parsed.value)
    : err({
        code: 'invalid_response',
        status: response.status,
        message: `Response did not match contract schema: ${formatIssues(parsed.error)}`,
      })
}

const attemptPath = (attemptId: AttemptId): string => `/attempts/${encodeURIComponent(attemptId)}`

const alertPath = (attemptId: AttemptId, alertId: AlertId): string =>
  `${attemptPath(attemptId)}/alerts/${encodeURIComponent(alertId)}`

export const createHttpApiClient = (options: HttpApiClientOptions): ApiClient => {
  const config: NormalizedHttpConfig = {
    baseUrl: normalizeBaseUrl(options.baseUrl),
    fetch: options.fetch,
    headers: options.headers ?? {},
  }

  return {
    getMe: (): Promise<Result<MeResponse, ApiError>> =>
      requestJson(config, 'GET', '/me', MeResponseSchema),
    startAttempt: (
      exerciseId: ExerciseId,
      request: StartAttemptRequest = DEFAULT_START_REQUEST
    ): Promise<Result<Attempt, ApiError>> =>
      requestJson(
        config,
        'POST',
        `/exercises/${encodeURIComponent(exerciseId)}/attempts`,
        AttemptSchema,
        request
      ),
    getAttempt: (attemptId: AttemptId): Promise<Result<Attempt, ApiError>> =>
      requestJson(config, 'GET', attemptPath(attemptId), AttemptSchema),
    submitAttempt: (
      attemptId: AttemptId,
      request: SubmitAttemptRequest = DEFAULT_SUBMIT_REQUEST
    ): Promise<Result<Attempt, ApiError>> =>
      requestJson(config, 'POST', `${attemptPath(attemptId)}/submit`, AttemptSchema, request),
    listAlerts: (attemptId: AttemptId): Promise<Result<AlertListResponse, ApiError>> =>
      requestJson(config, 'GET', `${attemptPath(attemptId)}/alerts`, AlertListResponseSchema),
    acknowledgeAlert: (attemptId: AttemptId, alertId: AlertId): Promise<Result<Alert, ApiError>> =>
      requestJson(config, 'POST', `${alertPath(attemptId, alertId)}/ack`, AlertSchema),
    silenceAlert: (
      attemptId: AttemptId,
      alertId: AlertId,
      request: SilenceAlertRequest
    ): Promise<Result<Alert, ApiError>> =>
      requestJson(config, 'POST', `${alertPath(attemptId, alertId)}/silence`, AlertSchema, request),
    postRoomMessage: (
      attemptId: AttemptId,
      request: PostRoomMessageRequest
    ): Promise<Result<Message, ApiError>> =>
      requestJson(config, 'POST', `${attemptPath(attemptId)}/room`, MessageSchema, request),
    issueRunnerToken: (attemptId: AttemptId): Promise<Result<RunnerTokenResponse, ApiError>> =>
      requestJson(
        config,
        'POST',
        `${attemptPath(attemptId)}/runner-token`,
        RunnerTokenResponseSchema
      ),
    reportRunner: (
      token: string,
      request: RunnerReportRequest
    ): Promise<Result<RunnerReportResponse, ApiError>> =>
      requestJson(config, 'POST', '/runner/report', RunnerReportResponseSchema, request, token),
    ingestAlertmanager: (
      token: string,
      request: IngestAlertmanagerRequest
    ): Promise<Result<IngestAlertmanagerResponse, ApiError>> =>
      requestJson(
        config,
        'POST',
        '/ingest/alertmanager',
        IngestAlertmanagerResponseSchema,
        request,
        token
      ),
    getSession: (): Promise<Result<Session, ApiError>> =>
      requestJson(config, 'GET', '/session', SessionSchema),
    logout: (): Promise<Result<LogoutResponse, ApiError>> =>
      requestJson(config, 'POST', '/auth/logout', LogoutResponseSchema, LOGOUT_REQUEST),
    logoutAll: (): Promise<Result<LogoutResponse, ApiError>> =>
      requestJson(config, 'POST', '/auth/logout-all', LogoutResponseSchema, LOGOUT_REQUEST),
    deleteAccount: (
      request: DeleteAccountRequest
    ): Promise<Result<DeleteAccountResponse, ApiError>> =>
      requestJson(config, 'DELETE', '/me', DeleteAccountResponseSchema, request),
    listGradeRecords: (): Promise<Result<GradeRecordListResponse, ApiError>> =>
      requestJson(config, 'GET', '/me/grades', GradeRecordListResponseSchema),
    submitPostmortem: (
      attemptId: AttemptId,
      request: PostmortemSubmission
    ): Promise<Result<PostmortemCheckResult, ApiError>> =>
      requestJson(
        config,
        'POST',
        `${attemptPath(attemptId)}/postmortem`,
        PostmortemCheckResultSchema,
        request
      ),
    submitRematch: (
      attemptId: AttemptId,
      request: RematchSubmission
    ): Promise<Result<RematchRecord, ApiError>> =>
      requestJson(
        config,
        'POST',
        `${attemptPath(attemptId)}/rematch`,
        RematchRecordSchema,
        request
      ),
    getPreventionStatus: (exerciseId: ExerciseId): Promise<Result<PreventionStatus, ApiError>> =>
      requestJson(
        config,
        'GET',
        `/exercises/${encodeURIComponent(exerciseId)}/prevention`,
        PreventionStatusSchema
      ),
    getActReview: (actId: ActId): Promise<Result<ActReviewSummary, ApiError>> =>
      requestJson(
        config,
        'GET',
        `/acts/${encodeURIComponent(actId)}/review`,
        ActReviewSummarySchema
      ),
    listFavors: (): Promise<Result<FavorListResponse, ApiError>> =>
      requestJson(config, 'GET', '/me/favors', FavorListResponseSchema),
    getVideoManifest: (): Promise<Result<VideoManifestResponse, ApiError>> =>
      requestJson(config, 'GET', '/videos', VideoManifestResponseSchema),
    signPlayback: (lectureId: LectureId): Promise<Result<SignedPlaybackResponse, ApiError>> =>
      requestJson(
        config,
        'POST',
        `/lectures/${encodeURIComponent(lectureId)}/playback`,
        SignedPlaybackResponseSchema
      ),
    listEntitlements: (): Promise<Result<EntitlementListResponse, ApiError>> =>
      requestJson(config, 'GET', '/me/entitlements', EntitlementListResponseSchema),
    createCheckoutSession: (
      request: CheckoutSessionRequest
    ): Promise<Result<CheckoutSessionResponse, ApiError>> =>
      requestJson(config, 'POST', '/billing/checkout', CheckoutSessionResponseSchema, request),
    createBillingPortalSession: (): Promise<Result<BillingPortalResponse, ApiError>> =>
      requestJson(config, 'POST', '/billing/portal', BillingPortalResponseSchema),
  }
}
