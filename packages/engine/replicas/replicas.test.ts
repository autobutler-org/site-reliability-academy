import { describe, expect, it } from 'vitest'

import {
  applyFault,
  applyOperation,
  applyStep,
  classifyOutcome,
  completedScenarioCount,
  correctScenarioCount,
  createCluster,
  firstTryCorrectCount,
  flushPendingReplications,
  isSessionGoalMet,
  majorityQuorum,
  OUTCOME_LABELS,
  quorumsOverlap,
  reduceSession,
  simulateScenario,
  startSession,
  type OutcomeClass,
  type ReplicaSpec,
} from './index'
import {
  ADD_REPLICA_BREAKS_QUORUM,
  ASYNC_FAILOVER_DATA_LOSS,
  EVEN_SPLIT_NO_QUORUM,
  FAILURE_MODEL_SET,
  FAILURE_SCENARIO_SETS,
  findFailureScenario,
  findFailureScenarioSet,
  LEADERLESS_STALE_READ,
  MAJORITY_KEEPS_SERVING,
  ON_CALL_FAILURE_MODELS,
  SHARED_NODE_POOL_OUTAGE,
  STRICT_QUORUM_BLOCKS_STALE,
  UNQUORUMED_SPLIT_BRAIN,
} from './scenarios'

const THREE_PEERS: readonly ReplicaSpec[] = [
  { id: 'r1', zone: 'zone-a', initialRole: 'peer' },
  { id: 'r2', zone: 'zone-b', initialRole: 'peer' },
  { id: 'r3', zone: 'zone-c', initialRole: 'peer' },
]

const FOUR_PEERS: readonly ReplicaSpec[] = [
  { id: 'r1', zone: 'zone-a', initialRole: 'peer' },
  { id: 'r2', zone: 'zone-a', initialRole: 'peer' },
  { id: 'r3', zone: 'zone-b', initialRole: 'peer' },
  { id: 'r4', zone: 'zone-b', initialRole: 'peer' },
]

const FIVE_PEERS: readonly ReplicaSpec[] = [
  { id: 'r1', zone: 'zone-a', initialRole: 'peer' },
  { id: 'r2', zone: 'zone-b', initialRole: 'peer' },
  { id: 'r3', zone: 'zone-c', initialRole: 'peer' },
  { id: 'r4', zone: 'zone-d', initialRole: 'peer' },
  { id: 'r5', zone: 'zone-e', initialRole: 'peer' },
]

const THREE_LEADERS: readonly ReplicaSpec[] = [
  { id: 'db-a', zone: 'zone-a', initialRole: 'leader' },
  { id: 'db-b', zone: 'zone-b', initialRole: 'follower' },
  { id: 'db-c', zone: 'zone-c', initialRole: 'follower' },
]

