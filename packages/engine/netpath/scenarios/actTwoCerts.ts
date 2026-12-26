import { INKWELL_PATH, standardObservations } from '../model'
import type { ObservationRef, PathScenario, PathScenarioSet, Who } from '../types'

const STANDARD = standardObservations(INKWELL_PATH, false)
const HOME: Who = { networks: ['home'] }

const curl = (target: string, from: 'office' | 'probe-na' | 'probe-eu' | 'inside') =>
  ({ type: 'command', command: 'curl', target, from }) satisfies ObservationRef

const openssl = (target: string, from: 'office' | 'probe-na' | 'probe-eu' | 'probe-ap') =>
  ({ type: 'command', command: 'openssl', target, from }) satisfies ObservationRef

const CERT_WRONG_NAME: PathScenario = {
  id: 'cert-wrong-name',
  title: 'The certificate belongs to another host',
  seed: 611,
  fault: { hop: 'tls', kind: 'nameMismatch', startMinute: 14, scope: { kind: 'everyone' } },
  background: {
    changes: [
      { minute: 14, what: 'Edge TLS binding updated for `inkwell.example`' },
      { minute: 16, what: '`web` 2.12.0 deployed' },
    ],
    effects: [],
  },
  reports: [
    {
      who: 'Customers across all regions',
      from: { devices: ['current'], ...HOME },
      broken: ['editor'],
      fine: [],
    },
  ],
  given: [{ type: 'reports' }, { type: 'changes' }, { type: 'dashboard', hop: 'edge' }],
  available: STANDARD,
  evidence: [
    openssl('inkwell.example', 'probe-eu'),
    curl('inkwell.example/editor', 'office'),
    openssl('status.inkwell.example', 'probe-eu'),
  ],
  hints: {
    question:
      'Read the certificate subject name presented during the handshake, not just its dates.',
    look: {
      text: 'Inspect the certificate presented for `inkwell.example` with `openssl s_client`.',
      ref: openssl('inkwell.example', 'probe-eu'),
    },
    rulesOut:
      'DNS resolves to the edge and TCP connects cleanly; the certificate is unexpired and chained to a trusted issuer, but its subject name does not match `inkwell.example`.',
  },
  nearMisses: {
    client:
      'Every device in every region rejects the handshake at once, and probes from multiple regions see the exact same wrong subject name.',
    edge: 'The certificate is bound at the edge, and that is where the fix lands, but TCP connections succeed and `status.inkwell.example` works. The failure happens inside the TLS handshake.',
    dns: 'Every probe resolves `inkwell.example` to the edge addresses.',
    lb: 'No request gets past the TLS handshake, so nothing behind the edge receives traffic.',
    web: 'The deploy at minute 16 is a red herring; no HTTP request reaches `web` after the handshake fails.',
    search: 'No request gets past the TLS handshake.',
    billing: 'No request gets past the TLS handshake.',
    database: 'No request gets past the TLS handshake.',
  },
  kindReplies: {
    certExpired:
      'Check `NotAfter`: the certificate is still valid for months. What fails is the hostname match against `CN=edge-17.cdn.example`.',
    chainIncomplete:
      'The chain includes both the leaf and intermediate CA, and every modern browser fails too. The mismatch is on the certificate name.',
  },
  wrapUp:
    'The edge TLS binding attached a default CDN certificate (`CN=edge-17.cdn.example`) to `inkwell.example` instead of its own SAN certificate. Even when dates and trust chains are valid, a hostname mismatch stops every client before HTTP begins.',
  lines: [
    {
      speaker: 'taylor',
      text: "Customers everywhere see 'Your connection is not private' with `NET::ERR_CERT_COMMON_NAME_INVALID`. `status.inkwell.example` still loads.",
    },
    {
      speaker: 'kai',
      text: 'Check what the edge actually presents during the handshake before blaming the `web` deploy.',
    },
  ],
}

const OPENSSL_EU = openssl('inkwell.example', 'probe-eu')
const CURL_EU = curl('inkwell.example/editor', 'probe-eu')

