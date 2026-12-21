import {
  REQUEST_KINDS,
  type DashboardHop,
  type Device,
  type Fault,
  type FaultKind,
  type HopId,
  type ObservationRef,
  type PathModel,
  type Plan,
  type Region,
  type RequestKind,
  type Resolver,
  type Scope,
  type Segment,
  type Sourced,
  type Vantage,
  type Who,
} from './types'

const assumed = (value: number, assumption: string): Sourced => ({ value, assumption })

const REGIONS: Readonly<Record<Region, number>> = { na: 0.5, eu: 0.3, ap: 0.2 }
const RESOLVERS: Readonly<Record<Resolver, number>> = { ispA: 0.4, ispB: 0.35, public: 0.25 }
const DEVICES: Readonly<Record<Exclude<Device, 'tool'>, number>> = { current: 0.97, old: 0.03 }
const PLANS: Readonly<Record<Plan, number>> = { solo: 0.8, team: 0.2 }
const MAPLEWOOD_SHARE = 0.004

const REGION_IDS: readonly Region[] = ['na', 'eu', 'ap']
const RESOLVER_IDS: readonly Resolver[] = ['ispA', 'ispB', 'public']
const DEVICE_IDS = ['current', 'old'] as const
const PLAN_IDS: readonly Plan[] = ['solo', 'team']

const HOME_SEGMENTS: readonly Segment[] = REGION_IDS.flatMap((region) =>
  RESOLVER_IDS.flatMap((resolver) =>
    DEVICE_IDS.flatMap((device) =>
      PLAN_IDS.map((plan) => ({
        id: `${region}-${resolver}-${device}-${plan}`,
        region,
        resolver,
        device,
        network: 'home' as const,
        plan,
        share: assumed(
          (1 - MAPLEWOOD_SHARE) *
            REGIONS[region] *
            RESOLVERS[resolver] *
            DEVICES[device] *
            PLANS[plan],
          `Inkwell's assumed users: ${REGIONS[region] * 100}% in ${region}, ${RESOLVERS[resolver] * 100}% on ${resolver}, ${DEVICES[device] * 100}% on ${device} devices, ${PLANS[plan] * 100}% on the ${plan} plan`
        ),
      }))
    )
  )
)

const MAPLEWOOD: Segment = {
  id: 'maplewood',
  region: 'na',
  resolver: 'ispA',
  device: 'current',
  network: 'maplewood',
  plan: 'team',
  share: assumed(MAPLEWOOD_SHARE, 'One school district, about 0.4% of users, on its own network'),
}

const DYNAMIC: readonly HopId[] = ['client', 'dns', 'tls', 'edge', 'lb', 'web']

const probe = (region: Region) => ({
  label: `a probe in ${region}`,
  person: {
    region,
    resolver: 'public' as const,
    device: 'tool' as const,
    network: 'home' as const,
    plan: 'solo' as const,
  },
})

const PUBLIC_VANTAGES: readonly Vantage[] = [
  'office',
  'probe-na',
  'probe-eu',
  'probe-ap',
  'affected',
]

