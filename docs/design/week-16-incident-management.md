# Week 16: incident management (design note)

The browser half of Practitioner week 16 (`docs/curriculum.md` section 4, Phase 4; an item of epic
#10): **incident management: severity, commander, scribe, communications lead, and writing status
updates.** The learner plays one incident twice on the Paper Wheel of Misfortune
(`packages/engine/wheel/`, `src/features/wheel/`, [`wheel-of-misfortune.md`](wheel-of-misfortune.md)):
first as incident commander, then as communications lead. The Keep is three status updates and a
handoff note, written away from the page and scored against
[`docs/rubrics/status-updates.md`](../rubrics/status-updates.md).

The local-lab half of the week, the same roles on a real drill, needs the `sra` lab of epic #7 and
is not built. The lesson says so in its notes and its Keep.

## The incident is module 6's

Epic #6 says "Modules 5 and 6 share scenarios with Practitioner weeks 12 and 16, so a product
person and an engineer can be paired", and epic #10 is done when "Week 16 shares its incidents with
Reliability for Everyone module 6". Module 6 ([`everyone-module-6.md`](everyone-module-6.md)) kept
INC-204's role-agnostic facts in `packages/engine/wheel/scenarios/notebooksExportEvents.ts`
(`NOTEBOOKS_EXPORT_INCIDENT` and the four `NOTEBOOKS_EXPORT_EVENTS`) so this week could attach from
the engineer's side. It does:

- **A second scenario over the same events.** `notebooks-export-command`
  (`scenarios/notebooksExportCommand.ts`) has `roles: ['commander', 'comms']` and
  `events: NOTEBOOKS_EXPORT_EVENTS`, the same array object module 6's `notebooks-export-outage`
  holds. Every node carries one of the four event IDs, and `validateScenario` checks them. Its
  title, severity, summary and seed come from `NOTEBOOKS_EXPORT_INCIDENT`, and the cues that state
  customer impact and system state read the event's own `customerImpact`, `systemState` and
  `facts` fields, so the two lessons cannot drift apart on a number.
- **Why not add `commander` to module 6's scenario.** The lesson page plays every role a scenario
  declares: its role picker, its "1 of 2 roles complete" badge and its "Play as" button are all
  driven by `scenario.roles`. A third role on `notebooks-export-outage` would change module 6's
  play, which this task must not do. It would also force one `comms` view to serve both tracks,
  and the two seats are after different things (below).
- **Whose seat.** The events name Morgan Diaz as incident commander. The learner sits in Morgan's
  seat as commander and in Robin Okafor's as communications lead; the scenario's `setting` says
  so. In the comms run Morgan is the commander who briefs the learner.

A test asserts the events are the same object module 6 plays, that the commander's nodes cover all
four events, and that both scenarios start on the same one.

### The two comms seats

Module 6's communications lead is a non-engineer learning what the role is: align severity through
the commander, give an executive a cadence, pick one public update, close with a summary. Week 16's
is the engineer's turn in the same seat with a narrower job, the one the curriculum names: **three
status updates under time pressure**, at 10:28 (`ev-onset`), 10:44 (`ev-mitigation`) and 11:06 UTC
(`ev-recovery`). Each candidate update is written out in full in the choice's detail, because the
thing being judged is the text. The 10:34 coordination beat belongs to the commander and has no
comms view here.

The wrong candidates are the updates people really publish: waiting for a cause, a guessed cause
that points at a customer, a recovery time the VP asked for, the engineering summary pasted as-is,
skipping an update because "nothing changed", naming who did it, and "All fixed!".

## The commander's five decisions

None of them is a fix. Kai fixes the outage on every path, including the one where the learner
tries to.

| Node (event)                     | The decision                                               | Scored well                                                                                                           | The tempting wrong ones                                                                    |
| -------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `start` (`ev-onset`)             | Declare a severity                                         | SEV-2 from customer impact (`escalated-well`)                                                                         | SEV-3 from calm graphs, SEV-1 from one red graph (`unverified-speculation`)                |
| `assign` (`ev-onset`)            | Set up the room                                            | One named owner per job, including a scribe (`delegated-well`)                                                        | Hold three roles yourself (`solo-heroics`); send everyone at Kai (`interrupted-responder`) |
| `coordinate` (`ev-coordination`) | The VP wants Kai on a call, and you know this database     | Route the VP through comms, stay out of the database (`protected-responder`)                                          | Open a console yourself (`solo-heroics`); put Kai on the call (`interrupted-responder`)    |
| `escalate` (`ev-mitigation`)     | Kai says "I have never done that here"                     | Page the database on-call now (`escalated-well`), or set a time and threshold and keep it (`asked-for-help`)          | Tell Kai to try it and see (`solo-heroics`)                                                |
| `handoff` (`ev-recovery`)        | Your shift ended at 11:00 and the incident is not finished | A written note from the timeline to a named person who accepts (`kept-timeline`), or stay and close from the timeline | "Thanks all" and log off (`unhelpful-comms`)                                               |

**The timeline** is not something the learner keeps by hand: the commander's job is to make sure
someone does. It is a role assigned at `assign` (Devon, who is not an engineer, which is the point
of the pairing), a cue that goes quiet when the commander stops commanding, and the source of the
handoff note at the end.

### The commander who debugs alone

`commander-debug-alone` at `coordinate` leads to `commander-debug-detour`: the support lead asks
who is in charge, the VP has gone to Kai directly, and the scribe's timeline has a gap. From there
`commander-step-back` returns to the main line and can still reach the goal, eight minutes and
fifteen points worse off. `commander-keep-debugging` ends on `outcome-no-commander`, a
`mitigated-only` outcome: saves come back because Kai's revert lands, and nothing else that a
commander is for happened. That ending is deliberate. The lesson's "why" check item
(`why-commander-does-not-debug`) traces to this choice, and the notes tell the learner the ending
is worth reaching on purpose.

Other wrong choices cost minutes and culture points and continue on the main line, with the
consequence in the feedback. Only the two endings that leave the incident open (no handoff, no
closing update) and the one with no commander fail the goal.

## Engine changes

As small as the lesson needs, in `packages/engine/wheel/`:

- Three additions to `CultureKind`: `'delegated-well'`, `'protected-responder'` and
  `'kept-timeline'`, so the commander's scorecard names what was done well. No reducer, scoring or
  validation rule changed.
- One new scenario file and its registry entry.

**Time pressure** uses what the engine already had. The reducer owns the clock; it runs while the
learner reads; every choice costs simulated minutes; and each decision's hints release on a timer
and cost points. The comms seat's hints release at 30, 60 and 90 seconds against the commander's
45, 90 and 150, so a slow update is a more expensive one. Pause stops the clock and the hints, and
a paused learner cannot act. A hard deadline that fails the run was considered and left out: it
would punish reading, and a learner using a screen reader or a second language reads slower
without knowing less.

The existing incidents' golden tests and module 6's are unchanged. The registry test's count of
scenarios went from three to four.

### Golden paths, seed `403`

| Role        | Route                                                                                         | Time | Culture | Total |
| ----------- | --------------------------------------------------------------------------------------------- | ---- | ------- | ----- |
| `commander` | declare SEV-2, assign roles, shield the responder, page the database on-call, written handoff | 12m  | +50     | 138   |
| `commander` | the same, but wait five minutes then page, and stay to close                                  | 16m  | +40     | 124   |
| `commander` | declare SEV-2, do it all, debug alone, keep debugging (`mitigated-only`, goal not met)        | 25m  | −35     | 15    |
| `comms`     | plain first update, plain Identified update, blameless Resolved update                        | 7m   | +30     | 123   |
| `comms`     | the same, with the Identified update shared with the customer liaison first                   | 8m   | +35     | 127   |

## The lesson

`incident-command-and-comms` in `src/course/lessons/phase4.ts`, the only lesson of week 16. Phase
4's AI policy reminder (`notice: 'ai-policy-reminder'`) is untouched.

- **Brief.** The hook is Atlassian's April 2022 outage, linked to its own post-incident review: 883
  sites deleted in 23 minutes, up to 14 days to restore, and a review that says the company had no
  communications playbook naming roles and should have acknowledged the incident early and
  broadly. Four beats: severity is about customers, the commander does not debug, escalating and
  handing off are decisions, and what a status update is for. No tool walkthrough.
- **Notes.** How the two runs play, how to pair with a module 6 learner (compare 10:34 UTC, where
  the liaison decides whether to message Kai and the commander decides whether to let them), the
  forms for a status update and a handoff note, and what waits for the local lab.
- **Check.** Six items, each traced to a choice in the scenario.
- **Keep.** Three status updates and a handoff note for INC-204. In the simulation the updates are
  chosen; in the Keep they are written. Nine rubric checks, five for the updates and four for the
  note, rendered by `RubricKeep`. The score is not saved, and no saved shape was added.
- **Reading.** _Site Reliability Engineering_ ch. 14 and the _Workbook_ ch. 9 (link-only, CC
  BY-NC-ND), and PagerDuty's Incident Response pages for the incident commander and the scribe.

All lesson material is original.

## Tests

- `packages/engine/wheel/wheel.test.ts`: the shared events, a golden path per role on seed 403,
  the commander who debugs alone, the one who steps back, every other wrong choice against the
  golden path, and the timed hints under the clock and under pause.
- `src/course/course.test.ts`: where the lesson lives, the shared incident and the pairing line,
  the brief's link, the "why" item, the reading and the rubric IDs.
- `e2e/phase4.spec.ts`: starts Phase 4's playthrough. From the course map it plays the commander
  who debugs alone to the ending with no commander, plays again to the goal using Pause once, plays
  communications lead, scores the Keep and completes the lesson, with axe at each stage.

## Open questions

- **Scribe and operations lead as playable seats.** The curriculum's topic names the scribe; here
  it is a role the commander assigns. A playable scribe would need a different kind of interaction
  (choosing what to record) than the wheel's branching choices.
- **Saving the Keep.** Like the other rubric Keeps, the ticks are lost on reload.
