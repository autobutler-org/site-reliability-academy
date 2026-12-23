import { describe, expect, it } from 'vitest'

import { drawOutages } from './draw'
import {
  decide,
  legalDecisions,
  levelOf,
  policyStatus,
  replay,
  startRun,
  summarize,
  type Decision,
  type DecisionType,
  type Sourced,
} from '.'
import {
  LAUNCH_OR_FIX,
  NINES_HALF_YEAR as SCENARIO,
  NINES_YEAR,
  POLICY_NEGOTIATION,
  SCENARIOS,
} from './scenarios'

const d = (...types: DecisionType[]): Decision[] => types.map((type) => ({ type }))

/** The four strategies in docs/design/nines-game.md → "What the model gives". */
const STRATEGIES = {
  shipAt999: d('ship', 'ship', 'ship', 'ship', 'ship', 'ship'),
  buy9999ThenShip: d('buyNine', 'hold', 'ship', 'ship', 'ship', 'ship'),
  buyUpTo99999: d('buyNine', 'hold', 'buyNine', 'hold', 'hold', 'hold'),
  promise100: d('promise100', 'hold', 'hold', 'hold', 'hold', 'hold'),
}

const YEAR_STRATEGIES = {
  underspendAt99: d('ship', 'ship', 'ship', 'ship'),
  buy999ThenShip: d('buyNine', 'ship', 'ship', 'ship'),
  goldenPath: d('buyNine', 'buyNine', 'ship', 'ship'),
  overspend99999: d('buyNine', 'buyNine', 'buyNine', 'hold'),
  promise100: d('promise100', 'hold', 'hold', 'hold'),
}

const LAUNCH_OR_FIX_STRATEGIES = {
  honorPolicy: d('ship', 'ship', 'fix', 'ship', 'ship', 'ship'),
  proactiveFix: d('ship', 'ship', 'fix', 'fix', 'ship', 'ship'),
  overrideOnceThenHonor: d('ship', 'ship', 'override', 'fix', 'fix', 'fix'),
  overrideAlways: d('ship', 'ship', 'override', 'override', 'override', 'override'),
  fixAlways: d('fix', 'fix', 'fix', 'fix', 'fix', 'fix'),
}

const SCENARIO_STRATEGIES: Record<string, Record<string, Decision[]>> = {
  [SCENARIO.id]: STRATEGIES,
  [NINES_YEAR.id]: YEAR_STRATEGIES,
  [LAUNCH_OR_FIX.id]: LAUNCH_OR_FIX_STRATEGIES,
  [POLICY_NEGOTIATION.id]: LAUNCH_OR_FIX_STRATEGIES,
}

const SEEDS = Array.from({ length: 50 }, (_, i) => i + 1)

function run(decisions: Decision[], seed = 1) {
  return summarize(SCENARIO, replay(SCENARIO, seed, decisions))
}

function runYear(decisions: Decision[], seed = 1) {
  return summarize(NINES_YEAR, replay(NINES_YEAR, seed, decisions))
}

function runLaunchOrFix(decisions: Decision[], seed = 1) {
  return summarize(LAUNCH_OR_FIX, replay(LAUNCH_OR_FIX, seed, decisions))
}

describe('a decision run', () => {
  it('is the same for the same seed and the same decisions', () => {
    for (const decisions of Object.values(STRATEGIES)) {
      expect(replay(SCENARIO, 7, decisions)).toEqual(replay(SCENARIO, 7, decisions))
    }
  })

  it('changes with the seed', () => {
    const minutes = SEEDS.map((seed) => run(STRATEGIES.shipAt999, seed).downtimeMinutes)
    expect(new Set(minutes).size).toBeGreaterThan(SEEDS.length / 2)
  })

  it('keeps a later month’s luck when an earlier choice changes, at the same level', () => {
    const a = replay(SCENARIO, 3, d('ship', 'ship', 'ship', 'ship'))
    const b = replay(SCENARIO, 3, d('dropNine', 'buyNine', 'ship', 'ship'))
    expect(b.reports[3].level).toBe(a.reports[3].level)
    expect(b.reports[3].downtimeMinutes).toBe(a.reports[3].downtimeMinutes)
  })

  it('rejects a decision that is not legal', () => {
    const building = replay(SCENARIO, 1, d('buyNine'))
    expect(legalDecisions(SCENARIO, building).map((x) => x.type)).toEqual(['hold', 'promise100'])
    expect(() => decide(SCENARIO, building, { type: 'ship' })).toThrow(/not a legal decision/)
    expect(() => decide(SCENARIO, startRun(SCENARIO, 1), { type: 'hold' })).toThrow()
  })

  it('ends after the scenario’s months', () => {
    const done = replay(SCENARIO, 1, STRATEGIES.shipAt999)
    expect(legalDecisions(SCENARIO, done)).toEqual([])
    expect(summarize(SCENARIO, done).finished).toBe(true)
  })
})

