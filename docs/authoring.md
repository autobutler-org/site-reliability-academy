# Authoring guide

How to add to the course. [`curriculum.md`](./curriculum.md) says _what_ each part teaches; this
says _where it goes and how_.

## The shape of the course

```
apps/web/src/course/
  types.ts           Track → Phase → Unit (a week or module) → Lesson
  practitioner.ts    the 28-week track, phase by phase
  everyone.ts        Reliability for Everyone: nine modules and a capstone
  lessons/phase1.ts  lesson data, one file per phase
  policy.ts          the AI policy text
  validate.ts        checks run by `npm test`
```

Every week and module from the spec is already there. A unit with no lessons shows on the course
map as "Coming soon". Adding content means adding lessons to a unit. You write data only: the
course map, lesson page, progress and navigation all follow from it.

## Adding a lesson

1. Write the lesson in the phase's file under `apps/web/src/course/lessons/` (create `phase2.ts` and so on
   as needed):

   ```ts
   export const DISK_FULL: Lesson = {
     id: 'linux-disk-full',
     title: "What's eating the disk",
     summary: 'A page says the disk is full. Find out what filled it, and why it keeps filling.',
     brief: '…', // the video brief in Markdown, shown until the video exists
     do: { kind: 'text', summary: 'The mission runs in the terminal below.' },
     check: [
       { id: 'find-largest', text: 'Find the largest files under a directory, in one command' },
       { id: 'deleted-open', text: 'Explain why deleting a log file did not free the space' },
     ],
     keep: { title: 'Runbook entry', description: 'Your notes on a full disk, for the runbook.' },
     reading: [{ title: 'School of SRE: Linux basics', href: 'https://…' }],
   }
   ```

2. Add it to its unit's `lessons` array in `practitioner.ts` or `everyone.ts`.
3. Run `npm test`. The course validator fails on duplicate or malformed IDs, repeated check items,
   or a game chapter that doesn't exist.
4. Run `npm run dev` and open `#/course/practitioner`. The lesson is listed under its week and
   opens at `#/lesson/<id>`.

### IDs are permanent

Progress is saved in each learner's browser, keyed by lesson ID (and by check item ID within a
lesson). **Never change an `id` once a lesson has shipped.** Retitle, reorder and move lessons
freely, but a renamed ID quietly resets every learner's progress on that lesson. IDs are
kebab-case and unique across the whole course. Make them describe the content
(`linux-disk-full`), not its position (`week-5-lesson-2`), because positions change.

### Watch, Do, Check, Keep

Every lesson page has the same four parts:

