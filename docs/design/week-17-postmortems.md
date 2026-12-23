# Week 17: postmortems and learning from incidents (design note)

Practitioner week 17 (`docs/curriculum.md` section 4, Phase 4; an item of epic #10):
**postmortems and learning from incidents: blameless language, contributing factors over root
cause, action items that get done.** The learner reads four real public write-ups against three
questions, then takes the first draft of a postmortem for the incident they commanded in week 16
through its review on the postmortem tool (`packages/engine/postmortem/`,
`src/features/postmortem/`). The Keep is a postmortem written away from the page and scored
against [`docs/rubrics/postmortem.md`](../rubrics/postmortem.md).

## A temporary deviation from the spec

The spec's row for week 17 has the learner "write one for a week 15 drill". Week 15's drills run on
the `sra` lab (epic #7), which is not built, so there is no drill to write about. Until it ships,
the Keep says: write the postmortem for one of your week 15 drills, and until the local lab
ships, write it for INC-204, the incident you commanded in week 16.

That sentence is data, in two constants above the lesson in `src/course/lessons/phase4.ts`:
`POSTMORTEM_SUBJECT` and `POSTMORTEM_SUBJECT_UNTIL_THE_LAB`. When week 15's drills exist, set the
second to `''`, drop the last section of the lesson's notes ("What waits for the local lab"), and
update the `Of` row and first note of the rubric. Nothing else names the substitute: the rubric's
eight checks name no incident.

This is for the owner to confirm. The alternative was a Keep nobody can write until epic #7 lands.

## The reading club

Four public write-ups, in the lesson's `notes` with three questions and in its `reading` with a
one-line reason each. Each link was fetched while writing this lesson and is the organization's own
publication. None is reproduced; where a sentence is being discussed, at most a short phrase is
quoted beside its link (`docs/authoring.md`, Licensing).

| Write-up                                                                                                                            | Why it is on the list                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Amazon, S3 service disruption, February 28, 2017](https://aws.amazon.com/message/41926/)                                           | The well-written one, and the brief's hook. A mistyped input is in the first paragraph; the rest is the tool that allowed it, subsystems not restarted in years, and a status dashboard that depended on S3. It names nobody                   |
| [FAA, statements on the NOTAM outage, January 2023](https://www.faa.gov/newsroom/faa-notam-statement)                               | The one that stops at a person: its last statement gives the cause as "contract personnel unintentionally deleted files". It is a set of statements and not a postmortem, and the notes say so; the exercise is to write the missing questions |
| [Cloudflare, outage of December 5, 2025](https://blog.cloudflare.com/5-december-2025-outage/)                                       | The repeat. It says the changes promised after [November 18](https://blog.cloudflare.com/18-november-2025-outage/) would have helped and that "we have not finished deploying them yet"                                                        |
| [NASA, Mars Climate Orbiter Mishap Investigation Board, Phase I (PDF)](https://llis.nasa.gov/llis_lib/pdf/1009464main1_0641-mr.pdf) | From outside software operations. Its summary names one root cause and then eight contributing causes, which is this week's distinction on one page                                                                                            |

The three questions are the task's: what were the contributing factors, where does the language
blame, and which action items would actually get done and who owns them.

Considered and left out: GitLab's January 31, 2017 database outage (a good long one; a fifth would
make the club a week of its own), and the two that module 7 already links (Etsy's _Blameless
PostMortems_ and GitHub's October 2018 analysis).

## The exercise is not module 7's

Reliability for Everyone module 7 ([`everyone-module-7.md`](everyone-module-7.md)) already has a
postmortem for INC-204: a product person finds five blaming sentences and ranks action items
against a quarter's roadmap. Its scenario, its player's behavior and its golden tests are
unchanged. Week 17 is a second kind of scenario in the same package, a **postmortem review**
(`PostmortemReviewScenario`, `scenarios/notebooksReview.ts`, id `notebooks-export-review`), played
by its own player.

|                         | Module 7 (`notebooks-export-postmortem`)     | Week 17 (`notebooks-export-review`)                                                                |
| ----------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| The draft               | Self-contained, a simpler telling of INC-204 | Week 16's timeline: SEV-2 at 10:28, revert merged 10:44, database on-call paged, handoff at 11:09  |
| Blame                   | Five sentences across the document           | Four, three of them timeline entries, one the draft's "Root cause: human error" line               |
| Analysis                | Read only                                    | Ten statements to sort: five contributing factors and five traps                                   |
| Action items            | Given, already well formed                   | Four vague ones to replace with a version that has an owner, a date and a check                    |
| Ranking                 | Against roadmap features, by a capacity line | Against two dated exposures: the order is the order the work is done in                            |
| What a wrong plan shows | Repeats in the quarter, or a slipped renewal | A repeat on the day the item would have prevented it, and items that miss the date written on them |

### Week 16's facts

The draft uses the numbers in `packages/engine/wheel/scenarios/notebooksExportEvents.ts`, which
week 16 and module 6 play: 6,400 writers, 47 minutes from 10:19 to 11:06 UTC, a 1,200-notebook
export, 42% of saves failing, 180 tickets, the pool at 96% after the revert and 29% at recovery. An
engine test reads both files and fails if one of those drifts. The timeline is the one the
commander's scribe keeps on week 16's golden path, and the notes tell a learner whose run went
differently that the draft is still the one on the table.

Details the events do not give are this scenario's own: the pool has 120 connections, the change
was reviewed the day before to clear an exam-week export queue, and Sam Whitfield wrote it.
Module 7's draft names Alex Chen as the author; in week 16 Alex is the incoming commander, so this
draft does not.

### Part 1: blame (steps 1 and 2)

Module 7's mark-and-rewrite mechanic, reused as it is: `evaluateMarks` and `evaluateRewrites` now
take anything with `sentences`. What differs is the data. The blame is where an engineer's first
draft puts it: at a customer ("kicked off a huge export ... without warning anyone"), at on-call
("still had not noticed"), at a responder for escalating ("did not know how"), and in the analysis
("Root cause: human error"). `tl-5` names four people and blames none, and marking it explains the
difference; the lesson's first check item traces to it.

### Part 2: contributing factors (step 3)

`factorCandidates` is ten statements, shuffled by seed. Five are factors, each tagged with what it
did (`made-possible`, `made-worse`, `made-longer`); the feedback for a missed factor names the kind
still on the table and not the statement. Five are traps, one of each `FactorTrap`:

| Trap                | The statement                                              | Why it is not a factor                                               |
| ------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------- |
| `single-root-cause` | "Root cause: the export worker limit was set to 40."       | True, and it is the trigger. Fix only it and every condition remains |
| `human-error`       | "Human error: the author and the reviewer both missed ..." | Two careful people missing it is evidence about what they were shown |
| `counterfactual`    | "The change should have been load tested ..."              | A verdict. The fact under it (no such test exists) would be a factor |
| `normal-use`        | "Maplewood Unified exported 1,200 notebooks at once ..."   | The product offers that export and sets no limit on it               |
| `symptom`           | "The database connection pool was at 100% ..."             | What the outage looked like. It belongs in the timeline              |

The part is met when exactly the five factors are kept.

### Part 3: action items (steps 4 and 5)

**Sharpen.** Each of the draft's four action items ("Look into the database pool.", "Be more
careful with config changes.", "Improve monitoring.", "Update the runbook.") has four candidate
replacements, one good and three flawed. The flaws are `no-owner`, `no-date`, `not-checkable` and
`fixes-the-person`. The last is the one that matters most: it has an owner, a date and a check, and
it retrains someone. The good replacement for "be more careful" is owned by the engineer who made
the change, and its feedback says that is expertise and not a penalty.

**Rank.** The four sharpened items and two more proposals from the review (a second approver on
every config change, and a three-week rewrite of the export service) are ranked. One engineer's
worth of time is free, so items are finished one after another in rank order, and each row shows
the day it would finish and whether that is past the date written on it. Two exposures are coming:

| Exposure            | Arrives                        | Prevented by                    | Shortened by    |
| ------------------- | ------------------------------ | ------------------------------- | --------------- |
| `exam-week-exports` | Monday, May 18 (after 3 days)  | `ai-pool-cap` (3 days)          | `ai-save-alert` |
| `another-limit`     | Tuesday, May 26 (after 9 days) | `ai-config-guardrails` (3 days) | `ai-save-alert` |

So the pool cap has to be first, and the guardrails have to finish within nine days. The alert
first is the instructive wrong answer: exam week repeats, shorter. The rewrite anywhere near the
top repeats both. The second approver prevents nothing and costs a day. The part is met when the
items are sharpened and the two weeks play with no repeat. Items finishing after their own date do
not fail the goal; the summary counts them and says to move the date or the order.

A cut line like module 7's was considered. It would have made this a second capacity exercise.
Deadlines make the point the week is about: an action item is done by a day, or it was not done.

### Golden values, seed `517`

| Plan                                                           | Exam week        | May 26           | Late items |
| -------------------------------------------------------------- | ---------------- | ---------------- | ---------- |
| pool cap, alert, guardrails, runbook, second approver, rewrite | prevented        | prevented        | 0          |
| alert first, then as above                                     | recurred, 18 min | prevented        | 1          |
| rewrite first, then as above                                   | recurred, 33 min | recurred, 28 min | 4          |
| pool cap, second approver, runbook, alert, guardrails, rewrite | prevented        | prevented        | 2          |

The opening plan order is never one that meets the goal, for any seed (tested over 200).

## Engine changes

In `packages/engine/postmortem/`, as small as the exercise needs:

- `reviewTypes.ts` and `review.ts`: the review scenario, its state, `reducePostmortemReview`,
  `evaluateFactors`, `evaluateActionItems`, `schedulePlanItems` and `simulateFollowUp`. All text
  about the incident is in the scenario; the model holds only the catalogs of traps and flaws.
- `model.ts`: `evaluateMarks`, `evaluateRewrites`, `blamingSentencesOf`, `allRewritesPicked`,
  `findSentence` and `initialCandidateOrder` accept `Pick<PostmortemScenario, ...>` so that the
  review can call them, and `seededShuffle`, `seededInt` and `reorder` are exported. No behavior
  changed, and `postmortem.test.ts` is untouched.
- `scenarios/index.ts`: a second registry, `POSTMORTEM_REVIEW_SCENARIOS`, beside
  `POSTMORTEM_SCENARIOS`, the way the journeys tool holds SLI specification scenarios beside its
  own. A lesson's `tool: 'postmortem'` looks in both.

In `src/features/postmortem/`: the document and rewrite cards moved out of `PostmortemPlayer` into
`BlamelessDraft`, which both players render, and `PostmortemReviewPlayer` adds steps 3 to 5.
`PostmortemPlayer.test.tsx` is untouched and passes.

## The lesson

`postmortem-contributing-factors` in `src/course/lessons/phase4.ts`, the only lesson of week 17.

- **Brief.** The hook is the S3 disruption: a mistyped input, and a summary that does not stop
  there. Four beats: blameless is about what you can fix, human error is where the investigation
  starts, an action item has an owner, a date and a check, and follow-through is ranked against the
  next time. No tool walkthrough.
- **Notes.** The reading club, how the exercise plays, the form for the postmortem, and what waits
  for the local lab.
- **Check.** Six items, each traced to a sentence, a flaw, a trap, an action item or an exposure.
  `why-human-error-starts` is the "why" item and traces to the `human-error` trap.
- **Keep.** "A postmortem", eight rubric checks, rendered by `RubricKeep`. The score is not saved
  and no saved shape was added.
- **Reading.** The four club write-ups, _Site Reliability Engineering_ ch. 15 and the _Workbook_
  ch. 10 (link-only, CC BY-NC-ND), the Howie Guide, and John Allspaw's _The Infinite Hows_.

All lesson, scenario and rubric material is original.

## Tests

- `packages/engine/postmortem/review.test.ts`: the registry, the facts shared with week 16, the
  shuffles and outage minutes pinned for seed 517, each trap and flaw, the four plans above, and
  the reducer.
- `src/features/postmortem/PostmortemReviewPlayer.test.tsx`: a wrong turn and its explanation in
  each part, the goal, keyboard reordering, reset and reseed, and axe.
- `src/course/course.test.ts`: where the lesson lives, the scenario, the brief's link, the club's
  links and questions, the "why" item, the Keep's two sentences and the rubric IDs.
- `e2e/phase4.spec.ts`: the Phase 4 playthrough goes on from week 16 to week 17 through the course
  map and plays it to completion, with axe at each stage.

## Open questions

- **The subject of the Keep**, above.
- **Typing a rewrite.** Every answer is chosen, as in module 7. Free text could not be checked in
  the browser; the Keep is where the learner writes.
- **Saving the Keep.** Like the other rubric Keeps, the ticks are lost on reload.
