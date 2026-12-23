export type ReplicaId = string

export type ZoneId = string

export type ReplicationRole = 'leader' | 'follower' | 'peer'

export type SyncMode = 'synchronous' | 'asynchronous'

export type FailoverPolicy = 'quorum' | 'unquorumed'

export type ReplicationMode =
  | {
      readonly kind: 'single-leader'
      readonly sync: SyncMode
      readonly failover: FailoverPolicy
    }
  | {
      readonly kind: 'leaderless'
      readonly readQuorum: number
      readonly writeQuorum: number
      readonly replicaCount: number
    }

export interface ReplicaSpec {
  readonly id: ReplicaId
  readonly zone: ZoneId
  readonly initialRole: ReplicationRole
}

export interface StoredEntry {
  readonly value: string
  readonly version: number
  readonly writeId: string
}

export interface ReplicaState {
  readonly id: ReplicaId
  readonly zone: ZoneId
  readonly role: ReplicationRole
  readonly alive: boolean
  readonly leaderEpoch: number
  readonly data: Readonly<Record<string, StoredEntry>>
}

export interface PendingReplication {
  readonly fromLeaderId: ReplicaId
  readonly toReplicaId: ReplicaId
  readonly key: string
  readonly entry: StoredEntry
}

export interface AcknowledgedWrite {
  readonly writeId: string
  readonly key: string
  readonly value: string
  readonly version: number
  readonly acceptedByReplicaIds: readonly ReplicaId[]
  readonly leaderId?: ReplicaId
  readonly leaderEpoch?: number
  readonly partitionGroupIndex: number
}

export interface ElectionRecord {
  readonly replicaId: ReplicaId
  readonly zone: ZoneId
  readonly epoch: number
  readonly groupIndex: number
  readonly aliveCount: number
  readonly quorumRequired: number
  readonly quorumChecked: boolean
}

export interface LostWriteRecord {
  readonly writeId: string
  readonly key: string
  readonly value: string
  readonly version: number
  readonly survivingLeaderId: ReplicaId
  readonly reason: string
}

export interface ClusterState {
  readonly mode: ReplicationMode
  readonly replicas: readonly ReplicaState[]
  readonly partitionGroups: readonly (readonly ReplicaId[])[]
  readonly nextVersion: number
  readonly nextEpoch: number
  readonly pendingReplications: readonly PendingReplication[]
  readonly acknowledgedWrites: readonly AcknowledgedWrite[]
  readonly partitionWriteGroups: readonly number[]
  readonly electedLeaders: readonly ElectionRecord[]
  readonly lostWrites: readonly LostWriteRecord[]
  readonly splitBrain: boolean
}

export type Fault =
  | { readonly type: 'kill'; readonly replicaId: ReplicaId }
  | { readonly type: 'outage'; readonly zone: ZoneId }
  | { readonly type: 'partition'; readonly groups: readonly (readonly ReplicaId[])[] }
  | { readonly type: 'heal' }

export type ClientOperation =
  | {
      readonly type: 'write'
      readonly id: string
      readonly key: string
      readonly value: string
      readonly targetReplicaId: ReplicaId
      readonly label: string
    }
  | {
      readonly type: 'read'
      readonly id: string
      readonly key: string
      readonly targetReplicaId: ReplicaId
      readonly label: string
    }

export type SimulationStep =
  | { readonly kind: 'fault'; readonly fault: Fault; readonly label: string }
  | { readonly kind: 'operation'; readonly operation: ClientOperation }
  | { readonly kind: 'flushReplication'; readonly label: string }

export interface FaultEvent {
  readonly fault: Fault
  readonly summary: string
  readonly elections: readonly ElectionRecord[]
  readonly lostWrites: readonly LostWriteRecord[]
  readonly steppedDownLeaderIds: readonly ReplicaId[]
}