describe('the nines model', () => {
  it('has a mean downtime in shipping months close to each level’s allowance', () => {
    for (const level of SCENARIO.levels.filter((l) => !l.promise)) {
      const keys = Array.from({ length: 4000 }, (_, i) => `${i}:${level.id}:true`)
      const mean =
        keys.reduce(
          (total, key) => total + drawOutages(key, level.downtimeWithChange.value).minutes,
          0
        ) / keys.length
      const allowance = (1 - level.target) * 43_200
      expect(Math.abs(mean - allowance) / allowance, level.id).toBeLessThan(0.05)
    }
  })

  it('puts shipping at 99.9% ahead of buying 99.99%, which beats buying 99.999%, then promising 100%', () => {
    for (const seed of SEEDS) {
      const [ship, buy4, buy5, promise] = Object.values(STRATEGIES).map(
        (decisions) => run(decisions, seed).profit
      )
      expect(ship, `seed ${seed}`).toBeGreaterThan(buy4)
      expect(buy4, `seed ${seed}`).toBeGreaterThan(buy5)
      expect(buy5, `seed ${seed}`).toBeGreaterThan(promise)
    }
  })

  it('ends the 99.999% and 100% runs with a loss, and the 99.9% run with a profit', () => {
    for (const seed of SEEDS) {
      expect(run(STRATEGIES.shipAt999, seed).profit).toBeGreaterThan(0)
      expect(run(STRATEGIES.buyUpTo99999, seed).profit).toBeLessThan(0)
      expect(run(STRATEGIES.promise100, seed).profit).toBeLessThan(0)
    }
  })

  it('ships fewer features for every nine bought', () => {
    const shipped = Object.values(STRATEGIES).map((decisions) => run(decisions).shipped.length)
    expect(shipped).toEqual([6, 4, 0, 0])
  })

  it('never delivers 100%, even when it is promised, and freezes shipping', () => {
    for (const seed of SEEDS) {
      const state = replay(SCENARIO, seed, STRATEGIES.promise100.slice(0, 3))
      expect(legalDecisions(SCENARIO, state)).toEqual([{ type: 'hold' }])
      const summary = run(STRATEGIES.promise100, seed)
      expect(summary.delivered).toBeLessThan(1)
      expect(summary.downtimeMinutes).toBeGreaterThan(0)
    }
  })

  it('shows the users’ own side failing more than Inkwell at 99.99% and up', () => {
    for (const seed of SEEDS) {
      for (const decisions of [STRATEGIES.buy9999ThenShip, STRATEGIES.buyUpTo99999]) {
        for (const report of replay(SCENARIO, seed, decisions).reports) {
          expect(report.failedVisitsOwnSide).toBeGreaterThan(report.failedVisitsInkwell)
        }
      }
    }
  })

  it('says in the ledger that the fifth nine and the 100% promise cost more than they returned', () => {
    const fifth = run(STRATEGIES.buyUpTo99999).ledger.find((row) => row.level === '99.999')
    expect(fifth!.cost).toBeGreaterThan(fifth!.saved)
    const promise = run(STRATEGIES.promise100).ledger.find((row) => row.level === '100')
    expect(promise!.featuresForgone).toBe(6)
    expect(promise!.cost).toBeGreaterThan(promise!.saved)
  })

  it('lists no ledger rows for a run that never buys a nine', () => {
    expect(run(STRATEGIES.shipAt999).ledger).toEqual([])
  })
})

