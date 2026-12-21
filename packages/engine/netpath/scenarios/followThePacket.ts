import { INKWELL_PATH, standardObservations } from '../model'
import type { ObservationRef, PathScenario, PathScenarioSet, Who } from '../types'

const STANDARD = standardObservations(INKWELL_PATH, false)
const HOME: Who = { networks: ['home'] }
const NOTHING_BEFORE_WEB =
  'These users reached `web` and got an answer back. Nothing before `web` stopped them.'

const curl = (target: string, from: 'office' | 'probe-na' | 'probe-eu' | 'inside' | 'affected') =>
  ({ type: 'command', command: 'curl', target, from }) satisfies ObservationRef

const TEAM_PLAN_ERRORS: PathScenario = {
  id: 'team-plan-errors',
  title: 'Something went wrong',
  seed: 601,
  fault: {
    hop: 'web',
    kind: 'appErrors',
    startMinute: 19,
    scope: { kind: 'segment', where: { plans: ['team'] }, requests: ['editor'] },
  },
  background: {
    changes: [
      { minute: 18, what: '`web` 2.9.0 deployed' },
      { minute: 20, what: 'Nightly database backup started (it does every night)' },
    ],
    effects: [
      { hop: 'database', signal: 'saturation', change: 40, fromMinute: 20, sameYesterday: true },
    ],
  },
  reports: [
    {
      who: 'Team-plan customers',
      from: { plans: ['team'], ...HOME },
      broken: ['editor'],
      fine: [],
    },
  ],
  given: [{ type: 'reports' }, { type: 'changes' }],
  available: STANDARD,
  evidence: [
    { type: 'logs', hop: 'web' },
    { type: 'dashboard', hop: 'web' },
    { type: 'dashboard', hop: 'database' },
  ],
  hints: {
    question: 'Who made the error page these users are looking at?',
    look: { text: "Read `web`'s log.", ref: { type: 'logs', hop: 'web' } },
    rulesOut:
      "The page is Inkwell's own, with a request reference. Only `web` makes that page, so the request got all the way there, and everything in front of it did its job.",
  },
  nearMisses: {
    database:
      "Its CPU is up, but it's up the same at this hour yesterday: the backup. Query latency and errors haven't moved, and `web`'s log blames its own code.",
    lb: 'It passed along a page `web` made. Its own errors look different: a plain page with its name in the `server` header.',
    edge: 'It passed along a page `web` made. Its own errors look different: a plain page with its name in the `server` header.',
    billing: "Opening the editor doesn't call it.",
    search: "Opening the editor doesn't call it.",
    client: NOTHING_BEFORE_WEB,
    dns: NOTHING_BEFORE_WEB,
    tls: NOTHING_BEFORE_WEB,
  },
  kindReplies: {
    overloaded:
      'An overloaded `web` is slow, for everyone. This is fast, it is one plan on one page, and the log names the line of code that threw.',
  },
  wrapUp:
    "`web` 2.9.0 reads a team's seat count that some accounts don't have, so `GET /editor` throws for team-plan accounts and `web` answers with its own error page. That page is the clue: only `web` makes it, so the request reached `web`. The database's CPU was the tempting one, but it climbs the same way every night when the backup runs. Read who generated an error before you read what it says. You'll do this again in week 14, asking what changed, and in week 15, following an error from the user to its cause.",
  lines: [
    {
      speaker: 'taylor',
      text: "Team-plan customers say the editor shows 'Something went wrong, reference req-7f3a…'. Everyone else seems fine.",
    },
    { speaker: 'kai', text: 'Find where on the path it breaks before you guess at why.' },
  ],
}

