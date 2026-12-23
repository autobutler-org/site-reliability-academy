### The reading club

Read these four before the exercise. Each is the organization's own account of something that went
wrong, and they were chosen because they differ. None is reproduced here: follow the link, read
the original, and answer the same three questions about each, in writing.

1. **What were the contributing factors?** List them yourself, whether or not the write-up does.
2. **Where does the language blame?** Quote the phrase, and say who or what it points at.
3. **Which action items would actually get done?** For each, who owns it, by when, and how would
   an outsider tell?

**[Amazon: the S3 service disruption of February 28, 2017](https://aws.amazon.com/message/41926/).**
The one from this week's brief, and the one to read first. A mistyped command is in the first
paragraph, and the rest is about the tool and the system. Count the conditions it names that were
true before that morning. Then look at its changes: which are stated as already done, which as
promised, and is there a date on any of them?

**[The FAA: statements on the NOTAM system outage of January 11, 2023](https://www.faa.gov/newsroom/faa-notam-statement).**
The system that gives flight crews safety notices went down overnight, and the FAA paused every
domestic departure in the United States until 9 a.m. Eastern. Read the statements from the bottom of the page up, in
the order they were issued. The last one gives the cause as "contract personnel unintentionally
deleted files". This is a set of public statements and not a postmortem, and that is why it is on
the list: it is where most accounts stop. Write down the questions a contributing-factors section
would have to answer. Why could one person's deletion stop the whole system? What happened to the
backup? Compare it with the S3 summary, which starts in the same place.

**[Cloudflare: the outage of December 5, 2025](https://blog.cloudflare.com/5-december-2025-outage/).**
A detailed, fast, technically honest write-up of the second large outage in less than three weeks.
It says that the changes promised after the first one would have helped, and that "we have not
finished deploying them yet". Find what was promised in
[the November 18 write-up](https://blog.cloudflare.com/18-november-2025-outage/).
Which of them had an owner and a date that a reader could see? What does this post promise, and by
when? What would you have ranked first on November 19?

**[NASA: the Mars Climate Orbiter Mishap Investigation Board, Phase I report (PDF)](https://llis.nasa.gov/llis_lib/pdf/1009464main1_0641-mr.pdf).**
One from outside software operations. A spacecraft was lost in 1999 because one team's software
produced thruster data in English units and another's expected metric. The executive summary names
that as the root cause, the "failure to use metric units", and then lists eight contributing
causes. Read the summary and the root cause and contributing causes sections. If you could fix
only the root cause or only the contributing causes, which protects the next mission? Which of the
eight are about people being asked to do more than they were staffed or trained for?

If you are studying with others, each take one, then tell the group your answers before anyone
reads the rest.

### How the exercise plays

The exercise below is the first draft of the postmortem for INC-204, the Inkwell Notebooks outage
you commanded in week 16. Its timeline is the one a commander's scribe would have kept on the run
that reached the goal: SEV-2 declared at 10:28 UTC, the revert merged at 10:44, the database
on-call paged, command handed over at 11:09. If your own run went differently, the draft is still
the one on the table.

It has three parts and five steps. Nothing is typed.

1. **Blame.** Mark the four sentences that blame someone, three of them in the timeline, then
   choose a rewrite for each. Marking a sentence that only names a person tells you why it is fine.
   The wrong rewrites are the ones people really write: blame moved to someone else, a passive
   sentence that hides what happened, and a polite one that drops the fact.
2. **Factors.** The draft's analysis is one line that begins "Root cause". Ten statements from the
   review are on the table. Keep the five that are contributing factors and leave the five that
   are not, one of which is the tempting one-line cause.
3. **Action items.** The draft has four: "look into", "be more careful", "improve", "update". Choose
   the version of each that someone could finish. Then rank them, with two more that the review
   proposed, against two dates when the same conditions will be met again, and play the two weeks
   that follow. The ranking decides the order the work is done in, and so what is finished by each
   date.

You can do the parts in any order and check each as often as you like. If you played Reliability
for Everyone module 7, you have met this incident's postmortem from a product person's seat. This
is the engineer's version, with week 16's timeline and a different job.

### Writing your postmortem

The Keep for this week is a postmortem you write yourself, away from this page. Which incident to
write about is in the Keep below. Use this form, or your team's own.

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

Write the timeline first, from your notes and the scribe's record, before you write any cause.
When a sentence wants the words "should have" or "failed to", write down instead what the person
was looking at. Then score the result against the rubric in the Keep.

### What waits for the local lab

The spec has you write this postmortem for one of your week 15 drills, where you did the
troubleshooting yourself on a broken service on your own machine. Those drills need the `sra` lab,
which is not built yet.
