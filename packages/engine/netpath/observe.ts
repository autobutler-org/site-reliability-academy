import { hash01, noise } from '../telemetry/rng'
import { NOW, WINDOW_MINUTES } from './model'
import {
  hitShare,
  hitWeight,
  hopAt,
  isHit,
  makeWorld,
  matches,
  trip,
  WORDS,
  yesterday,
  type Trip,
  type Words,
  type World,
} from './simulate'
import type {
  DashboardHop,
  Finding,
  HopId,
  Observation,
  ObservationBody,
  ObservationRef,
  Panel,
  PathModel,
  PathScenario,
  Person,
  Region,
  RequestKind,
  Target,
  Vantage,
} from './types'

interface Seen {
  readonly title: string
  readonly findings: readonly Finding[]
  readonly body: (seed: number) => ObservationBody
}

const NAMES: Readonly<Record<DashboardHop, string>> = {
  edge: 'Edge',
  lb: 'Load balancer',
  web: 'web',
  search: 'search',
  billing: 'billing',
  database: 'Database',
}

const PATHS: Readonly<Record<RequestKind, string>> = {
  page: '/pricing',
  editor: '/editor',
  save: '/api/save',
  export: '/api/export',
  checkout: '/checkout',
  search: '/api/search',
}

const DOING: Readonly<Record<RequestKind, string>> = {
  page: 'Loading the pricing page',
  editor: 'Opening the editor',
  save: 'Saving a document',
  export: 'Exporting a big document',
  checkout: 'Checking out',
  search: 'Searching',
}

const CALLS: Readonly<Partial<Record<HopId, string>>> = {
  search: 'search GET /query',
  billing: 'billing POST /charge',
  database: 'database query',
  web: 'web',
  lb: 'lb',
}

const ERROR_BODIES: Readonly<Partial<Record<Words, string>>> = {
  cdnError: '503: the request could not be served. Served by inkwell-edge.',
  plain503: 'no healthy upstream',
  badGateway: '502 Bad Gateway',
  gatewayTimeout: '504 Gateway Timeout',
  appError: '<h1>Something went wrong</h1> <p>Reference req-7f3a</p>',
}

const RESULT_SAYS: Readonly<Record<string, string | undefined>> = {
  lookup: 'the lookup failing',
  connect: 'the lookup working and the connection timing out',
  cert: 'the connection opening and the handshake failing on the certificate',
}

const REGIONS: readonly Region[] = ['na', 'eu', 'ap']
const EDGE_ADDRESSES = ['203.0.113.10', '203.0.113.11']
const RESOLVER_ADDRESSES = { ispA: '192.0.2.53', ispB: '192.0.2.153', public: '198.51.100.53' }
const OLD_PAGE_AGE = 12_600
const FRESH_PAGE_AGE = 1800

const vary = (seed: number, key: string, value: number, spread = 0.03) =>
  value * (1 + spread * noise(`${seed}:${key}`))
const pick = (seed: number, key: string, below: number) =>
  Math.floor(hash01(`${seed}:${key}`) * below)
const pad = (value: number) => String(value).padStart(2, '0')
const clock = (seed: number, key: string, minute: number) =>
  `14:${pad(minute)}:${pad(pick(seed, key, 60))}Z`
const seconds = (ms: number) => `${(ms / 1000).toFixed(3)}s`
const percent = (share: number) => `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`
const table = (
  caption: string,
  columns: readonly string[],
  rows: readonly (readonly string[])[]
): ObservationBody => ({ type: 'table', table: { caption, columns, rows } })
const text = (lines: readonly string[]): ObservationBody => ({
  type: 'text',
  text: lines.join('\n'),
})

function trend(
  world: World,
  base: World,
  read: (w: World, minute: number) => number
): { readonly value: string; readonly says: string } {
  const ratio = (minute: number) => {
    const was = read(base, minute)
    return was ? read(world, minute) / was : 1
  }
  const now = ratio(NOW)
  if (now >= 0.95) return { value: 'normal', says: 'its usual traffic' }
  const early = ratio(Math.min(NOW, (world.fault?.startMinute ?? 0) + 2))
  const sliding = Math.abs(early - now) > 0.1
  return now <= 0.05
    ? sliding
      ? { value: 'gone-sliding', says: 'traffic sliding down to nothing' }
      : { value: 'gone-step', says: 'traffic dropping to nothing all at once' }
    : sliding
      ? { value: 'down-sliding', says: 'traffic sliding down, a little more each minute' }
      : { value: 'down-step', says: 'traffic dropping all at once, and not to zero' }
}

const errorsUp = (now: number, was: number) => now - was > 0.01
const latencyOf = (now: number, was: number): 'up' | 'down' | 'flat' =>
  now > was * 1.5 ? 'up' : now < was * 0.67 ? 'down' : 'flat'
const LATENCY_SAYS = {
  up: 'slower than yesterday',
  down: 'cut short',
  flat: 'as fast as yesterday',
}

