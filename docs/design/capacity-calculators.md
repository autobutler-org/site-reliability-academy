# Capacity calculators: design note

An item of epic #3 ("Browser simulation toolkit"): "Capacity calculators for system design
exercises, with checked answers." Practitioner Phase 6 week 25 (non-abstract large system design:
design it, then size it with real numbers) will assemble its system-design lessons on top of this
engine module (`packages/engine/capacity/`) and player component (`src/features/capacity/`).

The calculators drill the mental math every SRE needs in a design review: turning product traffic
assumptions into peak request rate, network bandwidth, replicated storage, and fleet size with
headroom, and spotting order-of-magnitude mistakes before a design reaches production.

## The exercises

Three Inkwell sizing exercises live as pure data in `packages/engine/capacity/scenarios/exercises.ts`,
directly preparing for the Phase 6 week 25 ImageServer and Pub/Sub workshops alongside a Phase 3–6
observability ingest pipeline:

| Exercise id                | Product               | Workload model                                                                        | Headroom | Pinned default-seed reference (`peak-rps`, `peak-bandwidth`, `storage`, `instances`) |
| -------------------------- | --------------------- | ------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------ |
| `inkwell-image-server`     | Inkwell Media         | Separate read views (RPS, egress, serving fleet) and uploads (annual replicated disk) | `N+2`    | Seed `401`: `3,472 req/s`, `4.17 Gbps`, `1.64 PB`, `4 instances`                     |
| `inkwell-pubsub-broker`    | Inkwell Events        | Published events fanned out to subscribers; log persisted once before fan-out         | `N+1`    | Seed `402`: `5,787 req/s`, `370 Mbps`, `8.4 TB`, `3 instances`                       |
| `inkwell-telemetry-ingest` | Inkwell Observability | Single structured-log ingest stream sized for peak ingress and 1-year retention       | `N+2`    | Seed `403`: `1,389 req/s`, `27.8 Mbps`, `110 TB`, `4 instances`                      |

Every given is paired with an explicit assumption and drawn from a small pool of clean, round
numbers using the engine's keyed PRNG (`hash01` from `packages/engine/telemetry/rng.ts`). The same
`(exercise, seed)` always produces the same givens and reference solution; a different seed yields a
fresh variant.

To keep headroom meaningful on every variant, per-instance throughput is selected from a ladder of
clean round capacities whose raw peak count `N = ceil(peakRps / capacity)` sits in `2..4` for `N+2`
exercises and `2` for `N+1` exercises. That guarantees forgetting headroom (`N` instead of `N+1` or
`N+2`) always falls outside tolerance and can never be masked by rounding shortcuts.

## The tolerance rule and why

All four quantities use the same stated, inclusive tolerance: **±30% of the reference calculation**
(`[0.70 × reference, 1.30 × reference]`, with a relative floating-point boundary epsilon of `1e-9`
so exact edge values always pass).

Why **±30%** instead of exact matching or a wider 2× band:

- **Rewards real back-of-the-envelope shortcuts.** In a design review, engineers divide by
  `100,000 s/day` instead of `86,400 s/day` (-13.6%), treat `1,024` as `1,000` (up to -11.2% at
  petabyte scale), and round intermediate numbers to one or two significant figures. Combining the
  `100,000 s/day` shortcut with `1,024`-based binary units lands around -19.5% — comfortably inside
  ±30%, even with one extra rounding step.
- **Uses SI decimal prefixes as the canonical baseline.** `1 KB = 1,000 B`, `1 Gbps = 1,000 Mbps`,
  and `1 byte = 8 bits`. Learners may enter answers in any compatible unit (`req/s`, `kreq/s`,
  `Mreq/s`; `kbps`, `Mbps`, `Gbps`, `Tbps`, `KB/s`, `MB/s`, `GB/s`; `MB`, `GB`, `TB`, `PB`;
  `instances`), and answers are converted to canonical units (`req/s`, `bps`, `bytes`, `instances`)
  before comparison.
- **Cleanly separates every classic mistake.** Any error larger than 30% fails with directional
  feedback (`Too low` or `Too high`), and the checker tests the submitted value against named
  mistake hypotheses, reporting the closest matching mistake:
  - `unit-slip-1000x` — off by ~1,000× in either direction (for example entering GB where TB was
    needed, or Mbps instead of Gbps).
  - `bits-vs-bytes` — off by ~8× on bandwidth (entering bytes/second in a bits/second unit, or the
    reverse).
  - `average-instead-of-peak` — forgetting the peak-to-average multiplier (3×–5×) on RPS, bandwidth,
    or fleet sizing.
  - `headroom-forgotten` — submitting the raw peak count `N` without adding `N+1` or `N+2`.
  - `replication-forgotten` — computing single-copy storage without the 2× or 3× replication factor.
  - `retention-forgotten` — computing one day of storage instead of the full retention window.
  - `fan-out-forgotten` — sizing pub/sub deliveries from publish rate before subscriber fan-out.
  - `fan-out-applied-to-storage` — multiplying pub/sub commit-log storage by subscriber fan-out even
    though each event is stored once on publish.

## The goal state and player

`CapacityCalculator` (`src/features/capacity/CapacityCalculator.tsx`) runs on the pure reducer
`reduceCalculator` (`packages/engine/capacity/calculator.ts`).

- **Worked reference calculation stays hidden until an attempt.** Submitting empty or non-numeric
  inputs flags per-field validation errors without counting as an attempt or unlocking the worked
  steps. Once a learner submits valid positive numbers for all four quantities, `attempts`
  increments, every field shows directional and named-mistake feedback, and the learner can toggle
  the worked step-by-step calculation. Reaching the goal state (all four quantities within ±30%)
  opens the worked calculation automatically and notifies the host through `onGoalMet`.
- **WCAG 2.2 AA:** built on `src/ui` base components and CSS module tokens from `src/index.css`.
  Every input and unit selector has a unique explicit label, hints and per-field errors bind through
  `aria-describedby` and `aria-invalid`, check summaries announce in a polite `role="status"` live
  region, outcomes pair color tokens with explicit text badges (`Within tolerance`, `Too low`,
  `Too high`, `Missing`, `Invalid`, plus the mistake name), and the full flow is operable with the
  keyboard alone.

## What was left out

- **Lesson integration:** registering Phase 6 week 25 lessons or wiring a new tool entry in
  `src/course/` or `src/academy/` is separate work.
- **Queueing theory and latency curves:** M/M/1 or M/G/k utilization knees, Little's Law latency
  modeling, and tail-latency amplification belong to load-testing labs rather than back-of-the-envelope
  sizing.
- **Cloud vendor pricing:** estimating real cloud bills is covered in the Tier 2 cloud labs (week
  20 onward); these calculators stay provider-neutral.
- **Server-side grading and persistence:** everything runs deterministically in the browser; saving
  completed design artifacts stays in the academy's progress layer.
