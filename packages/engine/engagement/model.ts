import { hash01 } from '../telemetry/rng'
import type {
  EngagementAction,
  EngagementEvaluation,
  EngagementModelDefinition,
  EngagementModelId,
  EngagementScenario,
  EngagementState,
  EngagementTeam,
  HarmfulTrapDefinition,
  HarmfulTrapId,
  HealthResponseEvaluation,
  OnCallHealthReport,
  ProjectedHealth,
  ResponseOption,
  ResponseOptionFeedback,
  TeamSimulationResult,
  ToilSummary,
} from './types'

export const ENGAGEMENT_MODEL_CATALOG: Readonly<
  Record<EngagementModelId, EngagementModelDefinition>
> = {
  embedded: {
    id: 'embedded',
    label: 'Embedded SRE',
    shortLabel: 'Embedded (3 units)',
    capacityCost: 3,
    summary:
      'A dedicated SRE joins the product team for multiple quarters, shares the pager, and writes code to cut toil and harden production.',
    bestFor:
      'Mature, revenue-critical services with high operational complexity, heavy toil, and strict customer SLAs.',
  },
  consulting: {
    id: 'consulting',
    label: 'Consulting / review',
    shortLabel: 'Consulting (2 units)',
    capacityCost: 2,
    summary:
      'A time-boxed review (4–6 weeks) where SRE helps set SLOs, tune alerts, or review architecture, then hands operations back to the team.',
    bestFor:
      'Capable teams with manageable toil and roadmap room to implement specific reliability improvements themselves.',
  },
  platform: {
    id: 'platform',
    label: 'Shared platform',
    shortLabel: 'Platform (1 unit)',
    capacityCost: 1,
    summary:
      'The team moves onto Inkwell’s self-service platform: standard Argh CD canary pipelines, shared Grafauxna dashboards, and managed runtime defaults.',
    bestFor:
      'Standard stateless web or API services spending too much engineering time maintaining bespoke deploy scripts and hand-rolled monitoring.',
  },
  'self-managed': {
    id: 'self-managed',
    label: 'Self-managed (no SRE)',
    shortLabel: 'Self-managed (0 units)',
    capacityCost: 0,
    summary:
      'The product team owns both building and running its service with no SRE engagement, keeping iteration fast and light.',
    bestFor:
      'Brand-new, low-traffic, or rapidly changing services without strict customer SLAs or heavy operational load yet.',
  },
}

export const HARMFUL_TRAP_CATALOG: Readonly<Record<HarmfulTrapId, HarmfulTrapDefinition>> = {
  'add-alert': {
    id: 'add-alert',
    label: 'Adding more noisy alerts',
    summary:
      'Paging on low-level machine metrics increases alert fatigue and night wake-ups when most existing pages are already non-actionable.',
  },
  'try-harder': {
    id: 'try-harder',
    label: 'Asking people to try harder',
    summary:
      'Telling an overloaded on-call rotation to stay sharper blames human willpower for systemic toil and accelerates burnout.',
  },
  'hire-hero': {
    id: 'hire-hero',
    label: 'Rewarding or hiring a hero',
    summary:
      'Giving one firefighter a bonus or hiring a night-shift hero entrenches a single point of failure instead of fixing the noisy system.',
  },
  'freeze-all': {
    id: 'freeze-all',
    label: 'Freezing all releases indefinitely',
    summary:
      'Stopping every launch chases zero pages at the expense of the business while leaving existing manual toil untouched.',
  },
}

function seededShuffle<T>(items: readonly T[], keyPrefix: string, seed: number): readonly T[] {
  const keyed = items.map((item, index) => ({
    item,
    sortKey: hash01(`${keyPrefix}:${seed}:${index}`),
    index,
  }))
  return [...keyed]
    .sort((a, b) => (a.sortKey === b.sortKey ? a.index - b.index : a.sortKey - b.sortKey))
    .map((entry) => entry.item)
}

function seededNumber(key: string, seed: number, range: readonly [number, number]): number {
  const [min, max] = range
  if (min === max) return min
  const raw = min + hash01(`${key}:${seed}`) * (max - min)
  return Math.round(raw * 10) / 10
}

export function findTeam(scenario: EngagementScenario, teamId: string): EngagementTeam | undefined {
  return scenario.teams.find((team) => team.id === teamId)
}

export function findResponseOption(
  scenario: EngagementScenario,
  optionId: string
): ResponseOption | undefined {
  return scenario.responseOptions.find((option) => option.id === optionId)
}