export const INKWELL_PATH: PathModel = {
  hops: [
    {
      id: 'client',
      label: 'the client',
      plain: "The user's browser, device, clock, trusted certificates and local network",
      sharedBy: 'One user, or one network or device',
      faults: ['networkBlock', 'clockWrong', 'oldTrustStore'],
    },
    {
      id: 'dns',
      label: 'DNS',
      plain: 'Turns inkwell.example into an address; resolvers cache the answer for the TTL',
      sharedBy: 'Everyone, cached per resolver',
      faults: ['wrongAddress', 'recordMissing', 'someResolversFail'],
    },
    {
      id: 'tls',
      label: 'TLS',
      plain: 'The handshake: the edge shows a certificate, the browser checks it',
      sharedBy: 'Everyone',
      faults: ['certExpired', 'nameMismatch', 'chainIncomplete'],
    },
    {
      id: 'edge',
      label: 'the edge',
      plain: 'The CDN: accepts connections in three regions, caches pages, forwards the rest',
      sharedBy: 'Everyone in a region',
      faults: ['edgeErrors', 'staleCache', 'regionDown'],
    },
    {
      id: 'lb',
      label: 'the load balancer',
      plain: "Spreads requests over web's copies; stops sending to copies that fail",
      sharedBy: "Every request that isn't cached",
      faults: ['healthCheckWrong', 'timeoutTooShort', 'badTargetInRotation'],
    },
    {
      id: 'web',
      label: 'web',
      plain: 'The website and editor',
      sharedBy: "Every request that isn't cached",
      faults: ['appErrors', 'overloaded'],
    },
    {
      id: 'search',
      label: 'search',
      plain: 'Finds documents; keeps its own index',
      sharedBy: 'Search only',
      faults: ['slow', 'refusing'],
    },
    {
      id: 'billing',
      label: 'billing',
      plain: 'Checkout and subscriptions',
      sharedBy: 'Checkout only',
      faults: ['slow', 'refusing'],
    },
    {
      id: 'database',
      label: 'the database',
      plain: 'Accounts, documents, orders',
      sharedBy: 'Editor, save, export, checkout',
      faults: ['slowQueries', 'connectionsFull'],
    },
  ],
  links: [
    { from: 'client', to: 'dns', protocol: 'DNS, UDP 53' },
    { from: 'client', to: 'edge', protocol: 'TCP 443, then the TLS handshake' },
    {
      from: 'edge',
      to: 'lb',
      protocol: 'HTTPS 443',
      timeoutMs: assumed(60_000, 'The edge waits 60 s for the load balancer'),
    },
    {
      from: 'lb',
      to: 'web',
      protocol: 'HTTP 8080',
      timeoutMs: assumed(120_000, 'The load balancer waits 120 s for web'),
    },
    {
      from: 'web',
      to: 'search',
      protocol: 'HTTP',
      timeoutMs: assumed(1000, 'web waits 1 s for search'),
    },
    {
      from: 'web',
      to: 'billing',
      protocol: 'HTTP',
      timeoutMs: assumed(5000, 'web waits 5 s for billing'),
    },
    { from: 'web', to: 'database', protocol: 'TCP 5432' },
    { from: 'billing', to: 'database', protocol: 'TCP 5432' },
  ],
  routes: {
    page: ['client', 'dns', 'tls', 'edge'],
    editor: [...DYNAMIC, 'database'],
    save: [...DYNAMIC, 'database'],
    export: [...DYNAMIC, 'database'],
    checkout: [...DYNAMIC, 'billing', 'database'],
    search: [...DYNAMIC, 'search'],
  },
  mix: {
    page: assumed(0.4, 'Assumed: 40% of requests are cached pages'),
    editor: assumed(0.25, 'Assumed: 25% of requests open the editor'),
    save: assumed(0.2, 'Assumed: 20% of requests are saves'),
    export: assumed(0.02, 'Assumed: 2% of requests are exports'),
    checkout: assumed(0.04, 'Assumed: 4% of requests are checkouts'),
    search: assumed(0.09, 'Assumed: 9% of requests are searches'),
  },
  work: { export: assumed(24_750, 'Assumed: a big export takes about 25 s of web work') },
  segments: [...HOME_SEGMENTS, MAPLEWOOD],
  baseline: {
    client: { selfMs: assumed(14, 'Assumed: 14 ms to open a TCP connection to the edge') },
    dns: { selfMs: assumed(21, 'Assumed: 21 ms for a lookup') },
    tls: { selfMs: assumed(31, 'Assumed: 31 ms for the handshake') },
    edge: {
      selfMs: assumed(5, 'Assumed: the edge adds 5 ms'),
      trafficPerMin: assumed(6000, 'Assumed: 6,000 requests a minute at this hour'),
      cpu: assumed(30, 'Assumed: the edge runs at 30% CPU'),
    },
    lb: {
      selfMs: assumed(2, 'Assumed: the load balancer adds 2 ms'),
      cpu: assumed(20, 'Assumed: the load balancer runs at 20% CPU'),
    },
    web: {
      selfMs: assumed(30, 'Assumed: web spends 30 ms on a request'),
      cpu: assumed(45, 'Assumed: web runs at 45% CPU'),
      copies: assumed(3, 'Inkwell runs three copies of web'),
    },
    search: {
      selfMs: assumed(60, 'Assumed: a search takes 60 ms'),
      cpu: assumed(40, 'Assumed: search runs at 40% CPU'),
      copies: assumed(2, 'Assumed: two copies of search'),
    },
    billing: {
      selfMs: assumed(250, 'Assumed: a charge takes 250 ms of billing work'),
      cpu: assumed(35, 'Assumed: billing runs at 35% CPU'),
      copies: assumed(2, 'Assumed: two copies of billing'),
    },
    database: {
      selfMs: assumed(10, 'Assumed: a query takes 10 ms'),
      cpu: assumed(30, 'Assumed: the database runs at 30% CPU'),
    },
  },
  errorRate: assumed(0.001, 'Assumed: 0.1% of requests fail on a normal day'),
  dns: {
    ttlSeconds: assumed(3600, "Assumed: inkwell.example's A record has a TTL of one hour"),
    refreshAfter: {
      public: {
        na: assumed(0.05, 'Assumed: when this resolver next refreshes, as a share of the TTL'),
        eu: assumed(0.15, 'Assumed: when this resolver next refreshes, as a share of the TTL'),
        ap: assumed(0.25, 'Assumed: when this resolver next refreshes, as a share of the TTL'),
      },
      ispA: {
        na: assumed(0.4, 'Assumed: when this resolver next refreshes, as a share of the TTL'),
        eu: assumed(0.5, 'Assumed: when this resolver next refreshes, as a share of the TTL'),
        ap: assumed(0.6, 'Assumed: when this resolver next refreshes, as a share of the TTL'),
      },
      ispB: {
        na: assumed(0.97, 'Assumed: when this resolver next refreshes, as a share of the TTL'),
        eu: assumed(0.75, 'Assumed: when this resolver next refreshes, as a share of the TTL'),
        ap: assumed(0.85, 'Assumed: when this resolver next refreshes, as a share of the TTL'),
      },
    },
  },
  pool: {
    size: assumed(100, 'The database accepts 100 connections'),
    inUse: assumed(20, 'Assumed: 20 connections in use at this hour'),
  },
  kinds: {
    networkBlock: "The user's network blocks the connection",
    clockWrong: "The device's clock is wrong",
    oldTrustStore: "Old devices don't trust the certificate's issuer",
    wrongAddress: 'The record points at the wrong address',
    recordMissing: 'The record is gone',
    someResolversFail: 'Some resolvers fail to answer',
    certExpired: 'The certificate has expired',
    nameMismatch: 'The certificate is for a different name',
    chainIncomplete: 'The certificate chain is missing a link',
    edgeErrors: 'The edge itself is returning errors',
    staleCache: 'The edge is serving an old copy from its cache',
    regionDown: 'One region stopped accepting connections',
    healthCheckWrong: 'The health check is wrong, so no copy counts as healthy',
    timeoutTooShort: 'Its timeout is shorter than the work behind it',
    badTargetInRotation: 'One bad target is still in rotation',
    appErrors: 'A bug in the app is returning errors',
    overloaded: 'It has more work than it can do',
    slow: 'It is slow at its own work',
    refusing: 'It is refusing connections',
    slowQueries: 'Its queries are slow',
    connectionsFull: 'It has run out of connections',
  },
  scopes: {
    networkBlock: ['segment'],
    clockWrong: ['oneUser'],
    oldTrustStore: ['segment'],
    wrongAddress: ['everyone'],
    recordMissing: ['everyone'],
    someResolversFail: ['segment'],
    certExpired: ['everyone'],
    nameMismatch: ['everyone'],
    chainIncomplete: ['segment'],
    edgeErrors: ['everyone', 'segment'],
    staleCache: ['segment'],
    regionDown: ['segment'],
    healthCheckWrong: ['everyone'],
    timeoutTooShort: ['slowerThan'],
    badTargetInRotation: ['everyone'],
    appErrors: ['requests', 'segment'],
    overloaded: ['everyone'],
    slow: ['everyone'],
    refusing: ['everyone'],
    slowQueries: ['everyone', 'requests'],
    connectionsFull: ['everyone'],
  },
  vantages: {
    office: {
      label: "Kai's laptop at the office",
      person: { region: 'na', resolver: 'ispB', device: 'tool', network: 'home', plan: 'solo' },
    },
    'probe-na': probe('na'),
    'probe-eu': probe('eu'),
    'probe-ap': probe('ap'),
    inside: {
      label: "a shell inside Inkwell's network",
      person: { region: 'na', resolver: 'public', device: 'tool', network: 'home', plan: 'solo' },
    },
  },
  targets: [
    {
      id: 'inkwell.example',
      commands: ['dig', 'openssl'],
      from: PUBLIC_VANTAGES,
      host: 'inkwell.example',
      path: '/',
      request: 'editor',
      route: DYNAMIC,
      ownName: false,
    },
    {
      id: 'status.inkwell.example',
      commands: ['openssl', 'curl'],
      from: PUBLIC_VANTAGES,
      host: 'status.inkwell.example',
      path: '/',
      request: 'page',
      route: ['client', 'edge'],
      ownName: true,
    },
    {
      id: 'inkwell.example/editor',
      commands: ['curl'],
      from: PUBLIC_VANTAGES,
      host: 'inkwell.example',
      path: '/editor',
      request: 'editor',
      route: [...DYNAMIC, 'database'],
      ownName: false,
    },
    {
      id: 'inkwell.example/pricing',
      commands: ['curl'],
      from: PUBLIC_VANTAGES,
      host: 'inkwell.example',
      path: '/pricing',
      request: 'page',
      route: ['client', 'dns', 'tls', 'edge'],
      ownName: false,
    },
    {
      id: 'web-1/healthz',
      commands: ['curl'],
      from: ['inside'],
      host: '10.0.1.11:8080',
      path: '/healthz',
      request: 'page',
      route: ['web'],
      ownName: true,
    },
    {
      id: 'web-1/pricing',
      commands: ['curl'],
      from: ['inside'],
      host: '10.0.1.11:8080',
      path: '/pricing',
      request: 'page',
      route: ['web'],
      ownName: true,
    },
  ],
}