function stat(world: World, hop: DashboardHop): { readonly value: string; readonly line: string } {
  const { model, fault, effect } = world
  const mine = fault?.hop === hop ? effect : undefined
  if (hop === 'database') {
    const inUse = mine?.poolInUse ?? model.pool.inUse.value
    return {
      value: inUse >= model.pool.size.value ? 'full' : inUse > model.pool.inUse.value ? 'up' : 'ok',
      line: `Connections in use: ${inUse} of ${model.pool.size.value}`,
    }
  }
  if (hop === 'lb') {
    const copies = model.baseline.web.copies?.value ?? 0
    const healthy = mine?.targets === 'allUnhealthy' ? 0 : copies
    return {
      value: `${healthy}/${copies}`,
      line: `Healthy targets: ${healthy} of ${copies}`,
    }
  }
  const copies = model.baseline[hop].copies?.value
  if (copies === undefined) return { value: 'none', line: 'Regions serving: 3 of 3' }
  const ready = mine?.copiesReady ?? copies
  return {
    value: `${ready}/${copies}`,
    line: `Copies ready: ${ready} of ${copies}${ready < copies ? ' (14 restarts)' : ''}`,
  }
}

function dashboard(world: World, hop: DashboardHop): Seen {
  const base = yesterday(world)
  const now = hopAt(world, hop, NOW)
  const was = hopAt(base, hop, NOW)
  const traffic = trend(world, base, (w, minute) => hopAt(w, hop, minute).traffic)
  const errors = errorsUp(now.errors, was.errors)
  const latency = traffic.value.startsWith('gone') ? 'flat' : latencyOf(now.p95, was.p95)
  const cpu = now.cpu - was.cpu < 10 ? 'same' : now.cpu >= 95 ? 'pinned' : 'up'
  const state = stat(world, hop)
  const rows = now.rows.map((row, index) => {
    const before = was.rows[index]
    const gone = row.traffic <= before.traffic * 0.05
    return {
      row,
      traffic: gone ? 'gone' : row.traffic >= before.traffic * 0.95 ? 'normal' : 'down',
      errors: !gone && errorsUp(row.errors, before.errors),
      latency: gone ? 'flat' : latencyOf(row.ms, before.ms),
    }
  })
  return {
    title: `${NAMES[hop]} dashboard`,
    findings: [
      { key: 'traffic', ...traffic },
      {
        key: 'errors',
        value: errors ? 'up' : 'flat',
        says: errors ? 'its error rate up' : 'its error rate where it was yesterday',
      },
      { key: 'latency', value: latency, says: `its p95 ${LATENCY_SAYS[latency]}` },
      {
        key: 'cpu',
        value: cpu,
        says:
          cpu === 'same'
            ? 'its CPU the same as this time yesterday'
            : cpu === 'pinned'
              ? 'its CPU pinned near 100%'
              : 'its CPU above yesterday',
      },
      { key: 'stat', value: state.value, says: state.line.toLowerCase() },
      ...rows.flatMap(({ row, ...seen }): Finding[] => [
        {
          key: `${row.request}.traffic`,
          value: seen.traffic,
          says: `${PATHS[row.request]} traffic ${seen.traffic === 'normal' ? 'as usual' : seen.traffic}`,
        },
        {
          key: `${row.request}.errors`,
          value: seen.errors ? 'up' : 'flat',
          says: `${PATHS[row.request]} ${seen.errors ? 'failing' : 'not failing'}`,
        },
        {
          key: `${row.request}.latency`,
          value: seen.latency,
          says: `${PATHS[row.request]} ${LATENCY_SAYS[seen.latency]}`,
        },
      ]),
    ],
    body: (seed) => {
      const minutes = Array.from({ length: WINDOW_MINUTES }, (_, minute) => minute)
      const today = minutes.map((minute) => hopAt(world, hop, minute))
      const before = minutes.map((minute) => hopAt(base, hop, minute))
      const panel = (
        title: string,
        unit: string,
        read: (numbers: ReturnType<typeof hopAt>) => number
      ): Panel => ({
        title,
        unit,
        today: today.map((numbers, m) => vary(seed, `${hop}:${title}:${m}`, read(numbers))),
        yesterday: before.map((numbers, m) =>
          vary(seed, `${hop}:${title}:yesterday:${m}`, read(numbers))
        ),
      })
      return {
        type: 'dashboard',
        panels: [
          panel('Traffic', 'requests a minute', (n) => n.traffic),
          panel('Errors', '%', (n) => n.errors * 100),
          panel('p95 latency', 'ms', (n) => n.p95),
          panel('CPU', '%', (n) => n.cpu),
        ],
        stats: [state.line],
        table: {
          caption: `${NAMES[hop]}, by request, right now`,
          columns: ['Request', 'Requests a minute', 'Errors', 'p95'],
          rows: now.rows.map((row) => [
            PATHS[row.request],
            vary(seed, `${hop}:${row.request}:traffic`, row.traffic).toFixed(0),
            percent(row.errors),
            row.traffic
              ? `${vary(seed, `${hop}:${row.request}:ms`, row.ms).toFixed(0)} ms`
              : 'none',
          ]),
        },
      }
    },
  }
}

