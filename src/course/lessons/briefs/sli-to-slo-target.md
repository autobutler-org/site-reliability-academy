### The one thing

A target is a claim about the past before it is a promise about the future: the first SLO for a
service is the tightest number its own recent history would have kept.

### Hook

From October 28 to 31, 2021, Roblox was down for 73 hours. Fifty million people play there on a
normal day. Seventy-three hours is more than three days out of a year's 365, so whatever else
happened in 2021, that one outage capped the year below 99.2%. No amount of care in the other 362
days could have bought back a 99.9% year. If one bad week can decide the number, how should a
team choose the number it promises next?
[Roblox Return to Service 10/28-10/31 2021](https://about.roblox.com/newsroom/2022/01/roblox-return-to-service-10-28-10-31-2021)

### Beats

1. **An SLO is an SLI, a target and a window.** The SLI says what is counted. The target says
   what share has to be good. The window says over how long. Take any one away and there is
   nothing to check: "99.9%" on its own is a wish.
   ([Workbook ch. 2](https://sre.google/workbook/implementing-slos/).)
   _Diagram:_ a sentence with three blanks, filled in for one journey.
2. **The target sets a budget.** A 99.9% target over a month of 57 million requests allows 57,000
   to fail. Every failure spends some of that, whether it comes as one loud outage or as a quiet
   2% for a day. The quiet one often costs more, and nobody was paged for it.
   _Diagram:_ a budget bar with two bites out of it, a tall narrow one and a long shallow one, the
   shallow one larger.
3. **Ask the last month before you promise the next.** Replay the SLI over recent history at each
   candidate target. A target the service would have missed is aspirational: worth writing down as
   where you want to be, and dishonest as a promise. A target it would have met is achievable.
   Start there, and tighten it when the history changes.
   ([Workbook ch. 3](https://sre.google/workbook/slo-engineering-case-studies/) has two teams
   doing this for real.)
   _Diagram:_ a ladder of targets with last month's line drawn across it: met below, missed above.
4. **One month is thin evidence.** The tightest target a single month met leaves no room for the
   next bad day, and a month with no incident says more about luck than about the service. Look at
   how much budget was left, at what spent it, and at whether those causes are fixed. Then choose,
   and plan to revisit.
   _Diagram:_ three months side by side at the same target: one met easily, one met barely, one
   missed.

### Handoff

Sales has been asked for 99.9% on Inkwell Publish. Take the page-availability SLI you specified,
replay last month, and find out what the service could honestly have promised.
