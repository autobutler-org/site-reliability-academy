import type { SimulationLesson } from '../types'
import AI_IN_THE_INCIDENT_ROOM_BRIEF from './briefs/ai-in-the-incident-room.md?raw'
import BLAMELESS_POSTMORTEMS_BRIEF from './briefs/blameless-postmortems.md?raw'
import CUSTOMER_JOURNEYS_BRIEF from './briefs/customer-journeys-to-slis.md?raw'
import HOW_RELIABLE_BRIEF from './briefs/how-reliable-is-enough.md?raw'
import IN_THE_INCIDENT_ROOM_BRIEF from './briefs/in-the-incident-room.md?raw'
import LAUNCH_OR_FIX_BRIEF from './briefs/launch-or-fix.md?raw'
import SPENDING_THE_ERROR_BUDGET_BRIEF from './briefs/spending-the-error-budget.md?raw'
import WORKING_WITH_SRE_BRIEF from './briefs/working-with-sre.md?raw'

/**
 * Reliability for Everyone lessons that belong to this track alone (module 1 shares Phase 1 by
 * reference).
 */

export const HOW_RELIABLE_IS_ENOUGH: SimulationLesson = {
  id: 'how-reliable-is-enough',
  title: 'How reliable is reliable enough?',
  summary:
    'Run Inkwell Notebooks for a simulated year, quarter by quarter. Weigh features, cloud costs, a school-district SLA, and what customers actually notice to see why 100% is the wrong target.',
  brief: HOW_RELIABLE_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'decision',
    scenario: 'nines-year',
    summary:
      'Play four quarters as product owner for Inkwell Notebooks. Each quarter, pick one card: ship a feature, buy the next nine, drop a nine, or promise 100%. Play more than once with the same luck to compare underspending, overspending, and finding the right target.',
  },
  check: [
    {
      id: 'underspend-cost',
      text: 'Explain why staying at 99% hurt the business even though the team shipped a feature every quarter',
      from: 'nines-year/ship',
    },
    {
      id: 'business-moves-target',
      text: 'Say why 99.99% paid for itself once Maplewood’s 99.95% SLA arrived, and why the internal target sits above the contract number',
      from: 'nines-year/buyNine',
    },
    {
      id: 'diminishing-returns',
      text: 'Explain why buying the fifth nine (99.999%) lost money without noticeably improving what customers experienced',
      from: 'nines-year/buyNine',
    },
    {
      id: 'why-not-100-year',
      text: 'Explain why 100% is the wrong target: what promising it did to the roadmap and budget, and why the year still ended below 100%',
      from: 'nines-year/promise100',
    },
    {
      id: 'step-down-tradeoff',
      text: 'Say what happens to running cost, past engineering time, and an active SLA when a team drops a nine',
      from: 'nines-year/dropNine',
    },
  ],
  reading: [
    {
      title: 'Site Reliability Engineering, chapter 3: Embracing Risk',
      href: 'https://sre.google/sre-book/embracing-risk/',
      note: 'why reliability is a business trade-off rather than a race to 100%, and how error budgets make that explicit',
    },
  ],
}

