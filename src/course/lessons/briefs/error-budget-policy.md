### The one thing

An error budget policy is a decision made in advance, by the people who will later disagree, about what happens when the budget is spent. It has to be agreed while nobody has a launch at stake, and it only holds if it has a consequence, a way to make an exception that costs something, an honest count, and something in it for the product side.

### Hook

Over one weekend in April 2018, the British bank TSB moved its customers onto a new IT platform. The data arrived intact and the platform failed at once: branches, phones, online and mobile banking were all disrupted, a large share of the bank's 5.2 million customers were affected, and it took until December for the bank to get back to normal. Regulators later fined TSB £48.65 million and found that the migration had not been planned properly and that its governance was not robust enough for the risk it carried. Everyone on that project wanted it to work. So ask the question the regulators asked: when the date arrives and the evidence says "not yet", who is allowed to say stop, and when was that decided?
[TSB fined £48.65m for operational resilience failings (FCA)](https://www.fca.org.uk/news/press-releases/tsb-fined-48m-operational-resilience-failings)

### Beats

1. **An SLO without a policy is a number on a wall.** An SLO document says what is measured, what the target is, and how much failure that leaves: 99.9% over 30 days is 43.2 minutes. None of that says what anyone does when the 43.2 minutes are gone. The error budget policy is the second document, and it is the one that changes behavior: it names the consequence, and both product and engineering sign it.
   ([The Site Reliability Workbook, ch. 2](https://sre.google/workbook/implementing-slos/) and its two example documents, [Appendix A](https://sre.google/workbook/slo-document/) and [Appendix B](https://sre.google/workbook/error-budget-policy/).)
   _Diagram:_ two sheets of paper side by side. The left, "SLO document", ends in a number. The right, "Error budget policy", starts from that number and ends in two signatures.
2. **Agree it before the budget is spent.** Once the budget is gone there is a launch on the table, a customer waiting, and a person whose quarter depends on it. Anything negotiated in that week is a negotiation about that launch, and the side with more pressure behind it wins. Written in advance, the same rule costs nobody anything yet, so both sides can ask what is fair instead of what they need by Friday.
   _Diagram:_ a timeline of one quarter with the budget line falling to zero. A pen marked "agree here" sits at the start, where the line is full, and a crossed-out pen sits at the zero crossing.
3. **Four clauses, and how each one fails.** What happens when the budget is spent: with no consequence, the policy is a report. Who can override, and how: with no way to make an exception, the first real one goes around the policy, and with a free one it is used every time. What counts: leave out planned maintenance or a dependency's outage and the budget stops measuring what users lived through, so the consequence arrives late. What the product side gets: a policy that only ever takes from product has one signature that means it.
   _Diagram:_ a four-row table, one row per clause, with a "too loose" cell on the left, a "too rigid" cell on the right, and a workable middle.
4. **The product owner is not the opponent.** A good product owner wants the same thing you do, a product people can rely on, and is paid to feel the cost of every launch that slips. Their pushback is information: it tells you which clause will be tested first. The budget is also theirs to spend. While there is budget left, shipping fast is the point of having one, and saying so in the policy is what makes the stop believable when it comes.
   ([Site Reliability Engineering, ch. 3](https://sre.google/sre-book/embracing-risk/).)
   _Diagram:_ a seesaw with "launch freely while budget is left" on one end and "stop when it is spent" on the other, balanced on a block labeled "one signed policy".

### Handoff

Inkwell Notebooks has its SLO: 99.9% over a rolling 30 days. Its quarter starts Monday and the policy is not written. Sit down with Devon, who owns the product, agree the four clauses, and then watch six sprints run on what you both signed.
