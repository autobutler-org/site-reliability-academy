# Week 26: The wider job — design note

Week 26 of the Practitioner track (`docs/curriculum.md` section 4, Phase 6, part of epic #13):
**"The wider job: production readiness reviews, security as reliability, engagement models, team
health."** Its tiers are **Browser, Local**. The activity is: _"Run a readiness review on the
product released in week 20. Choose an engagement model for three teams."_ The artifact is **"A
readiness review"**.

This document records the engine placement decision, how the week 26 exercise differs from
Reliability for Everyone module 8, how the production readiness review (PRR) simulation models
multiple defensible decisions alongside too-loose and too-strict failures, how the temporary week 20
gap is handled, and how everything is wired and tested.

## Temporary deviation from the spec (week 20 gap)

The curriculum specifies running the readiness review "on the product released in week 20." That
cloud release depends on the local and cloud labs (epics #7 and #11), neither of which exists yet.
For this browser release:

- The learner runs the interactive readiness review on a written nine-section dossier for **Inkwell
  Gradebook Sync**, an Inkwell service preparing for fall school-district launch.
- Both the lesson notes (`src/course/lessons/notes/production-readiness-and-engagement.md`) and the
  Keep description (`src/course/lessons/phase6.ts`) state plainly in easy-to-edit lesson text:
  _"When you have released a product in week 20, run this same review on it."_
- When the local and cloud labs land, that sentence and the dossier target can be updated in lesson
  text without changing the lesson ID, check-item IDs, rubric IDs, or any saved shape.

## Engine placement: beside `model.ts` in `packages/engine/engagement/`

Week 26's engine lives **beside** module 8's engagement engine inside
`packages/engine/engagement/` (`widerJobTypes.ts`, `widerJob.ts`, `scenarios/week26.ts`,
`widerJob.test.ts`), mirroring the dual-mode pattern already used in `packages/engine/postmortem/`
(module 7 + week 17) and `packages/engine/journeys/` (module 3 + week 11):

- **Zero churn on module 8:** `types.ts`, `model.ts`, `scenarios/inkwell.ts`, and every golden test
  in `engagement.test.ts` stay untouched.
- **No new `SimulationTool` enum value:** `'engagement'` already exists in `src/course/types.ts`,
  `src/course/validate.ts`, and `src/academy/LessonPage.tsx`. `LessonPage` looks up both
  `findEngagementScenario` (module 8 → `EngagementPlayer`) and `findWiderJobScenario` (week 26 →
  `WiderJobPlayer`) under `case 'engagement'`.
- **Simpler engine types:** Putting the SRE-lead engagement model (with `'hand-back'` and live
  over-commitment burnout) and the PRR dossier simulator in one cohesive reducer
  (`startWiderJob` / `reduceWiderJob`) avoids adding nullable branches to module 8's types or
  splitting one week's two-part activity across two unrelated simulation players.

## Part 1: The SRE lead's seat (engagement models, pager hand-back, and team health)

Module 8 put a product or business partner in the room choosing models under a hard 4-unit gate and
reading a single team's health report. Week 26 flips the seat to the **SRE lead** handling four
incoming requests with **6 sustainable SRE capacity units** (50% SRE toil ceiling) and two major
differences:

1. **SRE-specific intake signals.** Every request exposes what an SRE lead checks that a manager's
   summary leaves out: whether **SLOs are defined**, whether **toil is measured**, the **pager load
   per engineer** (and rotation size / out-of-hours share), and whether **developers can take the
   pager back**.
2. **Handing the pager back (`hand-back`) and real burnout on over-commitment.**
   - `SRE_ENGAGEMENT_MODELS` adds `'hand-back'` (0 units): actively returning an SRE-paged service
     to its developers on a 30-day transition plan with clear re-entry criteria.
   - Over-committing above 6 units is **not blocked at submit time** — instead, Q1 and Q2 play out
     and compute `sreHealth` (`healthy | strained | burned-out`), showing SRE toil breaching the
     50% ceiling, SRE pages per engineer spiking, uninterrupted project time collapsing, attrition
     risk climbing, and every supported team's Q2 delivery degrading.

### The four Inkwell requests (`inkwell-wider-job`, default seed `2601`)

| Request id       | Service                   | SRE signals                                                                      | Best fit         | Tempting misfit  |
| ---------------- | ------------------------- | -------------------------------------------------------------------------------- | ---------------- | ---------------- |
| `ledger-billing` | District Billing & Ledger | SLOs defined, 46% measured toil, 6.5 pages/shift, dev team co-owns rotation      | `embedded` (3)   | `consulting` (2) |
| `gradebook-sync` | Inkwell Gradebook Sync    | SLOs defined, 22% measured toil, 1.8 pages/shift, 6 devs run own rotation        | `consulting` (2) | `embedded` (3)   |
| `legacy-exports` | Legacy PDF & CSV Exports  | **Currently on SRE pager**, no SLOs, unmeasured toil, 9.2 pages/shift, 7 devs    | `hand-back` (0)  | `embedded` (3)   |
| `portal-web`     | District Admin Portal     | Partial SLO ready for template, 24% measured toil (deploy glue), 2.4 pages/shift | `platform` (1)   | `consulting` (2) |

Optimal sustainable intake (`3 + 2 + 0 + 1 = 6` units) achieves `sreHealth.status === 'healthy'`
and `partOneMet: true`. Keeping `legacy-exports` on SRE's pager (even within 6 units, or choosing
passive `'self-managed'` without a hand-back plan) leaves `sreHealth.status === 'strained'` and
fails Part 1; taking everything on (`capacityUsed > 6`) plays out `sreHealth.status === 'burned-out'`.

## Part 2: Production readiness review (`gradebook-sync-prr`)

The learner then runs the PRR for **Inkwell Gradebook Sync** across all nine dossier sections
required by the spec: **architecture summary**, **SLOs**, **dashboards and alerts**, **runbooks**,
**capacity numbers**, **dependencies**, **rollback plan**, **secrets and access**, and **backup and
restore evidence**.

Ten reviewable items span three ground-truth classes:

- **Five launch-blocking gaps (`blocker`), including three security-as-reliability blockers:**
  1. `sec-expiring-cert` (_Dependencies_, `security-as-reliability`): outbound district SIS mTLS
     client certificate expires in 19 days under a departed contractor's email with no automated
     renewal, expiry alert, or owner.
  2. `rollback-destructive-migration` (_Rollback plan_, `reliability`): launch migration runs
     `DROP COLUMN legacy_grade_code` with no expand-contract step, breaking image rollback.
  3. `sec-shared-admin-cred` (_Secrets and access_, `security-as-reliability`): single shared
     `gradebook_admin` superuser password used by live workers, migrations, and engineers.
  4. `sec-no-audit-trail` (_Secrets and access_, `security-as-reliability`): shared break-glass
     kubeconfig and direct SQL edits with audit logging disabled.
  5. `backup-untested-restore` (_Backup and restore evidence_, `reliability`): green nightly
     snapshots, but the only staging restore test failed on a foreign-key constraint and was never
     re-tested.
- **Two non-blocking follow-ups (`follow-up`):**
  - `obs-support-panel`: convenience per-district Support report panel queued for week 2 while SLO
    burn-rate alerts and traces are already live.
  - `runbook-csv-draft`: draft runbook for a once-a-semester manual CSV override tool while every
    paging alert links to a tested runbook.
- **Three healthy areas (`healthy`):**
  - `arch-topology` (3-zone workers, synchronous DB standby, dead-letter queue),
    `slo-targets` (numeric availability & freshness SLOs + co-signed error budget policy), and
    `capacity-load-test` (load-tested to 2× launch peak across 3 zones with surviving-zone headroom).

### How decisions play out (`evaluateReadinessReview`)

| Verdict      | When it triggers                                                                                                    | What plays out in launch + first 30 days                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `too-loose`  | Learner picks `launch`, OR misses any of the 5 launch-blocking gaps (unmarked or downgraded)                        | Every unmitigated blocker triggers a specific launch-month incident (e.g., day-19 cert outage, broken rollback)                                                         |
| `too-strict` | All 5 blockers caught, but learner also marks any non-blocking follow-up or healthy area as a blocker               | Launch stalls past fall-term onboarding; teams lose trust and route around future SRE reviews                                                                           |
| `defensible` | All 5 real blockers marked `blocker`, 0 unnecessary blockers, and decision is `not-yet` OR `launch-with-conditions` | Both paths prevent all 5 outages and hit the 30-day SLO; feedback explains the real trade-off (clean ~12-day hold vs. ~7-day gated pilot with higher coordination risk) |

## Licensing

- **Link-only (CC BY-NC-ND):** [_Site Reliability Engineering_, ch. 27](https://sre.google/sre-book/reliable-product-launches/)
  and [ch. 32](https://sre.google/sre-book/evolving-sre-engagement-model/), [_The Site Reliability
  Workbook_, ch. 18–21](https://sre.google/workbook/engagement-model/), and [_Building Secure and
  Reliable Systems_](https://sre.google/books/building-secure-reliable-systems/) are linked only as
  reading. All PRR questions, dossier facts, engagement scenarios, rubric criteria, and worked
  examples are written in our own words.
- **Public incident hook (linked only):** [Mozilla Hacks: Technical Details on the Recent Firefox
  Add-on Outage](https://hacks.mozilla.org/2019/05/technical-details-on-the-recent-firefox-add-on-outage/).

## Academy wiring, Keep, and tests

- **Lesson (`src/course/lessons/phase6.ts`):** `PRODUCTION_READINESS_AND_ENGAGEMENT`
  (`id: 'production-readiness-and-engagement'`), attached to `week-26` in
  `src/course/practitioner.ts`. Carries five `from`-traced check items (including why an expiring
  certificate is a reliability finding and why over-committing burns out SRE), eight verified
  reading links, and the Keep `"A readiness review"` scored via `RubricKeep` against the seven
  permanent checks in `docs/rubrics/readiness-review.md` (no saved shape added).
- **Tests:**
  - `packages/engine/engagement/widerJob.test.ts`: pins seed `2601` for over-committed burnout,
    strained legacy pager, sustainable best fit with `hand-back`, and PRR decided `too-loose`,
    `too-strict`, and `defensible` (both `not-yet` and `launch-with-conditions`).
  - `src/features/engagement/WiderJobPlayer.test.tsx`: tests burnout, `hand-back`, `too-loose`,
    `too-strict`, `defensible`, reset/reseed, and zero axe violations.
  - `src/course/course.test.ts`, `src/academy/App.test.tsx`, `src/academy/PlacementCheckPage.test.tsx`:
    validates `from` tracing, brief/notes/reading/rubric, and confirms week 26 no longer shows
    "Coming soon".
  - `e2e/phase6.spec.ts`: plays week 26 from the Practitioner course map to completion with axe
    and phone-width checks passing.
