import { describe, expect, it } from 'vitest'

import {
  allTeamsPicked,
  capacityUsedFor,
  ENGAGEMENT_MODEL_CATALOG,
  ENGAGEMENT_MODELS,
  evaluateEngagement,
  evaluateHealthResponses,
  findResponseOption,
  findTeam,
  HARMFUL_TRAP_CATALOG,
  HARMFUL_TRAPS,
  reduceEngagement,
  startEngagement,
  summarizeToil,
  type EngagementModelId,
} from './index'
import { ENGAGEMENT_SCENARIOS, findEngagementScenario, INKWELL_SRE_ENGAGEMENT } from './scenarios'

const BEST_PICKS: Readonly<Record<string, EngagementModelId>> = {
  'billing-checkout': 'embedded',
  'notebooks-web': 'platform',
  'templates-beta': 'self-managed',
}

const HELPFUL_RESPONSE_IDS = [
  'ask-prune-alerts',
  'ask-automate-toil',
  'ask-rebalance-rotation',
  'offer-roadmap-capacity',
  'offer-error-budget-policy',
] as const

describe('engagement scenario registry and data invariants', () => {
  it('registers the Inkwell SRE engagement scenario and finds it by id', () => {
    expect(ENGAGEMENT_SCENARIOS).toHaveLength(1)
    expect(findEngagementScenario('inkwell-sre-engagement')).toBe(INKWELL_SRE_ENGAGEMENT)
    expect(findEngagementScenario('missing')).toBeUndefined()
  })

  it('gives all three Inkwell teams complete facts, a best fit, a tempting misfit, and outcomes for every model', () => {
    expect(INKWELL_SRE_ENGAGEMENT.teams).toHaveLength(3)
    for (const team of INKWELL_SRE_ENGAGEMENT.teams) {
      expect(team.bestModel).not.toBe(team.temptingMisfit)
      expect(team.facts.engineers).toBeGreaterThan(0)
      expect(team.facts.deploysPerWeek).toBeGreaterThan(0)
      expect(team.facts.pagesPerWeek).toBeGreaterThan(0)
      expect(team.facts.toilPercent).toBeGreaterThan(0)

      for (const model of ENGAGEMENT_MODELS) {
        const outcome = team.outcomes[model]
        expect(outcome.headline.length).toBeGreaterThan(10)
        expect(outcome.q1.quarter).toBe(1)
        expect(outcome.q2.quarter).toBe(2)
        expect(outcome.explanation.length).toBeGreaterThan(20)
        expect(outcome.endPagesPerWeekRange[0]).toBeLessThanOrEqual(outcome.endPagesPerWeekRange[1])
        expect(outcome.endToilPercentRange[0]).toBeLessThanOrEqual(outcome.endToilPercentRange[1])
      }

      expect(team.outcomes[team.bestModel].fit).toBe('best')
      expect(team.outcomes[team.temptingMisfit].fit).toBe('tempting-misfit')
    }
  })

  it('has internally consistent on-call health report and toil-as-cost totals', () => {
    const report = INKWELL_SRE_ENGAGEMENT.healthReport
    const summary = summarizeToil(report)

    expect(report.totalEngineerWeeks).toBe(report.teamEngineers * report.weeksInPeriod)
    expect(report.actionablePages + report.nonActionablePages).toBe(report.totalPages)
    expect(report.totalPages / report.totalShifts).toBe(report.pagesPerShift)
    expect(report.rotation.reduce((sum, member) => sum + member.shifts, 0)).toBe(report.totalShifts)
    expect(report.rotation.reduce((sum, member) => sum + member.pages, 0)).toBe(report.totalPages)
    expect(report.rotation.reduce((sum, member) => sum + member.outOfHoursPages, 0)).toBe(
      report.outOfHoursPages
    )

    expect(summary.toilEngineerWeeks).toBe(60)
    expect(summary.projectEngineerWeeks).toBe(36)
    expect(summary.toilPercent).toBe(62.5)
    expect(summary.projectPercent).toBe(37.5)
    expect(summary.toilCostUsd).toBe(240_000)
    expect(summary.projectCostUsd).toBe(144_000)
    expect(summary.totalCostUsd).toBe(384_000)
    expect(summary.ceilingEngineerWeeks).toBe(48)
    expect(summary.overCeilingWeeks).toBe(12)
    expect(summary.overCeilingCostUsd).toBe(48_000)
    expect(summary.actionablePercent).toBe(33)
    expect(summary.nonActionablePercent).toBe(67)
    expect(summary.outOfHoursPercent).toBe(54)
    expect(summary.maxRotationMember.name).toBe('Alex Chen')
    expect(summary.maxRotationSharePercent).toBe(50)
  })

  it('covers all four harmful traps in the response options', () => {
    const trapsInScenario = INKWELL_SRE_ENGAGEMENT.responseOptions
      .filter((option) => option.kind === 'harmful')
      .map((option) => option.trap)
    expect([...trapsInScenario].sort()).toEqual([...HARMFUL_TRAPS].sort())
    for (const trap of HARMFUL_TRAPS) {
      expect(HARMFUL_TRAP_CATALOG[trap].label).toBeTruthy()
      expect(HARMFUL_TRAP_CATALOG[trap].summary).toBeTruthy()
    }
  })
})

