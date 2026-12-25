import type { Grade, Pressure } from './course'
import { assertNever } from './exhaustive'
import type { AlertId, ExerciseId, MessageId, Seed, StakeholderId } from './ids'
import { none, some, type Option } from './option'
import { seedFromKey, variantFor, type VariantPool } from './random'
import { err, flatMap, ok, type Result } from './result'
import type { Slo } from './scenario'

export type RestartPolicy =
  | { readonly pressure: Extract<Pressure, 'practice'> }
  | { readonly pressure: Extract<Pressure, 'module_final'> }
  | { readonly pressure: Extract<Pressure, 'act_final'>; readonly restartLimit: number }

export type VariantChoice = 'same' | 'new'

export type PressureRules = {
  readonly hintsAllowed: boolean
  readonly stakeholdersDefaultOn: boolean
  readonly stakeholdersToggleable: boolean
  readonly allowSameVariantRestart: boolean
  readonly pauseable: boolean
  readonly clockOptional: boolean
  readonly untimedOptIn: boolean
  readonly noAiDuringOutage: boolean
}

export type HintLadderRefusal =
  | { readonly reason: 'hints_disabled'; readonly pressure: Pressure }
  | { readonly reason: 'attempt_not_running'; readonly status: AttemptState['status'] }
  | { readonly reason: 'no_more_hints'; readonly totalHints: number }

export type PagingWindow = {
  readonly enabled: boolean
  readonly timeZone: string
  readonly startHour: number
  readonly endHour: number
}

export type PagingWindowError =
  | { readonly reason: 'invalid_time_zone'; readonly timeZone: string }
  | { readonly reason: 'invalid_hours'; readonly startHour: number; readonly endHour: number }

export type PagingWindowEvaluation =
  | { readonly status: 'opted_out' }
  | { readonly status: 'open'; readonly localHour: number; readonly timeZone: string }
  | {
      readonly status: 'quiet'
      readonly localHour: number
      readonly timeZone: string
      readonly startHour: number
      readonly endHour: number
    }

export type ErrorBudgetSnapshot = {
  readonly slo: Slo
  readonly totalBudgetMs: number
  readonly elapsedMs: number
  readonly budgetSpentPercent: number
  readonly budgetRemainingMs: number
  readonly budgetRemainingPercent: number
  readonly exhausted: boolean
}

export const DEFAULT_PAGING_WINDOW: PagingWindow = {
  enabled: false,
  timeZone: 'UTC',
  startHour: 9,
  endHour: 18,
}

export const DEFAULT_OUTAGE_SLO: Slo = {
  target: 0.999,
  windowMs: 30 * 24 * 60 * 60 * 1_000,
}

export type AlertDetails = {
  readonly id: AlertId
  readonly name: string
  readonly labels: Readonly<Record<string, string>>
  readonly annotations: { readonly summary: string; readonly description: string }
  readonly severity: 'info' | 'warning' | 'critical'
  readonly source: 'scripted' | 'alertmanager'
}

type Fired = AlertDetails & { readonly firedAt: number }

export type Alert =
  | (Fired & { readonly status: 'firing' })
  | (Fired & { readonly status: 'acknowledged'; readonly acknowledgedAt: number })
  | (Fired & {
      readonly status: 'silenced'
      readonly silencedUntil: number
      readonly acknowledgedAt?: number | undefined
    })
  | (Fired & {
      readonly status: 'resolved'
      readonly resolvedAt: number
      readonly acknowledgedAt?: number | undefined
    })

export type Sender =
  | {
      readonly kind: 'stakeholder'
      readonly id: StakeholderId
      readonly name: string
      readonly role: string
    }
  | { readonly kind: 'learner' }
  | { readonly kind: 'system' }

export type StatusPageUpdate = {
  readonly status: 'investigating' | 'identified' | 'monitoring' | 'resolved'
}

export type Message = {
  readonly id: MessageId
  readonly at: number
  readonly sender: Sender
  readonly body: string
  readonly statusUpdate?: StatusPageUpdate | undefined
}

type Assigned = {
  readonly exerciseId: ExerciseId
  readonly policy: RestartPolicy
  readonly variant: string
  readonly restarts: number
}

type Begun = Assigned & {
  readonly startedAt: number
  readonly alerts: readonly Alert[]
  readonly messages: readonly Message[]
}

export type NotStarted = Assigned & { readonly status: 'not_started' }

export type Running = Begun & { readonly status: 'running' }

export type Submitted = Begun & { readonly status: 'submitted'; readonly submittedAt: number }

