import type { SloScenario, TrafficBaseline, TrafficIncident } from '../types'

const QUARTER_TARGETS = [0.99, 0.995, 0.998, 0.999, 0.9995, 0.9999, 1] as const

const NOTEBOOKS_BASELINE: TrafficBaseline = {
  errorRate: {
    value: 0.00005,
    assumption:
      'Inkwell Notebooks baseline 5xx rate of 0.005% during quiet hours (~5% of a 99.9% quarterly budget)',
  },
  slow300msRate: {
    value: 0.0002,
    assumption: 'Inkwell Notebooks baseline share of successful requests slower than 300 ms',
  },
  slow1000msRate: {
    value: 0.00004,
    assumption: 'Inkwell Notebooks baseline share of successful requests slower than 1 second',
  },
}

const NOTEBOOKS_QUARTER_EVENTS: readonly TrafficIncident[] = [
  {
    id: 'planned-comments-launch',
    title: 'Collaborative comments launch',
    summary:
      'Planned feature launch on day 15. A two-hour rollout to the new real-time sync service causes a brief burst of errors — budget spent on purpose to ship a headline feature.',
    shape: 'planned-spend',
    optional: true,
    startDay: 15,
    startHour: 13,
    durationHours: 2,
    addedErrorRate: {
      value: 0.14,
      assumption:
        'Planned launch rollout failing roughly 14% of requests across two daytime hours (~18% of a 99.9% quarterly budget)',
    },
    addedSlow300msRate: {
      value: 0.06,
      assumption: 'Elevated tail latency while clients reconnect to the new sync service',
    },
    addedSlow1000msRate: {
      value: 0.02,
      assumption: 'Small share of requests exceeding 1 second during launch rollout',
    },
  },
  {
    id: 'planned-search-migration',
    title: 'Live search-index migration',
    summary:
      'Planned risky migration on day 38. Moving notebook search to a new cluster without a maintenance window intentionally spends a large slice of the quarterly error budget.',
    shape: 'planned-spend',
    optional: true,
    startDay: 38,
    startHour: 11,
    durationHours: 4,
    addedErrorRate: {
      value: 0.15,
      assumption:
        'Risky live migration failing roughly 15% of requests over four daytime hours (~38% of a 99.9% quarterly budget)',
    },
    addedSlow300msRate: {
      value: 0.12,
      assumption: 'Elevated latency while search traffic shifts across the new index',
    },
    addedSlow1000msRate: {
      value: 0.04,
      assumption: 'Requests over 1 second during live index migration',
    },
  },
  {
    id: 'accidental-config-outage',
    title: 'Accidental bad config deploy',
    summary:
      'Unplanned incident on day 64. A misconfigured routing rule broke notebook saves for two peak hours before engineers rolled it back — overspending a 99.9% budget that had already funded both planned changes.',
    shape: 'hard-outage',
    startDay: 64,
    startHour: 14,
    durationHours: 2,
    addedErrorRate: {
      value: 0.48,
      assumption:
        'Unplanned peak-hour outage failing roughly 48% of requests for two hours (~62% of a 99.9% quarterly budget)',
    },
    addedSlow300msRate: {
      value: 0.1,
      assumption: 'Elevated latency on surviving requests during the routing outage',
    },
    addedSlow1000msRate: {
      value: 0.03,
      assumption: 'Slow tail requests waiting on retries during the routing outage',
    },
  },
]

export const NOTEBOOKS_QUARTER_BUDGET: SloScenario = {
  id: 'notebooks-quarter-budget',
  title: 'Spending the quarterly error budget',
  product: 'Inkwell Notebooks',
  description:
    'Set an availability SLO for Inkwell Notebooks across a 90-day quarter. Watch planned spends (a launch and a risky migration) and an unexpected incident draw from the same error budget, and see what each leaves the team allowed to do next.',
  seed: 401,
  windowDays: 90,
  periodLabel: 'quarter',
  showBudgetPosture: true,
  baseRequestsPerHour: {
    value: 2180,
    assumption:
      'Roughly 4.5 million quarterly Inkwell Notebooks requests (~2,180/hour average, matching 50,000 subscribers at 90 visits per quarter)',
  },
  baseline: NOTEBOOKS_BASELINE,
  incidents: NOTEBOOKS_QUARTER_EVENTS,
  slis: ['availability', 'latency-1000ms'],
  targets: QUARTER_TARGETS,
  initialSli: 'availability',
  initialTarget: 0.999,
  goal: {
    kind: 'tightestTarget',
    prompt:
      'With both planned spends scheduled (the comments launch and the search migration) plus the unexpected incident, what is the tightest Availability target on the ladder that keeps Inkwell Notebooks within its quarterly error budget?',
    sli: 'availability',
  },
  lines: [
    {
      speaker: 'morgan',
      text: 'This quarter has two planned spends on the roadmap — launching collaborative comments and migrating search — plus whatever surprises hit in production. Pick a target, replay the 90 days, and see what each event leaves the team allowed to do next.',
    },
    {
      speaker: 'taylor',
      text: 'Try both levers when a quarter overspends: loosen the SLO target, or defer the risky search migration to next quarter.',
    },
  ],
}
