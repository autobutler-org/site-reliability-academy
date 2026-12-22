import { hash01, noise } from '../telemetry/rng'
import type {
  BudgetBucket,
  BudgetOutcome,
  DayBudget,
  EventCounts,
  GoalAnswer,
  GoalCheck,
  MonthTraffic,
  SliDefinition,
  SliId,
  SloEvaluation,
  SloScenario,
  TimedTrafficBucket,
  TrafficBucket,
  TrafficIncident,
  TrafficPeriod,
  TrafficSpec,
} from './types'

export const HOURS_PER_DAY = 24
export const MINUTES_PER_DAY = 24 * 60

const ZERO_EPSILON = 1e-9

export const SLI_CATALOG: Readonly<Record<SliId, SliDefinition>> = {
  availability: {
    id: 'availability',
    label: 'Availability (successful requests)',
    shortLabel: 'Availability',
    goodDescription: 'Requests that return a non-5xx response',
    validDescription: 'All checkout requests',
    eventNoun: 'requests',
  },
  'latency-300ms': {
    id: 'latency-300ms',
    label: 'Latency under 300 ms',
    shortLabel: 'Latency ≤ 300 ms',
    goodDescription: 'Successful requests answered in 300 ms or less',
    validDescription: 'All successful checkout requests',
    eventNoun: 'successful requests',
  },
  'latency-1000ms': {
    id: 'latency-1000ms',
    label: 'Latency under 1 second',
    shortLabel: 'Latency ≤ 1 s',
    goodDescription: 'Successful requests answered in 1 second or less',
    validDescription: 'All successful checkout requests',
    eventNoun: 'successful requests',
  },
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const snapZero = (value: number): number => (Math.abs(value) <= ZERO_EPSILON ? 0 : value)

function drawCount(expected: number, max: number, key: string): number {
  if (expected <= 0 || max <= 0) return 0
  const floor = Math.floor(expected)
  const extra = hash01(key) < expected - floor ? 1 : 0
  return clamp(floor + extra, 0, max)
}

export function allowedBadFraction(target: number): number {
  const clamped = clamp(target, 0, 1)
  return snapZero(Number((1 - clamped).toFixed(12)))
}

export function sliCounts(bucket: TrafficBucket, sli: SliId): EventCounts {
  const succeeded = Math.max(0, bucket.requests - bucket.errors)
  switch (sli) {
    case 'availability': {
      const bad = clamp(bucket.errors, 0, bucket.requests)
      return { valid: bucket.requests, good: bucket.requests - bad, bad }
    }
    case 'latency-300ms': {
      const bad = clamp(bucket.slowOver300ms, 0, succeeded)
      return { valid: succeeded, good: succeeded - bad, bad }
    }
    case 'latency-1000ms': {
      const bad = clamp(bucket.slowOver1000ms, 0, succeeded)
      return { valid: succeeded, good: succeeded - bad, bad }
    }
    default:
      return sli satisfies never
  }
}

export function incidentStartMinute(incident: TrafficIncident): number {
  return (
    (incident.startDay - 1) * MINUTES_PER_DAY +
    incident.startHour * 60 +
    (incident.startMinute ?? 0)
  )
}

export function incidentDurationMinutes(incident: TrafficIncident): number {
  return incident.durationMinutes ?? Math.round(incident.durationHours * 60)
}

export function isIncidentActiveAtMinute(incident: TrafficIncident, minuteOffset: number): boolean {
  const start = incidentStartMinute(incident)
  const duration = incidentDurationMinutes(incident)
  if (minuteOffset < start || minuteOffset >= start + duration) return false
  if (!incident.dutyCycle) return true
  const cycleLength = incident.dutyCycle.onMinutes + incident.dutyCycle.offMinutes
  if (cycleLength <= 0) return false
  const position = (minuteOffset - start) % cycleLength
  return position < incident.dutyCycle.onMinutes
}

function activeIncidentsAt(
  incidents: readonly TrafficIncident[],
  bucketIndex: number
): readonly TrafficIncident[] {
  return incidents.filter((incident) => {
    const start = (incident.startDay - 1) * HOURS_PER_DAY + incident.startHour
    return bucketIndex >= start && bucketIndex < start + incident.durationHours
  })
}

function buildTrafficBucket(
  spec: TrafficSpec,
  keyPrefix: string,
  index: number,
  day: number,
  hour: number,
  fractionalHour: number,
  hourScale: number,
  active: readonly TrafficIncident[]
): TrafficBucket {
  const diurnal = 1 + 0.35 * Math.sin(((fractionalHour - 8) / HOURS_PER_DAY) * 2 * Math.PI)
  const weekendFactor = day % 7 === 6 || day % 7 === 0 ? 0.85 : 1
  const reqNoise = 1 + 0.08 * noise(`${keyPrefix}:req:${index}`)
  const requests =
    spec.baseRequestsPerHour.value <= 0
      ? 0
      : Math.max(
          1,
          Math.round(
            spec.baseRequestsPerHour.value * hourScale * diurnal * weekendFactor * reqNoise
          )
        )

  const baseErr = spec.baseline.errorRate.value * (1 + 0.35 * noise(`${keyPrefix}:err:${index}`))
  const incidentErr = active.reduce(
    (sum, inc) =>
      sum + inc.addedErrorRate.value * (1 + 0.1 * noise(`${keyPrefix}:inc:${inc.id}:err:${index}`)),
    0
  )
  const errorRate = clamp(Math.max(0, baseErr) + Math.max(0, incidentErr), 0, 1)
  const errors = drawCount(requests * errorRate, requests, `${keyPrefix}:errDraw:${index}`)
  const succeeded = requests - errors

  const baseSlow1000 =
    spec.baseline.slow1000msRate.value * (1 + 0.35 * noise(`${keyPrefix}:s1000:${index}`))
  const incidentSlow1000 = active.reduce(
    (sum, inc) =>
      sum +
      inc.addedSlow1000msRate.value *
        (1 + 0.1 * noise(`${keyPrefix}:inc:${inc.id}:s1000:${index}`)),
    0
  )
  const slow1000Rate = clamp(Math.max(0, baseSlow1000) + Math.max(0, incidentSlow1000), 0, 1)

  const baseSlow300 =
    spec.baseline.slow300msRate.value * (1 + 0.35 * noise(`${keyPrefix}:s300:${index}`))
  const incidentSlow300 = active.reduce(
    (sum, inc) =>
      sum +
      inc.addedSlow300msRate.value * (1 + 0.1 * noise(`${keyPrefix}:inc:${inc.id}:s300:${index}`)),
    0
  )
  const slow300Rate = clamp(
    Math.max(slow1000Rate, Math.max(0, baseSlow300) + Math.max(0, incidentSlow300)),
    0,
    1
  )

  const slowOver1000ms = drawCount(
    succeeded * slow1000Rate,
    succeeded,
    `${keyPrefix}:s1000Draw:${index}`
  )
  const slowOver300ms = Math.max(
    slowOver1000ms,
    drawCount(succeeded * slow300Rate, succeeded, `${keyPrefix}:s300Draw:${index}`)
  )

  return {
    index,
    day,
    hour,
    requests,
    errors,
    slowOver300ms,
    slowOver1000ms,
    incidents: active.map((inc) => inc.id),
  }
}

export function generatePeriod(spec: TrafficSpec, seed: number, bucketMinutes = 60): TrafficPeriod {
  const stepMinutes = Math.max(1, Math.round(bucketMinutes))
  const totalMinutes = spec.windowDays * MINUTES_PER_DAY
  const totalBuckets = Math.floor(totalMinutes / stepMinutes)
  const keyPrefix = `${spec.id}:${seed}:m${stepMinutes}`
  const hourScale = stepMinutes / 60

  const buckets: readonly TimedTrafficBucket[] = Array.from(
    { length: totalBuckets },
    (_, index) => {
      const startMinute = index * stepMinutes
      const day = Math.floor(startMinute / MINUTES_PER_DAY) + 1
      const minuteOfDay = startMinute % MINUTES_PER_DAY
      const hour = Math.floor(minuteOfDay / 60)
      const minute = minuteOfDay % 60
      const active = spec.incidents.filter((inc) => isIncidentActiveAtMinute(inc, startMinute))
      const base = buildTrafficBucket(
        spec,
        keyPrefix,
        index,
        day,
        hour,
        hour + minute / 60,
        hourScale,
        active
      )

      return {
        ...base,
        minute,
        startMinute,
      }
    }
  )

  return {
    scenarioId: spec.id,
    seed,
    windowDays: spec.windowDays,
    bucketMinutes: stepMinutes,
    buckets,
    incidents: spec.incidents,
  }
}

export function generateMonth(scenario: SloScenario, seed: number): MonthTraffic {
  const totalBuckets = scenario.windowDays * HOURS_PER_DAY
  const keyPrefix = `${scenario.id}:${seed}`

  const buckets: readonly TrafficBucket[] = Array.from({ length: totalBuckets }, (_, index) => {
    const day = Math.floor(index / HOURS_PER_DAY) + 1
    const hour = index % HOURS_PER_DAY
    const active = activeIncidentsAt(scenario.incidents, index)
    return buildTrafficBucket(scenario, keyPrefix, index, day, hour, hour, 1, active)
  })

  return {
    scenarioId: scenario.id,
    seed,
    windowDays: scenario.windowDays,
    buckets,
    incidents: scenario.incidents,
  }
}

export function evaluateSlo(month: MonthTraffic, sli: SliId, target: number): SloEvaluation {
  const allowedFraction = allowedBadFraction(target)
  const bucketCounts = month.buckets.map((bucket) => ({
    bucket,
    counts: sliCounts(bucket, sli),
  }))

  const totalValid = bucketCounts.reduce((sum, entry) => sum + entry.counts.valid, 0)
  const totalGood = bucketCounts.reduce((sum, entry) => sum + entry.counts.good, 0)
  const totalBad = totalValid - totalGood
  const attained = totalValid > 0 ? totalGood / totalValid : 1

  const windowMinutes = month.windowDays * MINUTES_PER_DAY
  const totalBudgetEvents = snapZero(allowedFraction * totalValid)
  const totalBudgetMinutes = snapZero(allowedFraction * windowMinutes)

  const spentEvents = totalBad
  const remainingEvents = snapZero(totalBudgetEvents - spentEvents)
  const spentMinutes = totalValid > 0 ? snapZero((spentEvents / totalValid) * windowMinutes) : 0
  const remainingMinutes = snapZero(totalBudgetMinutes - spentMinutes)

  const spentFraction = totalBudgetEvents > 0 ? snapZero(spentEvents / totalBudgetEvents) : null
  const remainingFraction =
    totalBudgetEvents > 0 ? snapZero(remainingEvents / totalBudgetEvents) : null

  const bucketTotals = bucketCounts.reduce<{
    readonly cumulativeBad: number
    readonly items: readonly BudgetBucket[]
  }>(
    (acc, { bucket, counts }) => {
      const cumulativeBad = acc.cumulativeBad + counts.bad
      const bucketRemaining = snapZero(totalBudgetEvents - cumulativeBad)
      const bucketRemainingFraction =
        totalBudgetEvents > 0 ? snapZero(bucketRemaining / totalBudgetEvents) : null
      return {
        cumulativeBad,
        items: [
          ...acc.items,
          {
            index: bucket.index,
            day: bucket.day,
            hour: bucket.hour,
            valid: counts.valid,
            good: counts.good,
            bad: counts.bad,
            cumulativeBad,
            remainingEvents: bucketRemaining,
            remainingFraction: bucketRemainingFraction,
            incidents: bucket.incidents,
          },
        ],
      }
    },
    { cumulativeBad: 0, items: [] }
  )

  const dayRange = Array.from({ length: month.windowDays }, (_, idx) => idx + 1)
  const dayTotals = dayRange.reduce<{
    readonly cumulativeValid: number
    readonly cumulativeGood: number
    readonly cumulativeBad: number
    readonly items: readonly DayBudget[]
  }>(
    (acc, day) => {
      const dayEntries = bucketCounts.filter((entry) => entry.bucket.day === day)
      const valid = dayEntries.reduce((sum, entry) => sum + entry.counts.valid, 0)
      const good = dayEntries.reduce((sum, entry) => sum + entry.counts.good, 0)
      const bad = valid - good
      const cumulativeValid = acc.cumulativeValid + valid
      const cumulativeGood = acc.cumulativeGood + good
      const cumulativeBad = acc.cumulativeBad + bad
      const dayRemaining = snapZero(totalBudgetEvents - cumulativeBad)
      const daySpentMinutes =
        totalValid > 0 ? snapZero((cumulativeBad / totalValid) * windowMinutes) : 0
      const dayRemainingMinutes = snapZero(totalBudgetMinutes - daySpentMinutes)
      const dayRemainingFraction =
        totalBudgetEvents > 0 ? snapZero(dayRemaining / totalBudgetEvents) : null
      const attainedToDate = cumulativeValid > 0 ? cumulativeGood / cumulativeValid : 1
      const incidentIds = [...new Set(dayEntries.flatMap((entry) => entry.bucket.incidents))]

      return {
        cumulativeValid,
        cumulativeGood,
        cumulativeBad,
        items: [
          ...acc.items,
          {
            day,
            valid,
            good,
            bad,
            cumulativeValid,
            cumulativeGood,
            cumulativeBad,
            spentEvents: cumulativeBad,
            remainingEvents: dayRemaining,
            spentMinutes: daySpentMinutes,
            remainingMinutes: dayRemainingMinutes,
            remainingFraction: dayRemainingFraction,
            attainedToDate,
            incidents: incidentIds,
          },
        ],
      }
    },
    { cumulativeValid: 0, cumulativeGood: 0, cumulativeBad: 0, items: [] }
  )

  const exhaustedDay =
    totalBudgetEvents > 0
      ? dayTotals.items.find((day) => day.remainingEvents <= 0)?.day
      : dayTotals.items.find((day) => day.cumulativeBad > 0)?.day

  const breachedDay = dayTotals.items.find((day) => day.remainingEvents < 0)?.day

  const outcome: BudgetOutcome =
    breachedDay !== undefined && exhaustedDay !== undefined
      ? { status: 'breached', met: false, exhaustedDay, breachedDay }
      : exhaustedDay !== undefined
        ? { status: 'exact', met: true, exhaustedDay }
        : { status: 'within-budget', met: true }

  return {
    sli,
    target,
    windowDays: month.windowDays,
    totalValid,
    totalGood,
    totalBad,
    attained,
    totalBudgetEvents,
    spentEvents,
    remainingEvents,
    totalBudgetMinutes,
    spentMinutes,
    remainingMinutes,
    spentFraction,
    remainingFraction,
    outcome,
    buckets: bucketTotals.items,
    days: dayTotals.items,
  }
}

export function tightestMetTarget(
  month: MonthTraffic,
  sli: SliId,
  targets: readonly number[]
): number | undefined {
  const sorted = [...targets].sort((a, b) => a - b)
  return sorted.reduce<number | undefined>((best, candidate) => {
    const evaluation = evaluateSlo(month, sli, candidate)
    return evaluation.outcome.met ? candidate : best
  }, undefined)
}

function formatTargetPct(target: number): string {
  const pct = target * 100
  return `${Number(pct.toFixed(4))}%`
}

export function checkGoal(
  scenario: SloScenario,
  month: MonthTraffic,
  answer: GoalAnswer
): GoalCheck {
  const { goal } = scenario
  switch (goal.kind) {
    case 'exhaustionDay': {
      if (answer.kind !== 'exhaustionDay') {
        return { correct: false, feedback: 'Pick the day the error budget ran out.' }
      }
      const evaluation = evaluateSlo(month, goal.sli, goal.target)
      const actualDay =
        evaluation.outcome.status === 'within-budget' ? null : evaluation.outcome.exhaustedDay

      if (answer.day === actualDay) {
        return {
          correct: true,
          feedback:
            actualDay === null
              ? `Correct: ${SLI_CATALOG[goal.sli].shortLabel} at ${formatTargetPct(goal.target)} stayed within its error budget for all ${month.windowDays} days.`
              : `Correct: the ${formatTargetPct(goal.target)} error budget for ${SLI_CATALOG[goal.sli].shortLabel} ran out on day ${actualDay}.`,
        }
      }

      if (actualDay === null) {
        return {
          correct: false,
          feedback: `Not day ${answer.day}: the ${formatTargetPct(goal.target)} error budget stayed positive through day ${month.windowDays}.`,
        }
      }

      if (answer.day === null) {
        return {
          correct: false,
          feedback: `The ${formatTargetPct(goal.target)} budget did run out during this month. Replay past the incidents to see which day remaining budget hits 0%.`,
        }
      }

      const dayRow = evaluation.days[answer.day - 1]
      if (answer.day < actualDay) {
        const leftPct =
          dayRow?.remainingFraction !== null && dayRow?.remainingFraction !== undefined
            ? `${Math.round(dayRow.remainingFraction * 100)}%`
            : 'some'
        return {
          correct: false,
          feedback: `Not day ${answer.day}: at the end of day ${answer.day}, ${leftPct} of the budget was still left. Look later in the month.`,
        }
      }

      return {
        correct: false,
        feedback: `Not day ${answer.day}: the budget was already spent before day ${answer.day}. Step back to find the first day it reached 0%.`,
      }
    }

    case 'tightestTarget': {
      if (answer.kind !== 'tightestTarget') {
        return { correct: false, feedback: 'Pick a target from the ladder.' }
      }
      const best = tightestMetTarget(month, goal.sli, scenario.targets)
      const chosenEval = evaluateSlo(month, goal.sli, answer.target)

      if (best !== undefined && answer.target === best) {
        return {
          correct: true,
          feedback: `Correct: ${formatTargetPct(best)} is the tightest target on the ladder that ${SLI_CATALOG[goal.sli].shortLabel} met this month.`,
        }
      }

      if (!chosenEval.outcome.met) {
        return {
          correct: false,
          feedback: `Not ${formatTargetPct(answer.target)}: the budget ran out on day ${chosenEval.outcome.exhaustedDay}, so this month did not meet that target. Try a looser target.`,
        }
      }

      const leftPct =
        chosenEval.remainingFraction !== null
          ? `${Math.round(chosenEval.remainingFraction * 100)}%`
          : '0%'
      return {
        correct: false,
        feedback: `This month met ${formatTargetPct(answer.target)} with ${leftPct} of its budget still left. A tighter target on the ladder also passes.`,
      }
    }

    default:
      return goal satisfies never
  }
}
