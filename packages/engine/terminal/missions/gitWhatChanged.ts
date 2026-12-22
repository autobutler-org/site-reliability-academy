import { commitOf, isAncestor, linuxSetup, sets, shownOf } from '../linux'
import { chooser, fact } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const WORK = '/srv/inkwell-config'
const ORIGIN = '/srv/git/inkwell-config.git'
const TIMEOUT = 'upstream_timeout_ms'
const TIMEOUTS = [4000, 5000, 6000, 8000]
const FLAGS = ['gift_cards', 'saved_carts', 'express_checkout']

const restored = (seeded: Seeded, observed: Observed, probe: string) =>
  sets(shownOf(observed, probe), TIMEOUT, fact(seeded, 'old'))

const shipped = (seeded: Seeded, observed: Observed) => restored(seeded, observed, 'shipped')

const fixed = (seeded: Seeded, observed: Observed) =>
  shipped(seeded, observed) || restored(seeded, observed, 'local')

const change = (observed: Observed) => commitOf(observed, 'change')?.slice(0, 7) ?? '<commit>'

const inRepo = (command: string) => `cd ${WORK} && ${command}`

export const GIT_WHAT_CHANGED: Mission = {
  id: 'git-what-changed',
  runtime: 'linux',
  title: 'Find the change and revert it',
  situation: [
    { from: 'PagerDoody', text: 'Checkout latency has been high since about 10:40.' },
    {
      from: 'Morgan',
      text: 'What changed? The config is a Git repository, `/srv/inkwell-config`, and the services run whatever is on `main` at `origin`. Sales needs `{{flag}}` on today, so that one stays.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const old = c.pick('old', TIMEOUTS)
    const flag = c.pick('flag', FLAGS)
    return {
      seed,
      facts: { old, bad: old / 10, flag },
      setup: linuxSetup('git-what-changed', { old, flag }),
    }
  },

  probes: () => ({
    shipped: { kind: 'gitShow', repo: ORIGIN, ref: 'main', path: 'billing.conf' },
    flags: { kind: 'gitShow', repo: ORIGIN, ref: 'main', path: 'flags.conf' },
    kept: { kind: 'gitIsAncestor', repo: ORIGIN, ancestor: 'refs/sra/start', descendant: 'main' },
    local: { kind: 'gitShow', repo: WORK, ref: 'HEAD', path: 'billing.conf' },
    change: { kind: 'gitRef', repo: ORIGIN, ref: 'refs/sra/change' },
  }),

  goal(seeded: Seeded, observed: Observed) {
    const flag = fact(seeded, 'flag')
    const timeout = shipped(seeded, observed)
    const flagOn = sets(shownOf(observed, 'flags'), flag, 'on')
    const kept = isAncestor(observed, 'kept')
    return [
      {
        id: 'timeout',
        met: timeout,
        text: timeout
          ? `On \`origin\`, \`billing\` waits ${fact(seeded, 'old')} ms for payments again.`
          : fixed(seeded, observed)
            ? 'The fix is in your repository, but `origin` doesn’t have it. Nothing ships until it’s pushed.'
            : 'Checkout is still slow: the change that caused it is still on `main` at `origin`.',
      },
      {
        id: 'flag',
        met: flagOn,
        text: flagOn
          ? `\`${flag}\` is still on.`
          : `\`${flag}\` is off on \`origin\`. Undo the one change that hurt, not everything after it.`,
      },
      {
        id: 'history',
        met: kept,
        text: kept
          ? 'Every commit that was on `origin` is still there.'
          : '`main` at `origin` no longer contains the commits it had. History was rewritten, and every other clone now disagrees with it.',
      },
    ]
  },

  hints: [
    'What changed shortly before 10:40, and in which file? A commit’s message doesn’t have to say everything the commit did.',
    '`git log -p --since=09:00` shows each commit’s diff (`q` leaves the pager). `git revert <commit>` adds a commit that undoes that one and keeps the rest, and `git push` ships it.',
  ],

  solution: [
    {
      look: () => inRepo("git --no-pager log --since=09:00 --date=iso --format='%h %ad %an: %s'"),
      done: fixed,
      why: {
        look: 'this morning’s commits, newest first; --no-pager prints them here, not in less',
      },
    },
    {
      look: (_s, o) => inRepo(`git --no-pager show ${change(o)}`),
      act: (_s, o) => inRepo(`git revert --no-edit ${change(o)}`),
      done: fixed,
      why: {
        look: 'everything that commit did: the tidy-up changed a value too',
        act: 'a new commit that undoes that one and keeps every commit after it',
      },
    },
    {
      look: () => inRepo('git status -sb'),
      act: () => inRepo('git push origin main'),
      done: shipped,
      why: {
        look: 'main is one commit ahead of origin: the revert is only here',
        act: 'push it, so origin has the fix',
      },
    },
  ],
}
