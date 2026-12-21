import { describe, expect, it } from 'vitest'

import { exerciseId } from './__fixtures__/sampleCourse'
import { integers } from './__fixtures__/samples'
import {
  notStarted,
  replacement,
  replay,
  transition,
  type Abandoned,
  type AttemptEvent,
  type AttemptState,
  type Graded,
  type InvalidTransition,
  type NotStarted,
  type RestartPolicy,
  type Running,
  type Submitted,
} from './attempt'
import { err, getOrElse, ok, type Result } from './result'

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
  alerts: [{ at: 11, name: 'HighErrorRate' }],
  messages: [{ at: 12, body: 'looking at the ingress' }],
})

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
const alertFired: AttemptEvent = { type: 'alert_fired', at: 100, name: 'PodCrashLooping' }
const messagePosted: AttemptEvent = { type: 'message_posted', at: 100, body: 'rolled back' }
const submittedEvent: AttemptEvent = { type: 'submitted', at: 100 }
const gradedEvent: AttemptEvent = { type: 'graded', at: 100, outcome: 'failed' }

const events: readonly AttemptEvent[] = [
  started,
  restarted,
  alertFired,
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
    to: { ...running, alerts: [...running.alerts, { at: 100, name: 'PodCrashLooping' }] },
  },
  {
    from: running,
    event: messagePosted,
    to: { ...running, messages: [...running.messages, { at: 100, body: 'rolled back' }] },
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
    expect(pairs).toHaveLength(30)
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
        { type: 'alert_fired', at: 2, name: 'HighErrorRate' },
        { type: 'message_posted', at: 3, body: 'on it' },
        { type: 'submitted', at: 4 },
        { type: 'graded', at: 5, outcome: 'passed' },
      ])
    ).toEqual(
      ok({
        ...idle,
        status: 'graded',
        startedAt: 1,
        alerts: [{ at: 2, name: 'HighErrorRate' }],
        messages: [{ at: 3, body: 'on it' }],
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
        { type: 'alert_fired', at, name: `alert-${n}` },
        { type: 'message_posted', at, body: `message ${n}` },
        { type: 'alert_fired', at, name: `alert-${n}` },
        { type: 'message_posted', at, body: `message ${n}` },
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