function byRegion(world: World): Seen {
  const base = yesterday(world)
  const seen = REGIONS.map((region) => ({
    region,
    trend: trend(
      world,
      base,
      (w, minute) => hopAt(w, 'edge', minute, { regions: [region] }).traffic
    ),
    now: hopAt(world, 'edge', NOW, { regions: [region] }),
    was: hopAt(base, 'edge', NOW, { regions: [region] }),
    share: world.model.segments
      .filter((segment) => segment.region === region)
      .reduce((sum, segment) => sum + segment.share.value, 0),
  }))
  return {
    title: 'Edge dashboard, by region',
    findings: seen.flatMap(({ region, trend: t, now, was }): Finding[] => [
      { key: `${region}.traffic`, value: t.value, says: `${region} with ${t.says}` },
      {
        key: `${region}.errors`,
        value: errorsUp(now.errors, was.errors) ? 'up' : 'flat',
        says: `${region} with errors ${errorsUp(now.errors, was.errors) ? 'up' : 'flat'}`,
      },
    ]),
    body: (seed) =>
      table(
        'Edge traffic by region: now, against the same time yesterday',
        ['Region', 'Requests a minute', 'Yesterday', 'Errors', 'Shape over the hour'],
        seen.map(({ region, trend: t, now, was, share }) => [
          region,
          vary(seed, `region:${region}`, now.traffic * share).toFixed(0),
          vary(seed, `region:${region}:yesterday`, was.traffic * share).toFixed(0),
          percent(now.errors),
          t.value === 'normal' ? 'flat' : t.says,
        ])
      ),
  }
}

function byStatus(world: World): Seen {
  const now = hopAt(world, 'lb', NOW)
  const failing = now.rows.flatMap((row) => {
    const { hit } = world.trips[row.request]
    const weight = hitWeight(world, row.request, NOW)
    return hit.errorHops.includes('lb') && weight > 0 && hit.server
      ? [
          {
            status: hit.status,
            server: hit.server,
            share: now.traffic
              ? (row.traffic * (row.errors - world.model.errorRate.value)) / now.traffic
              : 0,
          },
        ]
      : []
  })
  const kinds = [...new Set(failing.map((f) => `${f.status} from inkwell-${f.server}`))].sort()
  return {
    title: 'Load balancer responses, by status',
    findings: [
      {
        key: 'statuses',
        value: kinds.join('|') || 'none',
        says: kinds.length ? `responses of ${kinds.join(' and ')}` : 'next to no 5xx responses',
      },
    ],
    body: () =>
      table(
        'Responses the load balancer sent in the last minute',
        ['Status', 'Share of responses', 'Answered by (server header)'],
        [
          ['200', percent(1 - now.errors), 'inkwell-web'],
          ...kinds.map((kind) => {
            const [status, , server] = kind.split(' ')
            const share = failing
              .filter((f) => `${f.status}` === status)
              .reduce((sum, f) => sum + f.share, 0)
            return [status, percent(share), server]
          }),
        ]
      ),
  }
}

interface LogLine {
  readonly kind: string
  readonly says: string
  readonly lines: (stamp: string, id: string) => readonly string[]
}

