import {
  evaluateMarks,
  evaluateRewrites,
  findSentence,
  initialCandidateOrder,
  reorder,
  seededInt,
  seededShuffle,
} from './model'
import type {
  ActionEvaluation,
  ActionFeedback,
  ActionFlaw,
  ActionFlawDefinition,
  FactorEffect,
  FactorEvaluation,
  FactorTrap,
  FactorTrapDefinition,
  FollowUpEvent,
  FollowUpSimulation,
  PlanEntry,
  PlanItem,
  PostmortemReviewAction,
  PostmortemReviewScenario,
  PostmortemReviewState,
} from './reviewTypes'

export const FACTOR_EFFECT_LABELS: Readonly<Record<FactorEffect, string>> = {
  'made-possible': 'what made it possible',
  'made-worse': 'what made it reach more customers',
  'made-longer': 'what made it last longer',
}

export const FACTOR_TRAP_CATALOG: Readonly<Record<FactorTrap, FactorTrapDefinition>> = {
  'single-root-cause': {
    id: 'single-root-cause',
    label: 'One cause standing in for all of them',
    summary:
      'Names the event that set the incident off as if it explained the whole of it, so every other condition stays as it was.',
  },
  'human-error': {
    id: 'human-error',
    label: 'Stops at human error',
    summary:
      'Ends the investigation at a person, which is the point where the useful question starts: why did that action make sense at the time?',
  },
  counterfactual: {
    id: 'counterfactual',
    label: 'Describes what did not happen',
    summary:
      'Says what someone should have done. That is a world that did not exist, and nothing in it can be changed.',
  },
  'normal-use': {
    id: 'normal-use',
    label: 'Blames normal use',
    summary:
      'Treats a customer or a colleague doing what the product allows as the fault, instead of what the system did with it.',
  },
  symptom: {
    id: 'symptom',
    label: 'A symptom, not a condition',
    summary:
      'Describes what the outage looked like while it ran. It belongs in the timeline, and it explains nothing about why.',
  },
}

export const ACTION_FLAW_CATALOG: Readonly<Record<ActionFlaw, ActionFlawDefinition>> = {
  'no-owner': {
    id: 'no-owner',
    label: 'No single owner',
    summary: 'A team, a channel or "we" cannot be asked on Friday whether it is done.',
  },
  'no-date': {
    id: 'no-date',
    label: 'No date',
    summary: 'Without a date it is never late, so it is never missed and never done.',
  },
  'not-checkable': {
    id: 'not-checkable',
    label: 'No way to tell it is done',
    summary: 'Someone other than the owner has to be able to look and see that it is finished.',
  },
  'fixes-the-person': {
    id: 'fixes-the-person',
    label: 'Changes a person, not the system',
    summary:
      'Owned, dated and checkable, and the next person to make the same change meets the same conditions.',
  },
}

export function planItemsOf(scenario: PostmortemReviewScenario): readonly PlanItem[] {
  return [
    ...scenario.actionItems.map((item): PlanItem => {
      const good = item.candidates.find((candidate) => candidate.kind === 'good')
      return {
        id: item.id,
        kind: 'sharpened',
        title: item.title,
        summary: good?.text ?? item.draftText,
        costDays: item.costDays,
        dueDay: item.dueDay,
      }
    }),
    ...scenario.proposals.map((item): PlanItem => ({ ...item, kind: 'proposed' })),
  ]
}

export function workingDayLabel(scenario: PostmortemReviewScenario, day: number): string {
  const last = scenario.workingDays.length
  return day <= last
    ? scenario.workingDays[day - 1]
    : `${day - last} working ${day - last === 1 ? 'day' : 'days'} after ${scenario.workingDays[last - 1]}`
}

export function schedulePlanItems(
  scenario: PostmortemReviewScenario,
  planOrder: readonly string[]
): readonly PlanEntry[] {
  const byId = new Map(planItemsOf(scenario).map((item) => [item.id, item]))
  return planOrder.reduce<readonly PlanEntry[]>((entries, itemId) => {
    const item = byId.get(itemId)
    if (!item) return entries
    const finishDay = (entries.at(-1)?.finishDay ?? 0) + item.costDays
    return [
      ...entries,
      {
        itemId,
        finishDay,
        finishLabel: workingDayLabel(scenario, finishDay),
        late: item.kind === 'sharpened' && finishDay > item.dueDay,
      },
    ]
  }, [])
}

