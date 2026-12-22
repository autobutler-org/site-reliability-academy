import type { Line } from '../decision/types'

export type { Line }

export const POSTMORTEM_SECTIONS = [
  'summary',
  'impact',
  'timeline',
  'contributingFactors',
  'whatWentWell',
] as const

export type PostmortemSectionId = (typeof POSTMORTEM_SECTIONS)[number]

export const REWRITE_FLAWS = ['blame-shifted', 'passive-hides-fact', 'drops-the-fact'] as const

export type RewriteFlaw = (typeof REWRITE_FLAWS)[number]

export interface RewriteFlawDefinition {
  readonly id: RewriteFlaw
  readonly label: string
  readonly summary: string
}

export type RewriteCandidate =
  | {
      readonly id: string
      readonly text: string
      readonly kind: 'good'
      readonly explanation: string
    }
  | {
      readonly id: string
      readonly text: string
      readonly kind: 'flawed'
      readonly flaw: RewriteFlaw
      readonly explanation: string
    }

export type PostmortemSentence =
  | {
      readonly id: string
      readonly section: PostmortemSectionId
      readonly text: string
      readonly kind: 'clean'
      readonly cleanReason: string
    }
  | {
      readonly id: string
      readonly section: PostmortemSectionId
      readonly text: string
      readonly kind: 'blaming'
      readonly blameReason: string
      readonly candidates: readonly RewriteCandidate[]
    }

export type BlamingSentence = Extract<PostmortemSentence, { readonly kind: 'blaming' }>

export type RiskMitigation = 'pool-isolation' | 'config-guardrails' | 'fast-detection'

export type BacklogItem =
  | {
      readonly id: string
      readonly kind: 'action-item'
      readonly title: string
      readonly summary: string
      readonly costWeeks: number
      readonly prevents: string
      readonly mitigations: readonly RiskMitigation[]
    }
  | {
      readonly id: string
      readonly kind: 'feature'
      readonly title: string
      readonly summary: string
      readonly costWeeks: number
      readonly businessImpact: string
      readonly committed: boolean
    }

export interface PostmortemMetadata {
  readonly incidentId: string
  readonly title: string
  readonly date: string
  readonly durationMinutes: number
  readonly severity: string
  readonly services: readonly string[]
  readonly authors: readonly string[]
}

export interface PostmortemScenario {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly description: string
  readonly seed: number
  readonly lines: readonly Line[]
  readonly metadata: PostmortemMetadata
  readonly sentences: readonly PostmortemSentence[]
  readonly quarterLabel: string
  readonly quarterCapacityWeeks: number
  readonly minimumFeaturesShipped: number
  readonly backlog: readonly BacklogItem[]
}

export interface MarkEvaluation {
  readonly foundBlamingIds: readonly string[]
  readonly missedBlamingIds: readonly string[]
  readonly missedSections: readonly PostmortemSectionId[]
  readonly falsePositiveFeedback: readonly {
    readonly sentenceId: string
    readonly explanation: string
  }[]
  readonly totalBlaming: number
  readonly marksCorrect: boolean
  readonly summary: string
}

export type RewriteFeedback =
  | {
      readonly status: 'good'
      readonly sentenceId: string
      readonly candidateId: string
      readonly rewrittenText: string
      readonly explanation: string
    }
  | {
      readonly status: 'flawed'
      readonly sentenceId: string
      readonly candidateId: string
      readonly flaw: RewriteFlaw
      readonly explanation: string
    }
  | {
      readonly status: 'missing'
      readonly sentenceId: string
      readonly explanation: string
    }

export interface RewriteEvaluation {
  readonly feedback: readonly RewriteFeedback[]
  readonly goodCount: number
  readonly totalBlaming: number
  readonly allGood: boolean
  readonly flawsEncountered: readonly RewriteFlaw[]
  readonly summary: string
}

export interface ScheduledBacklog {
  readonly scheduledIds: readonly string[]
  readonly deferredIds: readonly string[]
  readonly usedWeeks: number
  readonly remainingWeeks: number
  readonly actionItemsScheduled: number
  readonly featuresScheduled: number
}

export interface QuarterMonthEvent {
  readonly month: 1 | 2 | 3
  readonly label: string
  readonly title: string
  readonly status: 'prevented' | 'recurred' | 'shipped' | 'slipped'
  readonly outageMinutes: number
  readonly detail: string
}

export type QuarterOutcomeKind =
  'goal-met' | 'incident-recurred' | 'committed-feature-slipped' | 'roadmap-starved'

export interface QuarterSimulation {
  readonly schedule: ScheduledBacklog
  readonly events: readonly QuarterMonthEvent[]
  readonly repeatIncidents: number
  readonly totalOutageMinutes: number
  readonly committedShipped: boolean
  readonly featuresShippedCount: number
  readonly actionItemsCount: number
  readonly outcome: QuarterOutcomeKind
  readonly goalMet: boolean
  readonly summary: string
}

export interface PostmortemState {
  readonly scenarioId: string
  readonly seed: number
  readonly markedIds: readonly string[]
  readonly markEvaluation?: MarkEvaluation
  readonly marksDirty: boolean
  readonly candidateOrder: Readonly<Record<string, readonly string[]>>
  readonly rewritePicks: Readonly<Record<string, string>>
  readonly rewriteEvaluation?: RewriteEvaluation
  readonly rewritesDirty: boolean
  readonly backlogOrder: readonly string[]
  readonly quarterSimulation?: QuarterSimulation
  readonly roadmapDirty: boolean
  readonly partOneMet: boolean
  readonly partTwoMet: boolean
  readonly goalMet: boolean
}

export type PostmortemAction =
  | { readonly type: 'toggleMark'; readonly sentenceId: string }
  | { readonly type: 'checkMarks' }
  | { readonly type: 'pickRewrite'; readonly sentenceId: string; readonly candidateId: string }
  | { readonly type: 'checkRewrites' }
  | { readonly type: 'moveBacklogItem'; readonly itemId: string; readonly toIndex: number }
  | { readonly type: 'shiftBacklogItem'; readonly itemId: string; readonly delta: -1 | 1 }
  | { readonly type: 'runQuarter' }
  | { readonly type: 'reset' }
  | { readonly type: 'reseed'; readonly seed: number }
