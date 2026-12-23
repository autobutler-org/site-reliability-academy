# Repo layout: design note

Where every imported repository and every new package goes, for issue #77 in epic #75. #78 adds
`packages/domain` and `packages/content` to it, #94 writes CI's path filters against it, #95
imports flack into it and #96 imports beyond-the-glass into it. "What each ticket follows", at the
end, lists what those tickets do without another decision.

The aim is that each thing moves once. Files that arrive from another repository land in their
final folder in the import itself, and the one move of this repository's own code happens before
any import, so nothing that lands later has to follow it.

## Where it starts

```text
src/                the academy (index.html) and the feauxbernetes game (play.html)
packages/engine/    @sra/engine, the pure simulation
e2e/                the Playwright suites
index.html          the academy page
play.html           the game page
vite.config.ts      the build for both pages, and the Vitest projects
tsconfig.app.json   one TypeScript project over src/ and packages/
docs/, scripts/, git/, .github/
```

The root `package.json` is both the npm workspace root (`"workspaces": ["packages/*"]`) and the
website: it holds React and the other runtime dependencies next to the tooling.

Coming in, both from the same Vite, React and Playwright toolchain as this repository:

| Repository                     | Size                               | Has, besides `src/`                                                                                                            |
| ------------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `brandonapol/flack`            | 225 files, 30 commits, no license  | `e2e/`, `planning.md`, two workflows, the same config files as feauxbernetes had                                               |
| `benhastings/beyond-the-glass` | 995 files, MIT, Ben Hastings's own | `content/`, `docs/`, `e2e/`, `tests/`, `scripts/`, `tools/`, `public/`, `deploy/`, a `Dockerfile`, five workflows, `AGENTS.md` |

`sre-crashout` and `graupel-api` are separate repositories and get no folder here.

## The layout

```text
apps/web/              the one website: today's src/, both pages, their e2e suite
packages/engine/       @sra/engine, the browser simulation (unchanged)
packages/domain/       @sra/domain, pure types and functions shared with graupel-api (#78)
packages/content/      @sra/content, schemas, loaders and the course outline as data (#78, #84)
packages/game/         @sra/game, the in-game apps and world data feauxbernetes and flack share (#95)
tracks/git/            flack, the Git track (#95)
tracks/operators/      beyond-the-glass, the operator track (#96)
docs/                  repo-wide docs: the spec, the authoring guide, design notes, decisions
scripts/, git/         the commit hooks and the live-site smoke test, as today
.github/               the only workflows GitHub runs
```

Four kinds of folder, each with one rule:

- **`apps/`** holds what is deployed. There is one: `apps/web`.
- **`packages/`** holds libraries the app and the tracks import. A package never imports from
  `apps/` or `tracks/`. `engine`, `domain` and `content` are pure (no React, no DOM), and ESLint
  enforces that as it does for the engine today. `game` is React.
- **`tracks/`** holds a course that came from another repository, with everything that is only its
  own: its engine, its content, its pages, its docs and its tests. A track imports packages, never
  another track and never `apps/web`.
- **The root** holds tooling and nothing a learner runs: the Makefile, the workspace
  `package.json`, the one lockfile, the shared ESLint, Prettier, cspell and TypeScript configs, and
  the Vitest projects.

The workspace list becomes `"workspaces": ["apps/*", "packages/*", "tracks/*"]`. Package names:
`@sra/web`, `@sra/engine`, `@sra/domain`, `@sra/content`, `@sra/game`, `@sra/track-git`,
`@sra/track-operators`.

### No `tracks/everyone` or `tracks/practitioner`

The starting proposal gave Reliability for Everyone (with the feauxbernetes game) and the
Practitioner track a folder each. This design doesn't, because the code doesn't split that way:
both tracks share Phase 1. `src/course/everyone.ts` and `src/course/practitioner.ts` both import
`PHASE_1_LESSONS`, and those lessons are the feauxbernetes chapters (weeks 1–4, which
`e2e/phase1.spec.ts` plays). A folder per track would have to put the shared lessons and the game in one of
them, or in a third place, and the course validator, which checks every lesson against the game's
chapters, would reach across folders.

So this repository's own course (both tracks, the game and the academy pages) stays together in
`apps/web`. `tracks/` is for the courses that arrive with their own engine and their own content.
If #81 later splits the course model so the two tracks stop sharing lessons, that is the time to
give them folders. Open question 1 asks the maintainer to confirm this.

