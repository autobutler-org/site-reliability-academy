import { seededShuffle } from './model'
import {
  MEASURING_POINTS,
  SLI_BASES,
  SLI_TYPES,
  type FailureSighting,
  type JourneySpecFeedback,
  type MeasuringPoint,
  type PartFeedback,
  type SliBasis,
  type SliSpecScenario,
  type SliType,
  type SpecAction,
  type SpecEvaluation,
  type SpecJourney,
  type SpecOption,
  type SpecOptionOrder,
  type SpecPick,
  type SpecState,
} from './specTypes'

export const SLI_TYPE_CATALOG: Readonly<Record<SliType, SpecOption<SliType>>> = {
  availability: {
    id: 'availability',
    label: 'Availability',
    summary: 'The share of valid requests that were served successfully.',
  },
  latency: {
    id: 'latency',
    label: 'Latency',
    summary: 'The share of valid requests served faster than a threshold.',
  },
  freshness: {
    id: 'freshness',
    label: 'Freshness',
    summary: 'The share of valid requests served from data newer than a threshold.',
  },
  correctness: {
    id: 'correctness',
    label: 'Correctness',
    summary: 'The share of valid outputs that were the right answer.',
  },
}

export const SLI_BASIS_CATALOG: Readonly<Record<SliBasis, SpecOption<SliBasis>>> = {
  'request-based': {
    id: 'request-based',
    label: 'Request-based',
    summary:
      'Good requests over valid requests. Every request counts once, so busy hours weigh more.',
  },
  'window-based': {
    id: 'window-based',
    label: 'Window-based',
    summary:
      'Good minutes over all minutes. Every minute counts once, however many users were in it.',
  },
}

export const MEASURING_POINT_CATALOG: Readonly<Record<MeasuringPoint, SpecOption<MeasuringPoint>>> =
  {
    client: {
      id: 'client',
      label: 'Client',
      summary: 'Code in the browser reports what the user got, from pages that loaded far enough.',
    },
    'load-balancer': {
      id: 'load-balancer',
      label: 'Load balancer',
      summary: 'Its log has every request that reached Inkwell and the response that went back.',
    },
    server: {
      id: 'server',
      label: 'Server',
      summary: 'The application counts the requests it handled and exports what only it knows.',
    },
    probe: {
      id: 'probe',
      label: 'Synthetic probe',
      summary: 'A script plays the journey every minute with a test account and a known answer.',
    },
  }

export function findSpecJourney(
  scenario: SliSpecScenario,
  journeyId: string
): SpecJourney | undefined {
  return scenario.journeys.find((journey) => journey.id === journeyId)
}

export function missedFailures(journey: SpecJourney, point: MeasuringPoint): readonly string[] {
  return journey.failures
    .filter((failure) => !failure.seenBy.includes(point))
    .map((failure) => failure.id)
}

function optionOrderFor(scenario: SliSpecScenario, journey: SpecJourney, seed: number) {
  const key = `${scenario.id}:${journey.id}`
  return {
    sliTypes: seededShuffle(SLI_TYPES, `${key}:types`, seed),
    bases: seededShuffle(SLI_BASES, `${key}:bases`, seed),
    points: seededShuffle(MEASURING_POINTS, `${key}:points`, seed),
  } satisfies SpecOptionOrder
}

export function startSpec(scenario: SliSpecScenario, seed = scenario.seed): SpecState {
  return {
    scenarioId: scenario.id,
    seed,
    journeyOrder: seededShuffle(
      scenario.journeys.map((journey) => journey.id),
      `${scenario.id}:journeys`,
      seed
    ),
    optionOrder: Object.fromEntries(
      scenario.journeys.map((journey) => [journey.id, optionOrderFor(scenario, journey, seed)])
    ),
    picks: {},
    dirty: false,
    goalMet: false,
    checksAttempted: 0,
  }
}

function partFeedback<Choice extends string>(
  choice: Choice | undefined,
  answer: Choice,
  notes: Readonly<Record<Choice, string>>
): PartFeedback<Choice> {
  if (choice === undefined) return { status: 'missing' }
  return { status: choice === answer ? 'right' : 'wrong', choice, explanation: notes[choice] }
}