function unusual(world: World, hop: DashboardHop, request: RequestKind): LogLine[] {
  const { hit, clean } = world.trips[request]
  const { fault, effect } = world
  if (!fault || !effect || hitWeight(world, request, NOW) <= 0) return []
  const path = PATHS[request]
  const at = hit.reached.indexOf(hop)
  const next = hit.reached[at + 1]
  const ms = hit.ms[hop] ?? 0
  if (hop === hit.refusedBy) {
    return [
      {
        kind: 'refusing',
        says: `it refusing connections ("${effect.reason}")`,
        lines: (stamp) => [
          hop === 'database'
            ? `${stamp} database FATAL: ${effect.reason}`
            : `${stamp} ${hop} WARN ${effect.reason} (14 restarts)`,
        ],
      },
    ]
  }
  if (at < 0) return []
  if (hop === hit.server && hit.errorShare > 0) {
    if (hit.gaveUp?.from === hop) {
      const { on, afterMs } = hit.gaveUp
      return [
        {
          kind: `gaveUp:${on}`,
          says: `it giving up on ${on} after exactly ${afterMs / 1000} s, every time`,
          lines: (stamp, id) => [
            hop === 'web'
              ? `${stamp} web ERROR ${CALLS[on]} timed out after ${afterMs}ms`
              : `${stamp} ${hop} GET ${path}/${id} status=${hit.status} duration=${seconds(afterMs)} target=web-${1 + (id.length % 3)}`,
          ],
        },
      ]
    }
    if (hit.refusedBy) {
      const by = hit.refusedBy
      return [
        {
          kind: `refused:${by}`,
          says: `${by} refusing its connections`,
          lines: (stamp) => [
            effect.refuse?.waitMs
              ? `${stamp} ${hop} ERROR timed out waiting for a database connection (${effect.refuse.waitMs} ms)`
              : `${stamp} ${hop} ERROR ${by} unavailable: connect ECONNREFUSED 10.0.3.20:9200 (2 ms)`,
          ],
        },
      ]
    }
    if (hit.errorShare < 1 && next) {
      return [
        {
          kind: `tail:${next}`,
          says: `calls to ${next} taking seconds, and some timing out`,
          lines: (stamp) => [
            `${stamp} ${hop} WARN  ${CALLS[next]} took ${((hit.ms[next] ?? 0) * 0.95).toFixed(0)}ms`,
            `${stamp} ${hop} ERROR ${CALLS[next]} timed out after 5000ms`,
          ],
        },
      ]
    }
    return [
      {
        kind: 'answered',
        says: `its own error: "${effect.reason}"`,
        lines: (stamp, id) =>
          hop === 'web'
            ? [`${stamp} web ERROR ${effect.reason}`, `    at GET ${path} (req-${id})`]
            : [
                `${stamp} ${hop} GET ${path} status=${hit.status} duration=0.002s error="${effect.reason}"`,
              ],
      },
    ]
  }
  if (hit.errorHops.includes(hop)) {
    return [
      {
        kind: `passed:${hit.status}:${hit.server}`,
        says: `it passing along a ${hit.status} that ${hit.server} made`,
        lines: (stamp) => [
          `${stamp} ${hop} GET ${path} status=${hit.status} upstream_server=inkwell-${hit.server}`,
        ],
      },
    ]
  }
  if (hit.gaveUp && hit.reached.indexOf(hit.gaveUp.from) < at) {
    return [
      {
        kind: 'finishedLate',
        says: 'requests finishing with a 200 after the caller had hung up',
        lines: (stamp, id) => [
          `${stamp} ${hop} INFO  ${request} ${id} finished 200 in ${(ms / 1000).toFixed(1)}s`,
          `${stamp} ${hop} WARN  client closed connection before response was written`,
        ],
      },
    ]
  }
  if (hop === fault.hop && effect.addedMs) {
    return [
      {
        kind: 'ownSlow',
        says: `its own work being slow (${effect.reason})`,
        lines: (stamp) => [
          hop === 'database'
            ? `${stamp} database LOG process 4411 still waiting for ${effect.reason} documents after 1000 ms`
            : `${stamp} ${hop} WARN  ${path} took ${ms.toFixed(0)}ms (${effect.reason}: ${effect.addedMs}ms)`,
        ],
      },
    ]
  }
  if (next && ms > (clean.ms[hop] ?? 0) * 1.5) {
    return [
      {
        kind: `waited:${next}`,
        says: `slow calls to ${next}`,
        lines: (stamp) => [
          `${stamp} ${hop} WARN  ${CALLS[next]} took ${(hit.ms[next] ?? 0).toFixed(0)}ms`,
        ],
      },
    ]
  }
  return []
}

function logs(world: World, hop: DashboardHop): Seen {
  const fromRequests = hopAt(world, hop, NOW).rows.flatMap((row) =>
    unusual(world, hop, row.request)
  )
  const probing: LogLine[] =
    hop === 'web' && world.fault?.hop === 'lb' && world.effect?.targets === 'allUnhealthy'
      ? [
          {
            kind: 'healthProbe404',
            says: 'nothing but the health check asking for a path that returns 404',
            lines: (stamp) => [
              `${stamp} web INFO  GET /health 404 1ms from 10.0.0.5 (lb health check)`,
            ],
          },
        ]
      : []
  const quiet: LogLine[] =
    hopAt(world, hop, NOW).traffic <= hopAt(yesterday(world), hop, NOW).traffic * 0.05
      ? [
          {
            kind: 'quiet',
            says: 'no user requests at all',
            lines: (stamp) => [`${stamp} ${hop} INFO  no user requests in the last minute`],
          },
        ]
      : []
  const found = [...fromRequests, ...probing, ...quiet].filter(
    (line, index, all) => all.findIndex((other) => other.kind === line.kind) === index
  )
  return {
    title: `${NAMES[hop]} log`,
    findings: [
      {
        key: 'lines',
        value:
          found
            .map((line) => line.kind)
            .sort()
            .join('|') || 'routine',
        says: found.length ? found.map((line) => line.says).join(', and ') : 'nothing unusual',
      },
    ],
    body: (seed) =>
      text([
        `${clock(seed, `${hop}:routine`, NOW - 3)} ${hop} INFO  ${
          quiet.length ? 'config reloaded, no changes' : 'GET /healthz 200 1ms'
        }`,
        ...found.flatMap((line, index) =>
          [0, 1].flatMap((repeat) =>
            line.lines(
              clock(seed, `${hop}:${line.kind}:${repeat}`, NOW - 2 + repeat),
              `d-${48_000 + pick(seed, `${hop}:${index}:${repeat}`, 4000)}`
            )
          )
        ),
      ]),
  }
}

