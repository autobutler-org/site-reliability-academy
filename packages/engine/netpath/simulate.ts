import { NOW } from './model'
import {
  REQUEST_KINDS,
  type Background,
  type DashboardHop,
  type Fault,
  type HopId,
  type PathModel,
  type Person,
  type RequestKind,
  type Who,
} from './types'

export type Words =
  | 'ok'
  | 'timedOut'
  | 'notFound'
  | 'notPrivateDate'
  | 'notPrivateName'
  | 'notPrivateAuthority'
  | 'cdnError'
  | 'plain503'
  | 'badGateway'
  | 'gatewayTimeout'
  | 'appError'
  | 'unavailableFast'
  | 'slow'
  | 'slowSomeFail'
  | 'slowThenError'
  | 'oldPage'

export const WORDS: Readonly<Record<Words, string>> = {
  ok: 'works normally',
  timedOut: '"This site can\'t be reached": it took too long to respond',
  notFound: '"This site can\'t be reached": the server IP address could not be found',
  notPrivateDate: '"Your connection is not private" (NET::ERR_CERT_DATE_INVALID)',
  notPrivateName: '"Your connection is not private" (NET::ERR_CERT_COMMON_NAME_INVALID)',
  notPrivateAuthority: '"Your connection is not private" (NET::ERR_CERT_AUTHORITY_INVALID)',
  cdnError: 'the CDN\'s own error page: "503, served by inkwell-edge"',
  plain503: 'a plain white page: "503 no healthy upstream"',
  badGateway: 'a plain "502 Bad Gateway" on about one try in three',
  gatewayTimeout: 'a plain "504 Gateway Timeout" after a long wait',
  appError: 'Inkwell\'s own page: "Something went wrong", with a reference',
  unavailableFast: 'Inkwell\'s own message, straight away: "unavailable right now"',
  slow: 'slow, but it finishes',
  slowSomeFail: 'it spins for seconds, and some tries fail',
  slowThenError: 'it hangs, then fails',
  oldPage: 'an old version of the page',
}

export type StopPhase = 'lookup' | 'connect' | 'handshake'

export interface Effect {
  readonly stop?: { readonly phase: StopPhase; readonly words: Words }
  readonly respond?: number
  readonly refuse?: { readonly waitMs: number }
  readonly addedMs: number
  readonly timeout?: number
  readonly stale: boolean
  readonly share: 'all' | 'ttl' | number
  readonly cpu?: number
  readonly copiesReady?: number
  readonly poolInUse?: number
  readonly dns?: 'wrong' | 'nxdomain' | 'servfail'
  readonly cert?: 'expired' | 'nameMismatch' | 'chainIncomplete'
  readonly targets?: 'allUnhealthy' | 'oneBad'
  readonly reason: string
}

export interface Trip {
  readonly words: Words
  readonly stopped?: StopPhase
  readonly reached: readonly HopId[]
  readonly status: number
  readonly server?: HopId
  readonly errorHops: readonly HopId[]
  readonly errorShare: number
  readonly ms: Readonly<Partial<Record<HopId, number>>>
  readonly gaveUp?: { readonly from: HopId; readonly on: HopId; readonly afterMs: number }
  readonly refusedBy?: HopId
  readonly stale: boolean
}

export interface World {
  readonly model: PathModel
  readonly fault?: Fault
  readonly effect?: Effect
  readonly background: Background
  readonly trips: Readonly<
    Record<RequestKind, { readonly clean: Trip; readonly hit: Trip; readonly applies: boolean }>
  >
}

const QUIET: Effect = { addedMs: 0, stale: false, share: 'all', reason: '' }
const POOL_WAIT_MS = 3000
const TAIL_SHARE = 0.06
const TAIL_FROM = 0.9
const BEFORE_SERVICES: readonly HopId[] = ['client', 'dns', 'tls']

