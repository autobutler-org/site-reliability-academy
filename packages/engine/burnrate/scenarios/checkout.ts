import type { BurnRateIncident, BurnRateScenario, TrafficBaseline } from '../types'

const CHECKOUT_BASELINE: TrafficBaseline = {
  errorRate: {
    value: 0.0001,
    assumption:
      'Inkwell Checkout baseline 5xx rate of 0.01% during quiet hours (transient upstream blips)',
  },
  slow300msRate: {
    value: 0.0002,
    assumption: 'Inkwell Checkout baseline share of successful requests slower than 300 ms',
  },
  slow1000msRate: {
    value: 0.00005,
    assumption: 'Inkwell Checkout baseline share of successful requests slower than 1 second',
  },
}

const CHECKOUT_BASE_TRAFFIC = {
  product: 'Inkwell Checkout',
  bucketMinutes: 5,
  baseRequestsPerHour: {
    value: 2500,
    assumption:
      'Roughly 1.7 million monthly checkout requests (~2,500/hour average with diurnal and weekend variation)',
  },
  baseline: CHECKOUT_BASELINE,
} as const

const FAST_OUTAGE_INCIDENT: BurnRateIncident = {
  id: 'db-failover-outage',
  title: 'Primary database failover outage',
  summary:
    'A stalled failover dropped roughly 16% of checkout requests for 40 minutes on day 5 — a 160× burn rate that drains ~15% of the monthly budget if left alone.',
  shape: 'hard-outage',
  actionable: true,
  maxDelayMinutes: 10,
  startDay: 5,
  startHour: 14,
  durationHours: 1,
  durationMinutes: 40,
  addedErrorRate: {
    value: 0.16,
    assumption: '16% checkout 5xx rate across 40 minutes during primary database failover',
  },
  addedSlow300msRate: {
    value: 0.06,
    assumption: 'Elevated latency on surviving requests during failover',
  },
  addedSlow1000msRate: {
    value: 0.02,
    assumption: 'Tail latency over 1 second while connections re-established',
  },
}

const FLAPPY_BLIP_INCIDENT: BurnRateIncident = {
  id: 'upstream-retry-blip',
  title: 'Upstream edge flappy blip',
  summary:
    'Three brief 5-minute error bursts spaced 25 minutes apart on day 11 spent under 1.5% of the monthly budget and resolved on their own. Not worth waking on-call.',
  shape: 'flappy-blip',
  actionable: false,
  maxDelayMinutes: null,
  startDay: 11,
  startHour: 9,
  durationHours: 2,
  durationMinutes: 75,
  dutyCycle: { onMinutes: 5, offMinutes: 25 },
  addedErrorRate: {
    value: 0.042,
    assumption: '4.2% 5xx burst (~42× burn rate) for 5 minutes at a time during edge hiccups',
  },
  addedSlow300msRate: {
    value: 0.02,
    assumption: 'Brief latency bump during each 5-minute edge blip',
  },
  addedSlow1000msRate: {
    value: 0.005,
    assumption: 'Minor tail latency during each 5-minute edge blip',
  },
}

const SLOW_BURN_INCIDENT: BurnRateIncident = {
  id: 'payment-worker-leak',
  title: 'Payment worker slow error burn',
  summary:
    'A memory leak in one payment worker failed ~1% of checkout requests (~10× burn rate) for 16 hours on day 19, quietly draining over 20% of the monthly error budget.',
  shape: 'slow-degradation',
  actionable: true,
  maxDelayMinutes: 360,
  startDay: 19,
  startHour: 6,
  durationHours: 16,
  durationMinutes: 960,
  addedErrorRate: {
    value: 0.01,
    assumption: '1.0% 5xx rate (~10× burn rate at 99.9% SLO) sustained over 16 hours',
  },
  addedSlow300msRate: {
    value: 0.015,
    assumption: 'Modest latency rise as one payment worker hit garbage-collection pauses',
  },
  addedSlow1000msRate: {
    value: 0.004,
    assumption: 'Occasional 1-second stalls from the leaking payment worker',
  },
}

