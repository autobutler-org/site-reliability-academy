import { chooser, contentOf, fact, HOME, seededFiles, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const HANDOFF = `${HOME}/handoff/billing.conf`

interface BillingValues {
  readonly port: number
  readonly db: string
  readonly timeout: number
  readonly note: string
}

function billingConf(values: BillingValues) {
  return [
    `# billing: ${values.note}`,
    `port = ${values.port}`,
    `db_host = ${values.db}.inkwell.internal`,
    `upstream_timeout_ms = ${values.timeout}`,
    'currency = USD',
    '',
  ].join('\n')
}

export const CONFIG_HUNT: Mission = {
  id: 'config-hunt',
  runtime: 'shell',
  title: 'Find the real config',
  situation: [
    {
      from: 'Kai',
      text: "Billing's config moved in the reorg and nobody wrote down where. Can you put a copy in `~/handoff/` so the night shift has it?",
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const team = c.pick('team', ['ledger', 'money', 'checkout', 'revenue'])
    const release = c.pick('release', ['current', 'live', 'prod', 'active'])
    const db = c.pick('db', ['pg-billing-1', 'pg-billing-2', 'db-ledger-3', 'pg-money-1'])
    const port = c.int('port', 8400, 8499)
    const timeout = c.int('timeout', 20, 40) * 100

    const live = `/srv/${team}/billing/${release}/billing.conf`
    const staging = `/srv/${team}/staging/billing/billing.conf`
    const bak = `${live}.bak`
    const old = '/etc/inkwell/billing.conf.old'

    return {
      seed,
      facts: { live, staging, bak, old, port, timeout },
      setup: shellSetup({
        '/etc/inkwell/services/billing': `# Which config file billing loads at start.\nservice = billing\nconfig = ${live}\n`,
        '/etc/inkwell/services/web':
          '# Which config file web loads at start.\nservice = web\nconfig = /srv/web/web.conf\n',
        '/etc/inkwell/services/payments':
          '# Which config file payments loads at start.\nservice = payments\nconfig = /srv/payments/payments.conf\n',
        '/srv/web/web.conf': 'port = 8080\nbilling_url = http://billing.inkwell.internal\n',
        '/srv/payments/payments.conf': 'port = 8600\nprovider = card-network\n',
        [live]: billingConf({ port, db, timeout, note: 'production' }),
        [bak]: billingConf({ port, db, timeout: timeout - 500, note: 'production' }),
        [old]: billingConf({
          port: port - 10,
          db: 'pg-billing-old',
          timeout,
          note: 'production',
        }),
        [staging]: billingConf({ port, db: 'pg-staging-1', timeout, note: 'staging' }),
        [`${HOME}/README`]:
          'Notes for whoever is on call. Kai keeps the service list in /etc/inkwell.\n',
      }),
    }
  },

  probes: () => ({ handoff: { kind: 'file', path: HANDOFF } }),

  goal(seeded: Seeded, observed: Observed) {
    const files = seededFiles(seeded)
    const copy = contentOf(observed, 'handoff')
    const live = files[fact(seeded, 'live')]
    const decoy = ['bak', 'old', 'staging']
      .map((name) => fact(seeded, name))
      .find((path) => copy !== undefined && files[path] === copy)
    return [
      {
        id: 'copied',
        met: copy !== undefined,
        text:
          copy !== undefined
            ? 'A copy is in `~/handoff/billing.conf`.'
            : 'Nothing at `~/handoff/billing.conf` yet.',
      },
      {
        id: 'live',
        met: copy === live,
        text:
          copy === live
            ? "It's the config billing actually loads."
            : decoy
              ? `That's the copy from \`${decoy}\`. Billing doesn't load that one.`
              : copy === undefined
                ? 'Once it is there, it has to be the config billing loads.'
                : "It doesn't match the config billing loads, byte for byte.",
      },
    ]
  },

  hints: [
    'Four files look like billing’s config. Which one does the service actually read?',
    '`/etc/inkwell/services/` says which file each service loads. `cat` it.',
  ],

  solution: [
    {
      look: () => 'cat /etc/inkwell/services/billing',
      act: (s) => `mkdir -p ~/handoff && cp ${fact(s, 'live')} ~/handoff/`,
      done: (s, o) => contentOf(o, 'handoff') === seededFiles(s)[fact(s, 'live')],
      why: {
        look: 'the service file names the config billing loads',
        act: 'copy that one, not a backup or staging’s',
      },
    },
  ],
}
