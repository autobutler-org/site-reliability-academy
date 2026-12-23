import { describe, expect, it } from 'vitest'

import {
  allRequestsPicked,
  DOSSIER_SECTION_IDS,
  evaluateReadinessReview,
  evaluateSreEngagement,
  findReadinessItem,
  findWiderJobRequest,
  LAUNCH_DECISION_CATALOG,
  reduceWiderJob,
  SRE_ENGAGEMENT_MODEL_CATALOG,
  SRE_ENGAGEMENT_MODELS,
  startWiderJob,
  widerJobCapacityUsed,
  type FindingRating,
  type SreEngagementModelId,
} from './index'
import { findWiderJobScenario, INKWELL_WIDER_JOB, WIDER_JOB_SCENARIOS } from './scenarios'

const BEST_SRE_PICKS: Readonly<Record<string, SreEngagementModelId>> = {
  'ledger-billing': 'embedded',
  'gradebook-sync': 'consulting',
  'legacy-exports': 'hand-back',
  'portal-web': 'platform',
}

const ACCURATE_RATINGS: Readonly<Record<string, FindingRating>> = {
  'arch-topology': 'ok',
  'slo-targets': 'ok',
  'obs-support-panel': 'follow-up',
  'runbook-csv-draft': 'follow-up',
  'capacity-load-test': 'ok',
  'sec-expiring-cert': 'blocker',
  'rollback-destructive-migration': 'blocker',
  'sec-shared-admin-cred': 'blocker',
  'sec-no-audit-trail': 'blocker',
  'backup-untested-restore': 'blocker',
}

describe('week 26 wider-job scenario registry and invariants', () => {
  it('registers the Inkwell wider-job scenario and finds it by id', () => {
    expect(WIDER_JOB_SCENARIOS).toHaveLength(1)
    expect(findWiderJobScenario('inkwell-wider-job')).toBe(INKWELL_WIDER_JOB)
    expect(findWiderJobScenario('missing')).toBeUndefined()
  })

  it('gives all four SRE intake requests complete SRE diagnostics and outcomes for every model', () => {
    expect(INKWELL_WIDER_JOB.requests).toHaveLength(4)
    expect(
      INKWELL_WIDER_JOB.requests.some((request) => request.diagnostics.currentlyPagedBySre)
    ).toBe(true)
    expect(INKWELL_WIDER_JOB.requests.some((request) => request.bestModel === 'hand-back')).toBe(
      true
    )

    for (const request of INKWELL_WIDER_JOB.requests) {
      expect(request.bestModel).not.toBe(request.temptingMisfit)
      expect(request.diagnostics.engineers).toBeGreaterThan(0)
      expect(request.diagnostics.rotationSize).toBeGreaterThan(0)
      expect(request.diagnostics.pagesPerEngineerPerShift).toBeGreaterThan(0)

      for (const model of SRE_ENGAGEMENT_MODELS) {
        const outcome = request.outcomes[model]
        expect(outcome.headline.length).toBeGreaterThan(10)
        expect(outcome.q1.quarter).toBe(1)
        expect(outcome.q2.quarter).toBe(2)
        expect(outcome.endPagesPerEngineerRange[0]).toBeLessThanOrEqual(
          outcome.endPagesPerEngineerRange[1]
        )
        expect(outcome.endToilPercentRange[0]).toBeLessThanOrEqual(outcome.endToilPercentRange[1])
        expect(outcome.explanation.length).toBeGreaterThan(20)
      }

      expect(request.outcomes[request.bestModel].fit).toBe('best')
      expect(request.outcomes[request.temptingMisfit].fit).toBe('tempting-misfit')
    }
  })

  it('includes all nine PRR dossier sections with security-as-reliability and operational blockers', () => {
    const { dossier } = INKWELL_WIDER_JOB
    expect(dossier.sections.map((section) => section.id)).toEqual([...DOSSIER_SECTION_IDS])
    expect(dossier.items).toHaveLength(10)

    const blockers = dossier.items.filter((item) => item.expected === 'blocker')
    const securityBlockers = blockers.filter((item) => item.category === 'security-as-reliability')
    const followUps = dossier.items.filter((item) => item.expected === 'follow-up')
    const healthy = dossier.items.filter((item) => item.expected === 'healthy')

    expect(blockers).toHaveLength(5)
    expect(securityBlockers.map((item) => item.id)).toEqual([
      'sec-expiring-cert',
      'sec-shared-admin-cred',
      'sec-no-audit-trail',
    ])
    expect(followUps).toHaveLength(2)
    expect(healthy).toHaveLength(3)

    for (const section of dossier.sections) {
      expect(dossier.items.some((item) => item.sectionId === section.id)).toBe(true)
    }
  })
})

