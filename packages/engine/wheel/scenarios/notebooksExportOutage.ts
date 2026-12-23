import type { RoleNodeContent, WheelNode, WheelScenario } from '../types'
import { NOTEBOOKS_EXPORT_EVENTS, NOTEBOOKS_EXPORT_INCIDENT } from './notebooksExportEvents'

const MIN = 60_000

const LIAISON_NODES: Readonly<Record<string, RoleNodeContent>> = {
  start: {
    kind: 'decision',
    title: '10:26 UTC — Save errors flood Support while crash graphs stay green',
    stage: 'detect',
    prompt:
      'Morgan needs a severity call before paging wider. Infrastructure crash graphs look calm while the database pool bar is solid red. How do you call severity?',
    cues: [
      {
        kind: 'customer',
        account: 'Maplewood Unified & Oakridge',
        summary:
          '68 tickets in eight minutes: ~6,400 active writers see "Could not save — try again" during spring exam prep.',
        detail:
          'Previously stored notebooks still open for reading, and browser tabs keep unsaved local edits as long as the tab stays open.',
      },
      {
        kind: 'metric',
        title: 'Notebooks infrastructure and database summary (#platform)',
        baseline: '0 crashed copies · 35% CPU · 28% DB pool · 0.02% save errors',
        current: '0 crashed copies · 38% CPU · 100% DB pool · 42% save errors',
        trend:
          'Crash and CPU graphs stayed green after 10:14 UTC; the database pool pinned at 100% when Maplewood started a 1,200-notebook PDF export at 10:18 UTC.',
        summary:
          'Server crash panels look quiet while the database bar looks catastrophic — customer impact sits in the middle.',
        jitter: { base: 42.0, spread: 2.0, unit: '% save errors', decimals: 1 },
      },
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'One person suggested SEV-3 because zero servers crashed, and another suggested SEV-1 because the DB pool graph is 100% red. Customer Liaison, what severity fits actual customer impact?',
      },
    ],
    hints: [
      {
        id: 'liaison-start-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'Call severity from what customers are experiencing right now, not from how calm or alarming an infrastructure graph looks.',
      },
      {
        id: 'liaison-start-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: '6,400 writers blocked from saving during exams is far worse than SEV-3, while intact stored data and working reads mean SEV-2 rather than a full-site SEV-1.',
      },
      {
        id: 'liaison-start-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: call SEV-2 grounded in concrete customer impact — live saves degraded for 6,400 writers, stored notebooks intact.',
        recommendedChoiceId: 'liaison-call-sev2',
      },
    ],
    choices: [
      {
        id: 'liaison-call-sev2',
        label: 'Call SEV-2 from customer impact: 6,400 writers cannot save, stored work is intact',
        detail:
          'Major core journey degraded during exam prep while reading works and open tabs preserve local drafts.',
        costMs: 2 * MIN,
        nextNodeId: 'coordinate',
        feedback:
          'Morgan locks in SEV-2 with clear customer scope, keeps responders focused on the database pool, and pulls Comms into #inc-204-notebook-saves.',
        marks: ['detected'],
        culture: [
          {
            kind: 'escalated-well',
            points: 10,
            note: 'Called SEV-2 from concrete customer impact instead of reacting to calm crash graphs or a red database bar.',
          },
        ],
      },
      {
        id: 'liaison-call-sev3-graphs',
        label: 'Call SEV-3 because zero servers crashed and web CPU sits at 38%',
        detail: 'Infrastructure graphs look calm, so keep this low priority until after class.',
        costMs: 5 * MIN,
        nextNodeId: 'liaison-sev-detour',
        feedback:
          'Five minutes pass at SEV-3 while tickets climb past 90 and teachers start losing unsaved work by closing broken tabs.',
        marks: ['detected'],
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Under-called SEV-3 from calm server graphs while 6,400 writers were unable to save.',
          },
        ],
      },
      {
        id: 'liaison-call-sev1-graphs',
        label: 'Call SEV-1 immediately because the database pool graph is pinned at 100% red',
        detail: 'A 100% red graph looks catastrophic, so page the entire company right away.',
        costMs: 4 * MIN,
        nextNodeId: 'liaison-sev-detour',
        feedback:
          'Calling SEV-1 from the red graph alone wakes unrelated teams and alarms executives as if stored notebooks were lost.',
        marks: ['detected'],
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Over-called SEV-1 from an alarming graph without checking whether stored data or reads had actually failed.',
          },
        ],
      },
    ],
  },
  'liaison-sev-detour': {
    kind: 'decision',
    title: '10:31 UTC — Severity call mismatched customer impact',
    stage: 'triage',
    prompt:
      'Morgan pauses the room to align severity on customer impact rather than graph colors. How do you reset?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Let’s anchor severity on what customers feel: ~6,400 writers cannot save during exam prep, stored notebooks are safe, and open tabs keep drafts. That is a textbook SEV-2.',
      },
      {
        kind: 'customer',
        account: 'Maplewood Unified & Oakridge',
        summary: 'Support tickets passed 90 while severity was being debated.',
        detail: 'Clear SEV-2 framing gives the right response level without panic.',
      },
    ],
    hints: [
      {
        id: 'liaison-sev-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'Severity measures customer impact, not whether server charts look green or red.',
      },
      {
        id: 'liaison-sev-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'Resetting cleanly to SEV-2 focuses the right responders without waking unrelated teams.',
      },
      {
        id: 'liaison-sev-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: confirm SEV-2 anchored on customer save impact and move into coordination.',
        recommendedChoiceId: 'liaison-sev-recover',
      },
    ],
    choices: [
      {
        id: 'liaison-sev-recover',
        label: 'Reset severity to SEV-2 based on customer save impact and rejoin coordination',
        detail:
          'State clearly that live saves are degraded while stored notebooks and open-tab drafts remain safe.',
        costMs: 2 * MIN,
        nextNodeId: 'coordinate',
        feedback:
          'Morgan confirms SEV-2 across the channel and moves straight into coordinating mitigation and customer guidance.',
        culture: [
          {
            kind: 'escalated-well',
            points: 5,
            note: 'Re-anchored severity on concrete customer impact instead of infrastructure graph colors.',
          },
        ],
      },
    ],
  },
  coordinate: {
    kind: 'decision',
    title: '10:34 UTC — Responder is busy and the VP demands a 10-minute ETA',
    stage: 'triage',
    prompt:
      'Kai is heads-down preparing the revert PR, the VP of Product is demanding a 10-minute ETA, and teachers are closing tabs. What do you do?',
    cues: [
      {
        kind: 'message',
        speaker: 'kai',
        channel: '#inc-204-notebook-saves',
        text: 'Found the 10:14 UTC export-limit deploy (4 to 40 workers) filling the shared database pool. Heads down preparing the revert PR in GitNub — please route all questions through Morgan.',
      },
      {
        kind: 'message',
        speaker: 'VP of Product',
        channel: '#exec-updates',
        text: 'Maplewood’s superintendent just texted me. Tell me right now whether saves will be back in 10 minutes — ping Kai directly if you have to.',
      },
      {
        kind: 'customer',
        account: 'Maplewood Unified',
        summary:
          '94 open tickets. Teachers are closing and reopening browser tabs hoping saves recover, losing unsaved drafts.',
        detail: 'Keeping the tab open preserves local edits until the database pool drains.',
      },
    ],
    hints: [
      {
        id: 'liaison-coord-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'Messaging a responder who is mid-fix slows recovery, and promising an unconfirmed 10-minute ETA breaks trust when it slips.',
      },
      {
        id: 'liaison-coord-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'Route both the VP’s question and the tab-closing pattern through Incident Commander Morgan Diaz, and offer a verified 15-minute update cadence.',
      },
      {
        id: 'liaison-coord-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: route the VP’s question and tab-closing hazard through IC Morgan, and promise a 15-minute check-in instead of an ETA.',
        recommendedChoiceId: 'liaison-route-via-ic',
      },
    ],
    choices: [
      {
        id: 'liaison-route-via-ic',
        label:
          'Route the VP’s question and tab-closing hazard through IC Morgan, and commit to a 15-minute update cadence',
        detail:
          'Protect Kai’s focus on the revert while giving leadership verified scope and a reliable check-in time.',
        costMs: 2 * MIN,
        nextNodeId: 'mitigate',
        feedback:
          'Morgan confirms no exact minute ETA exists yet, logs the tab-closing hazard as top priority for customer messaging, and Kai keeps typing the revert uninterrupted.',
        culture: [
          {
            kind: 'escalated-well',
            points: 10,
            note: 'Routed questions through the Incident Commander and offered an honest update cadence instead of an unconfirmed ETA.',
          },
        ],
      },
      {
        id: 'liaison-interrupt-responder',
        label: 'DM responder Kai Nakamura directly to ask for an exact recovery ETA for the VP',
        detail: 'Go straight to the engineer touching the database to get a faster answer.',
        costMs: 6 * MIN,
        nextNodeId: 'liaison-interrupt-detour',
        feedback:
          'Kai stops working on the revert PR for four minutes to reply that they cannot promise an exact minute ETA yet, pushing recovery further out.',
        culture: [
          {
            kind: 'interrupted-responder',
            points: -15,
            note: 'Interrupted the busy responder directly instead of routing executive questions through the Incident Commander.',
          },
        ],
      },
      {
        id: 'liaison-promise-eta',
        label: 'Tell the VP of Product and Maplewood that saves will be restored in 10 minutes',
        detail: 'Give leadership and the school district a reassuring deadline right away.',
        costMs: 5 * MIN,
        nextNodeId: 'liaison-eta-detour',
        feedback:
          'Ten minutes pass while queued PDF exports are still draining — and both the VP and Maplewood’s superintendent follow up frustrated.',
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Promised a 10-minute ETA nobody could guarantee before the rollback had even synced.',
          },
        ],
      },
    ],
  },
  'liaison-interrupt-detour': {
    kind: 'decision',
    title: '10:40 UTC — Interrupting the responder delayed the revert',
    stage: 'triage',
    prompt:
      'Pulling Kai off the revert PR cost four minutes and still produced no exact ETA, while the VP is waiting. What do you do now?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Please stop DMing Kai — every interruption delays the revert PR. Route all questions and customer patterns through me as Incident Commander.',
      },
      {
        kind: 'message',
        speaker: 'VP of Product',
        channel: '#exec-updates',
        text: 'Still waiting on an update for Maplewood’s superintendent. Do we have a time yet?',
      },
    ],
    hints: [
      {
        id: 'liaison-int-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'Do not follow an interruption with a guessed ETA — two mistakes compound the damage.',
      },
      {
        id: 'liaison-int-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'Move all questions back through IC Morgan and give the VP an honest 15-minute update cadence.',
      },
      {
        id: 'liaison-int-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: switch updates through IC Morgan and send the VP a verified 15-minute check-in cadence.',
        recommendedChoiceId: 'liaison-interrupt-recover',
      },
    ],
    choices: [
      {
        id: 'liaison-interrupt-recover',
        label:
          'Switch all updates through IC Morgan and give the VP an honest 15-minute update cadence',
        detail:
          'Shield Kai so the revert lands faster and tell leadership what is confirmed rather than guessing.',
        costMs: 2 * MIN,
        nextNodeId: 'mitigate',
        feedback:
          'Morgan shares the confirmed rollback status and the keep-tabs-open guidance so you can update schools cleanly.',
        culture: [
          {
            kind: 'asked-for-help',
            points: 5,
            note: 'Corrected course and routed coordination back through the Incident Commander.',
          },
        ],
      },
      {
        id: 'liaison-interrupt-also-eta',
        label: 'Tell the VP saves will be back in 10 minutes anyway so you have a number to give',
        detail: 'Offer a quick estimate to calm leadership after the delay.',
        costMs: 4 * MIN,
        nextNodeId: 'liaison-eta-detour',
        feedback:
          'The guessed 10-minute ETA slips while export workers are still draining, doubling frustration in #exec-updates.',
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Promised an unconfirmed 10-minute ETA on top of interrupting the responder.',
          },
        ],
      },
    ],
  },
  'liaison-eta-detour': {
    kind: 'decision',
    title: '10:42 UTC — The promised 10-minute ETA slipped',
    stage: 'triage',
    prompt:
      'Saves are still failing past the 10-minute mark you promised, and the VP of Product is asking why the timeline slipped. How do you rebuild trust?',
    cues: [
      {
        kind: 'message',
        speaker: 'VP of Product',
        channel: '#exec-updates',
        text: 'Maplewood says saves are still failing after the ten minutes we promised. What should I tell their superintendent now?',
      },
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'The revert PR is merging now, and connections still need time to drain. Switch to a reliable 15-minute update cadence — no second guess.',
      },
    ],
    hints: [
      {
        id: 'liaison-eta-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'Never patch a missed ETA with a second unconfirmed ETA.',
      },
      {
        id: 'liaison-eta-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'Own the missed estimate plainly, align through IC Morgan, and promise when the next update will arrive instead.',
      },
      {
        id: 'liaison-eta-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: own the missed estimate through IC Morgan and commit to verified 15-minute updates.',
        recommendedChoiceId: 'liaison-eta-recover',
      },
    ],
    choices: [
      {
        id: 'liaison-eta-recover',
        label: 'Own the missed estimate through IC Morgan and switch to verified 15-minute updates',
        detail: 'Give leadership honest status and focus on helping teachers protect unsaved work.',
        costMs: 2 * MIN,
        nextNodeId: 'mitigate',
        feedback:
          'The VP accepts the transparent reset and forwards the 15-minute check-in plan to Maplewood’s superintendent.',
        culture: [
          {
            kind: 'escalated-well',
            points: 5,
            note: 'Replaced a broken ETA with honest update cadence routed through the Incident Commander.',
          },
        ],
      },
    ],
  },
  mitigate: {
    kind: 'decision',
    title: '10:44 UTC — Revert is rolling out; protect customers right now',
    stage: 'mitigate',
    prompt:
      'Morgan confirmed the revert PR is syncing via Argh CD, and teachers are losing unsaved drafts whenever they close broken tabs. What customer update do you send?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Revert PR (40 back to 4 export workers) is syncing through Argh CD. Crucially: keeping the browser tab open preserves unsaved drafts; refreshing or closing discards them. Get clear guidance to schools right now.',
      },
      {
        kind: 'customer',
        account: 'Maplewood Unified & Oakridge',
        summary:
          '142 tickets open. Teachers keep refreshing broken tabs hoping saves start working.',
        detail: 'A clear one-sentence action stops draft loss immediately.',
      },
      {
        kind: 'status',
        component: 'notebooks',
        state: 'degraded',
        message: 'status.inkwell.example shows Degraded — Investigating, with no workaround yet.',
      },
    ],
    hints: [
      {
        id: 'liaison-mit-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'Customers cannot act on internal database-pool jargon, and staying silent lets teachers keep closing tabs and losing drafts.',
      },
      {
        id: 'liaison-mit-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'Both sending plain-English keep-tabs-open guidance directly and pairing with Taylor and Robin to align Support and status protect writers right away.',
      },
      {
        id: 'liaison-mit-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: send plain-English guidance telling schools stored work is safe, keep tabs open, and the next update arrives in 15 minutes.',
        recommendedChoiceId: 'liaison-guidance-tab-open',
      },
    ],
    choices: [
      {
        id: 'liaison-guidance-tab-open',
        label:
          'Send schools plain-English guidance: stored notebooks are safe, keep tabs open to protect drafts, next update in 15m',
        detail: 'Give teachers an actionable workaround with zero jargon, false ETAs, or blame.',
        costMs: 3 * MIN,
        nextNodeId: 'post-mitigation',
        feedback:
          'Teachers leave exam tabs open, Support ticket spikes flatten out, and the revert finishes draining export connections.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Protected customers during mitigation with plain, actionable guidance and honest cadence.',
          },
        ],
      },
      {
        id: 'liaison-pair-support-comms',
        label:
          'Pair with Taylor and Robin to align Support replies, the status workaround, and the VP brief',
        detail:
          'Make sure teachers, Support, and leadership hear one calm, identical keep-tabs-open message.',
        costMs: 4 * MIN,
        nextNodeId: 'post-mitigation',
        feedback:
          'Support macros, status.inkwell.example, and #exec-updates carry the exact same workaround while the database pool drains cleanly.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Aligned Support, Comms, and executive updates around one clear, blameless customer workaround.',
          },
        ],
      },
      {
        id: 'liaison-send-jargon',
        label:
          'Forward the engineering note: "40 PDF export workers saturated the shared DB pool; awaiting Argh CD revert"',
        detail: 'Share exact technical details so customers see active engineering progress.',
        costMs: 4 * MIN,
        nextNodeId: 'liaison-comms-detour',
        feedback:
          'Teachers write back asking what an export worker pool means and whether they should close their browser — while drafts are still being lost.',
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Shared internal technical jargon customers could not act on instead of telling them to keep tabs open.',
          },
        ],
      },
      {
        id: 'liaison-stay-silent',
        label: 'Stay silent until saves are 100% green so you only send schools one email',
        detail: 'Avoid sending an intermediate note while the revert is already rolling out.',
        costMs: 5 * MIN,
        nextNodeId: 'liaison-comms-detour',
        feedback:
          'Five silent minutes pass as 30 more teachers refresh broken tabs and lose student exam drafts.',
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Stayed silent during active customer harm instead of sharing the keep-tabs-open workaround.',
          },
        ],
      },
    ],
  },
  'liaison-comms-detour': {
    kind: 'decision',
    title: '10:49 UTC — Teachers still do not know to keep browser tabs open',
    stage: 'communicate',
    prompt:
      'Support tickets jumped to 170 because teachers either did not understand the jargon or heard nothing. Send clear guidance now.',
    cues: [
      {
        kind: 'message',
        speaker: 'taylor',
        channel: '#support',
        text: 'Teachers still do not know that leaving their browser tab open preserves unsaved edits! Please send plain-English guidance immediately.',
      },
      {
        kind: 'customer',
        account: 'Maplewood Unified',
        summary: '170 tickets open asking whether student drafts are safe.',
        detail: 'One plain-English action stops further lost edits right away.',
      },
    ],
    hints: [
      {
        id: 'liaison-cd-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'Drop the jargon and silence: tell customers what is affected, that stored work is safe, and to keep tabs open.',
      },
      {
        id: 'liaison-cd-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'Either direct plain-English school guidance or syncing with Taylor and Robin stops the draft losses immediately.',
      },
      {
        id: 'liaison-cd-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: send the plain-English keep-tabs-open guidance with a 15-minute update cadence.',
        recommendedChoiceId: 'liaison-detour-guidance',
      },
    ],
    choices: [
      {
        id: 'liaison-detour-guidance',
        label:
          'Send plain-English guidance now: stored work is safe, keep tabs open, update in 15m',
        detail: 'Replace jargon or silence with one clear customer action.',
        costMs: 2 * MIN,
        nextNodeId: 'post-mitigation',
        feedback:
          'Teachers stop closing tabs, Support anxiety drops, and saves return to normal as the revert completes.',
        marks: ['mitigated'],
      },
      {
        id: 'liaison-detour-pair',
        label:
          'Pair with Taylor and Robin to publish the aligned keep-tabs-open guidance everywhere',
        detail: 'Coordinate Support replies and status wording together.',
        costMs: 3 * MIN,
        nextNodeId: 'post-mitigation',
        feedback:
          'Every channel now carries the same clear workaround, and export connections finish draining.',
        marks: ['mitigated'],
      },
    ],
  },
  'post-mitigation': {
    kind: 'decision',
    title: '11:06 UTC — Live saves recovered; close the loop with schools',
    stage: 'explain',
    prompt:
      'Saves returned to 99.98% after 47 minutes. Maplewood’s principal asks what happened and whether exam week tomorrow is safe. How do you reply?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: '11:06 UTC — saves are back at 99.98% after 47 minutes. Confirmed cause: a config change raised PDF export workers from 4 to 40 on the database pool shared with live saves. Reverting restored normal saves; zero stored notebooks were lost. Postmortem INC-204 is open.',
      },
      {
        kind: 'customer',
        account: 'Maplewood Unified',
        summary:
          'Teachers confirm saves work again; principal asks for a short explanation for staff.',
        detail: 'Clear, blameless facts show Inkwell understands the system gap and how to fix it.',
      },
    ],
    hints: [
      {
        id: 'liaison-exp-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'Closing with "All fixed!" leaves schools wondering if tomorrow’s exams will break the same way, and blaming an engineer erodes trust.',
      },
      {
        id: 'liaison-exp-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'Explain the 47-minute save impact, the shared export capacity cause, zero stored data loss, and the upcoming postmortem safeguards without blame.',
      },
      {
        id: 'liaison-exp-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: send Maplewood a plain, blameless summary of the 47-minute outage, confirmed cause, and follow-up safeguards.',
        recommendedChoiceId: 'liaison-explain-blameless',
      },
    ],
    choices: [
      {
        id: 'liaison-explain-blameless',
        label:
          'Send a blameless summary: shared export capacity blocked saves for 47m, stored work intact, safeguards next',
        detail:
          'Explain the verified cause in plain words, confirm zero stored data loss, and note the INC-204 postmortem follow-ups.',
        costMs: 3 * MIN,
        nextNodeId: 'outcome-resolved',
        feedback:
          'Maplewood’s principal thanks Inkwell for the honest update and shares the note with teachers ahead of tomorrow’s exams.',
        marks: ['explained'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Closed the customer loop with a plain, blameless causal summary and concrete follow-up safeguards.',
          },
        ],
      },
      {
        id: 'liaison-explain-blameful',
        label:
          'Tell Maplewood an engineer carelessly raised the export limit to 40 without testing it',
        detail: 'Share the 4-to-40 cause while blaming individual carelessness.',
        costMs: 3 * MIN,
        nextNodeId: 'outcome-resolved',
        feedback:
          'The school learns what happened, though blaming an engineer publicly raises doubts about Inkwell’s engineering discipline.',
        marks: ['explained'],
        culture: [
          {
            kind: 'blameful-comms',
            points: -15,
            note: 'Blamed an individual engineer to a customer instead of focusing on system safeguards.',
          },
        ],
      },
      {
        id: 'liaison-close-silent',
        label: 'Close the customer thread with "All fixed!" and skip explaining what happened',
        detail: 'Saves work again, so wrap up quickly without a recap.',
        costMs: 1 * MIN,
        nextNodeId: 'outcome-mitigated-only',
        feedback:
          'The thread closes, and Maplewood’s principal emails back asking whether tomorrow’s exam exports will trigger the exact same outage.',
      },
    ],
  },
  'outcome-resolved': {
    kind: 'outcome',
    title: 'Incident resolved — customer liaison loop complete',
    stage: 'outcome',
    cues: [
      {
        kind: 'customer',
        account: 'Maplewood Unified & Oakridge',
        summary: 'Live saves at 99.98%; schools received the clear INC-204 summary.',
        detail: 'Stored notebooks intact; writers who kept tabs open saved their drafts.',
      },
    ],
    outcome: {
      kind: 'resolved',
      headline: 'Customer impact guided severity, roles stayed clear, and schools stayed informed',
      summary:
        'You anchored SEV-2 on customer impact instead of graph colors, routed executive pressure through the Incident Commander, protected unsaved drafts with plain guidance, and closed with a blameless explanation.',
      causalChain:
        'A 10:14 UTC config change raised PDF export workers from 4 to 40 on the database pool shared with live saves → Maplewood’s 1,200-notebook export filled every connection → ~6,400 writers could not save for 47 minutes while stored data stayed safe → reverting to 4 workers restored 99.98% save success.',
    },
  },
  'outcome-mitigated-only': {
    kind: 'outcome',
    title: 'Mitigated, but customers still lack an explanation',
    stage: 'outcome',
    cues: [
      {
        kind: 'customer',
        account: 'Maplewood Unified',
        summary:
          'Principal replied asking why saves broke and if tomorrow’s exam exports are safe.',
        detail: 'Closing with "All fixed!" left the customer loop open.',
      },
    ],
    outcome: {
      kind: 'mitigated-only',
      headline: 'Mitigation without explanation is not done',
      summary:
        'Saves recovered, but skipping the plain-English explanation left schools unsure whether tomorrow’s exams are at risk. Replay to close with a clear, blameless summary.',
      causalChain:
        'A 10:14 UTC config change raised PDF export workers from 4 to 40 on the shared database pool → live saves failed for 47 minutes until reverted.',
    },
  },
}

