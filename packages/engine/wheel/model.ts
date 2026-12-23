import { trend } from '../incident/scorecard'
import { hash01, noise } from '../telemetry/rng'
import type {
  CultureSignal,
  IncidentMilestone,
  MetricJitter,
  OutcomeKind,
  RevealedHint,
  RoleMeta,
  RoleNodeContent,
  WheelAction,
  WheelChoice,
  WheelMarks,
  WheelNode,
  WheelRole,
  WheelRunSummary,
  WheelScenario,
  WheelScore,
  WheelScoreMetric,
  WheelScoreRow,
  WheelState,
} from './types'

export const BASE_SCORE = 100
export const TIME_PENALTY_PER_MINUTE = 1
export const MAX_TIME_PENALTY = 40
export const MITIGATED_ONLY_PENALTY = -25
export const UNRESOLVED_PENALTY = -50

export const ROLE_META: Readonly<Record<WheelRole, RoleMeta>> = {
  commander: {
    id: 'commander',
    label: 'Incident commander',
    seat: 'engineer',
    summary:
      'Coordinates responders, keeps roles clear, and drives decisions without doing hands-on debugging.',
  },
  ops: {
    id: 'ops',
    label: 'Operations lead',
    seat: 'engineer',
    summary:
      'Reads telemetry, tests hypotheses, mitigates customer impact, and explains the causal chain.',
  },
  comms: {
    id: 'comms',
    label: 'Communications lead',
    seat: 'non-engineer',
    summary:
      'Translates verified facts into clear, blameless status updates and internal briefings.',
  },
  liaison: {
    id: 'liaison',
    label: 'Customer liaison',
    seat: 'non-engineer',
    summary:
      'Represents affected customers in the incident room, coordinates workarounds, and protects trust.',
  },
}

export const STAGE_LABELS: Readonly<Record<RoleNodeContent['stage'], string>> = {
  detect: 'Detect',
  triage: 'Triage',
  mitigate: 'Mitigate',
  communicate: 'Communicate',
  explain: 'Explain',
  outcome: 'Outcome',
}

function findNode(scenario: WheelScenario, nodeId: string): WheelNode {
  const node = scenario.nodes.find((entry) => entry.id === nodeId)
  if (!node) {
    throw new Error(`Unknown wheel node "${nodeId}" in scenario "${scenario.id}"`)
  }
  return node
}

function roleContentOf(scenario: WheelScenario, nodeId: string, role: WheelRole): RoleNodeContent {
  const node = findNode(scenario, nodeId)
  const content = node.byRole[role]
  if (!content) {
    throw new Error(`Role "${role}" has no view on node "${nodeId}" in scenario "${scenario.id}"`)
  }
  return content
}

function buildChoiceOrders(
  scenario: WheelScenario,
  role: WheelRole,
  seed: number
): Readonly<Record<string, readonly string[]>> {
  const orders: Record<string, readonly string[]> = {}
  for (const node of scenario.nodes) {
    const content = node.byRole[role]
    if (!content || content.kind !== 'decision') continue
    orders[node.id] = [...content.choices]
      .sort(
        (left, right) =>
          hash01(`${seed}:${scenario.id}:${role}:${node.id}:${left.id}`) -
          hash01(`${seed}:${scenario.id}:${role}:${node.id}:${right.id}`)
      )
      .map((choice) => choice.id)
  }
  return orders
}

export function startWheel(
  scenario: WheelScenario,
  role: WheelRole,
  seed: number = scenario.defaultSeed
): WheelState {
  if (!scenario.roles.includes(role)) {
    throw new Error(`Role "${role}" is not playable in scenario "${scenario.id}"`)
  }
  const startContent = roleContentOf(scenario, scenario.startNodeId, role)
  return {
    scenarioId: scenario.id,
    role,
    seed,
    status: startContent.kind === 'outcome' ? 'finished' : 'running',
    paused: false,
    clockMs: 0,
    currentNodeId: scenario.startNodeId,
    nodeEnteredAtMs: 0,
    choiceOrders: buildChoiceOrders(scenario, role, seed),
    marks: {},
    revealedHints: [],
    history: [],
  }
}