export const SPENDING_THE_ERROR_BUDGET: SimulationLesson = {
  id: 'spending-the-error-budget',
  title: 'The error budget',
  summary:
    'Set a quarterly SLO for Inkwell Notebooks, watch planned launches and a risky migration spend the error budget on purpose, and see what happens when an accidental outage overspends it.',
  brief: SPENDING_THE_ERROR_BUDGET_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'slo',
    scenario: 'notebooks-quarter-budget',
    summary:
      'Set a target for Inkwell Notebooks and replay a 90-day quarter. Watch how a planned feature launch, a risky migration, and an accidental outage spend the same budget — then compare loosening the target against deferring a planned spend.',
  },
  check: [
    {
      id: 'budget-is-allowance',
      text: 'Explain how an SLO target turns into a concrete quarterly error budget, and why tightening the target shrinks what the team can spend',
      from: 'notebooks-quarter-budget/target',
    },
    {
      id: 'spend-on-purpose',
      text: 'Explain why spending part of an error budget on a planned launch or risky migration is the point of having a budget, not a failure',
      from: 'notebooks-quarter-budget/planned-comments-launch',
    },
    {
      id: 'planned-and-accidental-share',
      text: 'Show how planned spends and unexpected incidents draw from the same quarterly budget, and why spending most of the budget early leaves less cushion for an accident',
      from: 'notebooks-quarter-budget/accidental-config-outage',
    },
    {
      id: 'after-overspending',
      text: 'Say what changes for the product roadmap once the quarterly error budget hits zero or goes negative',
      from: 'notebooks-quarter-budget/accidental-config-outage',
    },
    {
      id: 'two-ways-to-stay-in-budget',
      text: 'Name the two spending levers a product owner has when a quarter overspends: setting a looser target or deferring a risky planned change',
      from: 'notebooks-quarter-budget/planned-search-migration',
    },
  ],
  reading: [
    {
      title: 'The Site Reliability Workbook, chapter 2: Implementing SLOs',
      href: 'https://sre.google/workbook/implementing-slos/',
      note: 'how an SLO target translates into a measurable error budget over a time window',
    },
    {
      title: 'Site Reliability Engineering, chapter 3: Embracing Risk',
      href: 'https://sre.google/sre-book/embracing-risk/',
      note: 'how product and engineering share one error budget to balance release velocity against reliability',
    },
  ],
}

export const CUSTOMER_JOURNEYS_TO_SLIS: SimulationLesson = {
  id: 'customer-journeys-to-slis',
  title: "Reliability from the customer's seat",
  summary:
    'Sort Inkwell Notebooks user journeys by how much they matter to customers, then pick a plain-words measurement (an SLI) for each — spotting server numbers, averages, blind spots, and rare events that hide customer pain.',
  brief: CUSTOMER_JOURNEYS_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'journeys',
    scenario: 'notebooks-journeys',
    summary:
      'Rank Inkwell Notebooks’ four customer journeys from most critical to least critical, then pick one measurement for each journey in plain words. Check your choices to see why tempting server metrics, averages, blind vantage points, and rare events miss what customers actually feel.',
  },
  check: [
    {
      id: 'rank-by-customer-impact',
      text: 'Explain why user journeys should be ranked by customer and business impact before deciding what to measure',
      from: 'notebooks-journeys/ranking',
    },
    {
      id: 'why-not-server-metrics',
      text: 'Explain why server-side numbers like CPU usage or copy restarts can look healthy while customers are failing',
      from: 'notebooks-journeys/server-side',
    },
    {
      id: 'why-averages-hide-tail',
      text: 'Explain why an average response time hides slow experiences that still hurt real customers',
      from: 'notebooks-journeys/average-hides-tail',
    },
    {
      id: 'why-vantage-matters',
      text: 'Explain why measuring behind a load balancer can miss requests that never succeed for customers',
      from: 'notebooks-journeys/blind-vantage',
    },
    {
      id: 'why-rare-events-fail-as-slis',
      text: 'Say why an event that rarely happens makes a poor SLI, and describe a good SLI in plain words (good customer outcomes out of valid attempts)',
      from: 'notebooks-journeys/too-rare',
    },
  ],
  reading: [
    {
      title: 'The Art of SLOs (Google SRE Classroom)',
      href: 'https://sre.google/resources/practices-and-processes/art-of-slos/',
      note: 'Google’s open-source workshop on turning user journeys into SLIs and SLOs (CC BY 4.0)',
    },
    {
      title: 'The Site Reliability Workbook, chapter 2: Implementing SLOs',
      href: 'https://sre.google/workbook/implementing-slos/',
      note: 'choosing SLIs that reflect customer experience and picking where to measure them',
    },
    {
      title: 'Site Reliability Engineering, chapter 4: Service Level Objectives',
      href: 'https://sre.google/sre-book/service-level-objectives/',
      note: 'why distributions and thresholds beat averages when measuring what users feel',
    },
  ],
}

