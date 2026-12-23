import type { Line } from '../decision/types'

export const SLI_TYPES = ['availability', 'latency', 'freshness', 'correctness'] as const
export type SliType = (typeof SLI_TYPES)[number]

export const SLI_BASES = ['request-based', 'window-based'] as const
export type SliBasis = (typeof SLI_BASES)[number]

export const MEASURING_POINTS = ['client', 'load-balancer', 'server', 'probe'] as const
export type MeasuringPoint = (typeof MEASURING_POINTS)[number]

export interface SpecOption<Id extends string> {
  readonly id: Id
  readonly label: string
  readonly summary: string
}

export interface JourneyFailure {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly seenBy: readonly MeasuringPoint[]
  readonly explanation: string
}

export interface SpecAnswer {
  readonly sliType: SliType
  readonly basis: SliBasis
  readonly point: MeasuringPoint
}

export interface SpecJourney {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly pathNote: string
  readonly trafficNote: string
  readonly answer: SpecAnswer
  readonly specification: string
  readonly implementation: string
  readonly blindSpot: string
  readonly typeNotes: Readonly<Record<SliType, string>>
  readonly basisNotes: Readonly<Record<SliBasis, string>>
  readonly pointNotes: Readonly<Record<MeasuringPoint, string>>
  readonly failures: readonly JourneyFailure[]
}

export interface SliSpecScenario {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly description: string
  readonly seed: number
  readonly journeys: readonly SpecJourney[]
  readonly lines: readonly Line[]
}

export interface SpecPick {
  readonly sliType?: SliType
  readonly basis?: SliBasis
  readonly point?: MeasuringPoint
}

export type PartFeedback<Choice extends string> =
  | { readonly status: 'right'; readonly choice: Choice; readonly explanation: string }
  | { readonly status: 'wrong'; readonly choice: Choice; readonly explanation: string }
  | { readonly status: 'missing' }

export interface FailureSighting {
  readonly failureId: string
  readonly title: string
  readonly seen: boolean
  readonly explanation: string
}

export interface JourneySpecFeedback {
  readonly journeyId: string
  readonly sliType: PartFeedback<SliType>
  readonly basis: PartFeedback<SliBasis>
  readonly point: PartFeedback<MeasuringPoint>
  readonly sightings: readonly FailureSighting[]
  readonly score: number
  readonly complete: boolean
}

export interface SpecEvaluation {
  readonly journeys: readonly JourneySpecFeedback[]
  readonly score: number
  readonly maxScore: number
  readonly goalMet: boolean
  readonly missedFailureIds: readonly string[]
  readonly summary: string
}

export interface SpecOptionOrder {
  readonly sliTypes: readonly SliType[]
  readonly bases: readonly SliBasis[]
  readonly points: readonly MeasuringPoint[]
}

export interface SpecState {
  readonly scenarioId: string
  readonly seed: number
  readonly journeyOrder: readonly string[]
  readonly optionOrder: Readonly<Record<string, SpecOptionOrder>>
  readonly picks: Readonly<Record<string, SpecPick>>
  readonly lastEvaluation?: SpecEvaluation
  readonly dirty: boolean
  readonly goalMet: boolean
  readonly checksAttempted: number
}

export type SpecAction =
  | { readonly type: 'pickType'; readonly journeyId: string; readonly sliType: SliType }
  | { readonly type: 'pickBasis'; readonly journeyId: string; readonly basis: SliBasis }
  | { readonly type: 'pickPoint'; readonly journeyId: string; readonly point: MeasuringPoint }
  | { readonly type: 'check' }
  | { readonly type: 'reset' }
  | { readonly type: 'reseed'; readonly seed: number }
