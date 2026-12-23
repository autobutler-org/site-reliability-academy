import type { RoleNodeContent, WheelNode, WheelScenario } from '../types'
import { NOTEBOOKS_EXPORT_EVENTS, NOTEBOOKS_EXPORT_INCIDENT } from './notebooksExportEvents'

const MIN = 60_000

const [ONSET, COORDINATION, MITIGATION, RECOVERY] = NOTEBOOKS_EXPORT_EVENTS

const CAUSAL_CHAIN =
  'A 10:14 UTC configuration change raised PDF export workers from 4 to 40 on the database pool shared with live saves → Maplewood’s 1,200-notebook export filled every connection → about 6,400 writers could not save for 47 minutes while stored notebooks stayed safe → reverting to 4 workers and draining the queued exports brought saves back to 99.98%.'

const COMMANDER_NODES: Readonly<Record<string, RoleNodeContent>> = {
  start: {
    kind: 'decision',
    title: `${ONSET.timeLabel} — You take command, and nobody has called a severity`,
    stage: 'detect',
    prompt:
      'Taylor flagged the save errors in #platform and you answered: you are incident commander. The first thing the room needs from you is a severity. What do you declare?',
    cues: [
      {
        kind: 'customer',
        account: 'Support queue (Taylor Brooks)',
        summary: ONSET.customerImpact,
        detail: '68 tickets in eight minutes, most of them from schools in exam prep.',
      },
      {
        kind: 'metric',
        title: 'Notebooks web and database summary',
        baseline: '0 crashed copies · 35% CPU · 28% DB pool · 0.02% save errors',
        current: ONSET.systemState,
        trend:
          'Crash and CPU panels have been flat all morning. The database pool went to 100% at 10:19 UTC and has not moved.',
        summary:
          'Two graphs say nothing is wrong and one says everything is. None of them counts writers.',
        jitter: { base: 42.0, spread: 2.0, unit: '% save errors', decimals: 1 },
      },
      {
        kind: 'message',
        speaker: 'kai',
        channel: '#platform',
        text: 'No pods crashed and CPU is at 38%, so by the dashboard this is a SEV-3. Unless the pool bar being solid red makes it a SEV-1? Your call, commander.',
      },
    ],
    hints: [
      {
        id: 'commander-start-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'A severity is a statement about customers. Read the support queue before either graph.',
      },
      {
        id: 'commander-start-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'Thousands of writers blocked on the main thing the product does is more than a SEV-3. Stored notebooks intact and reading still working is less than a SEV-1.',
      },
      {
        id: 'commander-start-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: declare SEV-2 and say the customer impact it rests on.',
        recommendedChoiceId: 'commander-declare-sev2',
      },
    ],
    choices: [
      {
        id: 'commander-declare-sev2',
        label:
          'Declare SEV-2 from customer impact: about 6,400 writers cannot save, stored notebooks are safe',
        detail:
          'Say the severity and the impact it rests on in one line, and open #inc-204-notebook-saves.',
        costMs: 2 * MIN,
        nextNodeId: 'assign',
        feedback:
          'The channel opens with one line everyone can repeat: SEV-2, saves failing for about 6,400 writers, stored work safe. Nobody argues about graphs again.',
        marks: ['detected'],
        culture: [
          {
            kind: 'escalated-well',
            points: 10,
            note: 'Declared severity from what customers could not do, not from which graph was red.',
          },
        ],
      },
      {
        id: 'commander-declare-sev3-graphs',
        label: 'Declare SEV-3: no pods crashed and CPU is normal',
        detail: 'Keep it low priority and let Kai look at it between other work.',
        costMs: 5 * MIN,
        nextNodeId: 'assign',
        feedback:
          'Five minutes pass at SEV-3 with nobody else paged. Taylor comes back with 90 tickets and teachers losing drafts, and you raise it to SEV-2.',
        marks: ['detected'],
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Under-called the severity from calm infrastructure graphs while thousands of writers could not save.',
          },
        ],
      },
      {
        id: 'commander-declare-sev1-graphs',
        label: 'Declare SEV-1: the database pool is pinned at 100%',
        detail: 'A solid red database graph is as bad as it gets. Page everyone.',
        costMs: 4 * MIN,
        nextNodeId: 'assign',
        feedback:
          'The all-hands page pulls in three teams with nothing to do and an executive who now believes notebooks were lost. You spend four minutes walking it back to SEV-2.',
        marks: ['detected'],
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Over-called the severity from one alarming graph without checking that stored notebooks and reading were fine.',
          },
        ],
      },
    ],
  },
  assign: {
    kind: 'decision',
    title: '10:28 UTC — SEV-2 is declared and six people are typing at once',
    stage: 'triage',
    prompt:
      'Everyone in the channel wants to help and nobody knows what their job is. How do you set the room up?',
    cues: [
      {
        kind: 'message',
        speaker: 'kai',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'I can take the database pool. Who is answering the VP? I cannot do both.',
      },
      {
        kind: 'message',
        speaker: 'taylor',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'Support is seeing a pattern: teachers refresh the page and lose their draft. Who do I give that to?',
      },
      {
        kind: 'message',
        speaker: 'devon',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'I am not an engineer, but I am here and I type fast. Tell me what would help.',
      },
      {
        kind: 'status',
        component: 'notebooks',
        state: 'operational',
        message: 'All systems operational. (Nobody has touched the status page yet.)',
      },
    ],
    hints: [
      {
        id: 'commander-assign-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'Count the jobs: fixing it, telling customers and executives, hearing from customers, and writing down what happens. That is more than one person.',
      },
      {
        id: 'commander-assign-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'A role given to a named person is owned. A role left to "whoever" is owned by nobody, or by you.',
      },
      {
        id: 'commander-assign-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: say that you are incident commander and give each job to one named person, including a scribe for the timeline.',
        recommendedChoiceId: 'commander-assign-roles',
      },
    ],
    choices: [
      {
        id: 'commander-assign-roles',
        label:
          'Say "I am incident commander" and name one owner per job: Kai operations, Robin communications, Taylor customer liaison, Devon scribe',
        detail:
          'Everything for Kai goes through you. Devon writes each decision and its time in the channel as it happens.',
        costMs: 2 * MIN,
        nextNodeId: 'coordinate',
        feedback:
          'The typing stops. Kai goes to the database, Robin opens the status page, Taylor brings the refresh pattern to you, and Devon posts the first timeline entry: "10:28 SEV-2 declared, roles assigned."',
        culture: [
          {
            kind: 'delegated-well',
            points: 10,
            note: 'Gave every job one named owner, including the timeline, instead of holding them all.',
          },
        ],
      },
      {
        id: 'commander-do-it-all',
        label:
          'Keep it small: you coordinate, write the status page and take the notes while Kai debugs',
        detail: 'Fewer people means fewer handoffs. You know the product well enough to cover it.',
        costMs: 3 * MIN,
        nextNodeId: 'coordinate',
        feedback:
          'You draft a status update, lose your place when Taylor asks a question, and never start the notes. Robin and Devon watch with nothing to do.',
        culture: [
          {
            kind: 'solo-heroics',
            points: -15,
            note: 'Took three roles at once while two people who offered to help were left idle.',
          },
        ],
      },
      {
        id: 'commander-everyone-help-kai',
        label: 'Ask everyone in the channel to jump in and help Kai with the database',
        detail: 'More eyes on the problem should find it faster.',
        costMs: 4 * MIN,
        nextNodeId: 'coordinate',
        feedback:
          'Five people ask Kai what they can do. Kai spends four minutes answering them and the status page still says Operational.',
        culture: [
          {
            kind: 'interrupted-responder',
            points: -15,
            note: 'Sent the whole room at the one responder instead of giving each person a job of their own.',
          },
        ],
      },
    ],
  },
  coordinate: {
    kind: 'decision',
    title: `${COORDINATION.timeLabel} — Kai is heads-down, the VP wants an ETA, and you know this database`,
    stage: 'triage',
    prompt:
      'Two things pull at you: an executive who wants Kai on a call, and a database you tuned yourself last quarter. What do you do?',
    cues: [
      {
        kind: 'message',
        speaker: 'kai',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'Found it: the 10:14 UTC deploy raised the export worker limit from 4 to 40, and the exports are holding the pool that saves use. Writing the revert pull request now. Heads down.',
      },
      {
        kind: 'message',
        speaker: 'VP of Product',
        channel: '#exec-updates',
        text: 'Maplewood’s superintendent is texting me. I need a time. Put Kai on a call with me now.',
      },
      {
        kind: 'customer',
        account: 'Support queue (Taylor Brooks)',
        summary: COORDINATION.customerImpact,
        detail: COORDINATION.systemState,
      },
      {
        kind: 'metric',
        title: 'Database connection pool',
        baseline: '28% in use',
        current: '100% in use, 212 requests waiting',
        trend: 'Flat at 100% since 10:19 UTC.',
        summary:
          'You set this pool’s limits last quarter. You could open a database console and look for the stuck export connections yourself.',
      },
    ],
    hints: [
      {
        id: 'commander-coord-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'Ask what stops happening if you open that console. Who answers Taylor, the VP and Devon while you read query output?',
      },
      {
        id: 'commander-coord-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'The VP needs an answer, not Kai. Robin can give one: what is confirmed, and when the next update comes.',
      },
      {
        id: 'commander-coord-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: keep Kai on the revert, send the VP to Robin with a 15-minute update cadence, and stay out of the database.',
        recommendedChoiceId: 'commander-shield-responder',
      },
    ],
    choices: [
      {
        id: 'commander-shield-responder',
        label:
          'Keep Kai on the revert: Robin briefs the VP with what is confirmed and a 15-minute update cadence, and you stay out of the database',
        detail:
          'Tell the VP there is no reliable time until the revert syncs, and that the next update comes at 10:45 UTC.',
        costMs: 2 * MIN,
        nextNodeId: 'escalate',
        feedback:
          'The VP gets a plain answer from Robin and stops asking for Kai. The revert pull request opens two minutes later. Devon logs both.',
        culture: [
          {
            kind: 'protected-responder',
            points: 10,
            note: 'Kept questions away from the responder and stayed in command instead of joining the debugging.',
          },
        ],
      },
      {
        id: 'commander-debug-alone',
        label: 'Open a database console yourself and hunt for the stuck export connections',
        detail: 'You know this pool better than anyone. Two people on the database beats one.',
        costMs: 8 * MIN,
        nextNodeId: 'commander-debug-detour',
        feedback:
          'Eight minutes of query output later you have a list of connections Kai already had. In that time nobody answered the VP, Taylor or Devon.',
        culture: [
          {
            kind: 'solo-heroics',
            points: -15,
            note: 'Left the commander’s seat empty to debug alone. The room had no one deciding or answering.',
          },
        ],
      },
      {
        id: 'commander-pull-kai-to-vp',
        label: 'Put Kai on a call with the VP of Product to give a recovery time',
        detail: 'The VP asked for the person closest to the problem. Five minutes will settle it.',
        costMs: 6 * MIN,
        nextNodeId: 'escalate',
        feedback:
          'Kai tells the VP there is no reliable time yet, which Robin could have said. The revert pull request opens six minutes later than it would have.',
        culture: [
          {
            kind: 'interrupted-responder',
            points: -15,
            note: 'Pulled the one person fixing the outage into an executive call.',
          },
        ],
      },
    ],
  },
  'commander-debug-detour': {
    kind: 'decision',
    title: '10:42 UTC — You are in the database and nobody is running the incident',
    stage: 'triage',
    prompt: 'You look up from the console. The channel has moved on without a commander. What now?',
    cues: [
      {
        kind: 'message',
        speaker: 'taylor',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'Who is in charge here? Support has had nothing to tell customers for twelve minutes.',
      },
      {
        kind: 'message',
        speaker: 'VP of Product',
        channel: '#exec-updates',
        text: 'Nobody answered me, so I messaged Kai directly.',
      },
      {
        kind: 'message',
        speaker: 'devon',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'The timeline has no entry since 10:30. What did we decide about the VP?',
      },
    ],
    hints: [
      {
        id: 'commander-debug-h1',
        releaseAfterMs: 40_000,
        cost: 5,
        text: 'Kai can find stuck connections. Nobody else in the room can be the commander.',
      },
      {
        id: 'commander-debug-h2',
        releaseAfterMs: 80_000,
        cost: 8,
        text: 'What you found is still useful: give it to Kai in one message, then go back to the three people waiting on you.',
      },
      {
        id: 'commander-debug-h3',
        releaseAfterMs: 120_000,
        cost: 12,
        text: 'Next step: close the console, post what you saw for Kai, and take command back.',
        recommendedChoiceId: 'commander-step-back',
      },
    ],
    choices: [
      {
        id: 'commander-step-back',
        label:
          'Close the console, post what you saw for Kai, and take command back: answer Taylor, route the VP to Robin, restart the timeline',
        detail:
          'Say it plainly in the channel: "I went heads-down and should not have. I have command."',
        costMs: 3 * MIN,
        nextNodeId: 'escalate',
        feedback:
          'Kai uses your connection list to confirm the diagnosis. Robin takes the VP, Taylor gets wording for Support, and Devon fills the gap in the timeline.',
        culture: [
          {
            kind: 'asked-for-help',
            points: 5,
            note: 'Handed the database thread back to the responder and returned to the commander’s seat.',
          },
        ],
      },
      {
        id: 'commander-keep-debugging',
        label: 'Keep going: you are one query away from the stuck connections',
        detail: 'Coordination can wait a few more minutes. Fixing it is what matters.',
        costMs: 12 * MIN,
        nextNodeId: 'outcome-no-commander',
        feedback:
          'Kai’s revert lands while you are still reading query output. Saves recover, later than they had to, with no status update, no timeline and nobody who can say what was decided.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'solo-heroics',
            points: -15,
            note: 'Chose debugging alone over running the incident, twice.',
          },
        ],
      },
    ],
  },
  escalate: {
    kind: 'decision',
    title: `${MITIGATION.timeLabel} — The revert is syncing, and Kai is unsure about the queued exports`,
    stage: 'mitigate',
    prompt:
      'Kai has a faster way to drain the pool but has never done it on this database. Nobody in the room has. What do you decide?',
    cues: [
      {
        kind: 'message',
        speaker: 'arghcd',
        channel: '#deploys',
        text: 'Sync started: notebooks-export worker limit 40 → 4.',
      },
      {
        kind: 'message',
        speaker: 'kai',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'Revert is syncing, but the pool is still at 96%: the extra workers hold their connections until their exports finish. I could cancel the queued export jobs to drain it faster. I have never done that here and I do not know what it does to Maplewood’s export. Your call.',
      },
      {
        kind: 'customer',
        account: 'Support queue (Taylor Brooks)',
        summary: MITIGATION.customerImpact,
        detail: MITIGATION.systemState,
      },
    ],
    hints: [
      {
        id: 'commander-escalate-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: '"I have never done that here" is the sentence that tells you the room is missing someone.',
      },
      {
        id: 'commander-escalate-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'Paging the database on-call costs one person a few minutes. Guessing costs every writer still waiting, and maybe Maplewood’s export.',
      },
      {
        id: 'commander-escalate-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: page the database on-call now and ask the one question Kai cannot answer.',
        recommendedChoiceId: 'commander-page-database-oncall',
      },
    ],
    choices: [
      {
        id: 'commander-page-database-oncall',
        label:
          'Page the database on-call now through PagerDoody with one question: is it safe to cancel the queued export jobs?',
        detail:
          'Nobody here knows the answer, and someone on call does. Kai keeps watching the sync.',
        costMs: 3 * MIN,
        nextNodeId: 'handoff',
        feedback:
          'The database on-call joins in two minutes, confirms the queued jobs can be canceled and re-queued without losing Maplewood’s export, and does it. The pool starts to drain.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'escalated-well',
            points: 10,
            note: 'Escalated as soon as the room said it did not know, instead of letting someone guess.',
          },
        ],
      },
      {
        id: 'commander-wait-then-page',
        label:
          'Let the revert drain for five minutes, and say in the channel that you page the database on-call at 10:49 UTC if the pool is still above 90%',
        detail:
          'The revert may be enough on its own. A stated time and threshold means the wait cannot drift.',
        costMs: 6 * MIN,
        nextNodeId: 'handoff',
        feedback:
          'At 10:49 UTC the pool is at 93%. You page as you said you would, the database on-call cancels and re-queues the exports safely, and the pool drains.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'asked-for-help',
            points: 5,
            note: 'Set a time and a threshold for escalating, said them out loud, and kept to them.',
          },
        ],
      },
      {
        id: 'commander-tell-kai-to-try',
        label: 'Do not bother another team: tell Kai to cancel the exports and see what happens',
        detail:
          'Kai is a senior engineer and will work it out. Paging more people looks like panic.',
        costMs: 9 * MIN,
        nextNodeId: 'handoff',
        feedback:
          'Kai cancels the jobs the only way the documentation shows. The pool drains, and Maplewood’s 1,200-notebook export is thrown away and has to start again from the first notebook.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'solo-heroics',
            points: -10,
            note: 'Kept the incident inside the room when the room had said it did not know.',
          },
        ],
      },
    ],
  },
  handoff: {
    kind: 'decision',
    title: `${RECOVERY.timeLabel} — Saves are back, and your shift ended at 11:00`,
    stage: 'explain',
    prompt:
      'The incident is mitigated but not finished: the recovery needs watching, schools want an explanation and the postmortem has no owner. Alex is the incoming on-call. How do you leave it?',
    cues: [
      {
        kind: 'metric',
        title: 'Notebooks live saves',
        baseline: '99.98% save success',
        current: RECOVERY.systemState,
        trend: 'Recovered at 11:06 UTC and holding.',
        summary: RECOVERY.facts,
      },
      {
        kind: 'message',
        speaker: 'alex',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'I am the incoming on-call. I can take command from here. What do I need to know?',
      },
      {
        kind: 'message',
        speaker: 'devon',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'The timeline is current through 11:06, fourteen entries, every decision with its time.',
      },
      {
        kind: 'customer',
        account: 'Support queue (Taylor Brooks)',
        summary: RECOVERY.customerImpact,
        detail: '180 tickets in total. Robin is drafting the Resolved update.',
      },
    ],
    hints: [
      {
        id: 'commander-handoff-h1',
        releaseAfterMs: 45_000,
        cost: 5,
        text: 'Command is not handed over until the next person says they have it. Until then it is still yours.',
      },
      {
        id: 'commander-handoff-h2',
        releaseAfterMs: 90_000,
        cost: 8,
        text: 'Alex was not in the room. What would they need written down to run the next hour without asking you anything?',
      },
      {
        id: 'commander-handoff-h3',
        releaseAfterMs: 150_000,
        cost: 12,
        text: 'Next step: write the handoff note from Devon’s timeline and hand command to Alex out loud.',
        recommendedChoiceId: 'commander-handoff-written',
      },
    ],
    choices: [
      {
        id: 'commander-handoff-written',
        label:
          'Write Alex a handoff note from Devon’s timeline (state now, what was done, what is open, who owns what, when to check next) and wait for "I have command"',
        detail:
          'Open items: watch saves until 11:36 UTC, Robin’s Resolved update, Maplewood’s re-queued export, and an owner and date for the postmortem.',
        costMs: 3 * MIN,
        nextNodeId: 'outcome-resolved',
        feedback:
          'Alex reads the note, asks one question, and posts "I have command." Devon logs the handoff at 11:09 UTC. You log off with nothing left in your head that is not written down.',
        marks: ['explained'],
        culture: [
          {
            kind: 'kept-timeline',
            points: 10,
            note: 'Handed command over in writing, from the timeline, to a named person who accepted it.',
          },
        ],
      },
      {
        id: 'commander-stay-and-close',
        label:
          'Stay on as commander through the 30-minute watch, then close the incident from the timeline and give the postmortem an owner and a date',
        detail:
          'Tell Alex you are keeping command until 11:36 UTC so there is no doubt about who has it.',
        costMs: 4 * MIN,
        nextNodeId: 'outcome-resolved',
        feedback:
          'Saves hold through 11:36 UTC. You close INC-204 with the timeline attached and Kai as postmortem owner, due Friday. It cost you half an hour past your shift.',
        marks: ['explained'],
        culture: [
          {
            kind: 'kept-timeline',
            points: 5,
            note: 'Closed the incident from the written timeline with a named postmortem owner, at the price of staying past the shift when a handoff was on offer.',
          },
        ],
      },
      {
        id: 'commander-leave-quietly',
        label: 'Post "saves are back, thanks all" and log off: Alex can read the scrollback',
        detail: 'The outage is over. Everything Alex needs is in the channel somewhere.',
        costMs: 1 * MIN,
        nextNodeId: 'outcome-mitigated-only',
        feedback:
          'Alex is left with 400 messages of scrollback and no idea who has command. Nobody watches the recovery, and the postmortem has no owner.',
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Left the incident without handing command to anyone or saying what was still open.',
          },
        ],
      },
    ],
  },
  'outcome-resolved': {
    kind: 'outcome',
    title: 'Incident resolved, and the next person knows what they hold',
    stage: 'outcome',
    cues: [
      {
        kind: 'message',
        speaker: 'devon',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'Timeline closed: severity, roles, each decision and who has command now. Attaching it to postmortem INC-204.',
      },
    ],
    outcome: {
      kind: 'resolved',
      headline: 'You ran the incident and never touched the database',
      summary:
        'You called severity from customer impact, gave each job to one person, kept the responder clear and decided when the room needed someone else. The timeline and the written close are why the incident can be explained tomorrow.',
      causalChain: CAUSAL_CHAIN,
    },
  },
  'outcome-mitigated-only': {
    kind: 'outcome',
    title: 'Saves are back, but nobody holds the incident',
    stage: 'outcome',
    cues: [
      {
        kind: 'message',
        speaker: 'alex',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'Is this still open? Who has command? I cannot tell from the channel whether anyone is watching saves.',
      },
    ],
    outcome: {
      kind: 'mitigated-only',
      headline: 'A commander who leaves without a handoff leaves the incident open',
      summary:
        'The outage is mitigated. The watch, the customer explanation and the postmortem have no owner, because the one person who knew what was open logged off without saying so. Replay the ending and hand it over.',
      causalChain: CAUSAL_CHAIN,
    },
  },
  'outcome-no-commander': {
    kind: 'outcome',
    title: 'Saves are back, and nobody ran the incident',
    stage: 'outcome',
    cues: [
      {
        kind: 'status',
        component: 'notebooks',
        state: 'operational',
        message: 'All systems operational. (The status page never changed during the outage.)',
      },
      {
        kind: 'message',
        speaker: 'taylor',
        channel: '#support',
        text: 'Customers heard nothing from us for the whole outage. Schools are asking whether we even knew.',
      },
    ],
    outcome: {
      kind: 'mitigated-only',
      headline: 'Two people debugged, and nobody commanded',
      summary:
        'Kai’s revert fixed it, as it was always going to. What your time in the console cost was everything else: no status update, an executive interrupting the responder, no timeline and no handoff. Replay it and stay in the seat.',
      causalChain: CAUSAL_CHAIN,
    },
  },
}