## `src/` moves to `apps/web`, before the imports

**Yes, it moves, and the move is the first change after this design: before #94, #95 and #96.**
It should go before #78 too, so the new packages join the workspace in its final shape. If #78 is
already open, the two conflict only in config files and either can rebase.

Why move at all:

- With `tracks/git/src/` and `tracks/operators/src/` in the tree, a bare `src/` at the root reads
  as "the repository's source", which it no longer is.
- #94's path filter for "the website changed" becomes `apps/web/**`, instead of `src/**` plus
  `index.html`, `play.html`, `vite.config.ts`, `tsconfig.app.json` and `e2e/**`, a list that
  breaks the day someone adds a root file.
- The root `package.json` stops mixing the site's runtime dependencies with the tooling, so
  `check/audit` and Renovate see what each part ships.
- The app's ESLint, TypeScript and Vitest globs stop needing exclusions for `tracks/` and
  `packages/`.

Why before the imports: #95's de-duplication rewrites flack's imports to point at this
repository's shared code. If that code moved afterwards, every rewritten import would change
again, and so would #94's path filters.

The cost is a single rename commit that every open pull request has to rebase over. Git's rename
detection carries most rebases through. `git log --follow` and `git blame` follow a pure rename.
Pick a quiet day, and keep the commit pure: every file moved, with only the paths inside configs
edited and no other change, so the rename stays at 100% similarity.

What moves where:

| Today                                   | After                                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| `src/`                                  | `apps/web/src/`, every subdirectory as it is                                              |
| `index.html`, `play.html`               | `apps/web/`                                                                               |
| `e2e/`, `playwright.config.ts`          | `apps/web/e2e/`, `apps/web/playwright.config.ts`                                          |
| `vite.config.ts` (the `build` part)     | `apps/web/vite.config.ts`, with `build.outDir` set to the root `dist/`                    |
| `vite.config.ts` (the `test` part)      | a root `vitest.config.ts`, so `make test/unit` and the coverage floor still cover it all  |
| `tsconfig.app.json`                     | `apps/web/tsconfig.json`; `packages/engine` gets its own, and the root one references all |
| runtime `dependencies` in package.json  | `apps/web/package.json`; tooling stays in the root's `devDependencies`                    |
| `eslint.config.js`, `cspell.json`, etc. | stay at the root, with their `src/` globs rewritten to `apps/web/src/`                    |

`dist/` stays at the root, so the Pages artifact, `make check/site` and the CI upload step don't
change. The Make targets keep their names. The same commit updates `AGENTS.md`'s repo map, the
paths in `docs/authoring.md` and `CONTRIBUTING.md`, and `scripts/smoke-site.bash`'s message about
`src/*.tsx`.

This is a new ticket in step 2 of #75, before #94. It touches more than ten files, which the
repository's "ask before a large change" rule covers; this design is that ask.

## Importing a repository with its history

The same steps for flack and for beyond-the-glass. feauxbernetes came in by merging its root onto
this repository's root (#49). That worked because the repository was nearly empty then; now both
repositories have their own `src/`, so each one moves into its folder first.

1. **Move, in a clone of the source.** In a scratch clone, on a branch `import/<track>`, `git mv`
   every tracked top-level entry into `tracks/<track>/` in one commit. Don't use
   `git filter-repo --to-subdirectory-filter` or `git subtree`: both rewrite every commit, so the
   hashes no longer match the source repository, links to its commits break, and its signatures
   are lost. The move commit leaves every original commit untouched, and blame and
   `git log --follow` follow the rename.
2. **Merge.** On `feat/<issue>-import-<track>` here:
   `git fetch <scratch clone> import/<track>`, then
   `git merge --allow-unrelated-histories --no-ff FETCH_HEAD`. Nothing conflicts, because
   `tracks/<track>/` doesn't exist yet.
3. **Wire it in, in one commit after the merge:** the removals and additions in the tables below,
   and `npm install` to fold the track's dependencies into the root lockfile.
4. **Merge the pull request with a merge commit, never a squash** (the rule in `AGENTS.md`). The
   repository allows merge commits. A squash flattens the import into one commit, and the history
   is lost.