const SEARCH_UNAVAILABLE: PathScenario = {
  id: 'search-unavailable',
  title: 'Search is unavailable',
  seed: 602,
  fault: { hop: 'search', kind: 'refusing', startMinute: 31, scope: { kind: 'everyone' } },
  background: { changes: [], effects: [] },
  reports: [{ who: 'Customers', from: HOME, broken: ['search'], fine: ['editor'] }],
  given: [{ type: 'reports' }, { type: 'changes' }, { type: 'dashboard', hop: 'web' }],
  available: STANDARD,
  evidence: [
    { type: 'logs', hop: 'web' },
    { type: 'dashboard', hop: 'search' },
  ],
  hints: {
    question: "`web`'s error rate moved. Which requests are the errors on?",
    look: { text: "Read `web`'s log.", ref: { type: 'logs', hop: 'web' } },
    rulesOut:
      'The editor works for the same users over the same path, so every hop up to and including `web` is carrying requests fine.',
  },
  nearMisses: {
    web: 'Its errors are all on search, and its log says search refused the connection. Showing a friendly message in 2 ms is `web` doing its job.',
    database: 'Search keeps its own index, and saves are fine.',
    billing: "Searching doesn't call it, and checkout works.",
    client: 'The editor works for the same users over the same path.',
    dns: 'The editor works for the same users over the same path.',
    tls: 'The editor works for the same users over the same path.',
    edge: 'The editor works for the same users over the same path.',
    lb: 'The editor works for the same users over the same path.',
  },
  kindReplies: {
    slow: 'A slow search would make `web` wait up to its 1 second timeout. `web` gets a refusal in 2 ms, and search has no copies ready.',
  },
  wrapUp:
    "Search's copies keep running out of memory and restarting, so nothing is listening and `web`'s connection is refused in 2 ms. `web` shows a friendly message and carries on: the editor never noticed. `web`'s error graph moved first, which makes it look guilty, but its log says who refused. Failing fast and degrading is the good way to lose a dependency; scenario 8 shows the bad way. This comes back in week 11, with an SLI per user journey, and in week 22, with load shedding.",
  lines: [
    {
      speaker: 'taylor',
      text: "Search says 'Search is unavailable right now. Your documents are safe.' The editor works.",
    },
  ],
}

const NO_HEALTHY_UPSTREAM: PathScenario = {
  id: 'no-healthy-upstream',
  title: 'A plain white 503',
  seed: 603,
  fault: { hop: 'lb', kind: 'healthCheckWrong', startMinute: 23, scope: { kind: 'everyone' } },
  background: {
    changes: [{ minute: 22, what: 'Load balancer configuration changed' }],
    effects: [],
  },
  reports: [{ who: 'Everyone', from: HOME, broken: ['editor', 'save'], fine: [] }],
  given: [{ type: 'reports' }, { type: 'changes' }, { type: 'dashboard', hop: 'web' }],
  available: STANDARD,
  evidence: [{ type: 'lbTargets' }, curl('web-1/healthz', 'inside'), { type: 'logs', hop: 'web' }],
  hints: {
    question: 'Is `web` failing requests, or not getting any?',
    look: { text: "Look at the load balancer's target list.", ref: { type: 'lbTargets' } },
    rulesOut:
      "All three copies of `web` are running, and one answers `/healthz` with a 200 when you ask it directly. `web` isn't broken; something stopped sending to it.",
  },
  nearMisses: {
    web: "All three copies are up and answer, including `/healthz` when asked directly. They get no customer traffic because the load balancer took them all out of rotation. Zero traffic isn't the same as failing traffic.",
    edge: 'The 503 came from `inkwell-lb`; the edge passed it along.',
    dns: 'Every user reaches the load balancer and gets an answer from it.',
    tls: 'Every user reaches the load balancer and gets an answer from it.',
    client: 'Every user reaches the load balancer and gets an answer from it.',
    search: 'No request gets as far as `web`, so nothing behind it is involved.',
    billing: 'No request gets as far as `web`, so nothing behind it is involved.',
    database: 'No request gets as far as `web`, so nothing behind it is involved.',
  },
  kindReplies: {
    timeoutTooShort:
      'A short timeout gives a 504 after a wait, and only on slow requests. This is a 503 in milliseconds on every request.',
    badTargetInRotation:
      'One bad target fails about one request in three with a 502. Here every target is marked unhealthy and every request gets a 503.',
  },
  wrapUp:
    "The configuration change set the health check to `GET /health`, and `web` serves `/healthz`. Every copy answered 404, the load balancer marked all three unhealthy, and with nowhere to send requests it answered 503 itself. `web`'s traffic at zero reads like a crash, but zero traffic and failing traffic are different things. Health checks decide where traffic goes, and a wrong one takes healthy copies out. Week 7's readiness probes and week 19's rollouts are the same idea.",
  lines: [
    { speaker: 'taylor', text: 'Everyone gets a plain white page saying 503.' },
    { speaker: 'kai', text: 'The page fired too: inkwell.example availability below SLO.' },
  ],
}

