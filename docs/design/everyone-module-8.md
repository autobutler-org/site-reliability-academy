# Reliability for Everyone, module 8: design note

Module 8 of the **Reliability for Everyone** track (`docs/curriculum.md` section 5, part of epic #6):
**"Working with SRE."** The learner steps into Inkwell's half-year planning and quarterly health
review: first matching three distinct Inkwell teams to the right SRE engagement model under a
strict SRE capacity budget, and then reading Billing & Checkout's Q2 on-call health report, seeing
repetitive toil translated into engineer-weeks and quarterly dollars, and choosing what to ask SRE
and engineering for and what to offer as the product or business partner.

The module's takeaway is its artifact line: **What to ask for and what to offer.**

## World continuity and licensing

The scenario (`inkwell-sre-engagement`, `packages/engine/engagement/scenarios/inkwell.ts`) stays
inside the **Inkwell Notebooks** world and cast introduced in modules 1–7 (`docs/feauxbernetes-planning.md`):
Morgan Diaz (SRE team lead), Kai Nakamura (Senior SRE), Alex Chen (software engineer on Billing &
Checkout), Jordan Hayes (Sales lead), Argh CD, Grafauxna, and the Oakridge & Maplewood school
district SLAs.

All lesson text, team scenarios, health report numbers, and explanations are original. The Google
SRE books (_The Site Reliability Workbook_, ch. 8 & ch. 18; _Site Reliability Engineering_, ch. 5 &
ch. 11) and GitLab's January 31, 2017 database outage postmortem are **linked only** as further
reading under `docs/authoring.md`.

## Part 1: Engagement models under scarce SRE capacity (seed `801`)

Four real-world SRE engagement models are presented in plain words (`ENGAGEMENT_MODEL_CATALOG` in
`packages/engine/engagement/model.ts`), with explicit SRE capacity unit costs against a **4-unit**
half-year SRE capacity limit (`sreCapacityUnits: 4`):

| Model id       | Plain-words label     | Capacity cost | What it means                                                                |
| -------------- | --------------------- | ------------- | ---------------------------------------------------------------------------- |
| `embedded`     | Embedded SRE          | 3 units       | Dedicated SRE sits with the team, shares the pager, and engineers down toil  |
| `consulting`   | Consulting / review   | 2 units       | Time-boxed 4–6 week review of SLOs, alerts, or architecture, then hands back |
| `platform`     | Shared platform       | 1 unit        | Team adopts Inkwell's self-service Argh CD pipelines and Grafauxna templates |
| `self-managed` | Self-managed (no SRE) | 0 units       | Product team builds and runs its own service with no SRE engagement          |

### The three Inkwell teams

Each team is described by facts a manager would actually hold (maturity, team size, deploy cadence,
weekly & out-of-hours pages, and % of the week lost to manual toil), with a clear **best fit** and
a realistic **tempting misfit**:

| Team id            | Team & service           | Manager facts                                                                         | Best fit           | Tempting misfit  | Why the tempting misfit fails over two quarters                                                         |
| ------------------ | ------------------------ | ------------------------------------------------------------------------------------- | ------------------ | ---------------- | ------------------------------------------------------------------------------------------------------- |
| `billing-checkout` | Billing & Checkout       | Mature (3+ yr), strict SLAs, 8 eng, 12 deploys/wk, 9 pages/wk (5 OOH), 42% toil       | `embedded` (3)     | `consulting` (2) | 6-week advisory deck sits unbuilt because 42% active toil leaves no time to execute; pages climb ~11/wk |
| `notebooks-web`    | Notebooks Web & Search   | Mature stateless (2+ yr), 10 eng, 16 deploys/wk, 4 pages/wk (1 OOH), 28% toil         | `platform` (1)     | `embedded` (3)   | Spends 3 of 4 SRE units hand-maintaining standard stateless plumbing the shared platform solves for 1   |
| `templates-beta`   | Classroom Templates Beta | Brand-new prototype (6 wk, 200 pilot users), 3 eng, 20 deploys/wk, 1 page/wk, 8% toil | `self-managed` (0) | `embedded` (3)   | Hardens configs that get thrown away after pivots, halves velocity, and burns 3 of 4 scarce SRE units   |

### Capacity limit enforcement

Because Inkwell has **4 SRE capacity units**, the optimal allocation (`embedded` 3 + `platform` 1 +
`self-managed` 0 = **4 units**) fits cleanly, while attempting to grant `embedded` to two or three
teams (`6` or `9` units) or combining `embedded` + `consulting` (`5` units) returns a discriminated
`status: 'over-capacity'` evaluation explaining why SRE headcount must be matched to the services
that need it most. Every team's tempting misfit can also be tested within capacity (e.g.
`consulting + platform + self-managed = 3`, `platform + embedded + self-managed = 4`,
`self-managed + platform + embedded = 4`) so the learner watches Q1 and Q2 play out deterministically
for seed `801`.

