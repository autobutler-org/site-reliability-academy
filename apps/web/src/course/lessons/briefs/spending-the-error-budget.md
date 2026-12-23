### The one thing

An error budget is not a penalty box — it is a shared allowance of risk that product and
engineering spend on purpose to ship changes, and stop spending when accidents use it up.

### Hook

On July 2, 2019, a single routine firewall-rule update pushed Cloudflare's edge CPUs to 100% and
caused 27 minutes of global 502 errors, dropping traffic by roughly 82%. At a 99.99% availability
target over a 90-day quarter, a service's entire error budget is about 13 minutes — meaning one
routine change spent more than two full quarters of reliability allowance in half an hour. If
every launch and migration carries risk, how does a product team decide how much risk it can
afford to spend, and when it has to stop?
[Details of the Cloudflare outage on July 2, 2019](https://blog.cloudflare.com/details-of-the-cloudflare-outage-on-july-2-2019/)

### Beats

1. **Turning a target into a budget.** An SLO target like 99.9% over a 90-day quarter is really
   two numbers: the 99.9% of requests that should succeed, and the remaining 0.1% — about 130
   minutes of outage equivalent — that is allowed to fail. That 0.1% is the error budget. Moving
   the target one notch tighter cuts the spending allowance sharply; moving it to 100% leaves zero
   allowance at all.
   ([The Site Reliability Workbook, ch. 2, "Implementing SLOs"](https://sre.google/workbook/implementing-slos/).)
   _Diagram:_ a 90-day bar split into two unequal slices — 99.9% "target reliability" and 0.1%
   "error budget (~130 min)" — stacked above 99.8% (~259 min) and 99.95% (~65 min) so the
   shrinking spending slice is visible at a glance.
2. **Spending the budget on purpose.** A team that finishes a quarter with 100% of its error
   budget untouched did not necessarily win — it may have moved too slowly and left features on
   the table. Launches, experiments, and risky infrastructure migrations are what an error budget
   is _for_: spending part of it deliberately is a product decision, not a mistake.
   ([Site Reliability Engineering, ch. 3, "Embracing Risk"](https://sre.google/sre-book/embracing-risk/).)
   _Diagram:_ a quarterly burn-down line stepping cleanly down from 100% to 80% on a planned
   feature launch and down to 40% on a planned migration, both labeled "spent on purpose" while
   staying comfortably above the 0% line.
3. **Planned spends and accidents share one wallet.** Unplanned incidents draw from the exact same
   error budget as planned launches and migrations. When a team has already spent 60% of its
   quarterly budget on ambitious roadmap bets, a single unexpected outage can push the remaining
   budget below zero — even if that outage would have fit comfortably in a quieter quarter.
   _Diagram:_ the same burn-down line continuing from 40% straight across the 0% dashed threshold
   during an unplanned outage, shaded below zero and labeled "overspent."
4. **What crossing zero changes next.** While healthy budget remains, the team ships planned
   releases freely. As the cushion shrinks, the team keeps changes small to leave room for
   surprises. Once the budget hits zero or goes negative, non-urgent launches pause and engineering
   shifts to reliability work until the budget recovers — or the business decides the target was
   tighter than customers actually need.
   _Diagram:_ three budget zones along a vertical gauge — green "clear to ship", amber "spend
   carefully", red "pause feature launches and invest in reliability" — with two arrows out of red
   labeled "defer a risky change" and "loosen the SLO target."

### Handoff

Now step into the product-owner seat for Inkwell Notebooks across a 90-day quarter: set an SLO
target, watch planned spends and an unexpected outage burn through the budget, and see what each
decision leaves the team allowed to do next.
