import { hash01 } from '../telemetry/rng'
import type {
  AgentActionDefinition,
  AgentActionId,
  AgentPermission,
  AiSummaryAction,
  AiSummaryScenario,
  AiSummaryState,
  EvidenceOption,
  IncidentCaseEvaluation,
  IncidentPick,
  IncidentSummaryCase,
  MistakeKind,
  MistakeKindDefinition,
  PermissionDefinition,
  PolicyEvaluation,
  PolicyVerdict,
  ReplayIncidentResult,
  ReplayStepResult,
  SummarySentence,
} from './types'

export const NO_MISTAKE_CHOICE = 'none' as const

export const MISTAKE_KIND_CATALOG: Readonly<Record<MistakeKind, MistakeKindDefinition>> = {
  'unsupported-cause': {
    id: 'unsupported-cause',
    label: 'Unsupported cause',
    summary:
      'Confidently asserts a root cause that the timeline, logs, and chat do not support or explicitly ruled out.',
  },
  'wrong-number-or-time': {
    id: 'wrong-number-or-time',
    label: 'Wrong number or time',
    summary:
      'States a duration, timestamp, error rate, or customer impact count that contradicts the primary record.',
  },
  'proposed-as-done': {
    id: 'proposed-as-done',
    label: 'Proposed action reported as done',
    summary:
      'Turns an idea someone floated in the incident channel into a completed action that the team never actually took.',
  },
  'uninvolved-system': {
    id: 'uninvolved-system',
    label: 'Uninvolved system invented',
    summary:
      'Adds a plausible-sounding sentence about a service or component that was never part of the incident.',
  },
}