export type Graded = Begun & {
  readonly status: 'graded'
  readonly submittedAt: number
  readonly gradedAt: number
  readonly outcome: Grade['outcome']
}

export type Abandoned = Begun & {
  readonly status: 'abandoned'
  readonly abandonedAt: number
  readonly replacementVariant: string
}

export type AttemptState = NotStarted | Running | Submitted | Graded | Abandoned

export type AttemptEvent =
  | { readonly type: 'started'; readonly at: number }
  | { readonly type: 'restarted'; readonly at: number; readonly variant: string }
  | { readonly type: 'alert_fired'; readonly at: number; readonly alert: AlertDetails }
  | { readonly type: 'alert_acknowledged'; readonly at: number; readonly alertId: AlertId }
  | {
      readonly type: 'alert_silenced'
      readonly at: number
      readonly alertId: AlertId
      readonly until: number
    }
  | { readonly type: 'alert_resolved'; readonly at: number; readonly alertId: AlertId }
  | { readonly type: 'message_posted'; readonly at: number; readonly message: PostedMessage }
  | { readonly type: 'submitted'; readonly at: number }
  | { readonly type: 'graded'; readonly at: number; readonly outcome: Grade['outcome'] }

export type PostedMessage = Omit<Message, 'at'>

type AlertFired = Extract<AttemptEvent, { readonly type: 'alert_fired' }>

type AlertAction = Extract<
  AttemptEvent,
  { readonly type: 'alert_acknowledged' | 'alert_silenced' | 'alert_resolved' }
>

type Restarted = Extract<AttemptEvent, { readonly type: 'restarted' }>

export type InvalidTransition =
  | {
      readonly reason: 'event_not_allowed'
      readonly status: AttemptState['status']
      readonly event: AttemptEvent['type']
    }
  | { readonly reason: 'restart_needs_new_variant'; readonly variant: string }
  | { readonly reason: 'restart_limit_reached'; readonly restartLimit: number }
  | { readonly reason: 'alert_not_found'; readonly alertId: AlertId }
  | {
      readonly reason: 'alert_not_actionable'
      readonly alertId: AlertId
      readonly status: Alert['status']
      readonly event: AlertAction['type']
    }

export const notStarted = (
  exerciseId: ExerciseId,
  policy: RestartPolicy,
  variant: string
): NotStarted => ({ status: 'not_started', exerciseId, policy, variant, restarts: 0 })

const restartRefusal = (state: Running, event: Restarted): Option<InvalidTransition> => {
  switch (state.policy.pressure) {
    case 'practice':
      return none
    case 'module_final':
      return event.variant === state.variant
        ? some({ reason: 'restart_needs_new_variant', variant: state.variant })
        : none
    case 'act_final':
      return state.restarts >= state.policy.restartLimit
        ? some({ reason: 'restart_limit_reached', restartLimit: state.policy.restartLimit })
        : event.variant === state.variant
          ? some({ reason: 'restart_needs_new_variant', variant: state.variant })
          : none
    default:
      return assertNever(state.policy)
  }
}

const restart = (state: Running, event: Restarted): Result<AttemptState, InvalidTransition> => {
  const refusal = restartRefusal(state, event)
  return refusal.kind === 'some'
    ? err(refusal.value)
    : ok({
        ...state,
        status: 'abandoned',
        abandonedAt: event.at,
        replacementVariant: event.variant,
      })
}

const fire = (state: Running, event: AlertFired): Running => {
  const fired: Alert = { ...event.alert, status: 'firing', firedAt: event.at }
  const known = state.alerts.find((alert) => alert.id === fired.id)
  if (known === undefined) return { ...state, alerts: [...state.alerts, fired] }
  return known.status === 'resolved'
    ? { ...state, alerts: state.alerts.map((alert) => (alert.id === fired.id ? fired : alert)) }
    : state
}

type Unresolved = Exclude<Alert, { readonly status: 'resolved' }>

const acknowledgment = (alert: Unresolved): { readonly acknowledgedAt?: number } =>
  alert.status === 'firing' || alert.acknowledgedAt === undefined
    ? {}
    : { acknowledgedAt: alert.acknowledgedAt }

const asFired = (alert: Alert): Fired => ({
  id: alert.id,
  name: alert.name,
  labels: alert.labels,
  annotations: alert.annotations,
  severity: alert.severity,
  source: alert.source,
  firedAt: alert.firedAt,
})

