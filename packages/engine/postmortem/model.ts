import { hash01 } from '../telemetry/rng'
import type {
  BacklogItem,
  BlamingSentence,
  MarkEvaluation,
  PostmortemAction,
  PostmortemScenario,
  PostmortemSectionId,
  PostmortemSentence,
  PostmortemState,
  QuarterMonthEvent,
  QuarterOutcomeKind,
  QuarterSimulation,
  RewriteEvaluation,
  RewriteFeedback,
  RewriteFlaw,
  RewriteFlawDefinition,
  RiskMitigation,
  ScheduledBacklog,
} from './types'

export const SECTION_LABELS: Readonly<Record<PostmortemSectionId, string>> = {
  summary: 'Summary',
  impact: 'Customer impact',
  timeline: 'Timeline',
  contributingFactors: 'Contributing factors',
  whatWentWell: 'What went well',
}

export const REWRITE_FLAW_CATALOG: Readonly<Record<RewriteFlaw, RewriteFlawDefinition>> = {
  'blame-shifted': {
    id: 'blame-shifted',
    label: 'Blame moved to someone else',
    summary: 'Points the finger at a different person or team instead of fixing the system.',
  },
  'passive-hides-fact': {
    id: 'passive-hides-fact',
    label: 'Passive voice hides what happened',
    summary: 'Uses vague phrasing that obscures the concrete cause and how the outage unfolded.',
  },
  'drops-the-fact': {
    id: 'drops-the-fact',
    label: 'Drops the concrete fact',
    summary:
      'Sounds polite but deletes the specific operational detail needed to prevent a repeat.',
  },
}

export function seededShuffle<T>(
  items: readonly T[],
  keyPrefix: string,
  seed: number
): readonly T[] {
  const keyed = items.map((item, index) => ({
    item,
    sortKey: hash01(`${keyPrefix}:${seed}:${index}`),
    index,
  }))
  return [...keyed]
    .sort((a, b) => (a.sortKey === b.sortKey ? a.index - b.index : a.sortKey - b.sortKey))
    .map((entry) => entry.item)
}

export function blamingSentencesOf(
  scenario: Pick<PostmortemScenario, 'sentences'>
): readonly BlamingSentence[] {
  return scenario.sentences.filter(
    (sentence): sentence is BlamingSentence => sentence.kind === 'blaming'
  )
}

export function findSentence(
  scenario: Pick<PostmortemScenario, 'sentences'>,
  sentenceId: string
): PostmortemSentence | undefined {
  return scenario.sentences.find((sentence) => sentence.id === sentenceId)
}

export function findBacklogItem(
  scenario: PostmortemScenario,
  itemId: string
): BacklogItem | undefined {
  return scenario.backlog.find((item) => item.id === itemId)
}

export function schedulePlan(
  scenario: PostmortemScenario,
  backlogOrder: readonly string[]
): ScheduledBacklog {
  const byId = new Map(scenario.backlog.map((item) => [item.id, item]))
  const scheduledIds: string[] = []
  const deferredIds: string[] = []
  let usedWeeks = 0
  let cutReached = false
  let actionItemsScheduled = 0
  let featuresScheduled = 0

  for (const itemId of backlogOrder) {
    const item = byId.get(itemId)
    if (!item) continue
    if (!cutReached && usedWeeks + item.costWeeks <= scenario.quarterCapacityWeeks) {
      scheduledIds.push(item.id)
      usedWeeks += item.costWeeks
      if (item.kind === 'action-item') actionItemsScheduled += 1
      else featuresScheduled += 1
    } else {
      cutReached = true
      deferredIds.push(item.id)
    }
  }

  return {
    scheduledIds,
    deferredIds,
    usedWeeks,
    remainingWeeks: scenario.quarterCapacityWeeks - usedWeeks,
    actionItemsScheduled,
    featuresScheduled,
  }
}

function activeMitigations(
  scenario: PostmortemScenario,
  scheduledIds: readonly string[]
): ReadonlySet<RiskMitigation> {
  const scheduled = new Set(scheduledIds)
  const mitigations = new Set<RiskMitigation>()
  for (const item of scenario.backlog) {
    if (item.kind === 'action-item' && scheduled.has(item.id)) {
      for (const mitigation of item.mitigations) {
        mitigations.add(mitigation)
      }
    }
  }
  return mitigations
}

export function seededInt(key: string, seed: number, min: number, max: number): number {
  return min + Math.floor(hash01(`${key}:${seed}`) * (max - min + 1))
}

