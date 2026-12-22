import { linuxSetup, named, num, processesOf } from '../linux'
import { contentOf } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const CONF = '/etc/conf.d/billing'
const NEEDED = 1024
const LIMIT = 64

const billing = (observed: Observed) => named(processesOf(observed, 'processes'), 'billing')

function configured(observed: Observed): number {
  const match = /^\s*rc_ulimit=["']?[^"'\n#]*-n\s+(\d+|unlimited)/m.exec(
    contentOf(observed, 'conf') ?? ''
  )
  return !match ? 0 : match[1] === 'unlimited' ? Infinity : Number(match[1])
}

const raised = (observed: Observed) =>
  billing(observed).length > 0 && billing(observed).every((process) => process.nofile >= NEEDED)

export const TOO_MANY_OPEN_FILES: Mission = {
  id: 'too-many-open-files',
  runtime: 'linux',
  title: 'Billing hits a limit',
  situation: [
    { from: 'Taylor', text: 'Checkout errors again. Customers can’t pay.' },
    {
      from: 'Morgan',
      text: '`/var/log/billing/billing.log` says `Too many open files`. Give billing room for at least 1024, and make it stick the next time the service starts.',
    },
  ],

  seed: (seed: number): Seeded => ({
    seed,
    facts: { limit: LIMIT },
    setup: linuxSetup('too-many-open-files', {}),
  }),

  probes: () => ({ processes: { kind: 'processes' }, conf: { kind: 'file', path: CONF } }),

  goal(seeded: Seeded, observed: Observed) {
    const running = billing(observed)
    const now = raised(observed)
    const kept = configured(observed) >= NEEDED
    return [
      {
        id: 'running',
        met: now,
        text: now
          ? 'The running `billing` can open 1024 files or more.'
          : running.length > 0
            ? `The running \`billing\` can still only open ${running[0].nofile} files. A limit belongs to a process from the moment it starts.`
            : '`billing` isn’t running.',
      },
      {
        id: 'kept',
        met: kept,
        text: kept
          ? '`/etc/conf.d/billing` sets the limit to 1024 or more, so a restart keeps it.'
          : `\`/etc/conf.d/billing\` still starts billing with a limit under 1024 (it was ${num(seeded, 'limit')}).`,
      },
    ]
  },

  hints: [
    'Limits belong to a process. What are `billing`’s, not your shell’s?',
    '`/proc/<pid>/limits` shows them. The service’s own config, `/etc/conf.d/billing`, sets them when it starts.',
  ],

  solution: [
    {
      look: (_s, o) => `grep 'open files' /proc/${billing(o)[0]?.pid ?? '<pid>'}/limits`,
      act: () => `sed -i 's/^rc_ulimit=.*/rc_ulimit="-n 4096"/' ${CONF}`,
      done: (_s, o) => configured(o) >= NEEDED,
      why: {
        look: 'the limits of the running billing process, not of this shell',
        act: 'the service config sets the limit billing starts with',
      },
    },
    {
      look: () => `cat ${CONF}`,
      act: () => 'rc-service billing restart',
      done: (_s, o) => raised(o),
      why: {
        look: 'the limit the next start will use',
        act: 'a running process keeps the limit it started with, so start a new one',
      },
    },
  ],
}
