### The one thing

AI assistants can write calm, structured incident summaries and draft updates in seconds, but
fluency is never proof of accuracy—and judgment, approval, and accountability always stay with
people.

### Hook

In 2022, a grieving customer asked Air Canada’s automated website assistant whether they could book
a full-price ticket right away and apply for a bereavement discount afterward. The assistant
replied with a clear, confident yes and even linked to the airline’s bereavement page—which
actually said the exact opposite. When the airline argued that the assistant was responsible for
its own mistake, the tribunal rejected the claim and held the company accountable for what its
automated tool told the customer. During a live incident, when everyone is tired and under time
pressure, how do you tell a helpful AI summary from a confident mistake—and where do you draw the
line on what an agent may do unapproved?
[The BC Civil Resolution Tribunal ruling in Moffatt v. Air Canada (2024 BCCRT 149)](https://canlii.ca/t/k2spq)

### Beats

1. **Fluency is not accuracy: four mistakes AI incident summaries make.** Language assistants write
   smooth, executive-ready prose even when they are wrong. In incident channels, four errors show
   up again and again: asserting a plausible cause the logs never proved (or already ruled out),
   quoting the wrong duration, timestamp, or customer count, reporting an action someone only
   proposed in chat as if the team executed it, and adding a reasonable-sounding sentence about a
   service that was never involved. Just as important, a summary can also be completely right—so
   the habit is verification, not blind trust and not automatic dismissal.
   _Diagram:_ a side-by-side table showing four confident summary sentences next to the primary
   record (timeline, log lines, and chat), highlighting each mistake pattern alongside one verified
   accurate sentence.
2. **Verify against the primary record, never against the tone.** Nobody can supervise an assistant
   doing work they cannot check themselves. Before pasting an AI summary into a status update,
   executive brief, or postmortem, ask three concrete questions: Which log line or metric actually
   backs the stated cause? Did the team really run that mitigation, or only float it in chat? Do
   the timestamps, versions, and customer impact numbers match the timeline?
   ([Site Reliability Engineering, ch. 12, "Effective Troubleshooting"](https://sre.google/sre-book/effective-troubleshooting/).)
   _Diagram:_ a three-check evidence gate routing claims from an AI draft back to primary sources
   (metrics, logs, and incident chat) before they reach customers or a postmortem.
3. **Read-only by default: three buckets for agent authority.** Deciding what an incident agent may
   do unapproved comes down to blast radius and reversibility. Read-only internal help—summarizing
   a busy channel or drafting a status update for a human to review—carries almost no blast radius
   and saves responders critical minutes. Production changes like scaling copies or rolling back a
   deploy, and external customer status updates, can make an outage worse if the agent chased a red
   herring, so they belong behind human approval (or human-only). Destructive actions like deleting
   production data belong in the "never" bucket: an incident agent should not even hold delete
   credentials, because one sleepy click at 2 a.m. cannot be rolled back.
   ([Site Reliability Engineering, ch. 14, "Managing Incidents"](https://sre.google/sre-book/managing-incidents/);
   [The Site Reliability Workbook, ch. 9, "Incident Response"](https://sre.google/workbook/incident-response/).)
   _Diagram:_ a three-column authority board ("Allowed alone", "Allowed with human approval",
   "Never allowed") placing eight incident actions by reversibility and customer blast radius.
4. **There is more than one safe policy, and accountability stays with people.** A policy that is
   too loose lets a wrong hypothesis hurt customers; a policy that forbids every helpful action
   forces responders to do slow manual assembly at 2 a.m. Between those extremes, teams reasonably
   choose different balances—some keep every cluster action behind approval, while others allow
   paging or restarting a single stateless copy—as long as destructive actions stay forbidden and
   humans own the judgment and accountability for every change.
   ([NIST AI Risk Management Framework](https://www.nist.gov/itl/ai-risk-management-framework).)
   _Diagram:_ a spectrum bar with "Too loose (automated damage)" on the left, "Too strict (manual
   delay)" on the right, and a wide green "Balanced policies" band in the center.

### Handoff

Now step into Inkwell’s incident room: compare three AI-written summaries side by side against the
primary timelines, logs, and Flack messages, then set Inkwell’s agent authority policy and watch
two replayed incidents put your rules to the test.