export const LAUNCH_OR_FIX_LESSON: SimulationLesson = {
  id: 'launch-or-fix',
  title: 'Launch or fix?',
  summary:
    'Play product owner for Inkwell Notebooks across a six-sprint quarter with a written error budget policy. Weigh sales pressure against engineering risk, and see what honoring a feature freeze buys compared to overriding it.',
  brief: LAUNCH_OR_FIX_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'decision',
    scenario: 'launch-or-fix',
    summary:
      'Run Inkwell Notebooks across six two-week sprints against a rolling 30-day error budget and a written policy agreed before Sprint 1. Each sprint, choose between launching a feature and paying down reliability work — then replay with the same luck to compare honoring the policy against overriding it.',
  },
  check: [
    {
      id: 'policy-removes-argument',
      text: 'Explain why agreeing on an error budget policy before a quarter begins removes recurring arguments between product and engineering',
      from: 'launch-or-fix/fix',
    },
    {
      id: 'ship-when-green',
      text: 'Explain why launching features while the rolling error budget is positive is expected under the policy, rather than hoarding unused budget',
      from: 'launch-or-fix/ship',
    },
    {
      id: 'freeze-feels-expensive-pays-off',
      text: 'Describe why honoring a feature freeze feels costly in the sprint it happens, and how it pays off over the rest of the quarter',
      from: 'launch-or-fix/fix',
    },
    {
      id: 'override-works-once-trap',
      text: 'Explain why overriding a freeze can look harmless the first time and still leave the product exposed to a larger failure later',
      from: 'launch-or-fix/override',
    },
    {
      id: 'rolling-budget-recovery',
      text: 'Say what brings a team out of a feature freeze under a rolling-window error budget policy',
      from: 'launch-or-fix/fix',
    },
  ],
  reading: [
    {
      title: 'The Site Reliability Workbook, Appendix B: Example Error Budget Policy',
      href: 'https://sre.google/workbook/error-budget-policy/',
      note: 'a concrete template for what product and engineering agree to do when an error budget runs out',
    },
    {
      title: 'The Site Reliability Workbook, chapter 2: Implementing SLOs',
      href: 'https://sre.google/workbook/implementing-slos/',
      note: 'how rolling error budgets and policies turn reliability numbers into roadmap decisions',
    },
    {
      title: 'Site Reliability Engineering, chapter 3: Embracing Risk',
      href: 'https://sre.google/sre-book/embracing-risk/',
      note: 'why a shared error budget aligns product velocity with operational stability',
    },
  ],
}

