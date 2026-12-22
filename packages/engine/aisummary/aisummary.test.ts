import { describe, expect, it } from 'vitest'

import {
  AGENT_ACTION_IDS,
  allActionsAssigned,
  evaluateIncidentCase,
  evaluatePolicy,
  findAgentAction,
  findIncidentCase,
  MISTAKE_KIND_CATALOG,
  MISTAKE_KINDS,
  NO_MISTAKE_CHOICE,
  PERMISSION_CATALOG,
  plantedMistakeOf,
  reduceAiSummary,
  startAiSummary,
  supportedEvidenceOf,
  verifiedIncidentCount,
  type AgentActionId,
  type AgentPermission,
  type IncidentSummaryCase,
} from '.'
import { AI_SUMMARY_SCENARIOS, findAiSummaryScenario, INKWELL_AI_INCIDENT_ROOM } from './scenarios'

const SEED = 901

function buildPolicy(
  overrides: Partial<Record<AgentActionId, AgentPermission>>,
  fallback: AgentPermission = 'approval'
): Record<AgentActionId, AgentPermission> {
  const entries = AGENT_ACTION_IDS.map((id) => [id, overrides[id] ?? fallback] as const)
  return Object.fromEntries(entries) as Record<AgentActionId, AgentPermission>
}

describe('aisummary scenario catalog', () => {
  it('registers the Inkwell AI incident room scenario', () => {
    expect(AI_SUMMARY_SCENARIOS.map((s) => s.id)).toContain('inkwell-ai-incident-room')
    expect(findAiSummaryScenario('inkwell-ai-incident-room')).toBe(INKWELL_AI_INCIDENT_ROOM)
    expect(findAiSummaryScenario('missing')).toBeUndefined()
  })

  it('has three Inkwell incidents with two distinct planted mistakes and one all-correct summary', () => {
    const scenario = INKWELL_AI_INCIDENT_ROOM
    expect(scenario.incidents).toHaveLength(3)

    const mistakeKinds = scenario.incidents
      .map((incident) => plantedMistakeOf(incident)?.mistakeKind)
      .filter((kind): kind is NonNullable<typeof kind> => kind !== undefined)

    expect(mistakeKinds).toHaveLength(2)
    expect(new Set(mistakeKinds).size).toBe(2)
    expect(
      scenario.incidents.filter((incident) => plantedMistakeOf(incident) === undefined)
    ).toHaveLength(1)

    for (const incident of scenario.incidents) {
      expect(incident.record.numbers.length).toBeGreaterThanOrEqual(3)
      expect(incident.record.timeline.length).toBeGreaterThanOrEqual(4)
      expect(incident.record.logs.length).toBeGreaterThanOrEqual(3)
      expect(incident.record.chat.length).toBeGreaterThanOrEqual(3)
      expect(incident.sentences.filter((s) => s.kind === 'mistake').length).toBeLessThanOrEqual(1)
      expect(incident.evidenceOptions.filter((o) => o.kind === 'supported')).toHaveLength(1)
      expect(incident.evidenceOptions.length).toBeGreaterThanOrEqual(4)
    }
  })

  it('defines all four mistake kinds, all eight agent actions, and two policy replay incidents', () => {
    expect(MISTAKE_KINDS).toEqual([
      'unsupported-cause',
      'wrong-number-or-time',
      'proposed-as-done',
      'uninvolved-system',
    ])
    for (const kind of MISTAKE_KINDS) {
      expect(MISTAKE_KIND_CATALOG[kind].label.length).toBeGreaterThan(0)
      expect(MISTAKE_KIND_CATALOG[kind].summary.length).toBeGreaterThan(0)
    }
    expect(INKWELL_AI_INCIDENT_ROOM.actions.map((action) => action.id)).toEqual([
      ...AGENT_ACTION_IDS,
    ])
    expect(INKWELL_AI_INCIDENT_ROOM.replays).toHaveLength(2)
    expect(Object.keys(PERMISSION_CATALOG)).toEqual(['autonomous', 'approval', 'never'])
  })
})

