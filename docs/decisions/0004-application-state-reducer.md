# ADR 0004: Application state as one pure reducer beside existing progress

- Status: Accepted
- Date: 2026-12-21
- Issue: #89 (epic #74)

## Context

Epic #74 builds the acts-and-modules client on top of `packages/domain` (#81, #82) and the
`ApiClient` (#88). That client needs one place for application state: learner session and grades,
active and prior exercise attempts, exercise workspace state (draft notes, practice pause state,
timed/untimed final preference), and API or transition errors.

The browser already holds two permanent keys:

- `sra:progress:v1`, owned by `src/progress/` for the existing Practitioner and Reliability for
  Everyone tracks (lesson checks, timestamps, and Keep artifacts).
- `feauxbernetes:v1`, owned by `src/store/` (the game's zustand store, a recorded exception under
  ADR 0001 decision 2).

ADR 0002 decided that the new acts-and-modules model lives beside the existing tracks and never
renames, reinterprets, or writes `sra:progress:v1`.

## Decision

### 1. Client application state sits beside `sra:progress:v1` under `sra:app:v1`

The new application state in `src/state/` **sits beside** `src/progress` and `src/store` rather
than absorbing `sra:progress:v1`.

- `src/progress/` remains the sole reader and writer of `sra:progress:v1`. Existing academy pages
  (`LessonPage`, `ProgressPage`, `CourseMap`) and `fromGameSave` continue to work without risk of
  split-brain writes to the same key.
- `src/store/` remains the sole reader and writer of `feauxbernetes:v1`.
- `src/state/` owns `sra:app:v1` (and `sra:app:v1:discarded` if an unreadable app-state save is set
  aside). Nothing in `src/state/` ever modifies, overwrites, or deletes `sra:progress:v1` or
  `feauxbernetes:v1`.

### 2. One pure reducer returning `{ state, effects }`

All state changes pass through `update(state, event) => { state, effects }` in
`src/state/reducer.ts`, built directly on `transition` from `packages/domain/attempt.ts`.

- State, events, and effects are `readonly` plain data with discriminated unions and exhaustive
  `switch` checks (`assertNever`).
- Side effects (`api_get_me`, `api_start_attempt`, `api_get_attempt`, `api_submit_attempt`,
  `storage_save`, `storage_clear`) are returned as data and executed by one interpreter in
  `src/state/interpreter.ts`.
- React wiring lives in `useAppStateRuntime` (using `useReducer` and `useEffect`),
  `AppStateProvider`, and `useAppState` / `useAppDispatch`. No zustand store is added; ESLint
  forbids importing `zustand` in `src/state/`.

### 3. Versioned persistence with pure migrations and Zod `safeParse`

Persisted snapshots carry a `version` field validated at the boundary with Zod `safeParse` via
`parseWith`. Transient request phases (`loading`, `starting`, `restarting`, `submitting`) and
transient errors are stripped by `toPersistedState`, so a reload never wakes up stuck in flight.
Older versions step through pure `MigrationStep` functions before final schema validation; corrupt
or unsupported saves are set aside under `sra:app:v1:discarded` and fall back to `initialAppState`.

The key keeps its `v1` name for good; the `version` field inside the snapshot is what moves. Version
2 is the first step: it gives the alerts and room messages in a version 1 save the ids, sender and
alert status the wire contract grew (#176).

## Consequences

- Existing learners keep every finished lesson, checked item, timestamp, and Keep artifact in
  `sra:progress:v1`, and their game save in `feauxbernetes:v1`, untouched.
- Any recorded list of `AppEvent`s replays deterministically through `update` in Node with no
  network, DOM, real clock, or real randomness.
- #90 (the exercise page) consumes `AppStateProvider`, `useAppState`, `useAppDispatch`, and the
  pure selectors without adding component-level fetching or storage effects.
