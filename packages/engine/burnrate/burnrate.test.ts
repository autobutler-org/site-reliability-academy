import { describe, expect, it } from 'vitest'

import { generatePeriod, MINUTES_PER_DAY, type TrafficPeriod } from '../slo'
import {
  evaluateGoal,
  MAX_RULES,
  reduceProgression,
  reduceSimulator,
  simulateBurnRateAlerts,
  simulateScenario,
  startProgression,
  startSimulator,
  windowBudgetConsumptionFraction,
  type BurnRateIncident,
  type BurnRateRule,
  type BurnRateScenario,
} from '.'
import {
  BURN_RATE_SCENARIO_SETS,
  BURN_RATE_SCENARIOS,
  CHECKOUT_FAST_AND_SLOW,
  CHECKOUT_FLAPPY_BLIP,
  CHECKOUT_QUIET_PERIOD,
  CHECKOUT_SLOW_BURN_LATENCY,
  findBurnRateScenario,
  findBurnRateScenarioSet,
  PUBLISH_ALERT_TUNING,
  PUBLISH_MULTI_WINDOW,
  PUBLISH_SINGLE_THRESHOLD,
  PUBLISH_SINGLE_WINDOW,
} from './scenarios'

const FAST_RULE: BurnRateRule = {
  id: 'fast',
  name: 'Fast burn (1h / 5m @ 14.4×)',
  enabled: true,
  longWindowMinutes: 60,
  shortWindowMinutes: 5,
  burnRateThreshold: 14.4,
}

const SLOW_RULE: BurnRateRule = {
  id: 'slow',
  name: 'Slow burn (6h / 30m @ 6×)',
  enabled: true,
  longWindowMinutes: 360,
  shortWindowMinutes: 30,
  burnRateThreshold: 6,
}

const NAIVE_SHORT_RULE: BurnRateRule = {
  id: 'naive',
  name: 'Naive 5m @ 14.4×',
  enabled: true,
  longWindowMinutes: 5,
  shortWindowMinutes: null,
  burnRateThreshold: 14.4,
}

function summarizeSimulation(sim: ReturnType<typeof simulateScenario>) {
  return {
    scenarioId: sim.scenarioId,
    seed: sim.seed,
    sli: sim.sli,
    target: sim.target,
    windowDays: sim.windowDays,
    bucketMinutes: sim.bucketMinutes,
    pages: sim.pages.map((page) => ({
      id: page.id,
      firedAtMinute: page.firedAtMinute,
      resolvedAtMinute: page.resolvedAtMinute,
      durationMinutes: page.durationMinutes,
      day: page.day,
      hour: page.hour,
      minute: page.minute,
      triggerRuleIds: page.triggerRuleIds,
      burnRate: Number(page.burnRate.toFixed(2)),
      classification:
        page.classification.kind === 'caught'
          ? {
              ...page.classification,
              incidentBudgetBeforePageFraction:
                page.classification.incidentBudgetBeforePageFraction === null
                  ? null
                  : Number(page.classification.incidentBudgetBeforePageFraction.toFixed(4)),
              cumulativeBudgetBeforePageFraction:
                page.classification.cumulativeBudgetBeforePageFraction === null
                  ? null
                  : Number(page.classification.cumulativeBudgetBeforePageFraction.toFixed(4)),
            }
          : page.classification,
    })),
    scorecard: {
      totalPages: sim.scorecard.totalPages,
      caughtPages: sim.scorecard.caughtPages,
      noisePages: sim.scorecard.noisePages,
      noiseBreakdown: sim.scorecard.noiseBreakdown,
      actionableIncidentCount: sim.scorecard.actionableIncidentCount,
      caughtIncidentCount: sim.scorecard.caughtIncidentCount,
      missedIncidentCount: sim.scorecard.missedIncidentCount,
      lateIncidentCount: sim.scorecard.lateIncidentCount,
      maxDelayMinutes: sim.scorecard.maxDelayMinutes,
      maxBudgetFractionBeforeFirstPage:
        sim.scorecard.maxBudgetFractionBeforeFirstPage === null
          ? null
          : Number(sim.scorecard.maxBudgetFractionBeforeFirstPage.toFixed(4)),
      incidentResults: sim.scorecard.incidentResults.map((result) =>
        result.status === 'caught'
          ? {
              status: result.status,
              incidentId: result.incidentId,
              delayMinutes: result.delayMinutes,
              withinDelayTarget: result.withinDelayTarget,
              incidentBudgetBeforePageFraction:
                result.incidentBudgetBeforePageFraction === null
                  ? null
                  : Number(result.incidentBudgetBeforePageFraction.toFixed(4)),
              duplicatePages: result.duplicatePages,
            }
          : {
              status: result.status,
              incidentId: result.incidentId,
              totalIncidentBudgetFraction:
                result.totalIncidentBudgetFraction === null
                  ? null
                  : Number(result.totalIncidentBudgetFraction.toFixed(4)),
            }
      ),
    },
  }
}