const NOT_PRIVATE: PathScenario = {
  id: 'not-private',
  title: 'Your connection is not private',
  seed: 604,
  fault: { hop: 'tls', kind: 'certExpired', startMinute: 10, scope: { kind: 'everyone' } },
  background: { changes: [], effects: [] },
  reports: [
    {
      who: 'People on new phones and laptops',
      from: { devices: ['current'], ...HOME },
      broken: ['editor'],
      fine: [],
    },
    {
      who: 'People on old devices',
      from: { devices: ['old'], ...HOME },
      broken: ['editor'],
      fine: [],
    },
  ],
  given: [{ type: 'reports' }, { type: 'changes' }, { type: 'dashboard', hop: 'edge' }],
  available: STANDARD,
  evidence: [
    { type: 'command', command: 'openssl', target: 'inkwell.example', from: 'probe-eu' },
    curl('inkwell.example/editor', 'office'),
    { type: 'command', command: 'openssl', target: 'status.inkwell.example', from: 'probe-eu' },
  ],
  hints: {
    question: "How far does a connection get before it stops? Each of curl's phases is a hop.",
    look: {
      text: 'Ask the edge for its certificate from a probe.',
      ref: { type: 'command', command: 'openssl', target: 'inkwell.example', from: 'probe-eu' },
    },
    rulesOut:
      "The lookup returns the edge's addresses and the connection opens in 14 ms, from every probe. DNS and the network are fine, and the probes' clocks are right.",
  },
  nearMisses: {
    client:
      "A wrong clock breaks one device. This is every device in every region, starting on the stroke of midnight UTC, and the probes' clocks are right.",
    edge: "Close: the certificate is installed at the edge, and that's where it gets fixed. But the edge accepts every connection, and the status page on the same edge works. What fails is the handshake, on the certificate's date. Place it on TLS.",
    dns: 'Every probe connects to the right address.',
    lb: 'No request gets past the handshake, so nothing behind the edge sees one.',
    web: 'No request gets past the handshake, so nothing behind the edge sees one.',
    search: 'No request gets past the handshake, so nothing behind the edge sees one.',
    billing: 'No request gets past the handshake, so nothing behind the edge sees one.',
    database: 'No request gets past the handshake, so nothing behind the edge sees one.',
  },
  kindReplies: {
    nameMismatch:
      'A certificate for the wrong name fails on the name. This one is for `inkwell.example`; the error is about its date.',
    chainIncomplete:
      'A missing intermediate breaks strict clients and leaves most browsers working. Here every browser fails, and the chain is complete: the date is what failed.',
  },
  wrapUp:
    "The certificate for `inkwell.example` expired at midnight UTC, so every browser refused the handshake at once. Failed handshakes never become HTTP requests, which is why the edge's request count fell while its error rate stayed flat. Taylor's clock theory fits one device, not all of them, and the status page loading only shows that it has its own certificate. A certificate is a dated promise, and TLS ends at the edge. Week 21 automates the renewal, and week 26's readiness review asks who watches the expiry date.",
  lines: [
    {
      speaker: 'taylor',
      text: "Lots of people see 'Your connection is not private'. One sent a screenshot: NET::ERR_CERT_DATE_INVALID. Could it be their computers' clocks?",
    },
    {
      speaker: 'taylor',
      text: 'It started at 00:00 UTC, on phones and laptops, new and old. The status page loads fine, for what that is worth.',
    },
  ],
}

const DIG_NA: ObservationRef = {
  type: 'command',
  command: 'dig',
  target: 'inkwell.example',
  from: 'probe-na',
}
const EDGE_BY_REGION: ObservationRef = { type: 'dashboard', hop: 'edge', split: 'region' }

