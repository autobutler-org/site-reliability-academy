/**
 * A number the learner sees, labeled with where it comes from: a public source, or an assumption
 * stated in words. Every figure in a decision scenario is one of these, and a test fails on any
 * figure without a label (docs/design/nines-game.md → "The cost model").
 */
export type Sourced = { value: number; source: string } | { value: number; assumption: string }

export type LevelId = string

/** One rung of the reliability ladder: a target and what it takes to run at it. */
export interface Level {
  id: LevelId
  /** As shown, e.g. "99.9%". */
  label: string
  /** The availability target as a fraction, e.g. 0.999. Exact, so not a `Sourced`. */
  target: number
  /** What the team builds to reach this level, shown on the "Buy the next nine" card. */
  buys: string
  /** Months of the whole team's time to build it. Ignored for a `promise` level. */
  teamMonths: Sourced
  /** Running cost a month at this level, in dollars. The total at this level, not the extra. */
  runningCost: Sourced
  /** Average minutes of full outage in a month that ships a change. */
  downtimeWithChange: Sourced
  /**
   * The 100% rung: reached only by promising it, never by buying. It takes the rest of the run and
   * freezes shipping, because the only way to never break anything with a change is to never
   * change anything.
   */
  promise?: true
}

export interface Feature {
  id: string
  name: string
}

export type TurnUnit = 'month' | 'quarter' | 'sprint'

export type EventCause = 'maintenance' | 'dependency'

export interface ScriptedEvent {
  id: string
  turn: number
  downtimeMinutes: Sourced
  readonly cause?: EventCause
  readonly mitigatedAtLevel?: LevelId
  readonly mitigatedByFix?: string
  readonly onlyWhenChanged?: boolean
  readonly onlyWhenOverriding?: boolean
}

export interface PolicyClause {
  readonly id: string
  readonly trigger: string
  readonly action: string
}

export interface ErrorBudgetPolicy {
  readonly id: string
  readonly title: string
  readonly sloLabel: string
  readonly windowTurns: number
  readonly windowBudgetMinutes: Sourced
  readonly cautionShare: number
  readonly freezeAtMinutes: number
  readonly clauses: readonly PolicyClause[]
}

export type PolicyPosture = 'healthy' | 'caution' | 'frozen'

export type PolicyAction = 'followed' | 'honoredFreeze' | 'overrodeFreeze'

export interface PolicyStatus {
  readonly windowDowntimeMinutes: number
  readonly budgetMinutes: number
  readonly remainingMinutes: number
  readonly remainingShare: number
  readonly posture: PolicyPosture
}

export interface ReliabilityFix {
  readonly id: string
  readonly name: string
  readonly summary: string
}

export interface TurnBriefing {
  readonly turn: number
  readonly summary: string
  readonly pressure: readonly Line[]
}

/**
 * A customer contract starting on `startTurn` that pays extra revenue per turn while the team
 * qualifies (`minLevel` or higher) and delivers at least `slaTarget`.
 */
export interface SlaContract {
  readonly id: string
  readonly name: string
  /** Zero-based turn index when the contract starts. */
  readonly startTurn: number
  /** Availability target promised in the SLA, e.g. 0.9995. */
  readonly slaTarget: number
  /** Extra revenue per turn while the SLA is met, in dollars. */
  readonly revenuePerTurn: Sourced
  /** Minimum internal reliability level required to qualify for the contract. */
  readonly minLevel: LevelId
}

export type ContractStatus = 'upcoming' | 'met' | 'unqualified' | 'breached'

export interface Economy {
  subscribers: Sourced
  /** Dollars a subscriber pays a month. */
  price: Sourced
  /** Everything that isn't reliability spending, a month. Revenue minus this is the profit before
   * reliability. */
  otherCosts: Sourced
  visitsPerSubscriber: Sourced
  /** Revenue each shipped feature adds from the next month, as a fraction of base revenue. */
  featureLift: Sourced
  /** Share of visits that hit an Inkwell failure and end in a cancellation. */
  cancelRate: Sourced
  /** Share of visits that fail on the user's own phone or network, whatever Inkwell does. */
  ownSideFailureRate: Sourced
  /** A month without a change has this share of a changing month's downtime. */
  noChangeDowntimeShare: Sourced
}

