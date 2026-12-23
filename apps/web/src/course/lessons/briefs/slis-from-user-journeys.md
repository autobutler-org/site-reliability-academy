### The one thing

An SLI is a decision about what you count and where you stand to count it, made one user journey
at a time, and every place you can stand is blind to some failure.

### Hook

On October 4, 2021, a maintenance command disconnected Facebook's data centers from its own
backbone network. The DNS servers at the edge saw that they could no longer reach the data centers
and withdrew their routes, as designed, and Facebook, Instagram and WhatsApp disappeared from the
internet for about six hours. The servers were still running. A count of errors taken on those
servers would have shown none, because no requests were arriving to fail. If the place you measure
from can sit at zero errors through the worst outage in the company's history, what is it
measuring?
[More details about the October 4 outage](https://engineering.fb.com/2021/10/05/networking-traffic/outage-details/)

### Beats

1. **Start from the journey, then pick the kind of promise.** A user comes to do a handful of
   things, and each one can fail in its own way. The page does not come: availability. It comes
   late: latency. It comes on time and out of date: freshness. It comes on time, up to date and
   wrong: correctness. Those are four different SLIs, and a journey gets the one that matches how
   its users get hurt. Every one of them has the same shape, good events over valid events, so
   they can all be read on the same scale.
   ([The Art of SLOs](https://sre.google/resources/practices-and-processes/art-of-slos/);
   [Workbook ch. 2](https://sre.google/workbook/implementing-slos/).)
   _Diagram:_ one request drawn four times, each with a different thing wrong with the answer, and
   the name of the SLI that counts it.
2. **Specification, then implementation.** The specification says what matters to the user in one
   sentence, without saying how it is measured: the proportion of page requests served
   successfully. The implementation says how: which requests are valid, what makes one good, and
   which log or counter the numbers come from. Keeping them apart lets a team agree on the first
   before arguing about the second, and change the second without reopening the first.
   _Diagram:_ one specification at the top, with two different implementations hanging from it.
3. **Where you stand decides what you can see.** There are four places to measure from. The
   server knows the most about each request and nothing about requests that never reached it. The
   load balancer sees everything that arrived, and nothing that happens in the browser afterwards.
   The client sees what the user saw, from the users whose page got far enough to report. A
   synthetic probe sees what a script was told to look at, around the clock, and no real user at
   all. None of them is the right answer everywhere. For each journey, ask which failures you
   have already had, and who would have counted them.
   _Diagram:_ the path from browser to database with four eyes on it, and one failure drawn where
   three of the four cannot see it.
4. **Count requests, or count time.** A request-based SLI is good requests over all requests: a
   failure weighs as much as the number of users it reached. A window-based SLI is good minutes
   over all minutes: every minute weighs the same, however busy it was. Requests are the default
   when there are plenty and each can be judged. Windows are for when the thing you can judge
   arrives on a schedule, like a probe, or when traffic is too thin to say anything.
   _Diagram:_ the same bad half hour at 3 a.m. and at 9 a.m., scored both ways.

### Handoff

Inkwell Publish has four journeys and a month of incident reviews. For each journey, say what kind
of SLI it needs, how to count it and where to measure it, and then see which of last month's
failures your choice would have missed.