describe('Part 1: engagement model simulation and capacity enforcement (seed 801)', () => {
  it('enforces the 4-unit SRE capacity limit when multiple teams ask for expensive models', () => {
    const twoEmbedded = evaluateEngagement(
      INKWELL_SRE_ENGAGEMENT,
      {
        'billing-checkout': 'embedded',
        'notebooks-web': 'embedded',
        'templates-beta': 'self-managed',
      },
      801
    )
    expect(twoEmbedded.status).toBe('over-capacity')
    expect(twoEmbedded.goalMet).toBe(false)
    if (twoEmbedded.status === 'over-capacity') {
      expect(twoEmbedded.capacityUsed).toBe(6)
      expect(twoEmbedded.capacityLimit).toBe(4)
      expect(twoEmbedded.overBy).toBe(2)
      expect(twoEmbedded.summary).toContain('Billing & Checkout and Notebooks Web & Search')
    }

    const allEmbedded = evaluateEngagement(
      INKWELL_SRE_ENGAGEMENT,
      {
        'billing-checkout': 'embedded',
        'notebooks-web': 'embedded',
        'templates-beta': 'embedded',
      },
      801
    )
    expect(allEmbedded.status).toBe('over-capacity')
    if (allEmbedded.status === 'over-capacity') {
      expect(allEmbedded.capacityUsed).toBe(9)
      expect(allEmbedded.overBy).toBe(5)
    }

    const embeddedPlusConsulting = evaluateEngagement(
      INKWELL_SRE_ENGAGEMENT,
      {
        'billing-checkout': 'embedded',
        'notebooks-web': 'consulting',
        'templates-beta': 'self-managed',
      },
      801
    )
    expect(embeddedPlusConsulting.status).toBe('over-capacity')
    if (embeddedPlusConsulting.status === 'over-capacity') {
      expect(embeddedPlusConsulting.capacityUsed).toBe(5)
      expect(embeddedPlusConsulting.overBy).toBe(1)
    }
  })

  it('reports incomplete when any team has no model picked yet', () => {
    const partial = evaluateEngagement(
      INKWELL_SRE_ENGAGEMENT,
      { 'billing-checkout': 'embedded' },
      801
    )
    expect(partial.status).toBe('incomplete')
    expect(partial.goalMet).toBe(false)
    if (partial.status === 'incomplete') {
      expect(partial.missingTeamIds).toEqual(['notebooks-web', 'templates-beta'])
      expect(partial.capacityUsed).toBe(3)
    }
    expect(allTeamsPicked(INKWELL_SRE_ENGAGEMENT, { 'billing-checkout': 'embedded' })).toBe(false)
    expect(allTeamsPicked(INKWELL_SRE_ENGAGEMENT, BEST_PICKS)).toBe(true)
    expect(capacityUsedFor(INKWELL_SRE_ENGAGEMENT, BEST_PICKS)).toBe(4)
  })

  it('pins the best-fit allocation deterministically for seed 801', () => {
    const first = evaluateEngagement(INKWELL_SRE_ENGAGEMENT, BEST_PICKS, 801)
    const second = evaluateEngagement(INKWELL_SRE_ENGAGEMENT, BEST_PICKS, 801)
    expect(first).toEqual(second)
    expect(first.status).toBe('simulated')
    expect(first.goalMet).toBe(true)
    if (first.status !== 'simulated') return

    expect(first.capacityUsed).toBe(4)
    expect(first.bestFitCount).toBe(3)
    expect(first.results.map((r) => [r.teamId, r.model, r.fit])).toEqual([
      ['billing-checkout', 'embedded', 'best'],
      ['notebooks-web', 'platform', 'best'],
      ['templates-beta', 'self-managed', 'best'],
    ])
    expect(first.results[0].endPagesPerWeek).toBeLessThan(3)
    expect(first.results[0].endToilPercent).toBeLessThanOrEqual(20)
    expect(first.results[1].endToilPercent).toBeLessThanOrEqual(11)
    expect(first.results[2].endPagesPerWeek).toBeLessThanOrEqual(1.2)
  })

  it('plays out each team’s tempting misfit over two quarters with an explanation', () => {
    // 1. Billing & Checkout tempting misfit: consulting (2 + 1 + 0 = 3 units)
    const billingConsulting = evaluateEngagement(
      INKWELL_SRE_ENGAGEMENT,
      {
        'billing-checkout': 'consulting',
        'notebooks-web': 'platform',
        'templates-beta': 'self-managed',
      },
      801
    )
    expect(billingConsulting.status).toBe('simulated')
    expect(billingConsulting.goalMet).toBe(false)
    if (billingConsulting.status === 'simulated') {
      const billing = billingConsulting.results[0]
      expect(billing.fit).toBe('tempting-misfit')
      expect(billing.endPagesPerWeek).toBeGreaterThan(10)
      expect(billing.endToilPercent).toBeGreaterThanOrEqual(44)
      expect(billing.explanation).toContain('Consulting looks tempting')
    }

    // 2. Notebooks Web tempting misfit: embedded (1 + 3 + 0 = 4 units)
    const webEmbedded = evaluateEngagement(
      INKWELL_SRE_ENGAGEMENT,
      {
        'billing-checkout': 'platform',
        'notebooks-web': 'embedded',
        'templates-beta': 'self-managed',
      },
      801
    )
    expect(webEmbedded.status).toBe('simulated')
    expect(webEmbedded.goalMet).toBe(false)
    if (webEmbedded.status === 'simulated') {
      const web = webEmbedded.results[1]
      expect(web.fit).toBe('tempting-misfit')
      expect(web.explanation).toContain('Shared Platform solves for 1 unit')
    }

    // 3. Classroom Templates Beta tempting misfit: embedded (0 + 1 + 3 = 4 units)
    const betaEmbedded = evaluateEngagement(
      INKWELL_SRE_ENGAGEMENT,
      {
        'billing-checkout': 'self-managed',
        'notebooks-web': 'platform',
        'templates-beta': 'embedded',
      },
      801
    )
    expect(betaEmbedded.status).toBe('simulated')
    expect(betaEmbedded.goalMet).toBe(false)
    if (betaEmbedded.status === 'simulated') {
      const beta = betaEmbedded.results[2]
      expect(beta.fit).toBe('tempting-misfit')
      expect(beta.q2.detail).toContain('thrown away')
      expect(beta.explanation).toContain('brand-new, low-traffic service')
    }
  })

  it('produces deterministic seeded numbers across different seeds within declared ranges', () => {
    const runA = evaluateEngagement(INKWELL_SRE_ENGAGEMENT, BEST_PICKS, 801)
    const runB = evaluateEngagement(INKWELL_SRE_ENGAGEMENT, BEST_PICKS, 999)
    expect(runA.status).toBe('simulated')
    expect(runB.status).toBe('simulated')
    if (runA.status !== 'simulated' || runB.status !== 'simulated') return

    for (let i = 0; i < INKWELL_SRE_ENGAGEMENT.teams.length; i++) {
      const team = INKWELL_SRE_ENGAGEMENT.teams[i]
      const outcome = team.outcomes[team.bestModel]
      expect(runB.results[i].endPagesPerWeek).toBeGreaterThanOrEqual(
        outcome.endPagesPerWeekRange[0]
      )
      expect(runB.results[i].endPagesPerWeek).toBeLessThanOrEqual(outcome.endPagesPerWeekRange[1])
      expect(runB.results[i].endToilPercent).toBeGreaterThanOrEqual(outcome.endToilPercentRange[0])
      expect(runB.results[i].endToilPercent).toBeLessThanOrEqual(outcome.endToilPercentRange[1])
    }
  })
})

