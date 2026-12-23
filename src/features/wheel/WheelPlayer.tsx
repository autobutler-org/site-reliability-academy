import { useCallback, useId, useReducer, useState } from 'react'

import {
  compareRuns,
  currentNodeContent,
  formatDuration,
  formatJitteredMetric,
  isGoalMet,
  nextHintDelayMs,
  nodeRevealedHints,
  orderedChoices,
  reduceWheel,
  ROLE_META,
  STAGE_LABELS,
  startWheel,
  summarizeRun,
  type CultureSignal,
  type SituationCue,
  type Trend,
  type WheelAction,
  type WheelRole,
  type WheelRunSummary,
  type WheelScenario,
  type WheelScore,
  type WheelScoreRow,
  type WheelState,
} from '@sra/engine/wheel'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading } from '../../ui'
import styles from './WheelPlayer.module.css'
import { useWheelClock } from './useWheelClock'

export interface WheelPlayerProps {
  readonly scenarios: readonly WheelScenario[]
  readonly initialScenarioId?: string
  readonly initialRole?: WheelRole
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly tickMs?: number
  readonly simMsPerTick?: number
  readonly onGoalMet?: (result: {
    readonly scenarioId: string
    readonly role: WheelRole
    readonly seed: number
    readonly score: WheelScore
  }) => void
}

interface SessionState {
  readonly scenarioIndex: number
  readonly phase: 'briefing' | 'active'
  readonly selectedRole: WheelRole
  readonly run: WheelState
  readonly completed: readonly WheelRunSummary[]
}

type SessionEvent =
  | { readonly type: 'selectScenario'; readonly index: number; readonly seed?: number }
  | { readonly type: 'pickRole'; readonly role: WheelRole }
  | { readonly type: 'start'; readonly seed?: number }
  | { readonly type: 'startRole'; readonly role: WheelRole; readonly seed?: number }
  | { readonly type: 'backToBriefing' }
  | { readonly type: 'wheel'; readonly action: WheelAction }

function resolveInitialIndex(
  scenarios: readonly WheelScenario[],
  initialScenarioId: string | undefined
): number {
  if (!initialScenarioId) return 0
  const found = scenarios.findIndex((scenario) => scenario.id === initialScenarioId)
  return found >= 0 ? found : 0
}

function createInitialSession(
  scenarios: readonly WheelScenario[],
  initialScenarioId: string | undefined,
  initialRole: WheelRole | undefined,
  initialSeed: number | undefined
): SessionState {
  const scenarioIndex = resolveInitialIndex(scenarios, initialScenarioId)
  const scenario = scenarios[scenarioIndex]
  const selectedRole =
    initialRole && scenario.roles.includes(initialRole) ? initialRole : scenario.roles[0]
  return {
    scenarioIndex,
    phase: 'briefing',
    selectedRole,
    run: startWheel(scenario, selectedRole, initialSeed ?? scenario.defaultSeed),
    completed: [],
  }
}

function reduceSession(
  scenarios: readonly WheelScenario[],
  session: SessionState,
  event: SessionEvent
): SessionState {
  const scenario = scenarios[session.scenarioIndex]
  switch (event.type) {
    case 'selectScenario': {
      const nextScenario = scenarios[event.index]
      if (!nextScenario) return session
      const nextRole = nextScenario.roles[0]
      return {
        ...session,
        scenarioIndex: event.index,
        phase: 'briefing',
        selectedRole: nextRole,
        run: startWheel(nextScenario, nextRole, event.seed ?? nextScenario.defaultSeed),
      }
    }
    case 'pickRole': {
      if (!scenario.roles.includes(event.role)) return session
      return {
        ...session,
        selectedRole: event.role,
        run: startWheel(scenario, event.role, session.run.seed),
      }
    }
    case 'start': {
      const seed = event.seed ?? session.run.seed
      return {
        ...session,
        phase: 'active',
        run: startWheel(scenario, session.selectedRole, seed),
      }
    }
    case 'startRole': {
      if (!scenario.roles.includes(event.role)) return session
      const seed = event.seed ?? session.run.seed
      return {
        ...session,
        phase: 'active',
        selectedRole: event.role,
        run: startWheel(scenario, event.role, seed),
      }
    }
    case 'backToBriefing':
      return {
        ...session,
        phase: 'briefing',
      }
    case 'wheel': {
      const nextRun = reduceWheel(scenario, session.run, event.action)
      const justFinished = session.run.status !== 'finished' && nextRun.status === 'finished'
      return {
        ...session,
        run: nextRun,
        completed: justFinished
          ? [...session.completed, summarizeRun(scenario, nextRun)]
          : session.completed,
      }
    }
    default:
      return event satisfies never
  }
}

