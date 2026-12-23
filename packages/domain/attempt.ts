import type { Grade, Pressure } from './course'
import { assertNever } from './exhaustive'
import type { AlertId, ExerciseId, MessageId, StakeholderId } from './ids'
import { none, some, type Option } from './option'
import { err, flatMap, ok, type Result } from './result'

export type RestartPolicy =
  | { readonly pressure: Extract<Pressure, 'practice'> }
  | { readonly pressure: Extract<Pressure, 'module_final'> }
  | { readonly pressure: Extract<Pressure, 'act_final'>; readonly restartLimit: number }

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