export function simulateFollowUp(
  scenario: PostmortemReviewScenario,
  planOrder: readonly string[],
  seed: number
): FollowUpSimulation {
  const entries = schedulePlanItems(scenario, planOrder)
  const titles = new Map(planItemsOf(scenario).map((item) => [item.id, item.title]))

  const events = scenario.exposures.map((exposure): FollowUpEvent => {
    const inPlace = new Set(
      entries.filter((entry) => entry.finishDay <= exposure.afterDay).map((entry) => entry.itemId)
    )
    const shared = { exposureId: exposure.id, label: exposure.label, title: exposure.title }
    if (exposure.preventedBy.some((itemId) => inPlace.has(itemId))) {
      return { ...shared, status: 'prevented', outageMinutes: 0, detail: exposure.preventedDetail }
    }
    const shortened = exposure.shortenedBy.some((itemId) => inPlace.has(itemId))
    const [min, max] = shortened ? exposure.fastMinutes : exposure.slowMinutes
    const outageMinutes = seededInt(
      `${scenario.id}:${exposure.id}:${shortened ? 'fast' : 'slow'}`,
      seed,
      min,
      max
    )
    return {
      ...shared,
      status: 'recurred',
      outageMinutes,
      detail: (shortened ? exposure.shortenedDetail : exposure.recurredDetail).replace(
        '{minutes}',
        String(outageMinutes)
      ),
    }
  })

  const recurred = events.filter((event) => event.status === 'recurred')
  const totalOutageMinutes = recurred.reduce((sum, event) => sum + event.outageMinutes, 0)
  const lateItemIds = entries.filter((entry) => entry.late).map((entry) => entry.itemId)
  const goalMet = recurred.length === 0
  const lateTitles = lateItemIds.map((itemId) => titles.get(itemId)).join('; ')
  const lateNote =
    lateItemIds.length === 0
      ? ''
      : ` ${lateItemIds.length === 1 ? 'One item finishes' : `${lateItemIds.length} items finish`} after the date written on ${lateItemIds.length === 1 ? 'it' : 'them'} (${lateTitles}): move the date or the order, and tell whoever was promised it.`
  const summary = goalMet
    ? `No repeat incident: every exposure was closed before it arrived.${lateNote}`
    : `The incident came back ${recurred.length === 1 ? 'once' : `${recurred.length} times`} (${totalOutageMinutes} outage minutes), because the item that closes the exposure was ranked to finish after the exposure arrived.${lateNote}`

  return {
    entries,
    events,
    repeatIncidents: recurred.length,
    totalOutageMinutes,
    lateItemIds,
    goalMet,
    summary,
  }
}

export function evaluateFactors(
  scenario: PostmortemReviewScenario,
  selectedIds: readonly string[]
): FactorEvaluation {
  const selected = new Set(selectedIds)
  const factors = scenario.factorCandidates.filter((candidate) => candidate.kind === 'factor')
  const missed = factors.filter((factor) => !selected.has(factor.id))
  const missedEffects = missed
    .map((factor) => factor.effect)
    .filter((effect, index, all) => all.indexOf(effect) === index)
  const trapFeedback = scenario.factorCandidates
    .filter((candidate) => candidate.kind === 'trap')
    .filter((candidate) => selected.has(candidate.id))
    .map((candidate) => ({
      candidateId: candidate.id,
      trap: candidate.trap,
      explanation: candidate.explanation,
    }))
  const factorsCorrect = missed.length === 0 && trapFeedback.length === 0
  const found = factors.length - missed.length
  const missedHint =
    missed.length === 0
      ? ''
      : ` ${missed.length} ${missed.length === 1 ? 'factor is' : 'factors are'} still on the table: look for ${missedEffects.map((effect) => FACTOR_EFFECT_LABELS[effect]).join(' and ')}.`
  const trapHint =
    trapFeedback.length === 0
      ? ''
      : ` ${trapFeedback.length} of your picks ${trapFeedback.length === 1 ? 'is' : 'are'} not a contributing factor: read the note under ${trapFeedback.length === 1 ? 'it' : 'each'}.`
  const summary = factorsCorrect
    ? `All ${factors.length} contributing factors kept and no single cause among them. Each one is a condition that is still true today, which is what makes it fixable.`
    : `${found} of ${factors.length} contributing factors kept.${missedHint}${trapHint}`

  return {
    foundFactorIds: factors.filter((factor) => selected.has(factor.id)).map((factor) => factor.id),
    missedCount: missed.length,
    missedEffects,
    trapFeedback,
    totalFactors: factors.length,
    factorsCorrect,
    summary,
  }
}

