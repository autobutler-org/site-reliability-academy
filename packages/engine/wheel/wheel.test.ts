import { describe, expect, it } from 'vitest'

import {
  BASE_SCORE,
  compareRuns,
  currentNodeContent,
  formatDuration,
  formatJitteredMetric,
  isGoalMet,
  MITIGATED_ONLY_PENALTY,
  nextHintDelayMs,
  nodeRevealedHints,
  orderedChoices,
  reduceWheel,
  ROLE_META,
  scoreRun,
  startWheel,
  summarizeRun,
  validateScenario,
  WHEEL_ROLES,
  type WheelAction,
  type WheelRole,
  type WheelScenario,
  type WheelState,
} from './index'
import {
  BILLING_RENEWAL_FREEZE,
  findWheelScenario,
  NOTEBOOKS_EXPORT_COMMAND,
  NOTEBOOKS_EXPORT_EVENTS,
  NOTEBOOKS_EXPORT_OUTAGE,
  SEARCH_TIMEOUT_STORM,
  WHEEL_SCENARIOS,
} from './scenarios'

function play(
  scenario: WheelScenario,
  role: WheelRole,
  actions: readonly WheelAction[],
  seed: number = scenario.defaultSeed
): WheelState {
  return actions.reduce(
    (state, action) => reduceWheel(scenario, state, action),
    startWheel(scenario, role, seed)
  )
}

function chooseAll(choiceIds: readonly string[]): readonly WheelAction[] {
  return choiceIds.map((choiceId) => ({ type: 'choose' as const, choiceId }))
}

describe('wheel scenarios and graph validation', () => {
  it('validates every shipped scenario cleanly across all playable roles', () => {
    expect(WHEEL_SCENARIOS).toHaveLength(4)
    expect(findWheelScenario('search-timeout-storm')).toBe(SEARCH_TIMEOUT_STORM)
    expect(findWheelScenario('billing-renewal-freeze')).toBe(BILLING_RENEWAL_FREEZE)
    expect(findWheelScenario('notebooks-export-outage')).toBe(NOTEBOOKS_EXPORT_OUTAGE)
    expect(findWheelScenario('notebooks-export-command')).toBe(NOTEBOOKS_EXPORT_COMMAND)
    expect(findWheelScenario('missing')).toBeUndefined()

    const coveredRoles = new Set(WHEEL_SCENARIOS.flatMap((scenario) => scenario.roles))
    for (const role of WHEEL_ROLES) {
      expect(coveredRoles.has(role)).toBe(true)
      expect(ROLE_META[role].id).toBe(role)
    }

    for (const scenario of WHEEL_SCENARIOS) {
      expect(scenario.roles.length).toBeGreaterThanOrEqual(2)
      expect(validateScenario(scenario)).toEqual([])
    }
  })

  it('uses only Inkwell-style gender-neutral copy across all scenarios', () => {
    const gendered = /\b(he|him|his|she|her|hers)\b/i
    for (const scenario of WHEEL_SCENARIOS) {
      expect(JSON.stringify(scenario)).not.toMatch(gendered)
    }
  })

  it('guarantees following the last hint rung on every node reaches a resolved goal state', () => {
    for (const scenario of WHEEL_SCENARIOS) {
      for (const role of scenario.roles) {
        let state = startWheel(scenario, role, scenario.defaultSeed)
        let steps = 0
        while (state.status === 'running' && steps < 20) {
          const content = currentNodeContent(scenario, state)
          expect(content.kind).toBe('decision')
          if (content.kind !== 'decision') break
          const lastHint = content.hints.at(-1)
          expect(lastHint?.recommendedChoiceId).toBeDefined()
          state = reduceWheel(scenario, state, {
            type: 'choose',
            choiceId: lastHint!.recommendedChoiceId!,
          })
          steps += 1
        }
        expect(state.status).toBe('finished')
        expect(isGoalMet(scenario, state)).toBe(true)
      }
    }
  })

  it('catches unreachable nodes, dead ends, broken hints, and missing routes', () => {
    const broken: WheelScenario = {
      id: 'broken',
      title: 'Broken',
      service: 'search',
      severity: 'SEV2',
      summary: 'Broken graph',
      setting: 'Test',
      defaultSeed: 1,
      roles: ['ops', 'ops'],
      startNodeId: 'start',
      nodes: [
        {
          id: 'start',
          byRole: {
            ops: {
              kind: 'decision',
              title: 'Start',
              stage: 'detect',
              prompt: 'Pick',
              cues: [],
              hints: [
                { id: 'h1', releaseAfterMs: 0, cost: 0, text: 'bad' },
                { id: 'h1', releaseAfterMs: 0, cost: 5, text: 'dup', recommendedChoiceId: 'nope' },
              ],
              choices: [
                {
                  id: 'c1',
                  label: 'Loop',
                  detail: 'Dead loop',
                  costMs: -1,
                  nextNodeId: 'loop',
                  feedback: 'Loop',
                },
                {
                  id: 'c1',
                  label: 'Missing',
                  detail: 'Missing',
                  costMs: 1000,
                  nextNodeId: 'missing-node',
                  feedback: 'Missing',
                },
                {
                  id: 'c2',
                  label: 'Wrong role target',
                  detail: 'No ops view',
                  costMs: 1000,
                  nextNodeId: 'comms-only',
                  feedback: 'Wrong',
                },
              ],
            },
          },
        },
        {
          id: 'loop',
          byRole: {
            ops: {
              kind: 'decision',
              title: 'Loop',
              stage: 'triage',
              prompt: 'Stuck',
              cues: [],
              hints: [],
              choices: [],
            },
          },
        },
        {
          id: 'comms-only',
          byRole: {
            comms: {
              kind: 'outcome',
              title: 'Done',
              stage: 'outcome',
              cues: [],
              outcome: { kind: 'resolved', headline: 'Done', summary: 'Done', causalChain: 'Done' },
            },
          },
        },
        {
          id: 'orphan',
          byRole: {
            ops: {
              kind: 'outcome',
              title: 'Orphan',
              stage: 'outcome',
              cues: [],
              outcome: {
                kind: 'resolved',
                headline: 'Orphan',
                summary: 'Orphan',
                causalChain: 'Orphan',
              },
            },
          },
        },
        {
          id: 'orphan',
          byRole: {},
        },
      ],
    }

    const errors = validateScenario(broken)
    expect(errors.some((e) => e.includes('duplicate roles'))).toBe(true)
    expect(errors.some((e) => e.includes('duplicate node id'))).toBe(true)
    expect(errors.some((e) => e.includes('duplicate choice id'))).toBe(true)
    expect(errors.some((e) => e.includes('negative costMs'))).toBe(true)
    expect(errors.some((e) => e.includes('missing node'))).toBe(true)
    expect(errors.some((e) => e.includes('no "ops" view'))).toBe(true)
    expect(errors.some((e) => e.includes('has no choices'))).toBe(true)
    expect(errors.some((e) => e.includes('has no hints'))).toBe(true)
    expect(errors.some((e) => e.includes('positive cost'))).toBe(true)
    expect(errors.some((e) => e.includes('strictly after'))).toBe(true)
    expect(errors.some((e) => e.includes('recommendedChoiceId'))).toBe(true)
    expect(errors.some((e) => e.includes('dead end'))).toBe(true)
    expect(errors.some((e) => e.includes('unreachable'))).toBe(true)
    expect(errors.some((e) => e.includes('at least 2 distinct mitigation routes'))).toBe(true)
    expect(errors.some((e) => e.includes('tempting wrong'))).toBe(true)

    const emptyRoles: WheelScenario = { ...broken, roles: [], startNodeId: 'nope' }
    const emptyErrors = validateScenario(emptyRoles)
    expect(emptyErrors.some((e) => e.includes('at least one playable role'))).toBe(true)
    expect(emptyErrors.some((e) => e.includes('startNodeId "nope" does not exist'))).toBe(true)

    const badEvents: WheelScenario = {
      ...NOTEBOOKS_EXPORT_OUTAGE,
      events: [NOTEBOOKS_EXPORT_EVENTS[0], NOTEBOOKS_EXPORT_EVENTS[0]],
      nodes: [
        { ...NOTEBOOKS_EXPORT_OUTAGE.nodes[0], eventId: 'missing-event' },
        ...NOTEBOOKS_EXPORT_OUTAGE.nodes.slice(1),
      ],
    }
    const eventErrors = validateScenario(badEvents)
    expect(eventErrors.some((e) => e.includes('duplicate event id'))).toBe(true)
    expect(eventErrors.some((e) => e.includes('unknown event id "missing-event"'))).toBe(true)
  })
})

