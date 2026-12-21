# SLO workbench: design note

The first unbuilt tool in epic #3 ("Browser simulation toolkit"): "pick an SLI, set a target,
replay a month, watch the error budget." Phase 3 weeks 11–12 and Reliability for Everyone module 4
will assemble lessons on top of this engine module (`packages/engine/slo/`) and player component
(`src/features/slo/`).

The workbench makes two ideas concrete before a learner writes a recording rule or negotiates an
error budget policy: **error budgets are cumulative across a window**, and **the same month of
traffic looks completely different depending on which SLI you measure**.

## The model

### Traffic and time buckets

One month is modeled as **30 days in hourly buckets** (720 buckets), matching the 30-day window
(43,200 minutes) used in `ch7-slo`, `telemetry/slo.ts`, and `docs/design/nines-game.md`.

Each hour is generated purely from `(scenario.id, seed, bucketIndex)` using the engine's keyed
PRNG (`hash01` and `noise` from `packages/engine/telemetry/rng.ts`):

- **Request volume:** a base rate (~2,500 requests/hour for Inkwell Checkout, roughly 1.7 million
  requests per month) shaped by a diurnal sine wave (quieter overnight, busier midday), a modest
  weekend dip (85%), and ±8% seeded hourly noise.
- **Background noise:** a small baseline rate of 5xx errors and slow responses every hour. Because
  expected bad-event counts per quiet hour are fractional (for example ~0.25 errors/hour), counts
  use **seeded stochastic rounding** (`floor + (hash01 < frac ? 1 : 0)`). That keeps exact zero
  when a rate is zero while producing realistic day-to-day trickle instead of rounding quiet hours
  to zero.
- **Incidents of three shapes:**
  - `hard-outage` — a short, sharp spike in 5xx errors (1 hour on day 8: primary database failover
    stall). Eats ~80% of a 99.9% availability budget in one hour without exhausting it on its own.
  - `slow-degradation` — a multi-day rise in latency with negligible 5xx errors (48 hours across
    days 18–20: cold pricing cache after a release). Barely registers on availability, while
    steadily draining a 300 ms latency budget.
  - `spike` — a brief afternoon burst affecting both errors and latency (2 hours on day 25:
    payment gateway retry storm). Pushes the 99.9% availability budget past zero because day 8
    already spent most of it.

Every model figure in a scenario is wrapped in `Sourced` (`source` or `assumption`), matching
`packages/engine/decision` and `packages/engine/netpath`. All Inkwell Checkout rates are explicit
assumptions chosen so each incident shape teaches a distinct lesson.

### Candidate SLIs

Three SLIs evaluate the same generated month of buckets:

| SLI id           | Label                              | Good events                              | Valid events                 |
| ---------------- | ---------------------------------- | ---------------------------------------- | ---------------------------- |
| `availability`   | Availability (successful requests) | Non-5xx requests                         | All checkout requests        |
| `latency-300ms`  | Latency under 300 ms               | Successful requests answered in ≤ 300 ms | Successful checkout requests |
| `latency-1000ms` | Latency under 1 second             | Successful requests answered in ≤ 1 s    | Successful checkout requests |

Latency SLIs measure over **successful requests only** (following _The Site Reliability Workbook_
ch. 2), so fast 5xx errors during a hard outage do not count as "fast" responses. Per-bucket counts
enforce `0 <= slowOver1000ms <= slowOver300ms <= requests - errors` by construction.

### Error budget arithmetic and edge cases

Given `allowedBadFraction = 1 - target` (rounded to 12 decimal places to avoid IEEE-754 drift such
as `1 - 0.999 !== 0.001`), over total valid events `V` and window duration `W = 43,200` minutes:

- `totalBudgetEvents = allowedBadFraction * V`
- `totalBudgetMinutes = allowedBadFraction * W`
- `spentEvents = totalBad`, `remainingEvents = totalBudgetEvents - spentEvents`
- `spentMinutes = (spentEvents / V) * W` (0 when `V = 0`), `remainingMinutes = totalBudgetMinutes - spentMinutes`
- `remainingFraction = remainingEvents / totalBudgetEvents` when `totalBudgetEvents > 0`, and
  `null` when `totalBudgetEvents = 0` so a 100% target never produces `NaN` or `Infinity`.

Budget outcomes are a discriminated union (`BudgetOutcome`):