describe('replicas engine: golden scenario outcomes', () => {
  it('pins every scenario in FAILURE_MODEL_SET to its expected outcome and valid choice', () => {
    const expected: Readonly<Record<string, OutcomeClass>> = {
      'majority-keeps-serving': 'majority-failover-serves',
      'async-failover-data-loss': 'failover-write-lost',
      'leaderless-stale-read': 'stale-read',
      'even-split-no-quorum': 'no-quorum-unavailable',
      'strict-quorum-blocks-stale': 'quorum-blocks-stale-read',
      'unquorumed-split-brain': 'split-brain',
    }

    expect(FAILURE_SCENARIO_SETS).toContain(FAILURE_MODEL_SET)
    expect(findFailureScenarioSet(FAILURE_MODEL_SET.id)).toBe(FAILURE_MODEL_SET)
    expect(findFailureScenarioSet('unknown')).toBeUndefined()
    expect(findFailureScenario('unknown')).toBeUndefined()

    for (const scenario of FAILURE_MODEL_SET.scenarios) {
      expect(findFailureScenario(scenario.id)).toBe(scenario)
      const result = simulateScenario(scenario)
      expect(result.outcome.classification).toBe(expected[scenario.id])
      expect(scenario.choices).toContain(result.outcome.classification)
      expect(OUTCOME_LABELS[result.outcome.classification].length).toBeGreaterThan(10)
      expect(scenario.explanation.length).toBeGreaterThan(20)
    }
  })

  it('pins majority-keeps-serving: majority elects leader and serves, minority refuses', () => {
    const result = simulateScenario(MAJORITY_KEEPS_SERVING)
    expect(result.outcome).toMatchObject({
      classification: 'majority-failover-serves',
      writesAccepted: 1,
      writesRefused: 1,
      readsSucceeded: 1,
      freshReads: 1,
      staleReads: 0,
      readsRefused: 0,
      newLeaderElected: true,
      acknowledgedWriteLost: false,
      splitBrain: false,
    })
    expect(['db-b', 'db-c']).toContain(result.outcome.electedLeaders[0]?.replicaId)
    const minorityStep = result.trace[1]
    expect(minorityStep.kind).toBe('operation')
    if (minorityStep.kind === 'operation' && minorityStep.result.type === 'write') {
      expect(minorityStep.result.accepted).toBe(false)
    }
    const readStep = result.trace[3]
    expect(readStep.kind).toBe('operation')
    if (readStep.kind === 'operation' && readStep.result.type === 'read') {
      expect(readStep.result.succeeded).toBe(true)
      if (readStep.result.succeeded) {
        expect(readStep.result.value).toBe('$150')
        expect(readStep.result.stale).toBe(false)
      }
    }
  })

  it('pins async-failover-data-loss: promoted async follower loses acknowledged write', () => {
    const result = simulateScenario(ASYNC_FAILOVER_DATA_LOSS)
    expect(result.outcome).toMatchObject({
      classification: 'failover-write-lost',
      writesAccepted: 1,
      writesRefused: 0,
      readsSucceeded: 1,
      freshReads: 0,
      staleReads: 1,
      readsRefused: 0,
      newLeaderElected: true,
      acknowledgedWriteLost: true,
      splitBrain: false,
    })
    expect(result.outcome.lostWrites).toHaveLength(1)
    expect(result.outcome.lostWrites[0]).toMatchObject({
      writeId: 'w-paid',
      key: 'order:status',
      value: 'paid',
    })
    const readStep = result.trace[2]
    if (
      readStep.kind === 'operation' &&
      readStep.result.type === 'read' &&
      readStep.result.succeeded
    ) {
      expect(readStep.result.value).toBe('pending')
      expect(readStep.result.stale).toBe(true)
    }
  })

  it('pins leaderless-stale-read: R + W = N returns stale data from isolated peer', () => {
    const result = simulateScenario(LEADERLESS_STALE_READ)
    expect(result.outcome).toMatchObject({
      classification: 'stale-read',
      writesAccepted: 1,
      writesRefused: 0,
      readsSucceeded: 1,
      freshReads: 0,
      staleReads: 1,
      readsRefused: 0,
      newLeaderElected: false,
      acknowledgedWriteLost: false,
      splitBrain: false,
    })
    const readStep = result.trace[2]
    if (
      readStep.kind === 'operation' &&
      readStep.result.type === 'read' &&
      readStep.result.succeeded
    ) {
      expect(readStep.result.value).toBe('off')
      expect(readStep.result.stale).toBe(true)
    }
  })

  it('pins even-split-no-quorum: 2-vs-2 split refuses writes on both sides with no election', () => {
    const result = simulateScenario(EVEN_SPLIT_NO_QUORUM)
    expect(result.outcome).toMatchObject({
      classification: 'no-quorum-unavailable',
      writesAccepted: 0,
      writesRefused: 2,
      readsSucceeded: 0,
      freshReads: 0,
      staleReads: 0,
      readsRefused: 0,
      newLeaderElected: false,
      acknowledgedWriteLost: false,
      splitBrain: false,
    })
    expect(result.finalState.replicas.every((replica) => replica.role === 'follower')).toBe(true)
  })

  it('pins strict-quorum-blocks-stale: R + W = N + 1 refuses minority read and serves fresh majority read', () => {
    const result = simulateScenario(STRICT_QUORUM_BLOCKS_STALE)
    expect(result.outcome).toMatchObject({
      classification: 'quorum-blocks-stale-read',
      writesAccepted: 1,
      writesRefused: 0,
      readsSucceeded: 1,
      freshReads: 1,
      staleReads: 0,
      readsRefused: 1,
      newLeaderElected: false,
      acknowledgedWriteLost: false,
      splitBrain: false,
    })
  })

  it('pins unquorumed-split-brain: both sides accept writes and heal overwrites losing side', () => {
    const result = simulateScenario(UNQUORUMED_SPLIT_BRAIN)
    expect(result.outcome).toMatchObject({
      classification: 'split-brain',
      writesAccepted: 2,
      writesRefused: 0,
      newLeaderElected: true,
      acknowledgedWriteLost: true,
      splitBrain: true,
    })
    expect(result.outcome.lostWrites).toHaveLength(1)
    expect(result.outcome.lostWrites[0].writeId).toBe('w-worker-1')
    expect(result.finalState.replicas.filter((replica) => replica.role === 'leader')).toHaveLength(
      1
    )
  })
})

