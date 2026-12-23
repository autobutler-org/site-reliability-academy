import { useId, useReducer, useState } from 'react'

import {
  ACTION_FLAW_CATALOG,
  allActionItemsPicked,
  FACTOR_TRAP_CATALOG,
  planItemsOf,
  reducePostmortemReview,
  schedulePlanItems,
  startPostmortemReview,
  workingDayLabel,
  type PostmortemReviewAction,
  type PostmortemReviewScenario,
  type PostmortemReviewState,
} from '@sra/engine/postmortem'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading } from '../../ui'
import { BlamelessDraft } from './BlamelessDraft'
import styles from './PostmortemPlayer.module.css'

export interface PostmortemReviewPlayerProps {
  readonly scenario: PostmortemReviewScenario
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (result: { readonly scenarioId: string; readonly seed: number }) => void
}

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`

export function PostmortemReviewPlayer({
  scenario,
  initialSeed,
  newSeed,
  onGoalMet,
}: PostmortemReviewPlayerProps) {
  const baseSeed = initialSeed ?? scenario.seed
  const [state, dispatch] = useReducer(
    (current: PostmortemReviewState, action: PostmortemReviewAction) =>
      reducePostmortemReview(scenario, current, action),
    baseSeed,
    (seed) => startPostmortemReview(scenario, seed)
  )
  const [announcement, setAnnouncement] = useState('')
  const groupPrefix = useId()

  const selectedFactors = new Set(state.selectedFactorIds)
  const factorEval = state.factorEvaluation
  const trapById = new Map((factorEval?.trapFeedback ?? []).map((item) => [item.candidateId, item]))
  const foundFactors = new Set(factorEval?.foundFactorIds ?? [])
  const totalFactors = scenario.factorCandidates.filter((c) => c.kind === 'factor').length

  const actionEval = state.actionEvaluation
  const actionFeedbackById = new Map(
    (actionEval?.feedback ?? []).map((item) => [item.itemId, item])
  )
  const actionsPickedCount = scenario.actionItems.filter(
    (item) => state.actionPicks[item.id]
  ).length
  const planUnlocked = actionEval?.allGood ?? false

  const planItems = new Map(planItemsOf(scenario).map((item) => [item.id, item]))
  const entries = new Map(
    schedulePlanItems(scenario, state.planOrder).map((entry) => [entry.itemId, entry])
  )
  const totalPlan = state.planOrder.length
  const untouched =
    state.markedIds.length === 0 &&
    state.selectedFactorIds.length === 0 &&
    actionsPickedCount === 0 &&
    !state.markEvaluation &&
    !state.factorEvaluation &&
    !state.followUp

  function act(
    action: PostmortemReviewAction,
    announce: (next: PostmortemReviewState) => string | undefined
  ) {
    const next = reducePostmortemReview(scenario, state, action)
    dispatch(action)
    const message = announce(next)
    if (message) setAnnouncement(message)
    if (!state.goalMet && next.goalMet) onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
  }

  function movedTo(title: string, rank: number) {
    return () => `Moved ${title} to rank ${rank} of ${totalPlan}.`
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
            {(
              [
                ['Part 1: blame', state.partOneMet],
                ['Part 2: factors', state.partTwoMet],
                ['Part 3: action items', state.partThreeMet],
              ] as const
            ).map(([label, met]) => (
              <Badge key={label} tone={met ? 'success' : 'accent'}>
                {label}, {met ? 'done' : 'in progress'}
              </Badge>
            ))}
            {state.goalMet && <Badge tone="success">Goal met</Badge>}
          </div>
        </div>

        <ul className={styles.messages} aria-label="Team notes">
          {scenario.lines.map((line) => (
            <li key={line.text} className={styles.message}>
              <strong>{characters[line.speaker]?.name ?? line.speaker}:</strong> {line.text}
            </li>
          ))}
        </ul>
      </Card>

      <BlamelessDraft
        metadata={scenario.metadata}
        sentences={scenario.sentences}
        progress={state}
        onToggleMark={(sentenceId) => dispatch({ type: 'toggleMark', sentenceId })}
        onCheckMarks={() => act({ type: 'checkMarks' }, (next) => next.markEvaluation?.summary)}
        onPickRewrite={(sentenceId, candidateId) =>
          dispatch({ type: 'pickRewrite', sentenceId, candidateId })
        }
        onCheckRewrites={() =>
          act({ type: 'checkRewrites' }, (next) => next.rewriteEvaluation?.summary)
        }
        actionItemsHeading="Action items, as drafted (rewritten in step 4)"
      >
        {scenario.actionItems.map((item) => (
          <li key={item.id} className={styles.actionPreviewItem}>
            {item.draftText}
          </li>
        ))}
      </BlamelessDraft>

      <Card as="section" aria-label="Separate contributing factors from a root cause">
        <Heading level={3} size="md">
          3. Separate the {totalFactors} contributing factors from a root cause
        </Heading>
        <p className={styles.sectionIntro}>{scenario.factorPrompt}</p>

        <ul className={styles.sentenceList} aria-label="Statements from the review">
          {state.factorOrder.map((candidateId) => {
            const candidate = scenario.factorCandidates.find((c) => c.id === candidateId)
            if (!candidate) return null
            const selected = selectedFactors.has(candidate.id)
            const trap = trapById.get(candidate.id)
            return (
              <li key={candidate.id} className={styles.sentenceItem}>
                <label className={selected ? styles.sentenceLabelMarked : styles.sentenceLabel}>
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => dispatch({ type: 'toggleFactor', candidateId: candidate.id })}
                  />
                  <span className={styles.sentenceBody}>
                    <span className={styles.sentenceText}>{candidate.text}</span>
                  </span>
                </label>
                {trap && (
                  <div className={styles.feedbackMiss}>
                    <div className={styles.feedbackHeading}>
                      <Badge tone="danger">{FACTOR_TRAP_CATALOG[trap.trap].label}</Badge>
                    </div>
                    <p className={styles.feedbackText}>{trap.explanation}</p>
                  </div>
                )}
                {selected && foundFactors.has(candidate.id) && (
                  <div className={styles.feedbackGood}>
                    <div className={styles.feedbackHeading}>
                      <Badge tone="success">Contributing factor</Badge>
                    </div>
                    <p className={styles.feedbackText}>{candidate.explanation}</p>
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        <div className={styles.actionRow}>
          <Button
            variant="primary"
            onClick={() => act({ type: 'checkFactors' }, (next) => next.factorEvaluation?.summary)}
          >
            Check contributing factors
          </Button>
          <span className={styles.counter}>
            {state.selectedFactorIds.length} kept · {totalFactors} contributing factors to find
          </span>
        </div>

        {state.factorsDirty && (
          <p className={styles.note}>
            You changed what you kept. Click Check contributing factors to re-check.
          </p>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {factorEval && (
            <div className={factorEval.factorsCorrect ? styles.feedbackGood : styles.feedbackMiss}>
              <p className={styles.feedbackText}>
                <strong>{factorEval.factorsCorrect ? 'Part 2 met: ' : 'Keep sorting: '}</strong>
                {factorEval.summary}
              </p>
            </div>
          )}
        </div>
      </Card>

      <Card as="section" aria-label="Give every action item an owner, a date and a check">
        <Heading level={3} size="md">
          4. Give every action item an owner, a date and a check
        </Heading>
        <p className={styles.sectionIntro}>
          The draft ends with {scenario.actionItems.length} action items nobody could finish. For
          each, choose the version that has one owner, a date and a way for someone else to tell it
          is done, and that changes the system.
        </p>

        <div className={styles.rewriteGroups}>
          {scenario.actionItems.map((item, index) => {
            const fb = actionFeedbackById.get(item.id)
            const pickedId = state.actionPicks[item.id]
            return (
              <fieldset key={item.id} className={styles.fieldset}>
                <legend className={styles.legend}>
                  {index + 1}. Replace “{item.draftText}”
                </legend>
                <p className={styles.blameHint}>{item.whyVague}</p>

                <div className={styles.candidateList}>
                  {(state.actionCandidateOrder[item.id] ?? []).map((candidateId) => {
                    const candidate = item.candidates.find((c) => c.id === candidateId)
                    if (!candidate) return null
                    const checked = pickedId === candidate.id
                    return (
                      <label
                        key={candidate.id}
                        className={checked ? styles.optionCardSelected : styles.optionCard}
                      >
                        <input
                          type="radio"
                          name={`${groupPrefix}-ai-${item.id}`}
                          value={candidate.id}
                          checked={checked}
                          onChange={() =>
                            dispatch({
                              type: 'pickActionItem',
                              itemId: item.id,
                              candidateId: candidate.id,
                            })
                          }
                        />
                        <span className={styles.optionText}>{candidate.text}</span>
                      </label>
                    )
                  })}
                </div>

                {fb && fb.status !== 'missing' && (
                  <div className={fb.status === 'good' ? styles.feedbackGood : styles.feedbackMiss}>
                    <div className={styles.feedbackHeading}>
                      {fb.status === 'good' ? (
                        <Badge tone="success">Owned, dated and checkable</Badge>
                      ) : (
                        <Badge tone="danger">{ACTION_FLAW_CATALOG[fb.flaw].label}</Badge>
                      )}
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
            disabled={!allActionItemsPicked(scenario, state.actionPicks)}
            onClick={() =>
              act({ type: 'checkActionItems' }, (next) => next.actionEvaluation?.summary)
            }
          >
            Check action items
          </Button>
          <span className={styles.counter}>
            {actionsPickedCount} of {scenario.actionItems.length} action items chosen
          </span>
        </div>

        {state.actionsDirty && (
          <p className={styles.note}>
            You changed an action item. Click Check action items to re-check.
          </p>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {actionEval && (
            <>
              <div className={actionEval.allGood ? styles.feedbackGood : styles.feedbackMiss}>
                <p className={styles.feedbackText}>
                  <strong>{actionEval.allGood ? 'Ready to rank: ' : 'Revise: '}</strong>
                  {actionEval.summary}
                </p>
              </div>
              {actionEval.flawsEncountered.length > 0 && (
                <ul className={styles.flawList} aria-label="What the flagged versions are missing">
                  {actionEval.flawsEncountered.map((flawId) => (
                    <li key={flawId} className={styles.flawItem}>
                      <strong>{ACTION_FLAW_CATALOG[flawId].label}:</strong>{' '}
                      {ACTION_FLAW_CATALOG[flawId].summary}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </Card>

      <Card as="section" aria-label="Rank the action items and play what follows">
        <Heading level={3} size="md">
          5. Rank the action items, then play what follows
        </Heading>
        {!planUnlocked ? (
          <p className={styles.sectionIntro}>
            Give all {scenario.actionItems.length} action items an owner, a date and a check in step
            4 to unlock the ranking. An item nobody can finish cannot be scheduled.
          </p>
        ) : (
          <>
            <p className={styles.sectionIntro}>{scenario.planIntro}</p>
            <ul className={styles.flawList} aria-label="What is coming">
              {scenario.exposures.map((exposure) => (
                <li key={exposure.id} className={styles.flawItem}>
                  <strong>{exposure.label}:</strong> {exposure.title}. Work finished by{' '}
                  {workingDayLabel(scenario, exposure.afterDay)} is in place for it.
                </li>
              ))}
            </ul>

            <ol className={styles.backlogList} aria-label="Action items ranked by priority">
              {state.planOrder.map((itemId, index) => {
                const item = planItems.get(itemId)
                const entry = entries.get(itemId)
                if (!item || !entry) return null
                const rank = index + 1
                return (
                  <li
                    key={itemId}
                    className={
                      entry.late ? styles.backlogItemDeferred : styles.backlogItemScheduled
                    }
                  >
                    <div className={styles.backlogTop}>
                      <div className={styles.backlogTitleRow}>
                        <span className={styles.rankTag} aria-hidden="true">
                          #{rank}
                        </span>
                        <Heading level={4} size="sm">
                          {item.title}
                        </Heading>
                        <Badge tone={item.kind === 'sharpened' ? 'accent' : 'neutral'}>
                          {item.kind === 'sharpened' ? 'From the draft' : 'Also proposed'}
                        </Badge>
                        <Badge tone="neutral">{days(item.costDays)}</Badge>
                        {entry.late && <Badge tone="danger">Late</Badge>}
                        <span className={styles.counter}>Finishes {entry.finishLabel}</span>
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
                          onClick={() =>
                            act(
                              { type: 'shiftPlanItem', itemId, delta: -1 },
                              movedTo(item.title, rank - 1)
                            )
                          }
                        >
                          Move up
                        </Button>
                        <Button
                          variant="secondary"
                          size="small"
                          disabled={index === totalPlan - 1}
                          aria-label={`Move ${item.title} down`}
                          onClick={() =>
                            act(
                              { type: 'shiftPlanItem', itemId, delta: 1 },
                              movedTo(item.title, rank + 1)
                            )
                          }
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
                              act(
                                {
                                  type: 'movePlanItem',
                                  itemId,
                                  toIndex: Number(event.target.value) - 1,
                                },
                                movedTo(item.title, Number(event.target.value))
                              )
                            }
                          >
                            {state.planOrder.map((_, position) => (
                              <option key={position} value={String(position + 1)}>
                                {position + 1}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>

                    <p className={styles.backlogSummary}>{item.summary}</p>
                  </li>
                )
              })}
            </ol>

            <div className={styles.actionRow}>
              <Button
                variant="primary"
                onClick={() => act({ type: 'playFollowUp' }, (next) => next.followUp?.summary)}
              >
                Play the next two weeks
              </Button>
            </div>

            {state.planDirty && (
              <p className={styles.note}>
                You reordered the plan. Click Play the next two weeks to replay it.
              </p>
            )}

            <div role="status" className={styles.feedbackRegion}>
              {state.followUp && (
                <>
                  <div
                    className={state.followUp.goalMet ? styles.feedbackGood : styles.feedbackMiss}
                  >
                    <p className={styles.feedbackText}>
                      <strong>
                        {state.followUp.goalMet ? 'Part 3 met: ' : 'It happened again: '}
                      </strong>
                      {state.followUp.summary}
                    </p>
                  </div>

                  <dl className={styles.scoreGrid}>
                    <div className={styles.scoreCard}>
                      <dt>Repeat incidents</dt>
                      <dd>{state.followUp.repeatIncidents}</dd>
                    </div>
                    <div className={styles.scoreCard}>
                      <dt>Customer outage time</dt>
                      <dd>{state.followUp.totalOutageMinutes} min</dd>
                    </div>
                    <div className={styles.scoreCard}>
                      <dt>Items past their date</dt>
                      <dd>{state.followUp.lateItemIds.length}</dd>
                    </div>
                  </dl>

                  <ol className={styles.eventList} aria-label="What happened next">
                    {state.followUp.events.map((event) => {
                      const good = event.status === 'prevented'
                      return (
                        <li
                          key={event.exposureId}
                          className={good ? styles.feedbackGood : styles.feedbackMiss}
                        >
                          <div className={styles.feedbackHeading}>
                            <strong>
                              {event.label}: {event.title}
                            </strong>
                            <Badge tone={good ? 'success' : 'danger'}>
                              {good ? 'Prevented' : `Recurred (${event.outageMinutes} min)`}
                            </Badge>
                          </div>
                          <p className={styles.feedbackText}>{event.detail}</p>
                        </li>
                      )
                    })}
                  </ol>
                </>
              )}
            </div>
          </>
        )}

        <div className={styles.actionRow}>
          <Button
            variant="secondary"
            size="small"
            disabled={untouched}
            onClick={() => act({ type: 'reset' }, () => 'Cleared your marks, choices and ranking.')}
          >
            Start over
          </Button>
          {newSeed && (
            <Button
              variant="secondary"
              size="small"
              onClick={() =>
                act({ type: 'reseed', seed: newSeed() }, () => 'Shuffled the order of the choices.')
              }
            >
              Shuffle order
            </Button>
          )}
          {state.seed !== baseSeed && (
            <Button
              variant="secondary"
              size="small"
              onClick={() =>
                act({ type: 'reseed', seed: baseSeed }, () => 'Back to the original order.')
              }
            >
              Original order
            </Button>
          )}
        </div>
      </Card>
    </div>
  )
}
