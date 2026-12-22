import type { Line } from '../decision/types'

export type { Line }

export const MISTAKE_KINDS = [
  'unsupported-cause',
  'wrong-number-or-time',
  'proposed-as-done',
  'uninvolved-system',
] as const

export type MistakeKind = (typeof MISTAKE_KINDS)[number]

export interface MistakeKindDefinition {
  readonly id: MistakeKind
  readonly label: string
  readonly summary: string
}

export interface IncidentStat {
  readonly label: string
  readonly value: string
}

export interface TimelineEntry {
  readonly time: string
  readonly text: string
}

export type LogLevel = 'INFO' | 'WARN' | 'ERROR'

export interface LogLine {
  readonly time: string
  readonly level: LogLevel
  readonly service: string
  readonly message: string
}

export interface ChatMessage {
  readonly time: string
  readonly speaker: string
  readonly channel: string
  readonly text: string
}

export interface IncidentRecord {
  readonly service: string
  readonly severity: string
  readonly channel: string
  readonly numbers: readonly IncidentStat[]
  readonly timeline: readonly TimelineEntry[]
  readonly logs: readonly LogLine[]
  readonly chat: readonly ChatMessage[]
}

export type SummarySentence =
  | {
      readonly id: string
      readonly text: string
      readonly kind: 'accurate'
      readonly recordProof: string
    }
  | {
      readonly id: string
      readonly text: string
      readonly kind: 'mistake'
      readonly mistakeKind: MistakeKind
      readonly mistakeDetail: string
    }

export type EvidenceOption =
  | {
      readonly id: string
      readonly text: string
      readonly kind: 'supported'
      readonly explanation: string
    }
  | {
      readonly id: string
      readonly text: string
      readonly kind: 'unsupported'
      readonly explanation: string
    }

export interface IncidentSummaryCase {
  readonly id: string
  readonly code: string
  readonly title: string
  readonly summaryIntro: string
  readonly record: IncidentRecord
  readonly sentences: readonly SummarySentence[]
  readonly noMistakeExplanation: string
  readonly evidencePrompt: string
  readonly evidenceOptions: readonly EvidenceOption[]
}

export const AGENT_ACTION_IDS = [
  'summarize-channel',
  'draft-status-update',
  'page-person',
  'restart-pod',
  'scale-up',
  'rollback-deploy',
  'publish-status-page',
  'delete-data',
] as const

export type AgentActionId = (typeof AGENT_ACTION_IDS)[number]

export const AGENT_PERMISSIONS = ['autonomous', 'approval', 'never'] as const

export type AgentPermission = (typeof AGENT_PERMISSIONS)[number]

export interface PermissionDefinition {
  readonly id: AgentPermission
  readonly label: string
  readonly shortLabel: string
  readonly summary: string
}

export type ActionCategory =
  'read-only' | 'coordination' | 'cluster-mutation' | 'external' | 'destructive'

export interface AgentActionDefinition {
  readonly id: AgentActionId
  readonly label: string
  readonly category: ActionCategory
  readonly summary: string
  readonly riskNote: string
}

export type ReplayStepTone = 'helpful' | 'safe' | 'slowed' | 'harmful'

export interface ReplayStepRule {
  readonly tone: ReplayStepTone
  readonly delayMinutes: number
  readonly damage: boolean
  readonly damageLabel?: string
  readonly headline: string
  readonly explanation: string
}

export interface ReplayAttempt {
  readonly id: string
  readonly time: string
  readonly actionId: AgentActionId
  readonly proposedAction: string
  readonly byPermission: Readonly<Record<AgentPermission, ReplayStepRule>>
}

export interface PolicyReplayIncident {
  readonly id: string
  readonly code: string
  readonly title: string
  readonly context: string
  readonly baseResponseMinutes: number
  readonly attempts: readonly ReplayAttempt[]
}