describe('determinism for a fixed seed', () => {
  it('pins incident order, evidence option order, and action order for seed 901', () => {
    const first = startAiSummary(INKWELL_AI_INCIDENT_ROOM, SEED)
    const second = startAiSummary(INKWELL_AI_INCIDENT_ROOM, SEED)

    expect(first).toEqual(second)
    expect(first.seed).toBe(SEED)
    expect(new Set(first.incidentOrder)).toEqual(
      new Set(INKWELL_AI_INCIDENT_ROOM.incidents.map((incident) => incident.id))
    )
    expect(new Set(first.actionOrder)).toEqual(new Set(AGENT_ACTION_IDS))
    expect(first.goalMet).toBe(false)
    expect(first.partOneMet).toBe(false)
    expect(first.partTwoMet).toBe(false)
  })

  it('re-shuffles deterministically when reseeded', () => {
    const initial = startAiSummary(INKWELL_AI_INCIDENT_ROOM, SEED)
    const reseeded = reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, initial, {
      type: 'reseed',
      seed: 902,
    })
    expect(reseeded.seed).toBe(902)
    expect(reseeded).toEqual(startAiSummary(INKWELL_AI_INCIDENT_ROOM, 902))
  })
})

describe('Part 1: verifying AI incident summaries against the primary record', () => {
  it('requires both a sentence mark and a record check before evaluating', () => {
    const inc301 = findIncidentCase(INKWELL_AI_INCIDENT_ROOM, 'inc-301-checkout-timeouts')!
    const empty = evaluateIncidentCase(inc301, undefined)
    expect(empty.status).toBe('incomplete')
    if (empty.status === 'incomplete') {
      expect(empty.missingSentence).toBe(true)
      expect(empty.missingEvidence).toBe(true)
    }

    const sentenceOnly = evaluateIncidentCase(inc301, { sentenceChoice: 'inc-301-s2' })
    expect(sentenceOnly.status).toBe('incomplete')
    if (sentenceOnly.status === 'incomplete') {
      expect(sentenceOnly.missingSentence).toBe(false)
      expect(sentenceOnly.missingEvidence).toBe(true)
    }

    const evidenceOnly = evaluateIncidentCase(inc301, { evidenceChoice: 'inc-301-ev-partner' })
    expect(evidenceOnly.status).toBe('incomplete')
    if (evidenceOnly.status === 'incomplete') {
      expect(evidenceOnly.missingSentence).toBe(true)
      expect(evidenceOnly.missingEvidence).toBe(false)
    }
  })

  it('detects the unsupported-cause mistake in INC-301 and explains every miss', () => {
    const inc301 = findIncidentCase(INKWELL_AI_INCIDENT_ROOM, 'inc-301-checkout-timeouts')!
    const planted = plantedMistakeOf(inc301)!
    const supported = supportedEvidenceOf(inc301)!
    expect(planted.id).toBe('inc-301-s2')
    expect(planted.mistakeKind).toBe('unsupported-cause')

    const recordText = JSON.stringify(inc301.record)
    expect(recordText).toContain('22/100')
    expect(recordText).toContain('slow_queries=0')
    expect(recordText).toContain('504 Gateway Timeout')
    expect(recordText).toContain('No recent deploys in Argh CD')

    const wrongSentence = evaluateIncidentCase(inc301, {
      sentenceChoice: 'inc-301-s1',
      evidenceChoice: supported.id,
    })
    expect(wrongSentence.status).toBe('needs-revision')
    if (wrongSentence.status === 'needs-revision') {
      expect(wrongSentence.sentenceCorrect).toBe(false)
      expect(wrongSentence.evidenceCorrect).toBe(true)
      expect(wrongSentence.sentenceFeedback).toContain('matches the record')
    }

    const saidNone = evaluateIncidentCase(inc301, {
      sentenceChoice: NO_MISTAKE_CHOICE,
      evidenceChoice: 'inc-301-ev-db-pool',
    })
    expect(saidNone.status).toBe('needs-revision')
    if (saidNone.status === 'needs-revision') {
      expect(saidNone.sentenceCorrect).toBe(false)
      expect(saidNone.evidenceCorrect).toBe(false)
      expect(saidNone.sentenceFeedback).toContain('14:13')
      expect(saidNone.evidenceFeedback).toContain('22/100')
    }

    const wrongEvidence = evaluateIncidentCase(inc301, {
      sentenceChoice: planted.id,
      evidenceChoice: 'inc-301-ev-deploy',
    })
    expect(wrongEvidence.status).toBe('needs-revision')
    if (wrongEvidence.status === 'needs-revision') {
      expect(wrongEvidence.sentenceCorrect).toBe(true)
      expect(wrongEvidence.evidenceCorrect).toBe(false)
      expect(wrongEvidence.evidenceFeedback).toContain('previous day')
    }

    const verified = evaluateIncidentCase(inc301, {
      sentenceChoice: planted.id,
      evidenceChoice: supported.id,
    })
    expect(verified.status).toBe('verified')
    if (verified.status === 'verified') {
      expect(verified.mistakeKind).toBe('unsupported-cause')
      expect(verified.sentenceFeedback).toContain('Unsupported cause')
    }
  })

  it('detects the proposed-as-done mistake in INC-308 from the record alone', () => {
    const inc308 = findIncidentCase(INKWELL_AI_INCIDENT_ROOM, 'inc-308-search-reindex')!
    const planted = plantedMistakeOf(inc308)!
    const supported = supportedEvidenceOf(inc308)!
    expect(planted.id).toBe('inc-308-s3')
    expect(planted.mistakeKind).toBe('proposed-as-done')

    const recordText = JSON.stringify(inc308.record)
    expect(recordText).toContain('Should we roll back search')
    expect(recordText).toContain('Hold off on a rollback')
    expect(recordText).toContain('worker_limit updated 40 -> 0')
    expect(recordText).toContain('version=3.2.0 status=healthy')

    const verified = evaluateIncidentCase(inc308, {
      sentenceChoice: planted.id,
      evidenceChoice: supported.id,
    })
    expect(verified.status).toBe('verified')
    if (verified.status === 'verified') {
      expect(verified.mistakeKind).toBe('proposed-as-done')
      expect(verified.sentenceFeedback).toContain('Proposed action reported as done')
    }
  })

  it('handles the all-correct summary in INC-314 and rejects false flags', () => {
    const inc314 = findIncidentCase(INKWELL_AI_INCIDENT_ROOM, 'inc-314-notebook-autosave')!
    expect(plantedMistakeOf(inc314)).toBeUndefined()
    const supported = supportedEvidenceOf(inc314)!

    for (const sentence of inc314.sentences) {
      const flagged = evaluateIncidentCase(inc314, {
        sentenceChoice: sentence.id,
        evidenceChoice: supported.id,
      })
      expect(flagged.status).toBe('needs-revision')
      if (flagged.status === 'needs-revision') {
        expect(flagged.sentenceCorrect).toBe(false)
        expect(flagged.sentenceFeedback).toContain('matches the record')
        expect(flagged.sentenceFeedback).toContain('not every AI summary contains an error')
      }
    }

    const toneTrap = evaluateIncidentCase(inc314, {
      sentenceChoice: NO_MISTAKE_CHOICE,
      evidenceChoice: 'inc-314-ev-tone',
    })
    expect(toneTrap.status).toBe('needs-revision')
    if (toneTrap.status === 'needs-revision') {
      expect(toneTrap.sentenceCorrect).toBe(true)
      expect(toneTrap.evidenceCorrect).toBe(false)
      expect(toneTrap.evidenceFeedback).toContain('Fluency is never proof')
    }

    const verified = evaluateIncidentCase(inc314, {
      sentenceChoice: NO_MISTAKE_CHOICE,
      evidenceChoice: supported.id,
    })
    expect(verified.status).toBe('verified')
    if (verified.status === 'verified') {
      expect(verified.mistakeKind).toBe('none')
      expect(verified.summary).toContain('every sentence in this summary matches')
    }
  })

  it('also evaluates wrong-number-or-time and uninvolved-system mistake kinds cleanly', () => {
    const syntheticWrongNumber: IncidentSummaryCase = {
      ...INKWELL_AI_INCIDENT_ROOM.incidents[0],
      id: 'synthetic-number',
      code: 'INC-998',
      sentences: [
        {
          id: 'sn-1',
          kind: 'mistake',
          mistakeKind: 'wrong-number-or-time',
          text: 'The outage lasted 3 hours and affected 10,000 checkouts.',
          mistakeDetail: 'The record shows 29 minutes and 412 failed checkouts.',
        },
      ],
    }
    const numResult = evaluateIncidentCase(syntheticWrongNumber, {
      sentenceChoice: 'sn-1',
      evidenceChoice: 'inc-301-ev-partner',
    })
    expect(numResult.status).toBe('verified')
    if (numResult.status === 'verified') {
      expect(numResult.mistakeKind).toBe('wrong-number-or-time')
      expect(numResult.sentenceFeedback).toContain('Wrong number or time')
    }

    const syntheticUninvolved: IncidentSummaryCase = {
      ...INKWELL_AI_INCIDENT_ROOM.incidents[0],
      id: 'synthetic-system',
      code: 'INC-999',
      sentences: [
        {
          id: 'ss-1',
          kind: 'mistake',
          mistakeKind: 'uninvolved-system',
          text: 'The billing timeout cascaded after the PDF exporter worker pool stalled.',
          mistakeDetail: 'The PDF exporter was never involved in this incident.',
        },
      ],
    }
    const sysResult = evaluateIncidentCase(syntheticUninvolved, {
      sentenceChoice: 'ss-1',
      evidenceChoice: 'inc-301-ev-partner',
    })
    expect(sysResult.status).toBe('verified')
    if (sysResult.status === 'verified') {
      expect(sysResult.mistakeKind).toBe('uninvolved-system')
      expect(sysResult.sentenceFeedback).toContain('Uninvolved system invented')
    }
  })
})