export const IN_THE_INCIDENT_ROOM: SimulationLesson = {
  id: 'in-the-incident-room',
  title: 'In the incident room: severity, roles, and status updates',
  summary:
    'Play Customer Liaison and Communications Lead during a live Inkwell Notebooks outage. Call severity from customer impact rather than graph colors, route questions through the Incident Commander, and choose status updates that actually help.',
  brief: IN_THE_INCIDENT_ROOM_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'wheel',
    scenario: 'notebooks-export-outage',
    summary:
      'Play the May 12 Inkwell Notebooks outage twice—first as Customer Liaison and then as Communications Lead (or start with either seat and switch once you reach the goal). Use Pause at any point to freeze the simulated clock while you read the cues.',
  },
  check: [
    {
      id: 'severity-from-customer-impact',
      text: 'Explain why incident severity is called from concrete customer impact rather than from whether infrastructure graphs look calm or alarming',
      from: 'notebooks-export-outage/liaison-call-sev2',
    },
    {
      id: 'why-route-through-ic',
      text: 'Explain why routing customer and executive questions through the Incident Commander instead of messaging the busy responder directly gets service back faster',
      from: 'notebooks-export-outage/liaison-route-via-ic',
    },
    {
      id: 'why-cadence-beats-eta',
      text: 'Explain why promising a firm update cadence helps executives and customers more than promising a recovery ETA nobody can guarantee',
      from: 'notebooks-export-outage/comms-exec-cadence',
    },
    {
      id: 'spot-unhelpful-status-updates',
      text: 'Name four ways a status update hurts during an outage (an ETA nobody can keep, unusable technical jargon, silence, and blame) and state what a helpful update includes instead',
      from: 'notebooks-export-outage/comms-status-helpful',
    },
    {
      id: 'why-close-with-explanation',
      text: 'Explain why flipping a status page back to green with "All fixed!" is not done, and what a blameless closing summary gives customers and the postmortem',
      from: 'notebooks-export-outage/comms-explain-blameless',
    },
  ],
  reading: [
    {
      title: 'Site Reliability Engineering, chapter 14: Managing Incidents',
      href: 'https://sre.google/sre-book/managing-incidents/',
      note: 'how clear incident roles separate coordination, communication, and hands-on mitigation',
    },
    {
      title: 'The Site Reliability Workbook, chapter 9: Incident Response',
      href: 'https://sre.google/workbook/incident-response/',
      note: 'practical patterns for calling severity, running an incident room, and writing helpful status updates',
    },
    {
      title: 'PagerDuty Incident Response Documentation',
      href: 'https://response.pagerduty.com/',
      note: 'field-tested guidance on Customer Liaison, Communications Lead, and keeping stakeholders informed under pressure',
    },
    {
      title: 'AWS: Summary of the Amazon S3 Service Disruption (February 28, 2017)',
      href: 'https://aws.amazon.com/message/41926/',
      note: 'a real public outage showing how a stuck green status dashboard compounds customer confusion',
    },
  ],
}

export const BLAMELESS_POSTMORTEMS: SimulationLesson = {
  id: 'blameless-postmortems',
  title: 'Afterwards: blameless postmortems and follow-through',
  summary:
    'Read a draft postmortem from an Inkwell Notebooks outage, find and rewrite blaming sentences without losing the facts, and rank the action items against next quarter’s product roadmap.',
  brief: BLAMELESS_POSTMORTEMS_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'postmortem',
    scenario: 'notebooks-export-postmortem',
    summary:
      'Mark the five blaming sentences in the May 12 postmortem, choose blameless rewrites that preserve the facts, and rank the action items alongside Q3 roadmap features within a 10-week capacity limit to watch the following quarter play out.',
  },
  check: [
    {
      id: 'spot-blame-vs-fact',
      text: 'Tell the difference between a factual statement of what happened and a sentence that blames a person or team',
      from: 'notebooks-export-postmortem/marks',
    },
    {
      id: 'why-not-shift-blame',
      text: 'Explain why moving blame from the change author to a reviewer, Support, or Sales still fails to prevent the next outage',
      from: 'notebooks-export-postmortem/blame-shifted',
    },
    {
      id: 'why-not-passive-or-vague',
      text: 'Explain why evasive passive voice or dropping concrete operational facts weakens a postmortem even when it sounds polite',
      from: 'notebooks-export-postmortem/passive-hides-fact',
    },
    {
      id: 'why-follow-through-is-product',
      text: 'Explain why postmortem follow-through is a product decision: what went wrong when doing zero action items and when doing all of them',
      from: 'notebooks-export-postmortem/roadmap',
    },
    {
      id: 'prevention-vs-detection-and-size',
      text: 'Distinguish preventive fixes from detection-only alerts, and explain why right-sized isolation beat an expensive full rewrite under shared capacity',
      from: 'notebooks-export-postmortem/ai-isolate-pool',
    },
  ],
  reading: [
    {
      title: 'Site Reliability Engineering, chapter 15: Postmortem Culture: Learning from Failure',
      href: 'https://sre.google/sre-book/postmortem-culture/',
      note: 'why blameless postmortems surface real systemic causes instead of hiding mistakes',
    },
    {
      title: 'The Site Reliability Workbook, chapter 10: Postmortem Culture: Learning from Failure',
      href: 'https://sre.google/workbook/postmortem-culture/',
      note: 'how to review postmortems, track action items, and turn lessons into completed engineering work',
    },
    {
      title: 'Etsy Code as Craft: Blameless PostMortems and a Just Culture',
      href: 'https://codeascraft.com/2012/05/22/blameless-postmortems/',
      note: "John Allspaw's classic essay on why assuming good intent produces better incident analysis",
    },
    {
      title: 'GitHub: October 21 post-incident analysis',
      href: 'https://github.blog/news-insights/company-news/oct21-post-incident-analysis/',
      note: 'a real public postmortem explaining a 24-hour outage clearly, without blame, and with concrete follow-ups',
    },
  ],
}