export function allActionItemsPicked(
  scenario: PostmortemReviewScenario,
  actionPicks: Readonly<Record<string, string>>
): boolean {
  return scenario.actionItems.every((item) =>
    item.candidates.some((candidate) => candidate.id === actionPicks[item.id])
  )
}

export function evaluateActionItems(
  scenario: PostmortemReviewScenario,
  actionPicks: Readonly<Record<string, string>>
): ActionEvaluation {
  const feedback = scenario.actionItems.map((item): ActionFeedback => {
    const candidate = item.candidates.find((option) => option.id === actionPicks[item.id])
    if (!candidate) {
      return {
        status: 'missing',
        itemId: item.id,
        explanation: 'Pick a version of this action item before checking.',
      }
    }
    const shared = {
      itemId: item.id,
      candidateId: candidate.id,
      explanation: candidate.explanation,
    }
    return candidate.kind === 'good'
      ? { ...shared, status: 'good' }
      : { ...shared, status: 'flawed', flaw: candidate.flaw }
  })
  const total = scenario.actionItems.length
  const goodCount = feedback.filter((item) => item.status === 'good').length
  const allGood = goodCount === total
  const flawsEncountered = feedback
    .flatMap((item): readonly ActionFlaw[] => (item.status === 'flawed' ? [item.flaw] : []))
    .filter((flaw, index, all) => all.indexOf(flaw) === index)
  const remaining = total - goodCount
  const summary = allGood
    ? `All ${total} action items now have one owner, a date and a way to tell they are done. Rank them below.`
    : `${goodCount} of ${total} action items can be finished and checked. Revise the ${remaining} flagged below and check again.`
  return { feedback, goodCount, total, allGood, flawsEncountered, summary }
}

function initialPlanOrder(scenario: PostmortemReviewScenario, seed: number): readonly string[] {
  const ids = planItemsOf(scenario).map((item) => item.id)
  const shuffled = seededShuffle(ids, `${scenario.id}:plan`, seed)
  return simulateFollowUp(scenario, shuffled, seed).goalMet
    ? [
        ...scenario.proposals.map((item) => item.id),
        ...scenario.actionItems.map((item) => item.id).reverse(),
      ]
    : shuffled
}

export function startPostmortemReview(
  scenario: PostmortemReviewScenario,
  seed = scenario.seed
): PostmortemReviewState {
  return {
    scenarioId: scenario.id,
    seed,
    markedIds: [],
    marksDirty: false,
    candidateOrder: initialCandidateOrder(scenario, seed),
    rewritePicks: {},
    rewritesDirty: false,
    factorOrder: seededShuffle(
      scenario.factorCandidates.map((candidate) => candidate.id),
      `${scenario.id}:factors`,
      seed
    ),
    selectedFactorIds: [],
    factorsDirty: false,
    actionCandidateOrder: Object.fromEntries(
      scenario.actionItems.map((item) => [
        item.id,
        seededShuffle(
          item.candidates.map((candidate) => candidate.id),
          `${scenario.id}:actions:${item.id}`,
          seed
        ),
      ])
    ),
    actionPicks: {},
    actionsDirty: false,
    planOrder: initialPlanOrder(scenario, seed),
    planDirty: false,
    partOneMet: false,
    partTwoMet: false,
    partThreeMet: false,
    goalMet: false,
  }
}

function withGoal(state: PostmortemReviewState): PostmortemReviewState {
  return {
    ...state,
    goalMet: state.goalMet || (state.partOneMet && state.partTwoMet && state.partThreeMet),
  }
}