const FIRST_UPDATE =
  '"Investigating — Since 10:19 UTC some writers cannot save changes in Inkwell Notebooks and see \'Could not save — try again\'. Notebooks you already saved are safe and open normally. Keep the browser tab open: your unsaved edits stay in it. Next update by 10:45 UTC."'

const PROGRESS_UPDATE =
  '"Identified — We found the cause: a configuration change let PDF exports crowd out saving. We are reversing it now and saves will come back gradually. Saved notebooks remain safe. Do not close or refresh the tab: unsaved edits are kept only while it stays open. Next update by 11:00 UTC."'

const COMMS_NODES: Readonly<Record<string, RoleNodeContent>> = {
  start: {
    kind: 'decision',
    title: '10:28 UTC — SEV-2 is declared and the status page still says Operational',
    stage: 'detect',
    prompt:
      'The first public update is yours, and the clock is running: hints on this seat arrive sooner. Which update do you publish?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'Comms is yours. Confirmed so far: since 10:19 UTC about 6,400 writers get "Could not save — try again". Stored notebooks open fine. An open tab keeps unsaved edits. Cause not known yet. First public update now, then one every 15 minutes.',
      },
      {
        kind: 'status',
        component: 'notebooks',
        state: 'operational',
        message: 'All systems operational.',
      },
      {
        kind: 'customer',
        account: 'Maplewood Unified',
        summary: ONSET.customerImpact,
        detail:
          'Teachers are asking Support whether it is only them, and whether their work is gone.',
      },
    ],
    hints: [
      {
        id: 'comms-first-h1',
        releaseAfterMs: 30_000,
        cost: 5,
        text: 'A first update does not need a cause. It needs to say you know, and what a writer should do in the next minute.',
      },
      {
        id: 'comms-first-h2',
        releaseAfterMs: 60_000,
        cost: 8,
        text: 'Publish only what Morgan confirmed. A guess at the cause or the recovery time is a promise you cannot keep.',
      },
      {
        id: 'comms-first-h3',
        releaseAfterMs: 90_000,
        cost: 12,
        text: 'Next step: publish the update that says what is broken, what is safe, what to do, and when the next update comes.',
        recommendedChoiceId: 'comms-first-update-plain',
      },
    ],
    choices: [
      {
        id: 'comms-first-update-plain',
        label:
          'Investigating: what is broken, what is safe, what to do, when the next update comes',
        detail: FIRST_UPDATE,
        costMs: 2 * MIN,
        nextNodeId: 'update-progress',
        feedback:
          'The page turns to Degraded at 10:30 UTC. Support links to it instead of answering each ticket, and teachers stop refreshing.',
        marks: ['detected'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Published only confirmed facts, something customers could do, and a time for the next update.',
          },
        ],
      },
      {
        id: 'comms-first-update-wait',
        label: 'Hold the first update until engineering knows the cause',
        detail:
          'An update with no cause looks unprepared. Wait for Kai’s diagnosis and publish one complete update.',
        costMs: 6 * MIN,
        nextNodeId: 'update-progress',
        feedback:
          'For six more minutes the page says Operational while writers cannot save. Tickets pass 90, and teachers who refresh to check lose their drafts.',
        marks: ['detected'],
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Stayed silent while customers were losing work that one sentence would have saved.',
          },
        ],
      },
      {
        id: 'comms-first-update-guess',
        label: 'Investigating: name the likely cause and a recovery time',
        detail:
          '"Investigating — We are aware of a database problem in Notebooks, probably caused by a large customer export. We expect saving to be back within 10 minutes."',
        costMs: 3 * MIN,
        nextNodeId: 'update-progress',
        feedback:
          'Ten minutes later saves are still failing and the update is wrong in public. Maplewood’s administrator writes in to ask whether Inkwell is saying it was their fault.',
        marks: ['detected'],
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Published a guessed cause that pointed at a customer, and a recovery time nobody had confirmed.',
          },
        ],
      },
    ],
  },
  'update-progress': {
    kind: 'decision',
    title: `${MITIGATION.timeLabel} — Your 10:45 update is due and the fix is still rolling out`,
    stage: 'communicate',
    prompt:
      'You promised an update by 10:45 UTC. The cause is known and the fix is under way, but nobody can say when saves return. Which update do you publish?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: 'For comms, confirmed: a configuration change at 10:14 UTC let PDF exports use the database connections that saving needs. The revert is rolling out now and saves come back as the queued exports drain. No reliable time yet.',
      },
      {
        kind: 'message',
        speaker: 'VP of Product',
        channel: '#exec-updates',
        text: 'Just tell them ten more minutes. People need a number.',
      },
      {
        kind: 'customer',
        account: 'Support queue (Taylor Brooks)',
        summary: MITIGATION.customerImpact,
        detail: MITIGATION.systemState,
      },
    ],
    hints: [
      {
        id: 'comms-progress-h1',
        releaseAfterMs: 30_000,
        cost: 5,
        text: 'The number people need is one you can keep. You can keep "next update by 11:00". You cannot keep "fixed by 10:55".',
      },
      {
        id: 'comms-progress-h2',
        releaseAfterMs: 60_000,
        cost: 8,
        text: 'Say the cause in words a teacher would use, and repeat the one instruction that is saving their work.',
      },
      {
        id: 'comms-progress-h3',
        releaseAfterMs: 90_000,
        cost: 12,
        text: 'Next step: publish the Identified update with the plain cause, the fix under way, the keep-the-tab-open instruction and the next update time.',
        recommendedChoiceId: 'comms-progress-plain',
      },
    ],
    choices: [
      {
        id: 'comms-progress-plain',
        label:
          'Identified: the cause in plain words, the fix under way, keep the tab open, next update time',
        detail: PROGRESS_UPDATE,
        costMs: 2 * MIN,
        nextNodeId: 'update-resolved',
        feedback:
          'The update goes out at 10:46 UTC, one minute late and true. New tickets slow, and the VP forwards it to the superintendent as written.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Kept the promised cadence with a plain cause, a useful instruction and no guessed recovery time.',
          },
        ],
      },
      {
        id: 'comms-progress-with-support',
        label:
          'Publish the same Identified update, and give Taylor its wording for Support replies before it goes out',
        detail: `${PROGRESS_UPDATE} Sent to Taylor first, so the status page and every Support reply say the same thing.`,
        costMs: 3 * MIN,
        nextNodeId: 'update-resolved',
        feedback:
          'Support’s saved reply and the status page match word for word. Teachers who write in get the same instruction they read on the page.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Kept the promised cadence with a plain cause, a useful instruction and no guessed recovery time.',
          },
          {
            kind: 'asked-for-help',
            points: 5,
            note: 'Brought the customer liaison in so customers heard one story from two places.',
          },
        ],
      },
      {
        id: 'comms-progress-eta',
        label: 'Identified: give customers the number the VP asked for',
        detail: '"Identified — We found the problem and saving will be back by 10:55 UTC."',
        costMs: 4 * MIN,
        nextNodeId: 'update-resolved',
        feedback:
          'At 10:55 UTC saves are still failing. Teachers who waited for the promised time start refreshing, and the tickets now say "you said 10:55".',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'unverified-speculation',
            points: -10,
            note: 'Promised a recovery time the incident commander had said did not exist.',
          },
        ],
      },
      {
        id: 'comms-progress-jargon',
        label: 'Identified: paste the engineering summary so nothing is lost in translation',
        detail:
          '"Identified — Export worker concurrency revert (40 → 4) syncing via Argh CD. DB connection pool at 96% utilization, draining."',
        costMs: 3 * MIN,
        nextNodeId: 'update-resolved',
        feedback:
          'Every word is accurate and no teacher can use any of it. The update does not say whether their work is safe or what to do, and the tickets keep coming.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Published internal detail customers could not act on, and left out the one instruction that protected their work.',
          },
        ],
      },
      {
        id: 'comms-progress-skip',
        label: 'Skip this update: nothing has changed for customers yet',
        detail: 'Saves are still failing, so there is no news. Publish when they recover.',
        costMs: 5 * MIN,
        nextNodeId: 'update-resolved',
        feedback:
          'The page promised an update by 10:45 UTC and none comes. Customers read the silence as "they have stopped working on it", and the VP asks why the page is stale.',
        marks: ['mitigated'],
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Missed a promised update. "No change yet, next update at 11:00" is an update.',
          },
        ],
      },
    ],
  },
  'update-resolved': {
    kind: 'decision',
    title: `${RECOVERY.timeLabel} — Saves have recovered, and the last update is yours`,
    stage: 'explain',
    prompt:
      'Saving works again. Schools want to know what happened and whether exam week is safe. Which update closes the incident?',
    cues: [
      {
        kind: 'message',
        speaker: 'morgan',
        channel: NOTEBOOKS_EXPORT_INCIDENT.channel,
        text: `For comms, confirmed: ${RECOVERY.facts} Publish Resolved when you are ready.`,
      },
      {
        kind: 'message',
        speaker: 'taylor',
        channel: '#support',
        text: RECOVERY.customerImpact,
      },
    ],
    hints: [
      {
        id: 'comms-resolved-h1',
        releaseAfterMs: 30_000,
        cost: 5,
        text: 'A green page answers "is it working?". Customers are also asking "what happened?" and "will it happen next week?".',
      },
      {
        id: 'comms-resolved-h2',
        releaseAfterMs: 60_000,
        cost: 8,
        text: 'Describe what the system did, not who did it. Neither the engineer nor the school district belongs in the sentence.',
      },
      {
        id: 'comms-resolved-h3',
        releaseAfterMs: 90_000,
        cost: 12,
        text: 'Next step: publish the Resolved update with the times, the cause in plain words, that no saved work was lost, and what happens next.',
        recommendedChoiceId: 'comms-resolved-blameless',
      },
    ],
    choices: [
      {
        id: 'comms-resolved-blameless',
        label: 'Resolved: when it was broken, why in plain words, what is safe, what happens next',
        detail:
          '"Resolved — From 10:19 to 11:06 UTC some writers could not save changes in Inkwell Notebooks. A configuration change let PDF exports use capacity that saving needs. We reversed it and saving is working normally. No saved notebooks were lost. We are reviewing how the change reached every region without a limit, and we will post what we are changing here before exam week."',
        costMs: 3 * MIN,
        nextNodeId: 'outcome-resolved',
        feedback:
          'Taylor closes 180 tickets with a link to the update. The superintendent replies with one line: "Thank you for telling us plainly."',
        marks: ['explained'],
        culture: [
          {
            kind: 'blameless-comms',
            points: 10,
            note: 'Closed with the times, a plain cause that blamed nobody, and a follow-up customers can hold the team to.',
          },
        ],
      },
      {
        id: 'comms-resolved-blameful',
        label: 'Resolved: say exactly who caused it',
        detail:
          '"Resolved — An engineer pushed a bad configuration change this morning, and a very large export by one school district then overloaded our database. Both have been dealt with."',
        costMs: 3 * MIN,
        nextNodeId: 'outcome-resolved',
        feedback:
          'The update is out and cannot be taken back. Maplewood asks why it is being named in public, and the engineers reading it learn what happens to the person who ships the next change.',
        marks: ['explained'],
        culture: [
          {
            kind: 'blameful-comms',
            points: -15,
            note: 'Blamed an engineer and a customer in public for a failure of the system’s limits.',
          },
        ],
      },
      {
        id: 'comms-resolved-silent',
        label: 'Set the page back to Operational with "All fixed!"',
        detail: 'It works again. The details can wait for the postmortem.',
        costMs: 1 * MIN,
        nextNodeId: 'outcome-mitigated-only',
        feedback:
          'The page goes green with no explanation. Schools keep writing in to ask what happened and whether next week’s exams are safe.',
        culture: [
          {
            kind: 'unhelpful-comms',
            points: -10,
            note: 'Closed the incident in public without saying what happened or what changes.',
          },
        ],
      },
    ],
  },
  'outcome-resolved': {
    kind: 'outcome',
    title: 'Incident resolved, with three updates customers could use',
    stage: 'outcome',
    cues: [
      {
        kind: 'status',
        component: 'notebooks',
        state: 'operational',
        message:
          'Resolved: saving in Notebooks is working normally. Summary of the 10:19–11:06 UTC disruption published for INC-204.',
      },
    ],
    outcome: {
      kind: 'resolved',
      headline: 'Three updates, each on time and each one true',
      summary:
        'You published what was confirmed, told writers what to do, named the next update time and kept to it, and closed by saying what happened. Now write your own three updates for the Keep: here you chose them, there you write them.',
      causalChain: CAUSAL_CHAIN,
    },
  },
  'outcome-mitigated-only': {
    kind: 'outcome',
    title: 'Saves are back, but the status page explained nothing',
    stage: 'outcome',
    cues: [
      {
        kind: 'message',
        speaker: 'taylor',
        channel: '#support',
        text: 'Schools are still writing in: the page says "All fixed!" and they want to know what broke and whether exam week is safe.',
      },
    ],
    outcome: {
      kind: 'mitigated-only',
      headline: 'An incident closed without an explanation is still open for customers',
      summary:
        'Saving works again, and nobody outside the company knows what happened or what changes. Replay the last update and close with an explanation.',
      causalChain: CAUSAL_CHAIN,
    },
  },
}

