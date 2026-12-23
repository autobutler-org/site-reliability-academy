# Paper Wheel of Misfortune: design note

Part of epic #3 (**Browser simulation toolkit**). Provides the pure engine module at
`packages/engine/wheel/`, two Inkwell branching incidents under `packages/engine/wheel/scenarios/`,
and the interactive player at `src/features/wheel/`. Phase 4 (weeks 14–18, Respond) and Reliability
for Everyone module 6 ("In the incident room") will build their lessons on top of this toolkit item
(`docs/curriculum.md` sections 3–7).

## The model

An incident is a directed branching graph of situations (`WheelScenario` in
`packages/engine/wheel/types.ts`) played from a stated seat (`WheelRole`):

| Role id     | Label               | Seat              | What this seat owns                                                          |
| ----------- | ------------------- | ----------------- | ---------------------------------------------------------------------------- |
| `commander` | Incident commander  | Engineer seat     | Coordinates responders, keeps roles clear, drives decisions without solo ops |
| `ops`       | Operations lead     | Engineer seat     | Reads telemetry, tests hypotheses, mitigates impact, explains causal chain   |
| `comms`     | Communications lead | Non-engineer seat | Translates verified facts into clear, blameless status updates and briefings |
| `liaison`   | Customer liaison    | Non-engineer seat | Brings concrete customer impact and deadlines into the room, coordinates UX  |

### Shared incidents, distinct views

Each `WheelNode` carries a `byRole` map of `RoleNodeContent`, discriminated on `kind`
(`'decision' | 'outcome'`). Shared incident beats (`start`, `triage`, `post-mitigation`,
`outcome-resolved`, `outcome-mitigated-only`) hold separate views for each playable role on the
same events:

- An **Operations lead** or **Incident commander** sees PagerDoody alerts (`page`), Grafauxna
  golden-signal graphs described in words (`metric`), and engineering messages in Flack (`message`).
- A **Communications lead** or **Customer liaison** sees Support ticket surges (`customer`), Sales
  requests (`message`), and the live `status.inkwell.example` banner (`status`).
- Role-specific detour nodes (such as scaling on a red herring, trying to debug raw logs solo, or
  sending a blameful customer email) belong only to the role that can reach them, then reconnect to
  the shared recovery path so mistakes cost simulated time and teach without soft-locking the run.

### Reducer, simulated clock, and pause

All state transitions live in the pure reducer `reduceWheel(scenario, state, action) => WheelState`
in `packages/engine/wheel/model.ts`. It never calls `Date.now()`, `new Date()`, or `Math.random()`.

- **Simulated clock (`clockMs`):** Owned in reducer state. Advancing time is an explicit action
  (`{ type: 'tick', deltaMs }`). Choosing an action advances `clockMs` by that choice's simulated
  cost (`costMs`, typically 1–8 minutes) and records `nodeEnteredAtMs` on arrival at the next node.
- **Pause (spec section 7, WCAG 2.2.2):** Toggling pause (`pause`, `resume`, `togglePause`) freezes
  the incident unconditionally inside the reducer. While `paused === true`, `tick` and `choose` are
  no-ops — the simulated clock never moves and timed hints never fire. Learners can still read all
  cues and request a hint manually while paused without advancing the clock.
- **Seeded determinism:** `startWheel(scenario, role, seed)` deterministically shuffles each
  decision node's choice order using `hash01` from `@sra/engine/telemetry/rng`, and `metric` cues
  with `jitter` derive deterministic sampled values via `noise`. Replaying with the same seed and
  action sequence produces byte-for-byte identical state and scores; changing the seed reshuffles
  choices so learners cannot memorize button positions.
- **Timer boundary:** In the UI (`src/features/wheel/`), the single `setInterval` lives in the
  named hook `useWheelClock.ts` (ADR 0001, convention 8), leaving `WheelPlayer.tsx` free of
  `useEffect` calls.

### Hint ladder

Every decision node carries an ordered `hints: readonly WheelHint[]` ladder (three rungs in the
shipped incidents). A hint releases in either of two ways:

1. **Elapsed simulated time:** On `tick`, any unrevealed rung on the current node with
   `releaseAfterMs <= clockMs - nodeEnteredAtMs` releases automatically (`source: 'timed'`).
2. **On request:** `{ type: 'requestHint' }` reveals the next unrevealed rung immediately
   (`source: 'requested'`).