- **`within-budget` (`met: true`)**: remaining budget stayed strictly positive (or `totalBad = 0`
  at a 100% target).
- **`exact` (`met: true`, `exhaustedDay`)**: cumulative bad events reached `totalBudgetEvents`
  exactly on `exhaustedDay` and never went higher. Remaining budget is 0, and the SLO target was
  still met.
- **`breached` (`met: false`, `exhaustedDay`, `breachedDay`)**: remaining budget went strictly
  below 0. `exhaustedDay` records the first day remaining reached `<= 0` (or the first bad event at
  100%), and `breachedDay` records the first day it went `< 0`.

## The scenarios

All three bundled scenarios in `packages/engine/slo/scenarios/checkout.ts` reuse Inkwell Checkout's
30-day month and target ladder (`99%`, `99.5%`, `99.8%`, `99.9%`, `99.95%`, `99.99%`, `100%`). On
seed `101`, the three SLIs finish at different rungs of the ladder (`99.8%` for availability,
`99.5%` for 300 ms latency, `99.9%` for 1 s latency):

| Scenario id                 | Starting view          | Goal                                                                  | What it teaches                                                   |
| --------------------------- | ---------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `checkout-budget-runout`    | Availability at 99.9%  | Find the day the budget ran out (`day 25`)                            | Budgets accumulate across background noise and multiple incidents |
| `checkout-tightest-target`  | Availability at 99.95% | Find the tightest target met (`99.8%`)                                | Setting a target against historical traffic instead of guessing   |
| `checkout-slow-degradation` | Availability at 99.5%  | Switch to 300 ms latency at 99.9% and find the run-out day (`day 19`) | Availability alone misses multi-day slow degradations             |

## The goal state

`SloGoal` is a discriminated union decided purely by `checkGoal(scenario, month, answer)` from the
generated month, never hardcoded to one seed:

- **`exhaustionDay`**: asks which day (or "Did not run out") a named `(sli, target)` pair ran out
  of budget. Wrong guesses get directional feedback (whether budget remained on that day or had
  already been spent earlier).
- **`tightestTarget`**: asks which rung of `scenario.targets` is the tightest target the month met
  for a named `sli`. Wrong guesses report either the day the chosen target breached or that a
  tighter rung also passed.

The player (`SloWorkbench`) holds UI state through the pure reducer `reduceWorkbench` in
`packages/engine/slo/workbench.ts` and notifies its host through `onGoalMet` once `goalMet` turns
true. Because Reliability for Everyone module 4 runs with zero typing, every control is a radio
group, button, range slider, or `<select>` dropdown.

### Accessibility

- **Keyboard operable:** all controls use native semantic HTML (`fieldset`/`legend`, radio inputs,
  `button`, `input[type="range"]`, `select`, `details`/`summary`) and `src/ui` base components.
- **Not color-only:** budget status pairs color tokens with explicit text badges; the SVG chart
  distinguishes remaining vs. overspent segments with solid vs. dashed strokes, marks exhaustion
  with a hollow circle and text label, and shades incident windows with dashed start rules.
- **Text equivalent for the chart:** the SVG exposes a dynamic `aria-label` describing the start,
  current remainder, exhaustion day, and largest single-day drop; the same summary renders as
  visible prose beneath the chart, accompanied by metric readouts, the observed incidents list, and
  an expandable 30-day `<Table>` of exact daily numbers.
- **Pauseable replay:** animated replay lives in the `useReplayTimer` hook with Play/Pause,
  day-by-day step buttons, a slider, and an instant "Replay full month" button so no learner depends
  on a moving clock.

## What was left out

- **Lesson integration:** registering lessons, adding a `SimulationTool` kind, and editing
  `src/course/` or `src/academy/` are separate work so lesson assembly can proceed independently.
- **Burn-rate alerting:** multi-window burn-rate alerts and page counting belong to week 13's
  burn-rate alert simulator.
- **Query playground:** PromQL/LogQL exploration over generated series is its own Tier 0 tool.
- **Error budget policy negotiation:** launch-or-fix trade-offs with product live in week 12 and
  Reliability for Everyone module 5 (decision simulations).
- **Rolling windows and cross-visit persistence:** the workbench models one 30-day calendar window
  at a time; saving learner Keep artifacts stays in the academy's progress layer.
