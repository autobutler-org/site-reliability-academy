import { DEFAULT_TOLERANCE } from '../model'
import type { CapacityExercise, CapacityWorkshop } from '../types'

const SERVING_CAPACITY_LADDER: readonly number[] = [
  500, 600, 750, 800, 1_000, 1_200, 1_500, 2_000, 2_500, 3_000,
]

export const WEEK_25_IMAGE_SERVER_EXERCISE: CapacityExercise = {
  id: 'inkwell-media-image-server',
  title: 'Inkwell Media: Distributed Image Server',
  product: 'Inkwell Media',
  summary:
    'Size an image-hosting service end to end: peak read rate, annual replicated storage, peak egress bandwidth, and a three-zone serving fleet that survives losing a failure domain.',
  prompt:
    'Work through one resource at a time using the stated givens. Estimates within ±30% of the reference calculation pass.',
  briefing: [
    {
      speaker: 'morgan',
      text: 'Inkwell Media wants to host embedded document images and thumbnails for millions of daily users. Before we draw a cluster of boxes, pin down the numbers and size one resource at a time.',
    },
    {
      speaker: 'kai',
      text: 'Start with measurable SLOs and a single-machine design, then calculate peak reads, yearly replicated storage, peak egress, and three-zone fleet headroom so losing an availability zone does not page us.',
    },
  ],
  modelKind: 'image-server',
  seed: 425,
  tolerance: DEFAULT_TOLERANCE,
  headroom: { kind: 'n-plus', extra: 2 },
  failureDomain: { zones: 3 },
  givens: {
    dailyUsers: {
      options: [2_000_000, 3_000_000, 4_000_000, 5_000_000],
      assumption: 'Projected daily active users viewing and uploading images on Inkwell Media.',
    },
    requestsPerUserPerDay: {
      options: [20, 25, 30, 40],
      assumption:
        'Average image and thumbnail fetches reaching the serving tier per active user per day.',
    },
    payloadBytes: {
      options: [150_000, 200_000, 250_000, 300_000],
      assumption: 'Average compressed image or thumbnail payload served per read request.',
    },
    peakToAverage: {
      options: [3, 4, 5],
      assumption: 'Peak evening and business-hours traffic multiple over the 24-hour mean.',
    },
    writesPerUserPerDay: {
      options: [0.5, 1, 2],
      assumption: 'Average new image uploads per daily active user.',
    },
    writePayloadBytes: {
      options: [500_000, 600_000, 800_000],
      assumption: 'Stored bytes per upload (original image plus generated thumbnail variants).',
    },
    replicationFactor: {
      options: [3],
      assumption: 'Three copies stored across three availability zones for durability.',
    },
    retentionDays: {
      options: [365],
      assumption:
        'One full year (365 days) of uploaded images retained for annual capacity planning.',
    },
    instanceCapacityCandidates: SERVING_CAPACITY_LADDER,
    instanceCapacityAssumption:
      'Sustained read throughput measured in load tests for one stateless image-serving machine.',
  },
  quantities: [
    {
      id: 'peak-rps',
      label: 'Peak read requests per second',
      hint: 'Convert daily image views to average req/s (dividing by 86,400 or 100,000 s/day), then multiply by the peak-to-average ratio.',
      dimension: 'rate',
    },
    {
      id: 'storage',
      label: 'Replicated storage per year',
      hint: 'Use daily uploads (not read views) × stored bytes per upload × 365 days × 3× replication.',
      dimension: 'storage',
    },
    {
      id: 'peak-bandwidth',
      label: 'Peak egress bandwidth',
      hint: 'Multiply peak read RPS by average served image size, and multiply by 8 bits/byte when answering in bps units.',
      dimension: 'bandwidth',
    },
    {
      id: 'instances',
      label: 'Serving machines across 3 zones (survive 1 lost zone)',
      hint: 'Compute raw peak machines N = ceil(peak RPS ÷ per-machine capacity), put ceil(N ÷ 2) in each zone so 2 surviving zones hold N, then multiply by 3 zones.',
      dimension: 'instances',
    },
  ],
}

const SINGLE_MACHINE_DIAGRAM = `Users (HTTPS)
   │
   ▼
┌────────────────────────────────────────────────────────┐
│ Single Inkwell Media host (one failure domain)         │
│  • Reverse proxy + HTTP app  (~1,000 req/s ceiling)    │
│  • Image resize worker       (CPU-bound on uploads)    │
│  • Local metadata database   (SQLite / Postgres)       │
│  • Local RAID disk           (10 TB usable capacity)   │
│  • Network interface         (1 Gbps NIC ≈ 125 MB/s)   │
└────────────────────────────────────────────────────────┘`

