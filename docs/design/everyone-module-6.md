# Reliability for Everyone, module 6: design note

Module 6 of the **Reliability for Everyone** track (`docs/curriculum.md` section 5, part of epic #6):
**"In the incident room."** The learner plays the same Inkwell Notebooks incident twice on the Paper
Wheel of Misfortune (`packages/engine/wheel/` and `src/features/wheel/`), first as **Customer
Liaison** and then as **Communications Lead** (or starts with either seat and is offered the other
as soon as the first reaches its goal).

The module's takeaway is its artifact line: **Severity, roles, and status updates that help.**

## Shared incident: `INC-204` (continuity with Module 7 and Practitioner week 16)

Module 6 introduces a third Wheel of Misfortune incident, **`notebooks-export-outage`**
(`INC-204`, seed `403`, SEV-2), without modifying the two existing toolkit incidents
(`search-timeout-storm` and `billing-renewal-freeze`) or their golden tests.

- **Same incident as Module 7 ("Afterwards"):** `INC-204` is the exact May 12 Inkwell Notebooks
  outage whose draft postmortem Module 7 (`notebooks-export-postmortem`,
  `docs/design/everyone-module-7.md`) examines—without requiring any change to Module 7. A learner
  playing through the track lives through the May 12 outage in Module 6 as Customer Liaison and
  Communications Lead, then opens its postmortem and Q3 follow-through plan in Module 7:
  - **10:14 UTC:** Argh CD synced a configuration change raising the PDF export worker limit from 4
    to 40 across all regions.
  - **10:18 UTC:** Maplewood Unified started a 1,200-notebook batch PDF export ahead of spring exam
    week, filling the database connection pool shared with live document saves.
  - **10:19–10:26 UTC:** Roughly 6,400 active writers hit `"Could not save — try again"` while
    server crash graphs stayed green (`0` crashes, `38%` CPU) because alerts watched crashes instead
    of save failures. Support lead Taylor Brooks flagged `#platform` at 10:26 UTC. Previously stored
    notebooks remained intact, reading still worked, and open browser tabs preserved unsaved local
    drafts unless closed.
  - **10:34–10:52 UTC:** Morgan Diaz held Incident Commander in `#inc-204-notebook-saves` while Kai
    Nakamura traced the pool lockup and prepared the GitNub/Argh CD revert PR (`40 → 4` workers).
  - **11:06 UTC:** Connections drained and live saves returned to `99.98%` after 47 minutes and 180
    support tickets, with postmortem `INC-204` opened.
- **Incident events separated from role choices for Practitioner week 16:** The role-agnostic
  timeline facts live in `packages/engine/wheel/scenarios/notebooksExportEvents.ts`
  (`NOTEBOOKS_EXPORT_INCIDENT` and `NOTEBOOKS_EXPORT_EVENTS: readonly IncidentEvent[]`), referenced by
  each node's `eventId` in `packages/engine/wheel/scenarios/notebooksExportOutage.ts` and checked by
  `validateScenario`. Role-specific views (`LIAISON_NODES` and `COMMS_NODES`) attach separately onto
  those shared nodes, so Practitioner week 16 can later attach `'commander'` and `'ops'` views onto
  the exact same incident events and pair a product person with an engineer on `INC-204`.
  Week 16 has since attached: see [`week-16-incident-management.md`](week-16-incident-management.md).

All lesson material is original. _Site Reliability Engineering_ (ch. 14), _The Site Reliability
Workbook_ (ch. 9), PagerDuty's Incident Response Documentation, and AWS's February 28, 2017 S3
service disruption summary are **linked only** under the licensing rules in `docs/authoring.md`.

## What each role sees and practices (fixed seed `403`)

Both roles experience the same four shared beats (`ev-onset`, `ev-coordination`, `ev-mitigation`,
`ev-recovery`) from their own seats, seeing customers writing in (`customer`), an engineer too busy
to answer (`kai` in `#inc-204-notebook-saves`), an executive asking for an ETA (`VP of Product` in
`#exec-updates`), misleading infrastructure graphs alongside customer save failures (`metric`), and
the live `status.inkwell.example` banner (`status`). Nothing is typed; status updates are chosen
from candidate options, and **Pause** freezes the simulated clock and timed hints throughout.

| Beat                              | Customer Liaison (`liaison`)                                                                                                          | Communications Lead (`comms`)                                                                                                                                                                        | What the choices teach                                                                                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start` (`ev-onset`)              | Call severity when crash graphs are green (`0` crashes, `38%` CPU) and the DB pool bar is `100%` red, while 6,400 writers cannot save | Confirm SEV-2 scope through IC Morgan vs. leaving `status.inkwell.example` green at SEV-3 or DMing Kai directly                                                                                      | **Severity from customer impact:** neither calm crash charts (under-calling SEV-3) nor a scary red DB bar (over-calling SEV-1) decides severity                             |
| `coordinate` (`ev-coordination`)  | Route the VP's ETA demand and teachers' tab-closing hazard through IC Morgan vs. DMing Kai or promising a 10-minute ETA               | Brief the VP with verified SEV-2 scope and a 15-minute cadence vs. promising a 10-minute ETA or tagging Kai in `#exec-updates`                                                                       | **Roles and cadence:** routing through the Incident Commander protects the responder so mitigation finishes faster; firm update cadence beats an ETA nobody can keep        |
| `mitigate` (`ev-mitigation`)      | Send plain keep-tabs-open guidance (or sync with Taylor and Robin) vs. forwarding raw DB-pool jargon or staying silent until green    | Choose the public `status.inkwell.example` update: plain Degraded update with keep-tabs-open guidance (or synced with Support) vs. **raw technical jargon**, **silence**, or **blaming an engineer** | **Status updates that help:** every wrong candidate teaches a distinct failure mode (fake ETA, unusable technical detail, silence, blame) and recovers cleanly via a detour |
| `post-mitigation` (`ev-recovery`) | Send Maplewood a plain, blameless closing summary vs. blaming an engineer or closing with `"All fixed!"`                              | Publish a blameless Resolved summary naming the 47m impact, shared export pool cause, and safeguards vs. blaming an engineer or flipping to green silently                                           | **Mitigation without explanation isn't done:** closing silently lands on `mitigated-only` (`goalMet === false`)                                                             |

### Scoring and culture checks

Minimal engine extensions in `packages/engine/wheel/`:

- Added `'interrupted-responder'` and `'unhelpful-comms'` to `CultureKind` so interrupting a busy
  responder (`-15` pts plus extra elapsed minutes) and sending unusable jargon or staying silent
  (`-10` pts) carry explicit scorecard notes alongside existing `'escalated-well'`,
  `'asked-for-help'`, `'blameless-comms'`, `'blameful-comms'`, and `'unverified-speculation'`.
- Added optional `events?: readonly IncidentEvent[]` on `WheelScenario` and optional `eventId?: string`
  on `WheelNode`, validated in `validateScenario` without changing any existing scenario or golden test.

Golden paths on fixed seed `403`:

- **Golden path (`liaison` and `comms`):** 10 simulated minutes (`timePenalty = 10`), `0` hints,
  `+40` culture points → **`130` pts**, `isGoalMet === true` (with a second valid mitigation route
  pairing with Support/Comms taking 11m → `129` pts).
- **Interrupted responder + promised ETA path (`liaison`: 20m, `90` pts; `comms`: 18m, `82` pts):**
  records both `'interrupted-responder'` and `'unverified-speculation'`, costs extra simulated
  minutes, and still recovers cleanly to a resolved goal state so mistakes teach without soft-locking.

## Player and course integration

- **Two-role flow (`src/features/wheel/WheelPlayer.tsx`):** tracks completed roles per incident in
  component session state only (no new `localStorage` key), marks completed roles with a `Goal met`
  badge in the role picker, shows multi-role progress (`1 of 2 roles complete` / `All 2 roles
complete`), and offers a direct `Play as <next role>` action once the first role meets its goal.
- **Course wiring:** adds `'wheel'` to `SimulationTool` in `src/course/types.ts`, validates it in
  `src/course/validate.ts`, renders `WheelPlayer` in `src/academy/LessonPage.tsx`, registers lesson
  `in-the-incident-room` in `src/course/lessons/everyone.ts` and `src/course/everyone.ts` (completing
  all nine numbered Reliability for Everyone modules 1–9), and traces checklist `from` references in
  `src/course/course.test.ts`.
- **Keep:** none (`docs/curriculum.md` section 5: mental model, not a saved object;
  `sra:progress:v1` stays unchanged).
