import { chooser, contentOf, fact, hasWord, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const REMEDIATOR_CONF = '/etc/inkwell/remediator.conf'
const REMEDIATOR_LOG = '/var/log/automation/remediator.log'
const LIVE_WEB_CONF = '/etc/inkwell/web.conf'
const BACKUP_WEB_CONF = '/srv/backup/web.conf'

const TRIGGERS = [
  'metric_pool_available',
  'metric_edge_healthy_pct',
  'metric_upstream_ready',
  'metric_checkout_budget',
]
const DECOY_WARNINGS = ['AUT-102', 'AUT-209', 'AUT-314', 'AUT-418']
const POOL_VALUES: readonly (readonly [string, string])[] = [
  ['max_connections = 120', 'max_connections = 0'],
  ['worker_threads = 16', 'worker_threads = 0'],
  ['upstream_pool = 32', 'upstream_pool = 0'],
]

const readSetting = (text: string, key: string): string | undefined => {
  const line = text.split('\n').find((candidate) => candidate.trim().startsWith(`${key} =`))
  return line?.slice(line.indexOf('=') + 1).trim()
}

export const RUNAWAY_REMEDIATOR: Mission = {
  id: 'runaway-remediator',
  runtime: 'shell',
  title: 'Stop a runaway config change and restore service',
  situation: [
    {
      from: 'PagerDoody',
      text: '`web` returning 503s every five minutes since 04:10 UTC.',
    },
    {
      from: 'Kai',
      text: 'Config looks wrong again even though nobody deployed since yesterday. Check `/var/log/`, `/etc/inkwell/` and `/srv/backup/`, stop whatever keeps changing `/etc/inkwell/web.conf`, restore the broken setting while keeping the current release version, and record the trigger in `{{notes}}`.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const trigger = c.pick('trigger', TRIGGERS)
    const decoy = c.pick('decoy', DECOY_WARNINGS)
    const [goodLine, badLine] = c.pick('pool', POOL_VALUES)
    const settingKey = goodLine.split(' = ')[0]
    const goodVal = goodLine.split(' = ')[1]
    const minor = c.int('minor', 12, 28)
    const prevVersion = `5.${minor}.0`
    const currentVersion = `5.${minor + 1}.0`
    const incident = `INC-${c.int('incident', 2100, 2999)}`
    const notes = `/srv/incidents/${incident}/notes.txt`

    const webConf = (version: string, poolLine: string) =>
      [
        '# web service config',
        `version = ${version}`,
        'port = 8080',
        poolLine,
        'log_level = info',
        '',
      ].join('\n')

    return {
      seed,
      facts: {
        trigger,
        decoy,
        settingKey,
        goodVal,
        goodLine,
        badLine,
        currentVersion,
        incident,
        notes,
      },
      setup: shellSetup({
        [REMEDIATOR_CONF]: [
          '# Automated capacity remediator',
          'enabled = true',
          'interval_sec = 300',
          'target_file = /etc/inkwell/web.conf',
          '',
        ].join('\n'),
        [REMEDIATOR_LOG]: [
          `2026-12-14T00:05:00Z WARN remediator code=${decoy} telemetry cache miss, retrying`,
          `2026-12-14T01:05:00Z WARN remediator code=${decoy} telemetry cache miss, retrying`,
          `2026-12-14T02:05:00Z WARN remediator code=${decoy} telemetry cache miss, retrying`,
          `2026-12-14T04:10:00Z ERROR remediator ${trigger} returned empty; parsed as 0, rewriting ${settingKey} to 0 in /etc/inkwell/web.conf`,
          `2026-12-14T04:15:00Z ERROR remediator ${trigger} returned empty; parsed as 0, rewriting ${settingKey} to 0 in /etc/inkwell/web.conf`,
          `2026-12-14T04:20:00Z ERROR remediator ${trigger} returned empty; parsed as 0, rewriting ${settingKey} to 0 in /etc/inkwell/web.conf`,
          '',
        ].join('\n'),
        [BACKUP_WEB_CONF]: webConf(prevVersion, goodLine),
        [LIVE_WEB_CONF]: webConf(currentVersion, badLine),
        [notes]: `${incident}: web 503s repeating every 5 minutes since 04:10 UTC\n\n`,
      }),
    }
  },

  probes: (s) => ({
    remediator: { kind: 'file', path: REMEDIATOR_CONF },
    web: { kind: 'file', path: LIVE_WEB_CONF },
    notes: { kind: 'file', path: fact(s, 'notes') },
  }),

  goal(seeded: Seeded, observed: Observed) {
    const rem = contentOf(observed, 'remediator') ?? ''
    const web = contentOf(observed, 'web') ?? ''
    const notes = contentOf(observed, 'notes') ?? ''

    const killed = readSetting(rem, 'enabled') === 'false'
    const key = fact(seeded, 'settingKey')
    const goodVal = fact(seeded, 'goodVal')
    const version = fact(seeded, 'currentVersion')
    const restored = readSetting(web, key) === goodVal
    const versionKept = readSetting(web, 'version') === version
    const trigger = fact(seeded, 'trigger')
    const decoy = fact(seeded, 'decoy')
    const notedTrigger = hasWord(notes, trigger)
    const blamedDecoy = hasWord(notes, decoy)

    return [
      {
        id: 'kill-switch',
        met: killed,
        text: killed
          ? 'The remediator kill switch is tripped (`enabled = false`) so it stops rewriting config.'
          : 'The remediator is still enabled in `/etc/inkwell/remediator.conf` and will overwrite your fix.',
      },
      {
        id: 'config-restored',
        met: restored && versionKept,
        text:
          restored && versionKept
            ? `\`${key}\` is restored to ${goodVal} while keeping release ${version}.`
            : !versionKept
              ? `Keep \`version = ${version}\` in \`/etc/inkwell/web.conf\` instead of copying the whole backup over it.`
              : `\`${key}\` in \`/etc/inkwell/web.conf\` is not restored to ${goodVal} yet.`,
      },
      {
        id: 'trigger-noted',
        met: notedTrigger && !blamedDecoy,
        text:
          notedTrigger && !blamedDecoy
            ? `The incident notes identify ${trigger} as the empty metric trigger.`
            : blamedDecoy
              ? `${decoy} was an all-day warning; check what started firing at 04:10 UTC.`
              : 'Record the metric trigger from `/var/log/automation/remediator.log` in the incident notes.',
      },
    ]
  },

  hints: [
    'Check `/var/log/automation/remediator.log` and `/etc/inkwell/remediator.conf` before editing `web.conf`.',
    'Disable the remediator (`enabled = false`), restore only the zeroed line in `/etc/inkwell/web.conf` with `sed -i`, and append the trigger metric name to the incident notes.',
  ],

  solution: [
    {
      look: () =>
        `cat ${REMEDIATOR_LOG} && cat ${REMEDIATOR_CONF} && diff ${BACKUP_WEB_CONF} ${LIVE_WEB_CONF}`,
      act: (s) =>
        `sed -i 's/^enabled = .*/enabled = false/' ${REMEDIATOR_CONF} && sed -i 's/^${fact(s, 'settingKey')} = .*/${fact(s, 'goodLine')}/' ${LIVE_WEB_CONF} && echo "Trigger: ${fact(s, 'trigger')}" >> ${fact(s, 'notes')}`,
      done: (s, o) => {
        const rem = contentOf(o, 'remediator') ?? ''
        const web = contentOf(o, 'web') ?? ''
        const notes = contentOf(o, 'notes') ?? ''
        return (
          readSetting(rem, 'enabled') === 'false' &&
          readSetting(web, fact(s, 'settingKey')) === fact(s, 'goodVal') &&
          readSetting(web, 'version') === fact(s, 'currentVersion') &&
          hasWord(notes, fact(s, 'trigger'))
        )
      },
      why: {
        look: 'inspect the automation log, config and web.conf diff to find what keeps rewriting the setting',
        act: 'flip the kill switch first, restore only the broken setting, and record the trigger in the incident notes',
      },
    },
  ],
}
