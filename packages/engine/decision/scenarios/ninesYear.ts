import type { DecisionScenario } from '../types'

const CHANGE_MANAGEMENT = 'https://sre.google/sre-book/introduction/'
const MADE_UP = 'Inkwell is made up; a rough order of magnitude.'

export const NINES_YEAR: DecisionScenario = {
  id: 'nines-year',
  title: 'A year of nines',
  turns: 4,
  turnUnit: 'quarter',
  start: { level: '99' },
  levels: [
    {
      id: '99',
      label: '99%',
      target: 0.99,
      buys: 'One zone, fixes in business hours.',
      teamMonths: {
        value: 0,
        assumption: 'Where Inkwell Notebooks starts the year; nothing to build.',
      },
      runningCost: { value: 0, assumption: 'The baseline everything else is priced against.' },
      downtimeWithChange: {
        value: 1_296,
        assumption: 'A team running at 99% roughly spends its 90-day error budget (21.6 hours).',
      },
    },
    {
      id: '99.9',
      label: '99.9%',
      target: 0.999,
      buys: 'A second zone, automatic failover, an on-call rotation and burn-rate alerts.',
      teamMonths: { value: 3, assumption: `${MADE_UP} One full quarter of team capacity.` },
      runningCost: { value: 15_000, assumption: `${MADE_UP} $5k a month, billed quarterly.` },
      downtimeWithChange: {
        value: 129.6,
        assumption: 'A team running at 99.9% roughly spends its 90-day error budget.',
      },
    },
    {
      id: '99.99',
      label: '99.99%',
      target: 0.9999,
      buys: 'A second region, a database replica with tested failover, canary releases and 24/7 on-call.',
      teamMonths: { value: 3, assumption: `${MADE_UP} One full quarter of team capacity.` },
      runningCost: {
        value: 75_000,
        assumption: `${MADE_UP} $25k a month, five times the nine below, gentler than the "may cost 100 times" in SRE book ch. 3.`,
      },
      downtimeWithChange: {
        value: 12.96,
        assumption: 'A team running at 99.99% roughly spends its 90-day error budget.',
      },
    },
    {
      id: '99.999',
      label: '99.999%',
      target: 0.99999,
      buys: 'Active-active regions, a dedicated reliability team and regular failure drills.',
      teamMonths: { value: 6, assumption: `${MADE_UP} Two full quarters of team capacity.` },
      runningCost: {
        value: 600_000,
        assumption: `${MADE_UP} Eight times the nine below, still far gentler than the "may cost 100 times" in SRE book ch. 3.`,
      },
      downtimeWithChange: {
        value: 1.296,
        assumption: 'A team running at 99.999% roughly spends its 90-day error budget.',
      },
    },
    {
      id: '100',
      label: '100%',
      target: 1,
      buys: 'Everything above, plus no changes ever.',
      teamMonths: { value: 0, assumption: 'Takes the rest of the year: shipping stops.' },
      runningCost: {
        value: 600_000,
        assumption: 'The 99.999% setup; there is nothing more to buy.',
      },
      downtimeWithChange: {
        value: 1.296,
        assumption: 'The 99.999% setup underneath, which still fails sometimes.',
      },
      promise: true,
    },
  ],
  roadmap: [
    { id: 'offline-drafts', name: 'Offline drafts' },
    { id: 'team-templates', name: 'Team templates' },
    { id: 'school-sharing', name: 'School sharing' },
    { id: 'version-history', name: 'Version history' },
  ],
  economy: {
    subscribers: { value: 50_000, assumption: MADE_UP },
    price: { value: 30, assumption: `${MADE_UP} $10 a month, three months per quarter.` },
    otherCosts: {
      value: 1_335_000,
      assumption: `${MADE_UP} Leaves $165k a quarter before reliability spending (~11% margin).`,
    },
    visitsPerSubscriber: {
      value: 90,
      assumption: `${MADE_UP} 30 visits a month, three months per quarter.`,
    },
    featureLift: {
      value: 0.02,
      assumption: `${MADE_UP} Each quarterly release adds 2% to base subscription revenue from the next quarter.`,
    },
    cancelRate: {
      value: 0.05,
      assumption:
        'The weakest number in the model: we found no good public figure for how many people cancel after a failure.',
    },
    ownSideFailureRate: {
      value: 0.001,
      assumption:
        'Chosen inside the 0.01% to 1% background error rate of an ISP that SRE book ch. 3 gives.',
    },
    noChangeDowntimeShare: { value: 0.3, source: CHANGE_MANAGEMENT },
  },
  events: [
    {
      id: 'zone-outage',
      turn: 0,
      downtimeMinutes: {
        value: 300,
        assumption:
          'A five-hour power and network outage in one cloud zone; a second zone (99.9% and up) rides through it.',
      },
      mitigatedAtLevel: '99.9',
    },
    {
      id: 'region-outage',
      turn: 2,
      downtimeMinutes: {
        value: 360,
        assumption:
          'A six-hour cloud provider outage in one region; a second region (99.99% and up) rides through it.',
      },
      mitigatedAtLevel: '99.99',
    },
    {
      id: 'registrar-dns',
      turn: 3,
      downtimeMinutes: {
        value: 6,
        assumption:
          'A six-minute mistake at the domain registrar that no level of redundancy prevents.',
      },
    },
  ],
  contract: {
    id: 'maplewood-sla',
    name: 'Maplewood School District',
    startTurn: 1,
    slaTarget: 0.9995,
    revenuePerTurn: {
      value: 150_000,
      assumption: `${MADE_UP} $50k a month enterprise school contract starting in Quarter 2.`,
    },
    minLevel: '99.99',
  },
  lines: {
    intro: {
      speaker: 'morgan',
      text: 'You are running Inkwell Notebooks for the year, quarter by quarter. We start at 99% — one zone, business-hours fixes — which is cheap, and rough on customers. Starting in Quarter 2, Maplewood School District wants a $150k-a-quarter contract with a 99.95% SLA. Decide each quarter whether to ship a feature or buy reliability.',
    },
    ask: { speaker: 'morgan', text: 'What does the team work on this quarter?' },
    promiseWarning: {
      speaker: 'kai',
      text: 'A 100% promise leaves zero error budget. The only way never to break Notebooks with a change is never to ship anything for the rest of the year. And our domain registrar, our cloud provider and our customers’ Wi-Fi did not sign that promise. Still want to make it?',
    },
    frozenCard: {
      speaker: 'kai',
      text: 'Shipping is frozen. We promised 100%, and every release is a chance to break it.',
    },
    ship: {
      speaker: 'morgan',
      text: 'Released on schedule. Customers notice the new capability, and revenue rises from next quarter.',
    },
    buyNine: {
      speaker: 'kai',
      text: 'The new reliability level is live. That took the team’s capacity, so the roadmap waited this quarter.',
    },
    building: {
      speaker: 'kai',
      text: 'Still building the active-active setup. Nothing on the product roadmap moved this quarter.',
    },
    dropNine: {
      speaker: 'morgan',
      text: 'Stepped down a nine. Running cost drops from next quarter, though the quarters spent building it are gone.',
    },
    promised: {
      speaker: 'kai',
      text: 'Promised. We are paying for everything we can buy, and the roadmap is frozen for the rest of the year.',
    },
    frozen: {
      speaker: 'taylor',
      text: 'Schools keep asking when the next roadmap feature arrives. All I can tell them is that shipping is frozen.',
    },
    overBudget: {
      speaker: 'taylor',
      text: 'Notebooks was down longer than our error budget this quarter, and support heard about every minute.',
    },
    inkwellDominates: {
      speaker: 'taylor',
      text: 'Look at the two bars: our own outages hit far more visits than customers’ Wi-Fi this quarter, and subscribers are canceling.',
    },
    ownSideDominates: {
      speaker: 'kai',
      text: 'Look at the two bars. Customers’ own phones and Wi-Fi failed them more than ten times as often as Inkwell did.',
    },
    contractWon: {
      speaker: 'morgan',
      text: 'Maplewood School District signed on. Running at 99.99% gives us a real safety margin above their 99.95% SLA and brings in $150k a quarter.',
    },
    contractMissed: {
      speaker: 'morgan',
      text: 'Maplewood School District held off this quarter. Their contract requires a 99.95% SLA, and we cannot sign that while running below 99.99%.',
    },
    'event.zone-outage': {
      speaker: 'taylor',
      text: 'Our single cloud zone lost power for five hours this quarter. Running in one zone left Inkwell Notebooks down all afternoon, and cancellations spiked.',
    },
    'event.zone-outage.mitigated': {
      speaker: 'kai',
      text: 'One cloud zone went dark for five hours this quarter, and our new second zone picked up the traffic automatically. That first nine already paid off.',
    },
    'event.region-outage': {
      speaker: 'kai',
      text: 'Our cloud provider’s primary region went dark for six hours this quarter. Running in one region left Inkwell Notebooks down until it came back.',
    },
    'event.region-outage.mitigated': {
      speaker: 'kai',
      text: 'Our cloud provider’s primary region went dark for six hours this quarter. Traffic failed over to our second region, and customers barely noticed.',
    },
    'event.registrar-dns': {
      speaker: 'kai',
      text: 'A mistake at our domain registrar knocked Inkwell Notebooks off the internet for six minutes. No nine we can buy — not even a 100% promise — stops an outside failure.',
    },
    review: {
      speaker: 'morgan',
      text: 'One year done. Here is what your reliability choices bought, what they cost, and what customers actually noticed.',
    },
  },
  cards: {
    ship: {
      title: 'Ship the next feature',
      description: 'Revenue grows from next quarter. A quarter with a release in it is riskier.',
    },
    buyNine: {
      title: 'Buy the next nine',
      description:
        'The new target takes effect at once, and the team builds it instead of features. In real life the new nine arrives when the work is done.',
    },
    dropNine: {
      title: 'Drop a nine',
      description:
        'Step back down. Running cost falls from next quarter. Time already spent is gone.',
    },
    promise100: {
      title: 'Promise 100%',
      description: 'Never fail a visit. Kai has something to say first.',
    },
    hold: {
      title: 'Keep going',
      description: 'The team carries on with what it is doing.',
    },
  },
}
