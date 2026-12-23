import {
  allowedBadFraction,
  generatePeriod,
  incidentDurationMinutes,
  incidentStartMinute,
  MINUTES_PER_DAY,
  sliCounts,
} from '../slo/model'
import type { TrafficPeriod } from '../slo/types'
import type {
  BurnRateIncident,
  BurnRateRule,
  BurnRateScenario,
  BurnRateScorecard,
  BurnRateSimulation,
  BurnRateSlo,
  FiredPage,
  GoalCriterion,
  GoalEvaluation,
  IncidentAlertResult,
  NoiseBreakdown,
  PageClassification,
  TimelinePoint,
} from './types'

export const LONG_WINDOW_OPTIONS = [5, 15, 30, 60, 180, 360, 720, 1440, 4320] as const
export const SHORT_WINDOW_OPTIONS = [5, 15, 30, 60, 120, 360] as const
export const MAX_RULES = 4

const ZERO_EPSILON = 1e-9
const TARGET_TIMELINE_POINTS = 180

const snapZero = (value: number): number => (Math.abs(value) <= ZERO_EPSILON ? 0 : value)

export function windowBudgetConsumptionFraction(
  longWindowMinutes: number,
  burnRateThreshold: number,
  windowDays: number
): number {
  const totalWindowMinutes = Math.max(1, windowDays * MINUTES_PER_DAY)
  return snapZero((longWindowMinutes / totalWindowMinutes) * burnRateThreshold)
}

interface IndexedIncident {
  readonly incident: BurnRateIncident
  readonly startMinute: number
  readonly endMinute: number
  readonly durationMinutes: number
  readonly startBucket: number
  readonly endBucketExclusive: number
}

interface RawPageEpisode {
  readonly bucketIndex: number
  readonly resolvedBucketIndex: number | null
  readonly triggerRules: readonly BurnRateRule[]
  readonly burnRate: number
}

function normalizeIncidents(
  period: TrafficPeriod,
  incidents?: readonly BurnRateIncident[]
): readonly IndexedIncident[] {
  const source: readonly BurnRateIncident[] =
    incidents ??
    period.incidents.map((inc) => ({
      ...inc,
      actionable: inc.shape !== 'flappy-blip',
      maxDelayMinutes: null,
    }))

  return source.map((incident) => {
    const startMinute = incidentStartMinute(incident)
    const durationMinutes = incidentDurationMinutes(incident)
    const endMinute = startMinute + durationMinutes
    const startBucket = Math.max(0, Math.floor(startMinute / period.bucketMinutes))
    const endBucketExclusive = Math.min(
      period.buckets.length,
      Math.ceil(endMinute / period.bucketMinutes)
    )
    return {
      incident,
      startMinute,
      endMinute,
      durationMinutes,
      startBucket,
      endBucketExclusive,
    }
  })
}

function windowBurnRate(
  prefixValid: readonly number[],
  prefixBad: readonly number[],
  bucketIndex: number,
  windowBuckets: number,
  meanBucketValid: number,
  allowedFraction: number
): number {
  const start = Math.max(0, bucketIndex - windowBuckets + 1)
  const actualBuckets = bucketIndex - start + 1
  const rawValid = prefixValid[bucketIndex + 1] - prefixValid[start]
  const rawBad = prefixBad[bucketIndex + 1] - prefixBad[start]
  const paddedValid =
    actualBuckets < windowBuckets
      ? rawValid + (windowBuckets - actualBuckets) * meanBucketValid
      : rawValid
  if (paddedValid <= 0) return 0
  const errorRate = rawBad / paddedValid
  if (allowedFraction <= 0) return rawBad > 0 ? Number.POSITIVE_INFINITY : 0
  return snapZero(errorRate / allowedFraction)
}