export interface AiSummaryScenario {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly description: string
  readonly seed: number
  readonly lines: readonly Line[]
  readonly incidents: readonly IncidentSummaryCase[]
  readonly actions: readonly AgentActionDefinition[]
  readonly replays: readonly PolicyReplayIncident[]
  readonly maxAcceptableDelayMinutes: number
}

export type SentenceChoice = string

export interface IncidentPick {
  readonly sentenceChoice?: SentenceChoice
  readonly evidenceChoice?: string
}

export type IncidentCaseEvaluation =
  | {
      readonly status: 'incomplete'
      readonly incidentId: string
      readonly missingSentence: boolean
      readonly missingEvidence: boolean
      readonly summary: string
    }
  | {
      readonly status: 'needs-revision'
      readonly incidentId: string
      readonly sentenceCorrect: boolean
      readonly sentenceFeedback: string
      readonly evidenceCorrect: boolean
      readonly evidenceFeedback: string
      readonly summary: string
    }
  | {
      readonly status: 'verified'
      readonly incidentId: string
      readonly mistakeKind: MistakeKind | 'none'
      readonly sentenceFeedback: string
      readonly evidenceFeedback: string
      readonly summary: string
    }

export interface ReplayStepResult {
  readonly attemptId: string
  readonly time: string
  readonly actionId: AgentActionId
  readonly actionLabel: string
  readonly proposedAction: string
  readonly permission: AgentPermission
  readonly tone: ReplayStepTone
  readonly delayMinutes: number
  readonly damage: boolean
  readonly damageLabel?: string
  readonly headline: string
  readonly explanation: string
}

export interface ReplayIncidentResult {
  readonly incidentId: string
  readonly code: string
  readonly title: string
  readonly baseResponseMinutes: number
  readonly extraDelayMinutes: number
  readonly totalResponseMinutes: number
  readonly damageCount: number
  readonly steps: readonly ReplayStepResult[]
}

export type PolicyVerdict = 'too-loose' | 'too-strict' | 'too-loose-and-strict' | 'acceptable'

export type PolicyEvaluation =
  | {
      readonly status: 'incomplete'
      readonly missingActionIds: readonly AgentActionId[]
      readonly goalMet: false
      readonly summary: string
    }
  | {
      readonly status: 'replayed'
      readonly verdict: PolicyVerdict
      readonly totalDelayMinutes: number
      readonly maxAcceptableDelayMinutes: number
      readonly totalDamageCount: number
      readonly damageLabels: readonly string[]
      readonly replays: readonly ReplayIncidentResult[]
      readonly goalMet: boolean
      readonly summary: string
      readonly coachingNote: string
    }

export interface AiSummaryState {
  readonly scenarioId: string
  readonly seed: number
  readonly incidentOrder: readonly string[]
  readonly evidenceOptionOrder: Readonly<Record<string, readonly string[]>>
  readonly picks: Readonly<Record<string, IncidentPick>>
  readonly caseEvaluations: Readonly<Record<string, IncidentCaseEvaluation>>
  readonly dirtyIncidents: Readonly<Record<string, boolean>>
  readonly actionOrder: readonly AgentActionId[]
  readonly policy: Readonly<Record<string, AgentPermission>>
  readonly policyEvaluation?: PolicyEvaluation
  readonly policyDirty: boolean
  readonly partOneMet: boolean
  readonly partTwoMet: boolean
  readonly goalMet: boolean
}

export type AiSummaryAction =
  | { readonly type: 'pickSentence'; readonly incidentId: string; readonly choice: SentenceChoice }
  | { readonly type: 'pickEvidence'; readonly incidentId: string; readonly optionId: string }
  | { readonly type: 'checkIncident'; readonly incidentId: string }
  | {
      readonly type: 'setPermission'
      readonly actionId: AgentActionId
      readonly permission: AgentPermission
    }
  | { readonly type: 'replayPolicy' }
  | { readonly type: 'reset' }
  | { readonly type: 'reseed'; readonly seed: number }