describe('replicas engine: quorum arithmetic edges', () => {
  it('computes majority quorums and overlap checks accurately', () => {
    expect(majorityQuorum(1)).toBe(1)
    expect(majorityQuorum(2)).toBe(2)
    expect(majorityQuorum(3)).toBe(2)
    expect(majorityQuorum(4)).toBe(3)
    expect(majorityQuorum(5)).toBe(3)

    expect(quorumsOverlap(1, 2, 3)).toBe(false)
    expect(quorumsOverlap(2, 2, 3)).toBe(true)
    expect(quorumsOverlap(2, 2, 4)).toBe(false)
    expect(quorumsOverlap(2, 3, 4)).toBe(true)
    expect(quorumsOverlap(2, 3, 5)).toBe(false)
    expect(quorumsOverlap(3, 3, 5)).toBe(true)
  })

  it('at R + W = N (N = 3, W = 2, R = 1), an unpartitioned write can leave one replica stale', () => {
    const initial = createCluster(
      THREE_PEERS,
      { kind: 'leaderless', replicaCount: 3, writeQuorum: 2, readQuorum: 1 },
      { key: 'v1' }
    )
    const afterWrite = applyOperation(
      initial,
      {
        type: 'write',
        id: 'w1',
        key: 'key',
        value: 'v2',
        targetReplicaId: 'r1',
        label: 'write v2',
      },
      77
    )
    expect(afterWrite.result.type === 'write' && afterWrite.result.accepted).toBe(true)
    if (afterWrite.result.type !== 'write' || !afterWrite.result.accepted) return

    const writtenSet = new Set(afterWrite.result.replicaIds)
    expect(writtenSet.size).toBe(2)
    const unwrittenReplica = THREE_PEERS.find((peer) => !writtenSet.has(peer.id))!

    const readFromUnwritten = applyOperation(
      afterWrite.state,
      {
        type: 'read',
        id: 'read1',
        key: 'key',
        targetReplicaId: unwrittenReplica.id,
        label: 'read from unwritten peer',
      },
      77
    )
    expect(readFromUnwritten.result).toMatchObject({
      type: 'read',
      succeeded: true,
      value: 'v1',
      stale: true,
    })
  })

  it('at R + W = N + 1 (N = 3, W = 2, R = 2 and N = 5, W = 3, R = 3), every read sees fresh data', () => {
    const cases: readonly {
      readonly peers: readonly ReplicaSpec[]
      readonly r: number
      readonly w: number
    }[] = [
      { peers: THREE_PEERS, r: 2, w: 2 },
      { peers: FOUR_PEERS, r: 2, w: 3 },
      { peers: FIVE_PEERS, r: 3, w: 3 },
    ]

    for (const { peers, r, w } of cases) {
      expect(r + w).toBe(peers.length + 1)
      for (const seed of [1, 17, 99, 404]) {
        const initial = createCluster(
          peers,
          { kind: 'leaderless', replicaCount: peers.length, writeQuorum: w, readQuorum: r },
          { k: 'old' }
        )
        const afterWrite = applyOperation(
          initial,
          {
            type: 'write',
            id: 'w1',
            key: 'k',
            value: 'new',
            targetReplicaId: peers[0].id,
            label: 'w',
          },
          seed
        )
        expect(afterWrite.result.type === 'write' && afterWrite.result.accepted).toBe(true)

        for (const target of peers) {
          const read = applyOperation(
            afterWrite.state,
            {
              type: 'read',
              id: `r-${target.id}`,
              key: 'k',
              targetReplicaId: target.id,
              label: 'r',
            },
            seed
          )
          expect(read.result).toMatchObject({
            type: 'read',
            succeeded: true,
            value: 'new',
            stale: false,
          })
        }
      }
    }
  })

  it('at N even with a clean 2-vs-2 split: leaderless W=2,R=2 causes split brain and stale reads, whereas W=3,R=2 blocks writes', () => {
    const loose = createCluster(
      FOUR_PEERS,
      { kind: 'leaderless', replicaCount: 4, writeQuorum: 2, readQuorum: 2 },
      { k: 'init' }
    )
    const splitLoose = applyFault(
      loose,
      {
        type: 'partition',
        groups: [
          ['r1', 'r2'],
          ['r3', 'r4'],
        ],
      },
      11
    ).state

    const writeA = applyOperation(
      splitLoose,
      { type: 'write', id: 'wa', key: 'k', value: 'side-a', targetReplicaId: 'r1', label: 'wa' },
      11
    )
    expect(writeA.result.type === 'write' && writeA.result.accepted).toBe(true)

    const staleReadB = applyOperation(
      writeA.state,
      { type: 'read', id: 'rb', key: 'k', targetReplicaId: 'r3', label: 'rb' },
      11
    )
    expect(staleReadB.result).toMatchObject({
      type: 'read',
      succeeded: true,
      value: 'init',
      stale: true,
    })

    const writeB = applyOperation(
      staleReadB.state,
      { type: 'write', id: 'wb', key: 'k', value: 'side-b', targetReplicaId: 'r3', label: 'wb' },
      11
    )
    expect(writeB.result.type === 'write' && writeB.result.accepted).toBe(true)
    expect(writeB.state.splitBrain).toBe(true)

    const strict = createCluster(
      FOUR_PEERS,
      { kind: 'leaderless', replicaCount: 4, writeQuorum: 3, readQuorum: 2 },
      { k: 'init' }
    )
    const splitStrict = applyFault(
      strict,
      {
        type: 'partition',
        groups: [
          ['r1', 'r2'],
          ['r3', 'r4'],
        ],
      },
      11
    ).state
    const blockedA = applyOperation(
      splitStrict,
      { type: 'write', id: 'wa', key: 'k', value: 'side-a', targetReplicaId: 'r1', label: 'wa' },
      11
    )
    const blockedB = applyOperation(
      blockedA.state,
      { type: 'write', id: 'wb', key: 'k', value: 'side-b', targetReplicaId: 'r3', label: 'wb' },
      11
    )
    expect(blockedA.result.type === 'write' && blockedA.result.accepted).toBe(false)
    expect(blockedB.result.type === 'write' && blockedB.result.accepted).toBe(false)
    expect(blockedB.state.splitBrain).toBe(false)
  })
})