function syntheticPeriod(
  bucketMinutes: number,
  bucketsSpec: readonly { readonly requests: number; readonly errors: number }[],
  incidents: readonly BurnRateIncident[] = []
): TrafficPeriod {
  const windowDays = Math.max(1, Math.ceil((bucketsSpec.length * bucketMinutes) / MINUTES_PER_DAY))
  return {
    scenarioId: 'synthetic',
    seed: 1,
    windowDays,
    bucketMinutes,
    incidents,
    buckets: bucketsSpec.map((spec, index) => {
      const startMinute = index * bucketMinutes
      const day = Math.floor(startMinute / MINUTES_PER_DAY) + 1
      const minuteOfDay = startMinute % MINUTES_PER_DAY
      return {
        index,
        day,
        hour: Math.floor(minuteOfDay / 60),
        minute: minuteOfDay % 60,
        startMinute,
        requests: spec.requests,
        errors: spec.errors,
        slowOver300ms: 0,
        slowOver1000ms: 0,
        incidents: [],
      }
    }),
  }
}

describe('burn-rate alert simulation and golden results', () => {
  it('computes SRE Workbook window budget consumption fractions accurately', () => {
    expect(windowBudgetConsumptionFraction(60, 14.4, 30)).toBeCloseTo(0.02, 6)
    expect(windowBudgetConsumptionFraction(360, 6, 30)).toBeCloseTo(0.05, 6)
    expect(windowBudgetConsumptionFraction(4320, 1, 30)).toBeCloseTo(0.1, 6)
  })

  it('is deterministic for a fixed seed and varies with a different seed', () => {
    const a = simulateScenario(CHECKOUT_FAST_AND_SLOW, [FAST_RULE, SLOW_RULE], 301)
    const b = simulateScenario(CHECKOUT_FAST_AND_SLOW, [FAST_RULE, SLOW_RULE], 301)
    const c = simulateScenario(CHECKOUT_FAST_AND_SLOW, [FAST_RULE, SLOW_RULE], 999)
    expect(a).toEqual(b)
    expect(a.scorecard.totalValidEvents).not.toEqual(c.scorecard.totalValidEvents)
  })

  it('catches the fast outage but misses the slow burn with a fast-only rule (golden)', () => {
    const sim = simulateScenario(CHECKOUT_FAST_AND_SLOW, [FAST_RULE], 301)
    const goal = evaluateGoal(CHECKOUT_FAST_AND_SLOW, [FAST_RULE], sim)

    expect(sim.scorecard.caughtIncidentCount).toBe(1)
    expect(sim.scorecard.missedIncidentCount).toBe(1)
    expect(sim.scorecard.noisePages).toBe(0)
    expect(sim.scorecard.totalPages).toBe(1)
    expect(sim.scorecard.incidentResults[0]).toMatchObject({
      status: 'caught',
      incidentId: 'db-failover-outage',
      withinDelayTarget: true,
    })
    expect(sim.scorecard.incidentResults[1]).toMatchObject({
      status: 'missed',
      incidentId: 'payment-worker-leak',
    })
    expect(goal.met).toBe(false)
    expect(goal.summary).toMatch(/Missed 1 of 2/)
    expect(summarizeSimulation(sim)).toMatchSnapshot()
  })

  it('pages repeatedly on the flappy blip with a naive short-window threshold (golden)', () => {
    const sim = simulateScenario(CHECKOUT_FAST_AND_SLOW, [NAIVE_SHORT_RULE], 301)
    const goal = evaluateGoal(CHECKOUT_FAST_AND_SLOW, [NAIVE_SHORT_RULE], sim)

    expect(sim.scorecard.noiseBreakdown.nonActionableBlip).toBe(3)
    expect(sim.scorecard.noisePages).toBeGreaterThanOrEqual(3)
    expect(goal.met).toBe(false)
    expect(summarizeSimulation(sim)).toMatchSnapshot()
  })

  it('reaches the goal with a multi-window, multi-burn-rate rule set (golden)', () => {
    const rules = [FAST_RULE, SLOW_RULE]
    const sim = simulateScenario(CHECKOUT_FAST_AND_SLOW, rules, 301)
    const goal = evaluateGoal(CHECKOUT_FAST_AND_SLOW, rules, sim)

    expect(sim.scorecard.caughtIncidentCount).toBe(2)
    expect(sim.scorecard.missedIncidentCount).toBe(0)
    expect(sim.scorecard.lateIncidentCount).toBe(0)
    expect(sim.scorecard.noisePages).toBe(0)
    expect(sim.scorecard.totalPages).toBe(2)
    expect(sim.scorecard.maxDelayMinutes).toBeLessThanOrEqual(360)
    expect(sim.scorecard.maxBudgetFractionBeforeFirstPage).not.toBeNull()
    expect(sim.scorecard.maxBudgetFractionBeforeFirstPage!).toBeLessThan(0.08)
    expect(goal.met).toBe(true)
    expect(goal.summary).toMatch(/Goal met:/)
    expect(summarizeSimulation(sim)).toMatchSnapshot()
  })

  it('shows that a slow-only rule catches the fast outage too late for the 10-minute target', () => {
    const sim = simulateScenario(CHECKOUT_FAST_AND_SLOW, [SLOW_RULE], 301)
    const goal = evaluateGoal(CHECKOUT_FAST_AND_SLOW, [SLOW_RULE], sim)

    expect(sim.scorecard.caughtIncidentCount).toBe(2)
    expect(sim.scorecard.lateIncidentCount).toBe(1)
    expect(sim.scorecard.incidentResults[0]).toMatchObject({
      status: 'caught',
      incidentId: 'db-failover-outage',
      withinDelayTarget: false,
    })
    expect(goal.met).toBe(false)
    expect(goal.summary).toMatch(/Too late on:/)
  })
})