const SITE_FADING_OUT: PathScenario = {
  id: 'site-fading-out',
  title: 'More and more people',
  seed: 605,
  fault: {
    hop: 'dns',
    kind: 'wrongAddress',
    startMinute: 5,
    scope: { kind: 'everyone' },
    magnitude: { value: '203.0.113.101' },
  },
  background: {
    changes: [
      {
        minute: 5,
        what: 'DNS record for `inkwell.example` updated (moving to new edge addresses)',
      },
      { minute: 40, what: '`web` 2.10.0 deployed' },
    ],
    effects: [],
  },
  reports: [
    { who: 'A growing number of customers', from: HOME, broken: ['editor', 'page'], fine: [] },
  ],
  given: [{ type: 'reports' }, { type: 'changes' }],
  available: STANDARD,
  decisive: [
    DIG_NA,
    { type: 'command', command: 'dig', target: 'inkwell.example', from: 'probe-eu' },
    { type: 'command', command: 'dig', target: 'inkwell.example', from: 'probe-ap' },
    EDGE_BY_REGION,
  ],
  evidence: [
    DIG_NA,
    EDGE_BY_REGION,
    curl('inkwell.example/editor', 'probe-na'),
    curl('inkwell.example/editor', 'office'),
  ],
  hints: {
    question: 'Are requests failing, or not arriving?',
    look: { text: 'Ask a public resolver where `inkwell.example` points.', ref: DIG_NA },
    rulesOut:
      "The edge's addresses are `203.0.113.10` and `203.0.113.11`. Everything after the lookup is fine for anyone who gets the right address.",
  },
  nearMisses: {
    web: 'The decline started 35 minutes before the deploy. Every request that reaches `web` succeeds; a broken app makes errors, not missing traffic.',
    edge: "The edge serves everything that reaches it, in every region. The users who can't load the site aren't reaching the edge's addresses at all.",
    client:
      "Traffic is falling in every region at once, and probes on public resolvers get the wrong address too. That's one shared cause, not many home networks.",
    tls: 'The connection never opens, so nothing after it runs.',
    lb: 'The connection never opens, so nothing after it runs.',
    search: 'The connection never opens, so nothing after it runs.',
    billing: 'The connection never opens, so nothing after it runs.',
    database: 'The connection never opens, so nothing after it runs.',
  },
  kindReplies: {
    recordMissing:
      'A missing record fails the lookup: "server IP address could not be found". Here the lookup answers, with an address that nothing listens on.',
    someResolversFail:
      "A failing resolver returns `SERVFAIL` to its own users and nobody else. Here every resolver answers, and the answer is what's wrong.",
  },
  wrapUp:
    'The record update wrote `203.0.113.101` where it meant `203.0.113.10`. Each resolver kept its cached answer until the TTL ran out, then picked up the wrong one, so users dropped away over an hour instead of all at once, and the fix will take as long to reach them. Until you looked, a failed edge region fit just as well; the `dig` answer or the by-region graph tells them apart. The `web` deploy at minute 40 was the tempting one. Missing traffic is not failing traffic: week 9 is about symptoms and causes, week 13 shows why an error-rate alert never fires on this, and week 19 treats configuration as a change like any other.',
  lines: [
    {
      speaker: 'taylor',
      text: "More and more people say Inkwell won't load: 'This site can't be reached, took too long to respond'. It started trickling in about 25 minutes ago.",
    },
  ],
}

const OLD_PRICE: PathScenario = {
  id: 'old-price',
  title: 'The old price',
  seed: 606,
  fault: {
    hop: 'edge',
    kind: 'staleCache',
    startMinute: 0,
    scope: { kind: 'segment', where: { regions: ['eu', 'ap'] } },
  },
  background: {
    changes: [{ minute: -180, what: '`web` 2.11.0 deployed (new pricing): 3 of 3 copies' }],
    effects: [],
  },
  reports: [{ who: 'Some customers', from: HOME, broken: ['page'], fine: ['checkout'] }],
  given: [{ type: 'reports' }, { type: 'changes' }, curl('inkwell.example/pricing', 'probe-eu')],
  available: STANDARD,
  evidence: [curl('web-1/pricing', 'inside'), curl('inkwell.example/pricing', 'probe-na')],
  hints: {
    question: 'Who answered the probe: `web`, or something in front of it?',
    look: {
      text: 'Ask a copy of `web` for the pricing page directly, from inside the network.',
      ref: curl('web-1/pricing', 'inside'),
    },
    rulesOut:
      'The probe has no browser cache, and `web` answers `$10` when asked directly. The old page is coming from something between the two.',
  },
  nearMisses: {
    web: "Every copy runs 2.11.0 and answers `$10` when asked directly. The old page isn't coming from `web`.",
    client:
      'The probe has no browser cache and still gets `$8`, with `x-cache: HIT` from the edge.',
    billing: "Billing charges the right price. The page is what's wrong.",
    dns: 'Nothing is failing; the edge is answering from its cache.',
    tls: 'Nothing is failing; the edge is answering from its cache.',
    lb: 'Nothing is failing; the edge is answering from its cache.',
    search: 'Nothing is failing; the edge is answering from its cache.',
    database: 'Nothing is failing; the edge is answering from its cache.',
  },
  kindReplies: {
    edgeErrors:
      'An edge returning errors shows its own 5xx page. This is a 200 with the wrong contents.',
    regionDown: 'A region that is down times out. These regions answer at once, from their caches.',
  },
  wrapUp:
    'The pricing page is cached at the edge for a day (`max-age=86400`). Two regions cached it before the deploy, so they keep answering `$8` with `x-cache: HIT` and an `age` of three and a half hours, while a copy of `web` asked directly says `$10`. A half-finished rollout is what "some users see the old version" usually means, but every copy runs 2.11.0. A cache is a hop with its own state. Weeks 19 and 20 make purging it part of a release.',
  lines: [
    {
      speaker: 'taylor',
      text: 'Some customers see $8 a month on the pricing page, then get charged $10.',
    },
    {
      speaker: 'kai',
      text: 'I ran curl from the eu probe, which has no browser cache. Have a look.',
    },
  ],
}

