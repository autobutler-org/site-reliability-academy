import type { BurnRateRule, BurnRateScenario, BurnRateSimulation } from '@sra/engine/burnrate'
import { incidentDurationMinutes, incidentStartMinute, MINUTES_PER_DAY } from '@sra/engine/slo'
import { describeTimeline, formatBurnRate } from './format'
import styles from './BurnRateSimulator.module.css'

export interface AlertTimelineProps {
  readonly scenario: BurnRateScenario
  readonly simulation: BurnRateSimulation
  readonly rules: readonly BurnRateRule[]
  readonly currentDay: number
}

const WIDTH = 640
const HEIGHT = 230
const PAD_LEFT = 52
const PAD_RIGHT = 18
const PAD_TOP = 22
const PAD_BOTTOM = 32
const PLOT_W = WIDTH - PAD_LEFT - PAD_RIGHT
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM
const Y_MAX_BURN = 250

const scaleY = (burnRate: number): number => {
  const safe = Number.isFinite(burnRate) ? Math.max(0, Math.min(Y_MAX_BURN, burnRate)) : Y_MAX_BURN
  const ratio = Math.log10(1 + safe) / Math.log10(1 + Y_MAX_BURN)
  return PAD_TOP + PLOT_H * (1 - ratio)
}

const xForMinute = (minute: number, totalMinutes: number): number =>
  PAD_LEFT + (Math.max(0, Math.min(totalMinutes, minute)) / Math.max(1, totalMinutes)) * PLOT_W

const Y_TICKS = [0, 1, 6, 14.4, 50, 200] as const

