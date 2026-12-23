# Rubric: Alert rules

|           |                                                                                                                                                 |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact  | A written multi-window, multi-burn-rate alert rule set: burn rate, long window, short window, budget spent, severity, and first check           |
| Week      | 13, Practitioner (browser half; real PromQL/Alertmanager rules and the service dashboard belong to the local lab)                               |
| Of        | Inkwell Publish: page availability at the load balancer (99.8% over 30 days)                                                                    |
| Lesson    | `alerting-on-slos`, which ends with it as the Keep: the learner scores their rule set against these checks on the lesson page                   |
| Source    | [`docs/design/week-13-alerting.md`](../design/week-13-alerting.md) and [`docs/design/burn-rate-simulator.md`](../design/burn-rate-simulator.md) |
| Good when | An on-call engineer knows what wakes them up, why it matters to users, how quickly it clears, and what to look at first                         |

Inkwell Publish is made up. Its traffic, SLO and incidents are the week 11 and week 13 design
notes' assumptions, not measurements.

The multi-window, multi-burn-rate approach is discussed in
[_The Site Reliability Workbook_, chapter 5: Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/)
(link-only, CC BY-NC-ND). This rubric and its examples are original.

## The form

```text
Service / SLO:  <product> — <SLI and measuring point>, <target> over <window>

Rule        Severity   Burn rate   Long window   Short window   Budget spent   First check
<name>      page       <rate>×     <long>        <short>        <share>%       <where to look first>
…

Scope note: <what this rule set leaves to tickets, dashboards, or the local lab>
```

## Criteria

| ID                      | Check                                                                                                    | Yes when                                                                                                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `slo-named`             | Does the rule set name the product, SLI, SLO target, and window it alerts on?                            | It names Inkwell Publish, the load-balancer page-availability SLI, the 99.8% target, and the 30-day window so every burn rate has a concrete error-rate meaning                 |
| `burn-rate-and-windows` | Does every rule state its burn-rate threshold, long window, and short window?                            | Every rule lists a burn-rate multiple, a long window, and a strictly shorter confirmation window — no single-window paging rule                                                 |
| `budget-math`           | Does every rule show the share of the 30-day error budget it spends before firing?                       | Each rule states the percentage of the 30-day error budget consumed across its long window (for example, 2% for 1 hr at 14.4×, 5% for 6 hr at 6×, or 10% for 3 days at 1×)      |
| `fast-and-slow-covered` | Do the paging rules cover both a sudden outage and a multi-hour slow burn?                               | At least one fast-burn paging rule catches a hard outage in minutes and one slower paging rule catches a sustained multi-hour leak before it drains a large share of the budget |
| `severity-split`        | Does every rule state its severity, with paging reserved for urgent burns and tickets for slow ones?     | Every rule is labeled `page` or `ticket`, urgent burns wake on-call, and a multi-day gentle burn routes to a business-hours ticket                                              |
| `blip-and-reset-safe`   | Are the windows chosen to ignore self-healing blips and clear promptly after recovery?                   | Each paging rule uses a long window of at least 1 hour to filter 5-minute blips and a short window near 1/12 of the long window so alerts clear minutes after recovery          |
| `action-and-scope`      | Does each paging rule say what an on-call responder checks first, and note what waits for the local lab? | Each paging rule names a concrete first diagnostic check, and the sheet notes that PromQL/Alertmanager rules and the service dashboard belong to the local-lab half of week 13  |

## Scoring

The folder's rule: no pass mark and no comparison with anyone else. Each "no" names what to add.
The rule set is finished when all seven are yes. A check is a yes only when it holds for every rule
in the table: two well-formed paging rules beside one unlabeled threshold is a "no" that names the
unlabeled rule.

## Worked example

This worked example uses a different Inkwell Publish journey from week 11 — **a writer opens the
editor and starts typing** (client-side latency ≤ 2 s, 99.5% over 30 days) — so it demonstrates
every check without handing over the exact page-availability numbers verbatim.

