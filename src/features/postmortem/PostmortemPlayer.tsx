import { useId, useReducer, useState } from 'react'

import {
  allRewritesPicked,
  blamingSentencesOf,
  findBacklogItem,
  POSTMORTEM_SECTIONS,
  reducePostmortem,
  REWRITE_FLAW_CATALOG,
  schedulePlan,
  SECTION_LABELS,
  startPostmortem,
  type PostmortemAction,
  type PostmortemScenario,
  type PostmortemState,
} from '@sra/engine/postmortem'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading } from '../../ui'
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
  const groupPrefix = useId()

  const blamingSentences = blamingSentencesOf(scenario)
  const markedSet = new Set(state.markedIds)
  const markEval = state.markEvaluation
  const rewriteEval = state.rewriteEvaluation
  const falsePositiveById = new Map(
    (markEval?.falsePositiveFeedback ?? []).map((item) => [item.sentenceId, item.explanation])
  )
  const rewriteFeedbackById = new Map(
    (rewriteEval?.feedback ?? []).map((item) => [item.sentenceId, item])
  )
  const marksUnlocked = markEval?.marksCorrect ?? false
  const rewritesPickedCount = blamingSentences.filter(
    (sentence) => state.rewritePicks[sentence.id]
  ).length
  const readyToCheckRewrites = allRewritesPicked(scenario, state.rewritePicks)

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

      <Card as="section" aria-label="Read the postmortem and mark blaming sentences">
        <Heading level={3} size="md">
          1. Read the postmortem and mark the {blamingSentences.length} blaming sentences
        </Heading>
        <p className={styles.sectionIntro}>
          Read the draft incident write-up below from top to bottom. Check each sentence that blames
          a person or team instead of describing what failed in the system, then check your marks.
        </p>

        <article
          className={styles.document}
          aria-label={`Postmortem ${scenario.metadata.incidentId}`}
        >
          <header className={styles.docHeader}>
            <div className={styles.docTitleRow}>
              <Badge tone="neutral">{scenario.metadata.incidentId}</Badge>
              <Badge tone="danger">{scenario.metadata.severity}</Badge>
              <Heading level={4} size="md">
                {scenario.metadata.title}
              </Heading>
            </div>
            <dl className={styles.metaGrid}>
              <div>
                <dt>Date</dt>
                <dd>{scenario.metadata.date}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{scenario.metadata.durationMinutes} minutes</dd>
              </div>
              <div>
                <dt>Services</dt>
                <dd>{scenario.metadata.services.join(', ')}</dd>
              </div>
              <div>
                <dt>Authors</dt>
                <dd>{scenario.metadata.authors.join(', ')}</dd>
              </div>
            </dl>
          </header>

          {POSTMORTEM_SECTIONS.map((sectionId) => {
            const sectionSentences = scenario.sentences.filter(
              (sentence) => sentence.section === sectionId
            )
            const ListTag = sectionId === 'timeline' ? 'ol' : 'ul'
            return (
              <section
                key={sectionId}
                className={styles.docSection}
                aria-labelledby={`${groupPrefix}-sec-${sectionId}`}
              >
                <h4 id={`${groupPrefix}-sec-${sectionId}`} className={styles.docSectionHeading}>
                  {SECTION_LABELS[sectionId]}
                </h4>
                <ListTag className={styles.sentenceList}>
                  {sectionSentences.map((sentence) => {
                    const marked = markedSet.has(sentence.id)
                    const falsePositiveReason = falsePositiveById.get(sentence.id)
                    const rewriteFb = rewriteFeedbackById.get(sentence.id)
                    const rewritten = rewriteFb?.status === 'good'
                    const foundConfirmed =
                      Boolean(markEval) && marked && sentence.kind === 'blaming'

                    return (
                      <li key={sentence.id} className={styles.sentenceItem}>
                        <label
                          className={marked ? styles.sentenceLabelMarked : styles.sentenceLabel}
                        >
                          <input
                            type="checkbox"
                            checked={marked}
                            onChange={() =>
                              dispatch({ type: 'toggleMark', sentenceId: sentence.id })
                            }
                          />
                          <span className={styles.sentenceBody}>
                            <span className={styles.sentenceText}>{sentence.text}</span>
                            {marked && (
                              <span className={styles.sentenceTags}>
                                <Badge
                                  tone={
                                    rewritten ? 'success' : foundConfirmed ? 'accent' : 'neutral'
                                  }
                                >
                                  {rewritten
                                    ? 'Rewritten'
                                    : foundConfirmed
                                      ? 'Blaming sentence found'
                                      : 'Marked as blaming'}
                                </Badge>
                              </span>
                            )}
                          </span>
                        </label>

                        {falsePositiveReason && (
                          <div className={styles.feedbackMiss}>
                            <div className={styles.feedbackHeading}>
                              <Badge tone="danger">Already blameless</Badge>
                            </div>
                            <p className={styles.feedbackText}>{falsePositiveReason}</p>
                          </div>
                        )}

                        {rewritten && (
                          <div className={styles.feedbackGood}>
                            <div className={styles.feedbackHeading}>
                              <Badge tone="success">Blameless rewrite</Badge>
                            </div>
                            <p className={styles.feedbackText}>{rewriteFb.rewrittenText}</p>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ListTag>
              </section>
            )
          })}

          <section
            className={styles.docSection}
            aria-labelledby={`${groupPrefix}-sec-action-items`}
          >
            <h4 id={`${groupPrefix}-sec-action-items`} className={styles.docSectionHeading}>
              Proposed action items (prioritized in part 2)
            </h4>
            <ul className={styles.actionPreviewList}>
              {actionItems.map((item) => (
                <li key={item.id} className={styles.actionPreviewItem}>
                  <strong>{item.title}</strong> ({item.costWeeks}{' '}
                  {item.costWeeks === 1 ? 'week' : 'weeks'}) — {item.prevents}
                </li>
              ))}
            </ul>
          </section>
        </article>

        <div className={styles.actionRow}>
          <Button variant="primary" onClick={handleCheckMarks}>
            Check marked sentences
          </Button>
          <span className={styles.counter}>
            {state.markedIds.length} marked · {blamingSentences.length} blaming sentences to find
          </span>
        </div>

        {state.marksDirty && (
          <p className={styles.note}>
            You updated your marks — click Check marked sentences to re-check.
          </p>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {markEval && (
            <div className={markEval.marksCorrect ? styles.feedbackGood : styles.feedbackMiss}>
              <p className={styles.feedbackText}>
                <strong>{markEval.marksCorrect ? 'Marks complete: ' : 'Keep looking: '}</strong>
                {markEval.summary}
              </p>
            </div>
          )}
        </div>
      </Card>

      <Card as="section" aria-label="Rewrite each blaming sentence">
        <Heading level={3} size="md">
          2. Rewrite each blaming sentence
        </Heading>
        {!marksUnlocked ? (
          <p className={styles.sectionIntro}>
            Find all {blamingSentences.length} blaming sentences in the postmortem above (with no
            blameless sentences marked) to unlock the rewrite choices.
          </p>
        ) : (
          <>
            <p className={styles.sectionIntro}>
              For each blaming sentence you found, choose the rewrite that removes blame while
              keeping every concrete fact needed to prevent a repeat.
            </p>

            <div className={styles.rewriteGroups}>
              {blamingSentences.map((sentence, index) => {
                const candidateIds =
                  state.candidateOrder[sentence.id] ?? sentence.candidates.map((c) => c.id)
                const pickedId = state.rewritePicks[sentence.id]
                const fb = rewriteFeedbackById.get(sentence.id)
                const radioName = `${groupPrefix}-rw-${sentence.id}`

                return (
                  <fieldset key={sentence.id} className={styles.fieldset}>
                    <legend className={styles.legend}>
                      {index + 1}. {SECTION_LABELS[sentence.section]} — replace blaming sentence
                    </legend>
                    <p className={styles.originalQuote}>
                      <strong>Original draft:</strong> “{sentence.text}”
                    </p>
                    <p className={styles.blameHint}>{sentence.blameReason}</p>

                    <div className={styles.candidateList}>
                      {candidateIds.map((candidateId) => {
                        const candidate = sentence.candidates.find((c) => c.id === candidateId)
                        if (!candidate) return null
                        const checked = pickedId === candidate.id
                        return (
                          <label
                            key={candidate.id}
                            className={checked ? styles.optionCardSelected : styles.optionCard}
                          >
                            <input
                              type="radio"
                              name={radioName}
                              value={candidate.id}
                              checked={checked}
                              onChange={() =>
                                dispatch({
                                  type: 'pickRewrite',
                                  sentenceId: sentence.id,
                                  candidateId: candidate.id,
                                })
                              }
                            />
                            <span className={styles.optionText}>{candidate.text}</span>
                          </label>
                        )
                      })}
                    </div>

                    {fb && fb.status === 'good' && (
                      <div className={styles.feedbackGood}>
                        <div className={styles.feedbackHeading}>
                          <Badge tone="success">Blameless and factual</Badge>
                        </div>
                        <p className={styles.feedbackText}>{fb.explanation}</p>
                      </div>
                    )}

                    {fb && fb.status === 'flawed' && (
                      <div className={styles.feedbackMiss}>
                        <div className={styles.feedbackHeading}>
                          <Badge tone="danger">{REWRITE_FLAW_CATALOG[fb.flaw].label}</Badge>
                        </div>
                        <p className={styles.feedbackText}>{fb.explanation}</p>
                      </div>
                    )}
                  </fieldset>
                )
              })}
            </div>

            <div className={styles.actionRow}>
              <Button
                variant="primary"
                disabled={!readyToCheckRewrites}
                onClick={handleCheckRewrites}
              >
                Check rewrites
              </Button>
              <span className={styles.counter}>
                {rewritesPickedCount} of {blamingSentences.length} rewrites picked
              </span>
            </div>

            {state.rewritesDirty && (
              <p className={styles.note}>
                You changed a rewrite pick — click Check rewrites to re-score.
              </p>
            )}

            <div role="status" className={styles.feedbackRegion}>
              {rewriteEval && (
                <>
                  <div className={rewriteEval.allGood ? styles.feedbackGood : styles.feedbackMiss}>
                    <p className={styles.feedbackText}>
                      <strong>{rewriteEval.allGood ? 'Part 1 met: ' : 'Revise rewrites: '}</strong>
                      {rewriteEval.summary}
                    </p>
                  </div>

                  {rewriteEval.flawsEncountered.length > 0 && (
                    <div>
                      <Heading level={4} size="sm">
                        Rewrite traps spotted in this check
                      </Heading>
                      <ul className={styles.flawList} aria-label="Rewrite traps spotted">
                        {rewriteEval.flawsEncountered.map((flawId) => {
                          const flaw = REWRITE_FLAW_CATALOG[flawId]
                          return (
                            <li key={flawId} className={styles.flawItem}>
                              <strong>{flaw.label}:</strong> {flaw.summary}
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </Card>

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
              state.markedIds.length === 0 && !markEval && !rewriteEval && !state.quarterSimulation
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
