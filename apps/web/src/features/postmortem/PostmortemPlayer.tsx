import { useReducer, useState } from 'react'

import {
  findBacklogItem,
  reducePostmortem,
  schedulePlan,
  startPostmortem,
  type PostmortemAction,
  type PostmortemScenario,
  type PostmortemState,
} from '@sra/engine/postmortem'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading } from '../../ui'
import { BlamelessDraft } from './BlamelessDraft'
import styles from './PostmortemPlayer.module.css'

export interface PostmortemPlayerProps {
  readonly scenario: PostmortemScenario
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (result: { readonly scenarioId: string; readonly seed: number }) => void
}

export function PostmortemPlayer({
  scenario,
  initialSeed,
  newSeed,
  onGoalMet,
}: PostmortemPlayerProps) {
  const baseSeed = initialSeed ?? scenario.seed
  const [state, dispatch] = useReducer(
    (current: PostmortemState, action: PostmortemAction) =>
      reducePostmortem(scenario, current, action),
    baseSeed,
    (seed) => startPostmortem(scenario, seed)
  )
  const [announcement, setAnnouncement] = useState('')

  const liveSchedule = schedulePlan(scenario, state.backlogOrder)
  const scheduledSet = new Set(liveSchedule.scheduledIds)
  const actionItems = scenario.backlog.filter((item) => item.kind === 'action-item')
  const totalBacklog = state.backlogOrder.length

  function handleCheckMarks() {
    const next = reducePostmortem(scenario, state, { type: 'checkMarks' })
    dispatch({ type: 'checkMarks' })
    if (next.markEvaluation) setAnnouncement(next.markEvaluation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
    }
  }

  function handleCheckRewrites() {
    const next = reducePostmortem(scenario, state, { type: 'checkRewrites' })
    dispatch({ type: 'checkRewrites' })
    if (next.rewriteEvaluation) setAnnouncement(next.rewriteEvaluation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
    }
  }

  function shiftItem(itemId: string, title: string, currentIndex: number, delta: -1 | 1) {
    const targetRank = currentIndex + delta + 1
    if (targetRank < 1 || targetRank > totalBacklog) return
    dispatch({ type: 'shiftBacklogItem', itemId, delta })
    setAnnouncement(`Moved ${title} to rank ${targetRank} of ${totalBacklog}.`)
  }

  function moveItem(itemId: string, title: string, toRank: number) {
    dispatch({ type: 'moveBacklogItem', itemId, toIndex: toRank - 1 })
    setAnnouncement(`Moved ${title} to rank ${toRank} of ${totalBacklog}.`)
  }

  function handleRunQuarter() {
    const next = reducePostmortem(scenario, state, { type: 'runQuarter' })
    dispatch({ type: 'runQuarter' })
    if (next.quarterSimulation) setAnnouncement(next.quarterSimulation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
    }
  }

  function handleReset() {
    dispatch({ type: 'reset' })
    setAnnouncement('Reset the postmortem marks, rewrites, and roadmap order.')
  }

  function handleReseed(seed: number) {
    dispatch({ type: 'reseed', seed })
    setAnnouncement('Shuffled the starting rewrite options and roadmap backlog order.')
  }

  return (
    <div className={styles.player}>
      <div role="status" aria-live="polite" className={styles.srOnly}>
        {announcement}
      </div>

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
            <Badge tone={state.partOneMet ? 'success' : 'accent'}>
              Part 1: {state.partOneMet ? 'Done' : 'In progress'}
            </Badge>
            <Badge tone={state.partTwoMet ? 'success' : 'accent'}>
              Part 2: {state.partTwoMet ? 'Done' : 'In progress'}
            </Badge>
            {state.goalMet && <Badge tone="success">Goal met</Badge>}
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

      <BlamelessDraft
        metadata={scenario.metadata}
        sentences={scenario.sentences}
        progress={state}
        onToggleMark={(sentenceId) => dispatch({ type: 'toggleMark', sentenceId })}
        onCheckMarks={handleCheckMarks}
        onPickRewrite={(sentenceId, candidateId) =>
          dispatch({ type: 'pickRewrite', sentenceId, candidateId })
        }
        onCheckRewrites={handleCheckRewrites}
        actionItemsHeading="Proposed action items (prioritized in part 2)"
      >
        {actionItems.map((item) => (
          <li key={item.id} className={styles.actionPreviewItem}>
            <strong>{item.title}</strong> ({item.costWeeks}{' '}
            {item.costWeeks === 1 ? 'week' : 'weeks'}) — {item.prevents}
          </li>
        ))}
      </BlamelessDraft>

      <Card
        as="section"
        aria-label={`Rank action items against the ${scenario.quarterLabel} roadmap`}
      >
        <Heading level={3} size="md">
          3. Rank action items against the {scenario.quarterLabel} roadmap
        </Heading>
        <p className={styles.sectionIntro}>
          The team has <strong>{scenario.quarterCapacityWeeks} engineering weeks</strong> in{' '}
          {scenario.quarterLabel}. Items are funded from rank #1 downward until capacity fills; the
          rest defer to next quarter. Use Move up, Move down, or the rank picker to decide which
          action items and roadmap features fit above the line, then play {scenario.quarterLabel} to
          see what happens.
        </p>

        <dl className={styles.scoreGrid} aria-label="Quarter capacity summary">
          <div className={styles.scoreCard}>
            <dt>Capacity scheduled</dt>
            <dd>
              {liveSchedule.usedWeeks} of {scenario.quarterCapacityWeeks} weeks
            </dd>
          </div>
          <div className={styles.scoreCard}>
            <dt>Action items in {scenario.quarterLabel}</dt>
            <dd>
              {liveSchedule.actionItemsScheduled} of {actionItems.length}
            </dd>
          </div>
          <div className={styles.scoreCard}>
            <dt>Roadmap features in {scenario.quarterLabel}</dt>
            <dd>
              {liveSchedule.featuresScheduled} of {scenario.backlog.length - actionItems.length}
            </dd>
          </div>
        </dl>

        <ol
          className={styles.backlogList}
          aria-label={`${scenario.quarterLabel} backlog ranked by priority`}
        >
          {state.backlogOrder.map((itemId, index) => {
            const item = findBacklogItem(scenario, itemId)
            if (!item) return null
            const rank = index + 1
            const inQuarter = scheduledSet.has(itemId)
            const isFirstDeferred =
              !inQuarter && index > 0 && scheduledSet.has(state.backlogOrder[index - 1])

            return (
              <li
                key={itemId}
                className={
                  isFirstDeferred
                    ? styles.backlogItemCutLine
                    : inQuarter
                      ? styles.backlogItemScheduled
                      : styles.backlogItemDeferred
                }
              >
                {isFirstDeferred && (
                  <p className={styles.cutBanner}>
                    Quarter capacity line ({liveSchedule.usedWeeks} of{' '}
                    {scenario.quarterCapacityWeeks} weeks scheduled above · everything below defers
                    to next quarter)
                  </p>
                )}
                <div className={styles.backlogTop}>
                  <div className={styles.backlogTitleRow}>
                    <span className={styles.rankTag} aria-hidden="true">
                      #{rank}
                    </span>
                    <Heading level={4} size="sm">
                      {item.title}
                    </Heading>
                    <Badge tone={item.kind === 'action-item' ? 'accent' : 'neutral'}>
                      {item.kind === 'action-item' ? 'Action item' : 'Roadmap feature'}
                    </Badge>
                    {item.kind === 'feature' && item.committed && (
                      <Badge tone="danger">Committed renewal</Badge>
                    )}
                    <Badge tone="neutral">
                      {item.costWeeks} {item.costWeeks === 1 ? 'week' : 'weeks'}
                    </Badge>
                    <Badge tone={inQuarter ? 'success' : 'neutral'}>
                      {inQuarter ? `In ${scenario.quarterLabel} plan` : 'Deferred'}
                    </Badge>
                  </div>

                  <div
                    className={styles.reorderControls}
                    role="group"
                    aria-label={`Reorder ${item.title}`}
                  >
                    <Button
                      variant="secondary"
                      size="small"
                      disabled={index === 0}
                      aria-label={`Move ${item.title} up`}
                      onClick={() => shiftItem(itemId, item.title, index, -1)}
                    >
                      Move up
                    </Button>
                    <Button
                      variant="secondary"
                      size="small"
                      disabled={index === totalBacklog - 1}
                      aria-label={`Move ${item.title} down`}
                      onClick={() => shiftItem(itemId, item.title, index, 1)}
                    >
                      Move down
                    </Button>
                    <label className={styles.rankLabel}>
                      <span>Rank</span>
                      <select
                        className={styles.rankSelect}
                        aria-label={`Rank for ${item.title}`}
                        value={String(rank)}
                        onChange={(event) =>
                          moveItem(itemId, item.title, Number(event.target.value))
                        }
                      >
                        {Array.from({ length: totalBacklog }, (_, pos) => pos + 1).map((pos) => (
                          <option key={pos} value={String(pos)}>
                            {pos}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <p className={styles.backlogSummary}>{item.summary}</p>
                <p className={styles.backlogMeta}>
                  {item.kind === 'action-item' ? (
                    <>
                      <strong>What it prevents:</strong> {item.prevents}
                    </>
                  ) : (
                    <>
                      <strong>Business impact:</strong> {item.businessImpact}
                    </>
                  )}
                </p>
              </li>
            )
          })}
        </ol>

        <div className={styles.actionRow}>
          <Button variant="primary" onClick={handleRunQuarter}>
            Play next quarter ({scenario.quarterLabel})
          </Button>
          <Button
            variant="secondary"
            size="small"
            disabled={
              state.markedIds.length === 0 &&
              !state.markEvaluation &&
              !state.rewriteEvaluation &&
              !state.quarterSimulation
            }
            onClick={handleReset}
          >
            Start over
          </Button>
          {newSeed && (
            <Button variant="secondary" size="small" onClick={() => handleReseed(newSeed())}>
              Shuffle order
            </Button>
          )}
          {state.seed !== baseSeed && (
            <Button variant="secondary" size="small" onClick={() => handleReseed(baseSeed)}>
              Original order
            </Button>
          )}
        </div>

        {state.roadmapDirty && (
          <p className={styles.note}>
            You reordered the backlog — click Play next quarter ({scenario.quarterLabel}) to replay
            with your updated plan.
          </p>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {state.quarterSimulation && (
            <>
              <div
                className={
                  state.quarterSimulation.goalMet ? styles.feedbackGood : styles.feedbackMiss
                }
              >
                <p className={styles.feedbackText}>
                  <strong>
                    {state.quarterSimulation.goalMet ? 'Part 2 met: ' : 'Plan went wrong: '}
                  </strong>
                  {state.quarterSimulation.summary}
                </p>
              </div>

              <dl className={styles.scoreGrid}>
                <div className={styles.scoreCard}>
                  <dt>Repeat outages</dt>
                  <dd>{state.quarterSimulation.repeatIncidents}</dd>
                </div>
                <div className={styles.scoreCard}>
                  <dt>Customer outage time</dt>
                  <dd>{state.quarterSimulation.totalOutageMinutes} min</dd>
                </div>
                <div className={styles.scoreCard}>
                  <dt>Features shipped</dt>
                  <dd>{state.quarterSimulation.featuresShippedCount}</dd>
                </div>
                <div className={styles.scoreCard}>
                  <dt>Committed renewal</dt>
                  <dd>
                    {state.quarterSimulation.committedShipped ? 'Shipped on time' : 'Slipped'}
                  </dd>
                </div>
              </dl>

              <ol
                className={styles.eventList}
                aria-label={`${scenario.quarterLabel} quarter events`}
              >
                {state.quarterSimulation.events.map((event) => {
                  const good = event.status === 'prevented' || event.status === 'shipped'
                  const badgeLabel =
                    event.status === 'prevented'
                      ? 'Prevented'
                      : event.status === 'recurred'
                        ? `Recurred (${event.outageMinutes} min)`
                        : event.status === 'shipped'
                          ? 'Roadmap met'
                          : 'Roadmap slipped'
                  return (
                    <li
                      key={event.month}
                      className={good ? styles.feedbackGood : styles.feedbackMiss}
                    >
                      <div className={styles.feedbackHeading}>
                        <strong>
                          {event.label}: {event.title}
                        </strong>
                        <Badge tone={good ? 'success' : 'danger'}>{badgeLabel}</Badge>
                      </div>
                      <p className={styles.feedbackText}>{event.detail}</p>
                    </li>
                  )
                })}
              </ol>
            </>
          )}
        </div>
      </Card>
    </div>
  )
}
