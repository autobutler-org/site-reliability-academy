import { hash01 } from '../telemetry/rng'
import type {
  AcknowledgedWrite,
  ClientOperation,
  ClusterState,
  ElectionRecord,
  FailureScenario,
  Fault,
  FaultEvent,
  LostWriteRecord,
  OperationResult,
  OutcomeClass,
  PendingReplication,
  ReplicaId,
  ReplicaSpec,
  ReplicaState,
  ReplicationMode,
  SimulationOutcome,
  SimulationResult,
  SimulationStep,
  StoredEntry,
  TraceEntry,
} from './types'

export const OUTCOME_LABELS: Readonly<Record<OutcomeClass, string>> = {
  'majority-failover-serves':
    'Majority side elects a new leader and keeps serving; minority side refuses writes',
  'failover-write-lost':
    'A surviving follower is promoted to leader, but an acknowledged write is lost',
  'stale-read': 'The write succeeds on one side, and a read returns stale data',
  'no-quorum-unavailable': 'No quorum remains: no new leader is elected and writes are refused',
  'quorum-blocks-stale-read':
    'The quorum write succeeds, and the minority read is refused rather than returning stale data',
  'split-brain': 'Split brain: both sides accept conflicting writes independently',
  'all-operations-fresh': 'All reads and writes succeed with fresh data and no lost writes',
}

export function majorityQuorum(replicaCount: number): number {
  return Math.floor(replicaCount / 2) + 1
}

export function quorumsOverlap(
  readQuorum: number,
  writeQuorum: number,
  replicaCount: number
): boolean {
  return readQuorum + writeQuorum > replicaCount
}

function seededSortIds(
  ids: readonly ReplicaId[],
  seed: number,
  salt: string
): readonly ReplicaId[] {
  return [...ids].sort((left, right) => {
    const diff = hash01(`${seed}:${salt}:${left}`) - hash01(`${seed}:${salt}:${right}`)
    if (diff !== 0) return diff
    return left.localeCompare(right)
  })
}

function groupIndexOf(state: ClusterState, replicaId: ReplicaId): number {
  return state.partitionGroups.findIndex((group) => group.includes(replicaId))
}

function aliveInGroup(state: ClusterState, groupIndex: number): readonly ReplicaState[] {
  const group = state.partitionGroups[groupIndex] ?? []
  return state.replicas.filter((replica) => replica.alive && group.includes(replica.id))
}

function highestDataVersion(replica: ReplicaState): number {
  return Object.values(replica.data).reduce((best, entry) => Math.max(best, entry.version), 0)
}

function pickLeaderCandidate(
  candidates: readonly ReplicaState[],
  seed: number,
  salt: string
): ReplicaState {
  const maxVersion = candidates.reduce(
    (best, candidate) => Math.max(best, highestDataVersion(candidate)),
    0
  )
  const topCandidates = candidates.filter(
    (candidate) => highestDataVersion(candidate) === maxVersion
  )
  const ordered = seededSortIds(
    topCandidates.map((candidate) => candidate.id),
    seed,
    salt
  )
  const winnerId = ordered[0]
  return topCandidates.find((candidate) => candidate.id === winnerId) ?? topCandidates[0]
}

function findLostWritesForLeader(
  leader: ReplicaState,
  acknowledgedWrites: readonly AcknowledgedWrite[],
  existingLost: readonly LostWriteRecord[],
  reason: string
): readonly LostWriteRecord[] {
  const alreadyRecorded = new Set(existingLost.map((record) => record.writeId))
  const newlyLost: LostWriteRecord[] = []
  for (const write of acknowledgedWrites) {
    if (alreadyRecorded.has(write.writeId)) continue
    const stored = leader.data[write.key]
    if (!stored || stored.version < write.version) {
      newlyLost.push({
        writeId: write.writeId,
        key: write.key,
        value: write.value,
        version: write.version,
        survivingLeaderId: leader.id,
        reason,
      })
    }
  }
  return newlyLost
}

function latestAcknowledgedVersion(state: ClusterState, key: string): number {
  const initialVersion = state.replicas.reduce(
    (best, replica) => Math.max(best, replica.data[key]?.version ?? 0),
    0
  )
  return state.acknowledgedWrites
    .filter((write) => write.key === key)
    .reduce((best, write) => Math.max(best, write.version), Math.min(initialVersion, 1))
}

