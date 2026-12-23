### The one thing

A system design is not ready for production until you put real numbers on its peak traffic, replicated storage, network bandwidth, and lost-failure-domain headroom, name what breaks first, and state what fixing it costs.

### Hook

When Niantic launched Pokémon GO in July 2016, the engineering team sized for 1× expected player traffic and load-tested up to a worst-case estimate of 5×. Within 15 minutes of opening in Australia and New Zealand, real demand blew past those numbers and quickly surged to 50× the original target — ten times their worst-case plan — forcing emergency cluster expansions and a live swap to global HTTP/S load balancers alongside Google Customer Reliability Engineering. Why do systems that look solid on a whiteboard collapse the afternoon real traffic arrives?
[Bringing Pokémon GO to life on Google Cloud](https://cloud.google.com/blog/products/containers-kubernetes/bringing-pokemon-go-to-life-on-google-cloud)

### Beats

1. **Whiteboard boxes hide physical limits.** Abstract architecture diagrams — a box labeled "API", an arrow to "Database", a cloud labeled "Storage" — never fail on paper because they omit bytes, seconds, and failure domains. Non-Abstract Large System Design (NALSD) refuses hand-waving: every requirement and SLO is written as a number first, because availability targets, tail latency, and retention windows decide what hardware must exist.
   ([The Site Reliability Workbook, ch. 12](https://sre.google/workbook/non-abstract-design/).)
   _Diagram:_ an abstract three-box diagram ("Web → App → DB") crossed out beside a concrete diagram annotated with peak req/s, Gbps, PB/year, and 3 availability zones.
2. **Start with one machine so arithmetic justifies every extra box.** Before introducing caches, object stores, or multi-region routing, sketch the simplest design that works on a single host. Putting your target workload next to one machine's real ceilings (disk size, 1 Gbps NIC, CPU throughput, and single failure domain) proves immediately which resource breaks first and stops you from adding distributed complexity you cannot justify.
   _Diagram:_ a single host box with explicit ceilings (10 TB disk, 1 Gbps NIC, 1,000 req/s) beside red overflow arrows showing petabyte annual uploads and multi-Gbps egress bursting out of it.
3. **Scale one resource at a time, and watch the classic arithmetic traps.** Back-of-the-envelope sums only need order-of-magnitude accuracy (dividing by 100,000 seconds per day instead of 86,400 is fine), yet four mistakes ruin real design reviews: sizing for the 24-hour average instead of peak hours, mixing up bytes per second and bits per second (off by 8×), confusing read traffic with write growth or forgetting replication and retention, and sizing machines to raw peak `N` with zero headroom for losing a failure domain.
   _Diagram:_ a four-row sizing ledger (Peak RPS, Annual Replicated Storage, Peak Egress Bandwidth, 3-Zone Fleet Headroom) with callout warnings on Peak vs. Average, ×8 bits/byte, Uploads vs. Views, and 3 × ceil(N ÷ 2).
4. **Name what breaks next, and price the fix.** Even after every component is sized, something will hit a wall first as load doubles again. Putting a CDN in front of an image server can cut origin egress and fleet size by an order of magnitude, yet it adds CDN spend, cache-invalidation behavior, and the risk of a cold-cache stampede back to origin. Good design reviews state both what a fix buys and what it costs.
   _Diagram:_ a balance scale with "What the fix buys (10× lower origin egress)" on one pan and "What it costs (CDN spend, invalidation, cold-cache miss storm)" on the other.

### Handoff

Now design and size Inkwell Media's distributed image server in the NALSD order: lock down numeric requirements and SLOs, examine a one-machine baseline, check each resource sum against the capacity calculator, and identify what breaks first and what it costs to fix.