function evaluateJourney(journey: SpecJourney, pick: SpecPick): JourneySpecFeedback {
  const sliType = partFeedback(pick.sliType, journey.answer.sliType, journey.typeNotes)
  const basis = partFeedback(pick.basis, journey.answer.basis, journey.basisNotes)
  const point = partFeedback(pick.point, journey.answer.point, journey.pointNotes)
  const chosenPoint = pick.point
  const sightings: readonly FailureSighting[] =
    chosenPoint === undefined
      ? []
      : journey.failures.map((failure) => ({
          failureId: failure.id,
          title: failure.title,
          seen: failure.seenBy.includes(chosenPoint),
          explanation: failure.explanation,
        }))
  const score = [sliType, basis, point].filter((part) => part.status === 'right').length
  return { journeyId: journey.id, sliType, basis, point, sightings, score, complete: score === 3 }
}

export function evaluateSpec(
  scenario: SliSpecScenario,
  picks: Readonly<Record<string, SpecPick>>
): SpecEvaluation {
  const journeys = scenario.journeys.map((journey) =>
    evaluateJourney(journey, picks[journey.id] ?? {})
  )
  const score = journeys.reduce((sum, journey) => sum + journey.score, 0)
  const maxScore = scenario.journeys.length * 3
  const goalMet = score === maxScore
  const missedFailureIds = journeys.flatMap((journey) =>
    journey.sightings.filter((sighting) => !sighting.seen).map((sighting) => sighting.failureId)
  )
  const complete = journeys.filter((journey) => journey.complete).length
  const summary = goalMet
    ? `All ${scenario.journeys.length} journeys have an SLI of the right type, counted the right way, measured where last month's failures show.`
    : `${complete} of ${scenario.journeys.length} specifications are complete, and ${score} of ${maxScore} choices hold. ${
        missedFailureIds.length === 0
          ? 'Read the note under each choice that does not hold.'
          : `The measuring points you chose missed ${missedFailureIds.length} of last month's failures: read what each one saw.`
      }`
  return { journeys, score, maxScore, goalMet, missedFailureIds, summary }
}

export function allSpecsPicked(
  scenario: SliSpecScenario,
  picks: Readonly<Record<string, SpecPick>>
): boolean {
  return scenario.journeys.every((journey) => {
    const pick = picks[journey.id]
    return pick?.sliType !== undefined && pick.basis !== undefined && pick.point !== undefined
  })
}

function withPick(
  scenario: SliSpecScenario,
  state: SpecState,
  journeyId: string,
  change: SpecPick
): SpecState {
  if (!findSpecJourney(scenario, journeyId)) return state
  const current = state.picks[journeyId] ?? {}
  const next = { ...current, ...change }
  if (
    next.sliType === current.sliType &&
    next.basis === current.basis &&
    next.point === current.point
  )
    return state
  return {
    ...state,
    picks: { ...state.picks, [journeyId]: next },
    dirty: state.lastEvaluation !== undefined,
  }
}

export function reduceSpec(
  scenario: SliSpecScenario,
  state: SpecState,
  action: SpecAction
): SpecState {
  switch (action.type) {
    case 'pickType':
      return withPick(scenario, state, action.journeyId, { sliType: action.sliType })
    case 'pickBasis':
      return withPick(scenario, state, action.journeyId, { basis: action.basis })
    case 'pickPoint':
      return withPick(scenario, state, action.journeyId, { point: action.point })
    case 'check': {
      const evaluation = evaluateSpec(scenario, state.picks)
      return {
        ...state,
        lastEvaluation: evaluation,
        dirty: false,
        goalMet: state.goalMet || evaluation.goalMet,
        checksAttempted: state.checksAttempted + 1,
      }
    }
    case 'reset':
      return startSpec(scenario, state.seed)
    case 'reseed':
      return startSpec(scenario, action.seed)
    default:
      return action satisfies never
  }
}