export function createCluster(
  replicas: readonly ReplicaSpec[],
  mode: ReplicationMode,
  initialData: Readonly<Record<string, string>> = {}
): ClusterState {
  const initialEntries: Readonly<Record<string, StoredEntry>> = Object.fromEntries(
    Object.entries(initialData).map(([key, value]) => [
      key,
      { value, version: 1, writeId: `init:${key}` },
    ])
  )

  const initialReplicas: readonly ReplicaState[] = replicas.map((spec) => ({
    id: spec.id,
    zone: spec.zone,
    role: mode.kind === 'leaderless' ? 'peer' : spec.initialRole,
    alive: true,
    leaderEpoch: mode.kind === 'single-leader' && spec.initialRole === 'leader' ? 1 : 0,
    data: { ...initialEntries },
  }))

  const hasInitialData = Object.keys(initialData).length > 0
  return {
    mode,
    replicas: initialReplicas,
    partitionGroups: [replicas.map((spec) => spec.id)],
    nextVersion: hasInitialData ? 2 : 1,
    nextEpoch: mode.kind === 'single-leader' ? 2 : 1,
    pendingReplications: [],
    acknowledgedWrites: [],
    partitionWriteGroups: [],
    electedLeaders: [],
    lostWrites: [],
    splitBrain: false,
  }
}

function reconcileSingleLeaderElections(
  state: ClusterState,
  seed: number,
  salt: string
): {
  readonly state: ClusterState
  readonly elections: readonly ElectionRecord[]
  readonly lostWrites: readonly LostWriteRecord[]
  readonly steppedDownLeaderIds: readonly ReplicaId[]
} {
  if (state.mode.kind !== 'single-leader') {
    return { state, elections: [], lostWrites: [], steppedDownLeaderIds: [] }
  }

  const quorum = majorityQuorum(state.replicas.length)
  const elections: ElectionRecord[] = []
  const newlyLost: LostWriteRecord[] = []
  const steppedDownLeaderIds: ReplicaId[] = []
  let nextEpoch = state.nextEpoch
  let replicas = state.replicas

  for (let groupIndex = 0; groupIndex < state.partitionGroups.length; groupIndex += 1) {
    const groupIds = state.partitionGroups[groupIndex]
    const alive = replicas.filter((replica) => replica.alive && groupIds.includes(replica.id))
    const hasQuorum = alive.length >= quorum

    if (state.mode.failover === 'quorum' && !hasQuorum) {
      const leadersToStepDown = alive.filter((replica) => replica.role === 'leader')
      if (leadersToStepDown.length > 0) {
        for (const leader of leadersToStepDown) {
          steppedDownLeaderIds.push(leader.id)
        }
        const stepDownSet = new Set(leadersToStepDown.map((leader) => leader.id))
        replicas = replicas.map((replica) =>
          stepDownSet.has(replica.id) ? { ...replica, role: 'follower', leaderEpoch: 0 } : replica
        )
      }
      continue
    }

    const activeLeader = alive.find((replica) => replica.role === 'leader')
    if (activeLeader || alive.length === 0) continue

    const winner = pickLeaderCandidate(
      alive,
      seed,
      `${salt}:group:${groupIndex}:epoch:${nextEpoch}`
    )
    const electedEpoch = nextEpoch
    nextEpoch += 1

    replicas = replicas.map((replica) =>
      replica.id === winner.id ? { ...replica, role: 'leader', leaderEpoch: electedEpoch } : replica
    )

    const promotedWinner = replicas.find((replica) => replica.id === winner.id) ?? winner
    elections.push({
      replicaId: winner.id,
      zone: winner.zone,
      epoch: electedEpoch,
      groupIndex,
      aliveCount: alive.length,
      quorumRequired: quorum,
      quorumChecked: state.mode.failover === 'quorum',
    })

    const lostOnFailover = findLostWritesForLeader(
      promotedWinner,
      state.acknowledgedWrites,
      [...state.lostWrites, ...newlyLost],
      `Promoted leader ${winner.id} did not receive this acknowledged write before failover.`
    )
    newlyLost.push(...lostOnFailover)
  }

  return {
    state: {
      ...state,
      replicas,
      nextEpoch,
      electedLeaders: [...state.electedLeaders, ...elections],
      lostWrites: [...state.lostWrites, ...newlyLost],
    },
    elections,
    lostWrites: newlyLost,
    steppedDownLeaderIds,
  }
}