export const DASHBOARD_HOPS: readonly DashboardHop[] = [
  'edge',
  'lb',
  'web',
  'search',
  'billing',
  'database',
]

export const WINDOW_MINUTES = 60
export const NOW = WINDOW_MINUTES - 1

const SLOW_GRID: readonly number[] = [600, 3800, 4600, 20_000]
const TIMEOUT_GRID: readonly number[] = [400, 15_000]
const REGION_SETS: readonly (readonly Region[])[] = [
  ['na'],
  ['eu'],
  ['ap'],
  ['na', 'eu'],
  ['na', 'ap'],
  ['eu', 'ap'],
]

const SEGMENT_SCOPES: Readonly<Partial<Record<FaultKind, readonly Who[]>>> = {
  networkBlock: [{ networks: ['maplewood'] }],
  oldTrustStore: [{ devices: ['old'] }],
  someResolversFail: RESOLVER_IDS.map((resolver) => ({ resolvers: [resolver] })),
  chainIncomplete: [{ devices: ['old', 'tool'] }],
  edgeErrors: REGION_IDS.map((region) => ({ regions: [region] })),
  staleCache: REGION_SETS.map((regions) => ({ regions })),
  regionDown: REGION_IDS.map((region) => ({ regions: [region] })),
  appErrors: [{ plans: ['team'] }],
}

