import { useId, useReducer, useState } from 'react'

import {
  allSpecsPicked,
  findSpecJourney,
  MEASURING_POINT_CATALOG,
  reduceSpec,
  SLI_BASIS_CATALOG,
  SLI_TYPE_CATALOG,
  startSpec,
  type JourneySpecFeedback,
  type PartFeedback,
  type SliSpecScenario,
  type SpecAction,
  type SpecJourney,
  type SpecOption,
  type SpecOptionOrder,
  type SpecPick,
  type SpecState,
} from '@sra/engine/journeys'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading } from '../../ui'
import { Markdown } from '../shared/Markdown'
import shared from './JourneysPlayer.module.css'
import styles from './SliSpecPlayer.module.css'

export interface SliSpecPlayerProps {
  readonly scenario: SliSpecScenario
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (result: {
    readonly scenarioId: string
    readonly seed: number
    readonly checksAttempted: number
  }) => void
}

export function SliSpecPlayer({ scenario, initialSeed, newSeed, onGoalMet }: SliSpecPlayerProps) {
  const baseSeed = initialSeed ?? scenario.seed
  const [state, dispatch] = useReducer(
    (current: SpecState, action: SpecAction) => reduceSpec(scenario, current, action),
    baseSeed,
    (seed) => startSpec(scenario, seed)
  )
  const [announcement, setAnnouncement] = useState('')

  const total = scenario.journeys.length
  const specified = scenario.journeys.filter((journey) => {
    const pick = state.picks[journey.id]
    return pick?.sliType && pick.basis && pick.point
  }).length
  const readyToCheck = allSpecsPicked(scenario, state.picks)
  const evaluation = state.lastEvaluation
  const feedbackByJourney = new Map(
    (evaluation?.journeys ?? []).map((item) => [item.journeyId, item])
  )

  function handleCheck() {
    const next = reduceSpec(scenario, state, { type: 'check' })
    dispatch({ type: 'check' })
    if (next.lastEvaluation) setAnnouncement(next.lastEvaluation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({
        scenarioId: scenario.id,
        seed: next.seed,
        checksAttempted: next.checksAttempted,
      })
    }
  }

  function handleReseed(seed: number) {
    dispatch({ type: 'reseed', seed })
    setAnnouncement('Shuffled the journeys and the order of the choices.')
  }

  return (
    <div className={shared.player}>
      <div role="status" aria-live="polite" className={shared.srOnly}>
        {announcement}
      </div>

      <Card as="section" aria-label={scenario.title}>
        <div className={shared.headerRow}>
          <div>
            <Heading level={2} size="lg">
              {scenario.title}
            </Heading>
            <p className={shared.description}>{scenario.description}</p>
          </div>
          <div className={shared.badges}>
            <Badge tone="neutral">{scenario.product}</Badge>
            <Badge tone={state.goalMet ? 'success' : 'accent'}>
              {state.goalMet ? 'Goal met' : 'In progress'}
            </Badge>
          </div>
        </div>
        {scenario.lines.length > 0 && (
          <ul className={shared.messages} aria-label="Team notes">
            {scenario.lines.map((line) => (
              <li key={line.text} className={shared.message}>
                <strong>{characters[line.speaker]?.name ?? line.speaker}:</strong> {line.text}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {state.journeyOrder.map((journeyId) => {
        const journey = findSpecJourney(scenario, journeyId)
        const order = state.optionOrder[journeyId]
        if (!journey || !order) return null
        return (
          <JourneyCard
            key={journeyId}
            journey={journey}
            order={order}
            pick={state.picks[journeyId] ?? {}}
            feedback={feedbackByJourney.get(journeyId)}
            dispatch={dispatch}
          />
        )
      })}

      <Card as="section" aria-label="Check your specifications">
        <Heading level={3} size="md">
          Check your specifications
        </Heading>
        <p className={shared.sectionIntro}>
          {readyToCheck
            ? `All ${total} journeys have a type, a way of counting and a measuring point. Check them against last month.`
            : `${specified} of ${total} journeys are fully specified. Choose a type, a way of counting and a measuring point for each one.`}
        </p>

        <div className={shared.actionRow}>
          <Button variant="primary" disabled={!readyToCheck} onClick={handleCheck}>
            Check my specifications
          </Button>
          <Button
            variant="secondary"
            size="small"
            disabled={Object.keys(state.picks).length === 0 && state.checksAttempted === 0}
            onClick={() => {
              dispatch({ type: 'reset' })
              setAnnouncement('Cleared every choice.')
            }}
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
          <p className={shared.note}>
            You changed a choice. Check my specifications scores them again.
          </p>
        )}

        <div role="status" className={shared.feedbackRegion}>
          {evaluation && (
            <>
              <div className={evaluation.goalMet ? shared.feedbackGood : shared.feedbackMiss}>
                <p className={shared.feedbackText}>
                  <strong>{evaluation.goalMet ? 'Goal met: ' : 'Not yet: '}</strong>
                  {evaluation.summary}
                </p>
              </div>
              <dl className={shared.scoreGrid}>
                <div className={shared.scoreCard}>
                  <dt>Choices that hold</dt>
                  <dd>
                    {evaluation.score} of {evaluation.maxScore}
                  </dd>
                </div>
                <div className={shared.scoreCard}>
                  <dt>Failures your measuring points missed</dt>
                  <dd>{evaluation.missedFailureIds.length}</dd>
                </div>
              </dl>
            </>
          )}
        </div>
      </Card>
    </div>
  )
}

interface JourneyCardProps {
  readonly journey: SpecJourney
  readonly order: SpecOptionOrder
  readonly pick: SpecPick
  readonly feedback: JourneySpecFeedback | undefined
  readonly dispatch: (action: SpecAction) => void
}

function JourneyCard({ journey, order, pick, feedback, dispatch }: JourneyCardProps) {
  const journeyId = journey.id
  const typeFeedback = current(feedback?.sliType, pick.sliType)
  const basisFeedback = current(feedback?.basis, pick.basis)
  const pointFeedback = current(feedback?.point, pick.point)
  const sightings = new Map(
    (pointFeedback ? (feedback?.sightings ?? []) : []).map((item) => [item.failureId, item])
  )
  const complete = [typeFeedback, basisFeedback, pointFeedback].every(
    (part) => part?.status === 'right'
  )

  return (
    <Card as="section" aria-label={journey.title}>
      <Heading level={3} size="md">
        {journey.title}
      </Heading>
      <div className={styles.journeyBody}>
        <p className={shared.journeySummary}>{journey.summary}</p>
        <dl className={styles.facts}>
          <dt>How it is served</dt>
          <dd>
            <Markdown inline source={journey.pathNote} />
          </dd>
          <dt>Traffic</dt>
          <dd>{journey.trafficNote}</dd>
        </dl>

        <div>
          <Heading level={4} size="sm">
            Last month’s failures
          </Heading>
          <ul className={styles.failureList} aria-label={`Last month’s failures: ${journey.title}`}>
            {journey.failures.map((failure) => {
              const sighting = sightings.get(failure.id)
              return (
                <li key={failure.id} className={styles.failure}>
                  <span className={styles.failureTitle}>
                    {failure.title}
                    {sighting && (
                      <Badge tone={sighting.seen ? 'success' : 'danger'}>
                        {sighting.seen
                          ? 'Your measuring point saw it'
                          : 'Your measuring point missed it'}
                      </Badge>
                    )}
                  </span>
                  <p>
                    <Markdown inline source={failure.summary} />
                  </p>
                  {sighting && (
                    <p>
                      <Markdown inline source={sighting.explanation} />
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        </div>

        <div className={styles.parts}>
          <PartChoice
            legend="What kind of SLI?"
            options={order.sliTypes.map((id) => SLI_TYPE_CATALOG[id])}
            picked={pick.sliType}
            feedback={typeFeedback}
            onPick={(sliType) => dispatch({ type: 'pickType', journeyId, sliType })}
          />
          <PartChoice
            legend="Counted how?"
            options={order.bases.map((id) => SLI_BASIS_CATALOG[id])}
            picked={pick.basis}
            feedback={basisFeedback}
            onPick={(basis) => dispatch({ type: 'pickBasis', journeyId, basis })}
          />
          <PartChoice
            legend="Measured where?"
            options={order.points.map((id) => MEASURING_POINT_CATALOG[id])}
            picked={pick.point}
            feedback={pointFeedback}
            onPick={(point) => dispatch({ type: 'pickPoint', journeyId, point })}
          />
        </div>

        {complete && (
          <dl className={styles.specification}>
            <dt>SLI specification</dt>
            <dd>{journey.specification}</dd>
            <dt>SLI implementation</dt>
            <dd>
              <Markdown inline source={journey.implementation} />
            </dd>
            <dt>What it still misses</dt>
            <dd>
              <Markdown inline source={journey.blindSpot} />
            </dd>
          </dl>
        )}
      </div>
    </Card>
  )
}

function current<Id extends string>(
  feedback: PartFeedback<Id> | undefined,
  picked: Id | undefined
): Exclude<PartFeedback<Id>, { status: 'missing' }> | undefined {
  return feedback && feedback.status !== 'missing' && feedback.choice === picked
    ? feedback
    : undefined
}

interface PartChoiceProps<Id extends string> {
  readonly legend: string
  readonly options: readonly SpecOption<Id>[]
  readonly picked: Id | undefined
  readonly feedback: Exclude<PartFeedback<Id>, { status: 'missing' }> | undefined
  readonly onPick: (id: Id) => void
}

function PartChoice<Id extends string>({
  legend,
  options,
  picked,
  feedback,
  onPick,
}: PartChoiceProps<Id>) {
  const name = useId()
  return (
    <fieldset className={shared.fieldset}>
      <legend className={shared.legend}>{legend}</legend>
      <div className={shared.candidateList}>
        {options.map((option) => {
          const checked = picked === option.id
          return (
            <label
              key={option.id}
              className={checked ? shared.optionCardSelected : shared.optionCard}
            >
              <input
                type="radio"
                name={name}
                value={option.id}
                checked={checked}
                onChange={() => onPick(option.id)}
              />
              <span className={shared.optionBody}>
                <span className={shared.optionTitle}>{option.label}</span>
                <span className={shared.optionDetail}>{option.summary}</span>
              </span>
            </label>
          )
        })}
      </div>
      {feedback && (
        <div className={feedback.status === 'right' ? shared.feedbackGood : shared.feedbackMiss}>
          <div className={shared.feedbackHeading}>
            <Badge tone={feedback.status === 'right' ? 'success' : 'danger'}>
              {feedback.status === 'right' ? 'Holds' : 'Does not hold'}
            </Badge>
          </div>
          <p className={shared.feedbackText}>
            <Markdown inline source={feedback.explanation} />
          </p>
        </div>
      )}
    </fieldset>
  )
}