/** A character's line. `speaker` is a cast id from the game (`morgan`, `kai`, `taylor`). */
export interface Line {
  speaker: string
  text: string
}

export interface KeepOption {
  level: LevelId
  /** The reply to this choice. */
  reply: Line
  /** False for an option that can't be an SLO (100%): the reply explains and the question stays. */
  accepted: boolean
}

/** The end-of-run choice that becomes the lesson's Keep: an SLO for one SLI. */
export interface SloChoice {
  sli: string
  windowDays: 30
  question: Line
  options: KeepOption[]
}

export type DecisionType =
  'ship' | 'buyNine' | 'dropNine' | 'promise100' | 'hold' | 'fix' | 'override'

export type Decision = { type: DecisionType }

/**
 * A decision simulation as plain data, with no functions, so a second scenario is a second file
 * and not a second code path.
 */
export interface DecisionScenario {
  id: string
  title: string
  /** Turns in a run (months by default, or quarters when `turnUnit` is `'quarter'`). */
  turns: number
  readonly turnUnit?: TurnUnit
  readonly luck?: string
  start: { level: LevelId }
  /** Lowest target first. A `promise` level, if any, comes last. */
  levels: Level[]
  roadmap: Feature[]
  readonly fixes?: readonly ReliabilityFix[]
  readonly policy?: ErrorBudgetPolicy
  readonly briefings?: readonly TurnBriefing[]
  readonly overrideDowntimeMultiplier?: Sourced
  economy: Economy
  events: ScriptedEvent[]
  readonly contract?: SlaContract
  /** Character lines by key. `decide` picks one key per turn (`TurnReport.reaction`). */
  lines: Record<string, Line>
  /** Card titles and descriptions, by decision type. */
  cards: Partial<Record<DecisionType, { title: string; description: string }>>
  keep?: SloChoice
  readonly negotiation?: Negotiation
}

export interface PolicyTerms {
  readonly whenSpent: 'freeze' | 'slow' | 'nothing'
  readonly override: 'nobody' | 'product' | 'escalate'
  readonly excluded: readonly EventCause[]
  readonly productGets: 'nothing' | 'launch-freely' | 'spend-leftover'
}

export interface NegotiationOption {
  readonly id: string
  readonly label: string
  readonly detail?: string
  readonly clause?: string
  readonly terms?: Partial<PolicyTerms>
  readonly reply: Line
  readonly next?: string
}

export interface NegotiationNode {
  readonly id: string
  readonly topic: string
  readonly ask?: Line
  readonly options: readonly NegotiationOption[]
}

export interface Negotiation {
  readonly start: string
  readonly topics: readonly string[]
  readonly defaults: PolicyTerms
  readonly exceptionTurns: readonly number[]
  readonly nodes: readonly NegotiationNode[]
}

export interface NegotiationExchange {
  readonly node: NegotiationNode
  readonly option: NegotiationOption
}

export interface AgreedClause {
  readonly topic: string
  readonly text: string
}

export interface NegotiationState {
  readonly exchanges: readonly NegotiationExchange[]
  readonly current?: NegotiationNode
  readonly terms: PolicyTerms
  readonly clauses: readonly AgreedClause[]
}

export type SprintRuling =
  | 'clear'
  | 'clearOnPaper'
  | 'noConsequence'
  | 'freezeHonored'
  | 'reliabilityFirst'
  | 'resumed'
  | 'overriddenByProduct'
  | 'exceptionGranted'
  | 'exceptionWithdrawn'
  | 'bypassed'
  | 'ignored'
  | 'imposedFreeze'