export function currentNodeContent(scenario: WheelScenario, state: WheelState): RoleNodeContent {
  return roleContentOf(scenario, state.currentNodeId, state.role)
}

export function orderedChoices(scenario: WheelScenario, state: WheelState): readonly WheelChoice[] {
  const content = currentNodeContent(scenario, state)
  if (content.kind !== 'decision') return []
  const order = state.choiceOrders[state.currentNodeId]
  if (!order) return content.choices
  const byId = new Map(content.choices.map((choice) => [choice.id, choice]))
  return order.flatMap((id) => {
    const choice = byId.get(id)
    return choice ? [choice] : []
  })
}

export function nodeRevealedHints(state: WheelState): readonly RevealedHint[] {
  return state.revealedHints.filter((hint) => hint.nodeId === state.currentNodeId)
}

export function nextHintDelayMs(scenario: WheelScenario, state: WheelState): number | undefined {
  if (state.status === 'finished') return undefined
  const content = currentNodeContent(scenario, state)
  if (content.kind !== 'decision') return undefined
  const revealedIds = new Set(nodeRevealedHints(state).map((hint) => hint.hintId))
  const next = content.hints.find((hint) => !revealedIds.has(hint.id))
  if (!next) return undefined
  const elapsed = state.clockMs - state.nodeEnteredAtMs
  return Math.max(0, next.releaseAfterMs - elapsed)
}

export function formatJitteredMetric(jitter: MetricJitter, seed: number, key: string): string {
  const raw = jitter.base + noise(`${seed}:${key}`) * jitter.spread
  const clamped = Math.max(0, raw)
  const decimals = jitter.decimals ?? 0
  const formatted = decimals > 0 ? clamped.toFixed(decimals) : Math.round(clamped).toString()
  return `${formatted}${jitter.unit}`
}

function recordMarks(
  marks: WheelMarks,
  added: readonly IncidentMilestone[],
  atMs: number
): WheelMarks {
  const has = (milestone: IncidentMilestone) => added.includes(milestone)
  return {
    detectedAtMs: marks.detectedAtMs ?? (has('detected') ? atMs : undefined),
    mitigatedAtMs: marks.mitigatedAtMs ?? (has('mitigated') ? atMs : undefined),
    explainedAtMs: marks.explainedAtMs ?? (has('explained') ? atMs : undefined),
  }
}

function releaseTimedHints(scenario: WheelScenario, state: WheelState): readonly RevealedHint[] {
  const content = currentNodeContent(scenario, state)
  if (content.kind !== 'decision') return state.revealedHints
  const elapsed = state.clockMs - state.nodeEnteredAtMs
  const revealedIds = new Set(
    state.revealedHints
      .filter((hint) => hint.nodeId === state.currentNodeId)
      .map((hint) => hint.hintId)
  )
  const due = content.hints.filter(
    (hint) => !revealedIds.has(hint.id) && hint.releaseAfterMs <= elapsed
  )
  if (due.length === 0) return state.revealedHints
  const added: RevealedHint[] = due.map((hint) => ({
    nodeId: state.currentNodeId,
    hintId: hint.id,
    cost: hint.cost,
    source: 'timed',
    atMs: state.nodeEnteredAtMs + hint.releaseAfterMs,
    text: hint.text,
    ...(hint.recommendedChoiceId ? { recommendedChoiceId: hint.recommendedChoiceId } : {}),
  }))
  return [...state.revealedHints, ...added]
}

