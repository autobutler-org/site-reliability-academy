import { chooser, contentOf, fact, seededFiles, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const LIVE = '/etc/inkwell/web.conf'
const BACKUP = '/srv/backup/web.conf'

const BREAKABLE: Readonly<Record<string, readonly string[]>> = {
  db_host: ['pg-web-primary.inkwell.internal', 'db-web-1.inkwell.internal'],
  cache_host: ['redis-web.inkwell.internal', 'cache-1.inkwell.internal'],
  billing_host: ['billing.inkwell.internal', 'billing-api.inkwell.internal'],
  session_store: ['sessions-1.inkwell.internal', 'kv-sessions.inkwell.internal'],
}

// cspell:disable -- the typos are the point
const TYPOS: readonly ((value: string) => string)[] = [
  (v) => v.replace('inkwell', 'inkwel'),
  (v) => v.replace('.internal', '.interal'),
  (v) => v.replace(/^[a-z]+/, (word) => `${word.slice(0, -2)}${word.at(-1)}${word.at(-2)}`),
  (v) => v.replace('inkwell', 'inkwell-staging'),
]
// cspell:enable

const keyOf = (line: string) => line.split('=')[0].trim()
const valueOf = (lines: readonly string[], key: string) => {
  const line = lines.find((candidate) => keyOf(candidate) === key)
  return line?.slice(line.indexOf('=') + 1).trim()
}
const linesOf = (text: string) => text.replace(/\n$/, '').split('\n')

export const CONFIG_BAD_LINE: Mission = {
  id: 'config-bad-line',
  runtime: 'shell',
  title: 'Fix the one bad line',
  situation: [
    { from: 'PagerDoody', text: '`web` error rate high since this morning’s deploy.' },
    {
      from: 'Kai',
      text: 'The deploy changed `/etc/inkwell/web.conf`. Last night’s copy is in `/srv/backup/`. Put back whatever broke it, but keep the version bump, we need that.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const key = c.pick('key', Object.keys(BREAKABLE))
    const good = c.pick('good', BREAKABLE[key])
    const bad = c.pick('typo', TYPOS)(good)
    const minor = c.int('minor', 10, 30)
    const before = `4.${minor}.${c.int('patch', 0, 9)}`
    const after = `4.${minor + 1}.0`

    const conf = (values: Record<string, string>) =>
      [
        '# web: the storefront',
        `version = ${values.version}`,
        'port = 8080',
        'workers = 4',
        ...Object.keys(BREAKABLE).map((name) => `${name} = ${values[name]}`),
        'rate_limit_per_min = 600',
        'log_level = info',
        '',
      ].join('\n')
    const lastNight = Object.fromEntries(
      Object.entries(BREAKABLE).map(([name, options]) => [name, name === key ? good : options[0]])
    )

    return {
      seed,
      facts: { key, good, bad, before, after },
      setup: shellSetup({
        [BACKUP]: conf({ ...lastNight, version: before }),
        [LIVE]: conf({ ...lastNight, [key]: bad, version: after }),
      }),
    }
  },

  probes: () => ({ live: { kind: 'file', path: LIVE } }),

  goal(seeded: Seeded, observed: Observed) {
    const text = contentOf(observed, 'live')
    const live = text === undefined ? [] : linesOf(text)
    const key = fact(seeded, 'key')
    const fixed = valueOf(live, key) === fact(seeded, 'good')
    const bumped = valueOf(live, 'version') === fact(seeded, 'after')
    const seededLive = linesOf(seededFiles(seeded)[LIVE])
    const others = (lines: string[]) =>
      lines.filter((line) => ![key, 'version'].includes(keyOf(line))).join('\n')
    const untouched = text !== undefined && others(live) === others(seededLive)
    return [
      {
        id: 'fixed',
        met: fixed,
        text: fixed
          ? `\`${key}\` is back to last night’s value.`
          : 'The line the deploy broke is still broken.',
      },
      {
        id: 'version',
        met: bumped,
        text: bumped
          ? `The version bump to ${fact(seeded, 'after')} is kept.`
          : `The version isn’t ${fact(seeded, 'after')} any more, and the release needs that bump.`,
      },
      {
        id: 'rest',
        met: untouched,
        text: untouched
          ? 'Nothing else changed.'
          : text === undefined
            ? '`web.conf` is missing.'
            : 'Other lines changed too. Only the broken one should.',
      },
    ]
  },

  hints: [
    'How many lines changed? Which one did the deploy mean to change?',
    "`diff` shows both lines. `sed -i 's/old/new/' file` changes one.",
  ],

  solution: [
    {
      look: () => `diff ${BACKUP} ${LIVE}`,
      act: (s) =>
        `sed -i 's/^${fact(s, 'key')} = .*/${fact(s, 'key')} = ${fact(s, 'good')}/' ${LIVE}`,
      done: (s, o) =>
        valueOf(linesOf(contentOf(o, 'live') ?? ''), fact(s, 'key')) === fact(s, 'good'),
      why: {
        look: 'diff shows every line the deploy changed',
        act: 'put back only the line that broke web; the version bump stays',
      },
    },
  ],
}
