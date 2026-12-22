# Burn-rate alert simulator: design note

The second browser simulation tool in epic #3 ("Browser simulation toolkit"): "tune windows and
thresholds against replayed incidents and count pages." Practitioner week 13 (multi-window,
multi-burn-rate alerting; alert quality and pager load) will assemble its lesson on top of this
engine module (`packages/engine/burnrate/`) and player component (`src/features/burnrate/`).

The simulator makes the core trade-offs of _The Site Reliability Workbook_ chapter 5 concrete
before a learner writes real PromQL or Alertmanager rules: **detection speed versus reset time**,
**precision versus recall across fast and slow burns**, and **why a single threshold cannot solve
both without waking on-call for self-healing blips or background noise**.

## The model

### Building on `packages/engine/slo/`

Rather than creating a second request-event generator or error-budget calculator, the simulator
builds directly on `packages/engine/slo/`:

- **Event extraction and budget math:** every bucket is evaluated with `sliCounts(bucket, sli)`
  and `allowedBadFraction(target)` from `packages/engine/slo/model.ts`, preserving the exact SLI
  definitions (`availability`, `latency-300ms`, `latency-1000ms`), latency-over-successful-requests
  semantics, and IEEE-754-safe `1 - target` arithmetic.
- **Sub-hourly resolution (`generatePeriod`):** multi-window burn-rate alerts require short
  confirmation windows down to 5 minutes (`1h / 5m`, `6h / 30m`). `packages/engine/slo/model.ts`
  gains `generatePeriod(spec, seed, bucketMinutes)` sharing the exact same `buildTrafficBucket`
  physics as `generateMonth` (diurnal sine wave, 85% weekend dip, seeded PRNG noise, stochastic
  rounding via `drawCount`), while leaving `generateMonth` and its golden snapshots untouched.
- **Flappy-blip incident shape:** `IncidentShape` adds `'flappy-blip'`, and `TrafficIncident`
  gains optional `startMinute`, `durationMinutes`, and `dutyCycle: { onMinutes, offMinutes }` so
  intermittent self-healing bursts (for example, 5 minutes on and 25 minutes off) are represented
  as plain scenario data.

### Multi-window, multi-burn-rate evaluation

For a replayed `TrafficPeriod` (5-minute buckets, e.g. 8,640 buckets for 30 days), an SLO
(`sli`, `target`, `windowDays`), and a list of `BurnRateRule` definitions:

- Each enabled rule specifies a `longWindowMinutes`, an optional `shortWindowMinutes` (strictly
  shorter than `longWindowMinutes`, or `null` for a single-window rule), and a
  `burnRateThreshold`.
- Prefix sums over per-bucket `valid` and `bad` counts evaluate any sliding window in $O(1)$ time.
  For any window of $k$ buckets ending at bucket $i$:
  $$\text{burnRate}(i, k) = \frac{\text{bad}(i, k) / \text{valid}(i, k)}{1 - \text{target}}$$
  At the very start of the replay ($i < k - 1$), missing pre-window buckets are padded with quiet
  baseline volume (mean valid requests per bucket, zero bad events) so a single random error at
  minute 5 never creates a false startup spike for a 6-hour or 24-hour rule. For a 100% target
  (`allowedBadFraction = 0`), any non-zero bad count yields `Infinity` burn rate and zero bad
  events yields `0`, with `null` budget fractions so `NaN` never appears.
- A rule fires at bucket $i$ when its long-window burn rate meets or exceeds `burnRateThreshold`
  and, when `shortWindowMinutes` is set, its short-window burn rate also meets or exceeds
  `burnRateThreshold`.
- Enabled rules are combined with logical **OR** into one paging state per bucket, matching
  _The Site Reliability Workbook_ chapter 5 (Listing 5-3). A **page** is emitted on every rising
  edge (`!alerting[i - 1] && alerting[i]`) and stays open until no rule is firing. Combining rules
  with OR prevents a fast rule and a slow rule firing on the same outage from double-counting as a
  duplicate page while still catching re-fires when an alert resolves and triggers again.

### Page classification and scoring

Every emitted page is classified with a discriminated union (`PageClassification`):

- **`caught`**: the first page fired while an actionable incident is active. Records detection
  delay (`firedAtMinute - incidentStartMinute`), the error budget consumed by that incident before
  the first page, and the cumulative period budget spent up to that page.
- **`noise`** with an explicit reason (`NoiseReason`):
  - `duplicate-incident`: re-fired for an actionable incident that was already paged.
  - `non-actionable-blip`: fired because of a non-actionable blip (such as a self-healing
    `flappy-blip`) overlapping the triggering rule's long window.
  - `stale-after-incident`: fired after an actionable incident had already ended, waking on-call
    for a finished outage.
  - `no-incident`: fired during quiet background traffic with no incident or blip in the window.

`BurnRateScorecard` aggregates total pages, caught vs. noise counts with the four-way noise
breakdown, per-incident `caught` / `missed` outcomes, worst detection delay, and worst incident
budget spent before the first page.

## The scenarios

All four bundled scenarios in `packages/engine/burnrate/scenarios/checkout.ts` run on Inkwell
Checkout at 5-minute resolution with explicit `Sourced` assumptions:

