# Reliability for Everyone, module 3: design note

Module 3 of the **Reliability for Everyone** track (`docs/curriculum.md` section 5, part of epic #6):
**"Reliability from the customer's seat."** The learner sits in the product-owner seat for
**Inkwell Notebooks**, sorts four user journeys by how much they matter to customers, and picks one
plain-words measurement for each journey — learning to spot the tempting wrong numbers that look
green while customers hurt.

The module's takeaway is its artifact line: **SLIs, in plain words**.

## Attribution and licensing

The core two-step exercise — listing and prioritizing critical user journeys, then choosing
good-over-valid Service Level Indicators (SLIs) measured as close to the user as practical — is
adapted from Google's **The Art of SLOs** workshop
([sre.google/resources/practices-and-processes/art-of-slos](https://sre.google/resources/practices-and-processes/art-of-slos/)),
published by Google under the **Creative Commons Attribution 4.0 International (CC BY 4.0)**
license. What was adapted: the workshop's "critical user journeys → SLI specification → vantage
point" workflow, reshaped into an interactive, browser-only, plain-English exercise for
**Inkwell Notebooks** with tempting wrong candidates for the four common SLI anti-patterns.

The Google SRE books (_Site Reliability Engineering_, ch. 4, and _The Site Reliability Workbook_,
ch. 2) are **linked only** as further reading under their CC BY-NC-ND terms (`docs/authoring.md`).

## How it connects modules 2 and 4

Modules 2, 3, and 4 form one continuous product-owner arc on **Inkwell Notebooks** (50,000 paying
subscribers, collaborative writing app):

- **Module 2** (`how-reliable-is-enough`): teaches _how much_ reliability to buy and why 100% is
  the wrong target.
- **Module 3** (`customer-journeys-to-slis`): teaches _what_ to measure before picking a target —
  starting from customer journeys and plain-words SLIs rather than server metrics.
- **Module 4** (`spending-the-error-budget`): turns an SLI + target into a quarterly error budget
  spent on planned launches, migrations, and unexpected incidents.

Setting targets and budgets stays out of scope here so the learner builds a clear habit first:
**agree on the customer journey and the indicator before arguing about nines.**

## The Inkwell Notebooks user journeys (seed `301`)

Four user journeys with unambiguous customer-impact priority (`packages/engine/journeys/scenarios/notebooks.ts`):

| Rank | Journey id           | Title                           | Why it sits here                                                                                    | Good measurement (plain words)                                                                                     |
| ---- | -------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 1    | `write-and-save`     | Write and save a document       | Core promise of Notebooks; tens of thousands of saves/hour; failed saves lose real customer work    | Share of save requests that succeed within 1 second, measured at the front door where customer traffic arrives     |
| 2    | `checkout-subscribe` | Upgrade or renew a subscription | Direct revenue and school-district renewals; fewer events/hour than saves, but failures lose buyers | Share of checkout attempts that finish with a confirmed receipt within 2 seconds, measured at the load balancer    |
| 3    | `search-notes`       | Search across your notebooks    | Important daily workflow, but writers can still browse folders without losing drafts or revenue     | Share of search queries that return matching results within 500 milliseconds, measured at the customer-facing edge |
| 4    | `export-archive`     | Export a full account backup    | Occasional background task (a few times a year); non-urgent and easily retried later                | Share of requested backups that deliver a complete, downloadable archive within 10 minutes                         |

For seed `301`, the seeded shuffle (`hash01` from `@sra/engine/telemetry/rng`) presents the journeys
starting as `checkout-subscribe`, `search-notes`, `export-archive`, `write-and-save` (none in its
canonical slot) and shuffles each journey's four candidates deterministically so the right answer
appears in different positions.

## The four tempting wrong measurement traps

Every flawed candidate is tagged with a discriminated-union `CandidateFlaw` (`FLAW_CATALOG` in
`packages/engine/journeys/model.ts`) so the engine names the trap and explains each miss in a
single plain sentence:

| Flaw id              | Label                       | Examples in Inkwell Notebooks                                                               | Why it misleads                                                                |
| -------------------- | --------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `server-side`        | Server-side number          | Editor CPU < 70%, billing copy restarts, search server RAM < 80%                            | Customers never feel machine internals; servers can look calm while saves fail |
| `average-hides-tail` | Average hides the slow tail | Mean save time < 500 ms, mean search time < 300 ms, average backup ZIP time < 2 min         | Fast requests pull the average down while unlucky or heavy users time out      |
| `blind-vantage`      | Measured behind the failure | Saves counted inside the editor app, payments inside billing, jobs inside the export worker | Traffic dropped at the load balancer or web front door never gets counted      |
| `too-rare`           | Too rare to signal trouble  | Annual school-district wire-transfer invoices, monthly index rebuilds, data-center power    | Too few events occur to warn you when everyday customer traffic breaks         |

Each journey carries one good SLI and three flawed candidates, with all four traps represented three
times across the scenario. Following "do the thing, then name the thing," candidate cards stay in
plain words until checked; picking a good measurement then reveals its SRE phrasing (e.g.,
_"Availability + latency SLI, measured at the load balancer"_).

## Engine and player architecture

- **Engine (`packages/engine/journeys/`):** pure TypeScript, deterministic and seeded, no React, no
  DOM, no imports from `src/`. Exposes `startJourneys`, `reduceJourneys`, `evaluateJourneys`,
  `allJourneysPicked`, `canonicalJourneyOrder`, `FLAW_CATALOG`, and the scenario registry
  (`packages/engine/journeys/scenarios/`).
- **Player (`src/features/journeys/JourneysPlayer.tsx`):** sorting and choosing only — no text
  inputs anywhere. Every journey card provides **Move up**, **Move down**, and a direct **Rank**
  `<select>` plus a polite `aria-live` status region announcing each move. There is no drag-only
  interaction (WCAG 2.2 AA, including 2.5.7 Dragging Movements), and no new dependency is added.
- **Course integration:** adds `'journeys'` to `SimulationTool` in `src/course/types.ts`, wires it
  into `src/course/validate.ts`, `src/academy/LessonPage.tsx`, and `src/course/course.test.ts`
  (tracing checklist `from` references to `<scenario>/<journeyId | flawId | ranking | goal>`).
- **Keep:** none (`docs/curriculum.md` section 5: mental model, not a saved object;
  `sra:progress:v1` stays unchanged).
