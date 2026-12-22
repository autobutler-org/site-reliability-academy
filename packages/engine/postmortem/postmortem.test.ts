import { describe, expect, it } from 'vitest'

import {
  allRewritesPicked,
  blamingSentencesOf,
  evaluateMarks,
  evaluateRewrites,
  findBacklogItem,
  findSentence,
  POSTMORTEM_SECTIONS,
  reducePostmortem,
  REWRITE_FLAW_CATALOG,
  REWRITE_FLAWS,
  schedulePlan,
  SECTION_LABELS,
  simulateQuarter,
  startPostmortem,
  type RewriteFlaw,
} from '.'
import {
  findPostmortemScenario,
  INKWELL_EXPORT_POSTMORTEM,
  POSTMORTEM_SCENARIOS,
} from './scenarios'

const SCENARIO = INKWELL_EXPORT_POSTMORTEM
const BLAMING_IDS = ['sum-2', 'tl-3', 'tl-5', 'cf-1', 'cf-3']
const GOOD_REWRITES: Readonly<Record<string, string>> = {
  'sum-2': 'sum-2-good',
  'tl-3': 'tl-3-good',
  'tl-5': 'tl-5-good',
  'cf-1': 'cf-1-good',
  'cf-3': 'cf-3-good',
}

describe('postmortem scenario registry and data invariants', () => {
  it('registers the Inkwell Notebooks postmortem scenario and finds it by id', () => {
    expect(POSTMORTEM_SCENARIOS.map((s) => s.id)).toEqual(['notebooks-export-postmortem'])
    expect(findPostmortemScenario('notebooks-export-postmortem')).toBe(SCENARIO)
    expect(findPostmortemScenario('unknown')).toBeUndefined()
  })

  it('has every postmortem section, 5 planted blaming sentences, and all three rewrite flaws on every blaming sentence', () => {
    for (const section of POSTMORTEM_SECTIONS) {
      expect(SECTION_LABELS[section].length).toBeGreaterThan(0)
      expect(SCENARIO.sentences.some((sentence) => sentence.section === section)).toBe(true)
    }

    const blaming = blamingSentencesOf(SCENARIO)
    expect(blaming.map((sentence) => sentence.id)).toEqual(BLAMING_IDS)

    for (const sentence of blaming) {
      const good = sentence.candidates.filter((c) => c.kind === 'good')
      const flawed = sentence.candidates.filter((c) => c.kind === 'flawed')
      expect(good).toHaveLength(1)
      expect(flawed).toHaveLength(REWRITE_FLAWS.length)
      expect(flawed.map((c) => c.flaw).sort()).toEqual([...REWRITE_FLAWS].sort())
      for (const candidate of sentence.candidates) {
        expect(candidate.explanation.endsWith('.')).toBe(true)
      }
    }

    for (const flaw of REWRITE_FLAWS) {
      expect(REWRITE_FLAW_CATALOG[flaw].label.length).toBeGreaterThan(0)
      expect(REWRITE_FLAW_CATALOG[flaw].summary.endsWith('.')).toBe(true)
    }
  })

  it('has action items and features that each fill the quarter on their own', () => {
    const actionWeeks = SCENARIO.backlog
      .filter((item) => item.kind === 'action-item')
      .reduce((sum, item) => sum + item.costWeeks, 0)
    const featureWeeks = SCENARIO.backlog
      .filter((item) => item.kind === 'feature')
      .reduce((sum, item) => sum + item.costWeeks, 0)
    expect(actionWeeks).toBe(SCENARIO.quarterCapacityWeeks)
    expect(featureWeeks).toBe(SCENARIO.quarterCapacityWeeks)
  })
})