export type OperationResult =
  | {
      readonly type: 'write'
      readonly id: string
      readonly key: string
      readonly value: string
      readonly targetReplicaId: ReplicaId
      readonly accepted: true
      readonly version: number
      readonly replicaIds: readonly ReplicaId[]
      readonly leaderId?: ReplicaId
      readonly reason: string
    }
  | {
      readonly type: 'write'
      readonly id: string
      readonly key: string
      readonly value: string
      readonly targetReplicaId: ReplicaId
      readonly accepted: false
      readonly reason: string
    }
  | {
      readonly type: 'read'
      readonly id: string
      readonly key: string
      readonly targetReplicaId: ReplicaId
      readonly succeeded: true
      readonly value: string | undefined
      readonly version: number
      readonly latestAcknowledgedVersion: number
      readonly stale: boolean
      readonly replicaIds: readonly ReplicaId[]
      readonly reason: string
    }
  | {
      readonly type: 'read'
      readonly id: string
      readonly key: string
      readonly targetReplicaId: ReplicaId
      readonly succeeded: false
      readonly reason: string
    }

export type TraceEntry =
  | {
      readonly kind: 'fault'
      readonly label: string
      readonly event: FaultEvent
      readonly stateAfter: ClusterState
    }
  | {
      readonly kind: 'operation'
      readonly label: string
      readonly result: OperationResult
      readonly stateAfter: ClusterState
    }
  | {
      readonly kind: 'flushReplication'
      readonly label: string
      readonly deliveredCount: number
      readonly stateAfter: ClusterState
    }

export type OutcomeClass =
  | 'majority-failover-serves'
  | 'failover-write-lost'
  | 'stale-read'
  | 'no-quorum-unavailable'
  | 'quorum-blocks-stale-read'
  | 'split-brain'
  | 'all-operations-fresh'

export interface SimulationOutcome {
  readonly classification: OutcomeClass
  readonly writesAccepted: number
  readonly writesRefused: number
  readonly readsSucceeded: number
  readonly freshReads: number
  readonly staleReads: number
  readonly readsRefused: number
  readonly newLeaderElected: boolean
  readonly electedLeaders: readonly ElectionRecord[]
  readonly acknowledgedWriteLost: boolean
  readonly lostWrites: readonly LostWriteRecord[]
  readonly splitBrain: boolean
}

export interface SimulationResult {
  readonly scenarioId: string
  readonly seed: number
  readonly initialState: ClusterState
  readonly finalState: ClusterState
  readonly trace: readonly TraceEntry[]
  readonly outcome: SimulationOutcome
}

export interface BriefingLine {
  readonly speaker: string
  readonly text: string
}

export interface FailureScenario {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly summary: string
  readonly seed: number
  readonly briefing: readonly BriefingLine[]
  readonly mode: ReplicationMode
  readonly replicas: readonly ReplicaSpec[]
  readonly initialData: Readonly<Record<string, string>>
  readonly steps: readonly SimulationStep[]
  readonly choices: readonly OutcomeClass[]
  readonly explanation: string
}

export interface FailureScenarioSet {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly requiredCorrect: number
  readonly scenarios: readonly FailureScenario[]
}

export interface PredictionAttempt {
  readonly predicted: OutcomeClass
  readonly actual: OutcomeClass
  readonly correct: boolean
  readonly seed: number
}

export type ScenarioProgress =
  | { readonly status: 'predicting'; readonly selected: OutcomeClass | null }
  | {
      readonly status: 'revealed'
      readonly predicted: OutcomeClass
      readonly result: SimulationResult
      readonly correct: boolean
    }

export interface SessionState {
  readonly setId: string
  readonly currentIndex: number
  readonly seed: number
  readonly scenarios: Readonly<Record<string, ScenarioProgress>>
  readonly attempts: Readonly<Record<string, readonly PredictionAttempt[]>>
}

export type SessionAction =
  | { readonly type: 'selectScenario'; readonly index: number }
  | { readonly type: 'choosePrediction'; readonly choice: OutcomeClass }
  | { readonly type: 'submitPrediction' }
  | { readonly type: 'retryScenario' }
  | { readonly type: 'reseed'; readonly seed: number }
  | { readonly type: 'resetAll' }
