import { chooser, contentOf, fact, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const ISSUED_DIR = '/srv/tls/issued'
const FULLCHAIN = '/etc/inkwell/tls/fullchain.pem'
const EDGE_CONF = '/etc/inkwell/tls/edge.conf'

const ISSUERS = [
  'Example Issuing CA 1',
  'Example Issuing CA 2',
  'Example Issuing CA 3',
  'Example Issuing CA 4',
]

const readSetting = (text: string, key: string): string | undefined => {
  const line = text.split('\n').find((candidate) => candidate.trim().startsWith(`${key} =`))
  return line?.slice(line.indexOf('=') + 1).trim()
}

const makeCertBlock = (fields: {
  readonly role: 'leaf' | 'intermediate'
  readonly subject: string
  readonly san?: string
  readonly issuer: string
  readonly notBefore: string
  readonly notAfter: string
  readonly serial: string
}) =>
  [
    `# Role: ${fields.role}`,
    `# Subject: CN=${fields.subject}`,
    ...(fields.san ? [`# SAN: DNS:${fields.san}`] : []),
    `# Issuer: CN=${fields.issuer}`,
    `# NotBefore: ${fields.notBefore}`,
    `# NotAfter: ${fields.notAfter}`,
    `# Serial: ${fields.serial}`,
    '-----BEGIN CERTIFICATE-----',
    `INKWELL-SIM-CERT-${fields.serial}`,
    '-----END CERTIFICATE-----',
    '',
  ].join('\n')

export const CERT_BUNDLE_ROTATE: Mission = {
  id: 'cert-bundle-rotate',
  runtime: 'shell',
  title: 'Assemble a full certificate chain and wire rotation',
  situation: [
    {
      from: 'Alex',
      text: 'The edge renewal job stopped halfway through rotating `/etc/inkwell/tls/`. Inspect the candidate certificates under `/srv/tls/issued/` and `/etc/inkwell/tls/edge.conf`, build the valid full certificate chain (leaf first, then its matching intermediate) at `/etc/inkwell/tls/fullchain.pem`, and point `edge.conf` at it without changing the port or minimum TLS version.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const [issuer, wrongIssuer] = c.shuffle('issuers', ISSUERS)
    const validSerial = `LEAF-${c.int('valid', 4000, 4999)}`
    const expiredSerial = `EXP-${c.int('expired', 1000, 1999)}`
    const wrongSanSerial = `SAN-${c.int('wrongSan', 2000, 2999)}`
    const interSerial = `INT-${c.int('inter', 7000, 7999)}`
    const wrongInterSerial = `OLD-INT-${c.int('wrongInter', 8000, 8999)}`
    const port = c.pick('port', ['443', '8443'])

    const validLeaf = makeCertBlock({
      role: 'leaf',
      subject: 'inkwell.example',
      san: 'inkwell.example, DNS:www.inkwell.example',
      issuer,
      notBefore: '2026-12-01T00:00:00Z',
      notAfter: '2027-03-01T00:00:00Z',
      serial: validSerial,
    })
    const expiredLeaf = makeCertBlock({
      role: 'leaf',
      subject: 'inkwell.example',
      san: 'inkwell.example',
      issuer,
      notBefore: '2026-08-01T00:00:00Z',
      notAfter: '2026-11-23T00:00:00Z',
      serial: expiredSerial,
    })
    const wrongSanLeaf = makeCertBlock({
      role: 'leaf',
      subject: 'cdn-edge.other.example',
      san: 'cdn-edge.other.example',
      issuer,
      notBefore: '2026-12-01T00:00:00Z',
      notAfter: '2027-03-01T00:00:00Z',
      serial: wrongSanSerial,
    })
    const matchingInter = makeCertBlock({
      role: 'intermediate',
      subject: issuer,
      issuer: 'Example Root CA',
      notBefore: '2024-01-01T00:00:00Z',
      notAfter: '2030-01-01T00:00:00Z',
      serial: interSerial,
    })
    const wrongInter = makeCertBlock({
      role: 'intermediate',
      subject: wrongIssuer,
      issuer: 'Example Root CA',
      notBefore: '2022-01-01T00:00:00Z',
      notAfter: '2028-01-01T00:00:00Z',
      serial: wrongInterSerial,
    })

    const names = c.shuffle('filenames', ['a.pem', 'b.pem', 'c.pem', 'd.pem', 'e.pem'])
    const [validFile, expiredFile, wrongSanFile, interFile, wrongInterFile] = names

    return {
      seed,
      facts: {
        issuer,
        validSerial,
        expiredSerial,
        wrongSanSerial,
        interSerial,
        wrongInterSerial,
        validFile: `${ISSUED_DIR}/${validFile}`,
        interFile: `${ISSUED_DIR}/${interFile}`,
        port,
      },
      setup: shellSetup({
        [`${ISSUED_DIR}/${validFile}`]: validLeaf,
        [`${ISSUED_DIR}/${expiredFile}`]: expiredLeaf,
        [`${ISSUED_DIR}/${wrongSanFile}`]: wrongSanLeaf,
        [`${ISSUED_DIR}/${interFile}`]: matchingInter,
        [`${ISSUED_DIR}/${wrongInterFile}`]: wrongInter,
        [FULLCHAIN]: expiredLeaf,
        [EDGE_CONF]: [
          '# Edge TLS listener',
          `port = ${port}`,
          'tls_min_version = TLSv1.3',
          `cert_chain = ${ISSUED_DIR}/${expiredFile}`,
          'private_key = /etc/inkwell/tls/privkey.pem',
          '',
        ].join('\n'),
      }),
    }
  },

  probes: () => ({
    chain: { kind: 'file', path: FULLCHAIN },
    conf: { kind: 'file', path: EDGE_CONF },
  }),

  goal(seeded: Seeded, observed: Observed) {
    const chain = contentOf(observed, 'chain') ?? ''
    const conf = contentOf(observed, 'conf') ?? ''

    const validSerial = fact(seeded, 'validSerial')
    const expiredSerial = fact(seeded, 'expiredSerial')
    const wrongSanSerial = fact(seeded, 'wrongSanSerial')
    const interSerial = fact(seeded, 'interSerial')
    const wrongInterSerial = fact(seeded, 'wrongInterSerial')

    const leafPos = chain.indexOf(validSerial)
    const interPos = chain.indexOf(interSerial)
    const hasExpired = chain.includes(expiredSerial)
    const hasWrongSan = chain.includes(wrongSanSerial)
    const hasWrongInter = chain.includes(wrongInterSerial)

    const leafOk = leafPos >= 0 && !hasExpired && !hasWrongSan
    const orderOk = leafPos >= 0 && interPos > leafPos && !hasWrongInter
    const confOk =
      readSetting(conf, 'cert_chain') === FULLCHAIN &&
      readSetting(conf, 'port') === fact(seeded, 'port') &&
      readSetting(conf, 'tls_min_version') === 'TLSv1.3'

    return [
      {
        id: 'valid-leaf',
        met: leafOk,
        text: leafOk
          ? `\`fullchain.pem\` starts with the valid \`inkwell.example\` leaf certificate (${validSerial}).`
          : hasExpired
            ? '`fullchain.pem` still contains an expired certificate.'
            : hasWrongSan
              ? '`fullchain.pem` contains a certificate for the wrong hostname.'
              : 'Include the valid non-expired `inkwell.example` leaf certificate in `/etc/inkwell/tls/fullchain.pem`.',
      },
      {
        id: 'chain-order',
        met: orderOk,
        text: orderOk
          ? `The matching intermediate (${interSerial}) follows the leaf in \`fullchain.pem\`.`
          : hasWrongInter
            ? '`fullchain.pem` includes an intermediate CA that does not match the leaf issuer.'
            : interPos >= 0 && interPos < leafPos
              ? 'TLS bundles must put the leaf certificate first and its issuing intermediate second.'
              : 'Append the matching intermediate CA certificate after the leaf in `/etc/inkwell/tls/fullchain.pem`.',
      },
      {
        id: 'config-wired',
        met: confOk,
        text: confOk
          ? '`edge.conf` points `cert_chain` at `/etc/inkwell/tls/fullchain.pem` with port and TLS version intact.'
          : 'Update `cert_chain = /etc/inkwell/tls/fullchain.pem` in `/etc/inkwell/tls/edge.conf` without changing `port` or `tls_min_version`.',
      },
    ]
  },

  hints: [
    'Inspect the `# Subject:`, `# Issuer:` and `# NotAfter:` headers across `/srv/tls/issued/*.pem` (today is December 2026).',
    'Concatenate the valid `inkwell.example` leaf first and its matching intermediate second into `/etc/inkwell/tls/fullchain.pem`, then update `cert_chain` in `/etc/inkwell/tls/edge.conf`.',
  ],

  solution: [
    {
      look: () => `grep -H '^# ' ${ISSUED_DIR}/*.pem && cat ${EDGE_CONF}`,
      act: (s) =>
        `cat ${fact(s, 'validFile')} ${fact(s, 'interFile')} > ${FULLCHAIN} && sed -i 's|^cert_chain = .*|cert_chain = ${FULLCHAIN}|' ${EDGE_CONF}`,
      done: (s, o) => {
        const chain = contentOf(o, 'chain') ?? ''
        const conf = contentOf(o, 'conf') ?? ''
        const leafPos = chain.indexOf(fact(s, 'validSerial'))
        const interPos = chain.indexOf(fact(s, 'interSerial'))
        return (
          leafPos >= 0 &&
          interPos > leafPos &&
          !chain.includes(fact(s, 'expiredSerial')) &&
          !chain.includes(fact(s, 'wrongSanSerial')) &&
          readSetting(conf, 'cert_chain') === FULLCHAIN
        )
      },
      why: {
        look: 'check each candidate certificate’s subject, issuer and expiry date',
        act: 'concatenate the valid leaf followed by its matching intermediate and point edge.conf at fullchain.pem',
      },
    },
  ],
}
