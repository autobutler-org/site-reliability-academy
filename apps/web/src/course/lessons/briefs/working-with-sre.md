### The one thing

Good SRE partnerships treat SRE capacity as scarce, measure toil as real money, and fix
unhealthy on-call rotations with engineering time and shared policies—never with heroics or more
alerts.

### Hook

Late on the night of January 31, 2017, an exhausted engineer at GitLab was hours deep into manual
database-replication recovery when they accidentally ran a delete command on the primary production
database instead of the secondary copy—wiping out six hours of live issues and comments after five
separate backup mechanisms turned out to have silently failed. The write-up is memorable not
because someone made a typo under fatigue, but because repetitive manual operations and brittle
late-night work had turned an ordinary recovery task into a trap waiting to spring. When your team
works with SRE, how do you know what kind of help to ask for—and how do you spot an overloaded
on-call rotation before fatigue turns into an outage?
[GitLab's postmortem of the January 31, 2017 database outage](https://about.gitlab.com/blog/2017/02/10/postmortem-of-database-outage-of-january-31/)

### Beats

1. **SRE capacity is scarce, so engagement has to match the service.** Not every product should get
   a dedicated SRE sitting on the team. Mature, revenue-critical services buried in operational
   complexity earn embedded SREs; standard stateless web apps get far more leverage from a shared
   self-service platform; capable teams with one concrete reliability gap benefit from a short
   consulting review; and brand-new, low-traffic prototypes move fastest running themselves until
   they mature.
   ([The Site Reliability Workbook, ch. 18, "SRE Engagement Model"](https://sre.google/workbook/engagement-model/).)
   _Diagram:_ a 2×2 grid mapping service maturity and operational load to the four engagement
   models—Self-managed, Shared platform, Consulting / review, and Embedded SRE—with relative
   capacity cost tags on each.
2. **Toil is not free background upkeep—it is money leaving the roadmap.** Repetitive manual work
   that scales with traffic and leaves no lasting improvement behind is called toil. SRE teams cap
   toil at 50% of their time for a reason: once manual reconciliations, hand-retried queues, and
   babysat deploys cross that line, the team stops building permanent fixes and quietly burns
   hundreds of thousands of dollars of engineering payroll every quarter standing still.
   ([Site Reliability Engineering, ch. 5, "Eliminating Toil"](https://sre.google/sre-book/eliminating-toil/).)
   _Diagram:_ a quarterly capacity bar split between "Manual toil" and "Engineering & features,"
   with a dashed "50% ceiling" line and engineer-weeks translated directly into quarterly dollars.
3. **Read an on-call health report like a business risk dashboard.** Five numbers tell you whether a
   team is sustainable or heading for burnout: pages per shift, the share of pages that were
   actually actionable, how many hit at night or on weekends, how much of the week disappears into
   toil, and whether one person is quietly carrying half the shifts.
   ([Site Reliability Engineering, ch. 11, "Being On-Call"](https://sre.google/sre-book/being-on-call/);
   [The Site Reliability Workbook, ch. 8, "On-Call"](https://sre.google/workbook/on-call/).)
   _Diagram:_ a five-row health scorecard contrasting a healthy rotation (≤ 2 pages/shift, ≥ 80%
   actionable, even shift share) against an overloaded one (12 pages/shift, 67% noise, one hero
   carrying 50% of shifts).
4. **What product should ask for—and what product has to offer.** Asking an exhausted team to try
   harder, adding sensitive server alerts, or giving a bonus to one firefighter makes every number worse.
   Effective business partners ask engineering to delete non-actionable pages, automate the top
   toil drivers, and rebalance the rotation—and offer protected roadmap capacity plus a shared
   error budget policy so the team actually has room to do the work.
   _Diagram:_ a two-column exchange card—"Harmful reflexes" (Add alerts, Try harder, Hire a hero)
   crossed out next to "Healthy partnership" (Ask: prune noise & automate toil ↔ Offer: roadmap
   time & shared budget policy).

### Handoff

Now step into Inkwell's half-year planning meeting: match three very different teams to the right
engagement model within a strict SRE capacity limit, then read Billing & Checkout's on-call health
report and decide what to ask for and what to offer.