Each revealed rung deducts its `cost` (e.g., 5, 8, 12 points) from the run score. The final rung
always carries a `recommendedChoiceId` pointing to a real choice on that node, so a stuck learner
always gets an actionable next step.

## The scoring and why

`scoreRun(scenario, state)` computes a transparent, additive score with no upper ceiling clamp so
every culture choice stays visible:

```text
total = max(0, BASE_SCORE + outcomePoints - timePenalty - hintPenalty + cultureDelta)
```

| Term            | Rule                                                                            | Why                                                                                        |
| --------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `BASE_SCORE`    | `100`                                                                           | Simple starting baseline that is easy to explain on the scorecard                          |
| `outcomePoints` | `0` (`resolved`), `-25` (`mitigated-only`), `-50` (`unresolved`)                | Enforces "mitigation without explanation isn't done" (`docs/curriculum.md` section 2)      |
| `timePenalty`   | `min(40, floor(clockMs / 60_000))` (1 point per simulated minute, capped at 40) | Rewards fast triage and clean mitigation without letting one detour zero out culture gains |
| `hintPenalty`   | Sum of `cost` across all revealed hints (timed or requested)                    | Gives hints a real trade-off while keeping the pause button free for thinking time         |
| `cultureDelta`  | Sum of `points` on every `CultureSignal` recorded along the path                | Makes Phase 4's culture thread decide the score (`docs/curriculum.md` section 6)           |

Culture signals carry explicit weights:

- **Positive culture (`+5` to `+10`):** `escalated-well`, `asked-for-help`, `blameless-comms`.
- **Negative culture (`-10` to `-15`):** `solo-heroics`, `blameful-comms`,
  `unverified-speculation`.

Because escalating or asking for help adds `+10` (and avoids an 8-minute solo detour), it scores
strictly better than solo heroics (`-15` plus extra elapsed minutes). Because a blameless status
update or explanation adds `+10` while a blameful one deducts `-15`, blameless communication scores
strictly better on identical timelines.

### Checkable goal state

`isGoalMet(scenario, state)` returns `true` only when:

1. `state.status === 'finished'`
2. The reached outcome node has `outcome.kind === 'resolved'`
3. Both `marks.mitigatedAtMs` and `marks.explainedAtMs` are recorded

Closing an incident right after telemetry turns green lands on `outcome-mitigated-only` with
`explainedAtMs === undefined`, so `isGoalMet` returns `false`.

### Self-only comparison (no leaderboard)

Following `docs/curriculum.md` section 7 and `packages/engine/incident/scorecard.ts`,
`compareRuns(current, past)` compares a learner **only against their own earlier runs** of the same
incident and role, reusing `trend` and `formatDuration` from `@sra/engine/incident`. On a first
run, the scorecard shows each measure (time to detect, time to mitigate, time to explain, hints
used, culture points, overall score) and plain-English "what moves it" text, with no external
benchmark or "typical team" target. On replays within the session, it adds `Your last run`,
`Your best`, and a per-metric trend tag.

## The two Inkwell incidents

Both scenarios live under `packages/engine/wheel/scenarios/` and use Inkwell's world and cast
(Morgan Diaz, Kai Nakamura, Alex Chen, Robin Okafor, Taylor Brooks, Jordan Hayes; PagerDoody,
Grafauxna, Argh CD, GitNub, `status.inkwell.example`; Maplewood Unified and Oakridge school
districts). Together they cover all four roles, with one engineer seat and one non-engineer seat
per incident.

### 1. The Tuesday search timeout storm (`search-timeout-storm`, SEV-2, seed `401`)

- **Causal chain:** `search@3.2.1` shortened query cache TTL from 5 minutes to 5 seconds with no
  staging load check. Morning classroom traffic from Maplewood Unified missed cache, saturating the
  `database` read-replica connection pool and pushing `search` p95 latency past 8 seconds.
- **Playable roles:** `ops` (Operations lead) and `comms` (Communications lead).
- **Mitigation routes:**
  - `ops`: roll back `search@3.2.1` to `3.2.0` via GitNub/Argh CD, **or** apply an emergency
    `300s` cache-TTL config override in `inkwell/deploy`.
  - `comms`: publish a blameless `Investigating` status update with the direct-link workaround,
    **or** pair with Taylor Brooks to align the status post and a Support canned reply for schools.