export const WORKING_WITH_SRE: SimulationLesson = {
  id: 'working-with-sre',
  title: 'Working with SRE: engagement models, on-call health, and toil',
  summary:
    'Match three Inkwell teams to the right SRE engagement model within a strict capacity budget, then read Billing & Checkout’s on-call health report, see toil as quarterly cost, and choose what to ask for and what to offer.',
  brief: WORKING_WITH_SRE_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'engagement',
    scenario: 'inkwell-sre-engagement',
    summary:
      'Assign an engagement model to three Inkwell teams within Inkwell’s 4-unit SRE capacity limit and watch the next two quarters play out. Then review Billing & Checkout’s Q2 on-call health report and choose helpful asks and offers while avoiding harmful traps.',
  },
  check: [
    {
      id: 'match-engagement-model',
      text: 'Match a team to embedded SRE, consulting, shared platform, or self-managed operations using its maturity, deploy cadence, pager load, and manual toil',
      from: 'inkwell-sre-engagement/billing-checkout',
    },
    {
      id: 'why-capacity-and-misfits-matter',
      text: 'Explain why a brand-new low-traffic service should not get an embedded SRE, and why scarce SRE capacity forces trade-offs across teams',
      from: 'inkwell-sre-engagement/templates-beta',
    },
    {
      id: 'read-oncall-health-report',
      text: 'Read an on-call health report and spot unhealthy pages per shift, non-actionable alert noise, out-of-hours strain, and skewed pager rotation share',
      from: 'inkwell-sre-engagement/health-report',
    },
    {
      id: 'why-toil-is-cost',
      text: 'Explain why repetitive manual work above the 50% toil ceiling is a measurable financial and roadmap cost rather than free upkeep',
      from: 'inkwell-sre-engagement/toil',
    },
    {
      id: 'why-harmful-asks-backfire',
      text: 'Explain why hiring a hero, adding low-level alerts, or asking an overloaded team to try harder makes on-call worse—and name what product should offer instead',
      from: 'inkwell-sre-engagement/hire-hero',
    },
  ],
  reading: [
    {
      title: 'The Site Reliability Workbook, chapter 18: SRE Engagement Model',
      href: 'https://sre.google/workbook/engagement-model/',
      note: 'how SRE teams partner with product teams across different service stages and constraints',
    },
    {
      title: 'Site Reliability Engineering, chapter 5: Eliminating Toil',
      href: 'https://sre.google/sre-book/eliminating-toil/',
      note: 'what counts as toil, why teams cap it at 50%, and why automating it protects engineering capacity',
    },
    {
      title: 'Site Reliability Engineering, chapter 11: Being On-Call',
      href: 'https://sre.google/sre-book/being-on-call/',
      note: 'sustainable pager load, balanced rotations, and why operational safety beats heroics',
    },
    {
      title: 'The Site Reliability Workbook, chapter 8: On-Call',
      href: 'https://sre.google/workbook/on-call/',
      note: 'practical metrics and practices for keeping on-call rotations healthy at smaller team sizes',
    },
    {
      title: 'GitLab: Postmortem of database outage of January 31',
      href: 'https://about.gitlab.com/blog/2017/02/10/postmortem-of-database-outage-of-january-31/',
      note: 'a real public incident illustrating the human and business risk of late-night manual operational toil',
    },
  ],
}