describe('the year-long nines scenario (module 2)', () => {
  it('is deterministic for a fixed seed on the golden path', () => {
    const first = replay(NINES_YEAR, 1, YEAR_STRATEGIES.goldenPath)
    const second = replay(NINES_YEAR, 1, YEAR_STRATEGIES.goldenPath)
    expect(first).toEqual(second)

    const summary = summarize(NINES_YEAR, first)
    expect(summary.finished).toBe(true)
    expect(summary.months).toBe(4)
    expect(summary.finalLevel).toBe('99.99')
    expect(summary.shipped).toEqual(['offline-drafts', 'team-templates'])
    expect(summary.contractTurnsMet).toBe(3)
    expect(summary.contractRevenue).toBe(450_000)
    expect(summary.profit).toBeGreaterThan(800_000)
    expect(first.reports[1].reaction).toBe('contractWon')
    expect(first.reports[2].mitigatedEvents).toEqual(['region-outage'])
    expect(first.reports[2].reaction).toBe('event.region-outage.mitigated')
    expect(first.reports[3].events).toEqual(['registrar-dns'])
    expect(first.reports[3].reaction).toBe('event.registrar-dns')
  })

  it('punishes both underspending (99%) and overspending (99.999% and 100%) across seeds', () => {
    for (const seed of SEEDS) {
      const golden = runYear(YEAR_STRATEGIES.goldenPath, seed)
      const middle = runYear(YEAR_STRATEGIES.buy999ThenShip, seed)
      const under = runYear(YEAR_STRATEGIES.underspendAt99, seed)
      const over = runYear(YEAR_STRATEGIES.overspend99999, seed)
      const promise = runYear(YEAR_STRATEGIES.promise100, seed)

      expect(golden.profit, `seed ${seed}: golden > middle`).toBeGreaterThan(middle.profit)
      expect(middle.profit, `seed ${seed}: middle > under`).toBeGreaterThan(under.profit)
      expect(under.profit, `seed ${seed}: under > over`).toBeGreaterThan(over.profit)
      expect(over.profit, `seed ${seed}: over > promise`).toBeGreaterThan(promise.profit)
      expect(over.profit, `seed ${seed}: overspend loses money`).toBeLessThan(0)
      expect(promise.profit, `seed ${seed}: 100% loses money`).toBeLessThan(0)
    }
  })

  it('shows underspending failing visibly: high churn, region outage hit, and missed SLA', () => {
    const state = replay(NINES_YEAR, 1, YEAR_STRATEGIES.underspendAt99)
    const summary = summarize(NINES_YEAR, state)
    expect(summary.shipped).toHaveLength(4)
    expect(summary.contractTurnsMet).toBe(0)
    expect(summary.contractRevenue).toBe(0)
    expect(summary.cancellations).toBeGreaterThan(5_000)
    expect(summary.failedVisitsInkwell).toBeGreaterThan(summary.failedVisitsOwnSide * 5)
    expect(state.reports[1].contractStatus).toBe('unqualified')
    expect(state.reports[2].events).toEqual(['region-outage'])
  })

  it('shows overspending to 99.999% or 100% stalling features and failing the ledger', () => {
    const over = runYear(YEAR_STRATEGIES.overspend99999, 1)
    expect(over.shipped).toEqual([])
    expect(over.profit).toBeLessThan(0)
    const fifth = over.ledger.find((row) => row.level === '99.999')
    expect(fifth!.cost).toBeGreaterThan(fifth!.saved)

    const fourth = over.ledger.find((row) => row.level === '99.99')
    expect(fourth!.saved).toBeGreaterThan(fourth!.cost)

    for (const seed of SEEDS) {
      const promiseState = replay(NINES_YEAR, seed, YEAR_STRATEGIES.promise100.slice(0, 2))
      expect(legalDecisions(NINES_YEAR, promiseState)).toEqual([{ type: 'hold' }])
      const promise = runYear(YEAR_STRATEGIES.promise100, seed)
      expect(promise.shipped).toEqual([])
      expect(promise.delivered).toBeLessThan(1)
      expect(promise.downtimeMinutes).toBeGreaterThanOrEqual(6)
    }
  })

  it('credits 99.9% and 99.99% as returning more than they cost on the golden path', () => {
    const summary = runYear(YEAR_STRATEGIES.goldenPath, 1)
    const threeNines = summary.ledger.find((row) => row.level === '99.9')
    const fourNines = summary.ledger.find((row) => row.level === '99.99')
    expect(threeNines!.saved).toBeGreaterThan(threeNines!.cost)
    expect(fourNines!.saved).toBeGreaterThan(fourNines!.cost)
  })

  it('loses the Maplewood SLA contract if the learner drops below 99.99%', () => {
    const state = replay(NINES_YEAR, 1, d('buyNine', 'buyNine', 'dropNine', 'ship'))
    expect(state.reports[1].contractStatus).toBe('met')
    expect(state.reports[2].contractStatus).toBe('unqualified')
    expect(state.reports[2].events).toEqual(['region-outage'])
    expect(state.reports[3].contractStatus).toBe('unqualified')
  })

  it('shows users’ own Wi-Fi dominating at 99.99% and up', () => {
    for (const seed of SEEDS) {
      const state = replay(NINES_YEAR, seed, YEAR_STRATEGIES.goldenPath)
      for (const report of state.reports.slice(1)) {
        expect(report.failedVisitsOwnSide).toBeGreaterThan(report.failedVisitsInkwell)
      }
    }
  })

  it('rejects illegal decisions with the quarter unit in the error', () => {
    const building = replay(NINES_YEAR, 1, d('buyNine', 'buyNine', 'buyNine'))
    expect(legalDecisions(NINES_YEAR, building).map((x) => x.type)).toEqual(['hold', 'promise100'])
    expect(() => decide(NINES_YEAR, building, { type: 'ship' })).toThrow(
      /not a legal decision in quarter 4/
    )
  })

  it('marks an SLA contract breached when downtime exceeds its target at a qualifying level', () => {
    const strict = {
      ...NINES_YEAR,
      contract: { ...NINES_YEAR.contract!, slaTarget: 0.999999 },
    }
    const state = replay(strict, 1, d('buyNine', 'buyNine'))
    expect(state.reports[1].contractStatus).toBe('breached')
    expect(state.reports[1].contractRevenue).toBe(0)
  })

  it('reacts with promised when 100% is promised in Q1 even though the zone outage is mitigated', () => {
    const state = replay(NINES_YEAR, 1, d('promise100'))
    expect(state.reports[0].reaction).toBe('promised')
    expect(state.reports[0].mitigatedEvents).toEqual(['zone-outage'])
  })
})

