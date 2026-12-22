# Reliability for Everyone, module 5: design note

Module 5 of the **Reliability for Everyone** track (`docs/curriculum.md` section 5, part of epic #6):
**"Launch or fix?"** The learner sits in the product-owner seat for **Inkwell Notebooks** across a
six-sprint quarter (90 days), weighing feature launches pushed by sales against reliability work
requested by engineering, governed by a visible rolling 30-day error budget and a written error
budget policy agreed before Sprint 1.

The module's takeaway is its artifact line: **The error budget policy, and why it removes the
argument.**

## How it continues modules 2, 3, and 4

Modules 2 through 5 form one continuous product-owner arc on **Inkwell Notebooks** (50,000 paying
subscribers, 4.5M visits per 90-day quarter):

- **Module 2** (`how-reliable-is-enough`): taught _how much_ reliability to buy and why 100% is the
  wrong target (`nines-year` on the decision engine).
- **Module 3** (`customer-journeys-to-slis`): taught _what_ to measure — critical user journeys and
  plain-words SLIs (`notebooks-journeys`).
- **Module 4** (`spending-the-error-budget`): turned an SLI and target into a 90-day error budget
  spent on planned launches, migrations, and unexpected incidents (`notebooks-quarter-budget`).
- **Module 5** (`launch-or-fix`): puts a written **error budget policy** into action across six
  two-week sprints (`launch-or-fix` on the decision engine), letting the learner choose between
  honoring a feature freeze and overriding it under colleague pressure.

Module 5 does not repeat module 2's nines ladder or module 4's SLO-target slider: the 99.9% SLO is
already set, and the question every sprint is operational and organizational — **do we launch the
feature or pay down reliability work, and do we honor the policy when it hurts?**

Nothing is typed anywhere in the lesson; every sprint is a card click.

## The written error budget policy and rolling window

Each sprint is half a 30-day month (15 days = 21,600 minutes), so six sprints equal one 90-day
quarter (129,600 minutes), matching modules 2 and 4.

- **Internal SLO:** 99.9% availability over a **rolling 30-day window** (the last 2 sprints).
- **Rolling 30-day error budget:** **43.2 minutes** (`(1 - 0.999) × 43,200 min`, matching
  `ch7-slo`, `nines-half-year`, and [The Site Reliability Workbook, Appendix B](https://sre.google/workbook/error-budget-policy/)).
- **External customer SLA (Oakridge Unified):** 99.8% per sprint ($35k/sprint contract revenue;
  breached if a single sprint exceeds 43.2 minutes of downtime). Keeping the internal SLO (99.9%)
  above the external SLA (99.8%) stays consistent with module 2's safety-margin principle.

Policy clauses agreed by Product and SRE before Sprint 1:

1. **Healthy (> 25% left, > 10.8 min):** Clear to launch roadmap features or invest in reliability.
2. **Caution (0%–25% left, 0–10.8 min):** Shipping stays allowed, though one outage will trigger a
   freeze.
3. **Feature freeze (≤ 0 min left):** Pause feature launches and spend the sprint on reliability
   fixes until the rolling 30-day budget recovers above 0 minutes.
4. **Override:** Product can override an active freeze, recorded as a policy breach that leaves
   pending reliability fixes unbuilt and keeps elevated release risk on the service.

Because the budget is a true rolling 2-sprint window, honoring a freeze recovers headroom naturally
as older downtime ages out — with no artificial reset button.

## The six-sprint quarter (seed `1`)

All numbers are labeled `Sourced` assumptions in
`packages/engine/decision/scenarios/notebooksQuarterPolicy.ts`.

| Sprint | Scripted event               | Downtime | Condition / mitigation                                      | Colleague pressure                                                                     |
| ------ | ---------------------------- | -------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1      | `sso-token-blip`             | 16 min   | Unavoidable sign-in token rotation hiccup                   | Jordan (Sales) pushes _Shared team workspaces_; Kai says policy leaves it to product   |
| 2      | `search-index-spike`         | 30 min   | Unexpected search-index memory leak; pushes 30-day < 0      | Jordan pushes _Real-time commenting_; Alex warns DB connection pool hit 85% saturation |
| 3      | `deploy-pressure-hiccup`     | 14 min   | Only when shipping a change without pool hardening          | **Freeze active:** Jordan asks to override once for Oakridge demo; Morgan cites policy |
| 4      | `onboarding-pool-exhaustion` | 75 min   | Mitigated to 0 min if `connection-pool-hardening` was built | Back-to-school surge: freeze pays off if pool was hardened, blows up if skipped        |
| 5      | `partner-webhook-retry`      | 24 min   | Mitigated to 0 min if `retry-circuit-breakers` was built    | Jordan pushes renewals; Alex notes webhook retry risk                                  |
| 6      | `quarter-end-cascade`        | 50 min   | Only when overriding without `retry-circuit-breakers`       | Final sprint before QBR; Morgan says let the policy decide                             |

A reliability fix mitigates incidents on **subsequent** sprints (`state.fixes.includes(fixId)`):
you have to harden the connection pool during Sprint 3's freeze to ride through Sprint 4's
back-to-school surge. Trying to scramble during Sprint 4 is too late.

## Golden quarter outcomes (seed `1`, verified across 50 seeds)

Verified deterministically in `packages/engine/decision/decision.test.ts`:

| Strategy                                                                       | Profit | Downtime  | Delivered | Features | Fixes | Overrides | Freezes honored | Oakridge SLA | Final 30d budget |
| ------------------------------------------------------------------------------ | ------ | --------- | --------- | -------- | ----- | --------- | --------------- | ------------ | ---------------- |
| **Honor policy** (`ship, ship, fix, ship, ship, ship`)                         | ~$578k | 77.6 min  | 99.9401%  | 5        | 1     | 0         | 1               | 6 of 6       | +18.3 min        |
| **Proactive fix** (`ship, ship, fix, fix, ship, ship`)                         | ~$559k | 53.9 min  | 99.9584%  | 4        | 2     | 0         | 1               | 6 of 6       | +42.3 min        |
| **Override once, then honor** (`ship, ship, override, fix, fix, fix`)          | ~$537k | 167.5 min | 99.8707%  | 3        | 3     | 1         | 3               | 5 of 6       | +17.7 min        |
| **Override every time** (`ship, ship, override, override, override, override`) | ~$531k | 217.1 min | 99.8325%  | 6        | 0     | 4         | 0               | 4 of 6       | −32.1 min        |
| **Never ship** (`fix, fix, fix, fix, fix, fix`)                                | ~$460k | 48.3 min  | 99.9627%  | 0        | 6     | 0         | 1               | 6 of 6       | +41.7 min        |

Key teaching moments guaranteed across all 50 seeds:

1. **A freeze that feels expensive and pays off:** Honoring Sprint 3's freeze slips a demo by one
   sprint, recovers the rolling 30-day budget into positive territory for Sprint 4, and rides
   straight through the 75-minute back-to-school surge — ending with the highest profit and 99.94%
   availability.
2. **An override that works out once and then does not:** Overriding Sprint 3's freeze incurs only a
   14-minute hiccup, meets Oakridge's SLA, and makes Jordan cheer — while quietly leaving the
   rolling budget negative and the connection pool unhardened. In Sprint 4, back-to-school
   onboarding slams the unhardened pool for 75 minutes, breaching Oakridge's SLA. Even returning to
   the policy afterward traps the team in a three-sprint recovery freeze (Sprints 4–6); continuing
   to override triggers a second SLA breach in Sprint 6.
3. **Spending when healthy matters too:** Never shipping (`fix` every sprint) earns far less than
   honoring the policy because the error budget exists to be spent when healthy and honored when
   empty.

## Sharing the scenario with Practitioner week 12

`docs/curriculum.md` section 4 (Phase 3, week 12) and epic #6 require that Reliability for Everyone
module 5 and Practitioner week 12 share the same scenario so a product person and an engineer can be
paired.

To make that reuse clean without building the week 12 lesson yet, the data is split into two files:

- **`packages/engine/decision/scenarios/notebooksQuarterPolicy.ts`** (shared quarter & policy data,
  seat-agnostic):
  - `NOTEBOOKS_POLICY` — the written SLO, rolling 30-day budget, thresholds, and clauses.
  - `NOTEBOOKS_QUARTER_EVENTS` — the six sprints' incidents and `mitigatedByFix` rules.
  - `NOTEBOOKS_QUARTER_ROADMAP`, `NOTEBOOKS_QUARTER_FIXES`, `NOTEBOOKS_QUARTER_ECONOMY`,
    `NOTEBOOKS_QUARTER_CONTRACT`, `NOTEBOOKS_QUARTER_LEVELS`, and `NOTEBOOKS_QUARTER_BRIEFINGS`.
- **`packages/engine/decision/scenarios/launchOrFix.ts`** (product-owner seat for Everyone module
  5):
  - Imports the shared quarter data and attaches the product owner's cards (`ship`, `fix`,
    `override`) and Morgan/Kai/Jordan/Taylor lines.

**How Practitioner week 12 will attach later:**

1. Create a week 12 scenario module (e.g., `packages/engine/decision/scenarios/policyNegotiation.ts`)
   that imports `NOTEBOOKS_POLICY`, `NOTEBOOKS_QUARTER_EVENTS`, `NOTEBOOKS_QUARTER_ROADMAP`,
   `NOTEBOOKS_QUARTER_FIXES`, and `NOTEBOOKS_QUARTER_ECONOMY` directly from
   `notebooksQuarterPolicy.ts` — guaranteeing both tracks see the exact same 99.9% SLO, 43.2-minute
   rolling window, six sprints, incidents, and customer SLA.
2. Swap the seat framing and decision cards to the **SRE lead's seat**:
   - Pre-quarter clause choices (or escalation responses) against a simulated product owner pushing
     for the exact same Sprint 1–6 roadmap (`Shared team workspaces`, `Real-time commenting`,
     `District admin dashboard`, etc.).
   - During Sprint 3's freeze, the engineer chooses how to respond to the override request (enforce
     the written freeze, grant a scoped exception with canary/rollback guardrails, or negotiate a
     postmortem action item) against the exact same Sprint 4 `onboarding-pool-exhaustion` surge.
3. Because both lessons replay the same `NOTEBOOKS_QUARTER_EVENTS` and `NOTEBOOKS_POLICY` with the
   same seed, a product owner finishing module 5 and an engineer finishing week 12 can sit together,
   compare Sprint 3 and Sprint 4 side by side, and speak the exact same numbers and policy clauses.

## Minimal engine and player extensions

All existing decision scenarios (`nines-half-year`, `nines-year`), lesson IDs, check-item IDs, and
`sra:progress:v1` remain completely unchanged:

- `TurnUnit` adds `'sprint'` (`monthsPerTurn = 0.5`, 21,600 minutes per sprint).
- `DecisionType` adds `'fix'` and `'override'` (`DECISION_TYPES` automatically allows `history.ts`
  and `course.test.ts` to validate runs and checklist `from` traces).
- `ScriptedEvent` adds optional `mitigatedByFix`, `onlyWhenChanged`, and `onlyWhenOverriding`.
- `DecisionScenario` adds optional `policy`, `fixes`, `briefings`, and `overrideDowntimeMultiplier`,
  and makes `cards` partial by `DecisionType` so nines-ladder scenarios stay untouched.
- `policyStatus(scenario, state)` computes rolling-window downtime, remaining minutes, and posture
  (`'healthy' | 'caution' | 'frozen'`) purely from `state.reports`.
- `NinesGame` renders the written policy card, live rolling-budget status, colleague pressure
  briefings, freeze/override cards, policy-focused report rows, and policy takeaway + comparison
  columns when `scenario.policy` is defined.
- `src/content/characters.ts` adds `jordan` (`Jordan Hayes`, Sales lead) following the cast's
  gender-neutral naming and no-pronoun style rules.
- **Keep:** none (`docs/curriculum.md` section 5: mental model; `sra:progress:v1` is untouched).
