> Moves into its lesson when the week 8 exercise (#32) is built.

### The one thing

Never trust an old diagram or a guess about a system you didn't build: reverse-engineer what is
actually deployed from code, config and live traffic until you can trace one request and say what
breaks with each part.

### Hook

On November 2, 2023, a power failure knocked out one of Cloudflare's three core data centers in
Oregon (`PDX-04`). Cloudflare's high-availability design was meant to survive losing any one of the
three facilities, and they had tested taking the other two offline. When `PDX-04` actually went
dark, critical control-plane services failed too, because they had non-obvious dependencies on
Kafka and ClickHouse instances running only in that facility — leaving customers unable to manage
settings through the dashboard and APIs for hours even while edge traffic kept flowing. When the
architecture diagram in your head does not match what is actually running, how do you map an
unfamiliar service before an outage maps it for you?
[Cloudflare's postmortem on the November 2023 control plane outage](https://blog.cloudflare.com/post-mortem-on-cloudflare-control-plane-and-analytics-outage/)

### Beats

1. **Draw what is deployed, not what was planned.** Architecture docs go stale the week after
   launch: teams add a quick dependency, leave a migration half-done, or tune a production setting
   without updating the wiki. As Cloudflare's outage showed, the gap between the intended design
   and the deployed reality is where surprises hide. Every box and number on your map must come
   from something you observed — and anything you could not verify gets marked unknown, never
   guessed.
   ([SRE book, ch. 2](https://sre.google/sre-book/production-environment/) and
   [ch. 28](https://sre.google/sre-book/accelerating-sre-on-call/).)
   _Diagram:_ a clean three-box "intended" diagram next to the real deployed graph, highlighting
   one hidden arrow into a single-site box marked "failed."
2. **One source never tells the whole story.** Code shows what a service can call, not which
   address, timeout or replica count it was deployed with. Live configuration shows the numbers,
   not which routes actually carry traffic. Traces and logs show what happened on a real request,
   including retries and errors, while runbooks capture the quirks people learned the hard way.
   Cross-check several sources before you trust a link on your map.
   _Diagram:_ four inputs (code, live config, traces and logs, runbooks) pointing into one verified
   system map in the center.
3. **Separate the waiting path from the background, and find every store.** Draw synchronous calls
   — the ones a user waits on, with their timeouts and retries — differently from background work
   like periodic refreshes, queued retries and telemetry export. Then mark every place state lives
   and ask two questions: is it shared across copies, and does it survive a restart? State kept in
   one copy's memory looks fine until a retry lands on another copy or a pod restarts.
   _Diagram:_ solid arrows along the request path, dashed arrows for a background refresh, and two
   copies each holding their own unshared in-memory store.
4. **Group by failure domain, then walk someone through it.** A diagram earns its keep when it
   answers "if this piece dies or slows down, which requests fail, which carry on, and what state
   is lost or goes quietly wrong?" Group everything that fails together — one pod, a single-copy
   service, an outside dependency, a whole site — and test your map by narrating one request from
   entry to store and back. Every place you hesitate is a fact to go back and check.
   _Diagram:_ the system map grouped into failure-domain boxes, with one request numbered step by
   step from caller to store and back.

### Handoff

You have a running service, one kind of request and no architecture doc. Trace that request end to
end from what is actually deployed, draw the map, and walk someone through what breaks when each
piece fails.