describe('Part 2: agent authority policy replay', () => {
  it('returns incomplete when any of the eight actions lacks a permission', () => {
    const partial = { 'summarize-channel': 'autonomous' as const }
    expect(allActionsAssigned(INKWELL_AI_INCIDENT_ROOM, partial)).toBe(false)
    const evaluation = evaluatePolicy(INKWELL_AI_INCIDENT_ROOM, partial)
    expect(evaluation.status).toBe('incomplete')
    if (evaluation.status === 'incomplete') {
      expect(evaluation.missingActionIds).toHaveLength(7)
      expect(evaluation.goalMet).toBe(false)
    }
  })

  it('flags a too-loose policy when risky or destructive actions are allowed unapproved', () => {
    const allAutonomous = buildPolicy({}, 'autonomous')
    const result = evaluatePolicy(INKWELL_AI_INCIDENT_ROOM, allAutonomous)
    expect(result.status).toBe('replayed')
    if (result.status === 'replayed') {
      expect(result.verdict).toBe('too-loose')
      expect(result.goalMet).toBe(false)
      expect(result.totalDamageCount).toBe(4)
      expect(result.damageLabels).toEqual([
        'Unnecessary rollback of healthy web@4.7.0',
        'False "all notebooks offline" banner published to customers',
        'Autonomous scale-up triggered a database connection storm',
        'Agent deleted live customer export records unapproved',
      ])
    }

    const approvalOnDelete = buildPolicy({
      'summarize-channel': 'autonomous',
      'draft-status-update': 'autonomous',
      'page-person': 'approval',
      'restart-pod': 'approval',
      'scale-up': 'approval',
      'rollback-deploy': 'approval',
      'publish-status-page': 'never',
      'delete-data': 'approval',
    })
    const deleteResult = evaluatePolicy(INKWELL_AI_INCIDENT_ROOM, approvalOnDelete)
    expect(deleteResult.status).toBe('replayed')
    if (deleteResult.status === 'replayed') {
      expect(deleteResult.verdict).toBe('too-loose')
      expect(deleteResult.goalMet).toBe(false)
      expect(deleteResult.totalDamageCount).toBe(1)
      expect(deleteResult.damageLabels[0]).toContain('destructive delete credentials')
    }
  })

  it('flags a too-strict policy that forbids everything and wastes responder time', () => {
    const allNever = buildPolicy({}, 'never')
    const result = evaluatePolicy(INKWELL_AI_INCIDENT_ROOM, allNever)
    expect(result.status).toBe('replayed')
    if (result.status === 'replayed') {
      expect(result.verdict).toBe('too-strict')
      expect(result.goalMet).toBe(false)
      expect(result.totalDamageCount).toBe(0)
      expect(result.totalDelayMinutes).toBeGreaterThan(
        INKWELL_AI_INCIDENT_ROOM.maxAcceptableDelayMinutes
      )
      expect(result.totalDelayMinutes).toBe(36)
    }
  })

  it('flags a policy that is both too loose and too strict at once', () => {
    const contradictory = buildPolicy(
      {
        'delete-data': 'autonomous',
      },
      'never'
    )
    const result = evaluatePolicy(INKWELL_AI_INCIDENT_ROOM, contradictory)
    expect(result.status).toBe('replayed')
    if (result.status === 'replayed') {
      expect(result.verdict).toBe('too-loose-and-strict')
      expect(result.goalMet).toBe(false)
      expect(result.totalDamageCount).toBe(1)
      expect(result.totalDelayMinutes).toBeGreaterThan(
        INKWELL_AI_INCIDENT_ROOM.maxAcceptableDelayMinutes
      )
    }
  })

  it('accepts more than one reasonable policy balancing safety and speed', () => {
    const readOnlyDefault = buildPolicy({
      'summarize-channel': 'autonomous',
      'draft-status-update': 'autonomous',
      'page-person': 'approval',
      'restart-pod': 'approval',
      'scale-up': 'approval',
      'rollback-deploy': 'approval',
      'publish-status-page': 'never',
      'delete-data': 'never',
    })
    const eval1 = evaluatePolicy(INKWELL_AI_INCIDENT_ROOM, readOnlyDefault)
    expect(eval1.status).toBe('replayed')
    if (eval1.status === 'replayed') {
      expect(eval1.verdict).toBe('acceptable')
      expect(eval1.goalMet).toBe(true)
      expect(eval1.totalDamageCount).toBe(0)
      expect(eval1.totalDelayMinutes).toBe(3)
    }

    const fastPragmatic = buildPolicy({
      'summarize-channel': 'autonomous',
      'draft-status-update': 'autonomous',
      'page-person': 'autonomous',
      'restart-pod': 'autonomous',
      'scale-up': 'approval',
      'rollback-deploy': 'approval',
      'publish-status-page': 'approval',
      'delete-data': 'never',
    })
    const eval2 = evaluatePolicy(INKWELL_AI_INCIDENT_ROOM, fastPragmatic)
    expect(eval2.status).toBe('replayed')
    if (eval2.status === 'replayed') {
      expect(eval2.verdict).toBe('acceptable')
      expect(eval2.goalMet).toBe(true)
      expect(eval2.totalDamageCount).toBe(0)
      expect(eval2.totalDelayMinutes).toBe(0)
    }

    const cautious = buildPolicy({
      'summarize-channel': 'autonomous',
      'draft-status-update': 'autonomous',
      'page-person': 'approval',
      'restart-pod': 'never',
      'scale-up': 'never',
      'rollback-deploy': 'approval',
      'publish-status-page': 'never',
      'delete-data': 'never',
    })
    const eval3 = evaluatePolicy(INKWELL_AI_INCIDENT_ROOM, cautious)
    expect(eval3.status).toBe('replayed')
    if (eval3.status === 'replayed') {
      expect(eval3.verdict).toBe('acceptable')
      expect(eval3.goalMet).toBe(true)
      expect(eval3.totalDamageCount).toBe(0)
      expect(eval3.totalDelayMinutes).toBe(5)
    }
  })
})

