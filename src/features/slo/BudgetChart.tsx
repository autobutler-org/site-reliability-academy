import type { SloEvaluation, TrafficIncident } from '@sra/engine/slo'
import { describeChart, formatCount, formatRemainingPercent } from './format'
import styles from './SloWorkbench.module.css'

export interface BudgetChartProps {
  readonly evaluation: SloEvaluation
  readonly incidents: readonly TrafficIncident[]
  readonly currentDay: number
}

const WIDTH = 640
const HEIGHT = 220
const PAD_LEFT = 54
const PAD_RIGHT = 18
const PAD_TOP = 18
const PAD_BOTTOM = 32
const PLOT_W = WIDTH - PAD_LEFT - PAD_RIGHT
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM

const xForDay = (day: number, windowDays: number): number =>
  PAD_LEFT + (day / Math.max(1, windowDays)) * PLOT_W

export function BudgetChart({ evaluation, incidents, currentDay }: BudgetChartProps) {
  const summary = describeChart(evaluation, currentDay)
  const visibleDays = evaluation.days.slice(0, currentDay)
  const zeroBudget = evaluation.totalBudgetEvents === 0

  const fractions = visibleDays
    .map((day) => day.remainingFraction)
    .filter((value): value is number => value !== null)
  const minFraction = fractions.length > 0 ? Math.min(0, ...fractions) : 0
  const yMin = zeroBudget
    ? -Math.max(1, ...visibleDays.map((day) => day.spentEvents), 10)
    : Math.max(-1.5, Math.min(-0.2, minFraction * 1.15))
  const yMax = zeroBudget ? 0.25 * Math.abs(yMin) : 1.05

  const yForValue = (value: number): number => {
    const clamped = Math.max(yMin, Math.min(yMax, value))
    const ratio = (clamped - yMin) / Math.max(1e-9, yMax - yMin)
    return PAD_TOP + PLOT_H * (1 - ratio)
  }

  const zeroY = yForValue(0)
  const topY = zeroBudget ? zeroY : yForValue(1)

  const points: readonly { readonly day: number; readonly value: number }[] = [
    { day: 0, value: zeroBudget ? 0 : 1 },
    ...visibleDays.map((day) => ({
      day: day.day,
      value: zeroBudget ? -day.spentEvents : (day.remainingFraction ?? 0),
    })),
  ]

  const positivePoints = points.filter((point) => point.value >= 0)
  const negativeStartIndex = points.findIndex((point) => point.value < 0)
  const negativePoints =
    negativeStartIndex > 0
      ? points.slice(negativeStartIndex - 1)
      : negativeStartIndex === 0
        ? points
        : []

  const buildPath = (list: readonly { readonly day: number; readonly value: number }[]): string =>
    list
      .map((point, index) => {
        const x = xForDay(point.day, evaluation.windowDays).toFixed(1)
        const y = yForValue(point.value).toFixed(1)
        return `${index === 0 ? 'M' : 'L'} ${x} ${y}`
      })
      .join(' ')

  const exhaustedDay =
    evaluation.outcome.status !== 'within-budget' && evaluation.outcome.exhaustedDay <= currentDay
      ? evaluation.outcome.exhaustedDay
      : undefined

  const visibleIncidents = incidents.filter((incident) => incident.startDay <= currentDay)
  const hasPlannedSpends = incidents.some((incident) => incident.shape === 'planned-spend')
  const currentPoint = points[points.length - 1]
  const tickStep = evaluation.windowDays <= 35 ? 5 : 15
  const xTicks = [
    ...Array.from(
      { length: Math.floor(evaluation.windowDays / tickStep) + 1 },
      (_, idx) => idx * tickStep
    ),
    evaluation.windowDays,
  ].filter((day, index, arr) => day <= evaluation.windowDays && arr.indexOf(day) === index)

  return (
    <div className={styles.chartWrap}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className={styles.chartSvg}
        role="img"
        aria-label={summary}
      >
        {visibleIncidents.map((incident) => {
          const spanDays = Math.max(1, Math.ceil(incident.durationHours / 24))
          const startX = xForDay(incident.startDay - 0.5, evaluation.windowDays)
          const endX = xForDay(
            Math.min(evaluation.windowDays, incident.startDay - 0.5 + spanDays),
            evaluation.windowDays
          )
          const isPlanned = incident.shape === 'planned-spend'
          return (
            <g key={incident.id}>
              <rect
                x={startX}
                y={PAD_TOP}
                width={Math.max(8, endX - startX)}
                height={PLOT_H}
                className={isPlanned ? styles.plannedBand : styles.incidentBand}
              />
              <line
                x1={startX}
                y1={PAD_TOP}
                x2={startX}
                y2={PAD_TOP + PLOT_H}
                className={isPlanned ? styles.plannedRule : styles.incidentRule}
              />
            </g>
          )
        })}

        {!zeroBudget && (
          <>
            <line
              x1={PAD_LEFT}
              y1={topY}
              x2={WIDTH - PAD_RIGHT}
              y2={topY}
              className={styles.gridLine}
            />
            <text x={PAD_LEFT - 8} y={topY + 4} textAnchor="end" className={styles.axisLabel}>
              100%
            </text>
            <line
              x1={PAD_LEFT}
              y1={yForValue(0.5)}
              x2={WIDTH - PAD_RIGHT}
              y2={yForValue(0.5)}
              className={styles.gridLine}
            />
            <text
              x={PAD_LEFT - 8}
              y={yForValue(0.5) + 4}
              textAnchor="end"
              className={styles.axisLabel}
            >
              50%
            </text>
          </>
        )}

        <line
          x1={PAD_LEFT}
          y1={zeroY}
          x2={WIDTH - PAD_RIGHT}
          y2={zeroY}
          className={styles.zeroLine}
        />
        <text x={PAD_LEFT - 8} y={zeroY + 4} textAnchor="end" className={styles.zeroLabel}>
          0%
        </text>
        <text x={WIDTH - PAD_RIGHT} y={zeroY - 6} textAnchor="end" className={styles.zeroLabel}>
          {zeroBudget ? 'Zero error budget (100% target)' : '0% — budget exhausted'}
        </text>

        <line
          x1={PAD_LEFT}
          y1={PAD_TOP + PLOT_H}
          x2={WIDTH - PAD_RIGHT}
          y2={PAD_TOP + PLOT_H}
          className={styles.axisLine}
        />

        {xTicks.map((day) => {
          const x = xForDay(day, evaluation.windowDays)
          return (
            <g key={day}>
              <line
                x1={x}
                y1={PAD_TOP + PLOT_H}
                x2={x}
                y2={PAD_TOP + PLOT_H + 5}
                className={styles.axisLine}
              />
              <text x={x} y={HEIGHT - 8} textAnchor="middle" className={styles.axisLabel}>
                {day === 0 ? 'Start' : `Day ${day}`}
              </text>
            </g>
          )
        })}

        {positivePoints.length > 1 && (
          <path d={buildPath(positivePoints)} className={styles.budgetLineOk} />
        )}
        {negativePoints.length > 1 && (
          <path d={buildPath(negativePoints)} className={styles.budgetLineBreach} />
        )}

        {exhaustedDay !== undefined && (
          <g>
            <circle
              cx={xForDay(exhaustedDay, evaluation.windowDays)}
              cy={zeroY}
              r={5}
              className={styles.exhaustedMarker}
            />
            <text
              x={Math.min(WIDTH - PAD_RIGHT - 4, xForDay(exhaustedDay, evaluation.windowDays) + 8)}
              y={zeroY + 16}
              textAnchor={exhaustedDay > evaluation.windowDays - 5 ? 'end' : 'start'}
              className={styles.exhaustedLabel}
            >
              Ran out: day {exhaustedDay}
            </text>
          </g>
        )}

        {currentPoint && (
          <g>
            <line
              x1={xForDay(currentPoint.day, evaluation.windowDays)}
              y1={PAD_TOP}
              x2={xForDay(currentPoint.day, evaluation.windowDays)}
              y2={PAD_TOP + PLOT_H}
              className={styles.cursorLine}
            />
            <circle
              cx={xForDay(currentPoint.day, evaluation.windowDays)}
              cy={yForValue(currentPoint.value)}
              r={4.5}
              className={currentPoint.value < 0 ? styles.cursorPointBreach : styles.cursorPointOk}
            />
          </g>
        )}
      </svg>

      <div className={styles.chartLegend} aria-hidden="true">
        <span className={styles.legendItem}>
          <span className={styles.swatchOk} />
          Within budget (solid)
        </span>
        <span className={styles.legendItem}>
          <span className={styles.swatchBreach} />
          Overspent (dashed)
        </span>
        {hasPlannedSpends && (
          <span className={styles.legendItem}>
            <span className={styles.swatchPlanned} />
            Planned spend
          </span>
        )}
        <span className={styles.legendItem}>
          <span className={styles.swatchIncident} />
          Incident window
        </span>
      </div>

      <p className={styles.chartSummary}>{summary}</p>
      {zeroBudget && currentDay > 0 && (
        <p className={styles.note}>
          A 100% target leaves zero error budget:{' '}
          {formatCount(evaluation.days[currentDay - 1].spentEvents)} bad events so far (
          {formatRemainingPercent(null)}).
        </p>
      )}
    </div>
  )
}
