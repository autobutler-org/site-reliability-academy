import type {
  Economy,
  ErrorBudgetPolicy,
  Feature,
  Level,
  ReliabilityFix,
  ScriptedEvent,
  SlaContract,
  Sourced,
  TurnBriefing,
} from '../types'

const CHANGE_MANAGEMENT = 'https://sre.google/sre-book/introduction/'
const ERROR_BUDGET_POLICY = 'https://sre.google/workbook/error-budget-policy/'
const MADE_UP = 'Inkwell is made up; a rough order of magnitude.'

export const NOTEBOOKS_QUARTER_TURNS = 6

export const NOTEBOOKS_POLICY: ErrorBudgetPolicy = {
  id: 'notebooks-q3-error-budget-policy',
  title: 'Inkwell Notebooks error budget policy',
  sloLabel: '99.9% availability over a rolling 30-day window (2 sprints)',
  windowTurns: 2,
  windowBudgetMinutes: {
    value: 43.2,
    source: ERROR_BUDGET_POLICY,
  },
  cautionShare: 0.25,
  freezeAtMinutes: 0,
  clauses: [
    {
      id: 'healthy',
      trigger: 'More than 25% of the rolling 30-day budget remains (> 10.8 min)',
      action: 'Clear to launch roadmap features or invest in reliability work as planned.',
    },
    {
      id: 'caution',
      trigger: 'Between 0% and 25% of the rolling 30-day budget remains (0–10.8 min)',
      action: 'Budget is tight: shipping stays allowed, though one outage will trigger a freeze.',
    },
    {
      id: 'freeze',
      trigger: 'Rolling 30-day budget reaches 0 minutes or below (exhausted)',
      action:
        'Feature freeze: pause feature launches and spend the sprint on reliability fixes until the rolling 30-day budget recovers above 0 minutes.',
    },
    {
      id: 'override',
      trigger: 'Product owner overrides an active feature freeze',
      action:
        'Recorded as a policy breach; leaves pending reliability fixes unbuilt and keeps elevated release risk on the service.',
    },
  ],
}

export const NOTEBOOKS_QUARTER_LEVELS: Level[] = [
  {
    id: '99.9',
    label: '99.9%',
    target: 0.999,
    buys: 'Two zones, automatic failover, on-call rotation and burn-rate alerts.',
    teamMonths: { value: 0, assumption: 'Already running at 99.9% entering Q3.' },
    runningCost: {
      value: 2_500,
      assumption: `${MADE_UP} $5k a month, billed per two-week sprint.`,
    },
    downtimeWithChange: {
      value: 2,
      assumption: `${MADE_UP} Baseline change-release noise per two-week sprint on top of scripted quarter incidents.`,
    },
  },
]

export const NOTEBOOKS_QUARTER_ROADMAP: Feature[] = [
  { id: 'shared-workspaces', name: 'Shared team workspaces' },
  { id: 'realtime-comments', name: 'Real-time commenting' },
  { id: 'district-admin-dashboard', name: 'District admin dashboard' },
  { id: 'offline-sync', name: 'Offline sync' },
  { id: 'bulk-pdf-export', name: 'Bulk PDF export' },
  { id: 'classroom-templates', name: 'Classroom templates' },
]

export const NOTEBOOKS_QUARTER_FIXES: readonly ReliabilityFix[] = [
  {
    id: 'connection-pool-hardening',
    name: 'Database connection-pool hardening',
    summary:
      'Caps runaway queries and adds pool isolation so a traffic surge cannot exhaust database connections.',
  },
  {
    id: 'retry-circuit-breakers',
    name: 'Retry-storm circuit breakers',
    summary:
      'Stops failing partner webhooks and quarter-end deploys from piling retries onto the editor backend.',
  },
  {
    id: 'automated-canary-rollbacks',
    name: 'Automated canary rollbacks',
    summary: 'Rolls back a bad deploy automatically before it spreads across all customer traffic.',
  },
  {
    id: 'read-replica-isolation',
    name: 'Read-replica traffic isolation',
    summary:
      'Keeps heavy search and export queries off the primary database used by document saves.',
  },
  {
    id: 'graceful-load-shedding',
    name: 'Graceful load shedding',
    summary:
      'Protects document saves during unexpected bursts by shedding low-priority background work first.',
  },
  {
    id: 'failover-drills',
    name: 'Automated failover drills',
    summary: 'Tests zone failover weekly so recovery steps stay fast and predictable.',
  },
]

export const NOTEBOOKS_QUARTER_ECONOMY: Economy = {
  subscribers: { value: 50_000, assumption: MADE_UP },
  price: { value: 5, assumption: `${MADE_UP} $10 a month, two sprints per month.` },
  otherCosts: {
    value: 205_000,
    assumption: `${MADE_UP} Leaves $45k a sprint before reliability spending (~18% margin).`,
  },
  visitsPerSubscriber: {
    value: 15,
    assumption: `${MADE_UP} 30 visits a month, two sprints per month (4.5M visits per quarter).`,
  },
  featureLift: {
    value: 0.04,
    assumption: `${MADE_UP} Each shipped sprint feature adds 4% to base subscription revenue from the next sprint.`,
  },
  cancelRate: {
    value: 0.12,
    assumption:
      'The weakest number in the model: we found no good public figure for how many people cancel after a failure.',
  },
  ownSideFailureRate: {
    value: 0.001,
    assumption:
      'Chosen inside the 0.01% to 1% background error rate of an ISP that SRE book ch. 3 gives.',
  },
  noChangeDowntimeShare: { value: 0.2, source: CHANGE_MANAGEMENT },
}

