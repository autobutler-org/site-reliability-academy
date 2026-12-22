import type { FailureScenario, FailureScenarioSet } from '../types'

export const MAJORITY_KEEPS_SERVING: FailureScenario = {
  id: 'majority-keeps-serving',
  title: 'Isolated leader on a 3-zone synchronous store',
  product: 'Inkwell Ledger',
  summary:
    'A 3-replica synchronous single-leader store splits 1 against 2 across zones. Clients try to write on both sides and read from the majority.',
  seed: 601,
  briefing: [
    {
      speaker: 'kai',
      text: 'The fiber link out of zone-a just dropped. Ledger runs three synchronous replicas with quorum failover, and db-a was the leader.',
    },
  ],
  mode: {
    kind: 'single-leader',
    sync: 'synchronous',
    failover: 'quorum',
  },
  replicas: [
    { id: 'db-a', zone: 'zone-a', initialRole: 'leader' },
    { id: 'db-b', zone: 'zone-b', initialRole: 'follower' },
    { id: 'db-c', zone: 'zone-c', initialRole: 'follower' },
  ],
  initialData: {
    'ledger:balance': '$100',
  },
  steps: [
    {
      kind: 'fault',
      fault: { type: 'partition', groups: [['db-a'], ['db-b', 'db-c']] },
      label: 'Partition network: [db-a] cut off from [db-b, db-c]',
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-minority',
        key: 'ledger:balance',
        value: '$120',
        targetReplicaId: 'db-a',
        label: 'Client in zone-a writes ledger:balance = "$120" to db-a',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-majority',
        key: 'ledger:balance',
        value: '$150',
        targetReplicaId: 'db-b',
        label: 'Client in zone-b writes ledger:balance = "$150" via db-b',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'read',
        id: 'r-majority',
        key: 'ledger:balance',
        targetReplicaId: 'db-c',
        label: 'Client in zone-c reads ledger:balance via db-c',
      },
    },
  ],
  choices: [
    'split-brain',
    'majority-failover-serves',
    'no-quorum-unavailable',
    'failover-write-lost',
  ],
  explanation:
    'Two of three replicas form a majority quorum, so [db-b, db-c] elect a new leader and keep serving synchronously. Isolated db-a loses quorum, steps down, and refuses writes so the two sides cannot diverge.',
}

export const ASYNC_FAILOVER_DATA_LOSS: FailureScenario = {
  id: 'async-failover-data-loss',
  title: 'Leader crash right after an async write',
  product: 'Inkwell Checkout',
  summary:
    'A client writes to an asynchronous single-leader store and receives an acknowledgment. The leader dies before replication reaches the followers.',
  seed: 602,
  briefing: [
    {
      speaker: 'morgan',
      text: 'Checkout switched replication to async to shave 8 ms off p99 write latency. Now db-a crashed right after acknowledging a payment.',
    },
  ],
  mode: {
    kind: 'single-leader',
    sync: 'asynchronous',
    failover: 'quorum',
  },
  replicas: [
    { id: 'db-a', zone: 'zone-a', initialRole: 'leader' },
    { id: 'db-b', zone: 'zone-b', initialRole: 'follower' },
    { id: 'db-c', zone: 'zone-c', initialRole: 'follower' },
  ],
  initialData: {
    'order:status': 'pending',
  },
  steps: [
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-paid',
        key: 'order:status',
        value: 'paid',
        targetReplicaId: 'db-a',
        label: 'Client writes order:status = "paid" to leader db-a (async)',
      },
    },
    {
      kind: 'fault',
      fault: { type: 'kill', replicaId: 'db-a' },
      label: 'Kill leader db-a before async replication reaches db-b and db-c',
    },
    {
      kind: 'operation',
      operation: {
        type: 'read',
        id: 'r-after-failover',
        key: 'order:status',
        targetReplicaId: 'db-b',
        label: 'Client reads order:status from the surviving cluster via db-b',
      },
    },
  ],
  choices: [
    'majority-failover-serves',
    'no-quorum-unavailable',
    'failover-write-lost',
    'all-operations-fresh',
  ],
  explanation:
    'Because replication was asynchronous, db-a acknowledged "paid" before followers received it. When [db-b, db-c] elect a new leader, that acknowledged write is gone and clients read "pending".',
}

