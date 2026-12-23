### How the failure-models tool works

The exercise below walks through six Inkwell incidents in order. Each scenario gives you a replicated data store, a briefing from an Inkwell engineer, the initial placement across zones or node pools, and the exact sequence of faults and client operations that are about to run.

Before you pick a prediction, check three things on the scenario card:

1. **The replication mode badge** in the top-right corner:
   - **Single-leader** shows whether writes are **Synchronous** or **Asynchronous**, whether failover is **Quorum** or **Unfenced**, and the strict majority required (`floor(N / 2) + 1`).
   - **Leaderless** shows `N` (replicas), `W` (write quorum), `R` (read quorum), and whether `R + W > N` holds.
2. **Initial topology** shows where each replica actually runs, its role (`Leader`, `Follower`, or `Peer`), its state (`Up` or `Down`), and its starting key-value version (`v1`). Look closely at how many replicas share a zone or node pool — do not assume they are spread evenly.
3. **Planned fault and operations** lists every step in order: network partitions (`Fault (partition)`), single-node kills (`Fault (kill)`), whole node-pool outages (`Fault (outage)`), and the client writes and reads that follow.

Pick the outcome you expect and click **Run simulation and compare**. After the run, compare your prediction with:

- **The outcome metrics table** (accepted vs. refused writes, fresh vs. stale vs. refused reads, new leader elections, lost acknowledged writes, and split brain).
- **The execution trace**, which records why each step succeeded, failed, or returned stale data.
- **Post-simulation topology**, which shows surviving leaders, partition groups, downed replicas, and final stored versions.

Predicting at least **5 of 6** scenarios correctly meets the goal. If you miss one, read the explanation and execution trace, then click **Try this scenario again** or move on to the next scenario. **New tie-break seed** re-seeds deterministic tie-breaks (such as which up-to-date follower wins an election) without changing the underlying failure mode.

### What the model leaves out

This tool models clean, symmetric partitions, atomic quorum elections, and crisp up/down crashes so you can practice quorum and failure-domain reasoning. Real production systems also suffer asymmetric and flapping networks, clock skew and GC pauses on leader leases, gray failures (slow disks that still pass health checks), lagging follower reads, and background anti-entropy repair. Keep those gaps in mind when you bring this reasoning into a real design review or incident.
