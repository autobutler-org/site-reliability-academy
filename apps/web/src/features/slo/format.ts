import {
  SLI_CATALOG,
  type BudgetPosture,
  type IncidentShape,
  type SloEvaluation,
} from '@sra/engine/slo'

export function formatTarget(target: number): string {
  const pct = target * 100
  return `${Number(pct.toFixed(4))}%`
}

export function formatAttained(fraction: number): string {
  const pct = fraction * 100
  if (pct === 100) return '100%'
  if (pct >= 99.9) return `${pct.toFixed(3)}%`
  return `${pct.toFixed(2)}%`
}

export function formatDuration(minutes: number): string {
  const sign = minutes < 0 ? '−' : ''
  const abs = Math.abs(minutes)
  if (abs === 0) return '0 min'
  if (abs < 1) return `${sign}${Math.round(abs * 60)} sec`
  if (abs < 60) return `${sign}${abs.toFixed(1)} min`
  return `${sign}${(abs / 60).toFixed(1)} hr`
}

export function formatCount(value: number): string {
  const sign = value < 0 ? '−' : ''
  return `${sign}${Math.round(Math.abs(value)).toLocaleString('en-US')}`
}

export function formatRemainingPercent(fraction: number | null): string {
  if (fraction === null) return 'No budget (100% target)'
  const pct = Math.round(fraction * 100)
  if (pct < 0) return `−${Math.abs(pct)}%`
  return `${pct}%`
}

export function incidentShapeLabel(shape: IncidentShape): string {
  switch (shape) {
    case 'hard-outage':
      return 'Hard outage'
    case 'slow-degradation':
      return 'Slow degradation'
    case 'spike':
      return 'Traffic spike'
    case 'flappy-blip':
      return 'Flappy blip'
    case 'planned-spend':
      return 'Planned spend'
    default:
      return shape satisfies never
  }
}

export function postureTone(posture: BudgetPosture): 'neutral' | 'accent' | 'success' | 'danger' {
  switch (posture) {
    case 'ready':
      return 'neutral'
    case 'healthy':
      return 'success'
    case 'caution':
      return 'accent'
    case 'exhausted':
    case 'zero-budget':
      return 'danger'
    default:
      return posture satisfies never
  }
}

export interface ReplayStatus {
  readonly label: string
  readonly tone: 'neutral' | 'accent' | 'success' | 'danger'
  readonly exhaustedOnOrBefore: number | undefined
}

export function replayStatus(evaluation: SloEvaluation, currentDay: number): ReplayStatus {
  if (currentDay === 0) {
    return {
      label:
        evaluation.totalBudgetEvents === 0
          ? 'Ready to replay · No error budget at 100%'
          : 'Ready to replay · 100% budget available',
      tone: 'neutral',
      exhaustedOnOrBefore: undefined,
    }
  }

  const day = evaluation.days[currentDay - 1]
  const exhausted =
    evaluation.outcome.status !== 'within-budget' && evaluation.outcome.exhaustedDay <= currentDay
      ? evaluation.outcome.exhaustedDay
      : undefined

  if (day.remainingEvents < 0) {
    return {
      label:
        exhausted !== undefined
          ? `Budget breached · Ran out on day ${exhausted}`
          : 'Budget breached',
      tone: 'danger',
      exhaustedOnOrBefore: exhausted,
    }
  }

  if (evaluation.totalBudgetEvents === 0) {
    return {
      label: `No bad events through day ${currentDay} (0 error budget)`,
      tone: 'success',
      exhaustedOnOrBefore: undefined,
    }
  }

  if (day.remainingEvents === 0) {
    return {
      label: `Budget exhausted exactly on day ${exhausted ?? currentDay}`,
      tone: 'accent',
      exhaustedOnOrBefore: exhausted,
    }
  }

  return {
    label: `Within budget · ${formatRemainingPercent(day.remainingFraction)} remaining`,
    tone: 'success',
    exhaustedOnOrBefore: undefined,
  }
}

export function describeChart(evaluation: SloEvaluation, currentDay: number): string {
  const sliName = SLI_CATALOG[evaluation.sli].shortLabel
  const targetText = formatTarget(evaluation.target)

  if (currentDay === 0) {
    if (evaluation.totalBudgetEvents === 0) {
      return `Error budget chart for ${sliName} at ${targetText} before replay starts. A 100% target allows zero bad events.`
    }
    return `Error budget chart for ${sliName} at ${targetText} before replay starts: 100% of the ${evaluation.windowDays}-day budget (${formatCount(evaluation.totalBudgetEvents)} bad events, ${formatDuration(evaluation.totalBudgetMinutes)}) is available.`
  }

  const day = evaluation.days[currentDay - 1]
  const visibleDays = evaluation.days.slice(0, currentDay)
  const worstDay = visibleDays.reduce(
    (worst, item) => (item.bad > worst.bad ? item : worst),
    visibleDays[0]
  )
  const status = replayStatus(evaluation, currentDay)

  if (evaluation.totalBudgetEvents === 0) {
    return `Error budget chart for ${sliName} at 100% through day ${currentDay} of ${evaluation.windowDays}: ${formatCount(day.spentEvents)} bad events recorded (${status.label.toLowerCase()}).`
  }

  const worstPart =
    worstDay.bad > 0
      ? ` Largest single-day drop was day ${worstDay.day} (${formatCount(worstDay.bad)} bad events).`
      : ''
  const exhaustedPart =
    status.exhaustedOnOrBefore !== undefined
      ? ` Budget ran out on day ${status.exhaustedOnOrBefore}.`
      : ''

  return `Error budget burn-down for ${sliName} at ${targetText} through day ${currentDay} of ${evaluation.windowDays}: started at 100%, now at ${formatRemainingPercent(day.remainingFraction)} remaining (${formatCount(day.spentEvents)} of ${formatCount(evaluation.totalBudgetEvents)} allowed bad events spent).${exhaustedPart}${worstPart}`
}
