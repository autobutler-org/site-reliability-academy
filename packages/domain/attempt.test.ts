import { describe, expect, it } from 'vitest'

import { exerciseId } from './__fixtures__/sampleCourse'
import { alertDetails, alertId, learnerMessage, supportLead } from './__fixtures__/sampleIncident'
import { integers } from './__fixtures__/samples'
import {
  notStarted,
  replacement,
  replay,
  transition,
  type Abandoned,
  type Alert,
  type AttemptEvent,
  type AttemptState,
  type Graded,
  type InvalidTransition,
  type NotStarted,
  type RestartPolicy,
  type Running,
  type Submitted,
} from './attempt'
import { err, flatMap, getOrElse, ok, type Result } from './result'

const practice: RestartPolicy = { pressure: 'practice' }
const moduleFinal: RestartPolicy = { pressure: 'module_final' }
const actFinal: RestartPolicy = { pressure: 'act_final', restartLimit: 2 }

const fresh = (policy: RestartPolicy): NotStarted =>
  notStarted(exerciseId('exercise-1a'), policy, 'variant-a')

const runningUnder = (policy: RestartPolicy, restarts = 0): Running => ({
  ...fresh(policy),
  restarts,
  status: 'running',
  startedAt: 10,
  alerts: [firing],
  messages: [{ ...learnerMessage('message-1', 'looking at the ingress'), at: 12 }],
})

const firing: Alert = { ...alertDetails('alert-1'), status: 'firing', firedAt: 11 }
const acknowledged: Alert = { ...firing, status: 'acknowledged', acknowledgedAt: 50 }
const silenced: Alert = { ...firing, status: 'silenced', silencedUntil: 90 }
const resolved: Alert = { ...firing, status: 'resolved', resolvedAt: 60 }

const idle: NotStarted = fresh(practice)
const running: Running = runningUnder(practice)
const submitted: Submitted = { ...running, status: 'submitted', submittedAt: 20 }
const graded: Graded = { ...submitted, status: 'graded', gradedAt: 30, outcome: 'passed' }
const abandoned: Abandoned = {
  ...running,
  status: 'abandoned',
  abandonedAt: 20,
  replacementVariant: 'variant-b',
}

const states: readonly AttemptState[] = [idle, running, submitted, graded, abandoned]

const started: AttemptEvent = { type: 'started', at: 100 }
const restarted: AttemptEvent = { type: 'restarted', at: 100, variant: 'variant-b' }
const alertFired: AttemptEvent = {
  type: 'alert_fired',
  at: 100,
  alert: alertDetails('alert-2', 'PodCrashLooping'),
}
const alertAcknowledged: AttemptEvent = {
  type: 'alert_acknowledged',
  at: 100,
  alertId: alertId('alert-1'),
}
const alertSilenced: AttemptEvent = {
  type: 'alert_silenced',
  at: 100,
  alertId: alertId('alert-1'),
  until: 400,
}
const alertResolved: AttemptEvent = { type: 'alert_resolved', at: 100, alertId: alertId('alert-1') }
const messagePosted: AttemptEvent = {
  type: 'message_posted',
  at: 100,
  message: learnerMessage('message-2', 'rolled back'),
}
const submittedEvent: AttemptEvent = { type: 'submitted', at: 100 }
const gradedEvent: AttemptEvent = { type: 'graded', at: 100, outcome: 'failed' }

const events: readonly AttemptEvent[] = [
  started,
  restarted,
  alertFired,
  alertAcknowledged,
  alertSilenced,
  alertResolved,
  messagePosted,
  submittedEvent,
  gradedEvent,
]

type Legal = {
  readonly from: AttemptState
  readonly event: AttemptEvent
  readonly to: AttemptState
}

const legal: readonly Legal[] = [
  {
    from: idle,
    event: started,
    to: { ...idle, status: 'running', startedAt: 100, alerts: [], messages: [] },
  },
  {
    from: running,
    event: restarted,
    to: { ...running, status: 'abandoned', abandonedAt: 100, replacementVariant: 'variant-b' },
  },
  {
    from: running,
    event: alertFired,
    to: {
      ...running,
      alerts: [
        firing,
        { ...alertDetails('alert-2', 'PodCrashLooping'), status: 'firing', firedAt: 100 },
      ],
    },
  },
  {
    from: running,
    event: alertAcknowledged,
    to: { ...running, alerts: [{ ...firing, status: 'acknowledged', acknowledgedAt: 100 }] },
  },
  {
    from: running,
    event: alertSilenced,
    to: { ...running, alerts: [{ ...firing, status: 'silenced', silencedUntil: 400 }] },
  },
  {
    from: running,
    event: alertResolved,
    to: { ...running, alerts: [{ ...firing, status: 'resolved', resolvedAt: 100 }] },
  },
  {
    from: running,
    event: messagePosted,
    to: {
      ...running,
      messages: [...running.messages, { ...learnerMessage('message-2', 'rolled back'), at: 100 }],
    },
  },
  {
    from: running,
    event: submittedEvent,
    to: { ...running, status: 'submitted', submittedAt: 100 },
  },
  {
    from: submitted,
    event: gradedEvent,
    to: { ...submitted, status: 'graded', gradedAt: 100, outcome: 'failed' },
  },
]

