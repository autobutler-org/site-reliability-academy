import type { Line, Sourced } from '../decision/types'

export type { Line, Sourced }

export const HOP_IDS = [
  'client',
  'dns',
  'tls',
  'edge',
  'lb',
  'web',
  'search',
  'billing',
  'database',
] as const
export type HopId = (typeof HOP_IDS)[number]

export type FaultKind =
  | 'networkBlock'
  | 'clockWrong'
  | 'oldTrustStore'
  | 'wrongAddress'
  | 'recordMissing'
  | 'someResolversFail'
  | 'certExpired'
  | 'nameMismatch'
  | 'chainIncomplete'
  | 'edgeErrors'
  | 'staleCache'
  | 'regionDown'
  | 'healthCheckWrong'
  | 'timeoutTooShort'
  | 'badTargetInRotation'
  | 'appErrors'
  | 'overloaded'
  | 'slow'
  | 'refusing'
  | 'slowQueries'
  | 'connectionsFull'

export const REQUEST_KINDS = ['page', 'editor', 'save', 'export', 'checkout', 'search'] as const
export type RequestKind = (typeof REQUEST_KINDS)[number]

export type Region = 'na' | 'eu' | 'ap'
export type Resolver = 'ispA' | 'ispB' | 'public'
export type Device = 'current' | 'old' | 'tool'
export type Network = 'home' | 'maplewood'
export type Plan = 'solo' | 'team'

export interface Person {
  readonly region: Region
  readonly resolver: Resolver
  readonly device: Device
  readonly network: Network
  readonly plan: Plan
}

export interface Segment extends Person {
  readonly id: string
  readonly share: Sourced
}

export interface Who {
  readonly regions?: readonly Region[]
  readonly resolvers?: readonly Resolver[]
  readonly devices?: readonly Device[]
  readonly networks?: readonly Network[]
  readonly plans?: readonly Plan[]
}

export type Scope =
  | { readonly kind: 'everyone' }
  | { readonly kind: 'segment'; readonly where: Who; readonly requests?: readonly RequestKind[] }
  | { readonly kind: 'requests'; readonly requests: readonly RequestKind[] }
  | { readonly kind: 'slowerThan'; readonly ms: number }
  | { readonly kind: 'oneUser' }
export type ScopeKind = Scope['kind']

export interface Fault {
  readonly hop: HopId
  readonly kind: FaultKind
  readonly startMinute: number
  readonly scope: Scope
  readonly magnitude?: {
    readonly addedMs?: number
    readonly share?: number
    readonly value?: string
  }
}

export type Vantage = 'office' | 'probe-na' | 'probe-eu' | 'probe-ap' | 'inside' | 'affected'
export type Command = 'dig' | 'curl' | 'openssl'
export type DashboardHop = 'edge' | 'lb' | 'web' | 'search' | 'billing' | 'database'

export type ObservationRef =
  | { readonly type: 'reports' }
  | { readonly type: 'changes' }
  | { readonly type: 'dashboard'; readonly hop: DashboardHop; readonly split?: 'region' | 'status' }
  | { readonly type: 'logs'; readonly hop: DashboardHop }
  | { readonly type: 'timeSpent'; readonly hop: 'web' | 'billing' }
  | { readonly type: 'lbTargets' }
  | {
      readonly type: 'command'
      readonly command: Command
      readonly target: string
      readonly from: Vantage
    }

export interface Target {
  readonly id: string
  readonly commands: readonly Command[]
  readonly from: readonly Vantage[]
  readonly host: string
  readonly path: string
  readonly request: RequestKind
  readonly route: readonly HopId[]
  readonly ownName: boolean
}

export interface PathModel {
  readonly hops: readonly {
    readonly id: HopId
    readonly label: string
    readonly plain: string
    readonly sharedBy: string
    readonly faults: readonly FaultKind[]
  }[]
  readonly links: readonly {
    readonly from: HopId
    readonly to: HopId
    readonly protocol: string
    readonly timeoutMs?: Sourced
  }[]
  readonly routes: Readonly<Record<RequestKind, readonly HopId[]>>
  readonly mix: Readonly<Record<RequestKind, Sourced>>
  readonly work: Readonly<Partial<Record<RequestKind, Sourced>>>
  readonly segments: readonly Segment[]
  readonly baseline: Readonly<
    Record<
      HopId,
      {
        readonly selfMs: Sourced
        readonly trafficPerMin?: Sourced
        readonly cpu?: Sourced
        readonly copies?: Sourced
      }
    >
  >
  readonly errorRate: Sourced
  readonly dns: {
    readonly ttlSeconds: Sourced
    readonly refreshAfter: Readonly<Record<Resolver, Readonly<Record<Region, Sourced>>>>
  }
  readonly pool: { readonly size: Sourced; readonly inUse: Sourced }
  readonly kinds: Readonly<Record<FaultKind, string>>
  readonly scopes: Readonly<Record<FaultKind, readonly ScopeKind[]>>
  readonly vantages: Readonly<
    Record<Exclude<Vantage, 'affected'>, { readonly label: string; readonly person: Person }>
  >
  readonly targets: readonly Target[]
}