function killReplicas(
  state: ClusterState,
  killedIds: ReadonlySet<ReplicaId>,
  seed: number,
  salt: string
) {
  const killedReplicas = state.replicas.map((replica) =>
    killedIds.has(replica.id)
      ? {
          ...replica,
          alive: false,
          role: state.mode.kind === 'leaderless' ? ('peer' as const) : ('follower' as const),
          leaderEpoch: 0,
        }
      : replica
  )

  const remainingPending = state.pendingReplications.filter(
    (pending) => !killedIds.has(pending.fromLeaderId) && !killedIds.has(pending.toReplicaId)
  )

  return reconcileSingleLeaderElections(
    {
      ...state,
      replicas: killedReplicas,
      pendingReplications: remainingPending,
    },
    seed,
    salt
  )
}

export function applyFault(
  state: ClusterState,
  fault: Fault,
  seed: number
): { readonly state: ClusterState; readonly event: FaultEvent } {
  switch (fault.type) {
    case 'kill': {
      const target = state.replicas.find((replica) => replica.id === fault.replicaId)
      if (!target) {
        return {
          state,
          event: {
            fault,
            summary: `Replica ${fault.replicaId} does not exist.`,
            elections: [],
            lostWrites: [],
            steppedDownLeaderIds: [],
          },
        }
      }

      const reconciled = killReplicas(
        state,
        new Set([fault.replicaId]),
        seed,
        `kill:${fault.replicaId}`
      )
      const electionNote =
        reconciled.elections.length > 0
          ? ` Elected ${reconciled.elections.map((entry) => entry.replicaId).join(', ')} as leader.`
          : state.mode.kind === 'single-leader'
            ? ' No new leader could be elected.'
            : ''
      const lostNote =
        reconciled.lostWrites.length > 0
          ? ` ${reconciled.lostWrites.length} acknowledged write(s) lost on failover.`
          : ''

      return {
        state: reconciled.state,
        event: {
          fault,
          summary: `Killed ${fault.replicaId} (${target.zone}).${electionNote}${lostNote}`,
          elections: reconciled.elections,
          lostWrites: reconciled.lostWrites,
          steppedDownLeaderIds: reconciled.steppedDownLeaderIds,
        },
      }
    }

    case 'outage': {
      const targets = state.replicas.filter((replica) => replica.zone === fault.zone)
      if (targets.length === 0) {
        return {
          state,
          event: {
            fault,
            summary: `No replicas exist in ${fault.zone}.`,
            elections: [],
            lostWrites: [],
            steppedDownLeaderIds: [],
          },
        }
      }

      const targetIds = targets.map((replica) => replica.id)
      const reconciled = killReplicas(state, new Set(targetIds), seed, `outage:${fault.zone}`)
      const stepDownNote =
        reconciled.steppedDownLeaderIds.length > 0
          ? ` ${reconciled.steppedDownLeaderIds.join(', ')} stepped down without quorum.`
          : ''
      const electionNote =
        reconciled.elections.length > 0
          ? ` Elected ${reconciled.elections.map((entry) => entry.replicaId).join(', ')} as leader.`
          : state.mode.kind === 'single-leader'
            ? ' No new leader could be elected.'
            : ''
      const lostNote =
        reconciled.lostWrites.length > 0
          ? ` ${reconciled.lostWrites.length} acknowledged write(s) lost on failover.`
          : ''

      return {
        state: reconciled.state,
        event: {
          fault,
          summary: `Outage in ${fault.zone}: ${targetIds.join(', ')} went down together.${stepDownNote}${electionNote}${lostNote}`,
          elections: reconciled.elections,
          lostWrites: reconciled.lostWrites,
          steppedDownLeaderIds: reconciled.steppedDownLeaderIds,
        },
      }
    }

    case 'partition': {
      const groupByReplica = new Map<ReplicaId, number>()
      fault.groups.forEach((group, index) => {
        for (const replicaId of group) {
          groupByReplica.set(replicaId, index)
        }
      })

      const survivingPending = state.pendingReplications.filter(
        (pending) =>
          groupByReplica.get(pending.fromLeaderId) === groupByReplica.get(pending.toReplicaId)
      )

      const afterPartition: ClusterState = {
        ...state,
        partitionGroups: fault.groups.map((group) => [...group]),
        pendingReplications: survivingPending,
        partitionWriteGroups: [],
      }

      const reconciled = reconcileSingleLeaderElections(
        afterPartition,
        seed,
        `partition:${fault.groups.map((group) => group.join(',')).join('|')}`
      )
      const groupsText = fault.groups.map((group) => `[${group.join(', ')}]`).join(' | ')
      const electionNote =
        reconciled.elections.length > 0
          ? ` Elected ${reconciled.elections.map((entry) => entry.replicaId).join(', ')}.`
          : ''
      const stepDownNote =
        reconciled.steppedDownLeaderIds.length > 0
          ? ` ${reconciled.steppedDownLeaderIds.join(', ')} stepped down without quorum.`
          : ''

      return {
        state: reconciled.state,
        event: {
          fault,
          summary: `Network partitioned into ${groupsText}.${stepDownNote}${electionNote}`,
          elections: reconciled.elections,
          lostWrites: reconciled.lostWrites,
          steppedDownLeaderIds: reconciled.steppedDownLeaderIds,
        },
      }
    }

    case 'heal': {
      const revivedReplicas = state.replicas.map((replica) => ({ ...replica, alive: true }))
      const mergedGroups: readonly (readonly ReplicaId[])[] = [
        revivedReplicas.map((replica) => replica.id),
      ]

      if (state.mode.kind === 'leaderless') {
        const healedState: ClusterState = {
          ...state,
          replicas: revivedReplicas,
          partitionGroups: mergedGroups,
          pendingReplications: [],
          partitionWriteGroups: [],
        }
        return {
          state: healedState,
          event: {
            fault,
            summary:
              'Network healed and all replicas are reachable again. Existing replica values remain until repaired or overwritten.',
            elections: [],
            lostWrites: [],
            steppedDownLeaderIds: [],
          },
        }
      }

      const activeLeaders = revivedReplicas.filter((replica) => replica.role === 'leader')
      let replicas: readonly ReplicaState[]
      let elections: readonly ElectionRecord[] = []
      let newlyLost: readonly LostWriteRecord[] = []
      let steppedDownLeaderIds: readonly ReplicaId[] = []
      let nextEpoch = state.nextEpoch

      if (activeLeaders.length > 1) {
        const maxEpoch = activeLeaders.reduce(
          (best, leader) => Math.max(best, leader.leaderEpoch),
          0
        )
        const topLeaders = activeLeaders.filter((leader) => leader.leaderEpoch === maxEpoch)
        const orderedIds = seededSortIds(
          topLeaders.map((leader) => leader.id),
          seed,
          `heal-resolve:${maxEpoch}`
        )
        const survivorId = orderedIds[0]
        const survivor = topLeaders.find((leader) => leader.id === survivorId) ?? topLeaders[0]

        steppedDownLeaderIds = activeLeaders
          .filter((leader) => leader.id !== survivor.id)
          .map((leader) => leader.id)

        replicas = revivedReplicas.map((replica) =>
          replica.id === survivor.id
            ? survivor
            : { ...replica, role: 'follower', leaderEpoch: 0, data: { ...survivor.data } }
        )

        const demotedSet = new Set(steppedDownLeaderIds)
        const alreadyRecorded = new Set(state.lostWrites.map((record) => record.writeId))
        newlyLost = state.acknowledgedWrites
          .filter((write) => {
            if (alreadyRecorded.has(write.writeId)) return false
            if (write.acceptedByReplicaIds.includes(survivor.id)) return false
            const stored = survivor.data[write.key]
            const onDemotedLeader = write.leaderId !== undefined && demotedSet.has(write.leaderId)
            return onDemotedLeader || !stored || stored.version < write.version
          })
          .map((write) => ({
            writeId: write.writeId,
            key: write.key,
            value: write.value,
            version: write.version,
            survivingLeaderId: survivor.id,
            reason: `Conflicting write was discarded when ${survivor.id} won reconciliation after split brain.`,
          }))
      } else if (activeLeaders.length === 1) {
        const survivor = activeLeaders[0]
        replicas = revivedReplicas.map((replica) =>
          replica.id === survivor.id ? survivor : { ...replica, data: { ...survivor.data } }
        )
      } else {
        const mergedState: ClusterState = {
          ...state,
          replicas: revivedReplicas,
          partitionGroups: mergedGroups,
          pendingReplications: [],
          partitionWriteGroups: [],
        }
        const reconciled = reconcileSingleLeaderElections(mergedState, seed, 'heal-elect')
        elections = reconciled.elections
        newlyLost = reconciled.lostWrites
        steppedDownLeaderIds = reconciled.steppedDownLeaderIds
        nextEpoch = reconciled.state.nextEpoch
        const newLeader = reconciled.state.replicas.find((replica) => replica.role === 'leader')
        replicas = newLeader
          ? reconciled.state.replicas.map((replica) =>
              replica.id === newLeader.id ? newLeader : { ...replica, data: { ...newLeader.data } }
            )
          : reconciled.state.replicas
      }

      const healedState: ClusterState = {
        ...state,
        replicas,
        partitionGroups: mergedGroups,
        nextEpoch,
        pendingReplications: [],
        partitionWriteGroups: [],
        electedLeaders: [...state.electedLeaders, ...elections],
        lostWrites: [...state.lostWrites, ...newlyLost],
      }

      const summaryParts = ['Network healed and all replicas are reachable again.']
      if (steppedDownLeaderIds.length > 0) {
        summaryParts.push(`Demoted conflicting leader ${steppedDownLeaderIds.join(', ')}.`)
      }
      if (elections.length > 0) {
        summaryParts.push(`Elected ${elections.map((entry) => entry.replicaId).join(', ')}.`)
      }
      if (newlyLost.length > 0) {
        summaryParts.push(
          `${newlyLost.length} conflicting acknowledged write(s) overwritten on reconciliation.`
        )
      }

      return {
        state: healedState,
        event: {
          fault,
          summary: summaryParts.join(' '),
          elections,
          lostWrites: newlyLost,
          steppedDownLeaderIds,
        },
      }
    }

    default:
      return fault satisfies never
  }
}

