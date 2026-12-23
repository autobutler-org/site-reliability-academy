import { describe, expect, it } from 'vitest'

import {
  allowedBadFraction,
  budgetNextStep,
  checkGoal,
  evaluateSlo,
  generateMonth,
  generatePeriod,
  HOURS_PER_DAY,
  incidentDurationMinutes,
  incidentStartMinute,
  isIncidentActiveAtMinute,
  MINUTES_PER_DAY,
  reduceWorkbench,
  SLI_CATALOG,
  SLI_IDS,
  sliCounts,
  startWorkbench,
  summarizeSpend,
  tightestMetTarget,
  type MonthTraffic,
  type SloScenario,
  type TrafficBucket,
} from '.'
import {
  CHECKOUT_BUDGET_RUNOUT,
  CHECKOUT_SLOW_DEGRADATION,
  CHECKOUT_TIGHTEST_TARGET,
  findSloScenario,
  NOTEBOOKS_QUARTER_BUDGET,
  PUBLISH_PAGES_TARGET,
  SLO_SCENARIOS,
} from './scenarios'

function customMonth(
  windowDays: number,
  dailySpec: readonly {
    readonly day: number
    readonly requests: number
    readonly errors?: number
    readonly slow300?: number
    readonly slow1000?: number
  }[]
): MonthTraffic {
  const byDay = new Map(dailySpec.map((item) => [item.day, item]))
  const buckets: readonly TrafficBucket[] = Array.from(
    { length: windowDays * HOURS_PER_DAY },
    (_, index) => {
      const day = Math.floor(index / HOURS_PER_DAY) + 1
      const hour = index % HOURS_PER_DAY
      const spec = hour === 0 ? byDay.get(day) : undefined
      return {
        index,
        day,
        hour,
        requests: spec?.requests ?? 0,
        errors: spec?.errors ?? 0,
        slowOver300ms: spec?.slow300 ?? 0,
        slowOver1000ms: spec?.slow1000 ?? 0,
        incidents: [],
      }
    }
  )
  return {
    scenarioId: 'synthetic',
    seed: 1,
    windowDays,
    buckets,
    incidents: [],
  }
}

