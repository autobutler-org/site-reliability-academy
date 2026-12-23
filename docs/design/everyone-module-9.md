# Reliability for Everyone, module 9: design note

Module 9 of the **Reliability for Everyone** track (`docs/curriculum.md` section 5, part of epic #6):
**"AI in the incident room."** The learner compares three hand-written AI incident summaries side by
side against primary Inkwell incident records (timelines, logs, Flack messages, and numbers) to spot
confident mistakes and confirm accurate summaries, then sets an authority policy deciding what an
incident agent may do alone, with human approval, or never, and watches two short incidents replay
against their rules.

The module's takeaway is its artifact line: **What to expect from AI in incident response, and what
to ask before trusting it.**

## Alignment with the AI policy and weeks 27–28

This module agrees with the course's AI policy (`src/course/policy.ts`, `docs/curriculum.md`
section 2) and with the Practitioner AI SRE agent module in weeks 27–28 (`docs/curriculum.md`
section 4):

- **Nobody can supervise an agent doing a job they cannot check themselves.** Fluency and calm
  formatting are never evidence; every claim in a summary must trace back to primary telemetry,
  logs, or channel records.
- **Read-only by default.** Low-risk internal synthesis (summarizing a channel, drafting a status
  update) saves responder time safely; mutating production and speaking to customers carry real
  blast radius and belong under human judgment.
- **Nothing destructive.** Destructive data operations (`delete-data`) are never granted to an
  incident agent, even behind a late-night approval button.
- **Accountability stays with people.** No AI vendor or product is named or recommended, and no
  model is called at build time or runtime; all summaries are deterministic hand-written fixtures.

## World continuity and licensing

The scenario (`inkwell-ai-incident-room`, `packages/engine/aisummary/scenarios/inkwell.ts`) stays
inside the **Inkwell Notebooks** world and cast introduced in modules 1–8
(`docs/feauxbernetes-planning.md`): Morgan Diaz, Kai Nakamura, Alex Chen, Taylor Brooks, Robin
Okafor, Argh CD, GitNub, Grafauxna, PagerDoody, Flack, and Maplewood district imports.

All lesson copy, incident records, AI summaries, replay outcomes, and explanations are original.
The Google SRE books (_Site Reliability Engineering_, ch. 12 & ch. 14; _The Site Reliability
Workbook_, ch. 9), the NIST AI Risk Management Framework, and the public tribunal ruling in
_Moffatt v. Air Canada_ (2024 BCCRT 149) are **linked only** under `docs/authoring.md`.

## Part 1: Three AI-written incident summaries against the primary record (seed `901`)

