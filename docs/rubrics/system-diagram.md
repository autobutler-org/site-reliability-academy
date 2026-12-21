# Rubric: system diagram

|           |                                                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Artifact  | A diagram of a whole product, reverse-engineered from what is deployed, then presented                                       |
| Week      | 8, Practitioner                                                                                                              |
| Of        | sre-crashout's `ledger` product, release 3.6.2                                                                               |
| Lesson    | Not built yet: week 8, "Reverse-engineer a service"                                                                          |
| Source    | [`graupel-academy/sre-crashout`](https://github.com/graupel-academy/sre-crashout), `scenarios/ledger`, at commit `7e5ccd9`   |
| Good when | A new on-call engineer can trace one request through it and say what breaks, and what it takes with it, when each part fails |

## Criteria

| ID                   | Check                                                                                 | Yes when                                                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `release`            | Does it say which release it describes and where the facts came from?                 | It names the release (or Helm revision) and the sources it was read from: the code, `helm get values`, traces, the runbooks                                                         |
| `components`         | Does it show every running component, with how many copies?                           | Every Deployment and Service in the namespace is drawn, each with its replica count, plus anything outside the namespace it talks to                                                |
| `data-stores`        | Does it show every place state lives, and whether that state is shared and survives?  | Each store says what it holds, where it lives, whether replicas share it, and what happens to it on a restart                                                                       |
| `sync-calls`         | Does every synchronous call show its protocol, route, timeout and retries?            | Each request-time call is an arrow labeled with protocol, method and path, the caller's timeout and how many attempts it makes                                                      |
| `async-work`         | Is work that happens off the request path drawn differently from the request path?    | Background jobs, periodic refreshes, retries queued for later and telemetry export are drawn in a different line style, each with its interval                                      |
| `routes`             | Does it say which components each kind of request reaches?                            | Each route the product serves is listed with the components it touches, including the conditions under which a call is skipped                                                      |
| `one-request-traced` | Is one request traced from the caller to the stores and back, with its failure exits? | One request is numbered step by step, with what it reads and writes at each step and the status a caller gets when that step fails                                                  |
| `failure-domains`    | Does it group what fails together, and say what each failure takes with it?           | Each failure domain (a pod, a single-copy service, an outside dependency, the platform) names which requests fail, which carry on, and any state that is lost or goes quietly wrong |

## Scoring

The folder's rule: no pass mark and no comparison with anyone else. Each "no" names what to add. The
diagram is finished when all eight are yes.

**Every fact has to come from the deployed product.** A box or a number you can't point to in the
code, the release values, a trace or a log is a guess, and a guess on a system diagram is worse
than a gap, because the next person trusts it. Mark what you couldn't find as unknown.

Week 8's artifact is "a system diagram, presented". Presenting it (walking someone through the
traced request in a few minutes) is done off the page, so it isn't a check here.

## Worked example

Read from `scenarios/ledger` at sre-crashout commit `7e5ccd9` (2026-11-15): the three services'
code, `deploy/releases/3.6.2.yaml` (the values the README says are in production), the shared
`charts/workload` chart, and the two runbooks.

```mermaid
flowchart LR
  subgraph ns["namespace ledger: Helm release ledger, values 3.6.2"]
    sim["partner-sim 1.0.0<br/>1 replica<br/>50 req/s: 85% new transfer,<br/>5% retry, 10% balance check<br/>(has a Service too; nothing calls it)"]
    svc{{"Service ledger-api<br/>HTTP :8080"}}
    subgraph pods["ledger-api 3.6.2: 2 replicas, memory limit 192Mi each"]
      podA["pod A<br/>screening: 24 rules,<br/>CPU work in process"]
      balA[("balances<br/>500 accounts<br/>pod A's memory")]
      keysA[("idempotency keys<br/>and receipts, TTL 2m<br/>pod A's memory")]
      podB["pod B<br/>same code, its own<br/>balances and keys"]
    end
    ratesService{{"Service fx-rates<br/>HTTP :8080"}}
    fx["fx-rates 1.12.0<br/>1 replica"]
    rates[("last fetched rates<br/>fx-rates' memory")]
  end
  feed["rates feed<br/>simulated in fx-rates' code:<br/>no network call"]
  otel["otel-collector<br/>namespace observability<br/>OTLP gRPC :4317"]

  sim -- "HTTP POST /v1/transfers (Idempotency-Key)<br/>HTTP GET /v1/accounts/:id/balance<br/>timeout 5 s, 1 attempt" --> svc
  svc -- "spreads connections" --> podA
  svc -- "spreads connections" --> podB
  podA -- "read, write" --> balA
  podA -- "read, write" --> keysA
  podA -- "HTTP GET /v1/rates/:from/:to<br/>only if settlement currency differs<br/>800 ms per attempt, 2 attempts" --> ratesService
  podB -- "same call" --> ratesService
  ratesService --> fx
  fx -- "read" --> rates

  sim -. "on 5xx or no answer: queue in memory<br/>(up to 500), resend later, same key" .-> sim
  podA -. "sweep expired keys every 30 s" .-> keysA
  fx -. "refresh every 15 s; gives up at 2 s<br/>and keeps the last known rates" .-> feed
  fx -. "write on refresh" .-> rates
  ns -. "traces, logs, metrics: OTLP gRPC" .-> otel
```

