### What the workbench is replaying

The workbench replays one month of Inkwell Publish's page requests as the load balancer counted
them: the SLI you specified in the last lesson for "A reader opens a published page". Both of that
journey's failures are in the month.

- **Target** is a ladder of candidates. Picking one sets the error budget: the number of requests
  that may fail in 30 days.
- **Replay** plays the month a day at a time. The chart is the budget that is left. A line that
  reaches zero is a month that missed the target, and the day it does so is shown.
- **Incidents observed** lists what spent the budget, as each one is reached.

Try the target sales was asked for first. Then walk the ladder until you find the tightest target
the month would have met, and look at how much budget that one had left.
