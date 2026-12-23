import type {
  IncidentShape,
  Line,
  SliId,
  Sourced,
  TrafficBaseline,
  TrafficIncident,
  TrafficSpec,
} from '../slo/types'

export type { IncidentShape, Line, SliId, Sourced, TrafficBaseline, TrafficIncident, TrafficSpec }

export interface BurnRateRule {
  readonly id: string
  readonly name: string
  readonly enabled: boolean
  readonly longWindowMinutes: number
  readonly shortWindowMinutes: number | null
  readonly burnRateThreshold: number
}

export interface BurnRateIncident extends TrafficIncident {
  readonly actionable: boolean
  readonly maxDelayMinutes: number | null
}

export interface BurnRateSlo {
  readonly sli: SliId
  readonly target: number
  readonly windowDays: number
}

export interface ArmedRuleRequirement {
  readonly maxLongWindowMinutes: number
  readonly maxBurnRateThreshold: number
}

export interface BurnRateGoal {
  readonly prompt: string
  readonly maxTotalPages: number
  readonly maxNoisePages: number
  readonly maxBudgetFractionBeforePage?: number
  readonly maxResetLagMinutes?: number
  readonly requiredIncidentIds?: readonly string[]
  readonly requireArmedRule?: ArmedRuleRequirement
}

export interface BurnRateProgressionStep {
  readonly id: string
  readonly label: string
  readonly takeaway: string
  readonly scenario: BurnRateScenario
}

export interface BurnRateScenarioSet {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly description: string
  readonly steps: readonly BurnRateProgressionStep[]
}

export interface BurnRateScenario extends TrafficSpec {
  readonly title: string
  readonly product: string
  readonly description: string
  readonly seed: number
  readonly bucketMinutes: number
  readonly slo: BurnRateSlo
  readonly incidents: readonly BurnRateIncident[]
  readonly initialRules: readonly BurnRateRule[]
  readonly goal: BurnRateGoal
  readonly lines: readonly Line[]
}

export const NOISE_REASONS = [
  'no-incident',
  'non-actionable-blip',
  'duplicate-incident',
  'stale-after-incident',
] as const

export type NoiseReason = (typeof NOISE_REASONS)[number]

export type PageClassification =
  | {
      readonly kind: 'caught'
      readonly incidentId: string
      readonly delayMinutes: number
      readonly incidentBudgetBeforePageEvents: number
      readonly incidentBudgetBeforePageFraction: number | null
      readonly cumulativeBudgetBeforePageEvents: number
      readonly cumulativeBudgetBeforePageFraction: number | null
    }
  | {
      readonly kind: 'noise'
      readonly reason: NoiseReason
      readonly incidentId?: string
    }

export interface FiredPage {
  readonly id: string
  readonly bucketIndex: number
  readonly firedAtMinute: number
  readonly resolvedAtMinute: number | null
  readonly durationMinutes: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly triggerRuleIds: readonly string[]
  readonly triggerRuleNames: readonly string[]
  readonly burnRate: number
  readonly classification: PageClassification
}

export type IncidentAlertResult =
  | {
      readonly status: 'caught'
      readonly incidentId: string
      readonly title: string
      readonly shape: IncidentShape
      readonly startMinute: number
      readonly durationMinutes: number
      readonly maxDelayMinutes: number | null
      readonly firstPageId: string
      readonly firstPageMinute: number
      readonly delayMinutes: number
      readonly resetLagMinutes: number
      readonly withinDelayTarget: boolean
      readonly incidentBudgetBeforePageEvents: number
      readonly incidentBudgetBeforePageFraction: number | null
      readonly cumulativeBudgetBeforePageEvents: number
      readonly cumulativeBudgetBeforePageFraction: number | null
      readonly totalIncidentBadEvents: number
      readonly totalIncidentBudgetFraction: number | null
      readonly duplicatePages: number
    }
  | {
      readonly status: 'missed'
      readonly incidentId: string
      readonly title: string
      readonly shape: IncidentShape
      readonly startMinute: number
      readonly durationMinutes: number
      readonly maxDelayMinutes: number | null
      readonly totalIncidentBadEvents: number
      readonly totalIncidentBudgetFraction: number | null
    }

export interface NoiseBreakdown {
  readonly noIncident: number
  readonly nonActionableBlip: number
  readonly duplicateIncident: number
  readonly staleAfterIncident: number
}

export interface TimelinePoint {
  readonly startMinute: number
  readonly endMinute: number
  readonly day: number
  readonly peakBurnRate: number
  readonly averageBurnRate: number
  readonly alerting: boolean
  readonly incidentIds: readonly string[]
}

export interface BurnRateScorecard {
  readonly totalPages: number
  readonly caughtPages: number
  readonly noisePages: number
  readonly noiseBreakdown: NoiseBreakdown
  readonly actionableIncidentCount: number
  readonly caughtIncidentCount: number
  readonly missedIncidentCount: number
  readonly lateIncidentCount: number
  readonly maxDelayMinutes: number | null
  readonly maxResetLagMinutes: number | null
  readonly maxBudgetFractionBeforeFirstPage: number | null
  readonly totalValidEvents: number
  readonly totalBadEvents: number
  readonly totalBudgetEvents: number
  readonly totalBudgetSpentFraction: number | null
  readonly incidentResults: readonly IncidentAlertResult[]
}

export interface BurnRateSimulation {
  readonly scenarioId: string
  readonly seed: number
  readonly sli: SliId
  readonly target: number
  readonly windowDays: number
  readonly bucketMinutes: number
  readonly totalMinutes: number
  readonly pages: readonly FiredPage[]
  readonly scorecard: BurnRateScorecard
  readonly timeline: readonly TimelinePoint[]
}

export interface GoalCriterion {
  readonly id: string
  readonly label: string
  readonly passed: boolean
  readonly detail: string
}

export interface GoalEvaluation {
  readonly met: boolean
  readonly criteria: readonly GoalCriterion[]
  readonly summary: string
}

export interface RulePatch {
  readonly name?: string
  readonly enabled?: boolean
  readonly longWindowMinutes?: number
  readonly shortWindowMinutes?: number | null
  readonly burnRateThreshold?: number
}

export interface SimulatorState {
  readonly scenarioId: string
  readonly seed: number
  readonly rules: readonly BurnRateRule[]
  readonly nextRuleNumber: number
  readonly currentDay: number
  readonly playing: boolean
  readonly goalMet: boolean
  readonly lastGoalCheck?: GoalEvaluation
  readonly checksAttempted: number
}

export type SimulatorAction =
  | { readonly type: 'updateRule'; readonly ruleId: string; readonly patch: RulePatch }
  | { readonly type: 'addRule' }
  | { readonly type: 'removeRule'; readonly ruleId: string }
  | { readonly type: 'resetRules' }
  | { readonly type: 'stepDay'; readonly delta: number }
  | { readonly type: 'setDay'; readonly day: number }
  | { readonly type: 'setPlaying'; readonly playing: boolean }
  | { readonly type: 'tick' }
  | { readonly type: 'checkGoal' }
  | { readonly type: 'reseed'; readonly seed: number }

export interface ProgressionState {
  readonly setId: string
  readonly currentIndex: number
  readonly completedStepIds: readonly string[]
}

export type ProgressionAction =
  | { readonly type: 'selectStep'; readonly index: number }
  | { readonly type: 'markStepComplete'; readonly stepId: string }
