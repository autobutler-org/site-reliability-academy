import { hash01 } from '../../telemetry/rng'
import { chooser, clock, contentOf, fact, hasWord, series, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const DIR = '/var/log/billing'
const DAY = '2026-12-14'
const CODES = ['BIL-1042', 'BIL-2107', 'BIL-3315', 'BIL-4410', 'BIL-5021', 'BIL-6603', 'BIL-7730']
const LAST_LINE = 20 * 3600 + 30 * 60

const line = (t: number, level: string, text: string) =>
  `${DAY}T${clock(t)}Z ${level} billing ${text}`

type Entry = readonly [number, string]

const gaps = (seed: number, key: string, base: number, spread: number) => (index: number) =>
  base + Math.floor(hash01(`${seed}:${key}:${index}`) * spread)

function billingDay(
  seed: number,
  warning: string,
  real: string,
  from: number,
  to: number
): readonly Entry[] {
  const charges = series(15, LAST_LINE, gaps(seed, 'info', 60, 120)).map((t, i): Entry => [
    t,
    line(t, 'INFO', `charge ok order=${100000 + i} ms=${120 + (i % 7) * 31}`),
  ])
  const retries = series(200, LAST_LINE, gaps(seed, 'warn', 420, 300)).map((t): Entry => [
    t,
    line(t, 'WARN', `code=${warning} ledger write slow, retrying (attempt 2)`),
  ])
  const failures = series(from + 20, to, gaps(seed, 'err', 35, 40)).map((t): Entry => [
    t,
    line(t, 'ERROR', `code=${real} card vault timed out, charge failed`),
  ])
  return [...charges, ...retries, ...failures].sort((a, b) => a[0] - b[0])
}

const joined = (entries: readonly Entry[]) => entries.map(([, text]) => `${text}\n`).join('')

export const LOG_WHAT_BROKE: Mission = {
  id: 'log-what-broke',
  runtime: 'shell',
  title: 'What went wrong at 14:00',
  situation: [
    {
      from: 'Taylor',
      text: "Customers say checkout failed for a while after two o'clock. It's fine now. What happened?",
    },
    {
      from: 'Morgan',
      text: 'Put the error code in the incident notes, `{{notes}}`.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const [warning, real] = c.shuffle('codes', CODES)
    const from = 14 * 3600 + c.int('start', 2, 12) * 60
    const to = from + c.int('length', 15, 25) * 60
    const split = from + c.int('split', 5, 10) * 60
    const incident = `INC-${c.int('incident', 1000, 1999)}`
    const notes = `/srv/incidents/${incident}/notes.txt`

    const day = billingDay(seed, warning, real, from, to)
    const evening = 18 * 3600
    return {
      seed,
      facts: { warning, real, from: clock(from), to: clock(to), incident, notes },
      setup: shellSetup(
        {
          [`${DIR}/billing.log.2`]: joined(day.filter(([t]) => t < split)),
          [`${DIR}/billing.log.1`]: joined(day.filter(([t]) => t >= split && t < evening)),
          [`${DIR}/billing.log`]: joined(day.filter(([t]) => t >= evening)),
          [notes]: `${incident}: checkout failing after 14:00\n\n`,
        },
        [`${DIR}/billing.log.2`]
      ),
    }
  },

  probes: (s) => ({ notes: { kind: 'file', path: fact(s, 'notes') } }),

  goal(seeded: Seeded, observed: Observed) {
    const notes = contentOf(observed, 'notes') ?? ''
    const real = fact(seeded, 'real')
    const warning = fact(seeded, 'warning')
    const named = hasWord(notes, real)
    const blamed = hasWord(notes, warning)
    return [
      {
        id: 'real-error',
        met: named,
        text: named
          ? `The notes name ${real}, the error that started at ${fact(seeded, 'from')}.`
          : "The notes don't name the error that started after two o'clock yet.",
      },
      {
        id: 'not-the-warning',
        met: !blamed,
        text: blamed
          ? `${warning} is in the notes, but it has been retrying all day. It didn't start at two.`
          : "The all-day retry warning isn't blamed.",
      },
    ]
  },

  hints: [
    'Which errors are new around two o’clock, not just common?',
    'Part of the afternoon is in the compressed file. `zcat` reads it; pipe it to `grep`.',
  ],

  solution: [
    {
      look: () =>
        `(zcat ${DIR}/billing.log.2.gz; cat ${DIR}/billing.log.1) | grep T14: | grep -o 'code=[A-Z0-9-]*' | sort | uniq -c`,
      act: (s) => `echo "${fact(s, 'real')}" >> ${fact(s, 'notes')}`,
      done: (s, o) => hasWord(contentOf(o, 'notes') ?? '', fact(s, 'real')),
      why: {
        look: 'count each error code in the two o’clock hour, across both files',
        act: 'the code that only shows up then is the one that broke checkout',
      },
    },
  ],
}
