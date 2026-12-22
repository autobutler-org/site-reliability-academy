import {
  entriesOf,
  FREE_NEEDED,
  freeShare,
  linuxSetup,
  named,
  percent,
  processesOf,
} from '../linux'
import { chooser } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const LOGS = '/var/log'
const NAMES = ['debug.log', 'debug-checkout.log', 'trace.log', 'verbose.log', 'debug-cart.log']

const spaceFreed = (observed: Observed) => freeShare(observed, 'disk') >= FREE_NEEDED

export const DISK_STILL_FULL: Mission = {
  id: 'disk-still-full',
  runtime: 'linux',
  title: "The space didn't come back",
  situation: [
    {
      from: 'Alex',
      text: 'I deleted web’s huge `{{name}}` from `/var/log/web` an hour ago, but `df` still says `/var/log` is nearly full. Did I break the disk?',
    },
    {
      from: 'Morgan',
      text: 'You didn’t. Let’s find where the space went and get a quarter of it back. `web` should be up when we’re done.',
    },
  ],

  seed(seed: number): Seeded {
    const name = chooser(seed).pick('name', NAMES)
    return { seed, facts: { name }, setup: linuxSetup('disk-still-full', { name }) }
  },

  probes: () => ({
    disk: { kind: 'disk', mount: LOGS },
    processes: { kind: 'processes' },
    web: { kind: 'dir', path: `${LOGS}/web` },
  }),

  goal(_seeded: Seeded, observed: Observed) {
    const free = freeShare(observed, 'disk')
    const running = named(processesOf(observed, 'processes'), 'web').length > 0
    const logged = entriesOf(observed, 'web').some((entry) => entry.name === 'web.log')
    return [
      {
        id: 'space',
        met: free >= FREE_NEEDED,
        text:
          free >= FREE_NEEDED
            ? `${percent(free)} of \`/var/log\` is free.`
            : `${percent(free)} of \`/var/log\` is free. It needs 25%, and there is no big file left to delete.`,
      },
      {
        id: 'running',
        met: running,
        text: running ? '`web` is running.' : '`web` isn’t running.',
      },
      {
        id: 'log',
        met: logged,
        text: logged
          ? '`web.log` is where it was.'
          : '`/var/log/web/web.log` is gone, and `web` needs somewhere to log.',
      },
    ]
  },

  hints: [
    '`du` adds up files that have names. `df` counts space in use. What uses space without a name?',
    'A deleted file stays on disk while a process has it open. `lsof +L1` lists them. The process can let go of it (a restart does that), or the file can be emptied through `/proc/<pid>/fd/<n>`.',
  ],

  solution: [
    {
      look: () => `df -h ${LOGS}; du -sh ${LOGS}`,
      done: (_s, o) => spaceFreed(o),
      why: { look: 'df counts space in use; du adds up the files it can find. They disagree' },
    },
    {
      look: () => 'lsof +L1',
      act: () => 'rc-service web restart',
      done: (_s, o) => spaceFreed(o),
      why: {
        look: 'lsof +L1 lists open files that have no name left: deleted, but still held',
        act: 'a restart makes web close the deleted file, and only then is its space free',
      },
    },
  ],
}