export const IMAGE_SERVER_WORKSHOP: CapacityWorkshop = {
  id: 'inkwell-media-nalsd',
  title: 'Inkwell Media: Non-Abstract Large System Design',
  product: 'Inkwell Media',
  summary:
    'Design and size a distributed image server in the NALSD order: requirements and SLOs first, a one-machine baseline, four calculator-checked resource sums, and a bottleneck and cost check.',
  credit:
    'Adapted from Google SRE Classroom: Distributed Image Server (CC BY 4.0, https://sre.google/classroom/imageserver/).',
  briefing: WEEK_25_IMAGE_SERVER_EXERCISE.briefing,
  exercise: WEEK_25_IMAGE_SERVER_EXERCISE,
  steps: [
    {
      kind: 'decision',
      id: 'requirements-and-slos',
      title: 'Requirements and SLOs',
      summary:
        'Non-abstract design begins by turning vague product goals ("fast, reliable image hosting") into concrete numbers: what users do, how fast and available it must be, and how long data must survive. Every box you draw later exists to meet these numbers.',
      relevantGivenIds: [
        'dailyUsers',
        'requestsPerUserPerDay',
        'writesPerUserPerDay',
        'retentionDays',
      ],
      question:
        'Which requirements statement gives you a non-abstract foundation you can actually size against?',
      options: [
        {
          id: 'vague-fast-100',
          label:
            'Users upload and view images with 100% uptime, fast page loads, and unlimited storage so nobody ever sees an error.',
          correct: false,
          explanation:
            '100% uptime leaves zero error budget and "fast" has no numeric latency bound. Without numbers for traffic, payload size, availability, latency, and retention, you cannot compute hardware or know when a design is good enough.',
        },
        {
          id: 'numeric-slos-and-scale',
          label:
            'Upload, thumbnail, and serve images for millions of DAU with 99.9% availability, p99 read latency under 300 ms, 3× cross-zone durability over 1 year, and explicit peak traffic and payload assumptions.',
          correct: true,
          explanation:
            'Every requirement is stated as a number: availability target (99.9%), tail latency (p99 < 300 ms), durability (3× across zones), retention (1 year), and traffic assumptions. Those numbers directly drive the RPS, storage, bandwidth, and failover math.',
        },
        {
          id: 'internal-cpu-only',
          label:
            'Keep every serving host under 50% CPU utilization and deploy Kubernetes across three clouds from day one.',
          correct: false,
          explanation:
            'CPU utilization is a machine metric, not a user-facing requirement, and picking three clouds before doing any math adds huge operational complexity without proving a single bottleneck requires it.',
        },
      ],
      takeaway:
        'State requirements and SLOs as numbers before drawing components. Availability, tail latency, durability, and workload assumptions turn a whiteboard sketch into an engineering problem you can verify.',
    },
    {
      kind: 'decision',
      id: 'single-machine-design',
      title: 'A design that works on one machine',
      summary:
        'NALSD always starts with the simplest design that works on a single machine. That forces you to name every real component (HTTP server, thumbnail worker, metadata store, disk, NIC) and gives you a concrete ceiling to compare against your target scale.',
      diagram: SINGLE_MACHINE_DIAGRAM,
      relevantGivenIds: [
        'dailyUsers',
        'requestsPerUserPerDay',
        'payloadBytes',
        'writesPerUserPerDay',
        'writePayloadBytes',
      ],
      question:
        'Compare the single-machine design above (10 TB disk, 1 Gbps NIC, ~1,000 req/s, 1 host) against Inkwell Media’s target scale. Why start here, and what fails immediately?',
      options: [
        {
          id: 'skip-single-box',
          label:
            'Skip the single-machine step: everyone knows millions of users need microservices, Kafka, and a global CDN from the start.',
          correct: false,
          explanation:
            'Jumping straight to distributed machinery hides which constraint actually requires each component. Starting with one machine proves with arithmetic which limits break and keeps you from inventing unnecessary layers.',
        },
        {
          id: 'only-cpu-breaks',
          label:
            'The single machine works fine for storage and network; only CPU runs out, so putting a load balancer in front of stateless copies finishes the design.',
          correct: false,
          explanation:
            'Stateless copies alone do not solve a 10 TB local disk that fills in days under petabyte-scale uploads, nor a single machine’s 1 Gbps NIC under multi-Gbps egress, nor local state that breaks if one host dies.',
        },
        {
          id: 'concrete-walls-and-single-domain',
          label:
            'One machine proves the data flow works for a prototype, and comparing it to target load exposes four concrete walls: disk capacity fills in days, 1 Gbps egress saturates, peak RPS exceeds one host, and one box is a single failure domain.',
          correct: true,
          explanation:
            'That is the exact point of the single-machine baseline: it shows the complete request path cleanly, then lets real arithmetic prove which resources must be separated and scaled—stateless serving, distributed object storage, bandwidth/caching, and multi-zone redundancy.',
        },
      ],
      takeaway:
        'A single-machine design is not wasted work: it maps the whole data path and turns every scaling step that follows into a justified response to a measured limit.',
    },
    {
      kind: 'quantity',
      id: 'size-peak-rps',
      title: 'Scale peak requests per second',
      summary:
        'Start scaling the serving tier with request rate. Users read far more images than they upload, and traffic arrives in daily waves—so you must size for peak hours, never the 24-hour average.',
      quantityId: 'peak-rps',
      relevantGivenIds: ['dailyUsers', 'requestsPerUserPerDay', 'peakToAverage'],
      takeaway:
        'Average traffic hides the busy hours that actually page on-call. Multiplying daily views ÷ 86,400 s/day (or 100,000 s/day on the back of an envelope) by the peak-to-average multiplier gives the real serving demand.',
    },
    {
      kind: 'quantity',
      id: 'size-annual-storage',
      title: 'Scale annual storage with replication',
      summary:
        'Next, separate the write path from the read path and size durable object storage for one year of growth. Each uploaded image is stored with its generated thumbnails and replicated across three availability zones.',
      quantityId: 'storage',
      relevantGivenIds: [
        'dailyUsers',
        'writesPerUserPerDay',
        'writePayloadBytes',
        'retentionDays',
        'replicationFactor',
      ],
      takeaway:
        'Read views do not create disk bytes—uploads do. Multiplying daily uploads by stored size, 365 days, and 3× cross-zone replication jumps straight to petabyte scale, proving why local disks cannot hold Inkwell Media and why object storage is mandatory.',
    },
    {
      kind: 'quantity',
      id: 'size-peak-bandwidth',
      title: 'Scale peak egress bandwidth',
      summary:
        'Serving images is bandwidth-heavy. Turn your peak read rate and average served image payload into peak egress bandwidth—and watch the 8× trap between bytes per second and bits per second.',
      quantityId: 'peak-bandwidth',
      relevantGivenIds: ['dailyUsers', 'requestsPerUserPerDay', 'payloadBytes', 'peakToAverage'],
      takeaway:
        'Multi-Gbps peak egress overwhelms a single server NIC and dominates network bills and user latency. Checking bytes versus bits (× 8) prevents an 8× under-sizing error that would saturate uplinks on launch day.',
    },
    {
      kind: 'quantity',
      id: 'size-fleet-headroom',
      title: 'Size machines for a lost failure domain',
      summary:
        'Finally, turn peak read RPS into a stateless serving fleet across three availability zones. Sizing to raw peak N leaves zero margin when a zone fails or drains—size so the remaining two zones carry 100% of peak.',
      quantityId: 'instances',
      relevantGivenIds: [
        'dailyUsers',
        'requestsPerUserPerDay',
        'peakToAverage',
        'instanceThroughputRps',
        'headroom',
      ],
      takeaway:
        'Sizing for N+1 zone loss across 3 zones adds 50% capacity over raw peak (ceil(N ÷ 2) per zone × 3 zones). That explicit cost buys survival when a whole availability zone disappears during peak traffic.',
    },
    {
      kind: 'decision',
      id: 'bottleneck-and-cost',
      title: 'What breaks first and what it costs to fix',
      summary:
        'Step back and look at all four numbers together. A real NALSD design review ends by naming what hits its physical or economic limit first as traffic keeps growing, and stating plainly what the fix costs—in money, complexity, or a new failure mode.',
      showSizingSummary: true,
      question:
        'Looking at the sized numbers above, which scaling bottleneck and fix-plus-cost trade-off is grounded in the math?',
      options: [
        {
          id: 'cpu-bottleneck-free-fix',
          label:
            'Stateless serving CPU is the hardest bottleneck; switching to a faster programming language eliminates egress and storage costs for free.',
          correct: false,
          explanation:
            'A faster web server can raise per-machine RPS, yet it changes neither the multi-Gbps image bytes crossing the network nor the petabytes of replicated uploads on disk. No scaling fix is free.',
        },
        {
          id: 'egress-and-storage-tradeoffs',
          label:
            'Origin egress bandwidth and petabyte-scale object storage dominate cost and latency: adding a CDN cuts origin egress and serving fleet ~10× (at the cost of CDN fees, cache invalidation, and cold-cache origin storms), while 3-zone replication and failover add 3× disk and 1.5× compute.',
          correct: true,
          explanation:
            'Every number connects directly to a trade-off: CDN edge caching shrinks origin RPS, egress, and fleet size dramatically, yet introduces CDN spend, stale-cache semantics, and thundering-herd risk if the cache goes cold. Durability (3× storage) and zone-loss survival (1.5× stateless fleet) carry explicit, justified costs.',
        },
        {
          id: 'drop-replication-save-money',
          label:
            'Drop storage replication from 3× to 1× and run all serving machines in one zone; backups can be added later if a zone fails.',
          correct: false,
          explanation:
            'Removing cross-zone replication and multi-zone failover cuts disk and compute bills by violating the durability and 99.9% availability requirements agreed in Step 1—a single zone outage becomes permanent data loss and total downtime.',
        },
      ],
      takeaway:
        'Every scaling decision trades one resource or failure mode for another. Name the first bottleneck from your sums, propose the concrete fix, and state what it costs in dollars, operations, or new failure modes.',
    },
  ],
}
