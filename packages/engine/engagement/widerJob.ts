import { hash01 } from '../telemetry/rng'
import type {
  FindingRating,
  LaunchDecision,
  LaunchDecisionDefinition,
  LaunchTimelineEvent,
  ReadinessItem,
  ReadinessItemFeedback,
  ReadinessReviewEvaluation,
  ReadinessVerdict,
  SreEngagementEvaluation,
  SreEngagementModelDefinition,
  SreEngagementModelId,
  SreEngagementRequest,
  SreTeamHealthOutcome,
  SreTeamSimulationResult,
  WiderJobAction,
  WiderJobScenario,
  WiderJobState,
} from './widerJobTypes'

export const SRE_ENGAGEMENT_MODEL_CATALOG: Readonly<
  Record<SreEngagementModelId, SreEngagementModelDefinition>
> = {
  embedded: {
    id: 'embedded',
    label: 'Embedded SRE',
    shortLabel: 'Embedded (3 units)',
    capacityCost: 3,
    summary:
      'Dedicated SRE joins the team’s rotation and pairs on engineering out stateful toil and failure modes over multiple quarters.',
    bestFor:
      'Mature, revenue-critical services with defined SLOs, measured toil, and a dev team ready to co-own reliability.',
  },
  consulting: {
    id: 'consulting',
    label: 'Consulting / PRR review',
    shortLabel: 'Consulting (2 units)',
    capacityCost: 2,
    summary:
      'Time-boxed 4–6 week readiness, SLO, or architecture review; SRE hands recommendations back to a capable dev team.',
    bestFor:
      'Teams with clear SLOs, manageable toil, and an active on-call rotation that can execute fixes without a permanent SRE seat.',
  },
  platform: {
    id: 'platform',
    label: 'Shared platform',
    shortLabel: 'Platform (1 unit)',
    capacityCost: 1,
    summary:
      'Onboard the service to Inkwell’s self-service Argh CD pipelines, Grafauxna SLO templates, and managed defaults.',
    bestFor:
      'Standard stateless services losing engineering time to home-grown deploy glue and inconsistent dashboards.',
  },
  'self-managed': {
    id: 'self-managed',
    label: 'Self-managed (decline new SRE)',
    shortLabel: 'Self-managed (0 units)',
    capacityCost: 0,
    summary:
      'Product team builds and runs its own service with no new SRE engagement until maturity and risk justify one.',
    bestFor:
      'Early or low-risk services not currently paged by SRE that move faster without SRE involvement.',
  },
  'hand-back': {
    id: 'hand-back',
    label: 'Hand the pager back',
    shortLabel: 'Hand pager back (0 units)',
    capacityCost: 0,
    summary:
      'Return an SRE-paged service to its developers on a 30-day transition plan with clear SLO and toil re-entry bars.',
    bestFor:
      'Services currently on SRE’s pager that lack SLOs, ignore unmeasured toil, or leave recurring bugs unfixed.',
  },
}

export const LAUNCH_DECISION_CATALOG: Readonly<Record<LaunchDecision, LaunchDecisionDefinition>> = {
  launch: {
    id: 'launch',
    label: 'Launch',
    summary:
      'Approve general production launch on schedule with no pre-launch gates; track any minor items afterwards.',
  },
  'launch-with-conditions': {
    id: 'launch-with-conditions',
    label: 'Launch with conditions',
    summary:
      'Allow a limited staging/pilot soak only; enforce every launch-blocking finding as a mandatory gate before real district traffic cuts over.',
  },
  'not-yet': {
    id: 'not-yet',
    label: 'Not yet',
    summary:
      'Hold general launch until every launch-blocking finding is fixed and verified, then re-review cleanly.',
  },
}

function seededNumber(key: string, seed: number, range: readonly [number, number]): number {
  const [min, max] = range
  if (min === max) return min
  const raw = min + hash01(`${key}:${seed}`) * (max - min)
  return Math.round(raw * 10) / 10
}