describe('golden paths and determinism per incident and role', () => {
  const goldenCases: readonly {
    readonly name: string
    readonly scenario: WheelScenario
    readonly role: WheelRole
    readonly seed: number
    readonly routeA: readonly string[]
    readonly routeB: readonly string[]
    readonly expectedDurationMs: number
    readonly expectedTotal: number
  }[] = [
    {
      name: 'search-timeout-storm as ops',
      scenario: SEARCH_TIMEOUT_STORM,
      role: 'ops',
      seed: 401,
      routeA: ['ops-confirm-and-escalate', 'ops-rollback', 'ops-explain-blameless'],
      routeB: ['ops-confirm-and-escalate', 'ops-config-override', 'ops-explain-blameless'],
      expectedDurationMs: 8 * 60_000,
      expectedTotal: BASE_SCORE - 8 + 20,
    },
    {
      name: 'search-timeout-storm as comms',
      scenario: SEARCH_TIMEOUT_STORM,
      role: 'comms',
      seed: 401,
      routeA: ['comms-align-with-ops', 'comms-status-blameless', 'comms-explain-blameless'],
      routeB: ['comms-align-with-ops', 'comms-support-sync', 'comms-explain-blameless'],
      expectedDurationMs: 8 * 60_000,
      expectedTotal: BASE_SCORE - 8 + 30,
    },
    {
      name: 'billing-renewal-freeze as commander',
      scenario: BILLING_RENEWAL_FREEZE,
      role: 'commander',
      seed: 402,
      routeA: ['ic-assign-roles', 'ic-async-queue', 'ic-explain-blameless'],
      routeB: ['ic-assign-roles', 'ic-timeout-fallback', 'ic-explain-blameless'],
      expectedDurationMs: 8 * 60_000,
      expectedTotal: BASE_SCORE - 8 + 25,
    },
    {
      name: 'billing-renewal-freeze as liaison',
      scenario: BILLING_RENEWAL_FREEZE,
      role: 'liaison',
      seed: 402,
      routeA: ['liaison-escalate-deadline', 'liaison-grace-window', 'liaison-explain-blameless'],
      routeB: ['liaison-escalate-deadline', 'liaison-offline-desk', 'liaison-explain-blameless'],
      expectedDurationMs: 8 * 60_000,
      expectedTotal: BASE_SCORE - 8 + 30,
    },
  ]

  for (const testCase of goldenCases) {
    it(`plays ${testCase.name} deterministically on seed ${testCase.seed} and supports a second mitigation route`, () => {
      const run1 = play(testCase.scenario, testCase.role, chooseAll(testCase.routeA), testCase.seed)
      const run2 = play(testCase.scenario, testCase.role, chooseAll(testCase.routeA), testCase.seed)
      expect(run1).toEqual(run2)
      expect(run1.status).toBe('finished')
      expect(isGoalMet(testCase.scenario, run1)).toBe(true)

      const scoreA = scoreRun(testCase.scenario, run1)
      expect(scoreA.totalDurationMs).toBe(testCase.expectedDurationMs)
      expect(scoreA.timeToDetectMs).toBe(2 * 60_000)
      expect(scoreA.timeToMitigateMs).toBe(5 * 60_000)
      expect(scoreA.timeToExplainMs).toBe(8 * 60_000)
      expect(scoreA.hintsUsed).toBe(0)
      expect(scoreA.total).toBe(testCase.expectedTotal)

      const runB = play(testCase.scenario, testCase.role, chooseAll(testCase.routeB), testCase.seed)
      expect(isGoalMet(testCase.scenario, runB)).toBe(true)
      expect(scoreRun(testCase.scenario, runB).timeToMitigateMs).toBe(6 * 60_000)
    })
  }

  it('shuffles choice ordering and jitters metrics deterministically by seed', () => {
    const s1 = startWheel(SEARCH_TIMEOUT_STORM, 'ops', 401)
    const s2 = startWheel(SEARCH_TIMEOUT_STORM, 'ops', 401)
    expect(orderedChoices(SEARCH_TIMEOUT_STORM, s1).map((c) => c.id)).toEqual(
      orderedChoices(SEARCH_TIMEOUT_STORM, s2).map((c) => c.id)
    )

    const ordersSeen = new Set<string>()
    for (let seed = 1; seed <= 25; seed++) {
      const state = startWheel(SEARCH_TIMEOUT_STORM, 'ops', seed)
      ordersSeen.add(
        orderedChoices(SEARCH_TIMEOUT_STORM, state)
          .map((c) => c.id)
          .join(',')
      )
    }
    expect(ordersSeen.size).toBeGreaterThan(1)

    const jitter = { base: 18.2, spread: 1.4, unit: '% timeout rate', decimals: 1 }
    expect(formatJitteredMetric(jitter, 401, 'start:0')).toBe(
      formatJitteredMetric(jitter, 401, 'start:0')
    )
    expect(formatJitteredMetric(jitter, 401, 'start:0')).not.toBe(
      formatJitteredMetric(jitter, 999, 'start:0')
    )
  })
})