export function simulateQuarter(
  scenario: PostmortemScenario,
  backlogOrder: readonly string[],
  seed: number
): QuarterSimulation {
  const schedule = schedulePlan(scenario, backlogOrder)
  const scheduledSet = new Set(schedule.scheduledIds)
  const mitigations = activeMitigations(scenario, schedule.scheduledIds)

  const hasPoolIsolation = mitigations.has('pool-isolation')
  const hasConfigGuardrails = mitigations.has('config-guardrails')
  const hasFastDetection = mitigations.has('fast-detection')

  const month1Outage = hasPoolIsolation
    ? 0
    : hasFastDetection
      ? seededInt(`${scenario.id}:m1-fast`, seed, 16, 20)
      : seededInt(`${scenario.id}:m1-slow`, seed, 48, 56)

  const month1Event: QuarterMonthEvent = hasPoolIsolation
    ? {
        month: 1,
        label: 'Month 1 — August',
        title: 'Back-to-school batch PDF export surge',
        status: 'prevented',
        outageMinutes: 0,
        detail:
          'School districts exported 3,000 student notebooks on day one of term. Isolated export capacity absorbed the burst while live document saves stayed green.',
      }
    : {
        month: 1,
        label: 'Month 1 — August',
        title: 'Back-to-school batch PDF export surge',
        status: 'recurred',
        outageMinutes: month1Outage,
        detail: hasFastDetection
          ? `Batch exports saturated the shared database pool again, blocking live saves for ${month1Outage} minutes. Save-error alerts cut detection to 2 minutes, but customers still hit the same outage.`
          : `Batch exports saturated the shared database pool again, blocking live saves for ${month1Outage} minutes until Support flagged the surge in #platform.`,
      }

  const month2Outage = hasConfigGuardrails
    ? 0
    : hasFastDetection
      ? seededInt(`${scenario.id}:m2-fast`, seed, 14, 18)
      : seededInt(`${scenario.id}:m2-slow`, seed, 29, 35)

  const month2Event: QuarterMonthEvent = hasConfigGuardrails
    ? {
        month: 2,
        label: 'Month 2 — September',
        title: 'Peak-hour configuration rollout',
        status: 'prevented',
        outageMinutes: 0,
        detail:
          'An oversized worker setting in a routine config PR was blocked by automated range checks and canary validation before reaching production regions.',
      }
    : {
        month: 2,
        label: 'Month 2 — September',
        title: 'Peak-hour configuration rollout',
        status: 'recurred',
        outageMinutes: month2Outage,
        detail: hasFastDetection
          ? `A routine config change rolled out to all regions at once and broke saves for ${month2Outage} minutes. Fast alerts sped up response, but without guardrails or canary stages the outage still hit every customer.`
          : `A routine config change rolled out to all regions at once without bounds checks or a one-click revert, breaking saves across Inkwell Notebooks for ${month2Outage} minutes.`,
      }

  const features = scenario.backlog.filter(
    (item): item is Extract<BacklogItem, { readonly kind: 'feature' }> => item.kind === 'feature'
  )
  const shippedFeatures = features.filter((item) => scheduledSet.has(item.id))
  const slippedFeatures = features.filter((item) => !scheduledSet.has(item.id))
  const committedFeatures = features.filter((item) => item.committed)
  const committedShipped = committedFeatures.every((item) => scheduledSet.has(item.id))

  const month3Status: QuarterMonthEvent['status'] =
    committedShipped && shippedFeatures.length >= scenario.minimumFeaturesShipped
      ? 'shipped'
      : 'slipped'

  const month3Detail = !committedShipped
    ? `Committed renewal work (${committedFeatures
        .filter((f) => !scheduledSet.has(f.id))
        .map((f) => f.title)
        .join(
          ', '
        )}) slipped out of ${scenario.quarterLabel}, putting $240k in school-district renewals at risk.`
    : shippedFeatures.length < scenario.minimumFeaturesShipped
      ? `Only ${shippedFeatures.length} roadmap ${shippedFeatures.length === 1 ? 'feature' : 'features'} shipped (${shippedFeatures.map((f) => f.title).join(', ') || 'none'}). Heavy reliability rewrites crowded out the rest of the product plan.`
      : `Shipped ${shippedFeatures.map((f) => f.title).join(' and ')} on time${slippedFeatures.length > 0 ? `, while deliberately deferring ${slippedFeatures.map((f) => f.title).join(' and ')} to next quarter` : ''}.`

  const month3Event: QuarterMonthEvent = {
    month: 3,
    label: 'Month 3 — October',
    title: `${scenario.quarterLabel} business review and renewals`,
    status: month3Status,
    outageMinutes: 0,
    detail: month3Detail,
  }

  const repeatIncidents = (hasPoolIsolation ? 0 : 1) + (hasConfigGuardrails ? 0 : 1)
  const totalOutageMinutes = month1Outage + month2Outage

  let outcome: QuarterOutcomeKind
  if (repeatIncidents > 0) {
    outcome = 'incident-recurred'
  } else if (!committedShipped) {
    outcome = 'committed-feature-slipped'
  } else if (shippedFeatures.length < scenario.minimumFeaturesShipped) {
    outcome = 'roadmap-starved'
  } else {
    outcome = 'goal-met'
  }

  const goalMet = outcome === 'goal-met'
  const summary = quarterSummary(
    outcome,
    scenario,
    schedule,
    repeatIncidents,
    totalOutageMinutes,
    hasFastDetection
  )

  return {
    schedule,
    events: [month1Event, month2Event, month3Event],
    repeatIncidents,
    totalOutageMinutes,
    committedShipped,
    featuresShippedCount: shippedFeatures.length,
    actionItemsCount: schedule.actionItemsScheduled,
    outcome,
    goalMet,
    summary,
  }
}

