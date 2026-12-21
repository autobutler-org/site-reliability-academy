# ADR 0002: Acts and modules live beside the existing tracks

- Status: Accepted
- Date: 2026-12-21
- Issue: #81 (epic #74)

## Context

The course design has moved from the model in `docs/curriculum.md` (tracks of phases, units and
lessons) to acts of modules: each module is lectures, one exercise per lecture, and an outage that
ends it; each act ends in a final. #81 adds that model to `packages/domain`.

The older model is shipped. `src/course` holds the Practitioner and Reliability for Everyone tracks,
the academy pages render them, and every learner's browser holds progress under `sra:progress:v1`,
keyed by lesson ID and check-item ID. A renamed ID or a changed shape silently resets that progress.

## Decision 1: the two models live side by side

- `src/course` (tracks, phases, units, lessons), `src/progress` and the pages built on them stay
  as they are and keep working. This change does not touch them.
- The new model is `packages/domain/course.ts`. It does not import from `src/course`, and
  `src/course` does not import from it.
- Lesson IDs, check-item IDs and the `sra:progress:v1` key and shape are never renamed or
  reinterpreted by the new model. The new identifiers (`ActId`, `ModuleId`, `LectureId`,
  `ExerciseId`) are separate branded types, so a lesson ID cannot be passed where one is expected.
- Progress in the new model is grades, which come from `graupel-api` (#88). Nothing in the new
  model reads or writes `sra:progress:v1`. If grades are ever kept in the browser, they get their
  own key.
- Mapping the existing lessons into modules comes later, in its own issue. Whether the tracks move
  into validated data files is #98. Until then a "module" in Reliability for Everyone (a `Unit`
  with `kind: 'module'`) and a `Module` in `packages/domain` are different things.

## Decision 2: the shape of the new model

- A `Course` is acts; an `Act` is modules and one final; a `Module` is lectures and one outage; a
  `Lecture` has one exercise.
- An `Exercise` is a union on `pressure`: `practice` (a lecture's exercise), `module_final` (an
  `Outage`) and `act_final` (an `ActFinal`). The types hold the level to the place: a lecture
  cannot carry an outage, and a module cannot end in a practice exercise.
- A module declares where it runs with `runsIn`: `browser`, `cluster` or `both`.
- Schemas for these types, and the loader that parses content files into them, are #84 in
  `packages/content`.

## Decision 3: unlocking is a function of grades

A `Grade` here is an exercise ID and `passed` or `failed`, and a learner's grades are a list with
one entry per graded attempt. The functions read that list and the course, and nothing else: no
clock, no storage, no lesson progress.

- The first module of the first act is always unlocked.
- Passing a module's outage unlocks the next module in the same act.
- Passing an act's final unlocks the first module of the next act. The last outage of an act does
  not.
- An exercise is passed once any of its grades is a pass; a later failure does not take it back.
- A failed outage, not yet passed, means the next attempt gets a new variant
  (`outageNeedsNewVariant`). Choosing the variant is #83, and the restart rules are #82.

Not decided here: what unlocks an act's final, and whether practice exercises gate anything. Today
they gate nothing. The wire shape of a grade is #88; `Grade` is the least this model needs from it.

## Consequences

- The existing pages, lesson IDs and saved progress are unchanged.
- #82, #84 and #85 build on `packages/domain/course.ts`.
- The mapping of existing lessons into modules needs its own issue before any existing lesson
  appears under an act.