Solid arrows happen while a request waits; dotted arrows happen on their own schedule. Plain HTTP
everywhere: there is no TLS and no ingress inside the product, and partner traffic comes from
`partner-sim` inside the namespace. Every pod has readiness (every 5 s) and liveness (every 10 s)
probes on `GET /healthz`.

**Routes.**

| Request                                | Reaches                                                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/transfers`, same currency    | Service, one ledger-api pod, its keys and balances                                                                                                            |
| `POST /v1/transfers`, cross-currency   | As above, plus `fx-rates`. About one transfer in four or five (`partner-sim` asks for a different settlement currency 30% of the time, and picks one of four) |
| `POST /v1/transfers`, key already seen | Service, one pod, its keys. Answered from the stored receipt; nothing else                                                                                    |
| `GET /v1/accounts/:id/balance`         | Service, one pod, its balances. Never `fx-rates`                                                                                                              |

**One request traced: a cross-currency transfer.** `partner-sim` sends 1,000.00 USD from
`acct_0042` to `acct_0317`, settled in EUR, with a fresh `Idempotency-Key`.

1. `partner-sim` sends `POST /v1/transfers` to the `ledger-api` Service and waits up to 5 s.
2. The Service hands the connection to one pod, say pod A.
3. Pod A checks the `Idempotency-Key` header. Missing or shorter than 8 characters: **400**
   `idempotency_key_required`.
4. It looks the key up in **its own** store. Seen in the last 2 minutes: **200** with the stored
   receipt and `idempotent-replayed: true`, and the request ends here.
5. It validates the body (**422** `invalid_transfer`) and checks both accounts exist in its
   balances (**404** `unknown_account`).
6. USD differs from EUR, so it calls `fx-rates` `GET /v1/rates/USD/EUR`: 800 ms per attempt,
   retried once on a timeout, a refused connection or a 5xx. `fx-rates` answers from memory with the
   rate, its `source` (`feed`, or `last-known` if the last refresh failed) and `asOf`. Both attempts
   fail: pod A logs `fx lookup failed` and returns **502** `fx_unavailable`.
7. It builds the receipt: runs 24 screening rules (about 120 µs of CPU each, on the event loop),
   computes the fees, and writes six double-entry lines.
8. It debits `acct_0042` and credits `acct_0317` in **its own** balances. (The receipt lists a fee
   debit; the balances don't apply it.)
9. It stores the receipt under the key in **its own** idempotency store for 2 minutes.
10. **201** with the receipt. If this took more than 5 s, `partner-sim` has already given up,
    queued the transfer, and will resend it with the same key.

**Failure domains.**

| Fails                      | What fails with it                                                | What carries on                         | State lost or wrong                                                                                                                                                                |
| -------------------------- | ----------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One `ledger-api` pod       | Requests in flight on it; new connections go to the other pod     | The other pod                           | Its balances and idempotency keys, which no other pod has. A retry of one of its transfers is a **new transfer**: money moves twice (the runbooks say so, and ask for a reconcile) |
| Two pods, at all times     | Nothing fails outright                                            | Everything                              | Pods don't share state: a retry that lands on the other pod is a new transfer, and two balance checks can disagree                                                                 |
| A key older than 2 minutes | Nothing fails outright                                            | Everything                              | A retry after the TTL is a new transfer                                                                                                                                            |
| `ledger-api` memory        | The pod is killed at 192Mi and restarts (`OOMKilled`)             | The other pod, unless both fill         | As for one pod. Receipts are kept for 2 minutes, so memory follows the transfer rate                                                                                               |
| `fx-rates` (one replica)   | Cross-currency transfers: **502** after up to two 800 ms attempts | Same-currency transfers, balance checks | None                                                                                                                                                                               |
| The rates feed             | Nothing fails                                                     | Everything                              | Rates go stale **quietly**: `fx-rates` keeps answering with `source: last-known`                                                                                                   |
| The collector              | Nothing a partner sees                                            | Every request                           | Traces, logs and metrics, so the next incident is harder to see                                                                                                                    |
| The namespace or cluster   | Everything                                                        | Nothing                                 | All in-memory state                                                                                                                                                                |

### Where it shows

| ID                   | Where it shows                                                                                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `release`            | The namespace box's title, and the paragraph above the diagram                                                                                                                    |
| `components`         | The diagram: three Deployments with their replica counts, three Services (`partner-sim`'s noted as unused), the collector outside the namespace, and the feed marked as simulated |
| `data-stores`        | The three cylinders, each labeled with whose memory it lives in, and the failure-domain table's last column                                                                       |
| `sync-calls`         | The solid arrows' labels                                                                                                                                                          |
| `async-work`         | The dotted arrows: partner retries, key sweep, feed refresh, telemetry                                                                                                            |
| `routes`             | The routes table                                                                                                                                                                  |
| `one-request-traced` | "One request traced", with a status code at each exit                                                                                                                             |
| `failure-domains`    | The failure-domain table                                                                                                                                                          |

## Weaker example

The README's own sketch, filled in from what a ledger "usually" has:

```text
 partners ──► ledger-api ──► fx-rates
                  │
                  ▼
           ┌────────────┐
           │  Postgres  │   balances, transactions
           └────────────┘