function quarterSummary(
  outcome: QuarterOutcomeKind,
  scenario: PostmortemScenario,
  schedule: ScheduledBacklog,
  repeatIncidents: number,
  totalOutageMinutes: number,
  hasFastDetection: boolean
): string {
  switch (outcome) {
    case 'goal-met':
      return hasFastDetection
        ? `Goal met: zero repeat outages in ${scenario.quarterLabel}, fast save-error alerting is active, and ${schedule.featuresScheduled} roadmap features shipped including committed district renewals.`
        : `Goal met: zero repeat outages in ${scenario.quarterLabel} and ${schedule.featuresScheduled} roadmap features shipped including committed district renewals. Consider adding save-error alerts next quarter to sharpen detection.`
    case 'incident-recurred':
      return schedule.actionItemsScheduled === 0
        ? `No postmortem action items made the ${scenario.quarterLabel} plan, so the same class of incident recurred ${repeatIncidents} times (${totalOutageMinutes} outage minutes).`
        : `The same class of incident recurred ${repeatIncidents === 1 ? 'once' : `${repeatIncidents} times`} (${totalOutageMinutes} outage minutes) because at least one core preventive fix stayed below the capacity line.`
    case 'committed-feature-slipped':
      return schedule.featuresScheduled === 0
        ? `All capacity went to action items and zero roadmap features shipped — committed school-district renewals slipped out of ${scenario.quarterLabel}.`
        : `Zero repeat outages, but the committed school-district renewal feature slipped below the capacity line — balance reliability work with contractual commitments.`
    case 'roadmap-starved':
      return `Zero repeat outages and renewals held, but expensive reliability work crowded out the rest of the ${scenario.quarterLabel} roadmap — pick right-sized fixes so at least ${scenario.minimumFeaturesShipped} product features ship.`
    default:
      return outcome satisfies never
  }
}

export function initialCandidateOrder(
  scenario: Pick<PostmortemScenario, 'id' | 'sentences'>,
  seed: number
): Readonly<Record<string, readonly string[]>> {
  const entries = blamingSentencesOf(scenario).map((sentence) => [
    sentence.id,
    seededShuffle(
      sentence.candidates.map((candidate) => candidate.id),
      `${scenario.id}:rewrites:${sentence.id}`,
      seed
    ),
  ])
  return Object.fromEntries(entries)
}

function initialBacklogOrder(scenario: PostmortemScenario, seed: number): readonly string[] {
  const ids = scenario.backlog.map((item) => item.id)
  const shuffled = seededShuffle(ids, `${scenario.id}:backlog`, seed)
  if (!simulateQuarter(scenario, shuffled, seed).goalMet) return shuffled

  const featuresFirst = [
    ...scenario.backlog.filter((item) => item.kind === 'feature').map((item) => item.id),
    ...scenario.backlog.filter((item) => item.kind === 'action-item').map((item) => item.id),
  ]
  return featuresFirst
}

export function startPostmortem(
  scenario: PostmortemScenario,
  seed = scenario.seed
): PostmortemState {
  return {
    scenarioId: scenario.id,
    seed,
    markedIds: [],
    marksDirty: false,
    candidateOrder: initialCandidateOrder(scenario, seed),
    rewritePicks: {},
    rewritesDirty: false,
    backlogOrder: initialBacklogOrder(scenario, seed),
    roadmapDirty: false,
    partOneMet: false,
    partTwoMet: false,
    goalMet: false,
  }
}

