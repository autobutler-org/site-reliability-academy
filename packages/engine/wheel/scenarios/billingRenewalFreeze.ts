import type { WheelScenario } from '../types'

const MIN = 60_000

export const BILLING_RENEWAL_FREEZE: WheelScenario = {
  id: 'billing-renewal-freeze',
  title: 'The Thursday billing renewal freeze',
  service: 'billing',
  severity: 'SEV1',
  summary:
    'Billing returns HTTP 503 right before Oakridge’s $120k renewal deadline because a slow payment partner stalls every worker thread, while an unrelated UI deploy sits nearby.',
  setting:
    'Thursday, 15:30 UTC at Inkwell. Oakridge School District must approve its annual renewal by 17:00 UTC, and billing pages are failing.',
  defaultSeed: 402,
  roles: ['commander', 'liaison'],
  startNodeId: 'start',
  nodes: [
    {
      id: 'start',
      byRole: {
        commander: {
          kind: 'decision',
          title: '15:30 UTC — SEV-1 billing escalation opens',
          stage: 'detect',
          prompt:
            'Billing is returning 503s two hours before Oakridge’s renewal deadline, and the incident channel is already noisy. What is your first move as Incident Commander?',
          cues: [
            {
              kind: 'page',
              service: 'billing',
              severity: 'SEV1',
              title: 'billing — 503 rate > 20% during district renewal window',
              detail: 'Both payment verification and read-only invoice pages are failing.',
              timeLabel: '15:30 UTC',
            },
            {
              kind: 'metric',
              title: 'Billing worker threads and dependencies (Grafauxna)',
              baseline: '0.05% 503s · 12 of 64 threads busy · PayBridge 200ms',
              current: '26.4% 503s · 64 of 64 threads busy · PayBridge 15.2s',
              trend:
                'Outbound PayBridge latency jumped at 15:28 UTC. A minor UI label deploy (billing@4.1.0) shipped at 15:10 UTC.',
              summary:
                'All 64 HTTP worker threads are stuck waiting on PayBridge, starving even non-payment invoice pages.',
              jitter: { base: 26.4, spread: 1.8, unit: '% 503 rate', decimals: 1 },
            },
            {
              kind: 'message',
              speaker: 'kai',
              channel: '#inc-15-billing-renewals',
              text: 'Alex and I are both pulling logs at once. Nobody is running comms yet, and Jordan keeps pinging me directly about Oakridge.',
            },
          ],
          hints: [
            {
              id: 'ic-start-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'An Incident Commander coordinates roles and decisions; diving into logs yourself leaves comms and customer liaising unmanned.',
            },
            {
              id: 'ic-start-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Check the timing: billing@4.1.0 shipped 18 minutes before errors started, while PayBridge jumped to 15.2s at the exact minute 503s began.',
            },
            {
              id: 'ic-start-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: assign Kai (Ops), Robin (Comms), and Taylor (Liaison), and have Kai verify the PayBridge thread exhaustion.',
              recommendedChoiceId: 'ic-assign-roles',
            },
          ],
          choices: [
            {
              id: 'ic-assign-roles',
              label:
                'Assign clear roles (Kai Ops, Robin Comms, Taylor Liaison) and verify the PayBridge signal',
              detail:
                'Stop duplicate work, protect Ops from Sales DMs, and confirm the real bottleneck before acting.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Channel noise drops immediately. Taylor brings Oakridge’s 17:00 UTC deadline to you while Kai confirms billing has no timeout on PayBridge.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'escalated-well',
                  points: 10,
                  note: 'Delegated roles cleanly as Incident Commander instead of doing hands-on heroics.',
                },
              ],
            },
            {
              id: 'ic-hero-debug',
              label: 'Jump into billing logs yourself while letting the channel self-organize',
              detail: 'You know the billing codebase well, so debugging it directly feels faster.',
              costMs: 8 * MIN,
              nextNodeId: 'ic-hero-detour',
              feedback:
                'Eight minutes pass with two engineers pulling the same logs, no status update posted, and Jordan escalating directly to executives.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'solo-heroics',
                  points: -15,
                  note: 'Dropped incident command to debug solo, leaving coordination and comms unmanaged.',
                },
              ],
            },
            {
              id: 'ic-blind-rollback',
              label:
                'Order an immediate rollback of billing@4.1.0 without checking PayBridge first',
              detail:
                'Roll back the most recent deploy automatically before inspecting the metrics.',
              costMs: 6 * MIN,
              nextNodeId: 'ic-rollback-detour',
              feedback:
                'Six minutes go into reverting a harmless UI label deploy — and 503 errors stay pinned at 26%.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'unverified-speculation',
                  points: -10,
                  note: 'Rolled back an unrelated deploy without checking the timestamp against telemetry.',
                },
              ],
            },
          ],
        },
        liaison: {
          kind: 'decision',
          title: '15:30 UTC — Oakridge’s $120k renewal hits 503',
          stage: 'detect',
          prompt:
            'Oakridge’s CFO is on the phone with Jordan demanding a 10-minute ETA while a SEV-1 channel just opened. What do you do first?',
          cues: [
            {
              kind: 'customer',
              account: 'Oakridge School District',
              summary:
                'Billing admin sees "503 Service Unavailable" trying to approve their $120k annual renewal due at 17:00 UTC.',
              detail: 'Maplewood also opened three tickets saying invoice PDFs will not load.',
            },
            {
              kind: 'message',
              speaker: 'jordan',
              channel: '#sales-alerts',
              text: 'Oakridge’s CFO is on the phone with me right now. Tell them it will be fixed in ten minutes so they do not delay the PO!',
            },
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-15-billing-renewals',
              text: 'SEV-1 declared on billing. Customer Liaison needed in the incident room with concrete customer impact and deadlines.',
            },
          ],
          hints: [
            {
              id: 'liaison-start-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'Never promise a recovery time Ops has not confirmed, and do not hide critical customer deadlines outside the incident room.',
            },
            {
              id: 'liaison-start-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Escalating Oakridge’s 17:00 UTC deadline to the IC lets the whole team prioritize a grace window or workaround.',
            },
            {
              id: 'liaison-start-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: join #inc-15-billing-renewals, escalate Oakridge’s deadline to the IC, and ask Jordan not to promise a 10-minute ETA.',
              recommendedChoiceId: 'liaison-escalate-deadline',
            },
          ],
          choices: [
            {
              id: 'liaison-escalate-deadline',
              label:
                'Escalate Oakridge’s 17:00 UTC deadline to the IC and stop the unconfirmed ETA',
              detail:
                'Bring concrete customer impact into #inc-15-billing-renewals and promise Oakridge a verified update in 15m instead of a guess.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Morgan logs Oakridge’s deadline at the top of #inc-15-billing-renewals and opens a grace-window option with Finance.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'escalated-well',
                  points: 10,
                  note: 'Escalated customer impact cleanly to the IC and refused to invent a false ETA.',
                },
              ],
            },
            {
              id: 'liaison-promise-eta',
              label: 'Tell Jordan to promise Oakridge a 10-minute fix so the call goes smoothly',
              detail: 'Reassure the customer right away before checking with engineering.',
              costMs: 5 * MIN,
              nextNodeId: 'liaison-eta-detour',
              feedback:
                'Jordan promises a 10-minute fix — and when ten minutes pass without recovery, Oakridge’s CFO escalates angrily.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'unverified-speculation',
                  points: -10,
                  note: 'Committed to an unverified 10-minute recovery ETA during an active SEV-1.',
                },
              ],
            },
            {
              id: 'liaison-solo-queue',
              label: 'Skip the incident room and answer all 38 billing tickets one by one yourself',
              detail: 'Keep the queue moving quietly without interrupting engineers.',
              costMs: 7 * MIN,
              nextNodeId: 'liaison-solo-detour',
              feedback:
                'While you answer twelve tickets manually, forty more arrive and the IC does not realize invoice viewing is broken too.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'solo-heroics',
                  points: -15,
                  note: 'Triaged tickets solo instead of feeding customer impact patterns into the incident room.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'ic-hero-detour',
      byRole: {
        commander: {
          kind: 'decision',
          title: '15:38 UTC — The incident room drifted while you debugged',
          stage: 'triage',
          prompt:
            'You confirmed PayBridge is stalling threads, but nobody assigned Comms or Liaison and Jordan is escalating. How do you regain control?',
          cues: [
            {
              kind: 'message',
              speaker: 'robin',
              channel: '#inc-15-billing-renewals',
              text: 'Should I be posting on status.inkwell.example? I have not heard who owns Comms yet.',
            },
            {
              kind: 'message',
              speaker: 'taylor',
              channel: '#inc-15-billing-renewals',
              text: 'Oakridge has a hard 17:00 UTC renewal deadline and 45 billing tickets are open.',
            },
          ],
          hints: [
            {
              id: 'ic-hero-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'A commander multiplies the team by handing off execution, not by holding the keyboard.',
            },
            {
              id: 'ic-hero-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Assign Kai, Robin, and Taylor clearly now so mitigation and customer outreach move in parallel.',
            },
            {
              id: 'ic-hero-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: step back from logs, assign roles cleanly, and move to the PayBridge mitigation decision.',
              recommendedChoiceId: 'ic-hero-recover',
            },
          ],
          choices: [
            {
              id: 'ic-hero-recover',
              label:
                'Step back from logs, assign Kai (Ops), Robin (Comms), and Taylor (Liaison), and align on mitigation',
              detail: 'Restore clear command structure right away.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Roles lock in immediately: Robin prepares the status post, Taylor coordinates Oakridge’s grace window, and Kai presents two mitigations.',
              culture: [
                {
                  kind: 'escalated-well',
                  points: 5,
                  note: 'Recognized the coordination gap and resumed true command.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'ic-rollback-detour',
      byRole: {
        commander: {
          kind: 'decision',
          title: '15:36 UTC — Rolling back billing@4.1.0 did not clear 503s',
          stage: 'triage',
          prompt:
            'billing@4.0.9 is live, yet all 64 worker threads remain pinned waiting on PayBridge and 503s stay at 26%. What next?',
          cues: [
            {
              kind: 'metric',
              title: 'Billing after rolling back to 4.0.9 (Grafauxna)',
              baseline: '0.05% 503s · 12 threads busy',
              current: '26.8% 503s · 64 of 64 threads busy',
              trend: 'PayBridge latency is still 15.2s; billing@4.1.0 only changed a UI label.',
              summary:
                'The deploy was a red herring — missing outbound timeouts are starving threads.',
              jitter: { base: 26.8, spread: 1.5, unit: '% 503 rate', decimals: 1 },
            },
            {
              kind: 'message',
              speaker: 'kai',
              channel: '#inc-15-billing-renewals',
              text: 'Confirmed 4.1.0 was unrelated. Every billing thread is waiting indefinitely on PayBridge webhooks.',
            },
          ],
          hints: [
            {
              id: 'ic-rb-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'Rule out the red herring cleanly and focus on decoupling billing threads from PayBridge.',
            },
            {
              id: 'ic-rb-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Assign Robin and Taylor their roles so customer updates run while Kai mitigates.',
            },
            {
              id: 'ic-rb-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: acknowledge the false lead, lock in roles, and move to the PayBridge mitigation options.',
              recommendedChoiceId: 'ic-rollback-recover',
            },
          ],
          choices: [
            {
              id: 'ic-rollback-recover',
              label:
                'Acknowledge the false lead, assign Comms and Liaison, and evaluate Kai’s PayBridge mitigations',
              detail: 'Keep the room calm and pivot straight to the confirmed bottleneck.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Robin and Taylor take Comms and Liaison while Kai outlines two ways to free billing’s worker threads.',
              culture: [
                {
                  kind: 'asked-for-help',
                  points: 5,
                  note: 'Pivoted cleanly from a disproven hypothesis and aligned the team on real telemetry.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'liaison-eta-detour',
      byRole: {
        liaison: {
          kind: 'decision',
          title: '15:35 UTC — The promised 10-minute ETA slipped',
          stage: 'triage',
          prompt:
            'Oakridge’s CFO emails back frustrated that billing is still returning 503s after the promised ten minutes. How do you recover trust?',
          cues: [
            {
              kind: 'customer',
              account: 'Oakridge School District',
              summary: 'CFO asks why Inkwell promised a 10-minute fix when billing is still down.',
              detail: 'The 17:00 UTC PO deadline is now less than 90 minutes away.',
            },
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-15-billing-renewals',
              text: 'We just heard about the 17:00 UTC deadline from Jordan. Come into the channel so we can coordinate a real grace window.',
            },
          ],
          hints: [
            {
              id: 'liaison-eta-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'Rebuild trust with honest cadence ("next update in 15 minutes") instead of another guess.',
            },
            {
              id: 'liaison-eta-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Bring the exact deadline into #inc-15-billing-renewals so the IC can authorize customer protections.',
            },
            {
              id: 'liaison-eta-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: escalate Oakridge’s 17:00 UTC deadline to the IC and switch to verified 15-minute updates.',
              recommendedChoiceId: 'liaison-eta-recover',
            },
          ],
          choices: [
            {
              id: 'liaison-eta-recover',
              label:
                'Escalate Oakridge’s deadline to the IC and commit to honest 15-minute update cadence',
              detail:
                'Own the missed estimate transparently without making a second unconfirmed promise.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Morgan prioritizes district renewals immediately and brings Finance in to back a 48-hour grace period.',
              culture: [
                {
                  kind: 'escalated-well',
                  points: 5,
                  note: 'Switched from guessing ETAs to honest cadence and direct coordination with the IC.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'liaison-solo-detour',
      byRole: {
        liaison: {
          kind: 'decision',
          title: '15:37 UTC — Tickets outpaced solo replies',
          stage: 'triage',
          prompt:
            'Forty new billing tickets arrived while you answered twelve by hand, and the IC did not know read-only invoices were blocked too. What next?',
          cues: [
            {
              kind: 'message',
              speaker: 'taylor',
              channel: '#support',
              text: 'We cannot out-type a SEV-1 one ticket at a time — #inc-15-billing-renewals needs our customer impact summary now.',
            },
            {
              kind: 'customer',
              account: 'Oakridge & Maplewood',
              summary: '52 open tickets spanning both renewals and read-only invoice downloads.',
              detail:
                'Knowing read-only invoices are affected helps Ops confirm thread exhaustion.',
            },
          ],
          hints: [
            {
              id: 'liaison-solo-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'One shared status update and workaround reaches 50 customers faster than 50 individual replies.',
            },
            {
              id: 'liaison-solo-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Reporting that non-payment invoice pages also fail is vital evidence for the incident room.',
            },
            {
              id: 'liaison-solo-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: join #inc-15-billing-renewals, share the full customer pattern, and coordinate a workaround.',
              recommendedChoiceId: 'liaison-solo-recover',
            },
          ],
          choices: [
            {
              id: 'liaison-solo-recover',
              label:
                'Join #inc-15-billing-renewals, report the invoice-and-renewal pattern, and coordinate relief',
              detail:
                'Feed customer impact into command and partner with Comms on a shared update.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Morgan shares Ops’s mitigation timeline and pairs you with Robin and Finance on customer relief options.',
              culture: [
                {
                  kind: 'asked-for-help',
                  points: 5,
                  note: 'Brought customer patterns into the incident room instead of trying to absorb the flood alone.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'triage',
      byRole: {
        commander: {
          kind: 'decision',
          title: '15:36 UTC — PayBridge thread starvation confirmed; pick mitigation',
          stage: 'mitigate',
          prompt:
            'Kai confirmed billing waits indefinitely on slow 15-second PayBridge replies, exhausting all 64 worker threads. Which mitigation do you authorize?',
          cues: [
            {
              kind: 'metric',
              title: 'PayBridge outbound calls (Grafauxna)',
              baseline: '200ms p95 · 12 of 64 billing threads busy',
              current: '15.2s p95 · 64 of 64 billing threads busy',
              trend: 'Every waiting payment call locks out healthy invoice and renewal requests.',
              summary:
                'Decoupling billing threads from PayBridge restores invoice views and renewals even while PayBridge is slow.',
              jitter: { base: 15.2, spread: 1.1, unit: 's PayBridge p95', decimals: 1 },
            },
            {
              kind: 'message',
              speaker: 'kai',
              channel: '#inc-15-billing-renewals',
              text: 'Two safe mitigations ready: (1) flip webhook verification to the async retry queue, or (2) enable a strict 2-second timeout with graceful "processing" fallback.',
            },
            {
              kind: 'message',
              speaker: 'robin',
              channel: '#inc-15-billing-renewals',
              text: 'Ready to publish the Identified status update as soon as you pick the path.',
            },
          ],
          hints: [
            {
              id: 'ic-triage-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'Waiting on a third-party vendor leaves Inkwell’s own invoice pages broken when we can isolate the slow dependency right now.',
            },
            {
              id: 'ic-triage-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Both the async retry queue and the 2-second timeout fallback free the 64 HTTP worker threads immediately.',
            },
            {
              id: 'ic-triage-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: direct Kai to switch PayBridge verification to the async retry queue and align Robin’s status update.',
              recommendedChoiceId: 'ic-async-queue',
            },
          ],
          choices: [
            {
              id: 'ic-async-queue',
              label: 'Direct Kai to switch PayBridge verification to the async retry queue',
              detail:
                'Free synchronous HTTP workers immediately while queuing payment verifications safely.',
              costMs: 3 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'Workers drop from 64/64 to 14/64 within ninety seconds. Invoice views and renewal approvals succeed again.',
              marks: ['mitigated'],
              culture: [
                {
                  kind: 'blameless-comms',
                  points: 5,
                  note: 'Paired fast technical isolation with a calm, aligned status update.',
                },
              ],
            },
            {
              id: 'ic-timeout-fallback',
              label: 'Direct Kai to enable the 2-second timeout and graceful "processing" fallback',
              detail:
                'Cap outbound waits at 2s so healthy billing endpoints recover while slow checks retry.',
              costMs: 4 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'The 2-second timeout ships cleanly. Billing threads drain and 503 errors fall below 0.2%.',
              marks: ['mitigated'],
              culture: [
                {
                  kind: 'blameless-comms',
                  points: 5,
                  note: 'Protected core user journeys with a clean fallback while keeping comms synchronized.',
                },
              ],
            },
            {
              id: 'ic-blame-vendor-wait',
              label: 'Tell Robin to blame PayBridge publicly and wait for PayBridge to recover',
              detail: 'Avoid touching billing config when an external vendor started the slowdown.',
              costMs: 5 * MIN,
              nextNodeId: 'ic-wait-detour',
              feedback:
                'Five more minutes pass with 503s stuck at 26%, and customers ask why viewing their own invoices depends on a payment vendor.',
              culture: [
                {
                  kind: 'blameful-comms',
                  points: -15,
                  note: 'Pointed fingers at a vendor instead of mitigating Inkwell’s own missing timeout.',
                },
              ],
            },
          ],
        },
        liaison: {
          kind: 'decision',
          title: '15:36 UTC — Protect renewing school districts while Ops mitigates',
          stage: 'mitigate',
          prompt:
            'Ops confirmed a slow payment partner stalled billing threads and will mitigate in ~4 minutes. How do you protect Oakridge and other renewing districts right now?',
          cues: [
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-15-billing-renewals',
              text: 'Ops is decoupling the slow payment verification call right now. Finance approved a 48-hour renewal grace window if you want to offer it, or we can run urgent renewals through the offline invoice-extension desk.',
            },
            {
              kind: 'customer',
              account: 'Oakridge & Maplewood',
              summary:
                'District admins fear accounts will lock at 17:00 UTC if billing stays flaky.',
              detail: 'Clear assurance now stops escalation to district leadership.',
            },
            {
              kind: 'status',
              component: 'checkout',
              state: 'degraded',
              message: 'status.inkwell.example: Investigating billing and renewal errors.',
            },
          ],
          hints: [
            {
              id: 'liaison-triage-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'Customers care about two things right now: their service will not lock, and they have a clear path to finish renewal.',
            },
            {
              id: 'liaison-triage-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Both the automatic 48-hour grace window and the offline extension desk protect customers without blaming Engineering.',
            },
            {
              id: 'liaison-triage-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: confirm the automatic 48-hour renewal grace window with Oakridge in a clear, blameless note.',
              recommendedChoiceId: 'liaison-grace-window',
            },
          ],
          choices: [
            {
              id: 'liaison-grace-window',
              label:
                'Activate the 48-hour renewal grace window and send Oakridge a calm, blameless assurance',
              detail:
                'Confirm their accounts will not lock at 17:00 UTC while Ops finishes the fix.',
              costMs: 3 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'Oakridge’s CFO replies relieved, Jordan stands down, and Ops clears the 503s minutes later.',
              marks: ['mitigated'],
              culture: [
                {
                  kind: 'blameless-comms',
                  points: 10,
                  note: 'Removed customer deadline anxiety with a concrete grace window and blameless communication.',
                },
              ],
            },
            {
              id: 'liaison-offline-desk',
              label:
                'Pair with Robin and Taylor to publish the workaround banner and run Oakridge’s extension offline',
              detail:
                'Coordinate Support, Comms, and the offline invoice desk so renewals continue smoothly.',
              costMs: 4 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'Support and Comms publish the same guidance, Oakridge’s renewal is protected, and billing recovers.',
              marks: ['mitigated'],
              culture: [
                {
                  kind: 'asked-for-help',
                  points: 5,
                  note: 'Coordinated across Comms and Support to protect affected districts without heroics.',
                },
              ],
            },
            {
              id: 'liaison-blame-eng',
              label:
                'Email Oakridge that engineers forgot to add a timeout and broke billing, plus offer an extension',
              detail:
                'Give the manual extension while sounding candid about internal engineering mistakes.',
              costMs: 3 * MIN,
              nextNodeId: 'liaison-blame-detour',
              feedback:
                'The extension helps, but blaming Inkwell engineers alarms Oakridge’s procurement lead.',
              marks: ['mitigated'],
              culture: [
                {
                  kind: 'blameful-comms',
                  points: -15,
                  note: 'Blamed internal engineers to a customer instead of communicating calmly as one team.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'ic-wait-detour',
      byRole: {
        commander: {
          kind: 'decision',
          title: '15:41 UTC — PayBridge is still slow and 503s continue',
          stage: 'mitigate',
          prompt:
            'Waiting on the vendor left invoice pages returning 503 for five more minutes. Mitigate inside Inkwell’s billing service now.',
          cues: [
            {
              kind: 'metric',
              title: 'Billing threads while waiting on PayBridge (Grafauxna)',
              baseline: '12 of 64 threads busy',
              current: '64 of 64 threads busy · 27.1% 503s',
              trend: 'No improvement from PayBridge; customers still cannot view invoices.',
              summary: 'Inkwell controls its own timeouts and async queueing.',
              jitter: { base: 27.1, spread: 1.4, unit: '% 503 rate', decimals: 1 },
            },
          ],
          hints: [
            {
              id: 'ic-wait-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'You cannot control a vendor’s recovery clock, but you can free Inkwell’s worker threads right now.',
            },
            {
              id: 'ic-wait-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Either the async retry queue or the 2-second timeout fallback clears 503s within minutes.',
            },
            {
              id: 'ic-wait-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: direct Kai to switch PayBridge verification to the async retry queue.',
              recommendedChoiceId: 'ic-detour-async',
            },
          ],
          choices: [
            {
              id: 'ic-detour-async',
              label: 'Direct Kai to switch PayBridge verification to the async retry queue now',
              detail: 'Unblock all synchronous billing workers immediately.',
              costMs: 3 * MIN,
              nextNodeId: 'post-mitigation',
              feedback: 'Billing threads drain back to 14/64 and 503 errors drop to baseline.',
              marks: ['mitigated'],
            },
            {
              id: 'ic-detour-timeout',
              label: 'Direct Kai to enable the 2-second timeout and graceful fallback now',
              detail: 'Stop slow webhook calls from starving invoice pages.',
              costMs: 4 * MIN,
              nextNodeId: 'post-mitigation',
              feedback: 'Threads free up cleanly and district invoice views succeed again.',
              marks: ['mitigated'],
            },
          ],
        },
      },
    },
    {
      id: 'liaison-blame-detour',
      byRole: {
        liaison: {
          kind: 'decision',
          title: '15:39 UTC — Blameful email triggered procurement concerns',
          stage: 'communicate',
          prompt:
            'Oakridge’s procurement lead forwarded your email to Jordan asking if Inkwell’s engineering team is unstable. How do you steady the conversation?',
          cues: [
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-15-billing-renewals',
              text: 'Let’s follow up calmly as one team — focus on the system behavior, confirmed recovery, and the safeguard we are shipping.',
            },
            {
              kind: 'customer',
              account: 'Oakridge School District',
              summary: 'Procurement lead asks for reassurance before finalizing the renewal.',
              detail: 'Billing is already recovering on Inkwell’s side.',
            },
          ],
          hints: [
            {
              id: 'liaison-blame-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'Speak as one Inkwell team: focus on verified service restoration and concrete safeguards.',
            },
            {
              id: 'liaison-blame-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Confirming both recovery and the active 48-hour grace period lets Oakridge finish calmly.',
            },
            {
              id: 'liaison-blame-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: send a calm follow-up confirming invoice access, the grace period, and a clear technical summary.',
              recommendedChoiceId: 'liaison-repair-note',
            },
          ],
          choices: [
            {
              id: 'liaison-repair-note',
              label:
                'Follow up calmly confirming invoice access, the 48-hour grace period, and a full summary next',
              detail: 'Steady the relationship with clear, blameless facts.',
              costMs: 2 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'Oakridge’s procurement lead thanks you and proceeds to review the restored invoice page.',
            },
          ],
        },
      },
    },
    {
      id: 'post-mitigation',
      byRole: {
        commander: {
          kind: 'decision',
          title: '15:46 UTC — Billing 503s cleared; document the causal chain',
          stage: 'explain',
          prompt:
            'Billing is back to 0.1% errors and Oakridge can open its renewal. How do you wrap up the causal chain for handoff and postmortem?',
          cues: [
            {
              kind: 'metric',
              title: 'Billing recovery (Grafauxna)',
              baseline: '0.05% 503s · 12 threads busy',
              current: '0.1% 503s · 14 of 64 threads busy',
              trend: 'Invoice views and renewals are succeeding even while PayBridge remains slow.',
              summary: 'Service is stable; the incident still needs a clear causal explanation.',
              jitter: { base: 14, spread: 2, unit: ' of 64 threads busy' },
            },
            {
              kind: 'message',
              speaker: 'robin',
              channel: '#inc-15-billing-renewals',
              text: 'Oakridge confirmed they can open their renewal. Give me the final causal chain for the handoff note and postmortem stub.',
            },
          ],
          hints: [
            {
              id: 'ic-explain-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'Closing without explaining leaves the missing timeout and shared thread pool undocumented.',
            },
            {
              id: 'ic-explain-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Name both halves of the causal chain blamelessly: the PayBridge slowdown AND Inkwell’s missing timeout/bulkhead.',
            },
            {
              id: 'ic-explain-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: record the blameless causal chain connecting PayBridge latency, missing timeouts, and shared worker exhaustion.',
              recommendedChoiceId: 'ic-explain-blameless',
            },
          ],
          choices: [
            {
              id: 'ic-explain-blameless',
              label:
                'Summarize the causal chain blamelessly (PayBridge slowdown + missing timeout → thread exhaustion)',
              detail:
                'Explain why unrelated invoice pages failed and capture timeout and bulkhead follow-ups.',
              costMs: 3 * MIN,
              nextNodeId: 'outcome-resolved',
              feedback:
                'Robin publishes the clean summary, Taylor shares it with Oakridge, and the postmortem stub starts with exact system facts.',
              marks: ['explained'],
              culture: [
                {
                  kind: 'blameless-comms',
                  points: 10,
                  note: 'Captured both the external trigger and Inkwell’s own resilience gap without blame.',
                },
              ],
            },
            {
              id: 'ic-explain-blameful',
              label:
                'Log that whoever wrote the PayBridge client skipped timeouts and caused the SEV-1',
              detail: 'Document the mechanism while blaming the original author and PayBridge.',
              costMs: 3 * MIN,
              nextNodeId: 'outcome-resolved',
              feedback:
                'The chain is recorded, but the blaming language puts engineers on the defensive ahead of the postmortem.',
              marks: ['explained'],
              culture: [
                {
                  kind: 'blameful-comms',
                  points: -15,
                  note: 'Blamed an author in the handoff record instead of focusing on missing timeout standards.',
                },
              ],
            },
            {
              id: 'ic-close-no-explain',
              label: 'Close #inc-15-billing-renewals now that 503s are gone and skip the summary',
              detail: 'Everyone is tired — leave the causal chain for next week.',
              costMs: 1 * MIN,
              nextNodeId: 'outcome-mitigated-only',
              feedback:
                'The channel closes with no shared explanation for Comms, Support, or the next on-call shift.',
            },
          ],
        },
        liaison: {
          kind: 'decision',
          title: '15:46 UTC — Oakridge’s renewal succeeded; send the follow-up',
          stage: 'explain',
          prompt:
            'Oakridge submitted its renewal before the 17:00 UTC deadline. Their IT director asks for a short explanation to share with their superintendent.',
          cues: [
            {
              kind: 'customer',
              account: 'Oakridge School District',
              summary:
                'Renewal approved on time. IT director asks what happened and what prevents a repeat.',
              detail: 'A clear, blameless three-sentence note closes the incident cleanly.',
            },
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-15-billing-renewals',
              text: 'Confirmed chain: a payment verification partner slowed down, and our billing service waited indefinitely for replies, blocking invoice pages too. Decoupling those calls restored service, and strict timeouts stay in place.',
            },
          ],
          hints: [
            {
              id: 'liaison-explain-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'Closing with "All fixed!" misses the chance to show Oakridge’s leadership that Inkwell understands and fixed the weakness.',
            },
            {
              id: 'liaison-explain-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Explain the slow payment check, why it stalled billing pages, that no billing data was lost, and the timeout safeguard now in place.',
            },
            {
              id: 'liaison-explain-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: send Oakridge the clear, blameless summary of the causal chain and timeout safeguard.',
              recommendedChoiceId: 'liaison-explain-blameless',
            },
          ],
          choices: [
            {
              id: 'liaison-explain-blameless',
              label:
                'Send Oakridge a clear, blameless summary of the causal chain and timeout safeguard',
              detail:
                'Explain how a slow payment check stalled billing, confirm no data was lost, and share the safeguard.',
              costMs: 3 * MIN,
              nextNodeId: 'outcome-resolved',
              feedback:
                'Oakridge’s IT director thanks you for the clear note and forwards it directly to their superintendent.',
              marks: ['explained'],
              culture: [
                {
                  kind: 'blameless-comms',
                  points: 10,
                  note: 'Closed with a transparent, blameless explanation that strengthened customer trust.',
                },
              ],
            },
            {
              id: 'liaison-explain-blameful',
              label: 'Tell Oakridge a payment vendor and a developer oversight broke billing',
              detail: 'Explain the slowdown while pointing at vendor and developer mistakes.',
              costMs: 3 * MIN,
              nextNodeId: 'outcome-resolved',
              feedback:
                'Oakridge receives the explanation, though blaming internal developers leaves a sour impression.',
              marks: ['explained'],
              culture: [
                {
                  kind: 'blameful-comms',
                  points: -15,
                  note: 'Used blaming language in the final customer summary.',
                },
              ],
            },
            {
              id: 'liaison-close-no-explain',
              label:
                'Close the ticket with "All fixed, thanks for your patience!" and no explanation',
              detail: 'The renewal went through, so skip writing up what caused the 503s.',
              costMs: 1 * MIN,
              nextNodeId: 'outcome-mitigated-only',
              feedback:
                'The ticket closes, but Oakridge’s IT director replies asking again what happened so they can brief their superintendent.',
            },
          ],
        },
      },
    },
    {
      id: 'outcome-resolved',
      byRole: {
        commander: {
          kind: 'outcome',
          title: 'Incident resolved — command held, mitigated, and explained',
          stage: 'outcome',
          cues: [
            {
              kind: 'status',
              component: 'checkout',
              state: 'operational',
              message:
                'Billing and renewals are operational. Handoff note and postmortem stub published.',
            },
          ],
          outcome: {
            kind: 'resolved',
            headline: 'Billing recovered and the full causal chain is documented',
            summary:
              'Clear roles kept Ops, Comms, and Customer Liaison moving in parallel, Oakridge renewed on time, and the missing timeout is documented for permanent hardening.',
            causalChain:
              'PayBridge webhook verification slowed from 200ms to 15.2s → billing waited with no timeout → all 64 worker threads filled up → unrelated invoice and renewal pages returned 503 until calls were decoupled.',
          },
        },
        liaison: {
          kind: 'outcome',
          title: 'Incident resolved — renewal protected and explained',
          stage: 'outcome',
          cues: [
            {
              kind: 'customer',
              account: 'Oakridge School District',
              summary: '$120k renewal completed before 17:00 UTC with leadership briefed.',
              detail: 'Support queue returned to normal baseline.',
            },
          ],
          outcome: {
            kind: 'resolved',
            headline: 'Customer trust held through a high-stakes SEV-1',
            summary:
              'By escalating concrete deadlines, avoiding false ETAs, and explaining what happened clearly afterwards, you protected Oakridge’s renewal and Inkwell’s credibility.',
            causalChain:
              'A slow external payment check stalled Inkwell’s billing service because outbound requests lacked a timeout → decoupling those calls restored billing with zero data loss, and strict timeouts remain in place.',
          },
        },
      },
    },
    {
      id: 'outcome-mitigated-only',
      byRole: {
        commander: {
          kind: 'outcome',
          title: 'Mitigated, but closed without an explanation',
          stage: 'outcome',
          cues: [
            {
              kind: 'message',
              speaker: 'robin',
              channel: '#inc-15-billing-renewals',
              text: '503s stopped, which is great — but without a recorded causal chain, the next shift will not know why billing@4.1.0 was innocent or why timeouts matter.',
            },
          ],
          outcome: {
            kind: 'mitigated-only',
            headline: 'Mitigation without explanation is not done',
            summary:
              'Billing is healthy again, but closing the room without explaining the causal chain leaves the next shift and postmortem without the facts. Replay to complete both.',
            causalChain:
              'PayBridge slowed to 15.2s and missing timeouts in billing exhausted all 64 worker threads until those calls were decoupled.',
          },
        },
        liaison: {
          kind: 'outcome',
          title: 'Mitigated, but Oakridge still needs an explanation',
          stage: 'outcome',
          cues: [
            {
              kind: 'customer',
              account: 'Oakridge School District',
              summary:
                'IT director replied asking for a short explanation for their superintendent.',
              detail: 'The renewal succeeded, but the customer loop is still open.',
            },
          ],
          outcome: {
            kind: 'mitigated-only',
            headline: 'Mitigation without explanation is not done',
            summary:
              'Oakridge finished its renewal, yet closing with no explanation leaves district leadership unsure whether Inkwell understood the failure. Replay to close with a clear explanation.',
            causalChain:
              'A slow external payment check stalled billing requests because outbound calls lacked a timeout; decoupling restored service with zero data loss.',
          },
        },
      },
    },
  ],
}
