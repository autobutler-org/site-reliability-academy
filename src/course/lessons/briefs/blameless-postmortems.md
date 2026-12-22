### The one thing

A blameless postmortem turns an outage into lasting reliability only when it stays honest about
what failed in the system—and when product and engineering actually fund the follow-up work on the
roadmap.

### Hook

On October 21, 2018, a 43-second network hiccup during routine equipment maintenance snowballed
into 24 hours and 11 minutes of degraded service on GitHub. In the days afterwards, GitHub could
have pinned the outage on the technician who swapped the optical link or the responders working the
recovery. Instead, they published a clear, blameless analysis walking through how automated
cross-region failover behaved as designed, why they chose data integrity over speed, and the
concrete engineering changes they were putting on their roadmap. When something breaks on your
watch, why does blaming a person make the next outage more likely—and why do good postmortems still
fail if their action items never beat product features for capacity?
[GitHub's October 21 post-incident analysis](https://github.blog/news-insights/company-news/oct21-post-incident-analysis/)

### Beats

1. **Why blame destroys the information you need most.** People rarely come to work trying to break
   production; they act with the tools, guardrails, and context they had at the moment. When a
   postmortem punishes an individual ("Alex was careless"), engineers learn to hide mistakes, soften
   timelines, and avoid touching risky systems—leaving the real hazard untouched for the next person
   on shift.
   ([Site Reliability Engineering, ch. 15, "Postmortem Culture: Learning from Failure"](https://sre.google/sre-book/postmortem-culture/).)
   _Diagram:_ two loops side by side—a "Blame loop" (Outage → Fault a person → Fear & silence →
   Same system gap → Next outage) next to a "Learning loop" (Outage → Inspect the system → Candid
   facts → Guardrails built → Outage class eliminated).
2. **Blameless does not mean vague or polite.** Removing blame is not the same as hiding behind
   passive voice ("an issue occurred") or erasing concrete facts ("a routine deploy ran"). A strong
   postmortem keeps every timestamp, number, and causal mechanism intact while asking what in the
   tooling, alerts, or architecture allowed one normal human step to hurt customers.
   ([Etsy Code as Craft, "Blameless PostMortems and a Just Culture"](https://codeascraft.com/2012/05/22/blameless-postmortems/).)
   _Diagram:_ a three-column rewrite strip for one incident sentence: "Blaming" (red X, points at a
   name), "Passive / vague" (red X, blurs the facts), and "Blameless & factual" (green check, names
   the exact system mechanism).
3. **Why action items die in a drawer without product buy-in.** A postmortem that lists ten
   follow-up tasks changes nothing on its own. Engineering time is finite: every action item competes
   with customer features, renewals, and launches for the same quarterly capacity. If product treats
   postmortem follow-through as "extra engineering homework," the action items quietly slip and the
   exact same class of outage returns next quarter.
   ([The Site Reliability Workbook, ch. 10, "Postmortem Culture: Learning from Failure"](https://sre.google/workbook/postmortem-culture/).)
   _Diagram:_ a quarterly capacity bar split between "Preventive action items" and "Product roadmap
   features," with a cut-off line labeled "10 weeks of team capacity."
4. **Follow-through is a product prioritization decision, not all-or-nothing.** Skipping every
   action item invites repeat outages that derail future sprints anyway. Funding every proposed
   rewrite starves customer commitments and stalls the business. Strong product and SRE teams pick
   the targeted, high-leverage fixes that eliminate the failure mode while keeping key customer
   milestones on track.
   _Diagram:_ three miniature quarterly roadmaps—"0 action items" (repeat outages), "All action
   items" (committed renewal slips), and "Right-sized prevention + key features" (zero repeats and
   commitments met).

### Handoff

Now read the draft postmortem from a 47-minute Inkwell Notebooks outage, find and rewrite the
sentences that blame people instead of systems, and rank the resulting action items against next
quarter's product roadmap to see how your plan plays out.
