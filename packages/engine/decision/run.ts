import { drawOutages } from './draw'
import type {
  ContractStatus,
  Decision,
  DecisionScenario,
  DecisionType,
  LedgerRow,
  Level,
  LevelId,
  PolicyAction,
  PolicyStatus,
  RunState,
  RunSummary,
  TurnReport,
} from './types'

/** A month is 30 days, as `ch7-slo` and `telemetry/slo.ts` count it. */
export const MINUTES_PER_MONTH = 30 * 24 * 60

export function monthsPerTurn(scenario: DecisionScenario): number {
  if (scenario.turnUnit === 'quarter') return 3
  if (scenario.turnUnit === 'sprint') return 0.5
  return 1
}

export function minutesPerTurn(scenario: DecisionScenario): number {
  return MINUTES_PER_MONTH * monthsPerTurn(scenario)
}

export function buildTurns(scenario: DecisionScenario, level: Level): number {
  if (level.teamMonths.value <= 0) return 0
  return Math.max(1, Math.ceil(level.teamMonths.value / monthsPerTurn(scenario)))
}

/** Every decision type, for code that lists them (the course checks `from` against these). */
export const DECISION_TYPES: readonly DecisionType[] = [
  'ship',
  'buyNine',
  'dropNine',
  'promise100',
  'hold',
  'fix',
  'override',
]

function levelIndex(scenario: DecisionScenario, id: LevelId): number {
  const index = scenario.levels.findIndex((level) => level.id === id)
  if (index < 0) throw new Error(`scenario "${scenario.id}" has no level "${id}"`)
  return index
}

export function levelOf(scenario: DecisionScenario, id: LevelId): Level {
  return scenario.levels[levelIndex(scenario, id)]
}

/** Minutes of full outage the level's target allows in a turn: its error budget. */
export function allowanceMinutes(level: Level, months = 1): number {
  return (1 - level.target) * MINUTES_PER_MONTH * months
}

/** The level a "Buy the next nine" card would buy, if there is one to buy. */
export function nextNine(scenario: DecisionScenario, state: RunState): Level | undefined {
  const next = scenario.levels[levelIndex(scenario, state.level) + 1]
  return next && !next.promise ? next : undefined
}

/** The level a "Drop a nine" card would drop to, if there is one. */
export function previousNine(scenario: DecisionScenario, state: RunState): Level | undefined {
  return scenario.levels[levelIndex(scenario, state.level) - 1]
}

function promiseLevel(scenario: DecisionScenario): Level | undefined {
  return scenario.levels.find((level) => level.promise)
}

function policyStatusForReports(
  scenario: DecisionScenario,
  reports: readonly Pick<TurnReport, 'downtimeMinutes'>[]
): PolicyStatus | undefined {
  const { policy } = scenario
  if (!policy) return undefined
  const windowReports = reports.slice(-policy.windowTurns)
  const windowDowntimeMinutes = windowReports.reduce((total, r) => total + r.downtimeMinutes, 0)
  const budgetMinutes = policy.windowBudgetMinutes.value
  const remainingMinutes = budgetMinutes - windowDowntimeMinutes
  const remainingShare = budgetMinutes > 0 ? remainingMinutes / budgetMinutes : 0
  const posture =
    remainingMinutes <= policy.freezeAtMinutes
      ? 'frozen'
      : remainingShare <= policy.cautionShare
        ? 'caution'
        : 'healthy'
  return {
    windowDowntimeMinutes,
    budgetMinutes,
    remainingMinutes,
    remainingShare,
    posture,
  }
}

export function policyStatus(
  scenario: DecisionScenario,
  state: RunState
): PolicyStatus | undefined {
  return policyStatusForReports(scenario, state.reports)
}

