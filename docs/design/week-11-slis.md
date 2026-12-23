# Week 11: SLIs from user journeys: design note

Week 11 of the Practitioner track (`docs/curriculum.md` section 4, Phase 3, part of epic #9):
**"SLIs from user journeys. Request-based and window-based. Where to measure."** It is the one
Phase 3 week that runs in the browser only. The activity is the Art of SLOs workshop, adapted:
journeys → SLIs → SLOs for a fictional product. The artifact is **SLI specifications**.

## Attribution and licensing

The exercise is adapted from Google's **The Art of SLOs** workshop
([sre.google/resources/practices-and-processes/art-of-slos](https://sre.google/resources/practices-and-processes/art-of-slos/)),
published by Google under the **Creative Commons Attribution 4.0 International (CC BY 4.0)**
license. What was adapted:

- the workshop's order of work, from user journeys to SLIs to SLOs for a made-up product;
- its menu of SLI types, of which this week uses availability, latency, freshness and correctness;
- its split between an **SLI specification** (what matters to the user) and an **SLI
  implementation** (how it is measured), and its list of places an SLI can be measured from, with
  what each costs;
- the form the Keep is written in.

The workshop's own product, its journeys, its slides and its handbook text are not reproduced.
Inkwell Publish, its journeys, its failures and every sentence of feedback are original. The
"what it misses" line on the form is this course's addition.

The terms **request-based** and **window-based** are Google Cloud's
([Concepts in service monitoring](https://docs.cloud.google.com/stackdriver/docs/solutions/slo-monitoring)),
linked as reading. _The Site Reliability Workbook_ chapters 2 and 3 are **linked only**, under
their CC BY-NC-ND terms (`docs/authoring.md`).

## Two lessons, not one lesson with two steps

A `Lesson` has one `do`, and a simulation `do` names one tool and one scenario
(`src/course/types.ts`). The week needs two tools, so the week 11 unit has **two lessons**, and the
`Lesson` shape is unchanged:

| Order | Lesson id                 | Title                   | Tool       | Scenario               | Keep               |
| ----- | ------------------------- | ----------------------- | ---------- | ---------------------- | ------------------ |
| 1     | `slis-from-user-journeys` | SLIs from user journeys | `journeys` | `publish-sli-specs`    | SLI specifications |
| 2     | `sli-to-slo-target`       | From an SLI to a target | `slo`      | `publish-pages-target` | none               |

Both IDs are permanent. Each lesson has its own brief, notes, checklist and reading. The Keep sits
on the first lesson because the artifact is the specifications, and a specification has no target
in it: week 12's Keep is the SLO document.

## Not module 3 again

Reliability for Everyone module 3 (`docs/design/everyone-module-3.md`) puts the learner in the
product owner's seat for Inkwell Notebooks: rank four journeys, then pick one plain-words
measurement for each from four candidates. Week 11 is the engineer's version, and shares nothing
with it that a learner could recognize:

|                | Module 3                                      | Week 11                                                       |
| -------------- | --------------------------------------------- | ------------------------------------------------------------- |
| Product        | Inkwell Notebooks                             | Inkwell Publish                                               |
| Journeys       | save, checkout, search, export                | read a page, open the editor, read a feed, check earnings     |
| The decision   | rank the journeys; pick one finished sentence | build the SLI from three parts: type, basis, measuring point  |
| Wrong answers  | four named traps                              | a failure from last month that the chosen point did not count |
| Right answer   | "at the load balancer", every time            | a different measuring point for each journey                  |
| What it leaves | a mental model                                | four written specifications, scored against a rubric          |

A Practitioner learner has not necessarily played module 3, so the brief covers choosing journeys
in its first beat and the exercise does not ask for a ranking.

## The engine: a second exercise in `packages/engine/journeys/`

Module 3's types, model, scenario and golden tests are unchanged, apart from `seededShuffle` in
`model.ts` gaining an `export` so both exercises shuffle the same way.

The new exercise sits beside it:

- `specTypes.ts`: `SliSpecScenario`, `SpecJourney`, `JourneyFailure`, and the three menus as
  `const` tuples: `SLI_TYPES`, `SLI_BASES`, `MEASURING_POINTS`.
- `specModel.ts`: `startSpec`, `reduceSpec`, `evaluateSpec`, `allSpecsPicked`, `missedFailures`,
  and a catalog of labels for each menu. Pure and seeded: the seed shuffles the journeys and the
  order of the options in each menu.
- `scenarios/publish.ts`: the Inkwell Publish scenario. `scenarios/index.ts` registers it in
  `SLI_SPEC_SCENARIOS` with `findSliSpecScenario`, beside `JOURNEY_SCENARIOS`, which still holds
  only module 3's.

It is a second model, not new optional fields on module 3's `UserJourney`, because the two
exercises share no decision: one type with both sets of fields optional would allow a journey with
neither. A lesson still says `tool: 'journeys'`; the lesson page looks the scenario id up in both
registries and shows the player that matches. A checklist item's `from` names a journey, one of
its failures, an SLI type, a basis, a measuring point, or `goal`.

### How a measuring point is scored

Each journey carries its failures from last month as data. A `JourneyFailure` has a `seenBy` list
of the measuring points that would have counted it. Nothing else decides whether a point is right:

- the journey's answer sees every one of its failures;
- every other point misses at least one, and the feedback for choosing it is that failure, marked
  "Your measuring point missed it", with one explanation of who saw it and why the others did not;
- across the product, every point is the answer once and misses something somewhere else.

The engine tests pin all three, and the full table of who misses what.

The learner reads the failures before choosing, without the `seenBy` marks. Working out who would
have seen each one is the exercise. After a check, each failure is marked with whether the chosen
point saw it, and its explanation says who did and why the others did not: a wrong measuring point
is corrected by the evidence, not by a score. A journey with all three parts right shows its SLI
written out (specification, implementation) and one thing even the right point still misses,
because "the right point" is the best of four partial views and the lesson should not suggest
otherwise.

## The journeys (seed `1185`)

Inkwell Publish turns a notebook into a public site that readers follow.

| Journey id           | Journey                                     | Type         | Basis         | Measured at     |
| -------------------- | ------------------------------------------- | ------------ | ------------- | --------------- |
| `read-a-page`        | A reader opens a published page             | availability | request-based | load balancer   |
| `open-the-editor`    | A writer opens the editor and starts typing | latency      | request-based | client          |
| `new-post-in-feed`   | A subscriber's feed shows the newest posts  | freshness    | request-based | server          |
| `earnings-statement` | A writer checks this month's earnings       | correctness  | window-based  | synthetic probe |

### Last month's failures, and who saw them

| Journey              | Failure id            | What happened                                                              | Client | Load balancer | Server | Probe  |
| -------------------- | --------------------- | -------------------------------------------------------------------------- | ------ | ------------- | ------ | ------ |
| `read-a-page`        | `no-healthy-upstream` | Every `pages` copy out of rotation for 18 minutes; the lb answers `503`    | missed | saw           | missed | saw    |
| `read-a-page`        | `long-threads-fail`   | Posts with over 500 comments return `500` for 26 hours: 2% of requests     | missed | saw           | saw    | missed |
| `open-the-editor`    | `heavy-bundle`        | The editor's script doubles; responses stay fast, the browser takes 7 s    | saw    | missed        | missed | missed |
| `open-the-editor`    | `slow-draft-list`     | A dropped index: 4 s draft lists for accounts with over 1,000 drafts       | saw    | saw           | saw    | missed |
| `new-post-in-feed`   | `stuck-partition`     | One queue partition in sixteen stalls for 3 hours                          | missed | missed        | saw    | missed |
| `new-post-in-feed`   | `monday-backlog`      | Every partition 25 minutes behind for an hour                              | missed | missed        | saw    | saw    |
| `earnings-statement` | `currency-rounding`   | Converted payments rounded down: totals up to 3% low, every response `200` | missed | missed        | missed | saw    |

Why each point misses what it misses:

- **Client.** A script in the page reports only from pages that loaded far enough to run it. An
  error page carries no script, so the users who failed are the ones who sent nothing. It also
  cannot know what an answer should have been.
- **Load balancer.** It sees every request that arrived and the response that left. It does not
  see what the browser does next, how old the data in a response is, or whether it is right.
- **Server.** It can only count requests it was given, and it believes its own answers.
- **Synthetic probe.** It sees what its script and its test account exercise, and nothing that
  needs a real user's data: a large account, another partition, a long comment thread.

### Request-based or window-based

Three journeys are request-based: there are plenty of real requests and each one can be judged, so
counting them weighs a failure by how many users it reached. The earnings statement is
window-based for a reason the journey states: no real request can be marked right or wrong, so the
only events that can be judged are the probe's, and those arrive once a minute. The feedback for
the other choice says what it would hide in that journey.

Request-based is the right answer three times in four on purpose. It is the default, and a 2–2
split would teach that the choice is a coin toss. The freshness journey follows the Workbook's own
example, which counts requests served from fresh enough data at the serving side.

### Seeded presentation

For seed `1185` the journeys appear in the order `read-a-page`, `earnings-statement`,
`new-post-in-feed`, `open-the-editor`, with the load-balancer case first. The seed was chosen so
that the right SLI type sits in a different position in each journey's menu. "Shuffle order" on
the lesson page picks another seed; the answers do not depend on it.

## From one SLI to a target

The second lesson carries `read-a-page`'s SLI into the SLO workbench
(`docs/design/slo-workbench.md`) as a new scenario, `publish-pages-target`
(`packages/engine/slo/scenarios/publishPages.ts`): page availability at the load balancer, over the
same month. Its two incidents have the same ids as that journey's two failures, and a course test
holds the two scenarios together.

| Fact                           | Value (seed `1102`)                                             |
| ------------------------------ | --------------------------------------------------------------- |
| Requests in the month          | 57,288,189 (about two million a day)                            |
| Failed requests                | 80,631                                                          |
| `no-healthy-upstream`, day 6   | 18 minutes of one hour: 30% of that hour's requests             |
| `long-threads-fail`, day 17    | 2% of requests for 26 hours                                     |
| At 99.9%, the target asked for | budget runs out on day 18                                       |
| Tightest target met            | 99.8%, with about 30% of its budget left                        |
| Goal                           | `tightestTarget` for `availability`; holds for every seed tried |

The month is built so that the outage everyone remembers is the smaller cost. The 18 minutes fail
about 25,000 requests and the quiet 26 hours of 2% failures about 44,000, and it is the quiet one
that takes the 99.9% budget of 57,288 to zero. The scenario offers only the availability SLI, since the lesson is about
carrying one SLI through, not comparing several.

The workbench itself is unchanged.

## The lessons

Each lesson has a written brief (`docs/brief-template.md`) with a real, linked public story:

- `slis-from-user-journeys`: Facebook's outage of October 4, 2021, where the servers stayed up and
  unreachable, so a count taken on them showed no errors.
- `sli-to-slo-target`: Roblox's 73-hour outage of October 2021, which on its own capped that year
  below 99.2%.

Neither story is used by another lesson. Anything about the screens is in the lesson's `notes`,
not the brief: how to read a journey card and the specification form in the first lesson, and what
the workbench is replaying in the second.

## The Keep

**SLI specifications**: the learner writes, away from the page, one SLI for each of the four
journeys in the form from the notes (journey, specification, implementation, what it misses), in
their own words with their own thresholds, then scores them against seven yes-or-no checks.

The rubric is [`docs/rubrics/sli-specification.md`](../rubrics/sli-specification.md). Its worked
example is a fifth journey the exercise does not use (a reader pays for a subscription through the
payment provider's own form), so it shows the form without handing over the four answers.

The score is not saved. `RubricKeep` holds it while the page is open, as it does for week 6, and
`sra:progress:v1` is unchanged. `RubricKeep`'s wording changed from "your diagram" to "your work",
since it now scores something that is not a diagram.

## Tests

- `packages/engine/journeys/spec.test.ts`: the registry, the answers, the full table of which
  failures each point misses, the three rules under "How a measuring point is scored", the seeded
  order, and the reducer.
- `packages/engine/slo/slo.test.ts`: the Publish month for seed `1102`.
- `src/features/journeys/SliSpecPlayer.test.tsx`: the player, with axe before a check, after a
  miss and at the goal.
- `src/course/course.test.ts`: week 11's two lessons, their `from` tracing, briefs, reading and
  rubric.
- `e2e/phase3.spec.ts`: the first Phase 3 playthrough. It starts at the course map, plays both
  lessons the way a learner would (a first attempt that measures everything at the server, then
  the fix; 99.9% first, then down the ladder), scores the Keep, completes both lessons and checks
  the course map, with axe at each stage. Later Phase 3 weeks extend this test.

## Out of scope

- Weeks 9, 10, 12 and 13, recording rules, and anything that needs the local lab.
- A saved shape for rubric scores.
- Ranking the journeys, which module 3 teaches and the workshop's first step covers.
- A second SLI in the workbench, or the same month seen from two measuring points. The workbench
  models one stream of requests; showing the server's view of the same month beside the load
  balancer's would be a good later addition.
