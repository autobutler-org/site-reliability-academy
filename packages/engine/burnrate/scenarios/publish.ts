import type {
  BurnRateIncident,
  BurnRateScenario,
  BurnRateScenarioSet,
  TrafficBaseline,
} from '../types'

const PUBLISH_BASELINE: TrafficBaseline = {
  errorRate: {
    value: 0.0002,
    assumption:
      'Inkwell Publish baseline 5xx rate of 0.02% at the load balancer on a quiet day (same baseline as week 11)',
  },
  slow300msRate: {
    value: 0.004,
    assumption: 'Baseline share of successful Inkwell Publish page responses slower than 300 ms',
  },
  slow1000msRate: {
    value: 0.0005,
    assumption: 'Baseline share of successful Inkwell Publish page responses slower than 1 second',
  },
}

const PUBLISH_BASE_TRAFFIC = {
  product: 'Inkwell Publish',
  bucketMinutes: 5,
  windowDays: 30,
  baseRequestsPerHour: {
    value: 83000,
    assumption:
      'About two million Inkwell Publish page requests a day (~83,000/hour average with diurnal and weekend variation, carried from week 11)',
  },
  baseline: PUBLISH_BASELINE,
  slo: { sli: 'availability', target: 0.998, windowDays: 30 },
} as const

const ORIGIN_HEALTHCHECK_OUTAGE: BurnRateIncident = {
  id: 'origin-healthcheck-outage',
  title: 'Origin health-check outage',
  summary:
    'A bad health-check change dropped roughly 36% of Publish page requests at the load balancer for 25 minutes on day 4 — a 180× burn rate against the 99.8% SLO.',
  shape: 'hard-outage',
  actionable: true,
  maxDelayMinutes: 10,
  startDay: 4,
  startHour: 15,
  durationHours: 1,
  durationMinutes: 25,
  addedErrorRate: {
    value: 0.36,
    assumption: '36% load-balancer 5xx rate across 25 minutes during origin health-check failure',
  },
  addedSlow300msRate: {
    value: 0.02,
    assumption: 'Brief latency bump on surviving origin instances during failover',
  },
  addedSlow1000msRate: {
    value: 0.005,
    assumption: 'Minor tail latency spike while origins rotated back into service',
  },
}

const EDGE_RETRY_BLIP: BurnRateIncident = {
  id: 'edge-retry-blip',
  title: 'Edge retry flappy blip',
  summary:
    'Three self-healing 5-minute bursts of 8% 5xx (40× burn rate) spaced 25 minutes apart on day 10 spent under 1.5% of the monthly budget and resolved before anyone could act.',
  shape: 'flappy-blip',
  actionable: false,
  maxDelayMinutes: null,
  startDay: 10,
  startHour: 9,
  durationHours: 2,
  durationMinutes: 75,
  dutyCycle: { onMinutes: 5, offMinutes: 25 },
  addedErrorRate: {
    value: 0.08,
    assumption: '8% 5xx burst (~40× burn rate at 99.8% SLO) for 5 minutes during edge retries',
  },
  addedSlow300msRate: {
    value: 0.015,
    assumption: 'Small latency bump during each 5-minute edge retry burst',
  },
  addedSlow1000msRate: {
    value: 0.003,
    assumption: 'Minor tail latency bump during each 5-minute edge retry burst',
  },
}

const LONG_THREAD_SLOW_BURN: BurnRateIncident = {
  id: 'long-thread-slow-burn',
  title: 'Long-thread slow error burn',
  summary:
    'After a release on day 18, posts with long comment threads returned 500s for 18 hours: ~1.8% of page requests (9× burn rate), quietly draining over a fifth of the monthly error budget.',
  shape: 'slow-degradation',
  actionable: true,
  maxDelayMinutes: 360,
  startDay: 18,
  startHour: 6,
  durationHours: 18,
  durationMinutes: 1080,
  addedErrorRate: {
    value: 0.018,
    assumption: '1.8% 5xx rate (~9× burn rate at 99.8% SLO) sustained for 18 hours',
  },
  addedSlow300msRate: {
    value: 0.005,
    assumption: 'Small latency rise from retries on failing comment-thread requests',
  },
  addedSlow1000msRate: {
    value: 0.001,
    assumption: 'Occasional 1-second responses during failing thread queries',
  },
}

export const PUBLISH_MONTH_INCIDENTS: readonly BurnRateIncident[] = [
  ORIGIN_HEALTHCHECK_OUTAGE,
  EDGE_RETRY_BLIP,
  LONG_THREAD_SLOW_BURN,
]

export const PUBLISH_SINGLE_THRESHOLD: BurnRateScenario = {
  ...PUBLISH_BASE_TRAFFIC,
  id: 'publish-single-threshold',
  title: 'Step 1: Why a raw error-rate threshold fails',
  description:
    'Replay 30 days of Inkwell Publish page availability (99.8% SLO) with a naive 5-minute error-rate alert (2% error rate = 10× burn). Watch it fire three false pages on the day 10 blip while completely missing the day 18 slow burn, then widen the window to silence the blip without losing the day 4 outage.',
  seed: 1301,
  incidents: PUBLISH_MONTH_INCIDENTS,
  initialRules: [
    {
      id: 'rule-1',
      name: 'Error rate > 2% (5 min)',
      enabled: true,
      longWindowMinutes: 5,
      shortWindowMinutes: null,
      burnRateThreshold: 10,
    },
  ],
  goal: {
    prompt:
      'Catch the day 4 origin health-check outage within 10 minutes with 0 noise pages across the month (at most 2 pages total).',
    requiredIncidentIds: ['origin-healthcheck-outage'],
    maxTotalPages: 2,
    maxNoisePages: 0,
  },
  lines: [
    {
      speaker: 'morgan',
      text: 'This is our old alert: page if 5xx crosses 2% over five minutes. Replay the month first. It wakes on-call three times for a blip that fixes itself, and never fires once during eighteen hours of 1.8% failures on day 18. Start by widening the window into a 1-hour burn-rate rule (for example 1 hr at 14.4×) so the blip stays silent.',
    },
  ],
}

