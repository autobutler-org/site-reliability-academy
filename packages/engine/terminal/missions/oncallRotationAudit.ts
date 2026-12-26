import { chooser, contentOf, fact, hasWord, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const HISTORY_PATH = '/srv/oncall/page-history.csv'
const POLICY_PATH = '/srv/oncall/policy.txt'
const AUDIT_PATH = '/srv/oncall/handoff-audit.txt'

const NOISE_ALERTS = [
  'NightlyBackupCpuHigh',
  'StagingDiskUsage80Pct',
  'DevCacheWarmupSlow',
  'CronLogRotateNotice',
]
const REAL_ALERTS = [
  'CheckoutAvailabilityBurn',
  'PaymentsLatencyCritical',
  'EditorSaveErrorsHigh',
  'LoginFailureRateHigh',
]
const MINOR_ALERTS = ['SearchIndexLag', 'ExportQueueDepth', 'WebhookRetrySpike']
const MIN_SIZES = [6, 7, 8]

export const ONCALL_ROTATION_AUDIT: Mission = {
  id: 'oncall-rotation-audit',
  runtime: 'shell',
  title: 'Audit page noise and rotation sustainability',
  situation: [
    {
      from: 'Morgan',
      text: 'Our primary on-call rotation lost two people and overnight wake-ups jumped last month. Review `/srv/oncall/page-history.csv` and `/srv/oncall/policy.txt`, then write `/srv/oncall/handoff-audit.txt` naming the single noisiest non-actionable alert to remove from paging and the minimum rotation size required by policy.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const noiseAlert = c.pick('noise', NOISE_ALERTS)
    const realAlert = c.pick('real', REAL_ALERTS)
    const minorAlert = c.pick('minor', MINOR_ALERTS)
    const minRotation = c.pick('minRotation', MIN_SIZES)
    const noiseCount = c.int('noiseCount', 24, 34)
    const realCount = c.int('realCount', 4, 7)
    const minorCount = c.int('minorCount', 3, 6)

    const rows: string[] = ['timestamp,alert,actionable,user_impact,shift']
    for (let i = 0; i < noiseCount; i += 1) {
      const day = String((i % 28) + 1).padStart(2, '0')
      rows.push(`2026-11-${day}T02:15:00Z,${noiseAlert},false,none,overnight`)
    }
    for (let i = 0; i < realCount; i += 1) {
      const day = String(((i * 4 + 2) % 28) + 1).padStart(2, '0')
      rows.push(`2026-11-${day}T14:30:00Z,${realAlert},true,high,day`)
    }
    for (let i = 0; i < minorCount; i += 1) {
      const day = String(((i * 3 + 5) % 28) + 1).padStart(2, '0')
      rows.push(`2026-11-${day}T18:10:00Z,${minorAlert},true,medium,evening`)
    }

    return {
      seed,
      facts: { noiseAlert, realAlert, minorAlert, minRotation, noiseCount },
      setup: shellSetup({
        [HISTORY_PATH]: `${rows.join('\n')}\n`,
        [POLICY_PATH]: [
          '# Inkwell Sustainable On-Call Policy',
          '',
          '- No engineer is on call more than 25% of the calendar year.',
          `- Minimum primary + secondary rotation headcount: ${minRotation} engineers.`,
          '- Target: at most 2 actionable incidents per 12-hour shift.',
          '- Non-actionable alerts with zero user impact must be removed from paging, not silently absorbed by responders.',
          '',
        ].join('\n'),
        [AUDIT_PATH]: '# On-call health audit\n',
      }),
    }
  },

  probes: () => ({ audit: { kind: 'file', path: AUDIT_PATH } }),

  goal(seeded: Seeded, observed: Observed) {
    const text = contentOf(observed, 'audit') ?? ''
    const noiseAlert = fact(seeded, 'noiseAlert')
    const realAlert = fact(seeded, 'realAlert')
    const minRotation = fact(seeded, 'minRotation')

    const namedNoise = hasWord(text, noiseAlert)
    const blamedReal = hasWord(text, realAlert)
    const namedSize = hasWord(text, minRotation)

    return [
      {
        id: 'noise-alert',
        met: namedNoise,
        text: namedNoise
          ? `The audit identifies ${noiseAlert} as the noisiest non-actionable page to remove.`
          : 'Name the noisiest non-actionable (`actionable=false, user_impact=none`) alert in `/srv/oncall/handoff-audit.txt`.',
      },
      {
        id: 'keep-real-alert',
        met: !blamedReal,
        text: blamedReal
          ? `${realAlert} is a real user-impacting alert; do not remove it from paging.`
          : 'Actionable customer-impacting alerts stay in paging.',
      },
      {
        id: 'rotation-size',
        met: namedSize,
        text: namedSize
          ? `The audit cites the minimum sustainable rotation size (${minRotation} engineers).`
          : 'Include the minimum rotation headcount from `/srv/oncall/policy.txt` in `/srv/oncall/handoff-audit.txt`.',
      },
    ]
  },

  hints: [
    'Filter `/srv/oncall/page-history.csv` for `,false,none,` to count non-actionable zero-impact pages.',
    'Read `/srv/oncall/policy.txt` for the minimum rotation size, then append both findings to `/srv/oncall/handoff-audit.txt`.',
  ],

  solution: [
    {
      look: () =>
        `grep ',false,none,' ${HISTORY_PATH} | cut -d, -f2 | sort | uniq -c | sort -nr && cat ${POLICY_PATH}`,
      act: (s) =>
        `printf 'Remove noisy page: %s\\nMinimum rotation headcount: %s\\n' '${fact(s, 'noiseAlert')}' '${fact(s, 'minRotation')}' >> ${AUDIT_PATH}`,
      done: (s, o) => {
        const text = contentOf(o, 'audit') ?? ''
        return (
          hasWord(text, fact(s, 'noiseAlert')) &&
          !hasWord(text, fact(s, 'realAlert')) &&
          hasWord(text, fact(s, 'minRotation'))
        )
      },
      why: {
        look: 'rank non-actionable zero-impact alerts and check the rotation headcount policy',
        act: 'record the noisy alert to remove and the minimum sustainable rotation size',
      },
    },
  ],
}