export interface CountedBudget {
  readonly countedMinutes: number
  readonly feltMinutes: number
  readonly remainingMinutes: number
  readonly spent: boolean
}

export interface SprintOutcome {
  readonly turn: number
  readonly ruling: SprintRuling
  readonly before: CountedBudget
  readonly after: CountedBudget
  readonly report: TurnReport
}

export interface AgreedQuarter {
  readonly terms: PolicyTerms
  readonly state: RunState
  readonly sprints: readonly SprintOutcome[]
  readonly leak?: SprintOutcome
}

/** One month, as the report card shows it. Money in dollars, downtime in minutes. */
export interface TurnReport {
  turn: number
  decision: Decision
  /** The level in effect this month. */
  level: LevelId
  /** True when a change shipped this month. */
  changed: boolean
  /** The feature that shipped this month, if one did. */
  shipped?: string
  readonly fixed?: string
  /** The level the team's time went to this month instead of a feature, if any. */
  spentOn?: LevelId
  revenue: number
  runningCost: number
  lostCheckouts: number
  profit: number
  downtimeMinutes: number
  /** The error budget at this month's level, in minutes of full outage. */
  allowanceMinutes: number
  /** Outages this month, scripted ones included. */
  outages: number
  /** Scripted events that happened this turn. */
  events: string[]
  /** Scripted events avoided this turn because the current level rides through them. */
  readonly mitigatedEvents: readonly string[]
  /** Extra revenue earned from the scenario's SLA contract this turn, if any. */
  readonly contractRevenue: number
  /** Status of the scenario's SLA contract this turn, when the scenario has one. */
  readonly contractStatus?: ContractStatus
  readonly policyPostureBefore?: PolicyPosture
  readonly policyPostureAfter?: PolicyPosture
  readonly rollingBudgetRemaining?: number
  readonly policyAction?: PolicyAction
  visits: number
  failedVisitsInkwell: number
  failedVisitsOwnSide: number
  cancellations: number
  /** Key into `DecisionScenario.lines`. */
  reaction: string
}

/**
 * The whole run. A pure function of scenario, seed and decisions (see `replay`), so a save only
 * ever needs `{ scenario, seed, decisions }`.
 */
export interface RunState {
  scenario: string
  seed: number
  /** Months played so far: the turn clock. */
  turn: number
  level: LevelId
  /** Months the team still owes to building `building`. */
  busyMonths: number
  building?: LevelId
  promised: boolean
  /** Feature ids, in the order they shipped. */
  shipped: string[]
  readonly fixes: readonly string[]
  readonly overrides: number
  readonly freezesHonored: number
  subscribers: number
  decisions: Decision[]
  reports: TurnReport[]
}

/** One nine the run held above where it started: what it cost against what it saved. */
export interface LedgerRow {
  level: LevelId
  monthsHeld: number
  /** Extra running cost over the level below, for the months held. */
  runningCost: number
  /** Features not shipped while the team built it. */
  featuresForgone: number
  /** Revenue those features would have brought by the end of the run. */
  forgoneRevenue: number
  /** Lost checkouts and cancellations it avoided, against the level below. Expected values. */
  saved: number
  /** `runningCost + forgoneRevenue`. */
  cost: number
}

export interface RunSummary {
  months: number
  finished: boolean
  revenue: number
  runningCost: number
  lostCheckouts: number
  profit: number
  shipped: string[]
  readonly fixes: readonly string[]
  readonly overrides: number
  readonly freezesHonored: number
  readonly finalRollingBudgetRemaining?: number
  downtimeMinutes: number
  allowanceMinutes: number
  /** The availability actually delivered over the run. */
  delivered: number
  failedVisitsInkwell: number
  failedVisitsOwnSide: number
  cancellations: number
  finalLevel: LevelId
  promised: boolean
  readonly contractRevenue: number
  readonly contractTurnsMet: number
  ledger: LedgerRow[]
}