describe('month generation and golden snapshot', () => {
  it('produces the exact same month and evaluation for the same seed, SLI, and target', () => {
    const a = evaluateSlo(generateMonth(CHECKOUT_BUDGET_RUNOUT, 101), 'availability', 0.999)
    const b = evaluateSlo(generateMonth(CHECKOUT_BUDGET_RUNOUT, 101), 'availability', 0.999)
    expect(a).toEqual(b)
  })

  it('changes traffic with the seed', () => {
    const a = generateMonth(CHECKOUT_BUDGET_RUNOUT, 101)
    const b = generateMonth(CHECKOUT_BUDGET_RUNOUT, 202)
    expect(a.buckets.map((bucket) => bucket.requests)).not.toEqual(
      b.buckets.map((bucket) => bucket.requests)
    )
  })

  it('matches the golden month snapshot for seed 101', () => {
    const month = generateMonth(CHECKOUT_BUDGET_RUNOUT, 101)
    const availability = evaluateSlo(month, 'availability', 0.999)
    const latency300 = evaluateSlo(month, 'latency-300ms', 0.999)
    const latency1000 = evaluateSlo(month, 'latency-1000ms', 0.999)

    const summaryOf = (evaluation: ReturnType<typeof evaluateSlo>) => ({
      sli: evaluation.sli,
      target: evaluation.target,
      totalValid: evaluation.totalValid,
      totalGood: evaluation.totalGood,
      totalBad: evaluation.totalBad,
      attained: Number(evaluation.attained.toFixed(6)),
      totalBudgetEvents: Number(evaluation.totalBudgetEvents.toFixed(4)),
      spentEvents: evaluation.spentEvents,
      remainingEvents: Number(evaluation.remainingEvents.toFixed(4)),
      totalBudgetMinutes: Number(evaluation.totalBudgetMinutes.toFixed(4)),
      spentMinutes: Number(evaluation.spentMinutes.toFixed(4)),
      remainingMinutes: Number(evaluation.remainingMinutes.toFixed(4)),
      outcome: evaluation.outcome,
      days: evaluation.days.map((day) => ({
        day: day.day,
        valid: day.valid,
        bad: day.bad,
        remainingEvents: Number(day.remainingEvents.toFixed(2)),
        remainingFraction:
          day.remainingFraction === null ? null : Number(day.remainingFraction.toFixed(4)),
        incidents: day.incidents,
      })),
    })

    expect({
      seed: month.seed,
      bucketCount: month.buckets.length,
      availability: summaryOf(availability),
      latency300: summaryOf(latency300),
      latency1000: summaryOf(latency1000),
    }).toMatchSnapshot()
  })

  it('handles a scenario with zero base requests per hour', () => {
    const quietScenario: SloScenario = {
      ...CHECKOUT_BUDGET_RUNOUT,
      baseRequestsPerHour: { value: 0, assumption: 'No traffic' },
      incidents: [],
    }
    const month = generateMonth(quietScenario, 1)
    expect(month.buckets.every((bucket) => bucket.requests === 0)).toBe(true)
    const evaluation = evaluateSlo(month, 'availability', 0.999)
    expect(evaluation.attained).toBe(1)
    expect(evaluation.outcome).toEqual({ status: 'within-budget', met: true })
  })

  it('generates deterministic sub-hourly periods and honors duty-cycled flappy blips', () => {
    const blipScenario: SloScenario = {
      ...CHECKOUT_BUDGET_RUNOUT,
      id: 'sub-hourly-blip',
      windowDays: 2,
      incidents: [
        {
          id: 'flappy',
          title: 'Flappy blip',
          summary: 'Intermittent 5-minute bursts',
          shape: 'flappy-blip',
          startDay: 1,
          startHour: 2,
          startMinute: 10,
          durationHours: 1,
          durationMinutes: 45,
          dutyCycle: { onMinutes: 5, offMinutes: 15 },
          addedErrorRate: { value: 0.2, assumption: 'Burst error rate' },
          addedSlow300msRate: { value: 0, assumption: 'None' },
          addedSlow1000msRate: { value: 0, assumption: 'None' },
        },
      ],
    }

    const period = generatePeriod(blipScenario, 7, 5)
    expect(period.buckets).toHaveLength(2 * 24 * 12)
    expect(period.bucketMinutes).toBe(5)
    expect(incidentStartMinute(blipScenario.incidents[0])).toBe(130)
    expect(incidentDurationMinutes(blipScenario.incidents[0])).toBe(45)
    expect(isIncidentActiveAtMinute(blipScenario.incidents[0], 130)).toBe(true)
    expect(isIncidentActiveAtMinute(blipScenario.incidents[0], 135)).toBe(false)
    expect(isIncidentActiveAtMinute(blipScenario.incidents[0], 150)).toBe(true)
    expect(isIncidentActiveAtMinute(blipScenario.incidents[0], 175)).toBe(false)
    expect(
      isIncidentActiveAtMinute(
        { ...blipScenario.incidents[0], dutyCycle: { onMinutes: 0, offMinutes: 0 } },
        130
      )
    ).toBe(false)

    const activeBuckets = period.buckets.filter((b) => b.incidents.includes('flappy'))
    expect(activeBuckets.map((b) => b.startMinute)).toEqual([130, 150, 170])
  })
})

