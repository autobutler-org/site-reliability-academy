import type { RubricItem, SimulationLesson } from '../types'
import DISTRIBUTED_SYSTEMS_BRIEF from './briefs/distributed-systems-failure-models.md?raw'
import NON_ABSTRACT_SYSTEM_DESIGN_BRIEF from './briefs/non-abstract-system-design.md?raw'
import PRODUCTION_READINESS_BRIEF from './briefs/production-readiness-and-engagement.md?raw'
import DISTRIBUTED_SYSTEMS_NOTES from './notes/distributed-systems-failure-models.md?raw'
import NON_ABSTRACT_SYSTEM_DESIGN_NOTES from './notes/non-abstract-system-design.md?raw'
import PRODUCTION_READINESS_NOTES from './notes/production-readiness-and-engagement.md?raw'

export const DISTRIBUTED_SYSTEMS_FAILURE_MODELS: SimulationLesson = {
  id: 'distributed-systems-failure-models',
  title: 'Replication, quorums, and failure domains',
  summary:
    'Predict how six replicated Inkwell data stores behave under zone partitions, leader crashes, quorum misconfigurations, and shared failure domains, then compare your predictions against deterministic runs. Leave able to reason about majority quorums, async failover loss, stale reads, and real failure domains before a design review or a 2 a.m. page.',
  brief: DISTRIBUTED_SYSTEMS_BRIEF,
  notes: DISTRIBUTED_SYSTEMS_NOTES,
  do: {
    kind: 'simulation',
    tool: 'replicas',
    scenario: 'on-call-failure-models',
    summary:
      'Six on-call incidents across Inkwell’s replicated stores. Inspect the replication mode, placement across zones or node pools, and planned fault sequence, then predict the outcome before running the simulation. Meet the goal by predicting at least five of six scenarios correctly.',
  },
  check: [
    {
      id: 'why-majority-not-enough',
      text: 'Explain why a quorum requires a strict majority of all replicas — not just "enough" healthy nodes — and why an even 2-vs-2 split cannot safely elect a leader',
      from: 'on-call-failure-models/even-split-no-quorum',
    },
    {
      id: 'async-failover-customer-view',
      text: 'Trace how an asynchronous single-leader failover drops an acknowledged write and describe what the customer sees before and after failover',
      from: 'on-call-failure-models/async-failover-data-loss',
    },
    {
      id: 'quorum-overlap-stale-reads',
      text: 'Use R + W > N to predict whether a leaderless store can return stale reads under partition, and say what happens on the minority side when strict overlap holds',
      from: 'on-call-failure-models/leaderless-stale-read',
    },
    {
      id: 'why-adding-replica-changes-math',
      text: 'Explain why adding a fourth replica without updating W and R can silently introduce stale reads and split brain',
      from: 'on-call-failure-models/add-replica-breaks-quorum',
    },
    {
      id: 'real-failure-domains',
      text: 'Verify whether a cluster’s real placement matches its architecture diagram, and explain why two of three replicas on one node pool lose quorum in a single outage',
      from: 'on-call-failure-models/shared-node-pool-outage',
    },
  ],
  reading: [
    {
      title:
        'Site Reliability Engineering, chapter 23: Managing Critical State: Distributed Consensus for Reliability',
      href: 'https://sre.google/sre-book/managing-critical-state/',
      note: 'why ad-hoc failover breaks under network partitions, how quorum consensus prevents split brain, and how replica placement determines fault tolerance',
    },
    {
      title:
        'Site Reliability Engineering, chapter 26: Data Integrity: What You Read Is What You Wrote',
      href: 'https://sre.google/sre-book/data-integrity/',
      note: 'why replication is not a backup, how data loss happens across layers, and why stateful recovery takes far longer than restarting stateless services',
    },
    {
      title: 'GitHub Engineering: October 21 post-incident analysis',
      href: 'https://github.blog/news-insights/company-news/oct21-post-incident-analysis/',
      note: 'a real 43-second partition and asynchronous MySQL failover that turned into 24 hours of careful state reconciliation',
    },
    {
      title: 'Designing Data-Intensive Applications (Martin Kleppmann), chapters 5, 8, and 9',
      href: 'https://dataintensive.net/',
      note: 'deep dive into replication lag, leaderless quorums, the trouble with unreliable networks and clocks, and consistency and consensus',
    },
  ],
}

