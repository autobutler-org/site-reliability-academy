import type { Severity, Trend } from '../incident'

export type { Severity, Trend }

export const WHEEL_ROLES = ['commander', 'ops', 'comms', 'liaison'] as const

export type WheelRole = (typeof WHEEL_ROLES)[number]

export type RoleSeat = 'engineer' | 'non-engineer'

export interface RoleMeta {
  readonly id: WheelRole
  readonly label: string
  readonly seat: RoleSeat
  readonly summary: string
}

export type IncidentStage = 'detect' | 'triage' | 'mitigate' | 'communicate' | 'explain' | 'outcome'

export type IncidentMilestone = 'detected' | 'mitigated' | 'explained'

export type CultureKind =
  | 'escalated-well'
  | 'asked-for-help'
  | 'blameless-comms'
  | 'delegated-well'
  | 'protected-responder'
  | 'kept-timeline'
  | 'solo-heroics'
  | 'interrupted-responder'
  | 'blameful-comms'
  | 'unverified-speculation'
  | 'unhelpful-comms'

export interface CultureSignal {
  readonly kind: CultureKind
  readonly points: number
  readonly note: string
}

export interface MetricJitter {
  readonly base: number
  readonly spread: number
  readonly unit: string
  readonly decimals?: number
}

export type SituationCue =
  | {
      readonly kind: 'page'
      readonly service: string
      readonly severity: Severity
      readonly title: string
      readonly detail: string
      readonly timeLabel: string
    }
  | {
      readonly kind: 'metric'
      readonly title: string
      readonly baseline: string
      readonly current: string
      readonly trend: string
      readonly summary: string
      readonly jitter?: MetricJitter
    }
  | {
      readonly kind: 'message'
      readonly speaker: string
      readonly channel: string
      readonly text: string
    }
  | {
      readonly kind: 'customer'
      readonly account: string
      readonly summary: string
      readonly detail: string
    }
  | {
      readonly kind: 'status'
      readonly component: string
      readonly state: 'operational' | 'degraded' | 'outage'
      readonly message: string
    }

export interface WheelHint {
  readonly id: string
  readonly releaseAfterMs: number
  readonly cost: number
  readonly text: string
  readonly recommendedChoiceId?: string
}

export interface WheelChoice {
  readonly id: string
  readonly label: string
  readonly detail: string
  readonly costMs: number
  readonly nextNodeId: string
  readonly feedback: string
  readonly marks?: readonly IncidentMilestone[]
  readonly culture?: readonly CultureSignal[]
}

export type OutcomeKind = 'resolved' | 'mitigated-only' | 'unresolved'

export interface WheelOutcome {
  readonly kind: OutcomeKind
  readonly headline: string
  readonly summary: string
  readonly causalChain: string
}

export type RoleNodeContent =
  | {
      readonly kind: 'decision'
      readonly title: string
      readonly stage: Exclude<IncidentStage, 'outcome'>
      readonly prompt: string
      readonly cues: readonly SituationCue[]
      readonly hints: readonly WheelHint[]
      readonly choices: readonly WheelChoice[]
    }
  | {
      readonly kind: 'outcome'
      readonly title: string
      readonly stage: 'outcome'
      readonly cues: readonly SituationCue[]
      readonly outcome: WheelOutcome
    }

export interface IncidentEvent {
  readonly id: string
  readonly timeLabel: string
  readonly title: string
  readonly facts: string
  readonly customerImpact: string
  readonly systemState: string
}

export interface WheelNode {
  readonly id: string
  readonly eventId?: string
  readonly byRole: Readonly<Partial<Record<WheelRole, RoleNodeContent>>>
}

export interface WheelScenario {
  readonly id: string
  readonly title: string
  readonly service: string
  readonly severity: Severity
  readonly summary: string
  readonly setting: string
  readonly defaultSeed: number
  readonly roles: readonly WheelRole[]
  readonly startNodeId: string
  readonly events?: readonly IncidentEvent[]
  readonly nodes: readonly WheelNode[]
}

export type HintSource = 'timed' | 'requested'

export interface RevealedHint {
  readonly nodeId: string
  readonly hintId: string
  readonly cost: number
  readonly source: HintSource
  readonly atMs: number
  readonly text: string
  readonly recommendedChoiceId?: string
}

export interface DecisionRecord {
  readonly nodeId: string
  readonly nodeTitle: string
  readonly choiceId: string
  readonly label: string
  readonly atMs: number
  readonly costMs: number
  readonly feedback: string
  readonly marks: readonly IncidentMilestone[]
  readonly culture: readonly CultureSignal[]
}

export interface WheelMarks {
  readonly detectedAtMs?: number
  readonly mitigatedAtMs?: number
  readonly explainedAtMs?: number
}

export interface LastFeedback {
  readonly choiceLabel: string
  readonly costMs: number
  readonly feedback: string
  readonly culture: readonly CultureSignal[]
}

export interface WheelState {
  readonly scenarioId: string
  readonly role: WheelRole
  readonly seed: number
  readonly status: 'running' | 'finished'
  readonly paused: boolean
  readonly clockMs: number
  readonly currentNodeId: string
  readonly nodeEnteredAtMs: number
  readonly choiceOrders: Readonly<Record<string, readonly string[]>>
  readonly marks: WheelMarks
  readonly revealedHints: readonly RevealedHint[]
  readonly history: readonly DecisionRecord[]
  readonly lastFeedback?: LastFeedback
}

export type WheelAction =
  | { readonly type: 'tick'; readonly deltaMs: number }
  | { readonly type: 'pause' }
  | { readonly type: 'resume' }
  | { readonly type: 'togglePause' }
  | { readonly type: 'requestHint' }
  | { readonly type: 'choose'; readonly choiceId: string }
  | { readonly type: 'restart'; readonly seed?: number; readonly role?: WheelRole }

export interface WheelScore {
  readonly basePoints: number
  readonly outcomePoints: number
  readonly timePenalty: number
  readonly hintPenalty: number
  readonly cultureDelta: number
  readonly total: number
  readonly timeToDetectMs?: number
  readonly timeToMitigateMs?: number
  readonly timeToExplainMs?: number
  readonly totalDurationMs: number
  readonly hintsUsed: number
  readonly goalMet: boolean
  readonly cultureBreakdown: readonly CultureSignal[]
}

export interface WheelRunSummary {
  readonly scenarioId: string
  readonly role: WheelRole
  readonly seed: number
  readonly outcomeKind: OutcomeKind
  readonly goalMet: boolean
  readonly score: WheelScore
}

export type WheelScoreMetric =
  'timeToDetect' | 'timeToMitigate' | 'timeToExplain' | 'hintsUsed' | 'cultureDelta' | 'totalScore'

export interface WheelScoreRow {
  readonly metric: WheelScoreMetric
  readonly label: string
  readonly value?: number
  readonly previous?: number
  readonly best?: number
  readonly trend?: Trend
  readonly moves: string
}
