import {
  entriesOf,
  FREE_NEEDED,
  freeShare,
  linuxSetup,
  named,
  percent,
  processesOf,
} from '../linux'
import { chooser, fact } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const LOGS = '/var/log'
const LIVE = `${LOGS}/billing/billing.log`
const ROTATED = `${LOGS}/billing/billing.log.1`
const BIGGEST = ['live', 'rotated', 'dump'] as const

const dumpName = (seeded: Seeded) => `heapdump-${fact(seeded, 'number')}.hprof`
const spaceFreed = (observed: Observed) => freeShare(observed, 'disk') >= FREE_NEEDED

const removable = (seeded: Seeded, observed: Observed) =>
  [
    ...entriesOf(observed, 'billing')
      .filter((entry) => entry.name === 'billing.log.1')
      .map((entry) => ({ path: ROTATED, size: entry.size })),
    ...entriesOf(observed, 'web')
      .filter((entry) => entry.name === dumpName(seeded))
      .map((entry) => ({ path: `${LOGS}/web/${entry.name}`, size: entry.size })),
  ].sort((a, b) => b.size - a.size)

export const DISK_FULL: Mission = {
  id: 'disk-full',
  runtime: 'linux',
  title: "Find what's eating the disk",
  situation: [
    {
      from: 'PagerDoody',
      text: '`/var/log` on the log box is at 100%. `billing` can’t write its log.',
    },
    {
      from: 'Morgan',
      text: 'Get it at least a quarter free. Billing has to keep running, and keep writing to the log it has.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const biggest = c.pick('biggest', BIGGEST)
    const number = c.int('number', 1000, 9999)
    return { seed, facts: { biggest, number }, setup: linuxSetup('disk-full', { biggest, number }) }
  },

  probes: () => ({
    disk: { kind: 'disk', mount: LOGS },
    processes: { kind: 'processes' },
    billing: { kind: 'dir', path: `${LOGS}/billing` },
    web: { kind: 'dir', path: `${LOGS}/web` },
  }),

  goal(_seeded: Seeded, observed: Observed) {
    const free = freeShare(observed, 'disk')
    const billing = named(processesOf(observed, 'processes'), 'billing')
    const open = billing.flatMap((process) => process.openFiles)
    const onDisk = entriesOf(observed, 'billing').some((entry) => entry.name === 'billing.log')
    const intact = onDisk && open.includes(LIVE)
    return [
      {
        id: 'space',
        met: free >= FREE_NEEDED,
        text:
          free >= FREE_NEEDED
            ? `${percent(free)} of \`/var/log\` is free.`
            : `${percent(free)} of \`/var/log\` is free. It needs 25%.`,
      },
      {
        id: 'running',
        met: billing.length > 0,
        text: billing.length > 0 ? '`billing` is running.' : '`billing` isn’t running any more.',
      },
      {
        id: 'live-log',
        met: intact,
        text: intact
          ? '`billing` is writing to the `billing.log` it had.'
          : open.includes(`${LIVE} (deleted)`)
            ? '`billing` is writing to a `billing.log` that was deleted. The file has no name now, so its space isn’t free and nobody can read it.'
            : onDisk
              ? '`billing` doesn’t have `billing.log` open.'
              : '`billing.log` is gone.',
      },
    ]
  },

  hints: [
    'Which directory under `/var/log` holds the space? Which of its files are still in use?',
    '`du -ah /var/log | sort -h` ranks them. A rotated log or a dump nobody writes to can be removed; the live log can’t.',
  ],

  solution: [
    {
      look: () => `df -h ${LOGS}`,
      done: (_s, o) => spaceFreed(o),
      why: { look: 'df shows how full each filesystem is' },
    },
    {
      look: () => `du -ah ${LOGS} | sort -h | tail -n 6`,
      act: (s, o) => `rm ${removable(s, o)[0]?.path ?? ROTATED}`,
      done: (_s, o) => spaceFreed(o),
      why: {
        look: 'du adds up what each file uses; sort -h puts the biggest last',
        act: 'the biggest file that no running process is writing to',
      },
    },
  ],
}
