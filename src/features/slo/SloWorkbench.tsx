import { useCallback, useId, useMemo, useReducer, useState } from 'react'

import {
  allowedBadFraction,
  budgetNextStep,
  evaluateSlo,
  generateMonth,
  MINUTES_PER_DAY,
  reduceWorkbench,
  SLI_CATALOG,
  startWorkbench,
  summarizeSpend,
  type GoalAnswer,
  type SloScenario,
  type WorkbenchAction,
  type WorkbenchState,
} from '@sra/engine/slo'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading, Table } from '../../ui'
import { BudgetChart } from './BudgetChart'
import {
  formatAttained,
  formatCount,
  formatDuration,
  formatRemainingPercent,
  formatTarget,
  incidentShapeLabel,
  postureTone,
  replayStatus,
} from './format'
import styles from './SloWorkbench.module.css'
import { useReplayTimer } from './useReplayTimer'

export interface SloWorkbenchProps {
  readonly scenario: SloScenario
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

export function SloWorkbench({
  scenario,
  initialSeed,
  newSeed,
  stepIntervalMs = DEFAULT_STEP_MS,
  onGoalMet,
}: SloWorkbenchProps) {
  const baseSeed = initialSeed ?? scenario.seed
  const [state, dispatch] = useReducer(
    (current: WorkbenchState, action: WorkbenchAction) =>
      reduceWorkbench(scenario, current, action),
    baseSeed,
    (seed) => startWorkbench(scenario, seed)
  )

  const month = useMemo(
    () => generateMonth(scenario, state.seed, state.disabledEventIds),
    [scenario, state.seed, state.disabledEventIds]
  )
  const evaluation = useMemo(
    () => evaluateSlo(month, state.sli, state.target),
    [month, state.sli, state.target]
  )

  const handleTick = useCallback(() => {
    dispatch({ type: 'tick' })
  }, [])

  useReplayTimer(state.playing, stepIntervalMs, handleTick)

  const sliGroupName = useId()
  const targetGroupName = useId()
  const sliderId = useId()
  const daySelectId = useId()
  const goalTargetGroupName = useId()

  const [selectedDayAnswer, setSelectedDayAnswer] = useState<string>('')
  const [selectedTargetAnswer, setSelectedTargetAnswer] = useState<number | undefined>(undefined)

  const period = scenario.periodLabel ?? 'month'
  const periodTitle = period === 'quarter' ? 'Quarter' : 'Month'
  const status = replayStatus(evaluation, state.currentDay)
  const currentDayRow = state.currentDay > 0 ? evaluation.days[state.currentDay - 1] : undefined
  const activeSli = SLI_CATALOG[state.sli]
  const visibleIncidents = month.incidents.filter((inc) => inc.startDay <= state.currentDay)
  const optionalSpends = scenario.incidents.filter((inc) => inc.optional)
  const hasPlannedSpends = scenario.incidents.some((inc) => inc.shape === 'planned-spend')
  const windowMinutes = scenario.windowDays * MINUTES_PER_DAY
  const nextStep = scenario.showBudgetPosture
    ? budgetNextStep(evaluation, state.currentDay, period)
    : undefined
  const spendBreakdown =
    scenario.showBudgetPosture && state.currentDay > 0
      ? summarizeSpend(month, evaluation, state.currentDay)
      : undefined

  const goalNeedsSwitch =
    (scenario.goal.kind === 'exhaustionDay'
      ? state.sli !== scenario.goal.sli || state.target !== scenario.goal.target
      : state.sli !== scenario.goal.sli) || state.disabledEventIds.length > 0

  function submitGoal() {
    let answer: GoalAnswer | undefined
    if (scenario.goal.kind === 'exhaustionDay') {
      if (selectedDayAnswer === '') return
      answer = {
        kind: 'exhaustionDay',
        day: selectedDayAnswer === 'none' ? null : Number(selectedDayAnswer),
      }
    } else {
      if (selectedTargetAnswer === undefined) return
      answer = { kind: 'tightestTarget', target: selectedTargetAnswer }
    }

    const next = reduceWorkbench(scenario, state, { type: 'checkGoal', answer })
    dispatch({ type: 'checkGoal', answer })
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({
        scenarioId: scenario.id,
        seed: next.seed,
        checksAttempted: next.checksAttempted,
      })
    }
  }

  function applyGoalSettings() {
    dispatch({ type: 'selectSli', sli: scenario.goal.sli })
    if (scenario.goal.kind === 'exhaustionDay') {
      dispatch({ type: 'selectTarget', target: scenario.goal.target })
    }
    if (state.disabledEventIds.length > 0) {
      dispatch({ type: 'restoreEvents' })
    }
  }