const BIG_EXPORTS_FAIL: PathScenario = {
  id: 'big-exports-fail',
  title: 'Gateway Timeout',
  seed: 607,
  fault: {
    hop: 'lb',
    kind: 'timeoutTooShort',
    startMinute: 12,
    scope: { kind: 'slowerThan', ms: 15_000 },
  },
  background: {
    changes: [
      {
        minute: 12,
        what: 'Load balancer configuration changed ("tighten request timeout to shed slow requests")',
      },
    ],
    effects: [],
  },
  reports: [{ who: 'Customers', from: HOME, broken: ['export'], fine: ['save'] }],
  given: [{ type: 'reports' }, { type: 'changes' }, { type: 'logs', hop: 'lb' }],
  available: STANDARD,
  evidence: [
    { type: 'logs', hop: 'web' },
    { type: 'dashboard', hop: 'lb', split: 'status' },
    { type: 'dashboard', hop: 'database' },
  ],
  hints: {
    question: 'Look at how long each failed export took. What do the durations have in common?',
    look: { text: "Read `web`'s log for the same exports.", ref: { type: 'logs', hop: 'web' } },
    rulesOut:
      '`web` finished these exports with a 200, in the time they have always taken. The work was done; somebody stopped waiting for it.',
  },
  nearMisses: {
    web: '`web` finished every one of these exports and sent `200`. They take as long as they did yesterday. Something in front of it gave up first.',
    database: 'Export queries take as long as they did yesterday.',
    edge: 'The edge waits 60 seconds, and the 504 names `inkwell-lb`.',
    client: 'Small exports from the same users work.',
    dns: 'Small exports from the same users work.',
    tls: 'Small exports from the same users work.',
    search: "Exporting doesn't call it.",
    billing: "Exporting doesn't call it.",
  },
  kindReplies: {
    healthCheckWrong:
      'A wrong health check takes every copy out and answers 503 at once. These are 504s after a wait, and only for slow requests.',
    badTargetInRotation:
      'A bad target fails fast, at random, with a 502. These failures all last exactly 15 seconds.',
  },
  wrapUp:
    "The change cut the load balancer's timeout from 120 seconds to 15. Big exports take 20 to 40 seconds, as they always have, so the load balancer gives up at exactly 15.000 s and answers 504 while `web` finishes the work and finds nobody waiting. Slow looked like the problem; the tell is that every failure lasts the same time to the millisecond. A caller's timeout has to allow for the work behind it, or the work is done and thrown away. Week 22 is about timeouts, retries and cascading failure, and week 20 changes load balancer settings in a real release.",
  lines: [
    {
      speaker: 'taylor',
      text: "Exporting big documents fails with 'Gateway Timeout'. Small ones are fine.",
    },
  ],
}

const BILLING_TIME: ObservationRef = { type: 'timeSpent', hop: 'billing' }
const DATABASE_DASHBOARD: ObservationRef = { type: 'dashboard', hop: 'database' }

