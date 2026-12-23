import type {
  BurnRateIncident,
  BurnRateScenario,
  BurnRateSimulation,
  NoiseBreakdown,
  NoiseReason,
} from '@sra/engine/burnrate'
import { MINUTES_PER_DAY, SLI_CATALOG } from '@sra/engine/slo'
import { formatTarget, incidentShapeLabel } from '../slo/format'

export { formatTarget, incidentShapeLabel }

export function formatWindow(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  if (minutes % MINUTES_PER_DAY === 0) {
    const days = minutes / MINUTES_PER_DAY
    return days === 1 ? '24 hr' : `${days} days`
  }
  const hours = minutes / 60
  return Number.isInteger(hours) ? `${hours} hr` : `${hours.toFixed(1)} hr`
}

export function formatDelay(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rem = minutes % 60
  return rem === 0 ? `${hours} hr` : `${hours} hr ${rem} min`
}

export function formatBurnRate(rate: number): string {
  if (!Number.isFinite(rate)) return '∞'
  return `${Number(rate.toFixed(1))}×`
}

export function formatBudgetPercent(fraction: number | null): string {
  if (fraction === null) return 'No budget (100%)'
  return `${(fraction * 100).toFixed(1)}%`
}

export function formatErrorRatePercent(fraction: number): string {
  return `${Number((fraction * 100).toFixed(3))}%`
}

export function formatTimestamp(day: number, hour: number, minute: number): string {
  return `Day ${day}, ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function formatIncidentStart(incident: BurnRateIncident): string {
  return formatTimestamp(incident.startDay, incident.startHour, incident.startMinute ?? 0)
}

export function noiseReasonLabel(reason: NoiseReason): string {
  switch (reason) {
    case 'no-incident':
      return 'Background noise'
    case 'non-actionable-blip':
      return 'Flappy blip'
    case 'duplicate-incident':
      return 'Duplicate re-fire'
    case 'stale-after-incident':
      return 'Stale (after incident)'
    default:
      return reason satisfies never
  }
}

export function formatNoiseBreakdown(breakdown: NoiseBreakdown): string {
  const parts: string[] = []
  if (breakdown.nonActionableBlip > 0) parts.push(`${breakdown.nonActionableBlip} flappy blip`)
  if (breakdown.noIncident > 0) parts.push(`${breakdown.noIncident} background`)
  if (breakdown.duplicateIncident > 0) parts.push(`${breakdown.duplicateIncident} duplicate`)
  if (breakdown.staleAfterIncident > 0) parts.push(`${breakdown.staleAfterIncident} stale`)
  return parts.length > 0 ? parts.join(', ') : 'None'
}

export function describeTimeline(
  scenario: BurnRateScenario,
  simulation: BurnRateSimulation,
  currentDay: number,
  enabledRuleCount: number
): string {
  const sliName = SLI_CATALOG[scenario.slo.sli].shortLabel
  const targetText = formatTarget(scenario.slo.target)

  if (currentDay === 0) {
    return `Burn-rate alert timeline for ${sliName} at ${targetText} over ${scenario.windowDays} days before replay starts. ${enabledRuleCount} alert ${enabledRuleCount === 1 ? 'rule is' : 'rules are'} enabled.`
  }

  const endMinute = currentDay * MINUTES_PER_DAY
  const visiblePages = simulation.pages.filter((page) => page.firedAtMinute <= endMinute)
  const caughtPages = visiblePages.filter((page) => page.classification.kind === 'caught').length
  const noisePages = visiblePages.length - caughtPages
  const actionable = scenario.incidents.filter((inc) => inc.actionable)
  const startedActionable = actionable.filter((inc) => inc.startDay <= currentDay)

  const pagesPart =
    visiblePages.length === 0
      ? '0 pages fired'
      : `${visiblePages.length} ${visiblePages.length === 1 ? 'page' : 'pages'} fired (${caughtPages} caught, ${noisePages} noise)`

  if (actionable.length === 0) {
    return `Burn-rate alert timeline for ${sliName} at ${targetText} through day ${currentDay} of ${scenario.windowDays} (quiet period with no actionable incidents): ${pagesPart}.`
  }

  if (currentDay >= scenario.windowDays) {
    const { scorecard } = simulation
    const delayPart =
      scorecard.maxDelayMinutes !== null
        ? ` Worst detection delay was ${formatDelay(scorecard.maxDelayMinutes)}.`
        : ''
    const budgetPart =
      scorecard.maxBudgetFractionBeforeFirstPage !== null
        ? ` Worst incident spent ${formatBudgetPercent(scorecard.maxBudgetFractionBeforeFirstPage)} of the budget before paging.`
        : ''
    return `Burn-rate alert timeline for ${sliName} at ${targetText} across all ${scenario.windowDays} days: ${pagesPart}; ${scorecard.caughtIncidentCount} of ${scorecard.actionableIncidentCount} actionable incidents caught, ${scorecard.missedIncidentCount} missed.${delayPart}${budgetPart}`
  }

  return `Burn-rate alert timeline for ${sliName} at ${targetText} through day ${currentDay} of ${scenario.windowDays}: ${pagesPart}; ${startedActionable.length} of ${actionable.length} actionable incidents have occurred so far.`
}