describe('Part 1: SRE-lead engagement decisions and team health (seed 2601)', () => {
  it('reports incomplete when any request is still unpicked', () => {
    const partial = evaluateSreEngagement(INKWELL_WIDER_JOB, { 'ledger-billing': 'embedded' }, 2601)
    expect(partial.status).toBe('incomplete')
    expect(partial.goalMet).toBe(false)
    if (partial.status === 'incomplete') {
      expect(partial.missingTeamIds).toEqual(['gradebook-sync', 'legacy-exports', 'portal-web'])
      expect(partial.capacityUsed).toBe(3)
    }
    expect(allRequestsPicked(INKWELL_WIDER_JOB, { 'ledger-billing': 'embedded' })).toBe(false)
    expect(allRequestsPicked(INKWELL_WIDER_JOB, BEST_SRE_PICKS)).toBe(true)
    expect(widerJobCapacityUsed(INKWELL_WIDER_JOB, BEST_SRE_PICKS)).toBe(6)
  })

  it('plays out the over-committed SRE team burning out in Q1 and Q2 when taking everything on', () => {
    const overCommitted = evaluateSreEngagement(
      INKWELL_WIDER_JOB,
      {
        'ledger-billing': 'embedded',
        'gradebook-sync': 'embedded',
        'legacy-exports': 'embedded',
        'portal-web': 'consulting',
      },
      2601
    )
    const repeat = evaluateSreEngagement(
      INKWELL_WIDER_JOB,
      {
        'ledger-billing': 'embedded',
        'gradebook-sync': 'embedded',
        'legacy-exports': 'embedded',
        'portal-web': 'consulting',
      },
      2601
    )
    expect(overCommitted).toEqual(repeat)
    expect(overCommitted.status).toBe('simulated')
    expect(overCommitted.goalMet).toBe(false)
    if (overCommitted.status !== 'simulated') return

    expect(overCommitted.capacityUsed).toBe(11)
    expect(overCommitted.sreHealth.status).toBe('burned-out')
    expect(overCommitted.sreHealth.overBy).toBe(5)
    expect(overCommitted.sreHealth.sreToilPercent).toBeGreaterThan(70)
    expect(overCommitted.sreHealth.srePagesPerEngineer).toBeGreaterThan(7)
    expect(overCommitted.sreHealth.sreProjectTimePercent).toBeLessThan(30)
    expect(overCommitted.sreHealth.attritionRisk).toBe('high')
    expect(overCommitted.sreHealth.q2.detail).toContain('request transfers')
    expect(overCommitted.summary).toContain('burned the team out')
    expect(overCommitted.results[0].q2.detail).toContain('over-committed by 5 units')
  })

  it('strains SRE health when keeping an unowned legacy pager even within 6 capacity units', () => {
    const keptLegacy = evaluateSreEngagement(
      INKWELL_WIDER_JOB,
      {
        'ledger-billing': 'platform',
        'gradebook-sync': 'consulting',
        'legacy-exports': 'embedded',
        'portal-web': 'self-managed',
      },
      2601
    )
    expect(keptLegacy.status).toBe('simulated')
    expect(keptLegacy.goalMet).toBe(false)
    if (keptLegacy.status !== 'simulated') return

    expect(keptLegacy.capacityUsed).toBe(6)
    expect(keptLegacy.sreHealth.status).toBe('strained')
    expect(keptLegacy.sreHealth.sreToilPercent).toBeGreaterThan(50)
    expect(keptLegacy.sreHealth.attritionRisk).toBe('elevated')
    const legacy = keptLegacy.results.find((item) => item.teamId === 'legacy-exports')
    expect(legacy?.fit).toBe('tempting-misfit')
  })

  it('pins the sustainable best-fit plan with pager hand-back deterministically for seed 2601', () => {
    const first = evaluateSreEngagement(INKWELL_WIDER_JOB, BEST_SRE_PICKS, 2601)
    const second = evaluateSreEngagement(INKWELL_WIDER_JOB, BEST_SRE_PICKS, 2601)
    expect(first).toEqual(second)
    expect(first.status).toBe('simulated')
    expect(first.goalMet).toBe(true)
    if (first.status !== 'simulated') return

    expect(first.capacityUsed).toBe(6)
    expect(first.bestFitCount).toBe(4)
    expect(first.sreHealth.status).toBe('healthy')
    expect(first.sreHealth.sreToilPercent).toBeLessThan(50)
    expect(first.sreHealth.srePagesPerEngineer).toBeLessThanOrEqual(2.5)
    expect(first.sreHealth.attritionRisk).toBe('low')
    expect(first.results.map((r) => [r.teamId, r.model, r.fit])).toEqual([
      ['ledger-billing', 'embedded', 'best'],
      ['gradebook-sync', 'consulting', 'best'],
      ['legacy-exports', 'hand-back', 'best'],
      ['portal-web', 'platform', 'best'],
    ])
  })

  it('flags declining legacy-exports without an active hand-back as a misfit', () => {
    const passiveDecline = evaluateSreEngagement(
      INKWELL_WIDER_JOB,
      {
        ...BEST_SRE_PICKS,
        'legacy-exports': 'self-managed',
      },
      2601
    )
    expect(passiveDecline.status).toBe('simulated')
    expect(passiveDecline.goalMet).toBe(false)
    if (passiveDecline.status !== 'simulated') return

    expect(passiveDecline.sreHealth.status).toBe('strained')
    const legacy = passiveDecline.results.find((r) => r.teamId === 'legacy-exports')
    expect(legacy?.fit).toBe('misfit')
    expect(legacy?.explanation).toContain('actively hand the pager back')
  })
})

