# Rubric: A postmortem

|           |                                                                                                                                                       |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact  | A written postmortem for one incident: summary, customer impact, timeline, trigger, contributing factors, what went well and action items             |
| Week      | 17, Practitioner                                                                                                                                      |
| Of        | One of the learner's week 15 drills. Until the local lab ships: INC-204 at Inkwell Notebooks, the incident commanded in week 16 (made up)             |
| Lesson    | `postmortem-contributing-factors`, which ends with it as the Keep: the learner scores their own postmortem against these checks on the lesson page    |
| Source    | [`docs/design/week-17-postmortems.md`](../design/week-17-postmortems.md) and `packages/engine/postmortem/scenarios/notebooksReview.ts`                |
| Good when | Someone who was not there can say what happened, why it was possible, and what will be different by which date, without learning who to be angry with |

Blameless postmortems are discussed in
[_Site Reliability Engineering_, chapter 15: Postmortem Culture](https://sre.google/sre-book/postmortem-culture/)
and [_The Site Reliability Workbook_, chapter 10](https://sre.google/workbook/postmortem-culture/)
(both link-only, CC BY-NC-ND), and investigation technique in
[the Howie Guide](https://docs.pagerduty.com/ops-guides/howie-guide). This rubric and its examples
are original.

## The form

```text
Postmortem   <incident>, <date>, <severity>, written by <names>

Summary             Two or three sentences: what customers could not do, for how long, what
                    set it off and what ended it.
Customer impact     Who was affected and how many. What they saw. What was lost and what was not.
Timeline            <time, UTC>  <what happened, was seen or was decided, and by whom>
                    From the first effect on customers to recovery. Include when it was
                    detected, declared and mitigated.
Trigger             The event that set it off, and why it made sense at the time.
Contributing        Conditions that were true before the trigger and are still true now. For
factors             each: did it make the incident possible, bigger, or longer?
What went well      What worked, including luck. Say which is which.
Action items        <owner>: <what changes>. Done when <a check someone else can run>. Due <date>.
                    Say which contributing factor each one changes.
```

## Criteria

The checks do not name an incident, so the same eight serve INC-204 now and a week 15 drill later.

| ID                         | Check                                                                                      | Yes when                                                                                                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `impact-in-customer-terms` | Does it say what customers could not do, how many of them, and for how long?               | The summary or impact section names the action that failed in the customer's words, a count or share of customers, a start and an end time, and what was and was not lost. No internal part stands in for the impact                            |
| `timeline-with-times`      | Does every timeline entry have a time, from the first effect on customers to recovery?     | Each entry starts with a clock time and a time zone is stated. The entries include when it started, when and how it was detected, when it was declared, each mitigation tried, and when it ended                                                |
| `factors-not-one-cause`    | Does it name a trigger and at least three contributing factors, with no single root cause? | The trigger is one event, stated with why it made sense at the time. At least three separate conditions are listed that were true before the trigger, and between them they cover what made it possible and what made it last as long as it did |
| `no-sentence-blames`       | Is there no sentence that blames a person, a team or a customer?                           | No sentence says or implies "should have", "failed to", "forgot", "careless" or "human error". People are named only with what they did, saw or decided, and a customer using the product is never the cause                                    |
| `what-went-well`           | Does it say what went well, specifically?                                                  | At least two things are listed that shortened the incident or limited the harm, each concrete enough to repeat on purpose. Anything that was luck is labeled as luck                                                                            |
| `action-items-owned`       | Does every action item have exactly one named owner?                                       | Each item begins with one person's name. None is owned by a team, a channel, "we" or "engineering"                                                                                                                                              |
| `action-items-dated`       | Does every action item have a date?                                                        | Each item carries a calendar date, and the items that prevent a repeat are dated before the next time the same conditions will be met                                                                                                           |
| `action-items-checkable`   | Could someone other than the owner tell that each action item is done?                     | Each item says "done when" and names something to look at or run: a test that fails today, a page that fires, a person who was not there following the runbook. Each names the contributing factor it changes, and none changes only a person   |

## Scoring

The folder's rule: no pass mark and no comparison with anyone else. Each "no" names what to add.
The postmortem is finished when all eight are yes.

The three action-item checks are a yes only when they hold for every item: four good items beside
one "improve monitoring" is a "no" on all three. `no-sentence-blames` is scored one sentence at a
time, and one "should have" is a "no". Read the document aloud to score it: blame is easier to hear
than to see.

## Worked example

This worked example is for a different Inkwell incident, so it shows every check without handing
over INC-204's postmortem: **INC-187, the Tuesday search timeout storm**, whose status updates and
handoff note are the worked example in [`status-updates.md`](status-updates.md).

```text
Postmortem   INC-187, Tuesday, May 5, SEV-2, written by Alex Chen with Rowan Castillo and Devon Park

Summary
  On Tuesday, May 5, about 3,100 students could not search for notebooks or templates
  in Inkwell Notebooks for 38 minutes, from 10:14 to 10:52 UTC. A search release shortened how
  long results are remembered from five minutes to five seconds, and morning classes at two
  school districts sent the same searches faster than search could answer them. Rolling the
  release back ended it.

Customer impact
  Search was slow or ended with "Search is taking too long" for about 3,100 people, most of them
  in classes that open the same template at the start of a lesson. Opening notebooks from Recent
  or a class folder, editing and saving all worked throughout. Nothing was lost. Support logged
  64 tickets, and two district administrators wrote in.

Timeline (UTC)
  09:40  Search release 3.2.1 reached every region. Its change list says "tune result caching".
  10:14  First search timeouts, as morning classes began at Maplewood and Oakridge.
  10:16  The search latency alert paged Kai Nakamura.
  10:20  Rowan Castillo took command and declared SEV-2: search unusable for about 3,100 people,
         notebooks unaffected. Roles assigned at 10:21.
  10:22  First status update published.
  10:25  Kai Nakamura raised the number of search copies from 6 to 12. Timeouts did not change.
  10:31  Kai Nakamura found that every search was reaching the database, and traced it to 3.2.1
         setting the result cache to 5 seconds.
  10:34  Rowan Castillo decided to roll back 3.2.1 and not to add database capacity.
  10:36  Paged the search team's on-call to ask whether a rollback would lose the search index.
         It would not.
  10:52  Rollback complete. Search latency under 400 ms.
  10:55  Command handed to Sam Whitfield in writing.

Trigger
  Release 3.2.1 changed the search result cache from 300 seconds to 5. The change was meant to
  make newly shared templates show up in search sooner, which teachers had asked for, and it did.

Contributing factors
  1. Made it possible: the cache time is a bare number in a settings file. Nothing in the release
     or its review showed how many more database queries a lower value produces.
  2. Made it possible: search is load tested with searches that are all different. Classroom
     traffic is the opposite, hundreds of people sending the same search in the same minute,
     and no test sends that.
  3. Made it bigger: search releases go to every region at once, at any time of day. This one
     arrived 34 minutes before the busiest search minute of the week.
  4. Made it longer: the alert is on latency and its runbook starts with "add copies". Adding
     copies cannot help when the database is the limit, and it used six minutes.
  5. Made it longer: no document says whether a search rollback keeps the index, so it took a
     page to another team to find out.

What went well
  - The latency alert paged two minutes after the first timeout, before any customer wrote in.
  - The first status update told teachers to open notebooks from Recent or a class folder, and
    ticket volume fell after it.
  - Luck: 3.2.1 contained no index change. If it had, the rollback would not have been safe.

Action items
  - Kai Nakamura: a search release that lowers the cache time below 60 seconds fails its check
    unless it carries a load test result. Done when a test release setting 5 seconds fails.
    Due Friday, May 8. (Factor 1.)
  - Alex Chen: add a classroom pattern to the search load test, 300 users sending the same ten
    searches within one minute. Done when release 3.2.1 fails it in staging. Due Wednesday,
    May 13. (Factor 2.)
  - Sam Whitfield: search releases go to one region first and wait 30 minutes, and none start
    between 09:00 and 11:00 UTC on school days. Done when the release tool refuses one at 09:30.
    Due Friday, May 15. (Factor 3.)
  - Kai Nakamura: the search latency runbook opens with "check database queries per second
    before adding copies", and says that a rollback keeps the index unless the release notes say
    "index change". Done when an engineer who was not in INC-187 uses it in a drill and reaches
    the rollback in under ten minutes. Due Wednesday, May 20. (Factors 4 and 5.)
```

### Where it shows

| ID                         | Where it shows                                                                                                                                           |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `impact-in-customer-terms` | `Summary` and `Customer impact`: could not search, about 3,100 people, 10:14 to 10:52 UTC, the message they saw, and that notebooks and saving were fine |
| `timeline-with-times`      | Eleven entries, each with a time, headed UTC: start 10:14, detected 10:16 by an alert, declared 10:20, two mitigations (10:25 and 10:34), ended 10:52    |
| `factors-not-one-cause`    | `Trigger` gives the cache change and the request behind it. Five factors follow, two for possible, one for bigger and two for longer                     |
| `no-sentence-blames`       | Kai adding copies at 10:25 is an entry with its result, and factor 4 explains it by the runbook. Nobody "should have" anything                           |
| `what-went-well`           | Three items, the third labeled as luck                                                                                                                   |
| `action-items-owned`       | Four items, each starting with one name                                                                                                                  |
| `action-items-dated`       | May 8, 13, 15 and 20. The check on the setting that caused it is first, three days after the incident                                                    |
| `action-items-checkable`   | Each has a "Done when" that fails today, and a factor number in brackets. None is about training or taking care                                          |

## Weaker example

```text
INC-187 postmortem

Search went down on Tuesday morning for about 40 minutes because of a bad release.

Root cause: human error. The developer set the cache TTL to 5 seconds instead of 5 minutes and
nobody caught it in review. Kai then wasted time scaling the search pods, which was never going
to work, before finally finding the real problem.

Timeline: release went out, search fell over when schools came online, we rolled back.

Action items:
- Be more careful with cache settings
- Improve search monitoring
- Better load testing
- Team to review the runbook
```

This is a common first draft: written from memory by someone who was there, for readers who were
there too.

| ID                         | Yes or no | Note                                                                                                                                                                                                        |
| -------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `impact-in-customer-terms` | No        | "Search went down" does not say for whom or what they saw, and it hides that notebooks worked. The next person deciding a severity for a search problem has nothing to compare it with.                     |
| `timeline-with-times`      | No        | Three events and no times. Nobody can tell that detection took two minutes and the fix took thirty-six, which is where the time went.                                                                       |
| `factors-not-one-cause`    | No        | One root cause, and it is the trigger. The load test, the all-regions release and the runbook are all still as they were, waiting for the next setting.                                                     |
| `no-sentence-blames`       | No        | "The developer", "nobody caught it" and "Kai then wasted time" blame three sets of people. Kai followed the runbook. The next on-call engineer who reads this will be slower to act and quicker to hide it. |
| `what-went-well`           | No        | Nothing is listed, so the alert that paged in two minutes and the status update that cut ticket volume are not written down as things to keep.                                                              |
| `action-items-owned`       | No        | Three items have no owner and the fourth has "team". On the day of the next search incident, nobody will have been the person who did not do them.                                                          |
| `action-items-dated`       | No        | No dates. Classes start at the same time next Tuesday.                                                                                                                                                      |
| `action-items-checkable`   | No        | "Be more careful", "improve" and "better" can be declared done at any moment by anyone. The first changes a person and nothing else.                                                                        |

## Notes

- **A temporary subject.** The spec (`docs/curriculum.md` section 4, Phase 4) has the learner write
  this postmortem for a week 15 drill. Week 15's drills run on the `sra` lab (epic #7), which is
  not built yet, so the lesson's Keep asks for INC-204 until it is. The sentence that says so is
  one constant in `src/course/lessons/phase4.ts`, and no check here names an incident.
- **Reviewed in the exercise, written in the Keep.** The lesson's exercise is a review of a draft
  INC-204 postmortem. A learner who copies its good sentences has skipped the Keep; the rubric
  cannot tell, and the lesson says so plainly.
- **"At least three" is a floor, not a target.** A real incident has as many factors as it has. The
  number is there so that a trigger and one factor does not pass.
- **The score is not saved.** Like the other rubrics, the ticks live on the lesson page while it is
  open. The rubric IDs are permanent, for the day they are stored.
- **INC-187's details are this example's assumptions.** The incident number, names and times up to
  10:55 UTC follow [`status-updates.md`](status-updates.md). The 09:40 release time, the 10:25
  scaling attempt, the ticket count and the action items are made up here.
