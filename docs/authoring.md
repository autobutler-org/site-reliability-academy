# Authoring guide

How to add and edit course content. [`curriculum.md`](./curriculum.md) defines *what* the course
teaches; this guide explains *where each piece lives and how to change it safely*.

Per [ADR 0002](./decisions/0002-acts-and-modules-beside-the-tracks.md), two content models live
side-by-side in this repository:

1. **Acts and Modules (primary curriculum):** validated JSON data in `packages/content/outline/`,
   backed by pure types in `packages/domain/` and rendered at `#/acts` and `#/exercise/:exerciseId`.
2. **Preserved legacy tracks (Practitioner and Reliability for Everyone):** typed TypeScript data in
   `apps/web/src/course/`, rendered at `#/course/practitioner`, `#/course/everyone`, and
   `#/lesson/:lessonId`.

Neither model imports from the other, and **identifiers in both models are permanent**.

## 1. Authoring Acts and Modules (`packages/content/outline/`)

The Acts-and-Modules curriculum (Acts I–VI plus the Epilogue) keeps its outline as pure data in
`packages/content/outline/`, one JSON file per act (`act-1.json` through `act-6.json`, plus
`epilogue.json`), in the order `packages/content/outline.ts` lists them.

```text
packages/domain/
  course.ts          pure Course, Act, Module, Lecture, Exercise, and Grade types + unlock rules
  attempt.ts         pure attempt state machine (practice, module_final, act_final)
  ids.ts             branded ID schemas (ActId, ModuleId, LectureId, ExerciseId)
  contract/          wire schemas copied byte-for-byte into graupel-api (ADR 0001)

packages/content/
  schema.ts          strict Zod 4 schemas for acts, modules, lectures, and exercises
  outline.ts         loader that parses every act file through safeParse
  outline/           act-1.json .. act-6.json, epilogue.json
```

### Structure and rules

- **Act:** `id` (`ActId`), `number` (1-indexed position in `outline.ts`), `title`, `modules`, and
  `final` (`pressure: 'act_final'`).
- **Module:** `id` (`ModuleId`), `number` (1-indexed position in its act), `title`, `runsIn`
  (`'browser' | 'cluster' | 'both'`), `rounds` (at least one interview round tag), `lectures`
  (ordered list of lectures, each paired with a `practice` exercise), and `outage`
  (`pressure: 'module_final'`, with a one-line `summary`).
- **Strict schemas:** `packages/content/schema.ts` uses `z.strictObject`. Any unknown or misspelled
  key fails validation. Follow [ADR 0001](./decisions/0001-architecture-and-functional-conventions.md):
  `packages/content` stays pure (no React, no DOM, no imports from `apps/web/`, and `safeParse`
  only — never throwing `.parse()`).
- **IDs are permanent:** `ActId`, `ModuleId`, `LectureId`, and `ExerciseId` are branded types and
  key learner grades in `graupel-api` as well as client state under `sra:app:v1` (ADR 0004). Never
  rename or delete a shipped ID.
- **No answer keys in this repo:** facilitator solutions and held-out outage keys belong in the
  private assessment repository read by `graupel-api`, never in `packages/content/`.

### Validating outline edits

Run `make check/content`. It parses every file in `packages/content/outline/` and fails with one
line per problem (`file: field: message`) for missing or mistyped fields, unknown keys, duplicate
IDs, or out-of-order act/module numbers. It also runs in `make check` and CI.

## 2. Authoring preserved legacy tracks (`apps/web/src/course/`)

The shipped 28-week Practitioner track and 9-module Reliability for Everyone track live in
`apps/web/src/course/` and stay fully supported beside Acts and Modules (ADR 0002).

```text
apps/web/src/course/
  types.ts           Track → Phase → Unit (a week or module) → Lesson
  practitioner.ts    the preserved 28-week Practitioner track, phase by phase
  everyone.ts        the preserved 9-module Reliability for Everyone track
  lessons/           lesson data (phase1.ts, phase2.ts, …) and Markdown briefs/notes
  policy.ts          shared AI policy notices rendered by PolicyNotice
  videos.ts          video manifest keyed by lesson ID
  validate.ts        integrity checks run by `make test/unit`
```

Every week and module from the legacy tracks is already declared. A unit with no lessons shows on
the course map as "Coming soon". Adding content means adding lessons to a unit: the course map,
lesson page, progress, and navigation follow from the data.

### Adding a legacy track lesson

1. Write the lesson in the phase's file under `apps/web/src/course/lessons/` (create `phase2.ts`
   and so on as needed):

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
3. Run `make test/unit`. The course validator fails on duplicate or malformed IDs, repeated check
   items, invalid video entries, or a game chapter that does not exist.
4. Run `make serve` and open `#/course/practitioner` or `#/course/everyone`. The lesson appears
   under its unit and opens at `#/lesson/<id>`.

### Legacy IDs and storage keys are permanent

Progress on the preserved tracks is stored in each learner's browser under `sra:progress:v1`, keyed
by **lesson ID** and **check-item ID** (and game saves live under `feauxbernetes:v1`). **Never
rename or delete a shipped lesson ID or check-item ID**, and never change the shape of
`sra:progress:v1` or `feauxbernetes:v1` without a version bump and migration. Retitle, reorder, and
move lessons freely, but a renamed ID silently resets every learner's progress on that lesson. IDs
are kebab-case and unique across the whole course; name them after the topic (`linux-disk-full`),
not the position (`week-5-lesson-2`).