describe('replay scenarios for flappy blip, slow latency burn, and quiet period', () => {
  it('flappy blip scenario: naive initial rule pages repeatedly; multi-window fast rule meets goal', () => {
    const initial = simulateScenario(CHECKOUT_FLAPPY_BLIP, CHECKOUT_FLAPPY_BLIP.initialRules, 302)
    expect(initial.scorecard.noiseBreakdown.nonActionableBlip).toBeGreaterThanOrEqual(4)
    expect(evaluateGoal(CHECKOUT_FLAPPY_BLIP, CHECKOUT_FLAPPY_BLIP.initialRules, initial).met).toBe(
      false
    )

    const solved = simulateScenario(CHECKOUT_FLAPPY_BLIP, [FAST_RULE], 302)
    expect(solved.scorecard.totalPages).toBe(1)
    expect(solved.scorecard.noisePages).toBe(0)
    expect(solved.scorecard.caughtIncidentCount).toBe(1)
    expect(evaluateGoal(CHECKOUT_FLAPPY_BLIP, [FAST_RULE], solved).met).toBe(true)
  })

  it('slow latency burn scenario: fast rule misses; slow multi-window rule catches within 6 hr', () => {
    const initial = simulateScenario(
      CHECKOUT_SLOW_BURN_LATENCY,
      CHECKOUT_SLOW_BURN_LATENCY.initialRules,
      303
    )
    expect(initial.scorecard.missedIncidentCount).toBe(1)
    expect(
      evaluateGoal(CHECKOUT_SLOW_BURN_LATENCY, CHECKOUT_SLOW_BURN_LATENCY.initialRules, initial).met
    ).toBe(false)

    const solved = simulateScenario(CHECKOUT_SLOW_BURN_LATENCY, [FAST_RULE, SLOW_RULE], 303)
    expect(solved.scorecard.caughtIncidentCount).toBe(1)
    expect(solved.scorecard.noisePages).toBe(0)
    expect(evaluateGoal(CHECKOUT_SLOW_BURN_LATENCY, [FAST_RULE, SLOW_RULE], solved).met).toBe(true)
  })

  it('quiet period scenario: twitchy rule fires false pages; disarming fails; tuned rule passes', () => {
    const initial = simulateScenario(CHECKOUT_QUIET_PERIOD, CHECKOUT_QUIET_PERIOD.initialRules, 304)
    expect(initial.scorecard.noiseBreakdown.noIncident).toBeGreaterThan(20)
    expect(
      evaluateGoal(CHECKOUT_QUIET_PERIOD, CHECKOUT_QUIET_PERIOD.initialRules, initial).met
    ).toBe(false)

    const disarmed: readonly BurnRateRule[] = [{ ...FAST_RULE, enabled: false }]
    const silentDisarmed = simulateScenario(CHECKOUT_QUIET_PERIOD, disarmed, 304)
    expect(silentDisarmed.scorecard.totalPages).toBe(0)
    const disarmedGoal = evaluateGoal(CHECKOUT_QUIET_PERIOD, disarmed, silentDisarmed)
    expect(disarmedGoal.met).toBe(false)
    expect(disarmedGoal.criteria.find((c) => c.id === 'armed-rule')?.passed).toBe(false)

    const tuned = simulateScenario(CHECKOUT_QUIET_PERIOD, [FAST_RULE], 304)
    expect(tuned.scorecard.totalPages).toBe(0)
    expect(evaluateGoal(CHECKOUT_QUIET_PERIOD, [FAST_RULE], tuned).met).toBe(true)
  })
})