describe('error budget arithmetic at the edges', () => {
  it('computes clean allowedBadFraction without floating-point drift', () => {
    expect(allowedBadFraction(1)).toBe(0)
    expect(allowedBadFraction(0.999)).toBe(0.001)
    expect(allowedBadFraction(0.9995)).toBe(0.0005)
    expect(allowedBadFraction(0.99)).toBe(0.01)
    expect(allowedBadFraction(1.2)).toBe(0)
    expect(allowedBadFraction(-0.5)).toBe(1)
  })

  it('handles a 100% target with zero bad events as met with zero budget', () => {
    const month = customMonth(30, [
      { day: 1, requests: 1000 },
      { day: 15, requests: 1000 },
      { day: 30, requests: 1000 },
    ])
    const evaluation = evaluateSlo(month, 'availability', 1)

    expect(evaluation.totalValid).toBe(3000)
    expect(evaluation.totalBad).toBe(0)
    expect(evaluation.attained).toBe(1)
    expect(evaluation.totalBudgetEvents).toBe(0)
    expect(evaluation.totalBudgetMinutes).toBe(0)
    expect(evaluation.spentEvents).toBe(0)
    expect(evaluation.remainingEvents).toBe(0)
    expect(evaluation.spentMinutes).toBe(0)
    expect(evaluation.remainingMinutes).toBe(0)
    expect(evaluation.spentFraction).toBeNull()
    expect(evaluation.remainingFraction).toBeNull()
    expect(evaluation.outcome).toEqual({ status: 'within-budget', met: true })
  })

  it('breaches a 100% target on the day of the very first bad event', () => {
    const month = customMonth(30, [
      { day: 1, requests: 1000 },
      { day: 4, requests: 1000, errors: 1 },
      { day: 10, requests: 1000 },
    ])
    const evaluation = evaluateSlo(month, 'availability', 1)

    expect(evaluation.totalBudgetEvents).toBe(0)
    expect(evaluation.spentEvents).toBe(1)
    expect(evaluation.remainingEvents).toBe(-1)
    expect(evaluation.spentMinutes).toBeCloseTo((1 / 3000) * 30 * MINUTES_PER_DAY, 6)
    expect(evaluation.remainingMinutes).toBeCloseTo(-evaluation.spentMinutes, 6)
    expect(evaluation.spentFraction).toBeNull()
    expect(evaluation.remainingFraction).toBeNull()
    expect(evaluation.outcome).toEqual({
      status: 'breached',
      met: false,
      exhaustedDay: 4,
      breachedDay: 4,
    })
  })

  it('keeps 100% of the budget remaining in a month with no bad events', () => {
    const month = customMonth(30, [
      { day: 1, requests: 5000 },
      { day: 30, requests: 5000 },
    ])
    const evaluation = evaluateSlo(month, 'availability', 0.999)

    expect(evaluation.totalBudgetEvents).toBe(10)
    expect(evaluation.totalBudgetMinutes).toBeCloseTo(43.2, 6)
    expect(evaluation.spentEvents).toBe(0)
    expect(evaluation.remainingEvents).toBe(10)
    expect(evaluation.spentMinutes).toBe(0)
    expect(evaluation.remainingMinutes).toBeCloseTo(43.2, 6)
    expect(evaluation.spentFraction).toBe(0)
    expect(evaluation.remainingFraction).toBe(1)
    expect(evaluation.outcome).toEqual({ status: 'within-budget', met: true })
  })

  it('recognizes budget exhausted exactly as met with zero remaining on the exact day', () => {
    const month = customMonth(30, [
      { day: 1, requests: 500 },
      { day: 12, requests: 500, errors: 1 },
    ])
    const evaluation = evaluateSlo(month, 'availability', 0.999)

    expect(evaluation.totalValid).toBe(1000)
    expect(evaluation.totalBudgetEvents).toBe(1)
    expect(evaluation.spentEvents).toBe(1)
    expect(evaluation.remainingEvents).toBe(0)
    expect(evaluation.spentFraction).toBe(1)
    expect(evaluation.remainingFraction).toBe(0)
    expect(evaluation.remainingMinutes).toBe(0)
    expect(evaluation.attained).toBe(0.999)
    expect(evaluation.outcome).toEqual({ status: 'exact', met: true, exhaustedDay: 12 })
  })

  it('distinguishes exhaustion day from a later breach day when budget hits zero then goes negative', () => {
    const month = customMonth(30, [
      { day: 1, requests: 400, errors: 4 },
      { day: 10, requests: 300, errors: 6 },
      { day: 20, requests: 300, errors: 1 },
    ])
    const evaluation = evaluateSlo(month, 'availability', 0.99)

    expect(evaluation.totalBudgetEvents).toBe(10)
    expect(evaluation.spentEvents).toBe(11)
    expect(evaluation.remainingEvents).toBe(-1)
    expect(evaluation.outcome).toEqual({
      status: 'breached',
      met: false,
      exhaustedDay: 10,
      breachedDay: 20,
    })
  })

  it('evaluates latency SLIs over successful requests only', () => {
    const bucket: TrafficBucket = {
      index: 0,
      day: 1,
      hour: 0,
      requests: 100,
      errors: 20,
      slowOver300ms: 10,
      slowOver1000ms: 3,
      incidents: [],
    }
    expect(sliCounts(bucket, 'availability')).toEqual({ valid: 100, good: 80, bad: 20 })
    expect(sliCounts(bucket, 'latency-300ms')).toEqual({ valid: 80, good: 70, bad: 10 })
    expect(sliCounts(bucket, 'latency-1000ms')).toEqual({ valid: 80, good: 77, bad: 3 })
  })
})