const NODE_EVENTS: readonly { readonly id: string; readonly eventId: string }[] = [
  { id: 'start', eventId: ONSET.id },
  { id: 'assign', eventId: ONSET.id },
  { id: 'coordinate', eventId: COORDINATION.id },
  { id: 'commander-debug-detour', eventId: COORDINATION.id },
  { id: 'escalate', eventId: MITIGATION.id },
  { id: 'update-progress', eventId: MITIGATION.id },
  { id: 'handoff', eventId: RECOVERY.id },
  { id: 'update-resolved', eventId: RECOVERY.id },
  { id: 'outcome-resolved', eventId: RECOVERY.id },
  { id: 'outcome-mitigated-only', eventId: RECOVERY.id },
  { id: 'outcome-no-commander', eventId: RECOVERY.id },
]

export const NOTEBOOKS_EXPORT_COMMAND: WheelScenario = {
  id: 'notebooks-export-command',
  title: `${NOTEBOOKS_EXPORT_INCIDENT.title}: command and comms`,
  service: NOTEBOOKS_EXPORT_INCIDENT.service,
  severity: NOTEBOOKS_EXPORT_INCIDENT.severity,
  summary: NOTEBOOKS_EXPORT_INCIDENT.summary,
  setting: `${NOTEBOOKS_EXPORT_INCIDENT.setting} You take the engineers’ seats in ${NOTEBOOKS_EXPORT_INCIDENT.incidentNumber}: first Morgan Diaz’s, as incident commander, then Robin Okafor’s, as communications lead.`,
  defaultSeed: NOTEBOOKS_EXPORT_INCIDENT.defaultSeed,
  roles: ['commander', 'comms'],
  startNodeId: 'start',
  events: NOTEBOOKS_EXPORT_EVENTS,
  nodes: NODE_EVENTS.map(({ id, eventId }): WheelNode => ({
    id,
    eventId,
    byRole: {
      ...(COMMANDER_NODES[id] ? { commander: COMMANDER_NODES[id] } : {}),
      ...(COMMS_NODES[id] ? { comms: COMMS_NODES[id] } : {}),
    },
  })),
}