describe('edge cases: duplicate re-fires, stale pages, 100% target, and empty periods', () => {
  it('classifies re-fires during an already-paged incident as duplicate-incident noise', () => {
    const incident: BurnRateIncident = {
      id: 'pulsing-outage',
      title: 'Pulsing outage',
      summary: 'An outage that dips briefly mid-incident.',
      shape: 'hard-outage',
      actionable: true,
      maxDelayMinutes: 30,
      startDay: 1,
      startHour: 1,
      durationHours: 1,
      durationMinutes: 60,
      addedErrorRate: { value: 0.1, assumption: 'Synthetic' },
      addedSlow300msRate: { value: 0, assumption: 'Synthetic' },
      addedSlow1000msRate: { value: 0, assumption: 'Synthetic' },
    }

    const buckets = Array.from({ length: 36 }, (_, idx) => {
      const bad = idx === 12 || idx === 16 ? 50 : 0
      return { requests: 1000, errors: bad }
    })
    const period = syntheticPeriod(5, buckets, [incident])
    const sim = simulateBurnRateAlerts(
      period,
      { sli: 'availability', target: 0.999, windowDays: 30 },
      [NAIVE_SHORT_RULE],
      [incident]
    )

    expect(sim.scorecard.totalPages).toBe(2)
    expect(sim.scorecard.caughtPages).toBe(1)
    expect(sim.scorecard.noiseBreakdown.duplicateIncident).toBe(1)
    expect(sim.scorecard.incidentResults[0]).toMatchObject({
      status: 'caught',
      duplicatePages: 1,
    })
  })

  it('classifies a page firing after an incident ended as stale-after-incident noise', () => {
    const incident: BurnRateIncident = {
      id: 'brief-outage',
      title: 'Brief outage',
      summary: 'Ends before a lagging alert fires.',
      shape: 'hard-outage',
      actionable: true,
      maxDelayMinutes: 15,
      startDay: 1,
      startHour: 1,
      durationHours: 1,
      durationMinutes: 10,
      addedErrorRate: { value: 0.1, assumption: 'Synthetic' },
      addedSlow300msRate: { value: 0, assumption: 'Synthetic' },
      addedSlow1000msRate: { value: 0, assumption: 'Synthetic' },
    }

    const buckets = Array.from({ length: 36 }, (_, idx) => {
      if (idx === 12 || idx === 13) return { requests: 1000, errors: 50 }
      if (idx === 14) return { requests: 1000, errors: 25 }
      return { requests: 1000, errors: 0 }
    })
    const period = syntheticPeriod(5, buckets, [incident])
    const laggingRule: BurnRateRule = {
      id: 'lag',
      name: 'Lagging 1h rule',
      enabled: true,
      longWindowMinutes: 60,
      shortWindowMinutes: null,
      burnRateThreshold: 10,
    }
    const sim = simulateBurnRateAlerts(
      period,
      { sli: 'availability', target: 0.999, windowDays: 30 },
      [laggingRule],
      [incident]
    )

    expect(sim.scorecard.caughtPages).toBe(0)
    expect(sim.scorecard.missedIncidentCount).toBe(1)
    expect(sim.scorecard.noiseBreakdown.staleAfterIncident).toBe(1)
  })

  it('handles a 100% target, zero traffic, empty period, and default incident normalization without NaN', () => {
    const zeroPeriod = syntheticPeriod(5, [{ requests: 0, errors: 0 }])
    const zeroSim = simulateBurnRateAlerts(
      zeroPeriod,
      { sli: 'availability', target: 0.999, windowDays: 30 },
      [FAST_RULE]
    )
    expect(zeroSim.scorecard.totalPages).toBe(0)
    expect(zeroSim.scorecard.totalBudgetSpentFraction).toBeNull()

    const emptyPeriod: TrafficPeriod = {
      scenarioId: 'empty',
      seed: 1,
      windowDays: 1,
      bucketMinutes: 5,
      buckets: [],
      incidents: [],
    }
    const emptySim = simulateBurnRateAlerts(
      emptyPeriod,
      { sli: 'availability', target: 0.999, windowDays: 30 },
      [FAST_RULE]
    )
    expect(emptySim.timeline).toEqual([])
    expect(emptySim.scorecard.totalPages).toBe(0)

    const strictPeriod = syntheticPeriod(5, [
      { requests: 100, errors: 0 },
      { requests: 100, errors: 1 },
    ])
    const strictSim = simulateBurnRateAlerts(
      strictPeriod,
      { sli: 'availability', target: 1, windowDays: 30 },
      [{ ...FAST_RULE, shortWindowMinutes: 120 }]
    )
    expect(strictSim.scorecard.totalPages).toBe(1)
    expect(strictSim.pages[0].resolvedAtMinute).toBeNull()
    expect(strictSim.scorecard.totalBudgetSpentFraction).toBeNull()

    const periodFromSpec = generatePeriod(CHECKOUT_FLAPPY_BLIP, 302, 5)
    const defaultIncSim = simulateBurnRateAlerts(periodFromSpec, CHECKOUT_FLAPPY_BLIP.slo, [
      FAST_RULE,
    ])
    expect(defaultIncSim.scorecard.actionableIncidentCount).toBe(1)
  })

  it('evaluates optional maxBudgetFractionBeforePage goal criteria', () => {
    const budgetGoalScenario: BurnRateScenario = {
      ...CHECKOUT_FAST_AND_SLOW,
      goal: {
        ...CHECKOUT_FAST_AND_SLOW.goal,
        maxBudgetFractionBeforePage: 0.08,
      },
    }
    const passSim = simulateScenario(budgetGoalScenario, [FAST_RULE, SLOW_RULE], 301)
    const passEval = evaluateGoal(budgetGoalScenario, [FAST_RULE, SLOW_RULE], passSim)
    expect(passEval.met).toBe(true)
    expect(passEval.criteria.find((c) => c.id === 'budget-before-page')?.passed).toBe(true)

    const tightScenario: BurnRateScenario = {
      ...CHECKOUT_FAST_AND_SLOW,
      goal: {
        ...CHECKOUT_FAST_AND_SLOW.goal,
        maxBudgetFractionBeforePage: 0.01,
      },
    }
    const failEval = evaluateGoal(tightScenario, [FAST_RULE, SLOW_RULE], passSim)
    expect(failEval.met).toBe(false)
    expect(failEval.criteria.find((c) => c.id === 'budget-before-page')?.passed).toBe(false)
  })
})

