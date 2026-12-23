import { hash01 } from '../telemetry/rng'
import type {
  CandidateFlaw,
  FlawDefinition,
  JourneyOrderFeedback,
  JourneysAction,
  JourneysEvaluation,
  JourneysScenario,
  JourneysState,
  MeasurementFeedback,
  OrderDirection,
  UserJourney,
} from './types'

export const FLAW_CATALOG: Readonly<Record<CandidateFlaw, FlawDefinition>> = {
  'server-side': {
    id: 'server-side',
    label: 'Server-side number',
    summary: 'Tracks machine internals that customers never feel directly.',
  },
  'average-hides-tail': {
    id: 'average-hides-tail',
    label: 'Average hides the slow tail',
    summary: 'A single mean lets fast requests hide long waits for unlucky customers.',
  },
  'blind-vantage': {
    id: 'blind-vantage',
    label: 'Measured behind the failure',
    summary: 'Counts only requests that arrive inside, missing traffic dropped at the front door.',
  },
  'too-rare': {
    id: 'too-rare',
    label: 'Too rare to signal trouble',
    summary: 'Happens too infrequently to warn you when everyday customer traffic breaks.',
  },
}

export function seededShuffle<T>(
  items: readonly T[],
  keyPrefix: string,
  seed: number
): readonly T[] {
  const keyed = items.map((item, index) => ({
    item,
    sortKey: hash01(`${keyPrefix}:${seed}:${index}`),
    index,
  }))
  return [...keyed]
    .sort((a, b) => (a.sortKey === b.sortKey ? a.index - b.index : a.sortKey - b.sortKey))
    .map((entry) => entry.item)
}