function effectiveShortWindow(rule: BurnRateRule): number | null {
  if (rule.shortWindowMinutes === null) return null
  if (rule.shortWindowMinutes <= 0 || rule.shortWindowMinutes >= rule.longWindowMinutes) return null
  return rule.shortWindowMinutes
}

function buildTimeline(
  period: TrafficPeriod,
  bucketBurnRates: readonly number[],
  alertingFlags: readonly boolean[]
): readonly TimelinePoint[] {
  const totalBuckets = period.buckets.length
  if (totalBuckets === 0) return []
  const groupSize = Math.max(1, Math.ceil(totalBuckets / TARGET_TIMELINE_POINTS))
  const pointCount = Math.ceil(totalBuckets / groupSize)

  return Array.from({ length: pointCount }, (_, pointIndex) => {
    const startIndex = pointIndex * groupSize
    const endIndex = Math.min(totalBuckets, startIndex + groupSize)
    let peakBurnRate = 0
    let sumBurnRate = 0
    let alerting = false
    const incidentSet = new Set<string>()

    for (let idx = startIndex; idx < endIndex; idx += 1) {
      const rate = bucketBurnRates[idx]
      if (rate > peakBurnRate) peakBurnRate = rate
      sumBurnRate += Number.isFinite(rate) ? rate : 0
      if (alertingFlags[idx]) alerting = true
      for (const id of period.buckets[idx].incidents) {
        incidentSet.add(id)
      }
    }

    const firstBucket = period.buckets[startIndex]
    const lastBucket = period.buckets[endIndex - 1]
    const count = endIndex - startIndex

    return {
      startMinute: firstBucket.startMinute,
      endMinute: lastBucket.startMinute + period.bucketMinutes,
      day: firstBucket.day,
      peakBurnRate: snapZero(peakBurnRate),
      averageBurnRate: snapZero(sumBurnRate / count),
      alerting,
      incidentIds: [...incidentSet],
    }
  })
}