function timeSpent(world: World, hop: 'web' | 'billing'): Seen {
  const title = `Where the time went in ${hop}`
  const now = hopAt(world, hop, NOW)
  const slowest = now.rows
    .filter((row) => hitWeight(world, row.request, NOW) > 0)
    .map((row) => {
      const { hit, clean } = world.trips[row.request]
      return { request: row.request, hit, ratio: (hit.ms[hop] ?? 0) / (clean.ms[hop] ?? 1) }
    })
    .filter((row) => row.hit.reached.includes(hop))
    .sort((a, b) => b.ratio - a.ratio)
    .at(0)
  const slow = slowest && slowest.ratio > 1.5 ? slowest : undefined
  const request = slow?.request ?? (hop === 'web' ? 'editor' : 'checkout')
  const seenTrip: Trip = slow?.hit ?? world.trips[request].clean
  const next = seenTrip.reached[seenTrip.reached.indexOf(hop) + 1]
  const total = seenTrip.ms[hop] ?? 0
  const waited =
    seenTrip.gaveUp?.from === hop ? seenTrip.gaveUp.afterMs : next ? (seenTrip.ms[next] ?? 0) : 0
  const own = total - waited
  const biggest = waited > own && next ? next : 'self'
  const arriving = now.traffic > hopAt(yesterday(world), hop, NOW).traffic * 0.05
  const finding: Finding = !arriving
    ? { key: 'time', value: 'none', says: 'no requests arriving to split' }
    : !slow
      ? { key: 'time', value: 'normal', says: 'nothing slow: the usual split' }
      : biggest === 'self'
        ? { key: 'time', value: 'self', says: `the time going to ${hop}'s own work` }
        : {
            key: 'time',
            value: `${biggest}${seenTrip.gaveUp?.from === hop ? ':gaveUp' : ''}`,
            says: `the time going to waiting on ${biggest}`,
          }
  return {
    title,
    findings: [finding],
    body: (seed) => {
      const ownMs = Math.round(vary(seed, `${hop}:own`, own))
      const waitMs = Math.round(vary(seed, `${hop}:wait`, waited, seenTrip.gaveUp ? 0 : 0.03))
      return arriving
        ? table(
            `One ${slow ? 'slow ' : ''}${PATHS[request]} request, as ${hop} saw it`,
            ['Part', 'Time'],
            [
              [
                slow && biggest === 'self' && world.effect?.reason
                  ? `${hop}'s own work (${world.effect.reason})`
                  : `${hop}'s own work`,
                `${ownMs} ms`,
              ],
              ...(next
                ? [
                    [
                      `waiting on ${next}${seenTrip.gaveUp?.from === hop ? ' (gave up)' : ''}`,
                      `${waitMs} ms`,
                    ],
                  ]
                : []),
              ['total', `${ownMs + (next ? waitMs : 0)} ms`],
            ]
          )
        : text([`No requests reached ${hop} in the last minute, so there is nothing to split.`])
    },
  }
}

function lbTargets(world: World): Seen {
  const copies = world.model.baseline.web.copies?.value ?? 0
  const down = world.fault?.hop === 'lb' && world.effect?.targets === 'allUnhealthy'
  return {
    title: 'Load balancer targets',
    findings: [
      {
        key: 'healthy',
        value: down ? '0' : 'all',
        says: down
          ? 'every copy marked unhealthy'
          : `all ${copies} copies healthy and passing the health check`,
      },
    ],
    body: () =>
      table(
        'Each copy of web, as the load balancer sees it',
        ['Target', 'Port', 'State', 'Reason'],
        Array.from({ length: copies }, (_, index) => [
          `web-${index + 1}`,
          '8080',
          down ? 'unhealthy' : 'healthy',
          down ? 'GET /health returned 404 (3 checks in a row)' : 'GET /healthz returned 200',
        ])
      ),
  }
}

function reports(world: World, s: PathScenario): Seen {
  const seen = s.reports.flatMap((report) =>
    [...report.broken, ...report.fine].map((request) => {
      const covered =
        world.trips[request].applies &&
        world.model.segments.some(
          (segment) => matches(report.from, segment) && hitShare(world, segment, NOW) > 0
        )
      return { report, request, words: covered ? world.trips[request].hit.words : 'ok' }
    })
  )
  return {
    title: 'What users report',
    findings: seen.map(({ report, request, words }) => ({
      key: `${report.who}:${request}`,
      value: words,
      says: `${report.who}, ${DOING[request].toLowerCase()}: ${WORDS[words]}`,
    })),
    body: () =>
      table(
        "Support tickets, in the users' words",
        ['From', 'Doing', 'What they saw'],
        seen.map(({ report, request, words }) => [report.who, DOING[request], WORDS[words]])
      ),
  }
}

