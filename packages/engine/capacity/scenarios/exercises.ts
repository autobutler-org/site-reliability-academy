import { DEFAULT_TOLERANCE } from '../model'
import type { CapacityExercise } from '../types'

const CAPACITY_LADDER: readonly number[] = [
  300, 400, 500, 600, 750, 800, 1_000, 1_200, 1_500, 2_000, 2_500, 3_000, 4_000, 5_000, 6_000,
  7_500, 8_000,
]

export const IMAGE_SERVER_EXERCISE: CapacityExercise = {
  id: 'inkwell-image-server',
  title: 'Inkwell Media: Image Server',
  product: 'Inkwell Media',
  summary:
    'Size the serving tier, egress link, and object storage for embedded document images before the design review.',
  prompt:
    'Estimate peak read rate, peak egress bandwidth, annual replicated storage, and serving instances with N+2 headroom.',
  briefing: [
    {
      speaker: 'morgan',
      text: 'Before we approve the Inkwell Media design doc, bring back-of-the-envelope numbers for peak traffic, egress, yearly storage, and fleet size.',
    },
    {
      speaker: 'kai',
      text: 'Aim for order-of-magnitude accuracy within ±30%. Use N+2 headroom on the stateless tier so we can drain one node for maintenance and still survive a failure.',
    },
  ],
  modelKind: 'image-server',
  seed: 401,
  tolerance: DEFAULT_TOLERANCE,
  headroom: { kind: 'n-plus', extra: 2 },
  givens: {
    dailyUsers: {
      options: [2_000_000, 3_000_000, 4_000_000, 5_000_000],
      assumption: 'Projected daily active users opening documents with embedded images.',
    },
    requestsPerUserPerDay: {
      options: [15, 20, 25, 30],
      assumption: 'Average image fetches hitting origin per active user each day.',
    },
    payloadBytes: {
      options: [150_000, 200_000, 250_000, 300_000],
      assumption: 'Average compressed image payload served per read request.',
    },
    peakToAverage: {
      options: [3, 4],
      assumption: 'Diurnal business-hours traffic spike over the 24-hour mean.',
    },
    writesPerUserPerDay: {
      options: [0.5, 1, 2],
      assumption: 'Average new image uploads per daily active user.',
    },
    writePayloadBytes: {
      options: [400_000, 500_000, 600_000],
      assumption: 'Stored bytes per upload (original asset plus generated thumbnails).',
    },
    replicationFactor: {
      options: [2, 3],
      assumption: 'Cross-zone copies stored for durability.',
    },
    retentionDays: {
      options: [365],
      assumption: 'Annual storage growth sized over one full year (365 days).',
    },
    instanceCapacityCandidates: CAPACITY_LADDER,
    instanceCapacityAssumption:
      'Sustained read throughput measured in load tests for one stateless image-serving instance.',
  },
  quantities: [
    {
      id: 'peak-rps',
      label: 'Peak read requests per second',
      hint: 'Convert daily views to average req/s, then apply the peak-to-average ratio.',
      dimension: 'rate',
    },
    {
      id: 'peak-bandwidth',
      label: 'Peak egress bandwidth',
      hint: 'Multiply peak read rate by average served image size; remember 8 bits per byte for bps units.',
      dimension: 'bandwidth',
    },
    {
      id: 'storage',
      label: 'Replicated storage per year',
      hint: 'Use daily uploads × stored upload size × 365 days × replication factor.',
      dimension: 'storage',
    },
    {
      id: 'instances',
      label: 'Serving instances needed (N+2)',
      hint: 'Divide peak read rate by per-instance capacity, round up, then add N+2 headroom.',
      dimension: 'instances',
    },
  ],
}