const COMMS_NODES: Readonly<Record<string, RoleNodeContent>> = {
  start: {
    kind: 'decision',
    title: '10:26 UTC — Status page is green while 6,400 writers cannot save',
    stage: 'detect',
    prompt:
      'Support tickets are surging and status.inkwell.example still reads "All systems operational." Morgan opened #inc-204-notebook-saves while Kai is debugging the database pool. What do you do first?',
    cues: [
      {
        kind: 'status',
        component: 'notebooks',
        state: 'operational',
        message: 'status.inkwell.example currently says: All systems operational.',
      },
      {
        kind: 'customer',
        account: 'Maplewood Unified & Oakridge',
        summary:
          '68 tickets in eight minutes: ~6,400 writers see "Could not save — try again" during exam prep.',
        detail:
          'Stored notebooks are intact and open browser tabs preserve local drafts until closed.',
      },
      {
        kind: 'metric',
        title: 'Notebooks status vs. infrastructure summary (#platform)',
        baseline: '0 crashed copies · 35% CPU · 28% DB pool · 0.02% save errors',
        current: '0 crashed copies · 38% CPU · 100% DB pool · 42% save errors',
        trend: 'Crash graphs are green, yet 42% of live save attempts are timing out.',
        summary: 'Infrastructure crash alerts stayed silent while customer saves failed heavily.',
        jitter: { base: 42.0, spread: 2.0, unit: '% save errors', decimals: 1 },
      },
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Incident room open for INC-204. Kai is deep in the database pool — route all questions through me so we do not break their focus. Confirm SEV-2 scope with me before posting.',
      },
    ],
    hints: [
      {
        id: 'comms-start-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'A green status page during a 6,400-user save failure erodes trust, and DMing the busy responder slows down mitigation.',
      },
      {
        id: 'comms-start-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'Base severity on customer impact (SEV-2), not calm crash graphs, and get verified scope through Incident Commander Morgan Diaz.',
      },
      {
        id: 'comms-start-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: confirm SEV-2 customer scope through IC Morgan and prepare the public status update without interrupting Kai.',
        recommendedChoiceId: 'comms-align-sev2-via-ic',
      },
    ],
    choices: [
      {
        id: 'comms-align-sev2-via-ic',
        label:
          'Confirm SEV-2 customer scope through IC Morgan (6,400 writers cannot save, stored data safe) and prep the status post',
        detail:
          'Set public severity from customer impact and gather verified facts from the commander.',
        costMs: 2 * MIN,
        nextNodeId: 'coordinate',
        feedback:
          'Morgan confirms SEV-2 scope, data safety, and the keep-tabs-open detail while Kai stays uninterrupted on the fix.',
        marks: ['detected'],
        culture: [
          {
            kind: 'escalated-well',
            points: 10,
            note: 'Confirmed SEV-2 from customer impact through the Incident Commander without interrupting the responder.',
          },
        ],
      },
      {
        id: 'comms-wait-for-crashes-sev3',
        label:
          'Keep status.inkwell.example green at SEV-3 because zero servers crashed and CPU is 38%',
        detail:
          'Wait until an infrastructure alarm turns red before updating the public status page.',
        costMs: 5 * MIN,
        nextNodeId: 'comms-sev-detour',
        feedback:
          'Five minutes pass with a green status page while tickets double and teachers tell Support the status page is wrong.',
        marks: ['detected'],
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Trusted green server-crash graphs over customer impact and left the status page silent.',
          },
        ],
      },
      {
        id: 'comms-dm-kai-directly',
        label: 'Message responder Kai Nakamura directly for technical causes and a recovery ETA',
        detail: 'Go straight to the engineer debugging the database instead of waiting on Morgan.',
        costMs: 6 * MIN,
        nextNodeId: 'comms-interrupt-detour',
        feedback:
          'Kai pauses tracing the database pool for four minutes to reply that they cannot give an ETA yet, slowing down the rollback.',
        marks: ['detected'],
        culture: [
          {
            kind: 'interrupted-responder',
            points: -15,
            note: 'Messaged the busy responder directly instead of routing questions through the Incident Commander.',
          },
        ],
      },
    ],
  },
  'comms-sev-detour': {
    kind: 'decision',
    title: '10:31 UTC — Customers say the green status page is out of sync',
    stage: 'triage',
    prompt:
      'Tickets passed 90 and teachers are posting screenshots of save errors next to Inkwell’s green status banner. How do you recover?',
    cues: [
      {
        kind: 'message',
        speaker: 'taylor',
        channel: '#inc-204-notebook-saves',
        text: 'Teachers keep saying status.inkwell.example is green while their exam notebooks fail to save. We need SEV-2 reflected publicly.',
      },
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Customer impact sets severity — 6,400 writers unable to save is SEV-2 even with zero crashed servers. Sync with me and prep the update.',
      },
    ],
    hints: [
      {
        id: 'comms-sev-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'Customers measure reliability by whether saves work, not whether servers crashed.',
      },
      {
        id: 'comms-sev-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'Align with IC Morgan on SEV-2 scope right away so the public update matches reality.',
      },
      {
        id: 'comms-sev-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: confirm SEV-2 scope with IC Morgan and move to executive and public updates.',
        recommendedChoiceId: 'comms-sev-recover',
      },
    ],
    choices: [
      {
        id: 'comms-sev-recover',
        label: 'Align with IC Morgan on SEV-2 customer scope and prepare the public status update',
        detail:
          'Acknowledge real customer impact immediately rather than waiting for crash alerts.',
        costMs: 2 * MIN,
        nextNodeId: 'coordinate',
        feedback:
          'Morgan shares verified SEV-2 scope and the keep-tabs-open detail so you can brief leadership and update status.inkwell.example.',
        culture: [
          {
            kind: 'escalated-well',
            points: 5,
            note: 'Aligned public severity with actual customer impact through the Incident Commander.',
          },
        ],
      },
    ],
  },
  'comms-interrupt-detour': {
    kind: 'decision',
    title: '10:32 UTC — Interrupting the responder slowed the fix',
    stage: 'triage',
    prompt:
      'DMing Kai delayed the investigation by four minutes and still yielded no exact ETA, while the VP of Product is asking for an update. What next?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Please route all Comms questions through me — every direct message pulls Kai away from the revert.',
      },
      {
        kind: 'message',
        speaker: 'VP of Product',
        channel: '#exec-updates',
        text: 'I am briefing the CEO shortly. Can you post a 10-minute ETA so everyone knows when saves return?',
      },
    ],
    hints: [
      {
        id: 'comms-int-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'Do not compound interrupting the responder by inventing a 10-minute ETA.',
      },
      {
        id: 'comms-int-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'Switch back to coordinating through IC Morgan for verified SEV-2 scope.',
      },
      {
        id: 'comms-int-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: route all requests through IC Morgan and confirm SEV-2 scope before briefing leadership.',
        recommendedChoiceId: 'comms-interrupt-recover',
      },
    ],
    choices: [
      {
        id: 'comms-interrupt-recover',
        label: 'Route all future questions through IC Morgan and confirm SEV-2 customer scope',
        detail: 'Keep Kai focused on mitigation while getting verified facts from the commander.',
        costMs: 2 * MIN,
        nextNodeId: 'coordinate',
        feedback:
          'Morgan brings you the confirmed scope and rollback status so you can answer leadership cleanly.',
        culture: [
          {
            kind: 'asked-for-help',
            points: 5,
            note: 'Stopped interrupting the responder and resumed routing facts through the Incident Commander.',
          },
        ],
      },
      {
        id: 'comms-interrupt-post-eta',
        label: 'Post a 10-minute recovery ETA in #exec-updates so leadership has a number now',
        detail: 'Give the VP an immediate countdown before the revert has synced.',
        costMs: 4 * MIN,
        nextNodeId: 'comms-eta-detour',
        feedback:
          'Ten minutes pass with saves still failing, forcing a public correction to #exec-updates.',
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Promised an unconfirmed 10-minute ETA after already delaying the responder.',
          },
        ],
      },
    ],
  },
  coordinate: {
    kind: 'decision',
    title: '10:34 UTC — Executive asks for an exact ETA ahead of CEO briefing',
    stage: 'communicate',
    prompt:
      'The VP of Product is briefing the CEO in five minutes and wants a 10-minute recovery promise — or Kai pulled into #exec-updates. How do you respond?',
    cues: [
      {
        kind: 'message',
        speaker: 'VP of Product',
        channel: '#exec-updates',
        text: 'I’m briefing the CEO in five minutes. Put a 10-minute recovery time in our internal brief and status post — or tag Kai in here to give me a firm time.',
      },
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Kai identified the 10:14 UTC export-limit deploy and is preparing the revert PR. No exact minute ETA until connections drain. Stored notebooks are safe and keeping browser tabs open preserves local drafts.',
      },
    ],
    hints: [
      {
        id: 'comms-coord-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'Promise when you will send the next verified update (cadence), never a recovery time nobody can keep.',
      },
      {
        id: 'comms-coord-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'Tagging Kai in #exec-updates slows down the actual fix; giving the VP verified SEV-2 scope and a 15-minute cadence helps leadership immediately.',
      },
      {
        id: 'comms-coord-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: brief the VP with verified SEV-2 scope, no fake ETA, and a firm 15-minute update cadence.',
        recommendedChoiceId: 'comms-exec-cadence',
      },
    ],
    choices: [
      {
        id: 'comms-exec-cadence',
        label:
          'Brief the VP with verified SEV-2 scope, no fake ETA, and a firm next update in 15 minutes',
        detail:
          'Give leadership accurate facts they can repeat to the CEO while shielding Kai to finish the revert.',
        costMs: 2 * MIN,
        nextNodeId: 'mitigate',
        feedback:
          'The VP appreciates the crisp briefing, brings honest facts to the CEO, and Kai merges the revert PR without interruption.',
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Replaced a recovery ETA nobody could keep with verified scope and a reliable 15-minute update cadence.',
          },
        ],
      },
      {
        id: 'comms-promise-eta',
        label:
          'Promise the VP and status subscribers that notebook saves will recover in 10 minutes',
        detail: 'Give leadership a concrete countdown to share with the CEO right away.',
        costMs: 5 * MIN,
        nextNodeId: 'comms-eta-detour',
        feedback:
          'Ten minutes pass while queued PDF exports are still draining — forcing you to walk back the promised time in front of leadership.',
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Promised a 10-minute recovery time nobody could keep, eroding trust when it slipped.',
          },
        ],
      },
      {
        id: 'comms-pull-kai-exec',
        label: 'Tag responder Kai Nakamura in #exec-updates to give the VP a direct technical ETA',
        detail: 'Let the engineer working the revert answer leadership directly.',
        costMs: 6 * MIN,
        nextNodeId: 'comms-exec-interrupt-detour',
        feedback:
          'Pulling Kai into #exec-updates stalls the revert PR for four minutes while Morgan steps in to redirect leadership back through Comms.',
        culture: [
          {
            kind: 'interrupted-responder',
            points: -15,
            note: 'Pulled the active responder into an executive thread instead of shielding them through the IC.',
          },
        ],
      },
    ],
  },
  'comms-eta-detour': {
    kind: 'decision',
    title: '10:42 UTC — The promised 10-minute ETA passed with saves still failing',
    stage: 'communicate',
    prompt:
      'The VP of Product messages back asking why saves are still broken past the 10-minute mark. How do you reset expectations?',
    cues: [
      {
        kind: 'message',
        speaker: 'VP of Product',
        channel: '#exec-updates',
        text: 'Ten minutes passed and saves are still failing. The CEO is asking why our estimate missed.',
      },
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Revert PR is syncing now; export connections still need to drain. Commit to a 15-minute update cadence instead of another guess.',
      },
    ],
    hints: [
      {
        id: 'comms-eta-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'Acknowledge the missed ETA transparently and never replace it with a second guess.',
      },
      {
        id: 'comms-eta-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'Commit to a firm 15-minute update cadence backed by IC Morgan’s verified facts.',
      },
      {
        id: 'comms-eta-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: correct the executive brief transparently and switch to verified 15-minute updates.',
        recommendedChoiceId: 'comms-eta-recover',
      },
    ],
    choices: [
      {
        id: 'comms-eta-recover',
        label:
          'Correct the executive brief transparently and switch to a verified 15-minute cadence',
        detail:
          'Own the missed estimate plainly and move straight to publishing the public status update.',
        costMs: 2 * MIN,
        nextNodeId: 'mitigate',
        feedback:
          'Leadership accepts the candid reset, and Morgan signals you to publish the public status update now.',
        culture: [
          {
            kind: 'blameless-comms',
            points: 5,
            note: 'Owned a slipped ETA transparently and switched to reliable update cadence.',
          },
        ],
      },
    ],
  },
  'comms-exec-interrupt-detour': {
    kind: 'decision',
    title: '10:40 UTC — Pulling Kai into #exec-updates delayed the revert',
    stage: 'communicate',
    prompt:
      'Morgan moved Kai back to the revert PR and asked Comms to handle executive updates. How do you steady the room?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Keeping Kai off #exec-updates so the revert ships. Please relay my verified status to the VP on a 15-minute cadence.',
      },
    ],
    hints: [
      {
        id: 'comms-ei-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'One of Comms Lead’s core jobs is shielding responders from executive pings.',
      },
      {
        id: 'comms-ei-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'Take over #exec-updates with Morgan’s verified facts and a 15-minute check-in cadence.',
      },
      {
        id: 'comms-ei-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: shield Kai, take over #exec-updates with Morgan’s facts, and move to the public status page.',
        recommendedChoiceId: 'comms-exec-interrupt-recover',
      },
    ],
    choices: [
      {
        id: 'comms-exec-interrupt-recover',
        label: 'Take over #exec-updates with IC Morgan’s verified facts and a 15-minute cadence',
        detail: 'Let Kai finish the revert uninterrupted while leadership stays briefed.',
        costMs: 2 * MIN,
        nextNodeId: 'mitigate',
        feedback:
          'Kai finishes merging the revert PR and Morgan clears you to publish the customer status update.',
        culture: [
          {
            kind: 'asked-for-help',
            points: 5,
            note: 'Stepped back into role boundaries, shielding the responder while keeping leadership informed.',
          },
        ],
      },
    ],
  },
  mitigate: {
    kind: 'decision',
    title: '10:44 UTC — Choose the public update for status.inkwell.example',
    stage: 'mitigate',
    prompt:
      'The revert PR is syncing via Argh CD, and 150 teachers are asking if student work is lost and whether to refresh their browser. Which status update do you publish?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Revert PR (40 back to 4 export workers) is syncing now. Public update needed immediately: saves are failing, stored notebooks are safe, keep browser tabs open to protect drafts, next update in 15 minutes.',
      },
      {
        kind: 'status',
        component: 'notebooks',
        state: 'degraded',
        message: 'Ready to publish customer-facing update on status.inkwell.example.',
      },
      {
        kind: 'customer',
        account: 'Maplewood Unified & Oakridge',
        summary: '150 tickets open; teachers keep closing tabs and losing unsaved exam drafts.',
        detail:
          'Customers need clear impact, data safety, an action they can take, and when to check back.',
      },
    ],
    hints: [
      {
        id: 'comms-mit-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'Watch out for the classic bad updates: unusable database jargon, silence while waiting for green, or blaming an engineer publicly.',
      },
      {
        id: 'comms-mit-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'A helpful update states what is broken in plain words, confirms stored data is safe, tells writers to keep tabs open, and gives a 15-minute cadence.',
      },
      {
        id: 'comms-mit-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: publish the clear Degraded update with the keep-tabs-open workaround and 15-minute update cadence.',
        recommendedChoiceId: 'comms-status-helpful',
      },
    ],
    choices: [
      {
        id: 'comms-status-helpful',
        label:
          'Publish clear Degraded update: saves failing, stored notebooks safe, keep tabs open, next update in 15m',
        detail:
          'Plain impact, data-safety reassurance, actionable workaround, honest cadence, zero blame.',
        costMs: 3 * MIN,
        nextNodeId: 'post-mitigation',
        feedback:
          'status.inkwell.example updates clearly. Teachers leave tabs open, duplicate tickets drop sharply, and the database pool drains cleanly.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Published a clear, blameless status update giving customers actionable guidance and an honest cadence.',
          },
        ],
      },
      {
        id: 'comms-status-and-support-sync',
        label:
          'Publish the clear Degraded update and sync the keep-tabs-open macro with Taylor’s Support team',
        detail:
          'Ensure status.inkwell.example and Support ticket replies share one calm, plain-English message.',
        costMs: 4 * MIN,
        nextNodeId: 'post-mitigation',
        feedback:
          'Both status.inkwell.example and Support share identical, calm guidance while Argh CD finishes draining export workers.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Kept the public status page and Support aligned around helpful, blameless customer guidance.',
          },
        ],
      },
      {
        id: 'comms-status-jargon',
        label:
          'Post technical details: "Shared DB pool saturated by 40 PDF export workers; awaiting Argh CD rollback PR"',
        detail:
          'Publish raw internal infrastructure terms so customers see deep engineering detail.',
        costMs: 3 * MIN,
        nextNodeId: 'comms-status-detour',
        feedback:
          'Customers have no idea what an export worker pool or Argh CD means — and nobody knows to keep their browser tab open.',
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Published internal technical jargon customers could not use while omitting the keep-tabs-open workaround.',
          },
        ],
      },
      {
        id: 'comms-status-silence',
        label: 'Hold the status page in silence until Argh CD finishes and everything turns green',
        detail: 'Avoid posting a degraded banner when mitigation is already rolling out.',
        costMs: 5 * MIN,
        nextNodeId: 'comms-status-detour',
        feedback:
          'Five silent minutes pass while 30 more teachers refresh broken tabs and lose student edits because status.inkwell.example stayed quiet.',
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Chose silence during an active SEV-2, leaving customers in the dark and losing unsaved drafts.',
          },
        ],
      },
      {
        id: 'comms-status-blame',
        label:
          'Post blame: "An engineer pushed an untested export-worker limit that broke notebook saves"',
        detail: 'Point publicly to internal human error to signal transparency.',
        costMs: 3 * MIN,
        nextNodeId: 'comms-status-detour',
        feedback:
          'Alex goes quiet in the channel, Morgan flags the blameful post, and teachers still do not know whether stored work is safe or to keep tabs open.',
        culture: [
          {
            kind: 'blameful-comms',
            points: -15,
            note: 'Blamed an engineer publicly on the status page instead of giving customers calm, useful guidance.',
          },
        ],
      },
    ],
  },
  'comms-status-detour': {
    kind: 'decision',
    title: '10:49 UTC — Status page update did not help customers',
    stage: 'communicate',
    prompt:
      'Morgan and Taylor report that teachers are still closing tabs and asking whether saved notebooks are gone. Replace the update right now.',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: 'Let’s revise status.inkwell.example right now — plain English, no jargon, no blame, confirm stored data is safe, and tell writers to keep tabs open.',
      },
      {
        kind: 'customer',
        account: 'Maplewood Unified & Oakridge',
        summary: '170 tickets open asking whether student work is lost.',
        detail: 'A clear, blameless status post stops confusion immediately.',
      },
    ],
    hints: [
      {
        id: 'comms-sd-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'A helpful status update answers four things: what is broken, whether data is safe, what to do right now, and when the next update arrives.',
      },
      {
        id: 'comms-sd-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'Either publishing the revised clear update or syncing it with Taylor resolves customer confusion right away.',
      },
      {
        id: 'comms-sd-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: publish the revised plain-English update with the keep-tabs-open guidance and 15-minute cadence.',
        recommendedChoiceId: 'comms-detour-publish-clear',
      },
    ],
    choices: [
      {
        id: 'comms-detour-publish-clear',
        label:
          'Publish the revised plain-English update: stored work safe, keep tabs open, next update in 15m',
        detail: 'Replace jargon, silence, or blame with actionable customer guidance.',
        costMs: 2 * MIN,
        nextNodeId: 'post-mitigation',
        feedback:
          'The revised status post calms teachers immediately, and export connections finish draining back to baseline.',
        marks: ['mitigated'],
      },
      {
        id: 'comms-detour-publish-and-sync',
        label: 'Publish the revised update and align Support replies with Taylor',
        detail: 'Bring status.inkwell.example and Support onto the exact same calm message.',
        costMs: 3 * MIN,
        nextNodeId: 'post-mitigation',
        feedback:
          'Customers hear one consistent, helpful message across every channel as saves return to normal.',
        marks: ['mitigated'],
      },
    ],
  },
  'post-mitigation': {
    kind: 'decision',
    title: '11:06 UTC — Saves are green; publish the Resolved status update',
    stage: 'explain',
    prompt:
      'Saves returned to 99.98% after 47 minutes and schools confirm classrooms are working again. How do you close status.inkwell.example?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: '#inc-204-notebook-saves',
        text: '11:06 UTC — verified recovery: live saves back at 99.98% after 47 minutes. Cause: an export concurrency change (4 to 40 workers) saturated the database pool shared with live saves during a batch PDF export. Reverting restored normal saves; zero stored notebooks lost.',
      },
      {
        kind: 'status',
        component: 'notebooks',
        state: 'degraded',
        message: 'status.inkwell.example currently shows: Degraded — mitigation rolling out.',
      },
      {
        kind: 'message',
        speaker: 'taylor',
        channel: '#support',
        text: 'Maplewood and Oakridge confirm saves work again. Principals want to know what happened and whether next week’s exams are safe.',
      },
    ],
    hints: [
      {
        id: 'comms-exp-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'A bare "Resolved" banner leaves schools guessing, while blaming an engineer undermines trust inside and outside Inkwell.',
      },
      {
        id: 'comms-exp-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'Translate Morgan’s verified chain into plain, blameless words: 47-minute impact, shared export pool cause, zero stored data loss, and upcoming safeguards.',
      },
      {
        id: 'comms-exp-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: publish the blameless Resolved update naming the 47-minute impact, shared export pool cause, and upcoming safeguards.',
        recommendedChoiceId: 'comms-explain-blameless',
      },
    ],
    choices: [
      {
        id: 'comms-explain-blameless',
        label:
          'Publish a blameless Resolved update naming the 47m impact, shared export pool cause, and upcoming safeguards',
        detail:
          'Confirm zero stored data loss, explain the cause in plain English, and note the INC-204 postmortem safeguards.',
        costMs: 3 * MIN,
        nextNodeId: 'outcome-resolved',
        feedback:
          'status.inkwell.example turns Operational with a clear, blameless closing summary that principals and the VP forward directly.',
        marks: ['explained'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Closed the public status page with a plain, blameless causal summary and upcoming safeguards.',
          },
        ],
      },
      {
        id: 'comms-explain-blameful',
        label:
          'Publish a Resolved update saying an engineer misconfigured export workers and will be reminded to test',
        detail: 'State the cause while pointing to individual error.',
        costMs: 3 * MIN,
        nextNodeId: 'outcome-resolved',
        feedback:
          'Customers read the cause, but blaming an individual instead of promising system safeguards erodes confidence.',
        marks: ['explained'],
        culture: [
          {
            kind: 'blameful-comms',
            points: -15,
            note: 'Blamed individual error in the Resolved notice instead of naming concrete system safeguards.',
          },
        ],
      },
      {
        id: 'comms-close-silent',
        label: 'Flip status.inkwell.example to green with "Resolved" and no explanation',
        detail: 'Keep the final banner short now that saves work again.',
        costMs: 1 * MIN,
        nextNodeId: 'outcome-mitigated-only',
        feedback:
          'The status badge turns green, but Support keeps fielding tickets asking why saves broke and whether exam week is safe.',
      },
    ],
  },
  'outcome-resolved': {
    kind: 'outcome',
    title: 'Incident resolved — communications lead loop complete',
    stage: 'outcome',
    cues: [
      {
        kind: 'status',
        component: 'notebooks',
        state: 'operational',
        message:
          'Notebooks live saves are operational (99.98% success). Resolved summary published for INC-204.',
      },
    ],
    outcome: {
      kind: 'resolved',
      headline: 'Status updates stayed honest, blameless, and useful from start to finish',
      summary:
        'You aligned severity on customer impact, shielded the responder through the Incident Commander, gave executives cadence instead of false ETAs, and published clear updates customers could act on.',
      causalChain:
        'A 10:14 UTC config change raised PDF export workers from 4 to 40 on the database pool shared with live saves → Maplewood’s 1,200-notebook export filled every connection → ~6,400 writers could not save for 47 minutes while stored data stayed safe → reverting to 4 workers restored 99.98% save success.',
    },
  },
  'outcome-mitigated-only': {
    kind: 'outcome',
    title: 'Mitigated, but status page closed without an explanation',
    stage: 'outcome',
    cues: [
      {
        kind: 'message',
        speaker: 'taylor',
        channel: '#support',
        text: 'Schools are still writing in because "Resolved" did not explain what happened or whether tomorrow’s exams are safe.',
      },
    ],
    outcome: {
      kind: 'mitigated-only',
      headline: 'Mitigation without explanation is not done',
      summary:
        'Live saves are healthy again, but closing the status page with no explanation leaves customers anxious and Support repeating answers. Replay to close with a clear summary.',
      causalChain:
        'A 10:14 UTC config change raised PDF export workers from 4 to 40 on the shared database pool → live saves failed for 47 minutes until reverted.',
    },
  },
}

