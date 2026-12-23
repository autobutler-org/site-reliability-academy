# Week 12: negotiating the error budget policy: design note

Week 12 of the Practitioner track (`docs/curriculum.md` section 4, Phase 3, part of epic #9):
**"SLOs, error budgets, and the error budget policy. Negotiating one with product."** Its tiers are
**Browser, Local**. The activity is: _"Implement the SLOs as recording rules. Role-play the policy
negotiation with a simulated product owner."_ The curriculum artifact is **"An SLO document and an
error budget policy"**.

This note covers the **browser half**: the negotiation, the quarter that follows it, the lesson
(`error-budget-policy`), its brief, notes, rubric and tests. Implementing the SLOs as recording
rules on the learner's cluster is the **local-lab half**. It needs the `sra` lab of epic #7, which
does not exist yet, so it is out of scope here and the lesson says so in its summary, its notes and
its Keep.

## Licensing

[_The Site Reliability Workbook_](https://sre.google/workbook/table-of-contents/) chapters 2 and 4
and appendices A and B are **linked only** (CC BY-NC-ND, `docs/authoring.md`). In particular the
Workbook's example error budget policy is linked and not reproduced: the four clauses, every
position, the form in the notes and the rubric's worked example are original. The video brief's
hook is the April 2018 TSB migration, told in our own words from the regulators'
[public press release](https://www.fca.org.uk/news/press-releases/tsb-fined-48m-operational-resilience-failings).

## One quarter, two seats

Epic #9 says week 12 shares its scenario with Reliability for Everyone module 5, and epic #6 says
the two are shared so a product person and an engineer can be paired.
`docs/design/everyone-module-5.md` kept the quarter as seat-agnostic data in
`packages/engine/decision/scenarios/notebooksQuarterPolicy.ts` and said week 12 should import it.
That is what `packages/engine/decision/scenarios/policyNegotiation.ts` does: `POLICY_NEGOTIATION`
uses the same `NOTEBOOKS_POLICY`, `NOTEBOOKS_QUARTER_EVENTS`, roadmap, fixes, economy, contract and
levels, by reference. A test asserts each is the same object module 5 plays.

The seats differ in who chooses. In module 5 the learner is the product owner and chooses a card
each sprint under a policy that is already written. In week 12 the learner is the SRE, writes the
policy with the product owner before sprint 1, and then makes no further choices: the product
owner's sprint-by-sprint choices are scripted from the signed policy.

Every week 12 quarter is a legal module 5 run. The script decides only "launch" or "fix" each
sprint, and a launch becomes module 5's `ship` or, when the real rolling budget is spent, its
`override`, which is exactly what module 5's own rules allow in each state. So the quarter an
engineer gets is one their partner could have played, with identical numbers, and the review lists
the module 5 cards that reproduce it ("Ship, Ship, Fix, Ship, Ship, Ship").

### Where this departs from the module 5 note, and why

1. **The same seed did not give the same luck.** The module 5 note says that both lessons, on the
   same seed, show the same numbers. They would not have: the engine keys a sprint's random outages
   on the scenario id, and week 12 needs its own id to be its own lesson. `DecisionScenario` gains
   an optional `luck` key, which `POLICY_NEGOTIATION` sets to `launch-or-fix`. A scenario without it
   draws as before. A test replays every agreement's decisions through `LAUNCH_OR_FIX` and
   compares every number in every sprint.
2. **No choice in sprint 3.** The module 5 note imagined the engineer answering the override
   request during sprint 3's freeze. That would have made the lesson about the argument in the
   sprint, which is module 5's subject and is what a policy exists to remove. The task for week 12
   is to negotiate before the quarter and then live with it, so the override question is asked in
   advance, as a clause, and sprint 3 shows what that clause does.
3. **Module 5's briefings are not shown.** `NOTEBOOKS_QUARTER_BRIEFINGS` are colleagues talking to
   the product owner, and some state the budget as a fact ("pushed the rolling budget below
   zero"), which a negotiated policy that leaves minutes out would contradict. The scenario still
   carries them, so the data stays whole, and the player shows the scripted product owner's line
   for each sprint instead.

Nothing in module 5's lesson, scenario id, lines or cards changed. Two of the shared events gained
an optional `cause` (`sso-token-blip` is `maintenance`, `partner-webhook-retry` is `dependency`),
which module 5 does not read.

## The negotiation

`Negotiation` is data on the scenario: a graph of nodes, each a topic with the product owner's ask
and two or three positions. A position carries the clause text it writes into the policy, the
`PolicyTerms` it sets, the product owner's reply, and the next node. `negotiate(negotiation,
choices)` folds a list of option ids into the transcript, the agreed clauses and the terms.
Nothing is typed.

| Topic                                 | Positions                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| When the budget is spent              | launches stop until it recovers; reliability first, then alternate; nothing automatic                         |
| Who can override, and how             | nobody; the product owner alone, recorded; the CTO, on a written request, with the skipped fix scheduled next |
| What counts against the budget        | everything users felt; not planned maintenance; not planned maintenance or dependency outages                 |
| What product gets when budget is left | nothing extra; launch at its own pace with no sign-off; leftover budget to spend on a riskier launch          |

It branches in two ways. A policy with no consequence skips the override clause, because there is
nothing to override. And on the three positions where a firm SRE is most likely to be tested
(nobody can override, everything counts, product gets nothing), the product owner pushes back and
the learner holds or gives way, which can change the clause. There are 144 complete paths.

**The product owner** is Devon Park, a new member of the cast (`src/content/characters.ts`),
written to the cast's rules: a gender-neutral name and no pronouns. Devon is competent and wants a
reliable product: accepts a full stop as "a rule I can plan around", objects to a policy with no
way to ask because Oakridge pays $35k a sprint, and says outright that a policy giving product
nothing is one Devon will sign and not defend. Nothing Devon does in the quarter is a betrayal of
what was signed. When Devon goes to the CTO under a no-exceptions policy, the line says why:
"I had nowhere else to go."

## The quarter under the policy

`playAgreedQuarter(scenario, seed, terms)` plays the six sprints. Each sprint it works out the
budget **by the policy's count** (`countedBudget`: the rolling window's downtime minus the scripted
events whose cause the policy excludes), gives a ruling, and turns the ruling into a module 5
decision. It is a pure function of the scenario, the seed and the terms.

| Ruling                | When                                                                                       | Sprint |
| --------------------- | ------------------------------------------------------------------------------------------ | ------ |
| `clear`               | budget left, by the policy's count and in fact                                             | launch |
| `clearOnPaper`        | budget left by the policy's count, spent once everything users felt is counted             | launch |
| `noConsequence`       | spent, and the policy says nothing happens                                                 | launch |
| `freezeHonored`       | spent, a freeze, and no exception being asked for                                          | fix    |
| `reliabilityFirst`    | spent, a slow-down, first sprint of it                                                     | fix    |
| `resumed`             | spent, a slow-down, the sprint after a fix                                                 | launch |
| `overriddenByProduct` | spent, an exception wanted, and the product owner may override alone                       | launch |
| `exceptionGranted`    | spent, an exception wanted, the CTO decides, and the policy gives product nothing          | launch |
| `exceptionWithdrawn`  | spent, an exception wanted, the CTO decides, and the policy gives product something        | fix    |
| `bypassed`            | spent, an exception wanted, and nobody may override: it goes to the CTO outside the policy | launch |
| `ignored`             | spent, after a bypass, before any SLA breach                                               | launch |
| `imposedFreeze`       | spent, after a bypass and an SLA breach                                                    | fix    |

The one exception in the quarter is sprint 3 (`exceptionTurns`), the Oakridge board demo that
module 5's Jordan asks about in the same sprint.

These rulings are a script, and the script is an argument about how people behave, not a law. Its
four claims, each of which the brief and the review lines make in words:

- **No consequence, no change.** A budget that triggers nothing is reported and shipped through.
- **Too rigid to survive its first exception.** With no way to ask, a real exception is decided
  outside the policy by someone who did not sign it, with no conditions. After that the policy is
  not followed until an outage brings a freeze back by order.
- **A free override is used; a priced one is weighed.** The product owner alone overrides the
  first time a launch matters. A written request that states the risk, to a third person, is
  withdrawn when the policy is worth keeping to the product owner, and granted when it is not.
- **Count what users felt.** Leave out the planned sign-in rotation and the budget reads as
  unspent in sprint 3, the launch goes out, and the consequence arrives one sprint after the
  outage it existed to prevent.

### Golden quarters (seed `1`)

Pinned in `packages/engine/decision/negotiation.test.ts`. The numbers are module 5's, because the
quarters are module 5's.

| Agreement                                                                   | Sprints (module 5 cards)                           | Profit | Downtime  | Features | Oakridge SLA | Policy held       |
| --------------------------------------------------------------------------- | -------------------------------------------------- | ------ | --------- | -------- | ------------ | ----------------- |
| **Toothless**: nothing automatic                                            | ship, ship, override, override, override, override | ~$531k | 217.1 min | 6        | 4 of 6       | No, from sprint 3 |
| **Rigid**: freeze, nobody overrides, everything counts, nothing for product | ship, ship, override, override, fix, fix           | ~$557k | 167.3 min | 4        | 5 of 6       | No, from sprint 3 |
| **Acceptable**: freeze, the CTO decides, everything counts, launch freely   | ship, ship, fix, ship, ship, ship                  | ~$578k | 77.6 min  | 5        | 6 of 6       | Yes               |

Also pinned: a free override and a one-sided policy (both `ship, ship, override, fix, fix, fix`),
a budget that leaves out planned maintenance (the same sprints, by a different road:
`clearOnPaper` in sprint 3), and a slow-down with a free override
(`ship, ship, override, fix, override, fix`).

**More than one acceptable agreement.** 24 of the 144 paths hold for the whole quarter: a freeze
or a slow-down, an override that goes to the CTO (offered at once or conceded after pushback),
a count that includes planned maintenance (with or without dependency outages), and either of the
two things product can be given. They all give the same six sprints, because in this quarter the
budget is spent for one sprint only. Two honest limits follow, and the review does not hide them:
taking dependency outages out of the count costs nothing in this particular quarter, and a
slow-down is as good as a freeze here. Both would differ in a quarter where the budget stayed
spent for longer, which the slow-down path shows when it is combined with a weak clause.

Across seeds 1 to 50 a test holds the shape: both pinned acceptable agreements hold, every pinned
weak one first leaks in sprint 3 with the SLA still met, breaches it in sprint 4, and ends with
less profit than the acceptable one.

## Engine and player, and what did not change

Additions only. The golden tests of `nines-half-year`, `nines-year` and `launch-or-fix` are
untouched and pass.

- `types.ts`: `EventCause` and optional `ScriptedEvent.cause`; optional `DecisionScenario.luck` and
  `DecisionScenario.negotiation`; the negotiation and quarter types.
- `run.ts`: one line, the luck key reads `scenario.luck ?? scenario.id`.
- `negotiation.ts` (new): `negotiate`, `agreements`, `countedBudget`, `playAgreedQuarter`.
- `src/features/nines/PolicyNegotiation.tsx` (new): the player. `LessonPage` shows it for a
  decision scenario that has a `negotiation`, and `NinesGame` for every other one, so the
  existing lessons render as before. It reuses `NinesGame`'s `Message` and `Total` and the same
  stylesheet. After signing, sprints are revealed one at a time, each with the budget going in,
  the ruling, what happened, and a small table. When the policy leaves minutes out, the table
  shows the budget both ways.
- **Nothing is saved.** Earlier agreements are compared in the review for this visit only. The
  decision tool's `sra:simulations:v1` stores `ship`/`fix`-style decisions and is not written by
  this player, so no saved shape was added or changed. The Keep is rubric-scored
  (`docs/rubrics/slo-document.md`) and, like weeks 6, 11 and 13, its score is not saved.
- Checklist `from` values for a negotiated scenario name a clause node or `quarter`
  (`policy-negotiation/override`), and `src/course/course.test.ts` traces them.

One fix outside the lesson: Taylor Brooks's avatar color failed WCAG AA contrast (2.13:1 with its
white initials). No axe-checked page had kept a Taylor line on screen before; this player keeps
every sprint visible, so the Phase 3 playthrough caught it. The color is darkened to `#a85d00`
(4.96:1), which fixes it for module 5 and the game as well.

## Tests

- `packages/engine/decision/negotiation.test.ts`: the branching, all 144 paths, the shared data,
  equality with module 5 for every agreement, the three golden quarters, the other weak clauses,
  the 24 acceptable agreements, the 50-seed shape, and a line for everything a quarter can show.
- `src/features/nines/PolicyNegotiation.test.tsx`: the player, including focus after each step,
  pushback, starting over, and the comparison of two agreements.
- `src/course/course.test.ts`: week 12's placement, the shared scenario, the brief, the reading,
  the local-lab statement and the rubric IDs.
- `e2e/phase3.spec.ts`: the Phase 3 playthrough now goes week 11, week 12, week 13 from the course
  map, plays a toothless agreement and then an acceptable one, scores the Keep and completes the
  lesson, with axe at each stage and a phone-width check.