describe('Part 2: on-call health report asks and offers', () => {
  it('flags each harmful ask and offer with its specific explanation and blocks goal completion', () => {
    const harmfulCases = [
      { id: 'ask-add-alert', trap: 'add-alert', text: 'alert fatigue' },
      { id: 'ask-try-harder', trap: 'try-harder', text: 'motivation problem' },
      { id: 'offer-hire-hero', trap: 'hire-hero', text: 'single point of failure' },
      { id: 'offer-freeze-all-changes', trap: 'freeze-all', text: '100% reliability trap' },
    ] as const

    for (const testCase of harmfulCases) {
      const evaluation = evaluateHealthResponses(INKWELL_SRE_ENGAGEMENT, [
        ...HELPFUL_RESPONSE_IDS,
        testCase.id,
      ])
      expect(evaluation.goalMet).toBe(false)
      expect(evaluation.harmfulPickedCount).toBe(1)
      expect(evaluation.trapsEncountered).toEqual([testCase.trap])
      const harmfulFeedback = evaluation.feedback.find(
        (item) => item.status === 'harmful-picked' && item.optionId === testCase.id
      )
      expect(harmfulFeedback).toBeDefined()
      expect(harmfulFeedback?.explanation).toContain(testCase.text)
    }
  })

  it('increases rotation concentration when hire-a-hero is chosen', () => {
    const heroEval = evaluateHealthResponses(INKWELL_SRE_ENGAGEMENT, ['offer-hire-hero'])
    expect(heroEval.projected.maxRotationSharePercent).toBeGreaterThan(50)
    expect(heroEval.projected.pagesPerShift).toBeGreaterThan(12)
  })

  it('gives targeted hints when helpful asks or offers are missed', () => {
    const partial = evaluateHealthResponses(INKWELL_SRE_ENGAGEMENT, [
      'ask-prune-alerts',
      'ask-automate-toil',
    ])
    expect(partial.goalMet).toBe(false)
    expect(partial.harmfulPickedCount).toBe(0)
    expect(partial.helpfulPickedCount).toBe(2)
    expect(partial.missedHelpfulIds).toEqual([
      'ask-rebalance-rotation',
      'offer-roadmap-capacity',
      'offer-error-budget-policy',
    ])
    expect(partial.missedHints).toHaveLength(3)
    expect(partial.summary).toContain('2 of 5 helpful actions')
  })

  it('meets Part 2 when all 5 helpful asks and offers are selected with zero harmful ones', () => {
    const evaluation = evaluateHealthResponses(INKWELL_SRE_ENGAGEMENT, HELPFUL_RESPONSE_IDS)
    expect(evaluation.goalMet).toBe(true)
    expect(evaluation.harmfulPickedCount).toBe(0)
    expect(evaluation.helpfulPickedCount).toBe(5)
    expect(evaluation.missedHelpfulIds).toEqual([])
    expect(evaluation.projected.pagesPerShift).toBe(2)
    expect(evaluation.projected.toilEngineerWeeks).toBe(26)
    expect(evaluation.projected.toilPercent).toBe(27.1)
    expect(evaluation.projected.toilCostUsd).toBe(104_000)
    expect(evaluation.projected.recoveredEngineerWeeks).toBe(34)
    expect(evaluation.projected.recoveredCostUsd).toBe(136_000)
    expect(evaluation.projected.maxRotationSharePercent).toBe(17)
    expect(evaluation.summary).toContain('cut pages to 2/shift')
    expect(evaluation.summary).toContain('$136,000')
  })
})

