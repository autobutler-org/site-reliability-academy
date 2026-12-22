# Reliability for Everyone, module 7: design note

Module 7 of the **Reliability for Everyone** track (`docs/curriculum.md` section 5, part of epic #6):
**"Afterwards."** The learner reads a complete draft postmortem from an **Inkwell Notebooks**
incident, marks the five sentences that blame a person or team, picks blameless rewrites that keep
the operational facts intact, and ranks the postmortem's action items against the following
quarter's product roadmap under limited engineering capacity.

The module's takeaway is its artifact line: **Blamelessness, and why follow-through is a product
decision.**

## Self-contained incident (independent of module 6)

Module 6 ("In the incident room") is not built yet, so module 7 cannot assume the learner played a
particular incident. Instead, the postmortem (`INC-204`, `packages/engine/postmortem/scenarios/notebooks.ts`)
tells its own complete story on **Inkwell Notebooks** using the existing Inkwell world and cast
(Morgan Diaz, Kai Nakamura, Alex Chen, Taylor Brooks, Jordan Hayes, Robin Okafor; Argh CD and
GitNub; Maplewood Unified and Oakridge school districts):

- **What happened:** Ahead of spring exam week, a configuration change raised the batch PDF export
  worker limit from 4 to 40 and rolled out to all regions at once through Argh CD with no automated
  range check or canary stage.
- **Customer impact:** When Maplewood Unified triggered a 1,200-notebook export at 10:18 UTC,
  background export workers exhausted the database connection pool shared with live document saves,
  leaving ~6,400 active writers unable to save for 47 minutes (10:19–11:06 UTC) and generating 180
  support tickets.
- **Detection and recovery:** Paging rules watched crashed copies rather than customer save errors,
  so Support lead Taylor Brooks flagged the outage in `#platform` eleven minutes after errors began.
  Rolling back the config change restored normal save latency by 11:06 UTC.

All material is original. The Google SRE books (_Site Reliability Engineering_, ch. 15, and _The
Site Reliability Workbook_, ch. 10), Etsy's _Blameless PostMortems and a Just Culture_, and
GitHub's October 21, 2018 post-incident analysis are **linked only** under the licensing rules in
`docs/authoring.md`.

## Part 1: Find and rewrite blaming sentences (seed `701`)

The draft postmortem spans all six real sections (**Summary**, **Customer impact**, **Timeline**,
**Contributing factors**, **What went well**, and **Proposed action items**). Nineteen prose
sentences live across the first five sections: 14 clean factual sentences (each carrying a
one-sentence `cleanReason` shown if mistakenly marked) and **5 planted blaming sentences**:

| Sentence id | Section              | Blaming pattern planted                                            | Core fact preserved in the good rewrite                                                        |
| ----------- | -------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `sum-2`     | Summary              | "Alex Chen carelessly raised the PDF export worker limit..."       | Limit jumped 4 → 40 with no automated range check or load test on the shared pool              |
| `tl-3`      | Timeline             | "Kai Nakamura missed the spike in save errors for eleven minutes"  | Eleven-minute detection gap because alerts watched server crashes instead of save failures     |
| `tl-5`      | Timeline             | "Morgan Diaz delayed the rollback for twelve minutes by insisting" | Twelve-minute rollback delay caused by missing one-click revert and unclear runbook thresholds |
| `cf-1`      | Contributing factors | "Alex Chen pushed... instead of being careful enough"              | Pipeline applied config to all regions simultaneously with no canary or limit validation       |
| `cf-3`      | Contributing factors | "Engineers on the Notebooks team cut corners last year"            | Launch-era shared database pool had no isolation limit as school-district batch exports grew   |

Once all five blaming sentences are marked cleanly (zero false positives), each unlocks four
deterministically shuffled rewrite candidates: one `good` blameless rewrite and three instructive
wrong candidates (`RewriteFlaw` in `packages/engine/postmortem/types.ts`), each with a one-sentence
explanation:

| Flaw id              | Label                             | Why it misses                                                                        |
| -------------------- | --------------------------------- | ------------------------------------------------------------------------------------ |
| `blame-shifted`      | Blame moved to someone else       | Faults a reviewer, Support, on-call, platform, or Sales instead of fixing the system |
| `passive-hides-fact` | Passive voice hides what happened | Uses vague phrasing ("an issue occurred") that obscures the causal mechanism         |
| `drops-the-fact`     | Drops the concrete fact           | Sounds polite while deleting the operational detail needed to prevent a repeat       |

## Part 2: Rank action items against the Q3 roadmap (seed `701`)

The team has **10 engineering weeks** in Q3 (`quarterCapacityWeeks: 10`). The combined backlog holds
four postmortem action items (totaling 10 weeks) and four Q3 roadmap features (totaling 10 weeks).
Items are funded in strict priority order from rank `#1` downward until the next item would exceed
10 weeks; everything at or below the capacity cut-off line defers to next quarter.

| Item id                 | Kind            | Cost  | Role in Q3 simulation                                                             |
| ----------------------- | --------------- | ----- | --------------------------------------------------------------------------------- |
| `ai-isolate-pool`       | Action item     | 2 wks | Prevents Month 1 back-to-school export surge from starving live saves             |
| `ai-config-guardrails`  | Action item     | 2 wks | Prevents Month 2 peak-hour config rollout from hitting all regions at once        |
| `ai-save-sli-alert`     | Action item     | 1 wk  | Cuts incident detection from 11 min to 2 min (shortens outages, does not prevent) |
| `ai-rewrite-exporter`   | Action item     | 5 wks | Also isolates exports, but duplicates pool isolation at 2.5× the cost             |
| `feat-district-sso`     | Roadmap feature | 3 wks | Committed fall renewal milestone for Maplewood & Oakridge ($240k at stake)        |
| `feat-offline-drafts`   | Roadmap feature | 2 wks | Top-requested growth feature protecting unsaved edits                             |
| `feat-comment-mentions` | Roadmap feature | 2 wks | High-demand collaboration feature for teams and schools                           |
| `feat-custom-themes`    | Roadmap feature | 3 wks | Nice-to-have cosmetic polish with no Q3 deadline                                  |

### Following-quarter outcomes (verified deterministically on seed `701`)

`simulateQuarter(scenario, backlogOrder, seed)` plays three months — Month 1 (August back-to-school
export surge), Month 2 (September peak-hour config rollout), and Month 3 (October renewals and
business review) — and evaluates the goal state (**0 repeat outages**, **committed renewal shipped**,
and **at least 2 roadmap features shipped**):

- **Doing none of the action items** (`4 features = 10 wks`): all features ship, **but** both the
  export-pool outage (51 min) and the all-region config outage (31 min) recur (`82` total outage
  minutes) → `incident-recurred`.
- **Doing all of the action items** (`4 action items = 10 wks`): zero repeat outages, **but** zero
  roadmap features ship and the committed district renewal slips → `committed-feature-slipped`.
- **Detection-only alert** (`ai-save-sli-alert` + features): cuts outage duration compared to doing
  nothing, **but** both outages still recur because detection does not fix the cause →
  `incident-recurred`.
- **Gold-plated rewrite** (`ai-rewrite-exporter` + `ai-config-guardrails` + `feat-district-sso`):
  prevents outages and keeps renewal on time, **but** only 1 feature ships all quarter because the
  5-week rewrite starved the roadmap → `roadmap-starved`.
- **Multiple acceptable plans (`goal-met`):**
  - `ai-isolate-pool` (2) + `ai-config-guardrails` (2) + `ai-save-sli-alert` (1) +
    `feat-district-sso` (3) + `feat-offline-drafts` (2) = **10 wks** (zero repeats, fast alerts,
    renewal + offline drafts).
  - `ai-isolate-pool` (2) + `ai-config-guardrails` (2) + `ai-save-sli-alert` (1) +
    `feat-district-sso` (3) + `feat-comment-mentions` (2) = **10 wks** (zero repeats, fast alerts,
    renewal + `@mentions`).
  - `ai-isolate-pool` (2) + `ai-config-guardrails` (2) + `feat-district-sso` (3) +
    `feat-custom-themes` (3) = **10 wks** (zero repeats, renewal + themes, with a note to add
    save-error alerts next quarter).

## Engine and player architecture

- **Engine (`packages/engine/postmortem/`):** pure TypeScript, deterministic and seeded (`hash01`
  from `@sra/engine/telemetry/rng`), no React, no DOM, no imports from `src/`. Guarantees across
  seeds that the starting backlog never starts in a goal-met state.
- **Player (`src/features/postmortem/PostmortemPlayer.tsx`):** marking, choosing, and ordering only
  — zero text inputs and zero drag-only interaction (WCAG 2.2 AA, including 2.5.7 Dragging
  Movements). Postmortem sections render as semantic `<article>`/`<section>` landmarks with native
  checkbox labels so screen readers read every sentence naturally; backlog items use **Move up**,
  **Move down**, and a direct **Rank** `<select>` with a polite `aria-live` announcement region.
- **Course integration:** adds `'postmortem'` to `SimulationTool` in `src/course/types.ts`, wires it
  into `src/course/validate.ts`, `src/academy/LessonPage.tsx`, and `src/course/course.test.ts`
  (tracing checklist `from` references to sentence IDs, rewrite flaw IDs, backlog item IDs, `marks`,
  `rewrites`, `roadmap`, or `goal`).
- **Keep:** none (`docs/curriculum.md` section 5: mental model, not a saved object;
  `sra:progress:v1` stays unchanged).