describe('replicas engine: determinism, faults, flushing, and healing', () => {
  it('is strictly deterministic for the same seed and varies tie-breaks across seeds', () => {
    const first = simulateScenario(MAJORITY_KEEPS_SERVING, 601)
    const second = simulateScenario(MAJORITY_KEEPS_SERVING, 601)
    expect(first).toEqual(second)

    const winners = new Set<string>()
    for (let seed = 1; seed <= 30; seed += 1) {
      const run = simulateScenario(MAJORITY_KEEPS_SERVING, seed)
      winners.add(run.outcome.electedLeaders[0].replicaId)
    }
    expect(winners.size).toBe(2)
  })

  it('flushes async replication before a crash so failover preserves the acknowledged write', () => {
    const initial = createCluster(
      THREE_LEADERS,
      { kind: 'single-leader', sync: 'asynchronous', failover: 'quorum' },
      { status: 'pending' }
    )
    const w = applyStep(
      initial,
      {
        kind: 'operation',
        operation: {
          type: 'write',
          id: 'w1',
          key: 'status',
          value: 'paid',
          targetReplicaId: 'db-a',
          label: 'write paid',
        },
      },
      5
    )
    const flushed = applyStep(w.state, { kind: 'flushReplication', label: 'flush async' }, 5)
    expect(flushed.entry.kind === 'flushReplication' && flushed.entry.deliveredCount).toBe(2)
    expect(flushPendingReplications(flushed.state).deliveredCount).toBe(0)

    const killed = applyFault(flushed.state, { type: 'kill', replicaId: 'db-a' }, 5)
    expect(killed.event.lostWrites).toHaveLength(0)
    expect(killed.event.elections).toHaveLength(1)

    const read = applyOperation(
      killed.state,
      { type: 'read', id: 'r1', key: 'status', targetReplicaId: 'db-b', label: 'read status' },
      5
    )
    expect(read.result).toMatchObject({
      type: 'read',
      succeeded: true,
      value: 'paid',
      stale: false,
    })
  })

  it('heals an even split by electing a leader and allowing writes again, and handles killed-replica operations', () => {
    const splitResult = simulateScenario(EVEN_SPLIT_NO_QUORUM)
    const healed = applyFault(splitResult.finalState, { type: 'heal' }, 604)
    expect(healed.event.elections).toHaveLength(1)
    const afterHealWrite = applyOperation(
      healed.state,
      {
        type: 'write',
        id: 'w-healed',
        key: 'inventory:sku42',
        value: '9',
        targetReplicaId: 'db-a1',
        label: 'write after heal',
      },
      604
    )
    expect(afterHealWrite.result.type === 'write' && afterHealWrite.result.accepted).toBe(true)

    const killed = applyFault(healed.state, { type: 'kill', replicaId: 'db-a1' }, 604)
    const writeToDead = applyOperation(
      killed.state,
      {
        type: 'write',
        id: 'w-dead',
        key: 'inventory:sku42',
        value: '8',
        targetReplicaId: 'db-a1',
        label: 'dead w',
      },
      604
    )
    const readFromDead = applyOperation(
      killed.state,
      {
        type: 'read',
        id: 'r-dead',
        key: 'inventory:sku42',
        targetReplicaId: 'db-a1',
        label: 'dead r',
      },
      604
    )
    expect(writeToDead.result).toMatchObject({ type: 'write', accepted: false })
    expect(readFromDead.result).toMatchObject({ type: 'read', succeeded: false })

    const unknownKill = applyFault(killed.state, { type: 'kill', replicaId: 'does-not-exist' }, 604)
    expect(unknownKill.event.summary).toContain('does not exist')
  })

  it('heals a killed leaderless peer without magically erasing staleness on R + W = N', () => {
    const initial = createCluster(
      THREE_PEERS,
      { kind: 'leaderless', replicaCount: 3, writeQuorum: 2, readQuorum: 1 },
      { k: 'v1' }
    )
    const killed = applyFault(initial, { type: 'kill', replicaId: 'r3' }, 9).state
    const wrote = applyOperation(
      killed,
      { type: 'write', id: 'w1', key: 'k', value: 'v2', targetReplicaId: 'r1', label: 'w1' },
      9
    ).state
    const healed = applyFault(wrote, { type: 'heal' }, 9).state
    expect(healed.replicas.every((replica) => replica.alive)).toBe(true)

    const readRevived = applyOperation(
      healed,
      { type: 'read', id: 'r-revived', key: 'k', targetReplicaId: 'r3', label: 'read r3' },
      9
    )
    expect(readRevived.result).toMatchObject({
      type: 'read',
      succeeded: true,
      value: 'v1',
      stale: true,
    })
  })

  it('heals a healthy single-leader cluster after killing and reviving a follower', () => {
    const initial = createCluster(
      THREE_LEADERS,
      { kind: 'single-leader', sync: 'synchronous', failover: 'quorum' },
      { k: 'v1' }
    )
    const killedFollower = applyFault(initial, { type: 'kill', replicaId: 'db-c' }, 10).state
    const wrote = applyOperation(
      killedFollower,
      { type: 'write', id: 'w1', key: 'k', value: 'v2', targetReplicaId: 'db-a', label: 'w1' },
      10
    ).state
    const healed = applyFault(wrote, { type: 'heal' }, 10).state
    const revivedC = healed.replicas.find((replica) => replica.id === 'db-c')
    expect(revivedC?.alive).toBe(true)
    expect(revivedC?.data.k.value).toBe('v2')
  })

  it('classifies an all-fresh run and refuses reads on a leaderless minority in single-leader mode', () => {
    expect(
      classifyOutcome({
        writesAccepted: 1,
        writesRefused: 0,
        readsSucceeded: 1,
        freshReads: 1,
        staleReads: 0,
        readsRefused: 0,
        newLeaderElected: false,
        electedLeaders: [],
        acknowledgedWriteLost: false,
        lostWrites: [],
        splitBrain: false,
      })
    ).toBe('all-operations-fresh')

    const split = simulateScenario(EVEN_SPLIT_NO_QUORUM).finalState
    const readBlocked = applyOperation(
      split,
      { type: 'read', id: 'r1', key: 'inventory:sku42', targetReplicaId: 'db-a1', label: 'read' },
      1
    )
    expect(readBlocked.result).toMatchObject({ type: 'read', succeeded: false })
  })
})