export const CHECKOUT_FAST_AND_SLOW: BurnRateScenario = {
  ...CHECKOUT_BASE_TRAFFIC,
  id: 'checkout-fast-and-slow',
  title: 'Catch both the fast outage and the slow burn',
  description:
    'Replay 30 days of Inkwell Checkout availability (99.9% SLO) with a fast hard outage, a flappy self-healing blip, a slow 18-hour burn, and quiet stretches. Tune multi-window burn-rate alerts to catch both real incidents without paging on the blip.',
  seed: 301,
  windowDays: 30,
  slo: { sli: 'availability', target: 0.999, windowDays: 30 },
  incidents: [FAST_OUTAGE_INCIDENT, FLAPPY_BLIP_INCIDENT, SLOW_BURN_INCIDENT],
  initialRules: [
    {
      id: 'rule-1',
      name: 'Fast burn',
      enabled: true,
      longWindowMinutes: 60,
      shortWindowMinutes: 5,
      burnRateThreshold: 14.4,
    },
  ],
  goal: {
    prompt:
      'Catch the fast outage within 10 minutes and the slow burn within 6 hours, with 0 noise pages (at most 2 pages total).',
    maxTotalPages: 2,
    maxNoisePages: 0,
  },
  lines: [
    {
      speaker: 'kai',
      text: 'Our fast-burn page caught the day 5 database failover in minutes, but the slow payment leak on day 19 burned a fifth of our budget without ever waking anyone. Add a slower multi-window rule without turning the day 11 blip into noise.',
    },
  ],
}

export const CHECKOUT_FLAPPY_BLIP: BurnRateScenario = {
  ...CHECKOUT_BASE_TRAFFIC,
  id: 'checkout-flappy-blip',
  title: 'Stop paging on the flappy blip',
  description:
    'A naive 5-minute alert threshold is paging on-call repeatedly during a self-healing upstream blip while a real hard outage still needs a fast page later in the fortnight.',
  seed: 302,
  windowDays: 14,
  slo: { sli: 'availability', target: 0.999, windowDays: 30 },
  incidents: [
    {
      ...FLAPPY_BLIP_INCIDENT,
      id: 'edge-flappy-blip',
      startDay: 3,
      startHour: 9,
      durationHours: 2,
      durationMinutes: 105,
      summary:
        'Four brief 5-minute error bursts spaced 25 minutes apart on day 3 spent under 2% of the error budget and self-healed.',
    },
    {
      ...FAST_OUTAGE_INCIDENT,
      id: 'checkout-db-outage',
      startDay: 9,
      startHour: 15,
      maxDelayMinutes: 15,
      summary:
        'A primary database failover stalled for 40 minutes on day 9, failing ~16% of checkout requests.',
    },
  ],
  initialRules: [
    {
      id: 'rule-1',
      name: 'Naive 5-minute alert',
      enabled: true,
      longWindowMinutes: 5,
      shortWindowMinutes: null,
      burnRateThreshold: 14.4,
    },
  ],
  goal: {
    prompt:
      'Catch the day 9 database outage within 15 minutes with 0 noise pages across the 14-day replay.',
    maxTotalPages: 1,
    maxNoisePages: 0,
  },
  lines: [
    {
      speaker: 'morgan',
      text: 'On-call got paged four times in two hours on day 3 for blips that fixed themselves before anyone opened a laptop. Widen the long window and pair it with a short window so real outages still wake us fast.',
    },
  ],
}

