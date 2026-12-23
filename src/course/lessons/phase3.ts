import type { RubricItem, SimulationLesson } from '../types'
import ALERTING_ON_SLOS_BRIEF from './briefs/alerting-on-slos.md?raw'
import SLI_TO_SLO_TARGET_BRIEF from './briefs/sli-to-slo-target.md?raw'
import SLIS_FROM_USER_JOURNEYS_BRIEF from './briefs/slis-from-user-journeys.md?raw'
import ALERTING_ON_SLOS_NOTES from './notes/alerting-on-slos.md?raw'
import SLI_TO_SLO_TARGET_NOTES from './notes/sli-to-slo-target.md?raw'
import SLIS_FROM_USER_JOURNEYS_NOTES from './notes/slis-from-user-journeys.md?raw'

const ART_OF_SLOS = {
  title: 'The Art of SLOs (Google SRE Classroom)',
  href: 'https://sre.google/resources/practices-and-processes/art-of-slos/',
}

/** The seven checks of docs/rubrics/sli-specification.md, in its order. */
export const SLI_SPECIFICATION_RUBRIC: readonly RubricItem[] = [
  {
    id: 'journey-named',
    check: 'Does each specification name its user journey and who the user is?',
    yesWhen:
      'All four Inkwell Publish journeys have one: a reader opening a page, a writer opening the editor, a subscriber reading their feed, and a writer checking their earnings.',
  },
  {
    id: 'good-over-valid',
    check: 'Is each one a proportion of good events over valid events?',
    yesWhen:
      'Each reads "the proportion of valid … that …", and the implementation says which events are valid and what makes one good. None is an average, a count or a machine number such as CPU.',
  },
  {
    id: 'type-fits',
    check: 'Does each one say which type of SLI it is?',
    yesWhen:
      'Each is labeled availability, latency, freshness or correctness, and the label matches how that journey’s users were hurt last month.',
  },
  {
    id: 'threshold-stated',
    check: 'Does every latency and freshness SLI state its threshold as a number?',
    yesWhen:
      'The editor SLI says how many seconds to a usable editor, and the feed SLI says how many minutes behind is too old.',
  },
  {
    id: 'request-or-window',
    check: 'Does each one say whether it counts requests or windows of time?',
    yesWhen:
      'Each implementation names its events (page requests, editor opens, feed requests, or minutes), and a window-based one gives the length of the window.',
  },
  {
    id: 'where-measured',
    check: 'Does each implementation say where it is measured, and from what data?',
    yesWhen:
      'Each names one measuring point (client, load balancer, server or synthetic probe) and the log, counter or report the numbers come from.',
  },
  {
    id: 'what-it-misses',
    check: 'Does each one name a failure it cannot see?',
    yesWhen:
      'Each has one concrete failure its measuring point would not count, and what would catch it (a second SLI, a probe, an alert).',
  },
]

export const SLIS_FROM_USER_JOURNEYS: SimulationLesson = {
  id: 'slis-from-user-journeys',
  title: 'SLIs from user journeys',
  summary:
    'For four user journeys of one product, choose the type of SLI, whether it counts requests or windows of time, and where to measure it, then see which of last month’s failures each choice would have missed. Leave with SLI specifications written in the Art of SLOs form.',
  brief: SLIS_FROM_USER_JOURNEYS_BRIEF,
  notes: SLIS_FROM_USER_JOURNEYS_NOTES,
  do: {
    kind: 'simulation',
    tool: 'journeys',
    scenario: 'publish-sli-specs',
    summary:
      'Four journeys, three choices each. Read how the journey is served and what went wrong with it last month before you choose. A wrong choice costs nothing and says why. There is no clock, and your choices are kept while this page is open.',
  },
  check: [
    {
      id: 'four-sli-types',
      text: 'Tell availability, latency, freshness and correctness apart, with a failure that only one of them counts',
      from: 'publish-sli-specs/currency-rounding',
    },
    {
      id: 'why-server-reads-zero',
      text: 'Explain why a server’s own error count can read zero while the load balancer turns every user away',
      from: 'publish-sli-specs/no-healthy-upstream',
    },
    {
      id: 'when-only-the-client-knows',
      text: 'Say when only the client can time a journey, and which users a client-side measurement never hears from',
      from: 'publish-sli-specs/heavy-bundle',
    },
    {
      id: 'what-a-probe-cannot-see',
      text: 'Say what a synthetic probe sees that real traffic cannot show, and why it misses a failure that hits only some users',
      from: 'publish-sli-specs/stuck-partition',
    },
    {
      id: 'request-or-window',
      text: 'Choose between a request-based and a window-based SLI for a journey, and explain why a probe’s results are counted as windows',
      from: 'publish-sli-specs/window-based',
    },
    {
      id: 'specification-and-implementation',
      text: 'Write an SLI specification and its implementation for a journey, and name one failure the implementation cannot see',
      from: 'publish-sli-specs/goal',
    },
  ],
  keep: {
    title: 'SLI specifications',
    description:
      'Away from this page, on paper or in a text file, write an SLI for each of Inkwell Publish’s four journeys in the form from the notes above: journey, specification, implementation, and what it misses. Write them from memory and your notes, in your own words, with your own thresholds. Then score them against the seven checks below. There is no pass mark: each "no" names what to add, and the specifications are finished when all seven are yes.',
    rubric: SLI_SPECIFICATION_RUBRIC,
  },
  reading: [
    {
      ...ART_OF_SLOS,
      note: 'the workshop this exercise is adapted from: its handbook has the SLI menu and the specification form (CC BY 4.0)',
    },
    {
      title: 'The Site Reliability Workbook, chapter 2: Implementing SLOs',
      href: 'https://sre.google/workbook/implementing-slos/',
      note: 'specification versus implementation, and the four sources an SLI can be measured from',
    },
    {
      title: 'Google Cloud: Concepts in service monitoring',
      href: 'https://docs.cloud.google.com/stackdriver/docs/solutions/slo-monitoring',
      note: 'where the terms request-based and windows-based come from, and how each is computed',
    },
  ],
}