export function startRun(scenario: DecisionScenario, seed: number): RunState {
  levelIndex(scenario, scenario.start.level)
  return {
    scenario: scenario.id,
    seed,
    turn: 0,
    level: scenario.start.level,
    busyMonths: 0,
    promised: false,
    shipped: [],
    fixes: [],
    overrides: 0,
    freezesHonored: 0,
    subscribers: scenario.economy.subscribers.value,
    decisions: [],
    reports: [],
  }
}

export function isFinished(scenario: DecisionScenario, state: RunState): boolean {
  return state.turn >= scenario.turns
}

/**
 * What the learner may do this month. Promising 100% is always on offer until it's made. While the
 * team is building a nine, or after a 100% promise, the month is spent holding.
 */
export function legalDecisions(scenario: DecisionScenario, state: RunState): Decision[] {
  if (isFinished(scenario, state)) return []
  const policy = policyStatus(scenario, state)
  if (policy) {
    const canShip = state.shipped.length < scenario.roadmap.length
    const canFix = state.fixes.length < (scenario.fixes?.length ?? 0)
    if (policy.posture === 'frozen') {
      return [
        ...(canFix ? [{ type: 'fix' } as const] : []),
        ...(canShip ? [{ type: 'override' } as const] : []),
      ]
    }
    return [
      ...(canShip ? [{ type: 'ship' } as const] : []),
      ...(canFix ? [{ type: 'fix' } as const] : []),
    ]
  }
  if (state.promised) return [{ type: 'hold' }]
  const promise: Decision[] = promiseLevel(scenario) ? [{ type: 'promise100' }] : []
  if (state.busyMonths > 0) return [{ type: 'hold' }, ...promise]
  return [
    ...(state.shipped.length < scenario.roadmap.length ? [{ type: 'ship' } as const] : []),
    ...(nextNine(scenario, state) ? [{ type: 'buyNine' } as const] : []),
    ...(previousNine(scenario, state) ? [{ type: 'dropNine' } as const] : []),
    ...promise,
  ]
}

function drawTurnOutages(
  baseKey: string,
  mean: number,
  months: number
): { count: number; minutes: number } {
  if (months <= 1) return drawOutages(baseKey, mean)
  let count = 0
  let minutes = 0
  for (let m = 0; m < months; m++) {
    const sample = drawOutages(`${baseKey}:m${m}`, mean / months)
    count += sample.count
    minutes += sample.minutes
  }
  return { count, minutes }
}

