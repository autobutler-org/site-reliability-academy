import type { Line } from '../decision/types'

export type { Line }

export const ENGAGEMENT_MODELS = ['embedded', 'consulting', 'platform', 'self-managed'] as const

export type EngagementModelId = (typeof ENGAGEMENT_MODELS)[number]

export interface EngagementModelDefinition {
  readonly id: EngagementModelId
  readonly label: string
  readonly shortLabel: string
  readonly capacityCost: number
  readonly summary: string
  readonly bestFor: string
}

export interface TeamFacts {
  readonly maturity: string
  readonly engineers: number
  readonly deploysPerWeek: number
  readonly pagesPerWeek: number
  readonly outOfHoursPagesPerWeek: number
  readonly toilPercent: number
  readonly toilSummary: string
}

export interface TeamQuarterNote {
  readonly quarter: 1 | 2
  readonly label: string
  readonly detail: string
}

export type TeamFitKind = 'best' | 'tempting-misfit' | 'misfit'

export interface TeamModelOutcome {
  readonly fit: TeamFitKind
  readonly headline: string
  readonly q1: TeamQuarterNote
  readonly q2: TeamQuarterNote
  readonly endPagesPerWeekRange: readonly [number, number]
  readonly endToilPercentRange: readonly [number, number]
  readonly velocityEffect: string
  readonly explanation: string
}

export interface EngagementTeam {
  readonly id: string
  readonly name: string
  readonly service: string
  readonly request: string
  readonly facts: TeamFacts
  readonly bestModel: EngagementModelId
  readonly temptingMisfit: EngagementModelId
  readonly outcomes: Readonly<Record<EngagementModelId, TeamModelOutcome>>
}

export interface HealthMetricRow {
  readonly id: string
  readonly metric: string
  readonly actual: string
  readonly benchmark: string
  readonly status: 'healthy' | 'warning' | 'unhealthy'
  readonly detail: string
}

export interface RotationMember {
  readonly id: string
  readonly name: string
  readonly role: string
  readonly shifts: number
  readonly pages: number
  readonly outOfHoursPages: number
  readonly note: string
}

export interface ToilCategory {
  readonly id: string
  readonly label: string
  readonly engineerWeeks: number
  readonly description: string
}

export interface OnCallHealthReport {
  readonly teamName: string
  readonly periodLabel: string
  readonly weeksInPeriod: number
  readonly teamEngineers: number
  readonly totalEngineerWeeks: number
  readonly costPerEngineerWeekUsd: number
  readonly toilCeilingPercent: number
  readonly totalShifts: number
  readonly pagesPerShift: number
  readonly totalPages: number
  readonly actionablePages: number
  readonly nonActionablePages: number
  readonly outOfHoursPages: number
  readonly toilCategories: readonly ToilCategory[]
  readonly rotation: readonly RotationMember[]
  readonly metrics: readonly HealthMetricRow[]
}

export type ResponseSide = 'ask' | 'offer'

export const HARMFUL_TRAPS = ['add-alert', 'try-harder', 'hire-hero', 'freeze-all'] as const

export type HarmfulTrapId = (typeof HARMFUL_TRAPS)[number]

export interface HarmfulTrapDefinition {
  readonly id: HarmfulTrapId
  readonly label: string
  readonly summary: string
}

export type ResponseOption =
  | {
      readonly id: string
      readonly side: ResponseSide
      readonly kind: 'helpful'
      readonly label: string
      readonly summary: string
      readonly explanation: string
      readonly missHint: string
      readonly pagesPerShiftReduction: number
      readonly toilWeeksRecovered: number
      readonly balancesRotation: boolean
    }
  | {
      readonly id: string
      readonly side: ResponseSide
      readonly kind: 'harmful'
      readonly trap: HarmfulTrapId
      readonly label: string
      readonly summary: string
      readonly explanation: string
      readonly pagesPerShiftPenalty: number
      readonly toilWeeksPenalty: number
    }

