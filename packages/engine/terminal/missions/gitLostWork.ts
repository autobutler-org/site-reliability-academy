import { commitOf, linuxSetup, sets, shownOf } from '../linux'
import { chooser, contentOf, fact } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const WORK = '/srv/work/web'
const ORIGIN = '/srv/git/web.git'
const RECORDS = '/var/lib/sra/git-lost-work'
const LOST = [
  { key: 'WINDOW_SECONDS', fact: 'window' },
  { key: 'BURST', fact: 'burst' },
  { key: 'PER_MINUTE', fact: 'per_minute' },
]

const found = (seeded: Seeded, observed: Observed) =>
  LOST.filter((line) => sets(shownOf(observed, 'limits'), line.key, fact(seeded, line.fact))).length

const recovered = (seeded: Seeded, observed: Observed) => found(seeded, observed) === LOST.length

const inRepo = (command: string) => `cd ${WORK} && ${command}`

export const GIT_LOST_WORK: Mission = {
  id: 'git-lost-work',
  runtime: 'linux',
  title: 'Get Alex’s afternoon back',
  situation: [
    {
      from: 'Alex',
      text: 'I ran `git reset --hard` on my `rate-limiter` branch and lost the afternoon: three commits, never pushed. It’s `/srv/work/web` on the dev box. Is it gone?',
    },
    { from: 'Kai', text: 'Probably not. Leave `main` where it is while you look.' },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const facts = {
      window: c.pick('window', [30, 60]),
      burst: c.pick('burst', [10, 20]),
      per_minute: c.pick('per_minute', [300, 600]),
    }
    return { seed, facts, setup: linuxSetup('git-lost-work', facts) }
  },

  probes: (seeded: Seeded) => ({
    limits: { kind: 'gitShow', repo: WORK, ref: 'rate-limiter', path: 'app/limits.py' },
    experiment: { kind: 'gitShow', repo: WORK, ref: 'rate-limiter', path: 'app/bucket.py' },
    main: { kind: 'gitRef', repo: WORK, ref: 'main' },
    start: { kind: 'gitRef', repo: ORIGIN, ref: 'refs/sra/main' },
    lost: {
      kind: 'file',
      path: `${RECORDS}/${LOST.map((line) => fact(seeded, line.fact)).join('-')}/lost`,
    },
  }),

  goal(seeded: Seeded, observed: Observed) {
    const count = found(seeded, observed)
    const back = count === LOST.length
    const main = commitOf(observed, 'main')
    const untouched = main !== null && main === commitOf(observed, 'start')
    return [
      {
        id: 'recovered',
        met: back,
        text: back
          ? 'The afternoon’s three commits are on `rate-limiter` again.'
          : shownOf(observed, 'experiment') !== null
            ? '`rate-limiter` has the token-bucket experiment Alex dropped on purpose yesterday, not this afternoon’s work.'
            : count > 0
              ? `\`rate-limiter\` has the work of ${count} of the afternoon’s three commits.`
              : 'The afternoon’s work isn’t on `rate-limiter`.',
      },
      {
        id: 'main',
        met: untouched,
        text: untouched
          ? '`main` is where it was.'
          : '`main` isn’t where it was. The afternoon’s work belongs on `rate-limiter`.',
      },
    ]
  },

  hints: [
    'Commits you reset away aren’t deleted straight away. Where does Git remember where a branch used to point?',
    '`git reflog --date=iso rate-limiter` lists where the branch has been, and when. Two of the entries are resets: the times and the messages say which is this afternoon’s.',
  ],

  solution: [
    {
      look: () => inRepo('git --no-pager log --oneline -4 rate-limiter'),
      done: recovered,
      why: {
        look: 'what the branch has now; --no-pager prints it here, not in less',
      },
    },
    {
      look: () => inRepo('git --no-pager reflog --date=iso rate-limiter'),
      act: (_s, o) =>
        inRepo(
          `git checkout rate-limiter && git reset --hard ${contentOf(o, 'lost')?.trim() || '<commit>'}`
        ),
      done: recovered,
      why: {
        look: 'everywhere the branch has pointed; the commit under this afternoon’s reset is the lost one',
        act: 'point the branch back at the last commit before that reset',
      },
    },
  ],
}