describe('pause and simulated clock rules', () => {
  it('never advances the clock, never releases timed hints, and blocks actions while paused', () => {
    let state = startWheel(SEARCH_TIMEOUT_STORM, 'ops', 401)
    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, { type: 'tick', deltaMs: 20_000 })
    expect(state.clockMs).toBe(20_000)
    expect(nextHintDelayMs(SEARCH_TIMEOUT_STORM, state)).toBe(25_000)

    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, { type: 'pause' })
    expect(state.paused).toBe(true)

    const pausedState = state
    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, { type: 'tick', deltaMs: 300_000 })
    expect(state).toBe(pausedState)
    expect(state.clockMs).toBe(20_000)
    expect(state.revealedHints).toHaveLength(0)

    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, {
      type: 'choose',
      choiceId: 'ops-confirm-and-escalate',
    })
    expect(state).toBe(pausedState)
    expect(state.currentNodeId).toBe('start')

    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, { type: 'requestHint' })
    expect(state.clockMs).toBe(20_000)
    expect(state.revealedHints).toHaveLength(1)
    expect(state.revealedHints[0].source).toBe('requested')

    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, { type: 'resume' })
    expect(state.paused).toBe(false)

    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, { type: 'tick', deltaMs: 10_000 })
    expect(state.clockMs).toBe(30_000)

    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, { type: 'togglePause' })
    expect(state.paused).toBe(true)
    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, { type: 'togglePause' })
    expect(state.paused).toBe(false)

    state = reduceWheel(SEARCH_TIMEOUT_STORM, state, { type: 'tick', deltaMs: 0 })
    expect(state.clockMs).toBe(30_000)
  })
})

describe('hint ladder rules', () => {
  it('releases hints by elapsed simulated time and on request, charging each rung cost', () => {
    let state = startWheel(BILLING_RENEWAL_FREEZE, 'commander', 402)
    expect(nextHintDelayMs(BILLING_RENEWAL_FREEZE, state)).toBe(45_000)

    state = reduceWheel(BILLING_RENEWAL_FREEZE, state, { type: 'tick', deltaMs: 45_000 })
    expect(nodeRevealedHints(state)).toHaveLength(1)
    expect(nodeRevealedHints(state)[0]).toMatchObject({
      hintId: 'ic-start-h1',
      cost: 5,
      source: 'timed',
      atMs: 45_000,
    })

    state = reduceWheel(BILLING_RENEWAL_FREEZE, state, { type: 'requestHint' })
    expect(nodeRevealedHints(state)).toHaveLength(2)
    expect(nodeRevealedHints(state)[1]).toMatchObject({
      hintId: 'ic-start-h2',
      cost: 8,
      source: 'requested',
      atMs: 45_000,
    })

    state = reduceWheel(BILLING_RENEWAL_FREEZE, state, { type: 'tick', deltaMs: 120_000 })
    expect(nodeRevealedHints(state)).toHaveLength(3)
    expect(nodeRevealedHints(state)[2]).toMatchObject({
      hintId: 'ic-start-h3',
      cost: 12,
      source: 'timed',
      recommendedChoiceId: 'ic-assign-roles',
    })
    expect(nextHintDelayMs(BILLING_RENEWAL_FREEZE, state)).toBeUndefined()

    const exhausted = state
    state = reduceWheel(BILLING_RENEWAL_FREEZE, state, { type: 'requestHint' })
    expect(state).toBe(exhausted)

    const score = scoreRun(BILLING_RENEWAL_FREEZE, state)
    expect(score.hintsUsed).toBe(3)
    expect(score.hintPenalty).toBe(25)
  })

  it('deducts hint costs cleanly from an otherwise identical golden run', () => {
    const clean = play(
      SEARCH_TIMEOUT_STORM,
      'ops',
      chooseAll(['ops-confirm-and-escalate', 'ops-rollback', 'ops-explain-blameless'])
    )
    const hinted = play(SEARCH_TIMEOUT_STORM, 'ops', [
      { type: 'requestHint' },
      ...chooseAll(['ops-confirm-and-escalate', 'ops-rollback', 'ops-explain-blameless']),
    ])
    const cleanScore = scoreRun(SEARCH_TIMEOUT_STORM, clean)
    const hintedScore = scoreRun(SEARCH_TIMEOUT_STORM, hinted)
    expect(hintedScore.hintsUsed).toBe(1)
    expect(hintedScore.hintPenalty).toBe(5)
    expect(hintedScore.total).toBe(cleanScore.total - 5)
  })
})