describe('seeded determinism (pinned to seed 701)', () => {
  it('produces identical initial candidate orders and backlog order for seed 701 and does not start solved', () => {
    const first = startPostmortem(SCENARIO, 701)
    const second = startPostmortem(SCENARIO, 701)
    expect(first).toEqual(second)
    expect(simulateQuarter(SCENARIO, first.backlogOrder, 701).goalMet).toBe(false)

    const allIds = SCENARIO.backlog.map((item) => item.id).sort()
    expect([...first.backlogOrder].sort()).toEqual(allIds)

    expect(first.backlogOrder).toMatchInlineSnapshot(`
      [
        "feat-custom-themes",
        "ai-rewrite-exporter",
        "feat-comment-mentions",
        "ai-config-guardrails",
        "feat-offline-drafts",
        "ai-isolate-pool",
        "ai-save-sli-alert",
        "feat-district-sso",
      ]
    `)
    expect(first.candidateOrder).toMatchInlineSnapshot(`
      {
        "cf-1": [
          "cf-1-good",
          "cf-1-blame-shifted",
          "cf-1-passive",
          "cf-1-drops-fact",
        ],
        "cf-3": [
          "cf-3-blame-shifted",
          "cf-3-passive",
          "cf-3-drops-fact",
          "cf-3-good",
        ],
        "sum-2": [
          "sum-2-good",
          "sum-2-blame-shifted",
          "sum-2-drops-fact",
          "sum-2-passive",
        ],
        "tl-3": [
          "tl-3-good",
          "tl-3-passive",
          "tl-3-blame-shifted",
          "tl-3-drops-fact",
        ],
        "tl-5": [
          "tl-5-passive",
          "tl-5-good",
          "tl-5-drops-fact",
          "tl-5-blame-shifted",
        ],
      }
    `)
  })

  it('never starts in a goal-met roadmap order across 100 seeds', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const state = startPostmortem(SCENARIO, seed)
      expect(simulateQuarter(SCENARIO, state.backlogOrder, seed).goalMet).toBe(false)
    }
  })
})

describe('part one: finding blaming sentences and choosing rewrites', () => {
  it('detects every planted blaming sentence and explains every clean false positive', () => {
    const empty = evaluateMarks(SCENARIO, [])
    expect(empty.marksCorrect).toBe(false)
    expect(empty.foundBlamingIds).toEqual([])
    expect(empty.missedBlamingIds).toEqual(BLAMING_IDS)
    expect(empty.missedSections).toEqual(['summary', 'timeline', 'contributingFactors'])
    expect(empty.summary).toContain('Found 0 of 5 blaming sentences')

    const cleanIds = SCENARIO.sentences
      .filter((sentence) => sentence.kind === 'clean')
      .map((sentence) => sentence.id)
    const withFalsePositives = evaluateMarks(SCENARIO, [...BLAMING_IDS, ...cleanIds])
    expect(withFalsePositives.marksCorrect).toBe(false)
    expect(withFalsePositives.foundBlamingIds).toEqual(BLAMING_IDS)
    expect(withFalsePositives.missedBlamingIds).toEqual([])
    expect(withFalsePositives.falsePositiveFeedback).toHaveLength(cleanIds.length)
    for (const item of withFalsePositives.falsePositiveFeedback) {
      expect(item.explanation.endsWith('.')).toBe(true)
    }
    expect(withFalsePositives.summary).toContain('already blameless')

    const mixed = evaluateMarks(SCENARIO, ['sum-2', 'sum-1'])
    expect(mixed.marksCorrect).toBe(false)
    expect(mixed.foundBlamingIds).toEqual(['sum-2'])
    expect(mixed.falsePositiveFeedback).toHaveLength(1)
    expect(mixed.summary).toContain('Unmark 1 already-blameless sentence')

    const exact = evaluateMarks(SCENARIO, BLAMING_IDS)
    expect(exact.marksCorrect).toBe(true)
    expect(exact.foundBlamingIds).toEqual(BLAMING_IDS)
    expect(exact.missedBlamingIds).toEqual([])
    expect(exact.falsePositiveFeedback).toEqual([])
    expect(exact.summary).toContain('All 5 blaming sentences found')
  })

  it('scores every wrong rewrite candidate across all blaming sentences with its flaw and sentence explanation', () => {
    for (const sentence of blamingSentencesOf(SCENARIO)) {
      for (const candidate of sentence.candidates) {
        if (candidate.kind !== 'flawed') continue
        const result = evaluateRewrites(SCENARIO, {
          ...GOOD_REWRITES,
          [sentence.id]: candidate.id,
        })
        expect(result.allGood).toBe(false)
        expect(result.goodCount).toBe(4)
        expect(result.flawsEncountered).toEqual([candidate.flaw])
        const fb = result.feedback.find((item) => item.sentenceId === sentence.id)
        expect(fb).toEqual({
          status: 'flawed',
          sentenceId: sentence.id,
          candidateId: candidate.id,
          flaw: candidate.flaw,
          explanation: candidate.explanation,
        })
      }
    }

    const allThreeFlaws = evaluateRewrites(SCENARIO, {
      'sum-2': 'sum-2-blame-shifted',
      'tl-3': 'tl-3-passive',
      'tl-5': 'tl-5-drops-fact',
      'cf-1': 'cf-1-good',
    })
    expect(allThreeFlaws.allGood).toBe(false)
    expect(allThreeFlaws.goodCount).toBe(1)
    expect([...allThreeFlaws.flawsEncountered].sort()).toEqual([
      'blame-shifted',
      'drops-the-fact',
      'passive-hides-fact',
    ] satisfies RewriteFlaw[])
    expect(allThreeFlaws.feedback.find((item) => item.sentenceId === 'cf-3')?.status).toBe(
      'missing'
    )

    const allGood = evaluateRewrites(SCENARIO, GOOD_REWRITES)
    expect(allGood.allGood).toBe(true)
    expect(allGood.goodCount).toBe(5)
    expect(allGood.flawsEncountered).toEqual([])
    expect(allGood.summary).toContain('Part 1 complete')
  })
})

