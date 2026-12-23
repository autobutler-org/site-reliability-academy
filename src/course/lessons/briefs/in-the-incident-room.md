### The one thing

In a live incident, non-engineers protect both customers and the speed of recovery by calling
severity from customer impact, routing questions through the Incident Commander, and sending status
updates that give people facts they can use.

### Hook

On February 28, 2017, a mistyped command during routine debugging took down Amazon S3’s index and
placement subsystems in US-EAST-1 for roughly four hours, disrupting websites and applications
across the internet. Customers watched their own services fail—yet Amazon’s Service Health Dashboard
kept showing green status icons for S3 because the dashboard’s own administrative tool depended on S3
to update its status, forcing AWS to post updates on Twitter instead. During a real outage, why do
clear severity calls, disciplined roles, and honest, timely status updates matter just as much as
the commands responders run?
[AWS's summary of the February 28, 2017 S3 service disruption](https://aws.amazon.com/message/41926/)

### Beats

1. **Severity follows customer impact, not how scary or calm the graphs look.** Server crash charts
   can stay completely green while thousands of customers cannot save their work, and a single
   solid-red database bar can look catastrophic even when stored data is safe and reading still
   works. Calling severity from concrete customer impact—how many people are hurt, which core
   journey is broken, and whether data is at risk—triggers the right level of response without
   sleeping through a real outage or paging the entire company unnecessarily.
   _Diagram:_ two misleading infrastructure charts ("0 crashes, 38% CPU" and "100% red DB bar")
   both crossed out, pointing instead to a customer-impact card ("6,400 writers cannot save, stored
   notebooks intact → SEV-2").
2. **Clear roles protect the people fixing the system.** Incident response splits coordination from
   hands-on debugging: the Incident Commander owns decisions and fields questions, the Operations
   Lead stays focused on mitigating the failure, the Customer Liaison brings concrete customer
   impact and workarounds into the room, and the Communications Lead owns public updates and
   executive briefings. Direct-messaging the busy engineer or pulling them into an executive thread
   feels urgent, yet every interruption slows down the actual fix.
   ([Site Reliability Engineering, ch. 14, "Managing Incidents"](https://sre.google/sre-book/managing-incidents/).)
   _Diagram:_ a hub-and-spoke incident room diagram showing Support, Sales, and Executives routing
   through Customer Liaison, Communications Lead, and Incident Commander, with a shield around the
   Operations Lead working the mitigation.
3. **Status updates that help—and the four ways updates hurt.** A helpful update answers four
   questions in plain English: what is broken for customers, whether stored data is safe, what
   customers can do right now, and when the next update will arrive (a firm cadence, never a guessed
   ETA). Four classic mistakes do real harm: promising a recovery time nobody can keep, pasting
   internal technical jargon no customer can act on, staying silent until everything turns green,
   and blaming an engineer or team in public.
   ([The Site Reliability Workbook, ch. 9, "Incident Response"](https://sre.google/workbook/incident-response/).)
   _Diagram:_ a five-row status-update card strip comparing one green-checked "Helpful update"
   against four red-crossed failure modes ("Fake ETA", "Raw jargon", "Silence", and "Blame").
4. **Mitigation without a clear closing explanation leaves the loop open.** Flipping a status banner
   to green with "All fixed!" leaves customers wondering what happened and whether tomorrow’s
   deadlines are safe. Closing with a short, blameless summary of what failed in the system,
   confirmed data safety, and the safeguard coming next rebuilds trust—and hands clean facts into
   the postmortem that follows.
   ([PagerDuty Incident Response Documentation](https://response.pagerduty.com/).)
   _Diagram:_ a three-beat closing timeline ("Service recovers" → "Plain, blameless Resolved summary"
   → "Postmortem and follow-up safeguards"), contrasted with a dead-end "All fixed!" badge spawning
   repeat support tickets.

### Handoff

Now step into Inkwell’s incident room during a live Notebooks outage: play the same incident first
as Customer Liaison and then as Communications Lead to call severity from customer impact, protect
the responder through the Incident Commander, and send status updates that actually help.
