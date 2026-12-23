import type { Line } from '../decision/types'
import type { TeamFitKind, TeamQuarterNote } from './types'

export const SRE_ENGAGEMENT_MODELS = [
  'embedded',
  'consulting',
  'platform',
  'self-managed',
  'hand-back',
] as const

export type SreEngagementModelId = (typeof SRE_ENGAGEMENT_MODELS)[number]

export interface SreEngagementModelDefinition {
  readonly id: SreEngagementModelId
  readonly label: string
  readonly shortLabel: string
  readonly capacityCost: number
  readonly summary: string
  readonly bestFor: string
}

export type SloStatus = 'defined' | 'partial' | 'none'

export interface SreTeamDiagnostics {
  readonly maturity: string
  readonly engineers: number
  readonly currentlyPagedBySre: boolean
  readonly sloStatus: SloStatus
  readonly sloDetail: string
  readonly toilMeasured: boolean
  readonly toilPercent: number | null
  readonly toilDetail: string
  readonly pagesPerEngineerPerShift: number
  readonly outOfHoursPercent: number
  readonly rotationSize: number
  readonly handBackReady: boolean
  readonly handBackDetail: string
}

export interface SreTeamModelOutcome {
  readonly fit: TeamFitKind
  readonly headline: string
  readonly q1: TeamQuarterNote
  readonly q2: TeamQuarterNote
  readonly endPagesPerEngineerRange: readonly [number, number]
  readonly endToilPercentRange: readonly [number, number]
  readonly sreToilImpact: number
  readonly srePagesImpact: number
  readonly explanation: string
}

export interface SreEngagementRequest {
  readonly id: string
  readonly name: string
  readonly service: string
  readonly request: string
  readonly diagnostics: SreTeamDiagnostics
  readonly bestModel: SreEngagementModelId
  readonly temptingMisfit: SreEngagementModelId
  readonly outcomes: Readonly<Record<SreEngagementModelId, SreTeamModelOutcome>>
}

export type SreTeamHealthStatus = 'healthy' | 'strained' | 'burned-out'

export type AttritionRisk = 'low' | 'elevated' | 'high'

export interface SreTeamHealthOutcome {
  readonly status: SreTeamHealthStatus
  readonly capacityUsed: number
  readonly capacityLimit: number
  readonly overBy: number
  readonly sreToilPercent: number
  readonly sreToilCeilingPercent: number
  readonly srePagesPerEngineer: number
  readonly sreProjectTimePercent: number
  readonly attritionRisk: AttritionRisk
  readonly headline: string
  readonly q1: TeamQuarterNote
  readonly q2: TeamQuarterNote
}

export interface SreTeamSimulationResult {
  readonly teamId: string
  readonly teamName: string
  readonly model: SreEngagementModelId
  readonly fit: TeamFitKind
  readonly headline: string
  readonly q1: TeamQuarterNote
  readonly q2: TeamQuarterNote
  readonly endPagesPerEngineer: number
  readonly endToilPercent: number
  readonly explanation: string
}

export type SreEngagementEvaluation =
  | {
      readonly status: 'incomplete'
      readonly missingTeamIds: readonly string[]
      readonly capacityUsed: number
      readonly capacityLimit: number
      readonly goalMet: false
      readonly summary: string
    }
  | {
      readonly status: 'simulated'
      readonly capacityUsed: number
      readonly capacityLimit: number
      readonly sreHealth: SreTeamHealthOutcome
      readonly results: readonly SreTeamSimulationResult[]
      readonly bestFitCount: number
      readonly totalTeams: number
      readonly goalMet: boolean
      readonly summary: string
    }

export const DOSSIER_SECTION_IDS = [
  'architecture',
  'slos',
  'observability',
  'runbooks',
  'capacity',
  'dependencies',
  'rollback',
  'secrets-access',
  'backup-restore',
] as const

export type DossierSectionId = (typeof DOSSIER_SECTION_IDS)[number]

export const FINDING_RATINGS = ['ok', 'follow-up', 'blocker'] as const

export type FindingRating = (typeof FINDING_RATINGS)[number]

export type ExpectedFindingKind = 'healthy' | 'follow-up' | 'blocker'