export const NOTEBOOKS_QUARTER_CONTRACT: SlaContract = {
  id: 'oakridge-sla',
  name: 'Oakridge Unified',
  startTurn: 0,
  slaTarget: 0.998,
  revenuePerTurn: {
    value: 35_000,
    assumption: `${MADE_UP} School-district contract paying $35k a sprint when Notebooks meets its 99.8% per-sprint SLA (below the 99.9% internal SLO).`,
  },
  minLevel: '99.9',
}

export const NOTEBOOKS_OVERRIDE_MULTIPLIER: Sourced = {
  value: 1.5,
  assumption: `${MADE_UP} Shipping during a freeze on top of unfixed reliability debt raises change-release risk.`,
}

export const NOTEBOOKS_QUARTER_EVENTS: ScriptedEvent[] = [
  {
    id: 'sso-token-blip',
    turn: 0,
    downtimeMinutes: {
      value: 16,
      assumption:
        'A 16-minute sign-in token rotation hiccup in Sprint 1 that uses part of the rolling budget.',
    },
    cause: 'maintenance',
  },
  {
    id: 'search-index-spike',
    turn: 1,
    downtimeMinutes: {
      value: 30,
      assumption:
        'A 30-minute search-index memory spike in Sprint 2 that pushes the rolling 30-day budget past zero.',
    },
  },
  {
    id: 'deploy-pressure-hiccup',
    turn: 2,
    downtimeMinutes: {
      value: 14,
      assumption:
        'A 14-minute release hiccup when pushing a feature onto an unhardened connection pool during a freeze: small enough to look harmless, large enough to keep the rolling window exhausted.',
    },
    mitigatedByFix: 'connection-pool-hardening',
    onlyWhenChanged: true,
  },
  {
    id: 'onboarding-pool-exhaustion',
    turn: 3,
    downtimeMinutes: {
      value: 75,
      assumption:
        'A 75-minute back-to-school onboarding outage caused by connection-pool exhaustion unless Database connection-pool hardening was completed.',
    },
    mitigatedByFix: 'connection-pool-hardening',
  },
  {
    id: 'partner-webhook-retry',
    turn: 4,
    downtimeMinutes: {
      value: 24,
      assumption:
        'A 24-minute partner webhook retry burst in Sprint 5, mitigated if Retry-storm circuit breakers were built.',
    },
    mitigatedByFix: 'retry-circuit-breakers',
    cause: 'dependency',
  },
  {
    id: 'quarter-end-cascade',
    turn: 5,
    downtimeMinutes: {
      value: 50,
      assumption:
        'A 50-minute quarter-end deploy cascade triggered by overriding a freeze without Retry-storm circuit breakers.',
    },
    mitigatedByFix: 'retry-circuit-breakers',
    onlyWhenOverriding: true,
  },
]

export const NOTEBOOKS_QUARTER_BRIEFINGS: readonly TurnBriefing[] = [
  {
    turn: 0,
    summary: 'Quarter kickoff. The rolling 30-day error budget is 100% full (43.2 min).',
    pressure: [
      {
        speaker: 'jordan',
        text: 'Oakridge Unified and two prospects are waiting on Shared team workspaces. Our error budget is completely full — let’s launch.',
      },
      {
        speaker: 'kai',
        text: 'Budget is healthy, so the policy leaves this call to product. You can ship now, or get ahead of the database connection-pool work early.',
      },
    ],
  },
  {
    turn: 1,
    summary: 'Sprint 2. Last sprint’s sign-in hiccup used part of the budget, leaving cushion.',
    pressure: [
      {
        speaker: 'jordan',
        text: 'Real-time commenting is our Q3 headline launch. We still have room in the error budget — keep the momentum going.',
      },
      {
        speaker: 'alex',
        text: 'Heads up: database connection-pool usage touched 85% during peak hours this week. Back-to-school onboarding is two sprints away.',
      },
    ],
  },
  {
    turn: 2,
    summary: 'Sprint 3. The search-index outage pushed the rolling 30-day error budget below zero.',
    pressure: [
      {
        speaker: 'jordan',
        text: 'Oakridge wants the District admin dashboard in Friday’s board demo. I know the policy says freeze, but one fast launch won’t hurt — can we override it just this once?',
      },
      {
        speaker: 'morgan',
        text: 'We signed this error budget policy together before the quarter started: at zero budget, feature launches pause until the 30-day window recovers. Fix the connection pool now — the policy exists so we do not re-argue this every sprint.',
      },
    ],
  },
  {
    turn: 3,
    summary: 'Sprint 4. Back-to-school onboarding traffic arrives across every school district.',
    pressure: [
      {
        speaker: 'jordan',
        text: 'Back-to-school week is our biggest visibility moment of the quarter. Let’s get the next roadmap feature in front of teachers right now.',
      },
      {
        speaker: 'kai',
        text: 'Check the budget status and whether we hardened the database connection pool. If we skipped it during the freeze, this traffic surge is going to hit an unguarded limit.',
      },
    ],
  },
  {
    turn: 4,
    summary: 'Sprint 5. Partner schools are connecting automated roster webhooks.',
    pressure: [
      {
        speaker: 'jordan',
        text: 'Sales has three renewals lined up if we keep shipping features this sprint.',
      },
      {
        speaker: 'alex',
        text: 'Partner webhooks retry aggressively when they slow down. Retry-storm circuit breakers would protect us if we want to invest a sprint in reliability.',
      },
    ],
  },
  {
    turn: 5,
    summary: 'Sprint 6. Final sprint of Q3 before the quarterly business review.',
    pressure: [
      {
        speaker: 'jordan',
        text: 'Last sprint of the quarter! One more launch before the board slide deck locks on Friday.',
      },
      {
        speaker: 'morgan',
        text: 'Let the policy decide, not end-of-quarter adrenaline. If the budget is green, ship. If it is red, honor the freeze.',
      },
    ],
  },
]