export function effectOf(fault: Fault): Effect {
  const addedMs = fault.magnitude?.addedMs ?? 0
  switch (fault.kind) {
    case 'networkBlock':
    case 'regionDown':
      return { ...QUIET, stop: { phase: 'connect', words: 'timedOut' } }
    case 'clockWrong':
      return { ...QUIET, stop: { phase: 'handshake', words: 'notPrivateDate' } }
    case 'oldTrustStore':
      return { ...QUIET, stop: { phase: 'handshake', words: 'notPrivateAuthority' } }
    case 'wrongAddress':
      return {
        ...QUIET,
        stop: { phase: 'connect', words: 'timedOut' },
        share: 'ttl',
        dns: 'wrong',
      }
    case 'recordMissing':
      return {
        ...QUIET,
        stop: { phase: 'lookup', words: 'notFound' },
        share: 'ttl',
        dns: 'nxdomain',
      }
    case 'someResolversFail':
      return { ...QUIET, stop: { phase: 'lookup', words: 'notFound' }, dns: 'servfail' }
    case 'certExpired':
      return {
        ...QUIET,
        stop: { phase: 'handshake', words: 'notPrivateDate' },
        cert: 'expired',
      }
    case 'nameMismatch':
      return {
        ...QUIET,
        stop: { phase: 'handshake', words: 'notPrivateName' },
        cert: 'nameMismatch',
      }
    case 'chainIncomplete':
      return {
        ...QUIET,
        stop: { phase: 'handshake', words: 'notPrivateAuthority' },
        cert: 'chainIncomplete',
      }
    case 'edgeErrors':
      return { ...QUIET, respond: 503, reason: 'origin configuration could not be loaded' }
    case 'staleCache':
      return { ...QUIET, stale: true }
    case 'healthCheckWrong':
      return { ...QUIET, respond: 503, targets: 'allUnhealthy', reason: 'no healthy upstream' }
    case 'timeoutTooShort':
      return { ...QUIET, timeout: fault.scope.kind === 'slowerThan' ? fault.scope.ms : 0 }
    case 'badTargetInRotation':
      return {
        ...QUIET,
        respond: 502,
        share: fault.magnitude?.share ?? 1,
        targets: 'oneBad',
        reason: 'upstream web-2 reset the connection',
      }
    case 'appErrors':
      return {
        ...QUIET,
        respond: 500,
        reason: "TypeError: Cannot read properties of undefined (reading 'seats')",
      }
    case 'overloaded':
      return { ...QUIET, addedMs, cpu: 99, reason: 'request queue is full' }
    case 'slow':
      return {
        ...QUIET,
        addedMs,
        cpu: 97,
        reason: fault.hop === 'billing' ? 'coupon rules' : 'index merge',
      }
    case 'refusing':
      return {
        ...QUIET,
        refuse: { waitMs: 0 },
        copiesReady: 0,
        reason: 'out of memory, restarting',
      }
    case 'slowQueries':
      return {
        ...QUIET,
        addedMs,
        poolInUse: fault.scope.kind === 'everyone' ? 100 : 55,
        reason: 'lock on relation',
      }
    case 'connectionsFull':
      return {
        ...QUIET,
        refuse: { waitMs: POOL_WAIT_MS },
        poolInUse: 100,
        reason: 'remaining connection slots are reserved',
      }
    default:
      return fault.kind satisfies never
  }
}

function timeoutOf(model: PathModel, effect: Effect | undefined, from: HopId, to: HopId): number {
  if (effect?.timeout && from === 'lb' && to === 'web') return effect.timeout
  return (
    model.links.find((link) => link.from === from && link.to === to)?.timeoutMs?.value ?? Infinity
  )
}

const statusOf = (hop: HopId) => (hop === 'lb' || hop === 'edge' ? 504 : 503)

