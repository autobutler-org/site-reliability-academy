# Reliability for Everyone, module 2: design note

Module 2 of the **Reliability for Everyone** track (`docs/curriculum.md` section 5, part of epic #6):
**"How reliable is reliable enough?"** The learner runs an Inkwell product for a simulated year,
quarter by quarter, deciding how much reliability to buy and seeing what each extra nine costs in
money and features next to what customers actually notice.

The module's takeaway is the track's first big mental model: **why 100% is the wrong target** — and
its corollary, that "reliable enough" is a business decision that can go wrong in **both**
directions (underspending and overspending).

## Why this is not a repeat of week 3

Module 1 of Reliability for Everyone reuses Phase 1, so every learner reaching module 2 has already
played `nines-half-year` (`inkwell-nines`, `docs/design/nines-game.md`). That six-month checkout
run starts at 99.9% and teaches one direction of the curve: don't overbuy past 99.9%, because
customers can't see past their own Wi-Fi and 100% can't be bought. At the end of week 3, Kai says:
_"If a customer ever needs [99.99%] in a contract, we'll revisit."_

Module 2 keeps that promise, from a **product owner or manager's seat** (no code, no YAML, no
commands typed anywhere):

| Dimension        | Week 3 (`nines-half-year`)        | Module 2 (`nines-year`)                                                                                                          |
| ---------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Product          | Inkwell Checkout (`billing`)      | **Inkwell Notebooks**, Inkwell's collaborative writing app                                                                       |
| Cadence          | 6 months (monthly turns)          | **1 fiscal year in 4 quarters** (Q1–Q4, quarterly planning cadence)                                                              |
| Starting level   | 99.9% (staying put wins)          | **99%** (one zone, business-hours fixes — ~21.6 hours of outage a quarter)                                                       |
| Failure modes    | Overspending only                 | **Both** underspending (bleeding customers, region outage, missed SLA) and overspending (losing money, stalling roadmap, 100%)   |
| Business shift   | Static customer base              | **Maplewood School District** offers a $150k/quarter contract from Q2 onward requiring a **99.95% SLA**                          |
| Mitigable events | None (only unavoidable DNS error) | **Q1 single-zone outage** (5 h, mitigated at 99.9%+) and **Q3 cloud region outage** (6 h, mitigated at 99.99%+)                  |
| External ceiling | Q4 DNS mistake (3 min)            | **Q4 domain registrar DNS outage** (6 min): hits every level, including a 100% promise                                           |
| Keep             | First SLO (`sra:progress:v1`)     | None (`docs/curriculum.md` section 5 and `docs/design/nines-game.md`: module 2 leaves with the mental model, not a saved object) |

## The decision loop

Four quarterly turns (Q1–Q4), turn-based (no clock to pause), played inside the existing
`NinesGame` player (`src/features/nines/`). Nothing is typed; every turn is one card click.

- **Ship the next feature**: ships a quarterly roadmap release (Offline drafts, Team templates,
  School sharing, Version history). Each shipped release adds 2% to base subscription revenue
  from the next quarter, and a quarter with a change carries the level's full downtime allowance.
- **Buy the next nine**: moves up one rung on the ladder. Shows what it builds, how many quarters
  the team spends building it, its quarterly running cost, and its quarterly error budget. The new
  target takes effect at once so the learner sees its impact within the four-quarter year; the
  build quarters are still charged as roadmap releases not shipped.
- **Drop a nine**: steps down one rung. Running cost drops from next quarter; time already spent is
  gone. Stepping below 99.99% forfeits the Maplewood contract on subsequent quarters.
- **Promise 100%**: always offered, from any level. Kai warns once that 100% leaves zero error
  budget, freezes all roadmap work for the rest of the year, and still cannot control outside
  vendors or customers' Wi-Fi.

## Quarterly cadence and downtime per nine

Each quarter is modeled as 3 months of 30 days (`129,600` minutes = 90 days), matching the
30-day-month convention in `ch7-slo` and `nines-half-year`.

| Target  | Allowed downtime per quarter | What Inkwell builds                                                                     | Build time | Running cost / quarter |
| ------- | ---------------------------- | --------------------------------------------------------------------------------------- | ---------- | ---------------------- |
| 99%     | 1,296 min (21.6 h)           | One zone, fixes in business hours                                                       | Start      | $0                     |
| 99.9%   | 129.6 min (~2.2 h)           | A second zone, automatic failover, an on-call rotation and burn-rate alerts             | 1 quarter  | $15k ($5k/mo)          |
| 99.99%  | 12.96 min                    | A second region, a database replica with tested failover, canary releases, 24/7 on-call | 1 quarter  | $75k ($25k/mo)         |
| 99.999% | 1.296 min (~78 s)            | Active-active regions, a dedicated reliability team and regular failure drills          | 2 quarters | $600k ($200k/mo)       |
| 100%    | 0                            | Everything above, plus no changes ever                                                  | Rest of yr | $600k ($200k/mo)       |

All figures are labeled `Sourced` assumptions in `packages/engine/decision/scenarios/ninesYear.ts`,
resting on the same SRE book principles as `nines-half-year`:

