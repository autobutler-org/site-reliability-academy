import type { DecisionScenario, Negotiation } from '../types'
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

const WHEN_SPENT = 'When the budget is spent'
const OVERRIDE = 'Who can override, and how'
const WHAT_COUNTS = 'What counts against the budget'
const PRODUCT_GETS = 'What product gets when budget is left'

const ESCALATE_CLAUSE =
  'Only the CTO can override, on a written request that states the risk. The skipped reliability fix is scheduled for the next sprint.'
const LAUNCH_FREELY_CLAUSE =
  'While budget is left, product decides what launches and when. SRE does not ask for sign-off or extra reviews.'

export const NOTEBOOKS_POLICY_NEGOTIATION: Negotiation = {
  start: 'when-spent',
  topics: [WHEN_SPENT, OVERRIDE, WHAT_COUNTS, PRODUCT_GETS],
  defaults: { whenSpent: 'nothing', override: 'nobody', excluded: [], productGets: 'nothing' },
  exceptionTurns: [2],
  nodes: [
    {
      id: 'when-spent',
      topic: WHEN_SPENT,
      ask: {
        speaker: 'devon',
        text: 'I have six launches promised for Q3, and Oakridge Unified pays us $35k a sprint to stay up. I want both. So tell me plainly: when the 43.2 minutes are gone, what happens to my roadmap?',
      },
      options: [
        {
          id: 'freeze',
          label: 'Feature launches stop until the budget recovers',
          detail:
            'The sprint goes to reliability work. Launches resume when the rolling 30 days are back above zero.',
          clause:
            'When the rolling 30-day budget is spent, feature launches stop and the sprint goes to reliability work until the budget is back above zero.',
          terms: { whenSpent: 'freeze' },
          reply: {
            speaker: 'devon',
            text: 'A full stop is a lot to promise. But it is a rule I can plan around, and I would rather know the rule now than argue it in the middle of a launch.',
          },
          next: 'override',
        },
        {
          id: 'slow',
          label: 'Reliability work goes first, then launches resume',
          detail:
            'The first sprint after the budget is spent goes to the top reliability fix. After that, fixes and launches alternate until the budget recovers.',
          clause:
            'When the rolling 30-day budget is spent, the next sprint goes to the top reliability fix. While the budget stays spent, sprints alternate between a fix and a launch.',
          terms: { whenSpent: 'slow' },
          reply: {
            speaker: 'devon',
            text: 'Half speed instead of a stop. I can explain that upstairs more easily than a freeze. It still costs me a sprint when it starts.',
          },
          next: 'override',
        },
        {
          id: 'nothing',
          label: 'Nothing automatic: we review the number together',
          detail: 'The budget is reported and discussed every sprint. Product decides what ships.',
          clause:
            'When the rolling 30-day budget is spent, product and SRE review it together. Product decides what ships.',
          terms: { whenSpent: 'nothing' },
          reply: {
            speaker: 'devon',
            text: 'That is the easiest clause I have ever agreed to. We will look at the number every sprint, I promise. And with nothing to stop, there is nothing to override, so we can skip that part.',
          },
          next: 'what-counts',
        },
      ],
    },
    {
      id: 'override',
      topic: OVERRIDE,
      ask: {
        speaker: 'devon',
        text: 'Oakridge has a board demo in sprint 3, and they have asked for the District admin dashboard by name. Suppose the budget is spent that week. Who can say the launch goes anyway, and what do they have to do?',
      },
      options: [
        {
          id: 'nobody',
          label: 'Nobody: the rule has no exceptions',
          detail: 'The policy is the policy. Nobody can set it aside for one launch.',
          clause: 'Nobody can override this policy.',
          terms: { override: 'nobody' },
          reply: {
            speaker: 'devon',
            text: 'No exceptions at all? Oakridge is $35k a sprint. If they ask and the paper says I cannot even ask, I will not have a policy to follow. I will have a problem to take to the CTO. Give me some way to ask, even one that costs me something.',
          },
          next: 'override-pushback',
        },
        {
          id: 'product',
          label: 'The product owner decides, and it is recorded',
          detail: 'Product can ship through a spent budget on its own say. The override is logged.',
          clause: 'The product owner can override, and each override is recorded.',
          terms: { override: 'product' },
          reply: {
            speaker: 'devon',
            text: 'So it is my call and my name on it. That is fair, and it is easy. Maybe too easy, but I will take it.',
          },
          next: 'what-counts',
        },
        {
          id: 'escalate',
          label: 'The CTO decides, on a written request',
          detail:
            'The request states the risk, someone above both sides signs it, and the skipped fix is scheduled for the next sprint.',
          clause: ESCALATE_CLAUSE,
          terms: { override: 'escalate' },
          reply: {
            speaker: 'devon',
            text: 'So I can ask, but I have to write down what I am risking, and someone above both of us signs it. That is more work than I wanted. It is also a door, and I can live with a door.',
          },
          next: 'what-counts',
        },
      ],
    },
    {
      id: 'override-pushback',
      topic: OVERRIDE,
      options: [
        {
          id: 'hold-nobody',
          label: 'Hold: no exceptions',
          detail: 'An exception path is how policies get talked out of.',
          reply: {
            speaker: 'devon',
            text: 'Then it is signed as written. I hope neither of us ever needs it to bend.',
          },
          next: 'what-counts',
        },
        {
          id: 'add-escalation',
          label: 'Add a path: the CTO decides, on a written request',
          detail:
            'The request states the risk, and the skipped fix is scheduled for the next sprint.',
          clause: ESCALATE_CLAUSE,
          terms: { override: 'escalate' },
          reply: {
            speaker: 'devon',
            text: 'That I can sign. A door with a price on it is still a door.',
          },
          next: 'what-counts',
        },
      ],
    },
    {
      id: 'what-counts',
      topic: WHAT_COUNTS,
      ask: {
        speaker: 'devon',
        text: 'Two things are coming that are not our bugs. Sprint 1 has the planned sign-in token rotation, which always costs a few minutes. And the partner schools’ roster webhooks belong to the partner. Do those spend my budget too?',
      },
      options: [
        {
          id: 'everything',
          label: 'Everything a user felt counts, whatever caused it',
          detail:
            'The budget measures what users lived through. The cause decides what gets fixed.',
          clause:
            'Every minute users could not use Notebooks counts against the budget, whatever caused it.',
          terms: { excluded: [] },
          reply: {
            speaker: 'devon',
            text: 'Even the partner’s outage? I do not control their webhooks, and neither do you. Why does my roadmap pay for someone else’s bad day? Convince me, or take the partner’s outages out.',
          },
          next: 'what-counts-pushback',
        },
        {
          id: 'exclude-maintenance',
          label: 'Planned maintenance does not count',
          detail: 'Announced work is left out of the budget. Everything else counts.',
          clause: 'Planned maintenance does not count against the budget. Everything else does.',
          terms: { excluded: ['maintenance'] },
          reply: {
            speaker: 'devon',
            text: 'Good. Planned work is planned. It should not be held against the roadmap.',
          },
          next: 'product-gets',
        },
        {
          id: 'exclude-both',
          label: 'Planned maintenance and dependency outages do not count',
          detail: 'The budget counts only what the team itself broke.',
          clause:
            'Planned maintenance and outages caused by a dependency do not count against the budget.',
          terms: { excluded: ['maintenance', 'dependency'] },
          reply: {
            speaker: 'devon',
            text: 'Then the budget only measures what the team itself broke. That feels fair to me.',
          },
          next: 'product-gets',
        },
      ],
    },
    {
      id: 'what-counts-pushback',
      topic: WHAT_COUNTS,
      options: [
        {
          id: 'hold-everything',
          label: 'Hold: it all counts',
          detail: 'The cause changes what we fix, not what users felt.',
          reply: {
            speaker: 'devon',
            text: 'A teacher who cannot open a notebook does not care whose webhook it was. All right. It all counts, and when the partner is the cause we fix how hard we lean on them.',
          },
          next: 'product-gets',
        },
        {
          id: 'concede-dependency',
          label: 'Take dependency outages out of the count',
          detail: 'A partner’s outage is left out. Planned maintenance still counts.',
          clause:
            'Outages caused by a dependency do not count against the budget. Everything else does, planned maintenance included.',
          terms: { excluded: ['dependency'] },
          reply: {
            speaker: 'devon',
            text: 'Thank you. That one I can explain to sales.',
          },
          next: 'product-gets',
        },
      ],
    },
    {
      id: 'product-gets',
      topic: PRODUCT_GETS,
      ask: {
        speaker: 'devon',
        text: 'So far this document tells me when I lose something. What do I get when there is budget left? If the answer is nothing, I am signing a list of ways to lose.',
      },
      options: [
        {
          id: 'nothing-extra',
          label: 'Nothing extra: staying inside the budget is the job',
          detail: 'The budget is a limit. Unspent budget is simply unspent.',
          clause: 'Unspent budget earns product nothing.',
          terms: { productGets: 'nothing' },
          reply: {
            speaker: 'devon',
            text: 'Then every clause here takes something from product and none gives anything back. I will sign what I have to. Do not expect me to defend this document the day it costs me a customer. Last chance to put something on my side of the page.',
          },
          next: 'product-gets-pushback',
        },
        {
          id: 'launch-freely',
          label: 'While budget is left, product launches at its own pace',
          detail: 'No reliability sign-off and no extra reviews while the budget is not spent.',
          clause: LAUNCH_FREELY_CLAUSE,
          terms: { productGets: 'launch-freely' },
          reply: {
            speaker: 'devon',
            text: 'So while there is budget you stay out of my way, and when it is spent I stay out of yours. That is a trade. I will hold up my end.',
          },
        },
        {
          id: 'spend-leftover',
          label: 'Budget left over is product’s to spend on a riskier launch',
          detail: 'SRE helps plan the risky launch instead of arguing against it.',
          clause:
            'Budget left over is there to be spent. Product can use it for a riskier launch, and SRE helps plan it.',
          terms: { productGets: 'spend-leftover' },
          reply: {
            speaker: 'devon',
            text: 'You are telling me to spend it? I expected you to hoard it. If SRE helps me take risks when we can afford them, I can stop when we cannot.',
          },
        },
      ],
    },
    {
      id: 'product-gets-pushback',
      topic: PRODUCT_GETS,
      options: [
        {
          id: 'hold-nothing',
          label: 'Hold: nothing extra',
          detail: 'Reliability is not a favor to be traded.',
          reply: {
            speaker: 'devon',
            text: 'Signed, then. It is your policy more than ours.',
          },
        },
        {
          id: 'offer-launch-freely',
          label: 'Offer: while budget is left, product launches at its own pace',
          detail: 'No reliability sign-off and no extra reviews while the budget is not spent.',
          clause: LAUNCH_FREELY_CLAUSE,
          terms: { productGets: 'launch-freely' },
          reply: {
            speaker: 'devon',
            text: 'That is a trade. I will hold up my end.',
          },
        },
      ],
    },
  ],
}