const REQUEST_SCOPES: Readonly<Partial<Record<FaultKind, readonly (readonly RequestKind[])[]>>> = {
  appErrors: REQUEST_KINDS.filter((request) => request !== 'page').map((request) => [request]),
  slowQueries: [['checkout'], ['editor', 'save', 'export']],
}

const MAGNITUDES: Readonly<Partial<Record<FaultKind, readonly Fault['magnitude'][]>>> = {
  wrongAddress: [{ value: '203.0.113.101' }],
  badTargetInRotation: [{ share: 1 / 3 }],
  overloaded: SLOW_GRID.map((addedMs) => ({ addedMs })),
  slow: SLOW_GRID.map((addedMs) => ({ addedMs })),
  slowQueries: SLOW_GRID.map((addedMs) => ({ addedMs })),
}

function scopesFor(model: PathModel, kind: FaultKind): readonly Scope[] {
  return model.scopes[kind].flatMap((scope): readonly Scope[] => {
    switch (scope) {
      case 'everyone':
        return [{ kind: 'everyone' }]
      case 'oneUser':
        return [{ kind: 'oneUser' }]
      case 'slowerThan':
        return TIMEOUT_GRID.map((ms) => ({ kind: 'slowerThan', ms }))
      case 'requests':
        return (REQUEST_SCOPES[kind] ?? []).map((requests) => ({ kind: 'requests', requests }))
      case 'segment':
        return (SEGMENT_SCOPES[kind] ?? []).flatMap((where): readonly Scope[] =>
          kind === 'appErrors'
            ? (REQUEST_SCOPES.appErrors ?? []).map((requests) => ({
                kind: 'segment',
                where,
                requests,
              }))
            : [{ kind: 'segment', where }]
        )
      default:
        return scope satisfies never
    }
  })
}

