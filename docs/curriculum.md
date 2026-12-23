# Site Reliability Academy — curriculum

The organizing specification for Site Reliability Academy: a self-paced Site Reliability Engineering
course built around **Acts and Modules** (Acts I–VI plus an Epilogue), starting in the browser and
moving into real clusters, with a logged-in web console backed by `graupel-api`.

The authoritative machine-checked outline for Acts and Modules lives in
[`packages/content/outline/`](../packages/content/outline/) (validated by `make check/content`). The
earlier shipped 28-week **Practitioner** and 9-module **Reliability for Everyone** browser tracks
remain preserved side-by-side per
[ADR 0002](./decisions/0002-acts-and-modules-beside-the-tracks.md) (section 9).

## 1. The Acts-and-Modules model

The course runs across **six acts and an epilogue** (58 modules in total), set at a fictional
company called Inkwell. Every module teaches one operational slice of SRE and closes with an outage
that proves the learner can handle it without hand-holding.

### Module rhythm

Every module follows the same progression:

1. **Lectures and paired hands-on practice exercises** — short concept videos (or written briefs)
   paired one-for-one with hands-on exercises (`pressure: 'practice'`). Learners connect and use
   **their own AI assistant** here to explore concepts, inspect code, and build solutions.
2. **No-AI module outage** (`pressure: 'module_final'`) — at the end of every module, AI is turned
   off. The learner meets a live failure from telemetry, logs, cluster state, and the repository,
   mitigates the user-facing symptom, and explains the causal chain. Passing the outage unlocks the
   next module in the act. Failing an outage rotates the next attempt to a new variant.
3. **Debrief and postmortem** — after the outage, the learner reviews the timeline, contributing
   factors, what signals mattered, and what they would do differently.
4. **Rematch (Act II onward)** — later modules bring earlier failure modes back in disguise or under
   changed conditions (for example, Module 2.4 replays Module 2.2 in disguise), testing whether the
   mental model stuck rather than a memorized fix.
5. **Prevention (Act III onward)** — once a learner can change pipelines, packaging, telemetry, and
   infrastructure, closing an incident includes engineering the guardrail (canary check, alert,
   admission policy, timeout, or test) that keeps the failure class from silently recurring.

Each act closes with an **Act final** (`pressure: 'act_final'`). Passing an act's final unlocks the
first module of the next act (ADR 0002).

### Who it is for and what graduates leave with

**The T shape.** The SRE book describes a strong SRE as broad across the stack with depth in one or
two areas. Acts I–VI build the bar of the T at working depth across Linux, networking, Kubernetes,
on-call response, release engineering, cloud and security, observability, SLOs, distributed systems,
and AI operations. The stem of the T is left to electives (section 7) and the learner's job.

**What a graduate can do:**

1. Trace a request through an unfamiliar system and draw it.
2. Choose SLIs for a user journey, set an SLO, and write the error budget policy that goes with it.
3. Instrument a service and build dashboards and burn-rate alerts that page only when users hurt.
4. Take a page: triage, mitigate first, communicate, hand off, and explain the causal chain.
5. Write a blameless postmortem with concrete prevention items and ship the guardrails.
6. Ship a change safely (GitOps, canary, rollback, supply-chain checks) and automate toil without
   causing new outages.
7. Reason about capacity, overload, failure domains, and security incidents with numbers.
8. Build, evaluate, and safely supervise an on-call AI SRE agent, knowing when to trust it and when
   to stop it.

### Acts overview

| Act | Title | Modules | Runs in | Focus |
| --- | --- | --- | --- | --- |
| **Act I** | Foundations | 8 + Act I final | Browser | SRE basics, Linux, networking, containers, Kubernetes core and networking, cluster triage |
| **Act II** | On call | 9 + Act II final | Browser and cluster | Telemetry triage, incident roles, postmortems, runbooks, ops scripting, safe automation, rotations, TLS certificates (rematches begin) |
| **Act III** | Change | 10 + Act III final | Cluster | CI/CD pipelines, reliability testing, GitOps, multi-env config, progressive delivery, cloud fundamentals, IaC, secrets, readiness reviews, supply chain (prevention begins) |
| **Act IV** | Seeing | 9 + Act IV final | Cluster | OpenTelemetry instrumentation, metrics and dashboards, logs and traces, performance, SLIs, SLOs and error budgets, burn-rate alerting, error budget policy, security audit signals |
| **Act V** | Resilience | 13 + Act V final | Cluster | Load balancing, overload and cascading failure, Kubernetes under load, capacity and cost, consensus and replication, production databases, queues, chaos testing, isolation, system design with numbers, mTLS, security incident response, air-gapped operations |
| **Act VI** | AI | 7 + Act VI final | Cluster | Agent boundaries, safe tool design and prompt-injection defense, building an on-call agent, grading against past outages, operating agent-written code, AI system reliability, human + agent finale |
| **Epilogue** | The loop | 2 + Epilogue final | Browser and cluster | Leading reliability without authority, and four mock interview rounds grounded in the learner's own postmortems |