### Watch, Do, Check, Keep

Every legacy lesson page has the same four parts (and Acts-and-Modules lectures share the same
video-first brief rules):

- **Watch:** about ten minutes of video. Until a video exists, the `brief` is shown instead. Briefs
  follow [`brief-template.md`](./brief-template.md): the one thing the viewer should be able to say
  afterwards, an opening hook (usually a real incident, linked), three or four beats with the
  diagram each needs, and the line that hands off to the exercise. **Videos carry concepts,
  stories, and judgment — never tool walkthroughs or the academy's own screens.** Those go in the
  lesson text, where they can be edited when a tool changes.

  **Adding a video** is one entry in `apps/web/src/course/videos.ts`, keyed by the lesson's ID. The
  lesson file is not touched:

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

  The lesson page then shows the player in place of the brief, with chapters as buttons that seek
  and the transcript under it, and remembers where each learner stopped (under
  `sra:video-positions:v1`). Replacing a video is an edit to that entry, and removing the entry
  returns the lesson to its brief. Keep long transcripts in a Markdown file beside the manifest and
  import them with `?raw`. The course test fails on a key that is not a lesson ID, an entry with no
  captions or no transcript, and chapters that are out of order or start past `duration`. The player
  loads the video in CORS mode so cross-origin captions work, so the host must send
  `Access-Control-Allow-Origin` for both files.
- **Notes:** the lesson's own text, in `notes`, shown above the Do step. Tool walkthroughs go here
  (`apps/web/src/course/lessons/notes/follow-the-packet.md` walks through `dig`, `curl -v`, and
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
  type, `request-based` or `window-based`, a measuring point, or `goal`; `'postmortem'` runs a
  postmortem and roadmap-ranking scenario from `@sra/engine/postmortem/scenarios`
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
  `docs/design/week-16-incident-management.md`), whose `from` names a role
  (`notebooks-export-outage/liaison`), a node ID, a choice ID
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
  `kind: 'text'` describes an activity that has no player yet.
- **Check:** the "know before moving on" list. Write things a learner can test themselves on
  ("Explain why a copy comes back after you unplug it, without the word 'reconcile'"), not
  "Understand X". Four to six items; at least one should ask *why*.
- **Keep:** the artifact, if the lesson makes one. These add up to the portfolio.

### Declaring a placement check

A placement check lets a learner who already knows a legacy week skip it by doing a short piece of
it. It is data on the unit, beside its lessons in `practitioner.ts`:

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
the learner to the lesson. The course test fails on a check that names a mission, scenario, or set
that does not exist or that the unit does not play, that lists one twice, or whose `pass` it cannot
reach. A new tool is a new member of `PlacementCheck` in `types.ts`, a case in the validator, and a
player in `apps/web/src/academy/PlacementCheckPage.tsx`.

## 3. Adding a game chapter

Game chapters live in `apps/web/src/content/chapters/` and are listed in
`apps/web/src/content/chapters/index.ts`. The design notes for the game's world, characters, and
style are in [`feauxbernetes-planning.md`](./feauxbernetes-planning.md). A chapter's `id` is what
lessons reference. It isn't always the file name: `07-seeing-inside.ts` holds `ch6-seeing-inside`.
After adding one, put it in a lesson's `do.chapters`. The validator checks that every chapter is
real, and a test checks that Phase 1 plays every chapter exactly once.

The simulation behind the game is `@sra/engine` (`packages/engine`). It stays free of React and the
DOM, and lint enforces that.

## 4. Licensing

| Source | What you may do |
| --- | --- |
| *Site Reliability Engineering* and *The Site Reliability Workbook* (sre.google) | **Link only.** Assign chapters as reading. Never quote at length, reproduce, or adapt them: they are CC BY-NC-ND. Write original lessons. |
| SRE Classroom: The Art of SLOs, ImageServer, PubSub | **May be adapted, with credit to Google** (CC BY 4.0). Say what was adapted and link the original. |
| LinkedIn School of SRE (`linkedin/school-of-sre`) | **May be adapted, with credit to LinkedIn Corporation** (CC BY 4.0). Phase 2 links to it as reading. |
| Anything marked "check license before reuse" in [`curriculum.md`](./curriculum.md) section 8 | Check the license first and record the result in that table before using it. Until then, link only. |

The same applies to images and diagrams: draw your own, or use ones whose license allows it and
credit them.

## 5. Style

- Say why. A wrong answer gets a reason, never a bare "Incorrect".
- Plain words first, the real term second: do the thing, then name the thing.
- Meet systems the way on-call does, from telemetry and the cluster, not from a description of the
  fault.
- Compare a learner only with their own past, never with other learners.
- Use American spelling; add new proper nouns, tools, or acronyms to `words` in `cspell.json`.

## 6. Checks before a PR

Use the Makefile targets:

```sh
make check
make test/e2e
```

For quick local iteration while editing content: `make check/content`, `make check/spelling`, and
`make test/unit`.