export interface EngagementScenario {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly description: string
  readonly seed: number
  readonly lines: readonly Line[]
  readonly sreCapacityUnits: number
  readonly sreCapacityNote: string
  readonly teams: readonly EngagementTeam[]
  readonly healthReport: OnCallHealthReport
  readonly responseOptions: readonly ResponseOption[]
}

export interface ToilSummary {
  readonly toilEngineerWeeks: number
  readonly projectEngineerWeeks: number
  readonly toilPercent: number
  readonly projectPercent: number
  readonly toilCostUsd: number
  readonly projectCostUsd: number
  readonly totalCostUsd: number
  readonly ceilingEngineerWeeks: number
  readonly overCeilingWeeks: number
  readonly overCeilingCostUsd: number
  readonly actionablePercent: number
  readonly nonActionablePercent: number
  readonly outOfHoursPercent: number
  readonly maxRotationMember: RotationMember
  readonly maxRotationSharePercent: number
}

export interface TeamSimulationResult {
  readonly teamId: string
  readonly teamName: string
  readonly model: EngagementModelId
  readonly fit: TeamFitKind
  readonly headline: string
  readonly q1: TeamQuarterNote
  readonly q2: TeamQuarterNote
  readonly endPagesPerWeek: number
  readonly endToilPercent: number
  readonly velocityEffect: string
  readonly explanation: string
}

export type EngagementEvaluation =
  | {
      readonly status: 'incomplete'
      readonly missingTeamIds: readonly string[]
      readonly capacityUsed: number
      readonly capacityLimit: number
      readonly goalMet: false
      readonly summary: string
    }
  | {
      readonly status: 'over-capacity'
      readonly capacityUsed: number
      readonly capacityLimit: number
      readonly overBy: number
      readonly goalMet: false
      readonly summary: string
    }
  | {
      readonly status: 'simulated'
      readonly capacityUsed: number
      readonly capacityLimit: number
      readonly results: readonly TeamSimulationResult[]
      readonly bestFitCount: number
      readonly totalTeams: number
      readonly goalMet: boolean
      readonly summary: string
    }

export type ResponseOptionFeedback =
  | {
      readonly status: 'helpful-picked'
      readonly optionId: string
      readonly side: ResponseSide
      readonly label: string
      readonly explanation: string
    }
  | {
      readonly status: 'harmful-picked'
      readonly optionId: string
      readonly side: ResponseSide
      readonly trap: HarmfulTrapId
      readonly label: string
      readonly explanation: string
    }

export interface ProjectedHealth {
  readonly pagesPerShift: number
  readonly toilEngineerWeeks: number
  readonly toilPercent: number
  readonly toilCostUsd: number
  readonly recoveredEngineerWeeks: number
  readonly recoveredCostUsd: number
  readonly maxRotationSharePercent: number
}

export interface HealthResponseEvaluation {
  readonly feedback: readonly ResponseOptionFeedback[]
  readonly helpfulPickedCount: number
  readonly totalHelpful: number
  readonly missedHelpfulIds: readonly string[]
  readonly missedHints: readonly string[]
  readonly harmfulPickedCount: number
  readonly trapsEncountered: readonly HarmfulTrapId[]
  readonly projected: ProjectedHealth
  readonly goalMet: boolean
  readonly summary: string
}

export interface EngagementState {
  readonly scenarioId: string
  readonly seed: number
  readonly modelPicks: Readonly<Record<string, EngagementModelId>>
  readonly engagementEvaluation?: EngagementEvaluation
  readonly engagementDirty: boolean
  readonly askOptionOrder: readonly string[]
  readonly offerOptionOrder: readonly string[]
  readonly selectedResponseIds: readonly string[]
  readonly healthEvaluation?: HealthResponseEvaluation
  readonly healthDirty: boolean
  readonly partOneMet: boolean
  readonly partTwoMet: boolean
  readonly goalMet: boolean
}

export type EngagementAction =
  | { readonly type: 'pickModel'; readonly teamId: string; readonly model: EngagementModelId }
  | { readonly type: 'runEngagement' }
  | { readonly type: 'toggleResponse'; readonly optionId: string }
  | { readonly type: 'checkResponses' }
  | { readonly type: 'reset' }
  | { readonly type: 'reseed'; readonly seed: number }