export const LEADERLESS_STALE_READ: FailureScenario = {
  id: 'leaderless-stale-read',
  title: 'Leaderless quorum with R + W = N under partition',
  product: 'Inkwell Flags',
  summary:
    'A 3-node leaderless store is configured with W = 2 and R = 1 (R + W = 3 = N). Zone-c splits away while a write lands on the other two zones.',
  seed: 603,
  briefing: [
    {
      speaker: 'alex',
      text: 'Feature flags use a leaderless store with N = 3, W = 2, and R = 1 so reads stay fast in every zone. Zone-c just partitioned away.',
    },
  ],
  mode: {
    kind: 'leaderless',
    replicaCount: 3,
    writeQuorum: 2,
    readQuorum: 1,
  },
  replicas: [
    { id: 'kv-a', zone: 'zone-a', initialRole: 'peer' },
    { id: 'kv-b', zone: 'zone-b', initialRole: 'peer' },
    { id: 'kv-c', zone: 'zone-c', initialRole: 'peer' },
  ],
  initialData: {
    'flag:checkout_v2': 'off',
  },
  steps: [
    {
      kind: 'fault',
      fault: { type: 'partition', groups: [['kv-a', 'kv-b'], ['kv-c']] },
      label: 'Partition network: [kv-a, kv-b] cut off from [kv-c]',
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-flag-on',
        key: 'flag:checkout_v2',
        value: 'on',
        targetReplicaId: 'kv-a',
        label: 'Client in zone-a writes flag:checkout_v2 = "on" (needs W = 2)',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'read',
        id: 'r-flag-zone-c',
        key: 'flag:checkout_v2',
        targetReplicaId: 'kv-c',
        label: 'Client in zone-c reads flag:checkout_v2 from kv-c (needs R = 1)',
      },
    },
  ],
  choices: [
    'quorum-blocks-stale-read',
    'stale-read',
    'no-quorum-unavailable',
    'all-operations-fresh',
  ],
  explanation:
    'With R + W = 3 <= N, the write quorum [kv-a, kv-b] and the read quorum [kv-c] do not have to overlap. Both quorums are satisfied, so zone-c serves the old value "off" after "on" was acknowledged.',
}

export const EVEN_SPLIT_NO_QUORUM: FailureScenario = {
  id: 'even-split-no-quorum',
  title: 'Even 2-vs-2 split across two zones',
  product: 'Inkwell Inventory',
  summary:
    'Four synchronous replicas are placed two per zone across two zones (N = 4, quorum = 3). The inter-zone link fails cleanly down the middle.',
  seed: 604,
  briefing: [
    {
      speaker: 'kai',
      text: 'Someone sized Inventory to four nodes — two in zone-a, two in zone-b — thinking even redundancy was safer. The link between the two zones just went dark.',
    },
  ],
  mode: {
    kind: 'single-leader',
    sync: 'synchronous',
    failover: 'quorum',
  },
  replicas: [
    { id: 'db-a1', zone: 'zone-a', initialRole: 'leader' },
    { id: 'db-a2', zone: 'zone-a', initialRole: 'follower' },
    { id: 'db-b1', zone: 'zone-b', initialRole: 'follower' },
    { id: 'db-b2', zone: 'zone-b', initialRole: 'follower' },
  ],
  initialData: {
    'inventory:sku42': '12',
  },
  steps: [
    {
      kind: 'fault',
      fault: {
        type: 'partition',
        groups: [
          ['db-a1', 'db-a2'],
          ['db-b1', 'db-b2'],
        ],
      },
      label: 'Partition network: [db-a1, db-a2] cut off from [db-b1, db-b2]',
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-zone-a',
        key: 'inventory:sku42',
        value: '11',
        targetReplicaId: 'db-a1',
        label: 'Client in zone-a writes inventory:sku42 = "11" to db-a1',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-zone-b',
        key: 'inventory:sku42',
        value: '10',
        targetReplicaId: 'db-b1',
        label: 'Client in zone-b writes inventory:sku42 = "10" to db-b1',
      },
    },
  ],
  choices: ['majority-failover-serves', 'split-brain', 'stale-read', 'no-quorum-unavailable'],
  explanation:
    'A strict majority of four replicas is three, and each side only sees two. Neither side can hold or elect a leader, so writes fail everywhere until the link heals.',
}