describe('culture-thread scoring and self-comparison', () => {
  it('scores escalating or asking for help strictly better than solo heroics across every role', () => {
    const opsEscalate = scoreRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'ops',
        chooseAll(['ops-confirm-and-escalate', 'ops-rollback', 'ops-explain-blameless'])
      )
    )
    const opsHero = scoreRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'ops',
        chooseAll(['ops-solo-debug', 'ops-solo-recover', 'ops-rollback', 'ops-explain-blameless'])
      )
    )
    expect(opsEscalate.cultureDelta).toBeGreaterThan(opsHero.cultureDelta)
    expect(opsEscalate.total).toBeGreaterThan(opsHero.total)

    const commsAsk = scoreRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'comms',
        chooseAll(['comms-align-with-ops', 'comms-status-blameless', 'comms-explain-blameless'])
      )
    )
    const commsSolo = scoreRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'comms',
        chooseAll([
          'comms-solo-logs',
          'comms-solo-recover',
          'comms-status-blameless',
          'comms-explain-blameless',
        ])
      )
    )
    expect(commsAsk.cultureDelta).toBeGreaterThan(commsSolo.cultureDelta)
    expect(commsAsk.total).toBeGreaterThan(commsSolo.total)

    const icDelegate = scoreRun(
      BILLING_RENEWAL_FREEZE,
      play(
        BILLING_RENEWAL_FREEZE,
        'commander',
        chooseAll(['ic-assign-roles', 'ic-async-queue', 'ic-explain-blameless'])
      )
    )
    const icHero = scoreRun(
      BILLING_RENEWAL_FREEZE,
      play(
        BILLING_RENEWAL_FREEZE,
        'commander',
        chooseAll(['ic-hero-debug', 'ic-hero-recover', 'ic-async-queue', 'ic-explain-blameless'])
      )
    )
    expect(icDelegate.cultureDelta).toBeGreaterThan(icHero.cultureDelta)
    expect(icDelegate.total).toBeGreaterThan(icHero.total)

    const liaisonEscalate = scoreRun(
      BILLING_RENEWAL_FREEZE,
      play(
        BILLING_RENEWAL_FREEZE,
        'liaison',
        chooseAll([
          'liaison-escalate-deadline',
          'liaison-grace-window',
          'liaison-explain-blameless',
        ])
      )
    )
    const liaisonSolo = scoreRun(
      BILLING_RENEWAL_FREEZE,
      play(
        BILLING_RENEWAL_FREEZE,
        'liaison',
        chooseAll([
          'liaison-solo-queue',
          'liaison-solo-recover',
          'liaison-grace-window',
          'liaison-explain-blameless',
        ])
      )
    )
    expect(liaisonEscalate.cultureDelta).toBeGreaterThan(liaisonSolo.cultureDelta)
    expect(liaisonEscalate.total).toBeGreaterThan(liaisonSolo.total)
  })

  it('scores blameless messages strictly better than blameful ones', () => {
    const opsBlameless = scoreRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'ops',
        chooseAll(['ops-confirm-and-escalate', 'ops-rollback', 'ops-explain-blameless'])
      )
    )
    const opsBlameful = scoreRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'ops',
        chooseAll(['ops-confirm-and-escalate', 'ops-rollback', 'ops-explain-blameful'])
      )
    )
    expect(opsBlameless.total).toBeGreaterThan(opsBlameful.total)
    expect(opsBlameless.cultureDelta - opsBlameful.cultureDelta).toBe(25)

    const commsBlameless = scoreRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'comms',
        chooseAll(['comms-align-with-ops', 'comms-status-blameless', 'comms-explain-blameless'])
      )
    )
    const commsBlameful = scoreRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'comms',
        chooseAll([
          'comms-align-with-ops',
          'comms-status-blame',
          'comms-revise-status',
          'comms-explain-blameless',
        ])
      )
    )
    expect(commsBlameless.total).toBeGreaterThan(commsBlameful.total)

    const liaisonBlameless = scoreRun(
      BILLING_RENEWAL_FREEZE,
      play(
        BILLING_RENEWAL_FREEZE,
        'liaison',
        chooseAll([
          'liaison-escalate-deadline',
          'liaison-grace-window',
          'liaison-explain-blameless',
        ])
      )
    )
    const liaisonBlameful = scoreRun(
      BILLING_RENEWAL_FREEZE,
      play(
        BILLING_RENEWAL_FREEZE,
        'liaison',
        chooseAll(['liaison-escalate-deadline', 'liaison-grace-window', 'liaison-explain-blameful'])
      )
    )
    expect(liaisonBlameless.total).toBeGreaterThan(liaisonBlameful.total)
  })

  it('rejects mitigated-without-explanation as not meeting the goal', () => {
    const unfinished = play(
      SEARCH_TIMEOUT_STORM,
      'ops',
      chooseAll(['ops-confirm-and-escalate', 'ops-rollback', 'ops-close-no-explain'])
    )
    expect(unfinished.status).toBe('finished')
    expect(isGoalMet(SEARCH_TIMEOUT_STORM, unfinished)).toBe(false)
    const summary = summarizeRun(SEARCH_TIMEOUT_STORM, unfinished)
    expect(summary.outcomeKind).toBe('mitigated-only')
    expect(summary.score.outcomePoints).toBe(MITIGATED_ONLY_PENALTY)
    expect(summary.score.timeToMitigateMs).toBe(5 * 60_000)
    expect(summary.score.timeToExplainMs).toBeUndefined()
  })

  it('recovers from every tempting wrong route back to a resolved goal state', () => {
    const wrongRoutes: readonly {
      readonly scenario: WheelScenario
      readonly role: WheelRole
      readonly choices: readonly string[]
    }[] = [
      {
        scenario: SEARCH_TIMEOUT_STORM,
        role: 'ops',
        choices: [
          'ops-scale-search',
          'ops-scale-recover',
          'ops-restart-db',
          'ops-detour-rollback',
          'ops-explain-blameless',
        ],
      },
      {
        scenario: SEARCH_TIMEOUT_STORM,
        role: 'comms',
        choices: [
          'comms-blame-wifi',
          'comms-speculation-recover',
          'comms-status-blameless',
          'comms-explain-blameless',
        ],
      },
      {
        scenario: BILLING_RENEWAL_FREEZE,
        role: 'commander',
        choices: [
          'ic-blind-rollback',
          'ic-rollback-recover',
          'ic-blame-vendor-wait',
          'ic-detour-async',
          'ic-explain-blameless',
        ],
      },
      {
        scenario: BILLING_RENEWAL_FREEZE,
        role: 'liaison',
        choices: [
          'liaison-promise-eta',
          'liaison-eta-recover',
          'liaison-blame-eng',
          'liaison-repair-note',
          'liaison-explain-blameless',
        ],
      },
    ]

    for (const route of wrongRoutes) {
      const finished = play(route.scenario, route.role, chooseAll(route.choices))
      expect(isGoalMet(route.scenario, finished)).toBe(true)
      expect(scoreRun(route.scenario, finished).timeToMitigateMs).toBeGreaterThan(5 * 60_000)
    }
  })

  it('compares a learner only against their own earlier runs of the same scenario and role', () => {
    const slow = summarizeRun(
      SEARCH_TIMEOUT_STORM,
      play(SEARCH_TIMEOUT_STORM, 'ops', [
        { type: 'requestHint' },
        ...chooseAll([
          'ops-solo-debug',
          'ops-solo-recover',
          'ops-rollback',
          'ops-explain-blameless',
        ]),
      ])
    )
    const fast = summarizeRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'ops',
        chooseAll(['ops-confirm-and-escalate', 'ops-rollback', 'ops-explain-blameless'])
      )
    )
    const otherRole = summarizeRun(
      SEARCH_TIMEOUT_STORM,
      play(
        SEARCH_TIMEOUT_STORM,
        'comms',
        chooseAll(['comms-align-with-ops', 'comms-status-blameless', 'comms-explain-blameless'])
      )
    )

    const firstRows = compareRuns(slow, [otherRole])
    expect(firstRows.every((row) => row.previous === undefined && row.trend === undefined)).toBe(
      true
    )

    const secondRows = compareRuns(fast, [slow, otherRole])
    const byMetric = new Map(secondRows.map((row) => [row.metric, row]))
    expect(byMetric.get('timeToDetect')?.trend).toBe('better')
    expect(byMetric.get('timeToMitigate')?.trend).toBe('better')
    expect(byMetric.get('hintsUsed')?.trend).toBe('better')
    expect(byMetric.get('cultureDelta')?.trend).toBe('better')
    expect(byMetric.get('totalScore')?.trend).toBe('better')
    expect(byMetric.get('totalScore')?.previous).toBe(slow.score.total)
    expect(byMetric.get('totalScore')?.best).toBe(slow.score.total)
    expect(formatDuration(fast.score.totalDurationMs)).toBe('8m')
  })

  it('supports restarting and guards against invalid roles or choices', () => {
    const started = startWheel(SEARCH_TIMEOUT_STORM, 'ops', 401)
    const progressed = reduceWheel(SEARCH_TIMEOUT_STORM, started, {
      type: 'choose',
      choiceId: 'ops-confirm-and-escalate',
    })
    const restarted = reduceWheel(SEARCH_TIMEOUT_STORM, progressed, {
      type: 'restart',
      role: 'comms',
      seed: 999,
    })
    expect(restarted.role).toBe('comms')
    expect(restarted.seed).toBe(999)
    expect(restarted.clockMs).toBe(0)
    expect(restarted.history).toHaveLength(0)

    expect(() => startWheel(SEARCH_TIMEOUT_STORM, 'commander', 401)).toThrow(/not playable/)
    expect(() =>
      reduceWheel(SEARCH_TIMEOUT_STORM, started, { type: 'choose', choiceId: 'does-not-exist' })
    ).toThrow(/Unknown choice/)
  })
})