describe('part two: ranking action items against the Q3 roadmap (seed 701)', () => {
  it('fails when doing none of the action items: the same class of incident recurs twice', () => {
    const noneOrder = [
      'feat-district-sso',
      'feat-offline-drafts',
      'feat-comment-mentions',
      'feat-custom-themes',
      'ai-isolate-pool',
      'ai-config-guardrails',
      'ai-save-sli-alert',
      'ai-rewrite-exporter',
    ]
    const sim = simulateQuarter(SCENARIO, noneOrder, 701)
    expect(sim.goalMet).toBe(false)
    expect(sim.outcome).toBe('incident-recurred')
    expect(sim.actionItemsCount).toBe(0)
    expect(sim.featuresShippedCount).toBe(4)
    expect(sim.repeatIncidents).toBe(2)
    expect(sim.events[0].status).toBe('recurred')
    expect(sim.events[1].status).toBe('recurred')
    expect(sim.totalOutageMinutes).toBeGreaterThanOrEqual(77)
    expect(sim.summary).toContain('No postmortem action items')
    expect({
      repeatIncidents: sim.repeatIncidents,
      totalOutageMinutes: sim.totalOutageMinutes,
      month1Outage: sim.events[0].outageMinutes,
      month2Outage: sim.events[1].outageMinutes,
    }).toMatchInlineSnapshot(`
      {
        "month1Outage": 51,
        "month2Outage": 31,
        "repeatIncidents": 2,
        "totalOutageMinutes": 82,
      }
    `)
  })

  it('fails when doing all of the action items: zero roadmap features ship and renewals slip', () => {
    const allOrder = [
      'ai-isolate-pool',
      'ai-config-guardrails',
      'ai-save-sli-alert',
      'ai-rewrite-exporter',
      'feat-district-sso',
      'feat-offline-drafts',
      'feat-comment-mentions',
      'feat-custom-themes',
    ]
    const sim = simulateQuarter(SCENARIO, allOrder, 701)
    expect(sim.goalMet).toBe(false)
    expect(sim.outcome).toBe('committed-feature-slipped')
    expect(sim.actionItemsCount).toBe(4)
    expect(sim.featuresShippedCount).toBe(0)
    expect(sim.committedShipped).toBe(false)
    expect(sim.repeatIncidents).toBe(0)
    expect(sim.totalOutageMinutes).toBe(0)
    expect(sim.events[2].status).toBe('slipped')
    expect(sim.summary).toContain('zero roadmap features shipped')
  })

  it('shortens outages with detection-only alerts, but still recurs without preventive fixes', () => {
    const noneOrder = [
      'feat-district-sso',
      'feat-offline-drafts',
      'feat-comment-mentions',
      'feat-custom-themes',
      'ai-isolate-pool',
      'ai-config-guardrails',
      'ai-save-sli-alert',
      'ai-rewrite-exporter',
    ]
    const alertOnlyOrder = [
      'ai-save-sli-alert',
      'feat-district-sso',
      'feat-offline-drafts',
      'feat-comment-mentions',
      'feat-custom-themes',
      'ai-isolate-pool',
      'ai-config-guardrails',
      'ai-rewrite-exporter',
    ]
    const noneSim = simulateQuarter(SCENARIO, noneOrder, 701)
    const alertSim = simulateQuarter(SCENARIO, alertOnlyOrder, 701)

    expect(alertSim.goalMet).toBe(false)
    expect(alertSim.outcome).toBe('incident-recurred')
    expect(alertSim.repeatIncidents).toBe(2)
    expect(alertSim.totalOutageMinutes).toBeLessThan(noneSim.totalOutageMinutes)
  })

  it('fails when picking only one preventive fix, or when the 5-week rewrite starves the roadmap, or when committed renewal slips', () => {
    const partialPrevent = [
      'ai-isolate-pool',
      'feat-district-sso',
      'feat-offline-drafts',
      'feat-comment-mentions',
      'ai-config-guardrails',
      'ai-save-sli-alert',
      'feat-custom-themes',
      'ai-rewrite-exporter',
    ]
    const partialSim = simulateQuarter(SCENARIO, partialPrevent, 701)
    expect(partialSim.goalMet).toBe(false)
    expect(partialSim.outcome).toBe('incident-recurred')
    expect(partialSim.events[0].status).toBe('prevented')
    expect(partialSim.events[1].status).toBe('recurred')
    expect(partialSim.repeatIncidents).toBe(1)

    const goldPlated = [
      'ai-rewrite-exporter',
      'ai-config-guardrails',
      'feat-district-sso',
      'feat-offline-drafts',
      'feat-comment-mentions',
      'ai-isolate-pool',
      'ai-save-sli-alert',
      'feat-custom-themes',
    ]
    const goldSim = simulateQuarter(SCENARIO, goldPlated, 701)
    expect(goldSim.goalMet).toBe(false)
    expect(goldSim.outcome).toBe('roadmap-starved')
    expect(goldSim.repeatIncidents).toBe(0)
    expect(goldSim.committedShipped).toBe(true)
    expect(goldSim.featuresShippedCount).toBe(1)

    const missedRenewal = [
      'ai-isolate-pool',
      'ai-config-guardrails',
      'ai-save-sli-alert',
      'feat-offline-drafts',
      'feat-comment-mentions',
      'feat-district-sso',
      'feat-custom-themes',
      'ai-rewrite-exporter',
    ]
    const missedSim = simulateQuarter(SCENARIO, missedRenewal, 701)
    expect(missedSim.goalMet).toBe(false)
    expect(missedSim.outcome).toBe('committed-feature-slipped')
    expect(missedSim.repeatIncidents).toBe(0)
    expect(missedSim.committedShipped).toBe(false)
    expect(missedSim.featuresShippedCount).toBe(2)
  })

  it('accepts multiple distinct balanced plans across seeds', () => {
    const goodPlanOffline = [
      'ai-isolate-pool',
      'ai-config-guardrails',
      'ai-save-sli-alert',
      'feat-district-sso',
      'feat-offline-drafts',
      'feat-comment-mentions',
      'feat-custom-themes',
      'ai-rewrite-exporter',
    ]
    const goodPlanMentions = [
      'ai-isolate-pool',
      'ai-config-guardrails',
      'ai-save-sli-alert',
      'feat-district-sso',
      'feat-comment-mentions',
      'feat-offline-drafts',
      'feat-custom-themes',
      'ai-rewrite-exporter',
    ]
    const goodPlanNoAlert = [
      'ai-isolate-pool',
      'ai-config-guardrails',
      'feat-district-sso',
      'feat-custom-themes',
      'ai-save-sli-alert',
      'feat-offline-drafts',
      'feat-comment-mentions',
      'ai-rewrite-exporter',
    ]

    for (const plan of [goodPlanOffline, goodPlanMentions, goodPlanNoAlert]) {
      const sim = simulateQuarter(SCENARIO, plan, 701)
      expect(sim.goalMet).toBe(true)
      expect(sim.outcome).toBe('goal-met')
      expect(sim.repeatIncidents).toBe(0)
      expect(sim.totalOutageMinutes).toBe(0)
      expect(sim.committedShipped).toBe(true)
      expect(sim.featuresShippedCount).toBeGreaterThanOrEqual(2)
    }

    expect(simulateQuarter(SCENARIO, goodPlanOffline, 701).summary).toContain(
      'fast save-error alerting is active'
    )
    expect(simulateQuarter(SCENARIO, goodPlanNoAlert, 701).summary).toContain(
      'Consider adding save-error alerts next quarter'
    )
  })

  it('respects strict priority order at the capacity cut-off line', () => {
    // 2 + 2 + 3 + 2 = 9 weeks; next item costs 3 weeks (12 > 10), so it and later 1-week items defer.
    const order = [
      'ai-isolate-pool',
      'ai-config-guardrails',
      'feat-district-sso',
      'feat-offline-drafts',
      'feat-custom-themes',
      'ai-save-sli-alert',
      'feat-comment-mentions',
      'ai-rewrite-exporter',
    ]
    const schedule = schedulePlan(SCENARIO, order)
    expect(schedule.scheduledIds).toEqual([
      'ai-isolate-pool',
      'ai-config-guardrails',
      'feat-district-sso',
      'feat-offline-drafts',
    ])
    expect(schedule.usedWeeks).toBe(9)
    expect(schedule.remainingWeeks).toBe(1)
    expect(schedule.deferredIds).toContain('ai-save-sli-alert')
  })
})

