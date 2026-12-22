import type { EngagementScenario } from '../types'

/**
 * Reliability for Everyone, module 8: Working with SRE (engagement models, on-call health, toil
 * as cost). Original Inkwell scenario; Google SRE books are linked only as reading.
 */
export const INKWELL_SRE_ENGAGEMENT: EngagementScenario = {
  id: 'inkwell-sre-engagement',
  title: 'Working with SRE at Inkwell',
  product: 'Inkwell Notebooks',
  description:
    'Three Inkwell teams want help from SRE next half-year, and SRE only has 4 capacity units to allocate. Match each team to the right engagement model, then read Billing & Checkout’s Q2 on-call health report and decide what to ask for and what to offer.',
  seed: 801,
  lines: [
    {
      speaker: 'morgan',
      text: 'We have 4 SRE capacity units for the next two quarters — enough for one embedded partnership plus one shared-platform onboarding, or two consulting reviews. We cannot embed an SRE on every team.',
    },
    {
      speaker: 'kai',
      text: 'Before asking SRE for headcount or alerts, look at the team’s real numbers: maturity, deploy cadence, pager load, and how many engineer-weeks disappear into repetitive manual work.',
    },
  ],
  sreCapacityUnits: 4,
  sreCapacityNote:
    'Inkwell’s SRE group has 4 capacity units available for H2. Embedded SRE costs 3 units, Consulting / review costs 2 units, Shared platform onboarding costs 1 unit, and Self-managed costs 0 units.',
  teams: [
    {
      id: 'billing-checkout',
      name: 'Billing & Checkout',
      service: 'Subscriptions, coupons, and school-district invoicing',
      request:
        'Engineering lead asks for an Embedded SRE; finance wonders if a cheaper 6-week Consulting review would be enough.',
      facts: {
        maturity: 'Mature (3+ years in production, strict Oakridge & Maplewood SLAs)',
        engineers: 8,
        deploysPerWeek: 12,
        pagesPerWeek: 9,
        outOfHoursPagesPerWeek: 5,
        toilPercent: 42,
        toilSummary:
          'Manual coupon invoice reconciliations, hand-babysitting payment webhook queues, and delicate database failover steps.',
      },
      bestModel: 'embedded',
      temptingMisfit: 'consulting',
      outcomes: {
        embedded: {
          fit: 'best',
          headline: 'Embedded SRE cuts toil in half and stabilizes district billing',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'An embedded SRE joins the Billing rotation, deletes noisy non-actionable pages, and pairs with product engineers to automate invoice reconciliation.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Automated webhook retries and safe database migrations drop weekly pages from 9 to ~2 and cut manual toil from 42% to ~18%, protecting all district renewals.',
          },
          endPagesPerWeekRange: [1.8, 2.4],
          endToilPercentRange: [16, 20],
          velocityEffect: 'Faster, safer billing releases',
          explanation:
            'Billing & Checkout is mature, revenue-critical, and drowning in stateful operational toil. It is the exact service where a dedicated Embedded SRE pays for itself by engineering down risk alongside the team.',
        },
        consulting: {
          fit: 'tempting-misfit',
          headline: 'Tempting misfit: great recommendations, nobody left with time to build them',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'A 6-week SRE consulting review produces a clear 14-point plan covering SLO alerts, webhook retries, and database guardrails — then SRE rotates off.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'With 42% of the week already eaten by manual toil and 9 pages/week, the 8 billing engineers only finish two minor items. Pages creep up to ~11/week and a renewal SLA nearly breaches.',
          },
          endPagesPerWeekRange: [10.4, 11.6],
          endToilPercentRange: [44, 48],
          velocityEffect: 'Roadmap stalled by firefighting',
          explanation:
            'Consulting looks tempting because it costs 2 units instead of 3, and it works well when a team has room to execute advice. Billing is too buried in active toil to carry out a review on its own — it needed embedded engineering help.',
        },
        platform: {
          fit: 'misfit',
          headline: 'Standard pipelines help deploys, but custom payment and database toil stays',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Billing moves its stateless API onto Inkwell’s shared Argh CD templates, cleaning up basic deploy scripts.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'The shared platform cannot solve custom payment-provider webhooks, coupon edge cases, or stateful billing database locks. Pages stay high at ~7/week and toil barely budges.',
          },
          endPagesPerWeekRange: [6.8, 7.6],
          endToilPercentRange: [35, 39],
          velocityEffect: 'Modest deploy relief, heavy pager drag',
          explanation:
            'A shared platform handles common deploy and monitoring plumbing, not domain-specific stateful payment and database failure modes. Billing needs embedded SRE depth.',
        },
        'self-managed': {
          fit: 'misfit',
          headline: 'Without SRE help, pager load and toil overwhelm the billing team',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Two senior engineers carry most of the night pages while manually reconciling district invoices every Friday.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Toil crosses 55%, one engineer transfers off the team, and a checkout outage breaches Oakridge’s quarterly SLA.',
          },
          endPagesPerWeekRange: [12.0, 13.5],
          endToilPercentRange: [54, 58],
          velocityEffect: 'Severe burnout and SLA breach',
          explanation:
            'Leaving a mature, revenue-critical service with 42% toil and 9 pages/week completely self-managed turns short-term SRE savings into burnout and lost customer trust.',
        },
      },
    },
    {
      id: 'notebooks-web',
      name: 'Notebooks Web & Search',
      service: 'Stateless editor frontend, API gateway, and search endpoints',
      request:
        'Product lead asks for an Embedded SRE because “we carry the most customer traffic and ship 16 times a week.”',
      facts: {
        maturity: 'Mature stateless web and API services (2+ years, steady customer traffic)',
        engineers: 10,
        deploysPerWeek: 16,
        pagesPerWeek: 4,
        outOfHoursPagesPerWeek: 1,
        toilPercent: 28,
        toilSummary:
          'Maintaining home-grown deploy scripts, hand-copying Grafauxna dashboards, and nursing inconsistent canary checks across 12 stateless services.',
      },
      bestModel: 'platform',
      temptingMisfit: 'embedded',
      outcomes: {
        platform: {
          fit: 'best',
          headline: 'Shared platform wipes out bespoke deploy scripts for just 1 SRE unit',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Notebooks Web & Search migrates its 12 stateless services onto Inkwell’s shared Argh CD canary pipelines and standard SLO dashboard templates.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Automated canary rollbacks catch bad releases before customers notice. Deploy toil drops from 28% to ~9%, pages fall under 2/week, and 10 engineers get back two full days a week for features.',
          },
          endPagesPerWeekRange: [1.3, 1.8],
          endToilPercentRange: [8, 11],
          velocityEffect: 'Higher deploy velocity with zero bespoke glue',
          explanation:
            'High traffic and frequent deploys on standard stateless services are the textbook case for a Shared Platform: SRE builds reliable pipelines and observability once, and the product team reuses them for 1 capacity unit.',
        },
        embedded: {
          fit: 'tempting-misfit',
          headline: 'Tempting misfit: expensive dedicated SRE hand-maintains standard web plumbing',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'An embedded SRE spends the quarter cleaning up custom deploy scripts that Inkwell’s shared platform already provides out of the box.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Pages drop, but you burned 3 of Inkwell’s 4 SRE capacity units on standard stateless services — starving Billing & Checkout of the deep stateful SRE help it actually needed.',
          },
          endPagesPerWeekRange: [1.8, 2.3],
          endToilPercentRange: [14, 18],
          velocityEffect: 'Good for Web, costly opportunity loss elsewhere',
          explanation:
            'High traffic alone does not justify an Embedded SRE. Because Web & Search runs standard stateless services whose pain is bespoke deploy glue, using 3 SRE units here wastes scarce capacity that the Shared Platform solves for 1 unit.',
        },
        consulting: {
          fit: 'misfit',
          headline: 'Consulting review advises adopting the shared platform anyway',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Two SREs spend 6 weeks auditing Web’s home-grown deploy scripts and dashboards, spending 2 capacity units.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'The review’s #1 recommendation is to stop maintaining custom scripts and move onto Inkwell’s shared platform — leaving the team wishing they had onboarded directly in Q1.',
          },
          endPagesPerWeekRange: [2.8, 3.4],
          endToilPercentRange: [21, 25],
          velocityEffect: 'Delayed payoff and double-spent SRE effort',
          explanation:
            'Paying 2 units for custom consulting on a problem the Shared Platform already solves costs twice as much SRE capacity and delays relief by a full quarter.',
        },
        'self-managed': {
          fit: 'misfit',
          headline: 'Home-grown scripts keep growing as the team adds more endpoints',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Engineers patch their own deploy scripts and dashboards by hand whenever a new web feature launches.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Manual glue work creeps past 34% of the team’s week and pages tick up to ~5/week as custom tooling drifts out of date.',
          },
          endPagesPerWeekRange: [4.8, 5.6],
          endToilPercentRange: [32, 36],
          velocityEffect: 'Slowly growing drag from bespoke tooling',
          explanation:
            'Web & Search can stay upright on its own, but ignoring Inkwell’s shared platform leaves 10 engineers quietly burning nearly a third of their time reinventing pipelines.',
        },
      },
    },
    {
      id: 'templates-beta',
      name: 'Classroom Templates Beta',
      service: 'New experimental lesson-template gallery for 200 pilot teachers',
      request:
        'Sales lead Jordan asks for a dedicated Embedded SRE “so the beta looks enterprise-ready from day one.”',
      facts: {
        maturity: 'Brand-new prototype (6 weeks old, 200 pilot users, no customer SLA yet)',
        engineers: 3,
        deploysPerWeek: 20,
        pagesPerWeek: 1,
        outOfHoursPagesPerWeek: 0,
        toilPercent: 8,
        toilSummary:
          'Occasional manual seed-data refresh during business hours; architecture changes every week as teacher feedback arrives.',
      },
      bestModel: 'self-managed',
      temptingMisfit: 'embedded',
      outcomes: {
        'self-managed': {
          fit: 'best',
          headline: 'Small team ships fast, validates the product, and saves SRE capacity',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'The 3 engineers iterate 20 times a week with zero handoffs, pivoting the template gallery twice based on pilot teacher interviews.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Operational load stays tiny (~1 business-hours page/week, ~9% toil). Once the beta wins paying districts next year, it can onboard cleanly onto the Shared Platform.',
          },
          endPagesPerWeekRange: [0.8, 1.2],
          endToilPercentRange: [8, 10],
          velocityEffect: 'Maximum learning and product iteration speed',
          explanation:
            'A 6-week-old, low-traffic prototype with no SLA and 8% toil should stay Self-managed. Saving SRE capacity until product-market fit arrives lets the beta move fast and keeps SRE focused on mature, high-risk systems.',
        },
        embedded: {
          fit: 'tempting-misfit',
          headline:
            'Tempting misfit: dedicated SRE hardens prototype code that gets deleted next week',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'An embedded SRE spends weeks writing production readiness checklists and multi-region failover configs for a 200-user pilot.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Half of those configs are thrown away when the team pivots the product, release speed drops in half, and 3 of Inkwell’s 4 SRE capacity units were spent protecting a low-traffic beta.',
          },
          endPagesPerWeekRange: [0.6, 1.0],
          endToilPercentRange: [12, 16],
          velocityEffect: 'Iteration slowed by premature production ceremonies',
          explanation:
            'Asking for a dedicated SRE on a brand-new, low-traffic service is one of the most common organizational misfits: it slows down early product discovery and consumes scarce SRE capacity needed by business-critical services.',
        },
        consulting: {
          fit: 'misfit',
          headline: 'Formal readiness review goes stale before the prototype stops changing',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'SRE spends 2 capacity units running a formal architecture and SLO review on a 6-week-old beta.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Two product pivots later, the data model and endpoints have changed completely — making the review notes obsolete while costing capacity another team needed.',
          },
          endPagesPerWeekRange: [0.9, 1.3],
          endToilPercentRange: [10, 13],
          velocityEffect: 'Review overhead with short-lived value',
          explanation:
            'Time-boxed consulting works best when a service’s design has settled enough for recommendations to last. A rapidly shifting beta should wait until usage and architecture stabilize.',
        },
        platform: {
          fit: 'misfit',
          headline: 'Early platform migration adds friction before product-market fit',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'The 3-engineer team pauses pilot experiments for three weeks to conform to full production platform templates and compliance gates.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Templates run cleanly, but the migration spent 1 SRE unit and slowed pilot discovery on a service that only had 1 business-hours page a week.',
          },
          endPagesPerWeekRange: [0.7, 1.1],
          endToilPercentRange: [9, 11],
          velocityEffect: 'Unnecessary setup delay during early discovery',
          explanation:
            'Shared Platform onboarding is great once a service graduates from pilot to steady traffic. Right now, keeping the 3-person beta Self-managed saves both SRE capacity and product discovery time.',
        },
      },
    },
  ],
  healthReport: {
    teamName: 'Billing & Checkout',
    periodLabel: 'Q2 (12 weeks)',
    weeksInPeriod: 12,
    teamEngineers: 8,
    totalEngineerWeeks: 96,
    costPerEngineerWeekUsd: 4000,
    toilCeilingPercent: 50,
    totalShifts: 12,
    pagesPerShift: 12,
    totalPages: 144,
    actionablePages: 48,
    nonActionablePages: 96,
    outOfHoursPages: 78,
    toilCategories: [
      {
        id: 'invoice-reconcile',
        label: 'Manual district invoice & coupon reconciliations',
        engineerWeeks: 22,
        description:
          'Hand-running billing fix scripts and verifying CSV totals every Friday before school-district billing runs.',
      },
      {
        id: 'webhook-queue',
        label: 'Hand-retrying stuck payment provider webhooks',
        engineerWeeks: 18,
        description:
          'Manually inspecting and replaying failed payment callbacks whenever the upstream gateway slows down.',
      },
      {
        id: 'deploy-babysit',
        label: 'Manual deploy and database-failover checklists',
        engineerWeeks: 12,
        description:
          'Clicking through multi-step release and lock checks by hand instead of automated canary gates.',
      },
      {
        id: 'noisy-pages',
        label: 'Sorting through non-actionable pages and false alarms',
        engineerWeeks: 8,
        description:
          'Waking up, checking dashboards, confirming nothing broke for customers, and closing transient alerts.',
      },
    ],
    rotation: [
      {
        id: 'alex',
        name: 'Alex Chen',
        role: 'Senior software engineer',
        shifts: 6,
        pages: 74,
        outOfHoursPages: 42,
        note: 'Took 50% of all shifts because teammates swap away tricky billing-database weeks.',
      },
      {
        id: 'sam',
        name: 'Sam Rivera',
        role: 'Software engineer',
        shifts: 3,
        pages: 34,
        outOfHoursPages: 17,
        note: 'Escalates complex payment-lock pages to Alex.',
      },
      {
        id: 'casey',
        name: 'Casey Park',
        role: 'Software engineer',
        shifts: 2,
        pages: 24,
        outOfHoursPages: 12,
        note: 'Swapped two shifts during the Q2 coupon launch.',
      },
      {
        id: 'devon',
        name: 'Devon Patel',
        role: 'Software engineer',
        shifts: 1,
        pages: 12,
        outOfHoursPages: 7,
        note: 'Still waiting on updated runbooks to join the full rotation.',
      },
    ],
    metrics: [
      {
        id: 'pages-per-shift',
        metric: 'Pages per weekly shift',
        actual: '12.0 pages / shift (144 total)',
        benchmark: '≤ 2 pages / shift',
        status: 'unhealthy',
        detail:
          'Six times the sustainable load, leaving engineers no recovery time to investigate or prevent repeat failures.',
      },
      {
        id: 'actionable-share',
        metric: 'Actionable pages',
        actual: '33% actionable (48 of 144) · 67% noise',
        benchmark: '≥ 80% actionable',
        status: 'unhealthy',
        detail:
          'Two out of every three pages (96 pages) required no human action — pure alert fatigue.',
      },
      {
        id: 'out-of-hours',
        metric: 'Out-of-hours share (nights & weekends)',
        actual: '54% out-of-hours (78 of 144 pages)',
        benchmark: '≤ 25% out-of-hours',
        status: 'unhealthy',
        detail: 'Over half of all pages hit during sleep or family time, driving rapid burnout.',
      },
      {
        id: 'toil-share',
        metric: 'Time spent on toil (vs. 50% ceiling)',
        actual: '62.5% toil (60 of 96 eng-weeks · $240,000)',
        benchmark: '≤ 50% ceiling (≤ 48 eng-weeks)',
        status: 'unhealthy',
        detail:
          'Exceeds the 50% operational ceiling by 12.5 percentage points ($48,000 above cap), crowding out product and reliability engineering.',
      },
      {
        id: 'rotation-balance',
        metric: 'Pager rotation balance',
        actual: 'Alex Chen carried 6 of 12 shifts (50%)',
        benchmark: '≤ 25% per engineer (≥ 6-person rotation)',
        status: 'unhealthy',
        detail:
          'One person carrying half the quarter creates an unsustainable hero dependency and a single point of failure.',
      },
    ],
  },
  responseOptions: [
    {
      id: 'ask-prune-alerts',
      side: 'ask',
      kind: 'helpful',
      label:
        'Delete or downgrade the 96 non-actionable pages to tickets, and page only on SLO burn',
      summary:
        'Keep the pager strictly for real customer-impacting incidents where a human must act now.',
      explanation:
        'Cutting the 67% non-actionable noise removes roughly 7–8 wasted pages per shift immediately, restoring sleep and making every remaining page worth trusting.',
      missHint:
        'Two-thirds of the pages (96 of 144) were non-actionable noise — look for an ask that cleans up noisy alerts.',
      pagesPerShiftReduction: 7.5,
      toilWeeksRecovered: 6,
      balancesRotation: false,
    },
    {
      id: 'ask-automate-toil',
      side: 'ask',
      kind: 'helpful',
      label:
        'Automate the top two toil drivers (invoice reconciliations and stuck payment webhooks)',
      summary:
        'Target the 40 engineer-weeks ($160,000/quarter) spent on repetitive manual scripts so toil drops well below the 50% ceiling.',
      explanation:
        'Treating toil as real money focuses engineering effort where it pays back fastest: automating those two loops recovers ~26 engineer-weeks ($104,000) every quarter going forward.',
      missHint:
        'Toil sits at 62.5% (60 engineer-weeks / $240,000), above the 50% ceiling — ask engineering to automate the biggest manual toil drivers.',
      pagesPerShiftReduction: 2.5,
      toilWeeksRecovered: 26,
      balancesRotation: false,
    },
    {
      id: 'ask-rebalance-rotation',
      side: 'ask',
      kind: 'helpful',
      label: 'Document billing runbooks and ramp the full team onto an even rotation',
      summary:
        'Shadow newer engineers and spread shifts evenly so no single person carries half the quarter.',
      explanation:
        'Sharing the database knowledge and onboarding all engineers onto the rotation brings maximum individual load down from 50% to ~17%, eliminating the single point of failure on Alex Chen.',
      missHint:
        'Alex Chen carried 6 of 12 shifts (50%) — ask for runbooks and rotation rebalancing so the load is shared safely.',
      pagesPerShiftReduction: 0,
      toilWeeksRecovered: 2,
      balancesRotation: true,
    },
    {
      id: 'ask-add-alert',
      side: 'ask',
      kind: 'harmful',
      trap: 'add-alert',
      label:
        'Add tighter CPU, memory, and queue-depth alerts so on-call catches billing issues sooner',
      summary: 'Lower alert thresholds on servers to give the team earlier warnings.',
      explanation:
        'Harmful: the team is already hit by 12 pages/shift with 67% non-actionable noise. Adding low-level server alerts multiplies false wake-ups at 3 a.m. and worsens alert fatigue without protecting customers.',
      pagesPerShiftPenalty: 4,
      toilWeeksPenalty: 5,
    },
    {
      id: 'ask-try-harder',
      side: 'ask',
      kind: 'harmful',
      trap: 'try-harder',
      label:
        'Ask the on-call team to try harder, stay sharper at night, and acknowledge pages faster',
      summary: 'Set a stricter personal response expectation for whoever holds the pager.',
      explanation:
        'Harmful: engineers getting paged 12 times a shift (54% out-of-hours) do not have a motivation problem — they have an overloaded system. Demanding extra effort without cutting noise or toil accelerates burnout and turnover.',
      pagesPerShiftPenalty: 0,
      toilWeeksPenalty: 3,
    },
    {
      id: 'offer-roadmap-capacity',
      side: 'offer',
      kind: 'helpful',
      label:
        'Protect dedicated roadmap capacity next quarter for toil automation and alert cleanup',
      summary:
        'Explicitly defer lower-priority features so engineers have funded time to eliminate the $240k/quarter toil drain.',
      explanation:
        'You cannot ask a team spending 62.5% of its week on manual toil to automate it in their spare time. Trading a slice of short-term feature scope buys back 30+ engineer-weeks every future quarter.',
      missHint:
        'Engineers spending 62.5% of their week on toil cannot fix it for free — offer protected roadmap capacity to fund the automation.',
      pagesPerShiftReduction: 0,
      toilWeeksRecovered: 0,
      balancesRotation: false,
    },
    {
      id: 'offer-error-budget-policy',
      side: 'offer',
      kind: 'helpful',
      label:
        'Co-sign an SLO and error budget policy — including pausing risky launches when toil stays above 50%',
      summary:
        'Give SRE and product a written agreement that shifts focus back to reliability whenever budgets or toil ceilings break.',
      explanation:
        'Offering a clear policy (including slowing launches or handing operational overflow back when toil breaches 50%) turns reliability into a shared partnership instead of a recurring argument.',
      missHint:
        'Healthy SRE partnerships need shared guardrails — offer a written SLO and error budget policy that honors the 50% toil ceiling.',
      pagesPerShiftReduction: 0,
      toilWeeksRecovered: 0,
      balancesRotation: false,
    },
    {
      id: 'offer-hire-hero',
      side: 'offer',
      kind: 'harmful',
      trap: 'hire-hero',
      label:
        'Give Alex Chen a hero bonus for taking 6 shifts and hire a dedicated night-shift firefighter',
      summary: 'Reward personal sacrifice and hire someone to absorb the late-night pages.',
      explanation:
        'Harmful: rewarding heroics hides broken alerts and $240k/quarter of manual toil behind personal burnout, entrenches a single point of failure, and fails the day your hero leaves.',
      pagesPerShiftPenalty: 1,
      toilWeeksPenalty: 4,
    },
    {
      id: 'offer-freeze-all-changes',
      side: 'offer',
      kind: 'harmful',
      trap: 'freeze-all',
      label: 'Offer to freeze every billing release indefinitely until pages drop to zero',
      summary: 'Stop all feature work permanently until no alert ever fires again.',
      explanation:
        'Harmful: chasing zero pages forever repeats the 100% reliability trap — it stalls customer revenue while manual Friday invoice runs and stuck webhooks keep generating toil even when zero code ships.',
      pagesPerShiftPenalty: 0,
      toilWeeksPenalty: 0,
    },
  ],
}
