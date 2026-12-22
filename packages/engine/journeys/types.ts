import type { Line } from '../decision/types'

export type { Line }

export const CANDIDATE_FLAWS = [
  'server-side',
  'average-hides-tail',
  'blind-vantage',
  'too-rare',
] as const

export type CandidateFlaw = (typeof CANDIDATE_FLAWS)[number]

export interface FlawDefinition {
  readonly id: CandidateFlaw
  readonly label: string
  readonly summary: string
}

export type MeasurementCandidate =
  | {
      readonly id: string
      readonly label: string
      readonly detail: string
      readonly kind: 'good'
      readonly sliTerm: string
      readonly explanation: string
    }
  | {
      readonly id: string
      readonly label: string
      readonly detail: string
      readonly kind: 'flawed'
      readonly flaw: CandidateFlaw
      readonly explanation: string
    }

export interface UserJourney {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly volumeNote: string
  readonly impactNote: string
  readonly priority: number
  readonly priorityReason: string
  readonly candidates: readonly MeasurementCandidate[]
}

export interface JourneysScenario {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly description: string
  readonly seed: number
  readonly journeys: readonly UserJourney[]
  readonly lines: readonly Line[]
}

export type OrderDirection = 'correct' | 'move-up' | 'move-down'

export interface JourneyOrderFeedback {
  readonly journeyId: string
  readonly actualRank: number
  readonly expectedRank: number
  readonly direction: OrderDirection
  readonly explanation: string
}

export type MeasurementFeedback =
  | {
      readonly status: 'good'
      readonly journeyId: string
      readonly candidateId: string
      readonly sliTerm: string
      readonly explanation: string
    }
  | {
      readonly status: 'flawed'
      readonly journeyId: string
      readonly candidateId: string
      readonly flaw: CandidateFlaw
      readonly explanation: string
    }
  | {
      readonly status: 'missing'
      readonly journeyId: string
      readonly explanation: string
    }

export interface JourneysEvaluation {
  readonly orderFeedback: readonly JourneyOrderFeedback[]
  readonly measurementFeedback: readonly MeasurementFeedback[]
  readonly orderScore: number
  readonly measurementScore: number
  readonly totalScore: number
  readonly maxScore: number
  readonly orderCorrect: boolean
  readonly measurementsCorrect: boolean
  readonly goalMet: boolean
  readonly flawsEncountered: readonly CandidateFlaw[]
  readonly summary: string
}

export interface JourneysState {
  readonly scenarioId: string
  readonly seed: number
  readonly order: readonly string[]
  readonly candidateOrder: Readonly<Record<string, readonly string[]>>
  readonly picks: Readonly<Record<string, string>>
  readonly lastEvaluation?: JourneysEvaluation
  readonly dirty: boolean
  readonly goalMet: boolean
  readonly checksAttempted: number
}

export type JourneysAction =
  | { readonly type: 'moveJourney'; readonly journeyId: string; readonly toIndex: number }
  | { readonly type: 'shiftJourney'; readonly journeyId: string; readonly delta: -1 | 1 }
  | { readonly type: 'pickCandidate'; readonly journeyId: string; readonly candidateId: string }
  | { readonly type: 'check' }
  | { readonly type: 'reset' }
  | { readonly type: 'reseed'; readonly seed: number }