describe('reducer lifecycle, determinism, reset, and reseed', () => {
  it('deterministically shuffles ask and offer options for seed 801 and tracks both parts to goalMet', () => {
    const initialA = startEngagement(INKWELL_SRE_ENGAGEMENT, 801)
    const initialB = startEngagement(INKWELL_SRE_ENGAGEMENT, 801)
    expect(initialA).toEqual(initialB)
    expect(initialA.askOptionOrder).toHaveLength(5)
    expect(initialA.offerOptionOrder).toHaveLength(4)
    expect(initialA.goalMet).toBe(false)

    // Unknown ids are safely ignored.
    let state = reduceEngagement(INKWELL_SRE_ENGAGEMENT, initialA, {
      type: 'pickModel',
      teamId: 'nope',
      model: 'embedded',
    })
    expect(state).toBe(initialA)
    state = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, {
      type: 'toggleResponse',
      optionId: 'nope',
    })
    expect(state).toBe(initialA)

    // Complete Part 1.
    for (const [teamId, model] of Object.entries(BEST_PICKS)) {
      state = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, {
        type: 'pickModel',
        teamId,
        model,
      })
    }
    // Picking the same model again is a no-op.
    const samePick = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, {
      type: 'pickModel',
      teamId: 'billing-checkout',
      model: 'embedded',
    })
    expect(samePick).toBe(state)

    state = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, { type: 'runEngagement' })
    expect(state.partOneMet).toBe(true)
    expect(state.partTwoMet).toBe(false)
    expect(state.goalMet).toBe(false)
    expect(state.engagementDirty).toBe(false)

    // Changing a pick marks Part 1 dirty.
    const dirtyState = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, {
      type: 'pickModel',
      teamId: 'templates-beta',
      model: 'platform',
    })
    expect(dirtyState.engagementDirty).toBe(true)

    // Complete Part 2 (including toggle off and back on).
    for (const id of HELPFUL_RESPONSE_IDS) {
      state = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, {
        type: 'toggleResponse',
        optionId: id,
      })
    }
    state = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, {
      type: 'toggleResponse',
      optionId: 'ask-add-alert',
    })
    state = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, { type: 'checkResponses' })
    expect(state.partTwoMet).toBe(false)
    expect(state.goalMet).toBe(false)

    // Uncheck the harmful ask -> marks healthDirty, then re-check -> goalMet!
    state = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, {
      type: 'toggleResponse',
      optionId: 'ask-add-alert',
    })
    expect(state.healthDirty).toBe(true)
    state = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, { type: 'checkResponses' })
    expect(state.partTwoMet).toBe(true)
    expect(state.goalMet).toBe(true)
    expect(state.healthDirty).toBe(false)

    // Reset and reseed.
    const resetState = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, { type: 'reset' })
    expect(resetState).toEqual(initialA)

    const reseeded = reduceEngagement(INKWELL_SRE_ENGAGEMENT, state, {
      type: 'reseed',
      seed: 912,
    })
    expect(reseeded.seed).toBe(912)
    expect(reseeded.goalMet).toBe(false)
    expect(findTeam(INKWELL_SRE_ENGAGEMENT, 'billing-checkout')?.name).toBe('Billing & Checkout')
    expect(findResponseOption(INKWELL_SRE_ENGAGEMENT, 'offer-hire-hero')?.side).toBe('offer')
    expect(ENGAGEMENT_MODEL_CATALOG.embedded.capacityCost).toBe(3)
  })
})