export type FindingCategory = 'reliability' | 'security-as-reliability' | 'operations'

export interface ReadinessItem {
  readonly id: string
  readonly sectionId: DossierSectionId
  readonly title: string
  readonly evidence: string
  readonly category: FindingCategory
  readonly expected: ExpectedFindingKind
  readonly whyItMatters: string
  readonly ifMissedInLaunch: string
  readonly ifOverblocked: string
}

export interface DossierSection {
  readonly id: DossierSectionId
  readonly title: string
  readonly summary: string
}

export const LAUNCH_DECISIONS = ['launch', 'launch-with-conditions', 'not-yet'] as const

export type LaunchDecision = (typeof LAUNCH_DECISIONS)[number]

export interface LaunchDecisionDefinition {
  readonly id: LaunchDecision
  readonly label: string
  readonly summary: string
}

export interface ReadinessDossier {
  readonly id: string
  readonly serviceName: string
  readonly ownerTeam: string
  readonly targetLaunch: string
  readonly summary: string
  readonly sections: readonly DossierSection[]
  readonly items: readonly ReadinessItem[]
}

export interface WiderJobScenario {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly description: string
  readonly seed: number
  readonly lines: readonly Line[]
  readonly sreCapacityUnits: number
  readonly sreToilCeilingPercent: number
  readonly sreCapacityNote: string
  readonly requests: readonly SreEngagementRequest[]
  readonly dossier: ReadinessDossier
}

export type ReadinessVerdict = 'defensible' | 'too-loose' | 'too-strict'

export interface LaunchTimelineEvent {
  readonly day: string
  readonly label: string
  readonly detail: string
  readonly severity: 'good' | 'watch' | 'incident'
}

export type ReadinessItemFeedbackStatus =
  | 'blocker-caught'
  | 'blocker-missed'
  | 'followup-caught'
  | 'followup-missed'
  | 'overblocked'
  | 'healthy-ok'
  | 'healthy-flagged-followup'

export interface ReadinessItemFeedback {
  readonly itemId: string
  readonly sectionId: DossierSectionId
  readonly title: string
  readonly category: FindingCategory
  readonly chosen: FindingRating
  readonly expected: ExpectedFindingKind
  readonly status: ReadinessItemFeedbackStatus
  readonly note: string
}

export interface LaunchOutcomeMetrics {
  readonly launchDelayDays: number
  readonly incidentsInFirst30Days: number
  readonly first30DaysSloPercent: number
  readonly blockersCaught: number
  readonly totalBlockers: number
  readonly unnecessaryBlockers: number
  readonly followUpsNoted: number
  readonly totalFollowUps: number
}

export interface ReadinessReviewEvaluation {
  readonly verdict: ReadinessVerdict
  readonly decision: LaunchDecision
  readonly goalMet: boolean
  readonly headline: string
  readonly summary: string
  readonly tradeoffNote: string
  readonly metrics: LaunchOutcomeMetrics
  readonly timeline: readonly LaunchTimelineEvent[]
  readonly itemFeedback: readonly ReadinessItemFeedback[]
}

export interface WiderJobState {
  readonly scenarioId: string
  readonly seed: number
  readonly modelPicks: Readonly<Record<string, SreEngagementModelId>>
  readonly engagementEvaluation?: SreEngagementEvaluation
  readonly engagementDirty: boolean
  readonly findingRatings: Readonly<Record<string, FindingRating>>
  readonly launchDecision?: LaunchDecision
  readonly reviewEvaluation?: ReadinessReviewEvaluation
  readonly reviewDirty: boolean
  readonly partOneMet: boolean
  readonly partTwoMet: boolean
  readonly goalMet: boolean
}

export type WiderJobAction =
  | { readonly type: 'pickModel'; readonly teamId: string; readonly model: SreEngagementModelId }
  | { readonly type: 'runEngagement' }
  | { readonly type: 'rateFinding'; readonly itemId: string; readonly rating: FindingRating }
  | { readonly type: 'pickDecision'; readonly decision: LaunchDecision }
  | { readonly type: 'runReview' }
  | { readonly type: 'reset' }
  | { readonly type: 'reseed'; readonly seed: number }