- **Watch:** about ten minutes of video. Until a video exists, the `brief` is shown instead. Briefs
  follow the template from the video epic (#2): the one thing the viewer should be able to say
  afterwards, an opening hook (usually a real incident, linked), three or four beats with the
  diagram each needs, and the line that hands off to the exercise. **Videos carry concepts,
  stories and judgment. Never tool walkthroughs or the academy's own screens.** Those go in the
  lesson text, where they can be edited when a tool changes.

  **Adding a video** is one entry in `apps/web/src/course/videos.ts`, keyed by the lesson's ID. The lesson
  file is not touched:

  ```ts
  export const VIDEOS: VideoManifest = {
    'inkwell-boxes': {
      src: 'https://…/inkwell-boxes.mp4',
      captions: 'https://…/inkwell-boxes.vtt', // WebVTT, English
      transcript: inkwellBoxesTranscript, // Markdown, shown under the player
      duration: 612, // seconds
      chapters: [
        { title: 'The hook', start: 0 }, // one per beat of the brief, start in seconds
        { title: 'Desired and actual', start: 125 },
      ],
    },
  }
  ```

  The lesson page then shows the player in place of the brief, with the chapters as buttons that
  seek and the transcript under it, and remembers where each learner stopped (in their browser,
  under `sra:video-positions:v1`). Replacing a video is an edit to that entry, and removing the
  entry returns the lesson to its brief. Keep a long transcript in a Markdown file beside the
  manifest and import it with `?raw`, as lesson notes are. The course test fails on a key that is
  not a lesson ID, an entry with no captions or no transcript, and chapters that are out of order
  or start past `duration`. The player loads the video in CORS mode so that captions on another
  origin work, so the host must send `Access-Control-Allow-Origin` for both files.
- **Notes:** the lesson's own text, in `notes`, shown above the Do step. Tool walkthroughs go
  here (`apps/web/src/course/lessons/notes/follow-the-packet.md` walks through `dig`, `curl -v` and
  `openssl s_client`).
- **Do:** the interactive part. `kind: 'game'` plays feauxbernetes chapters on `play.html`.
  `kind: 'simulation'` runs on the lesson page itself, and its `tool` says which player:
  `'decision'` runs a decision simulation from `@sra/engine/decision/scenarios` (the nines game,
  `docs/design/nines-game.md`), whose checklist's `from` names a card (`nines-half-year/buyNine`)
  or the Keep (`nines-half-year/keep`), and for a scenario with a `negotiation`
  (`docs/design/week-12-policy.md`) a clause (`policy-negotiation/override`) or the quarter that
  follows it (`policy-negotiation/quarter`); `'path'` runs a scenario set from
  `@sra/engine/netpath/scenarios` (`docs/design/week-6-follow-the-packet.md`), whose `from` names
  a scenario (`follow-the-packet/not-private`) or the Keep (`follow-the-packet/keep`); `'slo'`
  runs an SLO workbench scenario from `@sra/engine/slo/scenarios` (`docs/design/slo-workbench.md`),
  whose `from` names an event (`notebooks-quarter-budget/planned-comments-launch`), an SLI,
  `target`, or `goal`; `'journeys'` runs a user-journeys-to-SLIs scenario from
  `@sra/engine/journeys/scenarios` (`docs/design/everyone-module-3.md`), whose `from` names a
  journey (`notebooks-journeys/write-and-save`), a measurement flaw
  (`notebooks-journeys/server-side`), `ranking`, or `goal`; the same tool runs an SLI specification
  scenario from that registry file (`docs/design/week-11-slis.md`), whose `from` names a journey
  (`publish-sli-specs/read-a-page`), one of its failures (`publish-sli-specs/heavy-bundle`), an SLI
  type, `request-based` or `window-based`, a measuring point, or `goal`; `'postmortem'` runs a postmortem and
  roadmap-ranking scenario from `@sra/engine/postmortem/scenarios`
  (`docs/design/everyone-module-7.md`), whose `from` names a sentence
  (`notebooks-export-postmortem/sum-2`), a rewrite flaw
  (`notebooks-export-postmortem/blame-shifted`), a backlog item
  (`notebooks-export-postmortem/ai-isolate-pool`), `marks`, `rewrites`, `roadmap`, or `goal`; the
  same tool runs a postmortem review from that registry file
  (`docs/design/week-17-postmortems.md`), whose `from` names a sentence
  (`notebooks-export-review/tl-5`), a rewrite flaw, a factor candidate
  (`notebooks-export-review/t-root-cause`), a factor trap (`notebooks-export-review/human-error`),
  an action item (`notebooks-export-review/ai-save-alert`), an action-item flaw
  (`notebooks-export-review/fixes-the-person`), a proposal, an exposure
  (`notebooks-export-review/exam-week-exports`), `marks`, `rewrites`, `factors`, `action-items`,
  `plan`, or `goal`;
  `'engagement'` runs an SRE engagement and on-call health scenario from
  `@sra/engine/engagement/scenarios` (`docs/design/everyone-module-8.md`), whose `from` names a
  team (`inkwell-sre-engagement/billing-checkout`), a model (`inkwell-sre-engagement/embedded`),
  a harmful trap (`inkwell-sre-engagement/hire-hero`), a response option
  (`inkwell-sre-engagement/ask-prune-alerts`), `capacity`, `toil`, `health-report`, or `goal`; the
  same tool runs a wider-job SRE engagement and production readiness review scenario from that
  registry file (`docs/design/week-26-wider-job.md`), whose `from` names a request
  (`inkwell-wider-job/legacy-exports`), an SRE engagement model (`inkwell-wider-job/hand-back`), a
  dossier section or item (`inkwell-wider-job/sec-expiring-cert`), a launch decision,
  `team-health`, `readiness-review`, `goal`, or `keep`;
  `'aisummary'` runs an AI incident-summary verification and agent-policy scenario from
  `@sra/engine/aisummary/scenarios` (`docs/design/everyone-module-9.md`), whose `from` names an
  incident (`inkwell-ai-incident-room/inc-301-checkout-timeouts`), a mistake kind
  (`inkwell-ai-incident-room/unsupported-cause`), `all-correct`, an agent action
  (`inkwell-ai-incident-room/delete-data`), a replay incident
  (`inkwell-ai-incident-room/replay-db-saturation`), `summaries`, `policy`, or `goal`;
  `'wheel'` runs a Paper Wheel of Misfortune incident from `@sra/engine/wheel/scenarios`
  (`docs/design/wheel-of-misfortune.md`, `docs/design/everyone-module-6.md`,
  `docs/design/week-16-incident-management.md`), whose `from` names a
  role (`notebooks-export-outage/liaison`), a node ID, a choice ID
  (`notebooks-export-outage/liaison-call-sev2`), an event ID, or `goal`; `'burnrate'` runs a
  burn-rate alert scenario or progression set from `@sra/engine/burnrate/scenarios`
  (`docs/design/burn-rate-simulator.md`, `docs/design/week-13-alerting.md`), whose `from` names a
  step scenario ID (`publish-alert-tuning/publish-single-threshold`), an incident ID
  (`publish-alert-tuning/edge-retry-blip`), a noise reason, `goal`, or `keep`; `'replicas'` runs a
  failure-models scenario set from `@sra/engine/replicas/scenarios`
  (`docs/design/failure-models.md`, `docs/design/week-24-distributed-systems.md`), whose `from` names
  a scenario ID (`on-call-failure-models/majority-keeps-serving`), an outcome class
  (`on-call-failure-models/failover-write-lost`), or `goal`; `'capacity'` runs a capacity sizing
  exercise or NALSD workshop from `@sra/engine/capacity/scenarios`
  (`docs/design/capacity-calculators.md`, `docs/design/week-25-system-design.md`), whose `from` names
  a workshop step ID (`inkwell-media-nalsd/size-fleet-headroom`), a quantity ID
  (`inkwell-media-nalsd/peak-rps`), a mistake kind (`inkwell-media-nalsd/bits-vs-bytes`), `goal`, or
  `keep`.
  `kind: 'text'` describes an activity that has no player yet. New kinds (local labs) are added to `LessonDo` in `types.ts`
  as their epics land.
- **Check:** the "know before moving on" list. Write things a learner can test themselves on
  ("Explain why a copy comes back after you unplug it, without the word 'reconcile'"), not "Understand X".
  Four to six items. At least one should ask _why_.
- **Keep:** the artifact, if the lesson makes one. These add up to the portfolio.

## Declaring a placement check

A placement check lets a learner who already knows a week skip it by doing a short piece of it
(curriculum section 4). It is data on the unit, beside its lessons in `practitioner.ts`:

```ts
{
  ...week(5, 'Linux for on-call, and Git beyond commit', '…', ['browser'], undefined, [LINUX_FILES_AND_LOGS]),
  placement: { tool: 'terminal', missions: ['config-hunt', 'log-one-request'], pass: 2 },
}
```

`tool` says which player runs it: `'terminal'` takes `missions`, and `'path'` takes a `set` and the
`scenarios` to play from it. `pass` is how many must be passed. Everything it names must be
something a lesson in the same unit already plays: a check reuses the week's material and has none
of its own. The page at `#/placement/<unit id>`, the link to it from the course map and from the top
of the unit's lessons, and the result all follow from that entry. Each item gets one attempt, with
no hints and no Show me: a terminal mission is checked once, when the learner asks, and a path
scenario fails on the first wrong hop or kind. Seeds come from `placementSeed`, a range `lessonSeed`
never draws from, so the box or the numbers are ones the lesson did not show. For a terminal
mission that changes the answer. For a path scenario it changes only the numbers, because a
scenario's fault is written by hand, so pick scenarios with that in mind. Passing records
`placedOutAt` on each of the unit's lessons and never a Keep: the week shows as "placed out", not
complete, and its portfolio entry stays empty with the reason. Not passing saves nothing and sends
the learner to the lesson. The course test fails on a check that names a mission, scenario or set
that does not exist or that the unit does not play, that lists one twice, or whose `pass` it cannot
reach. A new tool is a new member of `PlacementCheck` in `types.ts`, a case in the validator and a
player in `apps/web/src/academy/PlacementCheckPage.tsx`.

## Adding a game chapter

Game chapters live in `apps/web/src/content/chapters/` and are listed in `apps/web/src/content/chapters/index.ts`.
The design notes for the game's world, characters and style are in
[`feauxbernetes-planning.md`](./feauxbernetes-planning.md). A chapter's `id` is what lessons
reference. It isn't always the file name: `07-seeing-inside.ts` holds `ch6-seeing-inside`.
After adding one, put it in a lesson's `do.chapters`. The validator checks that every chapter is
real, and a test checks that Phase 1 plays every chapter exactly once.

The simulation behind the game is `@sra/engine` (`packages/engine`). It stays free of React and
the DOM, and lint enforces that.

## Editing the acts-and-modules outline

The newer course (acts of modules, [ADR 0002](./decisions/0002-acts-and-modules-beside-the-tracks.md))
keeps its outline as data in `packages/content/outline/`, one JSON file per act, in the order
`packages/content/outline.ts` lists them. It sits beside the tracks in `apps/web/src/course` and does not
replace them.

- An act has an `id`, its `number`, a `title`, its `modules` and a `final`.
- A module has an `id`, its `number` within the act, a `title`, where it runs (`runsIn`), the
  interview `rounds` it prepares for, its `lectures` (empty until they are written) and the
  `outage` that ends it. The outage's `summary` is its one-liner.
- The schemas in `packages/content/schema.ts` are the rule. A key they do not know is an error, so
  a misspelled key fails.
- IDs are permanent here too: grades are keyed by exercise ID.

`make check/content` loads every file and fails with one line per problem, as `file: field:
message`. It reports a missing or mistyped field, an ID used twice, and an act or module whose
`number` is not its place in the list. It runs in `make check` and in CI.

## Licensing

| Source | What you may do |
| --- | --- |
| _Site Reliability Engineering_ and _The Site Reliability Workbook_ (sre.google) | **Link only.** Assign chapters as reading. Never quote at length, reproduce or adapt them: they're CC BY-NC-ND. Write original lessons. |
| SRE Classroom: The Art of SLOs, ImageServer, PubSub | **May be adapted, with credit to Google** (CC BY 4.0). Say what was adapted and link the original. |
| LinkedIn School of SRE (`linkedin/school-of-sre`) | **May be adapted, with credit to LinkedIn Corporation** (CC BY 4.0). Phase 2 links to it as reading. |
| Anything marked "check before reuse" in [`curriculum.md`](./curriculum.md) section 9 | Check the license first and record the result in that table before using it. Until then, link only. |

The same applies to images and diagrams: draw your own, or use ones whose license allows it and
credit them.

## Style

- Say why. A wrong answer gets a reason, never a bare "Incorrect".
- Plain words first, the real term second: do the thing, then name the thing.
- Meet systems the way on-call does, from telemetry and the cluster, not from a description of the
  fault.
- Compare a learner only with their own past, never with other learners.

## Checks before a PR

```sh
npm run lint && npm run typecheck && npm test && npm run e2e
```