export const SLI_TO_SLO_TARGET: SimulationLesson = {
  id: 'sli-to-slo-target',
  title: 'From an SLI to a target',
  summary:
    'Carry the page-availability SLI into the SLO workbench, replay last month against a ladder of targets, and find the tightest one the product would have met. Leave able to say what a target costs and why the first one comes from history.',
  brief: SLI_TO_SLO_TARGET_BRIEF,
  notes: SLI_TO_SLO_TARGET_NOTES,
  do: {
    kind: 'simulation',
    tool: 'slo',
    scenario: 'publish-pages-target',
    summary:
      'One SLI, one month, seven candidate targets. Replay the month at the target sales was asked for, then find the tightest target it would have met and check your answer.',
  },
  check: [
    {
      id: 'target-to-budget',
      text: 'Turn a target and a month of traffic into an error budget, in failed requests',
      from: 'publish-pages-target/target',
    },
    {
      id: 'quiet-failure-costs-more',
      text: 'Compare what a short full outage and a day of 2% failures each cost the budget, and say which one nobody was paged for',
      from: 'publish-pages-target/long-threads-fail',
    },
    {
      id: 'why-history-first',
      text: 'Explain why the first target for a service comes from what it has already done, not from what customers ask for',
      from: 'publish-pages-target/goal',
    },
    {
      id: 'tightest-is-not-safest',
      text: 'Say why the tightest target one month met is a risky promise, and what you would look at before choosing it',
      from: 'publish-pages-target/no-healthy-upstream',
    },
  ],
  reading: [
    {
      title: 'The Site Reliability Workbook, chapter 2: Implementing SLOs',
      href: 'https://sre.google/workbook/implementing-slos/',
      note: 'choosing a first target from historical performance, and when to change it',
    },
    {
      title: 'The Site Reliability Workbook, chapter 3: SLO Engineering Case Studies',
      href: 'https://sre.google/workbook/slo-engineering-case-studies/',
      note: 'two teams setting their first SLOs, and what they changed after living with them',
    },
    {
      ...ART_OF_SLOS,
      note: 'the workshop’s last step, from SLIs to SLOs, with worked examples and their reasoning (CC BY 4.0)',
    },
  ],
}

/** The seven checks of docs/rubrics/alert-rules.md, in its order. */
export const ALERT_RULES_RUBRIC: readonly RubricItem[] = [
  {
    id: 'slo-named',
    check: 'Does the rule set name the product, SLI, SLO target, and window it alerts on?',
    yesWhen:
      'It names Inkwell Publish, the load-balancer page-availability SLI, the 99.8% target, and the 30-day window so every burn rate has a concrete error-rate meaning.',
  },
  {
    id: 'burn-rate-and-windows',
    check: 'Does every rule state its burn-rate threshold, long window, and short window?',
    yesWhen:
      'Every rule lists a burn-rate multiple, a long window, and a strictly shorter confirmation window — no single-window paging rule.',
  },
  {
    id: 'budget-math',
    check: 'Does every rule show the share of the 30-day error budget it spends before firing?',
    yesWhen:
      'Each rule states the percentage of the 30-day error budget consumed across its long window (for example, 2% for 1 hr at 14.4×, 5% for 6 hr at 6×, or 10% for 3 days at 1×).',
  },
  {
    id: 'fast-and-slow-covered',
    check: 'Do the paging rules cover both a sudden outage and a multi-hour slow burn?',
    yesWhen:
      'At least one fast-burn paging rule catches a hard outage in minutes and one slower paging rule catches a sustained multi-hour leak before it drains a large share of the budget.',
  },
  {
    id: 'severity-split',
    check:
      'Does every rule state its severity, with paging reserved for urgent burns and tickets for slow ones?',
    yesWhen:
      'Every rule is labeled `page` or `ticket`, urgent burns wake on-call, and a multi-day gentle burn routes to a business-hours ticket.',
  },
  {
    id: 'blip-and-reset-safe',
    check: 'Are the windows chosen to ignore self-healing blips and clear promptly after recovery?',
    yesWhen:
      'Each paging rule uses a long window of at least 1 hour to filter 5-minute blips and a short window near 1/12 of the long window so alerts clear minutes after recovery.',
  },
  {
    id: 'action-and-scope',
    check:
      'Does each paging rule say what an on-call responder checks first, and note what waits for the local lab?',
    yesWhen:
      'Each paging rule names a concrete first diagnostic check, and the sheet notes that PromQL/Alertmanager rules and the service dashboard belong to the local-lab half of week 13.',
  },
]

