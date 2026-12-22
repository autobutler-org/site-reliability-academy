import type { PostmortemScenario } from '../types'

export const INKWELL_EXPORT_POSTMORTEM: PostmortemScenario = {
  id: 'notebooks-export-postmortem',
  title: 'Afterwards: the May 12 postmortem and Q3 plan',
  product: 'Inkwell Notebooks',
  description:
    'Read the draft postmortem from a 47-minute Inkwell Notebooks outage, find and rewrite the five blaming sentences, then rank the postmortem’s action items against the Q3 product roadmap.',
  seed: 701,
  lines: [
    {
      speaker: 'morgan',
      text: 'This first draft of INC-204 still blames people in five places. Help clean it up so the write-up stays honest about what failed in our systems, without hiding the facts.',
    },
    {
      speaker: 'jordan',
      text: 'Once the postmortem is clear, we have 10 engineering weeks in Q3 for both reliability action items and product features — including fall renewal work for Maplewood and Oakridge.',
    },
  ],
  metadata: {
    incidentId: 'INC-204',
    title: 'Live notebook saves failed for 47 minutes during batch PDF exports',
    date: 'May 12',
    durationMinutes: 47,
    severity: 'SEV-2',
    services: ['web (editor saves)', 'export workers', 'database'],
    authors: ['Morgan Diaz', 'Kai Nakamura', 'Robin Okafor'],
  },
  sentences: [
    {
      id: 'sum-1',
      section: 'summary',
      kind: 'clean',
      text: 'On Tuesday, May 12, live document saves across Inkwell Notebooks failed for 47 minutes (10:19–11:06 UTC) when a school-district batch PDF export exhausted every available database connection.',
      cleanReason:
        'This sentence states what happened, when it happened, and the technical mechanism without blaming any individual.',
    },
    {
      id: 'sum-2',
      section: 'summary',
      kind: 'blaming',
      text: 'Alex Chen carelessly raised the PDF export worker limit from 4 to 40 without checking how it would affect live document saves.',
      blameReason:
        'Calling an engineer "careless" faults a person instead of asking why the system allowed a tenfold jump with no guardrail.',
      candidates: [
        {
          id: 'sum-2-good',
          kind: 'good',
          text: 'A configuration change raised the PDF export worker limit from 4 to 40, and no automated range check or load test caught that export workers shared the database pool with live saves.',
          explanation:
            'Keeps the exact change (4 to 40) and focuses on the missing automated checks and shared pool rather than faulting a person.',
        },
        {
          id: 'sum-2-blame-shifted',
          kind: 'flawed',
          flaw: 'blame-shifted',
          text: 'The code reviewer failed to catch that raising the PDF export worker limit from 4 to 40 would starve live document saves.',
          explanation:
            'Moving blame from the author to the reviewer still faults a person instead of the missing automated safeguard.',
        },
        {
          id: 'sum-2-passive',
          kind: 'flawed',
          flaw: 'passive-hides-fact',
          text: 'An unfortunate configuration issue occurred during routine maintenance and briefly affected some notebook activity.',
          explanation:
            'Vague passive phrasing hides what actually changed (raising the export limit from 4 to 40) and how it broke live saves.',
        },
        {
          id: 'sum-2-drops-fact',
          kind: 'flawed',
          flaw: 'drops-the-fact',
          text: 'A routine update rolled out to Inkwell Notebooks on Tuesday morning and led to unexpected service degradation.',
          explanation:
            'Dropping the export worker limit and shared database pool removes the concrete facts needed to prevent a repeat.',
        },
      ],
    },
    {
      id: 'sum-3',
      section: 'summary',
      kind: 'clean',
      text: 'Rolling back the configuration change restored normal save latency within eight minutes.',
      cleanReason:
        'This sentence is factual and blameless: it records what mitigated the outage and how quickly saves recovered.',
    },
    {
      id: 'imp-1',
      section: 'impact',
      kind: 'clean',
      text: 'Roughly 6,400 active writers saw "Could not save — try again" errors while trying to save notebook edits during peak morning hours.',
      cleanReason:
        'This sentence describes customer impact in concrete user terms without blaming anyone.',
    },
    {
      id: 'imp-2',
      section: 'impact',
      kind: 'clean',
      text: 'Support received 180 tickets, including urgent escalations from Maplewood Unified during spring exam prep.',
      cleanReason:
        'Recording support volume and affected customers is factual impact reporting, not blame.',
    },
    {
      id: 'imp-3',
      section: 'impact',
      kind: 'clean',
      text: 'No previously stored documents were lost, though writers who closed their browser tab before 11:06 UTC lost unsaved local edits.',
      cleanReason:
        'This sentence honestly states the scope of data loss for customers without pointing fingers.',
    },
    {
      id: 'tl-1',
      section: 'timeline',
      kind: 'clean',
      text: '10:14 UTC — Argh CD synced the export concurrency update (4 → 40 workers) to all production regions.',
      cleanReason:
        'A plain, timestamped record of what deployed and when—essential timeline evidence with no blame.',
    },
    {
      id: 'tl-2',
      section: 'timeline',
      kind: 'clean',
      text: '10:18 UTC — Maplewood Unified started a batch PDF export of 1,200 student notebooks, filling all database connections within 90 seconds.',
      cleanReason:
        'Describes the customer workload trigger neutrally without faulting the school district or an engineer.',
    },
    {
      id: 'tl-3',
      section: 'timeline',
      kind: 'blaming',
      text: '10:26 UTC — Kai Nakamura missed the spike in save errors for eleven minutes until Taylor Brooks messaged #platform.',
      blameReason:
        'Saying the on-call engineer "missed" the spike blames human vigilance when no automated alert had paged them.',
      candidates: [
        {
          id: 'tl-3-good',
          kind: 'good',
          text: '10:26 UTC — Support lead Taylor Brooks flagged save timeouts in #platform eleven minutes after errors began, because paging alerts only monitored server crashes rather than save failures.',
          explanation:
            'Preserves the eleven-minute detection gap and names the real system gap: alerts watched crashes instead of customer saves.',
        },
        {
          id: 'tl-3-blame-shifted',
          kind: 'flawed',
          flaw: 'blame-shifted',
          text: '10:26 UTC — Taylor Brooks waited seven minutes after the first support tickets arrived before alerting the engineering channel.',
          explanation:
            'Faulting Support for not escalating sooner shifts blame onto another person instead of explaining why automated alerts stayed silent.',
        },
        {
          id: 'tl-3-passive',
          kind: 'flawed',
          flaw: 'passive-hides-fact',
          text: '10:26 UTC — Concerns were eventually noted internally that some users might be experiencing slowness.',
          explanation:
            'Passive wording hides both the eleven-minute detection gap and the fact that Support caught the outage before alerts did.',
        },
        {
          id: 'tl-3-drops-fact',
          kind: 'flawed',
          flaw: 'drops-the-fact',
          text: '10:26 UTC — The on-call responder began investigating save errors after learning of the incident.',
          explanation:
            'Dropping how the team learned of the outage removes the alerting blind spot that needs a follow-up fix.',
        },
      ],
    },
    {
      id: 'tl-4',
      section: 'timeline',
      kind: 'clean',
      text: '10:40 UTC — Responders correlated the save timeout graph with the 10:14 UTC config deploy and declared SEV-2.',
      cleanReason:
        'Records when the team identified the correlation and declared severity, factually and without judgment.',
    },
    {
      id: 'tl-5',
      section: 'timeline',
      kind: 'blaming',
      text: '10:52 UTC — Morgan Diaz delayed the rollback for twelve minutes by insisting on debugging the export queue instead of reverting immediately.',
      blameReason:
        'Framing the delay as personal stubbornness ignores the missing one-click revert path and unclear rollback runbook.',
      candidates: [
        {
          id: 'tl-5-good',
          kind: 'good',
          text: '10:52 UTC — Rollback started twelve minutes after the deploy was identified because the config repository lacked a one-click revert path and the runbook gave no rollback threshold for export spikes.',
          explanation:
            'Keeps the twelve-minute delay on the record while tying it to missing rollback tooling and runbook guidance.',
        },
        {
          id: 'tl-5-blame-shifted',
          kind: 'flawed',
          flaw: 'blame-shifted',
          text: '10:52 UTC — Kai Nakamura failed to push back harder and execute the rollback without waiting for commander approval.',
          explanation:
            'Blaming the on-call responder for waiting moves fault to another person instead of fixing the unclear rollback process.',
        },
        {
          id: 'tl-5-passive',
          kind: 'flawed',
          flaw: 'passive-hides-fact',
          text: '10:52 UTC — A rollback was eventually initiated once the situation became clearer.',
          explanation:
            'Evasive passive voice glosses over the twelve-minute delay and hides why reverting took so long.',
        },
        {
          id: 'tl-5-drops-fact',
          kind: 'flawed',
          flaw: 'drops-the-fact',
          text: '10:52 UTC — The team opened a revert pull request in GitNub and waited for Argh CD to sync.',
          explanation:
            'Leaving out the twelve-minute delay and missing quick-revert path hides a key reason customers waited longer.',
        },
      ],
    },
    {
      id: 'tl-6',
      section: 'timeline',
      kind: 'clean',
      text: '11:06 UTC — Export connections drained back to baseline, live document saves returned to 99.98% success, and the incident resolved.',
      cleanReason:
        'A factual closing timeline entry with measurable recovery criteria and zero blame.',
    },
    {
      id: 'cf-1',
      section: 'contributingFactors',
      kind: 'blaming',
      text: 'Alex Chen pushed the export limit change straight to all regions instead of being careful enough to roll it out gradually.',
      blameReason:
        'Saying someone was not "careful enough" treats human memory as a safety control instead of examining the deployment pipeline.',
      candidates: [
        {
          id: 'cf-1-good',
          kind: 'good',
          text: 'The deployment pipeline applied configuration changes to all regions simultaneously with no automated canary stage or limit validation.',
          explanation:
            'Names the exact structural cause—all-at-once config rollout with no canary or bounds check—so the team can fix the pipeline.',
        },
        {
          id: 'cf-1-blame-shifted',
          kind: 'flawed',
          flaw: 'blame-shifted',
          text: 'The platform team neglected to remind product engineers to roll out large configuration changes one region at a time.',
          explanation:
            'Blaming another team for not sending reminders still relies on human memory instead of building staged rollouts into tooling.',
        },
        {
          id: 'cf-1-passive',
          kind: 'flawed',
          flaw: 'passive-hides-fact',
          text: 'The change was rolled out more broadly than would have been ideal.',
          explanation:
            'Vague passive language obscures that the pipeline pushed configuration to every region at once without a canary.',
        },
        {
          id: 'cf-1-drops-fact',
          kind: 'flawed',
          flaw: 'drops-the-fact',
          text: 'Configuration updates were stored in GitNub and synced automatically by Argh CD.',
          explanation:
            'Describing the normal GitOps workflow while dropping the all-region rollout removes the contributing factor entirely.',
        },
      ],
    },
    {
      id: 'cf-2',
      section: 'contributingFactors',
      kind: 'clean',
      text: 'Paging rules alerted only on crashed application copies, leaving elevated save-timeout rates invisible to on-call until Support intervened.',
      cleanReason:
        'Focuses squarely on the alerting gap in the system rather than blaming the on-call engineer.',
    },
    {
      id: 'cf-3',
      section: 'contributingFactors',
      kind: 'blaming',
      text: 'Engineers on the Notebooks team cut corners last year by putting PDF exports and live saves on the same database pool.',
      blameReason:
        'Accusing past engineers of "cutting corners" judges motives rather than describing the architectural coupling and how growth outpaced it.',
      candidates: [
        {
          id: 'cf-3-good',
          kind: 'good',
          text: 'Background PDF export workers and live document saves shared one database connection pool, a launch-era setup that had no isolation limit as school-district batch exports grew.',
          explanation:
            'Keeps the architectural fact (shared pool without isolation under growing batch load) without judging past engineers’ intent.',
        },
        {
          id: 'cf-3-blame-shifted',
          kind: 'flawed',
          flaw: 'blame-shifted',
          text: 'Sales promised Maplewood Unified fast bulk exports without warning engineering about the extra database load.',
          explanation:
            'Blaming Sales for customer demand shifts fault to another department instead of fixing the missing resource isolation.',
        },
        {
          id: 'cf-3-passive',
          kind: 'flawed',
          flaw: 'passive-hides-fact',
          text: 'Resource contention was experienced under heavier-than-usual demand.',
          explanation:
            'Abstract passive wording hides that background PDF exports starved live document saves on a shared database pool.',
        },
        {
          id: 'cf-3-drops-fact',
          kind: 'flawed',
          flaw: 'drops-the-fact',
          text: 'School-district exam week generated a higher volume of PDF exports than an average Tuesday.',
          explanation:
            'Mentioning only the traffic bump drops the real architectural cause—the shared database connection pool with no isolation.',
        },
      ],
    },
    {
      id: 'cf-4',
      section: 'contributingFactors',
      kind: 'clean',
      text: 'Staging load tests covered steady single-user edits but did not simulate a concurrent 1,000-notebook district export burst.',
      cleanReason:
        'Points to a concrete gap in test coverage without blaming anyone for writing bad tests.',
    },
    {
      id: 'well-1',
      section: 'whatWentWell',
      kind: 'clean',
      text: 'The browser editor kept unsaved drafts in local storage during the outage, preventing data loss for writers who left their tab open.',
      cleanReason:
        'Highlights a system safeguard that worked well for customers—purely factual and blameless.',
    },
    {
      id: 'well-2',
      section: 'whatWentWell',
      kind: 'clean',
      text: 'Taylor Brooks shared specific customer error text and timestamps in #platform, giving responders a clear starting point.',
      cleanReason:
        'Gives concrete credit for helpful cross-team communication without blaming anyone else.',
    },
    {
      id: 'well-3',
      section: 'whatWentWell',
      kind: 'clean',
      text: 'GitNub deploy history made the 10:14 UTC configuration change easy to trace once responders checked recent changes.',
      cleanReason:
        'Calls out tooling that shortened investigation time, written factually and without blame.',
    },
  ],
  quarterLabel: 'Q3',
  quarterCapacityWeeks: 10,
  minimumFeaturesShipped: 2,
  backlog: [
    {
      id: 'ai-isolate-pool',
      kind: 'action-item',
      title: 'Isolate export workers onto their own database pool',
      summary:
        'Cap background PDF export connections in a dedicated pool so batch jobs can never starve live document saves.',
      costWeeks: 2,
      prevents: 'Prevents batch export bursts from taking down live document saves.',
      mitigations: ['pool-isolation'],
    },
    {
      id: 'ai-config-guardrails',
      kind: 'action-item',
      title: 'Add config limit checks, canary rollout, and one-click revert',
      summary:
        'Validate worker limits in CI, roll config changes out one region at a time, and add a single-click rollback button.',
      costWeeks: 2,
      prevents: 'Prevents bad configuration changes from breaking all regions at once.',
      mitigations: ['config-guardrails'],
    },
    {
      id: 'ai-save-sli-alert',
      kind: 'action-item',
      title: 'Page on customer-facing save errors instead of server crashes',
      summary:
        'Trigger on-call alerts within two minutes when live save success drops, rather than waiting for crashes or support tickets.',
      costWeeks: 1,
      prevents:
        'Cuts detection time from 11 minutes to 2 minutes, though it does not prevent the cause.',
      mitigations: ['fast-detection'],
    },
    {
      id: 'ai-rewrite-exporter',
      kind: 'action-item',
      title: 'Rewrite the entire PDF export service from scratch',
      summary:
        'Replace the legacy exporter with a brand-new distributed rendering pipeline—clean long-term, but duplicates pool isolation at 2.5× the cost.',
      costWeeks: 5,
      prevents:
        'Also isolates export traffic, but consumes half of the quarter’s engineering capacity.',
      mitigations: ['pool-isolation'],
    },
    {
      id: 'feat-district-sso',
      kind: 'feature',
      title: 'District roster sync for fall renewals',
      summary:
        'Automatic classroom roster sync promised to Maplewood and Oakridge school districts ahead of fall term.',
      costWeeks: 3,
      businessImpact: 'Committed renewal milestone ($240k in annual district contracts at stake).',
      committed: true,
    },
    {
      id: 'feat-offline-drafts',
      kind: 'feature',
      title: 'Offline draft sync across tabs and mobile',
      summary: 'Persist unsaved notebook edits cleanly across closed tabs and spotty school Wi-Fi.',
      costWeeks: 2,
      businessImpact: 'Top customer request and primary Q3 subscriber growth driver.',
      committed: false,
    },
    {
      id: 'feat-comment-mentions',
      kind: 'feature',
      title: '@mentions in shared notebook comments',
      summary:
        'Notify teammates and teachers directly when mentioned inside a shared document comment.',
      costWeeks: 2,
      businessImpact: 'High-demand collaboration feature driving team upgrades.',
      committed: false,
    },
    {
      id: 'feat-custom-themes',
      kind: 'feature',
      title: 'Custom notebook cover themes',
      summary: 'Let subscribers pick custom colors and banner art for their notebook shelves.',
      costWeeks: 3,
      businessImpact: 'Nice-to-have cosmetic polish with no customer deadline this quarter.',
      committed: false,
    },
  ],
}
