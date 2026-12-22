### The one thing

Measuring reliability starts from the customer's seat: rank the user journeys that matter most,
then measure the share of valid customer attempts that went well — not server numbers, averages,
blind spots, or rare events.

### Hook

On January 4, 2021, the first workday after the holidays, a network bottleneck blocked traffic to
Slack's web servers and left millions of people unable to load or send messages for hours. Because
those web servers were sitting idle waiting on timed-out network connections, their CPU usage
actually _dropped_ — and Slack's autoscaler read low CPU as "all quiet" and began removing servers
during the outage. If the server graph looked calm while customers were locked out, what should a
team actually measure?
[Slack's outage on January 4th, 2021](https://slack.engineering/slacks-outage-on-january-4th-2021/)

### Beats

1. **Start with user journeys, ranked by customer impact.** Customers do not buy "99.9% of
   servers." They come to finish a handful of jobs — saving a draft, paying for a subscription,
   searching old notes, downloading a backup — and those jobs are not equally urgent. Ranking
   journeys by how badly failure hurts customers and the business tells the team where reliability
   effort belongs first.
   ([The Art of SLOs](https://sre.google/resources/practices-and-processes/art-of-slos/);
   [The Site Reliability Workbook, ch. 2, "Implementing SLOs"](https://sre.google/workbook/implementing-slos/).)
   _Diagram:_ four customer journey cards stacked in priority order from "Write and save a
   document" at the top down to "Export a full account backup" at the bottom, with customer pain
   decreasing from top to bottom.
2. **An SLI, in plain words: good outcomes over valid attempts.** For each journey, define one
   plain-language ratio: out of every valid customer attempt, what share finished cleanly and fast
   enough to feel right? Engineers call that ratio a Service Level Indicator (SLI). Every SLI stays
   on a simple 0% to 100% scale and describes something a customer would actually recognize.
   ([Site Reliability Engineering, ch. 4, "Service Level Objectives"](https://sre.google/sre-book/service-level-objectives/).)
   _Diagram:_ a simple fraction showing "good customer attempts (succeeded cleanly within 1 second)"
   over "all valid customer attempts," yielding a single percentage on a 0%–100% bar.
3. **Four tempting traps that hide customer pain.** Even experienced teams reach for metrics that
   stay green while customers suffer: **server-side numbers** customers never feel (CPU, memory,
   copy restarts), **averages** that let 95% fast requests mask 10-second waits in the slow tail,
   **blind vantage points** measured inside an app behind a load balancer that is already dropping
   traffic, and **events too rare** to warn anyone when everyday traffic breaks.
   _Diagram:_ a 2×2 grid showing each trap as a green gauge beside a frustrated customer — CPU at
   20%, average 250 ms hiding a 10 s tail, an app counter sitting behind a broken load balancer,
   and an annual invoice counter that has not fired all week.
4. **Where you measure decides what you can see.** The closer a measurement sits to the customer —
   at the front door or load balancer for interactive clicks, or from request to completed file for
   a background export — the fewer failures can slip past uncounted. Pick the vantage point that
   matches what the customer actually experiences.
   _Diagram:_ a request arrow moving from Customer → Edge / Load Balancer → App → Database, with a
   magnifying glass at the Load Balancer seeing dropped requests that a magnifying glass inside the
   App completely misses.

### Handoff

Now step into the product-owner seat for Inkwell Notebooks: sort four customer journeys from most
critical to least critical, then pick the one plain-words measurement for each that tells the truth
about what customers feel.
