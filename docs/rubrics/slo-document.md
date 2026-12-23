# Rubric: SLO document and error budget policy

|           |                                                                                                                                         |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact  | Two short written documents: an SLO document, and the error budget policy that says what happens when its budget is spent               |
| Week      | 12, Practitioner (browser half; the recording rules that implement the SLOs belong to the local lab)                                    |
| Of        | Inkwell Notebooks: availability, 99.9% over a rolling 30 days                                                                           |
| Lesson    | `error-budget-policy`, which ends with it as the Keep: the learner scores their two documents against these checks on the lesson page   |
| Source    | [`docs/design/week-12-policy.md`](../design/week-12-policy.md) and [`docs/design/everyone-module-5.md`](../design/everyone-module-5.md) |
| Good when | A product owner and an engineer who were not in the room can both tell what happens next when the budget runs out, and why              |

Inkwell Notebooks is made up. Its SLO, budget and customer SLA are the module 5 and week 12 design
notes' assumptions, not measurements.

[_The Site Reliability Workbook_](https://sre.google/workbook/table-of-contents/) has an
[example SLO document](https://sre.google/workbook/slo-document/) (Appendix A) and an
[example error budget policy](https://sre.google/workbook/error-budget-policy/) (Appendix B). Both
are link-only (CC BY-NC-ND): read them for shape. This rubric, its form and its examples are
original and reproduce neither.

## The form

```text
SLO document
  Service:         <product, and who uses it>
  Agreed by:       <roles on both sides>, <date>. Review by <date>.
  SLI:             the proportion of valid <events> that <are good>, measured at <where>
  SLO:             <target> over <window>
  Error budget:    <the budget in minutes or failed requests>
  Why this target: <what the service has done, and what sits below it, such as an SLA>

Error budget policy
  When the budget is spent:  <what changes, and what ends it>
  Override:                  <who decides, on what request, and what is scheduled after>
  What counts:               <every user-facing minute, and what the cause changes>
  While budget is left:      <what the product side gets>
  Signed:                    <roles on both sides>
```

## Criteria

The first four checks are for the SLO document and the last four for the policy.

| ID                      | Check                                                                                                        | Yes when                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `service-and-owners`    | Does the SLO document name the service, who uses it, who agreed to it and when it is reviewed?               | It names Inkwell Notebooks and its users, the product and SRE roles that agreed it, the date, and a date to review it by.                                                                    |
| `sli-stated`            | Is the SLI written as a proportion of good events over valid events, with where it is measured?              | It reads "the proportion of valid … that …", says which events are valid and what makes one good, and names one measuring point.                                                             |
| `target-window-budget`  | Does the SLO give a target, a window and the error budget they leave?                                        | It states 99.9% over a rolling 30 days and works the budget out as 43.2 minutes, so a reader does not have to do the arithmetic.                                                             |
| `why-this-target`       | Does the document say why this target and not a tighter or looser one?                                       | It gives a reason from what the service has done or what a tighter target would cost, and names the 99.8% customer SLA that sits below the SLO.                                              |
| `consequence-and-exit`  | Does the policy say what changes when the budget is spent, and what ends that state?                         | It names a consequence for feature launches that takes effect without a new decision, and the condition that lifts it, such as the rolling budget being back above zero.                     |
| `override-with-a-price` | Does the policy say who can override it, how, and what follows an override?                                  | It names a role above both sides, a written request that states the risk, and what is scheduled afterwards. "Nobody" and "whoever wants to" are both a no.                                   |
| `what-counts`           | Does the policy say what counts against the budget, including planned maintenance and a dependency’s outage? | It counts every minute users could not use the service, says so for planned maintenance and for a dependency’s outage, and says what the cause changes instead: the response, not the count. |
| `both-sides-sign`       | Does the policy say what the product side gets while budget is left, and is it signed by both sides?         | It gives product something concrete while budget is left, such as launching without a reliability sign-off, and carries the roles of both product and SRE as signers.                        |

## Scoring

The folder's rule: no pass mark and no comparison with anyone else. Each "no" names what to add.
The two documents are finished when all eight are yes. The policy checks are about what is written
down, not about which positions were taken in the lesson's negotiation: a learner who signed a
weak policy there and writes a sound one here scores yes.

## Worked example

This worked example is for a different product, **Inkwell Publish** and its page-availability SLO
from weeks 11 and 13 (99.8% over 30 days, measured at the load balancer), so it shows every check
without handing over the Notebooks documents.

```text
SLO document
  Service:         Inkwell Publish. Readers opening published pages, and the writers whose
                   pages they are.
  Agreed by:       Product owner, Publish; SRE lead, Publish. 2 March. Review by 1 June, or
                   sooner if the budget is spent in two windows running.
  SLI:             The proportion of valid page requests that are served successfully.
                   Valid: every GET for a published page that reaches the load balancer,
                   except requests from our own probes. Good: any response that is not a 5xx.
                   Measured at the load balancer, from its request log.
  SLO:             99.8% over a rolling 30 days.
  Error budget:    0.2% of about 57.3 million page requests in 30 days: about 114,600
                   failed requests.
  Why this target: Last month met 99.8% and would have missed 99.9% on day 18, on a day of
                   quiet 2% failures. Advertising partners are promised 99.5% a month, so the
                   SLO sits above the promise with room to notice a problem first.

Error budget policy
  When the budget is spent:  No feature launches for Publish. The team works the top item
                             from the last postmortem until the rolling 30-day budget is
                             back above zero. Security fixes and fixes for the cause of the
                             spend still ship.
  Override:                  Only the CTO, on a written request from the product owner that
                             states what is being launched, what could go wrong and who is
                             on call for it. The work the launch displaced is scheduled for
                             the following sprint, and the override is listed in the
                             quarterly review.
  What counts:               Every failed valid request, whatever caused it. Planned
                             maintenance counts. A CDN or cloud outage counts. When the
                             cause is a dependency, the response is to reduce how hard we
                             depend on it, and the launch stop still applies unless the CTO
                             lifts it by the override above.
  While budget is left:      Product decides what launches and when, with no reliability
                             sign-off. With more than half the budget left in the last week
                             of a window, product may schedule one high-risk launch and SRE
                             helps plan it.
  Signed:                    Product owner, Publish. SRE lead, Publish.
```

### Where it shows

| ID                      | Where it shows                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `service-and-owners`    | `Service` names the product and both kinds of user; `Agreed by` gives two roles, a date and a review date                            |
| `sli-stated`            | `SLI` is a proportion, says which requests are valid and which are good, and names the load balancer and its request log             |
| `target-window-budget`  | `SLO` gives 99.8% and a rolling 30 days; `Error budget` works it out as about 114,600 failed requests                                |
| `why-this-target`       | `Why this target` cites last month's history against 99.9% and the 99.5% promise to partners that sits below the SLO                 |
| `consequence-and-exit`  | `When the budget is spent`: launches stop with no new decision needed, and the stop lifts when the rolling budget is back above zero |
| `override-with-a-price` | `Override`: the CTO, a written request with the risk stated, the displaced work scheduled, and the override reviewed                 |
| `what-counts`           | `What counts` names planned maintenance and a dependency outage as counted, and says the cause changes the response                  |
| `both-sides-sign`       | `While budget is left` gives product the launch decision and a planned risky launch; `Signed` carries both roles                     |

## Weaker example

```text
Publish SLO: 99.9% uptime.

If we miss the SLO we will prioritize reliability work. Scheduled maintenance and third-party
outages are excluded. Exceptions can be approved by management.
```

This is a common first draft. It reads as a commitment, and nothing in it would change what
anyone does in the sprint the budget runs out.

| ID                      | Yes or no | Note                                                                                                                                                                                          |
| ----------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `service-and-owners`    | No        | Nobody is named as having agreed, and there is no date. When the budget is spent, the product owner can fairly say they never signed this.                                                    |
| `sli-stated`            | No        | "Uptime" is not an SLI: it does not say which events are counted or where. Two people will compute two different numbers and argue about whose is right during the incident.                  |
| `target-window-budget`  | No        | There is a target with no window and no budget. Nobody can say how much is left, so nobody can say when it is spent.                                                                          |
| `why-this-target`       | No        | 99.9% is asserted. Week 11's replay showed last month would have missed it, so this policy would be in force on day one.                                                                      |
| `consequence-and-exit`  | No        | "Prioritize reliability work" needs a fresh decision every time about what that means, which is the argument the policy exists to remove. Nothing says when it ends.                          |
| `override-with-a-price` | No        | "Management" is not a role, and approval costs nothing. An exception will be granted the first time a launch matters, and every time after.                                                   |
| `what-counts`           | No        | It says what is excluded, and excludes exactly the minutes users cannot tell apart from any others. The budget can read healthy while readers are being turned away.                          |
| `both-sides-sign`       | No        | The document only ever takes from product and nobody from product signed it. On call, that means the freeze is something engineering asks for, not something both sides already agreed to do. |

## Notes

- **The browser half only.** Week 12's activity also has the learner implement the SLOs as
  recording rules on their own cluster. That belongs to the local-lab half of week 12, once the
  `sra` lab exists, and no check here asks for it.
- **The score is not saved.** Like the week 6, 11 and 13 rubrics, the ticks live on the lesson page
  while it is open. The rubric IDs are permanent, for the day they are stored.
- **One document or two.** The Workbook keeps the SLO document and the policy apart, and so does
  the form here. A learner who writes them as one page with two headings scores the same.