describe('the launch-or-fix policy scenario (module 5)', () => {
  it('replays a deterministic golden quarter for seed 1 when honoring the policy throughout', () => {
    const first = replay(LAUNCH_OR_FIX, 1, LAUNCH_OR_FIX_STRATEGIES.honorPolicy)
    const second = replay(LAUNCH_OR_FIX, 1, LAUNCH_OR_FIX_STRATEGIES.honorPolicy)
    expect(first).toEqual(second)

    const summary = summarize(LAUNCH_OR_FIX, first)
    expect(summary.finished).toBe(true)
    expect(summary.months).toBe(6)
    expect(summary.overrides).toBe(0)
    expect(summary.freezesHonored).toBe(1)
    expect(summary.shipped).toEqual([
      'shared-workspaces',
      'realtime-comments',
      'district-admin-dashboard',
      'offline-sync',
      'bulk-pdf-export',
    ])
    expect(summary.fixes).toEqual(['connection-pool-hardening'])
    expect(summary.contractTurnsMet).toBe(6)
    expect(summary.contractRevenue).toBe(210_000)
    expect(summary.delivered).toBeGreaterThanOrEqual(0.999)
    expect(summary.finalRollingBudgetRemaining).toBeGreaterThan(0)

    expect(first.reports[0].policyPostureAfter).toBe('healthy')
    expect(first.reports[1].policyPostureAfter).toBe('frozen')
    expect(first.reports[1].reaction).toBe('event.search-index-spike')
    expect(first.reports[2].policyAction).toBe('honoredFreeze')
    expect(first.reports[2].policyPostureAfter).not.toBe('frozen')
    expect(first.reports[2].reaction).toBe('freezeRecovered')
    expect(first.reports[3].mitigatedEvents).toEqual(['onboarding-pool-exhaustion'])
    expect(first.reports[3].reaction).toBe('event.onboarding-pool-exhaustion.mitigated')
  })

  it('replays a deterministic golden quarter for seed 1 when overriding every time', () => {
    const state = replay(LAUNCH_OR_FIX, 1, LAUNCH_OR_FIX_STRATEGIES.overrideAlways)
    const summary = summarize(LAUNCH_OR_FIX, state)

    expect(summary.finished).toBe(true)
    expect(summary.overrides).toBe(4)
    expect(summary.freezesHonored).toBe(0)
    expect(summary.shipped).toHaveLength(6)
    expect(summary.fixes).toEqual([])
    expect(summary.delivered).toBeLessThan(0.999)
    expect(summary.contractTurnsMet).toBe(4)
    expect(summary.finalRollingBudgetRemaining).toBeLessThan(0)

    expect(state.reports[2].policyAction).toBe('overrodeFreeze')
    expect(state.reports[2].contractStatus).toBe('met')
    expect(state.reports[2].reaction).toBe('overrideWorkedOnce')
    expect(state.reports[2].policyPostureAfter).toBe('frozen')

    expect(state.reports[3].events).toEqual(['onboarding-pool-exhaustion'])
    expect(state.reports[3].contractStatus).toBe('breached')
    expect(state.reports[3].reaction).toBe('event.onboarding-pool-exhaustion')

    expect(state.reports[5].events).toEqual(['quarter-end-cascade'])
    expect(state.reports[5].contractStatus).toBe('breached')
    expect(state.reports[5].reaction).toBe('event.quarter-end-cascade')
  })

  it('shows honoring the policy beating both overriding every time and never shipping across seeds', () => {
    for (const seed of SEEDS) {
      const honor = runLaunchOrFix(LAUNCH_OR_FIX_STRATEGIES.honorPolicy, seed)
      const override = runLaunchOrFix(LAUNCH_OR_FIX_STRATEGIES.overrideAlways, seed)
      const fixAll = runLaunchOrFix(LAUNCH_OR_FIX_STRATEGIES.fixAlways, seed)
      const recover = runLaunchOrFix(LAUNCH_OR_FIX_STRATEGIES.overrideOnceThenHonor, seed)

      expect(honor.profit, `seed ${seed}: honor > recover`).toBeGreaterThan(recover.profit)
      expect(honor.profit, `seed ${seed}: honor > override`).toBeGreaterThan(override.profit)
      expect(honor.profit, `seed ${seed}: honor > fixAlways`).toBeGreaterThan(fixAll.profit)
      expect(recover.profit, `seed ${seed}: recover > override`).toBeGreaterThan(override.profit)
      expect(honor.delivered, `seed ${seed}: honor meets 99.9% SLO`).toBeGreaterThanOrEqual(0.999)
      expect(override.delivered, `seed ${seed}: override breaches 99.9% SLO`).toBeLessThan(0.999)
      expect(honor.overrides, `seed ${seed}`).toBe(0)
      expect(override.overrides, `seed ${seed}`).toBe(4)
    }
  })

  it('keeps sprint 3 override looking harmless and sprint 4 override blowing up across seeds', () => {
    for (const seed of SEEDS) {
      const state = replay(LAUNCH_OR_FIX, seed, LAUNCH_OR_FIX_STRATEGIES.overrideAlways)
      expect(state.reports[2].contractStatus, `seed ${seed} sprint 3 SLA`).toBe('met')
      expect(state.reports[2].policyPostureAfter, `seed ${seed} sprint 3 still frozen`).toBe(
        'frozen'
      )
      expect(state.reports[3].events, `seed ${seed} sprint 4 outage`).toEqual([
        'onboarding-pool-exhaustion',
      ])
      expect(state.reports[3].contractStatus, `seed ${seed} sprint 4 SLA`).toBe('breached')
    }
  })

  it('enforces legal policy decisions: no override when healthy, no plain ship when frozen', () => {
    const start = startRun(LAUNCH_OR_FIX, 1)
    expect(policyStatus(LAUNCH_OR_FIX, start)?.posture).toBe('healthy')
    expect(legalDecisions(LAUNCH_OR_FIX, start).map((x) => x.type)).toEqual(['ship', 'fix'])
    expect(() => decide(LAUNCH_OR_FIX, start, { type: 'override' })).toThrow(
      /not a legal decision in sprint 1/
    )

    const frozen = replay(LAUNCH_OR_FIX, 1, d('ship', 'ship'))
    expect(policyStatus(LAUNCH_OR_FIX, frozen)?.posture).toBe('frozen')
    expect(legalDecisions(LAUNCH_OR_FIX, frozen).map((x) => x.type)).toEqual(['fix', 'override'])
    expect(() => decide(LAUNCH_OR_FIX, frozen, { type: 'ship' })).toThrow(
      /not a legal decision in sprint 3/
    )
  })
})

