import { useCallback, useId, useMemo, useReducer } from 'react'

import {
  evaluateGoal,
  LONG_WINDOW_OPTIONS,
  MAX_RULES,
  reduceSimulator,
  SHORT_WINDOW_OPTIONS,
  simulateBurnRateAlerts,
  startSimulator,
  windowBudgetConsumptionFraction,
  type BurnRateScenario,
  type SimulatorAction,
  type SimulatorState,
} from '@sra/engine/burnrate'
import {
  allowedBadFraction,
  generatePeriod,
  incidentDurationMinutes,
  MINUTES_PER_DAY,
  SLI_CATALOG,
} from '@sra/engine/slo'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading, Table } from '../../ui'
import { useReplayTimer } from '../slo/useReplayTimer'
import { AlertTimeline } from './AlertTimeline'
import {
  formatBudgetPercent,
  formatBurnRate,
  formatDelay,
  formatErrorRatePercent,
  formatIncidentStart,
  formatNoiseBreakdown,
  formatTarget,
  formatTimestamp,
  formatWindow,
  incidentShapeLabel,
  noiseReasonLabel,
} from './format'
import styles from './BurnRateSimulator.module.css'

export interface BurnRateSimulatorProps {
  readonly scenario: BurnRateScenario
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly stepIntervalMs?: number
  readonly onGoalMet?: (result: {
    readonly scenarioId: string
    readonly seed: number
    readonly checksAttempted: number
  }) => void
}

const DEFAULT_STEP_MS = 180