/** Plays one turn. Throws on a decision `legalDecisions` doesn't list. */
export function decide(scenario: DecisionScenario, state: RunState, decision: Decision): RunState {
  if (!legalDecisions(scenario, state).some((legal) => legal.type === decision.type)) {
    const unit = scenario.turnUnit ?? 'month'
    throw new Error(`"${decision.type}" is not a legal decision in ${unit} ${state.turn + 1}`)
  }
  const { economy } = scenario
  const before = levelOf(scenario, state.level)
  const policyBefore = policyStatus(scenario, state)
  let level = before
  let busyMonths = Math.max(0, state.busyMonths - 1)
  let building = busyMonths > 0 ? state.building : undefined
  let spentOn = state.busyMonths > 0 ? state.building : undefined
  let shipped: string | undefined
  let fixed: string | undefined
  let promised = state.promised

  switch (decision.type) {
    case 'ship':
    case 'override':
      shipped = scenario.roadmap[state.shipped.length].id
      break
    case 'fix':
      fixed = scenario.fixes?.[state.fixes.length]?.id
      break
    case 'buyNine':
      level = nextNine(scenario, state)!
      busyMonths = Math.max(0, buildTurns(scenario, level) - 1)
      building = busyMonths > 0 ? level.id : undefined
      spentOn = level.id
      break
    case 'dropNine':
      level = previousNine(scenario, state)!
      break
    case 'promise100':
      level = promiseLevel(scenario)!
      promised = true
      busyMonths = 0
      building = undefined
      break
  }
  if (promised) spentOn = level.id

  const changed = shipped !== undefined
  const overriding = decision.type === 'override'
  const nextFixes = fixed ? [...state.fixes, fixed] : state.fixes
  const charged = decision.type === 'dropNine' ? before : level

  const months = monthsPerTurn(scenario)
  const turnMinutes = minutesPerTurn(scenario)
  const baseMean =
    level.downtimeWithChange.value * (changed ? 1 : economy.noChangeDowntimeShare.value)
  const mean = overriding ? baseMean * (scenario.overrideDowntimeMultiplier?.value ?? 1) : baseMean
  const luck = drawTurnOutages(
    `${state.seed}:${scenario.luck ?? scenario.id}:${state.turn}:${level.id}:${changed}`,
    mean,
    months
  )
  const currentLevelIndex = levelIndex(scenario, level.id)
  const turnEvents = scenario.events.filter(
    (event) =>
      event.turn === state.turn &&
      (!event.onlyWhenChanged || changed) &&
      (!event.onlyWhenOverriding || overriding)
  )
  const isMitigated = (event: (typeof turnEvents)[number]) =>
    (event.mitigatedAtLevel !== undefined &&
      currentLevelIndex >= levelIndex(scenario, event.mitigatedAtLevel)) ||
    (event.mitigatedByFix !== undefined && state.fixes.includes(event.mitigatedByFix))
  const activeEvents = turnEvents.filter((event) => !isMitigated(event))
  const mitigatedEvents = turnEvents.filter(isMitigated)
  const downtimeMinutes =
    luck.minutes + activeEvents.reduce((sum, event) => sum + event.downtimeMinutes.value, 0)
  const downFraction = Math.min(1, downtimeMinutes / turnMinutes)

  const contract = scenario.contract
  let contractStatus: ContractStatus | undefined
  let contractRevenue = 0
  if (contract) {
    if (state.turn < contract.startTurn) {
      contractStatus = 'upcoming'
    } else if (currentLevelIndex < levelIndex(scenario, contract.minLevel)) {
      contractStatus = 'unqualified'
    } else if (1 - downFraction < contract.slaTarget) {
      contractStatus = 'breached'
    } else {
      contractStatus = 'met'
      contractRevenue = contract.revenuePerTurn.value
    }
  }

  const baseRevenue = state.subscribers * economy.price.value
  const revenue =
    baseRevenue * (1 + economy.featureLift.value * state.shipped.length) + contractRevenue
  const runningCost = charged.runningCost.value
  const lostCheckouts = revenue * downFraction
  const visits = state.subscribers * economy.visitsPerSubscriber.value
  const failedVisitsInkwell = visits * downFraction
  const failedVisitsOwnSide = visits * economy.ownSideFailureRate.value
  const allowance = allowanceMinutes(level, months)

  const policyAfter = policyStatusForReports(scenario, [...state.reports, { downtimeMinutes }])
  const policyAction: PolicyAction | undefined = policyBefore
    ? overriding
      ? 'overrodeFreeze'
      : policyBefore.posture === 'frozen' && decision.type === 'fix'
        ? 'honoredFreeze'
        : 'followed'
    : undefined

  const report: TurnReport = {
    turn: state.turn,
    decision,
    level: level.id,
    changed,
    ...(shipped ? { shipped } : {}),
    ...(fixed ? { fixed } : {}),
    ...(spentOn ? { spentOn } : {}),
    revenue,
    runningCost,
    lostCheckouts,
    profit: revenue - economy.otherCosts.value - runningCost - lostCheckouts,
    downtimeMinutes,
    allowanceMinutes: allowance,
    outages: luck.count + activeEvents.length,
    events: activeEvents.map((event) => event.id),
    mitigatedEvents: mitigatedEvents.map((event) => event.id),
    contractRevenue,
    ...(contractStatus ? { contractStatus } : {}),
    ...(policyBefore ? { policyPostureBefore: policyBefore.posture } : {}),
    ...(policyAfter
      ? {
          policyPostureAfter: policyAfter.posture,
          rollingBudgetRemaining: policyAfter.remainingMinutes,
        }
      : {}),
    ...(policyAction ? { policyAction } : {}),
    visits,
    failedVisitsInkwell,
    failedVisitsOwnSide,
    cancellations: failedVisitsInkwell * economy.cancelRate.value,
    reaction: '',
  }
  report.reaction = reactionFor(scenario, state, report)

  return {
    ...state,
    turn: state.turn + 1,
    level: level.id,
    busyMonths,
    building,
    promised,
    shipped: shipped ? [...state.shipped, shipped] : state.shipped,
    fixes: nextFixes,
    overrides: state.overrides + (overriding ? 1 : 0),
    freezesHonored: state.freezesHonored + (policyAction === 'honoredFreeze' ? 1 : 0),
    subscribers: state.subscribers - report.cancellations,
    decisions: [...state.decisions, decision],
    reports: [...state.reports, report],
  }
}

