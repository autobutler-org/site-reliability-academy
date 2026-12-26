import { loadOutline } from '@sra/content/outline'
import type { Act, Exercise } from '@sra/content/schema'
import {
  notStarted,
  replacement,
  replay,
  type AlertDetails,
  type AttemptEvent,
  type InvalidTransition,
  type NotStarted,
} from '@sra/domain/attempt'
import {
  ActReviewSummarySchema,
  AlertListResponseSchema,
  AlertSchema,
  AlertSeveritySchema,
  AttemptSchema,
  BillingPortalResponseSchema,
  CheckoutSessionRequestSchema,
  CheckoutSessionResponseSchema,
  DeleteAccountRequestSchema,
  DeleteAccountResponseSchema,
  EntitlementListResponseSchema,
  FavorListResponseSchema,
  GradeRecordListResponseSchema,
  IngestAlertmanagerRequestSchema,
  IngestAlertmanagerResponseSchema,
  LectureQuizResultSchema,
  LogoutResponseSchema,
  MeResponseSchema,
  MessageSchema,
  PostmortemCheckResultSchema,
  PostmortemSubmissionSchema,
  PostRoomMessageRequestSchema,
  PreventionStatusSchema,
  RematchRecordSchema,
  RematchSubmissionSchema,
  RunnerReportRequestSchema,
  RunnerReportResponseSchema,
  RunnerTokenResponseSchema,
  SessionSchema,
  SignedPlaybackResponseSchema,
  SilenceAlertRequestSchema,
  SubmitLectureQuizRequestSchema,
  VideoManifestResponseSchema,
  type ActId,
  type ActReviewSummary,
  type Alert,
  type AlertId,
  type AlertListResponse,
  type AlertmanagerAlert,
  type ApiError,
  type Attempt,
  type AttemptId,
  type AttemptState,
  type BillingPortalResponse,
  type CheckoutSessionRequest,
  type CheckoutSessionResponse,
  type DeleteAccountRequest,
  type DeleteAccountResponse,
  type Entitlement,
  type EntitlementListResponse,
  type ErrorBudgetScore,
  type ExerciseId,
  type FavorListResponse,
  type FavorRecord,
  type ForkConnection,
  type GitHubIdentity,
  type Grade,
  type GradeRecord,
  type GradeRecordListResponse,
  type IngestAlertmanagerRequest,
  type IngestAlertmanagerResponse,
  type Learner,
  type LectureId,
  type LectureQuizQuestionResult,
  type LectureQuizResult,
  type LogoutResponse,
  type MeResponse,
  type Message,
  type MessageId,
  type Outcome,
  type PostmortemCheck,
  type PostmortemCheckResult,
  type PostmortemSubmission,
  type PostRoomMessageRequest,
  type PreventionStatus,
  type RematchRecord,
  type RematchSubmission,
  type RestartPolicy,
  type RunnerReportRequest,
  type RunnerReportResponse,
  type RunnerTokenResponse,
  type Seed,
  type Session,
  type SignedPlaybackResponse,
  type SilenceAlertRequest,
  type StartAttemptRequest,
  type SubmitAttemptRequest,
  type SubmitLectureQuizRequest,
  type VideoManifestEntry,
  type VideoManifestResponse,
} from '@sra/domain/contract'
import { standing, type LectureQuizQuestion, type RunsIn } from '@sra/domain/course'
import { canAccess } from '@sra/domain/entitlements'
import { assertNever } from '@sra/domain/exhaustive'
import { parseAlertId, parseAttemptId, parseLearnerId, parseMessageId } from '@sra/domain/ids'
import { parseWith, type ParseIssue } from '@sra/domain/parse'
import { seedFromKey, variantFor, type NonEmpty } from '@sra/domain/random'
import { err, ok, type Result } from '@sra/domain/result'

import type { ApiClient } from './client'

export type MemoryScriptedAlert = Omit<AlertDetails, 'source'>

export type RunnerReportPolicy = 'not_required' | 'if_runner_issued' | 'required'

export type MemoryExercise = {
  readonly id: ExerciseId
  readonly policy: RestartPolicy
  readonly variants: NonEmpty<string>
  readonly scriptedAlerts?: readonly MemoryScriptedAlert[]
  readonly actId?: ActId
  readonly runnerReport?: RunnerReportPolicy
}

export type MemoryLectureQuiz = {
  readonly lectureId: LectureId
  readonly questions: readonly LectureQuizQuestion[]
}

export type MemoryApiClientOptions = {
  readonly learner?: Learner
  readonly grades?: readonly Grade[]
  readonly exercises?: readonly MemoryExercise[]
  readonly github?: GitHubIdentity
  readonly fork?: ForkConnection
  readonly gradeRecords?: readonly GradeRecord[]
  readonly prevention?: readonly PreventionStatus[]
  readonly favors?: readonly FavorRecord[]
  readonly videos?: readonly VideoManifestEntry[]
  readonly quizzes?: readonly MemoryLectureQuiz[]
  readonly entitlements?: readonly Entitlement[]
  readonly attempts?: readonly Attempt[]
  readonly savedGradeRecords?: readonly GradeRecord[]
  readonly now?: () => number
  readonly gradeAttempt?: (
    attempt: Attempt,
    request: SubmitAttemptRequest,
    report: RunnerReportRequest | undefined
  ) => Outcome
}

type RunnerGrant = {
  readonly attemptId: AttemptId
  readonly expiresAt: number
}

type OutageRun = {
  readonly exerciseId: ExerciseId
  readonly score: ErrorBudgetScore
  readonly pages: number
}

type MemoryState = {
  readonly signedIn: boolean
  readonly gradeRecords: readonly GradeRecord[]
  readonly outageRuns: readonly OutageRun[]
  readonly favors: readonly FavorRecord[]
  readonly entitlements: readonly Entitlement[]
  readonly nextAttemptNumber: number
  readonly nextMessageNumber: number
  readonly nextTokenNumber: number
  readonly grades: readonly Grade[]
  readonly attempts: ReadonlyMap<AttemptId, Attempt>
  readonly activeByExercise: ReadonlyMap<ExerciseId, AttemptId>
  readonly lastVariantByExercise: ReadonlyMap<ExerciseId, string>
  readonly runnerGrants: ReadonlyMap<string, RunnerGrant>
  readonly reports: ReadonlyMap<AttemptId, RunnerReportRequest>
}