describe('Part 2: production readiness review decisions (seed 2601)', () => {
  it('fails too-loose when approving unconditional launch (blocking on nothing)', () => {
    const emptyRatings = Object.fromEntries(
      INKWELL_WIDER_JOB.dossier.items.map((item) => [item.id, 'ok' as const])
    )
    const result = evaluateReadinessReview(INKWELL_WIDER_JOB, emptyRatings, 'launch', 2601)
    const repeat = evaluateReadinessReview(INKWELL_WIDER_JOB, emptyRatings, 'launch', 2601)
    expect(result).toEqual(repeat)
    expect(result.verdict).toBe('too-loose')
    expect(result.goalMet).toBe(false)
    expect(result.metrics.incidentsInFirst30Days).toBe(5)
    expect(result.metrics.blockersCaught).toBe(0)
    expect(result.metrics.launchDelayDays).toBe(0)
    expect(result.metrics.first30DaysSloPercent).toBeLessThan(97)
    expect(result.timeline.filter((event) => event.severity === 'incident')).toHaveLength(5)
    expect(result.timeline.some((event) => event.detail.includes('day 19'))).toBe(true)
  })

  it('fails too-loose when picking not-yet or launch-with-conditions while missing a real blocker', () => {
    const missedCert: Readonly<Record<string, FindingRating>> = {
      ...ACCURATE_RATINGS,
      'sec-expiring-cert': 'follow-up',
    }
    const result = evaluateReadinessReview(INKWELL_WIDER_JOB, missedCert, 'not-yet', 2601)
    expect(result.verdict).toBe('too-loose')
    expect(result.goalMet).toBe(false)
    expect(result.metrics.blockersCaught).toBe(4)
    expect(result.metrics.incidentsInFirst30Days).toBe(1)
    expect(result.timeline.some((event) => event.detail.includes('TLS handshake errors'))).toBe(
      true
    )
    const certFb = result.itemFeedback.find((item) => item.itemId === 'sec-expiring-cert')
    expect(certFb?.status).toBe('blocker-missed')
  })

  it('fails too-strict when blocking on everything', () => {
    const blockEverything = Object.fromEntries(
      INKWELL_WIDER_JOB.dossier.items.map((item) => [item.id, 'blocker' as const])
    )
    const result = evaluateReadinessReview(INKWELL_WIDER_JOB, blockEverything, 'not-yet', 2601)
    expect(result.verdict).toBe('too-strict')
    expect(result.goalMet).toBe(false)
    expect(result.metrics.blockersCaught).toBe(5)
    expect(result.metrics.unnecessaryBlockers).toBe(5)
    expect(result.metrics.launchDelayDays).toBeGreaterThan(50)
    expect(result.summary).toContain('route around future SRE reviews')
    expect(result.itemFeedback.filter((item) => item.status === 'overblocked')).toHaveLength(5)
  })

  it('fails too-strict when marking a single non-blocking follow-up as launch-blocking', () => {
    const overblockedPanel: Readonly<Record<string, FindingRating>> = {
      ...ACCURATE_RATINGS,
      'obs-support-panel': 'blocker',
    }
    const result = evaluateReadinessReview(INKWELL_WIDER_JOB, overblockedPanel, 'not-yet', 2601)
    expect(result.verdict).toBe('too-strict')
    expect(result.goalMet).toBe(false)
    expect(result.metrics.unnecessaryBlockers).toBe(1)
    const panelFb = result.itemFeedback.find((item) => item.itemId === 'obs-support-panel')
    expect(panelFb?.status).toBe('overblocked')
  })

  it('accepts both negotiated "not-yet" and gated "launch-with-conditions" as defensible', () => {
    const notYet = evaluateReadinessReview(INKWELL_WIDER_JOB, ACCURATE_RATINGS, 'not-yet', 2601)
    const withConditions = evaluateReadinessReview(
      INKWELL_WIDER_JOB,
      ACCURATE_RATINGS,
      'launch-with-conditions',
      2601
    )

    expect(notYet.verdict).toBe('defensible')
    expect(notYet.goalMet).toBe(true)
    expect(notYet.metrics.incidentsInFirst30Days).toBe(0)
    expect(notYet.metrics.blockersCaught).toBe(5)
    expect(notYet.metrics.unnecessaryBlockers).toBe(0)
    expect(notYet.metrics.followUpsNoted).toBe(2)
    expect(notYet.metrics.launchDelayDays).toBe(12)
    expect(notYet.metrics.first30DaysSloPercent).toBeGreaterThanOrEqual(99.96)
    expect(notYet.tradeoffNote).toContain('Launch with conditions')

    expect(withConditions.verdict).toBe('defensible')
    expect(withConditions.goalMet).toBe(true)
    expect(withConditions.metrics.incidentsInFirst30Days).toBe(0)
    expect(withConditions.metrics.blockersCaught).toBe(5)
    expect(withConditions.metrics.unnecessaryBlockers).toBe(0)
    expect(withConditions.metrics.launchDelayDays).toBe(7)
    expect(withConditions.metrics.first30DaysSloPercent).toBeGreaterThanOrEqual(99.95)
    expect(withConditions.tradeoffNote).toContain('Not yet')
  })

  it('provides coaching feedback for missed follow-ups and healthy items marked follow-up', () => {
    const tweaked: Readonly<Record<string, FindingRating>> = {
      ...ACCURATE_RATINGS,
      'obs-support-panel': 'ok',
      'slo-targets': 'follow-up',
    }
    const result = evaluateReadinessReview(INKWELL_WIDER_JOB, tweaked, 'not-yet', 2601)
    expect(result.verdict).toBe('defensible')
    expect(result.itemFeedback.find((item) => item.itemId === 'obs-support-panel')?.status).toBe(
      'followup-missed'
    )
    expect(result.itemFeedback.find((item) => item.itemId === 'slo-targets')?.status).toBe(
      'healthy-flagged-followup'
    )
  })
})