export const POLICY_NEGOTIATION: DecisionScenario = {
  id: 'policy-negotiation',
  title: 'Negotiate the error budget policy',
  turns: NOTEBOOKS_QUARTER_TURNS,
  turnUnit: 'sprint',
  luck: 'launch-or-fix',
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
  negotiation: NOTEBOOKS_POLICY_NEGOTIATION,
  cards: {},
  lines: {
    intro: {
      speaker: 'morgan',
      text: 'You are the SRE for Inkwell Notebooks, and Q3 starts Monday: six two-week sprints. The SLO is already set. What is not written yet is the error budget policy. Devon owns the product and has a full roadmap. Agree the four clauses with Devon now, while the budget is full and nobody is arguing about a launch. Then the quarter runs on what you both signed.',
    },
    signed: {
      speaker: 'morgan',
      text: 'That is the policy, signed by both of you before sprint 1. From here on you do not get to argue each sprint. The policy does the talking, and Devon acts on it.',
    },
    'ruling.clear': {
      speaker: 'devon',
      text: 'There is budget left, so the launch goes out.',
    },
    'ruling.clearOnPaper': {
      speaker: 'kai',
      text: 'By the policy’s count there is budget left, so nothing stops this launch. Count every minute users actually lost in the last 30 days and the budget is already spent.',
    },
    'ruling.noConsequence': {
      speaker: 'devon',
      text: 'The budget is spent. We reviewed the number together, as agreed, and nothing in the policy says stop. The launch goes out.',
    },
    'ruling.freezeHonored': {
      speaker: 'devon',
      text: 'The budget is spent, so this sprint goes to reliability work. That is the rule we wrote.',
    },
    'ruling.reliabilityFirst': {
      speaker: 'devon',
      text: 'The budget is spent, so the top reliability fix goes first this sprint, as agreed. Launches come back next sprint.',
    },
    'ruling.resumed': {
      speaker: 'devon',
      text: 'The fix went in last sprint, so the policy lets a launch go this sprint, even though the budget is still spent.',
    },
    'ruling.overriddenByProduct': {
      speaker: 'devon',
      text: 'The budget is spent, and Oakridge asked for the dashboard by name. The policy says the override is my call. I am using it, and it is recorded.',
    },
    'ruling.exceptionGranted': {
      speaker: 'devon',
      text: 'The budget is spent, so I sent the CTO a written request for the Oakridge demo, with the risk stated. I also said that this policy has only ever cost product. The CTO approved it once, with connection-pool hardening scheduled for next sprint.',
    },
    'ruling.exceptionWithdrawn': {
      speaker: 'devon',
      text: 'The budget is spent, and I started the request to the CTO for the Oakridge demo. Writing “connection pool at 85%, back-to-school next sprint” above my own name changed my mind. You have kept your side while there was budget, so I will keep mine: the dashboard slips a sprint, and I have told Oakridge why.',
    },
    'ruling.bypassed': {
      speaker: 'devon',
      text: 'The budget is spent and the policy gave me no way to ask, so I asked the CTO. The CTO never signed our document and said yes in two minutes, with no conditions. I did not want to go around you. I had nowhere else to go.',
    },
    'ruling.ignored': {
      speaker: 'morgan',
      text: 'The budget is still spent and the policy still says stop. But it bent last sprint and nothing bad happened, so this time nobody asked. The launch just went out.',
    },
    'ruling.imposedFreeze': {
      speaker: 'morgan',
      text: 'After the Oakridge breach the CTO ordered a full stop until the budget recovers. It is the freeze you wrote, arriving late and by order instead of by agreement.',
    },
    ship: {
      speaker: 'kai',
      text: 'The launch went out. Nothing beyond the usual release noise this sprint.',
    },
    fix: {
      speaker: 'kai',
      text: 'The reliability work landed. No launch this sprint, and nothing beyond background noise.',
    },
    override: {
      speaker: 'kai',
      text: 'A launch went out on a spent budget. Nothing large broke this sprint.',
    },
    'event.sso-token-blip': {
      speaker: 'kai',
      text: 'The planned sign-in token rotation kept users out for 16 minutes. They could not sign in, planned or not.',
    },
    'event.search-index-spike': {
      speaker: 'kai',
      text: 'A memory leak in the search index took Notebooks down for 30 minutes. With sprint 1’s sign-in rotation, users have now lost more than the 43.2 minutes the SLO allows in 30 days.',
    },
    'event.deploy-pressure-hiccup': {
      speaker: 'alex',
      text: 'The launch went out onto a connection pool nobody had hardened, and the release stalled for 14 minutes. Oakridge got its demo. It looked like getting away with it.',
    },
    'event.onboarding-pool-exhaustion': {
      speaker: 'taylor',
      text: 'Back-to-school onboarding exhausted the database connection pool. Notebooks was down for 75 minutes in the busiest week of the quarter, Oakridge’s SLA is breached, and support is taking cancellations.',
    },
    'event.onboarding-pool-exhaustion.mitigated': {
      speaker: 'kai',
      text: 'Back-to-school traffic arrived on schedule, and the hardened connection pool rode through it. The sprint spent on reliability just paid for itself.',
    },
    'event.partner-webhook-retry': {
      speaker: 'kai',
      text: 'The partner schools’ roster webhooks slowed down and retried in a storm: 24 minutes down. Their outage, our users. Circuit breakers on our side would have contained it.',
    },
    'event.partner-webhook-retry.mitigated': {
      speaker: 'kai',
      text: 'The partner webhooks retried in a storm, and the circuit breakers cut it off. No downtime.',
    },
    'event.quarter-end-cascade': {
      speaker: 'taylor',
      text: 'A quarter-end launch on a spent budget, with no circuit breakers, set off a 50-minute cascade. Oakridge’s SLA is breached again.',
    },
    'event.quarter-end-cascade.mitigated': {
      speaker: 'kai',
      text: 'The circuit breakers contained a messy quarter-end deploy before users noticed.',
    },
    'review.held': {
      speaker: 'morgan',
      text: 'The policy held. It stopped one launch, in sprint 3, and nobody argued about it that week, because the argument happened here, before the quarter. The pool was hardened in time for back-to-school. This is one acceptable agreement, not the only one: negotiate again and find another.',
    },
    'review.noConsequence': {
      speaker: 'morgan',
      text: 'The policy was followed to the letter all quarter, and it changed nothing. A budget with no consequence is a report. Every launch went out, the connection pool was never hardened, and the back-to-school surge found it.',
    },
    'review.bypassed': {
      speaker: 'morgan',
      text: 'The policy had no way to say yes, so its first real exception went around it. Once the CTO had overruled it with no conditions, it stopped being a rule anyone followed, until an outage brought it back by order. A policy too rigid to bend breaks, and the broken one protected nothing.',
    },
    'review.overriddenByProduct': {
      speaker: 'morgan',
      text: 'The policy had a consequence and an override that cost nothing to use, so it was used the first time a launch mattered. One sprint later the unhardened pool met back-to-school traffic. An override needs a price: someone else decides, the risk is in writing, and the skipped fix is scheduled.',
    },
    'review.exceptionGranted': {
      speaker: 'morgan',
      text: 'The override path worked as written: Devon asked, and the CTO decided. But the policy gave product nothing, so Devon had every reason to ask and the CTO had little reason to refuse. A policy only one side wants gets argued around, even through its own front door.',
    },
    'review.clearOnPaper': {
      speaker: 'morgan',
      text: 'Everyone followed the policy, and the policy was counting the wrong thing. By the count you agreed there was still budget in sprint 3, so the launch went out. The consequence arrived a sprint late, after the outage it was there to prevent. The budget has to measure what users lived through. The cause decides what you fix, not what you count.',
    },
  },
}
