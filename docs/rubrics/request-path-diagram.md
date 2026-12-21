# Rubric: request-path diagram

|           |                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact  | A diagram of one product's request path, from the user's browser to the database                                                      |
| Week      | 6, Practitioner                                                                                                                       |
| Of        | Inkwell's storefront: the path the week 6 scenarios use                                                                               |
| Lesson    | `follow-the-packet`, which ends with it as the Keep: the learner scores their diagram against these checks on the lesson page         |
| Source    | [`docs/design/week-6-follow-the-packet.md`](../design/week-6-follow-the-packet.md), "The path" and "The Keep: a request-path diagram" |
| Good when | Someone who has never seen Inkwell can follow one request and say where it could fail and how they'd tell                             |

Inkwell is made up. Its hops are the common shape of a small web product, and every number below
(TTLs, timeouts, the pool size) is the week 6 design note's assumption, not a measurement.

## Criteria

The nine checks are the nine items in the design note's Keep section, in the same order.

| ID                   | Check                                                                        | Yes when                                                                                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `every-hop`          | Does it show every hop, in order, from the browser to the database?          | DNS is drawn as a lookup the browser makes _before_ connecting (not a box the request passes through), then the edge, the lb, `web`, and `search`, `billing` and the database behind `web`, with `billing` calling the database too |
| `protocol-port`      | Does every arrow name its protocol, with the port where the path fixes one?  | Every arrow has a protocol, and the four fixed ports are on their arrows: DNS on UDP 53, HTTPS on TCP 443, HTTP to `web` on TCP 8080, the database on TCP 5432                                                                      |
| `tls-ends`           | Does it show where TLS ends?                                                 | The public certificate's TLS is marked as ending at the edge, and the diagram says what happens between the edge and the lb (a second TLS connection, ending at the lb) and that it's plain HTTP after that                         |
| `timeouts`           | Does it show where each timeout sits, with its value, and whether they nest? | The edge (60 s), lb (120 s), search (1 s) and billing (5 s) timeouts are on the calls they bound, and the diagram flags any caller that waits _less_ than the call behind it, and any call whose timeout isn't known                |
| `health-check`       | Does it show the health check?                                               | The lb's check is drawn from the lb to `web`, with what it asks (`GET /healthz`) and how often (every 10 s)                                                                                                                         |
| `shared-by`          | Does it say what each hop is shared by?                                      | Each hop says whether every request crosses it or which requests or users do (one user, a resolver's users, a region, every uncached request, search only, checkout only)                                                           |
| `failure-per-hop`    | Does each hop name one failure and the symptom that gives it away?           | All nine hops (`client`, `dns`, `tls`, `edge`, `lb`, `web`, `search`, `billing`, `database`) have a failure and the evidence that separates it from its neighbors                                                                   |
| `how-to-look`        | Does each hop say how you'd look at it?                                      | `dig` for DNS, `openssl s_client` for TLS, response headers for the edge, the target list for the lb, a dashboard, log or "where the time went" for the rest                                                                        |
| `one-request-traced` | Is one kind of request followed hop by hop?                                  | One request (checkout is the richest) is numbered through every hop it crosses and back, in order                                                                                                                                   |

## Scoring

The folder's rule: no pass mark and no comparison with anyone else. Each "no" names what to add. The
diagram is finished when all nine are yes. A diagram drawn from memory that misses a few, then
fixed from your notes, is the exercise working.

## Worked example

```mermaid
flowchart LR
  subgraph user["the user's side"]
    client["client<br/>browser, device, clock,<br/>trusted certs, local network"]
  end
  dns["dns<br/>inkwell.example<br/>A record, TTL 3600 s"]
  subgraph internet["public internet: encrypted"]
    edge["edge<br/>CDN, 3 regions, caches pages<br/>PUBLIC TLS ENDS HERE"]
  end
  subgraph inside["Inkwell's network"]
    lb["lb<br/>load balancer<br/>INTERNAL TLS ENDS HERE"]
    web["web<br/>3 copies"]
    search["search"]
    billing["billing"]
    db[("database")]
  end

  client -- "(1) lookup: DNS, UDP 53<br/>answer cached for the TTL" --> dns
  client == "(2) HTTPS, TCP 443<br/>TLS handshake: edge shows<br/>the public certificate" ==> edge
  edge -- "(3) HTTPS, TCP 443, new TLS connection<br/>edge waits 60 s" --> lb
  lb -- "(4) HTTP, TCP 8080, plain text<br/>lb waits 120 s: LONGER than the edge" --> web
  lb -. "health check: GET /healthz<br/>every 10 s, drops failing copies" .-> web
  web -- "HTTP, web waits 1 s" --> search
  web -- "(5) HTTP, web waits 5 s" --> billing
  web -- "SQL, TCP 5432, pool of 100<br/>wait: not given" --> db
  billing -- "(6) SQL, TCP 5432<br/>wait: not given" --> db
```

The numbers in brackets are checkout's route, traced below. Solid arrows carry requests; the dotted
arrow is the health check; the thick arrow is where the public TLS handshake happens.

**Timeouts, read against each other.**

- The edge waits 60 s for the lb, but the lb waits 120 s for `web`. **The lb's timeout never fires
  for a user's request**: anything slower than 60 s gets the edge's error, and `web` carries on
  working on a request nobody is waiting for. Exports (20 to 40 s by design) fit under both today.
- `web` waits 1 s for search and 5 s for billing, both well inside the lb's limit.
- Neither database call has a timeout in the material, so the diagram says "not given". That is a
  question for whoever owns `web` and `billing`, not a gap to fill with a guess.

**Each hop: what shares it, one failure, how to look.**

| Hop        | Shared by                          | One failure, and the symptom that gives it away (scenario)                                                              | How to look                                     |
| ---------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `client`   | One user, or one network or device | A district's firewall blocks the edge: "connection timed out" for that network only, everyone else fine (10)            | `curl -v` from their network; segment traffic   |
| `dns`      | Everyone, cached per resolver      | Record points at the wrong address: timeouts that grow over one TTL; `dig` returns an address that isn't the edge's (5) | `dig inkwell.example` through several resolvers |
| `tls`      | Everyone                           | Certificate expired: "your connection is not private" for everyone at once; edge HTTP errors flat (4)                   | `openssl s_client`, read `notAfter`             |
| `edge`     | Everyone in a region               | Stale cache: an old page, fast, with `x-cache: HIT` and a large `age`; nothing in the error rates (6)                   | Response headers, edge dashboard by region      |
| `lb`       | Every uncached request             | Health check on the wrong path: plain `503` "no healthy upstream" from `inkwell-lb`; `web` answers directly (3)         | The lb's target list and each target's reason   |
| `web`      | Every uncached request             | A bug on one plan: Inkwell's own error page, for team-plan accounts only, after a deploy (1)                            | `web` dashboard and logs, the changes list      |
| `search`   | Search only                        | Copies restarting: "search is unavailable" in a few milliseconds; `web` logs connection refused (2)                     | `web` log, search dashboard                     |
| `billing`  | Checkout only                      | Slow after a release: checkout spins and fails at 5 s; billing's own work is the slow part, not the database (8)        | Billing's "where the time went", its CPU        |
| `database` | Editor, save, export, checkout     | A report query holds a lock: saves, exports and checkout slow together; lock waits in its log (9)                       | Database dashboard: query latency, connections  |

**One request traced: checkout.**

1. The browser asks DNS for `inkwell.example` over UDP 53 (or uses its cached answer) and gets the
   edge's address.
2. It opens TCP 443 to the nearest edge region and does the TLS handshake. The edge shows the
   public certificate; the browser checks its name, dates and chain.
3. The edge can't cache a checkout, so it opens its own TLS connection to the lb and forwards the
   request. It will wait 60 s.
4. The lb picks a `web` copy that passed its last health check and forwards over plain HTTP on 8080.
5. `web` calls billing to charge the card, waiting up to 5 s.
6. Billing writes the order to the database on 5432 and answers `web`.
7. The answer goes back the same way: `web`, lb, edge (which re-encrypts it for the browser), browser.

### Where it shows

| ID                   | Where it shows                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| `every-hop`          | The diagram: DNS is a side lookup (1), then edge, lb, `web` and its three dependencies, billing → database |
| `protocol-port`      | Every arrow's label                                                                                        |
| `tls-ends`           | The edge and lb boxes, arrows (2) to (4), and step 7 of the trace                                          |
| `timeouts`           | The arrow labels, and "Timeouts, read against each other"                                                  |
| `health-check`       | The dotted arrow from the lb to `web`                                                                      |
| `shared-by`          | The hop table's "Shared by" column                                                                         |
| `failure-per-hop`    | The hop table's failure column, one row per hop                                                            |
| `how-to-look`        | The hop table's last column                                                                                |
| `one-request-traced` | The numbered arrows and "One request traced: checkout"                                                     |

## Weaker example

```mermaid
flowchart LR
  browser["Browser"] -- "HTTPS" --> dns["DNS"]
  dns --> cdn["CDN"]
  cdn --> lb["Load balancer"]
  lb --> web["Website"]
  web --> search["Search"]
  web --> billing["Billing"]
  web --> db[("Database")]
```

Margin note on the learner's page: "Checkout goes through billing. If the database is slow,
everything is slow."

This is the diagram most people draw first: the boxes are right and the order is nearly right. It
leaves out exactly what week 6 was about.

| ID                   | Yes or no | Note                                                                                                                                                                                                                                                                                                      |
| -------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `every-hop`          | No        | DNS is drawn as a box the request passes _through_. It's a lookup the browser makes first; the request itself goes straight to the edge. Drawn this way, scenario 5 (traffic fading over one TTL) makes no sense. `billing` → database is missing, so a slow database looks like it can't touch checkout. |
| `protocol-port`      | No        | Only one arrow has a protocol, and it's on the wrong arrow (DNS isn't HTTPS). No ports, so there's nothing to check `curl -v` or a firewall rule against.                                                                                                                                                 |
| `tls-ends`           | No        | "HTTPS" says something is encrypted, not where. Without the edge as the end of the public TLS, an expired certificate (scenario 4) has nowhere to go, and nothing says the lb talks to `web` in plain text.                                                                                               |
| `timeouts`           | No        | No timeouts, so a cluster of `504`s all lasting exactly 15 s (scenario 7) can't be placed, and the edge-60-s-versus-lb-120-s mismatch stays hidden.                                                                                                                                                       |
| `health-check`       | No        | No health check, so "no healthy upstream" (scenario 3) looks like `web` being down, and the fix gets aimed at `web`.                                                                                                                                                                                      |
| `shared-by`          | No        | Nothing says which requests cross which box. "Only checkout is slow" and "one district can't connect" are the strongest evidence in week 6, and this diagram can't use either.                                                                                                                            |
| `failure-per-hop`    | No        | One failure, for one hop, and "everything is slow" is the reflex scenario 8 is built to catch: billing can be slow while the database is fine.                                                                                                                                                            |
| `how-to-look`        | No        | No tools, so the diagram says where things are but not how you'd find out which one is broken.                                                                                                                                                                                                            |
| `one-request-traced` | No        | "Checkout goes through billing" is the start of a trace. Numbering it hop by hop, from the DNS lookup to the database and back, would have shown the missing `billing` → database arrow.                                                                                                                  |

## Notes

- **Whose path.** The issue says "storefront", and the week 6 note's open question 1 asks whether
  that means Inkwell's storefront or sre-crashout's `storefront` product (deployed in week 7). This
  rubric follows the note and the brief for this work: Inkwell's, the path week 6 explores. If the
  Keep moves to sre-crashout's product, the nine checks still hold and the worked example changes.
- **TLS between the edge and the lb.** The design note draws that leg as HTTPS on 443 and the lb's
  leg to `web` as HTTP on 8080, so the example concludes that the lb ends the inner TLS connection.
  The note doesn't say so in words; if #29 builds it differently, the example's two "TLS ends" labels
  follow it.
