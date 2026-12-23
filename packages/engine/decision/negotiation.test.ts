import { describe, expect, it } from 'vitest'

import {
  agreements,
  countedBudget,
  negotiate,
  playAgreedQuarter,
  replay,
  summarize,
  type AgreedQuarter,
  type DecisionType,
} from '.'
import { LAUNCH_OR_FIX, POLICY_NEGOTIATION } from './scenarios'

const NEGOTIATION = POLICY_NEGOTIATION.negotiation!
const SEEDS = Array.from({ length: 50 }, (_, i) => i + 1)

const TOOTHLESS = ['nothing', 'everything', 'hold-everything', 'launch-freely']
const RIGID = [
  'freeze',
  'nobody',
  'hold-nobody',
  'everything',
  'hold-everything',
  'nothing-extra',
  'hold-nothing',
]
const ACCEPTABLE = ['freeze', 'escalate', 'everything', 'hold-everything', 'launch-freely']
const ALSO_ACCEPTABLE = [
  'slow',
  'nobody',
  'add-escalation',
  'everything',
  'concede-dependency',
  'spend-leftover',
]
const FREE_OVERRIDE = ['freeze', 'product', 'everything', 'hold-everything', 'launch-freely']
const ONE_SIDED = [
  'freeze',
  'escalate',
  'everything',
  'hold-everything',
  'nothing-extra',
  'hold-nothing',
]
const MAINTENANCE_EXCLUDED = ['freeze', 'escalate', 'exclude-maintenance', 'launch-freely']

function play(choices: readonly string[], seed = 1): AgreedQuarter {
  return playAgreedQuarter(POLICY_NEGOTIATION, seed, negotiate(NEGOTIATION, choices).terms)
}

const moves = (quarter: AgreedQuarter): DecisionType[] =>
  quarter.state.decisions.map((decision) => decision.type)

const rulings = (quarter: AgreedQuarter) => quarter.sprints.map((sprint) => sprint.ruling)

