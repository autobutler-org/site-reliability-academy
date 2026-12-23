### The one thing

Stateful services do not heal like stateless ones: during a partition or failover you cannot avoid trading off availability, freshness, and durability, and the trade-off is governed by quorum math and real failure domains rather than what the architecture diagram hoped for.

### Hook

On October 21, 2018, a routine optical-equipment replacement cut network connectivity between GitHub's US East Coast data center and its US East Coast hub for just 43 seconds. Automated failover promoted asynchronous MySQL replicas in US West while primaries on the East Coast still held acknowledged writes that had never crossed the link. Reconciling those diverged databases without silently discarding customer data turned a 43-second partition into 24 hours and 11 minutes of degraded service. How can less than a minute of packet loss take a whole day to recover from when stateless web servers bounce back in seconds?
[GitHub's October 21 post-incident analysis](https://github.blog/news-insights/company-news/oct21-post-incident-analysis/)

### Beats

1. **Stateless restarts in seconds; stateful forces a choice.** You can kill a stateless web pod and spin up a replacement without caring what happened ten milliseconds earlier. A replicated database carries history that customers were already promised is saved. When a link cuts a cluster in two, a replica cannot tell whether its peers are dead or merely unreachable, so the system has to choose between refusing traffic on one side or risking diverged, corrupted state.
   ([Site Reliability Engineering, ch. 26](https://sre.google/sre-book/data-integrity/).)
   _Diagram:_ a stateless pod pool replacing a dead copy in seconds beside a three-node database split across a broken network link with a question mark over both halves.
2. **Synchronous versus asynchronous replication trades latency now for data later.** Waiting for a follower to confirm every write before acknowledging the client adds cross-zone latency, yet guarantees that a surviving quorum still holds every confirmed write after a leader crash. Acknowledging on the leader first keeps writes fast, yet any write still in flight when the leader dies disappears on failover: the customer sees a payment or status change quietly roll back to its previous value.
   _Diagram:_ two timelines side by side for the same payment write — synchronous waits for follower ack before replying "paid", while asynchronous replies "paid" early and loses the write when the leader crashes.
3. **Why a majority is needed — not just "enough" replicas.** Any two strict majorities of the same replica set must share at least one node, which is why quorum failover guarantees at most one side can elect a leader and why an even 2-vs-2 split refuses writes rather than risking split brain. The same intersection rule governs leaderless stores: reads only overlap writes when `R + W > N`, and conflicting writes are only blocked when `2W > N`. "Just adding a fourth replica" without updating those numbers changes the arithmetic and can silently break both guarantees.
   ([Site Reliability Engineering, ch. 23](https://sre.google/sre-book/managing-critical-state/).)
   _Diagram:_ overlapping circles for 2-of-3 majorities and `R + W > N` contrasted with disjoint 2-vs-2 halves when `N` rises from 3 to 4 while `W` and `R` stay at 2.
4. **Failure domains live in production, not on the whiteboard.** Quorum arithmetic assumes replicas fail independently. Three replicas across three availability zones survive losing a zone; three replicas where missing anti-affinity landed two of them on the same node pool, rack, or power feed lose quorum in a single outage. Before you trust a redundancy claim in a design review or at 2 a.m., verify where the copies actually run.
   _Diagram:_ a clean whiteboard diagram with three replicas in three zones next to an actual cluster placement map showing two of the three replicas stacked on one node pool.

### Handoff

You are about to walk through six on-call incidents across Inkwell's replicated stores — a lost zone, an async failover, a stale read quorum, an even split, a fourth replica added for headroom, and a shared node pool. Inspect each topology, predict what happens before the fault fires, and check your intuition against the simulation.