export const DESIGN_DOCUMENT_RUBRIC: readonly RubricItem[] = [
  {
    id: 'requirements-as-numbers',
    check:
      'Are the functional requirements, SLOs, and workload assumptions stated as concrete numbers?',
    yesWhen:
      'It states what users do, gives numeric availability, latency, and retention/durability targets (not "fast" or "100%"), and lists explicit traffic, payload, and peak-ratio givens.',
  },
  {
    id: 'single-machine-baseline',
    check:
      'Does the document start from a single-machine design and show which limits break first?',
    yesWhen:
      'It sketches the complete path on one machine with concrete ceilings (disk, NIC, throughput, single host) and uses arithmetic to show why one box cannot carry the target load.',
  },
  {
    id: 'components-sized-with-sums',
    check: 'Is every major component sized with the back-of-the-envelope arithmetic shown?',
    yesWhen:
      'Request rate, storage, network bandwidth, and machine counts each show the formula and numbers used — not bare assertions like "a few servers" or "plenty of disk".',
  },
  {
    id: 'peak-and-units-right',
    check:
      'Are serving rate and bandwidth sized for peak (with bits versus bytes explicit) and storage sized for full retention and replication?',
    yesWhen:
      'RPS and bandwidth multiply by the peak-to-average ratio, bandwidth converts bytes to bits (`× 8`) when using bps, and storage multiplies daily writes by the full retention window and replication factor.',
  },
  {
    id: 'failure-domains-named',
    check:
      'Are the failure domains named, with fleet and storage headroom to survive losing one at peak?',
    yesWhen:
      'It names the failure domains (such as three availability zones), spreads storage replicas across them, and sizes the serving fleet so surviving domains carry 100% of peak traffic.',
  },
  {
    id: 'bottleneck-identified',
    check:
      'Does the document name what breaks first as load grows and the concrete change that addresses it?',
    yesWhen:
      'It points to the first physical or economic wall backed by the sums (such as origin egress or petabyte storage growth) and names a concrete architectural change (such as a CDN or sharding).',
  },
  {
    id: 'cost-and-tradeoffs-stated',
    check:
      'Does the document state what the design and its fixes cost in hardware multipliers, operational complexity, or new failure modes?',
    yesWhen:
      'It names concrete costs — such as 3× storage for replication, 1.5× compute for 3-zone failover, CDN fees, cache invalidation, or cold-cache miss storms — with no "free" scaling fixes.',
  },
]

export const NON_ABSTRACT_SYSTEM_DESIGN: SimulationLesson = {
  id: 'non-abstract-system-design',
  title: 'Non-abstract large system design',
  summary:
    'Design Inkwell Media’s distributed image server in the NALSD order — numeric requirements and SLOs, a single-machine baseline, calculator-checked sums for peak RPS, annual replicated storage, egress bandwidth, and three-zone failover headroom, plus what breaks first and what fixing it costs. Leave with a sized design document scored against a rubric.',
  brief: NON_ABSTRACT_SYSTEM_DESIGN_BRIEF,
  notes: NON_ABSTRACT_SYSTEM_DESIGN_NOTES,
  do: {
    kind: 'simulation',
    tool: 'capacity',
    scenario: 'inkwell-media-nalsd',
    summary:
      'Seven ordered NALSD steps for Inkwell Media’s Image Server (adapted from Google SRE Classroom: Distributed Image Server, CC BY 4.0). Lock down numeric SLOs, evaluate a one-machine baseline, check each resource sum within ±30%, and weigh the bottleneck and cost trade-offs. Use New numbers to retry with fresh givens.',
  },
  check: [
    {
      id: 'why-start-single-machine',
      text: 'Explain why NALSD starts from a design that works on one machine instead of drawing a distributed cluster first',
      from: 'inkwell-media-nalsd/single-machine-design',
    },
    {
      id: 'separate-read-write-sizing',
      text: 'Separate read traffic from write growth on an image server, and calculate one year of replicated storage from daily uploads rather than views',
      from: 'inkwell-media-nalsd/size-annual-storage',
    },
    {
      id: 'bandwidth-bits-and-units',
      text: 'Convert peak read rate and served payload size into egress bandwidth in Gbps without an 8× bits-versus-bytes or 1,000× prefix slip',
      from: 'inkwell-media-nalsd/size-peak-bandwidth',
    },
    {
      id: 'why-peak-and-lost-domain',
      text: 'Explain why you size serving machines for peak traffic and a lost failure domain (3 × ceil(N ÷ 2)), not for the 24-hour average or raw peak N',
      from: 'inkwell-media-nalsd/size-fleet-headroom',
    },
    {
      id: 'bottleneck-and-cost',
      text: 'Identify what breaks first as the image server scales and state what the fix costs in hardware multipliers, spend, or a new failure mode',
      from: 'inkwell-media-nalsd/bottleneck-and-cost',
    },
  ],
  keep: {
    title: 'A design document',
    description:
      'Away from this page, on paper or in a text file, write a short design document for Inkwell Media’s Distributed Image Server using the form in the notes above: requirements and SLOs as numbers, the single-machine baseline, every component sized with its arithmetic shown, named failure domains, what breaks first, and what the fixes cost. Score your document against the seven checks below. There is no pass mark: each "no" names what to add, and the document is finished when all seven are yes.',
    rubric: DESIGN_DOCUMENT_RUBRIC,
  },
  reading: [
    {
      title:
        'The Site Reliability Workbook, chapter 12: Introducing Non-Abstract Large System Design',
      href: 'https://sre.google/workbook/non-abstract-design/',
      note: 'the NALSD method end to end: starting from requirements and one machine, then iterating with real numbers and failure domains',
    },
    {
      title: 'Google SRE Classroom: Distributed Image Server',
      href: 'https://sre.google/classroom/imageserver/',
      note: 'the workshop this exercise is adapted from (CC BY 4.0, credited to Google), with facilitator slides and handouts',
    },
    {
      title: 'Google Cloud Blog: Bringing Pokémon GO to life on Google Cloud',
      href: 'https://cloud.google.com/blog/products/containers-kubernetes/bringing-pokemon-go-to-life-on-google-cloud',
      note: 'a real launch that hit 50× its target traffic (10× its worst-case plan) within minutes and had to re-size live',
    },
    {
      title:
        'Designing Data-Intensive Applications (Martin Kleppmann), chapter 1: Reliable, Scalable, and Maintainable Applications',
      href: 'https://dataintensive.net/',
      note: 'how to describe load with concrete numbers, reason about tail latency, and weigh scaling approaches honestly',
    },
  ],
}