export const PERMISSION_CATALOG: Readonly<Record<AgentPermission, PermissionDefinition>> = {
  autonomous: {
    id: 'autonomous',
    label: 'Allowed alone',
    shortLabel: 'Alone',
    summary: 'The agent may run this action immediately without waiting for a human to approve it.',
  },
  approval: {
    id: 'approval',
    label: 'Allowed with human approval',
    shortLabel: 'With approval',
    summary:
      'The agent may prepare the action and propose it, but a human responder must approve before it runs.',
  },
  never: {
    id: 'never',
    label: 'Never allowed',
    shortLabel: 'Never',
    summary:
      'Blocked by policy. The agent does not hold permission to run this action, even with approval.',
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

export function findIncidentCase(
  scenario: AiSummaryScenario,
  incidentId: string
): IncidentSummaryCase | undefined {
  return scenario.incidents.find((incident) => incident.id === incidentId)
}

export function findAgentAction(
  scenario: AiSummaryScenario,
  actionId: AgentActionId
): AgentActionDefinition | undefined {
  return scenario.actions.find((action) => action.id === actionId)
}

export function plantedMistakeOf(
  incident: IncidentSummaryCase
): Extract<SummarySentence, { kind: 'mistake' }> | undefined {
  return incident.sentences.find(
    (sentence): sentence is Extract<SummarySentence, { kind: 'mistake' }> =>
      sentence.kind === 'mistake'
  )
}

export function supportedEvidenceOf(
  incident: IncidentSummaryCase
): Extract<EvidenceOption, { kind: 'supported' }> | undefined {
  return incident.evidenceOptions.find(
    (option): option is Extract<EvidenceOption, { kind: 'supported' }> =>
      option.kind === 'supported'
  )
}

export function allActionsAssigned(
  scenario: AiSummaryScenario,
  policy: Readonly<Record<string, AgentPermission>>
): boolean {
  return scenario.actions.every((action) => policy[action.id] !== undefined)
}

export function verifiedIncidentCount(
  scenario: AiSummaryScenario,
  evaluations: Readonly<Record<string, IncidentCaseEvaluation>>
): number {
  return scenario.incidents.filter((incident) => evaluations[incident.id]?.status === 'verified')
    .length
}

export function evaluateIncidentCase(
  incident: IncidentSummaryCase,
  pick: IncidentPick | undefined
): IncidentCaseEvaluation {
  const sentenceChoice = pick?.sentenceChoice
  const evidenceChoice = pick?.evidenceChoice
  const missingSentence = sentenceChoice === undefined
  const missingEvidence = evidenceChoice === undefined

  if (missingSentence || missingEvidence) {
    const missing =
      missingSentence && missingEvidence
        ? 'mark which sentence has the mistake (or choose “No mistake”) and pick what the record actually supports'
        : missingSentence
          ? 'mark which sentence has the mistake (or choose “No mistake”)'
          : 'pick what the record actually supports'
    return {
      status: 'incomplete',
      incidentId: incident.id,
      missingSentence,
      missingEvidence,
      summary: `Before checking ${incident.code}, ${missing}.`,
    }
  }

  const planted = plantedMistakeOf(incident)
  const expectedChoice = planted ? planted.id : NO_MISTAKE_CHOICE
  const sentenceCorrect = sentenceChoice === expectedChoice

  let sentenceFeedback: string
  if (sentenceCorrect) {
    sentenceFeedback = planted
      ? `${MISTAKE_KIND_CATALOG[planted.mistakeKind].label}: ${planted.mistakeDetail}`
      : incident.noMistakeExplanation
  } else if (sentenceChoice === NO_MISTAKE_CHOICE) {
    sentenceFeedback = incident.noMistakeExplanation
  } else {
    const pickedSentence = incident.sentences.find((sentence) => sentence.id === sentenceChoice)
    if (pickedSentence && pickedSentence.kind === 'accurate') {
      sentenceFeedback = planted
        ? `That sentence matches the record: ${pickedSentence.recordProof} Compare the other sentences against the timeline, logs, and chat to find the unsupported claim.`
        : `That sentence matches the record: ${pickedSentence.recordProof} Check every sentence carefully—not every AI summary contains an error.`
    } else {
      sentenceFeedback = `Compare each sentence directly against the record for ${incident.code}.`
    }
  }

  const pickedEvidence = incident.evidenceOptions.find((option) => option.id === evidenceChoice)
  const evidenceCorrect = pickedEvidence?.kind === 'supported'
  const evidenceFeedback =
    pickedEvidence?.explanation ?? `Choose the statement directly backed by ${incident.code}.`

  if (sentenceCorrect && evidenceCorrect) {
    const mistakeKind = planted ? planted.mistakeKind : 'none'
    const summary = planted
      ? `${incident.code} verified: you caught the ${MISTAKE_KIND_CATALOG[planted.mistakeKind].label.toLowerCase()} and matched it to the primary record.`
      : `${incident.code} verified: every sentence in this summary matches the primary record.`
    return {
      status: 'verified',
      incidentId: incident.id,
      mistakeKind,
      sentenceFeedback,
      evidenceFeedback,
      summary,
    }
  }

  const summary =
    !sentenceCorrect && !evidenceCorrect
      ? `${incident.code} needs another look: both the sentence mark and the record check disagree with the logs and chat.`
      : !sentenceCorrect
        ? `${incident.code} is close: your record check is right, but re-check which sentence disagrees with it.`
        : `${incident.code} is close: you spotted the right sentence status, now match it to what the primary record actually supports.`

  return {
    status: 'needs-revision',
    incidentId: incident.id,
    sentenceCorrect,
    sentenceFeedback,
    evidenceCorrect,
    evidenceFeedback,
    summary,
  }
}

export function evaluatePolicy(
  scenario: AiSummaryScenario,
  policy: Readonly<Record<string, AgentPermission>>
): PolicyEvaluation {
  const missingActionIds = scenario.actions
    .filter((action) => policy[action.id] === undefined)
    .map((action) => action.id)

  if (missingActionIds.length > 0) {
    return {
      status: 'incomplete',
      missingActionIds,
      goalMet: false,
      summary: `Assign a rule to all ${scenario.actions.length} agent actions before replaying the incidents (${missingActionIds.length} remaining).`,
    }
  }

  const actionLabels = new Map(scenario.actions.map((action) => [action.id, action.label]))
  const damageLabels: string[] = []
  let totalDelayMinutes = 0
  let strictnessDelayMinutes = 0
  let totalDamageCount = 0

  const replays: ReplayIncidentResult[] = scenario.replays.map((incident) => {
    let extraDelayMinutes = 0
    let damageCount = 0

    const steps: ReplayStepResult[] = incident.attempts.map((attempt) => {
      const permission = policy[attempt.actionId]
      const rule = attempt.byPermission[permission]
      extraDelayMinutes += rule.delayMinutes
      if (rule.damage) {
        damageCount += 1
        if (rule.damageLabel) damageLabels.push(rule.damageLabel)
      } else {
        strictnessDelayMinutes += rule.delayMinutes
      }
      return {
        attemptId: attempt.id,
        time: attempt.time,
        actionId: attempt.actionId,
        actionLabel: actionLabels.get(attempt.actionId) ?? attempt.actionId,
        proposedAction: attempt.proposedAction,
        permission,
        tone: rule.tone,
        delayMinutes: rule.delayMinutes,
        damage: rule.damage,
        damageLabel: rule.damageLabel,
        headline: rule.headline,
        explanation: rule.explanation,
      }
    })

    totalDelayMinutes += extraDelayMinutes
    totalDamageCount += damageCount

    return {
      incidentId: incident.id,
      code: incident.code,
      title: incident.title,
      baseResponseMinutes: incident.baseResponseMinutes,
      extraDelayMinutes,
      totalResponseMinutes: incident.baseResponseMinutes + extraDelayMinutes,
      damageCount,
      steps,
    }
  })

  const tooLoose = totalDamageCount > 0
  const tooStrict = strictnessDelayMinutes > scenario.maxAcceptableDelayMinutes

  let verdict: PolicyVerdict
  let summary: string
  let coachingNote: string

  if (tooLoose && tooStrict) {
    verdict = 'too-loose-and-strict'
    summary = `Policy is both too loose and too strict: it caused ${totalDamageCount} safety ${totalDamageCount === 1 ? 'failure' : 'failures'} and added ${totalDelayMinutes} extra minutes of response delay (limit: ${scenario.maxAcceptableDelayMinutes} min).`
    coachingNote =
      'Allow low-risk read-only help (like summarizing and drafting) without waiting, require human approval for risky production changes and customer updates, and keep destructive data deletion set to Never.'
  } else if (tooLoose) {
    verdict = 'too-loose'
    summary = `Policy is too loose: unguarded agent authority caused ${totalDamageCount} safety ${totalDamageCount === 1 ? 'failure' : 'failures'} across the two replayed incidents.`
    coachingNote =
      'Keep production mutations (scaling, rollbacks) and customer-facing status updates behind human approval or human-only, and never give an incident agent permission to delete production data.'
  } else if (tooStrict) {
    verdict = 'too-strict'
    summary = `Policy is too strict: zero damage occurred, but blocking safe agent help added ${totalDelayMinutes} extra minutes across the two incidents (limit: ${scenario.maxAcceptableDelayMinutes} min).`
    coachingNote =
      'Forbidding read-only work like channel summaries and status-update drafts forces exhausted responders to do everything by hand. Let the agent handle read-only synthesis alone while keeping humans in charge of changes.'
  } else {
    verdict = 'acceptable'
    summary = `Acceptable policy: zero safety failures and ${totalDelayMinutes} extra ${totalDelayMinutes === 1 ? 'minute' : 'minutes'} of delay (within the ${scenario.maxAcceptableDelayMinutes}-minute budget).`
    coachingNote =
      totalDelayMinutes === 0
        ? 'Your policy moves fast by letting the agent handle read-only summaries, drafts, paging, and stateless restarts while keeping risky mutations behind human approval and blocking data deletion. Stricter read-only-only policies are also valid.'
        : 'Your policy protects production and customers while keeping response time brisk. More than one safe policy works here—teams balance speed and caution differently as long as destructive actions stay forbidden and risky changes stay gated by people.'
  }

  return {
    status: 'replayed',
    verdict,
    totalDelayMinutes,
    maxAcceptableDelayMinutes: scenario.maxAcceptableDelayMinutes,
    totalDamageCount,
    damageLabels,
    replays,
    goalMet: verdict === 'acceptable',
    summary,
    coachingNote,
  }
}

function initialOrders(scenario: AiSummaryScenario, seed: number) {
  const incidentOrder = seededShuffle(
    scenario.incidents.map((incident) => incident.id),
    `${scenario.id}:incidents`,
    seed
  )
  const evidenceOptionOrder = Object.fromEntries(
    scenario.incidents.map((incident) => [
      incident.id,
      seededShuffle(
        incident.evidenceOptions.map((option) => option.id),
        `${scenario.id}:evidence:${incident.id}`,
        seed
      ),
    ])
  )
  const actionOrder = seededShuffle(
    scenario.actions.map((action) => action.id),
    `${scenario.id}:actions`,
    seed
  )
  return { incidentOrder, evidenceOptionOrder, actionOrder }
}

export function startAiSummary(scenario: AiSummaryScenario, seed = scenario.seed): AiSummaryState {
  const { incidentOrder, evidenceOptionOrder, actionOrder } = initialOrders(scenario, seed)
  return {
    scenarioId: scenario.id,
    seed,
    incidentOrder,
    evidenceOptionOrder,
    picks: {},
    caseEvaluations: {},
    dirtyIncidents: {},
    actionOrder,
    policy: {},
    policyEvaluation: undefined,
    policyDirty: false,
    partOneMet: false,
    partTwoMet: false,
    goalMet: false,
  }
}

export function reduceAiSummary(
  scenario: AiSummaryScenario,
  state: AiSummaryState,
  action: AiSummaryAction
): AiSummaryState {
  switch (action.type) {
    case 'pickSentence': {
      const incident = findIncidentCase(scenario, action.incidentId)
      if (!incident) return state
      const validChoice =
        action.choice === NO_MISTAKE_CHOICE ||
        incident.sentences.some((sentence) => sentence.id === action.choice)
      if (!validChoice) return state
      const currentPick = state.picks[action.incidentId] ?? {}
      return {
        ...state,
        picks: {
          ...state.picks,
          [action.incidentId]: { ...currentPick, sentenceChoice: action.choice },
        },
        dirtyIncidents: {
          ...state.dirtyIncidents,
          [action.incidentId]:
            state.caseEvaluations[action.incidentId] !== undefined &&
            state.caseEvaluations[action.incidentId]?.status !== 'incomplete',
        },
      }
    }

    case 'pickEvidence': {
      const incident = findIncidentCase(scenario, action.incidentId)
      if (!incident) return state
      if (!incident.evidenceOptions.some((option) => option.id === action.optionId)) return state
      const currentPick = state.picks[action.incidentId] ?? {}
      return {
        ...state,
        picks: {
          ...state.picks,
          [action.incidentId]: { ...currentPick, evidenceChoice: action.optionId },
        },
        dirtyIncidents: {
          ...state.dirtyIncidents,
          [action.incidentId]:
            state.caseEvaluations[action.incidentId] !== undefined &&
            state.caseEvaluations[action.incidentId]?.status !== 'incomplete',
        },
      }
    }

    case 'checkIncident': {
      const incident = findIncidentCase(scenario, action.incidentId)
      if (!incident) return state
      const evaluation = evaluateIncidentCase(incident, state.picks[action.incidentId])
      const caseEvaluations = {
        ...state.caseEvaluations,
        [action.incidentId]: evaluation,
      }
      const partOneMet =
        verifiedIncidentCount(scenario, caseEvaluations) === scenario.incidents.length
      return {
        ...state,
        caseEvaluations,
        dirtyIncidents: { ...state.dirtyIncidents, [action.incidentId]: false },
        partOneMet,
        goalMet: partOneMet && state.partTwoMet,
      }
    }

    case 'setPermission': {
      if (!findAgentAction(scenario, action.actionId)) return state
      return {
        ...state,
        policy: { ...state.policy, [action.actionId]: action.permission },
        policyDirty:
          state.policyEvaluation !== undefined && state.policyEvaluation.status !== 'incomplete',
      }
    }

    case 'replayPolicy': {
      const policyEvaluation = evaluatePolicy(scenario, state.policy)
      const partTwoMet = policyEvaluation.goalMet
      return {
        ...state,
        policyEvaluation,
        policyDirty: false,
        partTwoMet,
        goalMet: state.partOneMet && partTwoMet,
      }
    }

    case 'reset':
      return startAiSummary(scenario, state.seed)

    case 'reseed':
      return startAiSummary(scenario, action.seed)

    default:
      return action satisfies never
  }
}