describe('incident shapes and SLI separation on Inkwell Checkout', () => {
  it('shows the short hard outage hitting availability while the long slow degradation hits 300 ms latency', () => {
    const month = generateMonth(CHECKOUT_BUDGET_RUNOUT, CHECKOUT_BUDGET_RUNOUT.seed)
    const avail = evaluateSlo(month, 'availability', 0.999)
    const slow300 = evaluateSlo(month, 'latency-300ms', 0.999)
    const slow1000 = evaluateSlo(month, 'latency-1000ms', 0.999)

    expect(avail.days[7].bad).toBeGreaterThan(1000)
    expect(avail.days[7].remainingEvents).toBeGreaterThan(0)
    expect(avail.outcome).toEqual({
      status: 'breached',
      met: false,
      exhaustedDay: 25,
      breachedDay: 25,
    })

    const slowDaysAvailBad = avail.days[17].bad + avail.days[18].bad + avail.days[19].bad
    const slowDaysLatencyBad = slow300.days[17].bad + slow300.days[18].bad + slow300.days[19].bad
    expect(slowDaysLatencyBad).toBeGreaterThan(slowDaysAvailBad * 20)
    expect(slow300.outcome).toEqual({
      status: 'breached',
      met: false,
      exhaustedDay: 19,
      breachedDay: 19,
    })

    expect(slow1000.outcome).toEqual({ status: 'within-budget', met: true })
    expect(tightestMetTarget(month, 'availability', CHECKOUT_BUDGET_RUNOUT.targets)).toBe(0.998)
    expect(tightestMetTarget(month, 'latency-300ms', CHECKOUT_BUDGET_RUNOUT.targets)).toBe(0.995)
    expect(tightestMetTarget(month, 'latency-1000ms', CHECKOUT_BUDGET_RUNOUT.targets)).toBe(0.999)
  })
})

