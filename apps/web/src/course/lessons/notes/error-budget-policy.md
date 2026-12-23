### How the negotiation works

You are the SRE for Inkwell Notebooks. The SLO is fixed before you start: 99.9% availability over a rolling 30 days, which is 43.2 minutes of error budget, with a customer SLA of 99.8% a sprint underneath it. What you negotiate is the error budget policy, one clause at a time, with Devon, the product owner:

1. **When the budget is spent**: what happens to feature launches.
2. **Who can override, and how**: what an exception takes.
3. **What counts against the budget**: planned maintenance and a dependency's outage.
4. **What product gets when budget is left**: the other side of the trade.

You choose a position for each clause; nothing is typed. Devon answers in character, and on some positions pushes back and asks you to hold or give way. When the four clauses are settled you both sign, and the quarter runs: six two-week sprints, played one at a time. You make no more choices after signing. Each sprint shows what the policy said, what Devon did about it, what happened to the service, and the budget both by the policy's count and by what users felt.

There is more than one agreement that holds for the whole quarter, and several that look reasonable and do not. **Negotiate again** runs the same quarter, with the same incidents and the same luck, under a different policy.

### Pair with someone playing module 5

Reliability for Everyone module 5, "Launch or fix?", is this same quarter from the product owner's seat: the same product, the same six sprints, the same incidents and the same budget. If you can, sit down with someone who is playing it. Sign your policy first, then have them play their quarter, and compare sprint 3 and sprint 4. The review at the end of your quarter lists the choices that give a module 5 player exactly the quarter you got.

### Writing the SLO document and the policy

The Keep for this week is two short documents, written away from this page. Use this form, or your team's own:

```text
SLO document
  Service:        <product, and who uses it>
  Agreed by:      <roles on both sides>, <date>. Review by <date>.
  SLI:            the proportion of valid <events> that <are good>, measured at <where>
  SLO:            <target> over <window>
  Error budget:   <the budget in minutes or failed requests>
  Why this target: <what the service has done, and what sits below it, such as an SLA>

Error budget policy
  When the budget is spent:  <what changes, and what ends it>
  Override:                  <who decides, on what request, and what is scheduled after>
  What counts:               <every user-facing minute, and what the cause changes>
  While budget is left:      <what the product side gets>
  Signed:                    <roles on both sides>
```

Write the policy you would sign, not the one you happened to end with. The Workbook's example documents are linked under Reading; read them for shape and write yours in your own words.

### What waits for the local lab

This browser lesson covers the SLO document, the policy and the negotiation. The other half of week 12 is implementing the SLOs as Prometheus recording rules on your own cluster. That needs the `sra` local lab, which is not built yet, so the recording rules come with the local lab and are not part of this lesson.