export function simulateBurnRateAlerts(
  period: TrafficPeriod,
  slo: BurnRateSlo,
  rules: readonly BurnRateRule[],
  incidents?: readonly BurnRateIncident[]
): BurnRateSimulation {
  const bucketMinutes = period.bucketMinutes
  const totalBuckets = period.buckets.length
  const totalMinutes = totalBuckets * bucketMinutes
  const allowedFraction = allowedBadFraction(slo.target)
  const indexedIncidents = normalizeIncidents(period, incidents)

  const prefixValid: number[] = new Array(totalBuckets + 1).fill(0)
  const prefixBad: number[] = new Array(totalBuckets + 1).fill(0)
  const bucketBurnRates: number[] = new Array(totalBuckets).fill(0)

  for (let i = 0; i < totalBuckets; i += 1) {
    const counts = sliCounts(period.buckets[i], slo.sli)
    prefixValid[i + 1] = prefixValid[i] + counts.valid
    prefixBad[i + 1] = prefixBad[i] + counts.bad
    const rate = counts.valid > 0 ? counts.bad / counts.valid : 0
    bucketBurnRates[i] =
      allowedFraction > 0
        ? snapZero(rate / allowedFraction)
        : counts.bad > 0
          ? Number.POSITIVE_INFINITY
          : 0
  }

  const totalValidEvents = prefixValid[totalBuckets]
  const totalBadEvents = prefixBad[totalBuckets]
  const meanBucketValid = totalBuckets > 0 ? totalValidEvents / totalBuckets : 0
  const totalBudgetEvents = snapZero(allowedFraction * totalValidEvents)
  const totalBudgetSpentFraction =
    totalBudgetEvents > 0 ? snapZero(totalBadEvents / totalBudgetEvents) : null

  const activeRules = rules
    .filter((rule) => rule.enabled && rule.burnRateThreshold > 0 && rule.longWindowMinutes > 0)
    .map((rule) => {
      const shortWin = effectiveShortWindow(rule)
      return {
        rule,
        longBuckets: Math.max(1, Math.round(rule.longWindowMinutes / bucketMinutes)),
        shortBuckets: shortWin === null ? null : Math.max(1, Math.round(shortWin / bucketMinutes)),
      }
    })

  const alertingFlags: boolean[] = new Array(totalBuckets).fill(false)
  const episodes: RawPageEpisode[] = []
  let openEpisodeIndex = -1

  for (let i = 0; i < totalBuckets; i += 1) {
    const firingRules: BurnRateRule[] = []
    let maxTriggerBurnRate = 0

    for (const compiled of activeRules) {
      const longRate = windowBurnRate(
        prefixValid,
        prefixBad,
        i,
        compiled.longBuckets,
        meanBucketValid,
        allowedFraction
      )
      if (longRate < compiled.rule.burnRateThreshold) continue

      if (compiled.shortBuckets !== null) {
        const shortRate = windowBurnRate(
          prefixValid,
          prefixBad,
          i,
          compiled.shortBuckets,
          meanBucketValid,
          allowedFraction
        )
        if (shortRate < compiled.rule.burnRateThreshold) continue
      }

      firingRules.push(compiled.rule)
      if (longRate > maxTriggerBurnRate) {
        maxTriggerBurnRate = longRate
      }
    }

    const isAlerting = firingRules.length > 0
    alertingFlags[i] = isAlerting

    if (isAlerting && openEpisodeIndex === -1) {
      openEpisodeIndex = episodes.length
      episodes.push({
        bucketIndex: i,
        resolvedBucketIndex: null,
        triggerRules: firingRules,
        burnRate: maxTriggerBurnRate,
      })
    } else if (!isAlerting && openEpisodeIndex !== -1) {
      const current = episodes[openEpisodeIndex]
      episodes[openEpisodeIndex] = { ...current, resolvedBucketIndex: i }
      openEpisodeIndex = -1
    }
  }

  const actionableIncidents = indexedIncidents.filter((item) => item.incident.actionable)
  const nonActionableIncidents = indexedIncidents.filter((item) => !item.incident.actionable)

  const caughtByIncidentId = new Map<
    string,
    {
      readonly firstPageId: string
      readonly firstPageMinute: number
      readonly firstPageResolvedAtMinute: number | null
      readonly delayMinutes: number
      readonly incidentBudgetBeforePageEvents: number
      readonly incidentBudgetBeforePageFraction: number | null
      readonly cumulativeBudgetBeforePageEvents: number
      readonly cumulativeBudgetBeforePageFraction: number | null
    }
  >()
  const duplicateCounts = new Map<string, number>()

  let noIncidentNoise = 0
  let nonActionableBlipNoise = 0
  let duplicateIncidentNoise = 0
  let staleAfterIncidentNoise = 0

  const pages: readonly FiredPage[] = episodes.map((episode, episodeIndex) => {
    const id = `page-${episodeIndex + 1}`
    const bucket = period.buckets[episode.bucketIndex]
    const firedAtMinute = bucket.startMinute + bucketMinutes
    const resolvedAtMinute =
      episode.resolvedBucketIndex === null
        ? null
        : period.buckets[episode.resolvedBucketIndex].startMinute + bucketMinutes
    const durationMinutes =
      resolvedAtMinute === null
        ? totalMinutes - firedAtMinute + bucketMinutes
        : resolvedAtMinute - firedAtMinute

    const maxLongWindow = Math.max(...episode.triggerRules.map((rule) => rule.longWindowMinutes))
    const windowStartMinute = firedAtMinute - maxLongWindow

    const activeActionable = actionableIncidents.filter(
      (item) => bucket.startMinute >= item.startMinute && bucket.startMinute < item.endMinute
    )

    let classification: PageClassification
    if (activeActionable.length > 0) {
      const uncaught = activeActionable.find((item) => !caughtByIncidentId.has(item.incident.id))
      const matched = uncaught ?? activeActionable[0]
      if (!caughtByIncidentId.has(matched.incident.id)) {
        const delayMinutes = Math.max(bucketMinutes, firedAtMinute - matched.startMinute)
        const incidentBadBefore =
          prefixBad[episode.bucketIndex + 1] - prefixBad[matched.startBucket]
        const incidentFracBefore =
          totalBudgetEvents > 0 ? snapZero(incidentBadBefore / totalBudgetEvents) : null
        const cumulativeBadBefore = prefixBad[episode.bucketIndex + 1]
        const cumulativeFracBefore =
          totalBudgetEvents > 0 ? snapZero(cumulativeBadBefore / totalBudgetEvents) : null

        caughtByIncidentId.set(matched.incident.id, {
          firstPageId: id,
          firstPageMinute: firedAtMinute,
          firstPageResolvedAtMinute: resolvedAtMinute,
          delayMinutes,
          incidentBudgetBeforePageEvents: incidentBadBefore,
          incidentBudgetBeforePageFraction: incidentFracBefore,
          cumulativeBudgetBeforePageEvents: cumulativeBadBefore,
          cumulativeBudgetBeforePageFraction: cumulativeFracBefore,
        })

        classification = {
          kind: 'caught',
          incidentId: matched.incident.id,
          delayMinutes,
          incidentBudgetBeforePageEvents: incidentBadBefore,
          incidentBudgetBeforePageFraction: incidentFracBefore,
          cumulativeBudgetBeforePageEvents: cumulativeBadBefore,
          cumulativeBudgetBeforePageFraction: cumulativeFracBefore,
        }
      } else {
        duplicateIncidentNoise += 1
        duplicateCounts.set(
          matched.incident.id,
          (duplicateCounts.get(matched.incident.id) ?? 0) + 1
        )
        classification = {
          kind: 'noise',
          reason: 'duplicate-incident',
          incidentId: matched.incident.id,
        }
      }
    } else {
      const overlappingBlip = nonActionableIncidents.find(
        (item) => item.startMinute < firedAtMinute && item.endMinute > windowStartMinute
      )
      if (overlappingBlip) {
        nonActionableBlipNoise += 1
        classification = {
          kind: 'noise',
          reason: 'non-actionable-blip',
          incidentId: overlappingBlip.incident.id,
        }
      } else {
        const recentActionable = actionableIncidents.find(
          (item) => item.endMinute <= bucket.startMinute && item.endMinute > windowStartMinute
        )
        if (recentActionable) {
          staleAfterIncidentNoise += 1
          classification = {
            kind: 'noise',
            reason: 'stale-after-incident',
            incidentId: recentActionable.incident.id,
          }
        } else {
          noIncidentNoise += 1
          classification = {
            kind: 'noise',
            reason: 'no-incident',
          }
        }
      }
    }

    const firedDay = Math.floor((firedAtMinute - 1) / MINUTES_PER_DAY) + 1
    const firedMinuteOfDay = firedAtMinute % MINUTES_PER_DAY
    const firedHour =
      firedMinuteOfDay === 0 && firedAtMinute > 0 ? 24 : Math.floor(firedMinuteOfDay / 60)
    const firedMinute = firedMinuteOfDay % 60

    return {
      id,
      bucketIndex: episode.bucketIndex,
      firedAtMinute,
      resolvedAtMinute,
      durationMinutes,
      day: firedDay,
      hour: firedHour,
      minute: firedMinute,
      triggerRuleIds: episode.triggerRules.map((rule) => rule.id),
      triggerRuleNames: episode.triggerRules.map((rule) => rule.name),
      burnRate: episode.burnRate,
      classification,
    }
  })

  const incidentResults: readonly IncidentAlertResult[] = actionableIncidents.map((item) => {
    const totalIncidentBadEvents = prefixBad[item.endBucketExclusive] - prefixBad[item.startBucket]
    const totalIncidentBudgetFraction =
      totalBudgetEvents > 0 ? snapZero(totalIncidentBadEvents / totalBudgetEvents) : null
    const caught = caughtByIncidentId.get(item.incident.id)

    if (!caught) {
      return {
        status: 'missed',
        incidentId: item.incident.id,
        title: item.incident.title,
        shape: item.incident.shape,
        startMinute: item.startMinute,
        durationMinutes: item.durationMinutes,
        maxDelayMinutes: item.incident.maxDelayMinutes,
        totalIncidentBadEvents,
        totalIncidentBudgetFraction,
      }
    }

    const withinDelayTarget =
      item.incident.maxDelayMinutes === null || caught.delayMinutes <= item.incident.maxDelayMinutes
    const resolvedMinute = caught.firstPageResolvedAtMinute ?? totalMinutes
    const resetLagMinutes = Math.max(0, resolvedMinute - item.endMinute)

    return {
      status: 'caught',
      incidentId: item.incident.id,
      title: item.incident.title,
      shape: item.incident.shape,
      startMinute: item.startMinute,
      durationMinutes: item.durationMinutes,
      maxDelayMinutes: item.incident.maxDelayMinutes,
      firstPageId: caught.firstPageId,
      firstPageMinute: caught.firstPageMinute,
      delayMinutes: caught.delayMinutes,
      resetLagMinutes,
      withinDelayTarget,
      incidentBudgetBeforePageEvents: caught.incidentBudgetBeforePageEvents,
      incidentBudgetBeforePageFraction: caught.incidentBudgetBeforePageFraction,
      cumulativeBudgetBeforePageEvents: caught.cumulativeBudgetBeforePageEvents,
      cumulativeBudgetBeforePageFraction: caught.cumulativeBudgetBeforePageFraction,
      totalIncidentBadEvents,
      totalIncidentBudgetFraction,
      duplicatePages: duplicateCounts.get(item.incident.id) ?? 0,
    }
  })

  const caughtResults = incidentResults.filter(
    (result): result is Extract<IncidentAlertResult, { readonly status: 'caught' }> =>
      result.status === 'caught'
  )
  const missedIncidentCount = incidentResults.length - caughtResults.length
  const lateIncidentCount = caughtResults.filter((result) => !result.withinDelayTarget).length
  const maxDelayMinutes =
    caughtResults.length > 0
      ? Math.max(...caughtResults.map((result) => result.delayMinutes))
      : null
  const maxResetLagMinutes =
    caughtResults.length > 0
      ? Math.max(...caughtResults.map((result) => result.resetLagMinutes))
      : null
  const caughtBudgetFractions = caughtResults
    .map((result) => result.incidentBudgetBeforePageFraction)
    .filter((value): value is number => value !== null)
  const maxBudgetFractionBeforeFirstPage =
    caughtBudgetFractions.length > 0 ? Math.max(...caughtBudgetFractions) : null

  const noiseBreakdown: NoiseBreakdown = {
    noIncident: noIncidentNoise,
    nonActionableBlip: nonActionableBlipNoise,
    duplicateIncident: duplicateIncidentNoise,
    staleAfterIncident: staleAfterIncidentNoise,
  }
  const noisePages =
    noiseBreakdown.noIncident +
    noiseBreakdown.nonActionableBlip +
    noiseBreakdown.duplicateIncident +
    noiseBreakdown.staleAfterIncident
  const caughtPages = pages.length - noisePages

  const scorecard: BurnRateScorecard = {
    totalPages: pages.length,
    caughtPages,
    noisePages,
    noiseBreakdown,
    actionableIncidentCount: actionableIncidents.length,
    caughtIncidentCount: caughtResults.length,
    missedIncidentCount,
    lateIncidentCount,
    maxDelayMinutes,
    maxResetLagMinutes,
    maxBudgetFractionBeforeFirstPage,
    totalValidEvents,
    totalBadEvents,
    totalBudgetEvents,
    totalBudgetSpentFraction,
    incidentResults,
  }

  return {
    scenarioId: period.scenarioId,
    seed: period.seed,
    sli: slo.sli,
    target: slo.target,
    windowDays: period.windowDays,
    bucketMinutes,
    totalMinutes,
    pages,
    scorecard,
    timeline: buildTimeline(period, bucketBurnRates, alertingFlags),
  }
}