export function AlertTimeline({ scenario, simulation, rules, currentDay }: AlertTimelineProps) {
  const enabledRules = rules.filter((rule) => rule.enabled && rule.burnRateThreshold > 0)
  const summary = describeTimeline(scenario, simulation, currentDay, enabledRules.length)
  const totalMinutes = scenario.windowDays * MINUTES_PER_DAY
  const visibleEndMinute = currentDay * MINUTES_PER_DAY

  const visiblePoints = simulation.timeline.filter((point) => point.startMinute < visibleEndMinute)
  const visiblePages = simulation.pages.filter((page) => page.firedAtMinute <= visibleEndMinute)
  const visibleIncidents = scenario.incidents.filter((inc) => inc.startDay <= currentDay)

  const uniqueThresholds = [...new Set(enabledRules.map((rule) => rule.burnRateThreshold))].sort(
    (a, b) => a - b
  )

  const pathD = visiblePoints
    .map((point, index) => {
      const midMinute = (point.startMinute + point.endMinute) / 2
      const x = xForMinute(midMinute, totalMinutes).toFixed(1)
      const y = scaleY(point.peakBurnRate).toFixed(1)
      return `${index === 0 ? 'M' : 'L'} ${x} ${y}`
    })
    .join(' ')

  const tickStep = scenario.windowDays <= 14 ? 2 : 5
  const xTicks: number[] = [0]
  for (let day = tickStep; day < scenario.windowDays; day += tickStep) {
    xTicks.push(day)
  }
  xTicks.push(scenario.windowDays)

  return (
    <div className={styles.timelineWrap}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className={styles.timelineSvg}
        role="img"
        aria-label={summary}
      >
        {visibleIncidents.map((incident) => {
          const startMin = incidentStartMinute(incident)
          const endMin = Math.min(totalMinutes, startMin + incidentDurationMinutes(incident))
          const startX = xForMinute(startMin, totalMinutes)
          const endX = xForMinute(endMin, totalMinutes)
          const bandW = Math.max(8, endX - startX)
          return (
            <g key={incident.id}>
              <rect
                x={startX}
                y={PAD_TOP}
                width={bandW}
                height={PLOT_H}
                className={incident.actionable ? styles.incidentBand : styles.blipBand}
              />
              <line
                x1={startX}
                y1={PAD_TOP}
                x2={startX}
                y2={PAD_TOP + PLOT_H}
                className={incident.actionable ? styles.incidentRule : styles.blipRule}
              />
              <text
                x={Math.min(WIDTH - PAD_RIGHT - 4, startX + 3)}
                y={PAD_TOP + 11}
                textAnchor={startX > WIDTH - 95 ? 'end' : 'start'}
                className={styles.bandLabel}
              >
                {incident.actionable
                  ? incident.shape === 'hard-outage'
                    ? 'Outage'
                    : 'Slow burn'
                  : 'Blip'}
              </text>
            </g>
          )
        })}

        {Y_TICKS.map((tick) => {
          const y = scaleY(tick)
          return (
            <g key={tick}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={WIDTH - PAD_RIGHT}
                y2={y}
                className={styles.gridLine}
              />
              <text x={PAD_LEFT - 7} y={y + 4} textAnchor="end" className={styles.axisLabel}>
                {formatBurnRate(tick)}
              </text>
            </g>
          )
        })}

        {uniqueThresholds.map((threshold) => {
          const y = scaleY(threshold)
          return (
            <g key={threshold}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={WIDTH - PAD_RIGHT}
                y2={y}
                className={styles.thresholdLine}
              />
              <text
                x={WIDTH - PAD_RIGHT}
                y={y - 4}
                textAnchor="end"
                className={styles.thresholdLabel}
              >
                {formatBurnRate(threshold)} rule
              </text>
            </g>
          )
        })}

        <line
          x1={PAD_LEFT}
          y1={PAD_TOP + PLOT_H}
          x2={WIDTH - PAD_RIGHT}
          y2={PAD_TOP + PLOT_H}
          className={styles.axisLine}
        />

        {xTicks.map((day) => {
          const x = xForMinute(day * MINUTES_PER_DAY, totalMinutes)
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

        {visiblePoints.length > 1 && <path d={pathD} className={styles.burnRateLine} />}

        {visiblePages.map((page, index) => {
          const x = xForMinute(page.firedAtMinute, totalMinutes)
          const y = scaleY(page.burnRate)
          const isCaught = page.classification.kind === 'caught'
          const markerY = Math.max(PAD_TOP + 12, Math.min(PAD_TOP + PLOT_H - 10, y))
          return (
            <g key={page.id}>
              <line
                x1={x}
                y1={markerY}
                x2={x}
                y2={PAD_TOP + PLOT_H}
                className={isCaught ? styles.caughtStem : styles.noiseStem}
              />
              {isCaught ? (
                <circle cx={x} cy={markerY} r={5} className={styles.caughtMarker} />
              ) : (
                <polygon
                  points={`${x},${markerY - 6} ${x - 5.5},${markerY + 4.5} ${x + 5.5},${markerY + 4.5}`}
                  className={styles.noiseMarker}
                />
              )}
              {visiblePages.length <= 12 && (
                <text
                  x={x}
                  y={Math.max(PAD_TOP + 9, markerY - 8)}
                  textAnchor="middle"
                  className={isCaught ? styles.caughtLabel : styles.noiseLabel}
                >
                  {isCaught ? `P${index + 1}` : `N${index + 1}`}
                </text>
              )}
            </g>
          )
        })}

        {currentDay > 0 && currentDay < scenario.windowDays && (
          <line
            x1={xForMinute(visibleEndMinute, totalMinutes)}
            y1={PAD_TOP}
            x2={xForMinute(visibleEndMinute, totalMinutes)}
            y2={PAD_TOP + PLOT_H}
            className={styles.cursorLine}
          />
        )}
      </svg>

      <div className={styles.timelineLegend} aria-hidden="true">
        <span className={styles.legendItem}>
          <span className={styles.swatchCurve} />
          Peak burn rate (log scale)
        </span>
        <span className={styles.legendItem}>
          <span className={styles.swatchThreshold} />
          Rule threshold
        </span>
        <span className={styles.legendItem}>
          <span className={styles.swatchCaught} />
          Caught page (circle)
        </span>
        <span className={styles.legendItem}>
          <span className={styles.swatchNoise} />
          Noise page (triangle)
        </span>
        <span className={styles.legendItem}>
          <span className={styles.swatchIncident} />
          Actionable incident
        </span>
        <span className={styles.legendItem}>
          <span className={styles.swatchBlip} />
          Flappy blip
        </span>
      </div>

      <p className={styles.timelineSummary}>{summary}</p>
    </div>
  )
}
