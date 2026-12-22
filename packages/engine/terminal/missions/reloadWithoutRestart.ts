import { linuxSetup, named, processesOf } from '../linux'
import { chooser, contentOf, fact } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const ACTIVE = '/run/web/active.conf'
const STARTED = '/var/lib/sra/web-master-start'

const masters = (observed: Observed) => {
  const web = named(processesOf(observed, 'processes'), 'web')
  return web.filter((process) => !web.some((other) => other.pid === process.ppid))
}

const loaded = (seeded: Seeded, observed: Observed) =>
  new RegExp(`^rate_limit_per_min = ${fact(seeded, 'limit')}$`, 'm').test(
    contentOf(observed, 'active') ?? ''
  )

export const RELOAD_WITHOUT_RESTART: Mission = {
  id: 'reload-without-restart',
  runtime: 'linux',
  title: 'Pick up the config, mid-sale',
  situation: [
    {
      from: 'Morgan',
      text: 'We raised web’s rate limit to {{limit}} in `/etc/inkwell/web.conf` for the sale. Get `web` to use it, but don’t restart it: a restart drops everyone’s cart. `web` re-reads its config on `SIGHUP` and writes what it loaded to `/run/web/active.conf`.',
    },
  ],

  seed(seed: number): Seeded {
    const limit = chooser(seed).int('limit', 9, 24) * 100
    return { seed, facts: { limit }, setup: linuxSetup('reload-without-restart', { limit }) }
  },

  probes: () => ({
    active: { kind: 'file', path: ACTIVE },
    started: { kind: 'file', path: STARTED },
    processes: { kind: 'processes' },
  }),

  goal(seeded: Seeded, observed: Observed) {
    const reloaded = loaded(seeded, observed)
    const startedAt = Number((contentOf(observed, 'started') ?? '').trim() || NaN)
    const master = masters(observed)
    const same = master.some((process) => process.startTime === startedAt)
    const backup = named(processesOf(observed, 'processes'), 'backup').length > 0
    return [
      {
        id: 'loaded',
        met: reloaded,
        text: reloaded
          ? `\`web\` is running with a rate limit of ${fact(seeded, 'limit')}.`
          : '`/run/web/active.conf` still shows the old rate limit.',
      },
      {
        id: 'same-process',
        met: same,
        text: same
          ? '`web` is the same process it was: nobody lost a cart.'
          : master.length > 0
            ? '`web` was restarted, and every cart went with the old process.'
            : '`web` isn’t running.',
      },
      {
        id: 'backup',
        met: backup,
        text: backup
          ? 'The nightly `backup` is still running.'
          : 'The nightly `backup` is gone. A signal meant for `web` went to it.',
      },
    ]
  },

  hints: [
    'Which process is web’s master? Is the pidfile in `/run/web.pid` telling the truth?',
    '`ps -eo pid,ppid,args` shows parents. `kill -HUP <pid>` sends `SIGHUP`, which asks this program to re-read its config.',
  ],

  solution: [
    {
      look: () => 'cat /run/web.pid; ps -eo pid,ppid,args | grep -e web -e backup',
      act: (_s, o) => `kill -HUP ${masters(o)[0]?.pid ?? '<pid>'}`,
      done: loaded,
      why: {
        look: 'the pidfile names one process; ps shows which one is really web’s master',
        act: 'SIGHUP to the master, by the pid ps showed, not the one in the pidfile',
      },
    },
  ],
}
