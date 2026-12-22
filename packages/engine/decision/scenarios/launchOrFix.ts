import type { DecisionScenario } from '../types'
import {
  NOTEBOOKS_OVERRIDE_MULTIPLIER,
  NOTEBOOKS_POLICY,
  NOTEBOOKS_QUARTER_BRIEFINGS,
  NOTEBOOKS_QUARTER_CONTRACT,
  NOTEBOOKS_QUARTER_ECONOMY,
  NOTEBOOKS_QUARTER_EVENTS,
  NOTEBOOKS_QUARTER_FIXES,
  NOTEBOOKS_QUARTER_LEVELS,
  NOTEBOOKS_QUARTER_ROADMAP,
  NOTEBOOKS_QUARTER_TURNS,
} from './notebooksQuarterPolicy'

export const LAUNCH_OR_FIX: DecisionScenario = {
  id: 'launch-or-fix',
  title: 'Launch or fix?',
  turns: NOTEBOOKS_QUARTER_TURNS,
  turnUnit: 'sprint',
  start: { level: '99.9' },
  levels: NOTEBOOKS_QUARTER_LEVELS,
  roadmap: NOTEBOOKS_QUARTER_ROADMAP,
  fixes: NOTEBOOKS_QUARTER_FIXES,
  policy: NOTEBOOKS_POLICY,
  briefings: NOTEBOOKS_QUARTER_BRIEFINGS,
  overrideDowntimeMultiplier: NOTEBOOKS_OVERRIDE_MULTIPLIER,
  economy: NOTEBOOKS_QUARTER_ECONOMY,
  events: NOTEBOOKS_QUARTER_EVENTS,
  contract: NOTEBOOKS_QUARTER_CONTRACT,
  lines: {
    intro: {
      speaker: 'morgan',
      text: 'You are product owner for Inkwell Notebooks across Q3 — six two-week sprints. Before Sprint 1, product and SRE agreed on a written error budget policy for our 99.9% SLO. Each sprint, weigh sales pressure against engineering risk and decide whether to launch a feature or pay down reliability work.',
    },
    ask: {
      speaker: 'morgan',
      text: 'What does the team work on this sprint?',
    },
    ship: {
      speaker: 'jordan',
      text: 'Launched cleanly and within the agreed policy. Customers see the new feature, and revenue rises from next sprint.',
    },
    fix: {
      speaker: 'kai',
      text: 'Reliability work shipped. No roadmap feature went out this sprint, and the platform is stronger for what comes next.',
    },
    freezeRecovered: {
      speaker: 'morgan',
      text: 'Honoring the freeze felt expensive — sales had to slip a demo by one sprint. Now the connection pool is hardened and the rolling 30-day budget is back above zero. Freeze lifted.',
    },
    freezeHeld: {
      speaker: 'morgan',
      text: 'You honored the freeze and landed the reliability fix. The rolling budget is recovering as older downtime ages out.',
    },
    overrideWorkedOnce: {
      speaker: 'jordan',
      text: 'See? Only a brief blip, Oakridge loved the demo, and our SLA held. Good thing we pushed through the freeze — though look at the gauge: the rolling budget is still below zero, and the connection pool is still unfixed.',
    },
    override: {
      speaker: 'morgan',
      text: 'Another override while the budget is red. Once a policy gets bypassed twice, it stops being a shared rule and every sprint turns back into an argument.',
    },
    'event.sso-token-blip': {
      speaker: 'kai',
      text: 'A 16-minute sign-in token rotation hiccup ate into our 30-day error budget this sprint. We are still comfortably in the green, though there is less cushion now.',
    },
    'event.search-index-spike': {
      speaker: 'morgan',
      text: 'A 30-minute search-index memory spike just pushed our rolling 30-day error budget below zero. Under the policy we signed, Sprint 3 is now in a feature freeze until the budget recovers.',
    },
    'event.onboarding-pool-exhaustion': {
      speaker: 'taylor',
      text: 'The override luck ran out. Back-to-school onboarding slammed the unhardened database connection pool for 75 minutes, breaching Oakridge’s SLA and triggering a wave of cancellations.',
    },
    'event.onboarding-pool-exhaustion.mitigated': {
      speaker: 'kai',
      text: 'Back-to-school onboarding traffic surged right on schedule — and our hardened connection pool rode straight through it. That freeze that felt expensive last sprint just paid for itself.',
    },
    'event.partner-webhook-retry': {
      speaker: 'kai',
      text: 'Partner school webhooks triggered a 24-minute retry storm this sprint. Our budget cushion absorbed it — and circuit breakers would have prevented it altogether.',
    },
    'event.partner-webhook-retry.mitigated': {
      speaker: 'kai',
      text: 'Partner school webhooks tried to flood us with retries, and our circuit breakers cut the storm off instantly. Zero downtime.',
    },
    'event.quarter-end-cascade': {
      speaker: 'taylor',
      text: 'Pushing a quarter-end release through a freeze with no circuit breakers set off a 50-minute cascading outage, breaching Oakridge’s SLA a second time.',
    },
    'event.quarter-end-cascade.mitigated': {
      speaker: 'kai',
      text: 'Retry-storm circuit breakers contained a messy quarter-end deploy before customers noticed.',
    },
    review: {
      speaker: 'morgan',
      text: 'Q3 is in the books. Compare what honoring the error budget policy bought against what overriding it cost.',
    },
    reviewHonored: {
      speaker: 'morgan',
      text: 'Q3 is in the books — with zero policy overrides. Honoring the freeze felt expensive for one sprint and paid off when traffic surged. Because both sides trusted the written rule, nobody had to argue sprint by sprint.',
    },
    reviewOverridden: {
      speaker: 'morgan',
      text: 'Q3 is in the books — with the error budget policy overridden during freezes. The first override looked harmless, then the unfixed risk caught up with customers and breached our SLA. An error budget policy only removes the argument if both sides honor it when it hurts.',
    },
  },
  cards: {
    ship: {
      title: 'Ship the next feature',
      description:
        'Follows the policy while budget is positive. Revenue grows from next sprint; every release carries change risk.',
    },
    fix: {
      title: 'Pay down reliability work',
      description:
        'Invest the sprint in reliability instead of a feature. Hardens the service and lets the rolling 30-day error budget recover.',
    },
    override: {
      title: 'Override the freeze and ship anyway',
      description:
        'Breaks the agreed error budget policy. Ships the feature during a freeze, leaves reliability work unbuilt, and keeps change risk elevated.',
    },
  },
}
