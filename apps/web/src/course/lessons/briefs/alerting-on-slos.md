### The one thing

A paging alert should wake a human only when users are losing error budget fast enough to need action now: burn rate pairs speed with precision, and two windows let an alert both fire fast and clear fast.

### Hook

On August 1, 2012, Knight Capital deployed a router update to seven of its eight trading servers and missed the eighth, leaving dormant code active on that machine. Between 8:01 a.m. and the 9:30 a.m. opening bell, an internal system sent 97 automated emails pointing at the router and naming the error (`Power Peg disabled`), yet because those messages were never treated as actionable alerts, nobody read them. When the market opened, that one server lost more than $460 million in 45 minutes. If a system can send 97 warnings before an outage and still get ignored, what makes an alert worth waking someone up for?
[SEC Order in the Matter of Knight Capital Americas LLC (Release No. 34-70694)](https://www.sec.gov/files/litigation/admin/2013/34-70694.pdf)

### Beats

1. **Every page costs a human, so every page must be actionable.** A pager is a scarce resource: wake an engineer twice a night for blips that fix themselves, and they will stop trusting the third page when users really are down. Alert on user-facing symptoms (error rate, latency, freshness) rather than internal causes (CPU, a single pod restart), require an immediate human action for every page, and route everything else to a ticket or a dashboard.
   ([Site Reliability Engineering, ch. 6](https://sre.google/sre-book/monitoring-distributed-systems/);
   [The Site Reliability Workbook, ch. 8](https://sre.google/workbook/on-call/).)
   _Diagram:_ two funnels side by side: twenty noisy cause-based alerts pouring into a muted inbox versus two symptom-based alerts feeding a pager that gets answered.
2. **Burn rate turns an SLO into a clock.** Instead of guessing a raw error-rate threshold, measure how fast the error budget is disappearing. A burn rate of 1× spends the whole error budget over the full SLO window (30 days); 14.4× spends 2% of a 30-day budget in one hour; 6× spends 5% in six hours. Because burn rate is relative to the target, the same rule shapes work whether a service promises 99.9% or 99.8%, and they catch both sudden cliffs and quiet multi-hour leaks.
   ([The Site Reliability Workbook, ch. 5](https://sre.google/workbook/alerting-on-slos/).)
   _Diagram:_ a 30-day error budget tank with three drain pipes labeled 1× (30 days), 6× (5 days), and 14.4× (50 hours).
3. **Two windows fix what one window breaks.** A short single window fires on every five-minute blip. A long single window ignores blips, yet it either fires late on a hard outage or stays stuck firing for an hour or more after recovery because the old errors sit inside the sliding window. Requiring both a long window and a shorter confirmation window (typically 1/12 of the long window) to cross the burn-rate threshold keeps the pager quiet on self-healing blips and clears the alert minutes after the outage ends.
   _Diagram:_ a 25-minute outage plotted under a 1-hour single window (alert stays on for 60 minutes after recovery) versus a 1-hour and 5-minute pair (alert clears in 5 minutes).
4. **Two severities, and dashboards people actually open.** Fast and medium burn-rate pairs page on-call immediately because the budget will vanish before morning. A gentle leak (such as 1× over 3 days, spending 10% of the monthly budget) opens a ticket for business hours instead of ruining someone's sleep. When a page does arrive, the service dashboard has one job: show the SLO, the current burn rate, and the golden signals on one screen so the responder can tell in thirty seconds what is hurting and where to look next.
   _Diagram:_ a three-tier alert ladder (fast page, slow page, ticket) beside a sketch of a single-screen service dashboard.

### Handoff

Inkwell Publish now has its 99.8% page-availability SLO from week 11, and a month of replayed traffic with a hard outage, a self-healing blip, and an eighteen-hour slow burn. Walk through three ways to alert on that month, watch each simpler rule fail, and tune a set that catches every real incident with the fewest pages.
