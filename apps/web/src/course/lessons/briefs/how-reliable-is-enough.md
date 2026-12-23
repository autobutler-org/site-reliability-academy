### The one thing

Reliability is a spending decision, not a race to perfection: underspending drives customers away,
overspending starves the product, and 100% is always the wrong target.

### Hook

On June 8, 2021, a single valid customer configuration change triggered a dormant software bug
inside Fastly, taking down 85% of its global network for about 49 minutes. Major news outlets,
retail storefronts, and government sites went dark at the same time — including organizations with
enormous engineering budgets. Most of them knowingly choose not to pay for two parallel global
networks just to guard against that rare day. If even the biggest companies do not buy their way
to 100%, how do you decide how much reliability is worth paying for?
[Fastly's summary of the June 8 outage](https://www.fastly.com/blog/summary-of-june-8-outage)

### Beats

1. **Both sides of the curve hurt.** Run a product too cheaply — one zone, fixes only during
   business hours — and customers feel every failure, support drowns, and subscribers leave faster
   than new features can replace them. Run it at extreme redundancy and every extra nine eats
   multiples of the budget and quarters of engineering time that could have shipped features.
   ([SRE book, ch. 3, "Embracing Risk"](https://sre.google/sre-book/embracing-risk/).)
   _Diagram:_ a U-shaped curve of total business pain against nines: churn and lost trust on the
   left (99%), runaway infrastructure and stalled roadmap on the right (99.999% and 100%), and a
   valley in the middle where the product thrives.
2. **Customers only see the weakest link.** A customer reaches your product over their own phone,
   their Wi-Fi, their ISP, and shared internet plumbing you do not control. Once your product fails
   far less often than their own connection, buying another nine barely changes what they notice,
   even though your bill jumps dramatically.
   _Diagram:_ two bars side by side at 99%, 99.9%, 99.99%, and 99.999% — "failures from us"
   shrinking each step while "failures on the customer's own network" stays the same height and
   dominates past 99.99%.
3. **The right target moves with the business — and sits above your contract.** A consumer app and
   a school-district contract do not need the same number of nines. When a customer signs a
   service level agreement (SLA) with a penalty or a walk-away clause, your internal target (the
   SLO) needs to be stricter than the contract so normal hiccups never turn into a breach.
   _Diagram:_ an external SLA line (99.95%) with a stricter internal SLO line above it (99.99%),
   the gap between them labeled "safety margin."
4. **Why 100% is impossible to buy.** Most outages start with a change, so the only way to promise
   zero self-inflicted downtime is to freeze the product and never ship again. Even then, outside
   dependencies — a cloud provider, a domain registrar, a content network like Fastly — can still
   fail, leaving you with a frozen roadmap, maximum cost, and less than 100% anyway.
   _Diagram:_ a locked roadmap labeled "no changes ever" sitting behind an arrow from an outside
   registrar outage that cuts straight through the 100% promise.

### Handoff

You are about to take the product-owner seat for Inkwell Notebooks for one simulated year, quarter
by quarter. Try underspending, try overspending, and see where the business actually lands.
