# ADR 0001: Architecture and functional conventions

- Status: Accepted
- Date: 2026-12-19

## Context

Site Reliability Academy is a static React and TypeScript application with two browser surfaces: the academy and feauxbernetes. The game is backed by `@sra/engine`, a pure TypeScript simulation package with no React or DOM dependencies. Course content is typed data and learner progress is persisted in browser storage. The game save and course progress are separate browser-local records.

The current stack is React 19, TypeScript 6, Vite 8, React Router 8, Zustand 5, Vitest 5, and Playwright. It builds for GitHub Pages. There is no server in this repository; `graupel-api` is a separate repository and deployment boundary.

## Decisions

### Keep Zustand as the game store boundary

Keep `src/store` on Zustand. The engine owns game transitions through pure `reduce(config, state, action)`, returning state and effects. The Zustand store adapts this to browser concerns: timers, delayed effect scheduling, persistence, incident history, and UI subscriptions. This is a deliberate exception to reducer-driven state at the store boundary: the domain transition function is already a reducer, while Zustand provides the external store lifecycle needed by the UI.

Rejected: replacing Zustand with a React reducer or duplicating a reducer in the store. That would relocate lifecycle and subscription concerns into components or duplicate engine transition logic without improving domain purity.

### Keep API-shared schemas in `graupel-api`

Schemas defining the contract shared with `graupel-api` live in that repository, alongside the API and its versioned contract. This application consumes the contract through an explicitly versioned published package or generated artifact when integration is implemented; it must not maintain a second authoritative copy here. App-only types remain with their owning feature (`src/course`, `src/progress`, or `packages/engine`).

Rejected: putting shared schemas here, which couples API ownership to this repository; and duplicating schemas in both repositories, which invites contract drift.

### Use Zod for runtime schemas

Use Zod for runtime validation of external data and persisted/API contract values in tickets #80 and #84. Keep domain transitions and internal types as TypeScript types and pure functions; schema parsing belongs at untrusted-data boundaries.

Rejected: handwritten validators, which duplicate constraints and inferred types; and other schema libraries, which add a second convention without a project need. This ADR adds no dependency; adoption belongs to the implementing tickets.

## Functional conventions

1. Keep `packages/engine` independent of React, Zustand, the DOM, and `src/`. Model game behavior as explicit input-to-output functions; return effects as data for the caller to execute.
2. Keep `src/course` data and validation framework-free. Course definitions are typed data, and validation is explicit rather than a side effect of importing content.
3. Keep `src/progress/progress.ts` pure: pass time and state in, return new state, and do not read storage, globals, or mutate prior progress. Storage and subscriptions belong in the adjacent adapter.
4. Update state immutably. Do not mutate engine state, course data, progress, or store state in place.
5. Keep nondeterminism at the boundary. Pass clocks, storage, timers, and environmental inputs through arguments or adapters; domain logic must not read wall-clock time or browser globals directly.
6. Represent side effects explicitly as returned effects or adapter operations. The engine does not execute browser effects.
7. Validate untrusted serialized or external values at ingress and handle invalid data without crashing. Persisted save shapes and permanent course identifiers require compatibility care.
8. Keep dependencies flowing inward: engine and course/progress domain logic do not depend on UI modules; UI and adapters may depend on domain modules.

## Rules lint can enforce for #79

- Ban imports of React, Zustand, DOM/browser APIs, and `src/**` from `packages/engine/**`.
- Ban imports from `src/**` in `src/course/**` and `src/progress/progress.ts`; keep these modules framework-free.
- Ban mutation of function parameters and immutable domain state in engine, course, and progress modules.
- Ban direct ambient reads of `Date`, timers, `localStorage`, `window`, and `document` in pure domain modules; allow these in adapters and UI.
- Ban side-effect imports and imports that execute persistence or browser setup from the engine and pure domain modules.

Boundary exceptions must be narrow, documented inline, and limited to adapters such as `src/store` and `src/progress/store.ts`. Lint can enforce import and mutation constraints; deterministic outputs and correct effect handling remain behavioral test concerns.

## Consequences

The engine remains independently testable and reusable. Browser lifecycle code stays in adapters. The API contract has one owner, and future API work uses one runtime schema convention. The Zustand store remains an intentional exception whose responsibilities must not leak into engine transitions.
