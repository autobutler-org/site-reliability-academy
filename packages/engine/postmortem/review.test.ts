import { describe, expect, it } from 'vitest'

import {
  ACTION_FLAW_CATALOG,
  ACTION_FLAWS,
  allActionItemsPicked,
  blamingSentencesOf,
  evaluateActionItems,
  evaluateFactors,
  FACTOR_EFFECT_LABELS,
  FACTOR_EFFECTS,
  FACTOR_TRAP_CATALOG,
  FACTOR_TRAPS,
  planItemsOf,
  POSTMORTEM_SECTIONS,
  reducePostmortemReview,
  REWRITE_FLAWS,
  schedulePlanItems,
  simulateFollowUp,
  startPostmortemReview,
  workingDayLabel,
  type PostmortemReviewAction,
  type PostmortemReviewState,
} from '.'
import { NOTEBOOKS_EXPORT_EVENTS } from '../wheel/scenarios/notebooksExportEvents'
import {
  findPostmortemReviewScenario,
  findPostmortemScenario,
  INKWELL_EXPORT_REVIEW,
  POSTMORTEM_REVIEW_SCENARIOS,
  POSTMORTEM_SCENARIOS,
} from './scenarios'

const SCENARIO = INKWELL_EXPORT_REVIEW
const SEED = 517
const BLAMING_IDS = ['tl-2', 'tl-4', 'tl-7', 'cf-1']
const FACTOR_IDS = [
  'f-shared-pool',
  'f-no-bounds',
  'f-all-regions',
  'f-no-save-signal',
  'f-revert-not-drain',
]
const TRAP_IDS = ['t-root-cause', 't-human-error', 't-counterfactual', 't-normal-use', 't-symptom']
const ACTION_IDS = ['ai-pool-cap', 'ai-config-guardrails', 'ai-save-alert', 'ai-drain-runbook']
const GOOD_ACTIONS = Object.fromEntries(ACTION_IDS.map((id) => [id, `${id}-good`]))
const GOLDEN_PLAN = [
  'ai-pool-cap',
  'ai-save-alert',
  'ai-config-guardrails',
  'ai-drain-runbook',
  'pr-second-approver',
  'pr-rewrite-exporter',
]

function play(
  actions: readonly PostmortemReviewAction[],
  from: PostmortemReviewState = startPostmortemReview(SCENARIO)
): PostmortemReviewState {
  return actions.reduce((state, action) => reducePostmortemReview(SCENARIO, state, action), from)
}

const PART_ONE: readonly PostmortemReviewAction[] = [
  ...BLAMING_IDS.map((sentenceId): PostmortemReviewAction => ({ type: 'toggleMark', sentenceId })),
  { type: 'checkMarks' },
  ...BLAMING_IDS.map((sentenceId): PostmortemReviewAction => ({
    type: 'pickRewrite',
    sentenceId,
    candidateId: `${sentenceId}-good`,
  })),
  { type: 'checkRewrites' },
]
const PART_TWO: readonly PostmortemReviewAction[] = [
  ...FACTOR_IDS.map((candidateId): PostmortemReviewAction => ({
    type: 'toggleFactor',
    candidateId,
  })),
  { type: 'checkFactors' },
]
const SHARPEN: readonly PostmortemReviewAction[] = [
  ...ACTION_IDS.map((itemId): PostmortemReviewAction => ({
    type: 'pickActionItem',
    itemId,
    candidateId: `${itemId}-good`,
  })),
  { type: 'checkActionItems' },
]
const RANK: readonly PostmortemReviewAction[] = [
  ...GOLDEN_PLAN.map((itemId, toIndex): PostmortemReviewAction => ({
    type: 'movePlanItem',
    itemId,
    toIndex,
  })),
  { type: 'playFollowUp' },
]

