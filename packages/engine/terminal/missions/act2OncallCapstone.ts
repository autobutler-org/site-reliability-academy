import { hash01 } from '../../telemetry/rng'
import { chooser, clock, contentOf, fact, hasWord, series, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const ROTATOR_CONF = '/etc/inkwell/auto-rotate.conf'
const ROTATOR_LOG = '/var/log/automation/auto-rotate.log'
const LOG_DIR = '/var/log/checkout'
const ISSUED_DIR = '/srv/tls/issued'
const FULLCHAIN = '/etc/inkwell/tls/fullchain.pem'
const DAY = '2026-12-14'

const CODES = ['CHK-3012', 'CHK-4108', 'CHK-5220', 'CHK-6415', 'CHK-7891']
const ISSUERS = ['Example Issuing CA 1', 'Example Issuing CA 2', 'Example Issuing CA 3']

type Entry = readonly [number, string]

const readSetting = (text: string, key: string): string | undefined => {
  const line = text.split('\n').find((candidate) => candidate.trim().startsWith(`${key} =`))
  return line?.slice(line.indexOf('=') + 1).trim()
}

const makeCert = (
  role: 'leaf' | 'intermediate',
  subject: string,
  issuer: string,
  notAfter: string,
  serial: string
) =>
  [
    `# Role: ${role}`,
    `# Subject: CN=${subject}`,
    `# Issuer: CN=${issuer}`,
    `# NotAfter: ${notAfter}`,
    `# Serial: ${serial}`,
    '-----BEGIN CERTIFICATE-----',
    `INKWELL-CAPSTONE-${serial}`,
    '-----END CERTIFICATE-----',
    '',
  ].join('\n')

const gaps = (seed: number, key: string, base: number, spread: number) => (index: number) =>
  base + Math.floor(hash01(`${seed}:${key}:${index}`) * spread)

export const ACT2_ONCALL_CAPSTONE: Mission = {
  id: 'act2-oncall-capstone',
  runtime: 'shell',
  title: 'Triage a multi-signal shift outage',
  situation: [
    {
      from: 'PagerDoody',
      text: '`checkout` availability burning budget since 03:00 UTC; strict TLS clients failing verification.',
    },
    {
      from: 'Morgan',
      text: 'Multiple pages are active on this shift. Triage the alerts inbox, stop whatever is rewriting `/etc/inkwell/tls/fullchain.pem`, restore the valid full certificate chain from `/srv/tls/issued/`, and record the error code that began at 03:00 UTC in `{{notes}}`.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const [warning, real] = c.shuffle('codes', CODES)
    const issuer = c.pick('issuer', ISSUERS)
    const validSerial = `CAP-LEAF-${c.int('leaf', 3000, 3999)}`
    const expiredSerial = `CAP-EXP-${c.int('exp', 1000, 1999)}`
    const interSerial = `CAP-INT-${c.int('int', 7000, 7999)}`
    const incident = `INC-${c.int('inc', 3100, 3999)}`
    const notes = `/srv/incidents/${incident}/notes.txt`

    const validLeaf = makeCert(
      'leaf',
      'inkwell.example',
      issuer,
      '2027-03-15T00:00:00Z',
      validSerial
    )
    const expiredLeaf = makeCert(
      'leaf',
      'inkwell.example',
      issuer,
      '2026-11-23T00:00:00Z',
      expiredSerial
    )
    const interCert = makeCert(
      'intermediate',
      issuer,
      'Example Root CA',
      '2030-01-01T00:00:00Z',
      interSerial
    )

    const allDayEnd = 4 * 3600 + 30 * 60
    const split = 3 * 3600 + 12 * 60
    const entries: readonly Entry[] = [
      ...series(60, allDayEnd, gaps(seed, 'ok', 90, 90)).map((t, i): Entry => [
        t,
        `${DAY}T${clock(t)}Z INFO checkout ok order=${50000 + i}`,
      ]),
      ...series(120, allDayEnd, gaps(seed, 'warn', 240, 180)).map((t): Entry => [
        t,
        `${DAY}T${clock(t)}Z WARN checkout code=${warning} retryable cache miss`,
      ]),
      ...series(3 * 3600 + 10, 3 * 3600 + 35 * 60, gaps(seed, 'err', 40, 35)).map((t): Entry => [
        t,
        `${DAY}T${clock(t)}Z ERROR checkout code=${real} webhook TLS verify failed (unable to verify first certificate)`,
      ]),
    ].sort((a, b) => a[0] - b[0])

    const join = (list: readonly Entry[]) => list.map(([, line]) => `${line}\n`).join('')

    return {
      seed,
      facts: {
        warning,
        real,
        issuer,
        validSerial,
        expiredSerial,
        interSerial,
        incident,
        notes,
      },
      setup: shellSetup(
        {
          [ROTATOR_CONF]: [
            '# Edge certificate auto-rotator',
            'enabled = true',
            'interval_sec = 300',
            'bundle_path = /etc/inkwell/tls/fullchain.pem',
            'include_intermediate = false',
            '',
          ].join('\n'),
          [ROTATOR_LOG]: [
            '2026-12-14T03:00:01Z INFO auto-rotate rotating /etc/inkwell/tls/fullchain.pem (include_intermediate=false)',
            '2026-12-14T03:05:01Z INFO auto-rotate rotating /etc/inkwell/tls/fullchain.pem (include_intermediate=false)',
            '2026-12-14T03:10:01Z INFO auto-rotate rotating /etc/inkwell/tls/fullchain.pem (include_intermediate=false)',
            '',
          ].join('\n'),
          [`${ISSUED_DIR}/leaf-current.pem`]: validLeaf,
          [`${ISSUED_DIR}/leaf-expired.pem`]: expiredLeaf,
          [`${ISSUED_DIR}/intermediate.pem`]: interCert,
          [FULLCHAIN]: validLeaf,
          [`${LOG_DIR}/checkout.log.1`]: join(entries.filter(([t]) => t < split)),
          [`${LOG_DIR}/checkout.log`]: join(entries.filter(([t]) => t >= split)),
          [notes]: `${incident}: 03:00 UTC checkout TLS verification errors\n\n`,
        },
        [`${LOG_DIR}/checkout.log.1`]
      ),
    }
  },

  probes: (s) => ({
    rotator: { kind: 'file', path: ROTATOR_CONF },
    chain: { kind: 'file', path: FULLCHAIN },
    notes: { kind: 'file', path: fact(s, 'notes') },
  }),

  goal(seeded: Seeded, observed: Observed) {
    const rotator = contentOf(observed, 'rotator') ?? ''
    const chain = contentOf(observed, 'chain') ?? ''
    const notes = contentOf(observed, 'notes') ?? ''

    const stopped = readSetting(rotator, 'enabled') === 'false'
    const validSerial = fact(seeded, 'validSerial')
    const expiredSerial = fact(seeded, 'expiredSerial')
    const interSerial = fact(seeded, 'interSerial')
    const leafPos = chain.indexOf(validSerial)
    const interPos = chain.indexOf(interSerial)
    const chainRestored = leafPos >= 0 && interPos > leafPos && !chain.includes(expiredSerial)

    const real = fact(seeded, 'real')
    const warning = fact(seeded, 'warning')
    const namedReal = hasWord(notes, real)
    const blamedWarning = hasWord(notes, warning)

    return [
      {
        id: 'kill-switch',
        met: stopped,
        text: stopped
          ? 'The runaway auto-rotator is disabled (`enabled = false`) in `/etc/inkwell/auto-rotate.conf`.'
          : 'Disable the auto-rotator (`enabled = false`) in `/etc/inkwell/auto-rotate.conf` so it stops stripping the intermediate.',
      },
      {
        id: 'chain-restored',
        met: chainRestored,
        text: chainRestored
          ? '`/etc/inkwell/tls/fullchain.pem` holds the valid leaf followed by its matching intermediate.'
          : chain.includes(expiredSerial)
            ? '`/etc/inkwell/tls/fullchain.pem` includes the expired leaf certificate.'
            : 'Restore `/etc/inkwell/tls/fullchain.pem` with the valid leaf first and its matching intermediate second.',
      },
      {
        id: 'cause-recorded',
        met: namedReal && !blamedWarning,
        text:
          namedReal && !blamedWarning
            ? `The incident notes record ${real}, the error code that began at 03:00 UTC.`
            : blamedWarning
              ? `${warning} ran all night as a retry warning; record the error code that began at 03:00 UTC.`
              : 'Record the error code from the 03:00 UTC checkout logs in the incident notes.',
      },
    ]
  },

  hints: [
    'Check `/var/log/automation/auto-rotate.log` and `/etc/inkwell/auto-rotate.conf` before repairing `fullchain.pem`, and inspect both `checkout.log.1.gz` and `checkout.log`.',
    'Set `enabled = false` in `/etc/inkwell/auto-rotate.conf`, concatenate `leaf-current.pem` then `intermediate.pem` into `/etc/inkwell/tls/fullchain.pem`, and append the 03:00 UTC error code to the notes.',
  ],

  solution: [
    {
      look: () =>
        `cat ${ROTATOR_LOG} && (zcat ${LOG_DIR}/checkout.log.1.gz; cat ${LOG_DIR}/checkout.log) | grep 'T03:' | grep -o 'code=[A-Z0-9-]*' | sort | uniq -c`,
      act: (s) =>
        `sed -i 's/^enabled = .*/enabled = false/' ${ROTATOR_CONF} && cat ${ISSUED_DIR}/leaf-current.pem ${ISSUED_DIR}/intermediate.pem > ${FULLCHAIN} && echo "${fact(s, 'real')}" >> ${fact(s, 'notes')}`,
      done: (s, o) => {
        const rotator = contentOf(o, 'rotator') ?? ''
        const chain = contentOf(o, 'chain') ?? ''
        const notes = contentOf(o, 'notes') ?? ''
        const leafPos = chain.indexOf(fact(s, 'validSerial'))
        const interPos = chain.indexOf(fact(s, 'interSerial'))
        return (
          readSetting(rotator, 'enabled') === 'false' &&
          leafPos >= 0 &&
          interPos > leafPos &&
          hasWord(notes, fact(s, 'real'))
        )
      },
      why: {
        look: 'check the automation log and count 03:00 UTC checkout error codes across both rotated logs',
        act: 'trip the auto-rotator kill switch, restore leaf + intermediate into fullchain.pem, and record the real error code',
      },
    },
  ],
}