export function BurnRateSimulator({
  scenario,
  initialSeed,
  newSeed,
  stepIntervalMs = DEFAULT_STEP_MS,
  onGoalMet,
}: BurnRateSimulatorProps) {
  const baseSeed = initialSeed ?? scenario.seed
  const [state, dispatch] = useReducer(
    (current: SimulatorState, action: SimulatorAction) =>
      reduceSimulator(scenario, current, action),
    baseSeed,
    (seed) => startSimulator(scenario, seed)
  )

  const period = useMemo(
    () => generatePeriod(scenario, state.seed, scenario.bucketMinutes),
    [scenario, state.seed]
  )
  const simulation = useMemo(
    () => simulateBurnRateAlerts(period, scenario.slo, state.rules, scenario.incidents),
    [period, scenario.slo, state.rules, scenario.incidents]
  )
  const liveGoal = useMemo(
    () => evaluateGoal(scenario, state.rules, simulation),
    [scenario, state.rules, simulation]
  )

  const handleTick = useCallback(() => {
    dispatch({ type: 'tick' })
  }, [])

  useReplayTimer(state.playing, stepIntervalMs, handleTick)

  const idPrefix = useId()
  const sliderId = `${idPrefix}-day`
  const activeSli = SLI_CATALOG[scenario.slo.sli]
  const allowedFraction = allowedBadFraction(scenario.slo.target)
  const visibleEndMinute = state.currentDay * MINUTES_PER_DAY
  const visiblePages = simulation.pages.filter((page) => page.firedAtMinute <= visibleEndMinute)
  const visibleCaught = visiblePages.filter((page) => page.classification.kind === 'caught').length
  const visibleNoise = visiblePages.length - visibleCaught
  const isFullReplay = state.currentDay >= scenario.windowDays

  const visibleNoiseBreakdown = visiblePages.reduce(
    (acc, page) => {
      if (page.classification.kind !== 'noise') return acc
      switch (page.classification.reason) {
        case 'no-incident':
          return { ...acc, noIncident: acc.noIncident + 1 }
        case 'non-actionable-blip':
          return { ...acc, nonActionableBlip: acc.nonActionableBlip + 1 }
        case 'duplicate-incident':
          return { ...acc, duplicateIncident: acc.duplicateIncident + 1 }
        case 'stale-after-incident':
          return { ...acc, staleAfterIncident: acc.staleAfterIncident + 1 }
        default:
          return page.classification.reason satisfies never
      }
    },
    { noIncident: 0, nonActionableBlip: 0, duplicateIncident: 0, staleAfterIncident: 0 }
  )

  const statusBadge =
    state.currentDay === 0
      ? { tone: 'neutral' as const, label: 'Ready to replay' }
      : isFullReplay && liveGoal.met
        ? { tone: 'success' as const, label: 'Target met on replay' }
        : visibleNoise > 0
          ? {
              tone: 'danger' as const,
              label: `${visiblePages.length} ${visiblePages.length === 1 ? 'page' : 'pages'} · ${visibleNoise} noise`,
            }
          : {
              tone: 'accent' as const,
              label: `${visiblePages.length} ${visiblePages.length === 1 ? 'page' : 'pages'} · 0 noise`,
            }

  function handleCheckGoal() {
    const next = reduceSimulator(scenario, state, { type: 'checkGoal' })
    dispatch({ type: 'checkGoal' })
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({
        scenarioId: scenario.id,
        seed: next.seed,
        checksAttempted: next.checksAttempted,
      })
    }
  }

  const incidentRows = scenario.incidents.map((incident) => {
    const started = incident.startDay <= state.currentDay
    const durationMin = incidentDurationMinutes(incident)

    if (!incident.actionable) {
      const blipPages = visiblePages.filter(
        (page) =>
          page.classification.kind === 'noise' && page.classification.incidentId === incident.id
      ).length
      const statusCell = !started ? (
        <Badge tone="neutral">Pending (Day {incident.startDay})</Badge>
      ) : blipPages === 0 ? (
        <Badge tone="success">Ignored (0 pages)</Badge>
      ) : (
        <Badge tone="danger">
          Noisy ({blipPages} {blipPages === 1 ? 'page' : 'pages'})
        </Badge>
      )
      return {
        id: incident.id,
        cells: {
          incident: incident.title,
          type: `${incidentShapeLabel(incident.shape)} (non-actionable)`,
          when: `${formatIncidentStart(incident)} · ${formatDelay(durationMin)}`,
          status: statusCell,
          delay: 'Should not page',
          budget: 'Minor blip',
        },
      }
    }

    const result = simulation.scorecard.incidentResults.find(
      (item) => item.incidentId === incident.id
    )
    const targetText =
      incident.maxDelayMinutes !== null ? `≤ ${formatDelay(incident.maxDelayMinutes)}` : 'Any'

    if (!started || !result) {
      return {
        id: incident.id,
        cells: {
          incident: incident.title,
          type: `${incidentShapeLabel(incident.shape)} (actionable)`,
          when: `${formatIncidentStart(incident)} · ${formatDelay(durationMin)}`,
          status: <Badge tone="neutral">Pending (Day {incident.startDay})</Badge>,
          delay: `Target ${targetText}`,
          budget: '—',
        },
      }
    }

    if (result.status === 'caught' && result.firstPageMinute <= visibleEndMinute) {
      const dupSuffix = result.duplicatePages > 0 ? ` (+${result.duplicatePages} duplicate)` : ''
      const resetSuffix =
        scenario.goal.maxResetLagMinutes !== undefined
          ? ` · reset ${formatDelay(result.resetLagMinutes)}`
          : ''
      return {
        id: incident.id,
        cells: {
          incident: incident.title,
          type: `${incidentShapeLabel(incident.shape)} (actionable)`,
          when: `${formatIncidentStart(incident)} · ${formatDelay(durationMin)}`,
          status: result.withinDelayTarget ? (
            <Badge tone="success">Caught on time</Badge>
          ) : (
            <Badge tone="danger">Caught late</Badge>
          ),
          delay: `${formatDelay(result.delayMinutes)} (target ${targetText})${dupSuffix}${resetSuffix}`,
          budget: `${formatBudgetPercent(result.incidentBudgetBeforePageFraction)} before page`,
        },
      }
    }

    return {
      id: incident.id,
      cells: {
        incident: incident.title,
        type: `${incidentShapeLabel(incident.shape)} (actionable)`,
        when: `${formatIncidentStart(incident)} · ${formatDelay(durationMin)}`,
        status: isFullReplay ? (
          <Badge tone="danger">Missed</Badge>
        ) : (
          <Badge tone="accent">Not paged yet</Badge>
        ),
        delay: `Target ${targetText}`,
        budget: `${formatBudgetPercent(result.totalIncidentBudgetFraction)} total burn`,
      },
    }
  })

  const pageRows = visiblePages.map((page, index) => {
    const incidentTitle =
      page.classification.incidentId !== undefined
        ? (scenario.incidents.find((inc) => inc.id === page.classification.incidentId)?.title ??
          page.classification.incidentId)
        : 'Quiet background traffic'

    const outcomeBadge =
      page.classification.kind === 'caught' ? (
        <Badge tone="success">Caught incident</Badge>
      ) : (
        <Badge tone="danger">Noise: {noiseReasonLabel(page.classification.reason)}</Badge>
      )

    const detail =
      page.classification.kind === 'caught'
        ? `${incidentTitle} (+${formatDelay(page.classification.delayMinutes)}, ${formatBudgetPercent(page.classification.incidentBudgetBeforePageFraction)} budget spent)`
        : incidentTitle

    return {
      id: page.id,
      cells: {
        page: `#${index + 1}`,
        when: formatTimestamp(page.day, page.hour, page.minute),
        outcome: outcomeBadge,
        rules: page.triggerRuleNames.join(', '),
        burnRate: formatBurnRate(page.burnRate),
        duration: formatDelay(page.durationMinutes),
        context: detail,
      },
    }
  })

  return (
    <div className={styles.simulator}>
      <Card as="section" aria-label={scenario.title}>
        <div className={styles.headerRow}>
          <div>
            <Heading level={2} size="lg">
              {scenario.title}
            </Heading>
            <p className={styles.description}>{scenario.description}</p>
          </div>
          <div className={styles.badges}>
            <Badge tone="neutral">
              {scenario.product} · {activeSli.shortLabel} {formatTarget(scenario.slo.target)}
            </Badge>
            <Badge tone={state.goalMet ? 'success' : 'accent'}>
              {state.goalMet ? 'Goal met' : 'In progress'}
            </Badge>
          </div>
        </div>
        {scenario.lines.length > 0 && (
          <ul className={styles.messages} aria-label="Team notes">
            {scenario.lines.map((line) => {
              const who = characters[line.speaker]
              return (
                <li key={line.text} className={styles.message}>
                  <strong>{who?.name ?? line.speaker}:</strong> {line.text}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card as="section" aria-label="Burn-rate alert rules">
        <div className={styles.sectionHeader}>
          <div>
            <Heading level={3} size="md">
              1. Tune burn-rate alert rules
            </Heading>
            <p className={styles.note}>
              Enabled rules are combined with OR. Each rule fires when burn rate exceeds its
              threshold across the long window (and the short window, if set).
            </p>
          </div>
          <div className={styles.buttonGroup}>
            <Button
              variant="secondary"
              size="small"
              disabled={state.rules.length >= MAX_RULES}
              onClick={() => dispatch({ type: 'addRule' })}
            >
              Add alert rule
            </Button>
            <Button
              variant="secondary"
              size="small"
              onClick={() => dispatch({ type: 'resetRules' })}
            >
              Reset rules
            </Button>
          </div>
        </div>

        {state.rules.length === 0 ? (
          <p className={styles.note}>
            No alert rules configured. Add a rule to start paging on error budget burn.
          </p>
        ) : (
          <div className={styles.ruleList}>
            {state.rules.map((rule) => {
              const validShortOptions = SHORT_WINDOW_OPTIONS.filter(
                (minutes) => minutes < rule.longWindowMinutes
              )
              const budgetInWindow = windowBudgetConsumptionFraction(
                rule.longWindowMinutes,
                rule.burnRateThreshold,
                scenario.slo.windowDays
              )
              const errorThreshold = rule.burnRateThreshold * allowedFraction
              const longId = `${idPrefix}-${rule.id}-long`
              const shortId = `${idPrefix}-${rule.id}-short`
              const thresholdId = `${idPrefix}-${rule.id}-threshold`
              const enabledId = `${idPrefix}-${rule.id}-enabled`

              return (
                <fieldset key={rule.id} className={styles.ruleCard}>
                  <legend className={styles.ruleLegend}>{rule.name}</legend>
                  <div className={styles.ruleHeader}>
                    <label htmlFor={enabledId} className={styles.checkboxLabel}>
                      <input
                        id={enabledId}
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(event) =>
                          dispatch({
                            type: 'updateRule',
                            ruleId: rule.id,
                            patch: { enabled: event.target.checked },
                          })
                        }
                      />
                      <span>Enabled</span>
                    </label>
                    <div className={styles.ruleMetaBadges}>
                      <Badge
                        tone={
                          !rule.enabled
                            ? 'neutral'
                            : rule.shortWindowMinutes !== null
                              ? 'accent'
                              : 'neutral'
                        }
                      >
                        {!rule.enabled
                          ? 'Disabled'
                          : rule.shortWindowMinutes !== null
                            ? 'Multi-window'
                            : 'Single window'}
                      </Badge>
                      <Button
                        variant="secondary"
                        size="small"
                        aria-label={`Remove ${rule.name}`}
                        onClick={() => dispatch({ type: 'removeRule', ruleId: rule.id })}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>

                  <div className={styles.ruleControls}>
                    <div className={styles.controlField}>
                      <label htmlFor={longId} className={styles.controlLabel}>
                        Long window
                      </label>
                      <select
                        id={longId}
                        className={styles.select}
                        value={String(rule.longWindowMinutes)}
                        onChange={(event) =>
                          dispatch({
                            type: 'updateRule',
                            ruleId: rule.id,
                            patch: { longWindowMinutes: Number(event.target.value) },
                          })
                        }
                      >
                        {LONG_WINDOW_OPTIONS.map((minutes) => (
                          <option key={minutes} value={String(minutes)}>
                            {formatWindow(minutes)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className={styles.controlField}>
                      <label htmlFor={shortId} className={styles.controlLabel}>
                        Short window
                      </label>
                      <select
                        id={shortId}
                        className={styles.select}
                        value={
                          rule.shortWindowMinutes === null
                            ? 'none'
                            : String(rule.shortWindowMinutes)
                        }
                        onChange={(event) =>
                          dispatch({
                            type: 'updateRule',
                            ruleId: rule.id,
                            patch: {
                              shortWindowMinutes:
                                event.target.value === 'none' ? null : Number(event.target.value),
                            },
                          })
                        }
                      >
                        <option value="none">None (single window)</option>
                        {validShortOptions.map((minutes) => (
                          <option key={minutes} value={String(minutes)}>
                            {formatWindow(minutes)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className={styles.controlField}>
                      <label htmlFor={thresholdId} className={styles.controlLabel}>
                        Burn-rate threshold (×)
                      </label>
                      <input
                        id={thresholdId}
                        type="number"
                        className={styles.numberInput}
                        min={0.5}
                        max={200}
                        step={0.1}
                        value={rule.burnRateThreshold}
                        onChange={(event) => {
                          const parsed = Number(event.target.value)
                          if (Number.isFinite(parsed) && parsed > 0) {
                            dispatch({
                              type: 'updateRule',
                              ruleId: rule.id,
                              patch: { burnRateThreshold: parsed },
                            })
                          }
                        }}
                      />
                    </div>
                  </div>

                  <p className={styles.ruleMath}>
                    Triggers at <strong>{formatErrorRatePercent(errorThreshold)}</strong> bad-event
                    rate ({formatBudgetPercent(budgetInWindow)} of the {scenario.slo.windowDays}-day
                    budget over {formatWindow(rule.longWindowMinutes)})
                    {rule.shortWindowMinutes !== null
                      ? ` · short window is 1/${Math.round(rule.longWindowMinutes / rule.shortWindowMinutes)} of long window`
                      : ' · no short window confirmation'}
                    .
                  </p>
                </fieldset>
              )
            })}
          </div>
        )}
      </Card>

      <Card as="section" aria-label="Replay and alert scorecard">
        <div className={styles.sectionHeader}>
          <Heading level={3} size="md">
            2. Replay {scenario.windowDays} days &amp; count pages
          </Heading>
          <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
        </div>

        <div className={styles.replayBar}>
          <div className={styles.buttonGroup}>
            <Button
              variant="primary"
              size="small"
              onClick={() => dispatch({ type: 'setPlaying', playing: !state.playing })}
            >
              {state.playing ? 'Pause' : isFullReplay ? 'Replay' : 'Play'}
            </Button>
            <Button
              variant="secondary"
              size="small"
              disabled={state.currentDay <= 0}
              onClick={() => dispatch({ type: 'stepDay', delta: -1 })}
            >
              Previous day
            </Button>
            <Button
              variant="secondary"
              size="small"
              disabled={isFullReplay}
              onClick={() => dispatch({ type: 'stepDay', delta: 1 })}
            >
              Next day
            </Button>
            <Button
              variant="secondary"
              size="small"
              disabled={isFullReplay}
              onClick={() => dispatch({ type: 'setDay', day: scenario.windowDays })}
            >
              Replay full period
            </Button>
            <Button
              variant="secondary"
              size="small"
              disabled={state.currentDay === 0 && !state.playing}
              onClick={() => dispatch({ type: 'setDay', day: 0 })}
            >
              Reset replay
            </Button>
            {newSeed && (
              <Button
                variant="secondary"
                size="small"
                onClick={() => dispatch({ type: 'reseed', seed: newSeed() })}
              >
                New period
              </Button>
            )}
            {state.seed !== baseSeed && (
              <Button
                variant="secondary"
                size="small"
                onClick={() => dispatch({ type: 'reseed', seed: baseSeed })}
              >
                Original period
              </Button>
            )}
          </div>

          <div className={styles.scrubber}>
            <label htmlFor={sliderId} className={styles.scrubberLabel}>
              Day {state.currentDay} of {scenario.windowDays}
            </label>
            <input
              id={sliderId}
              type="range"
              min={0}
              max={scenario.windowDays}
              step={1}
              value={state.currentDay}
              aria-valuetext={
                state.currentDay === 0
                  ? `Before replay starts (day 0 of ${scenario.windowDays})`
                  : `Day ${state.currentDay} of ${scenario.windowDays}, ${statusBadge.label}`
              }
              onChange={(event) => dispatch({ type: 'setDay', day: Number(event.target.value) })}
              className={styles.rangeInput}
            />
          </div>
        </div>

        <dl className={styles.metrics}>
          <div className={styles.metric}>
            <dt>Total pages fired</dt>
            <dd>
              {state.currentDay === 0
                ? '—'
                : `${visiblePages.length} (${visibleCaught} caught, ${visibleNoise} noise)`}
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>Actionable incidents caught</dt>
            <dd>
              {simulation.scorecard.actionableIncidentCount === 0
                ? '0 (quiet period)'
                : state.currentDay === 0
                  ? `0 of ${simulation.scorecard.actionableIncidentCount}`
                  : `${visibleCaught} of ${simulation.scorecard.actionableIncidentCount}`}
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>Noise breakdown</dt>
            <dd>{state.currentDay === 0 ? '—' : formatNoiseBreakdown(visibleNoiseBreakdown)}</dd>
          </div>
          <div className={styles.metric}>
            <dt>Worst detection delay</dt>
            <dd>
              {isFullReplay && simulation.scorecard.maxDelayMinutes !== null
                ? formatDelay(simulation.scorecard.maxDelayMinutes)
                : '—'}
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>Budget gone before 1st page</dt>
            <dd>
              {isFullReplay && simulation.scorecard.maxBudgetFractionBeforeFirstPage !== null
                ? formatBudgetPercent(simulation.scorecard.maxBudgetFractionBeforeFirstPage)
                : '—'}
            </dd>
          </div>
        </dl>

        <AlertTimeline
          scenario={scenario}
          simulation={simulation}
          rules={state.rules}
          currentDay={state.currentDay}
        />

        {incidentRows.length > 0 && (
          <div className={styles.tableSection}>
            <Heading level={4} size="sm">
              Incident scorecard
            </Heading>
            <Table
              caption={`Incident detection scorecard for ${scenario.title}`}
              rowHeader="incident"
              columns={[
                { id: 'incident', header: 'Incident' },
                { id: 'type', header: 'Shape' },
                { id: 'when', header: 'Start & duration' },
                { id: 'status', header: 'Alert outcome' },
                { id: 'delay', header: 'Detection delay' },
                { id: 'budget', header: 'Error budget impact' },
              ]}
              rows={incidentRows}
            />
          </div>
        )}

        <details className={styles.details}>
          <summary className={styles.detailsSummary}>
            Fired pages log ({pageRows.length} {pageRows.length === 1 ? 'page' : 'pages'} through
            day {state.currentDay})
          </summary>
          {pageRows.length === 0 ? (
            <p className={styles.note}>
              {state.currentDay === 0
                ? 'Replay the period to inspect individual pages.'
                : 'No pages fired through this day.'}
            </p>
          ) : (
            <Table
              caption={`Fired pages through day ${state.currentDay}`}
              rowHeader="page"
              columns={[
                { id: 'page', header: 'Page' },
                { id: 'when', header: 'Fired at' },
                { id: 'outcome', header: 'Classification' },
                { id: 'rules', header: 'Triggered by' },
                { id: 'burnRate', header: 'Burn rate', align: 'end' },
                { id: 'duration', header: 'Firing time', align: 'end' },
                { id: 'context', header: 'Context' },
              ]}
              rows={pageRows}
            />
          )}
        </details>
      </Card>

      <Card as="section" aria-label="Check goal">
        <div className={styles.sectionHeader}>
          <Heading level={3} size="md">
            3. Check your alert rule set
          </Heading>
          <Button variant="primary" onClick={handleCheckGoal}>
            Replay &amp; check goal
          </Button>
        </div>
        <p className={styles.goalPrompt}>{scenario.goal.prompt}</p>

        {state.lastGoalCheck && (
          <ul className={styles.criteriaList} aria-label="Goal criteria">
            {state.lastGoalCheck.criteria.map((criterion) => (
              <li key={criterion.id} className={styles.criterionItem}>
                <Badge tone={criterion.passed ? 'success' : 'danger'}>
                  {criterion.passed ? 'Pass' : 'Not met'}
                </Badge>
                <div>
                  <strong>{criterion.label}</strong>
                  <p className={styles.note}>{criterion.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {state.lastGoalCheck && (
            <p
              className={
                state.lastGoalCheck.met ? styles.feedbackCorrect : styles.feedbackIncorrect
              }
            >
              {state.lastGoalCheck.summary}
            </p>
          )}
        </div>
      </Card>
    </div>
  )
}