export const STRICT_QUORUM_BLOCKS_STALE: FailureScenario = {
  id: 'strict-quorum-blocks-stale',
  title: 'Leaderless strict quorum with R + W = N + 1',
  product: 'Inkwell Sessions',
  summary:
    'A 3-node leaderless store uses W = 2 and R = 2 (R + W = 4 > N). After a 2-vs-1 partition, clients read from both sides after a write.',
  seed: 605,
  briefing: [
    {
      speaker: 'alex',
      text: 'Sessions bumped read quorum from R = 1 to R = 2 so R + W = 4 exceeds N = 3. Zone-c just partitioned off during a plan upgrade.',
    },
  ],
  mode: {
    kind: 'leaderless',
    replicaCount: 3,
    writeQuorum: 2,
    readQuorum: 2,
  },
  replicas: [
    { id: 'kv-a', zone: 'zone-a', initialRole: 'peer' },
    { id: 'kv-b', zone: 'zone-b', initialRole: 'peer' },
    { id: 'kv-c', zone: 'zone-c', initialRole: 'peer' },
  ],
  initialData: {
    'session:tier': 'free',
  },
  steps: [
    {
      kind: 'fault',
      fault: { type: 'partition', groups: [['kv-a', 'kv-b'], ['kv-c']] },
      label: 'Partition network: [kv-a, kv-b] cut off from [kv-c]',
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-tier-pro',
        key: 'session:tier',
        value: 'pro',
        targetReplicaId: 'kv-a',
        label: 'Client in zone-a writes session:tier = "pro" (needs W = 2)',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'read',
        id: 'r-tier-zone-c',
        key: 'session:tier',
        targetReplicaId: 'kv-c',
        label: 'Client in zone-c reads session:tier from kv-c (needs R = 2)',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'read',
        id: 'r-tier-zone-b',
        key: 'session:tier',
        targetReplicaId: 'kv-b',
        label: 'Client in zone-b reads session:tier via kv-b (needs R = 2)',
      },
    },
  ],
  choices: [
    'stale-read',
    'no-quorum-unavailable',
    'quorum-blocks-stale-read',
    'all-operations-fresh',
  ],
  explanation:
    'Because R + W > N, any successful read must overlap with the write quorum. Isolated kv-c cannot assemble R = 2 replicas, so it refuses the read rather than serving stale data while [kv-a, kv-b] serves "pro".',
}

export const UNQUORUMED_SPLIT_BRAIN: FailureScenario = {
  id: 'unquorumed-split-brain',
  title: 'Unfenced failover creates split brain',
  product: 'Inkwell Scheduler',
  summary:
    'A 3-node single-leader cluster promotes a follower automatically when heartbeats time out, without checking quorum or fencing the old leader.',
  seed: 606,
  briefing: [
    {
      speaker: 'morgan',
      text: 'Scheduler uses a custom failover script that promotes a follower whenever it cannot ping db-a, without fencing db-a first. Zone-a just split off and later healed.',
    },
  ],
  mode: {
    kind: 'single-leader',
    sync: 'asynchronous',
    failover: 'unquorumed',
  },
  replicas: [
    { id: 'db-a', zone: 'zone-a', initialRole: 'leader' },
    { id: 'db-b', zone: 'zone-b', initialRole: 'follower' },
    { id: 'db-c', zone: 'zone-c', initialRole: 'follower' },
  ],
  initialData: {
    'lock:owner': 'none',
  },
  steps: [
    {
      kind: 'fault',
      fault: { type: 'partition', groups: [['db-a'], ['db-b', 'db-c']] },
      label: 'Partition network: [db-a] cut off from [db-b, db-c]',
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-worker-1',
        key: 'lock:owner',
        value: 'worker-1',
        targetReplicaId: 'db-a',
        label: 'Client in zone-a writes lock:owner = "worker-1" to unfenced db-a',
      },
    },
    {
      kind: 'operation',
      operation: {
        type: 'write',
        id: 'w-worker-2',
        key: 'lock:owner',
        value: 'worker-2',
        targetReplicaId: 'db-b',
        label: 'Client in zone-b writes lock:owner = "worker-2" to promoted leader on [db-b, db-c]',
      },
    },
    {
      kind: 'fault',
      fault: { type: 'heal' },
      label: 'Heal network partition between all zones',
    },
  ],
  choices: [
    'majority-failover-serves',
    'no-quorum-unavailable',
    'failover-write-lost',
    'split-brain',
  ],
  explanation:
    'Without quorum checks or fencing, db-a kept accepting writes while [db-b, db-c] promoted a second leader. Both sides acknowledged conflicting writes, and reconciling after the heal overwrote one of them.',
}

export const FAILURE_MODEL_SET: FailureScenarioSet = {
  id: 'distributed-failure-models',
  title: 'Distributed-systems failure models',
  summary:
    'Inspect each replicated store topology and network fault, predict the outcome before running the simulation, and compare your prediction with what the model produces.',
  requiredCorrect: 5,
  scenarios: [
    MAJORITY_KEEPS_SERVING,
    ASYNC_FAILOVER_DATA_LOSS,
    LEADERLESS_STALE_READ,
    EVEN_SPLIT_NO_QUORUM,
    STRICT_QUORUM_BLOCKS_STALE,
    UNQUORUMED_SPLIT_BRAIN,
  ],
}