function formatScoreValue(row: WheelScoreRow, value: number): string {
  switch (row.metric) {
    case 'timeToDetect':
    case 'timeToMitigate':
    case 'timeToExplain':
      return formatDuration(value)
    case 'hintsUsed':
      return `${value}`
    case 'cultureDelta':
      return value > 0 ? `+${value}` : `${value}`
    case 'totalScore':
      return `${value} pts`
    default:
      return row.metric satisfies never
  }
}

function trendLabel(row: WheelScoreRow): string | undefined {
  if (!row.trend) return undefined
  const labels: Readonly<Record<Trend, string>> =
    row.metric === 'hintsUsed'
      ? { better: 'Fewer than last time', same: 'Same as last time', worse: 'More than last time' }
      : row.metric === 'cultureDelta' || row.metric === 'totalScore'
        ? {
            better: 'Higher than last time',
            same: 'Same as last time',
            worse: 'Lower than last time',
          }
        : {
            better: 'Faster than last time',
            same: 'Same as last time',
            worse: 'Slower than last time',
          }
  return labels[row.trend]
}

export function WheelPlayer({
  scenarios,
  initialScenarioId,
  initialRole,
  initialSeed,
  newSeed,
  tickMs = 1000,
  simMsPerTick = 1000,
  onGoalMet,
}: WheelPlayerProps) {
  const [session, dispatch] = useReducer(
    (current: SessionState, event: SessionEvent) => reduceSession(scenarios, current, event),
    undefined,
    () => createInitialSession(scenarios, initialScenarioId, initialRole, initialSeed)
  )
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | undefined>(undefined)
  const [announcement, setAnnouncement] = useState('')
  const roleGroupName = useId()
  const choiceGroupName = useId()
  const situationHeadingId = useId()

  const scenario = scenarios[session.scenarioIndex]
  const run = session.run
  const content = currentNodeContent(scenario, run)
  const isRunning = session.phase === 'active' && run.status === 'running' && !run.paused

  const handleTick = useCallback((deltaMs: number) => {
    dispatch({ type: 'wheel', action: { type: 'tick', deltaMs } })
  }, [])

  useWheelClock({
    active: isRunning,
    tickMs,
    simMsPerTick,
    onTick: handleTick,
  })

  const choices = orderedChoices(scenario, run)
  const revealedOnNode = nodeRevealedHints(run)
  const nextHint = content.kind === 'decision' ? content.hints[revealedOnNode.length] : undefined
  const nextDelay = nextHintDelayMs(scenario, run)
  const hasNextScenario = session.scenarioIndex < scenarios.length - 1

  const solvedScenarios = new Set(
    session.completed.filter((entry) => entry.goalMet).map((entry) => entry.scenarioId)
  )
  const solvedRolesForScenario = new Set(
    session.completed
      .filter((entry) => entry.scenarioId === scenario.id && entry.goalMet)
      .map((entry) => entry.role)
  )
  const remainingRoles = scenario.roles.filter((role) => !solvedRolesForScenario.has(role))
  const nextUnplayedRole = remainingRoles[0]

  function handleSelectScenario(index: number) {
    setSelectedChoiceId(undefined)
    dispatch({ type: 'selectScenario', index })
    const target = scenarios[index]
    if (target) {
      setAnnouncement(`Selected incident: ${target.title}. Choose a role to start.`)
    }
  }

  function handleStart(seedOverride?: number) {
    const seed = seedOverride ?? run.seed
    const started = startWheel(scenario, session.selectedRole, seed)
    const first = currentNodeContent(scenario, started)
    setSelectedChoiceId(undefined)
    dispatch({ type: 'start', seed })
    setAnnouncement(
      `Started ${scenario.title} as ${ROLE_META[session.selectedRole].label}. ${first.title}.`
    )
  }

  function handlePlayRole(role: WheelRole) {
    const seed = run.seed
    const started = startWheel(scenario, role, seed)
    const first = currentNodeContent(scenario, started)
    setSelectedChoiceId(undefined)
    dispatch({ type: 'startRole', role, seed })
    setAnnouncement(`Started ${scenario.title} as ${ROLE_META[role].label}. ${first.title}.`)
  }

  function handleTogglePause() {
    const nextPaused = !run.paused
    dispatch({ type: 'wheel', action: { type: 'togglePause' } })
    setAnnouncement(
      nextPaused
        ? `Incident paused at ${formatDuration(run.clockMs)}. Simulated clock and timed hints stopped.`
        : `Incident resumed at ${formatDuration(run.clockMs)}.`
    )
  }

  function handleRequestHint() {
    if (!nextHint) return
    dispatch({ type: 'wheel', action: { type: 'requestHint' } })
    setAnnouncement(
      `Hint ${revealedOnNode.length + 1} revealed (-${nextHint.cost} points): ${nextHint.text}`
    )
  }

  function handleChoose() {
    if (!selectedChoiceId || run.paused || run.status === 'finished') return
    const nextRun = reduceWheel(scenario, run, { type: 'choose', choiceId: selectedChoiceId })
    const nextContent = currentNodeContent(scenario, nextRun)
    setSelectedChoiceId(undefined)
    dispatch({ type: 'wheel', action: { type: 'choose', choiceId: selectedChoiceId } })

    if (nextRun.status === 'finished' && nextContent.kind === 'outcome') {
      const summary = summarizeRun(scenario, nextRun)
      setAnnouncement(
        `Incident finished: ${nextContent.outcome.headline}. ${summary.goalMet ? 'Goal met.' : 'Goal not yet met.'}`
      )
      if (summary.goalMet) {
        onGoalMet?.({
          scenarioId: scenario.id,
          role: nextRun.role,
          seed: nextRun.seed,
          score: summary.score,
        })
      }
    } else {
      setAnnouncement(
        `New situation: ${nextContent.title}. Elapsed simulated time: ${formatDuration(nextRun.clockMs)}.`
      )
    }
  }

  function handleBackToBriefing() {
    setSelectedChoiceId(undefined)
    dispatch({ type: 'backToBriefing' })
    setAnnouncement(`Returned to role selection for ${scenario.title}.`)
  }

  const currentSummary = run.status === 'finished' ? summarizeRun(scenario, run) : undefined
  const earlierRuns =
    currentSummary && session.completed.length > 0 ? session.completed.slice(0, -1) : []
  const scoreRows = currentSummary ? compareRuns(currentSummary, earlierRuns) : []
  const firstRunForRole = scoreRows.every((row) => row.previous === undefined)

  return (
    <div className={styles.player}>
      <div role="status" aria-live="polite" className={styles.srOnly}>
        {announcement}
      </div>

      {scenarios.length > 1 && (
        <nav aria-label="Incidents">
          <ol className={styles.scenarioList}>
            {scenarios.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={styles.scenarioTab}
                  aria-current={index === session.scenarioIndex ? 'step' : undefined}
                  onClick={() => handleSelectScenario(index)}
                >
                  {index + 1}. {item.title}
                  {solvedScenarios.has(item.id) ? ' (goal met)' : ''}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {session.phase === 'briefing' ? (
        <Card as="section" aria-label={`Briefing: ${scenario.title}`}>
          <div className={styles.panel}>
            <div className={styles.metaRow}>
              <Badge tone={scenario.severity === 'SEV1' ? 'danger' : 'accent'}>
                {scenario.severity}
              </Badge>
              <Badge>{scenario.service}</Badge>
            </div>
            <Heading level={2}>{scenario.title}</Heading>
            <p className={styles.summary}>{scenario.setting}</p>
            <p className={styles.muted}>{scenario.summary}</p>

            <fieldset className={styles.roleFieldset}>
              <legend>Choose your role</legend>
              {scenario.roles.map((role) => {
                const meta = ROLE_META[role]
                return (
                  <label key={role} className={styles.optionCard}>
                    <input
                      type="radio"
                      name={roleGroupName}
                      checked={session.selectedRole === role}
                      onChange={() => dispatch({ type: 'pickRole', role })}
                    />
                    <span className={styles.optionBody}>
                      <span className={styles.optionHeader}>
                        <strong>{meta.label}</strong>
                        <span className={styles.metaRow}>
                          <Badge tone={meta.seat === 'engineer' ? 'accent' : 'neutral'}>
                            {meta.seat === 'engineer' ? 'Engineer seat' : 'Non-engineer seat'}
                          </Badge>
                          {solvedRolesForScenario.has(role) && (
                            <Badge tone="success">Goal met</Badge>
                          )}
                        </span>
                      </span>
                      <span className={styles.optionDetail}>{meta.summary}</span>
                    </span>
                  </label>
                )
              })}
            </fieldset>

            <div className={styles.actions}>
              <Button onClick={() => handleStart()}>Start incident</Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card as="section" aria-label={`Active incident: ${scenario.title}`}>
          <div className={styles.panel}>
            <div className={styles.hud}>
              <div className={styles.metaRow}>
                <Badge tone={scenario.severity === 'SEV1' ? 'danger' : 'accent'}>
                  {scenario.severity}
                </Badge>
                <Badge tone="accent">{ROLE_META[run.role].label}</Badge>
                <Badge>{STAGE_LABELS[content.stage]}</Badge>
              </div>
              <div className={styles.clockGroup}>
                <span className={styles.clock} data-testid="wheel-clock">
                  Elapsed: {formatDuration(run.clockMs)}
                </span>
                {run.status === 'running' && (
                  <Button
                    variant="secondary"
                    size="small"
                    aria-pressed={run.paused}
                    onClick={handleTogglePause}
                  >
                    {run.paused ? 'Resume' : 'Pause'}
                  </Button>
                )}
                <Button variant="secondary" size="small" onClick={handleBackToBriefing}>
                  Change role
                </Button>
              </div>
            </div>

            {run.status === 'running' && run.paused && (
              <div className={styles.pausedBanner} role="status">
                <strong>Incident paused.</strong>
                <span>
                  The simulated clock and timed hints are stopped. Take your time reading the cues,
                  then resume when you are ready to act.
                </span>
              </div>
            )}

            {run.lastFeedback && (
              <div className={styles.feedbackBanner} aria-label="Last action outcome">
                <strong>
                  Last action ({formatDuration(run.lastFeedback.costMs)}):{' '}
                  {run.lastFeedback.choiceLabel}
                </strong>
                <p className={styles.cueText}>{run.lastFeedback.feedback}</p>
                {run.lastFeedback.culture.length > 0 && (
                  <CultureSignalList signals={run.lastFeedback.culture} />
                )}
              </div>
            )}

            {content.kind === 'decision' ? (
              <>
                <section aria-labelledby={situationHeadingId} className={styles.panel}>
                  <Heading level={3} id={situationHeadingId}>
                    {content.title}
                  </Heading>
                  <ul className={styles.cues} aria-label="What your role sees">
                    {content.cues.map((cue, index) => (
                      <li key={index}>
                        <CueCard
                          cue={cue}
                          seed={run.seed}
                          cueKey={`${scenario.id}:${run.role}:${run.currentNodeId}:${index}`}
                        />
                      </li>
                    ))}
                  </ul>
                </section>

                <section className={styles.hintSection} aria-label="Hint ladder">
                  <div className={styles.hintHeader}>
                    <Heading level={4}>
                      Hint ladder ({revealedOnNode.length} of {content.hints.length})
                    </Heading>
                    {nextHint && (
                      <Button variant="secondary" size="small" onClick={handleRequestHint}>
                        Request hint (-{nextHint.cost} pts)
                      </Button>
                    )}
                  </div>
                  <p className={styles.muted}>
                    {nextHint
                      ? run.paused
                        ? 'Paused — timed hints will not release until you resume, or you can request one now.'
                        : nextDelay !== undefined
                          ? `Next hint unlocks automatically in ${formatDuration(nextDelay)} of simulated time, or request it now.`
                          : 'Next hint is ready.'
                      : 'All hints for this situation are revealed.'}
                  </p>
                  {revealedOnNode.length > 0 && (
                    <ol className={styles.hintList} aria-label="Revealed hints">
                      {revealedOnNode.map((hint, index) => {
                        const recommended = hint.recommendedChoiceId
                          ? content.choices.find((choice) => choice.id === hint.recommendedChoiceId)
                          : undefined
                        return (
                          <li key={hint.hintId} className={styles.hintItem}>
                            <div className={styles.metaRow}>
                              <strong>Hint {index + 1}</strong>
                              <Badge>{hint.source === 'timed' ? 'Timed' : 'Requested'}</Badge>
                              <Badge tone="danger">-{hint.cost} pts</Badge>
                            </div>
                            <span>{hint.text}</span>
                            {recommended && (
                              <span className={styles.recommended}>
                                Recommended action: {recommended.label}
                              </span>
                            )}
                          </li>
                        )
                      })}
                    </ol>
                  )}
                </section>

                <fieldset className={styles.choiceFieldset}>
                  <legend>{content.prompt}</legend>
                  {choices.map((choice) => (
                    <label key={choice.id} className={styles.optionCard}>
                      <input
                        type="radio"
                        name={choiceGroupName}
                        checked={selectedChoiceId === choice.id}
                        disabled={run.paused}
                        onChange={() => setSelectedChoiceId(choice.id)}
                      />
                      <span className={styles.optionBody}>
                        <span className={styles.optionHeader}>
                          <strong>{choice.label}</strong>
                          <Badge>{formatDuration(choice.costMs)}</Badge>
                        </span>
                        <span className={styles.optionDetail}>{choice.detail}</span>
                      </span>
                    </label>
                  ))}
                  <div className={styles.actions}>
                    <Button disabled={run.paused || !selectedChoiceId} onClick={handleChoose}>
                      Take action
                    </Button>
                    {run.paused && (
                      <span className={styles.muted}>Resume the incident to take an action.</span>
                    )}
                  </div>
                </fieldset>
              </>
            ) : (
              <section className={styles.panel} aria-label="Incident summary">
                <div className={styles.metaRow}>
                  <Badge tone={isGoalMet(scenario, run) ? 'success' : 'danger'}>
                    {isGoalMet(scenario, run)
                      ? 'Goal met: mitigated and explained'
                      : 'Goal not yet met: mitigation needs an explanation'}
                  </Badge>
                  {scenario.roles.length > 1 && solvedRolesForScenario.size > 0 && (
                    <Badge tone={remainingRoles.length === 0 ? 'success' : 'accent'}>
                      {remainingRoles.length === 0
                        ? `All ${scenario.roles.length} roles complete`
                        : `${solvedRolesForScenario.size} of ${scenario.roles.length} roles complete`}
                    </Badge>
                  )}
                </div>
                <Heading level={3}>{content.outcome.headline}</Heading>
                <p className={styles.summary}>{content.outcome.summary}</p>
                <div className={styles.causalBox}>
                  <strong>Causal chain</strong>
                  <p className={styles.cueText}>{content.outcome.causalChain}</p>
                </div>

                {content.cues.length > 0 && (
                  <ul className={styles.cues} aria-label="Closing status">
                    {content.cues.map((cue, index) => (
                      <li key={index}>
                        <CueCard
                          cue={cue}
                          seed={run.seed}
                          cueKey={`${scenario.id}:${run.role}:${run.currentNodeId}:${index}`}
                        />
                      </li>
                    ))}
                  </ul>
                )}

                <section aria-label="Scorecard" className={styles.panel}>
                  <Heading level={4}>Scorecard</Heading>
                  <p className={styles.muted}>
                    {firstRunForRole
                      ? `Your first run of this incident as ${ROLE_META[run.role].label}. Replay it and this table compares you only with your own earlier runs.`
                      : `Compared only with your own earlier runs of this incident as ${ROLE_META[run.role].label}.`}
                  </p>
                  <div className={styles.tableWrap}>
                    <table className={styles.scoreTable}>
                      <thead>
                        <tr>
                          <th scope="col">Measure</th>
                          <th scope="col">This run</th>
                          {!firstRunForRole && <th scope="col">Your last run</th>}
                          {!firstRunForRole && <th scope="col">Your best</th>}
                          <th scope="col">What moves it</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scoreRows.map((row) => (
                          <tr key={row.metric}>
                            <th scope="row">{row.label}</th>
                            <td>
                              {row.value === undefined
                                ? 'Not reached'
                                : formatScoreValue(row, row.value)}
                              {trendLabel(row) && (
                                <span className={styles.trendTag}>{trendLabel(row)}</span>
                              )}
                            </td>
                            {!firstRunForRole && (
                              <td>
                                {row.previous === undefined
                                  ? '—'
                                  : formatScoreValue(row, row.previous)}
                              </td>
                            )}
                            {!firstRunForRole && (
                              <td>
                                {row.best === undefined ? '—' : formatScoreValue(row, row.best)}
                              </td>
                            )}
                            <td>{row.moves}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section aria-label="Decision timeline" className={styles.panel}>
                  <Heading level={4}>Decision timeline</Heading>
                  <ol className={styles.timeline}>
                    {run.history.map((step, index) => (
                      <li key={`${step.nodeId}:${index}`} className={styles.timelineItem}>
                        <div className={styles.metaRow}>
                          <Badge>{formatDuration(step.atMs)}</Badge>
                          <strong>{step.label}</strong>
                          <span className={styles.muted}>({formatDuration(step.costMs)})</span>
                        </div>
                        <p className={styles.muted}>{step.feedback}</p>
                        {step.culture.length > 0 && <CultureSignalList signals={step.culture} />}
                      </li>
                    ))}
                  </ol>
                </section>

                <div className={styles.actions}>
                  {isGoalMet(scenario, run) && nextUnplayedRole && (
                    <Button onClick={() => handlePlayRole(nextUnplayedRole)}>
                      Play as {ROLE_META[nextUnplayedRole].label}
                    </Button>
                  )}
                  <Button
                    variant={isGoalMet(scenario, run) && nextUnplayedRole ? 'secondary' : 'primary'}
                    onClick={() => handleStart(run.seed)}
                  >
                    Play again
                  </Button>
                  {newSeed && (
                    <Button variant="secondary" onClick={() => handleStart(newSeed())}>
                      Play with new order
                    </Button>
                  )}
                  <Button variant="secondary" onClick={handleBackToBriefing}>
                    Try another role
                  </Button>
                  {hasNextScenario && (
                    <Button
                      variant="secondary"
                      onClick={() => handleSelectScenario(session.scenarioIndex + 1)}
                    >
                      Next incident
                    </Button>
                  )}
                </div>
              </section>
            )}
          </div>
        </Card>
      )}
    </div>
  )
}

function CultureSignalList({ signals }: { readonly signals: readonly CultureSignal[] }) {
  return (
    <ul className={styles.cultureList} aria-label="Culture notes">
      {signals.map((signal, index) => (
        <li key={`${signal.kind}:${index}`} className={styles.cultureRow}>
          <Badge tone={signal.points >= 0 ? 'success' : 'danger'}>
            {signal.points > 0 ? `+${signal.points}` : `${signal.points}`} pts
          </Badge>
          <span>{signal.note}</span>
        </li>
      ))}
    </ul>
  )
}

function CueCard({
  cue,
  seed,
  cueKey,
}: {
  readonly cue: SituationCue
  readonly seed: number
  readonly cueKey: string
}) {
  switch (cue.kind) {
    case 'page':
      return (
        <article
          className={`${styles.cueCard} ${styles.cuePage}`}
          aria-label={`Page: ${cue.title}`}
        >
          <div className={styles.cueHeader}>
            <Badge tone="danger">PagerDoody · {cue.severity}</Badge>
            <strong>{cue.service}</strong>
            <span className={styles.muted}>{cue.timeLabel}</span>
          </div>
          <p className={styles.cueText}>
            <strong>{cue.title}</strong>
          </p>
          <p className={styles.muted}>{cue.detail}</p>
        </article>
      )
    case 'metric': {
      const jittered = cue.jitter ? formatJitteredMetric(cue.jitter, seed, cueKey) : undefined
      return (
        <article
          className={`${styles.cueCard} ${styles.cueMetric}`}
          aria-label={`Metric: ${cue.title}`}
        >
          <div className={styles.cueHeader}>
            <Badge tone="accent">Graph in words</Badge>
            <strong>{cue.title}</strong>
          </div>
          <div className={styles.metricGrid}>
            <span>
              <strong>Baseline:</strong> <span className={styles.metricValue}>{cue.baseline}</span>
            </span>
            <span>
              <strong>Now:</strong>{' '}
              <span className={styles.metricValue}>
                {cue.current}
                {jittered ? ` (sampled: ${jittered})` : ''}
              </span>
            </span>
            <span>
              <strong>Trend:</strong> {cue.trend}
            </span>
          </div>
          <p className={styles.muted}>{cue.summary}</p>
        </article>
      )
    }
    case 'message': {
      const person = characters[cue.speaker]
      return (
        <article
          className={`${styles.cueCard} ${styles.cueMessage}`}
          aria-label={`Message from ${person ? person.name : cue.speaker}`}
        >
          <div className={styles.cueHeader}>
            <strong>{person ? person.name : cue.speaker}</strong>
            {person && <span className={styles.muted}>{person.role}</span>}
            <Badge>{cue.channel}</Badge>
          </div>
          <p className={styles.cueText}>{cue.text}</p>
        </article>
      )
    }
    case 'customer':
      return (
        <article
          className={`${styles.cueCard} ${styles.cueCustomer}`}
          aria-label={`Customer report: ${cue.account}`}
        >
          <div className={styles.cueHeader}>
            <Badge>Customer report</Badge>
            <strong>{cue.account}</strong>
          </div>
          <p className={styles.cueText}>{cue.summary}</p>
          <p className={styles.muted}>{cue.detail}</p>
        </article>
      )
    case 'status':
      return (
        <article
          className={`${styles.cueCard} ${styles.cueStatus}`}
          aria-label={`Status page: ${cue.component}`}
        >
          <div className={styles.cueHeader}>
            <Badge
              tone={
                cue.state === 'operational'
                  ? 'success'
                  : cue.state === 'outage'
                    ? 'danger'
                    : 'accent'
              }
            >
              status.inkwell.example · {cue.state}
            </Badge>
            <strong>{cue.component}</strong>
          </div>
          <p className={styles.cueText}>{cue.message}</p>
        </article>
      )
    default:
      return cue satisfies never
  }
}