describe('reducer workflow and edge cases', () => {
  it('completes both parts through reducer actions and handles reset/reseed', () => {
    let state = startPostmortem(SCENARIO, 701)
    expect(allRewritesPicked(SCENARIO, state.rewritePicks)).toBe(false)

    // Toggle a clean sentence on then off, and mark all 5 blaming sentences.
    state = reducePostmortem(SCENARIO, state, { type: 'toggleMark', sentenceId: 'sum-1' })
    state = reducePostmortem(SCENARIO, state, { type: 'checkMarks' })
    expect(state.markEvaluation?.marksCorrect).toBe(false)
    expect(state.marksDirty).toBe(false)

    state = reducePostmortem(SCENARIO, state, { type: 'toggleMark', sentenceId: 'sum-1' })
    expect(state.marksDirty).toBe(true)

    for (const id of BLAMING_IDS) {
      state = reducePostmortem(SCENARIO, state, { type: 'toggleMark', sentenceId: id })
    }
    state = reducePostmortem(SCENARIO, state, { type: 'checkMarks' })
    expect(state.markEvaluation?.marksCorrect).toBe(true)
    expect(state.partOneMet).toBe(false)

    // Pick a wrong rewrite first, then fix it.
    for (const [sentenceId, candidateId] of Object.entries({
      ...GOOD_REWRITES,
      'sum-2': 'sum-2-passive',
    })) {
      state = reducePostmortem(SCENARIO, state, { type: 'pickRewrite', sentenceId, candidateId })
    }
    expect(allRewritesPicked(SCENARIO, state.rewritePicks)).toBe(true)
    state = reducePostmortem(SCENARIO, state, { type: 'checkRewrites' })
    expect(state.rewriteEvaluation?.allGood).toBe(false)
    expect(state.partOneMet).toBe(false)

    state = reducePostmortem(SCENARIO, state, {
      type: 'pickRewrite',
      sentenceId: 'sum-2',
      candidateId: 'sum-2-good',
    })
    expect(state.rewritesDirty).toBe(true)
    state = reducePostmortem(SCENARIO, state, { type: 'checkRewrites' })
    expect(state.partOneMet).toBe(true)
    expect(state.goalMet).toBe(false)

    // Run Q3 on starting order (fails), then move items to a balanced plan and run Q3.
    state = reducePostmortem(SCENARIO, state, { type: 'runQuarter' })
    expect(state.partTwoMet).toBe(false)

    const targetTop = [
      'ai-isolate-pool',
      'ai-config-guardrails',
      'ai-save-sli-alert',
      'feat-district-sso',
      'feat-offline-drafts',
    ]
    for (let i = 0; i < targetTop.length; i++) {
      state = reducePostmortem(SCENARIO, state, {
        type: 'moveBacklogItem',
        itemId: targetTop[i],
        toIndex: i,
      })
    }
    expect(state.roadmapDirty).toBe(true)

    // Exercise shiftBacklogItem too (swap index 1 and 0, then back).
    state = reducePostmortem(SCENARIO, state, {
      type: 'shiftBacklogItem',
      itemId: 'ai-config-guardrails',
      delta: -1,
    })
    expect(state.backlogOrder[0]).toBe('ai-config-guardrails')

    state = reducePostmortem(SCENARIO, state, { type: 'runQuarter' })
    expect(state.partTwoMet).toBe(true)
    expect(state.goalMet).toBe(true)

    expect(reducePostmortem(SCENARIO, state, { type: 'reset' })).toEqual(
      startPostmortem(SCENARIO, 701)
    )
    expect(reducePostmortem(SCENARIO, state, { type: 'reseed', seed: 999 })).toEqual(
      startPostmortem(SCENARIO, 999)
    )
  })

  it('ignores unknown IDs and no-op actions safely', () => {
    const initial = startPostmortem(SCENARIO, 701)
    expect(findSentence(SCENARIO, 'missing')).toBeUndefined()
    expect(findBacklogItem(SCENARIO, 'missing')).toBeUndefined()

    expect(reducePostmortem(SCENARIO, initial, { type: 'toggleMark', sentenceId: 'missing' })).toBe(
      initial
    )
    expect(
      reducePostmortem(SCENARIO, initial, {
        type: 'pickRewrite',
        sentenceId: 'sum-1',
        candidateId: 'sum-2-good',
      })
    ).toBe(initial)
    expect(
      reducePostmortem(SCENARIO, initial, {
        type: 'pickRewrite',
        sentenceId: 'sum-2',
        candidateId: 'nope',
      })
    ).toBe(initial)
    expect(
      reducePostmortem(SCENARIO, initial, {
        type: 'moveBacklogItem',
        itemId: 'missing',
        toIndex: 0,
      })
    ).toBe(initial)
    expect(
      reducePostmortem(SCENARIO, initial, {
        type: 'shiftBacklogItem',
        itemId: 'missing',
        delta: 1,
      })
    ).toBe(initial)
    expect(
      reducePostmortem(SCENARIO, initial, {
        type: 'shiftBacklogItem',
        itemId: initial.backlogOrder[0],
        delta: -1,
      })
    ).toBe(initial)
  })
})