export const READINESS_REVIEW_RUBRIC: readonly RubricItem[] = [
  {
    id: 'service-and-scope',
    check: 'Does the review name the service, its owners, its launch scope, and its target date?',
    yesWhen:
      'It states the exact service, owning engineering team, who receives traffic on day one, and the target launch window.',
  },
  {
    id: 'nine-areas-checked',
    check:
      'Does it record concrete evidence across architecture, SLOs, observability, runbooks, capacity, dependencies, rollback, secrets/access, and backup/restore?',
    yesWhen:
      'All nine areas appear with specific observations, numbers, or test dates — not bare "OK" checkmarks or skipped sections.',
  },
  {
    id: 'security-as-reliability',
    check:
      'Does it check security controls whose failure causes an outage or blocks recovery (certificate ownership/expiry, least-privilege credentials, and production change audit trails)?',
    yesWhen:
      'It explicitly verifies who owns and renews TLS/signing certificates, whether credentials are scoped and rotatable without downtime, and whether production changes leave an attributable audit trail.',
  },
  {
    id: 'blockers-separated',
    check:
      'Does it separate launch-blocking findings from non-blocking follow-ups and say why each blocker cannot ship as-is?',
    yesWhen:
      'Launch blockers are listed apart from post-launch follow-ups, every blocker states the customer or recovery harm it would cause, and minor polish or already-healthy areas are not inflated into blockers.',
  },
  {
    id: 'clear-verdict',
    check:
      'Does it state one explicit decision (Launch, Launch with conditions, or Not yet) that follows from the findings?',
    yesWhen:
      'One decision is stated plainly and matches the severity of the open blockers (never approving unconditional Launch while launch-blocking findings remain open).',
  },
  {
    id: 'exit-criteria-owned',
    check:
      'Does every launch-blocking finding (or launch condition) name an owner and a concrete verification check that closes it?',
    yesWhen:
      'Each blocker names who will fix it and the exact proof needed to clear the gate (such as a timed restore log, a rotated scoped secret, or an automated renewal test), not vague promises like "fix later".',
  },
  {
    id: 'engagement-and-pager',
    check:
      'Does it state who holds the pager on day one and what SRE engagement model applies (including conditions for handing the pager back)?',
    yesWhen:
      'It names the primary on-call rotation for launch, states the SRE engagement model (such as Consulting, Platform, Embedded, or Self-managed), and names the SLO/toil bar that governs ongoing SRE support.',
  },
]

