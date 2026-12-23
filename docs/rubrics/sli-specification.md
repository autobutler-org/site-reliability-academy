# Rubric: SLI specifications

|           |                                                                                                                                              |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact  | One SLI per user journey, written in the Art of SLOs form: journey, specification, implementation, what it misses                            |
| Week      | 11, Practitioner                                                                                                                             |
| Of        | Inkwell Publish: the four journeys the week 11 exercise uses                                                                                 |
| Lesson    | `slis-from-user-journeys`, which ends with it as the Keep: the learner scores their specifications against these checks on the lesson page   |
| Source    | [`docs/design/week-11-slis.md`](../design/week-11-slis.md), "The journeys" and "The Keep"; the form is adapted from Google's The Art of SLOs |
| Good when | An engineer who has never seen the product could build the measurement from it, and knows what it will not tell them                         |

Inkwell Publish is made up. Its journeys, paths and failures are the week 11 design note's
assumptions, not measurements.

The form, and the split between an SLI specification and an SLI implementation, are adapted from
[The Art of SLOs](https://sre.google/resources/practices-and-processes/art-of-slos/) by Google,
used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The "what it misses" line is
this course's addition.

## The form

```text
Journey:             who the user is, and what they came to do
SLI specification:   the proportion of valid <events> that <were good>
SLI implementation:  the proportion of <which events, exactly> that <what makes one good,
                     with its threshold>, measured at <where, and from what data>
What it misses:      one failure this implementation cannot see, and what covers it
```

## Criteria

| ID                  | Check                                                                  | Yes when                                                                                                                                                                               |
| ------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `journey-named`     | Does each specification name its user journey and who the user is?     | All four Inkwell Publish journeys have one: a reader opening a page, a writer opening the editor, a subscriber reading their feed, and a writer checking their earnings                |
| `good-over-valid`   | Is each one a proportion of good events over valid events?             | Each reads "the proportion of valid … that …", and the implementation says which events are valid and what makes one good. None is an average, a count or a machine number such as CPU |
| `type-fits`         | Does each one say which type of SLI it is?                             | Each is labeled availability, latency, freshness or correctness, and the label matches how that journey's users were hurt last month                                                   |
| `threshold-stated`  | Does every latency and freshness SLI state its threshold as a number?  | The editor SLI says how many seconds to a usable editor, and the feed SLI says how many minutes behind is too old                                                                      |
| `request-or-window` | Does each one say whether it counts requests or windows of time?       | Each implementation names its events (page requests, editor opens, feed requests, or minutes), and a window-based one gives the length of the window                                   |
| `where-measured`    | Does each implementation say where it is measured, and from what data? | Each names one measuring point (client, load balancer, server or synthetic probe) and the log, counter or report the numbers come from                                                 |
| `what-it-misses`    | Does each one name a failure it cannot see?                            | Each has one concrete failure its measuring point would not count, and what would catch it (a second SLI, a probe, an alert)                                                           |

## Scoring

The folder's rule: no pass mark and no comparison with anyone else. Each "no" names what to add. The
specifications are finished when all seven are yes. A check is a yes only when it holds for all
four journeys: three good specifications and one vague one is a "no" that names the vague one.

The thresholds are the learner's own. The rubric asks that a latency or freshness SLI has one, not
that it matches the exercise's.

## Worked example

The example is for a fifth Inkwell Publish journey that the lesson does not use, so it shows the
form without giving away the four the learner writes.

> **A reader pays for a subscription to a publication.** About 600 times a day, bunched around
> the hour after a writer announces a paid tier and close to none overnight. The card form is the
> payment provider's own page, shown in a frame: the reader's card details go from their browser
> straight to the provider. Inkwell hears about a payment only when the provider calls its
> `payments` service back to confirm it. Last month the provider's card form returned errors for
> 40 minutes one evening; Inkwell's dashboards showed a quiet evening.

```text
Journey:             A reader who has decided to pay for a publication enters their card and
                     gets access to its paid posts.

Type:                Availability, window-based.

SLI specification:   The proportion of time in which a reader could complete a subscription
                     payment.

SLI implementation:  The proportion of 1-minute windows in which a synthetic probe, buying a
                     test subscription with the provider's test card from outside Inkwell's
                     network, saw the paid post unlock within 30 seconds of submitting the card.
                     A window with no probe result counts as bad. Data: the probe's own
                     pass/fail record, one per minute.

What it misses:      A failure that depends on the card: the probe always pays with one test
                     card in one currency, so a provider outage for one card network, or a
                     bug in handling a declined card, passes every minute. Covered by a second,
                     request-based SLI on the server: the proportion of the provider's
                     confirmation calls that `payments` turns into an unlocked subscription,
                     which sees every real payment that got as far as Inkwell.
```

**Why these choices.** The reader either ends up subscribed or does not, so the type is
availability. The measuring point is the probe because the request that failed last month never
crossed Inkwell's load balancer or reached its servers, and Inkwell's script cannot see inside the
provider's frame: only something that plays the whole journey from outside saw it. It is
window-based because the events being judged are the probe's runs, which arrive once a minute
whatever the traffic is doing, and because 600 real payments a day are too few, and too bunched,
for a ratio of them to say much at 3 a.m.

### Where it shows

| ID                  | Where it shows                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `journey-named`     | The "Journey" line: the user is a reader who has decided to pay, and the journey ends with paid posts open |
| `good-over-valid`   | "The proportion of 1-minute windows in which …": valid events are all windows, good ones are passing runs  |
| `type-fits`         | The "Type" line, and the first sentence of "Why these choices"                                             |
| `threshold-stated`  | Not a latency or freshness SLI, so there is nothing to state; the 30 seconds is part of what "good" means  |
| `request-or-window` | "Window-based", "1-minute windows", and what a window with no result counts as                             |
| `where-measured`    | "A synthetic probe … from outside Inkwell's network", and "Data: the probe's own pass/fail record"         |
| `what-it-misses`    | The "What it misses" paragraph: a card-specific failure, covered by a request-based SLI on the server      |

## Weaker example

```text
Subscriptions

SLO: payments should work 99.9% of the time.
Measure: error rate and average response time of the payments service, plus CPU on its hosts.
Alert if the error rate goes above 1%.
```

This is what most people write first. It has a target before it has anything to aim the target at,
and every number in it was green during last month's 40 minutes.

| ID                  | Yes or no | Note                                                                                                                                                                                                            |
| ------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `journey-named`     | No        | "Subscriptions" is a feature, not a user doing something. Without the reader and where their journey ends, nobody can say whether a payment that was taken but never unlocked the posts counts as good.         |
| `good-over-valid`   | No        | "Work 99.9% of the time" names neither the events nor what makes one good. An average response time is not a proportion: a few very slow payments vanish into it. CPU is a machine number no reader feels.      |
| `type-fits`         | No        | Error rate, response time and CPU are three different things with no label. On call, that is three graphs to argue about and no one number that says whether readers can pay.                                   |
| `threshold-stated`  | No        | "Average response time" has no threshold, so there is no line between a good payment and a slow one, and nothing to count.                                                                                      |
| `request-or-window` | No        | "Of the time" suggests windows and "error rate" suggests requests. With 600 payments a day the two give very different answers for the same night, and the specification has to pick.                           |
| `where-measured`    | No        | "Of the payments service" is the server, by default and not by choice. The card form's requests never reach it, so it measured a quiet evening while readers could not pay.                                     |
| `what-it-misses`    | No        | Nothing is said about what this cannot see, so the first anyone learns of it is the incident review. Writing the line down is what would have sent someone to look at the path and notice the provider's frame. |

## Notes

- **The target is not here.** The workshop's form goes on to an SLO for each SLI. Week 11's second
  lesson, `sli-to-slo-target`, finds one target from a month of data, and week 12's Keep is the SLO
  document. This rubric stops at the SLI so that a learner agrees on what is counted before
  arguing about nines.
- **Four types, not the workshop's whole menu.** The Art of SLOs menu also has quality, coverage,
  throughput and durability. The exercise and this rubric use the four the curriculum names for
  week 11. A learner who reaches for one of the others for a journey of their own is not wrong.
- **The score is not saved.** Like the week 6 rubric, the ticks live on the lesson page while it is
  open. The rubric IDs are still permanent, for the day they are stored.