describe('replicas engine: prediction session reducer', () => {
  it('tracks predictions, wrong attempts, retries, reseed, reset, and goal state', () => {
    let state = startSession(FAILURE_MODEL_SET)
    expect(isSessionGoalMet(FAILURE_MODEL_SET, state)).toBe(false)
    expect(correctScenarioCount(FAILURE_MODEL_SET, state)).toBe(0)
    expect(completedScenarioCount(FAILURE_MODEL_SET, state)).toBe(0)

    expect(reduceSession(FAILURE_MODEL_SET, state, { type: 'submitPrediction' })).toBe(state)
    expect(reduceSession(FAILURE_MODEL_SET, state, { type: 'retryScenario' })).toBe(state)
    expect(reduceSession(FAILURE_MODEL_SET, state, { type: 'selectScenario', index: -1 })).toBe(
      state
    )
    expect(reduceSession(FAILURE_MODEL_SET, state, { type: 'selectScenario', index: 99 })).toBe(
      state
    )
    expect(reduceSession(FAILURE_MODEL_SET, state, { type: 'selectScenario', index: 0 })).toBe(
      state
    )
    expect(
      reduceSession(FAILURE_MODEL_SET, state, {
        type: 'choosePrediction',
        choice: 'all-operations-fresh',
      })
    ).toBe(state)

    state = reduceSession(FAILURE_MODEL_SET, state, {
      type: 'choosePrediction',
      choice: 'split-brain',
    })
    expect(
      reduceSession(FAILURE_MODEL_SET, state, { type: 'choosePrediction', choice: 'split-brain' })
    ).toBe(state)
    state = reduceSession(FAILURE_MODEL_SET, state, { type: 'submitPrediction' })
    expect(completedScenarioCount(FAILURE_MODEL_SET, state)).toBe(1)
    expect(correctScenarioCount(FAILURE_MODEL_SET, state)).toBe(0)
    expect(firstTryCorrectCount(FAILURE_MODEL_SET, state)).toBe(0)

    for (let index = 1; index < FAILURE_MODEL_SET.scenarios.length; index += 1) {
      const scenario = FAILURE_MODEL_SET.scenarios[index]
      const truth = simulateScenario(scenario).outcome.classification
      state = reduceSession(FAILURE_MODEL_SET, state, { type: 'selectScenario', index })
      state = reduceSession(FAILURE_MODEL_SET, state, { type: 'choosePrediction', choice: truth })
      state = reduceSession(FAILURE_MODEL_SET, state, { type: 'submitPrediction' })
    }

    expect(completedScenarioCount(FAILURE_MODEL_SET, state)).toBe(6)
    expect(correctScenarioCount(FAILURE_MODEL_SET, state)).toBe(5)
    expect(firstTryCorrectCount(FAILURE_MODEL_SET, state)).toBe(5)
    expect(isSessionGoalMet(FAILURE_MODEL_SET, state)).toBe(true)

    state = reduceSession(FAILURE_MODEL_SET, state, { type: 'selectScenario', index: 0 })
    state = reduceSession(FAILURE_MODEL_SET, state, { type: 'retryScenario' })
    state = reduceSession(FAILURE_MODEL_SET, state, {
      type: 'choosePrediction',
      choice: 'majority-failover-serves',
    })
    state = reduceSession(FAILURE_MODEL_SET, state, { type: 'submitPrediction' })
    expect(correctScenarioCount(FAILURE_MODEL_SET, state)).toBe(6)
    expect(firstTryCorrectCount(FAILURE_MODEL_SET, state)).toBe(5)

    const reseeded = reduceSession(FAILURE_MODEL_SET, state, { type: 'reseed', seed: 900 })
    expect(reseeded.seed).toBe(900)
    expect(completedScenarioCount(FAILURE_MODEL_SET, reseeded)).toBe(0)

    const reset = reduceSession(FAILURE_MODEL_SET, state, { type: 'resetAll' })
    expect(completedScenarioCount(FAILURE_MODEL_SET, reset)).toBe(0)
  })
})

