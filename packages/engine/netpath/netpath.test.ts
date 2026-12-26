import { describe, expect, it } from 'vitest'

import {
  act,
  allows,
  consistentHops,
  faultSpace,
  findingsOf,
  HINT_RUNGS,
  HOP_IDS,
  INKWELL_PATH,
  isSetSolved,
  observe,
  reduceSet,
  refKey,
  replay,
  standardObservations,
  startCase,
  startSet,
  unaidedOutcome,
  type HopId,
  type Observation,
  type ObservationRef,
  type PathAction,
  type PathScenario,
} from '.'
import { ACT_TWO_NETPATH, findPathScenario, findPathSet, FOLLOW_THE_PACKET } from './scenarios'

const MODEL = INKWELL_PATH
const SCENARIOS = FOLLOW_THE_PACKET.scenarios
const AMBIGUOUS = ['site-fading-out', 'checkout-spins', 'one-district-down']
const SEEDS = Array.from({ length: 50 }, (_, index) => 1000 + index * 7)

const scenario = (id: string) => SCENARIOS.find((s) => s.id === id)!
const signature = (o: Observation) =>
  findingsOf(o)
    .map((f) => `${f.key}=${f.value}`)
    .join(';')
const rendered = (o: Observation) => (o.body.type === 'text' ? o.body.text : JSON.stringify(o.body))
const see = (s: PathScenario, ref: ObservationRef, seed = s.seed) =>
  rendered(observe(MODEL, s, seed, ref))
const wrongHops = (s: PathScenario) => HOP_IDS.filter((hop) => hop !== s.fault.hop)
const everythingOpen = (s: PathScenario) =>
  replay(
    MODEL,
    s,
    s.seed,
    s.available.map((ref): PathAction => ({ type: 'inspect', ref }))
  )
const curl = (target: string, from: 'office' | 'probe-na' | 'probe-eu' | 'inside' | 'affected') =>
  ({ type: 'command', command: 'curl', target, from }) satisfies ObservationRef

describe('the path model', () => {
  it('labels every number as an assumption or a source', () => {
    const unlabeled: string[] = []
    const walk = (value: unknown, path: string) => {
      if (typeof value === 'number') unlabeled.push(path)
      if (typeof value !== 'object' || value === null) return
      if ('value' in value && ('assumption' in value || 'source' in value)) return
      for (const [key, child] of Object.entries(value)) walk(child, `${path}.${key}`)
    }
    walk(MODEL, 'model')
    expect(unlabeled).toEqual([])
  })

  it('has segments that add up to everyone, and a route for every request through real hops', () => {
    expect(MODEL.segments.reduce((sum, segment) => sum + segment.share.value, 0)).toBeCloseTo(1)
    expect(Object.values(MODEL.mix).reduce((sum, share) => sum + share.value, 0)).toBeCloseTo(1)
    for (const route of Object.values(MODEL.routes)) {
      expect(route.every((hop) => HOP_IDS.includes(hop))).toBe(true)
    }
  })

  it('gives every hop two or three kinds of fault, each with a scope it may take', () => {
    for (const hop of MODEL.hops) {
      expect(hop.faults.length, hop.id).toBeGreaterThanOrEqual(2)
      expect(hop.faults.length, hop.id).toBeLessThanOrEqual(3)
      const kinds = new Set(faultSpace(MODEL, hop.id, 0).map((fault) => fault.kind))
      expect([...kinds].sort(), hop.id).toEqual([...hop.faults].sort())
    }
    expect(faultSpace(MODEL, 'client', 0).every((f) => f.scope.kind !== 'everyone')).toBe(true)
  })

  it('renders every fault in the space on every observation, with words for each finding', () => {
    const s = scenario('one-district-down')
    for (const hop of HOP_IDS) {
      for (const fault of faultSpace(MODEL, hop, 20)) {
        for (const ref of s.available) {
          const observation = observe(MODEL, { ...s, fault }, 7, ref)
          expect(observation.title).not.toBe('')
          expect(rendered(observation).replaceAll('of undefined (reading', '')).not.toMatch(
            /undefined|NaN/
          )
          for (const finding of observation.findings) {
            expect(finding.says, `${fault.kind} ${refKey(ref)} ${finding.key}`).not.toBe('')
          }
        }
      }
    }
  })
})