The import lands working: the track builds into `dist/<track>/` and is served at
`<base>/<track>/` (`/git/` and `/operators/`), the landing page links to it, and the root Make
targets (`build`, `check/types`, `check/lint`, `test/unit`, `test/e2e`) run its build and tests so
the existing CI jobs cover it. #94 then splits those jobs by path. #100 folds each track into the
one site shell; until then each track keeps its own Vite build and page.

**Saved progress needs no change at import.** Every track shares one origin, and so one
`localStorage`, once it is served from this site. The keys don't collide: this site uses
`sra:progress:v1` and `feauxbernetes:v1`, and flack uses `flack:v1`. #96 lists beyond-the-glass's
keys in its pull request and confirms they don't start with `sra:`, `feauxbernetes:` or `flack:`.
Each track keeps its keys exactly as they are; #101 migrates them into one store.

**Spelling.** Each track gets a word list, `tracks/<track>/cspell-words.txt`, added to
`cspell.json`'s `dictionaryDefinitions` and `dictionaries`, so its words don't flood the root
`words` list. Imported prose keeps its own spelling: it isn't new prose, and in beyond-the-glass's
case it is Ben's.

### flack, into `tracks/git/`

| flack's top level                                                              | Goes to                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/`                                                                         | `tracks/git/src/`                                                                                                                                                                                        |
| `e2e/`, `playwright.config.ts`                                                 | `tracks/git/`                                                                                                                                                                                            |
| `index.html`, `vite.config.ts`, `tsconfig*.json`, `eslint.config.js`           | `tracks/git/`                                                                                                                                                                                            |
| `package.json`                                                                 | `tracks/git/`, renamed `@sra/track-git`; its tooling `devDependencies` removed, since the root has them                                                                                                  |
| `planning.md`, `README.md`                                                     | `tracks/git/`. Comments in flack that say "planning.md" mean this file. `AGENTS.md`'s "Where to read next" gains a line for it                                                                           |
| `package-lock.json`                                                            | deleted in step 3; the root lockfile covers it                                                                                                                                                           |
| `.github/workflows/ci.yml`, `pages-branch.yml`                                 | land inert in `tracks/git/.github/` (GitHub only runs the root's). #94 checks that CI here runs every check `ci.yml` does, then deletes the folder. The Pages workflow is replaced by this repo's deploy |
| `.editorconfig`, `.nvmrc`, `.prettierrc.json`, `.prettierignore`, `.gitignore` | deleted in step 3; the root's apply. Where one differs from the root's, the difference goes into the root's file, with `tracks/git/` in front of any path                                                |

The folder is named for its subject, not for the repository, because the game already has a chat
app called Flack (`apps/web/src/features/flack`), and `tracks/flack/` would read as that.

**After the import (#95 step 2): the shared pieces go to `packages/game`.** flack carries copies of
feauxbernetes's scaffolding. The shared version of each one moves from `apps/web` into
`packages/game`, and both the game and flack import it from there:

| Shared piece                                               | From `apps/web/src/`                                                     | To                                    |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------- |
| the chat app, GitNub, the game's frame, shared widgets     | `features/flack`, `features/gitnub`, `features/shell`, `features/shared` | `packages/game/features/<same name>/` |
| `channels`, `characters`, `world`, `glossary`, `mentorFaq` | `content/`                                                               | `packages/game/world/`                |

flack's own copies in `tracks/git/src/` are deleted. `packages/game/world/` is pure data and gets
the same ESLint rule as `src/content` has today. flack also carries a copy of the story engine
(`src/engine/story`); #95 diffs it against `@sra/engine/story` and keeps one.

What stays in `tracks/git/src/` is only flack's: the Git command engine (`engine/git`,
`engine/shell`, `engine/lab`), the Commit Lab, the editor, the terminal, its chapters and its store.
Its pure engine code gets the same ESLint boundary as `packages/engine`. It doesn't move into
`packages/engine`: #97 chooses one browser engine, and the Git engine belongs to no other course.

These shared pieces are the one exception to "each thing moves once": they move into `apps/web`
with the rest of `src/`, then into `packages/game` in #95. They can't go straight to the package,
because they read the game's store and content directly (`../../store`, `../../content`), and the
seam that replaces those imports depends on what flack's copies need, which #95 can see and this
design can't. #95 designs that seam: props, or a context each game provides.

### beyond-the-glass, into `tracks/operators/`

Imported intact: its engine (`src/sim`), its content format, its styling and its deployment files
come in as they are, and converging is #97, #98 and #100. Its `vite.config.ts` uses `base: './'`,
so the same build runs at `/operators/` with no change.

| beyond-the-glass's top level                                                                                     | Goes to                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/` (`app`, `sim`, `content`, `challenges`, `scenarios`, `placement`, `progress`, `test`)                     | `tracks/operators/src/`                                                                                                                                                                   |
| `content/` (YAML and MDX lessons, regions, glossary)                                                             | `tracks/operators/content/`                                                                                                                                                               |
| `docs/` (ADRs, authoring, facilitator and maintainer guides, design, sim, testing, evidence, plan)               | `tracks/operators/docs/`, whole. Its ADRs keep their own numbering; repo-wide decisions go in the root's `docs/decisions/` (#76). #98 merges its authoring guide into `docs/authoring.md` |
| `e2e/`, `tests/`, `scripts/`, `tools/`, `public/`, `budgets.json`                                                | `tracks/operators/`. #94 runs its content lint, bundle budgets and Lighthouse from there                                                                                                  |
| `deploy/`, `Dockerfile`, `.dockerignore`                                                                         | `tracks/operators/`, unused by this repo's deploy. #102 decides whether the site keeps a container image                                                                                  |
| `index.html`, `vite.config.ts`, `vitest.config.ts`, `tsconfig*.json`, `eslint.config.js`, `playwright.config.ts` | `tracks/operators/`                                                                                                                                                                       |
| `package.json`                                                                                                   | `tracks/operators/`, renamed `@sra/track-operators`                                                                                                                                       |
| `LICENSE`                                                                                                        | `tracks/operators/LICENSE`. It is MIT and names Ben; it covers the folder and stays                                                                                                       |
| `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `README.md`                                                         | `tracks/operators/`. Agents working in that folder read its `AGENTS.md`; the root `AGENTS.md` links to it                                                                                 |
| `.gitignore`, `.prettierrc.json`                                                                                 | `tracks/operators/`; Git and Prettier both read a nested one                                                                                                                              |
| `.prettierignore`                                                                                                | its entries go into the root's, with `tracks/operators/` in front; Prettier reads only the root's                                                                                         |
| `.nvmrc`                                                                                                         | deleted; if it asks for a newer Node than the root's, the root's is raised in step 3                                                                                                      |
| `package-lock.json`                                                                                              | deleted in step 3; the root lockfile covers it                                                                                                                                            |
| `.github/workflows/*`, `ISSUE_TEMPLATE/`, `pull_request_template.md`                                             | land inert in `tracks/operators/.github/`. #94 ports `ci.yml`'s checks and notes any it drops; `pages.yml` is replaced by this repo's deploy; `release.yml` waits on #102                 |
| `.github/CODEOWNERS`                                                                                             | its lines go into a new root `.github/CODEOWNERS` in step 3, with `/tracks/operators` in front, because GitHub reads only the root's                                                      |

GitHub ignores workflows, issue forms and CODEOWNERS anywhere except the root `.github/`, so
leaving a track's `.github/` in place loses nothing and runs nothing until #94 has read it.

## What stays private

This repository is public, and the site is static: anything in the repository is readable by anyone,
and anything the browser grades is in the bundle a learner downloads. So:

**If the browser can grade it, it is public.** Practice exercises, check items, the
feauxbernetes and flack chapters, the nines game, the week 5 missions, the week 6 scenarios, and
beyond-the-glass's challenges, scenarios, placement bank and test-out checks all stay here. Hiding
them would gain nothing, because the bundle already carries their answers.

**If it only works while it is secret, it never enters this repository.** That means:

- **Answer keys for graded attempts:** the root cause, the expected fix, and the rubric for the
  learner's written explanation, for each module's outage and each act's final (#81).
- **Exam variants:** the pool of seeded variants a graded attempt draws from, so a write-up online
  doesn't spoil the outage, and failing an outage brings a new variant (#81).

Those live in **a new private repository in the organization, for assessments only**. `graupel-api`
reads it when it is deployed, hands a learner one variant when an attempt starts, and grades the
submission on the server. The browser sees a variant only once the attempt has started, and never
sees the key. (A learner can still inspect the variant their own attempt is running. "Secret" here
means not published in advance, which is what stops answers from carrying over between learners.)

Why not an existing repository:

- **The private planning repository** is for plans and is read by everyone who plans. Access to
  assessments should be narrower, and `graupel-api`'s deploy needs a read token for it, which
  shouldn't open every plan too.
- **`graupel-api`** is the backend's code, with its own lifecycle and maybe a different visibility
  later. The people who write outages are course authors.

What this repository holds instead:

- The schemas and types for a variant and an answer key, in `packages/domain`, shared with
  `graupel-api` the way #76 decides.
- The engine code that runs a variant.
- One sample variant and one sample key for each outage format, under `__fixtures__/`, marked as
  samples, never used for grading. Tests and #74's in-memory API run on these.

**A local copy** of the private repository goes in `private/` at the root, which `.gitignore`
lists, so an author can test against real variants without committing them. The first ticket that
needs it adds the line. Nothing in this repository's build reads `private/`; CI never has it.

## Order

1. #77, this design.
2. A new ticket: move `src/` to `apps/web`, as in "`src/` moves to `apps/web`, before the
   imports". Then #78 adds `packages/domain` and `packages/content` into the moved workspace.
3. #94: path filters on `apps/web/**`, `packages/<name>/**` and `tracks/<name>/**`.
4. #95: import flack into `tracks/git/`, then move the shared pieces into `packages/game`.
5. #96: import beyond-the-glass into `tracks/operators/`, once Ben's agreement is recorded.

## What each ticket follows

- **#78:** create `packages/domain/` and `packages/content/`, each with its own `package.json`
  (`@sra/domain`, `@sra/content`) and `tsconfig.json` (with `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes`), referenced from the root `tsconfig.json`; add both to the root
  `vitest.config.ts` projects; give both the engine's ESLint purity rule. The placeholder imports
  go in `apps/web/src/`.
- **#94:** the path filters above. A track's check jobs run from its own folder, with its own
  configs; `check` and `e2e` stay required on `main`. CI runs two scripts from each track's
  `package.json`: `check` (`make check/track TRACK=<name>`) and `e2e`
  (`make test/e2e/track TRACK=<name>`). A track with no `check` or no `e2e` script fails CI.
- **#95:** the "Importing a repository with its history" steps, the flack table, then the
  `packages/game` table. Lands at `/git/`. Its `check` script runs every check flack's `ci.yml`
  did that the root's jobs don't already run over `tracks/git/`, and its `e2e` script runs its
  Playwright suite; then `tracks/git/.github/` is deleted.
- **#96:** the same steps and the beyond-the-glass table. Lands at `/operators/`, intact. Its
  `check` script runs what its `verify` job did (`typecheck`, `lint`, `lint:content`,
  `test:coverage`, `build`, then `scripts/check-bundle.mjs` against `budgets.json`), and its `e2e`
  script runs `test:e2e` and Lighthouse. Its pull request says where `content-guard`, `container`,
  `k8s` and `gate` go, or why each is dropped.

## Open questions for the maintainer

1. **No `tracks/everyone` or `tracks/practitioner`.** This design keeps both tracks, the game and
   the academy together in `apps/web`, because they share Phase 1 and the validator ties them to
   the game's chapters. Recommended: confirm, and revisit only if #81 ends the sharing. The
   alternative, splitting them now, means deciding where the shared Phase 1 and the game go, and a
   validator that reaches across folders.
2. **A quiet day for the move.** The `src/` move rebases every open pull request. Recommended:
   land it when the queue is nearly empty, and before #78 if #78 hasn't started.
3. **The private repository's name and who can read it.** Recommended: `sra-assessments` in the
   organization, readable by course authors and by `graupel-api`'s deploy alone. The name can
   follow whatever the course is finally called.
4. **A guard against committing private material.** beyond-the-glass already has a content guard
   (`scripts/content-guard.mjs`). Recommended: when the first real answer key exists, extend that
   guard to fail CI on the answer-key schema outside `__fixtures__/`. Not before: there is nothing
   to guard yet.
5. **A license for this repository.** It has none, and beyond-the-glass comes in under MIT. The
   MIT notice in `tracks/operators/LICENSE` is enough for the import itself. Recommended: choose a
   license for the rest of the repository before #96, so it is settled when Ben agrees.
6. **CODEOWNERS for `tracks/operators/`.** It only takes effect if Ben has write access here.
   Recommended: ask him to take it as part of his agreement for #96, since his CODEOWNERS today
   requires his review on content and scenarios.