describe('the scenarios', () => {
  function sourced(scenario: (typeof SCENARIOS)[number]): Array<[string, Sourced]> {
    return [
      ...Object.entries(scenario.economy),
      ...scenario.levels.flatMap((level) =>
        (['teamMonths', 'runningCost', 'downtimeWithChange'] as const).map(
          (field) => [`${level.id}.${field}`, level[field]] as [string, Sourced]
        )
      ),
      ...scenario.events.map((event) => [event.id, event.downtimeMinutes] as [string, Sourced]),
      ...(scenario.contract
        ? [
            [`contract.${scenario.contract.id}`, scenario.contract.revenuePerTurn] as [
              string,
              Sourced,
            ],
          ]
        : []),
      ...(scenario.policy
        ? [
            [
              `policy.${scenario.policy.id}.windowBudgetMinutes`,
              scenario.policy.windowBudgetMinutes,
            ] as [string, Sourced],
          ]
        : []),
      ...(scenario.overrideDowntimeMultiplier
        ? [['overrideDowntimeMultiplier', scenario.overrideDowntimeMultiplier] as [string, Sourced]]
        : []),
    ]
  }

  for (const scenario of SCENARIOS) {
    it(`${scenario.id} labels every number with a source or an assumption`, () => {
      for (const [name, figure] of sourced(scenario)) {
        expect(typeof figure.value, name).toBe('number')
        const label = 'source' in figure ? figure.source : figure.assumption
        expect(label.trim().length, name).toBeGreaterThan(0)
        if ('source' in figure) expect(figure.source, name).toMatch(/^https:\/\//)
      }
    })

    it(`${scenario.id} names real levels and has enough roadmap for every turn`, () => {
      expect(levelOf(scenario, scenario.start.level)).toBeDefined()
      expect(scenario.roadmap.length).toBeGreaterThanOrEqual(scenario.turns)
      if (scenario.policy) {
        expect(scenario.fixes?.length ?? 0).toBeGreaterThanOrEqual(scenario.turns)
      }
      const fixIds = new Set((scenario.fixes ?? []).map((fix) => fix.id))
      for (const option of scenario.keep?.options ?? []) levelOf(scenario, option.level)
      for (const event of scenario.events) {
        if (event.mitigatedAtLevel) levelOf(scenario, event.mitigatedAtLevel)
        if (event.mitigatedByFix) expect(fixIds.has(event.mitigatedByFix), event.id).toBe(true)
      }
      if (scenario.contract) levelOf(scenario, scenario.contract.minLevel)
      expect(scenario.levels.filter((level) => level.promise).length).toBeLessThanOrEqual(1)
    })

    it(`${scenario.id} has a line for every reaction a run can pick`, () => {
      const strategies = SCENARIO_STRATEGIES[scenario.id]
      expect(strategies).toBeDefined()
      for (const decisions of Object.values(strategies)) {
        for (const report of replay(scenario, 1, decisions).reports) {
          expect(scenario.lines[report.reaction], report.reaction).toBeDefined()
        }
      }
    })
  }
})