const expected = (
  state: AttemptState,
  event: AttemptEvent
): Result<AttemptState, InvalidTransition> => {
  const match = legal.find((row) => row.from === state && row.event === event)
  return match === undefined
    ? err({ reason: 'event_not_allowed', status: state.status, event: event.type })
    : ok(match.to)
}

const pairs = states.flatMap((state) => events.map((event) => ({ state, event })))

describe('transition', () => {
  it('covers every pair of state and event', () => {
    expect(pairs).toHaveLength(45)
    expect(pairs.filter(({ state, event }) => expected(state, event).kind === 'ok')).toHaveLength(
      legal.length
    )
  })

  it.each(pairs)('$state.status on $event.type', ({ state, event }) => {
    const before = JSON.stringify(state)
    expect(transition(state, event)).toEqual(expected(state, event))
    expect(JSON.stringify(state)).toBe(before)
  })

  it('refuses an event its types do not allow', () => {
    const stray: unknown = { type: 'paused', at: 1 }
    // @ts-expect-error -- a value the types do not allow, as bad data past a boundary would be
    expect(() => transition(running, stray)).toThrow('Unhandled case')
  })
})

describe('the restart rules', () => {
  const sameVariant: AttemptEvent = { type: 'restarted', at: 100, variant: 'variant-a' }

  it('lets a practice attempt restart on the same variant or a new one, any number of times', () => {
    const often = runningUnder(practice, 1000)
    expect(transition(often, sameVariant)).toEqual(
      ok({ ...often, status: 'abandoned', abandonedAt: 100, replacementVariant: 'variant-a' })
    )
    expect(transition(often, restarted).kind).toBe('ok')
  })

  it('refuses a module final restart that keeps the variant', () => {
    expect(transition(runningUnder(moduleFinal), sameVariant)).toEqual(
      err({ reason: 'restart_needs_new_variant', variant: 'variant-a' })
    )
  })

  it('lets a module final restart on a new variant, any number of times', () => {
    const often = runningUnder(moduleFinal, 1000)
    expect(transition(often, restarted)).toEqual(
      ok({ ...often, status: 'abandoned', abandonedAt: 100, replacementVariant: 'variant-b' })
    )
  })

  it('lets an act final restart until its limit is reached', () => {
    expect(transition(runningUnder(actFinal, 1), restarted).kind).toBe('ok')
    expect(transition(runningUnder(actFinal, 2), restarted)).toEqual(
      err({ reason: 'restart_limit_reached', restartLimit: 2 })
    )
  })

  it('refuses a policy its types do not allow', () => {
    const stray: unknown = { ...running, policy: { pressure: 'exam' } }
    // @ts-expect-error -- a value the types do not allow, as bad data past a boundary would be
    expect(() => transition(stray, restarted)).toThrow('Unhandled case')
  })
})