describe('the scenarios', () => {
  it('are found by set id, in the design note’s order', () => {
    expect(findPathSet('follow-the-packet')).toBe(FOLLOW_THE_PACKET)
    expect(findPathSet('nope')).toBeUndefined()
    expect(SCENARIOS.map((s) => s.id)).toEqual([
      'team-plan-errors',
      'search-unavailable',
      'no-healthy-upstream',
      'not-private',
      'site-fading-out',
      'old-price',
      'big-exports-fail',
      'checkout-spins',
      'everything-writes-slowly',
      'one-district-down',
    ])
  })

  it('cover every hop', () => {
    expect([...new Set(SCENARIOS.map((s) => s.fault.hop))].sort()).toEqual([...HOP_IDS].sort())
  })

  it('offer the affected network only where a customer sent output from it', () => {
    const fromAffected = (s: PathScenario) =>
      s.available.some((ref) => ref.type === 'command' && ref.from === 'affected')
    expect(SCENARIOS.filter(fromAffected).map((s) => s.id)).toEqual(['one-district-down'])
    expect(standardObservations(MODEL, true).length).toBeGreaterThan(
      standardObservations(MODEL, false).length
    )
  })

  for (const s of SCENARIOS) {
    describe(s.id, () => {
      it('has its own fault in the fault space', () => {
        expect(faultSpace(MODEL, s.fault.hop, s.fault.startMinute)).toContainEqual(s.fault)
      })

      it('opens with observations it offers, and its evidence and hint are on offer too', () => {
        const offered = new Set(s.available.map(refKey))
        for (const ref of [...s.given, ...s.evidence, ...(s.decisive ?? []), s.hints.look.ref]) {
          expect(offered.has(refKey(ref)), refKey(ref)).toBe(true)
        }
      })

      it('gives identical observations for the same seed', () => {
        for (const ref of s.available) {
          expect(observe(MODEL, s, s.seed, ref)).toEqual(observe(MODEL, s, s.seed, ref))
        }
      })

      it('moves the numbers with the seed, never the findings', () => {
        const shown = new Set<string>()
        for (const ref of s.available) {
          const first = signature(observe(MODEL, s, s.seed, ref))
          for (const seed of SEEDS) {
            const observation = observe(MODEL, s, seed, ref)
            expect(signature(observation), refKey(ref)).toBe(first)
            if (ref.type === 'dashboard' && !ref.split) shown.add(rendered(observation))
          }
        }
        expect(shown.size).toBeGreaterThan(SEEDS.length)
      }, 30_000)

      it('leaves exactly one hop once everything is open', () => {
        expect(consistentHops(MODEL, s, s.available)).toEqual([s.fault.hop])
      })

      it('is not decided by its red herrings', () => {
        const bare = { ...s, background: { changes: [], effects: [] } }
        expect(consistentHops(MODEL, bare, s.given)).toEqual(consistentHops(MODEL, s, s.given))
        expect(consistentHops(MODEL, bare, s.available)).toEqual([s.fault.hop])
      })

      it('passes the correct placement, then the correct kind', () => {
        const placed = act(MODEL, s, startCase(s), { type: 'place', hop: s.fault.hop })
        expect(placed.stage).toBe('naming')
        expect(placed.placements).toEqual([{ hop: s.fault.hop, correct: true, feedback: '' }])
        const named = act(MODEL, s, placed, { type: 'name', kind: s.fault.kind })
        expect(named.stage).toBe('solved')
        expect(named.shown).toBe(false)
      })

      it('fails every other placement with a reason, whatever is open', () => {
        const generated = { ...s, nearMisses: {} }
        for (const start of [startCase(s), everythingOpen(s)]) {
          for (const hop of wrongHops(s)) {
            for (const version of [s, generated]) {
              const after = act(MODEL, version, start, { type: 'place', hop })
              const placement = after.placements.at(-1)!
              expect(after.stage, hop).toBe('looking')
              expect(placement.correct, hop).toBe(false)
              expect(placement.feedback.length, hop).toBeGreaterThan(20)
              expect(placement.feedback, hop).not.toMatch(/incorrect|undefined|something else/i)
            }
          }
        }
      })

      it('names what disagrees when the evidence is in, and what to open when it is not', () => {
        const generated = { ...s, nearMisses: {} }
        const consistent = consistentHops(MODEL, s, s.given)
        for (const hop of wrongHops(s)) {
          const early = act(MODEL, generated, startCase(s), { type: 'place', hop })
          expect(early.placements[0].feedback, hop).toMatch(
            consistent.includes(hop)
              ? /^Nothing you've looked at rules out .* would\.$/
              : /^If it were /
          )
          const late = act(MODEL, generated, everythingOpen(s), { type: 'place', hop })
          expect(late.placements[0].feedback, hop).toMatch(
            /^If it were .* would show .*\. It shows /
          )
        }
      })

      it('answers every wrong kind at the right hop', () => {
        const placed = act(MODEL, s, startCase(s), { type: 'place', hop: s.fault.hop })
        const kinds = MODEL.hops.find((hop) => hop.id === s.fault.hop)!.faults
        for (const kind of kinds.filter((k) => k !== s.fault.kind)) {
          expect(s.kindReplies[kind], kind).toBeDefined()
          const after = act(MODEL, s, placed, { type: 'name', kind })
          expect(after.stage).toBe('naming')
          expect(after.namings).toEqual([{ kind, correct: false, reply: s.kindReplies[kind] }])
          const generated = act(MODEL, { ...s, kindReplies: {} }, everythingOpen(s), {
            type: 'place',
            hop: s.fault.hop,
          })
          const reply = act(MODEL, { ...s, kindReplies: {} }, generated, { type: 'name', kind })
          expect(reply.namings[0].reply, kind).toMatch(/^If it were ".*", ".*" would show /)
        }
      })

      it('is solved by Show me once the hints are used, and says so', () => {
        const hinted = replay(MODEL, s, s.seed, [{ type: 'hint' }, { type: 'hint' }])
        expect(allows(MODEL, s, hinted, { type: 'showMe' })).toBe(false)
        expect(act(MODEL, s, hinted, { type: 'showMe' })).toBe(hinted)
        const shown = replay(MODEL, s, s.seed, [
          { type: 'hint' },
          { type: 'hint' },
          { type: 'hint' },
          { type: 'hint' },
          { type: 'showMe' },
        ])
        expect(shown.hintsUsed).toBe(HINT_RUNGS)
        expect(shown.stage).toBe('solved')
        expect(shown.shown).toBe(true)
        expect(shown.placements.at(-1)).toMatchObject({ hop: s.fault.hop, correct: true })
        expect(shown.namings.at(-1)).toMatchObject({ kind: s.fault.kind, correct: true })
        for (const ref of s.evidence) {
          expect(shown.opened.map(refKey)).toContain(refKey(ref))
        }
        expect(consistentHops(MODEL, s, shown.opened)).toEqual([s.fault.hop])
      })
    })
  }

  it('are ambiguous exactly where the design says, until one decisive observation is open', () => {
    for (const s of SCENARIOS) {
      const fromGiven = consistentHops(MODEL, s, s.given)
      expect(fromGiven, s.id).toContain(s.fault.hop)
      expect(fromGiven.length > 1, s.id).toBe(AMBIGUOUS.includes(s.id))
      expect(Boolean(s.decisive), s.id).toBe(AMBIGUOUS.includes(s.id))
      for (const ref of s.decisive ?? []) {
        expect(consistentHops(MODEL, s, [...s.given, ref]), refKey(ref)).toEqual([s.fault.hop])
      }
    }
    expect(consistentHops(MODEL, scenario('site-fading-out'), [{ type: 'reports' }])).toEqual([
      'dns',
      'edge',
    ])
    expect(
      consistentHops(MODEL, scenario('checkout-spins'), scenario('checkout-spins').given)
    ).toEqual(['billing', 'database'])
    expect(consistentHops(MODEL, scenario('one-district-down'), [{ type: 'reports' }])).toEqual([
      'client',
      'dns',
      'edge',
    ])
  })
})

