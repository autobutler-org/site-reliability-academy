import { hash01 } from '../../telemetry/rng'
import { chooser, clock, contentOf, fact, hasWord, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const LOG_PATH = '/var/log/gateway/access.log'
const REPORT_PATH = '/srv/reports/top-errors.txt'
const DAY = '2026-12-14'

const ENDPOINTS = [
  '/api/v2/checkout',
  '/api/v2/export',
  '/api/v2/invoices',
  '/api/v2/documents',
  '/api/v2/search',
]
const DECOY_404_PATH = '/legacy/favicon-old.ico'

type Row = readonly [number, string]

export const LOG_AGGREGATE_TOP: Mission = {
  id: 'log-aggregate-top',
  runtime: 'shell',
  title: 'Aggregate a high-volume gateway log',
  situation: [
    {
      from: 'Morgan',
      text: 'Gateway 5xx errors jumped in the last hour. `/var/log/gateway/access.log` has hundreds of lines — aggregate it and write the endpoint with the most 5xx responses and its exact 5xx count into `/srv/reports/top-errors.txt`.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const [winner, runnerUp, third, quiet] = c.shuffle('endpoints', ENDPOINTS)
    const winnerCount = c.int('winnerCount', 34, 48)
    const runnerUpCount = c.int('runnerUpCount', 12, 22)
    const thirdCount = c.int('thirdCount', 4, 9)
    const decoy404Count = winnerCount + c.int('decoyExtra', 25, 40)
    const okCount = 180

    const startSec = 15 * 3600
    const rows: Row[] = []

    const pushRow = (key: string, index: number, path: string, status: number) => {
      const offset = Math.floor(hash01(`${seed}:${key}:${index}`) * 3590)
      const t = startSec + offset
      const ms = 18 + Math.floor(hash01(`${seed}:${key}:ms:${index}`) * 420)
      rows.push([
        t,
        `${DAY}T${clock(t)}Z gateway method=POST path=${path} status=${status} ms=${ms}`,
      ])
    }

    for (let i = 0; i < okCount; i += 1) {
      const ep = ENDPOINTS[i % ENDPOINTS.length]
      pushRow('ok', i, ep, 200)
    }
    for (let i = 0; i < decoy404Count; i += 1) {
      pushRow('404', i, DECOY_404_PATH, 404)
    }
    for (let i = 0; i < winnerCount; i += 1) {
      pushRow('win', i, winner, i % 3 === 0 ? 502 : 500)
    }
    for (let i = 0; i < runnerUpCount; i += 1) {
      pushRow('run', i, runnerUp, 503)
    }
    for (let i = 0; i < thirdCount; i += 1) {
      pushRow('third', i, third, 500)
    }
    pushRow('quiet', 0, quiet, 200)

    const logContent = rows
      .sort((a, b) => a[0] - b[0])
      .map(([, text]) => `${text}\n`)
      .join('')

    return {
      seed,
      facts: {
        winner,
        winnerCount,
        runnerUp,
        decoy: DECOY_404_PATH,
        decoy404Count,
      },
      setup: shellSetup({
        [LOG_PATH]: logContent,
        [REPORT_PATH]: '# Top 5xx endpoint and count\n',
      }),
    }
  },

  probes: () => ({ report: { kind: 'file', path: REPORT_PATH } }),

  goal(seeded: Seeded, observed: Observed) {
    const text = contentOf(observed, 'report') ?? ''
    const winner = fact(seeded, 'winner')
    const count = fact(seeded, 'winnerCount')
    const decoy = fact(seeded, 'decoy')

    const namedWinner = text.includes(winner)
    const namedCount = hasWord(text, count)
    const blamedDecoy = text.includes(decoy)

    return [
      {
        id: 'top-endpoint',
        met: namedWinner,
        text: namedWinner
          ? `The report identifies ${winner} as the top 5xx endpoint.`
          : 'The report does not name the endpoint with the highest 5xx count yet.',
      },
      {
        id: 'exact-count',
        met: namedCount,
        text: namedCount
          ? `The report records the exact 5xx count (${count}).`
          : 'The report does not include the exact 5xx count for the top endpoint yet.',
      },
      {
        id: 'not-404-decoy',
        met: !blamedDecoy,
        text: blamedDecoy
          ? `${decoy} returned 404s, not 5xx server errors; filter for 5xx before counting.`
          : 'Noisy 404 traffic is not confused with server errors.',
      },
    ]
  },

  hints: [
    'Filter for `status=5` first so 404 client misses do not dominate your top counts.',
    'Pipe `grep "status=5" /var/log/gateway/access.log` through `awk` or `cut`, then `sort | uniq -c | sort -nr`.',
  ],

  solution: [
    {
      look: () =>
        `grep 'status=5' ${LOG_PATH} | awk '{for (i=1;i<=NF;i++) if ($i ~ /^path=/) print substr($i,6)}' | sort | uniq -c | sort -nr`,
      act: (s) => `echo "${fact(s, 'winner')} ${fact(s, 'winnerCount')}" >> ${REPORT_PATH}`,
      done: (s, o) => {
        const text = contentOf(o, 'report') ?? ''
        return text.includes(fact(s, 'winner')) && hasWord(text, fact(s, 'winnerCount'))
      },
      why: {
        look: 'filter to 5xx lines and count responses per endpoint',
        act: 'record the top 5xx endpoint and its exact count in the report',
      },
    },
  ],
}