describe('the alert rules', () => {
  const other: Alert = { ...alertDetails('alert-2', 'DiskFilling'), status: 'firing', firedAt: 15 }
  const withAlerts = (...alerts: readonly Alert[]): Running => ({ ...running, alerts })
  const alertsAfter = (state: Running, event: AttemptEvent): readonly Alert[] => {
    const result = transition(state, event)
    return result.kind === 'ok' && result.value.status === 'running' ? result.value.alerts : []
  }
  const refire: AttemptEvent = { type: 'alert_fired', at: 100, alert: alertDetails('alert-1') }

  it('keeps an alert that fires again while it is still open, as Alertmanager repeats it', () => {
    ;[firing, acknowledged, silenced].forEach((open) => {
      const state = withAlerts(open, other)
      expect(transition(state, refire)).toEqual(ok(state))
    })
  })

  it('fires a resolved alert afresh, in its place', () => {
    expect(alertsAfter(withAlerts(resolved, other), refire)).toEqual([
      { ...firing, firedAt: 100 },
      other,
    ])
  })

  it('refuses to act on an alert the attempt does not have', () => {
    ;[alertAcknowledged, alertSilenced, alertResolved].forEach((event) => {
      expect(transition(withAlerts(other), event)).toEqual(
        err({ reason: 'alert_not_found', alertId: alertId('alert-1') })
      )
    })
  })

  it('acknowledges only a firing alert, and leaves the others alone', () => {
    expect(alertsAfter(withAlerts(firing, other), alertAcknowledged)).toEqual([
      { ...firing, status: 'acknowledged', acknowledgedAt: 100 },
      other,
    ])
    ;[acknowledged, silenced, resolved].forEach((alert) => {
      expect(transition(withAlerts(alert), alertAcknowledged)).toEqual(
        err({
          reason: 'alert_not_actionable',
          alertId: alert.id,
          status: alert.status,
          event: 'alert_acknowledged',
        })
      )
    })
  })

  it('silences an open alert until the given time and keeps when it was acknowledged', () => {
    expect(alertsAfter(withAlerts(acknowledged), alertSilenced)).toEqual([
      { ...firing, status: 'silenced', silencedUntil: 400, acknowledgedAt: 50 },
    ])
    expect(alertsAfter(withAlerts(silenced), alertSilenced)).toEqual([
      { ...firing, status: 'silenced', silencedUntil: 400 },
    ])
    const [extended] = alertsAfter(withAlerts(silenced), alertSilenced)
    expect(extended).not.toHaveProperty('acknowledgedAt')
  })

  it('resolves an open alert and keeps when it was acknowledged', () => {
    expect(alertsAfter(withAlerts(acknowledged), alertResolved)).toEqual([
      { ...firing, status: 'resolved', resolvedAt: 100, acknowledgedAt: 50 },
    ])
    expect(alertsAfter(withAlerts({ ...silenced, acknowledgedAt: 50 }), alertResolved)).toEqual([
      { ...firing, status: 'resolved', resolvedAt: 100, acknowledgedAt: 50 },
    ])
    const [quiet] = alertsAfter(withAlerts(silenced), alertResolved)
    expect(quiet).toEqual({ ...firing, status: 'resolved', resolvedAt: 100 })
    expect(quiet).not.toHaveProperty('silencedUntil')
  })

  it('refuses to silence or resolve an alert that is already resolved', () => {
    ;[alertSilenced, alertResolved].forEach((event) => {
      expect(transition(withAlerts(resolved), event)).toEqual(
        err({
          reason: 'alert_not_actionable',
          alertId: resolved.id,
          status: 'resolved',
          event: event.type,
        })
      )
    })
  })
})

describe('the incident room', () => {
  it('records who said what, and the status page update a message carries', () => {
    const posted = transition(running, {
      type: 'message_posted',
      at: 100,
      message: {
        ...learnerMessage('message-2', 'Checkout is failing for some customers.'),
        statusUpdate: { status: 'investigating' },
      },
    })
    const replied = flatMap((state: AttemptState) =>
      transition(state, {
        type: 'message_posted',
        at: 110,
        message: { ...learnerMessage('message-3', 'How many customers?'), sender: supportLead },
      })
    )(posted)
    expect(replied).toEqual(
      ok({
        ...running,
        messages: [
          ...running.messages,
          {
            ...learnerMessage('message-2', 'Checkout is failing for some customers.'),
            at: 100,
            statusUpdate: { status: 'investigating' },
          },
          { ...learnerMessage('message-3', 'How many customers?'), at: 110, sender: supportLead },
        ],
      })
    )
  })
})

describe('replacement', () => {
  const abandonedUnder = (policy: RestartPolicy, restarts: number): Abandoned => ({
    ...abandoned,
    policy,
    restarts,
  })

  it('is a new attempt at the same exercise on the variant the restart chose', () => {
    expect(replacement(abandoned)).toEqual({ ...idle, variant: 'variant-b' })
  })

  it('does not record a practice restart', () => {
    expect(replacement(abandonedUnder(practice, 0)).restarts).toBe(0)
  })

  it('records a module final and an act final restart', () => {
    expect(replacement(abandonedUnder(moduleFinal, 3)).restarts).toBe(4)
    expect(replacement(abandonedUnder(actFinal, 1)).restarts).toBe(2)
  })

  it('carries the count until an act final runs out of restarts', () => {
    const restartOnce = (state: NotStarted): Result<AttemptState, InvalidTransition> =>
      replay(state, [started, { type: 'restarted', at: 100, variant: 'variant-c' }])
    const next = (state: NotStarted): NotStarted => {
      const result = restartOnce(state)
      return result.kind === 'ok' && result.value.status === 'abandoned'
        ? replacement(result.value)
        : state
    }
    const third = next(next(fresh(actFinal)))
    expect(third.restarts).toBe(2)
    expect(restartOnce(third)).toEqual(err({ reason: 'restart_limit_reached', restartLimit: 2 }))
  })
})