/** Which character line reacts to the turn: the most newsworthy thing that happened. */
function reactionFor(scenario: DecisionScenario, state: RunState, report: TurnReport): string {
  const candidates = [
    ...report.events.map((id) => `event.${id}`),
    report.decision.type === 'promise100' ? 'promised' : '',
    ...report.mitigatedEvents.map((id) => `event.${id}.mitigated`),
    report.policyAction === 'overrodeFreeze' && state.overrides === 0 ? 'overrideWorkedOnce' : '',
    report.policyAction === 'overrodeFreeze' ? 'override' : '',
    report.policyAction === 'honoredFreeze' && report.policyPostureAfter !== 'frozen'
      ? 'freezeRecovered'
      : '',
    report.policyAction === 'honoredFreeze' ? 'freezeHeld' : '',
    state.promised ? 'frozen' : '',
    report.contractStatus === 'unqualified' && report.turn === scenario.contract?.startTurn
      ? 'contractMissed'
      : '',
    report.contractStatus === 'met' && report.turn === scenario.contract?.startTurn
      ? 'contractWon'
      : '',
    report.downtimeMinutes > report.allowanceMinutes && report.allowanceMinutes > 0
      ? 'overBudget'
      : '',
    report.failedVisitsInkwell >= 5 * report.failedVisitsOwnSide ? 'inkwellDominates' : '',
    report.failedVisitsOwnSide >= 10 * report.failedVisitsInkwell ? 'ownSideDominates' : '',
    report.decision.type === 'hold' ? 'building' : '',
    report.decision.type,
  ]
  return candidates.find((key) => key && scenario.lines[key]) ?? ''
}

/** The run a scenario, seed and list of decisions give. Same inputs, same run, every time. */
export function replay(
  scenario: DecisionScenario,
  seed: number,
  decisions: readonly Decision[]
): RunState {
  return decisions.reduce(
    (state, decision) => decide(scenario, state, decision),
    startRun(scenario, seed)
  )
}

const sum = (reports: readonly TurnReport[], pick: (report: TurnReport) => number) =>
  reports.reduce((total, report) => total + pick(report), 0)

export function summarize(scenario: DecisionScenario, state: RunState): RunSummary {
  const { reports } = state
  const downtimeMinutes = sum(reports, (r) => r.downtimeMinutes)
  const turnMinutes = minutesPerTurn(scenario)
  const finalPolicy = policyStatus(scenario, state)
  return {
    months: reports.length,
    finished: isFinished(scenario, state),
    revenue: sum(reports, (r) => r.revenue),
    runningCost: sum(reports, (r) => r.runningCost),
    lostCheckouts: sum(reports, (r) => r.lostCheckouts),
    profit: sum(reports, (r) => r.profit),
    shipped: state.shipped,
    fixes: state.fixes,
    overrides: state.overrides,
    freezesHonored: state.freezesHonored,
    ...(finalPolicy ? { finalRollingBudgetRemaining: finalPolicy.remainingMinutes } : {}),
    downtimeMinutes,
    allowanceMinutes: sum(reports, (r) => r.allowanceMinutes),
    delivered: reports.length ? 1 - downtimeMinutes / (reports.length * turnMinutes) : 1,
    failedVisitsInkwell: sum(reports, (r) => r.failedVisitsInkwell),
    failedVisitsOwnSide: sum(reports, (r) => r.failedVisitsOwnSide),
    cancellations: sum(reports, (r) => r.cancellations),
    finalLevel: state.level,
    promised: state.promised,
    contractRevenue: sum(reports, (r) => r.contractRevenue),
    contractTurnsMet: reports.filter((r) => r.contractStatus === 'met').length,
    ledger: ledger(scenario, state),
  }
}

