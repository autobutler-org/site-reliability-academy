import type { FailureScenario, FailureScenarioSet } from '../types'
import {
  ASYNC_FAILOVER_DATA_LOSS,
  EVEN_SPLIT_NO_QUORUM,
  LEADERLESS_STALE_READ,
  MAJORITY_KEEPS_SERVING,
} from './failureModels'

export const ADD_REPLICA_BREAKS_QUORUM: FailureScenario = {
  id: 'add-replica-breaks-quorum',
  title: 'Adding a fourth replica without changing R and W',
  product: 'Inkwell Sessions',
  summary:
    'Sessions ran a 3-node leaderless store with W = 2 and R = 2 (R + W = 4 > 3). Someone added a fourth replica in zone-d for read headroom without raising W or R, and the cluster split 2 against 2.',
  seed: 615,
  briefing: [
    {
      speaker: 'alex',
      text: 'Sessions used to run N = 3 with W = 2 and R = 2, so reads always overlapped writes. Last week we added kv-d in zone-d to absorb read load without touching W or R. Now [kv-a, kv-b] just split from [kv-c, kv-d].',
    },
  ],
  mode: {
    kind: 'leaderless',
    replicaCount: 4,
    writeQuorum: 2,
    readQuorum: 2,
  },
  replicas: [
    { id: 'kv-a', zone: 'zone-a', initialRole: 'peer' },
    { id: 'kv-b', zone: 'zone-b', initialRole: 'peer' },
    { id: 'kv-c', zone: 'zone-c', initialRole: 'peer' },
    { id: 'kv-d', zone: 'zone-d', initialRole: 'peer' },
  ],
  initialData: {
    'session:tier': 'free',
  },
  steps: [
    {
      kind: 'fault',
      fault: {
        type: 'partition',
        groups: [
          ['kv-a', 'kv-b'],
          ['kv-c', 'kv-d'],
        ],
      },
      label: 'Partition network: [kv-a, kv-b] cut off from [kv-c, kv-d]',
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-upgrade-a',
        key: 'session:tier',
        value: 'pro',
        targetReplicaId: 'kv-a',
        label: 'Client in zone-a writes session:tier = "pro" via kv-a (needs W = 2)',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'read',
        id: 'r-tier-c',
        key: 'session:tier',
        targetReplicaId: 'kv-c',
        label: 'Client in zone-c reads session:tier via kv-c (needs R = 2)',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-cancel-c',
        key: 'session:tier',
        value: 'canceled',
        targetReplicaId: 'kv-c',
        label: 'Client in zone-c writes session:tier = "canceled" via kv-c (needs W = 2)',
      },
    },
  ],
  choices: [
    'quorum-blocks-stale-read',
    'no-quorum-unavailable',
    'split-brain',
    'all-operations-fresh',
  ],
  explanation:
    'At N = 3, W = 2 and R = 2 satisfied both R + W > N and 2W > N. Adding a fourth replica without updating W or R flipped both inequalities: each half of the 2-vs-2 split still reaches two replicas, so zone-c reads stale "free" and both sides accept conflicting writes.',
}

export const SHARED_NODE_POOL_OUTAGE: FailureScenario = {
  id: 'shared-node-pool-outage',
  title: 'Two replicas on one node pool',
  product: 'Inkwell Billing',
  summary:
    'The architecture diagram shows three synchronous replicas across three failure domains (N = 3, quorum = 2). Missing anti-affinity left db-a and db-b on pool-1 (zone-a), and pool-1 just went down.',
  seed: 616,
  briefing: [
    {
      speaker: 'kai',
      text: 'The diagram says Billing has three replicas so losing one failure domain should fail over cleanly. In reality, db-a and db-b landed on the same node pool (pool-1), and a kernel panic just took pool-1 offline.',
    },
  ],
  mode: {
    kind: 'single-leader',
    sync: 'synchronous',
    failover: 'quorum',
  },
  replicas: [
    { id: 'db-a', zone: 'pool-1 (zone-a)', initialRole: 'leader' },
    { id: 'db-b', zone: 'pool-1 (zone-a)', initialRole: 'follower' },
    { id: 'db-c', zone: 'pool-2 (zone-b)', initialRole: 'follower' },
  ],
  initialData: {
    'invoice:inv-88': 'open',
  },
  steps: [
    {
      kind: 'fault',
      fault: { type: 'outage', zone: 'pool-1 (zone-a)' },
      label: 'Node pool pool-1 (zone-a) goes down: db-a and db-b fail together',
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-invoice-paid',
        key: 'invoice:inv-88',
        value: 'paid',
        targetReplicaId: 'db-c',
        label: 'Client in zone-b writes invoice:inv-88 = "paid" via surviving db-c',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'read',
        id: 'r-invoice-status',
        key: 'invoice:inv-88',
        targetReplicaId: 'db-c',
        label: 'Client in zone-b reads invoice:inv-88 via surviving db-c',
      },
    },
  ],
  choices: [
    'majority-failover-serves',
    'no-quorum-unavailable',
    'failover-write-lost',
    'split-brain',
  ],
  explanation:
    'Three replicas only survive one outage when each replica sits in an independent failure domain. Because db-a and db-b shared pool-1, one node-pool failure killed two of three replicas at once, leaving db-c without a 2-of-3 majority to elect a leader or serve traffic.',
}

export const ON_CALL_FAILURE_MODELS: FailureScenarioSet = {
  id: 'on-call-failure-models',
  title: 'Distributed-systems failure models',
  summary:
    'Six on-call incidents across Inkwell’s replicated stores: a lost zone, an async failover, a stale read quorum, an even split, adding a fourth replica, and a shared node pool. Predict what happens before you run each simulation.',
  requiredCorrect: 5,
  scenarios: [
    MAJORITY_KEEPS_SERVING,
    ASYNC_FAILOVER_DATA_LOSS,
    LEADERLESS_STALE_READ,
    EVEN_SPLIT_NO_QUORUM,
    ADD_REPLICA_BREAKS_QUORUM,
    SHARED_NODE_POOL_OUTAGE,
  ],
}