/** One request down a route, with the fault's effect applied at `faultHop` if there is one. */
export function trip(
  model: PathModel,
  request: RequestKind,
  route: readonly HopId[],
  faultHop?: HopId,
  effect?: Effect
): Trip {
  if (effect?.stop) {
    return {
      words: effect.stop.words,
      stopped: effect.stop.phase,
      reached: [],
      status: 0,
      errorHops: [],
      errorShare: 1,
      ms: {},
      stale: false,
    }
  }
  const services = route.filter((hop) => !BEFORE_SERVICES.includes(hop))
  const at = effect && faultHop ? services.indexOf(faultHop) : -1
  const refused = at > 0 && effect?.refuse ? effect.refuse : undefined
  const answered = at >= 0 && effect?.respond !== undefined
  const reached = refused ? services.slice(0, at) : answered ? services.slice(0, at + 1) : services

  const walked = reached.reduceRight<{
    readonly ms: Readonly<Partial<Record<HopId, number>>>
    readonly below?: HopId
    readonly gaveUp?: Trip['gaveUp']
    readonly tail?: HopId
  }>(
    (acc, hop) => {
      const own =
        model.baseline[hop].selfMs.value +
        (hop === 'web' ? (model.work[request]?.value ?? 0) : 0) +
        (hop === faultHop ? (effect?.addedMs ?? 0) : 0)
      if (!acc.below) {
        return { ...acc, below: hop, ms: { [hop]: own + (refused?.waitMs ?? 0) } }
      }
      const wait = acc.ms[acc.below] ?? 0
      const limit = timeoutOf(model, effect, hop, acc.below)
      const gaveUp = wait > limit
      return {
        below: hop,
        ms: { ...acc.ms, [hop]: own + Math.min(wait, limit) },
        gaveUp: gaveUp ? { from: hop, on: acc.below, afterMs: limit } : acc.gaveUp,
        tail: !gaveUp && wait > limit * TAIL_FROM ? hop : acc.tail,
      }
    },
    { ms: {} }
  )

  const slowed = Boolean(effect?.addedMs) && faultHop !== undefined && reached.includes(faultHop)
  const generator = walked.gaveUp?.from ?? (refused || answered ? reached.at(-1) : walked.tail)
  const failing = walked.gaveUp || refused || answered
  const status = walked.gaveUp
    ? statusOf(walked.gaveUp.from)
    : refused
      ? 503
      : answered
        ? (effect?.respond ?? 200)
        : 200
  const words: Words = walked.gaveUp
    ? statusOf(walked.gaveUp.from) === 504
      ? 'gatewayTimeout'
      : 'slowThenError'
    : refused
      ? refused.waitMs
        ? 'slowThenError'
        : 'unavailableFast'
      : answered
        ? generator === 'edge'
          ? 'cdnError'
          : generator === 'web'
            ? 'appError'
            : status === 502
              ? 'badGateway'
              : 'plain503'
        : walked.tail
          ? 'slowSomeFail'
          : slowed
            ? 'slow'
            : effect?.stale
              ? 'oldPage'
              : 'ok'

  return {
    words,
    reached,
    status,
    server: generator ?? reached.at(-1),
    errorHops: generator ? reached.slice(0, reached.indexOf(generator) + 1) : [],
    errorShare: failing ? 1 : walked.tail ? TAIL_SHARE : 0,
    ms: walked.ms,
    gaveUp: walked.gaveUp,
    refusedBy: refused ? faultHop : undefined,
    stale: Boolean(effect?.stale),
  }
}

function scopeRequests(fault: Fault): readonly RequestKind[] | undefined {
  if (fault.kind === 'staleCache') return ['page']
  return fault.scope.kind === 'requests' || fault.scope.kind === 'segment'
    ? fault.scope.requests
    : undefined
}

/** Whether a request on this route can be touched by the fault at all, whoever sends it. */
export function applies(
  fault: Fault,
  request: RequestKind,
  route: readonly HopId[],
  ownName = false
): boolean {
  if (!route.includes(fault.hop)) return false
  if (fault.kind === 'staleCache' && ownName) return false
  return scopeRequests(fault)?.includes(request) ?? true
}

export function makeWorld(
  model: PathModel,
  fault: Fault | undefined,
  background: Background
): World {
  const effect = fault ? effectOf(fault) : undefined
  const pair = (request: RequestKind) => {
    const route = model.routes[request]
    const clean = trip(model, request, route)
    const hit = fault && applies(fault, request, route)
    return {
      clean,
      hit: hit ? trip(model, request, route, fault.hop, effect) : clean,
      applies: Boolean(hit),
    }
  }
  return {
    model,
    fault,
    effect,
    background,
    trips: {
      page: pair('page'),
      editor: pair('editor'),
      save: pair('save'),
      export: pair('export'),
      checkout: pair('checkout'),
      search: pair('search'),
    },
  }
}

export function yesterday(world: World): World {
  return makeWorld(world.model, undefined, {
    changes: [],
    effects: world.background.effects.filter((effect) => effect.sameYesterday),
  })
}

export function matches(where: Who, person: Person): boolean {
  return (
    (where.regions?.includes(person.region) ?? true) &&
    (where.resolvers?.includes(person.resolver) ?? true) &&
    (where.devices?.includes(person.device) ?? true) &&
    (where.networks?.includes(person.network) ?? true) &&
    (where.plans?.includes(person.plan) ?? true)
  )
}