describe('goal checking and workbench reducer', () => {
  it('checks exhaustionDay goals with directional feedback and handles surviving budgets', () => {
    const month = generateMonth(CHECKOUT_BUDGET_RUNOUT, 101)
    expect(
      checkGoal(CHECKOUT_BUDGET_RUNOUT, month, { kind: 'tightestTarget', target: 0.999 })
    ).toEqual({ correct: false, feedback: 'Pick the day the error budget ran out.' })
    expect(
      checkGoal(CHECKOUT_BUDGET_RUNOUT, month, { kind: 'exhaustionDay', day: null }).correct
    ).toBe(false)
    const early = checkGoal(CHECKOUT_BUDGET_RUNOUT, month, { kind: 'exhaustionDay', day: 10 })
    expect(early.correct).toBe(false)
    expect(early.feedback).toMatch(/still left/)

    const late = checkGoal(CHECKOUT_BUDGET_RUNOUT, month, { kind: 'exhaustionDay', day: 29 })
    expect(late.correct).toBe(false)
    expect(late.feedback).toMatch(/already spent/)

    const right = checkGoal(CHECKOUT_BUDGET_RUNOUT, month, { kind: 'exhaustionDay', day: 25 })
    expect(right.correct).toBe(true)

    const survivingScenario: SloScenario = {
      ...CHECKOUT_BUDGET_RUNOUT,
      goal: {
        kind: 'exhaustionDay',
        prompt: 'Check 99%',
        sli: 'availability',
        target: 0.99,
      },
    }
    expect(checkGoal(survivingScenario, month, { kind: 'exhaustionDay', day: 5 }).correct).toBe(
      false
    )
    expect(checkGoal(survivingScenario, month, { kind: 'exhaustionDay', day: null }).correct).toBe(
      true
    )
  })

  it('checks tightestTarget goals with too-tight and too-loose feedback', () => {
    const month = generateMonth(CHECKOUT_TIGHTEST_TARGET, 101)
    expect(checkGoal(CHECKOUT_TIGHTEST_TARGET, month, { kind: 'exhaustionDay', day: 25 })).toEqual({
      correct: false,
      feedback: 'Pick a target from the ladder.',
    })

    const tooTight = checkGoal(CHECKOUT_TIGHTEST_TARGET, month, {
      kind: 'tightestTarget',
      target: 0.999,
    })
    expect(tooTight.correct).toBe(false)
    expect(tooTight.feedback).toMatch(/ran out on day 25/)

    const tooLoose = checkGoal(CHECKOUT_TIGHTEST_TARGET, month, {
      kind: 'tightestTarget',
      target: 0.995,
    })
    expect(tooLoose.correct).toBe(false)
    expect(tooLoose.feedback).toMatch(/tighter target/)

    const right = checkGoal(CHECKOUT_TIGHTEST_TARGET, month, {
      kind: 'tightestTarget',
      target: 0.998,
    })
    expect(right.correct).toBe(true)
  })

  it('reduces all workbench actions deterministically without mutating state', () => {
    let state = startWorkbench(CHECKOUT_SLOW_DEGRADATION)
    expect(state.sli).toBe('availability')
    expect(state.target).toBe(0.995)
    expect(state.currentDay).toBe(0)

    expect(
      reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'selectSli', sli: 'availability' })
    ).toBe(state)
    state = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, {
      type: 'selectSli',
      sli: 'latency-300ms',
    })
    expect(state.sli).toBe('latency-300ms')

    expect(
      reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'selectTarget', target: 0.5 })
    ).toBe(state)
    state = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, {
      type: 'selectTarget',
      target: 0.999,
    })
    expect(state.target).toBe(0.999)

    expect(reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'tick' })).toBe(state)
    expect(
      reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'setPlaying', playing: false })
    ).toBe(state)
    state = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'setPlaying', playing: true })
    expect(state.playing).toBe(true)
    state = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'tick' })
    expect(state.currentDay).toBe(1)

    state = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'stepDay', delta: 5 })
    expect(state.currentDay).toBe(6)
    expect(state.playing).toBe(false)
    expect(reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'stepDay', delta: 0 })).toBe(
      state
    )

    state = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'setDay', day: 99 })
    expect(state.currentDay).toBe(30)
    expect(reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'setDay', day: 30 })).toBe(
      state
    )

    state = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, { type: 'setPlaying', playing: true })
    expect(state.currentDay).toBe(0)
    expect(state.playing).toBe(true)
    state = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, {
      type: 'setPlaying',
      playing: false,
    })
    expect(state.playing).toBe(false)

    state = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, {
      type: 'checkGoal',
      answer: { kind: 'exhaustionDay', day: 19 },
    })
    expect(state.goalMet).toBe(true)
    expect(state.checksAttempted).toBe(1)

    const reseeded = reduceWorkbench(CHECKOUT_SLOW_DEGRADATION, state, {
      type: 'reseed',
      seed: 404,
    })
    expect(reseeded.seed).toBe(404)
    expect(reseeded.currentDay).toBe(0)
    expect(reseeded.goalMet).toBe(false)
    expect(reseeded.disabledEventIds).toEqual([])
  })
})