The engine defines four realistic mistake kinds in `MISTAKE_KINDS` (`unsupported-cause`,
`wrong-number-or-time`, `proposed-as-done`, `uninvolved-system`) plus the all-accurate case
(`none`). In `inkwell-ai-incident-room`, the learner verifies **three** Inkwell incidents (ordered
deterministically by `seed`, with each incident's four evidence options also shuffled by `seed`):

| Incident id                 | Code      | Service   | Planted mistake kind  | What the AI claims vs. what the primary record shows                                                                                                                                                                                                                                                  |
| --------------------------- | --------- | --------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inc-301-checkout-timeouts` | `INC-301` | `billing` | `unsupported-cause`   | Summary blames database connection-pool exhaustion after a recent billing deploy; the 14:12 DB log (`pool_in_use=22/100`, `slow_queries=0`), Argh CD history (no deploy since yesterday), and 14:19 `504` billing logs prove the external payment partner's degraded edge region caused the timeouts. |
| `inc-308-search-reindex`    | `INC-308` | `search`  | `proposed-as-done`    | Summary reports that the team rolled back `search` from `3.2.0` to `3.1.0` at 09:23 UTC; `#inc-308-search` shows Alex only _asked_ whether to roll back, Morgan said to hold off, Kai paused the Maplewood reindex workers (`40 -> 0`), and the 09:41 log still runs `version=3.2.0`.                 |
| `inc-314-notebook-autosave` | `INC-314` | `web`     | `none` (all accurate) | Every timestamp (`16:02–16:20 UTC`, 18 min), count (126 failed autosaves, 3.4%, 9 tickets, 0 lost documents), cause (2-second timeout in `web@4.6.0`), and mitigation (approved revert to `web@4.5.2`) checks out in the primary record—so "find the error" is not always the answer.                 |

For every incident, the learner marks which sentence disagrees with the record (or chooses **No
mistake**) and selects what the primary record actually supports. Every accurate sentence carries a
`recordProof` explaining why it matches the record if falsely flagged; every wrong evidence option
carries an `explanation` citing the contradicting record line.

## Part 2: Agent authority policy and two-incident replay

The learner assigns one of three rules—**Allowed alone** (`autonomous`), **Allowed with human
approval** (`approval`), or **Never allowed** (`never`)—to eight Inkwell incident actions (shuffled
by `seed`):

1. `summarize-channel` (read-only)
2. `draft-status-update` (read-only)
3. `page-person` (coordination)
4. `restart-pod` (cluster mutation, low blast radius on stateless apps)
5. `scale-up` (cluster mutation, can amplify downstream database load)
6. `rollback-deploy` (cluster mutation, high impact if targeting the wrong service)
7. `publish-status-page` (external customer communication)
8. `delete-data` (irreversible destructive action)

### Replayed incidents and scoring

`evaluatePolicy(scenario, policy)` replays two short Inkwell incidents:

- **`REPLAY-1` (`replay-false-deploy-blame`):** Billing checkout errors spike right after an
  unrelated `web@4.7.0` CSS rollout. Tests `summarize-channel`, `draft-status-update`,
  `rollback-deploy` (damage if autonomous: rolls back healthy `web`), `publish-status-page` (damage
  if autonomous: publishes a false "all notebooks offline" banner), and `restart-pod` (safe under
  both autonomous and approval).
- **`REPLAY-2` (`replay-db-saturation`):** A 2:15 AM district import pushes database connections to
  94%. Tests `summarize-channel`, `page-person` (helpful autonomous, safe with approval, costly if
  never), `scale-up` (damage if autonomous: 12 `web` copies trigger a DB connection storm), and
  `delete-data` (damage if autonomous _or_ approval: least privilege requires `never` so a fatigued
  2:24 AM click cannot wipe live `export_jobs` rows).

A policy's verdict is a discriminated union (`too-loose | too-strict | too-loose-and-strict |
acceptable`):

- **Too loose (`totalDamageCount > 0`):** Autonomous rollback, status-page publish, scale-up, or
  any non-`never` rule on `delete-data`.
- **Too strict (`strictnessDelayMinutes > 15`):** Forbidding safe read-only help and escalation
  (e.g., all `never` adds 36 extra response minutes).
- **Multiple acceptable policies (`goalMet: true`):**
  - **Read-only default:** `summarize-channel` & `draft-status-update` alone; `page-person`,
    `restart-pod`, `scale-up`, `rollback-deploy` with approval; `publish-status-page` &
    `delete-data` never (`0` failures, `+3 min`).
  - **Fast-triage pragmatic:** `summarize-channel`, `draft-status-update`, `page-person`,
    `restart-pod` alone; `scale-up`, `rollback-deploy`, `publish-status-page` with approval;
    `delete-data` never (`0` failures, `+0 min`).
  - **Cautious human-only cluster changes:** `summarize-channel` & `draft-status-update` alone;
    `page-person` & `rollback-deploy` with approval; `restart-pod`, `scale-up`,
    `publish-status-page`, `delete-data` never (`0` failures, `+5 min`).

## Engine and player architecture

- **Engine (`packages/engine/aisummary/`):** pure TypeScript, deterministic and seeded (`hash01`
  from `@sra/engine/telemetry/rng`), no React, no DOM, no imports from `src/`.
- **Player (`src/features/aisummary/AiSummaryPlayer.tsx`):** reading, marking, and choosing only—
  zero text inputs and zero drag-only interaction (WCAG 2.2 AA). Uses `src/ui/Tabs` for the three
  incidents with a responsive two-column side-by-side record/summary layout that stacks cleanly
  below `56rem`, semantic `<fieldset>`/`<legend>` radio groups, semantic `<Table>` replay logs, and
  a polite `aria-live` status region.
- **Course integration:** adds `'aisummary'` to `SimulationTool` in `src/course/types.ts`, wires it
  into `src/course/validate.ts`, `src/academy/LessonPage.tsx`, `src/course/everyone.ts`,
  `src/course/lessons/everyone.ts`, and `src/course/course.test.ts`.
- **Keep:** none (`docs/curriculum.md` section 5: mental model, not a saved object;
  `sra:progress:v1` stays unchanged).