export function canonicalJourneyOrder(scenario: JourneysScenario): readonly string[] {
  return [...scenario.journeys].sort((a, b) => a.priority - b.priority).map((journey) => journey.id)
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

function initialJourneyOrder(scenario: JourneysScenario, seed: number): readonly string[] {
  const canonical = canonicalJourneyOrder(scenario)
  if (canonical.length <= 1) return canonical
  const shuffled = seededShuffle(canonical, `${scenario.id}:journeys`, seed)
  if (!arraysEqual(shuffled, canonical)) return shuffled
  return [...shuffled.slice(1), shuffled[0]]
}

function initialCandidateOrder(
  scenario: JourneysScenario,
  seed: number
): Readonly<Record<string, readonly string[]>> {
  const entries = scenario.journeys.map((journey) => [
    journey.id,
    seededShuffle(
      journey.candidates.map((candidate) => candidate.id),
      `${scenario.id}:candidates:${journey.id}`,
      seed
    ),
  ])
  return Object.fromEntries(entries)
}

export function startJourneys(scenario: JourneysScenario, seed = scenario.seed): JourneysState {
  return {
    scenarioId: scenario.id,
    seed,
    order: initialJourneyOrder(scenario, seed),
    candidateOrder: initialCandidateOrder(scenario, seed),
    picks: {},
    dirty: false,
    goalMet: false,
    checksAttempted: 0,
  }
}

export function findJourney(
  scenario: JourneysScenario,
  journeyId: string
): UserJourney | undefined {
  return scenario.journeys.find((journey) => journey.id === journeyId)
}

function orderExplanation(
  actualRank: number,
  direction: OrderDirection,
  journey: UserJourney
): string {
  switch (direction) {
    case 'correct':
      return `Right spot (#${actualRank}): ${journey.priorityReason}`
    case 'move-up':
      return `Ranks too low (#${actualRank}): ${journey.priorityReason}`
    case 'move-down':
      return `Ranks too high (#${actualRank}): ${journey.priorityReason}`
    default:
      return direction satisfies never
  }
}

export function evaluateJourneys(
  scenario: JourneysScenario,
  order: readonly string[],
  picks: Readonly<Record<string, string>>
): JourneysEvaluation {
  const journeyById = new Map(scenario.journeys.map((journey) => [journey.id, journey]))
  const totalJourneys = scenario.journeys.length

  const orderFeedback: JourneyOrderFeedback[] = order.flatMap((journeyId, index) => {
    const journey = journeyById.get(journeyId)
    if (!journey) return []
    const actualRank = index + 1
    const expectedRank = journey.priority
    const direction: OrderDirection =
      actualRank === expectedRank ? 'correct' : actualRank > expectedRank ? 'move-up' : 'move-down'
    return [
      {
        journeyId,
        actualRank,
        expectedRank,
        direction,
        explanation: orderExplanation(actualRank, direction, journey),
      },
    ]
  })

  const measurementFeedback: MeasurementFeedback[] = order.flatMap(
    (journeyId): MeasurementFeedback[] => {
      const journey = journeyById.get(journeyId)
      if (!journey) return []
      const candidateId = picks[journeyId]
      const candidate = journey.candidates.find((item) => item.id === candidateId)
      if (!candidate) {
        return [
          {
            status: 'missing' as const,
            journeyId,
            explanation: `Pick a measurement for "${journey.title}" to score it.`,
          },
        ]
      }
      if (candidate.kind === 'good') {
        return [
          {
            status: 'good' as const,
            journeyId,
            candidateId: candidate.id,
            sliTerm: candidate.sliTerm,
            explanation: candidate.explanation,
          },
        ]
      }
      return [
        {
          status: 'flawed' as const,
          journeyId,
          candidateId: candidate.id,
          flaw: candidate.flaw,
          explanation: candidate.explanation,
        },
      ]
    }
  )

  const orderScore = orderFeedback.filter((item) => item.direction === 'correct').length
  const measurementScore = measurementFeedback.filter((item) => item.status === 'good').length
  const orderCorrect = orderScore === totalJourneys
  const measurementsCorrect = measurementScore === totalJourneys
  const goalMet = orderCorrect && measurementsCorrect

  const flawsEncountered: CandidateFlaw[] = []
  for (const item of measurementFeedback) {
    if (item.status === 'flawed' && !flawsEncountered.includes(item.flaw)) {
      flawsEncountered.push(item.flaw)
    }
  }

  const missedMeasurements = totalJourneys - measurementScore
  const summary = goalMet
    ? `All ${totalJourneys} user journeys are ranked by customer impact and every journey has a customer-facing SLI.`
    : orderCorrect
      ? `Your journey ranking is right; revise the ${missedMeasurements} ${missedMeasurements === 1 ? 'measurement' : 'measurements'} flagged below so each tracks what customers feel.`
      : measurementsCorrect
        ? `All ${totalJourneys} measurements track the customer experience; adjust the journey order so the highest-impact journeys sit at the top.`
        : `${orderScore} of ${totalJourneys} journeys are in the right rank and ${measurementScore} of ${totalJourneys} measurements track the customer experience — review each note below and check again.`

  return {
    orderFeedback,
    measurementFeedback,
    orderScore,
    measurementScore,
    totalScore: orderScore + measurementScore,
    maxScore: totalJourneys * 2,
    orderCorrect,
    measurementsCorrect,
    goalMet,
    flawsEncountered,
    summary,
  }
}

export function allJourneysPicked(
  scenario: JourneysScenario,
  picks: Readonly<Record<string, string>>
): boolean {
  return scenario.journeys.every((journey) => {
    const picked = picks[journey.id]
    return picked !== undefined && journey.candidates.some((candidate) => candidate.id === picked)
  })
}

function reorder(
  order: readonly string[],
  journeyId: string,
  toIndex: number
): readonly string[] | undefined {
  const fromIndex = order.indexOf(journeyId)
  if (fromIndex < 0) return undefined
  const bounded = Math.min(order.length - 1, Math.max(0, Math.round(toIndex)))
  if (bounded === fromIndex) return undefined
  const without = order.filter((id) => id !== journeyId)
  return [...without.slice(0, bounded), journeyId, ...without.slice(bounded)]
}

export function reduceJourneys(
  scenario: JourneysScenario,
  state: JourneysState,
  action: JourneysAction
): JourneysState {
  switch (action.type) {
    case 'moveJourney': {
      const nextOrder = reorder(state.order, action.journeyId, action.toIndex)
      if (!nextOrder) return state
      return {
        ...state,
        order: nextOrder,
        dirty: state.lastEvaluation !== undefined,
      }
    }
    case 'shiftJourney': {
      const currentIndex = state.order.indexOf(action.journeyId)
      if (currentIndex < 0) return state
      const nextOrder = reorder(state.order, action.journeyId, currentIndex + action.delta)
      if (!nextOrder) return state
      return {
        ...state,
        order: nextOrder,
        dirty: state.lastEvaluation !== undefined,
      }
    }
    case 'pickCandidate': {
      const journey = findJourney(scenario, action.journeyId)
      if (!journey) return state
      const validCandidate = journey.candidates.some(
        (candidate) => candidate.id === action.candidateId
      )
      if (!validCandidate || state.picks[action.journeyId] === action.candidateId) return state
      return {
        ...state,
        picks: { ...state.picks, [action.journeyId]: action.candidateId },
        dirty: state.lastEvaluation !== undefined,
      }
    }
    case 'check': {
      const evaluation = evaluateJourneys(scenario, state.order, state.picks)
      return {
        ...state,
        lastEvaluation: evaluation,
        dirty: false,
        goalMet: state.goalMet || evaluation.goalMet,
        checksAttempted: state.checksAttempted + 1,
      }
    }
    case 'reset':
      return startJourneys(scenario, state.seed)
    case 'reseed':
      return startJourneys(scenario, action.seed)
    default:
      return action satisfies never
  }
}
