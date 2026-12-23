### How the simulator works

The exercise below replays the same 30-day month of Inkwell Publish page availability (99.8% SLO at the load balancer, carried forward from week 11) in three steps. Each step starts with a rule that fails in a specific way:

1. **Single error-rate threshold** starts with a raw 5-minute alert (`> 2%` errors = 10× burn). Replay it to see it fire three false pages on the day 10 blip while missing the day 18 slow burn, then widen the window so the blip goes quiet.
2. **One burn-rate window** starts with a 1-hour single window (`14.4×`, no short window). Replay it and open **Fired pages log** to see it stay firing for an hour after the 25-minute outage is already over. Add a short confirmation window so the alert clears promptly after recovery.
3. **Multi-window, multi-burn-rate** starts with the fast multi-window rule (`1 hr / 5 min @ 14.4×`), which still misses the day 18 slow burn. Add a second multi-window rule so both real incidents page on time, clear promptly, and fire zero noise pages.

On each rule card:

- **Long window** controls how much error budget must be spent before the rule fires (and filters brief blips).
- **Short window** confirms the problem is still happening right now so the alert clears quickly once the incident ends.
- **Burn-rate threshold (×)** sets the multiple of your allowed error rate. The line under each card calculates the exact bad-event rate and the share of the 30-day budget spent over the long window.
- **Replay & check goal** runs all 30 days and grades detection delay, alert reset lag after recovery, noise pages, and total page count.

### Writing down your alert rules (and what waits for the local lab)

This browser lesson covers the alerting logic and your written rule set. Writing real PromQL and Alertmanager rules against live telemetry and building Inkwell Publish's service dashboard come in the local-lab half of week 13, once the `sra` lab is available.

For the Keep below, write each rule you ended with in a plain table or text list:

```text
Service / SLO:  Inkwell Publish — page availability (load balancer), 99.8% over 30 days

Rule            Severity   Burn rate   Long window   Short window   Budget spent   First check
Fast burn       page       14.4×       1 hr          5 min          2%             LB 5xx by upstream + recent deploys
Slow burn       page       6×          6 hr          30 min         5%             LB 5xx by route/shard + recent releases
Ticket burn     ticket     1×          3 days        6 hr           10%            Review error-budget trend in business hours
```

Adjust the numbers and first checks to match the rules you tuned in the simulator, then score your written sheet against the rubric in the Keep section.