const DEFAULT_VARIANTS: NonEmpty<string> = ['variant-a', 'variant-b', 'variant-c']
const DEFAULT_ACT_FINAL_RESTART_LIMIT = 2
const DEFAULT_START_TIME = 1_700_000_000_000
const DEFAULT_TIME_STEP = 1_000
const RUNNER_TOKEN_TTL_MS = 15 * 60 * 1_000
const SESSION_TTL_MS = 12 * 60 * 60 * 1_000
const PLAYBACK_URL_TTL_MS = 5 * 60 * 1_000
const SLO_TARGET = 0.999
const ERROR_BUDGET_MS = 28 * 24 * 60 * 60 * 1_000 * (1 - SLO_TARGET)
const DEFAULT_GITHUB: GitHubIdentity = {
  id: 1,
  login: 'local-learner',
  avatarUrl: 'https://avatars.example.test/local-learner.png',
}
const SIGNED_OUT: ApiError = { code: 'unauthorized', message: 'Sign in required' }
const DEFAULT_START_REQUEST: StartAttemptRequest = { mode: 'start' }
const DEFAULT_SUBMIT_REQUEST: SubmitAttemptRequest = { note: '' }

const requireValid = <T>(parsed: Result<T, readonly ParseIssue[]>, label: string): T => {
  if (parsed.kind === 'ok') return parsed.value
  throw new Error(`Invalid built-in ${label}: ${JSON.stringify(parsed.error)}`)
}

const alertId = (raw: string): AlertId => requireValid(parseAlertId(raw), 'alert id')

type ShiftAlertConfig = {
  readonly alerts: readonly MemoryScriptedAlert[]
  readonly noiseIds: readonly AlertId[]
}

const SCRIPTED_SHIFT_ALERTS: Readonly<Record<string, ShiftAlertConfig>> = {
  'practice-2-8-1': {
    alerts: [
      {
        id: alertId('alert-2-8-practice-billing'),
        name: 'BillingCheckoutErrorsHigh',
        labels: { alertname: 'BillingCheckoutErrorsHigh', service: 'billing', env: 'prod' },
        annotations: {
          summary: 'Checkout 5xx rate above 5% for 5m',
          description: 'Customers see failed charges on /checkout; inspect billing health.',
        },
        severity: 'critical',
      },
      {
        id: alertId('alert-2-8-practice-staging-cpu'),
        name: 'StagingBatchCpuHigh',
        labels: {
          alertname: 'StagingBatchCpuHigh',
          host: 'staging-batch-1',
          env: 'staging',
          job: 'nightly-index',
        },
        annotations: {
          summary: 'staging-batch-1 CPU above 80% during nightly rebuild',
          description:
            'Non-production staging host running its scheduled 02:00 UTC rebuild; zero customer traffic.',
        },
        severity: 'info',
      },
    ],
    noiseIds: [alertId('alert-2-8-practice-staging-cpu')],
  },
  'outage-2-8': {
    alerts: [
      {
        id: alertId('alert-2-8-billing-5xx'),
        name: 'BillingCheckoutErrorsHigh',
        labels: {
          alertname: 'BillingCheckoutErrorsHigh',
          service: 'billing',
          env: 'prod',
          slo: 'checkout-availability',
        },
        annotations: {
          summary: 'Checkout 5xx rate above 5% for 5m',
          description: 'Customers are seeing failed charges on /checkout since 02:10 UTC.',
        },
        severity: 'critical',
      },
      {
        id: alertId('alert-2-8-search-latency'),
        name: 'SearchReplicaUnavailable',
        labels: {
          alertname: 'SearchReplicaUnavailable',
          service: 'search',
          env: 'prod',
          team: 'search-platform',
        },
        annotations: {
          summary: 'Search p99 latency above 2s after index compaction',
          description:
            'Owned by search-platform; document search is degraded for customers. Coordinate or escalate to search-platform on-call.',
        },
        severity: 'warning',
      },
      {
        id: alertId('alert-2-8-backup-cpu'),
        name: 'BackupHostCpuHigh',
        labels: {
          alertname: 'BackupHostCpuHigh',
          host: 'backup-worker-1',
          env: 'prod',
          job: 'nightly-snapshot',
        },
        annotations: {
          summary: 'backup-worker-1 CPU above 80% for 10m',
          description:
            'Matches the scheduled nightly 02:00 UTC snapshot window. No customer-facing traffic uses backup-worker-1.',
        },
        severity: 'info',
      },
    ],
    noiseIds: [alertId('alert-2-8-backup-cpu')],
  },
  'final-2': {
    alerts: [
      {
        id: alertId('alert-final-2-checkout-burn'),
        name: 'CheckoutAvailabilityBurn',
        labels: {
          alertname: 'CheckoutAvailabilityBurn',
          service: 'checkout',
          env: 'prod',
          slo: 'checkout-availability',
        },
        annotations: {
          summary: 'Checkout error budget burn rate above 14x since 03:00 UTC',
          description:
            'Customers and partner webhooks are seeing elevated checkout failures since 03:00 UTC.',
        },
        severity: 'critical',
      },
      {
        id: alertId('alert-final-2-tls-verify'),
        name: 'EdgeTlsVerifyFailure',
        labels: {
          alertname: 'EdgeTlsVerifyFailure',
          service: 'edge',
          env: 'prod',
          probe: 'strict-tls',
        },
        annotations: {
          summary: 'Strict TLS probes fail handshake verification on inkwell.example',
          description:
            'External TLS probes return verify code 21 while current desktop browsers continue to load.',
        },
        severity: 'critical',
      },
      {
        id: alertId('alert-final-2-snapshot-cpu'),
        name: 'NightlySnapshotCpuHigh',
        labels: {
          alertname: 'NightlySnapshotCpuHigh',
          host: 'backup-worker-1',
          env: 'prod',
          job: 'nightly-snapshot',
        },
        annotations: {
          summary: 'backup-worker-1 CPU above 80% during nightly snapshot',
          description:
            'Routine 03:00 UTC snapshot job on an isolated backup host with no customer traffic.',
        },
        severity: 'info',
      },
    ],
    noiseIds: [alertId('alert-final-2-snapshot-cpu')],
  },
}

const scriptedAlertsFor = (exerciseId: ExerciseId): readonly MemoryScriptedAlert[] | undefined =>
  SCRIPTED_SHIFT_ALERTS[exerciseId]?.alerts

const hasClearedRunnerReport = (report: RunnerReportRequest | undefined): boolean =>
  report !== undefined &&
  report.symptoms.length > 0 &&
  report.symptoms.every((symptom) => symptom.state === 'absent')

