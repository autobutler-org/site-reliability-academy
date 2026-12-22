# Distributed-systems failure models: design note

An item of epic #3 ("Browser simulation toolkit"): "Distributed-systems failure models: partition
or kill replicas and predict the outcome." Practitioner Phase 6 week 24 (distributed systems for the
working SRE: replication, consistency, consensus, failure domains, why stateful things are hard)
will assemble its lessons on top of this engine module (`packages/engine/replicas/`) and player
component (`src/features/replicas/`).

The exercise builds operational intuition for what a replicated data store does when nodes die or
network links split. Rather than walking through consensus wire protocols, learners inspect a
topology and a fault, predict what happens to client reads, writes, and leadership, and compare
their prediction against the model's deterministic execution trace.

## The model

`packages/engine/replicas/model.ts` simulates a small key-value store replicated across availability
zones. Every state transition is pure and deterministic: any tie-breaking order (choosing among
equally up-to-date leader candidates, or selecting which `W` or `R` reachable replicas serve a
leaderless operation) is driven by the engine's keyed PRNG (`hash01` from
`packages/engine/telemetry/rng.ts`) using an explicit seed passed into the simulation.

### Replication modes

Each scenario configures one of two replication modes:

1. **Single-leader (`kind: 'single-leader'`)**
   - **Synchronous vs. asynchronous replication (`sync`):**
     - `synchronous`: the leader replicates a write to every alive replica in its reachable group
       before acknowledging the client. When combined with quorum failover, any surviving majority
       is guaranteed to contain a replica with every acknowledged write.
     - `asynchronous`: the leader commits locally, acknowledges the client immediately, and enqueues
       pending replication messages for its followers. Pending messages are delivered only when
       replication flushes (`flushReplication`); a crash or partition drops undelivered messages,
       making acknowledged-write loss on failover visible.
   - **Quorum vs. unfenced failover (`failover`):**
     - `quorum`: a leader or election requires a strict majority of all configured replicas
       (`floor(N / 2) + 1`). A leader isolated in a minority steps down and refuses writes; a
       partition without a majority cannot elect a new leader.
     - `unquorumed`: models naive failover scripts that promote a follower whenever heartbeats to
       the primary fail, without checking quorum or fencing the old leader. Both partitions end up
       with active leaders and can accept conflicting writes (split brain).

2. **Leaderless (`kind: 'leaderless'`)**
   - Configured by replica count `N`, write quorum `W`, and read quorum `R`.
   - A write succeeds when at least `W` alive replicas are reachable in the client's partition,
     updating `W` selected replicas with the next monotonic version number.
   - A read succeeds when at least `R` alive replicas are reachable, queries `R` selected replicas,
     and returns the entry with the highest version number among them.
   - When `R + W > N`, every read quorum intersects every write quorum by at least one replica, so
     any successful read sees the latest acknowledged write. When `R + W <= N`, read and write
     quorums can be disjoint, allowing stale reads (and when `2W <= N`, conflicting writes on both
     sides of a partition).

### Faults and computed outcomes

Three faults mutate cluster connectivity and liveness through `applyFault(state, fault, seed)`:

- **`kill`**: marks one replica down, drops in-flight async messages to or from it, and runs
  single-leader failover reconciliation.
- **`partition`**: splits the cluster into explicit disjoint communication groups, drops async
  messages crossing the cut, steps down isolated quorum leaders, and elects new leaders where policy
  allows.
- **`heal`**: restores full connectivity and brings killed replicas back online. In single-leader
  mode, healing resolves conflicting leaders by highest epoch (seeded tie-break), records any
  discarded conflicting writes, and syncs followers to the surviving leader; if no leader existed
  (for example after an even split), healing triggers an election. In leaderless mode, healing
  restores connectivity without instantaneous anti-entropy so previously missed writes remain stale
  until repaired or overwritten.

After running the step sequence, `summarizeOutcome` computes:

- counts of accepted and refused writes;
- counts of fresh, stale, and refused reads (a read is stale when its returned version is behind the
  highest acknowledged write version for that key);
- whether a new leader was elected, and which replica won;
- whether an acknowledged write was lost on failover or split-brain reconciliation;
- whether two disjoint partitions both accepted writes (`splitBrain`);
- a single `classification` (`OutcomeClass`) derived strictly from those measured fields rather than
  hardcoded per scenario.

## Deliberate simplifications

This module teaches SRE reasoning about quorums, replication lag, and failure domains. It is not a
distributed consensus implementation. Real systems differ in important ways that this model leaves
out on purpose:

- **No Raft, Paxos, or viewstamped replication protocol.** Leader election does not simulate
  RequestVote RPCs, split votes, election timeouts, log-index/term matching, or committed-index
  advancement. A connected majority elects its highest-version candidate in one atomic step.
- **No partial or asymmetric partitions.** Partitions are clean equivalence classes (transitive and
  symmetric). Real networks suffer asymmetric packet loss, flapping links, and one-way black holes
  where A reaches B, B reaches C, and A cannot reach C.