describe('simulator reducer and scenario catalog', () => {
  it('reduces all simulator actions deterministically without mutating state', () => {
    let state = startSimulator(CHECKOUT_FAST_AND_SLOW)
    expect(state.rules).toHaveLength(1)
    expect(state.currentDay).toBe(0)
    expect(state.goalMet).toBe(false)

    expect(
      reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, {
        type: 'updateRule',
        ruleId: 'missing',
        patch: { burnRateThreshold: 10 },
      })
    ).toBe(state)

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, {
      type: 'updateRule',
      ruleId: 'rule-1',
      patch: { longWindowMinutes: 15, shortWindowMinutes: 30, burnRateThreshold: Number.NaN },
    })
    expect(state.rules[0].shortWindowMinutes).toBeNull()
    expect(state.rules[0].burnRateThreshold).toBe(14.4)

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'resetRules' })
    expect(state.rules[0]).toEqual(CHECKOUT_FAST_AND_SLOW.initialRules[0])

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'addRule' })
    expect(state.rules).toHaveLength(2)
    expect(state.rules[1]).toMatchObject({
      id: 'rule-2',
      longWindowMinutes: 60,
      shortWindowMinutes: null,
      burnRateThreshold: 12,
    })

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, {
      type: 'updateRule',
      ruleId: 'rule-2',
      patch: { longWindowMinutes: 360, shortWindowMinutes: 30, burnRateThreshold: 6 },
    })

    for (let i = 0; i < MAX_RULES + 2; i += 1) {
      state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'addRule' })
    }
    expect(state.rules).toHaveLength(MAX_RULES)

    const removedNoop = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, {
      type: 'removeRule',
      ruleId: 'missing',
    })
    expect(removedNoop).toBe(state)

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, {
      type: 'removeRule',
      ruleId: state.rules[3].id,
    })
    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, {
      type: 'removeRule',
      ruleId: state.rules[2].id,
    })
    expect(state.rules).toHaveLength(2)

    expect(reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'tick' })).toBe(state)
    expect(
      reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'setPlaying', playing: false })
    ).toBe(state)

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'setPlaying', playing: true })
    expect(state.playing).toBe(true)
    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'tick' })
    expect(state.currentDay).toBe(1)

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'stepDay', delta: 4 })
    expect(state.currentDay).toBe(5)
    expect(state.playing).toBe(false)
    expect(reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'stepDay', delta: 0 })).toBe(
      state
    )

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'setDay', day: 99 })
    expect(state.currentDay).toBe(30)
    expect(reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'setDay', day: 30 })).toBe(state)

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'setPlaying', playing: true })
    expect(state.currentDay).toBe(0)
    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'setPlaying', playing: false })
    expect(state.playing).toBe(false)

    state = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'checkGoal' })
    expect(state.goalMet).toBe(true)
    expect(state.checksAttempted).toBe(1)
    expect(state.currentDay).toBe(30)

    const reseeded = reduceSimulator(CHECKOUT_FAST_AND_SLOW, state, { type: 'reseed', seed: 777 })
    expect(reseeded.seed).toBe(777)
    expect(reseeded.goalMet).toBe(false)
    expect(reseeded.currentDay).toBe(0)
  })

  it('finds scenarios by id and labels every assumption across all scenarios', () => {
    expect(findBurnRateScenario('checkout-fast-and-slow')).toBe(CHECKOUT_FAST_AND_SLOW)
    expect(findBurnRateScenario('unknown')).toBeUndefined()
    expect(BURN_RATE_SCENARIOS).toHaveLength(4)

    for (const scenario of BURN_RATE_SCENARIOS) {
      const sourced = [
        scenario.baseRequestsPerHour,
        scenario.baseline.errorRate,
        scenario.baseline.slow300msRate,
        scenario.baseline.slow1000msRate,
        ...scenario.incidents.flatMap((inc) => [
          inc.addedErrorRate,
          inc.addedSlow300msRate,
          inc.addedSlow1000msRate,
        ]),
      ]
      for (const item of sourced) {
        const label = 'source' in item ? item.source : item.assumption
        expect(label.trim().length, scenario.id).toBeGreaterThan(0)
      }
      expect(scenario.bucketMinutes).toBeGreaterThan(0)
      expect(scenario.initialRules.length).toBeGreaterThan(0)
    }
  })
})

