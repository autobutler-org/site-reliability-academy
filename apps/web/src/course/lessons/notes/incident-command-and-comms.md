### How the incident plays

The exercise below is one incident, INC-204 at Inkwell Notebooks, played twice on a simulated clock.

1. **Incident commander.** Five decisions: the severity, who does what, what to do when an
   executive wants the responder and you want the database, whether to escalate, and how to leave.
   None of them is a fix. Kai fixes it, if you let them.
2. **Communications lead.** Three status updates, each chosen from candidates written out in full,
   at 10:28, 10:44 and 11:06 UTC. Read all of them before you choose: the wrong ones are the
   updates people really publish.

Nothing is typed. Every choice costs simulated minutes, and the clock also runs while you read.
Each decision has a ladder of three hints that unlock with time and cost points; on the
communications seat they unlock sooner, because an update that is late is a worse update.
**Pause** stops the clock and the hints, and you cannot act while paused. Use it to read.

The scorecard at the end compares you only with your own earlier runs. Its culture points are the
part to read: assigning, escalating and handing off add to it, and doing it yourself takes away,
however well you would have done it. An ending marked "goal not yet met" means the outage ended
and the incident did not, and it is worth reaching one on purpose.

### Pair with someone playing module 6

Reliability for Everyone module 6, "In the incident room", is this same incident from the other two
seats: customer liaison and communications lead, at the same four moments with the same facts. If
you can, sit down with someone who is playing it. Play your commander run while they play customer
liaison, stop at 10:34 UTC, and compare: they are deciding whether to message Kai directly, and you
are deciding whether to let them. Then both play communications lead and compare the update you
each chose at 10:44.

### Writing the three status updates and the handoff note

The Keep for this week is written away from this page. In the simulation the updates are chosen; in
the Keep you write them. Use these forms, or your team's own.

```text
Status update   <Investigating | Identified | Monitoring | Resolved>, <time, UTC>
  What is happening:  <what customers cannot do, in their words, and since when>
  What is safe:       <what still works, and whether their data is at risk>
  What to do now:     <one instruction, or "nothing is needed from you">
  Next update by:     <a clock time>          (the last update: what happens next instead)
```

```text
Handoff note   <incident>, <time, UTC>, from <name> to <name>
  State now:      <severity, what customers see now, mitigated or not>
  Done so far:    <what was done and decided, each with its time, from the timeline>
  Still open:     <each open item, its owner, and when to check it>
  Roles now:      <who holds operations, communications, liaison and scribe>
  Command:        <who has command once this is acknowledged>
```

Write one update for each of the three moments, from what was confirmed at that moment and nothing
you learned later, and the note the commander hands over at 11:06 UTC.

### What waits for the local lab

This is the browser half of week 16. The same roles come back on a real drill with the local lab:
a broken service on your own machine, a clock that does not pause, and updates written while
someone else is fixing it. That half needs the `sra` lab, which is not built yet.