export function reduceWheel(
  scenario: WheelScenario,
  state: WheelState,
  action: WheelAction
): WheelState {
  switch (action.type) {
    case 'tick': {
      if (state.paused || state.status === 'finished' || action.deltaMs <= 0) {
        return state
      }
      const nextState: WheelState = {
        ...state,
        clockMs: state.clockMs + action.deltaMs,
      }
      const revealedHints = releaseTimedHints(scenario, nextState)
      return revealedHints === state.revealedHints ? nextState : { ...nextState, revealedHints }
    }
    case 'pause':
      return state.status === 'finished' || state.paused ? state : { ...state, paused: true }
    case 'resume':
      return state.status === 'finished' || !state.paused ? state : { ...state, paused: false }
    case 'togglePause':
      return state.status === 'finished' ? state : { ...state, paused: !state.paused }
    case 'requestHint': {
      if (state.status === 'finished') return state
      const content = currentNodeContent(scenario, state)
      if (content.kind !== 'decision') return state
      const revealedIds = new Set(nodeRevealedHints(state).map((hint) => hint.hintId))
      const next = content.hints.find((hint) => !revealedIds.has(hint.id))
      if (!next) return state
      const revealed: RevealedHint = {
        nodeId: state.currentNodeId,
        hintId: next.id,
        cost: next.cost,
        source: 'requested',
        atMs: state.clockMs,
        text: next.text,
        ...(next.recommendedChoiceId ? { recommendedChoiceId: next.recommendedChoiceId } : {}),
      }
      return {
        ...state,
        revealedHints: [...state.revealedHints, revealed],
      }
    }
    case 'choose': {
      if (state.paused || state.status === 'finished') return state
      const content = currentNodeContent(scenario, state)
      if (content.kind !== 'decision') return state
      const choice = content.choices.find((entry) => entry.id === action.choiceId)
      if (!choice) {
        throw new Error(
          `Unknown choice "${action.choiceId}" on node "${state.currentNodeId}" for role "${state.role}"`
        )
      }
      const nextClockMs = state.clockMs + choice.costMs
      const nextContent = roleContentOf(scenario, choice.nextNodeId, state.role)
      const marks = recordMarks(state.marks, choice.marks ?? [], nextClockMs)
      const culture = choice.culture ?? []
      return {
        ...state,
        status: nextContent.kind === 'outcome' ? 'finished' : 'running',
        clockMs: nextClockMs,
        currentNodeId: choice.nextNodeId,
        nodeEnteredAtMs: nextClockMs,
        marks,
        history: [
          ...state.history,
          {
            nodeId: state.currentNodeId,
            nodeTitle: content.title,
            choiceId: choice.id,
            label: choice.label,
            atMs: nextClockMs,
            costMs: choice.costMs,
            feedback: choice.feedback,
            marks: choice.marks ?? [],
            culture,
          },
        ],
        lastFeedback: {
          choiceLabel: choice.label,
          costMs: choice.costMs,
          feedback: choice.feedback,
          culture,
        },
      }
    }
    case 'restart':
      return startWheel(scenario, action.role ?? state.role, action.seed ?? state.seed)
    default:
      return action satisfies never
  }
}

export function isGoalMet(scenario: WheelScenario, state: WheelState): boolean {
  if (state.status !== 'finished') return false
  const content = currentNodeContent(scenario, state)
  if (content.kind !== 'outcome' || content.outcome.kind !== 'resolved') return false
  return state.marks.mitigatedAtMs !== undefined && state.marks.explainedAtMs !== undefined
}

function outcomePenaltyOf(kind: OutcomeKind | undefined): number {
  if (kind === 'resolved') return 0
  if (kind === 'mitigated-only') return MITIGATED_ONLY_PENALTY
  return UNRESOLVED_PENALTY
}