function toggled(ids: readonly string[], id: string): readonly string[] {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]
}

export function reducePostmortemReview(
  scenario: PostmortemReviewScenario,
  state: PostmortemReviewState,
  action: PostmortemReviewAction
): PostmortemReviewState {
  switch (action.type) {
    case 'toggleMark':
      return findSentence(scenario, action.sentenceId)
        ? {
            ...state,
            markedIds: toggled(state.markedIds, action.sentenceId),
            marksDirty: state.markEvaluation !== undefined,
          }
        : state
    case 'checkMarks': {
      const markEvaluation = evaluateMarks(scenario, state.markedIds)
      return withGoal({
        ...state,
        markEvaluation,
        marksDirty: false,
        partOneMet:
          state.partOneMet ||
          (markEvaluation.marksCorrect && (state.rewriteEvaluation?.allGood ?? false)),
      })
    }
    case 'pickRewrite': {
      const sentence = findSentence(scenario, action.sentenceId)
      const valid =
        sentence?.kind === 'blaming' &&
        sentence.candidates.some((candidate) => candidate.id === action.candidateId)
      return valid && state.rewritePicks[action.sentenceId] !== action.candidateId
        ? {
            ...state,
            rewritePicks: { ...state.rewritePicks, [action.sentenceId]: action.candidateId },
            rewritesDirty: state.rewriteEvaluation !== undefined,
          }
        : state
    }
    case 'checkRewrites': {
      const rewriteEvaluation = evaluateRewrites(scenario, state.rewritePicks)
      return withGoal({
        ...state,
        rewriteEvaluation,
        rewritesDirty: false,
        partOneMet:
          state.partOneMet ||
          ((state.markEvaluation?.marksCorrect ?? false) && rewriteEvaluation.allGood),
      })
    }
    case 'toggleFactor':
      return scenario.factorCandidates.some((candidate) => candidate.id === action.candidateId)
        ? {
            ...state,
            selectedFactorIds: toggled(state.selectedFactorIds, action.candidateId),
            factorsDirty: state.factorEvaluation !== undefined,
          }
        : state
    case 'checkFactors': {
      const factorEvaluation = evaluateFactors(scenario, state.selectedFactorIds)
      return withGoal({
        ...state,
        factorEvaluation,
        factorsDirty: false,
        partTwoMet: state.partTwoMet || factorEvaluation.factorsCorrect,
      })
    }
    case 'pickActionItem': {
      const item = scenario.actionItems.find((candidate) => candidate.id === action.itemId)
      const valid = item?.candidates.some((candidate) => candidate.id === action.candidateId)
      return valid && state.actionPicks[action.itemId] !== action.candidateId
        ? {
            ...state,
            actionPicks: { ...state.actionPicks, [action.itemId]: action.candidateId },
            actionsDirty: state.actionEvaluation !== undefined,
          }
        : state
    }
    case 'checkActionItems': {
      const actionEvaluation = evaluateActionItems(scenario, state.actionPicks)
      return withGoal({
        ...state,
        actionEvaluation,
        actionsDirty: false,
        partThreeMet:
          state.partThreeMet || (actionEvaluation.allGood && (state.followUp?.goalMet ?? false)),
      })
    }
    case 'movePlanItem':
    case 'shiftPlanItem': {
      const toIndex =
        action.type === 'movePlanItem'
          ? action.toIndex
          : state.planOrder.indexOf(action.itemId) + action.delta
      const planOrder = reorder(state.planOrder, action.itemId, toIndex)
      return planOrder ? { ...state, planOrder, planDirty: state.followUp !== undefined } : state
    }
    case 'playFollowUp': {
      if (!state.actionEvaluation?.allGood) return state
      const followUp = simulateFollowUp(scenario, state.planOrder, state.seed)
      return withGoal({
        ...state,
        followUp,
        planDirty: false,
        partThreeMet: state.partThreeMet || followUp.goalMet,
      })
    }
    case 'reset':
      return startPostmortemReview(scenario, state.seed)
    case 'reseed':
      return startPostmortemReview(scenario, action.seed)
    default:
      return action satisfies never
  }
}