const CHECKOUT_SPINS: PathScenario = {
  id: 'checkout-spins',
  title: 'Checkout spins',
  seed: 608,
  fault: {
    hop: 'billing',
    kind: 'slow',
    startMinute: 8,
    scope: { kind: 'everyone' },
    magnitude: { addedMs: 4600 },
  },
  background: {
    changes: [{ minute: 8, what: '`billing` 3.4.0 deployed ("new coupon rules")' }],
    effects: [],
  },
  reports: [{ who: 'Customers', from: HOME, broken: ['checkout'], fine: ['editor', 'save'] }],
  given: [
    { type: 'reports' },
    { type: 'changes' },
    { type: 'dashboard', hop: 'web' },
    { type: 'logs', hop: 'web' },
  ],
  available: STANDARD,
  decisive: [BILLING_TIME, DATABASE_DASHBOARD],
  evidence: [BILLING_TIME, DATABASE_DASHBOARD, { type: 'dashboard', hop: 'billing' }],
  hints: {
    question: '`web` is waiting on billing. What is billing waiting on?',
    look: { text: 'Split one slow charge into where billing spent the time.', ref: BILLING_TIME },
    rulesOut:
      "Billing's wait on the database is a few milliseconds of several seconds. The database is as fast as it was yesterday.",
  },
  nearMisses: {
    database:
      "Billing spends about 10 ms of 4.9 seconds waiting on it, and its queries are as fast as yesterday's.",
    web: '`web` spends 30 ms of its own; the rest is waiting for billing.',
    search: "Checking out doesn't call it.",
    client: 'Only checkout is slow. Everything else on the same path is fine.',
    dns: 'Only checkout is slow. Everything else on the same path is fine.',
    tls: 'Only checkout is slow. Everything else on the same path is fine.',
    edge: 'Only checkout is slow. Everything else on the same path is fine.',
    lb: 'Only checkout is slow. Everything else on the same path is fine.',
  },
  kindReplies: {
    refusing:
      'A billing that refuses connections fails checkout in milliseconds. Here every charge takes seconds, and most of them finish.',
  },
  wrapUp:
    "`billing` 3.4.0's coupon rules burn CPU on every charge, so a charge takes 4.6 seconds, and the slowest ones run into `web`'s 5 second timeout. From `web`, a slow billing and a slow database behind billing look the same: a lock on the orders table would slow checkout alone too. What settles it is where billing's own time went, or the database's numbers. \"Slow means database\" is the reflex. Find where the time is spent, not where it's noticed. A slow dependency ties up its callers, unlike scenario 2's, which failed in 2 ms. Week 10's spans show this directly, and week 22 shows how it cascades.",
  lines: [
    {
      speaker: 'taylor',
      text: "Checkout spins for ages. Some people get 'Payment couldn't be completed'.",
    },
  ],
}

const EVERYTHING_WRITES_SLOWLY: PathScenario = {
  id: 'everything-writes-slowly',
  title: 'Slow saves, slow exports, slow checkout',
  seed: 609,
  fault: {
    hop: 'database',
    kind: 'slowQueries',
    startMinute: 12,
    scope: { kind: 'everyone' },
    magnitude: { addedMs: 3800 },
  },
  background: { changes: [{ minute: 10, what: '`billing` 3.4.1 deployed' }], effects: [] },
  reports: [
    { who: 'Customers', from: HOME, broken: ['save', 'export', 'checkout'], fine: ['search'] },
  ],
  given: [
    { type: 'reports' },
    { type: 'changes' },
    { type: 'dashboard', hop: 'web' },
    { type: 'logs', hop: 'web' },
  ],
  available: STANDARD,
  evidence: [DATABASE_DASHBOARD, { type: 'logs', hop: 'database' }, BILLING_TIME],
  hints: {
    question: 'Several things are slow. What do they share, and what does the fast one skip?',
    look: { text: "Open the database's dashboard.", ref: DATABASE_DASHBOARD },
    rulesOut:
      'Search goes through the edge, the load balancer and `web`, and it is fast. Saves never call billing, and they are slow.',
  },
  nearMisses: {
    billing:
      "Billing is slow because it's waiting for the database: all but about 250 ms of each charge. And saves, which never call billing, are slow too.",
    web: "`web`'s time goes to waiting on the database, directly for saves and through billing for checkout. Search, through the same `web`, is fast.",
    search: 'Search is the one fast thing.',
    client: 'Search goes through all of them and is fast.',
    dns: 'Search goes through all of them and is fast.',
    tls: 'Search goes through all of them and is fast.',
    edge: 'Search goes through all of them and is fast.',
    lb: 'Search goes through all of them and is fast.',
  },
  kindReplies: {
    connectionsFull:
      'When connections run out, callers wait for one and then fail, logging "timed out waiting for a connection". Here they get a connection and the query itself is slow, waiting on a lock.',
  },
  wrapUp:
    "A long report query holds a lock on `documents`, so every query that touches it waits about 3.8 seconds. Saves and exports wait on the database directly, and checkout waits on billing, which waits on the same database. Search keeps its own index, so it stayed fast. The billing deploy and billing's own latency pointed at billing; its time split shows it waiting. When several things are slow, ask what they share. This is scenario 8's twin. Week 8 has you draw which services share a data store, and week 24 is about why stateful systems are hard.",
  lines: [{ speaker: 'taylor', text: 'Saving is slow, exports are slow, and checkout hangs.' }],
}

