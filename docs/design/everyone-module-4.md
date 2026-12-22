# Reliability for Everyone, module 4: design note

Module 4 of the **Reliability for Everyone** track (`docs/curriculum.md` section 5, part of epic #6):
**"The budget."** The learner sits in the product-owner seat for **Inkwell Notebooks**, sets an SLO
target across a 90-day quarter, watches planned spends (a feature launch and a risky migration) and
an accidental incident draw from the same error budget, and sees what each leaves the team allowed
to do next.

The module's takeaway is its artifact line: **error budgets as a spending decision**.

## How it builds on module 2 and the SLO workbench

Module 2 (`nines-year`, `docs/design/everyone-module-2.md`) introduced Inkwell Notebooks (50,000
subscribers, ~4.5 million visits per 90-day quarter) and taught why 100% is the wrong target.
Module 4 brings the learner back to Inkwell Notebooks on the **SLO workbench** (`packages/engine/slo/`
and `src/features/slo/`, `docs/design/slo-workbench.md`), which is now wired into the academy as
`SimulationTool = 'slo'`.

Nothing is typed anywhere in the lesson: every control is a radio button, checkbox, slider, or
push button.

| Dimension       | Bundled Checkout scenarios (`checkout.ts`) | Module 4 (`notebooks-quarter-budget`)                                                                                 |
| --------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Product         | Inkwell Checkout                           | **Inkwell Notebooks** (~4.51M requests / quarter)                                                                     |
| Window          | 30 days (1 month, 720 hourly buckets)      | **90 days** (1 quarter, 2,160 hourly buckets, matching module 2's 129,600-minute quarter)                             |
| Event kinds     | Unplanned incidents only                   | **Planned spends** (`shape: 'planned-spend'`, optional) + **unplanned incident** (`shape: 'hard-outage'`)             |
| Budget guidance | Status badge only                          | **"What the team can do next"** posture box (`ready`, `healthy`, `caution`, `exhausted`, `zero-budget`) + spend split |
| Keep            | None                                       | None (`docs/curriculum.md` section 5: mental model, not a saved object; `sra:progress:v1` stays unchanged)            |

## The quarter timeline (Inkwell Notebooks, seed `401`)

All model figures are explicit `Sourced` assumptions in `packages/engine/slo/scenarios/notebooksQuarter.ts`,
sized so one 90-day quarter generates `4,514,448` requests (~2,180 req/hr base with diurnal and
weekend variation) — matching module 2's 4.5M quarterly visits.

| Day  | Event id                   | Kind          | Optional | Duration | Availability cost (seed `401`)   | Story                                                          |
| ---- | -------------------------- | ------------- | -------- | -------- | -------------------------------- | -------------------------------------------------------------- |
| 1–90 | Background noise           | Baseline      | No       | 90 days  | 224 bad (~6.4 min, ~5% of 99.9%) | Quiet-hour transient blips (0.005% baseline error rate)        |
| 15   | `planned-comments-launch`  | Planned spend | Yes      | 2 hours  | ~860 bad (~19% of 99.9%)         | Feature rollout to the new real-time comments sync service     |
| 38   | `planned-search-migration` | Planned spend | Yes      | 4 hours  | ~1,776 bad (~39% of 99.9%)       | Risky live search-index migration without a maintenance window |
| 64   | `accidental-config-outage` | Hard outage   | No       | 2 hours  | 2,731 bad (~60% of 99.9%)        | Unplanned bad routing config deploy during peak hours          |

Total planned spends: **2,636** bad events (~75.7 min). Total unplanned incident: **2,731** bad
events (~78.4 min). Total background: **224** bad events (~6.4 min). Grand total across the full
quarter: **5,591** bad events (`99.876%` attained availability).

## Four spending outcomes on seed `401`

Verified deterministically in `packages/engine/slo/slo.test.ts`:

1. **Default — 99.9% target (`4,514.45` budget events / `129.6 min`) with both planned spends:**
   - **Day 15 (after comments launch):** `80.35%` remaining → **Clear to ship** (`healthy`).
   - **Day 38 (after search migration):** `39.46%` remaining → **Spend carefully** (`caution`). Both
     planned spends fit inside the budget on purpose, leaving ~40% cushion.
   - **Day 64 (after accidental outage):** `−22.27%` remaining → **Pause feature launches**
     (`exhausted`, breached on day 64). Planned spends and accidents drew from the same wallet.
   - **Day 90:** `5,591` spent (`−1,076.55` remaining, `−23.85%`).
2. **Lever 1 (loosen target) — 99.8% target (`9,028.90` budget events / `259.2 min`) with all events:**
   - **Day 90:** `5,591` spent, `3,437.90` remaining (~38% left) → **Within budget (`met: true`)**.
   - **Goal answer:** `99.8%` is the tightest target on the ladder that survives the full quarter.
3. **Lever 2 (defer risky planned spend) — 99.9% target with `planned-search-migration` deferred:**
   - **Day 90:** `3,810` spent, `704.45` remaining (~16% left) → **Within budget (`met: true`)**.
   - Deferring the risky migration leaves enough cushion to absorb the day-64 accident under 99.9%.
4. **Too tight — 99.95% (`2,257.22` events / `64.8 min`) or 100% (`0` events):**
   - At **99.95%**, the planned migration on **day 38** breaches the budget before any accident
     happens: an overly tight SLO leaves no room to run planned changes.
   - At **100%**, `zero-budget` posture applies from day 0: no planned changes fit and the first
     background blip breaks the target.

## What the team can do next (`budgetNextStep`)

A pure discriminated union (`BudgetPosture`) maps remaining budget at `currentDay` to concrete
roadmap guidance:

- `zero-budget` (100% target): **No room to change** — zero error budget; any change breaks the SLO.
- `ready` (day 0): **Ready to spend** — full quarterly budget available.
- `healthy` (> 50% remaining): **Clear to ship** — planned launches and migrations can proceed.
- `caution` (> 0% and ≤ 50% remaining): **Spend carefully** — keep releases small and protect
  cushion for unexpected incidents.
- `exhausted` (≤ 0% remaining): **Pause feature launches** — hold non-urgent launches and shift
  engineering work to reliability fixes until the budget recovers.

## Minimal engine and player extensions

All existing 30-day Inkwell Checkout scenarios and golden snapshots remain unchanged:

- `IncidentShape` adds `'planned-spend'`, and `TrafficIncident.optional?: boolean` marks planned
  spends a learner can schedule or defer.
- `SloScenario` adds optional `periodLabel?: 'month' | 'quarter'` (default `'month'`) and
  `showBudgetPosture?: boolean` (default `false`).
- `generateMonth(scenario, seed, disabledEventIds = [])` filters deferred optional events without
  perturbing keyed PRNG draws for surviving events or background traffic.
- `summarizeSpend(month, evaluation, upToDay)` splits spent budget into planned spends, unplanned
  incidents, and background noise.
- `budgetNextStep(evaluation, currentDay, periodLabel)` returns the current `BudgetNextStep`.
- `WorkbenchState` tracks `disabledEventIds` with `toggleEvent` and `restoreEvents` actions in
  `reduceWorkbench`.
- `SloWorkbench` renders planned-spend checkboxes, the budget posture + spend breakdown panel,
  quarter-aware copy, and 15-day x-axis ticks on 90-day charts when those scenario options are set.
