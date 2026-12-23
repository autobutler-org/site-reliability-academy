import { loadOutline } from '@sra/content/outline'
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
  AlertListResponseSchema,
  AlertSchema,
  AlertSeveritySchema,
  AttemptSchema,
  IngestAlertmanagerRequestSchema,
  IngestAlertmanagerResponseSchema,
  MeResponseSchema,
  MessageSchema,
  PostRoomMessageRequestSchema,
  RunnerReportRequestSchema,
  RunnerReportResponseSchema,
  RunnerTokenResponseSchema,
  SilenceAlertRequestSchema,
  type Alert,
  type AlertId,
  type AlertListResponse,
  type AlertmanagerAlert,
  type ApiError,
  type Attempt,
  type AttemptId,
  type AttemptState,
  type ExerciseId,
  type Grade,
  type IngestAlertmanagerRequest,
  type IngestAlertmanagerResponse,
  type Learner,
  type MeResponse,
  type Message,
  type MessageId,
  type Outcome,
  type PostRoomMessageRequest,
  type RestartPolicy,
  type RunnerReportRequest,
  type RunnerReportResponse,
  type RunnerTokenResponse,
  type Seed,
  type SilenceAlertRequest,
  type StartAttemptRequest,
  type SubmitAttemptRequest,
} from '@sra/domain/contract'
import { standing } from '@sra/domain/course'
import { assertNever } from '@sra/domain/exhaustive'
import { parseAttemptId, parseLearnerId, parseMessageId } from '@sra/domain/ids'
import { parseWith, type ParseIssue } from '@sra/domain/parse'
import { seedFromKey, variantFor, type NonEmpty } from '@sra/domain/random'
import { err, ok, type Result } from '@sra/domain/result'

import type { ApiClient } from './client'

export type MemoryScriptedAlert = Omit<AlertDetails, 'source'>

export type MemoryExercise = {
  readonly id: ExerciseId
  readonly policy: RestartPolicy
  readonly variants: NonEmpty<string>
  readonly scriptedAlerts?: readonly MemoryScriptedAlert[]
}

export type MemoryApiClientOptions = {
  readonly learner?: Learner
  readonly grades?: readonly Grade[]
  readonly exercises?: readonly MemoryExercise[]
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

type MemoryState = {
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
const DEFAULT_START_REQUEST: StartAttemptRequest = { mode: 'start' }
const DEFAULT_SUBMIT_REQUEST: SubmitAttemptRequest = { note: '' }

const requireValid = <T>(parsed: Result<T, readonly ParseIssue[]>, label: string): T => {
  if (parsed.kind === 'ok') return parsed.value
  throw new Error(`Invalid built-in ${label}: ${JSON.stringify(parsed.error)}`)
}

const defaultLearner = (): Learner => ({
  id: requireValid(parseLearnerId('learner-local'), 'learner id'),
  displayName: 'Local Learner',
  seed: seedFromKey('learner-local'),
})

const defaultExercises = (): readonly MemoryExercise[] => {
  const outline = loadOutline()
  if (outline.kind === 'err') {
    throw new Error(`Course outline failed to load: ${JSON.stringify(outline.error)}`)
  }
  return outline.value.acts.flatMap((act): readonly MemoryExercise[] => [
    ...act.modules.flatMap((module): readonly MemoryExercise[] => [
      ...module.lectures.map((lecture): MemoryExercise => ({
        id: lecture.exercise.id,
        policy: { pressure: 'practice' },
        variants: DEFAULT_VARIANTS,
      })),
      {
        id: module.outage.id,
        policy: { pressure: 'module_final' },
        variants: DEFAULT_VARIANTS,
      },
    ]),
    {
      id: act.final.id,
      policy: { pressure: 'act_final', restartLimit: DEFAULT_ACT_FINAL_RESTART_LIMIT },
      variants: DEFAULT_VARIANTS,
    },
  ])
}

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
  const gradeAttempt = options.gradeAttempt ?? ((): Outcome => 'passed')
  const exercises = new Map(
    (options.exercises ?? defaultExercises()).map((exercise) => [exercise.id, exercise] as const)
  )

  let state: MemoryState = {
    nextAttemptNumber: 1,
    nextMessageNumber: 1,
    nextTokenNumber: 1,
    grades: [...(options.grades ?? [])],
    attempts: new Map(),
    activeByExercise: new Map(),
    lastVariantByExercise: new Map(),
    runnerGrants: new Map(),
    reports: new Map(),
  }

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

    const outcome = gradeAttempt(submitted.value, request, state.reports.get(attemptId))
    const graded = applyEvents(attemptId, [{ type: 'graded', at: clock(), outcome }])
    if (graded.kind === 'err') return graded

    const { exerciseId } = graded.value.state
    state = {
      ...state,
      grades: [...state.grades, { exerciseId, outcome }],
      activeByExercise: withoutMapEntry(state.activeByExercise, exerciseId),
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

  return {
    getMe,
    startAttempt,
    getAttempt,
    submitAttempt,
    listAlerts,
    acknowledgeAlert,
    silenceAlert,
    postRoomMessage,
    issueRunnerToken,
    reportRunner,
    ingestAlertmanager,
  }
}