export function findWiderJobRequest(
  scenario: WiderJobScenario,
  teamId: string
): SreEngagementRequest | undefined {
  return scenario.requests.find((request) => request.id === teamId)
}

export function findReadinessItem(
  scenario: WiderJobScenario,
  itemId: string
): ReadinessItem | undefined {
  return scenario.dossier.items.find((item) => item.id === itemId)
}

export function widerJobCapacityUsed(
  scenario: WiderJobScenario,
  picks: Readonly<Record<string, SreEngagementModelId>>
): number {
  return scenario.requests.reduce((total, request) => {
    const picked = picks[request.id]
    if (!picked) return total
    return total + SRE_ENGAGEMENT_MODEL_CATALOG[picked].capacityCost
  }, 0)
}

export function allRequestsPicked(
  scenario: WiderJobScenario,
  picks: Readonly<Record<string, SreEngagementModelId>>
): boolean {
  return scenario.requests.every((request) => picks[request.id] !== undefined)
}

function evaluateSreTeamHealth(
  scenario: WiderJobScenario,
  picks: Readonly<Record<string, SreEngagementModelId>>,
  seed: number
): SreTeamHealthOutcome {
  const capacityUsed = widerJobCapacityUsed(scenario, picks)
  const capacityLimit = scenario.sreCapacityUnits
  const overBy = Math.max(0, capacityUsed - capacityLimit)

  const toilFromPicks = scenario.requests.reduce((sum, request) => {
    const model = picks[request.id]!
    return sum + request.outcomes[model].sreToilImpact
  }, 0)

  const pagesFromPicks = scenario.requests.reduce((sum, request) => {
    const model = picks[request.id]!
    return sum + request.outcomes[model].srePagesImpact
  }, 0)

  const keptUnhealthyPager = scenario.requests.some(
    (request) => request.diagnostics.currentlyPagedBySre && picks[request.id] !== 'hand-back'
  )

  const jitterToil = seededNumber(`${scenario.id}:sre-health:toil`, seed, [-1.5, 1.5])
  const jitterPages = seededNumber(`${scenario.id}:sre-health:pages`, seed, [-0.2, 0.2])

  const overloadToilPenalty = overBy * 9
  const overloadPagesPenalty = overBy * 1.1

  const sreToilPercent = Math.min(
    92,
    Math.max(18, Math.round(24 + toilFromPicks + overloadToilPenalty + jitterToil))
  )
  const srePagesPerEngineer = Math.max(
    1.1,
    Math.round((1.2 + pagesFromPicks + overloadPagesPenalty + jitterPages) * 10) / 10
  )
  const sreProjectTimePercent = Math.max(8, 100 - sreToilPercent)

  if (overBy > 0) {
    return {
      status: 'burned-out',
      capacityUsed,
      capacityLimit,
      overBy,
      sreToilPercent,
      sreToilCeilingPercent: scenario.sreToilCeilingPercent,
      srePagesPerEngineer,
      sreProjectTimePercent,
      attritionRisk: overBy >= 2 ? 'high' : 'elevated',
      headline: `SRE team over-committed by ${overBy} ${overBy === 1 ? 'unit' : 'units'} — toil breaches the ${scenario.sreToilCeilingPercent}% ceiling and burnout hits Q2`,
      q1: {
        quarter: 1,
        label: 'Quarter 1 (SRE team)',
        detail: `Trying to staff ${capacityUsed} units of commitments with a ${capacityLimit}-unit SRE group forces engineers onto back-to-back rotations. Uninterrupted engineering time collapses to ${sreProjectTimePercent}%.`,
      },
      q2: {
        quarter: 2,
        label: 'Quarter 2 (SRE team)',
        detail: `SRE toil hits ${sreToilPercent}% and pager load reaches ${srePagesPerEngineer} pages/engineer/shift. ${overBy >= 2 ? 'Two senior SREs request transfers and every supported team slips on automation.' : 'Automation stalls and the team enters Q3 exhausted with elevated attrition risk.'}`,
      },
    }
  }

  if (keptUnhealthyPager || sreToilPercent > scenario.sreToilCeilingPercent) {
    return {
      status: 'strained',
      capacityUsed,
      capacityLimit,
      overBy: 0,
      sreToilPercent,
      sreToilCeilingPercent: scenario.sreToilCeilingPercent,
      srePagesPerEngineer,
      sreProjectTimePercent,
      attritionRisk: 'elevated',
      headline: `Within ${capacityLimit} capacity units, but keeping an unowned legacy pager strains SRE health`,
      q1: {
        quarter: 1,
        label: 'Quarter 1 (SRE team)',
        detail:
          'Headcount numbers look balanced on paper, but Legacy Exports keeps waking SRE on-call at night with unfixed memory leaks and no error budget.',
      },
      q2: {
        quarter: 2,
        label: 'Quarter 2 (SRE team)',
        detail: `SRE toil creeps to ${sreToilPercent}% (${srePagesPerEngineer} pages/engineer/shift), squeezing engineering work down to ${sreProjectTimePercent}% and eroding morale across the rotation.`,
      },
    }
  }

  return {
    status: 'healthy',
    capacityUsed,
    capacityLimit,
    overBy: 0,
    sreToilPercent,
    sreToilCeilingPercent: scenario.sreToilCeilingPercent,
    srePagesPerEngineer,
    sreProjectTimePercent,
    attritionRisk: 'low',
    headline: `Sustainable SRE load (${capacityUsed} of ${capacityLimit} units) — toil stays well below ${scenario.sreToilCeilingPercent}%`,
    q1: {
      quarter: 1,
      label: 'Quarter 1 (SRE team)',
      detail:
        'Handing back the unowned legacy pager immediately clears noisy overnight wakes, letting SRE protect 50%+ engineering time for automation and launch reviews.',
    },
    q2: {
      quarter: 2,
      label: 'Quarter 2 (SRE team)',
      detail: `SRE finishes Q2 at ${sreToilPercent}% toil, ${srePagesPerEngineer} pages/engineer/shift, and ${sreProjectTimePercent}% engineering project time — sustainable across all supported teams.`,
    },
  }
}

