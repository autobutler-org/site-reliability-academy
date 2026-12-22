import { useId, useReducer, useState } from 'react'

import {
  allJourneysPicked,
  findJourney,
  FLAW_CATALOG,
  reduceJourneys,
  startJourneys,
  type JourneysAction,
  type JourneysScenario,
  type JourneysState,
} from '@sra/engine/journeys'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading } from '../../ui'
import styles from './JourneysPlayer.module.css'

export interface JourneysPlayerProps {
  readonly scenario: JourneysScenario
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (result: {
    readonly scenarioId: string
    readonly seed: number
    readonly checksAttempted: number
  }) => void
}

export function JourneysPlayer({ scenario, initialSeed, newSeed, onGoalMet }: JourneysPlayerProps) {
  const baseSeed = initialSeed ?? scenario.seed
  const [state, dispatch] = useReducer(
    (current: JourneysState, action: JourneysAction) => reduceJourneys(scenario, current, action),
    baseSeed,
    (seed) => startJourneys(scenario, seed)
  )
  const [announcement, setAnnouncement] = useState('')
  const groupPrefix = useId()

  const totalJourneys = scenario.journeys.length
  const pickedCount = scenario.journeys.filter((journey) => state.picks[journey.id]).length
  const readyToCheck = allJourneysPicked(scenario, state.picks)
  const evaluation = state.lastEvaluation

  const orderFeedbackByJourney = new Map(
    (evaluation?.orderFeedback ?? []).map((item) => [item.journeyId, item])
  )
  const measurementFeedbackByJourney = new Map(
    (evaluation?.measurementFeedback ?? []).map((item) => [item.journeyId, item])
  )

  function shiftJourney(journeyId: string, title: string, currentIndex: number, delta: -1 | 1) {
    const targetRank = currentIndex + delta + 1
    if (targetRank < 1 || targetRank > totalJourneys) return
    dispatch({ type: 'shiftJourney', journeyId, delta })
    setAnnouncement(`Moved ${title} to rank ${targetRank} of ${totalJourneys}.`)
  }

  function moveJourney(journeyId: string, title: string, toRank: number) {
    dispatch({ type: 'moveJourney', journeyId, toIndex: toRank - 1 })
    setAnnouncement(`Moved ${title} to rank ${toRank} of ${totalJourneys}.`)
  }

  function handleCheck() {
    const next = reduceJourneys(scenario, state, { type: 'check' })
    dispatch({ type: 'check' })
    if (next.lastEvaluation) {
      setAnnouncement(next.lastEvaluation.summary)
    }
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({
        scenarioId: scenario.id,
        seed: next.seed,
        checksAttempted: next.checksAttempted,
      })
    }
  }

  function handleReset() {
    dispatch({ type: 'reset' })
    setAnnouncement('Reset journeys and measurements to the starting order.')
  }

  function handleReseed(seed: number) {
    dispatch({ type: 'reseed', seed })
    setAnnouncement('Shuffled the starting order of journeys and measurement choices.')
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

      <Card as="section" aria-label="Sort user journeys by importance">
        <Heading level={3} size="md">
          1. Sort the user journeys by customer importance
        </Heading>
        <p className={styles.sectionIntro}>
          Put the journey that hurts customers most when it breaks at rank 1, and the lowest-impact
          journey at rank {totalJourneys}. Use Move up, Move down, or the rank picker on each card.
        </p>

        <ol className={styles.journeyList} aria-label="User journeys ranked by customer importance">
          {state.order.map((journeyId, index) => {
            const journey = findJourney(scenario, journeyId)
            if (!journey) return null
            const rank = index + 1
            const feedback = orderFeedbackByJourney.get(journeyId)
            return (
              <li key={journeyId} className={styles.journeyItem}>
                <div className={styles.journeyTop}>
                  <div className={styles.journeyTitleRow}>
                    <span className={styles.rankTag} aria-hidden="true">
                      #{rank}
                    </span>
                    <Heading level={4} size="sm">
                      {journey.title}
                    </Heading>
                    {rank === 1 && <Badge tone="accent">Most critical</Badge>}
                    {rank === totalJourneys && <Badge tone="neutral">Lowest priority</Badge>}
                  </div>

                  <div
                    className={styles.reorderControls}
                    role="group"
                    aria-label={`Reorder ${journey.title}`}
                  >
                    <Button
                      variant="secondary"
                      size="small"
                      disabled={index === 0}
                      aria-label={`Move ${journey.title} up`}
                      onClick={() => shiftJourney(journeyId, journey.title, index, -1)}
                    >
                      Move up
                    </Button>
                    <Button
                      variant="secondary"
                      size="small"
                      disabled={index === totalJourneys - 1}
                      aria-label={`Move ${journey.title} down`}
                      onClick={() => shiftJourney(journeyId, journey.title, index, 1)}
                    >
                      Move down
                    </Button>
                    <label className={styles.rankLabel}>
                      <span>Rank</span>
                      <select
                        className={styles.rankSelect}
                        aria-label={`Rank for ${journey.title}`}
                        value={String(rank)}
                        onChange={(event) =>
                          moveJourney(journeyId, journey.title, Number(event.target.value))
                        }
                      >
                        {Array.from({ length: totalJourneys }, (_, pos) => pos + 1).map((pos) => (
                          <option key={pos} value={String(pos)}>
                            {pos}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <p className={styles.journeySummary}>{journey.summary}</p>
                <div className={styles.journeyMeta}>
                  <span>
                    <strong>How often:</strong> {journey.volumeNote}
                  </span>
                  <span>
                    <strong>If it breaks:</strong> {journey.impactNote}
                  </span>
                </div>

                {feedback && (
                  <div
                    className={
                      feedback.direction === 'correct' ? styles.feedbackGood : styles.feedbackMiss
                    }
                  >
                    <div className={styles.feedbackHeading}>
                      <Badge tone={feedback.direction === 'correct' ? 'success' : 'danger'}>
                        {feedback.direction === 'correct'
                          ? 'In the right spot'
                          : feedback.direction === 'move-up'
                            ? 'Should rank higher'
                            : 'Should rank lower'}
                      </Badge>
                    </div>
                    <p className={styles.feedbackText}>{feedback.explanation}</p>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </Card>

      <Card as="section" aria-label="Pick what to measure for each journey">
        <Heading level={3} size="md">
          2. Pick what to measure for each journey
        </Heading>
        <p className={styles.sectionIntro}>
          Shown in your ranked order. For each journey, choose the one measurement that honestly
          tells you whether customers are having a good experience.
        </p>

        <div className={styles.measurementGroups}>
          {state.order.map((journeyId, index) => {
            const journey = findJourney(scenario, journeyId)
            if (!journey) return null
            const rank = index + 1
            const candidateIds =
              state.candidateOrder[journeyId] ?? journey.candidates.map((c) => c.id)
            const pickedId = state.picks[journeyId]
            const feedback = measurementFeedbackByJourney.get(journeyId)
            const radioName = `${groupPrefix}-${journeyId}`

            return (
              <fieldset key={journeyId} className={styles.fieldset}>
                <legend className={styles.legend}>
                  #{rank}. {journey.title}
                </legend>
                <div className={styles.candidateList}>
                  {candidateIds.map((candidateId) => {
                    const candidate = journey.candidates.find((item) => item.id === candidateId)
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
                              type: 'pickCandidate',
                              journeyId,
                              candidateId: candidate.id,
                            })
                          }
                        />
                        <span className={styles.optionBody}>
                          <span className={styles.optionTitle}>{candidate.label}</span>
                          <span className={styles.optionDetail}>{candidate.detail}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>

                {feedback && feedback.status === 'good' && (
                  <div className={styles.feedbackGood}>
                    <div className={styles.feedbackHeading}>
                      <Badge tone="success">Good customer measurement (SLI)</Badge>
                    </div>
                    <p className={styles.feedbackText}>{feedback.explanation}</p>
                    <p className={styles.sliReveal}>
                      <strong>In SRE words:</strong> {feedback.sliTerm}.
                    </p>
                  </div>
                )}

                {feedback && feedback.status === 'flawed' && (
                  <div className={styles.feedbackMiss}>
                    <div className={styles.feedbackHeading}>
                      <Badge tone="danger">{FLAW_CATALOG[feedback.flaw].label}</Badge>
                    </div>
                    <p className={styles.feedbackText}>{feedback.explanation}</p>
                  </div>
                )}
              </fieldset>
            )
          })}
        </div>
      </Card>

      <Card as="section" aria-label="Check your choices">
        <Heading level={3} size="md">
          3. Check your choices
        </Heading>
        <p className={styles.sectionIntro}>
          {readyToCheck
            ? `All ${totalJourneys} journeys have a measurement picked. Check your ranking and measurements to see what works and what hides customer pain.`
            : `${pickedCount} of ${totalJourneys} journeys have a measurement picked. Choose one measurement for every journey to check your work.`}
        </p>

        <div className={styles.actionRow}>
          <Button variant="primary" disabled={!readyToCheck} onClick={handleCheck}>
            Check my choices
          </Button>
          <Button
            variant="secondary"
            size="small"
            disabled={pickedCount === 0 && !evaluation && state.checksAttempted === 0}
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

        {state.dirty && (
          <p className={styles.note}>
            You changed your ranking or picks — click Check my choices to re-score.
          </p>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {evaluation && (
            <>
              <div className={evaluation.goalMet ? styles.feedbackGood : styles.feedbackMiss}>
                <p className={styles.feedbackText}>
                  <strong>{evaluation.goalMet ? 'Goal met: ' : 'Not yet: '}</strong>
                  {evaluation.summary}
                </p>
              </div>

              <dl className={styles.scoreGrid}>
                <div className={styles.scoreCard}>
                  <dt>Overall score</dt>
                  <dd>
                    {evaluation.totalScore} of {evaluation.maxScore}
                  </dd>
                </div>
                <div className={styles.scoreCard}>
                  <dt>Priority order</dt>
                  <dd>
                    {evaluation.orderScore} of {totalJourneys} in place
                  </dd>
                </div>
                <div className={styles.scoreCard}>
                  <dt>Customer measurements (SLIs)</dt>
                  <dd>
                    {evaluation.measurementScore} of {totalJourneys} good
                  </dd>
                </div>
              </dl>

              {evaluation.flawsEncountered.length > 0 && (
                <div>
                  <Heading level={4} size="sm">
                    Measurement traps spotted in this check
                  </Heading>
                  <ul className={styles.flawList} aria-label="Measurement traps spotted">
                    {evaluation.flawsEncountered.map((flawId) => {
                      const flaw = FLAW_CATALOG[flawId]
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
      </Card>
    </div>
  )
}