| Scenario id                  | Window & SLO                    | Traffic regimes included                                                                                          | Starting rule                | Goal                                                                   | What it teaches                                                                                                        |
| ---------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `checkout-fast-and-slow`     | 30 days, Availability 99.9%     | Fast 40-min hard outage (160×), flappy 3-burst blip (42×, non-actionable), 16-hr slow burn (10×), quiet stretches | `1h / 5m @ 14.4×`            | Catch fast outage ≤ 10 min, slow burn ≤ 6 hr, 0 noise (≤ 2 pages)      | Fast rule alone misses slow burns; slow rule alone is too late on hard outages; multi-window pair catches both cleanly |
| `checkout-flappy-blip`       | 14 days, Availability 99.9%     | Flappy 4-burst blip (42×, non-actionable), fast 40-min hard outage (160×)                                         | `5m` single-window `@ 14.4×` | Catch outage ≤ 15 min, 0 noise (≤ 1 page)                              | Naive short-window thresholds page repeatedly on brief self-healing blips                                              |
| `checkout-slow-burn-latency` | 14 days, Latency ≤ 300 ms 99.9% | Brief 3-burst latency blip (42×, non-actionable), 24-hr slow cache-miss burn (7.5×)                               | `1h / 5m @ 14.4×`            | Catch slow latency burn ≤ 6 hr, 0 noise (≤ 1 page)                     | Multi-window burn-rate alerting applies identically to latency SLIs                                                    |
| `checkout-quiet-period`      | 30 days, Availability 99.9%     | Pure background noise (0.01% baseline 5xx, 0 incidents)                                                           | `5m` single-window `@ 4×`    | 0 pages while keeping an armed rule (window ≤ 1 hr, threshold ≤ 14.4×) | Overly sensitive short windows page on overnight statistical trickle; silencing alerts by disabling them is not a fix  |

On seed `301` (`checkout-fast-and-slow`), the golden tests lock in the core trade-offs:

- **Fast-only (`1h / 5m @ 14.4×`)**: catches the day 5 hard outage in 5 min (2.8% budget spent),
  fires 0 noise pages, but misses the day 19 slow burn (which consumes 27.3% of the monthly
  budget).
- **Naive short window (`5m @ 14.4×`)**: pages 3 times on the day 11 flappy blip and re-fires 2
  duplicate pages during the day 19 slow burn (7 pages total, 5 noise).
- **Slow-only (`6h / 30m @ 6×`)**: catches both incidents with 0 noise, but catches the day 5 hard
  outage too late to meet the 10-minute target.
- **Multi-window pair (`1h / 5m @ 14.4×` + `6h / 30m @ 6×`)**: catches the fast outage in 5 min
  (2.8% budget spent) and the slow burn in 3 hr 5 min (4.4% budget spent) with 0 noise pages (2
  pages total), reaching the goal.

## The goal state and player

`evaluateGoal(scenario, rules, simulation)` checks every active criterion in `BurnRateGoal`
(`catch-all`, `within-delay`, `max-noise`, `max-pages`, optional `budget-before-page`, and
optional `armed-rule`) and returns per-criterion pass/fail detail plus a summary string.

`BurnRateSimulator` (`src/features/burnrate/BurnRateSimulator.tsx`) drives UI state through the
pure reducer `reduceSimulator` (`packages/engine/burnrate/simulator.ts`), supports adding up to 4
rules (starting as an untuned single-window rule so the learner chooses the windows and threshold),
displays each rule's implied bad-event rate and budget consumed per long window live, and notifies
its host through `onGoalMet` once `goalMet` turns true.

### Accessibility (WCAG 2.2 AA)

- **Keyboard operable:** every control is native semantic HTML (`fieldset`/`legend`, `checkbox`,
  `select`, `input[type="number"]`, `input[type="range"]`, `button`, `details`/`summary`) and
  `src/ui` base components styled exclusively with CSS module tokens from `src/index.css`.
- **Not color-only:** every outcome pairs color tokens with text badges (`Caught on time`,
  `Caught late`, `Missed`, `Ignored (0 pages)`, `Noise: ...`, `Pass`, `Not met`). On
  `AlertTimeline`, caught pages use filled circles on solid stems (`P1`, `P2`), noise pages use
  hollow triangles on dashed stems (`N1`, `N2`), actionable incidents use solid-bordered bands,
  and blips use dotted-bordered bands.
- **Text equivalent for the timeline:** the log-scale SVG (`role="img"`) carries a dynamic
  `aria-label` summarizing the replayed span, page counts, incident outcomes, worst detection
  delay, and worst budget spent before paging; the same text renders visibly below the chart,
  backed by the Incident Scorecard `<Table>` and expandable Fired Pages `<Table>`.
- **Pauseable replay:** animated day-by-day replay lives in `useReplayTimer` with Play/Pause,
  day step buttons, a range scrubber, and instant "Replay full period" / "Replay & check goal"
  actions.

## What was left out

- **Lesson integration:** registering week 13 in `src/course/` or wiring a new `SimulationTool`
  into `src/academy/` is separate work.
- **PromQL and Alertmanager YAML:** real recording-rule and alert-rule syntax belongs to the query
  playground and local lab tools.
- **Severity tiers and ticket routing:** the simulator models page-severity multi-burn-rate alerts
  combined with OR; separate ticket-severity slow alerts (such as 3-day 1× burn) and Alertmanager
  inhibition trees are left to the week 13 prose and local lab.
- **Cross-visit persistence:** keeping learner rule configurations or Keep artifacts stays in the
  academy's progress layer.
