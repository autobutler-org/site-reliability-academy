import { chooser, contentOf, fact, hasWord, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const SERVICE_FILE = '/etc/inkwell/services/worker'
const RUNBOOK = '/srv/runbooks/worker.md'
const ROLLBACK_LINE = 'Rollback: inkwell-ctl deploy worker --previous'

const DIRS = ['/srv/ops/worker', '/srv/services/worker', '/etc/inkwell/worker', '/srv/app/worker']
const PORTS = ['9101', '9102', '9104', '9108']
const PATHS = ['/healthz', '/readyz', '/status/live']

export const RUNBOOK_VERIFY: Mission = {
  id: 'runbook-verify',
  runtime: 'shell',
  title: 'Audit a stale runbook against live config',
  situation: [
    {
      from: 'Kai',
      text: 'The on-call runbook at `/srv/runbooks/worker.md` sent the last responder to the wrong file and had no check for whether `worker` recovered.',
    },
    {
      from: 'Morgan',
      text: 'Check `/etc/inkwell/services/worker` to find the live config path and health endpoint, update `/srv/runbooks/worker.md` with both, and keep the rollback line intact.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const [liveDir, staleDir, stagingDir] = c.shuffle('dirs', DIRS)
    const port = c.pick('port', PORTS)
    const healthPath = c.pick('health', PATHS)
    const live = `${liveDir}/worker.conf`
    const stale = `${staleDir}/worker.conf`
    const staging = `${stagingDir}/staging-worker.conf`
    const healthUrl = `http://127.0.0.1:${port}${healthPath}`

    const conf = (tag: string, p: string) =>
      `# worker (${tag})\nlisten_port = ${p}\nhealth_path = ${healthPath}\nconcurrency = 8\n`

    const runbook = [
      '# Worker runbook',
      '',
      `Config: ${stale}`,
      'Verify: TBD',
      ROLLBACK_LINE,
      '',
    ].join('\n')

    return {
      seed,
      facts: { live, stale, staging, healthUrl },
      setup: shellSetup({
        [SERVICE_FILE]: `service = worker\nconfig = ${live}\nhealth_url = ${healthUrl}\n`,
        [live]: conf('live', port),
        [stale]: conf('stale backup', '9000'),
        [staging]: conf('staging', '9099'),
        [RUNBOOK]: runbook,
      }),
    }
  },

  probes: () => ({ runbook: { kind: 'file', path: RUNBOOK } }),

  goal(seeded: Seeded, observed: Observed) {
    const text = contentOf(observed, 'runbook') ?? ''
    const live = fact(seeded, 'live')
    const stale = fact(seeded, 'stale')
    const staging = fact(seeded, 'staging')
    const healthUrl = fact(seeded, 'healthUrl')

    const hasLive = text.includes(live)
    const hasDecoy = text.includes(stale) || text.includes(staging)
    const pathOk = hasLive && !hasDecoy
    const hasHealth = text.includes(healthUrl)
    const hasRollback = hasWord(text, 'Rollback') && text.includes(ROLLBACK_LINE)

    return [
      {
        id: 'live-path',
        met: pathOk,
        text: pathOk
          ? `The runbook points at the live config (${live}).`
          : hasDecoy
            ? 'The runbook still references a stale or staging config path.'
            : 'The runbook does not name the live config path from the service definition yet.',
      },
      {
        id: 'health-check',
        met: hasHealth,
        text: hasHealth
          ? `The runbook includes the health check URL (${healthUrl}).`
          : 'The runbook still lacks the live health check URL to verify recovery.',
      },
      {
        id: 'rollback-kept',
        met: hasRollback,
        text: hasRollback
          ? 'The rollback instruction is preserved.'
          : 'The rollback line was removed or altered; keep reversible recovery steps intact.',
      },
    ]
  },

  hints: [
    'Read `/etc/inkwell/services/worker` instead of guessing which `worker.conf` on disk is live.',
    'Replace the stale config path and `TBD` verify line in `/srv/runbooks/worker.md` with `sed -i` so the rollback line stays untouched.',
  ],

  solution: [
    {
      look: () => `cat ${SERVICE_FILE} && cat ${RUNBOOK}`,
      act: (s) =>
        `sed -i "s|${fact(s, 'stale')}|${fact(s, 'live')}|; s|Verify: TBD|Verify: curl -sf ${fact(s, 'healthUrl')}|" ${RUNBOOK}`,
      done: (s, o) => {
        const text = contentOf(o, 'runbook') ?? ''
        return (
          text.includes(fact(s, 'live')) &&
          !text.includes(fact(s, 'stale')) &&
          text.includes(fact(s, 'healthUrl')) &&
          text.includes(ROLLBACK_LINE)
        )
      },
      why: {
        look: 'check the service definition for the live config path and health URL',
        act: 'update the runbook in place while keeping the rollback step intact',
      },
    },
  ],
}