export function flushPendingReplications(state: ClusterState): {
  readonly state: ClusterState
  readonly deliveredCount: number
} {
  if (state.pendingReplications.length === 0) {
    return { state, deliveredCount: 0 }
  }

  let replicas = state.replicas
  const remaining: PendingReplication[] = []
  let deliveredCount = 0

  for (const pending of state.pendingReplications) {
    const sender = replicas.find((replica) => replica.id === pending.fromLeaderId)
    const receiver = replicas.find((replica) => replica.id === pending.toReplicaId)
    const sameGroup =
      sender !== undefined &&
      receiver !== undefined &&
      sender.alive &&
      receiver.alive &&
      groupIndexOf(state, sender.id) === groupIndexOf(state, receiver.id)

    if (!sameGroup) {
      remaining.push(pending)
      continue
    }

    deliveredCount += 1
    replicas = replicas.map((replica) => {
      if (replica.id !== pending.toReplicaId) return replica
      const current = replica.data[pending.key]
      if (current && current.version >= pending.entry.version) return replica
      return {
        ...replica,
        data: { ...replica.data, [pending.key]: pending.entry },
      }
    })
  }

  return {
    state: {
      ...state,
      replicas,
      pendingReplications: remaining,
    },
    deliveredCount,
  }
}

export function applyOperation(
  state: ClusterState,
  operation: ClientOperation,
  seed: number
): { readonly state: ClusterState; readonly result: OperationResult } {
  const target = state.replicas.find((replica) => replica.id === operation.targetReplicaId)
  if (!target || !target.alive) {
    const reason = `Target replica ${operation.targetReplicaId} is down.`
    if (operation.type === 'write') {
      return {
        state,
        result: {
          type: 'write',
          id: operation.id,
          key: operation.key,
          value: operation.value,
          targetReplicaId: operation.targetReplicaId,
          accepted: false,
          reason,
        },
      }
    }
    return {
      state,
      result: {
        type: 'read',
        id: operation.id,
        key: operation.key,
        targetReplicaId: operation.targetReplicaId,
        succeeded: false,
        reason,
      },
    }
  }

  const groupIndex = groupIndexOf(state, target.id)
  const alive = aliveInGroup(state, groupIndex)
  const totalReplicas = state.replicas.length

  if (state.mode.kind === 'single-leader') {
    const quorum = majorityQuorum(totalReplicas)
    const leader = alive.find((replica) => replica.role === 'leader')

    if (operation.type === 'write') {
      if (!leader) {
        return {
          state,
          result: {
            type: 'write',
            id: operation.id,
            key: operation.key,
            value: operation.value,
            targetReplicaId: operation.targetReplicaId,
            accepted: false,
            reason: `No active leader in this partition (${alive.length} of ${totalReplicas} reachable; quorum requires ${quorum}).`,
          },
        }
      }

      if (state.mode.failover === 'quorum' && alive.length < quorum) {
        return {
          state,
          result: {
            type: 'write',
            id: operation.id,
            key: operation.key,
            value: operation.value,
            targetReplicaId: operation.targetReplicaId,
            accepted: false,
            reason: `Leader ${leader.id} cannot reach quorum (${alive.length} of ${totalReplicas} reachable; needs ${quorum}).`,
          },
        }
      }

      const version = state.nextVersion
      const entry: StoredEntry = {
        value: operation.value,
        version,
        writeId: operation.id,
      }

      const syncTargets =
        state.mode.sync === 'synchronous' ? alive.map((replica) => replica.id) : [leader.id]
      const syncTargetSet = new Set(syncTargets)

      const updatedReplicas = state.replicas.map((replica) =>
        syncTargetSet.has(replica.id)
          ? { ...replica, data: { ...replica.data, [operation.key]: entry } }
          : replica
      )

      const newPending: readonly PendingReplication[] =
        state.mode.sync === 'asynchronous'
          ? state.replicas
              .filter((replica) => replica.id !== leader.id)
              .map((replica) => ({
                fromLeaderId: leader.id,
                toReplicaId: replica.id,
                key: operation.key,
                entry,
              }))
          : []

      const writeRecord: AcknowledgedWrite = {
        writeId: operation.id,
        key: operation.key,
        value: operation.value,
        version,
        acceptedByReplicaIds: syncTargets,
        leaderId: leader.id,
        leaderEpoch: leader.leaderEpoch,
        partitionGroupIndex: groupIndex,
      }

      const nextPartitionWriteGroups =
        state.partitionGroups.length > 1 && !state.partitionWriteGroups.includes(groupIndex)
          ? [...state.partitionWriteGroups, groupIndex]
          : state.partitionWriteGroups

      const splitBrain = state.splitBrain || nextPartitionWriteGroups.length >= 2

      const nextState: ClusterState = {
        ...state,
        replicas: updatedReplicas,
        nextVersion: version + 1,
        pendingReplications: [...state.pendingReplications, ...newPending],
        acknowledgedWrites: [...state.acknowledgedWrites, writeRecord],
        partitionWriteGroups: nextPartitionWriteGroups,
        splitBrain,
      }

      const reason =
        state.mode.sync === 'synchronous'
          ? `Accepted by leader ${leader.id} and synchronously replicated to ${syncTargets.join(', ')} (v${version}).`
          : `Accepted and acknowledged immediately by leader ${leader.id} (v${version}); replication to followers is still in flight.`

      return {
        state: nextState,
        result: {
          type: 'write',
          id: operation.id,
          key: operation.key,
          value: operation.value,
          targetReplicaId: operation.targetReplicaId,
          accepted: true,
          version,
          replicaIds: syncTargets,
          leaderId: leader.id,
          reason,
        },
      }
    }

    if (!leader) {
      return {
        state,
        result: {
          type: 'read',
          id: operation.id,
          key: operation.key,
          targetReplicaId: operation.targetReplicaId,
          succeeded: false,
          reason: `No active leader in this partition to serve the read (${alive.length} of ${totalReplicas} reachable; quorum requires ${quorum}).`,
        },
      }
    }

    const stored = leader.data[operation.key]
    const version = stored?.version ?? 0
    const latestVersion = latestAcknowledgedVersion(state, operation.key)
    const stale = version < latestVersion

    return {
      state,
      result: {
        type: 'read',
        id: operation.id,
        key: operation.key,
        targetReplicaId: operation.targetReplicaId,
        succeeded: true,
        value: stored?.value,
        version,
        latestAcknowledgedVersion: latestVersion,
        stale,
        replicaIds: [leader.id],
        reason: stale
          ? `Leader ${leader.id} returned "${stored?.value ?? 'missing'}" (v${version}), behind latest acknowledged v${latestVersion} (stale).`
          : `Leader ${leader.id} returned "${stored?.value ?? 'missing'}" (v${version}), matching the latest acknowledged write.`,
      },
    }
  }

  const { readQuorum, writeQuorum } = state.mode

  if (operation.type === 'write') {
    if (alive.length < writeQuorum) {
      return {
        state,
        result: {
          type: 'write',
          id: operation.id,
          key: operation.key,
          value: operation.value,
          targetReplicaId: operation.targetReplicaId,
          accepted: false,
          reason: `Only ${alive.length} replica(s) reachable in this partition; write quorum requires W = ${writeQuorum}.`,
        },
      }
    }

    const otherAliveIds = seededSortIds(
      alive.filter((replica) => replica.id !== target.id).map((replica) => replica.id),
      seed,
      `write:${operation.id}`
    )
    const chosenIds = [target.id, ...otherAliveIds.slice(0, writeQuorum - 1)]
    const chosenSet = new Set(chosenIds)
    const version = state.nextVersion
    const entry: StoredEntry = {
      value: operation.value,
      version,
      writeId: operation.id,
    }

    const updatedReplicas = state.replicas.map((replica) =>
      chosenSet.has(replica.id)
        ? { ...replica, data: { ...replica.data, [operation.key]: entry } }
        : replica
    )

    const writeRecord: AcknowledgedWrite = {
      writeId: operation.id,
      key: operation.key,
      value: operation.value,
      version,
      acceptedByReplicaIds: chosenIds,
      partitionGroupIndex: groupIndex,
    }

    const nextPartitionWriteGroups =
      state.partitionGroups.length > 1 && !state.partitionWriteGroups.includes(groupIndex)
        ? [...state.partitionWriteGroups, groupIndex]
        : state.partitionWriteGroups
    const splitBrain = state.splitBrain || nextPartitionWriteGroups.length >= 2

    const nextState: ClusterState = {
      ...state,
      replicas: updatedReplicas,
      nextVersion: version + 1,
      acknowledgedWrites: [...state.acknowledgedWrites, writeRecord],
      partitionWriteGroups: nextPartitionWriteGroups,
      splitBrain,
    }

    return {
      state: nextState,
      result: {
        type: 'write',
        id: operation.id,
        key: operation.key,
        value: operation.value,
        targetReplicaId: operation.targetReplicaId,
        accepted: true,
        version,
        replicaIds: chosenIds,
        reason: `Write quorum met (W = ${writeQuorum}): written to ${chosenIds.join(', ')} (v${version}).`,
      },
    }
  }

  if (alive.length < readQuorum) {
    return {
      state,
      result: {
        type: 'read',
        id: operation.id,
        key: operation.key,
        targetReplicaId: operation.targetReplicaId,
        succeeded: false,
        reason: `Only ${alive.length} replica(s) reachable in this partition; read quorum requires R = ${readQuorum}.`,
      },
    }
  }

  const otherAliveIds = seededSortIds(
    alive.filter((replica) => replica.id !== target.id).map((replica) => replica.id),
    seed,
    `read:${operation.id}`
  )
  const chosenIds = [target.id, ...otherAliveIds.slice(0, readQuorum - 1)]
  const chosenReplicas = chosenIds
    .map((id) => state.replicas.find((replica) => replica.id === id))
    .filter((replica): replica is ReplicaState => replica !== undefined)

  const bestEntry = chosenReplicas.reduce<StoredEntry | undefined>((best, replica) => {
    const candidate = replica.data[operation.key]
    if (!candidate) return best
    if (!best || candidate.version > best.version) return candidate
    return best
  }, undefined)

  const version = bestEntry?.version ?? 0
  const latestVersion = latestAcknowledgedVersion(state, operation.key)
  const stale = version < latestVersion

  return {
    state,
    result: {
      type: 'read',
      id: operation.id,
      key: operation.key,
      targetReplicaId: operation.targetReplicaId,
      succeeded: true,
      value: bestEntry?.value,
      version,
      latestAcknowledgedVersion: latestVersion,
      stale,
      replicaIds: chosenIds,
      reason: stale
        ? `Read quorum met (R = ${readQuorum}) from ${chosenIds.join(', ')}, returning "${bestEntry?.value ?? 'missing'}" (v${version}) — stale compared to acknowledged v${latestVersion}.`
        : `Read quorum met (R = ${readQuorum}) from ${chosenIds.join(', ')}, returning fresh "${bestEntry?.value ?? 'missing'}" (v${version}).`,
    },
  }
}