describe('Inkwell Notebooks quarter scenario (module 4)', () => {
  it('generates a deterministic 90-day golden quarter on seed 401 with overspending and within-budget paths', () => {
    const fullQuarter = generateMonth(NOTEBOOKS_QUARTER_BUDGET, 401)
    expect(fullQuarter.windowDays).toBe(90)
    expect(fullQuarter.buckets).toHaveLength(90 * HOURS_PER_DAY)
    expect(generateMonth(NOTEBOOKS_QUARTER_BUDGET, 401)).toEqual(fullQuarter)

    const overspent = evaluateSlo(fullQuarter, 'availability', 0.999)
    expect(budgetNextStep(overspent, 0, 'quarter').posture).toBe('ready')
    expect(budgetNextStep(overspent, 15, 'quarter').posture).toBe('healthy')
    expect(budgetNextStep(overspent, 38, 'quarter').posture).toBe('caution')
    expect(budgetNextStep(overspent, 64, 'quarter').posture).toBe('exhausted')
    expect(overspent.days[14].remainingEvents).toBeGreaterThan(0)
    expect(overspent.days[37].remainingEvents).toBeGreaterThan(0)
    expect(overspent.outcome).toEqual({
      status: 'breached',
      met: false,
      exhaustedDay: 64,
      breachedDay: 64,
    })

    const fullSpend = summarizeSpend(fullQuarter, overspent, 90)
    expect(fullSpend.plannedEvents).toBeGreaterThan(2000)
    expect(fullSpend.incidentEvents).toBeGreaterThan(2000)
    expect(fullSpend.backgroundEvents).toBeGreaterThan(100)
    expect(fullSpend.plannedEvents + fullSpend.incidentEvents + fullSpend.backgroundEvents).toBe(
      overspent.spentEvents
    )

    const withinByTarget = evaluateSlo(fullQuarter, 'availability', 0.998)
    expect(withinByTarget.outcome).toEqual({ status: 'within-budget', met: true })
    expect(withinByTarget.remainingEvents).toBeGreaterThan(0)
    expect(budgetNextStep(withinByTarget, 90, 'quarter').posture).toBe('caution')
    expect(tightestMetTarget(fullQuarter, 'availability', NOTEBOOKS_QUARTER_BUDGET.targets)).toBe(
      0.998
    )

    const deferredMigration = generateMonth(NOTEBOOKS_QUARTER_BUDGET, 401, [
      'planned-search-migration',
    ])
    expect(deferredMigration.incidents.map((inc) => inc.id)).toEqual([
      'planned-comments-launch',
      'accidental-config-outage',
    ])
    const withinByDeferral = evaluateSlo(deferredMigration, 'availability', 0.999)
    expect(withinByDeferral.outcome).toEqual({ status: 'within-budget', met: true })
    expect(withinByDeferral.remainingEvents).toBeGreaterThan(0)
    const deferredSpend = summarizeSpend(deferredMigration, withinByDeferral, 90)
    expect(deferredSpend.plannedEvents).toBeLessThan(fullSpend.plannedEvents)
    expect(deferredSpend.incidentEvents).toBe(fullSpend.incidentEvents)
    expect(deferredSpend.backgroundEvents).toBeGreaterThanOrEqual(fullSpend.backgroundEvents)
    expect(
      deferredSpend.plannedEvents + deferredSpend.incidentEvents + deferredSpend.backgroundEvents
    ).toBe(withinByDeferral.spentEvents)

    const tooTight = evaluateSlo(fullQuarter, 'availability', 0.9995)
    expect(tooTight.outcome).toEqual({
      status: 'breached',
      met: false,
      exhaustedDay: 38,
      breachedDay: 38,
    })

    const impossible = evaluateSlo(fullQuarter, 'availability', 1)
    expect(budgetNextStep(impossible, 0, 'quarter').posture).toBe('zero-budget')
    expect(budgetNextStep(impossible, 90, 'quarter').posture).toBe('zero-budget')

    expect({
      seed: fullQuarter.seed,
      totalValid: overspent.totalValid,
      overspent999: {
        totalBudgetEvents: Number(overspent.totalBudgetEvents.toFixed(2)),
        spentEvents: overspent.spentEvents,
        remainingEvents: Number(overspent.remainingEvents.toFixed(2)),
        outcome: overspent.outcome,
        keyDays: [15, 38, 64, 90].map((day) => ({
          day,
          remainingFraction: Number((overspent.days[day - 1].remainingFraction ?? 0).toFixed(4)),
        })),
        spend: {
          plannedEvents: fullSpend.plannedEvents,
          incidentEvents: fullSpend.incidentEvents,
          backgroundEvents: fullSpend.backgroundEvents,
        },
      },
      withinBudget998: {
        totalBudgetEvents: Number(withinByTarget.totalBudgetEvents.toFixed(2)),
        spentEvents: withinByTarget.spentEvents,
        remainingEvents: Number(withinByTarget.remainingEvents.toFixed(2)),
        outcome: withinByTarget.outcome,
      },
      withinBudgetDeferredMigration999: {
        spentEvents: withinByDeferral.spentEvents,
        remainingEvents: Number(withinByDeferral.remainingEvents.toFixed(2)),
        outcome: withinByDeferral.outcome,
      },
    }).toEqual({
      seed: 401,
      totalValid: 4514448,
      overspent999: {
        totalBudgetEvents: 4514.45,
        spentEvents: 5591,
        remainingEvents: -1076.55,
        outcome: {
          status: 'breached',
          met: false,
          exhaustedDay: 64,
          breachedDay: 64,
        },
        keyDays: [
          { day: 15, remainingFraction: 0.8035 },
          { day: 38, remainingFraction: 0.3946 },
          { day: 64, remainingFraction: -0.2227 },
          { day: 90, remainingFraction: -0.2385 },
        ],
        spend: {
          plannedEvents: 2636,
          incidentEvents: 2731,
          backgroundEvents: 224,
        },
      },
      withinBudget998: {
        totalBudgetEvents: 9028.9,
        spentEvents: 5591,
        remainingEvents: 3437.9,
        outcome: { status: 'within-budget', met: true },
      },
      withinBudgetDeferredMigration999: {
        spentEvents: 3810,
        remainingEvents: 704.45,
        outcome: { status: 'within-budget', met: true },
      },
    })

    const zeroTraffic = customMonth(30, [])
    const zeroEval = evaluateSlo(zeroTraffic, 'availability', 0.999)
    expect(summarizeSpend(zeroTraffic, zeroEval, 30)).toEqual({
      plannedEvents: 0,
      incidentEvents: 0,
      backgroundEvents: 0,
      plannedMinutes: 0,
      incidentMinutes: 0,
      backgroundMinutes: 0,
    })
  })

  it('toggles only optional planned spends in the workbench reducer and checks quarter goals', () => {
    let state = startWorkbench(NOTEBOOKS_QUARTER_BUDGET)
    expect(state.disabledEventIds).toEqual([])
    expect(reduceWorkbench(NOTEBOOKS_QUARTER_BUDGET, state, { type: 'restoreEvents' })).toBe(state)
    expect(
      reduceWorkbench(NOTEBOOKS_QUARTER_BUDGET, state, {
        type: 'toggleEvent',
        eventId: 'accidental-config-outage',
      })
    ).toBe(state)
    expect(
      reduceWorkbench(NOTEBOOKS_QUARTER_BUDGET, state, {
        type: 'toggleEvent',
        eventId: 'unknown-event',
      })
    ).toBe(state)

    state = reduceWorkbench(NOTEBOOKS_QUARTER_BUDGET, state, {
      type: 'toggleEvent',
      eventId: 'planned-search-migration',
    })
    expect(state.disabledEventIds).toEqual(['planned-search-migration'])

    state = reduceWorkbench(NOTEBOOKS_QUARTER_BUDGET, state, {
      type: 'toggleEvent',
      eventId: 'planned-search-migration',
    })
    expect(state.disabledEventIds).toEqual([])

    state = reduceWorkbench(NOTEBOOKS_QUARTER_BUDGET, state, {
      type: 'toggleEvent',
      eventId: 'planned-comments-launch',
    })
    state = reduceWorkbench(NOTEBOOKS_QUARTER_BUDGET, state, { type: 'restoreEvents' })
    expect(state.disabledEventIds).toEqual([])

    const quarter = generateMonth(NOTEBOOKS_QUARTER_BUDGET, 401)
    const tooTight = checkGoal(NOTEBOOKS_QUARTER_BUDGET, quarter, {
      kind: 'tightestTarget',
      target: 0.999,
    })
    expect(tooTight.correct).toBe(false)
    expect(tooTight.feedback).toMatch(/day 64.*quarter/)

    const tooLoose = checkGoal(NOTEBOOKS_QUARTER_BUDGET, quarter, {
      kind: 'tightestTarget',
      target: 0.995,
    })
    expect(tooLoose.correct).toBe(false)
    expect(tooLoose.feedback).toMatch(/This quarter met 99\.5%/)

    const right = checkGoal(NOTEBOOKS_QUARTER_BUDGET, quarter, {
      kind: 'tightestTarget',
      target: 0.998,
    })
    expect(right.correct).toBe(true)
    expect(right.feedback).toMatch(/99\.8%.*quarter/)
  })
})

