# ADR 0001: The architecture and the functional conventions

- Status: Accepted
- Date: 2026-12-19
- Issue: #76 (epic #74)

## Context

Epic #74 adds a pure core to this site in two new packages, `packages/domain` and
`packages/content` (#78), and then a course map and an exercise page on top of them. Before those
land, this record fixes the stack, the style that code is written in, and three decisions the later
tickets depend on: what happens to the game's zustand store, where the schemas shared with
`graupel-api` live, and which schema library parses outside data.

The site is not a new codebase. Today it has:

- **`packages/engine`** (`@sra/engine`): the game's simulation. Its entry point is
  `reduce(config, state, action) => { state, effects }` in `packages/engine/game.ts`. It never
  reads the wall clock or `Math.random`: time is a fake clock in the state, telemetry noise comes
  from a seeded generator (`telemetry/rng.ts`), and ids are hashes of counters. Effects are
  returned as data for the caller to run. It has no classes. Its types are mostly mutable
  interfaces, and some functions use local `let` and mutate a fresh copy before returning it.
- **`src/course`**: the two tracks as typed data, with `validateCourse` checking ids and the game
  chapters lessons point at. `LessonDo` is already a discriminated union on `kind`.
- **`src/progress/progress.ts`**: pure progress functions that take `now: Date` as an argument and
  return new values. `parseProgress(raw)` parses `sra:progress:v1` by hand and returns `undefined`
  for anything it can't use. `src/progress/store.ts` is the adapter that touches `localStorage`.
- **`src/store`**: the game's zustand store. It wraps the engine's `reduce`, runs the real
  interval that ticks the fake clock, schedules delayed effects, handles pause and resume, and
  throttles writes of `feauxbernetes:v1` (`persistence.ts`, which also migrates old saves).
  Storage, timers, `location.search` and the clock are injectable through `GameStoreOptions`.

ESLint already keeps React, zustand and `src/` out of `packages/engine`, and keeps React and the
store out of `src/content`, `src/course` and `src/progress/progress.ts`.

## Decision 1: keep the stack

The site keeps the stack it has. The versions are whatever `package.json` and Renovate say; this
record names the tools, not the versions.

| Tool                    | Why it stays                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, `strict`    | The conventions below lean on the type checker: discriminated unions, `readonly`, exhaustive `switch`. Strict mode is what makes them hold. |
| React                   | Both pages are built with it, and function components fit "components are functions of their props".                                        |
| Vite                    | Builds both pages (`index.html`, `play.html`) as a static site for GitHub Pages with no server.                                             |
| `react-router`          | The academy already routes with `HashRouter`, which works on GitHub Pages without server rewrites.                                          |
| Vitest                  | Shares Vite's config and transforms, and runs the Node projects (engine, course, progress) and the jsdom UI project in one tool.            |
| Playwright with axe     | Plays the course through the real UI (`e2e/phase1.spec.ts`) and checks accessibility on every page in CI.                                   |
| zustand (the game only) | See decision 2.                                                                                                                             |

A new runtime dependency is chosen in a record like this one or in the ticket that needs it, and
named in its pull request. Decision 4 adds the only one this epic plans.

## Decision 2: the zustand store stays, as a recorded exception

`src/store` is **not** migrated to a reducer. It stays on zustand, as the game's imperative shell.

The game's state changes already are a reducer: the engine's `reduce`. What the store adds is the
part a reducer can't be: a real `setInterval`, `setTimeout` for delayed effects and the save
throttle, `localStorage`, and subscriptions for the UI. That is the imperative shell this record
asks for, and its inputs are already passed in (`storage`, `timers`, `search`, `now`). Rewriting it
around `useReducer` would move those timers into components, and a second reducer in the store
would copy the engine's transitions.

The exception is narrow:

- No game rule goes in `src/store`. A new kind of state change is a new `Action` in the engine's
  `reduce`, tested there.
- The store may hold only shell state: the scheduled-effect queue, `paused`, `typing`, notices,
  and the timer handles.
- New state outside the game (an exercise attempt, a request, sign-in) is written as a reducer in
  `packages/domain` and held with `useReducer` or a small hook. It does not go in this store, and
  it does not add another zustand store.

## Decision 3: the shared schemas live in `packages/domain`, and `graupel-api` keeps a checked copy

The two options were a small published package, or a copy kept in step and checked in CI. **We
choose the copy.**

- The schemas for everything that crosses the wire (requests, responses, the errors the API
  returns) live in this repository, in one directory of `packages/domain` that #78 creates and
  #88 fills, with no imports from outside that directory except the schema library.
- `graupel-api` keeps a byte-for-byte copy of that directory. Its CI fetches the directory from
  this repository at the commit it pins and fails when its copy differs. Bumping the pin is how the
  API takes a contract change.
- A contract change starts here, in a pull request to this repository, because this site is built
  first: #88 runs the site against an in-memory API before `graupel-api` exists, so the first
  version of the contract is written here.

Why not a published package: it needs a registry, a publish workflow and its tokens, and a version
bump for every field change, for one consumer. GitHub Packages also asks for a token to install
even a public package, which `npm ci` in this repository's CI would then need. A pinned copy gives
the same guarantee (the two sides never drift silently) with none of that. Revisit when a third
consumer appears, or if `graupel-api` is not written in TypeScript; in that case export JSON
Schema from these schemas (decision 4) and check that instead.

App-only types stay with their owner (`packages/engine`, `src/course`, `src/progress`) and are not
part of the contract.

## Decision 4: Zod is the schema library

#80 and #84 (and #88 after them) use **Zod** (version 4).

- Types are derived from schemas (`z.infer`), so a schema and its type cannot disagree.
- `safeParse` returns a value, not an exception, and reports every issue with its path, which is
  what #84's loader needs to name the file and the field.
- It runs unchanged in the browser and in Node, so `graupel-api` can use the same copy.
- `z.toJSONSchema` is built in, which keeps decision 3's fallback open.
- `zod/mini` is there if the bundle size of the shipped pages becomes a problem.

Valibot is smaller but has a thinner ecosystem; Effect Schema brings the whole Effect runtime and
style with it; hand-written parsers like `parseProgress` repeat each type as code and don't report
every problem. Each was considered and not chosen.

How it is used: only `safeParse` is called, and a small helper in `packages/domain` turns its
result into the `Result` type from #80. `parse`, which throws, is not used. Schemas sit at the
boundary; code inside the core takes the derived types and never re-validates.

This record adds no dependency. Zod is installed by the first ticket that uses it.

## Decision 5: the functional conventions

These apply in full to new code in `packages/domain` and `packages/content`, and to the new pages
built on them. Existing code follows them as it is touched; see "Existing code" below.

1. **Functional core, imperative shell.** Domain logic is pure functions over plain data. The
   network, storage, the clock and randomness live at the edge and are passed in, as
   `GameStoreOptions` and `createProgressStore(storage)` already do.
2. **Data, not objects.** No classes and no `this`. Types are `readonly`, arrays are
   `readonly T[]`. A state change returns a new value; it never mutates its input.
3. **Illegal states cannot be written.** Anything with states (an attempt, a request, a grade) is
   a discriminated union on one tag field, like `LessonDo`. A `switch` over it ends in an
   exhaustiveness check (#80's helper), so a new state fails to compile until every place handles
   it.
4. **Errors are values.** A function that can fail returns a `Result` (#80). Exceptions are for
   bugs: a broken invariant, an id the caller must already have checked, like the engine's
   `startChapter` on an unknown chapter.
5. **Parse at the boundary.** Anything from outside (API responses, content files, storage, URL
   parameters) goes through a Zod schema and comes out typed, or comes out as an error. Nothing
   past the boundary holds `unknown` or casts with `as`.
6. **State changes are reducers:** `(state, event) => state`, or `(state, event) => { state,
effects }` when the shell must do something, as the engine's `reduce` does.
7. **Time and randomness are arguments.** A function that needs the time takes `now`; one that
   needs randomness takes a seed or a generator. Under test, both are fixed.
8. **Components are functions of their props.** Fetching, storage, timers and subscriptions live
   in a few named hooks (`useApi`, `useProgress` and the like), not in `useEffect` scattered
   through components. Components get the API client as a prop or through context and never call
   `fetch` (#88).
9. **Where it stops being reasonable.** React's own APIs (refs, effects, context), libraries that
   want classes or mutation (zustand's `set`, the browser's `Error`, `URLSearchParams`), and hot
   loops where copying costs too much may break these rules. Each place says why in a comment, or
   in an ESLint disable comment when a rule below catches it.

## Existing code

- **`packages/engine`** stays as it is. It is already pure, deterministic and effect-returning,
  which is what matters. Its mutable interfaces and local `let`s are not rewritten; that would be a
  large change with no behavior to show for it. New engine code should prefer `readonly`. The
  engine's throws guard against bugs (an unknown chapter, a decision `legalDecisions` doesn't
  list) and stay exceptions.
- **`src/course`** and **`src/progress/progress.ts`** stay. `parseProgress` and the save
  migration in `src/store/persistence.ts` keep their hand-written parsers; `sra:progress:v1` and
  `feauxbernetes:v1` are permanent shapes, and moving them to Zod is worth doing only together
  with a version bump. Whether the existing tracks move into `packages/content` is #81 and #98.
- **`src/store`**: decision 2.
- **Existing components** that use `useEffect` directly are not rewritten for convention 8.

## Rules lint can enforce, for #79

Each rule names the ESLint mechanism. None needs a new plugin except where it says typed linting,
which uses `typescript-eslint`'s type-aware mode (already a dependency, but slower). Scope is where
the rule applies; "core" means `packages/domain` and `packages/content`.

| Convention | Rule                                                                                                                                | Scope                                                  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 2          | No classes and no `this`: `no-restricted-syntax` on `ClassDeclaration`, `ClassExpression`, `ThisExpression`                         | everywhere; a file opts out with a comment saying why  |
| 2          | No `let`: `no-restricted-syntax` on `VariableDeclaration[kind='let']`                                                               | core                                                   |
| 2          | No mutation of parameters: `no-param-reassign` with `props: true`                                                                   | core, engine                                           |
| 2          | `readonly` types: `no-restricted-syntax` on a `TSPropertySignature` without `readonly`, and on a `TSArrayType` not under `readonly` | core                                                   |
| 4          | No `throw`: `no-restricted-syntax` on `ThrowStatement`; an invariant check opts out on its line                                     | core                                                   |
| 1, 7       | No `fetch`, `localStorage`, `sessionStorage`, `window`, `document`: `no-restricted-globals`                                         | core, engine, `src/course`, `src/progress/progress.ts` |
| 7          | No `Date.now` or `Math.random`: `no-restricted-properties`; no `new Date()` without arguments: `no-restricted-syntax`               | core, engine, `src/course`, `src/progress/progress.ts` |
| 1          | No React, react-dom, zustand or `src/**` imports: `no-restricted-imports` (extends today's engine boundary)                         | core                                                   |
| 1          | `packages/content` cannot import from `src/`: `no-restricted-imports`                                                               | `packages/content`                                     |
| 5          | No throwing `parse`: `no-restricted-syntax` on `CallExpression[callee.property.name='parse']` except `JSON.parse`; use `safeParse`  | core                                                   |
| 3          | Exhaustive `switch` over a union: `@typescript-eslint/switch-exhaustiveness-check` (typed linting)                                  | core                                                   |
| 8          | `useEffect` and `useLayoutEffect` only in hook files: `no-restricted-imports` with `importNames`, off for `use*.ts`                 | the new pages #79 names; not the existing game UI      |
| all        | Warnings fail: keep `--max-warnings 0`                                                                                              | everywhere                                             |

What lint cannot check, and review and tests keep instead: that a state change returns a new value
rather than mutating a copy it was handed elsewhere, that a reducer is deterministic (tests with
fixed time and seeds), that outside data is parsed before use when it arrives through a library
callback, and that an exception really marks a bug.

## Consequences

- #78 creates `packages/domain` with the contract directory, Zod as its one runtime dependency,
  and the stricter compiler options.
- #79 turns the table above into ESLint config, with a deliberately bad file per rule.
- #80 writes `Result`, `Option` and the exhaustiveness helper by hand, plus the `safeParse`
  wrapper.
- #84 writes content schemas in Zod and reports every issue with its path.
- #88 writes the API schemas in the contract directory; `graupel-api` copies it and checks the
  copy in its CI.
- The game keeps working unchanged. Its store is a named exception, and the rule that keeps it
  narrow (no game rules in the store) is enforced by review, since lint can't tell a rule from
  plumbing.