export function applyStep(
  state: ClusterState,
  step: SimulationStep,
  seed: number
): { readonly state: ClusterState; readonly entry: TraceEntry } {
  switch (step.kind) {
    case 'fault': {
      const { state: nextState, event } = applyFault(state, step.fault, seed)
      return {
        state: nextState,
        entry: { kind: 'fault', label: step.label, event, stateAfter: nextState },
      }
    }
    case 'operation': {
      const { state: nextState, result } = applyOperation(state, step.operation, seed)
      return {
        state: nextState,
        entry: { kind: 'operation', label: step.operation.label, result, stateAfter: nextState },
      }
    }
    case 'flushReplication': {
      const { state: nextState, deliveredCount } = flushPendingReplications(state)
      return {
        state: nextState,
        entry: {
          kind: 'flushReplication',
          label: step.label,
          deliveredCount,
          stateAfter: nextState,
        },
      }
    }
    default:
      return step satisfies never
  }
}

export function classifyOutcome(outcome: Omit<SimulationOutcome, 'classification'>): OutcomeClass {
  if (outcome.splitBrain) return 'split-brain'
  if (outcome.acknowledgedWriteLost) return 'failover-write-lost'
  if (outcome.writesAccepted === 0 && outcome.writesRefused > 0 && !outcome.newLeaderElected) {
    return 'no-quorum-unavailable'
  }
  if (outcome.staleReads > 0) return 'stale-read'
  if (
    outcome.newLeaderElected &&
    outcome.writesAccepted > 0 &&
    (outcome.writesRefused > 0 || outcome.readsRefused > 0)
  ) {
    return 'majority-failover-serves'
  }
  if (
    !outcome.newLeaderElected &&
    outcome.writesAccepted > 0 &&
    (outcome.readsRefused > 0 || outcome.writesRefused > 0)
  ) {
    return 'quorum-blocks-stale-read'
  }
  return 'all-operations-fresh'
}

