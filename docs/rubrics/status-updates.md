# Rubric: Status updates and a handoff note

|           |                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact  | Three public status updates for one incident (first notice, progress, resolved) and the handoff note its commander gives the next one                   |
| Week      | 16, Practitioner (browser half; the same roles on a real drill belong to the local lab)                                                                 |
| Of        | INC-204 at Inkwell Notebooks: the May 12 export outage (made up)                                                                                        |
| Lesson    | `incident-command-and-comms`, which ends with it as the Keep: the learner scores their four pieces against these checks on the lesson page              |
| Source    | [`docs/design/week-16-incident-management.md`](../design/week-16-incident-management.md) and `packages/engine/wheel/scenarios/notebooksExportEvents.ts` |
| Good when | A customer knows what to do in the next ten minutes, and an engineer who was not in the room can run the next hour without asking anyone                |

Inkwell and INC-204 are made up. The incident's times and numbers are the ones in the events file
above, which Reliability for Everyone module 6 plays too.

Incident roles and handoffs are discussed in
[_Site Reliability Engineering_, chapter 14: Managing Incidents](https://sre.google/sre-book/managing-incidents/)
(link-only, CC BY-NC-ND) and in
[PagerDuty's Incident Response documentation](https://docs.pagerduty.com/ops-guides/incident-response-guide).
This rubric and its examples are original.

## The forms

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

## Criteria

The first five checks are for the three status updates, taken together. The last four are for the
handoff note.

| ID                         | Check                                                                                                  | Yes when                                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `impact-in-customer-words` | Does each of the three updates say what customers cannot do, and since when?                           | Each names the action that fails ("cannot save changes") and a start time, and none names an internal part such as a connection pool, a worker or a deploy tool                 |
| `safe-and-what-to-do`      | Does each update sent during the outage say what is safe and what customers should do now?             | The first two updates each say that saved notebooks are intact and give the one instruction that protects unsaved work: keep the tab open                                       |
| `only-confirmed-facts`     | Is everything in each update something that was confirmed at the time it was sent?                     | The 10:28 update names no cause, no update before the last gives a time for recovery, and nothing in any of them is a guess                                                     |
| `next-update-kept`         | Does each update before the last give a clock time for the next one, and is that time kept?            | The first two updates each end with "next update by" and a time in UTC, and the update that follows is dated at or before it                                                    |
| `blameless-close`          | Does the last update say when it started and ended, why, and what happens next, without naming anyone? | It gives both times, the cause in words a teacher would use, that no saved work was lost, and one follow-up with a date or an event, and it names no engineer, team or customer |
| `handoff-state-now`        | Does the handoff note open with the state of the incident right now?                                   | Its first lines give the severity, what customers see at 11:06 UTC, and whether the incident is mitigated or resolved                                                           |
| `handoff-done-with-times`  | Does the note list what was done and decided, each with its time?                                      | The severity call, the role assignments, the revert, the escalation and the recovery are each one line with a time, in order                                                    |
| `handoff-open-items-owned` | Does every open item have one named owner and a time to check it?                                      | The recovery watch, the Resolved update, Maplewood's export and the postmortem each have a person's name and a time or date beside them                                         |
| `handoff-command-named`    | Does the note say who holds each role now and who has command once it is accepted?                     | It names the operations lead, communications lead, customer liaison and scribe, names the incoming commander, and says command passes when they acknowledge it                  |

## Scoring

The folder's rule: no pass mark and no comparison with anyone else. Each "no" names what to add.
The four pieces are finished when all nine are yes. A status-update check is a yes only when it
holds for every update it covers: two good updates beside one that promises a recovery time is a
"no" on `only-confirmed-facts` that names the third.

Score the updates against what was known when each was sent. At 10:28 UTC nobody knew the cause,
so an update dated 10:28 that names it is a "no", however accurate it turned out to be.

## Worked example

This worked example is for a different Inkwell incident, so it shows every check without handing
over INC-204's updates: **INC-187, the Tuesday search timeout storm**. A search release shortened
how long results are cached from five minutes to five seconds, morning classes at two school
districts sent the same searches over and over, and search in Notebooks timed out for 38 minutes
(10:14 to 10:52 UTC). Notebooks themselves opened and saved normally throughout. Rowan Castillo
was incident commander and handed over to Sam Whitfield at 10:55 UTC.

```text
Status update   Investigating, 10:22 UTC
  What is happening:  Since 10:14 UTC, searching for notebooks and templates in Inkwell Notebooks
                      is very slow or ends with "Search is taking too long".
  What is safe:       Your notebooks are not affected. Opening, editing and saving work normally.
  What to do now:     Open notebooks from Recent or from a class folder instead of searching.
  Next update by:     10:40 UTC

Status update   Identified, 10:38 UTC
  What is happening:  Search in Inkwell Notebooks is still slow or timing out. We have found the
                      cause: a change we made this morning makes search repeat work it used to
                      remember, and it cannot keep up with morning classes.
  What is safe:       Notebooks, editing and saving are unaffected, as before.
  What to do now:     Keep using Recent and class folders. There is no need to sign out or reload.
  Next update by:     10:55 UTC. We are undoing the change now and will say here when search is
                      back; we do not have a reliable time for that yet.

Status update   Resolved, 10:54 UTC
  What is happening:  From 10:14 to 10:52 UTC, search in Inkwell Notebooks was slow or timed out.
                      Search has worked normally since 10:52 UTC.
  What is safe:       No notebooks or edits were affected at any point.
  Why:                A change to how long search remembers recent results reached everyone at
                      once, without a test under classroom traffic. We have undone it.
  What happens next:  We are reviewing how search changes are tested and released, and will post
                      what we are changing on this page by Friday, May 8.
```

```text
Handoff note   INC-187, 10:55 UTC, from Rowan Castillo to Sam Whitfield
  State now:      SEV-2, mitigated. Search has answered normally since 10:52 UTC. Customers see
                  nothing wrong now. Not yet closed: we are watching until 11:25 UTC.
  Done so far:    10:14  search starts timing out (alert at 10:16)
                  10:20  SEV-2 declared: search unusable for about 3,100 students, notebooks fine
                  10:21  roles assigned (below)
                  10:31  cause confirmed: search release 3.2.1 cut result caching to 5 seconds
                  10:34  decided to roll back 3.2.1 and not to raise database capacity
                  10:36  paged the search team's on-call to confirm the rollback is safe; it is
                  10:52  rollback complete, search latency back under 400 ms
                  10:54  Resolved update published
  Still open:     Watch search latency until 11:25 UTC          Kai Nakamura
                  Reply to Maplewood and Oakridge administrators   Taylor Brooks, by 12:00 UTC
                  Release 3.2.1 stays blocked until reviewed       Kai Nakamura, flag set at 10:53
                  Postmortem INC-187                               Alex Chen, draft by Friday, May 8
  Roles now:      Operations: Kai Nakamura. Communications: Robin Okafor.
                  Customer liaison: Taylor Brooks. Scribe: Devon Park (timeline in #inc-187).
  Command:        Sam Whitfield has command when Sam replies "I have command" in #inc-187.
                  Until then it is still Rowan's.
```

### Where it shows

| ID                         | Where it shows                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `impact-in-customer-words` | Each `What is happening` names searching and the message customers see, with 10:14 UTC; no update says cache, TTL, replica or release number      |
| `safe-and-what-to-do`      | The 10:22 and 10:38 updates each say notebooks, editing and saving are unaffected, and give one instruction: use Recent and class folders         |
| `only-confirmed-facts`     | The 10:22 update names no cause (it was confirmed at 10:31); the 10:38 update says outright that there is no reliable time for recovery           |
| `next-update-kept`         | 10:22 promises 10:40 and the next is dated 10:38; 10:38 promises 10:55 and the next is dated 10:54                                                |
| `blameless-close`          | The Resolved update gives 10:14 to 10:52 UTC, a `Why` about the change and its missing test, no person or school named, and a follow-up by a date |
| `handoff-state-now`        | `State now`: SEV-2, mitigated, what customers see, and that it is not closed until 11:25 UTC                                                      |
| `handoff-done-with-times`  | `Done so far`: eight lines, each with its time, including the decision not taken (database capacity) and the escalation at 10:36                  |
| `handoff-open-items-owned` | `Still open`: four items, each with one name and a time or date                                                                                   |
| `handoff-command-named`    | `Roles now` names all four roles; `Command` names Sam, the words that accept it, and who holds command until then                                 |

## Weaker example

```text
10:40  We are experiencing issues with search due to a cache TTL misconfiguration pushed in
       search 3.2.1. Engineers are working on it and it should be fixed in about 10 minutes.

10:58  All fixed! Sorry for any inconvenience.

Handoff to Sam: search is back, Kai rolled back the bad release. Should be fine now, ping me if
anything comes up. Postmortem TBD.
```

This is a common first draft: written late, by someone who knows the cause and assumes the reader
does too. There are two updates where three were owed.

| ID                         | Yes or no | Note                                                                                                                                                                                                  |
| -------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `impact-in-customer-words` | No        | "Issues with search" and "cache TTL misconfiguration" tell a teacher nothing about what fails or since when, and the first notice comes 26 minutes in. Support answers the same question 3,000 times. |
| `safe-and-what-to-do`      | No        | Neither update says notebooks are safe or how to open one without search, so classes stop working when they did not have to.                                                                          |
| `only-confirmed-facts`     | No        | "About 10 minutes" was a hope. It took 12, so the one number customers were given was wrong, and the next update will be believed less.                                                               |
| `next-update-kept`         | No        | No update names a time for the next. Customers cannot tell silence from "nothing new", and the commander is asked for a status every two minutes.                                                     |
| `blameless-close`          | No        | "All fixed!" gives no times, no cause and no follow-up. A school deciding whether to trust search during exams has nothing to go on.                                                                  |
| `handoff-state-now`        | No        | "Search is back" is not a state: Sam cannot tell the severity, whether the incident is still open, or whether anyone is watching.                                                                     |
| `handoff-done-with-times`  | No        | One event, no times. If search slows again at 11:10, Sam does not know what was already tried or what was ruled out.                                                                                  |
| `handoff-open-items-owned` | No        | "Postmortem TBD" has no owner and no date, and the blocked release and the school administrators are not mentioned at all. Unowned items are the ones that get dropped.                               |
| `handoff-command-named`    | No        | "Ping me if anything comes up" leaves command with the person going off shift. "Kai rolled back the bad release" also names a person where the timeline would name an action.                         |

## Notes

- **The browser half only.** Week 16's local-lab half plays the same roles on a real drill, where
  the updates are written while someone else is fixing a service that is really broken. It needs
  the `sra` lab (epic #7), which is not built yet. This rubric is meant to serve that half
  unchanged.
- **Chosen in the simulation, written in the Keep.** The lesson's simulation offers each update as
  a set of candidates. A learner who copies the candidate they chose has skipped the exercise; the
  rubric cannot tell, and the lesson says so plainly.
- **The handoff checks assume the path played.** `handoff-done-with-times` lists the escalation to
  the database on-call, which a learner who took the other route to the goal reaches five minutes
  later. A note that matches the learner's own timeline is a yes.
- **The score is not saved.** Like the week 6, 11, 12 and 13 rubrics, the ticks live on the lesson
  page while it is open. The rubric IDs are permanent, for the day they are stored.
- **INC-187's details are this example's assumptions.** The Tuesday search timeout storm is a
  Wheel of Misfortune incident (`packages/engine/wheel/scenarios/searchTimeoutStorm.ts`); its
  incident number, the commander's name and the times after 10:14 UTC are made up here.