const defaultGradeAttempt = (
  attempt: Attempt,
  _request: SubmitAttemptRequest,
  report: RunnerReportRequest | undefined,
  requiresRunnerReport = false
): Outcome => {
  if (requiresRunnerReport && !hasClearedRunnerReport(report)) return 'failed'
  const config = SCRIPTED_SHIFT_ALERTS[attempt.state.exerciseId]
  if (config === undefined || config.noiseIds.length === 0) return 'passed'
  const alerts = alertsOf(attempt)
  const noiseSet = new Set(config.noiseIds)
  const actionableHandled = alerts
    .filter((alert) => !noiseSet.has(alert.id))
    .every(
      (alert) =>
        alert.status === 'acknowledged' ||
        (alert.status === 'resolved' && alert.acknowledgedAt !== undefined)
    )
  const noiseSilencedWithoutAnswering = alerts
    .filter((alert) => noiseSet.has(alert.id))
    .every((alert) => alert.status === 'silenced' && alert.acknowledgedAt === undefined)
  return actionableHandled && noiseSilencedWithoutAnswering ? 'passed' : 'failed'
}

const actRunsIn = (act: Act): RunsIn => {
  const hasBrowser = act.modules.some(
    (module) => module.runsIn === 'browser' || module.runsIn === 'both'
  )
  const hasCluster = act.modules.some(
    (module) => module.runsIn === 'cluster' || module.runsIn === 'both'
  )
  if (hasBrowser && hasCluster) return 'both'
  if (hasCluster) return 'cluster'
  return 'browser'
}

const runnerReportPolicyFor = (exercise: Exercise, runsIn: RunsIn): RunnerReportPolicy => {
  if (exercise.runtime !== undefined) {
    const hasCluster = exercise.runtime.fallbackOrder.includes('cluster-runner')
    const hasBrowser = exercise.runtime.fallbackOrder.some((kind) => kind !== 'cluster-runner')
    if (exercise.runtime.mode === 'cluster' || (hasCluster && !hasBrowser)) return 'required'
    return hasCluster && hasBrowser ? 'if_runner_issued' : 'not_required'
  }
  switch (runsIn) {
    case 'cluster':
      return 'required'
    case 'both':
      return 'if_runner_issued'
    case 'browser':
      return 'not_required'
    default:
      return assertNever(runsIn)
  }
}

const defaultLearner = (): Learner => ({
  id: requireValid(parseLearnerId('learner-local'), 'learner id'),
  displayName: 'Local Learner',
  seed: seedFromKey('learner-local'),
})

const outlineActs = () => {
  const outline = loadOutline()
  if (outline.kind === 'err') {
    throw new Error(`Course outline failed to load: ${JSON.stringify(outline.error)}`)
  }
  return outline.value.acts
}

const defaultExercises = (): readonly MemoryExercise[] =>
  outlineActs().flatMap((act): readonly MemoryExercise[] => [
    ...act.modules.flatMap((module): readonly MemoryExercise[] => [
      ...module.lectures.map((lecture): MemoryExercise => {
        const scriptedAlerts = scriptedAlertsFor(lecture.exercise.id)
        return {
          id: lecture.exercise.id,
          policy: { pressure: 'practice' },
          variants: DEFAULT_VARIANTS,
          ...(scriptedAlerts === undefined ? {} : { scriptedAlerts }),
          actId: act.id,
          runnerReport: runnerReportPolicyFor(lecture.exercise, module.runsIn),
        }
      }),
      (() => {
        const scriptedAlerts = scriptedAlertsFor(module.outage.id)
        return {
          id: module.outage.id,
          policy: { pressure: 'module_final' },
          variants: DEFAULT_VARIANTS,
          ...(scriptedAlerts === undefined ? {} : { scriptedAlerts }),
          actId: act.id,
          runnerReport: runnerReportPolicyFor(module.outage, module.runsIn),
        }
      })(),
    ]),
    (() => {
      const scriptedAlerts = scriptedAlertsFor(act.final.id)
      return {
        id: act.final.id,
        policy: { pressure: 'act_final', restartLimit: DEFAULT_ACT_FINAL_RESTART_LIMIT },
        variants: DEFAULT_VARIANTS,
        ...(scriptedAlerts === undefined ? {} : { scriptedAlerts }),
        actId: act.id,
        runnerReport: runnerReportPolicyFor(act.final, actRunsIn(act)),
      }
    })(),
  ])

const defaultVideos = (): readonly VideoManifestEntry[] =>
  outlineActs().flatMap((act) =>
    act.modules.flatMap((module) =>
      module.lectures.map((lecture): VideoManifestEntry => ({
        kind: 'brief',
        lectureId: lecture.id,
      }))
    )
  )

const defaultQuizzes = (): readonly MemoryLectureQuiz[] =>
  outlineActs().flatMap((act) =>
    act.modules.flatMap((module) =>
      module.lectures.flatMap((lecture) =>
        lecture.quiz && lecture.quiz.length > 0
          ? [{ lectureId: lecture.id, questions: lecture.quiz }]
          : []
      )
    )
  )

const createDeterministicClock = (): (() => number) => {
  let current = DEFAULT_START_TIME
  return () => {
    const value = current
    current += DEFAULT_TIME_STEP
    return value
  }
}

const pickVariant = (
  seed: Seed,
  exercise: MemoryExercise,
  excludeVariant: string | undefined,
  salt: string
): string => {
  const effectiveSeed = salt.length === 0 ? seed : seedFromKey(salt, seed)
  if (excludeVariant !== undefined) {
    const [first, ...rest] = exercise.variants.filter((variant) => variant !== excludeVariant)
    if (first !== undefined) {
      return variantFor(effectiveSeed, { exerciseId: exercise.id, variants: [first, ...rest] })
    }
  }
  return variantFor(effectiveSeed, { exerciseId: exercise.id, variants: exercise.variants })
}

const invalidTransitionToApiError = (failure: InvalidTransition): ApiError => {
  switch (failure.reason) {
    case 'restart_limit_reached':
      return {
        code: 'restart_limit_reached',
        message: `Restart limit of ${failure.restartLimit} reached`,
        restartLimit: failure.restartLimit,
      }
    case 'restart_needs_new_variant':
      return {
        code: 'conflict',
        message: `Restart requires a different variant than ${failure.variant}`,
      }
    case 'event_not_allowed':
      return {
        code: 'conflict',
        message: `Cannot apply ${failure.event} while attempt is ${failure.status}`,
      }
    case 'alert_not_found':
      return { code: 'not_found', message: `Alert ${failure.alertId} not found` }
    case 'alert_not_actionable':
      return {
        code: 'conflict',
        message: `Cannot apply ${failure.event} while alert ${failure.alertId} is ${failure.status}`,
      }
    default:
      return assertNever(failure)
  }
}

const validateContract = <T>(parsed: Result<T, readonly ParseIssue[]>): Result<T, ApiError> =>
  parsed.kind === 'ok'
    ? parsed
    : err({
        code: 'invalid_response',
        status: 500,
        message: 'In-memory client produced a response that did not match the wire contract',
      })