function changes(s: PathScenario): Seen {
  return {
    title: 'What changed',
    findings: [],
    body: () =>
      s.background.changes.length
        ? table(
            'Deploys and configuration changes in the last few hours',
            ['When', 'What'],
            s.background.changes.map((change) => [
              change.minute < 0
                ? `${Math.round(-change.minute / 60)} hours ago`
                : `${NOW - change.minute} minutes ago`,
              change.what,
            ])
          )
        : text(['No deploys or configuration changes in the last few hours.']),
  }
}

function command(
  world: World,
  s: PathScenario,
  ref: Extract<ObservationRef, { type: 'command' }>
): Seen {
  const { model, fault, effect } = world
  const target: Target = model.targets.find((t) => t.id === ref.target) ?? model.targets[0]
  const vantage = vantageOf(model, s, ref.from)
  const hit = isHit(world, vantage.person, target.request, target.route, target.ownName)
  const taken = hit
    ? trip(model, target.request, target.route, fault?.hop, effect)
    : trip(model, target.request, target.route)
  const clean = trip(model, target.request, target.route)
  const wrong = hit && effect?.dns === 'wrong' ? (fault?.magnitude?.value ?? '') : undefined
  const addresses = wrong ? [wrong] : EDGE_ADDRESSES
  const from = `from ${vantage.label}`
  const cert = hit && taken.stopped === 'handshake' ? (effect?.cert ?? 'expired') : 'ok'

  if (ref.command === 'dig') {
    const answer = hit ? (effect?.dns ?? 'ok') : 'ok'
    const status =
      answer === 'nxdomain' ? 'NXDOMAIN' : answer === 'servfail' ? 'SERVFAIL' : 'NOERROR'
    return {
      title: `dig ${target.host}, ${from}`,
      findings: [
        {
          key: 'answer',
          value: answer,
          says:
            answer === 'ok'
              ? "the edge's two addresses"
              : answer === 'wrong'
                ? `${wrong}, which isn't one of the edge's addresses`
                : `${status} and no address`,
        },
      ],
      body: (seed) => {
        const ttl = 60 + pick(seed, `dig:${ref.from}:ttl`, 3400)
        const answers = status === 'NOERROR' ? addresses : []
        return text([
          `$ dig ${target.host}`,
          '',
          `; <<>> DiG 9.18.24 <<>> ${target.host}`,
          ';; global options: +cmd',
          ';; Got answer:',
          `;; ->>HEADER<<- opcode: QUERY, status: ${status}, id: ${1000 + pick(seed, `dig:${ref.from}:id`, 60_000)}`,
          `;; flags: qr rd ra; QUERY: 1, ANSWER: ${answers.length}, AUTHORITY: 0, ADDITIONAL: 1`,
          '',
          ';; QUESTION SECTION:',
          `;${target.host}.\t\tIN\tA`,
          ...(answers.length
            ? [
                '',
                ';; ANSWER SECTION:',
                ...answers.map((a) => `${target.host}.\t${ttl}\tIN\tA\t${a}`),
              ]
            : []),
          '',
          `;; Query time: ${5 + pick(seed, `dig:${ref.from}:ms`, 40)} msec`,
          `;; SERVER: ${RESOLVER_ADDRESSES[vantage.person.resolver]}#53(${RESOLVER_ADDRESSES[vantage.person.resolver]}) (UDP)`,
        ])
      },
    }
  }

  if (ref.command === 'openssl') {
    const state =
      hit && taken.stopped === 'lookup'
        ? 'noLookup'
        : hit && taken.stopped === 'connect'
          ? 'noConnect'
          : cert
    const line = `$ openssl s_client -connect ${target.host}:443 -servername ${target.host} </dev/null`
    const subject = state === 'nameMismatch' ? 'CN=edge-17.cdn.example' : `CN=${target.host}`
    return {
      title: `openssl s_client ${target.host}, ${from}`,
      findings: [
        {
          key: 'handshake',
          value: state,
          says: {
            ok: 'a certificate that verifies, with weeks left on it',
            expired: 'a certificate whose notAfter date has passed',
            nameMismatch: 'a certificate issued for a different name',
            chainIncomplete: 'a chain with its intermediate certificate missing',
            noLookup: 'no address to connect to',
            noConnect: 'the connection never opening',
          }[state],
        },
      ],
      body: () =>
        state === 'noLookup'
          ? text([
              line,
              '40E7B0D1DE7F0000:error:10080002:BIO routines:BIO_lookup_ex:system lib:crypto/bio/bio_addr.c:773:Name or service not known',
              'connect:errno=22',
            ])
          : state === 'noConnect'
            ? text([
                line,
                '40E7B0D1DE7F0000:error:8000006E:system library:BIO_connect:Connection timed out:crypto/bio/bio_sock2.c:183:calling connect()',
                'connect:errno=110',
              ])
            : text([
                line,
                `Connecting to ${EDGE_ADDRESSES[0]}`,
                ...(state === 'chainIncomplete'
                  ? [
                      `depth=0 ${subject}`,
                      'verify error:num=20:unable to get local issuer certificate',
                      'verify return:1',
                      `depth=0 ${subject}`,
                      'verify error:num=21:unable to verify the first certificate',
                      'verify return:1',
                    ]
                  : [
                      'depth=2 C=US, O=Example Trust, CN=Example Root CA',
                      'verify return:1',
                      'depth=1 C=US, O=Example Trust, CN=Example Issuing CA 1',
                      'verify return:1',
                      `depth=0 ${subject}`,
                      ...(state === 'expired'
                        ? [
                            'verify error:num=10:certificate has expired',
                            'notAfter=Nov 23 00:00:00 2026 GMT',
                          ]
                        : []),
                      'verify return:1',
                    ]),
                'CONNECTED(00000003)',
                '---',
                'Certificate chain',
                ` 0 s:${subject}`,
                '   i:C=US, O=Example Trust, CN=Example Issuing CA 1',
                `   v:NotBefore: Aug 25 00:00:00 2026 GMT; NotAfter: ${
                  state === 'expired' ? 'Nov 23 00:00:00 2026 GMT' : 'Feb 21 23:59:59 2027 GMT'
                }`,
                ...(state === 'chainIncomplete'
                  ? []
                  : [
                      ' 1 s:C=US, O=Example Trust, CN=Example Issuing CA 1',
                      '   i:C=US, O=Example Trust, CN=Example Root CA',
                    ]),
                '---',
                `subject=${subject}`,
                'issuer=C=US, O=Example Trust, CN=Example Issuing CA 1',
                '---',
                state === 'expired'
                  ? 'Verify return code: 10 (certificate has expired)'
                  : state === 'chainIncomplete'
                    ? 'Verify return code: 21 (unable to verify the first certificate)'
                    : 'Verify return code: 0 (ok)',
                '---',
                'DONE',
              ]),
    }
  }

  const direct = !target.route.includes('edge')
  const url = `${direct ? 'http' : 'https'}://${target.host}${target.path}`
  const first = taken.reached[0]
  const total = first ? (taken.ms[first] ?? 0) : 0
  const usual = first ? (clean.ms[first] ?? 0) : 0
  const result = taken.stopped
    ? taken.stopped === 'handshake'
      ? 'cert'
      : taken.stopped
    : taken.status >= 500
      ? `http${taken.status}`
      : 'ok'
  const cached = taken.server === 'edge' && target.request === 'page' && taken.status === 200
  const pricing = target.path === '/pricing'
  const speed = taken.gaveUp ? 'cutOff' : total > usual * 1.5 ? 'slow' : 'normal'
  const body =
    taken.status >= 500
      ? (ERROR_BODIES[taken.words] ?? 'unavailable right now')
      : pricing
        ? `<h1>Pricing</h1> <p>Team plan: ${taken.stale ? '$8' : '$10'} a month</p>`
        : target.path === '/healthz'
          ? 'ok'
          : target.ownName
            ? '<h1>All systems operational</h1>'
            : '<title>Inkwell</title>'
  return {
    title: `curl -v ${url}, ${from}`,
    findings: [
      {
        key: 'result',
        value: result,
        says: RESULT_SAYS[result] ?? (result === 'ok' ? 'a 200' : `a ${taken.status}`),
      },
      ...(taken.stopped
        ? []
        : [
            {
              key: 'server',
              value: taken.server ?? '',
              says: `server: inkwell-${taken.server}`,
            },
            {
              key: 'speed',
              value: speed,
              says:
                speed === 'cutOff'
                  ? `the response cut off at exactly ${(taken.gaveUp?.afterMs ?? 0) / 1000} s`
                  : speed === 'slow'
                    ? 'a slow time to first byte'
                    : 'the usual time to first byte',
            },
            {
              key: 'cache',
              value: cached ? (taken.stale ? 'old' : 'fresh') : 'none',
              says: cached
                ? taken.stale
                  ? `x-cache: HIT with age: ${OLD_PAGE_AGE}, a copy older than the deploy`
                  : 'x-cache: HIT with a small age, a copy made after the deploy'
                : 'no cache headers',
            },
          ]),
    ],
    body: (seed) => {
      const key = `curl:${ref.target}:${ref.from}`
      const lookup = direct ? 0 : vary(seed, `${key}:lookup`, model.baseline.dns.selfMs.value, 0.2)
      const connect = lookup + vary(seed, `${key}:connect`, model.baseline.client.selfMs.value, 0.2)
      const handshake = direct
        ? connect
        : connect + vary(seed, `${key}:tls`, model.baseline.tls.selfMs.value, 0.2)
      const firstByte = handshake + vary(seed, `${key}:first`, total, taken.gaveUp ? 0 : 0.03)
      const timing = (phases: readonly (readonly [string, number])[]) =>
        `time: ${phases.map(([name, ms]) => `${name} ${seconds(ms)}`).join('  ')}`
      const address = direct ? target.host.split(':')[0] : addresses[0]
      const port = direct ? '8080' : '443'
      const start = [
        `$ curl -v --connect-timeout 10 -w '@timing' ${url}`,
        ...(direct
          ? []
          : [`* Host ${target.host}:443 was resolved.`, `* IPv4: ${addresses.join(', ')}`]),
        `*   Trying ${address}:${port}...`,
      ]
      if (taken.stopped === 'lookup') {
        return text([
          `$ curl -v --connect-timeout 10 -w '@timing' ${url}`,
          `* Could not resolve host: ${target.host}`,
          '* closing connection #0',
          `curl: (6) Could not resolve host: ${target.host}`,
          timing([
            ['lookup', 0],
            ['connect', 0],
            ['handshake', 0],
            ['first byte', 0],
            ['total', lookup],
          ]),
        ])
      }
      if (taken.stopped === 'connect') {
        return text([
          ...start,
          '* Connection timed out after 10001 milliseconds',
          '* closing connection #0',
          'curl: (28) Connection timed out after 10001 milliseconds',
          timing([
            ['lookup', lookup],
            ['connect', 0],
            ['handshake', 0],
            ['first byte', 0],
            ['total', 10_001],
          ]),
        ])
      }
      const connected = [
        ...start,
        `* Connected to ${target.host.split(':')[0]} (${address}) port ${port}`,
      ]
      if (taken.stopped === 'handshake') {
        const problem =
          cert === 'nameMismatch'
            ? `SSL: no alternative certificate subject name matches target hostname '${target.host}'`
            : `SSL certificate problem: ${
                cert === 'chainIncomplete'
                  ? 'unable to get local issuer certificate'
                  : 'certificate has expired'
              }`
        return text([
          ...connected,
          '* TLSv1.3 (OUT), TLS handshake, Client hello (1):',
          '* TLSv1.3 (IN), TLS handshake, Server hello (2):',
          '* TLSv1.3 (IN), TLS handshake, Certificate (11):',
          `* ${problem}`,
          '* closing connection #0',
          `curl: (60) ${problem}`,
          'More details here: https://curl.se/docs/sslcerts.html',
          timing([
            ['lookup', lookup],
            ['connect', connect],
            ['handshake', 0],
            ['first byte', 0],
            ['total', connect + 9],
          ]),
        ])
      }
      const http = direct ? 'HTTP/1.1' : 'HTTP/2'
      return text([
        ...connected,
        ...(direct
          ? []
          : [
              '* SSL connection using TLSv1.3 / TLS_AES_256_GCM_SHA384',
              '* Server certificate:',
              `*  subject: CN=${target.host}`,
              '*  expire date: Feb 21 23:59:59 2027 GMT',
              '*  SSL certificate verify ok.',
            ]),
        `> GET ${target.path} ${http}`,
        `> Host: ${target.host}`,
        '> User-Agent: curl/8.5.0',
        '> Accept: */*',
        '>',
        `< ${http} ${taken.status}`,
        `< server: inkwell-${taken.server}`,
        ...(cached
          ? [
              '< cache-control: public, max-age=86400',
              `< age: ${taken.stale ? OLD_PAGE_AGE : FRESH_PAGE_AGE + pick(seed, `${key}:age`, 600)}`,
              '< x-cache: HIT',
            ]
          : []),
        '<',
        body,
        timing([
          ['lookup', lookup],
          ['connect', connect],
          ['handshake', direct ? 0 : handshake],
          ['first byte', firstByte],
          ['total', firstByte + 2],
        ]),
      ])
    },
  }
}

