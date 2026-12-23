### The problem: Inkwell Media Image Server

Inkwell Media needs an image-hosting service so millions of daily active users can upload images into documents, generate thumbnails, and view embedded images with low latency and high durability.

- **User actions:** upload an image (store the original plus thumbnails) and fetch an image or thumbnail by ID.
- **Reliability and latency goals:** 99.9% read availability, p99 read latency under 300 ms, and 3× durable replication across three availability zones for one year of growth.
- **What you will size:** peak read requests per second, annual replicated upload storage, peak egress bandwidth, and stateless serving machines across three availability zones so losing one entire zone at peak still meets the SLO.

_Credit:_ This workshop is adapted from Google's [SRE Classroom: Distributed Image Server](https://sre.google/classroom/imageserver/) (licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), original author Google). We rewrote the problem statement around Inkwell Media and paired its NALSD sequence with interactive calculator-checked sizing steps and seeded workload variants.

### How the capacity workshop works

The tool below walks through the seven steps of the NALSD method in order:

1. **Requirements and SLOs** and **2. A design that works on one machine** ask you to lock down concrete numbers and identify the physical limits a single server hits first.
2. **Steps 3 through 6** size one resource at a time (**peak read RPS**, **annual replicated storage**, **peak egress bandwidth**, and **three-zone fleet headroom**).
   - **Tolerance:** estimates within **±30%** of the reference calculation pass. Back-of-the-envelope shortcuts — such as using `100,000 s/day` instead of `86,400 s/day`, or rounding intermediate values to two significant figures — stay comfortably inside ±30%.
   - **Units:** SI decimal prefixes apply (`1 KB = 1,000 B`, `1 Gbps = 1,000 Mbps`, `1 byte = 8 bits`). You can enter your answer in any compatible unit from the dropdown (`req/s` or `kreq/s`, `Mbps` or `Gbps` or `MB/s`, `TB` or `PB`).
   - **Feedback:** an off-range estimate tells you whether it is too low or too high and names classic mistakes when your number matches one (using average instead of peak, forgetting `× 8` bits per byte, confusing image views with uploads, dropping replication or retention, slipping by 1,000×, or forgetting failure-domain headroom). After your first valid attempt on a step, you can toggle the **Worked reference calculation**.
3. **Step 7** puts all four sized numbers in one summary table and asks what breaks first at scale and what the fix costs.
4. Click **New numbers** at any time to retry the whole workshop with a fresh seeded set of workload givens.

### The design document form

For the Keep below, write a short design document for Inkwell Media away from this page using this structure:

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