export function capacityUsedFor(
  scenario: EngagementScenario,
  picks: Readonly<Record<string, EngagementModelId>>
): number {
  return scenario.teams.reduce((total, team) => {
    const picked = picks[team.id]
    if (!picked) return total
    return total + ENGAGEMENT_MODEL_CATALOG[picked].capacityCost
  }, 0)
}

export function allTeamsPicked(
  scenario: EngagementScenario,
  picks: Readonly<Record<string, EngagementModelId>>
): boolean {
  return scenario.teams.every((team) => picks[team.id] !== undefined)
}

export function summarizeToil(report: OnCallHealthReport): ToilSummary {
  const toilEngineerWeeks = report.toilCategories.reduce(
    (sum, category) => sum + category.engineerWeeks,
    0
  )
  const projectEngineerWeeks = Math.max(0, report.totalEngineerWeeks - toilEngineerWeeks)
  const toilPercent = Math.round((toilEngineerWeeks / report.totalEngineerWeeks) * 1000) / 10
  const projectPercent = Math.round((projectEngineerWeeks / report.totalEngineerWeeks) * 1000) / 10
  const toilCostUsd = toilEngineerWeeks * report.costPerEngineerWeekUsd
  const projectCostUsd = projectEngineerWeeks * report.costPerEngineerWeekUsd
  const totalCostUsd = report.totalEngineerWeeks * report.costPerEngineerWeekUsd
  const ceilingEngineerWeeks = Math.round(
    (report.totalEngineerWeeks * report.toilCeilingPercent) / 100
  )
  const overCeilingWeeks = Math.max(0, toilEngineerWeeks - ceilingEngineerWeeks)
  const overCeilingCostUsd = overCeilingWeeks * report.costPerEngineerWeekUsd
  const actionablePercent = Math.round((report.actionablePages / report.totalPages) * 100)
  const nonActionablePercent = 100 - actionablePercent
  const outOfHoursPercent = Math.round((report.outOfHoursPages / report.totalPages) * 100)

  const maxRotationMember = report.rotation.reduce((highest, member) =>
    member.shifts > highest.shifts ? member : highest
  )
  const maxRotationSharePercent = Math.round((maxRotationMember.shifts / report.totalShifts) * 100)

  return {
    toilEngineerWeeks,
    projectEngineerWeeks,
    toilPercent,
    projectPercent,
    toilCostUsd,
    projectCostUsd,
    totalCostUsd,
    ceilingEngineerWeeks,
    overCeilingWeeks,
    overCeilingCostUsd,
    actionablePercent,
    nonActionablePercent,
    outOfHoursPercent,
    maxRotationMember,
    maxRotationSharePercent,
  }
}

export function evaluateEngagement(
  scenario: EngagementScenario,
  picks: Readonly<Record<string, EngagementModelId>>,
  seed: number
): EngagementEvaluation {
  const capacityUsed = capacityUsedFor(scenario, picks)
  const capacityLimit = scenario.sreCapacityUnits
  const missingTeamIds = scenario.teams
    .filter((team) => picks[team.id] === undefined)
    .map((team) => team.id)

  if (missingTeamIds.length > 0) {
    return {
      status: 'incomplete',
      missingTeamIds,
      capacityUsed,
      capacityLimit,
      goalMet: false,
      summary: `Choose an engagement model for all ${scenario.teams.length} teams before playing the next two quarters (${missingTeamIds.length} still unpicked).`,
    }
  }

  if (capacityUsed > capacityLimit) {
    const overBy = capacityUsed - capacityLimit
    const embeddedTeams = scenario.teams
      .filter((team) => picks[team.id] === 'embedded')
      .map((team) => team.name)
    const detail =
      embeddedTeams.length > 1
        ? `${embeddedTeams.join(' and ')} cannot all receive dedicated Embedded SREs at once — `
        : ''
    return {
      status: 'over-capacity',
      capacityUsed,
      capacityLimit,
      overBy,
      goalMet: false,
      summary: `Over SRE capacity: your plan requires ${capacityUsed} units, which exceeds Inkwell’s ${capacityLimit}-unit limit by ${overBy}. ${detail}SRE headcount is scarce — reserve Embedded SRE for the team that needs it most and match lighter models to the rest.`,
    }
  }

  const results: TeamSimulationResult[] = scenario.teams.map((team) => {
    const model = picks[team.id]!
    const outcome = team.outcomes[model]
    return {
      teamId: team.id,
      teamName: team.name,
      model,
      fit: outcome.fit,
      headline: outcome.headline,
      q1: outcome.q1,
      q2: outcome.q2,
      endPagesPerWeek: seededNumber(
        `${scenario.id}:${team.id}:${model}:pages`,
        seed,
        outcome.endPagesPerWeekRange
      ),
      endToilPercent: Math.round(
        seededNumber(`${scenario.id}:${team.id}:${model}:toil`, seed, outcome.endToilPercentRange)
      ),
      velocityEffect: outcome.velocityEffect,
      explanation: outcome.explanation,
    }
  })

  const bestFitCount = results.filter((result) => result.fit === 'best').length
  const goalMet = bestFitCount === scenario.teams.length
  const misfitNames = results.filter((result) => result.fit !== 'best').map((r) => r.teamName)

  const summary = goalMet
    ? `All ${scenario.teams.length} teams are matched to the right engagement model within Inkwell’s ${capacityLimit}-unit SRE capacity (${capacityUsed} of ${capacityLimit} units used).`
    : `${bestFitCount} of ${scenario.teams.length} teams got the right fit (${capacityUsed} of ${capacityLimit} SRE units used). Review the two-quarter results for ${misfitNames.join(' and ')} and try a better match.`

  return {
    status: 'simulated',
    capacityUsed,
    capacityLimit,
    results,
    bestFitCount,
    totalTeams: scenario.teams.length,
    goalMet,
    summary,
  }
}