- Cost grows steeply per nine ([SRE book, ch. 3](https://sre.google/sre-book/embracing-risk/)).
  Jumping from $75k to $600k/quarter (8x) is still far gentler than the book's "may cost 100 times".
- Most outages (~70%) come from changes ([SRE book, ch. 1](https://sre.google/sre-book/introduction/)).
  A quarter with no feature shipped averages 30% of the level's change-quarter downtime.
- Users' own phones and Wi-Fi fail at 0.1% of visits, inside the 0.01%–1% ISP background range
  from SRE book ch. 3.
- Quarterly outage luck is drawn as three keyed monthly draws (mean `downtime / 3` each), keeping
  the exact expected mean while matching the variance of a 3-month period rather than a single
  month.

## Inkwell Notebooks' numbers (all assumptions unless sourced)

| Quantity                           | Value                                           | Notes                                                            |
| ---------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------- |
| Paying subscribers                 | 50,000                                          | Same scale as Inkwell Checkout                                   |
| Subscription price                 | $30 / quarter ($10 / month)                     | $1.5M / quarter base revenue                                     |
| Non-reliability operating costs    | $1,335k / quarter ($445k / month)               | Leaves $165k / quarter (~11% margin) before reliability spending |
| Visits per subscriber              | 90 / quarter (30 / month)                       | 4.5M visits / quarter                                            |
| Revenue lift per shipped feature   | +2% of base revenue from the next quarter       | +$30k / quarter per shipped release                              |
| Cancellations                      | 5% of visits that hit an Inkwell failure        | Weakest guess in the model; labeled as such in the report card   |
| Users' own phone / Wi-Fi failures  | 0.1% of visits (~4,500 failed visits / quarter) | Inside SRE book ch. 3's 0.01%–1% ISP range                       |
| Q1 single-zone cloud outage        | 300 min (5 h); mitigated at 99.9% and above     | Second zone rides through it; single-zone 99% setup goes down    |
| Maplewood School District contract | $150k / quarter from Q2–Q4; requires 99.95% SLA | Needs 99.99% internal SLO to sign and maintain safety margin     |
| Q3 cloud provider region outage    | 360 min (6 h); mitigated at 99.99% and above    | Second region rides through it; single-region setups go down     |
| Q4 domain registrar DNS incident   | 6 min; unavoidable at any level                 | Even promising 100% cannot prevent an outside dependency failing |

## Why both underspending and overspending go wrong

Expected outcomes across a simulated year (exact ordering verified across 50 seeds in
`packages/engine/decision/decision.test.ts`):

1. **Golden path — Buy 99.9% (Q1), buy 99.99% (Q2), ship Q3 & Q4** (`buyNine, buyNine, ship, ship`):
   - **Profit:** ~+$900k. **Features:** 2 shipped. **Maplewood SLA:** met Q2–Q4 (+$450k).
   - Rides straight through the Q3 cloud region outage. Inkwell's failure bar is tiny next to users'
     own Wi-Fi (~1,200 vs ~18,000 failed visits). Both 99.9% and 99.99% return more than they cost
     in the ledger.
2. **Middle ground — Buy 99.9% (Q1), ship Q2–Q4** (`buyNine, ship, ship, ship`):
   - **Profit:** ~+$640k. **Features:** 3 shipped. **Maplewood SLA:** missed (below 99.99%).
   - Stops the severe 99% churn (clearly beating underspending), but still takes the 6-hour Q3 cloud
     region outage and misses Maplewood's contract.
3. **Underspend — Stay at 99% and ship all 4 quarters** (`ship, ship, ship, ship`):
   - **Profit:** ~+$340k (shrinking every quarter). **Features:** 4 shipped. **Maplewood SLA:** missed.
   - ~90+ hours of downtime across the year, ~7,000+ subscribers lost, slammed by the Q3 region
     outage, and Inkwell's failure bar dwarfs users' own Wi-Fi (~10× worse). Shipping every feature
     cannot save a product that is down a full day every quarter.
4. **Overspend — Buy up to 99.999%** (`buyNine, buyNine, buyNine, hold`):
   - **Profit:** about −$190k (**cumulative loss**). **Features:** 0 shipped all year.
   - 99.999% takes 2 quarters to build and costs $600k/quarter. Users' own Wi-Fi already accounted
     for ~90% of failed visits at 99.99%; the fifth nine barely changes what customers notice while
     pushing Inkwell into the red. Ledger verdict for 99.999%: _Cost more than it returned_.
5. **Promise 100% in Q1** (`promise100, hold, hold, hold`):
   - **Profit:** about −$1.3M (**worst cumulative loss**). **Features:** 0 shipped.
   - Freezes the roadmap all year, runs at maximum cost, and still delivers ~99.998x% because of the
     Q4 registrar DNS incident (while users' own Wi-Fi fails ~18,000 times).

## Engine and player extensions

Minimal, pure extensions to `packages/engine/decision` (leaving `nines-half-year` behavior
unchanged):

- `DecisionScenario.turnUnit?: 'month' | 'quarter'` (default `'month'`): scales turn duration
  (`monthsPerTurn`, `minutesPerTurn`), `buildTurns`, error-budget allowance, and keyed outage draws
  (3 monthly draws per quarter when `'quarter'`, 1 unchanged draw when `'month'`).
- `ScriptedEvent.mitigatedAtLevel?: LevelId`: events mitigated by running at or above that level add
  zero downtime, emit `event.<id>.mitigated` for character reactions, and are credited in the
  per-nine ledger.
- `DecisionScenario.contract?: SlaContract`: optional customer SLA contract paying `revenuePerTurn`
  from `startTurn` onward when the team operates at `minLevel` or above and delivers at least
  `slaTarget`; credited in the per-nine ledger to the level that unlocks it.

The existing `NinesGame` player (`src/features/nines/NinesGame.tsx`) adapts its labels through a
small `periodCopy(turnUnit)` helper and displays the contract row in the report card and review when
`scenario.contract` is present. No second player is introduced.
