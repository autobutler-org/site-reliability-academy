import type { Grade, Pressure } from './course'
import { assertNever } from './exhaustive'
import type { ExerciseId } from './ids'
import { none, some, type Option } from './option'
import { err, flatMap, ok, type Result } from './result'

export type RestartPolicy =
  | { readonly pressure: Extract<Pressure, 'practice'> }
  | { readonly pressure: Extract<Pressure, 'module_final'> }
  | { readonly pressure: Extract<Pressure, 'act_final'>; readonly restartLimit: number }

export type Alert = { readonly at: number; readonly name: string }

export type Message = { readonly at: number; readonly body: string }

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
  | { readonly type: 'alert_fired'; readonly at: number; readonly name: string }
  | { readonly type: 'message_posted'; readonly at: number; readonly body: string }
  | { readonly type: 'submitted'; readonly at: number }
  | { readonly type: 'graded'; readonly at: number; readonly outcome: Grade['outcome'] }

type Restarted = Extract<AttemptEvent, { readonly type: 'restarted' }>

export type InvalidTransition =
  | {
      readonly reason: 'event_not_allowed'
      readonly status: AttemptState['status']
      readonly event: AttemptEvent['type']
    }
  | { readonly reason: 'restart_needs_new_variant'; readonly variant: string }
  | { readonly reason: 'restart_limit_reached'; readonly restartLimit: number }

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
      return state.status === 'running'
        ? ok({ ...state, alerts: [...state.alerts, { at: event.at, name: event.name }] })
        : notAllowed
    case 'message_posted':
      return state.status === 'running'
        ? ok({ ...state, messages: [...state.messages, { at: event.at, body: event.body }] })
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
