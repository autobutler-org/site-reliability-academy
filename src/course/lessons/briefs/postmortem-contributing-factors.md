### The one thing

A postmortem is finished when something about the system is different, so it has to find the
conditions that are still true today and give each one to a person with a date.

### Hook

On February 28, 2017, an engineer on the Amazon S3 team ran a command from an established playbook
to take a few billing servers out of service. One input was, in Amazon's words, "entered
incorrectly", and the command removed far more servers than intended, including ones that two
other S3 subsystems could not run without. S3 in Northern Virginia stopped answering for about
four hours, and so did the other AWS services that store their data in it. The easy write-up is
one line: human error. Amazon's summary does not use those words and does not stop there. It says the tool let
too much capacity be removed too quickly, that the subsystems had not been fully restarted in
years and took far longer to come back than anyone expected, and that the status dashboard could
not be updated because it depended on S3. Each of those was true the day before, and none of them
was the engineer's doing. If the typo is the cause, what exactly would you fix?
[Amazon's summary of the S3 service disruption](https://aws.amazon.com/message/41926/)

### Beats

1. **Blameless is about what you can fix, not about being kind.** A sentence that blames a person
   ends the investigation at that person, and the only fix it offers is a more careful person. The
   next engineer in the same seat, with the same tool and the same page in front of them, does the
   same thing. Blameless writing still names people and says what they did, saw and decided. What
   it leaves out is the verdict: "should have", "failed to", "carelessly". The useful question is
   why the action made sense at the time.
   ([Site Reliability Engineering, ch. 15, "Postmortem Culture"](https://sre.google/sre-book/postmortem-culture/).)
   _Diagram:_ the same timeline entry written twice, once ending in an arrow to a person and once
   ending in an arrow to the tool they were holding.
2. **"Human error" is where the investigation starts.** When someone made a mistake, you have
   found the place to start asking questions: what were they shown, what did the tool allow, what
   had always worked before? The answers are contributing factors: conditions that made the
   incident possible, made it bigger, or made it longer. An incident has a trigger and several
   factors, and fixing only the trigger leaves every factor waiting for the next trigger. A single
   "root cause" is a decision to stop looking.
   _Diagram:_ one spark (the trigger) landing on a stack of dry conditions, each labeled "made it
   possible", "made it bigger" or "made it longer".
3. **An action item is a promise with three parts.** One person who owns it, a date, and a way for
   someone else to tell that it is done. "Improve monitoring" has none of the three and will be in
   the next postmortem too. "Be more careful" is worse, because it changes a person and leaves the
   system alone. An item that is owned, dated and checkable can still be the wrong item if it
   retrains someone instead of changing what they are shown.
   _Diagram:_ "improve monitoring" on the left; on the right the same item as a card with three
   fields filled in: who, by when, done when.
4. **Follow-through is ranked against the next time, not the last time.** The conditions will be
   met again on some particular day, and the items that are finished before that day are the ones
   that count. Prevention ranks ahead of detection, and a small fix that lands this week ranks
   ahead of the proper rewrite that lands next quarter. The honest test of a postmortem is the
   next incident report: does it read like this one?
   _Diagram:_ a calendar with the incident on one day and "the conditions are met again" circled a
   week later, and action items laid along it in the order they finish.

### Handoff

You commanded INC-204. Its first draft is waiting for review: it blames four people, its analysis
is one line, and nobody could finish its action items. Read how four real organizations wrote
theirs, then fix this one.