export function evaluateMarks(
  scenario: Pick<PostmortemScenario, 'sentences'>,
  markedIds: readonly string[]
): MarkEvaluation {
  const markedSet = new Set(markedIds)
  const blaming = blamingSentencesOf(scenario)
  const foundBlamingIds = blaming.filter((s) => markedSet.has(s.id)).map((s) => s.id)
  const missedBlaming = blaming.filter((s) => !markedSet.has(s.id))
  const missedBlamingIds = missedBlaming.map((s) => s.id)

  const missedSections: PostmortemSectionId[] = []
  for (const sentence of missedBlaming) {
    if (!missedSections.includes(sentence.section)) {
      missedSections.push(sentence.section)
    }
  }

  const falsePositiveFeedback = scenario.sentences
    .filter(
      (sentence): sentence is Extract<PostmortemSentence, { readonly kind: 'clean' }> =>
        sentence.kind === 'clean' && markedSet.has(sentence.id)
    )
    .map((sentence) => ({
      sentenceId: sentence.id,
      explanation: sentence.cleanReason,
    }))

  const marksCorrect = missedBlamingIds.length === 0 && falsePositiveFeedback.length === 0

  const sectionNames = missedSections.map((section) => SECTION_LABELS[section]).join(', ')
  const summary = marksCorrect
    ? `All ${blaming.length} blaming sentences found — now pick the best blameless rewrite for each one below.`
    : falsePositiveFeedback.length > 0 && missedBlamingIds.length > 0
      ? `Found ${foundBlamingIds.length} of ${blaming.length} blaming sentences. Unmark ${falsePositiveFeedback.length} already-blameless ${falsePositiveFeedback.length === 1 ? 'sentence' : 'sentences'} and check ${sectionNames} for ${missedBlamingIds.length} missed.`
      : falsePositiveFeedback.length > 0
        ? `Found all ${blaming.length} blaming sentences, but ${falsePositiveFeedback.length} marked ${falsePositiveFeedback.length === 1 ? 'sentence is' : 'sentences are'} already blameless — review the note below each flagged sentence.`
        : `Found ${foundBlamingIds.length} of ${blaming.length} blaming sentences — look again in ${sectionNames} for the remaining ${missedBlamingIds.length}.`

  return {
    foundBlamingIds,
    missedBlamingIds,
    missedSections,
    falsePositiveFeedback,
    totalBlaming: blaming.length,
    marksCorrect,
    summary,
  }
}

export function allRewritesPicked(
  scenario: Pick<PostmortemScenario, 'sentences'>,
  rewritePicks: Readonly<Record<string, string>>
): boolean {
  return blamingSentencesOf(scenario).every((sentence) => {
    const picked = rewritePicks[sentence.id]
    return picked !== undefined && sentence.candidates.some((candidate) => candidate.id === picked)
  })
}

export function evaluateRewrites(
  scenario: Pick<PostmortemScenario, 'sentences'>,
  rewritePicks: Readonly<Record<string, string>>
): RewriteEvaluation {
  const blaming = blamingSentencesOf(scenario)
  const feedback: RewriteFeedback[] = blaming.map((sentence) => {
    const pickedId = rewritePicks[sentence.id]
    const candidate = sentence.candidates.find((item) => item.id === pickedId)
    if (!candidate) {
      return {
        status: 'missing',
        sentenceId: sentence.id,
        explanation: 'Pick a rewrite for this sentence before checking.',
      }
    }
    if (candidate.kind === 'good') {
      return {
        status: 'good',
        sentenceId: sentence.id,
        candidateId: candidate.id,
        rewrittenText: candidate.text,
        explanation: candidate.explanation,
      }
    }
    return {
      status: 'flawed',
      sentenceId: sentence.id,
      candidateId: candidate.id,
      flaw: candidate.flaw,
      explanation: candidate.explanation,
    }
  })

  const goodCount = feedback.filter((item) => item.status === 'good').length
  const allGood = goodCount === blaming.length
  const flawsEncountered: RewriteFlaw[] = []
  for (const item of feedback) {
    if (item.status === 'flawed' && !flawsEncountered.includes(item.flaw)) {
      flawsEncountered.push(item.flaw)
    }
  }

  const remaining = blaming.length - goodCount
  const summary = allGood
    ? `Part 1 complete: all ${blaming.length} blaming sentences are rewritten without blame while keeping every concrete fact.`
    : `${goodCount} of ${blaming.length} rewrites are blameless and factual — revise the ${remaining} flagged ${remaining === 1 ? 'rewrite' : 'rewrites'} below and check again.`

  return {
    feedback,
    goodCount,
    totalBlaming: blaming.length,
    allGood,
    flawsEncountered,
    summary,
  }
}