export function evaluateHealthResponses(
  scenario: EngagementScenario,
  selectedIds: readonly string[]
): HealthResponseEvaluation {
  const selectedSet = new Set(selectedIds)
  const report = scenario.healthReport
  const baseline = summarizeToil(report)

  const helpfulOptions = scenario.responseOptions.filter(
    (option): option is Extract<ResponseOption, { readonly kind: 'helpful' }> =>
      option.kind === 'helpful'
  )

  const feedback: ResponseOptionFeedback[] = []
  const trapsEncountered: HarmfulTrapId[] = []
  let pagesDelta = 0
  let toilWeeksDelta = 0
  let rotationBalanced = false
  let helpfulPickedCount = 0
  let harmfulPickedCount = 0

  for (const option of scenario.responseOptions) {
    if (!selectedSet.has(option.id)) continue
    if (option.kind === 'helpful') {
      helpfulPickedCount += 1
      pagesDelta -= option.pagesPerShiftReduction
      toilWeeksDelta -= option.toilWeeksRecovered
      if (option.balancesRotation) rotationBalanced = true
      feedback.push({
        status: 'helpful-picked',
        optionId: option.id,
        side: option.side,
        label: option.label,
        explanation: option.explanation,
      })
    } else {
      harmfulPickedCount += 1
      pagesDelta += option.pagesPerShiftPenalty
      toilWeeksDelta += option.toilWeeksPenalty
      if (!trapsEncountered.includes(option.trap)) {
        trapsEncountered.push(option.trap)
      }
      feedback.push({
        status: 'harmful-picked',
        optionId: option.id,
        side: option.side,
        trap: option.trap,
        label: option.label,
        explanation: option.explanation,
      })
    }
  }

  const missedHelpful = helpfulOptions.filter((option) => !selectedSet.has(option.id))
  const missedHelpfulIds = missedHelpful.map((option) => option.id)
  const missedHints = missedHelpful.map((option) => option.missHint)

  const projectedPagesPerShift = Math.max(
    1,
    Math.round((report.pagesPerShift + pagesDelta) * 10) / 10
  )
  const projectedToilWeeks = Math.min(
    report.totalEngineerWeeks,
    Math.max(8, baseline.toilEngineerWeeks + toilWeeksDelta)
  )
  const projectedToilPercent =
    Math.round((projectedToilWeeks / report.totalEngineerWeeks) * 1000) / 10
  const projectedToilCostUsd = projectedToilWeeks * report.costPerEngineerWeekUsd
  const recoveredEngineerWeeks = Math.max(0, baseline.toilEngineerWeeks - projectedToilWeeks)
  const recoveredCostUsd = recoveredEngineerWeeks * report.costPerEngineerWeekUsd
  const hasHeroTrap = trapsEncountered.includes('hire-hero')
  const maxRotationSharePercent = hasHeroTrap
    ? Math.min(67, baseline.maxRotationSharePercent + 8)
    : rotationBalanced
      ? 17
      : baseline.maxRotationSharePercent

  const projected: ProjectedHealth = {
    pagesPerShift: projectedPagesPerShift,
    toilEngineerWeeks: projectedToilWeeks,
    toilPercent: projectedToilPercent,
    toilCostUsd: projectedToilCostUsd,
    recoveredEngineerWeeks,
    recoveredCostUsd,
    maxRotationSharePercent,
  }

  const goalMet = missedHelpfulIds.length === 0 && harmfulPickedCount === 0

  const summary = goalMet
    ? `Your asks and offers cut pages to ${projected.pagesPerShift}/shift, drop toil to ${projected.toilPercent}% (${projected.toilEngineerWeeks} engineer-weeks — recovering ${projected.recoveredEngineerWeeks} engineer-weeks / $${projected.recoveredCostUsd.toLocaleString('en-US')} per quarter), and rebalance the pager rotation.`
    : harmfulPickedCount > 0 && missedHelpfulIds.length > 0
      ? `Selected ${harmfulPickedCount} harmful ${harmfulPickedCount === 1 ? 'option' : 'options'} and missed ${missedHelpfulIds.length} helpful ${missedHelpfulIds.length === 1 ? 'action' : 'actions'} — remove the harmful picks below and address the remaining gaps in the report.`
      : harmfulPickedCount > 0
        ? `All ${helpfulOptions.length} helpful actions are selected, but ${harmfulPickedCount} harmful ${harmfulPickedCount === 1 ? 'choice' : 'choices'} would undercut the team — read why each flagged option backfires and uncheck it.`
        : `No harmful options picked, and ${helpfulPickedCount} of ${helpfulOptions.length} helpful actions are in place — add the remaining ${missedHelpfulIds.length} to address every unhealthy metric in the report.`

  return {
    feedback,
    helpfulPickedCount,
    totalHelpful: helpfulOptions.length,
    missedHelpfulIds,
    missedHints,
    harmfulPickedCount,
    trapsEncountered,
    projected,
    goalMet,
    summary,
  }
}