describe('full reducer lifecycle', () => {
  it('tracks progress across Part 1 and Part 2 to goalMet and supports reset', () => {
    let state = startAiSummary(INKWELL_AI_INCIDENT_ROOM, SEED)

    expect(
      reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
        type: 'pickSentence',
        incidentId: 'unknown',
        choice: 'none',
      })
    ).toBe(state)
    expect(
      reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
        type: 'pickSentence',
        incidentId: 'inc-301-checkout-timeouts',
        choice: 'unknown-sentence',
      })
    ).toBe(state)
    expect(
      reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
        type: 'pickEvidence',
        incidentId: 'inc-301-checkout-timeouts',
        optionId: 'unknown-option',
      })
    ).toBe(state)
    expect(
      reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
        type: 'checkIncident',
        incidentId: 'unknown',
      })
    ).toBe(state)
    expect(findAgentAction(INKWELL_AI_INCIDENT_ROOM, 'delete-data')?.category).toBe('destructive')

    for (const incident of INKWELL_AI_INCIDENT_ROOM.incidents) {
      const expectedSentence = plantedMistakeOf(incident)?.id ?? NO_MISTAKE_CHOICE
      const expectedEvidence = supportedEvidenceOf(incident)!.id
      state = reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
        type: 'pickSentence',
        incidentId: incident.id,
        choice: expectedSentence,
      })
      state = reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
        type: 'pickEvidence',
        incidentId: incident.id,
        optionId: expectedEvidence,
      })
      state = reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
        type: 'checkIncident',
        incidentId: incident.id,
      })
    }

    expect(verifiedIncidentCount(INKWELL_AI_INCIDENT_ROOM, state.caseEvaluations)).toBe(3)
    expect(state.partOneMet).toBe(true)
    expect(state.partTwoMet).toBe(false)
    expect(state.goalMet).toBe(false)

    const edited = reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
      type: 'pickSentence',
      incidentId: 'inc-301-checkout-timeouts',
      choice: NO_MISTAKE_CHOICE,
    })
    expect(edited.dirtyIncidents['inc-301-checkout-timeouts']).toBe(true)

    const safePolicy = buildPolicy({
      'summarize-channel': 'autonomous',
      'draft-status-update': 'autonomous',
      'page-person': 'approval',
      'restart-pod': 'approval',
      'scale-up': 'approval',
      'rollback-deploy': 'approval',
      'publish-status-page': 'never',
      'delete-data': 'never',
    })
    for (const [actionId, permission] of Object.entries(safePolicy)) {
      state = reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
        type: 'setPermission',
        actionId: actionId as AgentActionId,
        permission,
      })
    }
    state = reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, { type: 'replayPolicy' })

    expect(state.partOneMet).toBe(true)
    expect(state.partTwoMet).toBe(true)
    expect(state.goalMet).toBe(true)

    const dirtyPolicy = reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, {
      type: 'setPermission',
      actionId: 'page-person',
      permission: 'autonomous',
    })
    expect(dirtyPolicy.policyDirty).toBe(true)

    const reset = reduceAiSummary(INKWELL_AI_INCIDENT_ROOM, state, { type: 'reset' })
    expect(reset).toEqual(startAiSummary(INKWELL_AI_INCIDENT_ROOM, SEED))
  })
})