```

Margin note: "Transfer: partner calls the API, API checks rates, writes to the DB, returns a receipt."

| ID                   | Yes or no | Note                                                                                                                                                                                                                                    |
| -------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `release`            | No        | No release and no sources, so nobody can tell whether it's current, or which parts were read and which were assumed.                                                                                                                    |
| `components`         | No        | `ledger-api` is one box, but there are two replicas, and that is the most important fact about it. "partners" is really `partner-sim` inside the namespace. The collector is missing.                                                   |
| `data-stores`        | No        | **There is no Postgres.** Balances and idempotency keys live in each pod's memory. This is a guess drawn as a fact: someone paged at 3 a.m. would go looking for a database to check, and would miss that a restart loses keys.         |
| `sync-calls`         | No        | Arrows with no protocol, timeout or retries. The 800 ms × 2 to `fx-rates` and the partner's 5 s are what decide whether a slow `fx-rates` becomes partner errors.                                                                       |
| `async-work`         | No        | Nothing off the request path: no key sweep, no feed refresh, no partner retry queue. Retries with the same key are the heart of this product.                                                                                           |
| `routes`             | No        | Every transfer is drawn calling `fx-rates`. Most don't, and balance checks never do, which is the first thing the partner-errors runbook asks you to split by.                                                                          |
| `one-request-traced` | No        | The margin note is a trace's outline, but it skips the idempotency check, doesn't say which pod's memory is written, and has no failure exits. "Writes to the DB" is the step that isn't true.                                          |
| `failure-domains`    | No        | No failure domains. The real ones (a pod restart turning retries into double transfers; a single `fx-rates` failing only cross-currency transfers; stale rates served silently) are what an on-call engineer most needs from this page. |

## Notes

- **Matches the deployed product.** The worked example was checked line by line against
  `scenarios/ledger` at sre-crashout commit `7e5ccd9` (2026-11-15) and the release values
  `deploy/releases/3.6.2.yaml`. It was read from the repository, not from a running cluster. When
  sre-crashout ships a new ledger release, re-read the code and the release file, and update the
  commit and release named here.
- **The rates feed.** sre-crashout's README says `fx-rates` refreshes "from a rates feed". In the
  code the feed is simulated inside `fx-rates` (a random delay and jittered fixed rates), so the
  example draws it outside the namespace, marked as simulated. Learners who find this have read the
  code, which is the exercise.
- **Not spoiled here.** The example describes the healthy baseline. It doesn't say which of these
  failure domains the week 8 incident tiers exercise.