const ONE_DISTRICT_DOWN: PathScenario = {
  id: 'one-district-down',
  title: "Maplewood can't load Inkwell",
  seed: 610,
  fault: {
    hop: 'client',
    kind: 'networkBlock',
    startMinute: 0,
    scope: { kind: 'segment', where: { networks: ['maplewood'] } },
  },
  background: { changes: [], effects: [] },
  reports: [
    {
      who: 'Maplewood school district',
      from: { networks: ['maplewood'] },
      broken: ['editor', 'page'],
      fine: [],
    },
  ],
  affected: {
    label: "Maplewood's network (their IT ran it for us)",
    person: { region: 'na', resolver: 'ispA', device: 'tool', network: 'maplewood', plan: 'team' },
  },
  given: [{ type: 'reports' }, { type: 'changes' }],
  available: standardObservations(INKWELL_PATH, true),
  decisive: [EDGE_BY_REGION],
  evidence: [
    EDGE_BY_REGION,
    curl('inkwell.example/editor', 'probe-na'),
    { type: 'command', command: 'dig', target: 'inkwell.example', from: 'affected' },
    curl('inkwell.example/editor', 'affected'),
  ],
  hints: {
    question: 'Reports tell you who is hit. Who is not hit?',
    look: { text: "Open the edge's dashboard, split by region.", ref: EDGE_BY_REGION },
    rulesOut:
      "Maplewood's region is serving its usual traffic with flat errors. A failed region or a wrong DNS answer would show up there, for everyone.",
  },
  nearMisses: {
    edge: "The `na` edge is serving thousands of other people in the same city normally. Only Maplewood's network has gone quiet.",
    dns: 'Their resolver gives the right address. The connection to it is what never completes.',
    tls: "Their connections never open, and everyone else's work.",
    lb: "Their connections never open, and everyone else's work.",
    web: "Their connections never open, and everyone else's work.",
    search: "Their connections never open, and everyone else's work.",
    billing: "Their connections never open, and everyone else's work.",
    database: "Their connections never open, and everyone else's work.",
  },
  kindReplies: {
    clockWrong:
      'A wrong clock fails the handshake with a certificate date error, on one device. Here the connection never opens, for a whole network.',
    oldTrustStore:
      "An old trust store fails the handshake with a certificate warning. These connections don't get that far: they time out before any certificate is shown.",
  },
  wrapUp:
    "Maplewood's new firewall blocks the edge's addresses. Their lookup returns the right address and the connection to it times out, while everyone else in the same region loads the site. Before you looked, their report fit a wrong DNS answer or a failed region just as well: a report says who is hit, never who isn't. The size of the customer makes it feel like an outage, and for them it is one. Not every outage is yours; the fix here is a phone call and a status update, not a rollback. Week 11 asks where an SLI is measured, and week 16 has you write that status update.",
  lines: [
    {
      speaker: 'taylor',
      text: "Everyone at Maplewood school district says Inkwell won't load since 8:00: 'connection timed out'. It's our biggest school customer.",
    },
  ],
}

export const FOLLOW_THE_PACKET: PathScenarioSet = {
  id: 'follow-the-packet',
  scenarios: [
    TEAM_PLAN_ERRORS,
    SEARCH_UNAVAILABLE,
    NO_HEALTHY_UPSTREAM,
    NOT_PRIVATE,
    SITE_FADING_OUT,
    OLD_PRICE,
    BIG_EXPORTS_FAIL,
    CHECKOUT_SPINS,
    EVERYTHING_WRITES_SLOWLY,
    ONE_DISTRICT_DOWN,
  ],
}