function shuffledOptionIds(
  scenario: EngagementScenario,
  side: 'ask' | 'offer',
  seed: number
): readonly string[] {
  const ids = scenario.responseOptions
    .filter((option) => option.side === side)
    .map((option) => option.id)
  return seededShuffle(ids, `${scenario.id}:responses:${side}`, seed)
}

export function startEngagement(
  scenario: EngagementScenario,
  seed = scenario.seed
): EngagementState {
  return {
    scenarioId: scenario.id,
    seed,
    modelPicks: {},
    engagementDirty: false,
    askOptionOrder: shuffledOptionIds(scenario, 'ask', seed),
    offerOptionOrder: shuffledOptionIds(scenario, 'offer', seed),
    selectedResponseIds: [],
    healthDirty: false,
    partOneMet: false,
    partTwoMet: false,
    goalMet: false,
  }
}

export function reduceEngagement(
  scenario: EngagementScenario,
  state: EngagementState,
  action: EngagementAction
): EngagementState {
  switch (action.type) {
    case 'pickModel': {
      if (!findTeam(scenario, action.teamId)) return state
      if (state.modelPicks[action.teamId] === action.model) return state
      return {
        ...state,
        modelPicks: { ...state.modelPicks, [action.teamId]: action.model },
        engagementDirty: state.engagementEvaluation !== undefined,
      }
    }
    case 'runEngagement': {
      const engagementEvaluation = evaluateEngagement(scenario, state.modelPicks, state.seed)
      const nextPartOneMet = state.partOneMet || engagementEvaluation.goalMet
      return {
        ...state,
        engagementEvaluation,
        engagementDirty: false,
        partOneMet: nextPartOneMet,
        goalMet: state.goalMet || (nextPartOneMet && state.partTwoMet),
      }
    }
    case 'toggleResponse': {
      if (!findResponseOption(scenario, action.optionId)) return state
      const alreadySelected = state.selectedResponseIds.includes(action.optionId)
      const nextSelected = alreadySelected
        ? state.selectedResponseIds.filter((id) => id !== action.optionId)
        : [...state.selectedResponseIds, action.optionId]
      return {
        ...state,
        selectedResponseIds: nextSelected,
        healthDirty: state.healthEvaluation !== undefined,
      }
    }
    case 'checkResponses': {
      const healthEvaluation = evaluateHealthResponses(scenario, state.selectedResponseIds)
      const nextPartTwoMet = state.partTwoMet || healthEvaluation.goalMet
      return {
        ...state,
        healthEvaluation,
        healthDirty: false,
        partTwoMet: nextPartTwoMet,
        goalMet: state.goalMet || (state.partOneMet && nextPartTwoMet),
      }
    }
    case 'reset':
      return startEngagement(scenario, state.seed)
    case 'reseed':
      return startEngagement(scenario, action.seed)
    default:
      return action satisfies never
  }
}
