# Rubric: Design document

|           |                                                                                                                                                             |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact  | A short non-abstract system design document with back-of-the-envelope capacity sums, failure domains, bottleneck analysis, and stated cost                  |
| Week      | 25, Practitioner                                                                                                                                            |
| Of        | Inkwell Media: Distributed Image Server (from the week 25 workshop)                                                                                         |
| Lesson    | `non-abstract-system-design`, which ends with it as the Keep: the learner scores their design document against these checks on the page                     |
| Source    | [`docs/design/week-25-system-design.md`](../design/week-25-system-design.md) and [`docs/design/capacity-calculators.md`](../design/capacity-calculators.md) |
| Good when | Another SRE reading the document before launch can check every capacity sum, trace what happens when a zone dies, and weigh the real cost of the design     |

Inkwell Media and Inkwell Events are made up. The NALSD method comes from [_The Site Reliability
Workbook_, chapter 12 ("Introducing Non-Abstract Large System
Design")](https://sre.google/workbook/non-abstract-design/) (link-only, CC BY-NC-ND), and the
week 25 workshop adapts Google's [SRE Classroom: Distributed Image
Server](https://sre.google/classroom/imageserver/) (CC BY 4.0, credited to Google). This rubric,
its form, and its examples are original.

## The form

```text
Design document: <service name>
  Requirements & SLOs:     <user actions, availability & latency SLOs, durability/retention, traffic assumptions>
  Single-machine baseline: <components on 1 host, concrete ceilings, and what breaks first>
  Sized architecture:
    - Peak request rate:   <sum shown -> result>
    - Replicated storage:  <sum shown -> result>
    - Peak bandwidth:      <sum shown -> result>
    - Serving fleet:       <sum shown -> result across named failure domains>
  Failure domains:         <zones/domains named, how losing 1 domain is survived for both stateless & storage tiers>
  First bottleneck & fix:  <what breaks first as load grows, and the concrete change to handle it>
  Cost & trade-offs:       <what redundancy and fixes cost in hardware multipliers, spend, operations, or new failure modes>
```

## Criteria

| ID                           | Check                                                                                                                                 | Yes when                                                                                                                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requirements-as-numbers`    | Are the functional requirements, SLOs, and workload assumptions stated as concrete numbers?                                           | It states what users do, gives numeric availability, latency, and retention/durability targets (not "fast" or "100%"), and lists explicit traffic, payload, and peak-ratio givens.                         |
| `single-machine-baseline`    | Does the document start from a single-machine design and show which limits break first?                                               | It sketches the complete path on one machine with concrete ceilings (disk, NIC, throughput, single host) and uses arithmetic to show why one box cannot carry the target load.                             |
| `components-sized-with-sums` | Is every major component sized with the back-of-the-envelope arithmetic shown?                                                        | Request rate, storage, network bandwidth, and machine counts each show the formula and numbers used — not bare assertions like "a few servers" or "plenty of disk".                                        |
| `peak-and-units-right`       | Are serving rate and bandwidth sized for peak (with bits versus bytes explicit) and storage sized for full retention and replication? | RPS and bandwidth multiply by the peak-to-average ratio, bandwidth converts bytes to bits (`× 8`) when using bps, and storage multiplies daily writes by the full retention window and replication factor. |
| `failure-domains-named`      | Are the failure domains named, with fleet and storage headroom to survive losing one at peak?                                         | It names the failure domains (such as three availability zones), spreads storage replicas across them, and sizes the serving fleet so surviving domains carry 100% of peak traffic.                        |
| `bottleneck-identified`      | Does the document name what breaks first as load grows and the concrete change that addresses it?                                     | It points to the first physical or economic wall backed by the sums (such as origin egress or petabyte storage growth) and names a concrete architectural change (such as a CDN or sharding).              |
| `cost-and-tradeoffs-stated`  | Does the document state what the design and its fixes cost in hardware multipliers, operational complexity, or new failure modes?     | It names concrete costs — such as 3× storage for replication, 1.5× compute for 3-zone failover, CDN fees, cache invalidation, or cold-cache miss storms — with no "free" scaling fixes.                    |

## Scoring

The folder's rule: no pass mark and no comparison with anyone else. Each "no" names what to add.
The design document is finished when all seven checks are yes. Order-of-magnitude shortcuts
(`100,000 s/day`, two significant figures) score yes as long as the arithmetic is shown and the
units are consistent.

## Worked example

This worked example is for a different system than the lesson's Image Server: **Inkwell Events
(Pub/Sub Message Bus)**, using the workload givens from `inkwell-pubsub-broker` (seed `402`). It
shows every check without handing over the Image Server document.

```text
Design document: Inkwell Events (Pub/Sub Message Bus)

Requirements & SLOs
  User actions:   Internal producers publish JSON document and billing events to named topics;
                  downstream consumer groups subscribe and replay up to 7 days of history.
  SLOs:           99.95% publish availability over 30 days; p99 end-to-end delivery latency
                  under 500 ms; zero acknowledged event loss on single-zone failure.
  Assumptions:    1,000,000 active producers/day × 50 published events/producer/day =
                  50,000,000 publishes/day; average fan-out 2× consumer groups; 8 KB average
                  JSON envelope; 5× peak-to-average burst; 7-day replay retention; 3× log
                  replication; 3,000 deliveries/s sustained per broker instance.

Single-machine baseline
  Producers ──► [ 1 Broker Host: API + Append Log (10 TB disk) + Fan-out Push (1 Gbps NIC) ] ──► Consumers
  Ceilings:       ~3,000 deliveries/s CPU/IO ceiling, 1 Gbps NIC, 10 TB disk, 1 failure domain.
  What breaks:    Peak delivery rate (~5,787/s) exceeds one broker's 3,000/s limit immediately;
                  a single host cannot satisfy zero data loss or 99.95% availability when it
                  reboots or loses power; 8.4 TB of replicated logs cannot sit on one disk.

Sized architecture (with sums)
  1. Peak delivery rate (after fan-out):
     50,000,000 publishes/day × 2 subscribers = 100,000,000 deliveries/day
     100,000,000 ÷ 86,400 s/day ≈ 1,157 deliveries/s average
     1,157 × 5 peak multiplier ≈ 5,787 deliveries/s peak (publish peak ≈ 2,894 req/s)

  2. Replicated retention log storage (stored once on publish, before fan-out):
     50,000,000 publishes/day × 8,000 B = 400 GB/day raw
     400 GB/day × 7 days = 2.8 TB raw replay buffer
     2.8 TB × 3 replication = 8.4 TB total replicated disk

  3. Peak outbound delivery bandwidth:
     5,787 deliveries/s × 8,000 B ≈ 46.3 MB/s
     46.3 MB/s × 8 bits/byte ≈ 370 Mbps peak egress (fits well inside a 10 Gbps link,
     and leaves ~37% of a 1 Gbps NIC per broker if split across 2+ surviving brokers)

  4. Broker fleet across 3 availability zones (survive 1 lost zone at peak):
     Raw peak brokers N = ceil(5,787 ÷ 3,000) = 2 brokers
     To keep 2 brokers alive across 2 surviving zones: ceil(2 ÷ 2) = 1 broker per zone
     Total fleet = 1 × 3 zones = 3 brokers (one per zone, with quorum log replication)

Failure domains
  Domains:        Three availability zones (zone-a, zone-b, zone-c), one broker and one log
                  replica per zone, with pod anti-affinity enforced across zones.
  Loss of 1 zone: Synchronous 2-of-3 quorum replication keeps acknowledging publishes with
                  zero data loss; the 2 surviving brokers carry 6,000 deliveries/s (> 5,787
                  peak), preserving the p99 latency SLO while the third zone is out.

First bottleneck & fix
  What breaks:    Hot-topic partition saturation and slow-consumer replay reads. If one consumer
                  group stalls for hours and replays from disk during a 5× burst, random disk
                  reads contend with live append writes and spike p99 publish latency across
                  unrelated topics.
  Fix:            Partition topics by entity key across brokers so no single topic pins one
                  host, enforce per-consumer-group catch-up rate limits, and isolate replay
                  traffic from the live append path (page-cache tiering / cold object store
                  for reads older than 1 hour).

Cost & trade-offs
  Redundancy:     3× cross-zone storage (8.4 TB vs. 2.8 TB raw) and cross-zone replication
                  bandwidth buy durability; 3 brokers across 3 zones (1.5× raw peak N = 2)
                  buys survival of a full zone outage at peak.
  Scaling fixes:  Topic partitioning adds partition rebalancing and per-key ordering limits
                  (no global total order across keys); consumer catch-up throttling protects
                  live publishers at the cost of slower recovery for lagging consumers.
```

### Where it shows

| ID                           | Where it shows                                                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requirements-as-numbers`    | `Requirements & SLOs` states 99.95% availability, p99 < 500 ms, zero loss on zone failure, 1M producers, 50 events/day, 2× fan-out, 8 KB, 5× peak, 7 days                   |
| `single-machine-baseline`    | `Single-machine baseline` draws the 1-broker host with 3,000/s, 1 Gbps, and 10 TB ceilings and shows peak delivery rate and single-host failure break it                    |
| `components-sized-with-sums` | `Sized architecture` shows every step of the arithmetic for peak delivery rate, replicated storage, outbound bandwidth, and broker count                                    |
| `peak-and-units-right`       | Peak rate and bandwidth apply the 5× multiplier; bandwidth multiplies 46.3 MB/s by 8 to get 370 Mbps; storage stores events once (before fan-out) × 7 days × 3× replication |
| `failure-domains-named`      | `Failure domains` names `zone-a`, `zone-b`, and `zone-c`, puts 1 broker + 1 replica in each, and checks that 2 surviving brokers carry 6,000 > 5,787 deliveries/s           |
| `bottleneck-identified`      | `First bottleneck & fix` names hot-topic saturation and slow-consumer disk replay contention, with partitioning and replay isolation as the fix                             |
| `cost-and-tradeoffs-stated`  | `Cost & trade-offs` states 3× disk, 1.5× compute, cross-zone replication traffic, loss of global ordering across partitions, and slower catch-up for lagging consumers      |

## Weaker example

```text
Design: Inkwell Events Pub/Sub

We will build a fast, highly available pub/sub service on Kubernetes with Kafka and object
storage. It should have 100% reliability and low latency.

We'll run 2 broker instances behind a load balancer with enough SSD disk for messages. Since
Kafka is distributed, it will scale automatically if traffic grows.
```

This reads like a slide deck, not a design document. Nobody can tell whether two brokers survive a
traffic spike or a zone outage, how much disk to buy, or what breaks first when load doubles.

| ID                           | Yes or no | Note                                                                                                                                                                  |
| ---------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requirements-as-numbers`    | No        | "Fast", "low latency", and "100% reliability" are not measurable SLOs, and there are no traffic, payload, fan-out, or retention numbers to size against.              |
| `single-machine-baseline`    | No        | Jumps straight to Kubernetes and Kafka without showing what one machine can or cannot carry, so none of the distributed components are justified by a broken ceiling. |
| `components-sized-with-sums` | No        | "2 broker instances" and "enough SSD disk" show no arithmetic. An engineer reviewing this cannot tell if disk needs 80 GB, 8 TB, or 8 PB.                             |
| `peak-and-units-right`       | No        | Neither peak-to-average bursts, network bandwidth (bits vs. bytes), nor replication/retention multipliers appear anywhere.                                            |
| `failure-domains-named`      | No        | Two brokers with no named zones cannot form a 3-zone quorum or survive losing a zone at peak; if both land in one zone, a single outage takes the whole bus down.     |
| `bottleneck-identified`      | No        | "Scales automatically" hides real limits like hot partitions, consumer replay I/O contention, and broker network ceilings until an incident discovers them at 2 a.m.  |
| `cost-and-tradeoffs-stated`  | No        | No storage multiplier, failover headroom cost, operational burden of running Kafka, or ordering trade-off is acknowledged.                                            |

## Notes

- **No cloud prices required.** Naming hardware multipliers (`3×` storage, `1.5×` compute),
  bandwidth drivers (origin egress vs. CDN), and operational costs (cache invalidation, cold-cache
  storms) earns yes; real cloud vendor billing belongs to the Tier 2 cloud labs.
- **The score is not saved.** Like earlier rubrics, the ticks live on the lesson page while it is
  open. The rubric IDs are permanent, for the day they are stored.