export interface BackgroundEffect {
  readonly hop: DashboardHop
  readonly signal: 'saturation' | 'latency' | 'traffic'
  readonly change: number
  readonly fromMinute: number
  readonly sameYesterday: boolean
}

export interface Background {
  readonly changes: readonly { readonly minute: number; readonly what: string }[]
  readonly effects: readonly BackgroundEffect[]
}

export interface Report {
  readonly who: string
  readonly from: Who
  readonly broken: readonly RequestKind[]
  readonly fine: readonly RequestKind[]
}

export interface Hints {
  readonly question: string
  readonly look: { readonly text: string; readonly ref: ObservationRef }
  readonly rulesOut: string
}

export interface PathScenario {
  readonly id: string
  readonly title: string
  readonly seed: number
  readonly fault: Fault
  readonly background: Background
  readonly reports: readonly Report[]
  readonly affected?: { readonly label: string; readonly person: Person }
  readonly given: readonly ObservationRef[]
  readonly available: readonly ObservationRef[]
  readonly decisive?: readonly ObservationRef[]
  readonly evidence: readonly ObservationRef[]
  readonly hints: Hints
  readonly nearMisses: Readonly<Partial<Record<HopId, string>>>
  readonly kindReplies: Readonly<Partial<Record<FaultKind, string>>>
  readonly wrapUp: string
  readonly lines: readonly Line[]
}

export interface PathScenarioSet {
  readonly id: string
  readonly scenarios: readonly PathScenario[]
}

export interface Finding {
  readonly key: string
  readonly value: string
  readonly says: string
}

export interface Panel {
  readonly title: string
  readonly unit: string
  readonly today: readonly number[]
  readonly yesterday: readonly number[]
}

export interface Table {
  readonly caption: string
  readonly columns: readonly string[]
  readonly rows: readonly (readonly string[])[]
}

export type ObservationBody =
  | {
      readonly type: 'dashboard'
      readonly panels: readonly Panel[]
      readonly stats: readonly string[]
      readonly table: Table
    }
  | { readonly type: 'table'; readonly table: Table }
  | { readonly type: 'text'; readonly text: string }

export interface Observation {
  readonly ref: ObservationRef
  readonly title: string
  readonly findings: readonly Finding[]
  readonly body: ObservationBody
}

export type PathAction =
  | { readonly type: 'inspect'; readonly ref: ObservationRef }
  | { readonly type: 'hint' }
  | { readonly type: 'place'; readonly hop: HopId }
  | { readonly type: 'name'; readonly kind: FaultKind }
  | { readonly type: 'showMe' }

export interface Placement {
  readonly hop: HopId
  readonly correct: boolean
  readonly feedback: string
}

export interface Naming {
  readonly kind: FaultKind
  readonly correct: boolean
  readonly reply: string
}

export interface CaseState {
  readonly scenario: string
  readonly seed: number
  readonly stage: 'looking' | 'naming' | 'solved'
  readonly opened: readonly ObservationRef[]
  readonly hintsUsed: number
  readonly placements: readonly Placement[]
  readonly namings: readonly Naming[]
  readonly shown: boolean
  readonly early?: { readonly possible: readonly HopId[]; readonly settle?: ObservationRef }
}

export interface Attempt {
  readonly opened: number
  readonly hints: number
  readonly wrongPlacements: number
  readonly shown: boolean
}

export interface SetState {
  readonly current: number
  readonly cases: Readonly<Record<string, CaseState>>
  readonly attempts: Readonly<Record<string, readonly Attempt[]>>
}

export type SetEvent =
  | { readonly type: 'select'; readonly index: number }
  | { readonly type: 'act'; readonly action: PathAction }
  | { readonly type: 'again'; readonly seed: number }