const validateRequest = <T>(
  parsed: Result<T, readonly ParseIssue[]>,
  label: string
): Result<T, ApiError> =>
  parsed.kind === 'ok' ? parsed : err({ code: 'bad_request', message: `Invalid ${label}` })

const begin = (
  initial: NotStarted,
  exercise: MemoryExercise,
  at: number
): Result<AttemptState, InvalidTransition> =>
  replay(initial, [
    { type: 'started', at },
    ...(exercise.scriptedAlerts ?? []).map((alert): AttemptEvent => ({
      type: 'alert_fired',
      at,
      alert: { ...alert, source: 'scripted' },
    })),
  ])

const alertsOf = (attempt: Attempt): readonly Alert[] =>
  attempt.state.status === 'not_started' ? [] : attempt.state.alerts

const messagesOf = (attempt: Attempt): readonly Message[] =>
  attempt.state.status === 'not_started' ? [] : attempt.state.messages

const labelOr = (value: string | undefined, fallback: string): string =>
  value === undefined || value.length === 0 ? fallback : value

const alertmanagerEvents = (alert: AlertmanagerAlert): readonly AttemptEvent[] => {
  const severity = AlertSeveritySchema.safeParse(alert.labels['severity'])
  const fired: AttemptEvent = {
    type: 'alert_fired',
    at: Date.parse(alert.startsAt),
    alert: {
      id: alert.fingerprint,
      name: labelOr(alert.labels['alertname'], alert.fingerprint),
      labels: alert.labels,
      annotations: {
        summary: alert.annotations['summary'] ?? '',
        description: alert.annotations['description'] ?? '',
      },
      severity: severity.success ? severity.data : 'warning',
      source: 'alertmanager',
    },
  }
  return alert.status === 'firing'
    ? [fired]
    : [fired, { type: 'alert_resolved', at: Date.parse(alert.endsAt), alertId: alert.fingerprint }]
}

const errorBudgetOf = (state: AttemptState, submittedAt: number): ErrorBudgetScore | undefined => {
  if (state.status === 'not_started' || state.policy.pressure === 'practice') return undefined
  const acknowledgedAt = state.alerts.flatMap((alert) =>
    alert.status === 'firing' || alert.acknowledgedAt === undefined ? [] : [alert.acknowledgedAt]
  )
  const timeToMitigateMs = Math.max(0, submittedAt - state.startedAt)
  return {
    sloTarget: SLO_TARGET,
    timeToDetectMs: Math.max(0, Math.min(submittedAt, ...acknowledgedAt) - state.startedAt),
    timeToMitigateMs,
    budgetSpentPercent: (timeToMitigateMs / ERROR_BUDGET_MS) * 100,
    budgetRemainingMs: Math.max(0, ERROR_BUDGET_MS - timeToMitigateMs),
  }
}

const filled = (text: string): boolean => text.trim().length > 0

const postmortemChecks = (postmortem: PostmortemSubmission): readonly PostmortemCheck[] => [
  {
    id: 'summary',
    passed: filled(postmortem.summary),
    message: 'Says what happened in a sentence or two',
  },
  {
    id: 'impact',
    passed: filled(postmortem.impact),
    message: 'Says who was affected and how much error budget was spent',
  },
  {
    id: 'timeline',
    passed:
      postmortem.timeline.length > 0 &&
      postmortem.timeline.every(
        (entry, index) =>
          filled(entry.description) && entry.at >= (postmortem.timeline[index - 1]?.at ?? entry.at)
      ),
    message: 'Has a timeline of described events in time order',
  },
  {
    id: 'contributing-factors',
    passed:
      postmortem.contributingFactors.length > 0 && postmortem.contributingFactors.every(filled),
    message: 'Names at least one contributing factor',
  },
  {
    id: 'action-items',
    passed:
      postmortem.actionItems.length > 0 &&
      postmortem.actionItems.every((item) => filled(item.description)),
    message: 'Lists at least one concrete action item',
  },
]

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)

const mean = (values: readonly number[]): number =>
  values.length === 0 ? 0 : Math.round(sum(values) / values.length)

type Grading = {
  readonly grades: readonly Grade[]
  readonly gradeRecords: readonly GradeRecord[]
  readonly outageRuns: readonly OutageRun[]
}

const gradingOf = ({ state }: Attempt, commitSha?: string): Grading => {
  if (state.status !== 'graded') return { grades: [], gradeRecords: [], outageRuns: [] }
  const { exerciseId, outcome } = state
  const score = errorBudgetOf(state, state.submittedAt)
  return {
    grades: [{ exerciseId, outcome }],
    gradeRecords: [
      {
        component: score === undefined ? 'exercise' : 'outage',
        exerciseId,
        outcome,
        ...(commitSha === undefined ? {} : { commitSha }),
        ...(score === undefined ? {} : { errorBudget: score }),
        gradedBy: 'api',
        gradedAt: state.gradedAt,
      },
    ],
    outageRuns: score === undefined ? [] : [{ exerciseId, score, pages: state.alerts.length }],
  }
}

const numberAfter = (prefix: string, id: string): number =>
  id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length))
    ? Number(id.slice(prefix.length))
    : 0

const nextNumberAfter = (prefix: string, ids: readonly string[]): number =>
  1 + Math.max(0, ...ids.map((id) => numberAfter(prefix, id)))

const nextAttemptId = (attemptNumber: number): AttemptId =>
  requireValid(parseAttemptId(`attempt-${attemptNumber}`), 'attempt id')

const withMapEntry = <K, V>(map: ReadonlyMap<K, V>, key: K, value: V): ReadonlyMap<K, V> => {
  const next = new Map(map)
  next.set(key, value)
  return next
}

const withoutMapEntry = <K, V>(map: ReadonlyMap<K, V>, key: K): ReadonlyMap<K, V> => {
  const next = new Map(map)
  next.delete(key)
  return next
}

