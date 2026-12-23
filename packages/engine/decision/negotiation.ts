import { decide, policyStatus, startRun } from './run'
import type {
  AgreedClause,
  AgreedQuarter,
  CountedBudget,
  Decision,
  DecisionScenario,
  Negotiation,
  NegotiationState,
  PolicyTerms,
  RunState,
  SprintOutcome,
  SprintRuling,
  TurnReport,
} from './types'

function nodeOf(negotiation: Negotiation, id: string) {
  const node = negotiation.nodes.find((candidate) => candidate.id === id)
  if (!node) throw new Error(`negotiation has no node "${id}"`)
  return node
}

function withClause(
  clauses: readonly AgreedClause[],
  topic: string,
  text: string | undefined
): readonly AgreedClause[] {
  if (text === undefined) return clauses
  return [...clauses.filter((clause) => clause.topic !== topic), { topic, text }]
}

export function negotiate(negotiation: Negotiation, choices: readonly string[]): NegotiationState {
  const start: NegotiationState = {
    exchanges: [],
    current: nodeOf(negotiation, negotiation.start),
    terms: negotiation.defaults,
    clauses: [],
  }
  const state = choices.reduce((before, choice) => {
    const node = before.current
    const option = node?.options.find((candidate) => candidate.id === choice)
    if (!node || !option) throw new Error(`"${choice}" is not a position on the table`)
    return {
      exchanges: [...before.exchanges, { node, option }],
      current: option.next ? nodeOf(negotiation, option.next) : undefined,
      terms: { ...before.terms, ...option.terms },
      clauses: withClause(before.clauses, node.topic, option.clause),
    }
  }, start)
  return {
    ...state,
    clauses: negotiation.topics.flatMap((topic) =>
      state.clauses.filter((clause) => clause.topic === topic)
    ),
  }
}

export function agreements(negotiation: Negotiation): readonly (readonly string[])[] {
  const from = (choices: readonly string[]): readonly (readonly string[])[] => {
    const { current } = negotiate(negotiation, choices)
    return current ? current.options.flatMap((option) => from([...choices, option.id])) : [choices]
  }
  return from([])
}

export function countedBudget(
  scenario: DecisionScenario,
  terms: PolicyTerms,
  reports: readonly TurnReport[]
): CountedBudget {
  const { policy } = scenario
  if (!policy) throw new Error(`scenario "${scenario.id}" has no error budget policy`)
  const window = reports.slice(-policy.windowTurns)
  const feltMinutes = window.reduce((total, report) => total + report.downtimeMinutes, 0)
  const excludedMinutes = window.reduce(
    (total, report) =>
      total +
      scenario.events
        .filter(
          (event) =>
            report.events.includes(event.id) &&
            event.cause !== undefined &&
            terms.excluded.includes(event.cause)
        )
        .reduce((sum, event) => sum + event.downtimeMinutes.value, 0),
    0
  )
  const countedMinutes = feltMinutes - excludedMinutes
  const remainingMinutes = policy.windowBudgetMinutes.value - countedMinutes
  return {
    countedMinutes,
    feltMinutes,
    remainingMinutes,
    spent: remainingMinutes <= policy.freezeAtMinutes,
  }
}

const LAUNCHES: readonly SprintRuling[] = [
  'clear',
  'clearOnPaper',
  'noConsequence',
  'resumed',
  'overriddenByProduct',
  'exceptionGranted',
  'bypassed',
  'ignored',
]

function atException(terms: PolicyTerms, honored: SprintRuling): SprintRuling {
  switch (terms.override) {
    case 'nobody':
      return 'bypassed'
    case 'product':
      return 'overriddenByProduct'
    case 'escalate':
      return terms.productGets === 'nothing' ? 'exceptionGranted' : honored
  }
}

function rule(
  scenario: DecisionScenario,
  terms: PolicyTerms,
  state: RunState,
  earlier: readonly SprintOutcome[],
  before: CountedBudget
): SprintRuling {
  if (!before.spent) {
    return policyStatus(scenario, state)?.posture === 'frozen' ? 'clearOnPaper' : 'clear'
  }
  if (terms.whenSpent === 'nothing') return 'noConsequence'
  if (earlier.some((sprint) => sprint.ruling === 'bypassed')) {
    return state.reports.some((report) => report.contractStatus === 'breached')
      ? 'imposedFreeze'
      : 'ignored'
  }
  const exception = scenario.negotiation?.exceptionTurns.includes(state.turn) ?? false
  if (terms.whenSpent === 'slow') {
    if (earlier.at(-1)?.ruling === 'reliabilityFirst') return 'resumed'
    return exception ? atException(terms, 'exceptionWithdrawn') : 'reliabilityFirst'
  }
  return exception ? atException(terms, 'exceptionWithdrawn') : 'freezeHonored'
}

function moveFor(scenario: DecisionScenario, state: RunState, ruling: SprintRuling): Decision {
  if (!LAUNCHES.includes(ruling)) return { type: 'fix' }
  return { type: policyStatus(scenario, state)?.posture === 'frozen' ? 'override' : 'ship' }
}

export function playAgreedQuarter(
  scenario: DecisionScenario,
  seed: number,
  terms: PolicyTerms
): AgreedQuarter {
  const played = Array.from({ length: scenario.turns }).reduce<{
    readonly state: RunState
    readonly sprints: readonly SprintOutcome[]
  }>(
    ({ state, sprints }) => {
      const before = countedBudget(scenario, terms, state.reports)
      const ruling = rule(scenario, terms, state, sprints, before)
      const next = decide(scenario, state, moveFor(scenario, state, ruling))
      const report = next.reports[next.reports.length - 1]
      const after = countedBudget(scenario, terms, next.reports)
      return {
        state: next,
        sprints: [...sprints, { turn: state.turn, ruling, before, after, report }],
      }
    },
    { state: startRun(scenario, seed), sprints: [] }
  )
  const leak = played.sprints.find((sprint) => sprint.report.decision.type === 'override')
  return { terms, ...played, ...(leak ? { leak } : {}) }
}
