import { SLI_IDS, type SloScenario, type TrafficBaseline, type TrafficIncident } from '../types'

const STANDARD_TARGETS = [0.99, 0.995, 0.998, 0.999, 0.9995, 0.9999, 1] as const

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

const CHECKOUT_INCIDENTS: readonly TrafficIncident[] = [
  {
    id: 'db-failover-stall',
    title: 'Database failover stall',
    summary:
      'A bad connection-pool setting stalled primary database failover for roughly 35 minutes on day 8, causing a burst of 5xx errors.',
    shape: 'hard-outage',
    startDay: 8,
    startHour: 14,
    durationHours: 1,
    addedErrorRate: {
      value: 0.42,
      assumption: 'Short hard outage failing roughly 42% of checkout requests across one peak hour',
    },
    addedSlow300msRate: {
      value: 0.08,
      assumption: 'Elevated latency on the subset of requests that succeeded during failover',
    },
    addedSlow1000msRate: {
      value: 0.03,
      assumption: 'Tail latency over 1 second for requests waiting on database reconnects',
    },
  },
  {
    id: 'cold-cache-degradation',
    title: 'Cold pricing cache after release',
    summary:
      'A release on day 18 invalidated the pricing cache without warming it. Requests kept returning 200 OK, so availability barely moved while latency stayed elevated for two days.',
    shape: 'slow-degradation',
    startDay: 18,
    startHour: 6,
    durationHours: 48,
    addedErrorRate: {
      value: 0.0002,
      assumption: 'Negligible extra 5xx errors during a latency-only degradation',
    },
    addedSlow300msRate: {
      value: 0.022,
      assumption: '2.2% of checkout requests exceeding 300 ms while cache misses hit the database',
    },
    addedSlow1000msRate: {
      value: 0.006,
      assumption: '0.6% of checkout requests exceeding 1 second during the cold-cache degradation',
    },
  },
  {
    id: 'gateway-retry-spike',
    title: 'Payment gateway retry spike',
    summary:
      'Upstream payment gateway throttling triggered client retries for two afternoon hours on day 25, raising both error rate and tail latency.',
    shape: 'spike',
    startDay: 25,
    startHour: 16,
    durationHours: 2,
    addedErrorRate: {
      value: 0.07,
      assumption: '7% checkout failure rate over two peak hours during payment gateway throttling',
    },
    addedSlow300msRate: {
      value: 0.1,
      assumption: '10% of successful requests exceeding 300 ms due to payment retries',
    },
    addedSlow1000msRate: {
      value: 0.025,
      assumption: '2.5% of successful requests exceeding 1 second while retries backed off',
    },
  },
]

const CHECKOUT_BASE = {
  product: 'Inkwell Checkout',
  windowDays: 30,
  baseRequestsPerHour: {
    value: 2500,
    assumption:
      'Roughly 1.7 million monthly checkout requests (~2,500/hour average with diurnal and weekend variation)',
  },
  baseline: CHECKOUT_BASELINE,
  incidents: CHECKOUT_INCIDENTS,
  slis: SLI_IDS,
  targets: STANDARD_TARGETS,
} as const

export const CHECKOUT_BUDGET_RUNOUT: SloScenario = {
  ...CHECKOUT_BASE,
  id: 'checkout-budget-runout',
  title: 'When did the error budget run out?',
  description:
    'Replay last month on Inkwell Checkout at a 99.9% availability target and watch how background noise, a short hard outage, and a later retry spike spend the budget.',
  seed: 101,
  initialSli: 'availability',
  initialTarget: 0.999,
  goal: {
    kind: 'exhaustionDay',
    prompt:
      'Using Availability at a 99.9% target, on which day did Inkwell Checkout run out of error budget?',
    sli: 'availability',
    target: 0.999,
  },
  lines: [
    {
      speaker: 'kai',
      text: 'Last month looked calm until you stack the incidents together. Replay the month at 99.9% availability and find the day the budget actually hit zero.',
    },
  ],
}

export const CHECKOUT_TIGHTEST_TARGET: SloScenario = {
  ...CHECKOUT_BASE,
  id: 'checkout-tightest-target',
  title: 'What target would this month have met?',
  description:
    'Test candidate targets on the ladder against last month of Inkwell Checkout availability to find the tightest target that still stays within budget.',
  seed: 101,
  initialSli: 'availability',
  initialTarget: 0.9995,
  goal: {
    kind: 'tightestTarget',
    prompt:
      'For the Availability SLI, what is the tightest target on the ladder that this month would have met?',
    sli: 'availability',
  },
  lines: [
    {
      speaker: 'morgan',
      text: 'Product wants to promise 99.95% availability for checkout. Replay last month across the target ladder and see what we actually would have met.',
    },
  ],
}

export const CHECKOUT_SLOW_DEGRADATION: SloScenario = {
  ...CHECKOUT_BASE,
  id: 'checkout-slow-degradation',
  title: 'The slow degradation availability missed',
  description:
    'Availability looked fine in the middle of the month, yet support heard complaints about sluggish checkouts. Switch SLIs to see what happened to latency.',
  seed: 101,
  initialSli: 'availability',
  initialTarget: 0.995,
  goal: {
    kind: 'exhaustionDay',
    prompt:
      'Switch to Latency under 300 ms with a 99.9% target. On which day did that error budget run out?',
    sli: 'latency-300ms',
    target: 0.999,
  },
  lines: [
    {
      speaker: 'taylor',
      text: 'Customers wrote in on day 19 saying checkout felt painfully slow, even though the availability dashboard stayed green. Check the 300 ms latency SLI at 99.9%.',
    },
  ],
}
