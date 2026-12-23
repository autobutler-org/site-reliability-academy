# Rubrics

A learner scores their own written artifacts against a rubric with a worked example (spec section 7,
[`docs/curriculum.md`](../curriculum.md)). Every rubric in this folder follows the format below, so a
lesson can show any of them the same way.

## The format

One Markdown file per rubric, named after the artifact (`request-path-diagram.md`). It has these
sections, in this order:

1. **Title**: `# Rubric: <the artifact>`.
2. **A facts table**, two columns, with these rows:

   | Row       | What it holds                                                    |
   | --------- | ---------------------------------------------------------------- |
   | Artifact  | What the learner makes, in a few words                           |
   | Week      | The week of the curriculum, and the track                        |
   | Of        | The system the artifact describes                                |
   | Lesson    | The lesson ID that asks for it, or "not built yet" and its issue |
   | Source    | Where the rubric's facts come from (a design note, a repository) |
   | Good when | One sentence: what a good one lets a reader do                   |

3. **`## Criteria`**: a table with three columns, `ID`, `Check` and `Yes when`.
   - **`ID`** is short, lowercase and hyphenated (`every-hop`). Once a lesson stores a learner's
     ticks, the IDs are permanent, like lesson and check-item IDs: a renamed ID loses the tick.
   - **`Check`** is a question the learner answers yes or no by looking at their own artifact,
     without judging quality ("Does every arrow name a protocol and port?", not "Are the arrows
     clear?").
   - **`Yes when`** says exactly what has to be on the page for a yes.
4. **`## Scoring`**: how to use the ticks. Every rubric uses the same rule, so it can say
   "the folder's rule" and add anything specific to it: there is no pass mark and no comparison with
   anyone else. Each "no" names what to add; the artifact is finished when every check is yes.
5. **`## Worked example`**: a complete artifact that answers yes to every check, then a table with
   one row per criterion (`ID`, `Where it shows`) pointing at the part of the example that earns it.
6. **`## Weaker example`**: the kind of artifact a learner plausibly makes first, then a table with
   one row per criterion (`ID`, `Yes or no`, `Note`). Each note says what is missing and why it
   matters on call, not just that it's missing.
7. **`## Notes`** (optional): open questions, and what the examples assume.

Diagrams are drawn in Mermaid or ASCII inside the Markdown, never as images, so they can be edited
and diffed. A diagram may carry a table next to it when the detail won't fit on the arrows; a
learner's diagram on paper would carry the same notes in the margin.

## The rubrics

| Rubric                                          | Week            | Of                                     |
| ----------------------------------------------- | --------------- | -------------------------------------- |
| [Request-path diagram](request-path-diagram.md) | 6, Practitioner | Inkwell's storefront (made up)         |
| [System diagram](system-diagram.md)             | 8, Practitioner | sre-crashout's `ledger` product (real) |
| [SLI specifications](sli-specification.md)      | 11, Practitioner | Inkwell Publish (made up)              |
| [SLO document and error budget policy](slo-document.md) | 12, Practitioner | Inkwell Notebooks (made up) |
| [Alert rules](alert-rules.md)                   | 13, Practitioner | Inkwell Publish (made up)              |
| [Status updates and a handoff note](status-updates.md) | 16, Practitioner | INC-204 at Inkwell Notebooks (made up) |
| [A postmortem](postmortem.md) | 17, Practitioner | A week 15 drill; until the local lab ships, INC-204 at Inkwell Notebooks (made up) |
| [Design document](design-document.md) | 25, Practitioner | Inkwell Media: Distributed Image Server (made up) |
| [Readiness review](readiness-review.md) | 26, Practitioner | Week 20 cloud release; until the local and cloud labs ship, Inkwell Gradebook Sync (made up) |
