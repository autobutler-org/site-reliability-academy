### Scope note: running the review in the browser

In this browser lesson, you run the production readiness review on **Inkwell Gradebook Sync’s** written dossier below because the week 20 cloud release needs the local and cloud labs, which are not built yet. When you have released a product in week 20, run this same review on it.

### How the two-part exercise works

1. **Part 1 — SRE lead engagement decisions and team health:**
   - You have **6 sustainable SRE capacity units** for the next two quarters across four Inkwell services.
   - For each service, read the signals an SRE lead checks before committing: whether SLOs exist, whether toil is measured, pager load per engineer, and whether the product team can carry its own pager.
   - Notice **Legacy PDF & CSV Exports**, which is currently carried on SRE’s pager with no SLO and unmeasured toil. Besides **Embedded (3)**, **Consulting (2)**, **Shared platform (1)**, and **Self-managed (0)**, you also have **Hand the pager back (0)** to return an unowned service to its developers.
   - Unlike a manager’s planning tool that blocks over-allocation up front, this exercise lets you submit an over-committed plan above 6 units and watch what happens to SRE team health — toil, pages per engineer, project time, and attrition risk — across Q1 and Q2.

2. **Part 2 — Production readiness review (Inkwell Gradebook Sync):**
   - Read all nine sections of the dossier: architecture, SLOs, dashboards and alerts, runbooks, capacity numbers, dependencies, rollback plan, secrets and access, and backup and restore evidence.
   - Rate each item as **No finding (looks good)**, **Non-blocking finding (follow-up)**, or **Launch-blocking finding**. Look closely for security gaps that act as reliability failures (expiring certificates without owners, shared admin credentials, and missing production audit trails) as well as broken rollbacks and untested restores.
   - Pick your launch decision — **Launch**, **Launch with conditions**, or **Not yet** — and play the launch through its first 30 days. More than one decision is defensible when you separate real launch blockers from non-blocking follow-ups and healthy areas; blocking on nothing and blocking on everything both go wrong.

### The readiness review form

For the Keep below, write a production readiness review away from this page using this structure:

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