export const CHECKOUT_SLOW_BURN_LATENCY: BurnRateScenario = {
  ...CHECKOUT_BASE_TRAFFIC,
  id: 'checkout-slow-burn-latency',
  title: 'The slow latency burn',
  description:
    'Availability stays green while a cold pricing cache pushes 300 ms latency over its 99.9% SLO at ~7.5× burn rate for a full day. Tune a rule that catches the slow burn without paging on a short latency blip.',
  seed: 303,
  windowDays: 14,
  slo: { sli: 'latency-300ms', target: 0.999, windowDays: 30 },
  incidents: [
    {
      id: 'cache-warm-blip',
      title: 'Brief CDN latency blip',
      summary:
        'Three 5-minute bursts of slow responses on day 4 self-healed and spent under 1.5% of the monthly latency budget.',
      shape: 'flappy-blip',
      actionable: false,
      maxDelayMinutes: null,
      startDay: 4,
      startHour: 13,
      durationHours: 2,
      durationMinutes: 75,
      dutyCycle: { onMinutes: 5, offMinutes: 25 },
      addedErrorRate: { value: 0, assumption: 'No 5xx errors during a latency-only blip' },
      addedSlow300msRate: {
        value: 0.042,
        assumption: '4.2% of successful requests slower than 300 ms during 5-minute CDN blips',
      },
      addedSlow1000msRate: {
        value: 0.008,
        assumption: '0.8% of successful requests slower than 1 second during CDN blips',
      },
    },
    {
      id: 'cold-pricing-cache-burn',
      title: 'Cold pricing cache slow burn',
      summary:
        'After a release on day 10, uncached pricing lookups pushed ~0.75% of successful requests past 300 ms (~7.5× burn rate) for 24 hours.',
      shape: 'slow-degradation',
      actionable: true,
      maxDelayMinutes: 360,
      startDay: 10,
      startHour: 8,
      durationHours: 24,
      durationMinutes: 1440,
      addedErrorRate: { value: 0, assumption: 'Requests still returned 200 OK during cache miss' },
      addedSlow300msRate: {
        value: 0.0075,
        assumption: '0.75% of successful requests slower than 300 ms (~7.5× burn rate)',
      },
      addedSlow1000msRate: {
        value: 0.0015,
        assumption: '0.15% of successful requests slower than 1 second during cache miss',
      },
    },
  ],
  initialRules: [
    {
      id: 'rule-1',
      name: 'Fast latency burn',
      enabled: true,
      longWindowMinutes: 60,
      shortWindowMinutes: 5,
      burnRateThreshold: 14.4,
    },
  ],
  goal: {
    prompt:
      'Catch the cold pricing cache slow burn within 6 hours with 0 noise pages across the 14-day replay.',
    maxTotalPages: 1,
    maxNoisePages: 0,
  },
  lines: [
    {
      speaker: 'taylor',
      text: 'Support started hearing checkout complaints hours before anyone noticed the cold pricing cache. Add a slower burn-rate window that catches a 7.5× latency burn while ignoring the day 4 blip.',
    },
  ],
}

export const CHECKOUT_QUIET_PERIOD: BurnRateScenario = {
  ...CHECKOUT_BASE_TRAFFIC,
  id: 'checkout-quiet-period',
  title: 'Quiet month, noisy pager',
  description:
    'Thirty calm days of normal Inkwell Checkout traffic with zero incidents — yet an overly twitchy threshold fires false pages on ordinary background errors. Silence the false alarms without disarming your pager.',
  seed: 304,
  windowDays: 30,
  slo: { sli: 'availability', target: 0.999, windowDays: 30 },
  incidents: [],
  initialRules: [
    {
      id: 'rule-1',
      name: 'Overly sensitive 5-minute alert',
      enabled: true,
      longWindowMinutes: 5,
      shortWindowMinutes: null,
      burnRateThreshold: 4,
    },
  ],
  goal: {
    prompt:
      'Fire 0 pages across this quiet 30-day period while keeping at least one enabled rule armed (long window ≤ 1 hr and threshold ≤ 14.4×).',
    maxTotalPages: 0,
    maxNoisePages: 0,
    requireArmedRule: {
      maxLongWindowMinutes: 60,
      maxBurnRateThreshold: 14.4,
    },
  },
  lines: [
    {
      speaker: 'kai',
      text: 'Nothing actually broke this month, yet on-call was paged over and over by single random 5xx errors overnight. Tune the window and threshold so quiet background noise stays silent while real outages still page.',
    },
  ],
}