export function scoreRun(scenario: WheelScenario, state: WheelState): WheelScore {
  const content = currentNodeContent(scenario, state)
  const outcomeKind = content.kind === 'outcome' ? content.outcome.kind : undefined
  const outcomePoints = state.status === 'finished' ? outcomePenaltyOf(outcomeKind) : 0
  const timePenalty = Math.min(
    MAX_TIME_PENALTY,
    Math.floor(state.clockMs / 60_000) * TIME_PENALTY_PER_MINUTE
  )
  const hintPenalty = state.revealedHints.reduce((sum, hint) => sum + hint.cost, 0)
  const cultureBreakdown: readonly CultureSignal[] = state.history.flatMap((step) => step.culture)
  const cultureDelta = cultureBreakdown.reduce((sum, signal) => sum + signal.points, 0)
  const goalMet = isGoalMet(scenario, state)
  const total = Math.max(0, BASE_SCORE + outcomePoints - timePenalty - hintPenalty + cultureDelta)

  return {
    basePoints: BASE_SCORE,
    outcomePoints,
    timePenalty,
    hintPenalty,
    cultureDelta,
    total,
    ...(state.marks.detectedAtMs === undefined ? {} : { timeToDetectMs: state.marks.detectedAtMs }),
    ...(state.marks.mitigatedAtMs === undefined
      ? {}
      : { timeToMitigateMs: state.marks.mitigatedAtMs }),
    ...(state.marks.explainedAtMs === undefined
      ? {}
      : { timeToExplainMs: state.marks.explainedAtMs }),
    totalDurationMs: state.clockMs,
    hintsUsed: state.revealedHints.length,
    goalMet,
    cultureBreakdown,
  }
}

export function summarizeRun(scenario: WheelScenario, state: WheelState): WheelRunSummary {
  const content = currentNodeContent(scenario, state)
  const outcomeKind: OutcomeKind = content.kind === 'outcome' ? content.outcome.kind : 'unresolved'
  const score = scoreRun(scenario, state)
  return {
    scenarioId: state.scenarioId,
    role: state.role,
    seed: state.seed,
    outcomeKind,
    goalMet: score.goalMet,
    score,
  }
}

interface MetricSpec {
  readonly metric: WheelScoreMetric
  readonly label: string
  readonly higherIsBetter: boolean
  readonly moves: string
  readonly read: (run: WheelRunSummary) => number | undefined
}

const SCORE_SPECS: readonly MetricSpec[] = [
  {
    metric: 'timeToDetect',
    label: 'Time to detect',
    higherIsBetter: false,
    moves: 'Confirming real customer impact and scope before chasing guesses.',
    read: (run) => run.score.timeToDetectMs,
  },
  {
    metric: 'timeToMitigate',
    label: 'Time to mitigate',
    higherIsBetter: false,
    moves: 'Stopping customer impact first and coordinating with the right teammates.',
    read: (run) => run.score.timeToMitigateMs,
  },
  {
    metric: 'timeToExplain',
    label: 'Time to explain',
    higherIsBetter: false,
    moves: 'Tracing the causal chain once customers are safe instead of closing early.',
    read: (run) => run.score.timeToExplainMs,
  },
  {
    metric: 'hintsUsed',
    label: 'Hints used',
    higherIsBetter: false,
    moves: 'Pausing to read cues instead of letting timed hints trigger or asking early.',
    read: (run) => run.score.hintsUsed,
  },
  {
    metric: 'cultureDelta',
    label: 'Culture points',
    higherIsBetter: true,
    moves: 'Escalating or asking for help beats solo heroics; blameless notes beat blame.',
    read: (run) => run.score.cultureDelta,
  },
  {
    metric: 'totalScore',
    label: 'Overall score',
    higherIsBetter: true,
    moves: 'Fast mitigation and clear explanation, few hints, and healthy incident culture.',
    read: (run) => run.score.total,
  },
]

export function compareRuns(
  current: WheelRunSummary,
  past: readonly WheelRunSummary[] = []
): readonly WheelScoreRow[] {
  const matching = past.filter(
    (run) => run.scenarioId === current.scenarioId && run.role === current.role
  )
  return SCORE_SPECS.map((spec) => {
    const value = spec.read(current)
    const earlier = matching
      .map((run) => spec.read(run))
      .filter((entry): entry is number => entry !== undefined)
    const previous = earlier.at(-1)
    const base: WheelScoreRow = {
      metric: spec.metric,
      label: spec.label,
      ...(value === undefined ? {} : { value }),
      moves: spec.moves,
    }
    if (previous === undefined) return base
    const best = spec.higherIsBetter ? Math.max(...earlier) : Math.min(...earlier)
    const direction =
      value === undefined
        ? undefined
        : spec.higherIsBetter
          ? trend(previous, value)
          : trend(value, previous)
    return {
      ...base,
      previous,
      best,
      ...(direction === undefined ? {} : { trend: direction }),
    }
  })
}

