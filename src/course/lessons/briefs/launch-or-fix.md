### The one thing

An error budget policy turns "launch or fix?" from a recurring political argument between product
and engineering into a shared rule both sides agreed to before the pressure arrived.

### Hook

On January 31, 2017, GitLab.com went offline for roughly 18 hours and permanently lost six hours
of production database data — issues, merge requests, comments, and user accounts. When the team
tried to recover, they discovered that five separate backup and replication mechanisms had quietly
failed or gone untested while feature development kept shipping at full speed. Nobody sets out to
ignore reliability debt; every individual launch looks urgent and small on its own. When sales
wants a release this Friday and engineering wants a sprint to harden a shaky database, how do you
decide without re-fighting the same argument every two weeks?
[Postmortem of database outage of January 31](https://about.gitlab.com/blog/2017/02/10/postmortem-of-database-outage-of-january-31/)

### Beats

1. **Why "launch or fix?" turns into a shouting match without a policy.** Product and sales are
   rewarded for shipping features; engineers and on-call responders feel every outage at 3 a.m.
   Without a written rule, every trade-off becomes a negotiation in the heat of a deadline — and
   whoever argues louder or escalates higher wins that week while trust erodes between teams.
   ([Site Reliability Engineering, ch. 3, "Embracing Risk"](https://sre.google/sre-book/embracing-risk/).)
   _Diagram:_ a tug-of-war rope with "Sales & Product: ship now" on the left and "Engineering &
   SRE: fix reliability" on the right, with a question mark in the middle labeled "argued fresh
   every sprint."
2. **Writing the error budget policy while the sky is clear.** An error budget policy is a short,
   plain-language contract that product and engineering sign _before_ an outage happens: while the
   rolling error budget is positive, product decides what to launch; when the rolling budget hits
   zero, non-urgent feature launches freeze and engineering spends sprints on reliability fixes
   until the budget recovers.
   ([The Site Reliability Workbook, Appendix B, "Example Error Budget Policy"](https://sre.google/workbook/error-budget-policy/).)
   _Diagram:_ a simple two-state decision card — "Rolling 30-day budget > 0 → Clear to launch"
   feeding into "Rolling 30-day budget ≤ 0 → Feature freeze: fix reliability until budget
   recovers" — signed at the bottom by both Product and SRE.
3. **Why honoring a freeze feels expensive — and why overriding looks cheap once.** Pausing a
   release for one sprint has an immediate, visible cost: a slipped demo, a frustrated sales lead,
   a quiet changelog. Overriding a freeze often works out on the first try because outages are
   probabilistic, not instant — which quietly trains the team to treat the policy as optional right
   up until an unfixed weakness meets a real traffic spike.
   ([The Site Reliability Workbook, ch. 2, "Implementing SLOs"](https://sre.google/workbook/implementing-slos/).)
   _Diagram:_ two diverging timelines from a red budget line — the upper path labeled "Honor
   freeze" dips for one sprint then rides cleanly over a tall traffic spike; the lower path labeled
   "Override" cruises past the first sprint with a green checkmark, then crashes straight into the
   same spike.
4. **The policy only removes the argument if both sides honor it.** A policy that gets overridden
   whenever a launch feels important is worse than no policy at all: engineering stops trusting
   the numbers, and product gets blindsided by a bigger outage later. Honoring the freeze when it
   hurts is what earns product the freedom to ship aggressively whenever the budget is green.
   _Diagram:_ a balanced scale holding "Freedom to ship in the green" on one pan and "Discipline
   to freeze in the red" on the other, resting on a fulcrum labeled "Shared error budget policy."

### Handoff

Now step into the product-owner seat for Inkwell Notebooks across a six-sprint quarter: read the
agreed error budget policy, listen to sales and engineering pull you in opposite directions, and
compare what happens when you honor the policy against what happens when you override it.
