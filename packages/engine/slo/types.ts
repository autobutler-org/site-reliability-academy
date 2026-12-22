import type { Line, Sourced } from '../decision/types'

export type { Line, Sourced }

export const SLI_IDS = ['availability', 'latency-300ms', 'latency-1000ms'] as const
export type SliId = (typeof SLI_IDS)[number]

export interface SliDefinition {
  readonly id: SliId
  readonly label: string
  readonly shortLabel: string
  readonly goodDescription: string
  readonly validDescription: string
  readonly eventNoun: string
}

export type IncidentShape =
  'hard-outage' | 'slow-degradation' | 'spike' | 'flappy-blip' | 'planned-spend'

export type PeriodLabel = 'month' | 'quarter'

export interface IncidentDutyCycle {
  readonly onMinutes: number
  readonly offMinutes: number
}

export interface TrafficIncident {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly shape: IncidentShape
  readonly optional?: boolean
  readonly startDay: number
  readonly startHour: number
  readonly startMinute?: number
  readonly durationHours: number
  readonly durationMinutes?: number
  readonly dutyCycle?: IncidentDutyCycle
  readonly addedErrorRate: Sourced
  readonly addedSlow300msRate: Sourced
  readonly addedSlow1000msRate: Sourced
}

export interface TrafficBaseline {
  readonly errorRate: Sourced
  readonly slow300msRate: Sourced
  readonly slow1000msRate: Sourced
}

export interface TrafficBucket {
  readonly index: number
  readonly day: number
  readonly hour: number
  readonly requests: number
  readonly errors: number
  readonly slowOver300ms: number
  readonly slowOver1000ms: number
  readonly incidents: readonly string[]
}

export interface TimedTrafficBucket extends TrafficBucket {
  readonly minute: number
  readonly startMinute: number
}

export interface TrafficSpec {
  readonly id: string
  readonly windowDays: number
  readonly baseRequestsPerHour: Sourced
  readonly baseline: TrafficBaseline
  readonly incidents: readonly TrafficIncident[]
}

export interface TrafficPeriod {
  readonly scenarioId: string
  readonly seed: number
  readonly windowDays: number
  readonly bucketMinutes: number
  readonly buckets: readonly TimedTrafficBucket[]
  readonly incidents: readonly TrafficIncident[]
}

export interface MonthTraffic {
  readonly scenarioId: string
  readonly seed: number
  readonly windowDays: number
  readonly buckets: readonly TrafficBucket[]
  readonly incidents: readonly TrafficIncident[]
}

export interface EventCounts {
  readonly valid: number
  readonly good: number
  readonly bad: number
}

export interface BudgetBucket {
  readonly index: number
  readonly day: number
  readonly hour: number
  readonly valid: number
  readonly good: number
  readonly bad: number
  readonly cumulativeBad: number
  readonly remainingEvents: number
  readonly remainingFraction: number | null
  readonly incidents: readonly string[]
}

export interface DayBudget {
  readonly day: number
  readonly valid: number
  readonly good: number
  readonly bad: number
  readonly cumulativeValid: number
  readonly cumulativeGood: number
  readonly cumulativeBad: number
  readonly spentEvents: number
  readonly remainingEvents: number
  readonly spentMinutes: number
  readonly remainingMinutes: number
  readonly remainingFraction: number | null
  readonly attainedToDate: number
  readonly incidents: readonly string[]
}

export type BudgetOutcome =
  | { readonly status: 'within-budget'; readonly met: true }
  | { readonly status: 'exact'; readonly met: true; readonly exhaustedDay: number }
  | {
      readonly status: 'breached'
      readonly met: false
      readonly exhaustedDay: number
      readonly breachedDay: number
    }

export interface SpendBreakdown {
  readonly plannedEvents: number
  readonly incidentEvents: number
  readonly backgroundEvents: number
  readonly plannedMinutes: number
  readonly incidentMinutes: number
  readonly backgroundMinutes: number
}

export type BudgetPosture = 'ready' | 'healthy' | 'caution' | 'exhausted' | 'zero-budget'

export interface BudgetNextStep {
  readonly posture: BudgetPosture
  readonly badge: string
  readonly headline: string
  readonly detail: string
}

export interface SloEvaluation {
  readonly sli: SliId
  readonly target: number
  readonly windowDays: number
  readonly totalValid: number
  readonly totalGood: number
  readonly totalBad: number
  readonly attained: number
  readonly totalBudgetEvents: number
  readonly spentEvents: number
  readonly remainingEvents: number
  readonly totalBudgetMinutes: number
  readonly spentMinutes: number
  readonly remainingMinutes: number
  readonly spentFraction: number | null
  readonly remainingFraction: number | null
  readonly outcome: BudgetOutcome
  readonly buckets: readonly BudgetBucket[]
  readonly days: readonly DayBudget[]
}

export type SloGoal =
  | {
      readonly kind: 'exhaustionDay'
      readonly prompt: string
      readonly sli: SliId
      readonly target: number
    }
  | {
      readonly kind: 'tightestTarget'
      readonly prompt: string
      readonly sli: SliId
    }

export type GoalAnswer =
  | { readonly kind: 'exhaustionDay'; readonly day: number | null }
  | { readonly kind: 'tightestTarget'; readonly target: number }

export interface GoalCheck {
  readonly correct: boolean
  readonly feedback: string
}

export interface SloScenario {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly description: string
  readonly seed: number
  readonly windowDays: number
  readonly periodLabel?: PeriodLabel
  readonly showBudgetPosture?: boolean
  readonly baseRequestsPerHour: Sourced
  readonly baseline: TrafficBaseline
  readonly incidents: readonly TrafficIncident[]
  readonly slis: readonly SliId[]
  readonly targets: readonly number[]
  readonly initialSli: SliId
  readonly initialTarget: number
  readonly goal: SloGoal
  readonly lines: readonly Line[]
}

export interface WorkbenchState {
  readonly scenarioId: string
  readonly seed: number
  readonly sli: SliId
  readonly target: number
  readonly currentDay: number
  readonly playing: boolean
  readonly disabledEventIds: readonly string[]
  readonly goalMet: boolean
  readonly lastCheck?: GoalCheck
  readonly checksAttempted: number
}

export type WorkbenchAction =
  | { readonly type: 'selectSli'; readonly sli: SliId }
  | { readonly type: 'selectTarget'; readonly target: number }
  | { readonly type: 'stepDay'; readonly delta: number }
  | { readonly type: 'setDay'; readonly day: number }
  | { readonly type: 'setPlaying'; readonly playing: boolean }
  | { readonly type: 'tick' }
  | { readonly type: 'toggleEvent'; readonly eventId: string }
  | { readonly type: 'restoreEvents' }
  | { readonly type: 'checkGoal'; readonly answer: GoalAnswer }
  | { readonly type: 'reseed'; readonly seed: number }