const CERT_MISSING_INTERMEDIATE: PathScenario = {
  id: 'cert-missing-intermediate',
  title: 'Modern browsers recovered, strict clients still fail',
  seed: 612,
  fault: {
    hop: 'tls',
    kind: 'chainIncomplete',
    startMinute: 12,
    scope: { kind: 'segment', where: { devices: ['old', 'tool'] } },
  },
  background: {
    changes: [
      {
        minute: 12,
        what: 'Emergency certificate swap for `inkwell.example` after midnight expiry',
      },
      { minute: 28, what: '`web` 2.12.1 deployed (footer layout tweak)' },
    ],
    effects: [],
  },
  reports: [
    {
      who: 'People on new phones and laptops',
      from: { devices: ['current'], ...HOME },
      broken: [],
      fine: ['editor'],
    },
    {
      who: 'People on older devices',
      from: { devices: ['old'], ...HOME },
      broken: ['editor'],
      fine: [],
    },
  ],
  given: [{ type: 'reports' }, { type: 'changes' }],
  available: STANDARD,
  decisive: [
    OPENSSL_EU,
    openssl('inkwell.example', 'probe-na'),
    openssl('inkwell.example', 'probe-ap'),
    openssl('inkwell.example', 'office'),
    CURL_EU,
    curl('inkwell.example/editor', 'probe-na'),
    curl('inkwell.example/editor', 'office'),
    curl('inkwell.example/pricing', 'probe-eu'),
    curl('inkwell.example/pricing', 'probe-na'),
    curl('inkwell.example/pricing', 'office'),
  ],
  evidence: [OPENSSL_EU, CURL_EU, openssl('status.inkwell.example', 'probe-eu')],
  hints: {
    question:
      'Why do current browsers trust the swapped certificate while older devices and strict CLI tools reject it?',
    look: {
      text: 'Inspect the full certificate chain returned by `openssl s_client` from a probe.',
      ref: OPENSSL_EU,
    },
    rulesOut:
      'If only old devices lacked the root CA, a current probe running `openssl` or `curl` would verify cleanly. Instead, the probe fails with `Verify return code: 21` and sees only `0 s:CN=inkwell.example` with no intermediate certificate sent by the server.',
  },
  nearMisses: {
    client:
      'An outdated client trust store would only break old devices; a current `openssl` or `curl` probe fails too because the server only sends the leaf certificate and omits its intermediate CA.',
    edge: 'The bundle lives on the edge, but TCP and HTTP work for clients that already cached the intermediate. The failure is in the TLS handshake chain.',
    dns: 'Every probe resolves `inkwell.example` to the right edge addresses.',
    lb: 'Failing clients stop during the TLS handshake before any request reaches the load balancer.',
    web: 'Current browsers reach `web` cleanly and the failing clients never complete TLS.',
    search: 'Failing clients never complete the TLS handshake.',
    billing: 'Failing clients never complete the TLS handshake.',
    database: 'Failing clients never complete the TLS handshake.',
  },
  kindReplies: {
    certExpired:
      'The replacement leaf certificate is valid for months (`NotAfter` is in 2027). The verify error is `21 (unable to verify the first certificate)`, not `10 (certificate has expired)`.',
    nameMismatch:
      'The leaf subject is `CN=inkwell.example`, which matches. Look at the Certificate chain section: only depth 0 is sent, with no issuing intermediate.',
  },
  wrapUp:
    'After the midnight expiry, the emergency swap installed only the leaf certificate instead of `fullchain.pem`. Modern browsers masked the omission using cached intermediates, while older devices, `curl` and webhook clients rejected the incomplete chain with verify code 21. Always verify full-chain output with `openssl s_client` after rotating a certificate.',
  lines: [
    {
      speaker: 'taylor',
      text: 'We swapped the expired certificate after midnight and most customers on new laptops are back, but older tablets and partner webhook scripts still fail with `NET::ERR_CERT_AUTHORITY_INVALID`.',
    },
    {
      speaker: 'kai',
      text: 'Could it just be old trust stores on their devices, or did our emergency rotation leave something out? Check from a probe.',
    },
  ],
}

export const ACT_TWO_NETPATH: PathScenarioSet = {
  id: 'act-2-certificates',
  scenarios: [CERT_WRONG_NAME, CERT_MISSING_INTERMEDIATE],
}