export const createMemoryApiClient = (options: MemoryApiClientOptions = {}): ApiClient => {
  const learner = options.learner ?? defaultLearner()
  const clock = options.now ?? createDeterministicClock()
  const customGradeAttempt = options.gradeAttempt
  const exercises = new Map(
    (options.exercises ?? defaultExercises()).map((exercise) => [exercise.id, exercise] as const)
  )

  const github = options.github ?? DEFAULT_GITHUB
  const fork: ForkConnection = options.fork ?? { status: 'not_connected' }
  const prevention = options.prevention ?? []
  const videos = options.videos ?? defaultVideos()
  const quizzes = new Map(
    (options.quizzes ?? defaultQuizzes()).map((quiz) => [quiz.lectureId, quiz] as const)
  )

  const emptyState: MemoryState = {
    signedIn: false,
    nextAttemptNumber: 1,
    nextMessageNumber: 1,
    nextTokenNumber: 1,
    grades: [],
    gradeRecords: [],
    outageRuns: [],
    favors: [],
    entitlements: [],
    attempts: new Map(),
    activeByExercise: new Map(),
    lastVariantByExercise: new Map(),
    runnerGrants: new Map(),
    reports: new Map(),
  }

  const resumed = [...(options.attempts ?? [])].sort(
    (left, right) => numberAfter('attempt-', left.id) - numberAfter('attempt-', right.id)
  )
  const resumedGrading = resumed.map((attempt) => gradingOf(attempt))

  let state: MemoryState = {
    ...emptyState,
    signedIn: true,
    nextAttemptNumber: nextNumberAfter(
      'attempt-',
      resumed.map((attempt) => attempt.id)
    ),
    nextMessageNumber: nextNumberAfter(
      'message-',
      resumed.flatMap((attempt) => messagesOf(attempt).map((message) => message.id))
    ),
    grades: options.grades ?? resumedGrading.flatMap((grading) => grading.grades),
    gradeRecords: [
      ...(options.gradeRecords ?? resumedGrading.flatMap((grading) => grading.gradeRecords)),
      ...(options.savedGradeRecords ?? []),
    ],
    outageRuns: resumedGrading.flatMap((grading) => grading.outageRuns),
    favors: options.favors ?? [],
    entitlements: options.entitlements ?? [],
    attempts: new Map(resumed.map((attempt) => [attempt.id, attempt] as const)),
    activeByExercise: new Map(
      resumed
        .filter((attempt) => attempt.state.status === 'running')
        .map((attempt) => [attempt.state.exerciseId, attempt.id] as const)
    ),
    lastVariantByExercise: new Map(
      resumed.map((attempt) => [attempt.state.exerciseId, attempt.state.variant] as const)
    ),
  }

  const whenSignedIn =
    <A extends readonly unknown[], T>(run: (...args: A) => Promise<Result<T, ApiError>>) =>
    async (...args: A): Promise<Result<T, ApiError>> =>
      state.signedIn ? run(...args) : err(SIGNED_OUT)

  const getMe = async (): Promise<Result<MeResponse, ApiError>> =>
    validateContract(parseWith(MeResponseSchema)({ learner, grades: state.grades }))

  const practiceChoice = (
    exercise: MemoryExercise,
    request: StartAttemptRequest
  ): StartAttemptRequest['variantChoice'] =>
    exercise.policy.pressure === 'practice' ? request.variantChoice : undefined

  const startFresh = (
    exercise: MemoryExercise,
    request: StartAttemptRequest
  ): Result<Attempt, ApiError> => {
    const activeId = state.activeByExercise.get(exercise.id)
    if (activeId !== undefined) {
      return err({
        code: 'conflict',
        message: `Attempt ${activeId} is already running for exercise ${exercise.id}`,
      })
    }

    const needsNewVariant =
      exercise.policy.pressure === 'module_final' &&
      standing(state.grades, exercise.id).status === 'failed'
    const lastVariant = state.lastVariantByExercise.get(exercise.id)
    const choice = practiceChoice(exercise, request)
    const salt = lastVariant === undefined ? '' : `attempt:${state.nextAttemptNumber}`
    const variant =
      choice === 'same' && lastVariant !== undefined
        ? lastVariant
        : pickVariant(
            learner.seed,
            exercise,
            needsNewVariant || choice === 'new' ? lastVariant : undefined,
            salt
          )

    const started = begin(notStarted(exercise.id, exercise.policy, variant), exercise, clock())
    if (started.kind === 'err') return err(invalidTransitionToApiError(started.error))

    const id = nextAttemptId(state.nextAttemptNumber)
    const validated = validateContract(parseWith(AttemptSchema)({ id, state: started.value }))
    if (validated.kind === 'err') return validated

    state = {
      ...state,
      nextAttemptNumber: state.nextAttemptNumber + 1,
      attempts: withMapEntry(state.attempts, id, validated.value),
      activeByExercise: withMapEntry(state.activeByExercise, exercise.id, id),
      lastVariantByExercise: withMapEntry(state.lastVariantByExercise, exercise.id, variant),
    }
    return validated
  }

  const restartActive = (
    exercise: MemoryExercise,
    request: StartAttemptRequest
  ): Result<Attempt, ApiError> => {
    const activeId = state.activeByExercise.get(exercise.id)
    const activeAttempt = activeId === undefined ? undefined : state.attempts.get(activeId)
    if (activeAttempt === undefined) {
      return err({
        code: 'conflict',
        message: `No running attempt to restart for exercise ${exercise.id}`,
      })
    }

    const choice = practiceChoice(exercise, request)
    const nextVariant =
      choice === 'same'
        ? activeAttempt.state.variant
        : pickVariant(
            learner.seed,
            exercise,
            exercise.policy.pressure !== 'practice' || choice === 'new'
              ? activeAttempt.state.variant
              : undefined,
            `restart:${state.nextAttemptNumber}`
          )
    const at = clock()
    const abandonedResult = replay(activeAttempt.state, [
      { type: 'restarted', at, variant: nextVariant },
    ])
    if (abandonedResult.kind === 'err') {
      return err(invalidTransitionToApiError(abandonedResult.error))
    }
    if (abandonedResult.value.status !== 'abandoned') {
      return err({ code: 'server_error', message: 'Expected abandoned state after restart' })
    }

    const restarted = begin(replacement(abandonedResult.value), exercise, at)
    if (restarted.kind === 'err') return err(invalidTransitionToApiError(restarted.error))

    const abandonedValidated = validateContract(
      parseWith(AttemptSchema)({ id: activeAttempt.id, state: abandonedResult.value })
    )
    if (abandonedValidated.kind === 'err') return abandonedValidated

    const newId = nextAttemptId(state.nextAttemptNumber)
    const newValidated = validateContract(
      parseWith(AttemptSchema)({ id: newId, state: restarted.value })
    )
    if (newValidated.kind === 'err') return newValidated

    const attemptsWithAbandoned = withMapEntry(
      state.attempts,
      activeAttempt.id,
      abandonedValidated.value
    )
    state = {
      ...state,
      nextAttemptNumber: state.nextAttemptNumber + 1,
      attempts: withMapEntry(attemptsWithAbandoned, newId, newValidated.value),
      activeByExercise: withMapEntry(state.activeByExercise, exercise.id, newId),
      lastVariantByExercise: withMapEntry(state.lastVariantByExercise, exercise.id, nextVariant),
    }
    return newValidated
  }

  const startAttempt = async (
    exerciseId: ExerciseId,
    request: StartAttemptRequest = DEFAULT_START_REQUEST
  ): Promise<Result<Attempt, ApiError>> => {
    const exercise = exercises.get(exerciseId)
    if (exercise === undefined) {
      return err({ code: 'not_found', message: `Exercise ${exerciseId} not found` })
    }
    switch (request.mode) {
      case 'start':
        return startFresh(exercise, request)
      case 'restart':
        return restartActive(exercise, request)
      default:
        return assertNever(request.mode)
    }
  }

  const getAttempt = async (attemptId: AttemptId): Promise<Result<Attempt, ApiError>> => {
    const attempt = state.attempts.get(attemptId)
    if (attempt === undefined) {
      return err({ code: 'not_found', message: `Attempt ${attemptId} not found` })
    }
    return validateContract(parseWith(AttemptSchema)(attempt))
  }

  const allocateMessageId = (): MessageId => {
    const id = requireValid(parseMessageId(`message-${state.nextMessageNumber}`), 'message id')
    state = { ...state, nextMessageNumber: state.nextMessageNumber + 1 }
    return id
  }

  const findAttempt = (attemptId: AttemptId): Result<Attempt, ApiError> => {
    const attempt = state.attempts.get(attemptId)
    return attempt === undefined
      ? err({ code: 'not_found', message: `Attempt ${attemptId} not found` })
      : ok(attempt)
  }

  const applyEvents = (
    attemptId: AttemptId,
    events: readonly AttemptEvent[]
  ): Result<Attempt, ApiError> => {
    const attempt = findAttempt(attemptId)
    if (attempt.kind === 'err') return attempt

    const next = replay(attempt.value.state, events)
    if (next.kind === 'err') return err(invalidTransitionToApiError(next.error))

    const validated = validateContract(
      parseWith(AttemptSchema)({ id: attemptId, state: next.value })
    )
    if (validated.kind === 'err') return validated

    state = { ...state, attempts: withMapEntry(state.attempts, attemptId, validated.value) }
    return validated
  }

  const needsRunnerReport = (exerciseId: ExerciseId, attemptId: AttemptId): boolean => {
    const policy = exercises.get(exerciseId)?.runnerReport ?? 'not_required'
    switch (policy) {
      case 'required':
        return true
      case 'if_runner_issued':
        return [...state.runnerGrants.values()].some((grant) => grant.attemptId === attemptId)
      case 'not_required':
        return false
      default:
        return assertNever(policy)
    }
  }

  const submitAttempt = async (
    attemptId: AttemptId,
    request: SubmitAttemptRequest = DEFAULT_SUBMIT_REQUEST
  ): Promise<Result<Attempt, ApiError>> => {
    const at = clock()
    const note: readonly AttemptEvent[] =
      request.note.trim().length > 0
        ? [
            {
              type: 'message_posted',
              at,
              message: { id: allocateMessageId(), sender: { kind: 'learner' }, body: request.note },
            },
          ]
        : []
    const submitted = applyEvents(attemptId, [...note, { type: 'submitted', at }])
    if (submitted.kind === 'err') return submitted

    const report = state.reports.get(attemptId)
    const outcome =
      customGradeAttempt !== undefined
        ? customGradeAttempt(submitted.value, request, report)
        : defaultGradeAttempt(
            submitted.value,
            request,
            report,
            needsRunnerReport(submitted.value.state.exerciseId, attemptId)
          )
    const gradedAt = clock()
    const graded = applyEvents(attemptId, [{ type: 'graded', at: gradedAt, outcome }])
    if (graded.kind === 'err') return graded

    const grading = gradingOf(graded.value, request.commitSha)
    state = {
      ...state,
      grades: [...state.grades, ...grading.grades],
      gradeRecords: [...state.gradeRecords, ...grading.gradeRecords],
      outageRuns: [...state.outageRuns, ...grading.outageRuns],
      activeByExercise: withoutMapEntry(state.activeByExercise, graded.value.state.exerciseId),
    }
    return graded
  }

  const listAlerts = async (attemptId: AttemptId): Promise<Result<AlertListResponse, ApiError>> => {
    const attempt = findAttempt(attemptId)
    return attempt.kind === 'err'
      ? attempt
      : validateContract(parseWith(AlertListResponseSchema)({ alerts: alertsOf(attempt.value) }))
  }

  const changeAlert = (
    attemptId: AttemptId,
    alertId: AlertId,
    event: AttemptEvent
  ): Result<Alert, ApiError> => {
    const changed = applyEvents(attemptId, [event])
    return changed.kind === 'err'
      ? changed
      : validateContract(
          parseWith(AlertSchema)(alertsOf(changed.value).find((alert) => alert.id === alertId))
        )
  }

  const acknowledgeAlert = async (
    attemptId: AttemptId,
    alertId: AlertId
  ): Promise<Result<Alert, ApiError>> =>
    changeAlert(attemptId, alertId, { type: 'alert_acknowledged', at: clock(), alertId })

  const silenceAlert = async (
    attemptId: AttemptId,
    alertId: AlertId,
    request: SilenceAlertRequest
  ): Promise<Result<Alert, ApiError>> => {
    const silence = validateRequest(
      parseWith(SilenceAlertRequestSchema)(request),
      'silence request'
    )
    if (silence.kind === 'err') return silence

    const at = clock()
    return changeAlert(attemptId, alertId, {
      type: 'alert_silenced',
      at,
      alertId,
      until: at + silence.value.durationMs,
    })
  }

  const postRoomMessage = async (
    attemptId: AttemptId,
    request: PostRoomMessageRequest
  ): Promise<Result<Message, ApiError>> => {
    const post = validateRequest(parseWith(PostRoomMessageRequestSchema)(request), 'room message')
    if (post.kind === 'err') return post

    const id = allocateMessageId()
    const posted = applyEvents(attemptId, [
      {
        type: 'message_posted',
        at: clock(),
        message: { ...post.value, id, sender: { kind: 'learner' } },
      },
    ])
    return posted.kind === 'err'
      ? posted
      : validateContract(
          parseWith(MessageSchema)(messagesOf(posted.value).find((message) => message.id === id))
        )
  }

  const issueRunnerToken = async (
    attemptId: AttemptId
  ): Promise<Result<RunnerTokenResponse, ApiError>> => {
    const attempt = findAttempt(attemptId)
    if (attempt.kind === 'err') return attempt
    if (attempt.value.state.status !== 'running') {
      return err({
        code: 'conflict',
        message: `Cannot issue a runner token while attempt is ${attempt.value.state.status}`,
      })
    }

    const token = `runner-token-${state.nextTokenNumber}`
    const grant: RunnerGrant = { attemptId, expiresAt: clock() + RUNNER_TOKEN_TTL_MS }
    const validated = validateContract(parseWith(RunnerTokenResponseSchema)({ token, ...grant }))
    if (validated.kind === 'err') return validated

    state = {
      ...state,
      nextTokenNumber: state.nextTokenNumber + 1,
      runnerGrants: withMapEntry(state.runnerGrants, token, grant),
    }
    return validated
  }

  const authorizeRunner = (token: string): Result<AttemptId, ApiError> => {
    const grant = state.runnerGrants.get(token)
    if (grant === undefined) {
      return err({ code: 'unauthorized', message: 'Runner token is not valid' })
    }
    return clock() >= grant.expiresAt
      ? err({ code: 'unauthorized', message: 'Runner token has expired' })
      : ok(grant.attemptId)
  }

  const reportRunner = async (
    token: string,
    request: RunnerReportRequest
  ): Promise<Result<RunnerReportResponse, ApiError>> => {
    const attemptId = authorizeRunner(token)
    if (attemptId.kind === 'err') return attemptId

    const report = validateRequest(parseWith(RunnerReportRequestSchema)(request), 'runner report')
    if (report.kind === 'err') return report

    const attempt = findAttempt(attemptId.value)
    if (attempt.kind === 'err') return attempt
    if (attempt.value.state.status !== 'running') {
      return err({
        code: 'conflict',
        message: `Cannot accept a runner report while attempt is ${attempt.value.state.status}`,
      })
    }

    state = { ...state, reports: withMapEntry(state.reports, attemptId.value, report.value) }
    return validateContract(
      parseWith(RunnerReportResponseSchema)({ accepted: report.value.symptoms.length })
    )
  }

  const ingestAlertmanager = async (
    token: string,
    request: IngestAlertmanagerRequest
  ): Promise<Result<IngestAlertmanagerResponse, ApiError>> => {
    const attemptId = authorizeRunner(token)
    if (attemptId.kind === 'err') return attemptId

    const webhook = validateRequest(
      parseWith(IngestAlertmanagerRequestSchema)(request),
      'Alertmanager webhook'
    )
    if (webhook.kind === 'err') return webhook

    const ingested = applyEvents(attemptId.value, webhook.value.alerts.flatMap(alertmanagerEvents))
    return ingested.kind === 'err'
      ? ingested
      : validateContract(
          parseWith(IngestAlertmanagerResponseSchema)({ accepted: webhook.value.alerts.length })
        )
  }

  const getSession = async (): Promise<Result<Session, ApiError>> => {
    const expiresAt = clock() + SESSION_TTL_MS
    return validateContract(
      parseWith(SessionSchema)({
        learner,
        github,
        fork,
        csrf: { token: 'csrf-token-local', headerName: 'X-CSRF-Token', expiresAt },
        expiresAt,
      })
    )
  }

  const logout = async (): Promise<Result<LogoutResponse, ApiError>> => {
    state = { ...state, signedIn: false }
    return validateContract(parseWith(LogoutResponseSchema)({ sessionsEnded: 1 }))
  }

  const deleteAccount = async (
    request: DeleteAccountRequest
  ): Promise<Result<DeleteAccountResponse, ApiError>> => {
    const confirmed = validateRequest(
      parseWith(DeleteAccountRequestSchema)(request),
      'account deletion'
    )
    if (confirmed.kind === 'err') return confirmed
    if (confirmed.value.confirmLogin !== github.login) {
      return err({
        code: 'bad_request',
        message: 'confirmLogin does not match the signed-in login',
      })
    }

    state = emptyState
    return validateContract(parseWith(DeleteAccountResponseSchema)({ deletedAt: clock() }))
  }

  const listGradeRecords = async (): Promise<Result<GradeRecordListResponse, ApiError>> =>
    validateContract(parseWith(GradeRecordListResponseSchema)({ grades: state.gradeRecords }))

  const findGraded = (attemptId: AttemptId, action: string): Result<Attempt, ApiError> => {
    const attempt = findAttempt(attemptId)
    return attempt.kind === 'err' || attempt.value.state.status === 'graded'
      ? attempt
      : err({
          code: 'conflict',
          message: `Cannot ${action} while attempt is ${attempt.value.state.status}`,
        })
  }

  const submitPostmortem = async (
    attemptId: AttemptId,
    request: PostmortemSubmission
  ): Promise<Result<PostmortemCheckResult, ApiError>> => {
    const postmortem = validateRequest(parseWith(PostmortemSubmissionSchema)(request), 'postmortem')
    if (postmortem.kind === 'err') return postmortem

    const attempt = findGraded(attemptId, 'submit a postmortem')
    if (attempt.kind === 'err') return attempt

    const checks = postmortemChecks(postmortem.value)
    const outcome: Outcome = checks.every((check) => check.passed) ? 'passed' : 'failed'
    const checkedAt = clock()
    const { commitSha } = postmortem.value
    state = {
      ...state,
      gradeRecords: [
        ...state.gradeRecords,
        {
          component: 'postmortem',
          exerciseId: attempt.value.state.exerciseId,
          outcome,
          ...(commitSha === undefined ? {} : { commitSha }),
          gradedBy: 'api',
          gradedAt: checkedAt,
        },
      ],
    }
    return validateContract(
      parseWith(PostmortemCheckResultSchema)({ attemptId, checkedAt, outcome, checks })
    )
  }

  const submitRematch = async (
    attemptId: AttemptId,
    request: RematchSubmission
  ): Promise<Result<RematchRecord, ApiError>> => {
    const comparison = validateRequest(parseWith(RematchSubmissionSchema)(request), 'rematch')
    if (comparison.kind === 'err') return comparison

    const attempt = findGraded(attemptId, 'submit a rematch')
    return attempt.kind === 'err'
      ? attempt
      : validateContract(
          parseWith(RematchRecordSchema)({
            attemptId,
            submittedAt: clock(),
            comparison: comparison.value,
          })
        )
  }

  const getPreventionStatus = async (
    exerciseId: ExerciseId
  ): Promise<Result<PreventionStatus, ApiError>> =>
    exercises.has(exerciseId)
      ? validateContract(
          parseWith(PreventionStatusSchema)(
            prevention.find((status) => status.exerciseId === exerciseId) ?? {
              exerciseId,
              status: 'not_submitted',
            }
          )
        )
      : err({ code: 'not_found', message: `Exercise ${exerciseId} not found` })

  const getActReview = async (actId: ActId): Promise<Result<ActReviewSummary, ApiError>> => {
    const inAct = new Set(
      [...exercises.values()].filter((exercise) => exercise.actId === actId).map(({ id }) => id)
    )
    if (inAct.size === 0) return err({ code: 'not_found', message: `Act ${actId} not found` })

    const runs = state.outageRuns.filter((run) => inAct.has(run.exerciseId))
    return validateContract(
      parseWith(ActReviewSummarySchema)({
        actId,
        outagesReviewed: runs.length,
        meanTimeToDetectMs: mean(runs.map((run) => run.score.timeToDetectMs)),
        meanTimeToMitigateMs: mean(runs.map((run) => run.score.timeToMitigateMs)),
        pagesTaken: sum(runs.map((run) => run.pages)),
        budgetSpentPercent: sum(runs.map((run) => run.score.budgetSpentPercent)),
        toilHours: 0,
      })
    )
  }

  const listFavors = async (): Promise<Result<FavorListResponse, ApiError>> =>
    validateContract(parseWith(FavorListResponseSchema)({ favors: state.favors }))

  const getVideoManifest = async (): Promise<Result<VideoManifestResponse, ApiError>> =>
    validateContract(parseWith(VideoManifestResponseSchema)({ entries: videos }))

  const signPlayback = async (
    lectureId: LectureId
  ): Promise<Result<SignedPlaybackResponse, ApiError>> => {
    if (!videos.some((entry) => entry.lectureId === lectureId && entry.kind === 'video')) {
      return err({ code: 'not_found', message: `No video for lecture ${lectureId}` })
    }
    const expiresAt = clock() + PLAYBACK_URL_TTL_MS
    return validateContract(
      parseWith(SignedPlaybackResponseSchema)({
        lectureId,
        url: `https://video.example.test/${encodeURIComponent(lectureId)}/playlist.m3u8?expires=${expiresAt}&signature=memory`,
        expiresAt,
      })
    )
  }

  const submitLectureQuiz = async (
    lectureId: LectureId,
    request: SubmitLectureQuizRequest
  ): Promise<Result<LectureQuizResult, ApiError>> => {
    const submission = validateRequest(
      parseWith(SubmitLectureQuizRequestSchema)(request),
      'lecture quiz submission'
    )
    if (submission.kind === 'err') return submission

    const quiz = quizzes.get(lectureId)
    if (quiz === undefined || quiz.questions.length === 0) {
      return err({ code: 'not_found', message: `No quiz for lecture ${lectureId}` })
    }

    const answerByQuestion = new Map<string, string>()
    for (const answer of submission.value.answers) {
      if (answerByQuestion.has(answer.questionId)) {
        return err({
          code: 'bad_request',
          message: `Duplicate answer for question ${answer.questionId}`,
        })
      }
      answerByQuestion.set(answer.questionId, answer.selectedOptionId)
    }

    const questionIds = new Set(quiz.questions.map((question) => question.id))
    for (const answeredId of answerByQuestion.keys()) {
      if (!questionIds.has(answeredId)) {
        return err({
          code: 'bad_request',
          message: `Unknown question ${answeredId} for lecture ${lectureId}`,
        })
      }
    }

    const results: LectureQuizQuestionResult[] = []
    for (const question of quiz.questions) {
      const selectedOptionId = answerByQuestion.get(question.id)
      if (selectedOptionId === undefined) {
        return err({
          code: 'bad_request',
          message: `Missing answer for question ${question.id}`,
        })
      }
      if (!question.options.some((option) => option.id === selectedOptionId)) {
        return err({
          code: 'bad_request',
          message: `Unknown option ${selectedOptionId} for question ${question.id}`,
        })
      }
      results.push({
        questionId: question.id,
        selectedOptionId,
        correct: selectedOptionId === question.correctOptionId,
        explanation: question.explanation,
      })
    }

    const correctCount = results.filter((entry) => entry.correct).length
    const outcome: Outcome = correctCount === results.length ? 'passed' : 'failed'
    const gradedAt = clock()
    state = {
      ...state,
      gradeRecords: [
        ...state.gradeRecords,
        {
          component: 'lecture_quiz',
          lectureId,
          outcome,
          gradedBy: 'api',
          gradedAt,
        },
      ],
    }

    return validateContract(
      parseWith(LectureQuizResultSchema)({
        lectureId,
        gradedAt,
        outcome,
        correctCount,
        totalCount: results.length,
        results,
      })
    )
  }

  const listEntitlements = async (): Promise<Result<EntitlementListResponse, ApiError>> =>
    validateContract(parseWith(EntitlementListResponseSchema)({ entitlements: state.entitlements }))

  const createCheckoutSession = async (
    request: CheckoutSessionRequest
  ): Promise<Result<CheckoutSessionResponse, ApiError>> => {
    const checkout = validateRequest(
      parseWith(CheckoutSessionRequestSchema)(request),
      'checkout request'
    )
    if (checkout.kind === 'err') return checkout

    const { capability } = checkout.value
    return canAccess(state.entitlements, capability, clock())
      ? err({ code: 'conflict', message: `Already entitled to ${capability}` })
      : validateContract(
          parseWith(CheckoutSessionResponseSchema)({
            url: `https://billing.example.test/checkout?capability=${encodeURIComponent(capability)}`,
          })
        )
  }

  const createBillingPortalSession = async (): Promise<Result<BillingPortalResponse, ApiError>> =>
    validateContract(
      parseWith(BillingPortalResponseSchema)({ url: 'https://billing.example.test/portal' })
    )

  return {
    getMe: whenSignedIn(getMe),
    startAttempt: whenSignedIn(startAttempt),
    getAttempt: whenSignedIn(getAttempt),
    submitAttempt: whenSignedIn(submitAttempt),
    listAlerts: whenSignedIn(listAlerts),
    acknowledgeAlert: whenSignedIn(acknowledgeAlert),
    silenceAlert: whenSignedIn(silenceAlert),
    postRoomMessage: whenSignedIn(postRoomMessage),
    issueRunnerToken: whenSignedIn(issueRunnerToken),
    reportRunner,
    ingestAlertmanager,
    getSession: whenSignedIn(getSession),
    logout: whenSignedIn(logout),
    logoutAll: whenSignedIn(logout),
    deleteAccount: whenSignedIn(deleteAccount),
    listGradeRecords: whenSignedIn(listGradeRecords),
    submitPostmortem: whenSignedIn(submitPostmortem),
    submitRematch: whenSignedIn(submitRematch),
    getPreventionStatus: whenSignedIn(getPreventionStatus),
    getActReview: whenSignedIn(getActReview),
    listFavors: whenSignedIn(listFavors),
    getVideoManifest,
    signPlayback: whenSignedIn(signPlayback),
    submitLectureQuiz: whenSignedIn(submitLectureQuiz),
    listEntitlements: whenSignedIn(listEntitlements),
    createCheckoutSession: whenSignedIn(createCheckoutSession),
    createBillingPortalSession: whenSignedIn(createBillingPortalSession),
  }
}