export const PUBLISH_SINGLE_WINDOW: BurnRateScenario = {
  ...PUBLISH_BASE_TRAFFIC,
  id: 'publish-single-window',
  title: 'Step 2: Why one burn-rate window is not enough',
  description:
    'A single 1-hour burn-rate alert (14.4×) ignores the day 10 blip and catches the day 4 outage in 5 minutes — but without a short window it stays firing for a full hour after the 25-minute outage ends, and swapping to a slower 6-hour single window makes the day 4 page late and stretches reset time to nearly 6 hours.',
  seed: 1301,
  incidents: PUBLISH_MONTH_INCIDENTS,
  initialRules: [
    {
      id: 'rule-1',
      name: 'Single-window fast burn (1 hr @ 14.4×)',
      enabled: true,
      longWindowMinutes: 60,
      shortWindowMinutes: null,
      burnRateThreshold: 14.4,
    },
  ],
  goal: {
    prompt:
      'Catch the day 4 outage within 10 minutes, clear the alert within 35 minutes after recovery, and fire 0 noise pages (at most 2 pages total).',
    requiredIncidentIds: ['origin-healthcheck-outage'],
    maxResetLagMinutes: 35,
    maxTotalPages: 2,
    maxNoisePages: 0,
  },
  lines: [
    {
      speaker: 'kai',
      text: 'The 1-hour window silenced the blip, but open the Fired pages log after you replay: the alert stayed firing for an hour after the 25-minute outage was already over. Pair the long window with a short confirmation window (5 min) so the alert clears minutes after recovery.',
    },
  ],
}

export const PUBLISH_MULTI_WINDOW: BurnRateScenario = {
  ...PUBLISH_BASE_TRAFFIC,
  id: 'publish-multi-window',
  title: 'Step 3: Multi-window, multi-burn-rate alerting',
  description:
    'Your fast multi-window rule (1 hr / 5 min @ 14.4×) catches the day 4 outage in 5 minutes, clears 5 minutes after recovery, and ignores the day 10 blip — yet the day 18 slow burn still drains over a fifth of the monthly budget with zero pages. Add a slower multi-window burn-rate rule so both real incidents page on time with the fewest pages.',
  seed: 1301,
  incidents: PUBLISH_MONTH_INCIDENTS,
  initialRules: [
    {
      id: 'rule-1',
      name: 'Fast burn (1 hr / 5 min)',
      enabled: true,
      longWindowMinutes: 60,
      shortWindowMinutes: 5,
      burnRateThreshold: 14.4,
    },
  ],
  goal: {
    prompt:
      'Catch everything real with the fewest pages: day 4 outage within 10 minutes, day 18 slow burn within 6 hours, alerts clearing within 35 minutes after recovery, and 0 noise pages (at most 2 pages total).',
    maxResetLagMinutes: 35,
    maxTotalPages: 2,
    maxNoisePages: 0,
  },
  lines: [
    {
      speaker: 'kai',
      text: 'One fast rule cannot see a 9× slow burn without waking on-call for blips, and one slow rule is too late on a hard outage. Add a second multi-window rule (for example 6 hr / 30 min at 6×) so the two rules cover both cliffs and leaks with two pages all month.',
    },
  ],
}

export const PUBLISH_ALERT_TUNING: BurnRateScenarioSet = {
  id: 'publish-alert-tuning',
  title: 'Tune burn-rate alerts for Inkwell Publish',
  product: 'Inkwell Publish',
  description:
    'One 30-day replay of Inkwell Publish page availability (99.8% SLO), worked through in three steps: raw error-rate threshold, single-window burn rate, and multi-window multi-burn-rate.',
  steps: [
    {
      id: 'publish-single-threshold',
      label: 'Single error-rate threshold',
      takeaway:
        'Widening the window from 5 minutes to 1 hour silenced the day 10 flappy blip — but two flaws remain: without a short window the alert stays firing long after recovery, and the day 18 slow burn still drained over 22% of the error budget with zero pages.',
      scenario: PUBLISH_SINGLE_THRESHOLD,
    },
    {
      id: 'publish-single-window',
      label: 'One burn-rate window',
      takeaway:
        'Adding a short confirmation window cut the reset lag from 60 minutes to minutes after recovery — yet one fast rule is still blind to the day 18 slow burn. Next, pair fast and slow multi-window rules.',
      scenario: PUBLISH_SINGLE_WINDOW,
    },
    {
      id: 'publish-multi-window',
      label: 'Multi-window, multi-burn-rate',
      takeaway:
        'Both real incidents caught on time, alerts clear promptly after recovery, zero noise on the day 10 blip, and only two pages across the entire month. Write down your alert rules in the Keep below.',
      scenario: PUBLISH_MULTI_WINDOW,
    },
  ],
}
