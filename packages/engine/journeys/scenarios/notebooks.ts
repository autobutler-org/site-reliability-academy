import type { JourneysScenario } from '../types'

export const INKWELL_NOTEBOOKS_JOURNEYS: JourneysScenario = {
  id: 'notebooks-journeys',
  title: "Reliability from the customer's seat",
  product: 'Inkwell Notebooks',
  description:
    'Rank four Inkwell Notebooks user journeys from most critical to least critical for customers, then choose one plain-words measurement for each journey that actually captures what customers feel.',
  seed: 301,
  journeys: [
    {
      id: 'write-and-save',
      title: 'Write and save a document',
      summary:
        'A subscriber types in the editor and saves edits (manually or through autosave) so their draft is safely stored.',
      volumeNote: 'Tens of thousands of saves every hour across 50,000 paying subscribers.',
      impactNote:
        'If saving fails or hangs, writers lose work they cannot easily recreate and stop trusting the product.',
      priority: 1,
      priorityReason:
        'saving drafts is the core promise of Inkwell Notebooks, and failed saves lose real customer work.',
      candidates: [
        {
          id: 'save-good',
          label:
            'Share of save requests that succeed within 1 second, measured at the front door where customer traffic arrives',
          detail:
            'Counts every save attempt reaching the edge load balancer and marks it good only when it completes cleanly under 1 second.',
          kind: 'good',
          sliTerm: 'Availability + latency SLI, measured at the load balancer',
          explanation:
            'Tracks both whether saves succeed and whether they feel fast, measured right at the front door where customers feel every failure.',
        },
        {
          id: 'save-cpu',
          label: 'Average CPU usage on the editor servers stays below 70%',
          detail: 'Watches how busy the editor machines are across the cluster.',
          kind: 'flawed',
          flaw: 'server-side',
          explanation:
            'Customers never feel server CPU — editor boxes can sit at 20% CPU waiting on a stuck database while every save fails.',
        },
        {
          id: 'save-behind-lb',
          label:
            'Share of saves the editor app finishes without error, counted inside the app after the load balancer',
          detail: 'Counts only requests that make it past the load balancer into the editor code.',
          kind: 'flawed',
          flaw: 'blind-vantage',
          explanation:
            'Measuring behind the load balancer misses every save dropped before it reaches the app, so the chart looks 100% healthy while customers see errors.',
        },
        {
          id: 'save-average',
          label: 'Average save time across all customers stays under 500 milliseconds',
          detail: 'Takes one arithmetic mean across every save completed each hour.',
          kind: 'flawed',
          flaw: 'average-hides-tail',
          explanation:
            'An average hides the slow tail: 95% fast saves keep the mean low even while 1 in 20 writers stares at a frozen spinner for ten seconds.',
        },
      ],
    },
    {
      id: 'checkout-subscribe',
      title: 'Upgrade or renew a subscription',
      summary:
        'A visitor or school-district buyer enters payment details to start, upgrade, or renew a paid Notebooks plan.',
      volumeNote: 'Hundreds of paid checkouts and renewals every day.',
      impactNote:
        'When checkout breaks or stalls, customers trying to pay walk away and Inkwell loses direct revenue.',
      priority: 2,
      priorityReason:
        'blocked upgrades and renewals cost direct revenue, though fewer people check out each hour than save edits.',
      candidates: [
        {
          id: 'checkout-good',
          label:
            'Share of checkout attempts that finish with a confirmed receipt within 2 seconds, measured at the load balancer',
          detail:
            'Counts every valid checkout attempt arriving at the front door and checks for a confirmed result within 2 seconds.',
          kind: 'good',
          sliTerm: 'Availability + latency SLI, measured at the load balancer',
          explanation:
            'Captures the complete outcome customers care about — a confirmed payment fast enough not to abandon — from the front door where dropped requests still count.',
        },
        {
          id: 'checkout-restarts',
          label: 'Number of times a billing copy restarts in a week',
          detail: 'Counts container restarts across the billing service fleet.',
          kind: 'flawed',
          flaw: 'server-side',
          explanation:
            'Copy restarts are an internal server count customers never feel when other copies keep serving, and a broken coupon bug can fail checkouts with zero restarts.',
        },
        {
          id: 'checkout-behind-lb',
          label: 'Share of payments approved inside the billing service once a request reaches it',
          detail: 'Records success inside the billing app after edge routing and load balancing.',
          kind: 'flawed',
          flaw: 'blind-vantage',
          explanation:
            'Counting only requests that reach the billing service misses every buyer turned away by a misconfigured load balancer or broken front-door rule.',
        },
        {
          id: 'checkout-rare',
          label:
            'Share of annual school-district wire-transfer invoices that clear on the first try',
          detail: 'Tracks a handful of large yearly bank transfers from institutional buyers.',
          kind: 'flawed',
          flaw: 'too-rare',
          explanation:
            'Annual wire-transfer invoices happen too rarely to catch an outage — checkout could fail every subscriber for days without a single invoice running.',
        },
      ],
    },
    {
      id: 'search-notes',
      title: 'Search across your notebooks',
      summary:
        'A writer types a keyword to jump straight to an older note, quote, or shared team draft.',
      volumeNote: 'Used several times a day by active subscribers.',
      impactNote:
        'Broken or sluggish search slows writers down, but they can still open folders and save work without losing data.',
      priority: 3,
      priorityReason:
        'slow or broken search frustrates daily work, but writers still have folders as a workaround and lose neither drafts nor revenue.',
      candidates: [
        {
          id: 'search-good',
          label:
            'Share of search queries that return matching results within 500 milliseconds, measured at the customer-facing edge',
          detail:
            'Checks every valid search request at the edge to confirm intact results came back within half a second.',
          kind: 'good',
          sliTerm: 'Latency + availability SLI, measured at the edge',
          explanation:
            'Measures both working results and snappy speed across every query, right where the customer waits for the page to respond.',
        },
        {
          id: 'search-average',
          label: 'Mean (average) response time of the search service stays under 300 milliseconds',
          detail: 'Averages every search request duration into one number.',
          kind: 'flawed',
          flaw: 'average-hides-tail',
          explanation:
            'A mean hides the slow tail: instant lookups on tiny notebooks drag the average down while power users with years of notes wait ten seconds.',
        },
        {
          id: 'search-memory',
          label: 'Memory usage across the search servers stays under 80%',
          detail: 'Tracks RAM utilization on the machines hosting the search index.',
          kind: 'flawed',
          flaw: 'server-side',
          explanation:
            'Memory usage is a machine metric customers never see — search can return empty or broken results while server RAM sits comfortably at 50%.',
        },
        {
          id: 'search-rare',
          label: 'Share of monthly full search-index rebuilds that finish without a warning',
          detail:
            'Checks the scheduled maintenance job that rebuilds the entire index once a month.',
          kind: 'flawed',
          flaw: 'too-rare',
          explanation:
            'Monthly rebuilds happen far too rarely to tell you whether customer searches are working today.',
        },
      ],
    },
    {
      id: 'export-archive',
      title: 'Export a full account backup',
      summary:
        'A subscriber requests a downloadable ZIP archive of every notebook and attachment in their account.',
      volumeNote: 'Requested occasionally — a few times a year per customer.',
      impactNote:
        'Annoying if a backup fails, but the customer can retry later with no lost drafts and no disruption to writing.',
      priority: 4,
      priorityReason:
        'full account backups are occasional, non-urgent, and easy to retry later without losing drafts or blocking daily writing.',
      candidates: [
        {
          id: 'export-good',
          label:
            'Share of requested backups that deliver a complete, downloadable archive within 10 minutes',
          detail:
            'Tracks every export request from click to download link and checks that the finished file is complete within 10 minutes.',
          kind: 'good',
          sliTerm: 'Completion + correctness SLI for a background job',
          explanation:
            'Matches what customers actually want from a background backup: a complete file ready within a clear window rather than millisecond speed.',
        },
        {
          id: 'export-average',
          label: 'Average time to build a backup ZIP stays under 2 minutes',
          detail: 'Averages export build times across all accounts regardless of size.',
          kind: 'flawed',
          flaw: 'average-hides-tail',
          explanation:
            'An average hides large-account failures: nearly empty accounts finish in seconds and keep the mean low while long-time writers time out.',
        },
        {
          id: 'export-behind-lb',
          label: 'Share of backup jobs the worker finishes once a job reaches its queue',
          detail: 'Counts only jobs that make it past the website and into the background worker.',
          kind: 'flawed',
          flaw: 'blind-vantage',
          explanation:
            'Measuring only inside the worker misses every customer whose export button failed at the front door before a job ever entered the queue.',
        },
        {
          id: 'export-rare',
          label: 'Days since the last full data-center power failure',
          detail: 'Counts consecutive days without a catastrophic facility power outage.',
          kind: 'flawed',
          flaw: 'too-rare',
          explanation:
            'Full data-center power failures are far too rare to measure export reliability — broken backup code can fail every customer while that counter stays green.',
        },
      ],
    },
  ],
  lines: [
    {
      speaker: 'morgan',
      text: 'Before we promise a target or argue over dashboards, we need to agree on which customer journeys matter most for Inkwell Notebooks — and how to tell if each one actually worked.',
    },
    {
      speaker: 'taylor',
      text: 'Support hears from customers when saves fail or checkout stalls, even on days engineering’s server graphs look calm. Put the most important journeys at the top, then pick the measurement a customer would actually recognize.',
    },
  ],
}
