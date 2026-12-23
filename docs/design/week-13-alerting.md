# Week 13: Multi-window, multi-burn-rate alerting: design note

Week 13 of the Practitioner track (`docs/curriculum.md` section 4, Phase 3, part of epic #9):
**"Alerting on SLOs: multi-window, multi-burn-rate. Alert quality, pager load, dashboards people
use."** Its tiers are **Browser, Local**. The activity is: _"Tune burn-rate alerts against a month
of replayed incidents: catch everything real with the fewest pages."_ The curriculum artifact is
**"Alert rules and a service dashboard"**.

This document covers the **browser half** of week 13: wiring the burn-rate simulator into the
academy as a lesson player, building the Inkwell Publish progression on top of it, and delivering
the lesson, video brief, notes, rubric and tests. Writing real PromQL/Alertmanager rules and
building the live service dashboard belong to the **local-lab half** of week 13, which waits on
the `sra` local lab (epic #7).

## Licensing

[_The Site Reliability Workbook_, chapter 5 ("Alerting on SLOs")](https://sre.google/workbook/alerting-on-slos/),
[_Site Reliability Engineering_, chapter 6 ("Monitoring Distributed Systems")](https://sre.google/sre-book/monitoring-distributed-systems/)
and [_The Site Reliability Workbook_, chapter 8 ("On-Call")](https://sre.google/workbook/on-call/)
are **linked only**, under their CC BY-NC-ND terms (`docs/authoring.md`). Burn rate, multi-window
confirmation, severity splits and pager load are explained in original prose, and the Inkwell
Publish scenarios and rubric are original.

## Extending `packages/engine/burnrate/` minimally

The toolkit simulator (`docs/design/burn-rate-simulator.md`) already replays 5-minute buckets over
30 days, evaluates multi-window burn-rate rules combined with OR, classifies pages into caught and
four noise types, and checks a goal state. Week 13 needed three small, additive extensions — none
of which alter any existing Checkout scenario or golden snapshot:

1. **Alert reset lag (`resetLagMinutes` and `maxResetLagMinutes`).** Each caught
   `IncidentAlertResult` now records `resetLagMinutes`: how many minutes after an actionable
   incident ended its first page stayed firing (`Math.max(0, resolvedMinute - incidentEndMinute)`),
   and `BurnRateScorecard` aggregates `maxResetLagMinutes`. When a scenario sets optional
   `goal.maxResetLagMinutes`, `evaluateGoal` adds a `max-reset-lag` criterion. This lets step 2
   and step 3 grade the real reason short confirmation windows exist: a single 1-hour window stays
   firing for 60 minutes after a 25-minute outage recovers, whereas adding a 5-minute short window
   clears it in 5 minutes.
2. **Scoped incident targets (`requiredIncidentIds`).** Optional `goal.requiredIncidentIds` lets an
   earlier step in a progression focus its pass/fail criteria on the fast outage while keeping the
   slow burn visible in the Incident Scorecard so the learner sees it missed with their own eyes.
   When omitted (all four Checkout scenarios and week 13's step 3), `evaluateGoal` checks every
   actionable incident as before.
3. **Progression sets (`BurnRateScenarioSet`, `startProgression`, `reduceProgression`).** A
   three-step progression type and pure reducer sit beside `BurnRateScenario`, exported through
   `BURN_RATE_SCENARIO_SETS` and `findBurnRateScenarioSet`. `NOISE_REASONS` is exported as a
   `const` tuple so the course checklist validator can trace noise reasons directly.

## The Inkwell Publish month (seed `1301`)

Week 11 introduced **Inkwell Publish**, specified its load-balancer page-availability SLI
(`read-a-page`), and found **99.8% over 30 days** as the tightest target that month supported.
Week 13 carries the same product, traffic scale (~83,000 requests/hour, ~57.3M requests/month,
0.02% baseline 5xx) and 99.8% availability SLO into a 30-day replay (`publish-alert-tuning`) with
three events:

| Event id                    | When & length             | Shape            | Added 5xx & burn rate  | Actionable? | Target delay | Monthly budget impact |
| --------------------------- | ------------------------- | ---------------- | ---------------------- | ----------- | ------------ | --------------------- |
| `origin-healthcheck-outage` | Day 4, 15:00 · 25 min     | Hard outage      | 36% (~180× at 99.8%)   | Yes         | ≤ 10 min     | ~14–15% total burn    |
| `edge-retry-blip`           | Day 10, 09:00 · 3 × 5 min | Flappy blip      | 8% (~40×) every 30 min | No          | —            | < 1.5% total burn     |
| `long-thread-slow-burn`     | Day 18, 06:00 · 18 hr     | Slow degradation | 1.8% (~9× at 99.8%)    | Yes         | ≤ 6 hr       | ~26% total burn       |

The day 4 outage starts at 15:00 (mid-afternoon, where the preceding 6 hours carry nearly the same
diurnal request volume as 15:00) so a slow 6-hour rule does not accidentally trigger early on
diurnal weighting.

## The three-step progression

`PUBLISH_ALERT_TUNING` (`id: 'publish-alert-tuning'`) walks the learner through the exact failure
mode each alerting idea fixes, all over that same 30-day month (seed `1301`):

| Step | Scenario id                | Starting rule           | How the starting rule fails on seed `1301`                                                                                                                                                     | Goal to pass the step                                                                                    |
| ---- | -------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1    | `publish-single-threshold` | `5 min` @ `10×` (2%)    | Fires **3 noise pages** on the day 10 blip (4 total pages) and **misses** the day 18 slow burn (26.2% budget drained)                                                                          | Catch day 4 ≤ 10 min with 0 noise (≤ 2 pages), e.g., widen to `1 hr @ 14.4×`                             |
| 2    | `publish-single-window`    | `1 hr` @ `14.4×` (none) | Catches day 4 in 5 min with 0 noise, but **reset lag is 60 min** (and switching to single-window `6 hr @ 6×` catches day 4 **late** at 15 min with **350 min** reset lag); still misses day 18 | Catch day 4 ≤ 10 min, reset ≤ 35 min after recovery, 0 noise (≤ 2 pages), e.g., add `5 min` short window |
| 3    | `publish-multi-window`     | `1 hr / 5 min @ 14.4×`  | Catches day 4 in 5 min (5 min reset), 0 noise on blip, but **misses** the day 18 slow burn (26.3% budget drained)                                                                              | Catch **both** day 4 (≤ 10 min) and day 18 (≤ 6 hr), reset ≤ 35 min, 0 noise (≤ 2 pages)                 |

On seed `1301`, pairing **`1 hr / 5 min @ 14.4×`** with **`6 hr / 30 min @ 6×`** meets step 3's
goal cleanly:

- `origin-healthcheck-outage`: caught in **5 min** (2.9% budget spent before page), alert clears
  **30 min** after recovery.
- `edge-retry-blip`: **ignored (0 pages)**.
- `long-thread-slow-burn`: caught in **3 hr 35 min** (4.7% budget spent before page), alert clears
  **15 min** after recovery.
- Total: **2 pages, 0 noise** across the entire 30-day month. Engine tests verify this holds across
  seeds `1301`–`1305`.

Note that each step's scenario has its own `id` (`publish-single-threshold`, `publish-single-window`,
`publish-multi-window`), so `generatePeriod`'s PRNG draws differ slightly (~0.05% total volume)
between steps while preserving identical incident shapes, timings and outcomes.

## Wiring the lesson player and course data

- **`SimulationTool`** (`src/course/types.ts`) adds `'burnrate'`, with exhaustive `switch` checks
  in `src/course/validate.ts`, `src/academy/LessonPage.tsx` and `src/course/course.test.ts`.
- **`BurnRateProgression`** (`src/features/burnrate/BurnRateProgression.tsx`) wraps
  `BurnRateSimulator` with a step switcher (`aria-current="step"` and `(solved)` badges), a
  completion status line, and a post-step takeaway card with a "Next step" button. `LessonPage`
  looks up `findBurnRateScenarioSet` and `findBurnRateScenario` so standalone scenarios and
  progression sets both work through `tool: 'burnrate'`.
- **Lesson `alerting-on-slos`** (`src/course/lessons/phase3.ts`) is attached to `week-13` in
  `src/course/practitioner.ts`, replacing "Coming soon" while keeping the unit's tiers as
  `['browser', 'local']`.
  - **Brief** (`src/course/lessons/briefs/alerting-on-slos.md`): follows `docs/brief-template.md`,
    opens with the August 1, 2012 Knight Capital incident (97 automated emails sent before market
    open and ignored because they were not treated as actionable alerts; linked to SEC Release No.
    34-70694), and covers actionability, burn-rate math, multi-window reset behavior, and
    severity/dashboard design with no tool walkthrough.
  - **Notes** (`src/course/lessons/notes/alerting-on-slos.md`): walks through the simulator
    controls, shows the alert-rule table format for the Keep, and states plainly that real
    PromQL/Alertmanager rules and the service dashboard come in the local-lab half of week 13.
  - **Check**: five items, three asking _why_ (including why every page must be actionable and why
    single long windows reset slowly), each traced via `from` to `publish-alert-tuning` steps,
    incidents or `keep`.
  - **Keep**: `Alert rules (browser half)`, scored on the lesson page via `RubricKeep` against the
    seven yes-or-no checks in [`docs/rubrics/alert-rules.md`](../rubrics/alert-rules.md). Its
    worked example uses Inkwell Publish's editor-open latency journey (99.5% over 30 days) so it
    teaches the format without copying the exercise's exact numbers. No new saved shape is added.

## Tests

- `packages/engine/burnrate/burnrate.test.ts`: keeps all 15 existing golden and edge-case tests
  unchanged, and adds tests pinning seed `1301` across all three progression steps (naive rule's
  blip noise and slow-burn miss, single-window slow reset and late detection, multi-window pair
  reaching the goal across seeds `1301`–`1305`) plus progression reducer tests.
- `src/features/burnrate/BurnRateSimulator.test.tsx`: adds progression player tests covering all
  three steps, takeaway navigation, and axe checks.
- `src/course/course.test.ts`: validates `'burnrate'` scenario lookup, `from` tracing, week 13's
  lesson structure, brief headings, reading links and rubric IDs.
- `src/academy/App.test.tsx`: updates the Practitioner course map and progress totals and tests
  rendering and scoring week 13's Keep.
- `e2e/phase3.spec.ts`: extends the Phase 3 Playwright playthrough to play week 13 from the course
  map through all three progression steps, score the Keep rubric, complete the checklist, and
  verify axe compliance and phone-width layout.

## Out of scope

- Real PromQL recording/alert rules, Alertmanager YAML and the live service dashboard (waiting on
  the `sra` local lab, epic #7).
- Weeks 9, 10 and 12.
- Saving rubric scores in `sra:progress:v1`.