export function vantageOf(
  model: PathModel,
  s: PathScenario,
  vantage: Vantage
): { readonly label: string; readonly person: Person } {
  return vantage === 'affected' ? (s.affected ?? model.vantages.office) : model.vantages[vantage]
}

function see(world: World, s: PathScenario, ref: ObservationRef): Seen {
  switch (ref.type) {
    case 'reports':
      return reports(world, s)
    case 'changes':
      return changes(s)
    case 'dashboard':
      return ref.split === 'region'
        ? byRegion(world)
        : ref.split === 'status'
          ? byStatus(world)
          : dashboard(world, ref.hop)
    case 'logs':
      return logs(world, ref.hop)
    case 'timeSpent':
      return timeSpent(world, ref.hop)
    case 'lbTargets':
      return lbTargets(world)
    case 'command':
      return command(world, s, ref)
    default:
      return ref satisfies never
  }
}

/** What the observation would discretely say in `world`: seed-free, so candidates compare on it. */
export function findingsIn(world: World, s: PathScenario, ref: ObservationRef): readonly Finding[] {
  return see(world, s, ref).findings
}

export function titleOf(model: PathModel, s: PathScenario, ref: ObservationRef): string {
  return see(makeWorld(model, undefined, s.background), s, ref).title
}

export function observe(
  model: PathModel,
  s: PathScenario,
  seed: number,
  ref: ObservationRef
): Observation {
  const seen = see(makeWorld(model, s.fault, s.background), s, ref)
  return { ref, title: seen.title, findings: seen.findings, body: seen.body(seed) }
}

export function findingsOf(observation: Observation): readonly Finding[] {
  return observation.findings
}