describe('what the learner sees', () => {
  it('scenario 1: web’s own error, and a backup that runs every night', () => {
    const s = scenario('team-plan-errors')
    expect(see(s, { type: 'logs', hop: 'web' })).toContain(
      "web ERROR TypeError: Cannot read properties of undefined (reading 'seats')"
    )
    const database = observe(MODEL, s, s.seed, { type: 'dashboard', hop: 'database' })
    expect(signature(database)).toContain('cpu=same')
    expect(database.body.type === 'dashboard' && database.body.panels[3].today[59]).toBeGreaterThan(
      65
    )
    expect(signature(observe(MODEL, s, s.seed, { type: 'lbTargets' }))).toBe('healthy=all')
    expect(
      act(MODEL, s, startCase(s), { type: 'place', hop: 'database' }).placements[0].feedback
    ).toContain('the backup')
  })

  it('scenario 2: search refuses, web degrades in milliseconds', () => {
    const s = scenario('search-unavailable')
    expect(see(s, { type: 'logs', hop: 'web' })).toContain(
      'search unavailable: connect ECONNREFUSED 10.0.3.20:9200 (2 ms)'
    )
    expect(see(s, { type: 'dashboard', hop: 'search' })).toContain('Copies ready: 0 of 2')
    expect(signature(observe(MODEL, s, s.seed, { type: 'dashboard', hop: 'web' }))).toMatch(
      /editor\.errors=flat.*search\.errors=up/
    )
    expect(see(s, { type: 'timeSpent', hop: 'billing' })).toContain('/checkout request')
  })

  it('scenario 3: every target unhealthy on the wrong path, and web answers when asked', () => {
    const s = scenario('no-healthy-upstream')
    expect(see(s, { type: 'lbTargets' })).toContain('GET /health returned 404 (3 checks in a row)')
    expect(see(s, curl('web-1/healthz', 'inside'))).toContain('< HTTP/1.1 200')
    expect(see(s, curl('inkwell.example/editor', 'office'))).toMatch(
      /< HTTP\/2 503\n< server: inkwell-lb\n<\nno healthy upstream/
    )
    expect(see(s, { type: 'logs', hop: 'web' })).toContain('GET /health 404')
    expect(see(s, { type: 'timeSpent', hop: 'web' })).toContain('nothing to split')
    expect(see(s, { type: 'dashboard', hop: 'lb', split: 'status' })).toContain('inkwell-lb')
  })

  it('scenario 4: an expired certificate, from any vantage, and a status page that loads', () => {
    const s = scenario('not-private')
    const openssl = see(s, {
      type: 'command',
      command: 'openssl',
      target: 'inkwell.example',
      from: 'probe-ap',
    })
    expect(openssl).toContain('verify error:num=10:certificate has expired')
    expect(openssl).toContain('notAfter=Nov 23 00:00:00 2026 GMT')
    expect(openssl).toContain('Verify return code: 10 (certificate has expired)')
    expect(see(s, curl('inkwell.example/editor', 'office'))).toContain(
      'curl: (60) SSL certificate problem: certificate has expired'
    )
    expect(see(s, curl('status.inkwell.example', 'office'))).toContain('All systems operational')
    expect(signature(observe(MODEL, s, s.seed, { type: 'dashboard', hop: 'edge' }))).toMatch(
      /^traffic=gone-step;errors=flat/
    )
  })

  it('scenario 5: a wrong address that arrives over a TTL', () => {
    const s = scenario('site-fading-out')
    const dig = (from: 'probe-na' | 'office') =>
      see(s, { type: 'command', command: 'dig', target: 'inkwell.example', from })
    expect(dig('probe-na')).toMatch(/inkwell\.example\.\t\d+\tIN\tA\t203\.0\.113\.101/)
    expect(dig('office')).toContain('203.0.113.10\n')
    expect(see(s, curl('inkwell.example/editor', 'probe-na'))).toContain(
      'curl: (28) Connection timed out after 10001 milliseconds'
    )
    expect(see(s, curl('inkwell.example/editor', 'office'))).toContain('< HTTP/2 200')
    expect(
      signature(observe(MODEL, s, s.seed, { type: 'dashboard', hop: 'edge', split: 'region' }))
    ).toBe(
      'na.traffic=down-sliding;na.errors=flat;eu.traffic=gone-sliding;eu.errors=flat;ap.traffic=gone-sliding;ap.errors=flat'
    )
    expect(see(s, { type: 'changes' })).toContain('19 minutes ago')
  })

  it('scenario 6: an old copy at the edge, a new one from web', () => {
    const s = scenario('old-price')
    const eu = see(s, curl('inkwell.example/pricing', 'probe-eu'))
    expect(eu).toContain('< cache-control: public, max-age=86400\n< age: 12600\n< x-cache: HIT')
    expect(eu).toContain('$8')
    expect(see(s, curl('inkwell.example/pricing', 'probe-na'))).toContain('$10')
    const direct = see(s, curl('web-1/pricing', 'inside'))
    expect(direct).toContain('$10')
    expect(direct).not.toContain('age:')
    expect(see(s, { type: 'changes' })).toContain('3 hours ago')
  })

  it('scenario 7: every failure lasts exactly the timeout, and web finished the work', () => {
    const s = scenario('big-exports-fail')
    expect(see(s, { type: 'logs', hop: 'lb' })).toMatch(
      /lb GET \/api\/export\/d-\d+ status=504 duration=15\.000s target=web-\d/
    )
    const web = see(s, { type: 'logs', hop: 'web' })
    expect(web).toMatch(/export d-\d+ finished 200 in 24\.8s/)
    expect(web).toContain('client closed connection before response was written')
    expect(see(s, { type: 'timeSpent', hop: 'web' })).not.toContain('gave up')
  })

  it('scenarios 8 and 9: the same symptom at web, told apart by where billing’s time went', () => {
    const slowBilling = scenario('checkout-spins')
    const slowDatabase = scenario('everything-writes-slowly')
    expect(see(slowBilling, { type: 'logs', hop: 'web' })).toContain(
      'billing POST /charge timed out after 5000ms'
    )
    expect(see(slowBilling, { type: 'timeSpent', hop: 'billing' })).toContain(
      "billing's own work (coupon rules)"
    )
    expect(signature(observe(MODEL, slowBilling, 1, { type: 'timeSpent', hop: 'billing' }))).toBe(
      'time=self'
    )
    expect(signature(observe(MODEL, slowDatabase, 1, { type: 'timeSpent', hop: 'billing' }))).toBe(
      'time=database'
    )
    expect(signature(observe(MODEL, slowDatabase, 1, { type: 'timeSpent', hop: 'web' }))).toBe(
      'time=database'
    )
    expect(see(slowDatabase, { type: 'logs', hop: 'database' })).toContain(
      'still waiting for lock on relation documents after 1000 ms'
    )
    expect(see(slowDatabase, { type: 'dashboard', hop: 'database' })).toContain(
      'Connections in use: 100 of 100'
    )
  })

  it('scenario 10: the right address, and a connection that never opens, from one network', () => {
    const s = scenario('one-district-down')
    expect(
      see(s, { type: 'command', command: 'dig', target: 'inkwell.example', from: 'affected' })
    ).toContain('203.0.113.10\n')
    expect(see(s, curl('inkwell.example/editor', 'affected'))).toContain('curl: (28)')
    expect(see(s, curl('inkwell.example/editor', 'probe-na'))).toContain('< HTTP/2 200')
    expect(
      see(s, { type: 'command', command: 'openssl', target: 'inkwell.example', from: 'affected' })
    ).toContain('connect:errno=110')
  })

  it('matches the golden command output for each scenario’s default seed', () => {
    for (const s of SCENARIOS) {
      const refs: ObservationRef[] = [
        { type: 'command', command: 'dig', target: 'inkwell.example', from: 'probe-eu' },
        { type: 'command', command: 'openssl', target: 'inkwell.example', from: 'probe-eu' },
        curl('inkwell.example/editor', 'probe-eu'),
        ...[...s.given, ...s.evidence].filter((ref) => ref.type === 'command'),
      ]
      for (const ref of refs) expect(see(s, ref)).toMatchSnapshot(`${s.id} ${refKey(ref)}`)
    }
  })

  it('formats the faults no scenario uses, for the placement check and Page of the day', () => {
    const s = scenario('site-fading-out')
    const withFault = (hop: HopId, kind: string, scope = 0) => ({
      ...s,
      fault: faultSpace(MODEL, hop, 10).filter((fault) => fault.kind === kind)[scope],
    })
    const dig: ObservationRef = {
      type: 'command',
      command: 'dig',
      target: 'inkwell.example',
      from: 'probe-na',
    }
    const openssl: ObservationRef = { ...dig, command: 'openssl' }
    const editor = curl('inkwell.example/editor', 'probe-na')
    expect(see(withFault('dns', 'recordMissing'), dig)).toContain('status: NXDOMAIN')
    expect(see(withFault('dns', 'recordMissing'), editor)).toContain(
      'curl: (6) Could not resolve host'
    )
    expect(see(withFault('dns', 'recordMissing'), openssl)).toContain('connect:errno=22')
    expect(see(withFault('dns', 'someResolversFail', 2), dig)).toContain('status: SERVFAIL')
    expect(see(withFault('tls', 'nameMismatch'), openssl)).toContain(
      'subject=CN=edge-17.cdn.example'
    )
    expect(see(withFault('tls', 'nameMismatch'), editor)).toContain(
      "no alternative certificate subject name matches target hostname 'inkwell.example'"
    )
    expect(see(withFault('tls', 'chainIncomplete'), openssl)).toContain(
      'Verify return code: 21 (unable to verify the first certificate)'
    )
    expect(see(withFault('tls', 'chainIncomplete'), editor)).toContain(
      'unable to get local issuer certificate'
    )
    expect(see(withFault('edge', 'edgeErrors'), editor)).toContain('< server: inkwell-edge')
    expect(see(withFault('edge', 'regionDown'), editor)).toContain('curl: (28)')
    expect(see(withFault('lb', 'badTargetInRotation'), { type: 'logs', hop: 'lb' })).toContain(
      'status=502'
    )
    expect(see(withFault('web', 'overloaded', 3), { type: 'logs', hop: 'web' })).toContain(
      'request queue is full'
    )
    expect(see(withFault('search', 'slow', 1), { type: 'logs', hop: 'web' })).toContain(
      'search GET /query timed out after 1000ms'
    )
    expect(see(withFault('database', 'connectionsFull'), { type: 'logs', hop: 'web' })).toContain(
      'timed out waiting for a database connection (3000 ms)'
    )
    expect(
      see(withFault('database', 'connectionsFull'), { type: 'logs', hop: 'database' })
    ).toContain('FATAL: remaining connection slots are reserved')
  })
})

