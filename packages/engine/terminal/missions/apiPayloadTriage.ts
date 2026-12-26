import { chooser, contentOf, fact, hasWord, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const PAYLOAD_PATH = '/srv/api/status.jsonl'
const POLICY_PATH = '/etc/inkwell/triage-policy.conf'
const REPORT_PATH = '/srv/reports/degraded-services.txt'

const SERVICES = [
  'auth-edge',
  'billing-api',
  'doc-export',
  'email-relay',
  'invoice-pdf',
  'media-thumb',
  'search-index',
  'webhooks',
]

export const API_PAYLOAD_TRIAGE: Mission = {
  id: 'api-payload-triage',
  runtime: 'shell',
  title: 'Filter status API payloads against policy',
  situation: [
    {
      from: 'Alex',
      text: 'I dumped the internal status API responses to `/srv/api/status.jsonl`. Check `/etc/inkwell/triage-policy.conf` for the error-rate threshold and write the names of degraded services that breach it — excluding any in scheduled maintenance — into `/srv/reports/degraded-services.txt`.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const [bad1, bad2, maintenanceService, lowErr, ...healthy] = c.shuffle('services', SERVICES)
    const threshold = c.pick('threshold', [2, 3, 5])
    const high1 = threshold + c.int('h1', 2, 7)
    const high2 = threshold + c.int('h2', 3, 9)
    const maintenanceRate = threshold + c.int('mr', 5, 12)
    const lowRate = threshold - 1

    const entries = c.shuffle('order', [
      { service: bad1, state: 'degraded', error_pct: high1, maintenance: false },
      { service: bad2, state: 'degraded', error_pct: high2, maintenance: false },
      {
        service: maintenanceService,
        state: 'degraded',
        error_pct: maintenanceRate,
        maintenance: true,
      },
      { service: lowErr, state: 'degraded', error_pct: lowRate, maintenance: false },
      ...healthy.map((service, i) => ({
        service,
        state: 'healthy',
        error_pct: i % 2 === 0 ? 0 : 1,
        maintenance: false,
      })),
    ])

    const expected = [bad1, bad2].sort()

    return {
      seed,
      facts: {
        bad1: expected[0],
        bad2: expected[1],
        maintenanceService,
        lowErr,
        threshold,
      },
      setup: shellSetup({
        [POLICY_PATH]: [
          '# Operational triage policy',
          `error_pct_threshold = ${threshold}`,
          'ignore_maintenance = true',
          '',
        ].join('\n'),
        [PAYLOAD_PATH]: `${entries.map((entry) => JSON.stringify(entry)).join('\n')}\n`,
        [REPORT_PATH]: '',
      }),
    }
  },

  probes: () => ({ report: { kind: 'file', path: REPORT_PATH } }),

  goal(seeded: Seeded, observed: Observed) {
    const text = contentOf(observed, 'report') ?? ''
    const bad1 = fact(seeded, 'bad1')
    const bad2 = fact(seeded, 'bad2')
    const maintenanceService = fact(seeded, 'maintenanceService')
    const lowErr = fact(seeded, 'lowErr')
    const threshold = fact(seeded, 'threshold')

    const hasBoth = hasWord(text, bad1) && hasWord(text, bad2)
    const hasMaintenance = hasWord(text, maintenanceService)
    const hasLow = hasWord(text, lowErr)

    return [
      {
        id: 'degraded-listed',
        met: hasBoth,
        text: hasBoth
          ? `Both breaching services (${bad1} and ${bad2}) are listed.`
          : 'The report does not yet list every non-maintenance degraded service above the error threshold.',
      },
      {
        id: 'no-maintenance',
        met: !hasMaintenance,
        text: hasMaintenance
          ? `${maintenanceService} is in scheduled maintenance (` +
            '`maintenance:true`' +
            '); exclude maintenance services.'
          : 'Services in scheduled maintenance are excluded.',
      },
      {
        id: 'above-threshold',
        met: !hasLow,
        text: hasLow
          ? `${lowErr} is below the ${threshold}% threshold in \`/etc/inkwell/triage-policy.conf\`.`
          : 'Services below the error-rate threshold are excluded.',
      },
    ]
  },

  hints: [
    'Read `/etc/inkwell/triage-policy.conf` first so you know the exact `error_pct_threshold`.',
    'Filter `/srv/api/status.jsonl` for `"state":"degraded"`, `"maintenance":false`, and `error_pct` strictly greater than the threshold.',
  ],

  solution: [
    {
      look: () => `cat ${POLICY_PATH} && cat ${PAYLOAD_PATH}`,
      act: (s) => `printf '%s\\n%s\\n' '${fact(s, 'bad1')}' '${fact(s, 'bad2')}' > ${REPORT_PATH}`,
      done: (s, o) => {
        const text = contentOf(o, 'report') ?? ''
        return (
          hasWord(text, fact(s, 'bad1')) &&
          hasWord(text, fact(s, 'bad2')) &&
          !hasWord(text, fact(s, 'maintenanceService')) &&
          !hasWord(text, fact(s, 'lowErr'))
        )
      },
      why: {
        look: 'inspect the policy threshold and the JSON-lines status payloads',
        act: 'write only the non-maintenance degraded services above threshold',
      },
    },
  ],
}