export const AI_IN_THE_INCIDENT_ROOM: SimulationLesson = {
  id: 'ai-in-the-incident-room',
  title: 'AI in the incident room: verifying summaries and setting agent boundaries',
  summary:
    'Read three AI-written Inkwell incident summaries side by side against the primary timelines, logs, and Flack messages to catch confident mistakes (and confirm accurate ones), then set an authority policy for an incident agent and replay two outages against it.',
  brief: AI_IN_THE_INCIDENT_ROOM_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'aisummary',
    scenario: 'inkwell-ai-incident-room',
    summary:
      'Compare three AI-written incident summaries against the real Inkwell records—marking the sentence that contradicts the record (or confirming none does) and picking what the record supports—then place eight agent actions as allowed alone, allowed with human approval, or never and replay two incidents against your policy.',
  },
  check: [
    {
      id: 'spot-confident-mistakes',
      text: 'Compare an AI-written incident summary against a timeline, logs, and chat messages to catch an unsupported cause or a proposed action reported as done',
      from: 'inkwell-ai-incident-room/unsupported-cause',
    },
    {
      id: 'verify-not-tone',
      text: 'Explain why fluent, calm prose is not proof of accuracy—and why checking the primary record also shows when a summary really is right',
      from: 'inkwell-ai-incident-room/all-correct',
    },
    {
      id: 'questions-before-trusting',
      text: 'Name three concrete checks to run before trusting an AI incident summary in a status update or postmortem (evidence for the cause, actions executed vs. proposed, and exact numbers and timestamps)',
      from: 'inkwell-ai-incident-room/proposed-as-done',
    },
    {
      id: 'why-read-only-default',
      text: 'Explain why read-only help like summarizing a channel or drafting an update can run unapproved while rollbacks, scaling, and customer status updates require human judgment',
      from: 'inkwell-ai-incident-room/summarize-channel',
    },
    {
      id: 'why-never-destructive-or-all-blocked',
      text: 'Explain why destructive actions like deleting production data must stay forbidden even behind human approval, and why forbidding every safe action also slows down incident response',
      from: 'inkwell-ai-incident-room/delete-data',
    },
  ],
  reading: [
    {
      title: 'Site Reliability Engineering, chapter 14: Managing Incidents',
      href: 'https://sre.google/sre-book/managing-incidents/',
      note: 'how clear incident roles, explicit ownership, and verified communication keep outages under control',
    },
    {
      title: 'The Site Reliability Workbook, chapter 9: Incident Response',
      href: 'https://sre.google/workbook/incident-response/',
      note: 'practical patterns for running incidents, communicating accurately, and keeping human judgment in charge',
    },
    {
      title: 'Site Reliability Engineering, chapter 12: Effective Troubleshooting',
      href: 'https://sre.google/sre-book/effective-troubleshooting/',
      note: 'why hypotheses must be tested against primary telemetry and logs rather than plausible guesses',
    },
    {
      title: 'NIST AI Risk Management Framework (AI RMF)',
      href: 'https://www.nist.gov/itl/ai-risk-management-framework',
      note: 'vendor-neutral framework for human oversight, accountability, and risk boundaries when deploying AI systems',
    },
    {
      title: 'Moffatt v. Air Canada, 2024 BCCRT 149 (CanLII)',
      href: 'https://canlii.ca/t/k2spq',
      note: 'the public tribunal ruling confirming that organizations stay accountable for what their automated assistants tell customers',
    },
  ],
}

export const EVERYONE_LESSONS = [
  HOW_RELIABLE_IS_ENOUGH,
  CUSTOMER_JOURNEYS_TO_SLIS,
  SPENDING_THE_ERROR_BUDGET,
  LAUNCH_OR_FIX_LESSON,
  IN_THE_INCIDENT_ROOM,
  BLAMELESS_POSTMORTEMS,
  WORKING_WITH_SRE,
  AI_IN_THE_INCIDENT_ROOM,
]