```text
Service / SLO:  Inkwell Publish — editor-open latency (client-side, ≤ 2 s), 99.5% over 30 days
                (0.5% error budget across 30 days)

Rule          Severity   Burn rate   Long window   Short window   Budget spent   First check
Fast burn     page       14.4×       1 hr          5 min          2.0%           Check client bundle deploys & CDN cache hit rate
Slow burn     page       6×          6 hr          30 min         5.0%           Compare p95 editor-load timing by release & account size
Ticket burn   ticket     1×          3 days        6 hr           10.0%          Review 3-day latency trend and open a bug in business hours

Scope note:   This sheet defines the alerting policy only. Real PromQL recording and alert rules,
              Alertmanager routing, and the single-screen editor service dashboard (SLO, current
              burn rate, and golden signals) are built in the local-lab half of week 13.
```

**Why these choices.** At a 99.5% SLO, the allowed slow-open fraction is 0.5%. A 14.4× burn rate
corresponds to 7.2% of editor opens taking more than 2 seconds; requiring both a 1-hour and a
5-minute window ignores brief network spikes while paging within minutes of a bad bundle push and
clearing 5 minutes after rollback. A 6× burn rate (3.0% slow opens) over 6 hours / 30 minutes
catches a dropped database index affecting large accounts before it drains the monthly budget. The
1× rule over 3 days / 6 hours files a ticket rather than waking anyone at 3 a.m.

### Where it shows

| ID                      | Where it shows                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `slo-named`             | The `Service / SLO` header: Inkwell Publish, client-side editor-open latency ≤ 2 s, 99.5% over 30 days                     |
| `burn-rate-and-windows` | Every row states a burn-rate multiple (`14.4×`, `6×`, `1×`), a long window, and a strictly shorter window                  |
| `budget-math`           | The `Budget spent` column (`2.0%`, `5.0%`, `10.0%`), each equal to `(long window / 30 days) × burn rate`                   |
| `fast-and-slow-covered` | `Fast burn` catches sudden regressions in minutes; `Slow burn` catches multi-hour leaks before budget runs dry             |
| `severity-split`        | The `Severity` column: urgent fast and slow burns are `page`, while the 3-day `1×` rule is `ticket`                        |
| `blip-and-reset-safe`   | Long windows are ≥ 1 hr (filtering 5-min blips), and short windows are 1/12 of each long window (`5m`, `30m`, `6h`)        |
| `action-and-scope`      | The `First check` column gives a concrete starting step for each rule, and `Scope note` names what waits for the local lab |

## Weaker example

```text
Publish Alerts:
- Error rate > 1% for 5 minutes -> PAGE
- CPU > 80% on any web pod -> PAGE
- Database connections > 75% -> PAGE
```

This is a common first draft. It pages on internal causes, wakes engineers for transient blips,
misses subtle slow burns, and never connects a single alert to the service's SLO.

| ID                      | Yes or no | Note                                                                                                                                                                                 |
| ----------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `slo-named`             | No        | No SLI, target, or SLO window is named. Nobody looking at `> 1%` can tell whether that is 5× the error budget or 100×, or whether it is measured at the load balancer or the server. |
| `burn-rate-and-windows` | No        | Raw thresholds (`1%`, `80%`, `75%`) with a single 5-minute window and no short confirmation window. When traffic shifts or a blip passes, the rules either flap or stay stuck.       |
| `budget-math`           | No        | None of the rules states how much error budget is gone when the pager rings, so on-call cannot judge urgency from the alert.                                                         |
| `fast-and-slow-covered` | No        | A 1% static cutoff misses a 0.8% leak that silently empties a 99.8% monthly budget over a week, while CPU and connection counts do not measure user-facing failure at all.           |
| `severity-split`        | No        | Everything pages, including cause metrics (CPU, connections) that need no immediate human intervention if users are unaffected. That trains on-call to ignore the pager.             |
| `blip-and-reset-safe`   | No        | A 5-minute window pages on every self-healing edge blip, creating alert fatigue during normal operation.                                                                             |
| `action-and-scope`      | No        | None of the rules says what to check first when paged, and there is no separation between the written policy and the PromQL/dashboard implementation.                                |

## Notes

- **The browser half only.** Week 13's full curriculum artifact is "Alert rules and a service
  dashboard". The real PromQL/Alertmanager configuration and the live service dashboard belong to
  the local-lab half of week 13 once the `sra` lab exists.
- **The score is not saved.** Like the week 6 and week 11 rubrics, the ticks live on the lesson
  page while it is open. The rubric IDs are permanent, for the day they are stored.