describe('scenarios and catalog', () => {
  it('finds scenarios by id and covers every SLI in the catalog', () => {
    expect(findSloScenario('checkout-budget-runout')).toBe(CHECKOUT_BUDGET_RUNOUT)
    expect(findSloScenario('unknown')).toBeUndefined()
    for (const id of SLI_IDS) {
      expect(SLI_CATALOG[id].label.length).toBeGreaterThan(0)
    }
  })

  it('labels every assumption in every scenario and keeps targets and incidents valid', () => {
    for (const scenario of SLO_SCENARIOS) {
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
      expect(scenario.slis).toContain(scenario.initialSli)
      expect(scenario.targets).toContain(scenario.initialTarget)
      expect([...scenario.targets].sort((a, b) => a - b)).toEqual([...scenario.targets])
      for (const incident of scenario.incidents) {
        expect(incident.startDay).toBeGreaterThanOrEqual(1)
        expect(incident.startDay).toBeLessThanOrEqual(scenario.windowDays)
        expect(incident.durationHours).toBeGreaterThan(0)
      }
    }
  })

  it('pins the Inkwell Publish month: 99.9% runs out on day 18 and 99.8% is the tightest target met', () => {
    expect(findSloScenario('publish-pages-target')).toBe(PUBLISH_PAGES_TARGET)
    expect(PUBLISH_PAGES_TARGET.slis).toEqual(['availability'])
    const month = generateMonth(PUBLISH_PAGES_TARGET, 1102)

    const asked = evaluateSlo(month, 'availability', 0.999)
    expect(asked.outcome).toEqual({
      status: 'breached',
      met: false,
      exhaustedDay: 18,
      breachedDay: 18,
    })
    expect(asked.days[16].remainingFraction).toBeGreaterThan(0)

    expect(tightestMetTarget(month, 'availability', PUBLISH_PAGES_TARGET.targets)).toBe(0.998)
    const supported = evaluateSlo(month, 'availability', 0.998)
    expect(supported.outcome.met).toBe(true)
    expect(supported.totalValid).toBe(57288189)
    expect(supported.totalBad).toBe(80631)
    expect(supported.remainingFraction).toBeCloseTo(0.296, 3)

    expect(
      checkGoal(PUBLISH_PAGES_TARGET, month, { kind: 'tightestTarget', target: 0.998 }).correct
    ).toBe(true)
    expect(
      checkGoal(PUBLISH_PAGES_TARGET, month, { kind: 'tightestTarget', target: 0.999 }).feedback
    ).toMatch(/ran out on day 18/)

    for (const seed of [1, 2, 3, 99]) {
      expect(
        tightestMetTarget(
          generateMonth(PUBLISH_PAGES_TARGET, seed),
          'availability',
          PUBLISH_PAGES_TARGET.targets
        ),
        `seed ${seed}`
      ).toBe(0.998)
    }
  })
})