describe('notebooks-export-outage (INC-204, module 6)', () => {
  it('keeps shared incident events separate from role choices across liaison and comms', () => {
    expect(NOTEBOOKS_EXPORT_OUTAGE.roles).toEqual(['liaison', 'comms'])
    expect(NOTEBOOKS_EXPORT_OUTAGE.events).toBe(NOTEBOOKS_EXPORT_EVENTS)
    expect(NOTEBOOKS_EXPORT_EVENTS.map((event) => event.id)).toEqual([
      'ev-onset',
      'ev-coordination',
      'ev-mitigation',
      'ev-recovery',
    ])
    for (const node of NOTEBOOKS_EXPORT_OUTAGE.nodes) {
      expect(node.eventId).toBeDefined()
    }
  })

  it('plays deterministic golden paths for both roles on fixed seed 403', () => {
    const liaisonA1 = play(
      NOTEBOOKS_EXPORT_OUTAGE,
      'liaison',
      chooseAll([
        'liaison-call-sev2',
        'liaison-route-via-ic',
        'liaison-guidance-tab-open',
        'liaison-explain-blameless',
      ]),
      403
    )
    const liaisonA2 = play(
      NOTEBOOKS_EXPORT_OUTAGE,
      'liaison',
      chooseAll([
        'liaison-call-sev2',
        'liaison-route-via-ic',
        'liaison-guidance-tab-open',
        'liaison-explain-blameless',
      ]),
      403
    )
    expect(liaisonA1).toEqual(liaisonA2)
    expect(isGoalMet(NOTEBOOKS_EXPORT_OUTAGE, liaisonA1)).toBe(true)
    const liaisonScoreA = scoreRun(NOTEBOOKS_EXPORT_OUTAGE, liaisonA1)
    expect(liaisonScoreA.timeToDetectMs).toBe(2 * 60_000)
    expect(liaisonScoreA.timeToMitigateMs).toBe(7 * 60_000)
    expect(liaisonScoreA.timeToExplainMs).toBe(10 * 60_000)
    expect(liaisonScoreA.cultureDelta).toBe(40)
    expect(liaisonScoreA.total).toBe(BASE_SCORE - 10 + 40)

    const liaisonB = play(
      NOTEBOOKS_EXPORT_OUTAGE,
      'liaison',
      chooseAll([
        'liaison-call-sev2',
        'liaison-route-via-ic',
        'liaison-pair-support-comms',
        'liaison-explain-blameless',
      ]),
      403
    )
    expect(isGoalMet(NOTEBOOKS_EXPORT_OUTAGE, liaisonB)).toBe(true)
    expect(scoreRun(NOTEBOOKS_EXPORT_OUTAGE, liaisonB).timeToMitigateMs).toBe(8 * 60_000)

    const commsA1 = play(
      NOTEBOOKS_EXPORT_OUTAGE,
      'comms',
      chooseAll([
        'comms-align-sev2-via-ic',
        'comms-exec-cadence',
        'comms-status-helpful',
        'comms-explain-blameless',
      ]),
      403
    )
    const commsA2 = play(
      NOTEBOOKS_EXPORT_OUTAGE,
      'comms',
      chooseAll([
        'comms-align-sev2-via-ic',
        'comms-exec-cadence',
        'comms-status-helpful',
        'comms-explain-blameless',
      ]),
      403
    )
    expect(commsA1).toEqual(commsA2)
    expect(isGoalMet(NOTEBOOKS_EXPORT_OUTAGE, commsA1)).toBe(true)
    const commsScoreA = scoreRun(NOTEBOOKS_EXPORT_OUTAGE, commsA1)
    expect(commsScoreA.timeToDetectMs).toBe(2 * 60_000)
    expect(commsScoreA.timeToMitigateMs).toBe(7 * 60_000)
    expect(commsScoreA.timeToExplainMs).toBe(10 * 60_000)
    expect(commsScoreA.cultureDelta).toBe(40)
    expect(commsScoreA.total).toBe(BASE_SCORE - 10 + 40)

    const commsB = play(
      NOTEBOOKS_EXPORT_OUTAGE,
      'comms',
      chooseAll([
        'comms-align-sev2-via-ic',
        'comms-exec-cadence',
        'comms-status-and-support-sync',
        'comms-explain-blameless',
      ]),
      403
    )
    expect(isGoalMet(NOTEBOOKS_EXPORT_OUTAGE, commsB)).toBe(true)
    expect(scoreRun(NOTEBOOKS_EXPORT_OUTAGE, commsB).timeToMitigateMs).toBe(8 * 60_000)
  })

  it('penalizes a learner who interrupts the responder and promises an ETA in both roles, while letting them recover to goal', () => {
    const liaisonGolden = scoreRun(
      NOTEBOOKS_EXPORT_OUTAGE,
      play(
        NOTEBOOKS_EXPORT_OUTAGE,
        'liaison',
        chooseAll([
          'liaison-call-sev2',
          'liaison-route-via-ic',
          'liaison-guidance-tab-open',
          'liaison-explain-blameless',
        ]),
        403
      )
    )
    const liaisonInterruptedAndEta = play(
      NOTEBOOKS_EXPORT_OUTAGE,
      'liaison',
      chooseAll([
        'liaison-call-sev2',
        'liaison-interrupt-responder',
        'liaison-interrupt-also-eta',
        'liaison-eta-recover',
        'liaison-guidance-tab-open',
        'liaison-explain-blameless',
      ]),
      403
    )
    expect(isGoalMet(NOTEBOOKS_EXPORT_OUTAGE, liaisonInterruptedAndEta)).toBe(true)
    const liaisonBadScore = scoreRun(NOTEBOOKS_EXPORT_OUTAGE, liaisonInterruptedAndEta)
    expect(liaisonBadScore.cultureBreakdown.map((signal) => signal.kind)).toContain(
      'interrupted-responder'
    )
    expect(liaisonBadScore.cultureBreakdown.map((signal) => signal.kind)).toContain(
      'unverified-speculation'
    )
    expect(liaisonBadScore.totalDurationMs).toBeGreaterThan(liaisonGolden.totalDurationMs)
    expect(liaisonBadScore.total).toBeLessThan(liaisonGolden.total)

    const commsGolden = scoreRun(
      NOTEBOOKS_EXPORT_OUTAGE,
      play(
        NOTEBOOKS_EXPORT_OUTAGE,
        'comms',
        chooseAll([
          'comms-align-sev2-via-ic',
          'comms-exec-cadence',
          'comms-status-helpful',
          'comms-explain-blameless',
        ]),
        403
      )
    )
    const commsInterruptedAndEta = play(
      NOTEBOOKS_EXPORT_OUTAGE,
      'comms',
      chooseAll([
        'comms-dm-kai-directly',
        'comms-interrupt-post-eta',
        'comms-eta-recover',
        'comms-status-helpful',
        'comms-explain-blameless',
      ]),
      403
    )
    expect(isGoalMet(NOTEBOOKS_EXPORT_OUTAGE, commsInterruptedAndEta)).toBe(true)
    const commsBadScore = scoreRun(NOTEBOOKS_EXPORT_OUTAGE, commsInterruptedAndEta)
    expect(commsBadScore.cultureBreakdown.map((signal) => signal.kind)).toContain(
      'interrupted-responder'
    )
    expect(commsBadScore.cultureBreakdown.map((signal) => signal.kind)).toContain(
      'unverified-speculation'
    )
    expect(commsBadScore.totalDurationMs).toBeGreaterThan(commsGolden.totalDurationMs)
    expect(commsBadScore.total).toBeLessThan(commsGolden.total)
  })

  it('penalizes graph-driven severity calls and every wrong status update kind (jargon, silence, blame, fake ETA)', () => {
    const wrongRoutes: readonly {
      readonly role: WheelRole
      readonly choices: readonly string[]
      readonly expectedCulture: string
    }[] = [
      {
        role: 'liaison',
        choices: [
          'liaison-call-sev3-graphs',
          'liaison-sev-recover',
          'liaison-route-via-ic',
          'liaison-send-jargon',
          'liaison-detour-guidance',
          'liaison-explain-blameless',
        ],
        expectedCulture: 'unhelpful-comms',
      },
      {
        role: 'liaison',
        choices: [
          'liaison-call-sev1-graphs',
          'liaison-sev-recover',
          'liaison-promise-eta',
          'liaison-eta-recover',
          'liaison-stay-silent',
          'liaison-detour-pair',
          'liaison-explain-blameful',
        ],
        expectedCulture: 'blameful-comms',
      },
      {
        role: 'comms',
        choices: [
          'comms-wait-for-crashes-sev3',
          'comms-sev-recover',
          'comms-promise-eta',
          'comms-eta-recover',
          'comms-status-jargon',
          'comms-detour-publish-clear',
          'comms-explain-blameless',
        ],
        expectedCulture: 'unhelpful-comms',
      },
      {
        role: 'comms',
        choices: [
          'comms-align-sev2-via-ic',
          'comms-pull-kai-exec',
          'comms-exec-interrupt-recover',
          'comms-status-silence',
          'comms-detour-publish-and-sync',
          'comms-explain-blameless',
        ],
        expectedCulture: 'interrupted-responder',
      },
      {
        role: 'comms',
        choices: [
          'comms-align-sev2-via-ic',
          'comms-exec-cadence',
          'comms-status-blame',
          'comms-detour-publish-clear',
          'comms-explain-blameful',
        ],
        expectedCulture: 'blameful-comms',
      },
    ]

    for (const route of wrongRoutes) {
      const finished = play(NOTEBOOKS_EXPORT_OUTAGE, route.role, chooseAll(route.choices), 403)
      expect(isGoalMet(NOTEBOOKS_EXPORT_OUTAGE, finished)).toBe(true)
      const score = scoreRun(NOTEBOOKS_EXPORT_OUTAGE, finished)
      expect(score.cultureBreakdown.map((signal) => signal.kind)).toContain(route.expectedCulture)
      expect(score.total).toBeLessThan(BASE_SCORE - 10 + 40)
    }

    const mitigatedOnly = play(
      NOTEBOOKS_EXPORT_OUTAGE,
      'comms',
      chooseAll([
        'comms-align-sev2-via-ic',
        'comms-exec-cadence',
        'comms-status-helpful',
        'comms-close-silent',
      ]),
      403
    )
    expect(isGoalMet(NOTEBOOKS_EXPORT_OUTAGE, mitigatedOnly)).toBe(false)
    expect(summarizeRun(NOTEBOOKS_EXPORT_OUTAGE, mitigatedOnly).outcomeKind).toBe('mitigated-only')
  })
})

