import type { SloScenario } from '../types'

export const PUBLISH_PAGES_TARGET: SloScenario = {
  id: 'publish-pages-target',
  title: 'What target does last month support?',
  product: 'Inkwell Publish',
  description:
    'The SLI is the one specified for "A reader opens a published page": the proportion of page requests that get a response other than 5xx, counted at the load balancer. Replay last month against the target ladder and find the tightest target it would have met.',
  seed: 1102,
  windowDays: 30,
  baseRequestsPerHour: {
    value: 83000,
    assumption:
      'About two million page requests a day (~83,000 an hour on average, with daily and weekend variation)',
  },
  baseline: {
    errorRate: {
      value: 0.0002,
      assumption:
        'Inkwell Publish baseline of 0.02% of page requests answered with a 5xx on a quiet day',
    },
    slow300msRate: {
      value: 0.004,
      assumption: 'Baseline share of successful page responses slower than 300 ms',
    },
    slow1000msRate: {
      value: 0.0005,
      assumption: 'Baseline share of successful page responses slower than 1 second',
    },
  },
  incidents: [
    {
      id: 'no-healthy-upstream',
      title: 'No healthy upstream',
      summary:
        'A change to the health-check path took every `pages` copy out of rotation for 18 minutes on day 6. The load balancer answered each request with its own 503.',
      shape: 'hard-outage',
      startDay: 6,
      startHour: 10,
      durationHours: 1,
      addedErrorRate: {
        value: 0.3,
        assumption: 'Every request failing for 18 minutes of one hour: 30% of that hour’s requests',
      },
      addedSlow300msRate: {
        value: 0,
        assumption:
          'Requests that reached a `pages` copy outside the 18 minutes were as fast as usual',
      },
      addedSlow1000msRate: {
        value: 0,
        assumption:
          'Requests that reached a `pages` copy outside the 18 minutes were as fast as usual',
      },
    },
    {
      id: 'long-threads-fail',
      title: 'Posts with long comment threads fail',
      summary:
        'After a release on day 17, any post with more than 500 comments returned a 500 for 26 hours: about 2% of page requests, with no single bad minute.',
      shape: 'slow-degradation',
      startDay: 17,
      startHour: 15,
      durationHours: 26,
      addedErrorRate: {
        value: 0.02,
        assumption: 'About 2% of page requests are for posts with more than 500 comments',
      },
      addedSlow300msRate: {
        value: 0,
        assumption: 'The failing pages failed quickly; other pages were unaffected',
      },
      addedSlow1000msRate: {
        value: 0,
        assumption: 'The failing pages failed quickly; other pages were unaffected',
      },
    },
  ],
  slis: ['availability'],
  targets: [0.99, 0.995, 0.998, 0.999, 0.9995, 0.9999, 1],
  initialSli: 'availability',
  initialTarget: 0.999,
  goal: {
    kind: 'tightestTarget',
    prompt:
      'For page availability measured at the load balancer, what is the tightest target on the ladder that last month would have met?',
    sli: 'availability',
  },
  lines: [
    {
      speaker: 'jordan',
      text: 'Two customers have asked for 99.9% on Publish in writing. Can I say yes?',
    },
    {
      speaker: 'kai',
      text: 'Ask last month first. We have the SLI now, so replay it at 99.9% and see whether we would have kept that promise. Then find the tightest target we would have kept.',
    },
  ],
}