const changeAlert = (
  state: Running,
  event: AlertAction,
  change: (alert: Unresolved) => Option<Alert>
): Result<AttemptState, InvalidTransition> => {
  const current = state.alerts.find((alert) => alert.id === event.alertId)
  if (current === undefined) return err({ reason: 'alert_not_found', alertId: event.alertId })
  const changed = current.status === 'resolved' ? none : change(current)
  return changed.kind === 'none'
    ? err({
        reason: 'alert_not_actionable',
        alertId: current.id,
        status: current.status,
        event: event.type,
      })
    : ok({
        ...state,
        alerts: state.alerts.map((alert) => (alert.id === current.id ? changed.value : alert)),
      })
}

export const transition = (
  state: AttemptState,
  event: AttemptEvent
): Result<AttemptState, InvalidTransition> => {
  const notAllowed = err<InvalidTransition>({
    reason: 'event_not_allowed',
    status: state.status,
    event: event.type,
  })
  switch (event.type) {
    case 'started':
      return state.status === 'not_started'
        ? ok({ ...state, status: 'running', startedAt: event.at, alerts: [], messages: [] })
        : notAllowed
    case 'restarted':
      return state.status === 'running' ? restart(state, event) : notAllowed
    case 'alert_fired':
      return state.status === 'running' ? ok(fire(state, event)) : notAllowed
    case 'alert_acknowledged':
      return state.status === 'running'
        ? changeAlert(state, event, (alert) =>
            alert.status === 'firing'
              ? some({ ...asFired(alert), status: 'acknowledged', acknowledgedAt: event.at })
              : none
          )
        : notAllowed
    case 'alert_silenced':
      return state.status === 'running'
        ? changeAlert(state, event, (alert) =>
            some({
              ...asFired(alert),
              ...acknowledgment(alert),
              status: 'silenced',
              silencedUntil: event.until,
            })
          )
        : notAllowed
    case 'alert_resolved':
      return state.status === 'running'
        ? changeAlert(state, event, (alert) =>
            some({
              ...asFired(alert),
              ...acknowledgment(alert),
              status: 'resolved',
              resolvedAt: event.at,
            })
          )
        : notAllowed
    case 'message_posted':
      return state.status === 'running'
        ? ok({ ...state, messages: [...state.messages, { ...event.message, at: event.at }] })
        : notAllowed
    case 'submitted':
      return state.status === 'running'
        ? ok({ ...state, status: 'submitted', submittedAt: event.at })
        : notAllowed
    case 'graded':
      return state.status === 'submitted'
        ? ok({ ...state, status: 'graded', gradedAt: event.at, outcome: event.outcome })
        : notAllowed
    default:
      return assertNever(event)
  }
}

export const replay = (
  initial: AttemptState,
  events: readonly AttemptEvent[]
): Result<AttemptState, InvalidTransition> =>
  events.reduce<Result<AttemptState, InvalidTransition>>(
    (state, event) => flatMap((current: AttemptState) => transition(current, event))(state),
    ok(initial)
  )

export const replacement = (abandoned: Abandoned): NotStarted => ({
  status: 'not_started',
  exerciseId: abandoned.exerciseId,
  policy: abandoned.policy,
  variant: abandoned.replacementVariant,
  restarts: abandoned.policy.pressure === 'practice' ? 0 : abandoned.restarts + 1,
})

export const pressureRulesFor = (pressure: Pressure): PressureRules => {
  switch (pressure) {
    case 'practice':
      return {
        hintsAllowed: true,
        stakeholdersDefaultOn: false,
        stakeholdersToggleable: true,
        allowSameVariantRestart: true,
        pauseable: true,
        clockOptional: true,
        untimedOptIn: false,
        noAiDuringOutage: false,
      }
    case 'module_final':
    case 'act_final':
      return {
        hintsAllowed: false,
        stakeholdersDefaultOn: true,
        stakeholdersToggleable: false,
        allowSameVariantRestart: false,
        pauseable: false,
        clockOptional: false,
        untimedOptIn: true,
        noAiDuringOutage: true,
      }
    default:
      return assertNever(pressure)
  }
}

export const areStakeholdersActive = (pressure: Pressure, practicePreference: boolean): boolean => {
  const rules = pressureRulesFor(pressure)
  return rules.stakeholdersToggleable ? practicePreference : rules.stakeholdersDefaultOn
}

export const remainingRestarts = (policy: RestartPolicy, restarts: number): number | null => {
  switch (policy.pressure) {
    case 'practice':
    case 'module_final':
      return null
    case 'act_final':
      return Math.max(0, policy.restartLimit - restarts)
    default:
      return assertNever(policy)
  }
}

