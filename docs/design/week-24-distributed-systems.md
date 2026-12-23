# Week 24: Distributed systems for the working SRE: design note

Week 24 of the Practitioner track (`docs/curriculum.md` section 4, Phase 6, part of epic #13):
**"Distributed systems for the working SRE: replication, consistency, consensus, failure domains,
why stateful things are hard."** Its tier is **Browser**. The activity is: _"Interactive failure
models: partition a cluster and predict what happens."_ The curriculum has **no artifact** for week
24, so the lesson has no `keep`.

This document covers wiring the existing failure-models toolkit (`packages/engine/replicas/`,
`src/features/replicas/`, `docs/design/failure-models.md`) into the academy as a lesson player,
assembling week 24's on-call scenario progression, and stating plainly what the simulation model
leaves out compared to real production distributed systems.

## Licensing

[_Site Reliability Engineering_, chapter 23 ("Managing Critical State: Distributed Consensus for
Reliability")](https://sre.google/sre-book/managing-critical-state/) and [_Site Reliability
Engineering_, chapter 26 ("Data Integrity: What You Read Is What You
Wrote")](https://sre.google/sre-book/data-integrity/) are **linked only**, under their CC BY-NC-ND
terms (`docs/authoring.md`). GitHub's [October 21 post-incident
analysis](https://github.blog/news-insights/company-news/oct21-post-incident-analysis/) and Martin
Kleppmann's [_Designing Data-Intensive Applications_](https://dataintensive.net/) are linked only
as well. All lesson prose, video brief beats, tool notes, and scenario definitions are original.

## The week 24 scenario progression (`on-call-failure-models`)

`ON_CALL_FAILURE_MODELS` (`packages/engine/replicas/scenarios/week24.ts`, `id:
'on-call-failure-models'`, `requiredCorrect: 5` of 6) orders six scenarios as an on-call
progression rather than a theory syllabus. Each scenario starts from something an SRE is paged for
and reuses four existing scenarios from `FAILURE_MODEL_SET` without altering them, adding two new
scenarios as pure data:

| #   | Scenario id                 | Source | Product           | Setup and fault                                                        | Pinned outcome             |
| --- | --------------------------- | ------ | ----------------- | ---------------------------------------------------------------------- | -------------------------- |
| 1   | `majority-keeps-serving`    | Reused | Inkwell Ledger    | Single-leader, sync, quorum (`N=3`); zone-a split from zone-b/c        | `majority-failover-serves` |
| 2   | `async-failover-data-loss`  | Reused | Inkwell Checkout  | Single-leader, async, quorum (`N=3`); write `"paid"`, kill leader      | `failover-write-lost`      |
| 3   | `leaderless-stale-read`     | Reused | Inkwell Flags     | Leaderless `N=3, W=2, R=1` (`R+W = N`); partition zone-c, write, read  | `stale-read`               |
| 4   | `even-split-no-quorum`      | Reused | Inkwell Inventory | Single-leader, sync, quorum (`N=4`, 2+2); 2-vs-2 split between zones   | `no-quorum-unavailable`    |
| 5   | `add-replica-breaks-quorum` | New    | Inkwell Sessions  | Leaderless `N=4, W=2, R=2` (added 4th node); 2-vs-2 split, read/writes | `split-brain`              |
| 6   | `shared-node-pool-outage`   | New    | Inkwell Billing   | Single-leader, sync, quorum (`N=3`); 2 replicas on `pool-1`, pool dies | `no-quorum-unavailable`    |

Why this order:

1. **A zone lost and what keeps serving** establishes the happy path of quorum failover (2 of 3
   elects a new leader and serves synchronously while the isolated leader steps down).
2. **A failover that drops an acknowledged write** shows the cost of shaving write latency with
   async replication: a customer who saw `"paid"` refreshes and sees `"pending"`.
3. **A quorum setting that returns stale reads** introduces `R + W <= N` in a leaderless store.
4. **An even split where nothing can be decided** proves why a strict majority (`floor(N/2) + 1`)
   is required — 2 of 4 is not a majority, so both halves refuse writes instead of risking split
   brain.
5. **Why "just add a replica" changes the arithmetic** takes a previously safe `N=3, W=2, R=2`
   leaderless cluster and adds `kv-d` without raising `W` or `R`. Both `R + W > N` and `2W > N`
   silently flip to `<= N`, producing a stale read and conflicting writes on both halves of a
   2-vs-2 partition (`split-brain`).
6. **Failure domains that are not what the diagram says** exposes correlated failure: missing pod
   anti-affinity placed `db-a` and `db-b` on `pool-1 (zone-a)`. One node-pool kernel panic kills
   two of three replicas simultaneously, leaving `db-c` unable to reach quorum.

## Minimal engine extension (`packages/engine/replicas/`)

All six golden scenarios in `FAILURE_MODEL_SET` and their golden tests stay untouched. Three small
changes support week 24:

1. **Correlated domain-outage fault (`{ type: 'outage', zone }`).** Killing two replicas in one
   node pool with two sequential `kill` steps would be wrong: if the leader died first, the
   surviving follower and remote replica would momentarily hold a 2-of-3 majority and record a
   spurious election before the second replica died. Adding `{ type: 'outage', zone }` marks every
   replica in `zone` down atomically, drops pending async replications touching any of them, and
   reconciles elections once. Both `kill` and `outage` share a pure `killReplicas` helper in
   `packages/engine/replicas/model.ts`.
2. **Generalized `no-quorum-unavailable` label.** `OUTCOME_LABELS['no-quorum-unavailable']` now
   reads `"No quorum remains: no new leader is elected and writes are refused"`, which describes
   both an even 2-vs-2 partition and a correlated node-pool outage accurately.
3. **Multi-set scenario lookup.** `FAILURE_SCENARIO_SETS` exports `[FAILURE_MODEL_SET,
ON_CALL_FAILURE_MODELS]`, and `findFailureScenario` searches across all registered sets.

## Wiring into the academy

- **`SimulationTool`** (`src/course/types.ts`) adds `'replicas'`, with exhaustive `switch` checks
  (`satisfies never`) in `src/course/validate.ts`, `src/academy/LessonPage.tsx`, and
  `src/course/course.test.ts`.
- **`LessonPage.tsx`** renders `FailureModelPlayer` from `src/features/replicas` with
  `newSeed={randomSeed}` when `tool === 'replicas'`.
- **`src/course/lessons/phase6.ts`** defines `DISTRIBUTED_SYSTEMS_FAILURE_MODELS`
  (`id: 'distributed-systems-failure-models'`), attached to `week-24` in
  `src/course/practitioner.ts`:
  - **Brief** (`src/course/lessons/briefs/distributed-systems-failure-models.md`): opens with
    GitHub's October 21, 2018 outage (a 43-second East Coast partition triggering async MySQL
    failover to West Coast and 24 hours 11 minutes of recovery) and delivers four conceptual beats
    with no tool walkthrough.
  - **Notes** (`src/course/lessons/notes/distributed-systems-failure-models.md`): explains how to
    read the player's badges, topology cards, planned steps, metrics table, and trace.
  - **Check**: five items, each traced via `from` to `on-call-failure-models/<scenario-id>`,
    including why a strict majority is required rather than just "enough" healthy nodes and why
    adding a fourth replica changes quorum arithmetic.
  - **Reading**: SRE book ch. 23, SRE book ch. 26, GitHub's Oct 21 post-incident analysis, and
    _Designing Data-Intensive Applications_ (ch. 5, 8, and 9).
  - **No `keep`**, matching the curriculum table.

## What the model leaves out that real systems do

The failure-models engine is intentionally small so learners can see quorum intersection,
replication lag, and failure domains without drowning in protocol mechanics. Real production
distributed systems behave in ways this model does not simulate — and SREs get paged for every
one of them:

- **Consensus protocol mechanics.** Real Raft, Paxos, and Zab clusters elect leaders over
  unreliable networks using randomized election timeouts, `RequestVote` / `Prepare` rounds, split
  votes, log-index/term checks, and committed-index advancement. Reconfiguring membership (going
  from 3 to 4 or 5 nodes) requires joint consensus or single-server membership changes to avoid
  two disjoint majorities during the transition. Here, an election happens atomically in one step.
- **Asymmetric, partial, and flapping partitions.** Real networks rarely split cleanly into neat
  equivalence classes. Packet loss is often one-way (A reaches B, B reaches C, A cannot reach C)
  or intermittent (flapping every few seconds), which can trigger repeated election storms,
  thrashing failover cycles, and cascading client retries long before a link stays cleanly down.
- **Gray failures and slow replicas.** Here every replica is crisply `Up` or `Down`. In
  production, a node with a failing disk, memory pressure, kernel lockup, or degraded NIC may keep
  answering shallow health checks while timing out real writes or stalling synchronous replication
  for the whole cluster.
- **Clock skew, leases, GC pauses, and fencing tokens.** A quorum leader that relies on a
  time-based lease can freeze in a stop-the-world GC pause or suffer NTP clock jump, miss its
  lease expiry, and wake up still believing it is leader while a new leader has already been
  elected. Preventing that zombie leader from corrupting downstream storage requires monotonic
  fencing tokens checked by the storage layer — not just a polite step-down at a partition cut.
- **Lagging follower reads and session consistency anomalies.** In single-leader mode, this model
  routes all reads to the active leader. Real services commonly offload read traffic to
  asynchronous followers, exposing read-your-own-writes violations (a user saves a profile and
  immediately sees the old one), non-monotonic reads (time jumping backward across refreshes), and
  broken causal ordering even when no node has failed at all.
- **Concurrent writes, anti-entropy, read repair, and sloppy quorums.** The leaderless model uses
  one monotonic scalar version per key and writes to exactly `W` reachable peers. Real
  Dynamo-style stores handle concurrent sibling writes with vector clocks or last-write-wins
  timestamps (which silently drop writes under clock skew), use hinted handoff and sloppy quorums
  to accept writes during outages, and repair divergence lazily through read repair and
  Merkle-tree anti-entropy after a partition heals.
- **Replication is not a backup, and bad writes replicate too.** Synchronous quorum replication
  faithfully copies an accidental `DELETE`, a broken migration, or silent application corruption
  to every replica in milliseconds. Protecting data integrity also requires point-in-time
  backups, checksums, and tested restores (SRE book ch. 26).
- **The operational cost of recovery.** Healing a partition in this simulation syncs followers
  instantly. In reality, bringing a diverged or lagging database back after a partition means
  halting writes or throttling traffic, inspecting binary logs or WAL segments, deciding what to
  do with un-replicated transactions, streaming terabytes from backup, and waiting hours for catch-up
  replication — the exact reason a 43-second partition took GitHub more than 24 hours to unwind.
- **Byzantine and hardware-corruption faults.** Every replica in this model follows the protocol
  honestly and never corrupts stored bytes in flight or on disk.

## Tests

- `packages/engine/replicas/replicas.test.ts`: leaves all existing `FAILURE_MODEL_SET` golden
  assertions intact and adds pinned seed tests for `ADD_REPLICA_BREAKS_QUORUM` (seed `615`),
  `SHARED_NODE_POOL_OUTAGE` (seed `616`), the six-scenario `ON_CALL_FAILURE_MODELS` progression,
  and `outage` fault edge cases.
- `src/course/course.test.ts`: validates `'replicas'` registry lookup, `from` tracing against
  `ON_CALL_FAILURE_MODELS`, week 24 placement, brief template structure, reading links, and
  absence of `keep`.
- `src/academy/App.test.tsx`: updates the Practitioner map and progress counts, confirms week 24
  no longer shows "Coming soon", and tests rendering week 24's failure-models player on the lesson
  page.
- `e2e/phase6.spec.ts`: starts a Phase 6 Playwright playthrough from the Practitioner course map
  through week 24, making one wrong prediction and five right ones to reach `Goal met`, completing
  the checklist, checking axe violations and phone-width layout, and verifying reload persistence.

## Out of scope

- Weeks 25 and 26 (they will extend `src/course/lessons/phase6.ts` and `e2e/phase6.spec.ts`).
- Implementing Raft, Paxos, or another consensus protocol.
- Changing any existing lesson ID, check-item ID, or saved-progress shape.