  function handleReseed(seed: number) {
    setSelectedDayAnswer('')
    setSelectedTargetAnswer(undefined)
    dispatch({ type: 'reseed', seed })
  }

  const tableRows = evaluation.days.slice(0, state.currentDay).map((day) => ({
    id: String(day.day),
    cells: {
      day: `Day ${day.day}`,
      valid: formatCount(day.valid),
      bad: formatCount(day.bad),
      spent: formatCount(day.spentEvents),
      remaining:
        day.remainingFraction === null
          ? formatCount(day.remainingEvents)
          : `${formatRemainingPercent(day.remainingFraction)} (${formatCount(day.remainingEvents)})`,
      incidents:
        day.incidents.length > 0
          ? day.incidents
              .map((id) => month.incidents.find((inc) => inc.id === id)?.title ?? id)
              .join(', ')
          : 'Background only',
    },
  }))

  return (
    <div className={styles.workbench}>
      <Card as="section" aria-label={scenario.title}>
        <div className={styles.headerRow}>
          <div>
            <Heading level={2} size="lg">
              {scenario.title}
            </Heading>
            <p className={styles.description}>{scenario.description}</p>
          </div>
          <div className={styles.badges}>
            <Badge tone="neutral">{scenario.product}</Badge>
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

      <Card as="section" aria-label="SLO settings">
        <div className={styles.controlsGrid}>
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>1. Pick an SLI</legend>
            <div className={styles.optionList}>
              {scenario.slis.map((id) => {
                const def = SLI_CATALOG[id]
                const checked = state.sli === id
                return (
                  <label
                    key={id}
                    className={checked ? styles.optionCardSelected : styles.optionCard}
                  >
                    <input
                      type="radio"
                      name={sliGroupName}
                      value={id}
                      checked={checked}
                      onChange={() => dispatch({ type: 'selectSli', sli: id })}
                    />
                    <span className={styles.optionBody}>
                      <span className={styles.optionTitle}>{def.label}</span>
                      <span className={styles.optionMeta}>
                        Good: {def.goodDescription}. Valid: {def.validDescription}.
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>
              2. Set a target ({scenario.windowDays}-day window)
            </legend>
            <div className={styles.targetGrid}>
              {scenario.targets.map((target) => {
                const checked = state.target === target
                const allowedMinutes = allowedBadFraction(target) * windowMinutes
                return (
                  <label
                    key={target}
                    className={checked ? styles.targetCardSelected : styles.targetCard}
                  >
                    <input
                      type="radio"
                      name={targetGroupName}
                      value={String(target)}
                      checked={checked}
                      onChange={() => dispatch({ type: 'selectTarget', target })}
                    />
                    <span className={styles.optionBody}>
                      <span className={styles.optionTitle}>{formatTarget(target)}</span>
                      <span className={styles.optionMeta}>
                        {allowedMinutes === 0 ? '0 min budget' : formatDuration(allowedMinutes)}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          {optionalSpends.length > 0 && (
            <fieldset className={styles.fieldset}>
              <legend className={styles.legend}>Planned spends this {period}</legend>
              <div className={styles.optionList}>
                {optionalSpends.map((event) => {
                  const scheduled = !state.disabledEventIds.includes(event.id)
                  return (
                    <label
                      key={event.id}
                      className={scheduled ? styles.optionCardSelected : styles.optionCard}
                    >
                      <input
                        type="checkbox"
                        checked={scheduled}
                        onChange={() => dispatch({ type: 'toggleEvent', eventId: event.id })}
                      />
                      <span className={styles.optionBody}>
                        <span className={styles.optionTitle}>
                          {event.title} (Day {event.startDay})
                        </span>
                        <span className={styles.optionMeta}>
                          {scheduled
                            ? 'Scheduled — spends error budget on purpose'
                            : 'Deferred to next quarter'}
                        </span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
          )}
        </div>
      </Card>

      <Card as="section" aria-label={`${periodTitle} replay and error budget`}>
        <div className={styles.replayHeader}>
          <Heading level={3} size="md">
            3. Replay the {period} — {activeSli.shortLabel} at {formatTarget(state.target)}
          </Heading>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>

        <div className={styles.replayBar}>
          <div className={styles.buttonGroup}>
            <Button
              variant="primary"
              size="small"
              onClick={() => dispatch({ type: 'setPlaying', playing: !state.playing })}
            >
              {state.playing
                ? 'Pause'
                : state.currentDay >= scenario.windowDays
                  ? 'Replay'
                  : 'Play'}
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
              disabled={state.currentDay >= scenario.windowDays}
              onClick={() => dispatch({ type: 'stepDay', delta: 1 })}
            >
              Next day
            </Button>
            <Button
              variant="secondary"
              size="small"
              disabled={state.currentDay >= scenario.windowDays}
              onClick={() => dispatch({ type: 'setDay', day: scenario.windowDays })}
            >
              Replay full {period}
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
              <Button variant="secondary" size="small" onClick={() => handleReseed(newSeed())}>
                New {period}
              </Button>
            )}
            {state.seed !== baseSeed && (
              <Button variant="secondary" size="small" onClick={() => handleReseed(baseSeed)}>
                Original {period}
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
                  : `Day ${state.currentDay} of ${scenario.windowDays}, ${status.label}`
              }
              onChange={(event) => dispatch({ type: 'setDay', day: Number(event.target.value) })}
              className={styles.rangeInput}
            />
          </div>
        </div>

        <dl className={styles.metrics}>
          <div className={styles.metric}>
            <dt>Achieved SLI (to date)</dt>
            <dd>{currentDayRow ? formatAttained(currentDayRow.attainedToDate) : '—'}</dd>
          </div>
          <div className={styles.metric}>
            <dt>Total {scenario.windowDays}-day budget</dt>
            <dd>
              {evaluation.totalBudgetEvents === 0
                ? '0 events (0 min)'
                : `${formatCount(evaluation.totalBudgetEvents)} bad ${activeSli.eventNoun} (${formatDuration(evaluation.totalBudgetMinutes)})`}
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>Spent so far</dt>
            <dd>
              {currentDayRow
                ? `${formatCount(currentDayRow.spentEvents)} bad (${formatDuration(currentDayRow.spentMinutes)})`
                : '0 bad (0 min)'}
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>Remaining budget</dt>
            <dd>
              {currentDayRow
                ? evaluation.totalBudgetEvents === 0
                  ? `${formatCount(currentDayRow.remainingEvents)} events`
                  : `${formatRemainingPercent(currentDayRow.remainingFraction)} (${formatDuration(currentDayRow.remainingMinutes)})`
                : evaluation.totalBudgetEvents === 0
                  ? '0 events'
                  : `100% (${formatDuration(evaluation.totalBudgetMinutes)})`}
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>Budget ran out</dt>
            <dd>
              {status.exhaustedOnOrBefore !== undefined
                ? `Day ${status.exhaustedOnOrBefore}`
                : state.currentDay === 0
                  ? 'Not replayed yet'
                  : `Not through day ${state.currentDay}`}
            </dd>
          </div>
        </dl>

        {nextStep && (
          <div className={styles.postureBox} aria-label="What the team can do next">
            <div className={styles.postureHeader}>
              <Heading level={4} size="sm">
                What the team can do next
              </Heading>
              <Badge tone={postureTone(nextStep.posture)}>{nextStep.badge}</Badge>
            </div>
            <p className={styles.postureHeadline}>{nextStep.headline}</p>
            <p className={styles.note}>{nextStep.detail}</p>
            {spendBreakdown && (
              <p className={styles.spendBreakdown}>
                <strong>Budget spent so far:</strong> {formatCount(spendBreakdown.plannedEvents)}{' '}
                bad from planned spends ({formatDuration(spendBreakdown.plannedMinutes)}) ·{' '}
                {formatCount(spendBreakdown.incidentEvents)} bad from unplanned incidents (
                {formatDuration(spendBreakdown.incidentMinutes)}) ·{' '}
                {formatCount(spendBreakdown.backgroundEvents)} bad from background noise (
                {formatDuration(spendBreakdown.backgroundMinutes)}).
              </p>
            )}
          </div>
        )}

        <BudgetChart
          evaluation={evaluation}
          incidents={month.incidents}
          currentDay={state.currentDay}
        />

        <div className={styles.incidentsSection}>
          <Heading level={4} size="sm">
            {hasPlannedSpends ? 'Events observed' : 'Incidents observed'} ({visibleIncidents.length}{' '}
            of {month.incidents.length})
          </Heading>
          {visibleIncidents.length === 0 ? (
            <p className={styles.note}>
              {state.currentDay === 0
                ? `Start the replay to see ${hasPlannedSpends ? 'events' : 'incidents'} as they happen during the ${period}.`
                : 'Only background noise so far.'}
            </p>
          ) : (
            <ul
              className={styles.incidentList}
              aria-label={hasPlannedSpends ? 'Events observed' : 'Incidents observed'}
            >
              {visibleIncidents.map((incident) => {
                const spanDays = Math.max(1, Math.ceil(incident.durationHours / 24))
                const dayRange =
                  spanDays > 1
                    ? `Days ${incident.startDay}–${Math.min(scenario.windowDays, incident.startDay + spanDays - 1)}`
                    : `Day ${incident.startDay}`
                const badgeTone =
                  incident.shape === 'hard-outage'
                    ? 'danger'
                    : incident.shape === 'planned-spend'
                      ? 'neutral'
                      : 'accent'
                return (
                  <li key={incident.id} className={styles.incidentItem}>
                    <div className={styles.incidentHeading}>
                      <strong>{incident.title}</strong>
                      <Badge tone={badgeTone}>{incidentShapeLabel(incident.shape)}</Badge>
                      <span className={styles.note}>
                        {dayRange} · {incident.durationHours}{' '}
                        {incident.durationHours === 1 ? 'hour' : 'hours'}
                      </span>
                    </div>
                    <p className={styles.incidentSummary}>{incident.summary}</p>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <details className={styles.details}>
          <summary className={styles.detailsSummary}>
            Daily error budget table ({tableRows.length} {tableRows.length === 1 ? 'day' : 'days'}{' '}
            replayed)
          </summary>
          {tableRows.length === 0 ? (
            <p className={styles.note}>Replay at least one day to populate the daily table.</p>
          ) : (
            <Table
              caption={`Daily ${activeSli.shortLabel} error budget at ${formatTarget(state.target)}`}
              rowHeader="day"
              columns={[
                { id: 'day', header: 'Day' },
                { id: 'valid', header: 'Valid', align: 'end' },
                { id: 'bad', header: 'Bad', align: 'end' },
                { id: 'spent', header: 'Cumulative bad', align: 'end' },
                { id: 'remaining', header: 'Remaining budget', align: 'end' },
                { id: 'incidents', header: 'Events' },
              ]}
              rows={tableRows}
            />
          )}
        </details>
      </Card>

      <Card as="section" aria-label="Check your answer">
        <div className={styles.goalHeader}>
          <Heading level={3} size="md">
            4. Check your finding
          </Heading>
          {goalNeedsSwitch && (
            <Button variant="secondary" size="small" onClick={applyGoalSettings}>
              {state.disabledEventIds.length > 0
                ? 'Restore all planned spends & goal settings'
                : 'Load goal SLI & target'}
            </Button>
          )}
        </div>
        <p className={styles.goalPrompt}>{scenario.goal.prompt}</p>
        {state.disabledEventIds.length > 0 && (
          <p className={styles.note}>
            Note: this check evaluates the full {period} with every planned spend scheduled (
            {state.disabledEventIds.length} currently deferred above).
          </p>
        )}

        {scenario.goal.kind === 'exhaustionDay' ? (
          <div className={styles.goalControlRow}>
            <label htmlFor={daySelectId} className={styles.selectLabel}>
              Day error budget ran out
            </label>
            <select
              id={daySelectId}
              className={styles.select}
              value={selectedDayAnswer}
              onChange={(event) => setSelectedDayAnswer(event.target.value)}
            >
              <option value="">Choose an outcome…</option>
              <option value="none">Did not run out (stayed within budget)</option>
              {Array.from({ length: scenario.windowDays }, (_, idx) => idx + 1).map((day) => (
                <option key={day} value={String(day)}>
                  Day {day}
                </option>
              ))}
            </select>
            <Button variant="primary" disabled={selectedDayAnswer === ''} onClick={submitGoal}>
              Check answer
            </Button>
          </div>
        ) : (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>Tightest target met this {period}</legend>
            <div className={styles.goalTargetGrid}>
              {scenario.targets.map((target) => {
                const checked = selectedTargetAnswer === target
                return (
                  <label
                    key={target}
                    className={checked ? styles.targetCardSelected : styles.targetCard}
                  >
                    <input
                      type="radio"
                      name={goalTargetGroupName}
                      value={String(target)}
                      checked={checked}
                      onChange={() => setSelectedTargetAnswer(target)}
                    />
                    <span className={styles.optionTitle}>{formatTarget(target)}</span>
                  </label>
                )
              })}
            </div>
            <div className={styles.goalActions}>
              <Button
                variant="primary"
                disabled={selectedTargetAnswer === undefined}
                onClick={submitGoal}
              >
                Check answer
              </Button>
            </div>
          </fieldset>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {state.lastCheck && (
            <p
              className={
                state.lastCheck.correct ? styles.feedbackCorrect : styles.feedbackIncorrect
              }
            >
              <strong>{state.lastCheck.correct ? 'Goal met: ' : 'Not yet: '}</strong>
              {state.lastCheck.feedback}
            </p>
          )}
        </div>
      </Card>
    </div>
  )
}