describe('replicas engine: week 24 on-call failure models', () => {
  it('registers ON_CALL_FAILURE_MODELS in progression order with valid outcomes and choices', () => {
    expect(findFailureScenarioSet('on-call-failure-models')).toBe(ON_CALL_FAILURE_MODELS)
    expect(ON_CALL_FAILURE_MODELS.requiredCorrect).toBe(5)
    expect(ON_CALL_FAILURE_MODELS.scenarios.map((scenario) => scenario.id)).toEqual([
      'majority-keeps-serving',
      'async-failover-data-loss',
      'leaderless-stale-read',
      'even-split-no-quorum',
      'add-replica-breaks-quorum',
      'shared-node-pool-outage',
    ])

    const expected: Readonly<Record<string, OutcomeClass>> = {
      'majority-keeps-serving': 'majority-failover-serves',
      'async-failover-data-loss': 'failover-write-lost',
      'leaderless-stale-read': 'stale-read',
      'even-split-no-quorum': 'no-quorum-unavailable',
      'add-replica-breaks-quorum': 'split-brain',
      'shared-node-pool-outage': 'no-quorum-unavailable',
    }

    for (const scenario of ON_CALL_FAILURE_MODELS.scenarios) {
      expect(findFailureScenario(scenario.id)).toBe(scenario)
      const result = simulateScenario(scenario)
      expect(result.outcome.classification).toBe(expected[scenario.id])
      expect(scenario.choices).toContain(result.outcome.classification)
      expect(scenario.explanation.length).toBeGreaterThan(20)
    }
  })

  it('pins add-replica-breaks-quorum at seed 615: N=4, W=2, R=2 yields stale read and split brain', () => {
    const first = simulateScenario(ADD_REPLICA_BREAKS_QUORUM, 615)
    const second = simulateScenario(ADD_REPLICA_BREAKS_QUORUM, 615)
    expect(first).toEqual(second)
    expect(first.outcome).toMatchObject({
      classification: 'split-brain',
      writesAccepted: 2,
      writesRefused: 0,
      readsSucceeded: 1,
      freshReads: 0,
      staleReads: 1,
      readsRefused: 0,
      newLeaderElected: false,
      acknowledgedWriteLost: false,
      splitBrain: true,
    })

    const readStep = first.trace[2]
    expect(readStep.kind).toBe('operation')
    if (
      readStep.kind === 'operation' &&
      readStep.result.type === 'read' &&
      readStep.result.succeeded
    ) {
      expect(readStep.result.value).toBe('free')
      expect(readStep.result.stale).toBe(true)
    }
  })

  it('pins shared-node-pool-outage at seed 616: losing one pool kills two of three replicas and quorum', () => {
    const first = simulateScenario(SHARED_NODE_POOL_OUTAGE, 616)
    const second = simulateScenario(SHARED_NODE_POOL_OUTAGE, 616)
    expect(first).toEqual(second)
    expect(first.outcome).toMatchObject({
      classification: 'no-quorum-unavailable',
      writesAccepted: 0,
      writesRefused: 1,
      readsSucceeded: 0,
      freshReads: 0,
      staleReads: 0,
      readsRefused: 1,
      newLeaderElected: false,
      acknowledgedWriteLost: false,
      splitBrain: false,
    })

    const faultStep = first.trace[0]
    expect(faultStep.kind).toBe('fault')
    if (faultStep.kind === 'fault') {
      expect(faultStep.event.summary).toContain('Outage in pool-1 (zone-a): db-a, db-b')
      expect(faultStep.event.summary).toContain('No new leader could be elected.')
    }

    expect(first.finalState.replicas.find((replica) => replica.id === 'db-a')?.alive).toBe(false)
    expect(first.finalState.replicas.find((replica) => replica.id === 'db-b')?.alive).toBe(false)
    expect(first.finalState.replicas.find((replica) => replica.id === 'db-c')).toMatchObject({
      alive: true,
      role: 'follower',
    })
  })

  it('handles outage fault edge cases: unknown zone, failover with lost async write, leader step-down, and leaderless peers', () => {
    const syncThree = createCluster(
      THREE_LEADERS,
      { kind: 'single-leader', sync: 'asynchronous', failover: 'quorum' },
      { k: 'v1' }
    )
    const missingZone = applyFault(syncThree, { type: 'outage', zone: 'zone-missing' }, 1)
    expect(missingZone.event.summary).toBe('No replicas exist in zone-missing.')
    expect(missingZone.state).toBe(syncThree)

    const afterWrite = applyOperation(
      syncThree,
      {
        type: 'write',
        id: 'w-async',
        key: 'k',
        value: 'v2',
        targetReplicaId: 'db-a',
        label: 'async write',
      },
      1
    ).state
    const leaderZoneOutage = applyFault(afterWrite, { type: 'outage', zone: 'zone-a' }, 1)
    expect(leaderZoneOutage.event.elections).toHaveLength(1)
    expect(leaderZoneOutage.event.lostWrites).toHaveLength(1)
    expect(leaderZoneOutage.event.summary).toContain('Elected')
    expect(leaderZoneOutage.event.summary).toContain('acknowledged write(s) lost on failover.')

    const leaderInPool2 = createCluster(
      [
        { id: 'db-a', zone: 'pool-1', initialRole: 'follower' },
        { id: 'db-b', zone: 'pool-1', initialRole: 'follower' },
        { id: 'db-c', zone: 'pool-2', initialRole: 'leader' },
      ],
      { kind: 'single-leader', sync: 'synchronous', failover: 'quorum' },
      { k: 'v1' }
    )
    const followersPoolOutage = applyFault(leaderInPool2, { type: 'outage', zone: 'pool-1' }, 2)
    expect(followersPoolOutage.event.steppedDownLeaderIds).toEqual(['db-c'])
    expect(followersPoolOutage.event.summary).toContain('db-c stepped down without quorum.')
    expect(followersPoolOutage.state.replicas.find((replica) => replica.id === 'db-c')?.role).toBe(
      'follower'
    )

    const leaderless = createCluster(
      FOUR_PEERS,
      { kind: 'leaderless', replicaCount: 4, writeQuorum: 2, readQuorum: 2 },
      { k: 'v1' }
    )
    const peerZoneOutage = applyFault(leaderless, { type: 'outage', zone: 'zone-a' }, 3)
    expect(peerZoneOutage.event.elections).toHaveLength(0)
    expect(peerZoneOutage.event.summary).toBe('Outage in zone-a: r1, r2 went down together.')
    expect(peerZoneOutage.state.replicas.filter((replica) => replica.alive)).toHaveLength(2)
  })
})