/**
 * Each nine the run held above where it started, priced against the level below it. Uses expected
 * downtime, not the run's luck, so the verdict on a nine doesn't depend on a lucky turn.
 *
 * - Cost: the extra running cost, plus each turn the team spent on it instead of a feature, priced
 *   at the revenue that feature would have brought by the end of the run.
 * - Saved: the lost checkouts, cancellations (priced to the end of the run), mitigated outages and
 *   contract revenue it unlocked against the level below. Expected values.
 */
function ledger(scenario: DecisionScenario, state: RunState): LedgerRow[] {
  const { economy } = scenario
  const startIndex = levelIndex(scenario, scenario.start.level)
  const reached = Math.max(-1, ...state.reports.map((r) => levelIndex(scenario, r.level)))
  const share = economy.noChangeDowntimeShare.value
  const turnMinutes = minutesPerTurn(scenario)
  const contractMinIndex = scenario.contract
    ? levelIndex(scenario, scenario.contract.minLevel)
    : undefined
  const rows: LedgerRow[] = []

  for (let index = startIndex + 1; index <= reached; index++) {
    const nine = scenario.levels[index]
    const below = scenario.levels[index - 1]
    const row: LedgerRow = {
      level: nine.id,
      monthsHeld: 0,
      runningCost: 0,
      featuresForgone: 0,
      forgoneRevenue: 0,
      saved: 0,
      cost: 0,
    }
    let subscribers = economy.subscribers.value
    for (const report of state.reports) {
      const remaining = scenario.turns - 1 - report.turn
      const baseRevenue = subscribers * economy.price.value
      const visits = subscribers * economy.visitsPerSubscriber.value
      subscribers -= report.cancellations
      if (levelIndex(scenario, report.level) < index) continue
      row.monthsHeld++
      row.runningCost += nine.runningCost.value - below.runningCost.value
      const spent = report.spentOn === nine.id
      if (spent) {
        row.featuresForgone++
        row.forgoneRevenue += economy.featureLift.value * baseRevenue * remaining
      }
      let minutesBelow = below.downtimeWithChange.value * (spent || report.changed ? 1 : share)
      const minutesHere = nine.downtimeWithChange.value * (report.changed ? 1 : share)
      for (const event of scenario.events) {
        if (event.turn !== report.turn || !event.mitigatedAtLevel) continue
        const required = levelIndex(scenario, event.mitigatedAtLevel)
        if (index >= required && index - 1 < required) {
          minutesBelow += event.downtimeMinutes.value
        }
      }
      const avoided = (minutesBelow - minutesHere) / turnMinutes
      row.saved +=
        avoided * report.revenue +
        avoided * visits * economy.cancelRate.value * economy.price.value * remaining
      if (
        scenario.contract &&
        contractMinIndex !== undefined &&
        report.turn >= scenario.contract.startTurn &&
        index >= contractMinIndex &&
        index - 1 < contractMinIndex
      ) {
        row.saved += scenario.contract.revenuePerTurn.value
      }
    }
    row.cost = row.runningCost + row.forgoneRevenue
    rows.push(row)
  }
  return rows
}