export function reorder(
  order: readonly string[],
  itemId: string,
  toIndex: number
): readonly string[] | undefined {
  const fromIndex = order.indexOf(itemId)
  if (fromIndex < 0) return undefined
  const bounded = Math.min(order.length - 1, Math.max(0, Math.round(toIndex)))
  if (bounded === fromIndex) return undefined
  const without = order.filter((id) => id !== itemId)
  return [...without.slice(0, bounded), itemId, ...without.slice(bounded)]
}

export function reducePostmortem(
  scenario: PostmortemScenario,
  state: PostmortemState,
  action: PostmortemAction
): PostmortemState {
  switch (action.type) {
    case 'toggleMark': {
      const sentence = findSentence(scenario, action.sentenceId)
      if (!sentence) return state
      const alreadyMarked = state.markedIds.includes(action.sentenceId)
      const nextMarkedIds = alreadyMarked
        ? state.markedIds.filter((id) => id !== action.sentenceId)
        : [...state.markedIds, action.sentenceId]
      return {
        ...state,
        markedIds: nextMarkedIds,
        marksDirty: state.markEvaluation !== undefined,
      }
    }
    case 'checkMarks': {
      const markEvaluation = evaluateMarks(scenario, state.markedIds)
      const partOneMet = markEvaluation.marksCorrect && (state.rewriteEvaluation?.allGood ?? false)
      return {
        ...state,
        markEvaluation,
        marksDirty: false,
        partOneMet: state.partOneMet || partOneMet,
        goalMet: state.goalMet || ((state.partOneMet || partOneMet) && state.partTwoMet),
      }
    }
    case 'pickRewrite': {
      const sentence = findSentence(scenario, action.sentenceId)
      if (!sentence || sentence.kind !== 'blaming') return state
      const valid = sentence.candidates.some((candidate) => candidate.id === action.candidateId)
      if (!valid || state.rewritePicks[action.sentenceId] === action.candidateId) return state
      return {
        ...state,
        rewritePicks: { ...state.rewritePicks, [action.sentenceId]: action.candidateId },
        rewritesDirty: state.rewriteEvaluation !== undefined,
      }
    }
    case 'checkRewrites': {
      const rewriteEvaluation = evaluateRewrites(scenario, state.rewritePicks)
      const marksReady = state.markEvaluation?.marksCorrect ?? false
      const partOneMet = marksReady && rewriteEvaluation.allGood
      const nextPartOneMet = state.partOneMet || partOneMet
      return {
        ...state,
        rewriteEvaluation,
        rewritesDirty: false,
        partOneMet: nextPartOneMet,
        goalMet: state.goalMet || (nextPartOneMet && state.partTwoMet),
      }
    }
    case 'moveBacklogItem': {
      const nextOrder = reorder(state.backlogOrder, action.itemId, action.toIndex)
      if (!nextOrder) return state
      return {
        ...state,
        backlogOrder: nextOrder,
        roadmapDirty: state.quarterSimulation !== undefined,
      }
    }
    case 'shiftBacklogItem': {
      const currentIndex = state.backlogOrder.indexOf(action.itemId)
      if (currentIndex < 0) return state
      const nextOrder = reorder(state.backlogOrder, action.itemId, currentIndex + action.delta)
      if (!nextOrder) return state
      return {
        ...state,
        backlogOrder: nextOrder,
        roadmapDirty: state.quarterSimulation !== undefined,
      }
    }
    case 'runQuarter': {
      const quarterSimulation = simulateQuarter(scenario, state.backlogOrder, state.seed)
      const nextPartTwoMet = state.partTwoMet || quarterSimulation.goalMet
      return {
        ...state,
        quarterSimulation,
        roadmapDirty: false,
        partTwoMet: nextPartTwoMet,
        goalMet: state.goalMet || (state.partOneMet && nextPartTwoMet),
      }
    }
    case 'reset':
      return startPostmortem(scenario, state.seed)
    case 'reseed':
      return startPostmortem(scenario, action.seed)
    default:
      return action satisfies never
  }
}