- **No clock skew, leases, or GC pauses.** A real leader with a time-based lease can keep serving
  after a long stop-the-world pause or clock drift even in a quorum system unless guarded by
  fencing tokens downstream. Here, stepping down happens cleanly at the partition boundary.
- **No crash-only vs. slow failures (gray failures).** Replicas are either cleanly `Up` or cleanly
  `Down`. Real failures are often slow disks, brownouts, or tail-latency spikes that look alive to
  some probes and dead to others.
- **No read repair, hinted handoff, Merkle trees, or vector clocks.** Leaderless writes update
  exactly `W` replicas synchronously and track a single monotonic logical version per key rather
  than concurrent sibling versions or CRDT merges.
- **No Byzantine faults.** Every replica obeys the protocol honestly; malicious or corrupted nodes
  are out of scope.
- **No follower reads in single-leader mode.** Single-leader client reads route to the partition's
  leader so the scenarios isolate failover loss, availability, and split brain cleanly. Real
  deployments frequently serve read-only traffic from lagging async followers, which introduces
  read-your-own-writes and monotonic-read anomalies even without a failover.

## The scenarios

Six scenarios live as pure data in `packages/engine/replicas/scenarios/failureModels.ts` under
`FAILURE_MODEL_SET`:

| Scenario id                  | Product           | Mode and topology                        | Fault and operations                                         | Pinned outcome class       |
| ---------------------------- | ----------------- | ---------------------------------------- | ------------------------------------------------------------ | -------------------------- |
| `majority-keeps-serving`     | Inkwell Ledger    | Single-leader, sync, quorum (`N=3`)      | Partition `[db-a]` vs `[db-b, db-c]`; writes on both, read   | `majority-failover-serves` |
| `async-failover-data-loss`   | Inkwell Checkout  | Single-leader, async, quorum (`N=3`)     | Async write to `db-a`, kill `db-a`, read from surviving      | `failover-write-lost`      |
| `leaderless-stale-read`      | Inkwell Flags     | Leaderless `N=3, W=2, R=1` (`R+W = N`)   | Partition `[kv-a, kv-b]` vs `[kv-c]`; write then read `kv-c` | `stale-read`               |
| `even-split-no-quorum`       | Inkwell Inventory | Single-leader, sync, quorum (`N=4`, 2+2) | Partition 2 vs 2 across zones; writes on both sides          | `no-quorum-unavailable`    |
| `strict-quorum-blocks-stale` | Inkwell Sessions  | Leaderless `N=3, W=2, R=2` (`R+W = N+1`) | Partition `[kv-a, kv-b]` vs `[kv-c]`; write, read both sides | `quorum-blocks-stale-read` |
| `unquorumed-split-brain`     | Inkwell Scheduler | Single-leader, async, unfenced (`N=3`)   | Partition `[db-a]` vs `[db-b, db-c]`; writes on both, heal   | `split-brain`              |

Each scenario provides four plausible outcome choices (with varied positions so learners cannot
pattern-match the first option) and a two-sentence explanation revealed only after the learner
commits to a prediction.

## The goal state and player

`FailureModelPlayer` (`src/features/replicas/FailureModelPlayer.tsx`) runs on the pure session
reducer `reduceSession` (`packages/engine/replicas/session.ts`).

- **Predict before playing.** On each scenario, the learner sees the initial topology, zone layout,
  replication mode, and planned fault/operation sequence. They select an outcome from radio choices
  (nothing is typed) and submit to run the engine, compare their prediction with the computed
  outcome, inspect the outcome metrics table and step-by-step execution trace, and view the
  post-simulation replica state.
- **Engine-decided goal state.** `FAILURE_MODEL_SET` sets `requiredCorrect: 5` out of 6 scenarios.
  `isSessionGoalMet(set, state)` returns `true` once the learner has predicted at least five
  scenarios correctly (allowing one wrong prediction without blocking progress, while also offering
  per-scenario retries). When the goal transitions to met, the player notifies its host through
  `onGoalMet`.
- **WCAG 2.2 AA:** built with `src/ui` base components and CSS module tokens from `src/index.css`.
  Every control is keyboard operable, state is always paired with explicit text badges (`Up`/`Down`,
  `Leader`/`Follower`/`Peer`, `Group 1`/`Group 2`, `Prediction matched`/`Prediction missed`,
  `(correct)`/`(missed)`), and the visual zone grid is paired with a full plain-text topology
  summary bound via `aria-describedby`.

## What was left out

- **Lesson wiring:** registering Phase 6 week 24 lessons or adding routes under `src/course/` or
  `src/academy/` is separate work.
- **Free-form topology builder:** learners predict outcomes on curated Inkwell failure scenarios;
  arbitrary custom cluster editing is not included in the player UI (though `createCluster`,
  `applyFault`, and `applyOperation` expose the general simulation API in `@sra/engine/replicas`).