describe('notebooks-export-command (INC-204, Practitioner week 16)', () => {
  const scenario = NOTEBOOKS_EXPORT_COMMAND
  const seed = 403
  const commanderGolden = [
    'commander-declare-sev2',
    'commander-assign-roles',
    'commander-shield-responder',
    'commander-page-database-oncall',
    'commander-handoff-written',
  ]
  const commsGolden = [
    'comms-first-update-plain',
    'comms-progress-plain',
    'comms-resolved-blameless',
  ]
  const kindsOf = (state: WheelState) =>
    scoreRun(scenario, state).cultureBreakdown.map((signal) => signal.kind)

  it('plays the engineers’ seats on the same incident events module 6 plays', () => {
    expect(scenario.roles).toEqual(['commander', 'comms'])
    expect(scenario.events).toBe(NOTEBOOKS_EXPORT_EVENTS)
    expect(scenario.events).toBe(NOTEBOOKS_EXPORT_OUTAGE.events)
    expect(scenario.defaultSeed).toBe(NOTEBOOKS_EXPORT_OUTAGE.defaultSeed)
    expect(scenario.severity).toBe(NOTEBOOKS_EXPORT_OUTAGE.severity)
    expect(scenario.id).not.toBe(NOTEBOOKS_EXPORT_OUTAGE.id)
    expect(NOTEBOOKS_EXPORT_OUTAGE.roles).toEqual(['liaison', 'comms'])

    const eventIds = new Set(NOTEBOOKS_EXPORT_EVENTS.map((event) => event.id))
    for (const node of scenario.nodes) {
      expect(eventIds.has(node.eventId ?? '')).toBe(true)
    }
    const eventsSeenBy = (role: WheelRole) =>
      new Set(scenario.nodes.filter((node) => node.byRole[role]).map((node) => node.eventId))
    expect(eventsSeenBy('commander')).toEqual(eventIds)
    expect(eventsSeenBy('comms')).toEqual(new Set(['ev-onset', 'ev-mitigation', 'ev-recovery']))

    const startOf = (played: WheelScenario) =>
      played.nodes.find((node) => node.id === played.startNodeId)?.eventId
    expect(startOf(scenario)).toBe(startOf(NOTEBOOKS_EXPORT_OUTAGE))
  })

  it('plays a deterministic golden path as commander on fixed seed 403, with a second mitigation route', () => {
    const golden = play(scenario, 'commander', chooseAll(commanderGolden), seed)
    expect(golden).toEqual(play(scenario, 'commander', chooseAll(commanderGolden), seed))
    expect(isGoalMet(scenario, golden)).toBe(true)
    const score = scoreRun(scenario, golden)
    expect(score.totalDurationMs).toBe(12 * 60_000)
    expect(score.timeToDetectMs).toBe(2 * 60_000)
    expect(score.timeToMitigateMs).toBe(9 * 60_000)
    expect(score.timeToExplainMs).toBe(12 * 60_000)
    expect(score.hintsUsed).toBe(0)
    expect(score.cultureDelta).toBe(50)
    expect(score.total).toBe(BASE_SCORE - 12 + 50)
    expect(kindsOf(golden)).toEqual([
      'escalated-well',
      'delegated-well',
      'protected-responder',
      'escalated-well',
      'kept-timeline',
    ])

    const waitedThenPaged = play(
      scenario,
      'commander',
      chooseAll([
        'commander-declare-sev2',
        'commander-assign-roles',
        'commander-shield-responder',
        'commander-wait-then-page',
        'commander-stay-and-close',
      ]),
      seed
    )
    expect(isGoalMet(scenario, waitedThenPaged)).toBe(true)
    expect(scoreRun(scenario, waitedThenPaged).totalDurationMs).toBe(16 * 60_000)
    expect(scoreRun(scenario, waitedThenPaged).total).toBe(BASE_SCORE - 16 + 40)
  })

  it('scores a commander who debugs alone far below one who stays in the seat, and does not meet the goal', () => {
    const golden = scoreRun(scenario, play(scenario, 'commander', chooseAll(commanderGolden), seed))
    const alone = play(
      scenario,
      'commander',
      chooseAll([
        'commander-declare-sev2',
        'commander-do-it-all',
        'commander-debug-alone',
        'commander-keep-debugging',
      ]),
      seed
    )
    expect(alone.status).toBe('finished')
    expect(alone.currentNodeId).toBe('outcome-no-commander')
    expect(isGoalMet(scenario, alone)).toBe(false)
    const summary = summarizeRun(scenario, alone)
    expect(summary.outcomeKind).toBe('mitigated-only')
    expect(summary.score.outcomePoints).toBe(MITIGATED_ONLY_PENALTY)
    expect(summary.score.totalDurationMs).toBe(25 * 60_000)
    expect(summary.score.timeToExplainMs).toBeUndefined()
    expect(summary.score.cultureDelta).toBe(10 - 15 - 15 - 15)
    expect(summary.score.total).toBe(BASE_SCORE + MITIGATED_ONLY_PENALTY - 25 - 35)
    expect(kindsOf(alone).filter((kind) => kind === 'solo-heroics')).toHaveLength(3)
    expect(summary.score.total).toBeLessThan(golden.total)
    expect(summary.score.timeToMitigateMs).toBeGreaterThan(golden.timeToMitigateMs ?? 0)
  })

  it('lets a commander who started debugging step back into the seat and still reach the goal', () => {
    const golden = scoreRun(scenario, play(scenario, 'commander', chooseAll(commanderGolden), seed))
    const recovered = play(
      scenario,
      'commander',
      chooseAll([
        'commander-declare-sev2',
        'commander-assign-roles',
        'commander-debug-alone',
        'commander-step-back',
        'commander-page-database-oncall',
        'commander-handoff-written',
      ]),
      seed
    )
    expect(isGoalMet(scenario, recovered)).toBe(true)
    const score = scoreRun(scenario, recovered)
    expect(kindsOf(recovered)).toContain('solo-heroics')
    expect(score.totalDurationMs).toBe(21 * 60_000)
    expect(score.cultureDelta).toBeLessThan(golden.cultureDelta)
    expect(score.total).toBeLessThan(golden.total)
  })

  it('scores every other commander shortcut below the golden path, and a quiet exit as not done', () => {
    const golden = scoreRun(scenario, play(scenario, 'commander', chooseAll(commanderGolden), seed))
    const swaps: readonly (readonly [number, string, string])[] = [
      [0, 'commander-declare-sev3-graphs', 'unverified-speculation'],
      [0, 'commander-declare-sev1-graphs', 'unverified-speculation'],
      [1, 'commander-everyone-help-kai', 'interrupted-responder'],
      [2, 'commander-pull-kai-to-vp', 'interrupted-responder'],
      [3, 'commander-tell-kai-to-try', 'solo-heroics'],
    ]
    for (const [index, choiceId, kind] of swaps) {
      const route = commanderGolden.map((golden, at) => (at === index ? choiceId : golden))
      const finished = play(scenario, 'commander', chooseAll(route), seed)
      expect(isGoalMet(scenario, finished)).toBe(true)
      expect(kindsOf(finished)).toContain(kind)
      expect(scoreRun(scenario, finished).total).toBeLessThan(golden.total)
      expect(scoreRun(scenario, finished).totalDurationMs).toBeGreaterThan(golden.totalDurationMs)
    }

    const quiet = play(
      scenario,
      'commander',
      chooseAll([...commanderGolden.slice(0, 4), 'commander-leave-quietly']),
      seed
    )
    expect(summarizeRun(scenario, quiet).outcomeKind).toBe('mitigated-only')
    expect(isGoalMet(scenario, quiet)).toBe(false)
  })

  it('plays a deterministic golden path as communications lead: three status updates on seed 403', () => {
    const golden = play(scenario, 'comms', chooseAll(commsGolden), seed)
    expect(golden).toEqual(play(scenario, 'comms', chooseAll(commsGolden), seed))
    expect(golden.history.map((step) => step.nodeId)).toEqual([
      'start',
      'update-progress',
      'update-resolved',
    ])
    expect(isGoalMet(scenario, golden)).toBe(true)
    const score = scoreRun(scenario, golden)
    expect(score.totalDurationMs).toBe(7 * 60_000)
    expect(score.cultureDelta).toBe(30)
    expect(score.total).toBe(BASE_SCORE - 7 + 30)

    const withSupport = play(
      scenario,
      'comms',
      chooseAll([
        'comms-first-update-plain',
        'comms-progress-with-support',
        'comms-resolved-blameless',
      ]),
      seed
    )
    expect(isGoalMet(scenario, withSupport)).toBe(true)
    expect(scoreRun(scenario, withSupport).total).toBe(BASE_SCORE - 8 + 35)
  })

  it('penalizes each way a status update fails: silence, a guessed cause, a promised time, jargon and blame', () => {
    const golden = scoreRun(scenario, play(scenario, 'comms', chooseAll(commsGolden), seed))
    const swaps: readonly (readonly [number, string, string])[] = [
      [0, 'comms-first-update-wait', 'unhelpful-comms'],
      [0, 'comms-first-update-guess', 'unverified-speculation'],
      [1, 'comms-progress-eta', 'unverified-speculation'],
      [1, 'comms-progress-jargon', 'unhelpful-comms'],
      [1, 'comms-progress-skip', 'unhelpful-comms'],
      [2, 'comms-resolved-blameful', 'blameful-comms'],
    ]
    for (const [index, choiceId, kind] of swaps) {
      const route = commsGolden.map((golden, at) => (at === index ? choiceId : golden))
      const finished = play(scenario, 'comms', chooseAll(route), seed)
      expect(isGoalMet(scenario, finished)).toBe(true)
      expect(kindsOf(finished)).toContain(kind)
      expect(scoreRun(scenario, finished).total).toBeLessThan(golden.total)
    }

    const silent = play(
      scenario,
      'comms',
      chooseAll([...commsGolden.slice(0, 2), 'comms-resolved-silent']),
      seed
    )
    expect(summarizeRun(scenario, silent).outcomeKind).toBe('mitigated-only')
    expect(isGoalMet(scenario, silent)).toBe(false)
  })

  it('runs the status updates under the clock: a learner who waits pays for timed hints, and pause stops it', () => {
    const waited = play(scenario, 'comms', [{ type: 'tick', deltaMs: 60_000 }], seed)
    expect(nodeRevealedHints(waited).map((hint) => hint.hintId)).toEqual([
      'comms-first-h1',
      'comms-first-h2',
    ])
    expect(scoreRun(scenario, waited).hintPenalty).toBe(13)

    const paused = play(
      scenario,
      'comms',
      [{ type: 'pause' }, { type: 'tick', deltaMs: 60_000 }],
      seed
    )
    expect(paused.clockMs).toBe(0)
    expect(nodeRevealedHints(paused)).toEqual([])

    const commanderWaited = play(scenario, 'commander', [{ type: 'tick', deltaMs: 60_000 }], seed)
    expect(nodeRevealedHints(commanderWaited)).toHaveLength(1)
  })
})
