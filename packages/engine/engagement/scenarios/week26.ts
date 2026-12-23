import type { WiderJobScenario } from '../widerJobTypes'

/**
 * Practitioner week 26: The wider job — SRE-lead engagement decisions (with team health and
 * pager hand-back) and a production readiness review (PRR) on Inkwell Gradebook Sync.
 * Original Inkwell scenario; Google SRE books are linked only as reading.
 */
export const INKWELL_WIDER_JOB: WiderJobScenario = {
  id: 'inkwell-wider-job',
  title: 'The wider job at Inkwell: SRE engagement and readiness review',
  product: 'Inkwell Gradebook Sync',
  description:
    'Step into the SRE lead’s seat for half-year intake across four Inkwell services — inspecting SLOs, measured toil, pager load, and hand-back readiness while protecting SRE team health — then run a production readiness review on Inkwell Gradebook Sync before its fall launch.',
  seed: 2601,
  lines: [
    {
      speaker: 'morgan',
      text: 'Four teams want SRE time next half-year, and our six-person SRE team has 6 sustainable capacity units. Saying yes to everyone will not make Inkwell more reliable — it will push our own toil past 50% and burn the team out by Q2.',
    },
    {
      speaker: 'kai',
      text: 'Check what a manager’s summary leaves out: whether the team actually has SLOs, whether toil is measured, what the pager load per engineer looks like, and whether developers can take the pager back. Then review Gradebook Sync’s launch dossier — watch closely for security gaps that are reliability outages on a timer.',
    },
  ],
  sreCapacityUnits: 6,
  sreToilCeilingPercent: 50,
  sreCapacityNote:
    'Your SRE group has 6 sustainable capacity units for H2 (50% operational toil ceiling). You can still submit an over-committed plan above 6 units to see what happens to SRE team health in Q1 and Q2.',
  requests: [
    {
      id: 'ledger-billing',
      name: 'District Billing & Ledger',
      service: 'Stateful invoice settlement, payment webhooks, and ledger reconciliation',
      request:
        'Billing asks for an Embedded SRE for two quarters to automate stateful ledger failovers and cut their 46% toil in half.',
      diagnostics: {
        maturity: 'Mature revenue-critical service (3+ years, Oakridge & Maplewood SLAs)',
        engineers: 6,
        currentlyPagedBySre: false,
        sloStatus: 'defined',
        sloDetail:
          '99.95% settlement availability and 99.9% webhook delivery SLOs, with a co-signed error budget policy.',
        toilMeasured: true,
        toilPercent: 46,
        toilDetail:
          'Measured at 38 eng-wks/quarter: manual payment-lock failovers, invoice reconciliation scripts, and stateful DB migrations.',
        pagesPerEngineerPerShift: 6.5,
        outOfHoursPercent: 48,
        rotationSize: 6,
        handBackReady: true,
        handBackDetail:
          'Product engineers already run primary on-call, honor error-budget freezes, and funded 30% roadmap time to pair on automation.',
      },
      bestModel: 'embedded',
      temptingMisfit: 'consulting',
      outcomes: {
        embedded: {
          fit: 'best',
          headline: 'Embedded SRE pairs with Billing to cut stateful toil below 20%',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'An embedded SRE joins Billing’s rotation, trims noisy database lock alerts, and pairs with product engineers to automate payment webhook recovery.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Automated failover checks and idempotent reconciliation jobs drop pager load from 6.5 to ~2.0 pages/shift and cut toil from 46% to ~19%, leaving Billing healthy and self-sustaining.',
          },
          endPagesPerEngineerRange: [1.7, 2.2],
          endToilPercentRange: [17, 21],
          sreToilImpact: 6,
          srePagesImpact: 0.5,
          explanation:
            'District Billing & Ledger meets every SRE entry bar — defined SLOs, measured toil near 50%, deep stateful failure modes, and a partner team committed to co-owning the pager. It is the right place to invest 3 Embedded SRE units.',
        },
        consulting: {
          fit: 'tempting-misfit',
          headline: 'Tempting misfit: sharp recommendations, no bandwidth left to build them',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'SRE spends 6 weeks documenting failover guardrails and webhook retry designs, then rotates off.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'With 46% toil and 6.5 pages/shift already eating every sprint, Billing completes only one minor fix. Toil crosses 50% and a month-end invoice run breaches SLA.',
          },
          endPagesPerEngineerRange: [7.1, 8.2],
          endToilPercentRange: [50, 54],
          sreToilImpact: 4,
          srePagesImpact: 0.2,
          explanation:
            'Consulting saves 1 capacity unit up front, but Billing is already near the 50% toil ceiling on stateful database and payment workflows. Without embedded engineering capacity alongside them, the plan sits in a doc.',
        },
        platform: {
          fit: 'misfit',
          headline: 'Shared deploy templates cannot solve stateful ledger and webhook toil',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Billing adopts standard Argh CD pipelines for its stateless API workers, trimming minor release friction.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Database locks, invoice reconciliation scripts, and payment webhooks keep paging at ~5.5/shift and toil stays near 40%.',
          },
          endPagesPerEngineerRange: [5.2, 5.9],
          endToilPercentRange: [38, 42],
          sreToilImpact: 2,
          srePagesImpact: 0.1,
          explanation:
            'Inkwell’s Shared Platform standardizes stateless deploys and dashboards, not stateful financial reconciliation and database failover mechanics.',
        },
        'self-managed': {
          fit: 'misfit',
          headline: 'Declining help pushes a revenue-critical rotation past burnout',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Billing engineers keep absorbing 6.5 pages/shift and nearly half-time manual invoice fixes with no SRE support.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Toil climbs past 56%, two engineers leave the rotation, and district renewals stall after a billing outage.',
          },
          endPagesPerEngineerRange: [8.0, 9.2],
          endToilPercentRange: [54, 59],
          sreToilImpact: 0,
          srePagesImpact: 0,
          explanation:
            'Billing already did the prerequisite work (SLOs, measured toil, funded roadmap partner time) and owns Inkwell’s highest-risk stateful path — leaving them completely unsupported wastes a strong partnership.',
        },
        'hand-back': {
          fit: 'misfit',
          headline: 'SRE does not hold Billing’s pager — there is nothing to hand back',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Billing’s own 6 engineers already carry primary on-call, so issuing a pager hand-back leaves them confused and unsupported.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Toil rises above 54% and pages climb to ~8/shift while the team waits for actual engineering help.',
          },
          endPagesPerEngineerRange: [7.8, 8.8],
          endToilPercentRange: [53, 57],
          sreToilImpact: 0,
          srePagesImpact: 0,
          explanation:
            'Handing the pager back applies to a service currently carried on SRE’s rotation. Billing already carries its own pager and has earned an Embedded SRE partnership.',
        },
      },
    },
    {
      id: 'gradebook-sync',
      name: 'Inkwell Gradebook Sync',
      service: 'New district SIS roster and grade synchronization pipeline launching this fall',
      request:
        'Product and engineering leads ask for a pre-launch Consulting / PRR review — and ask whether they also need an Embedded SRE for launch quarter.',
      diagnostics: {
        maturity: 'Pre-launch v1 targeting Maplewood & Oakridge districts next month',
        engineers: 6,
        currentlyPagedBySre: false,
        sloStatus: 'defined',
        sloDetail:
          '99.95% sync API availability and 99.9% 5-minute grade freshness SLOs agreed with product.',
        toilMeasured: true,
        toilPercent: 22,
        toilDetail:
          'Tracked in staging tickets: 22% operational prep, mostly SIS schema edge cases and launch checks.',
        pagesPerEngineerPerShift: 1.8,
        outOfHoursPercent: 20,
        rotationSize: 6,
        handBackReady: true,
        handBackDetail:
          'All 6 developers run their own staging/canary rotation and have capacity to execute PRR remediation items.',
      },
      bestModel: 'consulting',
      temptingMisfit: 'embedded',
      outcomes: {
        consulting: {
          fit: 'best',
          headline: 'Time-boxed PRR consulting catches five launch blockers for 2 units',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Two SREs run a 5-week Production Readiness Review, catching an unowned expiring mTLS cert, shared admin credentials, missing audit logs, an unsafe migration, and an untested restore.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Gradebook Sync’s 6 engineers fix every blocker themselves and launch cleanly onto their own healthy rotation (~1.5 pages/shift, ~16% toil).',
          },
          endPagesPerEngineerRange: [1.3, 1.8],
          endToilPercentRange: [15, 19],
          sreToilImpact: 5,
          srePagesImpact: 0.2,
          explanation:
            'Gradebook Sync has defined SLOs, measured toil under 25%, and a capable 6-person dev rotation that can execute fixes on its own. A time-boxed Consulting / PRR engagement delivers high leverage for 2 units without tying up a permanent SRE.',
        },
        embedded: {
          fit: 'tempting-misfit',
          headline: 'Tempting misfit: permanent embedded SRE over-staffs a capable launch team',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'An embedded SRE runs the PRR and helps polish launch scripts that Gradebook Sync’s own engineers already had bandwidth to finish.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Gradebook Sync launches fine, but spending 3 units here either starves District Billing or pushes the SRE team past its 6-unit limit.',
          },
          endPagesPerEngineerRange: [1.2, 1.6],
          endToilPercentRange: [13, 17],
          sreToilImpact: 8,
          srePagesImpact: 0.5,
          explanation:
            'A team with 22% toil, 1.8 pages/shift, and 6 developers already running on-call does not need a permanent embedded SRE. Consulting gives them the readiness review they actually need for 2 units.',
        },
        platform: {
          fit: 'misfit',
          headline: 'Standard pipelines miss security, migration, and backup readiness gaps',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Gradebook Sync adopts Argh CD templates, leaving its custom SIS mTLS certs, DB migration, and backup restore unreviewed.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'An expired SIS certificate and a broken rollback cause two Sev-1 incidents in launch month, pushing pager load to ~5/shift.',
          },
          endPagesPerEngineerRange: [4.6, 5.4],
          endToilPercentRange: [30, 35],
          sreToilImpact: 3,
          srePagesImpact: 0.2,
          explanation:
            'Shared Platform tooling handles standard CI/CD plumbing, not a pre-launch architecture, security, and recovery review for a new district integration.',
        },
        'self-managed': {
          fit: 'misfit',
          headline: 'Launching without a readiness review ships avoidable day-one outages',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Gradebook Sync goes live for Maplewood & Oakridge with no SRE review of its certificates, credentials, or backup restores.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'An expiring mTLS cert and an untested database restore turn launch month into firefighting (~5.8 pages/shift, ~36% toil).',
          },
          endPagesPerEngineerRange: [5.4, 6.2],
          endToilPercentRange: [34, 39],
          sreToilImpact: 0,
          srePagesImpact: 0,
          explanation:
            'A district-facing launch with external SIS dependencies and stateful grade data warrants a time-boxed Consulting / PRR review before cutover.',
        },
        'hand-back': {
          fit: 'misfit',
          headline: 'SRE does not carry Gradebook Sync’s pager — hand-back does not apply',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Gradebook Sync has not even launched yet and already staffs its own rotation, so returning the pager makes no sense.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Without a pre-launch PRR, unreviewed security and rollback gaps hit production during fall cutover.',
          },
          endPagesPerEngineerRange: [5.2, 6.0],
          endToilPercentRange: [33, 38],
          sreToilImpact: 0,
          srePagesImpact: 0,
          explanation:
            'Handing the pager back is for services SRE already operates. Gradebook Sync needs a focused 2-unit Consulting / PRR review.',
        },
      },
    },
    {
      id: 'legacy-exports',
      name: 'Legacy PDF & CSV Exports',
      service: 'Aging report renderer carried on SRE’s shared pager since two years ago',
      request:
        'Product manager asks SRE to keep carrying the Exports pager (Embedded SRE) so the 7 export developers can focus exclusively on new PDF themes.',
      diagnostics: {
        maturity: 'Legacy stateful worker pool (2+ years on SRE’s pager, frequent OOM crashes)',
        engineers: 7,
        currentlyPagedBySre: true,
        sloStatus: 'none',
        sloDetail:
          'No SLO and no error budget policy — product declined twice to define targets (“just keep exports running”).',
        toilMeasured: false,
        toilPercent: null,
        toilDetail:
          'Toil unmeasured: SRE restarts wedged PDF workers and flushes stuck queues by hand almost every night without bug fixes from dev.',
        pagesPerEngineerPerShift: 9.2,
        outOfHoursPercent: 64,
        rotationSize: 6,
        handBackReady: true,
        handBackDetail:
          '7 product engineers ship weekly feature changes and know the codebase, but never feel the pager because SRE absorbs every crash.',
      },
      bestModel: 'hand-back',
      temptingMisfit: 'embedded',
      outcomes: {
        'hand-back': {
          fit: 'best',
          headline: 'Handing the pager back restores SRE health and gets the leaks fixed',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'SRE runs a structured 30-day pager hand-back to the 7 Exports engineers with runbooks and clear re-entry criteria (defined SLOs, measured toil, and fixed OOM leaks).',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Feeling the 2 a.m. restarts directly, the Exports team fixes the two root memory leaks in three sprints — dropping pages from 9.2 to ~2.4/shift while freeing SRE’s rotation immediately.',
          },
          endPagesPerEngineerRange: [2.1, 2.8],
          endToilPercentRange: [20, 25],
          sreToilImpact: -4,
          srePagesImpact: -0.3,
          explanation:
            'Keeping a service on SRE’s pager with no SLO, unmeasured toil, and 9.2 noisy pages/shift shields developers from the operational cost of unfixed bugs. Handing the pager back protects SRE team health and aligns incentives so the leaks finally get fixed.',
        },
        embedded: {
          fit: 'tempting-misfit',
          headline: 'Tempting misfit: SRE stays a human shield for unfixed memory leaks',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'SRE keeps carrying the 9.2 pages/shift overnight rotation while Exports ships new PDF themes without fixing the underlying worker leaks.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'With no error budget to pause launches, toil stays unmeasured and high (~58%), burning 3 SRE units and driving night-shift fatigue across SRE.',
          },
          endPagesPerEngineerRange: [9.4, 10.8],
          endToilPercentRange: [54, 60],
          sreToilImpact: 24,
          srePagesImpact: 3.2,
          explanation:
            'Saying yes to Embedded SRE when a team has no SLO, unmeasured toil, and refuses to fix repeat crashes violates the SRE engagement contract: SRE becomes an ops shield, toil breaches 50%, and the bugs never get fixed.',
        },
        consulting: {
          fit: 'misfit',
          headline: 'Advisory review sits unread while SRE still holds the noisy pager',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'SRE spends 2 units writing SLO proposals and memory-leak tickets while continuing to wake up at 2 a.m. for stuck PDF workers.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Because Exports developers still do not feel the pager, reliability tickets stay in the backlog and SRE keeps absorbing ~9 pages/shift.',
          },
          endPagesPerEngineerRange: [8.8, 9.8],
          endToilPercentRange: [50, 56],
          sreToilImpact: 20,
          srePagesImpact: 2.8,
          explanation:
            'Consulting only works when the product team owns operational consequences. Leaving the pager with SRE while offering advice changes nothing.',
        },
        platform: {
          fit: 'misfit',
          headline: 'Shared platform templates cannot fix unowned memory leaks or missing SLOs',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Moving the crashing PDF renderers onto standard Argh CD pipelines automates deploys of the same leaking code.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Workers still OOM every night on SRE’s rotation (~8.5 pages/shift), leaving SRE strained and the service without an SLO.',
          },
          endPagesPerEngineerRange: [8.2, 9.1],
          endToilPercentRange: [48, 53],
          sreToilImpact: 18,
          srePagesImpact: 2.6,
          explanation:
            'A shared platform cannot substitute for ownership, SLOs, and fixing bugs in code. Without handing the pager back, SRE keeps taking the midnight restarts.',
        },
        'self-managed': {
          fit: 'misfit',
          headline: 'Declining new work without an explicit hand-back leaves the pager on SRE',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Marking the request “no new engagement” declines an embedded seat, but nobody executes a transition plan to remove Legacy Exports from SRE’s existing pager.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'SRE’s shared rotation keeps catching Exports’ 9 pages/shift by default, quietly draining SRE toil above 50%.',
          },
          endPagesPerEngineerRange: [8.8, 9.6],
          endToilPercentRange: [51, 56],
          sreToilImpact: 19,
          srePagesImpact: 2.7,
          explanation:
            'Because SRE already carries Legacy Exports’ pager today, you cannot simply decline a new request — you must actively hand the pager back to its developers with a transition plan.',
        },
      },
    },
    {
      id: 'portal-web',
      name: 'District Admin Portal',
      service: 'Stateless React + Node admin portal for school IT staff',
      request:
        'Engineering manager asks for a 6-week Consulting review (2 units) to clean up bespoke deploy scripts and hand-copied dashboards.',
      diagnostics: {
        maturity: 'Mature stateless web app (2 years, 14 deploys/week)',
        engineers: 9,
        currentlyPagedBySre: false,
        sloStatus: 'partial',
        sloDetail:
          '99.9% availability draft defined; ready to wire straight into Inkwell’s standard Grafauxna SLO templates.',
        toilMeasured: true,
        toilPercent: 24,
        toilDetail:
          'Measured at 24% toil: almost entirely bespoke CI YAML, manual canary checks, and hand-copied dashboards across 8 endpoints.',
        pagesPerEngineerPerShift: 2.4,
        outOfHoursPercent: 15,
        rotationSize: 8,
        handBackReady: true,
        handBackDetail:
          'All 8 engineers already carry their own healthy rotation with low out-of-hours load.',
      },
      bestModel: 'platform',
      temptingMisfit: 'consulting',
      outcomes: {
        platform: {
          fit: 'best',
          headline: 'Shared platform eliminates bespoke deploy glue for just 1 SRE unit',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'District Admin Portal migrates onto Inkwell’s self-service Argh CD canary pipelines and standard SLO dashboard templates.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Toil drops from 24% to ~9%, pager load falls to ~1.4 pages/shift, and SRE spends only 1 capacity unit.',
          },
          endPagesPerEngineerRange: [1.2, 1.6],
          endToilPercentRange: [8, 11],
          sreToilImpact: 3,
          srePagesImpact: 0.1,
          explanation:
            'Stateless web endpoints spending 24% of their week maintaining home-grown deploy scripts and dashboards are exactly what Inkwell’s Shared Platform exists for — solving the problem for 1 unit instead of 2 or 3.',
        },
        consulting: {
          fit: 'tempting-misfit',
          headline: 'Tempting misfit: spends 2 units advising them to use the shared platform',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Two SREs spend 6 weeks reviewing bespoke CI scripts and dashboards, using 2 capacity units.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'The consulting report concludes that the team should migrate to Inkwell’s Shared Platform — spending twice the SRE capacity and delaying relief by a quarter.',
          },
          endPagesPerEngineerRange: [1.8, 2.3],
          endToilPercentRange: [17, 21],
          sreToilImpact: 6,
          srePagesImpact: 0.2,
          explanation:
            'Consulting sounds reasonable because the manager asked for it, but paying 2 SRE units for a custom audit on standard stateless deploy plumbing wastes capacity that Shared Platform handles directly for 1 unit.',
        },
        embedded: {
          fit: 'misfit',
          headline: 'Dedicated SRE babysits standard web deploys at 3× the necessary cost',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'An embedded SRE spends the quarter cleaning up stateless CI scripts the shared platform already solves out of the box.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Portal runs smoothly, but burning 3 SRE units on standard stateless plumbing either starves Billing or over-commits the SRE team.',
          },
          endPagesPerEngineerRange: [1.1, 1.5],
          endToilPercentRange: [9, 12],
          sreToilImpact: 8,
          srePagesImpact: 0.3,
          explanation:
            'A healthy 8-person rotation running stateless web endpoints with 15% out-of-hours pages never needs a 3-unit Embedded SRE.',
        },
        'self-managed': {
          fit: 'misfit',
          headline: 'Bespoke deploy scripts keep drifting and dragging down 9 engineers',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'Portal engineers keep hand-patching CI YAML and dashboards each time a new admin screen ships.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Toil creeps toward 30% across 9 engineers — a cheap 1-unit Shared Platform onboarding would have recovered over two engineer-weeks a month.',
          },
          endPagesPerEngineerRange: [2.6, 3.2],
          endToilPercentRange: [27, 32],
          sreToilImpact: 0,
          srePagesImpact: 0,
          explanation:
            'Leaving a mature 9-engineer stateless service off the shared platform forfeits the highest-leverage 1-unit win on the board.',
        },
        'hand-back': {
          fit: 'misfit',
          headline: 'Portal already owns its pager — hand-back is the wrong tool',
          q1: {
            quarter: 1,
            label: 'Quarter 1',
            detail:
              'The 8 Portal engineers already carry their own rotation cleanly, so handing back a pager SRE never held leaves their deploy toil untouched.',
          },
          q2: {
            quarter: 2,
            label: 'Quarter 2',
            detail:
              'Home-grown scripts keep accumulating (~29% toil) while the shared platform sits unused.',
          },
          endPagesPerEngineerRange: [2.6, 3.1],
          endToilPercentRange: [27, 31],
          sreToilImpact: 0,
          srePagesImpact: 0,
          explanation:
            'Portal engineers already run a healthy on-call rotation. Onboarding them to the Shared Platform (1 unit) eliminates their deploy glue cheaply.',
        },
      },
    },
  ],
  dossier: {
    id: 'gradebook-sync-prr',
    serviceName: 'Inkwell Gradebook Sync',
    ownerTeam: 'Classroom Integrations (6 engineers)',
    targetLaunch: 'Fall term cutover — Maplewood & Oakridge school districts (14 days away)',
    summary:
      'Review all nine sections of Inkwell Gradebook Sync’s pre-launch production readiness dossier. Mark each item as no finding, a non-blocking follow-up, or a launch-blocking finding, then decide whether to Launch, Launch with conditions, or hold at Not yet.',
    sections: [
      {
        id: 'architecture',
        title: '1. Architecture summary',
        summary:
          'Stateless sync workers behind an HTTPS ingress pull roster and grade updates from district SIS gateways, validate records, and write to a managed PostgreSQL primary with a synchronous cross-zone standby and a dead-letter queue for malformed payloads.',
      },
      {
        id: 'slos',
        title: '2. SLOs',
        summary:
          'Availability SLO: 99.95% of valid sync API requests return 2xx over 30 days. Freshness SLO: 99.9% of teacher grade edits sync to the district SIS within 5 minutes. Error budget policy is co-signed by Product and Engineering.',
      },
      {
        id: 'observability',
        title: '3. Dashboards and alerts',
        summary:
          'Golden-signal Grafauxna dashboard and multi-window burn-rate alerts (fast 2% / 1h and slow 5% / 6h) for both SLOs are live and routed to PagerDoody. Synthetic district canary probes run every 60 seconds.',
      },
      {
        id: 'runbooks',
        title: '4. Runbooks',
        summary:
          'Every paging alert links directly to a tested runbook covering SIS rate-limit backoff, worker crash loops, dead-letter queue drain, and PostgreSQL standby failover.',
      },
      {
        id: 'capacity',
        title: '5. Capacity numbers',
        summary:
          'Fall-term peak estimated at 1,200 sync req/s (3× average during report-card week). Load test sustained 2,400 req/s (2× launch peak) across three availability zones with surviving-zone headroom verified at 45% CPU.',
      },
      {
        id: 'dependencies',
        title: '6. Dependencies',
        summary:
          'Outbound calls to district SIS gateways use circuit breakers, timeouts, and jittered exponential backoff; Inkwell Auth JWKS keys are cached for 15 minutes during auth hiccups. Outbound authentication uses a mutual-TLS client certificate.',
      },
      {
        id: 'rollback',
        title: '7. Rollback plan',
        summary:
          'Stateless sync workers deploy through Argh CD with an automated 2-minute image rollback on canary SLO burn. Release v1.0 also runs a PostgreSQL migration before traffic shift.',
      },
      {
        id: 'secrets-access',
        title: '8. Secrets and access',
        summary:
          'Runtime credentials live in the cluster secret store and production access is restricted to the Classroom Integrations team.',
      },
      {
        id: 'backup-restore',
        title: '9. Backup and restore evidence',
        summary:
          'Automated nightly PostgreSQL snapshots and 5-minute WAL archiving are enabled in object storage with 30-day retention.',
      },
    ],
    items: [
      {
        id: 'arch-topology',
        sectionId: 'architecture',
        title: 'Three-zone stateless workers, synchronous DB standby, and dead-letter queue',
        evidence:
          'Workers spread across zone-a, zone-b, and zone-c with pod anti-affinity; PostgreSQL runs synchronous standby in a second zone; malformed grade records route to a dead-letter queue instead of blocking the sync loop.',
        category: 'reliability',
        expected: 'healthy',
        whyItMatters:
          'Failure domains are separated, stateful durability has a synchronous standby, and poison messages cannot wedge the queue.',
        ifMissedInLaunch: '',
        ifOverblocked:
          'The core topology already isolates failure domains and poison messages cleanly. Blocking launch to redesign a sound architecture wastes weeks.',
      },
      {
        id: 'slo-targets',
        sectionId: 'slos',
        title: 'Numeric availability & freshness SLOs with co-signed error budget policy',
        evidence:
          '99.95% sync API availability and 99.9% 5-minute freshness over a 30-day rolling window, measured at the ingress and queue consumer, with a signed freeze-and-fix error budget policy.',
        category: 'reliability',
        expected: 'healthy',
        whyItMatters:
          'Measurable user-journey SLOs and an agreed error budget policy are already in place before launch.',
        ifMissedInLaunch: '',
        ifOverblocked:
          'The SLOs are concrete, user-facing, and co-signed. Demanding extra nines (like 99.999%) without user need stalls launch unnecessarily.',
      },
      {
        id: 'obs-support-panel',
        sectionId: 'observability',
        title: 'Per-district Support latency breakdown panel queued for week 2',
        evidence:
          'Both SLO burn-rate alerts, golden signals, and synthetic canaries are live and verified in staging; a convenience per-district filter panel requested by Support for weekly reports is tracked in Jira for week 2 post-launch.',
        category: 'operations',
        expected: 'follow-up',
        whyItMatters:
          'Worth tracking as a post-launch follow-up so Support gets faster self-service views, while SLO burn-rate alerts and traces already cover on-call detection.',
        ifMissedInLaunch: '',
        ifOverblocked:
          'On-call already has SLO burn-rate alerts, golden signals, and traces. Blocking launch over a convenience weekly Support panel is classic over-blocking.',
      },
      {
        id: 'runbook-csv-draft',
        sectionId: 'runbooks',
        title: 'Draft runbook for secondary manual CSV override tool',
        evidence:
          'All paging alerts (sync stall, queue backlog, SIS 429s, DB failover) link to complete, peer-reviewed runbooks. Only the runbook for an internal admin CSV override tool used once a semester is still marked draft.',
        category: 'operations',
        expected: 'follow-up',
        whyItMatters:
          'Every paging failure mode has a tested runbook; finishing the once-a-semester admin CSV runbook is a clean 30-day post-launch follow-up.',
        ifMissedInLaunch: '',
        ifOverblocked:
          'Every paging alert already has a verified runbook. Holding fall-term launch for a low-frequency internal CSV override doc stalls customers without reducing outage risk.',
      },
      {
        id: 'capacity-load-test',
        sectionId: 'capacity',
        title: 'Load-tested to 2× launch peak across three zones with failover headroom',
        evidence:
          'Peak traffic (1,200 req/s) and payload sizes are calculated explicitly, load-tested to 2,400 req/s across 3 zones, and verified to survive losing 1 full zone under peak load.',
        category: 'reliability',
        expected: 'healthy',
        whyItMatters:
          'Capacity is grounded in arithmetic and real load-test evidence with single-zone failure headroom.',
        ifMissedInLaunch: '',
        ifOverblocked:
          '2× tested launch peak with verified single-zone failover headroom is strong readiness evidence. Blocking launch for a hypothetical 10× year-three load test wastes time.',
      },
      {
        id: 'sec-expiring-cert',
        sectionId: 'dependencies',
        title: 'Outbound SIS mutual-TLS certificate expires in 19 days with no owner',
        evidence:
          'The mTLS client certificate authenticating Gradebook Sync to Maplewood and Oakridge SIS gateways expires 19 days from today. It was issued manually under a departed contractor’s email, with no automated renewal, no expiry alert, and no named owner.',
        category: 'security-as-reliability',
        expected: 'blocker',
        whyItMatters:
          'An unowned certificate expiring in 19 days is a guaranteed total outage on a countdown timer — security credential lifecycle directly controls service availability.',
        ifMissedInLaunch:
          'On day 19 at 00:00 UTC, the unowned SIS mTLS certificate expires silently. Every district grade sync fails with TLS handshake errors for 6 hours while on-call hunts down the issuing CA and manual renewal steps.',
        ifOverblocked: '',
      },
      {
        id: 'rollback-destructive-migration',
        sectionId: 'rollback',
        title: 'Launch migration drops a live column with no backward-compatible rollback',
        evidence:
          'Pre-launch migration v1.0 runs `ALTER TABLE grade_records DROP COLUMN legacy_grade_code` immediately. The prior worker image reads that column on startup, so an Argh CD image rollback crashes in a loop unless a manual forward-fix is written under pressure.',
        category: 'reliability',
        expected: 'blocker',
        whyItMatters:
          'A rollback plan that crashes the previous version is not a rollback plan. Schema changes must use expand-contract so the app can roll back safely in minutes.',
        ifMissedInLaunch:
          'On launch day, a grade-rounding bug triggers an Argh CD rollback — but the previous worker crashes on the dropped `legacy_grade_code` column, turning a 2-minute rollback into a 3-hour outage.',
        ifOverblocked: '',
      },
      {
        id: 'sec-shared-admin-cred',
        sectionId: 'secrets-access',
        title: 'Single shared `gradebook_admin` superuser credential across app and humans',
        evidence:
          'One static database superuser password (`gradebook_admin`) is shared by live sync workers, migration jobs, and all 6 engineers for ad-hoc queries. Rotating it restarts and breaks live workers, and revoking access when someone leaves requires a coordinated outage.',
        category: 'security-as-reliability',
        expected: 'blocker',
        whyItMatters:
          'Shared admin credentials turn routine rotation or offboarding into an outage, give every bug full blast radius, and prevent distinguishing human debugging from production traffic.',
        ifMissedInLaunch:
          'During a mid-month incident, rotating the leaked shared `gradebook_admin` credential knocks every live sync worker offline at once because app workloads and human engineers share one static superuser login.',
        ifOverblocked: '',
      },
      {
        id: 'sec-no-audit-trail',
        sectionId: 'secrets-access',
        title: 'No audit trail for production cluster or database changes',
        evidence:
          'Engineers apply emergency fixes via a shared break-glass kubeconfig and direct SQL sessions with audit logging disabled. Neither Kubernetes API mutations nor production schema/config edits record who changed what or when.',
        category: 'security-as-reliability',
        expected: 'blocker',
        whyItMatters:
          'Without an immutable change audit trail, on-call cannot answer "what changed?" in the first five minutes of an incident — nor tell an accidental manual tweak from an unauthorized change.',
        ifMissedInLaunch:
          'When sync latency spikes on day 12, on-call loses 90 minutes chasing phantom bugs because an unlogged manual config edit left zero audit trail of who changed the connection pool or when.',
        ifOverblocked: '',
      },
      {
        id: 'backup-untested-restore',
        sectionId: 'backup-restore',
        title: 'Nightly snapshots enabled, but restore failed in staging and was never re-tested',
        evidence:
          'Cloud snapshot jobs show green checkmarks every night, but no full restore has ever succeeded. The sole staging restore test three weeks ago failed with a foreign-key constraint error on the partitions table and was deferred to “after launch.”',
        category: 'reliability',
        expected: 'blocker',
        whyItMatters:
          'An untested backup is not a backup — discovering a broken restore script during real data corruption turns a recoverable incident into permanent grade loss.',
        ifMissedInLaunch:
          'When a bad SIS batch corrupts grade rows on day 24, the restore drill fails on the same unfixed foreign-key error, stalling recovery for 5 hours until engineers hand-patch dump SQL.',
        ifOverblocked: '',
      },
    ],
  },
}