export function validateScenario(scenario: WheelScenario): readonly string[] {
  const errors: string[] = []
  if (scenario.roles.length === 0) {
    errors.push(`${scenario.id}: must declare at least one playable role`)
  }
  if (new Set(scenario.roles).size !== scenario.roles.length) {
    errors.push(`${scenario.id}: duplicate roles declared`)
  }

  const eventIds = new Set<string>()
  for (const event of scenario.events ?? []) {
    if (eventIds.has(event.id)) {
      errors.push(`${scenario.id}: duplicate event id "${event.id}"`)
    }
    eventIds.add(event.id)
  }

  const nodeMap = new Map<string, WheelNode>()
  for (const node of scenario.nodes) {
    if (nodeMap.has(node.id)) {
      errors.push(`${scenario.id}: duplicate node id "${node.id}"`)
    }
    if (node.eventId && !eventIds.has(node.eventId)) {
      errors.push(`${scenario.id}: node "${node.id}" references unknown event id "${node.eventId}"`)
    }
    nodeMap.set(node.id, node)
  }

  if (!nodeMap.has(scenario.startNodeId)) {
    errors.push(`${scenario.id}: startNodeId "${scenario.startNodeId}" does not exist`)
    return errors
  }

  const reachableByAnyRole = new Set<string>()

  for (const role of scenario.roles) {
    const startNode = nodeMap.get(scenario.startNodeId)
    if (!startNode?.byRole[role]) {
      errors.push(`${scenario.id} (${role}): start node "${scenario.startNodeId}" has no role view`)
      continue
    }

    const reachable = new Set<string>([scenario.startNodeId])
    const queue: string[] = [scenario.startNodeId]
    const incoming = new Map<string, string[]>()
    const outcomes = new Set<string>()
    let hasNegativeCulture = false

    while (queue.length > 0) {
      const nodeId = queue.shift()!
      reachableByAnyRole.add(nodeId)
      const content = nodeMap.get(nodeId)?.byRole[role]
      if (!content) {
        errors.push(`${scenario.id} (${role}): reachable node "${nodeId}" has no role view`)
        continue
      }

      if (content.kind === 'outcome') {
        outcomes.add(nodeId)
        continue
      }

      if (content.choices.length === 0) {
        errors.push(`${scenario.id} (${role}): decision node "${nodeId}" has no choices`)
      }

      const choiceIds = new Set<string>()
      for (const choice of content.choices) {
        if (choiceIds.has(choice.id)) {
          errors.push(
            `${scenario.id} (${role}): node "${nodeId}" has duplicate choice id "${choice.id}"`
          )
        }
        choiceIds.add(choice.id)
        if (choice.costMs < 0) {
          errors.push(
            `${scenario.id} (${role}): choice "${choice.id}" on "${nodeId}" has negative costMs`
          )
        }
        if ((choice.culture ?? []).some((signal) => signal.points < 0)) {
          hasNegativeCulture = true
        }
        const target = nodeMap.get(choice.nextNodeId)
        if (!target) {
          errors.push(
            `${scenario.id} (${role}): choice "${choice.id}" on "${nodeId}" points to missing node "${choice.nextNodeId}"`
          )
          continue
        }
        if (!target.byRole[role]) {
          errors.push(
            `${scenario.id} (${role}): choice "${choice.id}" on "${nodeId}" targets "${choice.nextNodeId}" which has no "${role}" view`
          )
          continue
        }
        const sources = incoming.get(choice.nextNodeId) ?? []
        sources.push(nodeId)
        incoming.set(choice.nextNodeId, sources)
        if (!reachable.has(choice.nextNodeId)) {
          reachable.add(choice.nextNodeId)
          queue.push(choice.nextNodeId)
        }
      }

      if (content.hints.length === 0) {
        errors.push(`${scenario.id} (${role}): decision node "${nodeId}" has no hints`)
      } else {
        const hintIds = new Set<string>()
        let previousRelease = 0
        for (const hint of content.hints) {
          if (hintIds.has(hint.id)) {
            errors.push(
              `${scenario.id} (${role}): node "${nodeId}" has duplicate hint id "${hint.id}"`
            )
          }
          hintIds.add(hint.id)
          if (hint.cost <= 0) {
            errors.push(
              `${scenario.id} (${role}): hint "${hint.id}" on "${nodeId}" must have positive cost`
            )
          }
          if (hint.releaseAfterMs <= previousRelease) {
            errors.push(
              `${scenario.id} (${role}): hint "${hint.id}" on "${nodeId}" must release strictly after previous rung`
            )
          }
          previousRelease = hint.releaseAfterMs
        }
        const lastHint = content.hints.at(-1)!
        if (!lastHint.recommendedChoiceId || !choiceIds.has(lastHint.recommendedChoiceId)) {
          errors.push(
            `${scenario.id} (${role}): last hint on "${nodeId}" must name a valid recommendedChoiceId`
          )
        }
      }
    }

    for (const node of scenario.nodes) {
      if (node.byRole[role] && !reachable.has(node.id)) {
        errors.push(
          `${scenario.id} (${role}): node "${node.id}" has a role view that is unreachable`
        )
      }
    }

    const canReachOutcome = new Set<string>(outcomes)
    const reverseQueue = [...outcomes]
    while (reverseQueue.length > 0) {
      const targetId = reverseQueue.shift()!
      for (const sourceId of incoming.get(targetId) ?? []) {
        if (!canReachOutcome.has(sourceId)) {
          canReachOutcome.add(sourceId)
          reverseQueue.push(sourceId)
        }
      }
    }

    for (const nodeId of reachable) {
      if (!canReachOutcome.has(nodeId)) {
        errors.push(
          `${scenario.id} (${role}): node "${nodeId}" is a dead end with no path to an outcome`
        )
      }
    }

    const resolvedMitigationPaths = countMitigatedResolvedRoutes(
      nodeMap,
      scenario.startNodeId,
      role
    )
    if (resolvedMitigationPaths < 2) {
      errors.push(
        `${scenario.id} (${role}): must have at least 2 distinct mitigation routes to a resolved outcome (found ${resolvedMitigationPaths})`
      )
    }
    if (!hasNegativeCulture) {
      errors.push(
        `${scenario.id} (${role}): must include at least one tempting wrong/culture-negative choice`
      )
    }
  }

  for (const node of scenario.nodes) {
    if (!reachableByAnyRole.has(node.id)) {
      errors.push(`${scenario.id}: node "${node.id}" is unreachable from any playable role`)
    }
  }

  return errors
}