export function evaluateSreEngagement(
  scenario: WiderJobScenario,
  picks: Readonly<Record<string, SreEngagementModelId>>,
  seed: number
): SreEngagementEvaluation {
  const capacityUsed = widerJobCapacityUsed(scenario, picks)
  const capacityLimit = scenario.sreCapacityUnits
  const missingTeamIds = scenario.requests
    .filter((request) => picks[request.id] === undefined)
    .map((request) => request.id)

  if (missingTeamIds.length > 0) {
    return {
      status: 'incomplete',
      missingTeamIds,
      capacityUsed,
      capacityLimit,
      goalMet: false,
      summary: `Choose an engagement decision for all ${scenario.requests.length} requests before playing Q1 and Q2 (${missingTeamIds.length} still unpicked).`,
    }
  }

  const sreHealth = evaluateSreTeamHealth(scenario, picks, seed)
  const overCommitted = sreHealth.overBy > 0

  const results: SreTeamSimulationResult[] = scenario.requests.map((request) => {
    const model = picks[request.id]!
    const outcome = request.outcomes[model]
    const basePages = seededNumber(
      `${scenario.id}:${request.id}:${model}:pages`,
      seed,
      outcome.endPagesPerEngineerRange
    )
    const baseToil = seededNumber(
      `${scenario.id}:${request.id}:${model}:toil`,
      seed,
      outcome.endToilPercentRange
    )

    const sappedByBurnout =
      overCommitted && (model === 'embedded' || model === 'consulting' || model === 'platform')
    const endPagesPerEngineer = sappedByBurnout
      ? Math.round((basePages + sreHealth.overBy * 0.9) * 10) / 10
      : basePages
    const endToilPercent = sappedByBurnout
      ? Math.min(85, Math.round(baseToil + sreHealth.overBy * 5))
      : Math.round(baseToil)

    const q2Detail = sappedByBurnout
      ? `${outcome.q2.detail} Because the SRE team is over-committed by ${sreHealth.overBy} ${sreHealth.overBy === 1 ? 'unit' : 'units'}, SRE engineers get pulled onto firefighting elsewhere and delivery slows.`
      : outcome.q2.detail

    return {
      teamId: request.id,
      teamName: request.name,
      model,
      fit: outcome.fit,
      headline: outcome.headline,
      q1: outcome.q1,
      q2: { ...outcome.q2, detail: q2Detail },
      endPagesPerEngineer,
      endToilPercent,
      explanation: outcome.explanation,
    }
  })

  const bestFitCount = results.filter((result) => result.fit === 'best').length
  const goalMet = bestFitCount === scenario.requests.length && sreHealth.status === 'healthy'
  const misfitNames = results
    .filter((result) => result.fit !== 'best')
    .map((result) => result.teamName)

  const summary = goalMet
    ? `All ${scenario.requests.length} requests matched cleanly within ${capacityLimit} SRE units, keeping SRE toil at ${sreHealth.sreToilPercent}% and pager load at ${sreHealth.srePagesPerEngineer} pages/engineer/shift.`
    : overCommitted
      ? `Over-committed SRE (${capacityUsed} of ${capacityLimit} units): taking on everything drove SRE toil to ${sreHealth.sreToilPercent}% and burned the team out in Q2. Say no or hand back an unowned pager so SRE stays below ${scenario.sreToilCeilingPercent}% toil.`
      : `${bestFitCount} of ${scenario.requests.length} teams got the right fit, and SRE health is ${sreHealth.status}. Revisit ${misfitNames.join(' and ')} using the SRE signals (SLOs, measured toil, pager load, and hand-back readiness).`

  return {
    status: 'simulated',
    capacityUsed,
    capacityLimit,
    sreHealth,
    results,
    bestFitCount,
    totalTeams: scenario.requests.length,
    goalMet,
    summary,
  }
}

