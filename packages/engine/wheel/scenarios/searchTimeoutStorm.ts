import type { WheelScenario } from '../types'

const MIN = 60_000

export const SEARCH_TIMEOUT_STORM: WheelScenario = {
  id: 'search-timeout-storm',
  title: 'The Tuesday search timeout storm',
  service: 'search',
  severity: 'SEV2',
  summary:
    'Search latency jumps past 8 seconds during morning classes after a cache-TTL change ships alongside a Maplewood Unified traffic bump.',
  setting:
    'Tuesday, 10:14 UTC at Inkwell. Students at Maplewood Unified and Oakridge are opening templates while search requests time out.',
  defaultSeed: 401,
  roles: ['ops', 'comms'],
  startNodeId: 'start',
  nodes: [
    {
      id: 'start',
      byRole: {
        ops: {
          kind: 'decision',
          title: '10:14 UTC — Search latency page fires',
          stage: 'detect',
          prompt:
            'PagerDoody just woke your phone during a busy school morning. What do you do first?',
          cues: [
            {
              kind: 'page',
              service: 'search',
              severity: 'SEV2',
              title: 'search — p95 latency > 5s (error budget burning 14.4x)',
              detail: '18% of search queries timed out over the last 3 minutes.',
              timeLabel: '10:14 UTC',
            },
            {
              kind: 'metric',
              title: 'Search golden signals (Grafauxna)',
              baseline: '120ms p95 · 0.1% errors · 420 req/min',
              current: '8.4s p95 · 18.2% errors · 525 req/min',
              trend:
                'Errors climbed steeply at 10:12 UTC, two minutes after Argh CD synced search@3.2.1.',
              summary:
                'Latency and timeout rate spiked right after the 10:10 UTC deploy marker, while traffic rose 25% for morning classes.',
              jitter: { base: 18.2, spread: 1.4, unit: '% timeout rate', decimals: 1 },
            },
            {
              kind: 'message',
              speaker: 'taylor',
              channel: '#support',
              text: 'Three Maplewood teachers say search spins forever when students look up class templates.',
            },
          ],
          hints: [
            {
              id: 'ops-start-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'Before changing capacity or diving into SQL alone, check what changed right before 10:12 UTC and who else needs to know.',
            },
            {
              id: 'ops-start-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'A 25% traffic bump rarely turns 120ms into 8.4s on its own, and working silently leaves Support and Comms in the dark.',
            },
            {
              id: 'ops-start-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: check the Argh CD deploy diff and ask Morgan and Kai to open #inc-14-search-timeouts.',
              recommendedChoiceId: 'ops-confirm-and-escalate',
            },
          ],
          choices: [
            {
              id: 'ops-confirm-and-escalate',
              label:
                'Check the search@3.2.1 deploy diff and ask Morgan to open #inc-14-search-timeouts',
              detail:
                'Verify the recent change while looping in an incident commander and comms lead.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Morgan opens #inc-14-search-timeouts and pulls in Comms while Kai pulls up the search@3.2.1 diff.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'asked-for-help',
                  points: 10,
                  note: 'Asked for help early so incident coordination and customer updates ran alongside investigation.',
                },
              ],
            },
            {
              id: 'ops-solo-debug',
              label: 'Stay quiet and trace slow search SQL queries by yourself first',
              detail: 'Avoid bothering the team until you have a complete diagnosis.',
              costMs: 8 * MIN,
              nextNodeId: 'solo-detour',
              feedback:
                'You spend eight minutes tracing queries alone while tickets pile up and nobody has declared an incident.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'solo-heroics',
                  points: -15,
                  note: 'Worked alone for eight minutes during a live customer outage instead of asking for help.',
                },
              ],
            },
            {
              id: 'ops-scale-search',
              label: 'Double search copies from 3 to 6 to absorb Maplewood traffic',
              detail: 'Traffic is up 25%, so adding more copies looks like a fast fix.',
              costMs: 5 * MIN,
              nextNodeId: 'scale-detour',
              feedback:
                'Argh CD starts three more search copies — and database connection saturation immediately jumps to 100%.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'unverified-speculation',
                  points: -10,
                  note: 'Scaled stateless copies without checking downstream saturation, worsening database load.',
                },
              ],
            },
          ],
        },
        comms: {
          kind: 'decision',
          title: '10:14 UTC — Support reports surge and Sales asks to blame Wi-Fi',
          stage: 'detect',
          prompt:
            'Support tickets are climbing fast and Jordan wants an answer for Maplewood right now. What do you do first?',
          cues: [
            {
              kind: 'message',
              speaker: 'taylor',
              channel: '#support',
              text: 'Maplewood teachers report search timeouts across two schools. Ticket volume jumped from 2/hr to 34 in ten minutes.',
            },
            {
              kind: 'message',
              speaker: 'jordan',
              channel: '#sales-alerts',
              text: 'Maplewood’s principal just emailed me. Can I reply that it is probably their school Wi-Fi?',
            },
            {
              kind: 'status',
              component: 'search',
              state: 'operational',
              message: 'status.inkwell.example currently says: All systems operational.',
            },
          ],
          hints: [
            {
              id: 'comms-start-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'Never guess the cause to a customer before Ops confirms whether Inkwell is returning errors.',
            },
            {
              id: 'comms-start-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'You do not need to read raw database logs yourself; your strength as Comms Lead is getting verified facts from Ops fast.',
            },
            {
              id: 'comms-start-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: join #inc-14-search-timeouts, ask Ops for confirmed scope and workarounds, and ask Jordan not to speculate.',
              recommendedChoiceId: 'comms-align-with-ops',
            },
          ],
          choices: [
            {
              id: 'comms-align-with-ops',
              label:
                'Join #inc-14-search-timeouts, ask Ops for confirmed scope, and pause Jordan’s reply',
              detail: 'Get verified facts and a workaround before anyone emails Maplewood.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Jordan holds the email. Morgan and Ops confirm Inkwell search errors are real and direct document links still work.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'asked-for-help',
                  points: 10,
                  note: 'Partnered with Ops for verified scope instead of guessing or decoding telemetry alone.',
                },
              ],
            },
            {
              id: 'comms-blame-wifi',
              label:
                'Tell Jordan it is probably Maplewood’s school Wi-Fi and wait for tickets to settle',
              detail:
                'Only Maplewood has written in so far, so it might be local to their network.',
              costMs: 5 * MIN,
              nextNodeId: 'speculation-detour',
              feedback:
                'Jordan emails Maplewood blaming their Wi-Fi — right as Oakridge and home-fiber customers report the same 504 timeouts.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'unverified-speculation',
                  points: -10,
                  note: 'Told Sales to blame the customer’s network before checking Inkwell’s own telemetry.',
                },
              ],
            },
            {
              id: 'comms-solo-logs',
              label: 'Open Grafauxna and try to decode raw database error traces yourself',
              detail:
                'Avoid interrupting engineers while you figure out the technical details alone.',
              costMs: 7 * MIN,
              nextNodeId: 'solo-detour',
              feedback:
                'Seven minutes disappear reading raw SQL traces while status.inkwell.example still claims everything is green.',
              marks: ['detected'],
              culture: [
                {
                  kind: 'solo-heroics',
                  points: -15,
                  note: 'Tried to debug telemetry alone instead of asking Ops for a concise status brief.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'solo-detour',
      byRole: {
        ops: {
          kind: 'decision',
          title: '10:22 UTC — Eight minutes lost working alone',
          stage: 'triage',
          prompt:
            'You found the cache-miss spike, but no incident channel exists yet and Support has 50 unanswered tickets. What next?',
          cues: [
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#platform',
              text: 'Taylor says search has been down for ten minutes. Are you on this? Please declare an incident so we can help.',
            },
            {
              kind: 'metric',
              title: 'Database read-replica connections (Grafauxna)',
              baseline: '28 of 100 in use',
              current: '98 of 100 in use',
              trend: 'Search cache hit rate dropped from 94% to 6% after search@3.2.1.',
              summary: 'Every repeated classroom search is hitting the read replica directly.',
              jitter: { base: 97, spread: 2, unit: ' of 100 connections' },
            },
          ],
          hints: [
            {
              id: 'ops-solo-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'You already have the key signal: search@3.2.1 broke cache hits and filled the database pool.',
            },
            {
              id: 'ops-solo-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Continuing to inspect query plans delays mitigation while Support has no update.',
            },
            {
              id: 'ops-solo-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: open #inc-14-search-timeouts now and move straight to choosing a mitigation.',
              recommendedChoiceId: 'ops-solo-recover',
            },
          ],
          choices: [
            {
              id: 'ops-solo-recover',
              label:
                'Open #inc-14-search-timeouts, share the search@3.2.1 finding, and mitigate now',
              detail:
                'Bring Morgan, Kai, and Comms into the room so mitigation and updates happen together.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Morgan takes command and spins up Comms immediately while Kai confirms two clean mitigation paths.',
              culture: [
                {
                  kind: 'asked-for-help',
                  points: 5,
                  note: 'Course-corrected and brought the team in once you saw the backlog.',
                },
              ],
            },
            {
              id: 'ops-solo-keep-digging',
              label: 'Inspect the database query planner for five more minutes before declaring',
              detail: 'Make sure you understand every slow query line before speaking up.',
              costMs: 5 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Five more minutes pass before Morgan declares #inc-14-search-timeouts on your behalf and pulls everyone in.',
              culture: [
                {
                  kind: 'solo-heroics',
                  points: -10,
                  note: 'Delayed escalation a second time while customer impact continued.',
                },
              ],
            },
          ],
        },
        comms: {
          kind: 'decision',
          title: '10:21 UTC — Status page is still green while tickets double',
          stage: 'triage',
          prompt:
            'Seven minutes went into raw traces. Customers still have no public update. How do you recover?',
          cues: [
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-14-search-timeouts',
              text: 'We have 65 support tickets and status.inkwell.example still says Operational. When can we get our first update out?',
            },
            {
              kind: 'customer',
              account: 'Maplewood Unified & Oakridge',
              summary: '65 open tickets asking whether saved student drafts are lost.',
              detail:
                'Direct document links still open normally, but nobody outside Inkwell knows that yet.',
            },
          ],
          hints: [
            {
              id: 'comms-solo-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'Customers need plain-English facts and a workaround, not raw database traces.',
            },
            {
              id: 'comms-solo-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'A quick two-sentence check with Ops gives you accurate wording faster than translating logs alone.',
            },
            {
              id: 'comms-solo-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: ask Ops Lead for a two-sentence impact summary so you can publish a clear update.',
              recommendedChoiceId: 'comms-solo-recover',
            },
          ],
          choices: [
            {
              id: 'comms-solo-recover',
              label: 'Ask Ops Lead for a two-sentence plain-English impact summary',
              detail: 'Confirm what is broken, what still works, and when mitigation lands.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Kai replies in thirty seconds: search is timing out after a 10:10 UTC config change, saved documents are safe, and direct links work.',
              culture: [
                {
                  kind: 'asked-for-help',
                  points: 5,
                  note: 'Switched back to collaborating with Ops for verified customer-ready facts.',
                },
              ],
            },
            {
              id: 'comms-solo-jargon',
              label: 'Paste the raw connection-pool timeout log into a draft update yourself',
              detail: 'Ship something immediately without checking back with Ops.',
              costMs: 4 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Morgan asks you to rewrite the jargon-heavy draft in plain English before publishing.',
              culture: [
                {
                  kind: 'solo-heroics',
                  points: -10,
                  note: 'Drafted raw technical jargon solo instead of aligning on customer-facing clarity.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'scale-detour',
      byRole: {
        ops: {
          kind: 'decision',
          title: '10:19 UTC — Scaling search made timeouts worse',
          stage: 'triage',
          prompt:
            'Adding three more search copies pushed database connections to 100% and error rate to 34%. What do you do now?',
          cues: [
            {
              kind: 'metric',
              title: 'Search errors after scaling to 6 copies (Grafauxna)',
              baseline: '0.1% errors · 28 DB connections',
              current: '34.0% errors · 100 of 100 DB connections',
              trend: 'Every new search copy opened more uncached database connections.',
              summary: 'The bottleneck is the database read replica, not search CPU.',
              jitter: { base: 34.0, spread: 2.0, unit: '% timeout rate', decimals: 1 },
            },
            {
              kind: 'message',
              speaker: 'kai',
              channel: '#platform',
              text: 'More search copies just hammer the database harder because search@3.2.1 cut cache TTL from 5 minutes to 5 seconds. Let’s declare an incident and fix the cache miss.',
            },
          ],
          hints: [
            {
              id: 'ops-scale-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'Extra search copies are multiplying uncached database queries.',
            },
            {
              id: 'ops-scale-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Revert the manual scale-up and declare #inc-14-search-timeouts so you can mitigate the cache-TTL change cleanly.',
            },
            {
              id: 'ops-scale-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: revert the extra copies, open #inc-14-search-timeouts, and target the search@3.2.1 change.',
              recommendedChoiceId: 'ops-scale-recover',
            },
          ],
          choices: [
            {
              id: 'ops-scale-recover',
              label:
                'Return search to 3 copies, open #inc-14-search-timeouts, and focus on search@3.2.1',
              detail: 'Undo the unhelpful scale-up and coordinate mitigation with Morgan and Kai.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Search settles back to 3 copies, #inc-14-search-timeouts opens, and Kai lays out two mitigation options.',
              culture: [
                {
                  kind: 'asked-for-help',
                  points: 5,
                  note: 'Quickly dropped the disproven traffic hypothesis and teamed up with Kai and Morgan.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'speculation-detour',
      byRole: {
        comms: {
          kind: 'decision',
          title: '10:19 UTC — Oakridge confirms it is Inkwell, not school Wi-Fi',
          stage: 'triage',
          prompt:
            'Maplewood sent a screenshot of Inkwell’s 504 page, and Oakridge has the exact same timeouts. How do you respond?',
          cues: [
            {
              kind: 'message',
              speaker: 'jordan',
              channel: '#sales-alerts',
              text: 'Maplewood proved their Wi-Fi is fine and sent a screenshot of our 504 timeout error. Now Oakridge is emailing too.',
            },
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-14-search-timeouts',
              text: 'Please join #inc-14-search-timeouts — Ops confirmed this is on our side after a 10:10 UTC search config change.',
            },
          ],
          hints: [
            {
              id: 'comms-spec-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'Own the correction quickly so Jordan stops giving customers wrong information.',
            },
            {
              id: 'comms-spec-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Pull verified scope and workarounds straight from #inc-14-search-timeouts before sending the next update.',
            },
            {
              id: 'comms-spec-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: correct the note to Jordan immediately and align with Ops in #inc-14-search-timeouts.',
              recommendedChoiceId: 'comms-speculation-recover',
            },
          ],
          choices: [
            {
              id: 'comms-speculation-recover',
              label:
                'Correct the note to Jordan and get verified scope from #inc-14-search-timeouts',
              detail: 'Give Sales accurate facts and prepare an honest public status update.',
              costMs: 2 * MIN,
              nextNodeId: 'triage',
              feedback:
                'Jordan sends a polite correction to Maplewood, and Morgan gives you the verified scope and workaround.',
              culture: [
                {
                  kind: 'asked-for-help',
                  points: 5,
                  note: 'Corrected the premature guess quickly and rejoined the incident channel for facts.',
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
        ops: {
          kind: 'decision',
          title: '10:18 UTC — Cache miss storm confirmed; pick a mitigation',
          stage: 'mitigate',
          prompt:
            'Argh CD confirms search@3.2.1 shortened query cache TTL from 5 minutes to 5 seconds, saturating the database read replica. How do you stop the bleeding?',
          cues: [
            {
              kind: 'metric',
              title: 'Cache hit rate and read-replica pool (Grafauxna)',
              baseline: '94% cache hits · 28 of 100 DB connections',
              current: '6% cache hits · 97 of 100 DB connections',
              trend: 'Every classroom search misses cache and queues behind slow database reads.',
              summary: 'Restoring the 5-minute cache TTL stops the database flood immediately.',
              jitter: { base: 96, spread: 2, unit: ' of 100 connections' },
            },
            {
              kind: 'message',
              speaker: 'kai',
              channel: '#inc-14-search-timeouts',
              text: 'We can roll back search@3.2.1 to 3.2.0 via GitNub/Argh CD, or push an emergency config override setting cache TTL back to 300s.',
            },
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-14-search-timeouts',
              text: 'Mitigate customer impact first. We will investigate why staging missed it once search is green.',
            },
          ],
          hints: [
            {
              id: 'ops-triage-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'Restarting the database clears connections for seconds, not the uncached queries refilling it.',
            },
            {
              id: 'ops-triage-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Both rolling back to search@3.2.0 and overriding the cache TTL to 300s stop the cache miss storm.',
            },
            {
              id: 'ops-triage-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: roll back search@3.2.1 to 3.2.0 via GitNub and Argh CD for the cleanest, fastest mitigation.',
              recommendedChoiceId: 'ops-rollback',
            },
          ],
          choices: [
            {
              id: 'ops-rollback',
              label: 'Roll back search@3.2.1 to 3.2.0 through GitNub and Argh CD',
              detail: 'Revert the entire release to the last known-good version.',
              costMs: 3 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'Argh CD rolls search back to 3.2.0. Cache hit rate jumps back to 93% and read-replica connections drop to 31.',
              marks: ['mitigated'],
            },
            {
              id: 'ops-config-override',
              label: 'Apply an emergency config override restoring query cache TTL to 300s',
              detail:
                'Restore cache hits directly while leaving the rest of search@3.2.1 in place.',
              costMs: 4 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'The TTL override syncs across search copies. Cache hits climb back above 92% and search timeouts clear.',
              marks: ['mitigated'],
            },
            {
              id: 'ops-restart-db',
              label: 'Restart the database read replica to clear stuck connections',
              detail: 'A fresh database process might clear the backlog faster than a deploy.',
              costMs: 6 * MIN,
              nextNodeId: 'db-restart-detour',
              feedback:
                'Restarting the replica spikes errors to 45%, and uncached search traffic refills all 100 connections in thirty seconds.',
              culture: [
                {
                  kind: 'unverified-speculation',
                  points: -10,
                  note: 'Restarted the database without stopping the incoming cache-miss flood.',
                },
              ],
            },
          ],
        },
        comms: {
          kind: 'decision',
          title: '10:18 UTC — Scope verified; publish the customer update',
          stage: 'mitigate',
          prompt:
            'Ops confirmed search timeouts started after a 10:10 UTC config change, saved documents are safe, and direct links work. What do you publish?',
          cues: [
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-14-search-timeouts',
              text: 'Ops is mitigating the search cache change right now. Opening documents by direct link still works and no data is lost. Ready for the customer update.',
            },
            {
              kind: 'customer',
              account: 'Maplewood Unified & Oakridge',
              summary:
                'Teachers need to know if student work is safe and how to keep class moving.',
              detail: 'Support is getting repeat tickets asking the same two questions.',
            },
            {
              kind: 'status',
              component: 'search',
              state: 'operational',
              message: 'status.inkwell.example still needs its Investigating update.',
            },
          ],
          hints: [
            {
              id: 'comms-triage-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'A strong status update says what is affected, confirms data safety, shares a workaround, and avoids blaming individuals.',
            },
            {
              id: 'comms-triage-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Publicly blaming a developer hurts psychological safety and gives customers zero help opening their documents.',
            },
            {
              id: 'comms-triage-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: publish a clear, blameless Investigating update with the direct-link workaround.',
              recommendedChoiceId: 'comms-status-blameless',
            },
          ],
          choices: [
            {
              id: 'comms-status-blameless',
              label: 'Publish a blameless Investigating update with the direct-link workaround',
              detail:
                'State that search is degraded, saved work is safe, direct links work, and next update arrives in 15m.',
              costMs: 3 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'status.inkwell.example flips to Degraded with clear guidance. Support ticket inflow drops sharply as teachers use direct links.',
              marks: ['mitigated'],
              culture: [
                {
                  kind: 'blameless-comms',
                  points: 10,
                  note: 'Published a clear, blameless status update that protected customers with an actionable workaround.',
                },
              ],
            },
            {
              id: 'comms-support-sync',
              label:
                'Publish the blameless status update and pair with Taylor on a Support reply template',
              detail:
                'Align public status and Support macros so Maplewood and Oakridge hear one calm message.',
              costMs: 4 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'Both status.inkwell.example and Support share the same clear workaround. Teachers stay calm while Ops finishes mitigating.',
              marks: ['mitigated'],
              culture: [
                {
                  kind: 'blameless-comms',
                  points: 10,
                  note: 'Kept public status and Support aligned around blameless, practical customer guidance.',
                },
              ],
            },
            {
              id: 'comms-status-blame',
              label:
                'Post that a developer pushed an untested search change that broke our database',
              detail: 'Tell customers bluntly who caused the problem so they see transparency.',
              costMs: 3 * MIN,
              nextNodeId: 'blame-fallout',
              feedback:
                'The blameful status post shakes the incident room and leaves customers unsure whether their saved documents are safe.',
              marks: ['mitigated'],
              culture: [
                {
                  kind: 'blameful-comms',
                  points: -15,
                  note: 'Blamed an engineer publicly instead of giving customers calm impact and workaround details.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      id: 'db-restart-detour',
      byRole: {
        ops: {
          kind: 'decision',
          title: '10:24 UTC — Database pool refilled immediately after restart',
          stage: 'mitigate',
          prompt:
            'Restarting the read replica only dropped errors for thirty seconds before uncached search@3.2.1 queries saturated it again. Stop the cache misses now.',
          cues: [
            {
              kind: 'metric',
              title: 'Search errors after replica restart (Grafauxna)',
              baseline: '0.1% errors · 94% cache hits',
              current: '41.5% errors · 5% cache hits',
              trend: 'Every search copy is still running search@3.2.1 with the 5-second cache TTL.',
              summary: 'You must revert the release or restore the 300-second cache TTL.',
              jitter: { base: 41.5, spread: 2.0, unit: '% timeout rate', decimals: 1 },
            },
          ],
          hints: [
            {
              id: 'ops-db-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'The database is the victim of the uncached queries, not the cause.',
            },
            {
              id: 'ops-db-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Rolling back to search@3.2.0 or overriding cache TTL back to 300s restores the 94% cache hit rate.',
            },
            {
              id: 'ops-db-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: roll back search@3.2.1 to 3.2.0 through Argh CD.',
              recommendedChoiceId: 'ops-detour-rollback',
            },
          ],
          choices: [
            {
              id: 'ops-detour-rollback',
              label: 'Roll back search@3.2.1 to 3.2.0 through GitNub and Argh CD',
              detail: 'Revert to the last known-good version right away.',
              costMs: 3 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'Argh CD rolls back to 3.2.0. Cache hit rate returns to 93% and timeouts clear.',
              marks: ['mitigated'],
            },
            {
              id: 'ops-detour-override',
              label: 'Push the emergency cache-TTL override (300s) in inkwell/deploy',
              detail: 'Restore the 5-minute cache window directly.',
              costMs: 4 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'Cache hit rate climbs back above 92% and database connections drop to normal.',
              marks: ['mitigated'],
            },
          ],
        },
      },
    },
    {
      id: 'blame-fallout',
      byRole: {
        comms: {
          kind: 'decision',
          title: '10:21 UTC — Blameful status update creates confusion',
          stage: 'communicate',
          prompt:
            'Alex goes quiet in the channel, Morgan flags the blameful wording, and teachers still do not know if saved work is safe. What do you do?',
          cues: [
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-14-search-timeouts',
              text: 'Let’s revise that status post right away — no blaming people in public, and teachers still need the direct-link workaround.',
            },
            {
              kind: 'customer',
              account: 'Maplewood Unified',
              summary: 'Follow-up tickets asking "is our database corrupted?"',
              detail: 'Mentioning "broke our database" alarmed school admins unnecessarily.',
            },
          ],
          hints: [
            {
              id: 'comms-blame-h1',
              releaseAfterMs: 40_000,
              cost: 5,
              text: 'Focus on what customers can do right now and reassure them that saved work is intact.',
            },
            {
              id: 'comms-blame-h2',
              releaseAfterMs: 80_000,
              cost: 8,
              text: 'Removing blame and clarifying data safety calms both customers and responders.',
            },
            {
              id: 'comms-blame-h3',
              releaseAfterMs: 120_000,
              cost: 12,
              text: 'Next step: revise the status update with clear impact, data-safety reassurance, and the direct-link workaround.',
              recommendedChoiceId: 'comms-revise-status',
            },
          ],
          choices: [
            {
              id: 'comms-revise-status',
              label:
                'Revise the status update to remove blame, confirm data safety, and add the workaround',
              detail:
                'Clarify that saved documents are intact and accessible via direct links while search recovers.',
              costMs: 2 * MIN,
              nextNodeId: 'post-mitigation',
              feedback:
                'The updated post calms school admins, and Ops confirms search latency is already returning to normal.',
            },
          ],
        },
      },
    },
    {
      id: 'post-mitigation',
      byRole: {
        ops: {
          kind: 'decision',
          title: '10:26 UTC — Search is green; explain the causal chain',
          stage: 'explain',
          prompt:
            'Search latency is back to 135ms and errors are 0.2%. Before closing the incident, how do you summarize what happened?',
          cues: [
            {
              kind: 'metric',
              title: 'Search recovery (Grafauxna)',
              baseline: '120ms p95 · 0.1% errors · 28 DB connections',
              current: '135ms p95 · 0.2% errors · 31 DB connections',
              trend: 'All golden signals returned to baseline within two minutes of mitigation.',
              summary: 'Customer-facing impact is cleared; causal explanation is still needed.',
              jitter: { base: 135, spread: 10, unit: 'ms p95' },
            },
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-14-search-timeouts',
              text: 'Graphs look healthy. Post a short explanation of the causal chain before we resolve so Comms and the postmortem start from accurate facts.',
            },
          ],
          hints: [
            {
              id: 'ops-explain-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'Mitigation without explanation leaves the team unable to prevent the next cache-config outage.',
            },
            {
              id: 'ops-explain-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Name the system mechanism — shortened cache TTL, missing staging load check, shared read-replica pool — without blaming Alex.',
            },
            {
              id: 'ops-explain-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: post the blameless causal chain linking the 5-second cache TTL, cache misses, and database pool saturation.',
              recommendedChoiceId: 'ops-explain-blameless',
            },
          ],
          choices: [
            {
              id: 'ops-explain-blameless',
              label:
                'Explain the causal chain blamelessly (5s cache TTL → cache misses → DB saturation)',
              detail:
                'Note that no staging load test validated cache-TTL changes under classroom query load.',
              costMs: 3 * MIN,
              nextNodeId: 'outcome-resolved',
              feedback:
                'Comms uses your clear summary for the Resolved post, and Alex immediately suggests adding a cache-TTL guardrail check in CI.',
              marks: ['explained'],
              culture: [
                {
                  kind: 'blameless-comms',
                  points: 10,
                  note: 'Explained the full causal chain blamelessly, enabling concrete system fixes.',
                },
              ],
            },
            {
              id: 'ops-explain-blameful',
              label: 'Report that Alex Chen carelessly merged a broken cache TTL in search@3.2.1',
              detail: 'Explain the cache-miss chain while making clear who shipped the bad value.',
              costMs: 3 * MIN,
              nextNodeId: 'outcome-resolved',
              feedback:
                'The technical mechanism is logged, but naming Alex as careless chills the postmortem discussion.',
              marks: ['explained'],
              culture: [
                {
                  kind: 'blameful-comms',
                  points: -15,
                  note: 'Blamed a teammate in the incident summary instead of focusing on system guardrails.',
                },
              ],
            },
            {
              id: 'ops-close-no-explain',
              label: 'Resolve the page immediately without writing a causal explanation',
              detail: 'Search is green again — move on to the rest of your Tuesday work.',
              costMs: 1 * MIN,
              nextNodeId: 'outcome-mitigated-only',
              feedback:
                'You close the page, leaving Comms and Support without an explanation for schools.',
            },
          ],
        },
        comms: {
          kind: 'decision',
          title: '10:26 UTC — Search recovered; close the loop with customers',
          stage: 'explain',
          prompt:
            'Ops verified search is back to 135ms and Maplewood confirms classrooms are working again. How do you publish the Resolved update?',
          cues: [
            {
              kind: 'message',
              speaker: 'kai',
              channel: '#inc-14-search-timeouts',
              text: 'Verified recovery: 135ms p95, 0.2% errors. Cause: a search config change shortened query caching from 5 minutes to 5 seconds, saturating database connections under morning traffic. Reverting restored normal behavior; zero data loss.',
            },
            {
              kind: 'message',
              speaker: 'taylor',
              channel: '#support',
              text: 'Maplewood confirms search works again. Teachers are asking what happened and whether it will recur before exams.',
            },
            {
              kind: 'status',
              component: 'search',
              state: 'degraded',
              message:
                'status.inkwell.example currently shows: Mitigation applied; monitoring recovery.',
            },
          ],
          hints: [
            {
              id: 'comms-explain-h1',
              releaseAfterMs: 45_000,
              cost: 5,
              text: 'A green badge with "Issue resolved" leaves school IT teams wondering if another surprise is coming tomorrow.',
            },
            {
              id: 'comms-explain-h2',
              releaseAfterMs: 90_000,
              cost: 8,
              text: 'Translate Kai’s causal chain into plain, blameless language: shortened cache window, database congestion, zero data loss, and staging checks next.',
            },
            {
              id: 'comms-explain-h3',
              releaseAfterMs: 150_000,
              cost: 12,
              text: 'Next step: publish the blameless Resolved explanation naming the cache-window change and upcoming staging guardrails.',
              recommendedChoiceId: 'comms-explain-blameless',
            },
          ],
          choices: [
            {
              id: 'comms-explain-blameless',
              label:
                'Publish a blameless Resolved explanation naming the cache change and next safeguard',
              detail:
                'Explain the shortened cache window in plain English, confirm zero data loss, and note the new staging check.',
              costMs: 3 * MIN,
              nextNodeId: 'outcome-resolved',
              feedback:
                'Maplewood and Oakridge thank Support for the clear follow-up, and the incident closes cleanly.',
              marks: ['explained'],
              culture: [
                {
                  kind: 'blameless-comms',
                  points: 10,
                  note: 'Closed the incident with a plain, blameless explanation that rebuilt customer confidence.',
                },
              ],
            },
            {
              id: 'comms-explain-blameful',
              label:
                'Publish a Resolved note saying an engineer misconfigured caching and will be coached',
              detail: 'Explain the cache timeout while pointing to human error as the cause.',
              costMs: 3 * MIN,
              nextNodeId: 'outcome-resolved',
              feedback:
                'Customers see the cause, but promising "coaching" instead of system safeguards erodes trust inside and outside Inkwell.',
              marks: ['explained'],
              culture: [
                {
                  kind: 'blameful-comms',
                  points: -15,
                  note: 'Blamed individual error in the final update instead of explaining system safeguards.',
                },
              ],
            },
            {
              id: 'comms-close-vague',
              label:
                'Flip status.inkwell.example back to green with "Issue resolved" and no details',
              detail: 'Keep it brief now that search is working again.',
              costMs: 1 * MIN,
              nextNodeId: 'outcome-mitigated-only',
              feedback:
                'The status banner turns green, but Support keeps getting tickets asking why search broke and if exams are at risk.',
            },
          ],
        },
      },
    },
    {
      id: 'outcome-resolved',
      byRole: {
        ops: {
          kind: 'outcome',
          title: 'Incident resolved — mitigated and explained',
          stage: 'outcome',
          cues: [
            {
              kind: 'status',
              component: 'search',
              state: 'operational',
              message: 'Search is operational (135ms p95, 0.2% errors). Postmortem draft opened.',
            },
          ],
          outcome: {
            kind: 'resolved',
            headline: 'Search recovered and the causal chain is clear',
            summary:
              'Customer-facing search timeouts are cleared, and the team has the exact mechanism needed to add config guardrails before the next deploy.',
            causalChain:
              'search@3.2.1 reduced the query cache TTL from 300s to 5s with no automated load check → repeated classroom queries missed cache → database read-replica connection pool saturated → search timed out until cache TTL was restored.',
          },
        },
        comms: {
          kind: 'outcome',
          title: 'Incident resolved — customers informed and reassured',
          stage: 'outcome',
          cues: [
            {
              kind: 'status',
              component: 'search',
              state: 'operational',
              message:
                'Resolved update published on status.inkwell.example with clear cause and safeguards.',
            },
          ],
          outcome: {
            kind: 'resolved',
            headline: 'Customers stayed informed from detection through resolution',
            summary:
              'Schools knew their documents were safe, had a working workaround during mitigation, and received a plain-English explanation afterwards.',
            causalChain:
              'A search configuration change shortened query caching from 5 minutes to 5 seconds → heavy morning classroom traffic bypassed cache and saturated database reads → reverting restored normal latency with zero data loss.',
          },
        },
      },
    },
    {
      id: 'outcome-mitigated-only',
      byRole: {
        ops: {
          kind: 'outcome',
          title: 'Mitigated, but not yet explained',
          stage: 'outcome',
          cues: [
            {
              kind: 'message',
              speaker: 'morgan',
              channel: '#inc-14-search-timeouts',
              text: 'Search is back up, which is great — but without explaining why cache misses flooded the read replica, the same change can ship again next week.',
            },
          ],
          outcome: {
            kind: 'mitigated-only',
            headline: 'Mitigation without explanation is not done',
            summary:
              'You cleared the symptom, but closing without documenting the causal chain leaves Comms, Support, and the postmortem empty-handed. Replay to finish both mitigation and explanation.',
            causalChain:
              'search@3.2.1 shortened query cache TTL from 300s to 5s → cache misses flooded the read replica → reverting restored normal latency.',
          },
        },
        comms: {
          kind: 'outcome',
          title: 'Mitigated, but customers still lack an explanation',
          stage: 'outcome',
          cues: [
            {
              kind: 'message',
              speaker: 'taylor',
              channel: '#support',
              text: 'Tickets are still trickling in because "Issue resolved" did not tell Maplewood or Oakridge what happened or if exams next week are safe.',
            },
          ],
          outcome: {
            kind: 'mitigated-only',
            headline: 'Mitigation without explanation is not done',
            summary:
              'Search is healthy again, but skipping the plain-English explanation leaves customers anxious and Support repeating answers. Replay to close with a clear explanation.',
            causalChain:
              'A search configuration change shortened query caching from 5 minutes to 5 seconds → database reads saturated → reverting restored normal latency with zero data loss.',
          },
        },
      },
    },
  ],
}