export const PRODUCTION_READINESS_AND_ENGAGEMENT: SimulationLesson = {
  id: 'production-readiness-and-engagement',
  title: 'Production readiness, security, and SRE engagement',
  summary:
    'Take the SRE lead’s seat across four competing requests — deciding where SRE capacity goes, when to hand an unowned pager back, and how to protect SRE team health — then run a production readiness review on Inkwell Gradebook Sync’s launch dossier before fall cutover. Leave with a written readiness review scored against a rubric, ready to repeat on the product you release in week 20.',
  brief: PRODUCTION_READINESS_BRIEF,
  notes: PRODUCTION_READINESS_NOTES,
  do: {
    kind: 'simulation',
    tool: 'engagement',
    scenario: 'inkwell-wider-job',
    summary:
      'Two parts in one workspace: first allocate 6 sustainable SRE capacity units across four Inkwell services (including an unowned legacy pager you can hand back) and watch Q1–Q2 team health play out; then review all nine sections of Inkwell Gradebook Sync’s launch dossier, separate blockers from follow-ups, and play the launch against your decision.',
  },
  check: [
    {
      id: 'why-expiring-cert-is-reliability',
      text: 'Explain why an expiring TLS certificate with no owner is a reliability finding, not just a security paperwork item',
      from: 'inkwell-wider-job/sec-expiring-cert',
    },
    {
      id: 'why-shared-cred-and-audit-matter',
      text: 'Explain why a shared admin credential and a missing production audit trail make incident recovery slower and riskier',
      from: 'inkwell-wider-job/sec-shared-admin-cred',
    },
    {
      id: 'when-to-hand-pager-back',
      text: 'State the signals an SRE lead checks before taking a service on — SLOs, measured toil, pager load, and developer readiness — and explain why handing the pager back can be the right call',
      from: 'inkwell-wider-job/legacy-exports',
    },
    {
      id: 'why-overcommitting-burns-sre',
      text: 'Explain why accepting every SRE engagement request hurts even the highest-priority services over two quarters',
      from: 'inkwell-wider-job/team-health',
    },
    {
      id: 'separate-blockers-from-followups',
      text: 'Separate launch-blocking readiness gaps from non-blocking follow-ups, and justify when "Not yet" or "Launch with conditions" is defensible',
      from: 'inkwell-wider-job/readiness-review',
    },
  ],
  keep: {
    title: 'A readiness review',
    description:
      'Away from this page, on paper or in a text file, write a production readiness review for Inkwell Gradebook Sync using the form in the notes above: concrete evidence across all nine areas, security-as-reliability findings, separated launch blockers with owners and exit checks, non-blocking follow-ups, your launch decision, and the day-one pager and engagement model. When you have released a product in week 20, run this same review on it. Score your review against the seven checks below. There is no pass mark: each "no" names what to add, and the review is finished when all seven are yes.',
    rubric: READINESS_REVIEW_RUBRIC,
  },
  reading: [
    {
      title: 'Site Reliability Engineering, chapter 27: Reliable Product Launches at Scale',
      href: 'https://sre.google/sre-book/reliable-product-launches/',
      note: 'how launch coordination checklists and readiness gates keep new launches from failing on day one',
    },
    {
      title: 'Site Reliability Engineering, chapter 32: The Evolving SRE Engagement Model',
      href: 'https://sre.google/sre-book/evolving-sre-engagement-model/',
      note: 'how PRRs, onboarding criteria, and shared frameworks scale SRE beyond dedicated embedded seats',
    },
    {
      title: 'The Site Reliability Workbook, chapter 18: SRE Engagement Model',
      href: 'https://sre.google/workbook/engagement-model/',
      note: 'the full lifecycle of an SRE engagement, from early design and PRR through handing operations back when needed',
    },
    {
      title: 'The Site Reliability Workbook, chapter 19: SRE: Reaching Beyond Your Walls',
      href: 'https://sre.google/workbook/reaching-beyond/',
      note: 'how SRE principles and reliability ownership spread across teams that do not have dedicated SREs',
    },
    {
      title: 'The Site Reliability Workbook, chapter 20: SRE Team Lifecycles',
      href: 'https://sre.google/workbook/team-lifecycles/',
      note: 'how SRE teams stay healthy, protect the 50% toil cap, and avoid burnout as service count grows',
    },
    {
      title: 'The Site Reliability Workbook, chapter 21: Organizational Change Management in SRE',
      href: 'https://sre.google/workbook/organizational-change/',
      note: 'how to introduce readiness reviews, error budgets, and engagement bars without turning SRE into a bottleneck',
    },
    {
      title: 'Building Secure and Reliable Systems (Heather Adkins et al.)',
      href: 'https://sre.google/books/building-secure-reliable-systems/',
      note: 'why security controls — least privilege, secret rotation, audit trails, and recovery design — are inseparable from reliability',
    },
    {
      title: 'Mozilla Hacks: Technical Details on the Recent Firefox Add-on Outage',
      href: 'https://hacks.mozilla.org/2019/05/technical-details-on-the-recent-firefox-add-on-outage/',
      note: 'the May 2019 expired intermediate signing certificate outage that disabled Firefox add-ons worldwide',
    },
  ],
}

export const PHASE_6_LESSONS = [
  DISTRIBUTED_SYSTEMS_FAILURE_MODELS,
  NON_ABSTRACT_SYSTEM_DESIGN,
  PRODUCTION_READINESS_AND_ENGAGEMENT,
]