function countMitigatedResolvedRoutes(
  nodeMap: ReadonlyMap<string, WheelNode>,
  startNodeId: string,
  role: WheelRole
): number {
  const mitigationChoicesUsed = new Set<string>()
  const walk = (
    nodeId: string,
    visited: ReadonlySet<string>,
    mitigatedBy: string | undefined,
    explained: boolean
  ) => {
    const content = nodeMap.get(nodeId)?.byRole[role]
    if (!content) return
    if (content.kind === 'outcome') {
      if (content.outcome.kind === 'resolved' && mitigatedBy && explained) {
        mitigationChoicesUsed.add(mitigatedBy)
      }
      return
    }
    for (const choice of content.choices) {
      if (visited.has(choice.nextNodeId)) continue
      const nextVisited = new Set(visited)
      nextVisited.add(choice.nextNodeId)
      const marks = choice.marks ?? []
      const nextMitigated =
        mitigatedBy ?? (marks.includes('mitigated') ? `${nodeId}:${choice.id}` : undefined)
      const nextExplained = explained || marks.includes('explained')
      walk(choice.nextNodeId, nextVisited, nextMitigated, nextExplained)
    }
  }
  walk(startNodeId, new Set([startNodeId]), undefined, false)
  return mitigationChoicesUsed.size
}