describe('the postmortem review registry and INC-204’s data', () => {
  it('registers the review beside module 7’s scenario without joining its registry', () => {
    expect(POSTMORTEM_REVIEW_SCENARIOS.map((scenario) => scenario.id)).toEqual([
      'notebooks-export-review',
    ])
    expect(findPostmortemReviewScenario('notebooks-export-review')).toBe(SCENARIO)
    expect(findPostmortemReviewScenario('notebooks-export-postmortem')).toBeUndefined()
    expect(POSTMORTEM_SCENARIOS.map((scenario) => scenario.id)).toEqual([
      'notebooks-export-postmortem',
    ])
    expect(findPostmortemScenario('notebooks-export-review')).toBeUndefined()
  })

  it('tells the incident week 16 played, with the same numbers', () => {
    const draft = SCENARIO.sentences
      .flatMap((sentence) => [
        sentence.text,
        ...(sentence.kind === 'blaming' ? sentence.candidates.map((c) => c.text) : []),
      ])
      .join(' ')
    const events = NOTEBOOKS_EXPORT_EVENTS.map(
      (event) => `${event.facts} ${event.customerImpact} ${event.systemState}`
    ).join(' ')
    for (const fact of [
      '6,400',
      '1,200',
      '10:14 UTC',
      '10:18 UTC',
      '10:26 UTC',
      '99.98%',
      '42%',
      '96%',
      '29%',
      '90 seconds',
      'Could not save — try again',
    ]) {
      expect(draft, fact).toContain(fact)
      expect(events, fact).toContain(fact)
    }
    expect(draft).toContain('47 minutes, from 10:19 to 11:06 UTC')
    expect(events).toContain('47 minutes after live saves began failing (10:19–11:06 UTC)')
    expect(draft).toContain('180 tickets')
    expect(events).toContain('180 tickets')
    expect(SCENARIO.metadata).toMatchObject({ incidentId: 'INC-204', durationMinutes: 47 })
  })

  it('plants four blaming sentences, three of them in the timeline, each with every rewrite flaw', () => {
    for (const section of POSTMORTEM_SECTIONS) {
      expect(SCENARIO.sentences.some((sentence) => sentence.section === section)).toBe(true)
    }
    const blaming = blamingSentencesOf(SCENARIO)
    expect(blaming.map((sentence) => sentence.id)).toEqual(BLAMING_IDS)
    expect(blaming.filter((sentence) => sentence.section === 'timeline')).toHaveLength(3)
    for (const sentence of blaming) {
      expect(sentence.candidates.filter((c) => c.kind === 'good').map((c) => c.id)).toEqual([
        `${sentence.id}-good`,
      ])
      expect(
        sentence.candidates.flatMap((c) => (c.kind === 'flawed' ? [c.flaw] : [])).sort()
      ).toEqual([...REWRITE_FLAWS].sort())
    }
    const ids = SCENARIO.sentences.map((sentence) => sentence.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('offers five contributing factors and one of each trap, the one-line root cause among them', () => {
    const factors = SCENARIO.factorCandidates.filter((candidate) => candidate.kind === 'factor')
    const traps = SCENARIO.factorCandidates.filter((candidate) => candidate.kind === 'trap')
    expect(factors.map((factor) => factor.id)).toEqual(FACTOR_IDS)
    expect(traps.map((trap) => trap.id)).toEqual(TRAP_IDS)
    expect(traps.map((trap) => trap.trap)).toEqual([...FACTOR_TRAPS])
    expect(new Set(factors.map((factor) => factor.effect))).toEqual(new Set(FACTOR_EFFECTS))
    expect(traps.find((trap) => trap.trap === 'single-root-cause')?.text).toBe(
      'Root cause: the export worker limit was set to 40.'
    )
    for (const trap of FACTOR_TRAPS) {
      expect(FACTOR_TRAP_CATALOG[trap].summary.endsWith('.') || trap === 'human-error').toBe(true)
      expect(FACTOR_TRAP_CATALOG[trap].label.length).toBeGreaterThan(0)
    }
    for (const effect of FACTOR_EFFECTS) {
      expect(FACTOR_EFFECT_LABELS[effect].length).toBeGreaterThan(0)
    }
  })

  it('gives each vague action item one version that can be finished and three flawed ones', () => {
    expect(SCENARIO.actionItems.map((item) => item.id)).toEqual(ACTION_IDS)
    expect(SCENARIO.actionItems.map((item) => item.draftText)).toEqual([
      'Look into the database pool.',
      'Be more careful with config changes.',
      'Improve monitoring.',
      'Update the runbook.',
    ])
    const flawsUsed = new Set<string>()
    for (const item of SCENARIO.actionItems) {
      const good = item.candidates.filter((candidate) => candidate.kind === 'good')
      expect(good.map((candidate) => candidate.id)).toEqual([`${item.id}-good`])
      expect(good[0].text).toMatch(
        /^[A-Z][a-z]+ [A-Z][a-z]+: .+ Done when .+ Due [A-Z][a-z]+day, May \d+\.$/
      )
      expect(good[0].text).toContain(`Due ${SCENARIO.workingDays[item.dueDay - 1]}.`)
      const flaws = item.candidates.flatMap((c) => (c.kind === 'flawed' ? [c.flaw] : []))
      expect(flaws).toHaveLength(3)
      expect(new Set(flaws).size).toBe(3)
      for (const flaw of flaws) flawsUsed.add(flaw)
    }
    expect([...flawsUsed].sort()).toEqual([...ACTION_FLAWS].sort())
    for (const flaw of ACTION_FLAWS) {
      expect(ACTION_FLAW_CATALOG[flaw].summary.endsWith('.')).toBe(true)
    }
  })

  it('builds the plan from the sharpened items and the review’s two other proposals', () => {
    expect(planItemsOf(SCENARIO).map((item) => [item.id, item.kind, item.costDays])).toEqual([
      ['ai-pool-cap', 'sharpened', 3],
      ['ai-config-guardrails', 'sharpened', 3],
      ['ai-save-alert', 'sharpened', 1],
      ['ai-drain-runbook', 'sharpened', 1],
      ['pr-second-approver', 'proposed', 1],
      ['pr-rewrite-exporter', 'proposed', 15],
    ])
    expect(planItemsOf(SCENARIO)[0].summary).toContain('Kai Nakamura: move export workers')
    const planIds = new Set(planItemsOf(SCENARIO).map((item) => item.id))
    for (const exposure of SCENARIO.exposures) {
      for (const id of [...exposure.preventedBy, ...exposure.shortenedBy]) {
        expect(planIds.has(id), id).toBe(true)
      }
      expect(exposure.recurredDetail).toContain('{minutes}')
      expect(exposure.shortenedDetail).toContain('{minutes}')
      expect(exposure.label).toBe(SCENARIO.workingDays[exposure.afterDay])
    }
  })
})

describe('starting the review on seed 517', () => {
  const state = startPostmortemReview(SCENARIO)

  it('pins the shuffled orders', () => {
    expect(state.seed).toBe(SEED)
    expect(state.candidateOrder).toEqual({
      'tl-2': ['tl-2-blame-shifted', 'tl-2-good', 'tl-2-passive', 'tl-2-drops-fact'],
      'tl-4': ['tl-4-good', 'tl-4-blame-shifted', 'tl-4-passive', 'tl-4-drops-fact'],
      'tl-7': ['tl-7-drops-fact', 'tl-7-passive', 'tl-7-good', 'tl-7-blame-shifted'],
      'cf-1': ['cf-1-drops-fact', 'cf-1-blame-shifted', 'cf-1-passive', 'cf-1-good'],
    })
    expect(state.factorOrder).toEqual([
      't-symptom',
      'f-no-bounds',
      'f-no-save-signal',
      't-counterfactual',
      'f-all-regions',
      't-human-error',
      't-normal-use',
      'f-shared-pool',
      't-root-cause',
      'f-revert-not-drain',
    ])
    expect(state.actionCandidateOrder['ai-pool-cap']).toEqual([
      'ai-pool-cap-not-checkable',
      'ai-pool-cap-no-date',
      'ai-pool-cap-no-owner',
      'ai-pool-cap-good',
    ])
    expect(state.actionCandidateOrder['ai-config-guardrails']).toEqual([
      'ai-config-guardrails-not-checkable',
      'ai-config-guardrails-good',
      'ai-config-guardrails-person',
      'ai-config-guardrails-no-owner',
    ])
    expect(state.planOrder).toEqual([
      'pr-second-approver',
      'pr-rewrite-exporter',
      'ai-drain-runbook',
      'ai-save-alert',
      'ai-config-guardrails',
      'ai-pool-cap',
    ])
  })

  it('never opens on a plan that already meets the goal, whatever the seed', () => {
    for (const seed of Array.from({ length: 200 }, (_, index) => index)) {
      const opening = startPostmortemReview(SCENARIO, seed)
      expect(simulateFollowUp(SCENARIO, opening.planOrder, seed).goalMet, String(seed)).toBe(false)
      expect([...opening.planOrder].sort()).toEqual(
        planItemsOf(SCENARIO)
          .map((item) => item.id)
          .sort()
      )
    }
  })
})

describe('separating contributing factors from a root cause', () => {
  it('accepts exactly the five factors', () => {
    const result = evaluateFactors(SCENARIO, FACTOR_IDS)
    expect(result).toMatchObject({
      factorsCorrect: true,
      missedCount: 0,
      totalFactors: 5,
      trapFeedback: [],
      foundFactorIds: FACTOR_IDS,
    })
    expect(result.summary).toBe(
      'All 5 contributing factors kept and no single cause among them. Each one is a condition that is still true today, which is what makes it fixable.'
    )
  })

  it('names the trap in the tempting one-line cause and says what kind of factor is missing', () => {
    const result = evaluateFactors(SCENARIO, ['t-root-cause', 'f-shared-pool', 'f-no-bounds'])
    expect(result.factorsCorrect).toBe(false)
    expect(result.trapFeedback).toEqual([
      {
        candidateId: 't-root-cause',
        trap: 'single-root-cause',
        explanation: expect.stringContaining('it is the trigger'),
      },
    ])
    expect(result.missedEffects).toEqual(['made-worse', 'made-longer'])
    expect(result.summary).toBe(
      '2 of 5 contributing factors kept. 3 factors are still on the table: look for what made it reach more customers and what made it last longer. 1 of your picks is not a contributing factor: read the note under it.'
    )
  })

  it('rejects every trap, each for its own reason', () => {
    const result = evaluateFactors(SCENARIO, [...FACTOR_IDS, ...TRAP_IDS])
    expect(result.trapFeedback.map((item) => item.trap)).toEqual([...FACTOR_TRAPS])
    expect(result.summary).toBe(
      '5 of 5 contributing factors kept. 5 of your picks are not a contributing factor: read the note under each.'
    )
    expect(evaluateFactors(SCENARIO, FACTOR_IDS.slice(1)).summary).toBe(
      '4 of 5 contributing factors kept. 1 factor is still on the table: look for what made it possible.'
    )
  })
})

describe('sharpening the action items', () => {
  it('accepts the owned, dated, checkable version of each', () => {
    expect(allActionItemsPicked(SCENARIO, GOOD_ACTIONS)).toBe(true)
    const result = evaluateActionItems(SCENARIO, GOOD_ACTIONS)
    expect(result).toMatchObject({ allGood: true, goodCount: 4, total: 4, flawsEncountered: [] })
    expect(result.summary).toContain('one owner, a date and a way to tell they are done')
  })

  it('names what each flawed version is missing', () => {
    const picks = {
      'ai-pool-cap': 'ai-pool-cap-no-owner',
      'ai-config-guardrails': 'ai-config-guardrails-person',
      'ai-save-alert': 'ai-save-alert-no-date',
    }
    expect(allActionItemsPicked(SCENARIO, picks)).toBe(false)
    const result = evaluateActionItems(SCENARIO, picks)
    expect(result.feedback.map((item) => item.status)).toEqual([
      'flawed',
      'flawed',
      'flawed',
      'missing',
    ])
    expect(result.flawsEncountered).toEqual(['no-owner', 'fixes-the-person', 'no-date'])
    expect(result.summary).toBe(
      '0 of 4 action items can be finished and checked. Revise the 4 flagged below and check again.'
    )
    expect(
      evaluateActionItems(SCENARIO, {
        ...GOOD_ACTIONS,
        'ai-drain-runbook': 'ai-drain-runbook-not-checkable',
      }).flawsEncountered
    ).toEqual(['not-checkable'])
  })
})

describe('ranking the action items and playing what follows, seed 517', () => {
  it('finishes items one after another and marks the ones that miss their date', () => {
    expect(schedulePlanItems(SCENARIO, GOLDEN_PLAN)).toEqual([
      { itemId: 'ai-pool-cap', finishDay: 3, finishLabel: 'Friday, May 15', late: false },
      { itemId: 'ai-save-alert', finishDay: 4, finishLabel: 'Monday, May 18', late: false },
      {
        itemId: 'ai-config-guardrails',
        finishDay: 7,
        finishLabel: 'Thursday, May 21',
        late: false,
      },
      { itemId: 'ai-drain-runbook', finishDay: 8, finishLabel: 'Friday, May 22', late: false },
      { itemId: 'pr-second-approver', finishDay: 9, finishLabel: 'Monday, May 25', late: false },
      {
        itemId: 'pr-rewrite-exporter',
        finishDay: 24,
        finishLabel: '11 working days after Friday, May 29',
        late: false,
      },
    ])
    expect(workingDayLabel(SCENARIO, 14)).toBe('1 working day after Friday, May 29')
    expect(schedulePlanItems(SCENARIO, ['unknown', 'ai-save-alert'])).toEqual([
      { itemId: 'ai-save-alert', finishDay: 1, finishLabel: 'Wednesday, May 13', late: false },
    ])
  })

  it('golden plan: both exposures closed before they arrive', () => {
    const result = simulateFollowUp(SCENARIO, GOLDEN_PLAN, SEED)
    expect(result).toMatchObject({
      goalMet: true,
      repeatIncidents: 0,
      totalOutageMinutes: 0,
      lateItemIds: [],
      summary: 'No repeat incident: every exposure was closed before it arrived.',
    })
    expect(result.events.map((event) => [event.exposureId, event.status])).toEqual([
      ['exam-week-exports', 'prevented'],
      ['another-limit', 'prevented'],
    ])
    expect(result.events[0].detail).toContain('live saves never dipped')
  })

  it('the alert first: exam week repeats, shorter, because detection is not prevention', () => {
    const result = simulateFollowUp(
      SCENARIO,
      ['ai-save-alert', ...GOLDEN_PLAN.filter((id) => id !== 'ai-save-alert')],
      SEED
    )
    expect(result).toMatchObject({
      goalMet: false,
      repeatIncidents: 1,
      totalOutageMinutes: 18,
      lateItemIds: ['ai-pool-cap'],
    })
    expect(result.events[0]).toMatchObject({ status: 'recurred', outageMinutes: 18 })
    expect(result.events[0].detail).toContain('saves still failed for 18 minutes')
    expect(result.summary).toBe(
      'The incident came back once (18 outage minutes), because the item that closes the exposure was ranked to finish after the exposure arrived. One item finishes after the date written on it (Give exports their own capped pool): move the date or the order, and tell whoever was promised it.'
    )
  })

  it('the rewrite first: three weeks in which nothing is different, and both repeat', () => {
    const result = simulateFollowUp(
      SCENARIO,
      ['pr-rewrite-exporter', ...GOLDEN_PLAN.filter((id) => id !== 'pr-rewrite-exporter')],
      SEED
    )
    expect(result).toMatchObject({ goalMet: false, repeatIncidents: 2, totalOutageMinutes: 61 })
    expect(result.events.map((event) => event.outageMinutes)).toEqual([33, 28])
    expect(result.events[1].detail).toContain('saves failed for 28 minutes')
    expect(result.lateItemIds).toEqual([
      'ai-pool-cap',
      'ai-save-alert',
      'ai-config-guardrails',
      'ai-drain-runbook',
    ])
    expect(result.summary).toContain('The incident came back 2 times (61 outage minutes)')
    expect(result.summary).toContain('4 items finish after the date written on them')
  })

  it('a plan can prevent both and still break two promises', () => {
    const result = simulateFollowUp(
      SCENARIO,
      [
        'ai-pool-cap',
        'pr-second-approver',
        'ai-drain-runbook',
        'ai-save-alert',
        'ai-config-guardrails',
        'pr-rewrite-exporter',
      ],
      SEED
    )
    expect(result.goalMet).toBe(true)
    expect(result.lateItemIds).toEqual(['ai-save-alert', 'ai-config-guardrails'])
    expect(result.summary).toContain('2 items finish after the date written on them')
  })

  it('draws the same minutes for the same seed and stays in range for others', () => {
    const order = startPostmortemReview(SCENARIO).planOrder
    expect(simulateFollowUp(SCENARIO, order, SEED)).toEqual(simulateFollowUp(SCENARIO, order, SEED))
    for (const seed of [1, 2, 3, 99, 4040]) {
      const [exam, other] = simulateFollowUp(SCENARIO, order, seed).events
      expect(exam.outageMinutes).toBeGreaterThanOrEqual(31)
      expect(exam.outageMinutes).toBeLessThanOrEqual(38)
      expect(other.outageMinutes).toBeGreaterThanOrEqual(24)
      expect(other.outageMinutes).toBeLessThanOrEqual(30)
    }
  })
})

describe('the review reducer', () => {
  it('reaches the goal through all three parts, in order', () => {
    const one = play(PART_ONE)
    expect(one).toMatchObject({ partOneMet: true, partTwoMet: false, goalMet: false })
    expect(one.rewriteEvaluation?.summary).toContain('Part 1 complete: all 4 blaming sentences')
    const two = play(PART_TWO, one)
    expect(two).toMatchObject({ partTwoMet: true, partThreeMet: false, goalMet: false })
    const sharpened = play(SHARPEN, two)
    expect(sharpened).toMatchObject({ partThreeMet: false, goalMet: false })
    const done = play(RANK, sharpened)
    expect(done.planOrder).toEqual(GOLDEN_PLAN)
    expect(done).toMatchObject({ partThreeMet: true, goalMet: true })
  })

  it('reaches the goal in any order of parts', () => {
    const state = play([...SHARPEN, ...RANK, ...PART_TWO])
    expect(state).toMatchObject({ partOneMet: false, partTwoMet: true, partThreeMet: true })
    expect(state.goalMet).toBe(false)
    const rewritesFirst = play([...PART_ONE.slice(5), ...PART_ONE.slice(0, 5)], state)
    expect(rewritesFirst).toMatchObject({ partOneMet: true, goalMet: true })
  })

  it('will not play the follow-up until the action items can be finished', () => {
    const state = play([{ type: 'playFollowUp' }])
    expect(state.followUp).toBeUndefined()
    const flawed = play([
      ...SHARPEN.slice(0, 3),
      {
        type: 'pickActionItem',
        itemId: 'ai-drain-runbook',
        candidateId: 'ai-drain-runbook-no-date',
      },
      { type: 'checkActionItems' },
      { type: 'playFollowUp' },
    ])
    expect(flawed.actionEvaluation?.allGood).toBe(false)
    expect(flawed.followUp).toBeUndefined()
  })

  it('marks each part dirty when it changes after a check, and keeps a met part met', () => {
    const done = play([...PART_ONE, ...PART_TWO, ...SHARPEN, ...RANK])
    const changed = play(
      [
        { type: 'toggleMark', sentenceId: 'sum-1' },
        { type: 'pickRewrite', sentenceId: 'tl-2', candidateId: 'tl-2-passive' },
        { type: 'toggleFactor', candidateId: 't-symptom' },
        { type: 'pickActionItem', itemId: 'ai-save-alert', candidateId: 'ai-save-alert-no-date' },
        { type: 'shiftPlanItem', itemId: 'ai-pool-cap', delta: 1 },
      ],
      done
    )
    expect(changed).toMatchObject({
      marksDirty: true,
      rewritesDirty: true,
      factorsDirty: true,
      actionsDirty: true,
      planDirty: true,
      goalMet: true,
    })
    expect(changed.planOrder.slice(0, 2)).toEqual(['ai-save-alert', 'ai-pool-cap'])
    const rechecked = play(
      [
        { type: 'checkMarks' },
        { type: 'checkRewrites' },
        { type: 'checkFactors' },
        { type: 'checkActionItems' },
        { type: 'playFollowUp' },
      ],
      changed
    )
    expect(rechecked.markEvaluation?.marksCorrect).toBe(false)
    expect(rechecked.factorEvaluation?.factorsCorrect).toBe(false)
    expect(rechecked.followUp).toBe(changed.followUp)
    expect(rechecked).toMatchObject({
      marksDirty: false,
      factorsDirty: false,
      partOneMet: true,
      partTwoMet: true,
      partThreeMet: true,
      goalMet: true,
    })
  })

  it('ignores actions that name nothing in the scenario or change nothing', () => {
    const state = startPostmortemReview(SCENARIO)
    const same: readonly PostmortemReviewAction[] = [
      { type: 'toggleMark', sentenceId: 'nope' },
      { type: 'pickRewrite', sentenceId: 'sum-1', candidateId: 'tl-2-good' },
      { type: 'pickRewrite', sentenceId: 'tl-2', candidateId: 'tl-4-good' },
      { type: 'toggleFactor', candidateId: 'nope' },
      { type: 'pickActionItem', itemId: 'nope', candidateId: 'ai-pool-cap-good' },
      { type: 'pickActionItem', itemId: 'ai-pool-cap', candidateId: 'ai-save-alert-good' },
      { type: 'movePlanItem', itemId: 'nope', toIndex: 0 },
      { type: 'shiftPlanItem', itemId: 'nope', delta: 1 },
      { type: 'shiftPlanItem', itemId: state.planOrder[0], delta: -1 },
      { type: 'movePlanItem', itemId: state.planOrder[0], toIndex: 0 },
    ]
    for (const action of same) {
      expect(reducePostmortemReview(SCENARIO, state, action), JSON.stringify(action)).toBe(state)
    }
    const picked = play([
      { type: 'pickRewrite', sentenceId: 'tl-2', candidateId: 'tl-2-good' },
      { type: 'pickActionItem', itemId: 'ai-pool-cap', candidateId: 'ai-pool-cap-good' },
    ])
    expect(
      play(
        [
          { type: 'pickRewrite', sentenceId: 'tl-2', candidateId: 'tl-2-good' },
          { type: 'pickActionItem', itemId: 'ai-pool-cap', candidateId: 'ai-pool-cap-good' },
        ],
        picked
      )
    ).toBe(picked)
    expect(
      play([
        { type: 'toggleMark', sentenceId: 'tl-2' },
        { type: 'toggleMark', sentenceId: 'tl-2' },
      ]).markedIds
    ).toEqual([])
  })

  it('resets to the same seed and reseeds to a new one', () => {
    const done = play([...PART_ONE, ...PART_TWO, ...SHARPEN, ...RANK])
    expect(reducePostmortemReview(SCENARIO, done, { type: 'reset' })).toEqual(
      startPostmortemReview(SCENARIO)
    )
    const reseeded = reducePostmortemReview(SCENARIO, done, { type: 'reseed', seed: 9 })
    expect(reseeded).toEqual(startPostmortemReview(SCENARIO, 9))
    expect(reseeded.seed).toBe(9)
  })
})