export const PUBSUB_BROKER_EXERCISE: CapacityExercise = {
  id: 'inkwell-pubsub-broker',
  title: 'Inkwell Events: Pub/Sub Message Bus',
  product: 'Inkwell Events',
  summary:
    'Size an internal publish/subscribe broker that fans out document and billing events to multiple downstream consumers.',
  prompt:
    'Estimate peak delivery rate after fan-out, peak outbound bandwidth, replicated retention storage, and broker instances with N+1 headroom.',
  briefing: [
    {
      speaker: 'alex',
      text: 'Every published event fans out to multiple subscribers, while the durable replay log stores each published event once with 3× replication.',
    },
    {
      speaker: 'morgan',
      text: 'Size the broker tier for peak deliveries with N+1 headroom, and make sure the retention log holds the full replay window.',
    },
  ],
  modelKind: 'pubsub',
  seed: 402,
  tolerance: DEFAULT_TOLERANCE,
  headroom: { kind: 'n-plus', extra: 1 },
  givens: {
    dailyUsers: {
      options: [400_000, 500_000, 800_000, 1_000_000],
      assumption: 'Active document and checkout producers emitting events each day.',
    },
    requestsPerUserPerDay: {
      options: [30, 40, 50, 60],
      assumption: 'Average events published per active producer per day.',
    },
    fanOut: {
      options: [2, 3],
      assumption: 'Average number of downstream consumer groups receiving each published event.',
    },
    payloadBytes: {
      options: [2_000, 4_000, 5_000, 8_000],
      assumption: 'Average serialized JSON event envelope size.',
    },
    peakToAverage: {
      options: [4, 5],
      assumption: 'Peak burst multiplier over the 24-hour average event rate.',
    },
    replicationFactor: {
      options: [3],
      assumption: 'Three-way replicated commit log across availability zones.',
    },
    retentionDays: {
      options: [7, 14],
      assumption: 'Replay buffer retained on disk for consumer recovery.',
    },
    instanceCapacityCandidates: CAPACITY_LADDER,
    instanceCapacityAssumption:
      'Sustained outbound delivery throughput per broker instance under target tail latency.',
  },
  quantities: [
    {
      id: 'peak-rps',
      label: 'Peak delivery rate (after fan-out)',
      hint: 'Multiply daily published events by fan-out, convert to per-second, then apply peak-to-average.',
      dimension: 'rate',
    },
    {
      id: 'peak-bandwidth',
      label: 'Peak outbound delivery bandwidth',
      hint: 'Multiply peak delivery rate by payload size; remember 8 bits per byte for bps units.',
      dimension: 'bandwidth',
    },
    {
      id: 'storage',
      label: 'Replicated retention log storage',
      hint: 'Events are persisted once on publish (before fan-out), multiplied by retention days and replication.',
      dimension: 'storage',
    },
    {
      id: 'instances',
      label: 'Broker instances needed (N+1)',
      hint: 'Divide peak delivery rate by broker capacity, round up, then add N+1 headroom.',
      dimension: 'instances',
    },
  ],
}

export const TELEMETRY_INGEST_EXERCISE: CapacityExercise = {
  id: 'inkwell-telemetry-ingest',
  title: 'Inkwell Observability: Log Ingest Pipeline',
  product: 'Inkwell Observability',
  summary:
    'Size a central structured-log ingestion tier capturing every API request across Inkwell for a full year of retention.',
  prompt:
    'Estimate peak log ingest rate, peak ingress bandwidth, annual replicated storage, and collector instances with N+2 headroom.',
  briefing: [
    {
      speaker: 'kai',
      text: 'Telemetry pipelines fail when nobody checks the math before turning on verbose request logging across the whole fleet.',
    },
    {
      speaker: 'morgan',
      text: 'Run the numbers for peak ingest, ingress bandwidth, one year of replicated storage, and stateless collectors with N+2 headroom.',
    },
  ],
  modelKind: 'request-log',
  seed: 403,
  tolerance: DEFAULT_TOLERANCE,
  headroom: { kind: 'n-plus', extra: 2 },
  givens: {
    dailyUsers: {
      options: [500_000, 1_000_000, 1_500_000, 2_000_000],
      assumption: 'Daily active users generating API traffic across Inkwell services.',
    },
    requestsPerUserPerDay: {
      options: [80, 100, 120, 150],
      assumption: 'Average logged API requests per active user per day.',
    },
    payloadBytes: {
      options: [1_000, 2_000, 2_500],
      assumption: 'Average uncompressed structured JSON log line size.',
    },
    peakToAverage: {
      options: [3, 4, 5],
      assumption: 'Peak traffic burst factor over the daily mean.',
    },
    replicationFactor: {
      options: [2, 3],
      assumption: 'Storage replicas kept for durability across failure domains.',
    },
    retentionDays: {
      options: [365],
      assumption: 'One full year (365 days) of searchable request logs.',
    },
    instanceCapacityCandidates: CAPACITY_LADDER,
    instanceCapacityAssumption:
      'Sustained parse-and-forward rate per stateless log collector instance.',
  },
  quantities: [
    {
      id: 'peak-rps',
      label: 'Peak log ingest rate',
      hint: 'Convert daily logged requests to average req/s, then multiply by peak-to-average.',
      dimension: 'rate',
    },
    {
      id: 'peak-bandwidth',
      label: 'Peak ingress bandwidth',
      hint: 'Multiply peak ingest rate by log entry size; remember 8 bits per byte for bps units.',
      dimension: 'bandwidth',
    },
    {
      id: 'storage',
      label: 'Replicated storage per year',
      hint: 'Multiply daily raw log volume by 365 days and the replication factor.',
      dimension: 'storage',
    },
    {
      id: 'instances',
      label: 'Collector instances needed (N+2)',
      hint: 'Divide peak ingest rate by collector capacity, round up, then add N+2 headroom.',
      dimension: 'instances',
    },
  ],
}