const NODE_EVENTS: readonly { readonly id: string; readonly eventId: string }[] = [
  { id: 'start', eventId: 'ev-onset' },
  { id: 'liaison-sev-detour', eventId: 'ev-onset' },
  { id: 'comms-sev-detour', eventId: 'ev-onset' },
  { id: 'comms-interrupt-detour', eventId: 'ev-onset' },
  { id: 'coordinate', eventId: 'ev-coordination' },
  { id: 'liaison-interrupt-detour', eventId: 'ev-coordination' },
  { id: 'liaison-eta-detour', eventId: 'ev-coordination' },
  { id: 'comms-eta-detour', eventId: 'ev-coordination' },
  { id: 'comms-exec-interrupt-detour', eventId: 'ev-coordination' },
  { id: 'mitigate', eventId: 'ev-mitigation' },
  { id: 'liaison-comms-detour', eventId: 'ev-mitigation' },
  { id: 'comms-status-detour', eventId: 'ev-mitigation' },
  { id: 'post-mitigation', eventId: 'ev-recovery' },
  { id: 'outcome-resolved', eventId: 'ev-recovery' },
  { id: 'outcome-mitigated-only', eventId: 'ev-recovery' },
]

function buildNodes(): readonly WheelNode[] {
  return NODE_EVENTS.map(({ id, eventId }) => ({
    id,
    eventId,
    byRole: {
      ...(LIAISON_NODES[id] ? { liaison: LIAISON_NODES[id] } : {}),
      ...(COMMS_NODES[id] ? { comms: COMMS_NODES[id] } : {}),
    },
  }))
}

export const NOTEBOOKS_EXPORT_OUTAGE: WheelScenario = {
  id: NOTEBOOKS_EXPORT_INCIDENT.id,
  title: NOTEBOOKS_EXPORT_INCIDENT.title,
  service: NOTEBOOKS_EXPORT_INCIDENT.service,
  severity: NOTEBOOKS_EXPORT_INCIDENT.severity,
  summary: NOTEBOOKS_EXPORT_INCIDENT.summary,
  setting: NOTEBOOKS_EXPORT_INCIDENT.setting,
  defaultSeed: NOTEBOOKS_EXPORT_INCIDENT.defaultSeed,
  roles: ['liaison', 'comms'],
  startNodeId: 'start',
  events: NOTEBOOKS_EXPORT_EVENTS,
  nodes: buildNodes(),
}