describe('a case', () => {
  const s = scenario('site-fading-out')
  const dig: ObservationRef = {
    type: 'command',
    command: 'dig',
    target: 'inkwell.example',
    from: 'probe-na',
  }

  it('starts with what the scenario gives, and opens each observation once', () => {
    const start = startCase(s)
    expect(start.opened).toEqual(s.given)
    expect(start.seed).toBe(s.seed)
    const opened = act(MODEL, s, start, { type: 'inspect', ref: dig })
    expect(opened.opened).toHaveLength(s.given.length + 1)
    expect(act(MODEL, s, opened, { type: 'inspect', ref: dig })).toBe(opened)
    expect(act(MODEL, s, start, { type: 'inspect', ref: { ...dig, from: 'affected' } })).toBe(start)
  })

  it('rejects naming before placing, and placing or hinting once placed', () => {
    const start = startCase(s)
    expect(act(MODEL, s, start, { type: 'name', kind: 'wrongAddress' })).toBe(start)
    const placed = act(MODEL, s, start, { type: 'place', hop: 'dns' })
    expect(act(MODEL, s, placed, { type: 'place', hop: 'edge' })).toBe(placed)
    expect(act(MODEL, s, placed, { type: 'hint' })).toBe(placed)
    expect(act(MODEL, s, placed, { type: 'name', kind: 'appErrors' })).toBe(placed)
    const solved = act(MODEL, s, placed, { type: 'name', kind: 'wrongAddress' })
    expect(act(MODEL, s, solved, { type: 'showMe' })).toBe(solved)
    expect(act(MODEL, s, solved, { type: 'inspect', ref: dig }).opened).toContainEqual(dig)
  })

  it('counts a right guess before the evidence is in, and says what would have settled it', () => {
    const guessed = act(MODEL, s, startCase(s), { type: 'place', hop: 'dns' })
    expect(guessed.early).toEqual({ possible: ['edge'], settle: dig })
    const looked = replay(MODEL, s, s.seed, [
      { type: 'inspect', ref: dig },
      { type: 'place', hop: 'dns' },
    ])
    expect(looked.early).toBeUndefined()
  })

  it('gives the next hint unprompted from the third wrong placement', () => {
    const wrong = (hops: readonly HopId[]) =>
      replay(
        MODEL,
        s,
        s.seed,
        hops.map((hop): PathAction => ({ type: 'place', hop }))
      )
    expect(wrong(['web', 'edge']).hintsUsed).toBe(0)
    expect(wrong(['web', 'edge', 'lb']).hintsUsed).toBe(1)
    expect(wrong(['web', 'edge', 'lb', 'tls', 'client', 'web']).hintsUsed).toBe(HINT_RUNGS)
    expect(
      allows(MODEL, s, wrong(['web', 'edge', 'lb', 'tls', 'client']), { type: 'showMe' })
    ).toBe(true)
  })
})