export function summarizeOutcome(
  trace: readonly TraceEntry[],
  finalState: ClusterState
): SimulationOutcome {
  let writesAccepted = 0
  let writesRefused = 0
  let readsSucceeded = 0
  let freshReads = 0
  let staleReads = 0
  let readsRefused = 0

  for (const entry of trace) {
    if (entry.kind !== 'operation') continue
    if (entry.result.type === 'write') {
      if (entry.result.accepted) writesAccepted += 1
      else writesRefused += 1
    } else if (entry.result.succeeded) {
      readsSucceeded += 1
      if (entry.result.stale) staleReads += 1
      else freshReads += 1
    } else {
      readsRefused += 1
    }
  }

  const base = {
    writesAccepted,
    writesRefused,
    readsSucceeded,
    freshReads,
    staleReads,
    readsRefused,
    newLeaderElected: finalState.electedLeaders.length > 0,
    electedLeaders: finalState.electedLeaders,
    acknowledgedWriteLost: finalState.lostWrites.length > 0,
    lostWrites: finalState.lostWrites,
    splitBrain: finalState.splitBrain,
  }

  return {
    ...base,
    classification: classifyOutcome(base),
  }
}

export function simulateScenario(
  scenario: FailureScenario,
  seed: number = scenario.seed
): SimulationResult {
  const initialState = createCluster(scenario.replicas, scenario.mode, scenario.initialData)
  let current = initialState
  const trace: TraceEntry[] = []

  for (const step of scenario.steps) {
    const applied = applyStep(current, step, seed)
    current = applied.state
    trace.push(applied.entry)
  }

  const outcome = summarizeOutcome(trace, current)

  return {
    scenarioId: scenario.id,
    seed,
    initialState,
    finalState: current,
    trace,
    outcome,
  }
}
