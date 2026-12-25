### The one thing

Every user request crosses a chain of hops from browser to database, and each hop fails in its own
way — so debugging starts by placing the failure on the path before blaming your app.

### Hook

On July 14, 2025, an internal configuration mistake stopped Cloudflare from advertising the routes
to its `1.1.1.1` public DNS resolver worldwide for 62 minutes. For most people relying on
`1.1.1.1`, virtually every site on the internet stopped loading because their devices could not
turn domain names into addresses — even though those websites were still running and anyone using a
different resolver saw nothing wrong. When a customer says the site is down and your own servers
show zero errors, where on the path did the request stop?
[Cloudflare's write-up of the July 2025 1.1.1.1 incident](https://blog.cloudflare.com/cloudflare-1-1-1-1-incident-on-july-14-2025/)

### Beats

1. **Before your server ever hears a request.** A browser does not connect to a name. First it asks
   a DNS resolver for an address, caching the answer for its time to live (TTL), so DNS changes and
   mistakes roll out and clear gradually per resolver. Then it opens a TCP connection and verifies
   a TLS certificate — its name, its expiry date and the chain of issuers behind it. Break any of
   those steps and traffic vanishes before it reaches your servers: your error-rate graph stays
   flat while users see nothing.
   _Diagram:_ a browser querying DNS off to the side, then opening TCP and TLS to the edge, with a
   break marked "failed" before the edge and a flat error graph behind it.
2. **Who is sitting in the middle.** Between the browser and your app sit layers that answer,
   forward or block requests on your behalf. An edge cache can serve a fast, stale copy without
   ever waking your origin. A load balancer spreads requests across copies and pulls out any copy
   whose health check fails — and a misconfigured health check can mark every healthy copy down at
   once. Always check which hop wrote the error before reading what the error says.
   _Diagram:_ edge cache, load balancer with a dashed health-check arrow, and three app copies,
   comparing an error stamped by the load balancer with one stamped by the app.
3. **Timeouts have to nest.** Every caller in the chain decides how long to wait before giving up.
   When failures all stop at the exact same round duration, you are looking at a timeout, not a
   crash. If an outer hop gives up sooner than the work behind it finishes, users get an error even
   while the backend succeeds; and when several unrelated features slow down together, look for the
   shared hop underneath them.
   _Diagram:_ nested duration bars for edge, load balancer and backend, with a shorter outer
   timeout cutting off a backend call that finishes after it.
4. **Who is hurt narrows the hop.** Because different hops are shared by different slices of
   traffic, the shape of the complaints is evidence. One network or old device points at the
   client; one resolver points at DNS; one region points at the edge; one feature points at a
   single backend; everything that writes points at the shared database. Combine who is hit with
   how far a request gets, and the path itself rules out most guesses.
   ([School of SRE's Linux Networking](https://linkedin.github.io/school-of-sre/level101/linux_networking/intro/)
   covers each layer in more detail.)
   _Diagram:_ the path from browser to database with brackets underneath showing who shares each
   hop: one user, one resolver, one region, all uncached traffic and one feature.

### Handoff

Ten things are about to go wrong at Inkwell, and the same browser error will point at different
hops on different days. Place each failure on the path — and when you finish, draw the path from
memory.