export function faultSpace(model: PathModel, hop: HopId, startMinute: number): readonly Fault[] {
  const kinds = model.hops.find((h) => h.id === hop)?.faults ?? []
  return kinds.flatMap((kind) =>
    scopesFor(model, kind).flatMap((scope) =>
      (MAGNITUDES[kind] ?? [undefined]).map((magnitude) => ({
        hop,
        kind,
        startMinute,
        scope,
        ...(magnitude ? { magnitude } : {}),
      }))
    )
  )
}

export function hopLabel(model: PathModel, hop: HopId): string {
  return model.hops.find((h) => h.id === hop)?.label ?? hop
}

export function refKey(ref: ObservationRef): string {
  switch (ref.type) {
    case 'reports':
    case 'changes':
    case 'lbTargets':
      return ref.type
    case 'dashboard':
      return `dashboard:${ref.hop}${ref.split ? `:${ref.split}` : ''}`
    case 'logs':
    case 'timeSpent':
      return `${ref.type}:${ref.hop}`
    case 'command':
      return `${ref.command}:${ref.target}:${ref.from}`
    default:
      return ref satisfies never
  }
}

export function standardObservations(
  model: PathModel,
  withAffected: boolean
): readonly ObservationRef[] {
  const commands = model.targets.flatMap((target) =>
    target.commands.flatMap((command) =>
      target.from
        .filter((from) => withAffected || from !== 'affected')
        .map((from): ObservationRef => ({ type: 'command', command, target: target.id, from }))
    )
  )
  return [
    { type: 'reports' },
    { type: 'changes' },
    ...DASHBOARD_HOPS.flatMap((hop): ObservationRef[] => [
      { type: 'dashboard', hop },
      ...(hop === 'edge' ? [{ type: 'dashboard', hop, split: 'region' } as const] : []),
      ...(hop === 'lb' ? [{ type: 'dashboard', hop, split: 'status' } as const] : []),
      { type: 'logs', hop },
    ]),
    { type: 'lbTargets' },
    { type: 'timeSpent', hop: 'web' },
    { type: 'timeSpent', hop: 'billing' },
    ...commands,
  ]
}