describe('an unaided case, as a placement check plays it', () => {
  const s = scenario('site-fading-out')
  const outcome = (actions: readonly PathAction[], seed = s.seed) =>
    unaidedOutcome(replay(MODEL, s, seed, actions))
  const place: PathAction = { type: 'place', hop: 'dns' }
  const name: PathAction = { type: 'name', kind: 'wrongAddress' }

  it('is pending until it is placed and named, whatever is opened', () => {
    expect(outcome([])).toBe('pending')
    expect(outcome(s.available.map((ref): PathAction => ({ type: 'inspect', ref })))).toBe(
      'pending'
    )
    expect(outcome([place])).toBe('pending')
  })

  it('passes on the right hop and the right kind first time, on any seed', () => {
    expect(outcome([place, name])).toBe('passed')
    expect(outcome([place, name], 2 ** 31 + 5)).toBe('passed')
  })

  it('fails on one wrong placement or one wrong kind, even if the next is right', () => {
    expect(outcome([{ type: 'place', hop: 'edge' }])).toBe('failed')
    expect(outcome([{ type: 'place', hop: 'edge' }, place, name])).toBe('failed')
    expect(outcome([place, { type: 'name', kind: 'recordMissing' }, name])).toBe('failed')
  })

  it('fails on a hint or on Show me', () => {
    expect(outcome([{ type: 'hint' }, place, name])).toBe('failed')
    const hints: readonly PathAction[] = [{ type: 'hint' }, { type: 'hint' }, { type: 'hint' }]
    expect(outcome([...hints, { type: 'showMe' }])).toBe('failed')
  })
})