export function evaluateReadinessReview(
  scenario: WiderJobScenario,
  ratings: Readonly<Record<string, FindingRating>>,
  decision: LaunchDecision,
  seed: number
): ReadinessReviewEvaluation {
  const items = scenario.dossier.items
  const blockers = items.filter((item) => item.expected === 'blocker')
  const followUps = items.filter((item) => item.expected === 'follow-up')

  const ratingFor = (itemId: string): FindingRating => ratings[itemId] ?? 'ok'

  const missedBlockers = blockers.filter((item) => ratingFor(item.id) !== 'blocker')
  const caughtBlockers = blockers.filter((item) => ratingFor(item.id) === 'blocker')
  const overblockedHealthy = items.filter(
    (item) => item.expected === 'healthy' && ratingFor(item.id) === 'blocker'
  )
  const overblockedFollowUps = followUps.filter((item) => ratingFor(item.id) === 'blocker')
  const unnecessaryBlockers = [...overblockedHealthy, ...overblockedFollowUps]
  const followUpsNoted = followUps.filter((item) => ratingFor(item.id) === 'follow-up')

  const itemFeedback: ReadinessItemFeedback[] = items.map((item) => {
    const chosen = ratingFor(item.id)
    if (item.expected === 'blocker') {
      return chosen === 'blocker'
        ? {
            itemId: item.id,
            sectionId: item.sectionId,
            title: item.title,
            category: item.category,
            chosen,
            expected: item.expected,
            status: 'blocker-caught',
            note: `Caught as launch-blocking: ${item.whyItMatters}`,
          }
        : {
            itemId: item.id,
            sectionId: item.sectionId,
            title: item.title,
            category: item.category,
            chosen,
            expected: item.expected,
            status: 'blocker-missed',
            note: `Missed blocker (marked "${chosen === 'follow-up' ? 'Non-blocking' : 'No finding'}"): ${item.whyItMatters}`,
          }
    }

    if (item.expected === 'follow-up') {
      if (chosen === 'blocker') {
        return {
          itemId: item.id,
          sectionId: item.sectionId,
          title: item.title,
          category: item.category,
          chosen,
          expected: item.expected,
          status: 'overblocked',
          note: `Over-blocked as launch-blocking: ${item.ifOverblocked}`,
        }
      }
      if (chosen === 'follow-up') {
        return {
          itemId: item.id,
          sectionId: item.sectionId,
          title: item.title,
          category: item.category,
          chosen,
          expected: item.expected,
          status: 'followup-caught',
          note: `Good call as a non-blocking follow-up: ${item.whyItMatters}`,
        }
      }
      return {
        itemId: item.id,
        sectionId: item.sectionId,
        title: item.title,
        category: item.category,
        chosen,
        expected: item.expected,
        status: 'followup-missed',
        note: `Worth tracking as a post-launch follow-up (not a blocker): ${item.whyItMatters}`,
      }
    }

    if (chosen === 'blocker') {
      return {
        itemId: item.id,
        sectionId: item.sectionId,
        title: item.title,
        category: item.category,
        chosen,
        expected: item.expected,
        status: 'overblocked',
        note: `Over-blocked a healthy area: ${item.ifOverblocked}`,
      }
    }
    if (chosen === 'follow-up') {
      return {
        itemId: item.id,
        sectionId: item.sectionId,
        title: item.title,
        category: item.category,
        chosen,
        expected: item.expected,
        status: 'healthy-flagged-followup',
        note: `Healthy area — no gap here: ${item.whyItMatters}`,
      }
    }
    return {
      itemId: item.id,
      sectionId: item.sectionId,
      title: item.title,
      category: item.category,
      chosen,
      expected: item.expected,
      status: 'healthy-ok',
      note: `Verified healthy: ${item.whyItMatters}`,
    }
  })

  const liveUnmitigatedBlockers = decision === 'launch' ? blockers : missedBlockers

  let verdict: ReadinessVerdict
  if (decision === 'launch' || missedBlockers.length > 0) {
    verdict = 'too-loose'
  } else if (unnecessaryBlockers.length > 0) {
    verdict = 'too-strict'
  } else {
    verdict = 'defensible'
  }

  if (verdict === 'too-loose') {
    const incidentEvents: LaunchTimelineEvent[] = liveUnmitigatedBlockers.map((item, index) => ({
      day: `Day ${index === 0 ? 1 : index * 5 + 4}`,
      label: item.title,
      detail: item.ifMissedInLaunch,
      severity: 'incident',
    }))

    const sloDrop = seededNumber(`${scenario.id}:prr:loose-slo`, seed, [0.3, 0.7])
    const first30DaysSloPercent = Math.max(
      94.5,
      Math.round((99.95 - liveUnmitigatedBlockers.length * 0.65 - sloDrop) * 100) / 100
    )

    const summary =
      decision === 'launch'
        ? `Approving an unconditional Launch shipped all ${blockers.length} launch-blocking gaps straight to production, causing ${liveUnmitigatedBlockers.length} avoidable incidents in the first 30 days (SLO fell to ${first30DaysSloPercent}%).`
        : `Even though you chose "${LAUNCH_DECISION_CATALOG[decision].label}", ${missedBlockers.length} critical ${missedBlockers.length === 1 ? 'blocker was' : 'blockers were'} not marked launch-blocking — so ${missedBlockers.length === 1 ? 'it' : 'they'} shipped unfixed and caused ${liveUnmitigatedBlockers.length} production ${liveUnmitigatedBlockers.length === 1 ? 'incident' : 'incidents'}.`

    return {
      verdict,
      decision,
      goalMet: false,
      headline:
        decision === 'launch'
          ? 'Too loose: unconditional launch shipped critical reliability and security gaps'
          : `Too loose: ${missedBlockers.length} launch-blocking ${missedBlockers.length === 1 ? 'gap' : 'gaps'} slipped past the review`,
      summary,
      tradeoffNote:
        'A production readiness review only protects users when every genuine blocker — including expiring certificates, shared admin credentials, missing audit trails, unsafe rollbacks, and untested restores — is gated before real traffic arrives.',
      metrics: {
        launchDelayDays: decision === 'launch' ? 0 : 5,
        incidentsInFirst30Days: liveUnmitigatedBlockers.length,
        first30DaysSloPercent,
        blockersCaught: caughtBlockers.length,
        totalBlockers: blockers.length,
        unnecessaryBlockers: unnecessaryBlockers.length,
        followUpsNoted: followUpsNoted.length,
        totalFollowUps: followUps.length,
      },
      timeline: [
        {
          day: 'Day 0',
          label:
            decision === 'launch'
              ? 'Unconditional cutover to all school districts'
              : 'Launch proceeds with unflagged gaps still open',
          detail:
            decision === 'launch'
              ? 'Gradebook Sync goes live across Maplewood and Oakridge with zero pre-launch remediation gates.'
              : `The team closes the ${caughtBlockers.length} blockers you flagged, then cuts over while ${missedBlockers.length} unflagged critical ${missedBlockers.length === 1 ? 'gap remains' : 'gaps remain'} in production.`,
          severity: 'watch',
        },
        ...incidentEvents,
      ],
      itemFeedback,
    }
  }

  if (verdict === 'too-strict') {
    const delayDays = 24 + unnecessaryBlockers.length * 7
    return {
      verdict,
      decision,
      goalMet: false,
      headline: `Too strict: blocking on ${unnecessaryBlockers.length} non-blocking or healthy ${unnecessaryBlockers.length === 1 ? 'item' : 'items'} stalled a viable launch`,
      summary: `You caught all ${blockers.length} real blockers, but also marked ${unnecessaryBlockers.length} non-blocking follow-up or healthy ${unnecessaryBlockers.length === 1 ? 'section' : 'sections'} as launch-blocking — pushing the delay to ${delayDays} days, missing fall-term onboarding, and prompting product teams to route around future SRE reviews.`,
      tradeoffNote:
        'Blocking on everything turns SRE from a partner into a bottleneck. Reserve launch blockers for gaps that cause outages, block recovery, or expose production — and track nice-to-have panels or secondary runbooks as post-launch follow-ups.',
      metrics: {
        launchDelayDays: delayDays,
        incidentsInFirst30Days: 0,
        first30DaysSloPercent: 99.98,
        blockersCaught: caughtBlockers.length,
        totalBlockers: blockers.length,
        unnecessaryBlockers: unnecessaryBlockers.length,
        followUpsNoted: followUpsNoted.length,
        totalFollowUps: followUps.length,
      },
      timeline: [
        {
          day: 'Day 0',
          label: `Review holds launch for ${blockers.length + unnecessaryBlockers.length} mandatory blockers`,
          detail: `All ${blockers.length} critical security and recovery fixes are requested alongside ${unnecessaryBlockers.length} non-blocking or already-healthy items.`,
          severity: 'watch',
        },
        {
          day: 'Day 14',
          label: 'Critical fixes done — but launch stays frozen on polish items',
          detail:
            'The product team finishes cert automation, scoped credentials, audit logging, expand-contract migration, and a clean restore drill, yet still cannot ship.',
          severity: 'watch',
        },
        {
          day: `Day ${delayDays}`,
          label: 'Fall-term window missed; teams stop inviting SRE early',
          detail:
            'Districts delay adoption until winter term. In the retrospective, two other product leads decide to treat SRE reviews as a last-minute hurdle instead of an early design partner.',
          severity: 'incident',
        },
      ],
      itemFeedback,
    }
  }

  const sloAttainment =
    decision === 'not-yet'
      ? seededNumber(`${scenario.id}:prr:not-yet-slo`, seed, [99.96, 99.99])
      : seededNumber(`${scenario.id}:prr:cond-slo`, seed, [99.95, 99.98])
  const delayDays = decision === 'not-yet' ? 12 : 7

  const timeline: readonly LaunchTimelineEvent[] =
    decision === 'not-yet'
      ? [
          {
            day: 'Day 0',
            label: 'Negotiated "Not yet" with 5 crisp exit gates',
            detail:
              'SRE and Gradebook Sync agree to hold general launch for two weeks while fixing the 5 launch blockers, leaving the minor Support panel and secondary CSV runbook as post-launch follow-ups.',
            severity: 'good',
          },
          {
            day: 'Day 10',
            label: 'All 5 blockers verified in staging',
            detail:
              'Automated mTLS cert rotation has a named owner and expiry alert, services use scoped credentials, prod audit logs record every change, the migration is expand-contract, and a timed restore passes cleanly.',
            severity: 'good',
          },
          {
            day: `Day ${delayDays}`,
            label: 'Clean fall-term launch',
            detail:
              'Gradebook Sync cuts over cleanly to Maplewood and Oakridge. A minor worker bug on day 16 rolls back in 2 minutes with zero data loss and a clear audit log.',
            severity: 'good',
          },
          {
            day: 'Day 30',
            label: `30-day SLO met at ${sloAttainment}% with zero Sev-1/Sev-2 incidents`,
            detail:
              'The non-blocking Support dashboard panel and CSV override runbook land smoothly in week 2 without delaying customers.',
            severity: 'good',
          },
        ]
      : [
          {
            day: 'Day 0',
            label: 'Controlled pilot approved — general cutover gated on 5 hard conditions',
            detail:
              'Gradebook Sync starts a shadow/single-pilot soak with synthetic data only; real district traffic is blocked until all 5 critical security and recovery gates pass verification.',
            severity: 'watch',
          },
          {
            day: `Day ${delayDays}`,
            label: 'Pre-cutover gates verified; SRE carries extra check-in overhead',
            detail:
              'All 5 blockers close before district cutover. SRE spends ~1 extra engineer-day verifying gates mid-ramp — a real coordination cost compared with a clean "Not yet" hold, and only safe because leadership honored every gate.',
            severity: 'good',
          },
          {
            day: 'Day 19',
            label: 'Automated cert renewal fires without waking anyone',
            detail:
              'Because the unowned mTLS certificate was replaced before cutover, the day-19 expiry window passes silently with zero district impact.',
            severity: 'good',
          },
          {
            day: 'Day 30',
            label: `30-day SLO met at ${sloAttainment}% with zero Sev-1/Sev-2 incidents`,
            detail:
              'The non-blocking follow-ups ship within the agreed 30-day window. Both teams keep trust in the PRR process.',
            severity: 'good',
          },
        ]

  return {
    verdict,
    decision,
    goalMet: true,
    headline:
      decision === 'not-yet'
        ? 'Defensible decision: negotiated "Not yet" prevented five launch-month incidents'
        : 'Defensible decision: "Launch with conditions" gated every blocker before real traffic',
    summary:
      decision === 'not-yet'
        ? `You separated all ${blockers.length} launch-blocking gaps from the non-blocking follow-ups and healthy areas, and held general launch until every blocker was verified. Gradebook Sync launched cleanly after ${delayDays} days and hit ${sloAttainment}% availability in its first 30 days.`
        : `You separated all ${blockers.length} launch-blocking gaps from the non-blocking follow-ups and healthy areas, and allowed a limited pilot only while gating general district cutover on all ${blockers.length} blockers. Cutover succeeded cleanly at ${sloAttainment}% availability.`,
    tradeoffNote:
      decision === 'not-yet'
        ? 'Trade-off: a clean "Not yet" is the lowest-risk defensible path because it eliminates pressure to waive gates mid-rollout, at the cost of a slightly longer schedule slip (~12 days). "Launch with conditions" is also defensible when a staged pilot can enforce the exact same 5 pre-cutover gates.'
        : 'Trade-off: "Launch with conditions" shortens the visible delay (~7 days to pilot), at the cost of extra SRE verification overhead and the organizational risk that someone pushes to waive a gate once a pilot is running. A clean "Not yet" is also defensible — and safer when gate enforcement is uncertain.',
    metrics: {
      launchDelayDays: delayDays,
      incidentsInFirst30Days: 0,
      first30DaysSloPercent: sloAttainment,
      blockersCaught: caughtBlockers.length,
      totalBlockers: blockers.length,
      unnecessaryBlockers: 0,
      followUpsNoted: followUpsNoted.length,
      totalFollowUps: followUps.length,
    },
    timeline,
    itemFeedback,
  }
}