## Part 2: On-call health report, toil as cost, and asks vs. offers

The learner reviews **Billing & Checkout's Q2 (12-week) on-call health report** for an 8-engineer
team (**96 total engineer-weeks**, valued at **$4,000 per engineer-week** = **$384,000/quarter**):

- **Pages per weekly shift:** `12.0` (`144` total pages across 12 shifts; healthy benchmark `≤ 2/shift`).
- **Actionable share:** `33%` actionable (`48` pages) vs. `67%` non-actionable noise (`96` pages;
  healthy benchmark `≥ 80%`).
- **Out-of-hours share:** `54%` (`78` of `144` pages hit nights or weekends; healthy benchmark `≤ 25%`).
- **Toil vs. 50% ceiling (shown as money):** `60` of `96` engineer-weeks (**62.5%**, **$240,000/quarter**),
  exceeding the **50% SRE ceiling** (`48` engineer-weeks) by **12 engineer-weeks ($48,000)** and leaving
  only `36` engineer-weeks (`37.5%`, `$144,000`) for features and reliability engineering:
  - Manual district invoice & coupon reconciliations: `22` eng-wks (`$88,000`)
  - Hand-retrying stuck payment provider webhooks: `18` eng-wks (`$72,000`)
  - Manual deploy and database-failover checklists: `12` eng-wks (`$48,000`)
  - Sorting through non-actionable pages and false alarms: `8` eng-wks (`$32,000`)
- **Pager rotation balance:** Alex Chen carried **6 of 12 shifts (50%)** (74 pages, 42 out-of-hours),
  Sam Rivera 3 (25%), Casey Park 2 (17%), Devon Patel 1 (8%) — exposing a severe hero dependency.

### Asks and offers (five helpful, four harmful traps)

Options are split into **What to ask SRE & Engineering for** (5 choices) and **What to offer as the
product or business partner** (4 choices), deterministically shuffled by `seed`:

| Option id                   | Side  | Kind    | Role / Trap                                                                     |
| --------------------------- | ----- | ------- | ------------------------------------------------------------------------------- |
| `ask-prune-alerts`          | Ask   | Helpful | Delete/downgrade the 96 non-actionable pages and page only on SLO burn          |
| `ask-automate-toil`         | Ask   | Helpful | Automate invoice reconciliations & stuck webhooks to get toil well under 50%    |
| `ask-rebalance-rotation`    | Ask   | Helpful | Document runbooks and onboard the full team to remove the 50% load on Alex Chen |
| `ask-add-alert`             | Ask   | Harmful | `add-alert`: low-level server alerts worsen alert fatigue and night wake-ups    |
| `ask-try-harder`            | Ask   | Harmful | `try-harder`: blaming effort ignores systemic overload and accelerates burnout  |
| `offer-roadmap-capacity`    | Offer | Helpful | Protect dedicated next-quarter roadmap time so engineers can build automation   |
| `offer-error-budget-policy` | Offer | Helpful | Co-sign an SLO & error budget policy that honors the 50% toil ceiling           |
| `offer-hire-hero`           | Offer | Harmful | `hire-hero`: rewarding heroics entrenches a single point of failure             |
| `offer-freeze-all-changes`  | Offer | Harmful | `freeze-all`: chasing zero pages stalls revenue while manual toil keeps running |

Selecting all five helpful options with zero harmful choices achieves Part 2 (`goalMet: true`),
projecting pages down from `12` to `2.0/shift`, toil down from `62.5%` to `27.1%` (**34 engineer-weeks /
$136,000 recovered per quarter**), and maximum individual rotation share down from `50%` to `17%`.

## Engine and player architecture

- **Engine (`packages/engine/engagement/`):** pure TypeScript, deterministic and seeded (`hash01`
  from `@sra/engine/telemetry/rng`), no React, no DOM, no imports from `src/`. Discriminated unions
  encode `EngagementEvaluation` (`incomplete | over-capacity | simulated`), `ResponseOption`
  (`helpful | harmful`), and `ResponseOptionFeedback`.
- **Player (`src/features/engagement/EngagementPlayer.tsx`):** reading and choosing only (radio
  cards, checkboxes, buttons — zero text inputs). Renders three real semantic `<Table>` components
  (`src/ui/Table`, with `<caption>`, `<th scope="col">`, and `<th scope="row">`) for the health
  summary, toil cost breakdown, and pager rotation, plus an accessible hand-rolled SVG toil-vs-ceiling
  chart wrapped in `<figure>` with a plain-English `<figcaption>` text equivalent and `role="img"`
  `aria-label` (WCAG 2.2 AA).
- **Course integration:** adds `'engagement'` to `SimulationTool` in `src/course/types.ts`, wires it
  into `src/course/validate.ts`, `src/academy/LessonPage.tsx`, and `src/course/course.test.ts`.
- **Keep:** none (`docs/curriculum.md` section 5: mental model, not a saved object;
  `sra:progress:v1` stays unchanged).