- **Tempting wrong routes:**
  - `ops`: silent solo SQL debugging (`solo-heroics`), scaling `search` from 3 to 6 copies on the
    Maplewood traffic red herring (`unverified-speculation`, pushes DB pool to 100%), restarting
    the database read replica without fixing cache misses, or blaming Alex Chen in the wrap-up.
  - `comms`: telling Jordan Hayes it is probably Maplewood's Wi-Fi (`unverified-speculation`),
    trying to decode raw database traces solo (`solo-heroics`), or posting a public status update
    blaming an engineer (`blameful-comms`).

### 2. The Thursday billing renewal freeze (`billing-renewal-freeze`, SEV-1, seed `402`)

- **Causal chain:** Payment verification partner `PayBridge` slowed from 200ms to 15.2s two hours
  before Oakridge School District's $120k renewal deadline. Because `billing` had no outbound
  timeout or isolation bulkhead, all 64 worker threads filled waiting on `PayBridge`, causing HTTP
  503s even on read-only invoice pages. A harmless UI deploy (`billing@4.1.0`) shipped 18 minutes
  earlier as a red herring.
- **Playable roles:** `commander` (Incident commander) and `liaison` (Customer liaison).
- **Mitigation routes:**
  - `commander`: direct Kai to move `PayBridge` verification onto the async retry queue, **or**
    enable the 2-second timeout with graceful "processing" fallback.
  - `liaison`: activate Finance's automatic 48-hour renewal grace window with a blameless assurance
    to Oakridge, **or** pair with Robin and Taylor on a workaround banner plus the offline
    invoice-extension desk.
- **Tempting wrong routes:**
  - `commander`: jumping into logs solo instead of delegating roles (`solo-heroics`), ordering a
    knee-jerk rollback of unrelated `billing@4.1.0` (`unverified-speculation`), blaming `PayBridge`
    publicly while waiting for the vendor (`blameful-comms`), or closing without a causal summary.
  - `liaison`: letting Jordan promise an unconfirmed 10-minute ETA (`unverified-speculation`),
    answering 38 tickets solo without escalating Oakridge's deadline (`solo-heroics`), or emailing
    Oakridge blaming internal engineers (`blameful-comms`).

## How an author adds an incident

1. Create a new scenario file under `packages/engine/wheel/scenarios/<slug>.ts` exporting a
   `WheelScenario` constant, and register it in `packages/engine/wheel/scenarios/index.ts`.
2. Give it at least two playable roles in `roles` (ideally pairing an engineer seat and a
   non-engineer seat) and a shared `startNodeId`.
3. Author role-appropriate `cues`, a monotonic 3-rung `hints` ladder ending with a valid
   `recommendedChoiceId`, at least two distinct mitigation choices leading to a `resolved` outcome,
   at least one tempting wrong route with a negative culture signal, and a `mitigated-only` path
   that skips explanation.
4. Keep prose in Inkwell's house voice: American spelling, gender-neutral pronouns (`they`/`them` or
   character names only), plain-English metric descriptions, and zero typed inputs.
5. Run `npx vitest run packages/engine/wheel/wheel.test.ts`. `validateScenario` automatically
   enforces every graph invariant:
   - unique roles, node IDs, choice IDs, and hint IDs;
   - every node reachable by at least one playable role, and every `byRole[role]` view reachable
     when playing that role;
   - every choice points to an existing node with a view for that role and `costMs >= 0`;
   - no dead ends or inescapable cycles (every reachable node has a path to an outcome);
   - every decision node has positive-cost hints with strictly increasing `releaseAfterMs > 0` and
     a final `recommendedChoiceId` that resolves to a real choice on that node;
   - at least two distinct mitigation routes to a `resolved` outcome and at least one negative
     culture / tempting wrong route per role.

## What was left out

- **Course registration (`src/course/`, `src/academy/`):** Deliberately untouched so Phase 4 and
  Reliability for Everyone module 6 can wire lessons onto this toolkit module independently.
- **Browser persistence:** Session replays live in component state only; no new `localStorage`
  schema or `sra:progress:v1` / `feauxbernetes:v1` shape was added.
- **Multiplayer and facilitator-led play:** Designed for self-paced solo learners where the engine
  plays facilitator (delivering cues, advancing simulated time, and releasing hints).
- **Live telemetry and local clusters:** Graphs are described in plain English with seeded jitter;
  real `kind`/tinyo11y drills remain in epic #7.