export const ALERTING_ON_SLOS: SimulationLesson = {
  id: 'alerting-on-slos',
  title: 'Burn-rate alerting',
  summary:
    'Tune alerts against a month of Inkwell Publish traffic, moving from a raw error-rate threshold to one burn-rate window to a multi-window, multi-burn-rate rule set. Leave with a written set of alert rules for Publish’s page-availability SLO, scored against a rubric.',
  brief: ALERTING_ON_SLOS_BRIEF,
  notes: ALERTING_ON_SLOS_NOTES,
  do: {
    kind: 'simulation',
    tool: 'burnrate',
    scenario: 'publish-alert-tuning',
    summary:
      'Three steps over the same 30-day Inkwell Publish replay (99.8% page availability). Replay the starting rule at each step to see how it fails, tune the rules until the step goal passes, and finish with a multi-window, multi-burn-rate set that catches everything real with the fewest pages.',
  },
  check: [
    {
      id: 'why-pages-must-be-actionable',
      text: 'Explain why every paging alert must be actionable and symptom-based, and why noisy alerts cause real outages to be missed',
      from: 'publish-alert-tuning/edge-retry-blip',
    },
    {
      id: 'burn-rate-to-budget',
      text: 'Convert a burn-rate threshold and long window into the share of a 30-day error budget spent before the alert fires',
      from: 'publish-alert-tuning/publish-single-threshold',
    },
    {
      id: 'why-short-window-fixes-reset',
      text: 'Explain why a single long-window burn-rate alert is slow to reset after an outage ends, and how a short confirmation window fixes that',
      from: 'publish-alert-tuning/publish-single-window',
    },
    {
      id: 'fast-and-slow-pair',
      text: 'Explain why catching both a 25-minute hard outage quickly and an 18-hour slow burn before it drains the budget takes more than one burn-rate rule',
      from: 'publish-alert-tuning/long-thread-slow-burn',
    },
    {
      id: 'page-versus-ticket',
      text: 'Decide which burn-rate rules should wake on-call as a page and which belong in a business-hours ticket, and say what belongs on the service dashboard they open',
      from: 'publish-alert-tuning/keep',
    },
  ],
  keep: {
    title: 'Alert rules (browser half)',
    description:
      'Away from this page, on paper or in a text file, write down the alert rule set you ended with for Inkwell Publish’s 99.8% page-availability SLO: burn rate, long window, short window, budget consumed, severity (page or ticket), and first check for each rule. Real PromQL rules and the service dashboard come in the local-lab half of week 13. Score your written rules against the seven checks below.',
    rubric: ALERT_RULES_RUBRIC,
  },
  reading: [
    {
      title: 'The Site Reliability Workbook, chapter 5: Alerting on SLOs',
      href: 'https://sre.google/workbook/alerting-on-slos/',
      note: 'the progression from raw error-rate thresholds to multi-window, multi-burn-rate alerting and ticket-severity rules',
    },
    {
      title: 'Site Reliability Engineering, chapter 6: Monitoring Distributed Systems',
      href: 'https://sre.google/sre-book/monitoring-distributed-systems/',
      note: 'symptom-based alerting, why pages must be urgent and actionable, and keeping pager load sustainable',
    },
    {
      title: 'The Site Reliability Workbook, chapter 8: On-Call',
      href: 'https://sre.google/workbook/on-call/',
      note: 'how alert quality and page load per shift determine whether an on-call rotation stays healthy',
    },
  ],
}

export const PHASE_3_LESSONS = [SLIS_FROM_USER_JOURNEYS, SLI_TO_SLO_TARGET, ALERTING_ON_SLOS]