describe('week 13 Inkwell Publish alert tuning progression (seed 1301)', () => {
  const SINGLE_WINDOW_SLOW: BurnRateRule = {
    id: 'single-slow',
    name: 'Single-window slow burn (6 hr @ 6×)',
    enabled: true,
    longWindowMinutes: 360,
    shortWindowMinutes: null,
    burnRateThreshold: 6,
  }

  it('registers the Publish scenario set with three steps and labeled assumptions', () => {
    expect(findBurnRateScenarioSet('publish-alert-tuning')).toBe(PUBLISH_ALERT_TUNING)
    expect(findBurnRateScenarioSet('unknown')).toBeUndefined()
    expect(BURN_RATE_SCENARIO_SETS).toHaveLength(1)
    expect(PUBLISH_ALERT_TUNING.steps.map((step) => step.id)).toEqual([
      'publish-single-threshold',
      'publish-single-window',
      'publish-multi-window',
    ])

    for (const step of PUBLISH_ALERT_TUNING.steps) {
      const { scenario } = step
      expect(scenario.product).toBe('Inkwell Publish')
      expect(scenario.slo).toEqual({ sli: 'availability', target: 0.998, windowDays: 30 })
      const sourced = [
        scenario.baseRequestsPerHour,
        scenario.baseline.errorRate,
        scenario.baseline.slow300msRate,
        scenario.baseline.slow1000msRate,
        ...scenario.incidents.flatMap((inc) => [
          inc.addedErrorRate,
          inc.addedSlow300msRate,
          inc.addedSlow1000msRate,
        ]),
      ]
      for (const item of sourced) {
        const label = 'source' in item ? item.source : item.assumption
        expect(label.trim().length, scenario.id).toBeGreaterThan(0)
      }
    }
  })

  it('step 1: naive 5-minute threshold is noisy on the blip and blind to the slow burn', () => {
    const initial = simulateScenario(
      PUBLISH_SINGLE_THRESHOLD,
      PUBLISH_SINGLE_THRESHOLD.initialRules,
      1301
    )
    const initialGoal = evaluateGoal(
      PUBLISH_SINGLE_THRESHOLD,
      PUBLISH_SINGLE_THRESHOLD.initialRules,
      initial
    )

    expect(initial.scorecard.noiseBreakdown.nonActionableBlip).toBe(3)
    expect(initial.scorecard.noisePages).toBe(3)
    expect(initial.scorecard.totalPages).toBe(4)
    expect(initial.scorecard.incidentResults[0]).toMatchObject({
      status: 'caught',
      incidentId: 'origin-healthcheck-outage',
      withinDelayTarget: true,
    })
    expect(initial.scorecard.incidentResults[1]).toMatchObject({
      status: 'missed',
      incidentId: 'long-thread-slow-burn',
    })
    expect(initialGoal.met).toBe(false)

    // Widening to a 1-hour single window silences the blip and passes step 1 (still missing the slow burn).
    const widened = simulateScenario(
      PUBLISH_SINGLE_THRESHOLD,
      PUBLISH_SINGLE_WINDOW.initialRules,
      1301
    )
    expect(widened.scorecard.noisePages).toBe(0)
    expect(widened.scorecard.totalPages).toBe(1)
    expect(widened.scorecard.missedIncidentCount).toBe(1)
    expect(
      evaluateGoal(PUBLISH_SINGLE_THRESHOLD, PUBLISH_SINGLE_WINDOW.initialRules, widened).met
    ).toBe(true)
  })

  it('step 2: single-window burn-rate rules are slow to reset or late on the outage', () => {
    const singleFast = simulateScenario(
      PUBLISH_SINGLE_WINDOW,
      PUBLISH_SINGLE_WINDOW.initialRules,
      1301
    )
    const singleFastGoal = evaluateGoal(
      PUBLISH_SINGLE_WINDOW,
      PUBLISH_SINGLE_WINDOW.initialRules,
      singleFast
    )
    expect(singleFast.scorecard.noisePages).toBe(0)
    expect(singleFast.scorecard.incidentResults[0]).toMatchObject({
      status: 'caught',
      incidentId: 'origin-healthcheck-outage',
      delayMinutes: 5,
    })
    expect(singleFast.scorecard.maxResetLagMinutes).toBeGreaterThanOrEqual(55)
    expect(singleFastGoal.met).toBe(false)
    expect(singleFastGoal.criteria.find((c) => c.id === 'max-reset-lag')?.passed).toBe(false)

    // Swapping to a single-window 6-hour rule catches the slow burn, but is late on the outage and takes hours to reset.
    const singleSlow = simulateScenario(PUBLISH_SINGLE_WINDOW, [SINGLE_WINDOW_SLOW], 1301)
    const singleSlowGoal = evaluateGoal(PUBLISH_SINGLE_WINDOW, [SINGLE_WINDOW_SLOW], singleSlow)
    expect(singleSlow.scorecard.incidentResults[0]).toMatchObject({
      status: 'caught',
      incidentId: 'origin-healthcheck-outage',
      withinDelayTarget: false,
    })
    expect(singleSlow.scorecard.maxResetLagMinutes).toBeGreaterThanOrEqual(300)
    expect(singleSlowGoal.met).toBe(false)

    // Adding a 5-minute short confirmation window fixes the reset lag and meets step 2.
    const multiFast = simulateScenario(
      PUBLISH_SINGLE_WINDOW,
      PUBLISH_MULTI_WINDOW.initialRules,
      1301
    )
    expect(multiFast.scorecard.maxResetLagMinutes).toBeLessThanOrEqual(10)
    expect(
      evaluateGoal(PUBLISH_SINGLE_WINDOW, PUBLISH_MULTI_WINDOW.initialRules, multiFast).met
    ).toBe(true)
  })

  it('step 3: multi-window pair catches both real incidents on time with 0 noise and prompt reset', () => {
    const fastOnly = simulateScenario(PUBLISH_MULTI_WINDOW, PUBLISH_MULTI_WINDOW.initialRules, 1301)
    const fastOnlyGoal = evaluateGoal(
      PUBLISH_MULTI_WINDOW,
      PUBLISH_MULTI_WINDOW.initialRules,
      fastOnly
    )
    expect(fastOnly.scorecard.missedIncidentCount).toBe(1)
    expect(fastOnlyGoal.met).toBe(false)
    expect(fastOnlyGoal.criteria.find((c) => c.id === 'max-reset-lag')?.passed).toBe(false)

    // Pairing fast multi-window with a single-window slow rule fails the reset lag target.
    const mixedReset = simulateScenario(PUBLISH_MULTI_WINDOW, [FAST_RULE, SINGLE_WINDOW_SLOW], 1301)
    const mixedGoal = evaluateGoal(
      PUBLISH_MULTI_WINDOW,
      [FAST_RULE, SINGLE_WINDOW_SLOW],
      mixedReset
    )
    expect(mixedReset.scorecard.caughtIncidentCount).toBe(2)
    expect(mixedReset.scorecard.maxResetLagMinutes).toBeGreaterThan(35)
    expect(mixedGoal.met).toBe(false)

    // Pairing 1h/5m @ 14.4× with 6h/30m @ 6× reaches the goal across seeds.
    for (const seed of [1301, 1302, 1303, 1304, 1305]) {
      const solved = simulateScenario(PUBLISH_MULTI_WINDOW, [FAST_RULE, SLOW_RULE], seed)
      const solvedGoal = evaluateGoal(PUBLISH_MULTI_WINDOW, [FAST_RULE, SLOW_RULE], solved)
      expect(solved.scorecard.caughtIncidentCount, `seed ${seed}`).toBe(2)
      expect(solved.scorecard.missedIncidentCount, `seed ${seed}`).toBe(0)
      expect(solved.scorecard.lateIncidentCount, `seed ${seed}`).toBe(0)
      expect(solved.scorecard.noisePages, `seed ${seed}`).toBe(0)
      expect(solved.scorecard.totalPages, `seed ${seed}`).toBe(2)
      expect(solved.scorecard.maxResetLagMinutes, `seed ${seed}`).toBeLessThanOrEqual(35)
      expect(solvedGoal.met, `seed ${seed}`).toBe(true)
    }
  })

  it('reduces progression state deterministically without mutating', () => {
    let state = startProgression(PUBLISH_ALERT_TUNING)
    expect(state).toEqual({
      setId: 'publish-alert-tuning',
      currentIndex: 0,
      completedStepIds: [],
    })

    expect(reduceProgression(PUBLISH_ALERT_TUNING, state, { type: 'selectStep', index: 0 })).toBe(
      state
    )
    expect(
      reduceProgression(PUBLISH_ALERT_TUNING, state, { type: 'markStepComplete', stepId: 'nope' })
    ).toBe(state)

    state = reduceProgression(PUBLISH_ALERT_TUNING, state, {
      type: 'markStepComplete',
      stepId: 'publish-single-threshold',
    })
    expect(state.completedStepIds).toEqual(['publish-single-threshold'])
    expect(
      reduceProgression(PUBLISH_ALERT_TUNING, state, {
        type: 'markStepComplete',
        stepId: 'publish-single-threshold',
      })
    ).toBe(state)

    state = reduceProgression(PUBLISH_ALERT_TUNING, state, { type: 'selectStep', index: 99 })
    expect(state.currentIndex).toBe(2)
    state = reduceProgression(PUBLISH_ALERT_TUNING, state, { type: 'selectStep', index: -3 })
    expect(state.currentIndex).toBe(0)
  })
})