/** The share of one person's requests the fault touches at `minute`, before routes are considered. */
export function hitShare(world: World, person: Person, minute: number): number {
  const { fault, effect, model } = world
  if (!fault || !effect || minute < fault.startMinute) return 0
  const scope = fault.scope
  if (scope.kind === 'oneUser') return 0
  if (scope.kind === 'segment' && !matches(scope.where, person)) return 0
  if (effect.share === 'all') return 1
  if (effect.share !== 'ttl') return effect.share
  const ttlMinutes = model.dns.ttlSeconds.value / 60
  const refresh = model.dns.refreshAfter[person.resolver][person.region].value * ttlMinutes
  return minute >= fault.startMinute + refresh ? 1 : 0
}

/** The share of a request kind's traffic the fault touches at `minute`, among `where`. */
export function hitWeight(
  world: World,
  request: RequestKind,
  minute: number,
  where: Who = {}
): number {
  if (!world.trips[request].applies) return 0
  const segments = world.model.segments.filter((segment) => matches(where, segment))
  const total = segments.reduce((sum, segment) => sum + segment.share.value, 0)
  const hit = segments.reduce(
    (sum, segment) => sum + segment.share.value * hitShare(world, segment, minute),
    0
  )
  return total ? hit / total : 0
}

export interface RequestRow {
  readonly request: RequestKind
  readonly traffic: number
  readonly errors: number
  readonly ms: number
}

export interface HopNumbers {
  readonly traffic: number
  readonly errors: number
  readonly p95: number
  readonly cpu: number
  readonly rows: readonly RequestRow[]
}

const P95_MOVES_AT = 0.05

function backgroundAt(
  world: World,
  hop: DashboardHop,
  signal: 'saturation' | 'latency' | 'traffic',
  minute: number
): number {
  return world.background.effects
    .filter((e) => e.hop === hop && e.signal === signal && minute >= e.fromMinute)
    .reduce((sum, e) => sum + e.change, 0)
}

/** What one hop's dashboard would read at `minute`, without noise. */
export function hopAt(
  world: World,
  hop: DashboardHop,
  minute: number,
  where: Who = {}
): HopNumbers {
  const { model } = world
  const perMinute =
    (model.baseline.edge.trafficPerMin?.value ?? 0) *
    (1 + backgroundAt(world, hop, 'traffic', minute))
  const slower = 1 + backgroundAt(world, hop, 'latency', minute)
  const rows = REQUEST_KINDS.filter((request) => model.routes[request].includes(hop)).map(
    (request) => {
      const { clean, hit } = world.trips[request]
      const weight = hitWeight(world, request, minute, where)
      const arriving = 1 - weight + (hit.reached.includes(hop) ? weight : 0)
      const failing = hit.errorHops.includes(hop) ? weight * hit.errorShare : 0
      const hitMs = hit.ms[hop]
      return {
        request,
        traffic: perMinute * model.mix[request].value * arriving,
        errors: arriving ? failing / arriving + model.errorRate.value : 0,
        ms: (weight > P95_MOVES_AT && hitMs !== undefined ? hitMs : (clean.ms[hop] ?? 0)) * slower,
      }
    }
  )
  const traffic = rows.reduce((sum, row) => sum + row.traffic, 0)
  const sorted = [...rows].sort((a, b) => a.ms - b.ms)
  const p95 = sorted.reduce<{ readonly seen: number; readonly ms: number | undefined }>(
    (acc, row) => ({
      seen: acc.seen + row.traffic,
      ms: acc.ms ?? (acc.seen + row.traffic >= traffic * 0.95 ? row.ms : undefined),
    }),
    { seen: 0, ms: undefined }
  ).ms
  const faulted =
    world.fault?.hop === hop && minute >= world.fault.startMinute ? world.effect?.cpu : undefined
  return {
    traffic,
    errors: traffic ? rows.reduce((sum, row) => sum + row.errors * row.traffic, 0) / traffic : 0,
    p95: p95 ?? 0,
    cpu: Math.min(
      100,
      (faulted ?? model.baseline[hop].cpu?.value ?? 0) +
        backgroundAt(world, hop, 'saturation', minute)
    ),
    rows,
  }
}

/** Whether a request sent by `person` right now takes the faulted trip. */
export function isHit(
  world: World,
  person: Person,
  request: RequestKind,
  route: readonly HopId[],
  ownName: boolean
): boolean {
  return (
    world.fault !== undefined &&
    applies(world.fault, request, route, ownName) &&
    hitShare(world, person, NOW) > 0
  )
}