export function startWiderJob(scenario: WiderJobScenario, seed = scenario.seed): WiderJobState {
  const initialRatings: Readonly<Record<string, FindingRating>> = Object.fromEntries(
    scenario.dossier.items.map((item): readonly [string, FindingRating] => [item.id, 'ok'])
  )
  return {
    scenarioId: scenario.id,
    seed,
    modelPicks: {},
    engagementDirty: false,
    findingRatings: initialRatings,
    reviewDirty: false,
    partOneMet: false,
    partTwoMet: false,
    goalMet: false,
  }
}

export function reduceWiderJob(
  scenario: WiderJobScenario,
  state: WiderJobState,
  action: WiderJobAction
): WiderJobState {
  switch (action.type) {
    case 'pickModel': {
      if (!findWiderJobRequest(scenario, action.teamId)) return state
      if (state.modelPicks[action.teamId] === action.model) return state
      return {
        ...state,
        modelPicks: { ...state.modelPicks, [action.teamId]: action.model },
        engagementDirty: state.engagementEvaluation !== undefined,
      }
    }
    case 'runEngagement': {
      const engagementEvaluation = evaluateSreEngagement(scenario, state.modelPicks, state.seed)
      const nextPartOneMet = state.partOneMet || engagementEvaluation.goalMet
      return {
        ...state,
        engagementEvaluation,
        engagementDirty: false,
        partOneMet: nextPartOneMet,
        goalMet: state.goalMet || (nextPartOneMet && state.partTwoMet),
      }
    }
    case 'rateFinding': {
      if (!findReadinessItem(scenario, action.itemId)) return state
      if (state.findingRatings[action.itemId] === action.rating) return state
      return {
        ...state,
        findingRatings: { ...state.findingRatings, [action.itemId]: action.rating },
        reviewDirty: state.reviewEvaluation !== undefined,
      }
    }
    case 'pickDecision': {
      if (state.launchDecision === action.decision) return state
      return {
        ...state,
        launchDecision: action.decision,
        reviewDirty: state.reviewEvaluation !== undefined,
      }
    }
    case 'runReview': {
      if (!state.launchDecision) return state
      const reviewEvaluation = evaluateReadinessReview(
        scenario,
        state.findingRatings,
        state.launchDecision,
        state.seed
      )
      const nextPartTwoMet = state.partTwoMet || reviewEvaluation.goalMet
      return {
        ...state,
        reviewEvaluation,
        reviewDirty: false,
        partTwoMet: nextPartTwoMet,
        goalMet: state.goalMet || (state.partOneMet && nextPartTwoMet),
      }
    }
    case 'reset':
      return startWiderJob(scenario, state.seed)
    case 'reseed':
      return startWiderJob(scenario, action.seed)
    default:
      return action satisfies never
  }
}
