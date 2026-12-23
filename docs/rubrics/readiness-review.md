# Rubric: Readiness review

|           |                                                                                                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Artifact  | A written production readiness review covering operational and security-as-reliability checks, separated blockers and follow-ups, exit criteria, and a clear launch decision |
| Week      | 26, Practitioner                                                                                                                                                             |
| Of        | The product released in week 20; until the local and cloud labs ship, Inkwell Gradebook Sync (from the week 26 dossier)                                                      |
| Lesson    | `production-readiness-and-engagement`, which ends with it as the Keep: the learner scores their review against these checks on the page                                      |
| Source    | [`docs/design/week-26-wider-job.md`](../design/week-26-wider-job.md)                                                                                                         |
| Good when | Another SRE and the product lead can verify every claim, see exactly why the decision is Launch, Launch with conditions, or Not yet, and know what closes each blocker       |

Inkwell Gradebook Sync and Inkwell Attendance Alerts are made up. The launch-checklist and
engagement-model ideas are linked only as reading in [_Site Reliability Engineering_, ch. 27
("Reliable Product Launches at Scale")](https://sre.google/sre-book/reliable-product-launches/) and
[ch. 32 ("The Evolving SRE Engagement Model")](https://sre.google/sre-book/evolving-sre-engagement-model/),
[_The Site Reliability Workbook_, ch. 18–21](https://sre.google/workbook/engagement-model/), and
[_Building Secure and Reliable Systems_](https://sre.google/books/building-secure-reliable-systems/)
(link-only, never reproduced). This rubric, its form, and its examples are original.

## The form

```text
Production readiness review: <service name>
  Owner & launch scope:    <owning team, target environment/customers, target launch date>
  Evidence across 9 areas:
    1. Architecture:       <summary + status>
    2. SLOs:               <targets, window, error budget policy + status>
    3. Dashboards/alerts:  <burn-rate alerts, golden signals + status>
    4. Runbooks:           <alert links, tested procedures + status>
    5. Capacity numbers:   <peak arithmetic, load-test & zone-loss headroom + status>
    6. Dependencies:       <timeouts, retries, certs/auth + status>
    7. Rollback plan:      <app & schema compatibility, tested rollback time + status>
    8. Secrets & access:   <credential scoping, rotation, prod change audit trail + status>
    9. Backup & restore:   <snapshot schedule + dated, verified restore test evidence + status>
  Launch-blocking findings:
    - <finding>: <why it blocks launch> | Owner: <name/team> | Exit check: <verifiable proof>
  Non-blocking follow-ups:
    - <finding>: <why it can wait> | Owner: <name/team> | Due: <window>
  Decision:                <Launch | Launch with conditions | Not yet> — <one-paragraph justification>
  Day-one pager & model:   <who holds the pager on day one, SRE engagement model, hand-back bar>
```

## Criteria

| ID                        | Check                                                                                                                                                                              | Yes when                                                                                                                                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `service-and-scope`       | Does the review name the service, its owners, its launch scope, and its target date?                                                                                               | It states the exact service, owning engineering team, who receives traffic on day one, and the target launch window.                                                                                       |
| `nine-areas-checked`      | Does it record concrete evidence across architecture, SLOs, observability, runbooks, capacity, dependencies, rollback, secrets/access, and backup/restore?                         | All nine areas appear with specific observations, numbers, or test dates — not bare "OK" checkmarks or skipped sections.                                                                                   |
| `security-as-reliability` | Does it check security controls whose failure causes an outage or blocks recovery (certificate ownership/expiry, least-privilege credentials, and production change audit trails)? | It explicitly verifies who owns and renews TLS/signing certificates, whether credentials are scoped and rotatable without downtime, and whether production changes leave an attributable audit trail.      |
| `blockers-separated`      | Does it separate launch-blocking findings from non-blocking follow-ups and say why each blocker cannot ship as-is?                                                                 | Launch blockers are listed apart from post-launch follow-ups, every blocker states the customer or recovery harm it would cause, and minor polish or already-healthy areas are not inflated into blockers. |
| `clear-verdict`           | Does it state one explicit decision (`Launch`, `Launch with conditions`, or `Not yet`) that follows from the findings?                                                             | One decision is stated plainly and matches the severity of the open blockers (never approving unconditional `Launch` while launch-blocking findings remain open).                                          |
| `exit-criteria-owned`     | Does every launch-blocking finding (or launch condition) name an owner and a concrete verification check that closes it?                                                           | Each blocker names who will fix it and the exact proof needed to clear the gate (such as a timed restore log, a rotated scoped secret, or an automated renewal test), not vague promises like "fix later". |
| `engagement-and-pager`    | Does it state who holds the pager on day one and what SRE engagement model applies (including conditions for handing the pager back)?                                              | It names the primary on-call rotation for launch, states the SRE engagement model (such as Consulting, Platform, Embedded, or Self-managed), and names the SLO/toil bar that governs ongoing SRE support.  |

## Scoring

The folder's rule: no pass mark and no comparison with anyone else. Each "no" names what to add.
The readiness review is finished when all seven checks are yes.

## Worked example

This worked example is for a different product than the lesson's Inkwell Gradebook Sync:
**Inkwell Attendance Alerts** (an SMS and email parent-notification service preparing to launch
for Maplewood and Oakridge school districts). It ends in a justified **Not yet** and shows every
check without handing over the Gradebook Sync review.

```text
Production readiness review: Inkwell Attendance Alerts

Owner & launch scope
  Owner team:       Parent Communications (5 engineers; primary on-call rotation of 5)
  Launch scope:     Morning absence SMS and email alerts for 45,000 families in Maplewood and
                    Oakridge school districts
  Target date:      September 8 (10 days away)

Evidence across 9 areas
  1. Architecture:       Stateless notification workers in 3 availability zones pulling from a
                         managed queue, with per-district rate limiters and a dead-letter queue
                         for invalid phone numbers. Healthy.
  2. SLOs:               99.9% notification dispatch availability over 30 days; 99% of morning
                         absence alerts sent within 10 minutes of teacher submission. Error
                         budget policy co-signed with Product on August 22. Healthy.
  3. Dashboards/alerts:  Golden-signal Grafauxna dashboard and multi-window burn-rate alerts
                         (2% in 1h, 5% in 6h) wired to PagerDoody. A per-school delivery funnel
                         chart for Support is scheduled for sprint 2 after launch (non-blocking).
  4. Runbooks:           Tested runbooks exist for SMS carrier 429 throttling, queue lag, and
                         worker crash loops. A draft runbook for bulk CSV opt-out imports is
                         still in review (non-blocking — tool runs once a semester).
  5. Capacity numbers:   Morning 08:30 burst sized at 900 messages/sec (6× daily average); load
                         test held 1,800 messages/sec across 3 zones with 1 zone drained. Healthy.
  6. Dependencies:       Primary SMS gateway has circuit breakers and automatic failover to a
                         secondary carrier. BLOCKER: the webhook signing certificate for the
                         district attendance feed expires in 14 days under a former contractor's
                         email with no automated renewal or expiry alert.
  7. Rollback plan:      Argh CD rolls back worker images in 90 seconds; schema migration uses
                         expand-contract and was rollback-tested in staging on August 25. Healthy.
  8. Secrets & access:   BLOCKER: one shared `notify_admin` API key is embedded in both live
                         workers and engineers' local debugging scripts, so rotating it knocks
                         out live sends. BLOCKER: engineers edit carrier routing rules directly
                         in the production database with audit logging turned off.
  9. Backup & restore:   Nightly snapshots and WAL archiving are enabled. BLOCKER: no restore
                         drill has been run against the opt-out preferences table; restoring
                         the wrong state would text parents who legally opted out.

Launch-blocking findings
  1. Expiring webhook signing certificate with no owner (Security as reliability):
     Why it blocks: At day 14, attendance ingestion stops completely across both districts.
     Owner: Priya Nair (Parent Comms)
     Exit check: Automated renewal configured under team-owned alias, cert rotated in staging,
     and 30-day expiry alert verified firing on a test cert.
  2. Shared `notify_admin` API key across production and engineers (Security as reliability):
     Why it blocks: Any key leak or engineer offboarding forces live notification downtime during
     rotation and hides which caller changed carrier state.
     Owner: Sam Rivera (Parent Comms)
     Exit check: Separate scoped service key in secret manager, read-only human access, and a
     zero-downtime dual-key rotation drill recorded in staging.
  3. No audit trail on production carrier routing edits (Security as reliability):
     Why it blocks: During a morning send outage, on-call cannot tell what changed or rule out
     unauthorized edits to SMS routing.
     Owner: Priya Nair (Parent Comms)
     Exit check: Routing changes moved to GitOps pull requests with database audit logging on
     and a sample change visible in the immutable audit log.
  4. Untested restore of parent opt-out preferences (Reliability):
     Why it blocks: Unverified backups risk losing legal SMS opt-out records during corruption.
     Owner: Devon Patel (Parent Comms)
     Exit check: Timed point-in-time restore drill in staging completing under 30 minutes with
     row-count and checksum match on `opt_out_preferences`.

Non-blocking follow-ups
  1. Per-school Support delivery funnel chart:
     Why it can wait: SLO burn-rate alerts and traces already catch delivery drops for on-call.
     Owner: Casey Park | Due: Within 14 days of launch.
  2. Bulk CSV opt-out import runbook:
     Why it can wait: Used once per semester during business hours, not on the paging path.
     Owner: Sam Rivera | Due: Within 30 days of launch.

Decision
  Not yet — Hold general launch by two weeks until all four launch-blocking findings pass their
  exit checks. Architecture, SLOs, capacity, and rollback are already solid, so a focused
  remediation sprint closes the expiring certificate, shared API key, missing audit log, and
  untested restore cleanly before real families depend on morning attendance notices.

Day-one pager & SRE engagement model
  Primary pager:     Parent Communications' 5-engineer rotation carries primary on-call on day
                     one (currently 1.4 pages/shift in staging, 18% measured toil).
  Engagement model:  Time-boxed Consulting / PRR review (2 SRE units) through re-review and
                     launch week; no permanent Embedded SRE needed.
  Hand-back / bar:   If the team later requests shared SRE on-call support, entry requires
                     holding the 99.9% SLO, measured toil under 50%, and passing a fresh PRR;
                     if toil or unfixed pages exceed the cap, pager ownership returns to dev.
```

### Where it shows

| ID                        | Where it shows                                                                                                                                                          |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `service-and-scope`       | `Owner & launch scope` names Inkwell Attendance Alerts, Parent Communications (5 engineers), 45,000 families in Maplewood & Oakridge, and September 8                   |
| `nine-areas-checked`      | `Evidence across 9 areas` records specific numbers, test dates, and concrete status for all 9 numbered areas                                                            |
| `security-as-reliability` | Items 6 and 8 explicitly verify and flag the unowned 14-day cert, the shared `notify_admin` key, and disabled production audit logging                                  |
| `blockers-separated`      | Four blockers are separated from two non-blocking follow-ups (Support chart, CSV runbook), and healthy sections (architecture, SLOs, capacity, rollback) stay unblocked |
| `clear-verdict`           | `Decision` states `Not yet` and ties the two-week hold directly to the four open blockers                                                                               |
| `exit-criteria-owned`     | Every one of the four blockers names an owner and a concrete, verifiable exit check (test alert, dual-key rotation drill, audit log entry, timed restore drill)         |
| `engagement-and-pager`    | `Day-one pager & SRE engagement model` names Parent Comms' 5-engineer rotation, the 2-unit Consulting/PRR model, and the 50% toil / SLO bar for ongoing support         |

## Weaker example

```text
PRR: Attendance Alerts

Reviewed the launch checklist with the team. Architecture looks good, dashboards are up, and
backups are turned on in the cloud console. There are a few security cleanups (an old cert and
shared admin key) that they will tidy up after launch.

Decision: Launch. SRE will help watch the alerts during launch week.
```

This review waves a service into production on a handshake. It checks neither restore evidence nor
rollback safety, waives an expiring certificate and shared admin credential until "after launch",
and quietly puts SRE on the hook for alerts without an engagement model or pager boundary.

| ID                        | Yes or no | Note                                                                                                                                             |
| ------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `service-and-scope`       | No        | Names no owning team, customer scope, traffic size, or launch date — a reader cannot tell what blast radius is being approved.                   |
| `nine-areas-checked`      | No        | Skips SLOs, runbooks, capacity numbers, dependencies, and rollback entirely, and treats "backups are turned on" as restore proof.                |
| `security-as-reliability` | No        | Mentions an expiring cert and shared key in passing without checking audit trails or recognizing that both cause immediate availability outages. |
| `blockers-separated`      | No        | Lumps critical outage timers into "a few security cleanups" to do after launch instead of separating blockers from follow-ups.                   |
| `clear-verdict`           | No        | Approves unconditional `Launch` even though known launch-blocking security and recovery gaps are still open.                                     |
| `exit-criteria-owned`     | No        | "Tidy up after launch" names no owner, no deadline, and no verifiable exit check.                                                                |
| `engagement-and-pager`    | No        | "SRE will help watch the alerts" creates unbudgeted shadow on-call load with no engagement model, toil ceiling, or hand-back boundary.           |

## Notes

- **Temporary week-20 gap:** When the local and cloud labs ship and you have released a product in
  week 20, run this exact rubric on your week 20 release instead of Inkwell Gradebook Sync.
- **The score is not saved.** Like earlier rubrics, the ticks live on the lesson page while it is
  open. The rubric IDs are permanent, for the day they are stored.
