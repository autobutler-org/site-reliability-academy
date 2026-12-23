import type {
  Line,
  MarkEvaluation,
  PostmortemMetadata,
  PostmortemSentence,
  RewriteEvaluation,
} from './types'

export const FACTOR_EFFECTS = ['made-possible', 'made-worse', 'made-longer'] as const

export type FactorEffect = (typeof FACTOR_EFFECTS)[number]

export const FACTOR_TRAPS = [
  'single-root-cause',
  'human-error',
  'counterfactual',
  'normal-use',
  'symptom',
] as const

export type FactorTrap = (typeof FACTOR_TRAPS)[number]

export interface FactorTrapDefinition {
  readonly id: FactorTrap
  readonly label: string
  readonly summary: string
}

export type FactorCandidate =
  | {
      readonly id: string
      readonly text: string
      readonly kind: 'factor'
      readonly effect: FactorEffect
      readonly explanation: string
    }
  | {
      readonly id: string
      readonly text: string
      readonly kind: 'trap'
      readonly trap: FactorTrap
      readonly explanation: string
    }

export const ACTION_FLAWS = ['no-owner', 'no-date', 'not-checkable', 'fixes-the-person'] as const

export type ActionFlaw = (typeof ACTION_FLAWS)[number]

export interface ActionFlawDefinition {
  readonly id: ActionFlaw
  readonly label: string
  readonly summary: string
}

export type ActionCandidate =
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
      readonly flaw: ActionFlaw
      readonly explanation: string
    }

/** An action item as the draft wrote it, and what it becomes once it can be finished. */
export interface VagueActionItem {
  readonly id: string
  readonly draftText: string
  readonly whyVague: string
  readonly title: string
  readonly costDays: number
  /** The working day, counted from 1, that the sharpened item promises. */
  readonly dueDay: number
  readonly candidates: readonly ActionCandidate[]
}

/** Something else the review meeting proposed, already written with an owner and a check. */
export interface ProposedActionItem {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly costDays: number
}

export type PlanItem =
  | {
      readonly id: string
      readonly kind: 'sharpened'
      readonly title: string
      readonly summary: string
      readonly costDays: number
      readonly dueDay: number
    }
  | {
      readonly id: string
      readonly kind: 'proposed'
      readonly title: string
      readonly summary: string
      readonly costDays: number
    }

/** A later moment when the conditions of the incident are met again. */
export interface FollowUpExposure {
  readonly id: string
  /** Work finished within this many working days is in place when the exposure arrives. */
  readonly afterDay: number
  readonly label: string
  readonly title: string
  readonly preventedBy: readonly string[]
  readonly shortenedBy: readonly string[]
  readonly slowMinutes: readonly [number, number]
  readonly fastMinutes: readonly [number, number]
  readonly preventedDetail: string
  /** `{minutes}` is replaced with the length of the repeat outage. */
  readonly recurredDetail: string
  readonly shortenedDetail: string
}

export interface PostmortemReviewScenario {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly description: string
  readonly seed: number
  readonly lines: readonly Line[]
  readonly metadata: PostmortemMetadata
  readonly sentences: readonly PostmortemSentence[]
  readonly factorPrompt: string
  readonly factorCandidates: readonly FactorCandidate[]
  readonly actionItems: readonly VagueActionItem[]
  readonly proposals: readonly ProposedActionItem[]
  readonly planIntro: string
  /** One label per working day after the review, in order. */
  readonly workingDays: readonly string[]
  readonly exposures: readonly FollowUpExposure[]
}

export interface FactorEvaluation {
  readonly foundFactorIds: readonly string[]
  readonly missedCount: number
  readonly missedEffects: readonly FactorEffect[]
  readonly trapFeedback: readonly {
    readonly candidateId: string
    readonly trap: FactorTrap
    readonly explanation: string
  }[]
  readonly totalFactors: number
  readonly factorsCorrect: boolean
  readonly summary: string
}

export type ActionFeedback =
  | {
      readonly status: 'good'
      readonly itemId: string
      readonly candidateId: string
      readonly explanation: string
    }
  | {
      readonly status: 'flawed'
      readonly itemId: string
      readonly candidateId: string
      readonly flaw: ActionFlaw
      readonly explanation: string
    }
  | {
      readonly status: 'missing'
      readonly itemId: string
      readonly explanation: string
    }

export interface ActionEvaluation {
  readonly feedback: readonly ActionFeedback[]
  readonly goodCount: number
  readonly total: number
  readonly allGood: boolean
  readonly flawsEncountered: readonly ActionFlaw[]
  readonly summary: string
}

export interface PlanEntry {
  readonly itemId: string
  readonly finishDay: number
  readonly finishLabel: string
  readonly late: boolean
}

export interface FollowUpEvent {
  readonly exposureId: string
  readonly label: string
  readonly title: string
  readonly status: 'prevented' | 'recurred'
  readonly outageMinutes: number
  readonly detail: string
}

export interface FollowUpSimulation {
  readonly entries: readonly PlanEntry[]
  readonly events: readonly FollowUpEvent[]
  readonly repeatIncidents: number
  readonly totalOutageMinutes: number
  readonly lateItemIds: readonly string[]
  readonly goalMet: boolean
  readonly summary: string
}

export interface PostmortemReviewState {
  readonly scenarioId: string
  readonly seed: number
  readonly markedIds: readonly string[]
  readonly markEvaluation?: MarkEvaluation
  readonly marksDirty: boolean
  readonly candidateOrder: Readonly<Record<string, readonly string[]>>
  readonly rewritePicks: Readonly<Record<string, string>>
  readonly rewriteEvaluation?: RewriteEvaluation
  readonly rewritesDirty: boolean
  readonly factorOrder: readonly string[]
  readonly selectedFactorIds: readonly string[]
  readonly factorEvaluation?: FactorEvaluation
  readonly factorsDirty: boolean
  readonly actionCandidateOrder: Readonly<Record<string, readonly string[]>>
  readonly actionPicks: Readonly<Record<string, string>>
  readonly actionEvaluation?: ActionEvaluation
  readonly actionsDirty: boolean
  readonly planOrder: readonly string[]
  readonly followUp?: FollowUpSimulation
  readonly planDirty: boolean
  readonly partOneMet: boolean
  readonly partTwoMet: boolean
  readonly partThreeMet: boolean
  readonly goalMet: boolean
}

export type PostmortemReviewAction =
  | { readonly type: 'toggleMark'; readonly sentenceId: string }
  | { readonly type: 'checkMarks' }
  | { readonly type: 'pickRewrite'; readonly sentenceId: string; readonly candidateId: string }
  | { readonly type: 'checkRewrites' }
  | { readonly type: 'toggleFactor'; readonly candidateId: string }
  | { readonly type: 'checkFactors' }
  | { readonly type: 'pickActionItem'; readonly itemId: string; readonly candidateId: string }
  | { readonly type: 'checkActionItems' }
  | { readonly type: 'movePlanItem'; readonly itemId: string; readonly toIndex: number }
  | { readonly type: 'shiftPlanItem'; readonly itemId: string; readonly delta: -1 | 1 }
  | { readonly type: 'playFollowUp' }
  | { readonly type: 'reset' }
  | { readonly type: 'reseed'; readonly seed: number }