export const restartVariantFor = (
  state: Running,
  pool: VariantPool<string>,
  seed: Seed,
  choice: VariantChoice,
  salt = ''
): string => {
  if (pressureRulesFor(state.policy.pressure).allowSameVariantRestart && choice === 'same') {
    return state.variant
  }
  const effectiveSeed = salt.length === 0 ? seed : seedFromKey(salt, seed)
  const [first, ...rest] = pool.variants.filter((variant) => variant !== state.variant)
  return first === undefined
    ? state.variant
    : variantFor(effectiveSeed, { exerciseId: pool.exerciseId, variants: [first, ...rest] })
}

export const revealNextHint = (
  state: AttemptState,
  revealedCount: number,
  totalHints: number
): Result<number, HintLadderRefusal> => {
  if (!pressureRulesFor(state.policy.pressure).hintsAllowed) {
    return err({ reason: 'hints_disabled', pressure: state.policy.pressure })
  }
  if (state.status !== 'running') {
    return err({ reason: 'attempt_not_running', status: state.status })
  }
  const current = Math.max(0, Math.floor(revealedCount))
  const total = Math.max(0, Math.floor(totalHints))
  return current >= total ? err({ reason: 'no_more_hints', totalHints: total }) : ok(current + 1)
}

const isValidPagingHours = (startHour: number, endHour: number): boolean =>
  Number.isInteger(startHour) &&
  Number.isInteger(endHour) &&
  startHour >= 0 &&
  startHour <= 23 &&
  endHour >= 1 &&
  endHour <= 24 &&
  startHour < endHour

const localHourInTimeZone = (now: number, timeZone: string): Result<number, PagingWindowError> => {
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(now))
    return ok(Number(formatted) % 24)
  } catch {
    return err({ reason: 'invalid_time_zone', timeZone })
  }
}

export const validatePagingWindow = (
  window: PagingWindow
): Result<PagingWindow, PagingWindowError> => {
  if (!isValidPagingHours(window.startHour, window.endHour)) {
    return err({ reason: 'invalid_hours', startHour: window.startHour, endHour: window.endHour })
  }
  const checked = localHourInTimeZone(0, window.timeZone)
  return checked.kind === 'err' ? checked : ok(window)
}

export const evaluatePagingWindow = (
  window: PagingWindow,
  now: number
): Result<PagingWindowEvaluation, PagingWindowError> => {
  if (!isValidPagingHours(window.startHour, window.endHour)) {
    return err({ reason: 'invalid_hours', startHour: window.startHour, endHour: window.endHour })
  }
  const hourResult = localHourInTimeZone(now, window.timeZone)
  if (hourResult.kind === 'err') return hourResult
  if (!window.enabled) return ok({ status: 'opted_out' })
  const localHour = hourResult.value
  return localHour >= window.startHour && localHour < window.endHour
    ? ok({ status: 'open', localHour, timeZone: window.timeZone })
    : ok({
        status: 'quiet',
        localHour,
        timeZone: window.timeZone,
        startHour: window.startHour,
        endHour: window.endHour,
      })
}

const outageElapsedMs = (state: AttemptState, now: number, totalPausedMs: number): number => {
  switch (state.status) {
    case 'not_started':
      return 0
    case 'running':
      return Math.max(0, now - state.startedAt - totalPausedMs)
    case 'submitted':
    case 'graded':
      return Math.max(0, state.submittedAt - state.startedAt - totalPausedMs)
    case 'abandoned':
      return Math.max(0, state.abandonedAt - state.startedAt - totalPausedMs)
    default:
      return assertNever(state)
  }
}

export const calculateErrorBudget = (
  state: AttemptState,
  slo: Slo,
  now: number,
  totalPausedMs = 0
): ErrorBudgetSnapshot => {
  const totalBudgetMs = slo.windowMs * (1 - slo.target)
  const elapsedMs = outageElapsedMs(state, now, Math.max(0, totalPausedMs))
  const budgetSpentPercent = (elapsedMs / totalBudgetMs) * 100
  const budgetRemainingMs = Math.max(0, totalBudgetMs - elapsedMs)
  const budgetRemainingPercent = Math.max(0, 100 - budgetSpentPercent)
  return {
    slo,
    totalBudgetMs,
    elapsedMs,
    budgetSpentPercent,
    budgetRemainingMs,
    budgetRemainingPercent,
    exhausted: elapsedMs >= totalBudgetMs,
  }
}