describe('the set', () => {
  const step = (state: ReturnType<typeof startSet>, action: PathAction) =>
    reduceSet(MODEL, FOLLOW_THE_PACKET, state, { type: 'act', action })

  it('plays straight through with Show me, recording each attempt', () => {
    let state = startSet(FOLLOW_THE_PACKET)
    for (const [index, s] of SCENARIOS.entries()) {
      expect(isSetSolved(FOLLOW_THE_PACKET, state)).toBe(false)
      state = reduceSet(MODEL, FOLLOW_THE_PACKET, state, { type: 'select', index })
      for (let rung = 0; rung < HINT_RUNGS; rung++) state = step(state, { type: 'hint' })
      state = step(state, { type: 'showMe' })
      expect(state.cases[s.id].stage).toBe('solved')
      expect(state.attempts[s.id]).toEqual([
        { opened: expect.any(Number), hints: HINT_RUNGS, wrongPlacements: 0, shown: true },
      ])
    }
    expect(isSetSolved(FOLLOW_THE_PACKET, state)).toBe(true)
  })

  it('includes the Act II certificate scenarios and resolves them by scenario id', () => {
    expect(findPathSet('act-2-certificates')).toBe(ACT_TWO_NETPATH)
    expect(ACT_TWO_NETPATH.scenarios.map((s) => s.id)).toEqual([
      'cert-wrong-name',
      'cert-missing-intermediate',
    ])
    for (const s of ACT_TWO_NETPATH.scenarios) {
      expect(findPathScenario(s.id)).toBe(s)
      expect(faultSpace(MODEL, s.fault.hop, s.fault.startMinute)).toContainEqual(s.fault)
      expect(consistentHops(MODEL, s, s.available)).toEqual([s.fault.hop])
      const placed = act(MODEL, s, startCase(s), { type: 'place', hop: s.fault.hop })
      expect(placed.stage).toBe('naming')
      const solved = act(MODEL, s, placed, { type: 'name', kind: s.fault.kind })
      expect(solved.stage).toBe('solved')
      for (const hop of wrongHops(s)) {
        const wrong = act(MODEL, s, startCase(s), { type: 'place', hop })
        expect(wrong.stage).toBe('looking')
        expect(wrong.placements[0].feedback.length).toBeGreaterThan(20)
      }
      const kinds = MODEL.hops.find((hop) => hop.id === s.fault.hop)!.faults
      for (const kind of kinds.filter((k) => k !== s.fault.kind)) {
        expect(s.kindReplies[kind], `${s.id} ${kind}`).toBeDefined()
      }
      const shown = replay(MODEL, s, s.seed, [
        { type: 'hint' },
        { type: 'hint' },
        { type: 'hint' },
        { type: 'showMe' },
      ])
      expect(shown.stage).toBe('solved')
      expect(consistentHops(MODEL, s, shown.opened)).toEqual([s.fault.hop])
    }

    const missing = findPathScenario('cert-missing-intermediate')!
    expect(consistentHops(MODEL, missing, missing.given)).toEqual(['client', 'tls'])
    expect(
      consistentHops(MODEL, missing, [
        ...missing.given,
        { type: 'command', command: 'openssl', target: 'inkwell.example', from: 'probe-eu' },
      ])
    ).toEqual(['tls'])
  })

  it('keeps earlier attempts when a scenario is played again, with the same seed or new luck', () => {
    const [first] = SCENARIOS
    let state = startSet(FOLLOW_THE_PACKET)
    state = step(state, { type: 'place', hop: 'database' })
    state = step(state, { type: 'inspect', ref: { type: 'logs', hop: 'web' } })
    state = step(state, { type: 'place', hop: 'web' })
    expect(state.attempts[first.id]).toEqual([])
    state = step(state, { type: 'name', kind: 'appErrors' })
    expect(state.attempts[first.id]).toEqual([
      { opened: 1, hints: 0, wrongPlacements: 1, shown: false },
    ])
    expect(step(state, { type: 'place', hop: 'web' })).toBe(state)

    state = reduceSet(MODEL, FOLLOW_THE_PACKET, state, { type: 'again', seed: 42 })
    expect(state.cases[first.id]).toEqual(startCase(first, 42))
    state = step(step(state, { type: 'place', hop: 'web' }), { type: 'name', kind: 'appErrors' })
    expect(state.attempts[first.id]).toHaveLength(2)
    expect(state.attempts[first.id][1]).toEqual({
      opened: 0,
      hints: 0,
      wrongPlacements: 0,
      shown: false,
    })
  })

  it('ignores a scenario that is not there', () => {
    const state = startSet(FOLLOW_THE_PACKET)
    expect(reduceSet(MODEL, FOLLOW_THE_PACKET, state, { type: 'select', index: 99 })).toBe(state)
    expect(reduceSet(MODEL, FOLLOW_THE_PACKET, state, { type: 'select', index: 9 }).current).toBe(9)
  })
})