describe('replay', () => {
  it('returns the initial state for an empty log', () => {
    expect(replay(idle, [])).toEqual(ok(idle))
  })

  it('plays an attempt from start to grade', () => {
    expect(
      replay(idle, [
        { type: 'started', at: 1 },
        { type: 'alert_fired', at: 2, alert: alertDetails('alert-1') },
        { type: 'message_posted', at: 3, message: learnerMessage('message-1', 'on it') },
        { type: 'submitted', at: 4 },
        { type: 'graded', at: 5, outcome: 'passed' },
      ])
    ).toEqual(
      ok({
        ...idle,
        status: 'graded',
        startedAt: 1,
        alerts: [{ ...alertDetails('alert-1'), status: 'firing', firedAt: 2 }],
        messages: [{ ...learnerMessage('message-1', 'on it'), at: 3 }],
        submittedAt: 4,
        gradedAt: 5,
        outcome: 'passed',
      })
    )
  })

  it('stops at the first event the state does not allow', () => {
    expect(replay(idle, [started, submittedEvent, alertFired, gradedEvent])).toEqual(
      err({ reason: 'event_not_allowed', status: 'submitted', event: 'alert_fired' })
    )
  })

  const policies: readonly RestartPolicy[] = [practice, moduleFinal, actFinal]

  const pick = <T>(first: T, rest: readonly T[], n: number): T =>
    [first, ...rest][Math.abs(n) % (rest.length + 1)] ?? first

  const eventFrom = (n: number, at: number): AttemptEvent => {
    const variant = pick('variant-a', ['variant-b', 'variant-c'], n >> 3)
    return pick<AttemptEvent>(
      { type: 'started', at },
      [
        { type: 'restarted', at, variant },
        { type: 'alert_fired', at, alert: alertDetails(`alert-${Math.abs(n) % 4}`) },
        { type: 'message_posted', at, message: learnerMessage(`message-${at}`, `message ${n}`) },
        { type: 'alert_acknowledged', at, alertId: alertId(`alert-${Math.abs(n) % 4}`) },
        { type: 'alert_silenced', at, alertId: alertId(`alert-${Math.abs(n) % 4}`), until: at + 9 },
        { type: 'alert_resolved', at, alertId: alertId(`alert-${Math.abs(n) % 4}`) },
        { type: 'alert_fired', at, alert: alertDetails(`alert-${Math.abs(n) % 4}`) },
        { type: 'message_posted', at, message: learnerMessage(`message-${at}`, `message ${n}`) },
        { type: 'submitted', at },
        { type: 'graded', at, outcome: n % 2 === 0 ? 'passed' : 'failed' },
      ],
      n
    )
  }

  type Run = { readonly state: AttemptState; readonly log: readonly AttemptEvent[] }

  const play = (initial: AttemptState, offered: readonly AttemptEvent[]): Run =>
    offered.reduce<Run>(
      (run, event) => {
        const result = transition(run.state, event)
        return result.kind === 'ok'
          ? { state: result.value, log: [...run.log, event] }
          : { state: getOrElse(() => run.state)(result), log: run.log }
      },
      { state: initial, log: [] }
    )

  const runs = Array.from({ length: 300 }, (_, seed) => {
    const initial: AttemptState = {
      ...fresh(pick<RestartPolicy>(practice, [moduleFinal, actFinal], seed)),
      restarts: seed % 4,
    }
    const offered = integers(seed)
      .slice(0, 5 + (seed % 40))
      .map((n, index) => eventFrom(n, index))
    return { initial, offered, ...play(initial, [{ type: 'started', at: 0 }, ...offered]) }
  })

  it('rebuilds the same state from every generated log', () => {
    runs.forEach(({ initial, log, state }) => {
      expect(replay(initial, log)).toEqual(ok(state))
      expect(replay(initial, log)).toEqual(
        replay(
          initial,
          log.map((event) => ({ ...event }))
        )
      )
    })
  })

  it('rebuilds a state from any point in its log', () => {
    runs.forEach(({ initial, log, state }) => {
      const half = Math.floor(log.length / 2)
      const midway = getOrElse((): AttemptState => initial)(replay(initial, log.slice(0, half)))
      expect(replay(midway, log.slice(half))).toEqual(ok(state))
    })
  })

  it('generates logs that reach every state under every policy', () => {
    const reached = new Set(runs.map(({ state }) => `${state.policy.pressure}:${state.status}`))
    policies.forEach((policy) => {
      ;['running', 'submitted', 'graded', 'abandoned'].forEach((status) => {
        expect(reached).toContain(`${policy.pressure}:${status}`)
      })
    })
    expect(runs.some(({ offered, log }) => offered.length + 1 > log.length)).toBe(true)
  })
})
