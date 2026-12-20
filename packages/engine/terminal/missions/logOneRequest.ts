import { hash01 } from '../../telemetry/rng'
import { chooser, clock, contentOf, fact, hasWord, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const DAY = '2026-12-14'

type Service = 'web' | 'billing' | 'payments'

const LOGS: Readonly<Record<Service, string>> = {
  web: '/var/log/web/access.log',
  billing: '/var/log/billing/billing.log',
  payments: '/var/log/payments/payments.log',
}

const requestId = (seed: number, i: number) =>
  `req-${Math.floor(hash01(`${seed}:req:${i}`) * 36 ** 6)
    .toString(36)
    .padStart(6, '0')}`

interface Request {
  readonly id: string
  readonly account: string
  readonly at: number
  readonly failsIn?: 'billing' | 'payments'
}

function linesFor(r: Request): Readonly<Record<Service, readonly string[]>> {
  const t = (offset: number) => `${DAY}T${clock(r.at + offset)}Z`
  const billingOutcome =
    r.failsIn === 'billing'
      ? `${t(1)} ERROR billing req=${r.id} ledger lock wait timed out, charge aborted`
      : r.failsIn
        ? `${t(1)} WARN billing req=${r.id} upstream call failed, returning error`
        : `${t(1)} INFO billing req=${r.id} charge ok`
  const payments =
    r.failsIn === 'payments'
      ? [`${t(0)} ERROR payments req=${r.id} card captured but confirmation write failed`]
      : r.failsIn === 'billing'
        ? []
        : [`${t(0)} INFO payments req=${r.id} card captured`]
  return {
    web: [
      `${t(1)} INFO web req=${r.id} account=${r.account} POST /checkout status=${r.failsIn ? 502 : 200}`,
    ],
    billing: [`${t(0)} INFO billing req=${r.id} charge started`, billingOutcome],
    payments,
  }
}

export const LOG_ONE_REQUEST: Mission = {
  id: 'log-one-request',
  runtime: 'shell',
  title: 'Follow one checkout',
  situation: [
    {
      from: 'Taylor',
      text: 'Forwarding a complaint: "Account `{{account}}` says they were charged but got an error page."',
    },
    {
      from: 'Morgan',
      text: 'Find which service failed their request. Put the request ID and the service in the incident notes, `{{notes}}`.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const accountNumber = c.int('account', 10000, 99999)
    const account = `acct-${accountNumber}`
    const failing = c.pick('failing', ['billing', 'payments'] as const)
    const incident = `INC-${c.int('incident', 2000, 2999)}`
    const notes = `/srv/incidents/${incident}/notes.txt`
    const [first, failed, last] = [c.int('first', 9, 11), c.int('failed', 13, 15), 17].map(
      (hour) => hour * 3600 + c.int(`minute:${hour}`, 0, 3599)
    )
    const requests: readonly Request[] = Array.from({ length: 120 }, (_, i) => {
      const other = c.int(`other:${i}`, 10000, 99998)
      return {
        id: requestId(seed, i),
        account: `acct-${other >= accountNumber ? other + 1 : other}`,
        at: 8 * 3600 + i * 290 + c.int(`jitter:${i}`, 0, 200),
        failsIn: i % 23 === 7 ? (i % 2 ? 'billing' : 'payments') : undefined,
      }
    })
    const mine: readonly Request[] = [
      { id: requestId(seed, 1000), account, at: first },
      { id: requestId(seed, 1001), account, at: failed, failsIn: failing },
      { id: requestId(seed, 1002), account, at: last },
    ]
    const all = [...requests, ...mine].sort((a, b) => a.at - b.at).map(linesFor)
    const logFor = (service: Service) =>
      all
        .flatMap((lines) => lines[service])
        .map((text) => `${text}\n`)
        .join('')

    return {
      seed,
      facts: {
        account,
        failing,
        request: mine[1].id,
        others: `${mine[0].id} ${mine[2].id}`,
        incident,
        notes,
      },
      setup: shellSetup({
        [LOGS.web]: logFor('web'),
        [LOGS.billing]: logFor('billing'),
        [LOGS.payments]: logFor('payments'),
        [notes]: `${incident}: customer charged, saw an error page\n\n`,
      }),
    }
  },

  probes: (s) => ({ notes: { kind: 'file', path: fact(s, 'notes') } }),

  goal(seeded: Seeded, observed: Observed) {
    const notes = contentOf(observed, 'notes') ?? ''
    const request = fact(seeded, 'request')
    const failing = fact(seeded, 'failing')
    const wrongRequest = fact(seeded, 'others')
      .split(' ')
      .find((id) => hasWord(notes, id))
    const hasRequest = hasWord(notes, request)
    const hasService = hasWord(notes, failing)
    return [
      {
        id: 'request',
        met: hasRequest,
        text: hasRequest
          ? `The notes have the failing request, ${request}.`
          : wrongRequest
            ? `${wrongRequest} is one of their requests that worked. Which one failed?`
            : "The notes don't have the failing request's ID yet.",
      },
      {
        id: 'service',
        met: hasService,
        text: hasService
          ? `The notes name ${failing}, where the request failed.`
          : hasWord(notes, 'web')
            ? 'Web only passed the error on. Which service logged the failure itself?'
            : "The notes don't name the service that failed it yet.",
      },
    ]
  },

  hints: [
    'The account has more than one request. Which one failed, and what’s its request ID?',
    'Every service logs the same request ID. `grep -r` that ID across `/var/log`.',
  ],

  solution: [
    {
      look: (s) => `grep -r ${fact(s, 'account')} /var/log`,
      done: (s, o) => hasWord(contentOf(o, 'notes') ?? '', fact(s, 'request')),
      why: { look: 'every request the account made, and how each one ended' },
    },
    {
      look: (s) => `grep -r ${fact(s, 'request')} /var/log`,
      act: (s) =>
        `echo "${fact(s, 'request')} failed in ${fact(s, 'failing')}" >> ${fact(s, 'notes')}`,
      done: (s, o) => {
        const notes = contentOf(o, 'notes') ?? ''
        return hasWord(notes, fact(s, 'request')) && hasWord(notes, fact(s, 'failing'))
      },
      why: {
        look: 'follow the failed one through every service’s log',
        act: 'the service that logged the error itself is where it failed',
      },
    },
  ],
}
