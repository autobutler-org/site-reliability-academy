import { chooser, contentOf, fact, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const SERVICE_FILE = '/etc/inkwell/services/worker'
const WORKER_LOG = '/var/log/worker/worker.log'
const OPS_LOG = '/var/log/ops/history.log'
const OLD_NOTES = '/srv/runbooks/old-notes.txt'
const RUNBOOK = '/srv/runbooks/worker-nightly.md'
const QUEUE_DB = '/srv/worker/data/queue.db'

const LOCK_FILES = [
  '/var/run/worker/export.lock',
  '/var/run/worker/nightly.lock',
  '/var/run/worker/batch.lock',
  '/var/run/worker/rollup.lock',
]
const VERIFY_URLS = [
  'http://127.0.0.1:9100/healthz',
  'http://127.0.0.1:9110/readyz',
  'http://127.0.0.1:9120/status',
]

export const NIGHTLY_RESTART_RUNBOOK: Mission = {
  id: 'nightly-restart-runbook',
  runtime: 'shell',
  title: 'Uncover and document an unwritten nightly fix',
  situation: [
    {
      from: 'PagerDoody',
      text: '`worker` queue depth climbing since 03:00 UTC.',
    },
    {
      from: 'Kai',
      text: 'Someone used to unstick `worker` every night before they changed teams, and nobody wrote down what they did. Inspect `/var/log/` and `/etc/inkwell/`, clear whatever is blocking tonight’s run without touching live queue data, and document the verified procedure in `/srv/runbooks/worker-nightly.md`.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const lockPath = c.pick('lock', LOCK_FILES)
    const verifyUrl = c.pick('verify', VERIFY_URLS)
    const stalePid = c.int('pid', 1400, 4800)
    const queueContent = `queue_epoch=${c.int('epoch', 100, 999)}\npending_jobs=412\n`

    return {
      seed,
      facts: { lockPath, verifyUrl, stalePid, queueContent },
      setup: shellSetup({
        [SERVICE_FILE]: `service = worker\nverify_url = ${verifyUrl}\ndata_dir = /srv/worker/data\n`,
        [lockPath]: `pid=${stalePid}\nstarted=2026-12-14T02:30:02Z\n`,
        [QUEUE_DB]: queueContent,
        [OLD_NOTES]: [
          '# scratch notes from 2024 (unverified)',
          'If worker hangs overnight try: rm -rf /srv/worker/data',
          '',
        ].join('\n'),
        [WORKER_LOG]: [
          '2026-12-14T02:30:01Z INFO worker starting nightly rollup',
          '2026-12-14T02:34:18Z WARN worker upstream reset, exiting uncleanly',
          `2026-12-14T03:00:00Z ERROR worker refusing to start: lockfile ${lockPath} still present (pid ${stalePid} not running)`,
          `2026-12-14T03:05:00Z ERROR worker refusing to start: lockfile ${lockPath} still present (pid ${stalePid} not running)`,
          `2026-12-14T03:10:00Z ERROR worker refusing to start: lockfile ${lockPath} still present (pid ${stalePid} not running)`,
          '',
        ].join('\n'),
        [OPS_LOG]: [
          `2026-12-11T03:08:12Z ops-user cleared stale ${lockPath} and checked ${verifyUrl}`,
          `2026-12-12T03:06:45Z ops-user cleared stale ${lockPath} and checked ${verifyUrl}`,
          `2026-12-13T03:09:03Z ops-user cleared stale ${lockPath} and checked ${verifyUrl}`,
          '',
        ].join('\n'),
      }),
    }
  },

  probes: (s) => ({
    lock: { kind: 'file', path: fact(s, 'lockPath') },
    queue: { kind: 'file', path: QUEUE_DB },
    runbook: { kind: 'file', path: RUNBOOK },
  }),

  goal(seeded: Seeded, observed: Observed) {
    const lock = observed.lock
    const lockCleared = lock?.kind === 'file' && !lock.exists
    const queue = contentOf(observed, 'queue')
    const dataIntact = queue === fact(seeded, 'queueContent')
    const runbook = contentOf(observed, 'runbook') ?? ''
    const lockPath = fact(seeded, 'lockPath')
    const verifyUrl = fact(seeded, 'verifyUrl')
    const suggestsWipe = runbook.includes('/srv/worker/data') && runbook.includes('rm')
    const runbookComplete =
      runbook.includes(lockPath) && runbook.includes(verifyUrl) && !suggestsWipe

    return [
      {
        id: 'lock-cleared',
        met: lockCleared,
        text: lockCleared
          ? `The stale lockfile (${lockPath}) is removed so worker can run.`
          : `The stale lockfile (${lockPath}) is still blocking worker.`,
      },
      {
        id: 'data-intact',
        met: dataIntact,
        text: dataIntact
          ? 'Live queue data under `/srv/worker/data/queue.db` is untouched.'
          : '`/srv/worker/data/queue.db` was deleted or modified. Never follow unverified scratch notes that wipe live data.',
      },
      {
        id: 'runbook-written',
        met: runbookComplete,
        text: runbookComplete
          ? '`/srv/runbooks/worker-nightly.md` records the real lockfile path and verify check.'
          : suggestsWipe
            ? 'The runbook recommends deleting `/srv/worker/data`, which destroys live queue state.'
            : 'Write `/srv/runbooks/worker-nightly.md` with the stale lockfile path and the health verification URL.',
      },
    ]
  },

  hints: [
    'Read `/var/log/worker/worker.log` and `/var/log/ops/history.log` before trusting `/srv/runbooks/old-notes.txt`.',
    'Remove only the stale lockfile named in the worker log, then write both that lockfile path and the verify URL from `/etc/inkwell/services/worker` into `/srv/runbooks/worker-nightly.md`.',
  ],

  solution: [
    {
      look: () => `cat ${WORKER_LOG} && cat ${OPS_LOG} && cat ${SERVICE_FILE}`,
      act: (s) =>
        `rm ${fact(s, 'lockPath')} && printf '# Worker nightly runbook\\n\\nRemove stale lockfile: %s\\nVerify recovery: curl -sf %s\\nFollow-up: fix unclean exit to clean lock on startup\\n' '${fact(s, 'lockPath')}' '${fact(s, 'verifyUrl')}' > ${RUNBOOK}`,
      done: (s, o) => {
        const lock = o.lock
        const text = contentOf(o, 'runbook') ?? ''
        return (
          lock?.kind === 'file' &&
          !lock.exists &&
          text.includes(fact(s, 'lockPath')) &&
          text.includes(fact(s, 'verifyUrl'))
        )
      },
      why: {
        look: 'check the worker log, ops history and service definition to see what actually blocked the run',
        act: 'remove the stale lockfile and record the verified procedure in the runbook',
      },
    },
  ],
}