export function simulateScenario(
  scenario: BurnRateScenario,
  rules: readonly BurnRateRule[],
  seed = scenario.seed
): BurnRateSimulation {
  const period = generatePeriod(scenario, seed, scenario.bucketMinutes)
  return simulateBurnRateAlerts(period, scenario.slo, rules, scenario.incidents)
}

function formatMinutesBrief(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const hours = minutes / 60
  return Number.isInteger(hours) ? `${hours} hr` : `${hours.toFixed(1)} hr`
}

export function evaluateGoal(
  scenario: BurnRateScenario,
  rules: readonly BurnRateRule[],
  simulation: BurnRateSimulation
): GoalEvaluation {
  const { goal } = scenario
  const { scorecard } = simulation
  const criteria: GoalCriterion[] = []

  const targetIncidents =
    goal.requiredIncidentIds !== undefined
      ? scorecard.incidentResults.filter((item) =>
          goal.requiredIncidentIds?.includes(item.incidentId)
        )
      : scorecard.incidentResults
  const targetCount = targetIncidents.length
  const targetCaught = targetIncidents.filter(
    (result): result is Extract<IncidentAlertResult, { readonly status: 'caught' }> =>
      result.status === 'caught'
  )
  const targetMissedCount = targetCount - targetCaught.length
  const targetLate = targetCaught.filter((item) => !item.withinDelayTarget)
  const targetMaxDelay =
    targetCaught.length > 0 ? Math.max(...targetCaught.map((item) => item.delayMinutes)) : null
  const targetBudgetFractions = targetCaught
    .map((item) => item.incidentBudgetBeforePageFraction)
    .filter((value): value is number => value !== null)
  const targetMaxBudgetFraction =
    targetBudgetFractions.length > 0 ? Math.max(...targetBudgetFractions) : null

  if (targetCount > 0) {
    const caughtAll = targetMissedCount === 0
    criteria.push({
      id: 'catch-all',
      label: `Catch all ${targetCount} actionable ${targetCount === 1 ? 'incident' : 'incidents'}`,
      passed: caughtAll,
      detail: caughtAll
        ? `Caught ${targetCaught.length} of ${targetCount}.`
        : `Missed ${targetMissedCount} of ${targetCount} (${targetIncidents
            .filter((item) => item.status === 'missed')
            .map((item) => item.title)
            .join(', ')}).`,
    })

    const onTime = caughtAll && targetLate.length === 0
    const lateTitles = targetLate.map(
      (item) =>
        `${item.title} (${formatMinutesBrief(item.delayMinutes)} vs ${formatMinutesBrief(item.maxDelayMinutes ?? 0)} target)`
    )
    criteria.push({
      id: 'within-delay',
      label: 'Detect every incident within its target delay',
      passed: onTime,
      detail: !caughtAll
        ? 'Catch all actionable incidents first to check detection delay.'
        : onTime
          ? `Worst detection delay: ${formatMinutesBrief(targetMaxDelay ?? 0)}.`
          : `Too late on: ${lateTitles.join('; ')}.`,
    })
  }

  if (goal.maxResetLagMinutes !== undefined && targetCount > 0) {
    const maxResetLimit = goal.maxResetLagMinutes
    const slowResets = targetCaught.filter((item) => item.resetLagMinutes > maxResetLimit)
    const resetOk = targetMissedCount === 0 && slowResets.length === 0
    const worstReset =
      targetCaught.length > 0 ? Math.max(...targetCaught.map((item) => item.resetLagMinutes)) : null
    criteria.push({
      id: 'max-reset-lag',
      label: `Reset alerts within ${formatMinutesBrief(maxResetLimit)} after recovery`,
      passed: resetOk,
      detail:
        targetMissedCount > 0
          ? 'Catch the required incidents first to check alert reset time.'
          : resetOk
            ? `Worst reset lag: ${formatMinutesBrief(worstReset ?? 0)} after recovery.`
            : `Slow reset on: ${slowResets
                .map(
                  (item) =>
                    `${item.title} (${formatMinutesBrief(item.resetLagMinutes)} after recovery vs ${formatMinutesBrief(maxResetLimit)} target)`
                )
                .join('; ')}. Add a short confirmation window.`,
    })
  }

  const noiseOk = scorecard.noisePages <= goal.maxNoisePages
  criteria.push({
    id: 'max-noise',
    label:
      goal.maxNoisePages === 0
        ? 'Zero noise pages'
        : `At most ${goal.maxNoisePages} noise ${goal.maxNoisePages === 1 ? 'page' : 'pages'}`,
    passed: noiseOk,
    detail:
      scorecard.noisePages === 0
        ? '0 noise pages fired.'
        : `${scorecard.noisePages} noise ${scorecard.noisePages === 1 ? 'page' : 'pages'} fired.`,
  })

  const totalOk = scorecard.totalPages <= goal.maxTotalPages
  criteria.push({
    id: 'max-pages',
    label:
      goal.maxTotalPages === 0
        ? 'Zero total pages'
        : `At most ${goal.maxTotalPages} total ${goal.maxTotalPages === 1 ? 'page' : 'pages'}`,
    passed: totalOk,
    detail: `${scorecard.totalPages} total ${scorecard.totalPages === 1 ? 'page' : 'pages'} fired.`,
  })

  if (goal.maxBudgetFractionBeforePage !== undefined && targetCount > 0) {
    const observed = targetMaxBudgetFraction
    const budgetOk =
      targetMissedCount === 0 && observed !== null && observed <= goal.maxBudgetFractionBeforePage
    const targetPct = `${Math.round(goal.maxBudgetFractionBeforePage * 100)}%`
    criteria.push({
      id: 'budget-before-page',
      label: `Spend at most ${targetPct} of the error budget before paging`,
      passed: budgetOk,
      detail:
        observed === null
          ? 'No caught incidents with a non-zero error budget yet.'
          : `Worst incident spent ${(observed * 100).toFixed(1)}% of the budget before the first page.`,
    })
  }

  if (goal.requireArmedRule !== undefined) {
    const req = goal.requireArmedRule
    const hasArmed = rules.some(
      (rule) =>
        rule.enabled &&
        rule.longWindowMinutes > 0 &&
        rule.longWindowMinutes <= req.maxLongWindowMinutes &&
        rule.burnRateThreshold > 0 &&
        rule.burnRateThreshold <= req.maxBurnRateThreshold
    )
    criteria.push({
      id: 'armed-rule',
      label: `Keep at least one armed rule (window ≤ ${formatMinutesBrief(req.maxLongWindowMinutes)}, threshold ≤ ${req.maxBurnRateThreshold}×)`,
      passed: hasArmed,
      detail: hasArmed
        ? 'An enabled rule stays sensitive enough to page on a real fast outage.'
        : 'Enable a rule with a window and threshold tight enough to still catch a real outage.',
    })
  }

  const met = criteria.every((item) => item.passed)
  const failed = criteria.filter((item) => !item.passed)
  const summary = met
    ? `Goal met: ${targetCaught.length}/${targetCount} actionable incidents caught on time with ${scorecard.totalPages} ${scorecard.totalPages === 1 ? 'page' : 'pages'} (${scorecard.noisePages} noise).`
    : `Not met yet: ${failed.map((item) => item.detail).join(' ')}`

  return { met, criteria, summary }
}