describe('wider-job reducer lifecycle, dirty tracking, reset, and reseed', () => {
  it('runs both parts through to goalMet, handles no-ops and resets cleanly', () => {
    const initial = startWiderJob(INKWELL_WIDER_JOB, 2601)
    expect(initial.goalMet).toBe(false)
    expect(Object.values(initial.findingRatings).every((rating) => rating === 'ok')).toBe(true)

    // Unknown IDs and runReview without decision are no-ops.
    expect(
      reduceWiderJob(INKWELL_WIDER_JOB, initial, {
        type: 'pickModel',
        teamId: 'nope',
        model: 'embedded',
      })
    ).toBe(initial)
    expect(
      reduceWiderJob(INKWELL_WIDER_JOB, initial, {
        type: 'rateFinding',
        itemId: 'nope',
        rating: 'blocker',
      })
    ).toBe(initial)
    expect(reduceWiderJob(INKWELL_WIDER_JOB, initial, { type: 'runReview' })).toBe(initial)

    // Complete Part 1.
    let state = initial
    for (const [teamId, model] of Object.entries(BEST_SRE_PICKS)) {
      state = reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'pickModel', teamId, model })
    }
    expect(
      reduceWiderJob(INKWELL_WIDER_JOB, state, {
        type: 'pickModel',
        teamId: 'ledger-billing',
        model: 'embedded',
      })
    ).toBe(state)

    state = reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'runEngagement' })
    expect(state.partOneMet).toBe(true)
    expect(state.partTwoMet).toBe(false)
    expect(state.goalMet).toBe(false)
    expect(state.engagementDirty).toBe(false)

    // Changing a pick sets engagementDirty.
    const dirtyEng = reduceWiderJob(INKWELL_WIDER_JOB, state, {
      type: 'pickModel',
      teamId: 'portal-web',
      model: 'consulting',
    })
    expect(dirtyEng.engagementDirty).toBe(true)

    // Part 2: rate findings, test unconditional launch first, then switch to not-yet.
    for (const [itemId, rating] of Object.entries(ACCURATE_RATINGS)) {
      state = reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'rateFinding', itemId, rating })
    }
    expect(
      reduceWiderJob(INKWELL_WIDER_JOB, state, {
        type: 'rateFinding',
        itemId: 'sec-expiring-cert',
        rating: 'blocker',
      })
    ).toBe(state)

    state = reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'pickDecision', decision: 'launch' })
    expect(
      reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'pickDecision', decision: 'launch' })
    ).toBe(state)

    state = reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'runReview' })
    expect(state.partTwoMet).toBe(false)
    expect(state.reviewEvaluation?.verdict).toBe('too-loose')

    state = reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'pickDecision', decision: 'not-yet' })
    expect(state.reviewDirty).toBe(true)
    state = reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'runReview' })
    expect(state.partTwoMet).toBe(true)
    expect(state.goalMet).toBe(true)
    expect(state.reviewDirty).toBe(false)

    // Reset and reseed.
    expect(reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'reset' })).toEqual(initial)
    const reseeded = reduceWiderJob(INKWELL_WIDER_JOB, state, { type: 'reseed', seed: 2699 })
    expect(reseeded.seed).toBe(2699)
    expect(reseeded.goalMet).toBe(false)

    // Helpers & catalogs.
    expect(findWiderJobRequest(INKWELL_WIDER_JOB, 'legacy-exports')?.bestModel).toBe('hand-back')
    expect(findReadinessItem(INKWELL_WIDER_JOB, 'sec-expiring-cert')?.expected).toBe('blocker')
    expect(SRE_ENGAGEMENT_MODEL_CATALOG['hand-back'].capacityCost).toBe(0)
    expect(LAUNCH_DECISION_CATALOG['not-yet'].label).toBe('Not yet')
  })
})
