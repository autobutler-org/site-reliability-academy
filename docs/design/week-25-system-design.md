# Week 25: Non-abstract large system design: design note

Week 25 of the Practitioner track (`docs/curriculum.md` section 4, Phase 6, part of epic #13):
**"Non-abstract large system design: design it, then size it with real numbers."** Its tier is
**Browser**. The activity is: _"The SRE Classroom ImageServer or PubSub workshop with
calculator-checked sums."_ The artifact is **"A design document"**.

This document records why week 25 adapts **ImageServer** over **PubSub**, how the CC BY 4.0 credit
and CC BY-NC-ND links are handled, how the capacity calculators (`packages/engine/capacity/`,
`src/features/capacity/`, `docs/design/capacity-calculators.md`) are wired into the academy as a
lesson player, and how the seven-step workshop and design-document rubric fit together.

## Why ImageServer over PubSub

Both Google SRE Classroom workshops fit the capacity calculator engine, which already ships
standalone exercises for both (`inkwell-image-server` and `inkwell-pubsub-broker`). Week 25 adapts
**Distributed Image Server** (`Inkwell Media`) for four reasons:

1. **Distinct read and write paths.** Users view images ~25×/day while uploading ~0.5–2×/day, with
   different served vs. stored payload sizes. That forces learners to separate read-path sizing
   (peak RPS, egress bandwidth, stateless serving fleet) from write-path sizing (annual replicated
   object storage), exposing a classic design-review mistake (`reads-used-for-storage`).
2. **An intuitive single-machine baseline that fails visibly on multiple axes.** One server with a
   local 10 TB RAID disk, 1 Gbps NIC, and ~1,000 req/s HTTP and thumbnail ceiling makes sense for a
   prototype and immediately hits four distinct walls at target scale (disk fills in days, 1 Gbps
   egress saturates, peak RPS exceeds one host, and one box is a single failure domain).
3. **Clear, realistic bottleneck and cost trade-offs.** Multi-Gbps origin egress and petabyte-scale
   storage lead straight to concrete scaling trade-offs learners can reason about without vendor
   price sheets: adding a CDN cuts origin load ~10× at the cost of CDN spend, invalidation, and
   cold-cache miss storms, while durability and availability carry explicit `3×` disk and `1.5×`
   compute multipliers.
4. **PubSub becomes the worked example in the rubric.** Keeping ImageServer as the lesson and
   using **Inkwell Events (Pub/Sub Message Bus)** as the worked example in
   `docs/rubrics/design-document.md` satisfies the rubric rule (a worked example for a different
   system than the lesson's) while still teaching learners how fan-out vs. single-write log storage
   looks in a real design document.

## Licensing and credit

- **Adapted (CC BY 4.0):** Google's [SRE Classroom: Distributed Image
  Server](https://sre.google/classroom/imageserver/) is licensed under Creative Commons Attribution
  4.0 International (CC BY 4.0), which permits adaptation with credit to Google as the original
  author (`docs/authoring.md`). We wrote the problem statement, briefing, seven interactive steps,
  and seeded Inkwell Media workload givens in our own words and credit Google's SRE Classroom
  Distributed Image Server workshop in the workshop header, the lesson notes, the lesson's `do`
  summary, the reading list, the rubric, and this design note.
- **Link-only (CC BY-NC-ND):** [_The Site Reliability Workbook_, chapter 12 ("Introducing
  Non-Abstract Large System Design")](https://sre.google/workbook/non-abstract-design/) is linked
  only as reading and never reproduced or adapted.
- **Link-only external references:** Google Cloud's [Bringing Pokémon GO to life on Google
  Cloud](https://cloud.google.com/blog/products/containers-kubernetes/bringing-pokemon-go-to-life-on-google-cloud)
  (hook for the video brief) and Martin Kleppmann's [_Designing Data-Intensive
  Applications_](https://dataintensive.net/) (chapter 1) are linked only.

## The seven-step NALSD workshop (`inkwell-media-nalsd`)

`IMAGE_SERVER_WORKSHOP` (`packages/engine/capacity/scenarios/week25.ts`) wraps a new pure-data
exercise `WEEK_25_IMAGE_SERVER_EXERCISE` (`id: 'inkwell-media-image-server'`, default seed `425`)
into seven steps in the exact order NALSD teaches:

| #   | Step id                 | Kind       | What the learner does                                                                               | Default seed `425` reference |
| --- | ----------------------- | ---------- | --------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1   | `requirements-and-slos` | `decision` | Choose numeric requirements & SLOs (99.9%, p99 < 300 ms, 3× durability, 1 yr) over vague goals      | —                            |
| 2   | `single-machine-design` | `decision` | Inspect a 1-host diagram (10 TB disk, 1 Gbps NIC, ~1,000 req/s) and identify the four broken walls  | —                            |
| 3   | `size-peak-rps`         | `quantity` | Compute peak read RPS (`3M × 25 ÷ 86,400 × 3`) within ±30%                                          | `2,604 req/s`                |
| 4   | `size-annual-storage`   | `quantity` | Compute 1-year replicated upload storage (`3M × 0.5 × 800 KB × 365 × 3`) within ±30%                | `1.31 PB`                    |
| 5   | `size-peak-bandwidth`   | `quantity` | Compute peak egress bandwidth (`2,604 req/s × 200 KB × 8 bits/byte`) within ±30%                    | `4.17 Gbps`                  |
| 6   | `size-fleet-headroom`   | `quantity` | Compute 3-zone serving fleet surviving 1 lost zone (`N = ceil(2,604 ÷ 750) = 4`; `ceil(4 ÷ 2) × 3`) | `6 instances`                |
| 7   | `bottleneck-and-cost`   | `decision` | Review all four sized sums together and pick the grounded bottleneck, fix, and real cost            | All 4 sums summarized        |

Clicking **New numbers** re-seeds the workshop with a fresh seed, updating the workload givens,
every reference sum, and the Step 7 sizing summary table; **Original numbers** returns to seed
`425`.

## Minimal engine extension (`packages/engine/capacity/`)

All three existing exercises (`inkwell-image-server`, `inkwell-pubsub-broker`,
`inkwell-telemetry-ingest`) and every existing golden test in
`packages/engine/capacity/capacity.test.ts` remain untouched. Four small, pure additions support
week 25:

1. **Failure-domain headroom (`failureDomain: { zones: 3 }`).** `CapacityExercise` and
   `ExerciseGivens` gain an optional `failureDomain?: { readonly zones: 3 }` field, leaving
   `HeadroomPolicy` (`kind: 'n-plus'`) and every existing golden test untouched. When
   `failureDomain` is set, `total = ceil(N / (zones - 1)) * zones`, so losing any one of three
   availability zones leaves the remaining two zones carrying 100% of peak traffic. Because
   `N / (3 * ceil(N / 2)) <= 2/3 < 0.70` for every positive `N`, forgetting failure-domain
   headroom (`N` instead of `3 * ceil(N / 2)`) always falls outside ±30% tolerance and triggers
   `headroom-forgotten`.
2. **Read-vs-write mistake detection (`reads-used-for-storage`).** On `image-server` exercises,
   computing storage from daily read views instead of daily uploads is detected and named directly.
3. **Single-quantity checker (`checkQuantity`).** Exposes the existing `checkSingleQuantity` logic
   for step-by-step resource sizing without duplicating tolerance or mistake rules.
4. **Pure workshop reducer (`packages/engine/capacity/workshop.ts`).** `startWorkshop` and
   `reduceWorkshop` drive step navigation, decision checks, per-quantity calculator attempts,
   worked-calculation toggles, step resets, and reseeding with exhaustive `switch` checks.

## Wiring into the academy and the Keep

- **`SimulationTool`** (`src/course/types.ts`) adds `'capacity'`, with exhaustive `switch` checks
  (`satisfies never`) in `src/course/validate.ts`, `src/academy/LessonPage.tsx`, and
  `src/course/course.test.ts`.
- **`LessonPage.tsx`** renders `CapacityWorkshopPlayer` for a registered `CapacityWorkshop` or
  `CapacityCalculator` for a standalone `CapacityExercise`, passing `newSeed={randomSeed}`.
- **`src/course/lessons/phase6.ts`** defines `NON_ABSTRACT_SYSTEM_DESIGN`
  (`id: 'non-abstract-system-design'`), attached to `week-25` in `src/course/practitioner.ts`:
  - **Brief** (`src/course/lessons/briefs/non-abstract-system-design.md`): opens with Pokémon
    GO's July 2016 50× traffic surge (10× Niantic's worst-case estimate) and walks through four
    conceptual beats with no tool walkthrough.
  - **Notes** (`src/course/lessons/notes/non-abstract-system-design.md`): states the Inkwell Media
    problem with CC BY 4.0 credit, explains the calculator rules, and gives the design document
    form.
  - **Check**: five items traced via `from` to `inkwell-media-nalsd/<step-id>`, asking why NALSD
    starts on one machine and why serving machines are sized for peak and a lost failure domain
    rather than the 24-hour average or raw peak `N`.
  - **Keep**: `"A design document"`, self-scored against the seven yes-or-no checks in
    `docs/rubrics/design-document.md` via `RubricKeep` (no saved shape added).

## Tests

- `packages/engine/capacity/capacity.test.ts`: leaves all existing golden tests unchanged and pins
  `WEEK_25_IMAGE_SERVER_EXERCISE` at seed `425`, checks seeded variance and zone-loss headroom
  separation across 50 seeds, tests `reads-used-for-storage` and `checkQuantity`, and exercises
  `reduceWorkshop` end to end.
- `src/features/capacity/CapacityWorkshopPlayer.test.tsx`: walks all 7 steps, corrects wrong
  estimates, toggles worked steps, tests reseeding, and asserts zero axe violations.
- `src/course/course.test.ts`: validates `'capacity'` registry lookup, `from` tracing, week 25
  placement, brief template structure, reading links, and the 7-item rubric Keep.
- `src/academy/App.test.tsx` & `src/academy/PlacementCheckPage.test.tsx`: confirms week 25 no
  longer shows "Coming soon", updates Practitioner lesson counts, and verifies the workshop player
  and rubric Keep render cleanly without creating a saved shape.
- `e2e/phase6.spec.ts`: extends the Phase 6 Playwright playthrough from the Practitioner course
  map through week 25, including correcting a wrong sum (`average-instead-of-peak`), completing
  all 7 steps to `Goal met`, checking axe violations and phone-width layout, scoring the rubric,
  and confirming completion persists across reload.

## Out of scope

- Week 26, real cloud vendor pricing, and anything requiring a server or the local lab.
- Changing any existing lesson ID, check-item ID, golden test, or saved-progress shape.