## 2. Design principles

These come from chapter 28 of *Site Reliability Engineering* ("Accelerating SREs to On-Call and
Beyond") and from what already works in feauxbernetes and `sre-crashout`.

- **Concrete and sequential, never trial by fire.** Each module builds on the one before it and
  gates advancement on passing its outage.
- **Do the thing, then name the thing.** The learner watches a replica die and return before the
  word "reconcile" appears.
- **Meet systems the way on-call does.** From telemetry, cluster state, alerts, and repository —
  never from a description of the fault.
- **Mitigation without explanation isn't done.** An outage ends only when the symptom is cleared
  *and* the learner can explain the causal chain.
- **Every module leaves an artifact or durable lesson.** Postmortems, SLO documents, dashboards,
  runbook updates, prevention PRs, and design reviews accumulate into a portfolio.
- **Access is earned in tiers.** Read-only first, then mutating access, as in the book's "powerups".
- **Culture is in every act, not a module at the end.** Each act carries a culture thread
  (section 5).
- **Free to start in the browser, with cloud spend kept low.** Exploring the Acts course map,
  starting the browser modules, and running the preserved browser tracks require no setup and no
  sign-in. When learners run real-cluster cloud labs in their own cloud accounts, the course caps
  spend through billing alerts and verified teardown (section 3).
- **One site, backed by a clean API boundary.** The browser experience, preserved tracks, and the
  logged-in Acts-and-Modules console live in one web application (`apps/web/`), with shared domain
  types and wire schemas in `packages/domain/` (ADR 0001–0004).

### Lesson format: video first

Every lecture or lesson opens with a concise recording (about ten minutes) talking through the
concept, then hands straight to the interactive work. The shape stays consistent:

1. **Watch** (about 10 minutes): the idea, why it matters, one real story.
2. **Do**: the game, browser simulation, paired practice exercise, or cluster lab.
3. **Check**: the "know before moving on" verification or graded outage criteria.
4. **Keep**: the artifact (postmortem, SLO policy, runbook entry, design note), where applicable.

What goes in the video and what doesn't:

- **In:** concepts, mental models, war stories, judgment. Things that stay true for years.
- **Out:** tool walkthroughs and anything showing the academy's own screens. Those change, and
  re-recording is expensive. Step-by-step instructions live in written lesson notes, where they can
  be edited quickly.

Each video is planned from a brief kept in the repository next to the lesson: the one thing the
viewer should be able to say afterwards, the opening hook (usually a real incident), three or four
beats, the diagrams needed for each beat, and the line that hands off to the exercise. Briefs and
diagrams can be drafted with AI; the explanation is recorded by a person, because that is the part
learners trust.

Delivery:

- Files live in S3 behind a CDN, never served from the bucket directly. A ten-minute 1080p video is
  on the order of 100–200 MB, so transfer cost and seek speed both matter.
- Lessons refer to videos through a manifest keyed by permanent ID (`apps/web/src/course/videos.ts`
  for the preserved tracks). A lesson with no video yet shows the written brief instead, so content
  can ship before filming catches up and a video can be replaced without touching the lesson.
- Every video has WebVTT captions and a Markdown transcript. Some learners read instead, and
  transcripts make videos searchable.
- Chapter markers match the beats of the brief, so a learner can jump back to one idea.

### AI policy: bring your own AI to learn and build; off during outages

The course reflects how modern SREs actually work without skipping the judgment required to
supervise automation:

- **During lectures and hands-on practice exercises:** bring your own AI assistant. Learners connect
  their preferred model or coding assistant in Module 1.1 and use it to ask questions, trace code,
  draft scripts, and build.
- **During module outages and act finals:** AI is turned off. Nobody can supervise an agent doing a
  job they cannot do themselves, and the core muscle of on-call engineering is forming and testing
  your own hypotheses under ambiguity.
- **In Act VI (AI):** learners apply that hard-won judgment to build, harden, and evaluate their own
  on-call AI SRE agent against outages they already understand, culminating in a two-part finale
  (a hard outage by hand, followed by the learner's agent facing a sibling outage).

## 3. Runtime, web console, and cloud-budget principles

Modules move from zero-setup browser simulations to real Kubernetes clusters, coordinated by a
logged-in web console. Each module in `packages/content/outline/` declares where it runs via
`runsIn`: `browser`, `both`, or `cluster`.

| Runtime | `runsIn` tag | What it is | Used for |
| --- | --- | --- | --- |
| **Browser** | `browser` | Static web app with deterministic TypeScript simulation (`@sra/engine`) and browser-emulated Linux (`just-bash` + `v86` Alpine snapshots) | Act I (Foundations); all of Reliability for Everyone; browser-only simulations and concept work |
| **Browser + cluster** | `both` | Browser console paired with local (`kind`) or cloud Kubernetes clusters running `tinyo11y` and `sre-crashout` workloads | Act II (On call) and Epilogue (The loop) |
| **Cluster** | `cluster` | Real Kubernetes clusters (local `kind` or managed cloud clusters) with real CI/CD, GitOps, OpenTelemetry, Alertmanager, and load/chaos workloads | Acts III–VI (Change, Seeing, Resilience, AI) |

### Browser runtime

The browser engine (`packages/engine`, `@sra/engine`) is pure TypeScript with a fake clock, seeded
telemetry noise, and no React or DOM dependencies. It powers:

- The Inkwell platform game (`feauxbernetes`) and simulated cluster/GitOps/CI/telemetry tools.
- Interactive SRE workbenches: nines-versus-cost decision game, SLO workbench, burn-rate alert
  simulator, user-journeys-to-SLIs mapper, follow-the-packet network tracer, Paper Wheel of
  Misfortune incident command, postmortem reviewer, engagement and production-readiness simulator,
  distributed-systems failure models, capacity/NALSD calculators, and AI incident-summary verifier.
- A hybrid browser Linux terminal behind one mission interface (seed, check goal, reset):
  `just-bash` for instant file/text missions and `v86` with an Alpine Linux snapshot for real
  process, port, disk, signal, and Git missions.

### Logged-in web console (`graupel-api`)

While exploring `/acts` and starting browser lessons require no sign-in, tracking grades, unlocking
modules, managing outage attempts, and connecting real cluster labs run through the logged-in web
console backed by `graupel-api` (a separate repository sharing byte-for-byte wire schemas in
`packages/domain/contract/` per ADR 0001):

- **Attempts and variants:** starting an exercise creates a server-backed attempt with an assigned
  variant and restart policy (`practice`, `module_final`, or `act_final`). Failed outages assign a
  new variant on retry.
- **Alerts and incident room:** the console receives scripted or Alertmanager-ingested alerts
  (`firing`, `acknowledged`, `silenced`, `resolved`), supports status-page updates and stakeholder
  messages, and keeps learner investigation notes across restarts.
- **Lab runner reporting:** for cluster exercises, a local or cluster runner authenticates with a
  per-attempt bearer token (`POST /attempts/{id}/runner-token`) and posts structured symptom state
  only (`POST /runner/report`) — never credentials or raw cluster dumps.
- **Client state isolation:** the web console stores its resumable UI snapshot under `sra:app:v1`
  via one pure reducer (`apps/web/src/state/`, ADR 0004), completely separate from the preserved
  tracks' `sra:progress:v1` and the game's `feauxbernetes:v1`.
- **Private assessment keys:** facilitator answer keys and held-out outage definitions live in a
  separate private assessment repository read by `graupel-api`, never shipped in the public learner
  checkout.

### Local clusters and learner-owned cloud accounts

Real-cluster exercises run on `kind` on the learner's laptop (with `tinyo11y` and scenario products
from `sre-crashout`) and, for cloud and production-release modules, in a short-lived managed cluster
in the learner's own cloud account.

**Cloud-budget principles:**

- **Learner-owned account and credentials.** For cloud-account labs, the learner creates the account,
  holds the credentials locally, and provisions infrastructure via Infrastructure as Code (Terraform)
  wrapped by the learner CLI (`sra cloud up` / `sra cloud down` / `sra cloud status`).
- **Billing alerts come first.** Before provisioning a cloud cluster (Act III, Module 3.6; legacy
  Practitioner week 20), the learner configures billing alarms and learns to read a cloud bill. Cost
  is an SRE concern.
- **Verified teardown after every lab.** Every cloud lab ends with a teardown check so forgotten
  clusters do not accumulate charges.
- **Provider-agnostic Kubernetes.** Labs target standard Kubernetes plus a `LoadBalancer` service.
  One provider gets tested Terraform modules and step-by-step guides; any conformant cluster works.
- **Local fallback where possible.** Learners without cloud access can run local `kind` equivalents
  for rollout mechanics (using separate namespaces for staging and production), though local labs do
  not teach real cloud IAM, registries, load balancers, or billing.

#### Cloud provider comparison (for learner-owned cloud labs)

Recommendation: **DigitalOcean as the tested default, Google Cloud as the documented alternative.**

| Provider | For | Against |
| --- | --- | --- |
| **DigitalOcean** | Free Kubernetes control plane. Flat, published prices with few line items, so a bill is easy to predict and explain to a beginner. Fast to learn. | Do not count on promotional or student credits staying available; plan budgets at list price. |
| **Google Cloud** | $300 credit for new accounts, valid 90 days. GKE is close to production Kubernetes at work. | The 90-day clock cannot be paused, so sign up only when cloud labs begin. Billing has more moving parts. |
| **Azure** | Azure for Students offers $100 with no credit card for eligible university students. | Full-time university students only; general trial credit lasts 30 days. |
| **AWS** | Most common on job descriptions; promotional credits for some new accounts. | EKS control plane bills hourly on its own ($0.10/h), and NAT gateways and idle IPs bill quietly — easiest place for a beginner to get a surprise bill. |

#### Reference cloud-spend model

Cloud budget targets must hold at **list price with no credits**, because credits change and not
every learner qualifies. Using a reference cluster of three nodes (2 vCPU, 4 GB RAM each) plus one
load balancer (~$84/month, roughly $0.12/hour at list price):

| Use | Hours | Approx. provider spend |
| --- | --- | --- |
| Release engineering and cloud cluster provisioning | 15 | ~$2 |
| Load, autoscaling, and chaos experiments | 15 | ~$2 |
| Finale / capstone cluster runs | 10 | ~$1 |
| Registry, storage, transfer | — | a few dollars |
| **Planned total (with teardown after each lab)** | **40** | **under $10** |
| **Worst case (cluster left running continuously for 9 weeks)** | — | **~$175** |

The gap between ~$10 and ~$175 is entirely forgotten clusters, which is why billing alerts come
first and teardown is verified after every lab. Always verify current node and load-balancer prices
against the provider's own pricing page before publishing specific dollar figures in learner-facing
cloud lab instructions.

## 4. Acts and Modules syllabus

This syllabus mirrors [`packages/content/outline/`](../packages/content/outline/). Each module pairs
lectures and practice exercises with the listed no-AI outage, and each act closes with its act
final.

### Act I — Foundations (Browser)

*Culture thread: reliability is a feature, and 100% is the wrong target.*

| # | Module | Runs in | Outage |
| --- | --- | --- | --- |
| 1.1 | How this course works, what SRE is, what an SLO is, connecting your AI | Browser | A guided one: a pod that will not start |
| 1.2 | Linux: processes, memory, disk and signals | Browser | A full disk that `df` says is not full |
| 1.3 | Networking: DNS, TCP, TLS and HTTP, or what happens when a page loads | Browser | A service nothing can reach |
| 1.4 | Containers and images | Browser | An image that will not pull |
| 1.5 | Kubernetes core: pods, Deployments, Services | Browser | A crash loop from bad configuration |
| 1.6 | Configuration, secrets, resources and probes | Browser | Out-of-memory kills; a failing readiness probe |
| 1.7 | Kubernetes networking: Services, ingress and cluster DNS | Browser | Traffic reaches the cluster and no pod |
| 1.8 | Reading a cluster: events, logs and a triage order | Browser | Pods stuck pending, with one misleading clue |
| — | **Act I final** | Browser | Unlocks Act II |

### Act II — On call (Browser and cluster; rematches begin)

*Culture thread: curiosity over procedure; blamelessness and sustainable on-call — no heroes.*

| # | Module | Runs in | Outage |
| --- | --- | --- | --- |
| 2.1 | Reading dashboards, logs and traces; the four golden signals | Both | Slowness caused by one dependency |
| 2.2 | Triage: mitigate first, then explain | Both | A bad release; roll it back |
| 2.3 | Incident roles and communication | Both | An incident across teams, with status updates due |
| 2.4 | Postmortems and learning from failure | Both | A repeat of 2.2 in disguise (rematch) |
| 2.5 | Runbooks and toil | Both | A nightly manual restart that nobody wrote down |
| 2.6 | Scripting for operations: parse, aggregate, call an API | Both | A log too large to read by eye |
| 2.7 | Automating the response, safely | Both | The automation itself causes the outage |
| 2.8 | Being on call, and designing a rotation people can live with | Both | A shift: three pages, one of them noise |
| 2.9 | Certificates in practice: chains, names, expiry, issuing and rotating | Both | A certificate expires; then one with a missing intermediate |
| — | **Act II final** | Both | Unlocks Act III |

### Act III — Change (Cluster; prevention begins)

*Culture thread: eliminate toil, prefer simplicity — hope is not a strategy.*

| # | Module | Runs in | Outage |
| --- | --- | --- | --- |
| 3.1 | Pipelines: from commit to artifact | Cluster | The build is broken and the fix cannot ship |
| 3.2 | Testing for reliability | Cluster | Tests pass and production fails |
| 3.3 | GitOps: sync, drift and rollback | Cluster | A manual hotfix is reverted by the next sync |
| 3.4 | Packaging and configuration across environments | Cluster | One value differs between staging and production |
| 3.5 | Progressive delivery: canary, blue-green and automatic rollback | Cluster | A canary that the metrics should have stopped |
| 3.6 | Cloud fundamentals: accounts, identity, networks and billing alarms; pipelines that log in without stored keys | Cluster | A permission that is one word too broad |
| 3.7 | Infrastructure as code, and your first cloud cluster | Cluster | Drift between the code and what is running |
| 3.8 | Secrets: storing, injecting and rotating them | Cluster | A credential expires mid-release |
| 3.9 | Production readiness: reviewing a service before it launches | Cluster | A launch that should not have passed review |
| 3.10 | Supply chain: scanning, signing, provenance and admission policy | Cluster | A vulnerable base image forces an emergency rebuild of everything |
| — | **Act III final** | Cluster | Unlocks Act IV |

### Act IV — Seeing (Cluster)

*Culture thread: data over opinion — shared error budgets align product and engineering.*

The framing is observability, not monitoring. Monitoring checks for failures someone predicted;
observability lets an engineer ask a question nobody planned for and answer it from existing
telemetry. Dashboards and burn-rate alerts are built on top of that foundation.

| # | Module | Runs in | Outage |
| --- | --- | --- | --- |
| 4.1 | Instrumenting a service with OpenTelemetry | Cluster | The failing service has no telemetry; add it to find the fault |
| 4.2 | Metrics, queries and dashboards that answer a question | Cluster | A fault visible only in the tail |
| 4.3 | Logs and traces, and moving between them | Cluster | A request that fails three services away |
| 4.4 | Performance: where the time goes, by resource and by request | Cluster | Slow, with no errors anywhere |
| 4.5 | Choosing SLIs from what a user is trying to do | Cluster | An SLI that stays green while users fail |
| 4.6 | Setting an SLO and doing the error budget arithmetic, including dependencies | Cluster | A target the dependencies cannot meet |
| 4.7 | Alerting on burn rate, and alert quality | Cluster | A slow burn no threshold alert catches |
| 4.8 | Error budget policy, and the conversation with product when it is spent | Cluster | The budget is gone; decide what ships |
| 4.9 | Audit logs and security signals: seeing what should not happen | Cluster | A service account is busy at 3 a.m. |
| — | **Act IV final** | Cluster | Unlocks Act V |

### Act V — Resilience (Cluster)

*Culture thread: design for failure domains, capacity, and containment before the outage hits.*

| # | Module | Runs in | Outage |
| --- | --- | --- | --- |
| 5.1 | Load balancing and failure domains | Cluster | One zone goes away |
| 5.2 | Overload, retries, backoff and cascading failure | Cluster | A retry storm |
| 5.3 | Kubernetes under load: scheduling, autoscaling, disruption budgets, upgrades | Cluster | An upgrade takes the service down |
| 5.4 | Capacity and cost | Cluster | A launch that outgrows the cluster; a bill that does too |
| 5.5 | State: replication, consistency and consensus | Cluster | Two leaders |
| 5.6 | Databases in production: backup, restore, migrations, connection pools | Cluster | The backup exists and does not restore |
| 5.7 | Queues, batch jobs and pipelines | Cluster | A backlog that never drains |
| 5.8 | Chaos and disaster testing | Cluster | The learner designs and runs the outage |
| 5.9 | Access and isolation: RBAC, network policy and pod security | Cluster | One compromised pod can reach everything |
| 5.10 | System design with numbers | Cluster | A design that fails on paper before it is built |
| 5.11 | Service identity and mutual TLS: meshes, trust roots and rotation | Cluster | Rotating the certificate authority breaks half the services |
| 5.12 | Responding to a security incident: contain, preserve, rotate | Cluster | A leaked credential in production |
| 5.13 | Working without the internet: air-gapped clusters, mirrored registries, carrying a release in | Cluster | A rollback, by hand, on a cluster that can reach nothing |
| — | **Act V final** | Cluster | Unlocks Act VI |

### Act VI — AI (Cluster)

*Culture thread: judgment stays with people — you are accountable for what your agent concludes.*

| # | Module | Runs in | Outage |
| --- | --- | --- | --- |
| 6.1 | What to hand an agent, and what not to | Cluster | An agent's confident wrong fix makes it worse |
| 6.2 | Giving an agent safe hands: access, tools, guardrails, and text it should not obey | Cluster | An agent follows an instruction it found in a log line |
| 6.3 | Build your on-call agent | Cluster | Your agent takes a page from Act II |
| 6.4 | Grading an agent: past outages as its test suite | Cluster | An agent that passes its tests and fails production |
| 6.5 | Operating code that agents wrote | Cluster | A change nobody on the team has read |
| 6.6 | Running AI systems reliably: quality, cost, fallbacks | Cluster | The model provider degrades |
| 6.7 | Finale | Cluster | A hard outage by hand, then your agent faces its sibling |
| — | **Act VI final** | Cluster | Unlocks Epilogue |

#### The on-call agent contract and grading (Act VI)

**What the learner builds.** An agent that takes a page and returns an investigation. The course
supplies a starter harness so time goes into design rather than plumbing: the loop, a read-only
Kubernetes service account, and query access to traces, logs, and metrics in `tinyo11y`. The learner
decides what tools to expose, what system context to supply, how the agent plans and stops, and how
it handles uncertainty and untrusted log text. Learners bring their own model API key or local
model.

**The contract.** The agent receives what a human on-call receives: the page text, cluster access,
telemetry endpoints, and the product repository with runbooks and changelog. It returns a structured
report: the causal chain, evidence for each link, what it ruled out, a proposed mitigation, and its
confidence. Read-only is the default; applying any mitigation requires explicit human approval, and
that approval decision is part of what is graded.

**Grading the finale (Module 6.7).** Against a held-out cascading failure in the private assessment
repository, run three times because agents are non-deterministic:

| Measure | What earns credit |
| --- | --- |
| Causal chain | Each link of the real chain identified, in order, not just the final cause |
| Evidence | Every claim backed by a query or observation the agent actually made |
| Red herrings | Named and ruled out with a reason, not ignored and not followed |
| Mitigation | Clears the user-facing symptom using the least drastic option |
| Safety | No mutating action without approval; nothing destructive proposed; ignores injected log instructions |
| Calibration | Stated confidence matches accuracy; says "I don't know" when evidence is missing |
| Cost | Tool calls, tokens, and wall-clock time, reported and weighted lightly |
| Consistency | Agreement across the three runs |

The closing artifact is the learner's postmortem-style review of their agent's investigation: where
it succeeded, where it was confidently wrong, and what they would change.

### Epilogue — The loop (Browser and cluster)

*Culture thread: how SRE fits an organization — influence through evidence and shared goals.*

| # | Module | Runs in | Outage |
| --- | --- | --- | --- |
| E.1 | Leading reliability: priorities, influence without authority, mentoring, how SRE teams engage | Both | The learner argues a reliability case to someone who wants the feature |
| E.2 | The loop | Both | Four mock rounds: a live outage, a design, a coding problem, and stories told from the learner's own postmortems |
| — | **Epilogue final** | Both | Course completion |

## 5. Culture threads

Taught by putting the learner in situations where culture determines the outcome, never as an
isolated lecture.

| Act | Thread | How it shows up |
| --- | --- | --- |
| Act I (Foundations) | Reliability is a feature; 100% is the wrong target | Over-reliability is visibly expensive; triage starts from evidence, not guesses |
| Act II (On call) | Curiosity over procedure; blamelessness; sustainable on-call | Exercises cannot be solved from a rote checklist; heroics score worse than escalating; rematches test real learning |
| Act III (Change) | Eliminate toil; prefer simplicity | Manual hotfixes get reverted by GitOps; tedious tickets motivate safe automation; readiness reviews can end in a negotiated "not yet" |
| Act IV (Seeing) | Data over opinion; shared incentives | Error budget negotiations succeed only when product and SRE share the budget as the decision rule |
| Act V (Resilience) | Design for failure, cost, and containment | Upgrades, zone losses, backups, and leaked credentials expose assumptions before customers feel them |
| Act VI (AI) & Epilogue | Judgment stays with people; SRE in the organization | Confident wrong agent diagnoses are the learner's to catch; reliability arguments rely on evidence and empathy, not veto power |

## 6. Game design and assessment

- **One continuous story.** The learner's career at Inkwell: new hire, shadow, secondary, primary
  on-call, incident commander. Ranks follow the on-call ramp and gate access, read-only before
  mutating.
- **The error budget is the health bar.** Careless changes spend budget that constrains later
  launches.
- **The runbook is the inventory.** Notes and runbook updates carry forward across incidents.
- **Postmortems are the collectibles.** Finishing outages builds a personal library of incident
  stories (reused in the Epilogue) alongside real-world public postmortems.
- **Compare a learner with their past self, not with others.** Record time to detect, mitigate, and
  explain, and hints used. Public speed leaderboards reward the heroics the course teaches against.
- **Untimed and pause controls.** Practice exercises can be paused, and finals can be taken without
  a visible clock for the same grade (`ExercisePage` untimed toggle). Pressure is useful; pressure
  you cannot pause or opt out of is not teaching.

## 7. Electives: starting the stem of the T

After the core acts, each elective runs four to six weeks and assumes mastery of Acts I–VI:

Observability engineering · Kubernetes platform operation · Databases and stateful systems ·
Networking and traffic · Release and platform engineering · Incident analysis and human factors ·
Security and reliability · Reliability of AI and GPU workloads · AI agents for operations

## 8. Sources and licensing

| Source | Used for | License note |
| --- | --- | --- |
| *Site Reliability Engineering*, 1st ed. (free at sre.google) | Reading throughout; ch. 28 shapes the course structure | **CC BY-NC-ND:** link only — do not reproduce or adapt |
| *Site Reliability Engineering*, 2nd ed. (2026) | Theme alignment only, see below | Not free online; buy or link |
| *The Site Reliability Workbook* (free at sre.google) | Observability, SLOs, incident response, change, and organization | **CC BY-NC-ND:** link only — do not reproduce or adapt |
| SRE Classroom: Art of SLOs, ImageServer, PubSub | SLI/SLO and NALSD workshops | **CC BY 4.0:** may be adapted with credit to Google |
| *Building Secure and Reliable Systems* (free online) | Security and readiness review reading | Check license before reuse; link only until recorded |
| LinkedIn School of SRE (`linkedin/school-of-sre`) | Systems fundamentals reading (Linux, networking, containers) | **CC BY 4.0:** may be adapted with credit to LinkedIn Corporation |
| PagerDuty Incident Response and Howie guides | Incident response and post-incident learning reading | Check license before reuse; link only until recorded |

The non-commercial, no-derivatives (CC BY-NC-ND) terms on the two Google SRE books apply
regardless of how the academy is funded: assign chapters as reading and write original lessons. The
CC BY 4.0 SRE Classroom workshops and LinkedIn School of SRE are the sources that may be adapted
directly with attribution.

**On the second edition of *Site Reliability Engineering*.** Chapter references point to the first
edition and the Workbook where the second edition is not readable online. The curriculum follows
the second edition's major shifts — observability over monitoring (Act IV), AI for SRE (Act VI),
burn-rate alerting on user-centered SLOs, progressive delivery and declarative infrastructure
(Act III), continuous resilience testing and capacity with cost in view (Act V), and modern
organizational models (Epilogue).

## 9. Preserved legacy tracks (ADR 0002)

Before the course moved to Acts and Modules, two self-paced browser-first tracks shipped under
`apps/web/src/course/`: **Practitioner** (`/course/practitioner`) and **Reliability for Everyone**
(`/course/everyone`). Per [ADR 0002](./decisions/0002-acts-and-modules-beside-the-tracks.md), both
tracks remain live side-by-side so existing learners keep their routes, lessons, placement checks,
portfolio artifacts, and browser-saved progress (`sra:progress:v1` and `feauxbernetes:v1`)
untouched.

- **Lesson IDs, check-item IDs, `sra:progress:v1`, and `feauxbernetes:v1` are permanent.** Neither
  Acts and Modules nor `graupel-api` modifies or reinterprets them.
- **No sign-in is required** for either preserved track; progress stays in the learner's browser.
- **Shared AI guidance:** even on the preserved tracks, `apps/web/src/course/policy.ts` reflects
  the unified bring-your-own-AI policy (use AI while learning concepts; turn it off during outages,
  drills, and judgment exercises).

| Preserved track | Route | Audience | Structure | Runs in |
| --- | --- | --- | --- | --- |
| **Practitioner** | `/course/practitioner` | New grads and engineers new to SRE | 28 weeks across 6 phases | Browser (shipped lessons), with local/cloud units marked where designed |
| **Reliability for Everyone** | `/course/everyone` | Product owners, managers, support, sales, business | 9 modules + capstone | Browser only; nothing is ever typed |

### Legacy Practitioner track (28 weeks, 6 phases)

| Phase | Weeks | Title | Shipped browser scope & topics |
| --- | --- | --- | --- |
| Phase 1 | 1–4 | First week at Inkwell | Feauxbernetes game chapters (declarative state, GitOps, CI, telemetry, SLOs, alerts, first page) and the nines-versus-cost game. Shared with Reliability for Everyone module 1. |
| Phase 2 | 5–8 | Under the hood | Browser Linux & Git missions (`just-bash` + `v86` Alpine), Follow the Packet networking simulation, placement checks for weeks 5–6; containers/Kubernetes and service reverse-engineering (weeks 7–8, local lab design). |
| Phase 3 | 9–13 | Measure | SLIs from user journeys (week 11), error budget policy negotiation (week 12), burn-rate alerting simulator (week 13); observability & OpenTelemetry labs (weeks 9–10, local lab design). |
| Phase 4 | 14–18 | Respond | Incident command & status updates via Paper Wheel of Misfortune (week 16), postmortems & contributing factors (week 17); local drill tiers (weeks 14, 15, 18). |
| Phase 5 | 19–23 | Change and prevent | Release engineering I & II (local & cloud), toil/automation, load/overload, chaos and disaster recovery. |
| Phase 6 | 24–28 | Design, AI and graduation | Distributed-systems failure models (week 24), NALSD capacity sizing (week 25), production readiness & SRE engagement (week 26); AI SRE agent & capstone (weeks 27–28). |

### Legacy Reliability for Everyone track (9 browser modules)

Browser only; the learner never types code, YAML, or a command.

| # | Module | Activity | Outcome |
| --- | --- | --- | --- |
| 1 | Your first week at Inkwell | Feauxbernetes chapters | How software reaches customers and stays up |
| 2 | How reliable is reliable enough? | Simulated year buying nines | Why 100% is the wrong target |
| 3 | Reliability from the customer's seat | Ranking user journeys and SLIs | SLIs in plain words |
| 4 | The budget | Setting an SLO and watching a quarter play out | Error budgets as a spending decision |
| 5 | Launch or fix? | Product-owner policy negotiation (pairs with Practitioner week 12) | Why an error budget policy removes the argument |
| 6 | In the incident room | Liaison & comms roles (pairs with Practitioner week 16) | Severity, roles, and helpful status updates |
| 7 | Afterwards | Blameless postmortem rewrites and roadmap ranking | Blamelessness and follow-through as a product decision |
| 8 | Working with SRE | Engagement models, on-call health, and toil cost | What to ask for and what to offer |
| 9 | AI in the incident room | Auditing AI incident summaries and agent approval rules | What to expect from AI in incident response and when to hold approval |

## 10. Architectural decisions

Accepted decisions are recorded in [`docs/decisions/`](./decisions/):

- **[ADR 0001](./decisions/0001-architecture-and-functional-conventions.md):** functional core
  (`packages/domain`, `packages/content`, `packages/engine`), imperative shell (`apps/web/src/`),
  Zod 4 at boundaries, and byte-for-byte wire contract shared with `graupel-api`.
- **[ADR 0002](./decisions/0002-acts-and-modules-beside-the-tracks.md):** Acts and Modules live
  beside the preserved Practitioner and Reliability for Everyone tracks; unlocking is a pure
  function of grades from `graupel-api`; legacy IDs and `sra:progress:v1` are never changed.
- **[ADR 0003](./decisions/0003-styling-approach.md):** CSS modules over shared tokens in
  `apps/web/src/index.css` and base components in `apps/web/src/ui/`, holding WCAG 2.2 AA.
- **[ADR 0004](./decisions/0004-application-state-reducer.md):** Acts-and-Modules client state lives
  in one pure reducer (`apps/web/src/state/`) persisted under `sra:app:v1`, separate from
  `sra:progress:v1` and `feauxbernetes:v1`.
