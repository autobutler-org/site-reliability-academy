### The one thing

An incident is a coordination problem before it is a technical one: someone has to decide, someone
has to fix, someone has to tell people, and someone has to write it down, and those are four
different people.

### Hook

On April 5, 2022, a maintenance script at Atlassian was given the wrong list of IDs and deleted 883
sites belonging to 775 customers in 23 minutes. Some of those customers were without Jira and
Confluence for up to 14 days. The engineering was hard, but it is not what customers remembered.
The script had also deleted the contact details Atlassian needed to reach them, and the first broad
public message did not come until April 7, more than a day and a half in. Atlassian's own review
says it had no communications playbook that named roles and responsibilities, and that it should
have acknowledged the incident early and repeated the two facts customers most needed: this was not
an attack, and their data was not lost. If the fix is going as fast as it can, what is everyone who
is not fixing it supposed to be doing?
[Atlassian's post-incident review of the April 2022 outage](https://www.atlassian.com/engineering/post-incident-review-april-2022-outage)

### Beats

1. **Severity is a statement about customers, and the commander makes it first.** A severity tells
   the company how many people to interrupt, so it has to rest on what customers cannot do, how
   many of them, and whether their data is at risk. Graphs help find the cause; they do not set
   the severity. A calm dashboard with thousands of blocked users is a serious incident, and one
   red panel with nobody hurt is not. Declaring is cheap to correct in either direction, and
   waiting for certainty is not.
   _Diagram:_ two columns, "what the graphs say" and "what customers can do", with the severity
   arrow drawn only from the second.
2. **The commander does not debug.** The incident commander owns the decisions and the shape of the
   room: who is operations lead, who is communications lead, who talks to customers, who is scribe.
   The moment the commander opens a console, nobody is answering the executive, nobody is deciding
   whether to escalate, and the responder starts getting interrupted. This is hardest for the
   engineer who knows the system best, which is exactly who usually ends up in the seat.
   ([Site Reliability Engineering, ch. 14, "Managing Incidents"](https://sre.google/sre-book/managing-incidents/).)
   _Diagram:_ the same four people drawn twice: once all leaning over one terminal, once each at
   their own job with the commander in the middle and nothing in the commander's hands.
3. **Escalating and handing off are decisions, not failures.** "I have never done that here" is
   the sentence that means the room is missing someone, and paging them costs minutes. A commander
   at the end of a shift is also a risk. Command passes in writing, from the scribe's timeline,
   and it has not passed until the next person says "I have command". No heroes: the incident
   should not depend on one person staying awake.
   _Diagram:_ a baton with a note tied to it (state now, done, open, owners, next check), passing
   between two hands, with "I have command" on the receiving side.
4. **A status update is for someone deciding what to do in the next ten minutes.** It says what is
   broken in the customer's words, what is safe, what to do now, and when the next update comes.
   It contains only confirmed facts. The promise to keep is the time of the next update, never the
   time of the fix. The last update closes the loop: when it started and ended, why in plain words
   with nobody named, and what changes.
   _Diagram:_ three status cards on a clock face (Investigating, Identified, Resolved), each with
   its "next update by" time landing on the next card.

### Handoff

You are about to take the commander's seat in an Inkwell outage, and you know the database better
than the person fixing it. Leave it alone, run the room, and then play it again as the person who
writes the three updates.