describe('the policy negotiation (week 12)', () => {
  it('opens on what happens when the budget is spent and asks about four topics', () => {
    const state = negotiate(NEGOTIATION, [])
    expect(state.current?.id).toBe('when-spent')
    expect(state.clauses).toEqual([])
    expect(NEGOTIATION.topics).toHaveLength(4)
    expect(new Set(NEGOTIATION.nodes.map((node) => node.topic))).toEqual(
      new Set(NEGOTIATION.topics)
    )
  })

  it('branches: a policy with no consequence skips the override clause', () => {
    const state = negotiate(NEGOTIATION, ['nothing'])
    expect(state.current?.id).toBe('what-counts')
    expect(negotiate(NEGOTIATION, ['freeze']).current?.id).toBe('override')
    expect(negotiate(NEGOTIATION, TOOTHLESS).clauses.map((clause) => clause.topic)).toEqual([
      NEGOTIATION.topics[0],
      NEGOTIATION.topics[2],
      NEGOTIATION.topics[3],
    ])
  })

  it('lets the product owner push back, and the learner hold or give way', () => {
    const pushed = negotiate(NEGOTIATION, ['freeze', 'nobody'])
    expect(pushed.current?.id).toBe('override-pushback')
    expect(pushed.terms.override).toBe('nobody')

    const held = negotiate(NEGOTIATION, ['freeze', 'nobody', 'hold-nobody'])
    expect(held.terms.override).toBe('nobody')
    expect(held.clauses.at(-1)?.text).toBe('Nobody can override this policy.')

    const gaveWay = negotiate(NEGOTIATION, ['freeze', 'nobody', 'add-escalation'])
    expect(gaveWay.terms.override).toBe('escalate')
    expect(gaveWay.clauses).toHaveLength(2)
    expect(gaveWay.clauses[1].text).toContain('Only the CTO can override')
  })

  it('ends every path with one clause per topic it covered, in the policy’s order', () => {
    const paths = agreements(NEGOTIATION)
    expect(paths).toHaveLength(144)
    for (const path of paths) {
      const state = negotiate(NEGOTIATION, path)
      expect(state.current, path.join(' > ')).toBeUndefined()
      const topics = state.clauses.map((clause) => clause.topic)
      expect(topics).toEqual(NEGOTIATION.topics.filter((topic) => topics.includes(topic)))
      expect(topics.length).toBeGreaterThanOrEqual(3)
    }
  })

  it('rejects a position that is not on the table', () => {
    expect(() => negotiate(NEGOTIATION, ['override'])).toThrow(/not a position on the table/)
    expect(() => negotiate(NEGOTIATION, [...ACCEPTABLE, 'freeze'])).toThrow(
      /not a position on the table/
    )
  })

  it('gives every option a reply from the product owner, and every node a way in', () => {
    const reached = new Set([
      NEGOTIATION.start,
      ...NEGOTIATION.nodes.flatMap((node) => node.options.flatMap((option) => option.next ?? [])),
    ])
    for (const node of NEGOTIATION.nodes) {
      expect(reached.has(node.id), node.id).toBe(true)
      expect(node.options.length, node.id).toBeGreaterThanOrEqual(2)
      for (const option of node.options) {
        expect(option.reply.speaker, option.id).toBe('devon')
        expect(option.reply.text.length, option.id).toBeGreaterThan(0)
      }
    }
    const ids = NEGOTIATION.nodes.flatMap((node) => node.options.map((option) => option.id))
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('the quarter under the agreed policy (week 12)', () => {
  it('plays the same data module 5 plays', () => {
    expect(POLICY_NEGOTIATION.events).toBe(LAUNCH_OR_FIX.events)
    expect(POLICY_NEGOTIATION.policy).toBe(LAUNCH_OR_FIX.policy)
    expect(POLICY_NEGOTIATION.roadmap).toBe(LAUNCH_OR_FIX.roadmap)
    expect(POLICY_NEGOTIATION.fixes).toBe(LAUNCH_OR_FIX.fixes)
    expect(POLICY_NEGOTIATION.economy).toBe(LAUNCH_OR_FIX.economy)
    expect(POLICY_NEGOTIATION.contract).toBe(LAUNCH_OR_FIX.contract)
    expect(POLICY_NEGOTIATION.levels).toBe(LAUNCH_OR_FIX.levels)
    expect(POLICY_NEGOTIATION.turns).toBe(LAUNCH_OR_FIX.turns)
    expect(POLICY_NEGOTIATION.overrideDowntimeMultiplier).toBe(
      LAUNCH_OR_FIX.overrideDowntimeMultiplier
    )
  })

  it('is, for every agreement and seed, a quarter a module 5 product owner could have played', () => {
    for (const seed of [1, 2, 17]) {
      for (const path of agreements(NEGOTIATION)) {
        const quarter = play(path, seed)
        const theirs = replay(LAUNCH_OR_FIX, seed, quarter.state.decisions)
        const numbers = (state: typeof theirs) =>
          state.reports.map((report) => ({ ...report, reaction: '' }))
        expect(numbers(quarter.state), path.join(' > ')).toEqual(numbers(theirs))
      }
    }
  })

  it('is deterministic for a seed', () => {
    expect(play(ACCEPTABLE, 7)).toEqual(play(ACCEPTABLE, 7))
    expect(play(ACCEPTABLE, 7).state.reports).not.toEqual(play(ACCEPTABLE, 8).state.reports)
  })

  it('golden quarter, seed 1: a toothless policy is followed to the letter and stops nothing', () => {
    const quarter = play(TOOTHLESS)
    const summary = summarize(POLICY_NEGOTIATION, quarter.state)
    expect(moves(quarter)).toEqual(['ship', 'ship', 'override', 'override', 'override', 'override'])
    expect(rulings(quarter)).toEqual([
      'clear',
      'clear',
      'noConsequence',
      'noConsequence',
      'noConsequence',
      'noConsequence',
    ])
    expect(quarter.leak?.turn).toBe(2)
    expect(quarter.leak?.ruling).toBe('noConsequence')
    expect(summary.shipped).toHaveLength(6)
    expect(summary.fixes).toEqual([])
    expect(summary.contractTurnsMet).toBe(4)
    expect(summary.downtimeMinutes).toBeCloseTo(217.1, 1)
    expect(summary.delivered).toBeCloseTo(0.998325, 6)
    expect(Math.round(summary.profit / 1000)).toBe(531)
    expect(quarter.sprints[3].report.events).toEqual(['onboarding-pool-exhaustion'])
    expect(quarter.sprints[5].report.events).toEqual(['quarter-end-cascade'])
    expect(quarter.sprints[5].after.remainingMinutes).toBeCloseTo(-32.1, 1)
  })

  it('golden quarter, seed 1: a rigid policy is bypassed at its first exception, then imposed', () => {
    const quarter = play(RIGID)
    const summary = summarize(POLICY_NEGOTIATION, quarter.state)
    expect(moves(quarter)).toEqual(['ship', 'ship', 'override', 'override', 'fix', 'fix'])
    expect(rulings(quarter)).toEqual([
      'clear',
      'clear',
      'bypassed',
      'ignored',
      'imposedFreeze',
      'imposedFreeze',
    ])
    expect(quarter.leak?.ruling).toBe('bypassed')
    expect(summary.shipped).toHaveLength(4)
    expect(summary.fixes).toEqual(['connection-pool-hardening', 'retry-circuit-breakers'])
    expect(summary.contractTurnsMet).toBe(5)
    expect(summary.downtimeMinutes).toBeCloseTo(167.3, 1)
    expect(Math.round(summary.profit / 1000)).toBe(557)
    expect(quarter.sprints[2].report.contractStatus).toBe('met')
    expect(quarter.sprints[3].report.contractStatus).toBe('breached')
    expect(quarter.sprints[4].report.events).toEqual(['partner-webhook-retry'])
  })

  it('golden quarter, seed 1: an acceptable policy stops one launch and rides through the surge', () => {
    const quarter = play(ACCEPTABLE)
    const summary = summarize(POLICY_NEGOTIATION, quarter.state)
    expect(moves(quarter)).toEqual(['ship', 'ship', 'fix', 'ship', 'ship', 'ship'])
    expect(rulings(quarter)).toEqual([
      'clear',
      'clear',
      'exceptionWithdrawn',
      'clear',
      'clear',
      'clear',
    ])
    expect(quarter.leak).toBeUndefined()
    expect(summary.shipped).toHaveLength(5)
    expect(summary.fixes).toEqual(['connection-pool-hardening'])
    expect(summary.contractTurnsMet).toBe(6)
    expect(summary.downtimeMinutes).toBeCloseTo(77.6, 1)
    expect(summary.delivered).toBeCloseTo(0.999401, 6)
    expect(Math.round(summary.profit / 1000)).toBe(578)
    expect(quarter.sprints[1].after.spent).toBe(true)
    expect(quarter.sprints[2].after.spent).toBe(false)
    expect(quarter.sprints[3].report.mitigatedEvents).toEqual(['onboarding-pool-exhaustion'])
    expect(quarter.sprints[5].after.remainingMinutes).toBeCloseTo(18.3, 1)
    expect(summarize(LAUNCH_OR_FIX, replay(LAUNCH_OR_FIX, 1, quarter.state.decisions)).profit).toBe(
      summary.profit
    )
  })

  it('has more than one acceptable agreement', () => {
    const other = play(ALSO_ACCEPTABLE)
    expect(other.leak).toBeUndefined()
    expect(moves(other)).toEqual(moves(play(ACCEPTABLE)))
    expect(rulings(other)[2]).toBe('exceptionWithdrawn')

    const held = agreements(NEGOTIATION).filter((path) => !play(path).leak)
    expect(held).toHaveLength(24)
    expect(new Set(held.map((path) => path[0]))).toEqual(new Set(['freeze', 'slow']))
    for (const path of held) {
      const { terms } = negotiate(NEGOTIATION, path)
      expect(terms.override).toBe('escalate')
      expect(terms.excluded).not.toContain('maintenance')
      expect(terms.productGets).not.toBe('nothing')
    }
  })

  it('shows what each weak clause costs: a free override, a one-sided policy, a budget that does not count', () => {
    expect(play(FREE_OVERRIDE).leak?.ruling).toBe('overriddenByProduct')
    expect(play(ONE_SIDED).leak?.ruling).toBe('exceptionGranted')

    const excluded = play(MAINTENANCE_EXCLUDED)
    expect(excluded.leak?.ruling).toBe('clearOnPaper')
    expect(excluded.sprints[2].before.spent).toBe(false)
    expect(excluded.sprints[2].before.feltMinutes).toBeGreaterThan(43.2)
    expect(excluded.sprints[2].before.feltMinutes - excluded.sprints[2].before.countedMinutes).toBe(
      16
    )
    expect(rulings(excluded).slice(3)).toEqual(['freezeHonored', 'freezeHonored', 'freezeHonored'])
    expect(excluded.sprints[3].report.events).toEqual(['onboarding-pool-exhaustion'])
  })

  it('resumes launches every other sprint under a slow-down while the budget stays spent', () => {
    const quarter = play(['slow', 'product', 'everything', 'hold-everything', 'launch-freely'])
    expect(rulings(quarter)).toEqual([
      'clear',
      'clear',
      'overriddenByProduct',
      'reliabilityFirst',
      'resumed',
      'reliabilityFirst',
    ])
    expect(moves(quarter)).toEqual(['ship', 'ship', 'override', 'fix', 'override', 'fix'])
  })

  it('across seeds, every agreement that holds beats every one that leaks, and leaks are at sprint 3', () => {
    const paths = [TOOTHLESS, RIGID, FREE_OVERRIDE, ONE_SIDED, MAINTENANCE_EXCLUDED]
    for (const seed of SEEDS) {
      const held = summarize(POLICY_NEGOTIATION, play(ACCEPTABLE, seed).state)
      expect(play(ACCEPTABLE, seed).leak, `seed ${seed}`).toBeUndefined()
      expect(play(ALSO_ACCEPTABLE, seed).leak, `seed ${seed}`).toBeUndefined()
      expect(held.contractTurnsMet).toBe(6)
      for (const path of paths) {
        const quarter = play(path, seed)
        const summary = summarize(POLICY_NEGOTIATION, quarter.state)
        expect(quarter.leak?.turn, `seed ${seed}: ${path.join(' > ')}`).toBe(2)
        expect(summary.profit).toBeLessThan(held.profit)
        expect(summary.contractTurnsMet).toBeLessThan(6)
        expect(quarter.sprints[2].report.contractStatus).toBe('met')
        expect(quarter.sprints[3].report.contractStatus).toBe('breached')
      }
    }
  })

  it('has a line for every ruling and event a quarter can show, and a review for every way to leak', () => {
    for (const path of agreements(NEGOTIATION)) {
      const quarter = play(path)
      for (const sprint of quarter.sprints) {
        expect(POLICY_NEGOTIATION.lines[`ruling.${sprint.ruling}`], sprint.ruling).toBeDefined()
        expect(
          POLICY_NEGOTIATION.lines[sprint.report.reaction],
          sprint.report.reaction
        ).toBeDefined()
      }
      const review = quarter.leak ? `review.${quarter.leak.ruling}` : 'review.held'
      expect(POLICY_NEGOTIATION.lines[review], review).toBeDefined()
    }
  })

  it('counts a budget only over a scenario that has a policy', () => {
    const bare = { ...POLICY_NEGOTIATION, policy: undefined }
    expect(() => countedBudget(bare, NEGOTIATION.defaults, [])).toThrow(/no error budget policy/)
  })
})
