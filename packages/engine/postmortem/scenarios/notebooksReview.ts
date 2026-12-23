import type { PostmortemReviewScenario } from '../reviewTypes'

export const INKWELL_EXPORT_REVIEW: PostmortemReviewScenario = {
  id: 'notebooks-export-review',
  title: 'INC-204: from a first draft to a postmortem that changes something',
  product: 'Inkwell Notebooks',
  description:
    'The first draft of the postmortem for the incident you commanded. Take the blame out of its timeline, replace its one-line root cause with the contributing factors, give every action item an owner, a date and a way to tell it is done, then rank them before exam week.',
  seed: 517,
  lines: [
    {
      speaker: 'morgan',
      text: 'This is the first draft of INC-204, written from Devon’s timeline. The review is at four. It blames someone in four places, its whole analysis is one line, and nobody could finish any of its action items.',
    },
    {
      speaker: 'kai',
      text: 'Exam week starts Monday, and the export queue that the 4 → 40 change was meant to clear is still there. Whatever we rank first is what will be true by then.',
    },
  ],
  metadata: {
    incidentId: 'INC-204',
    title: 'Live saves failed for 47 minutes while a batch export held the database pool',
    date: 'May 12',
    durationMinutes: 47,
    severity: 'SEV-2',
    services: ['web (editor saves)', 'export workers', 'database'],
    authors: ['Kai Nakamura', 'Morgan Diaz', 'Devon Park (timeline)'],
  },
  sentences: [
    {
      id: 'sum-1',
      section: 'summary',
      kind: 'clean',
      text: 'On Tuesday, May 12, about 6,400 writers in Inkwell Notebooks could not save their work for 47 minutes, from 10:19 to 11:06 UTC.',
      cleanReason:
        'It says who was affected, what they could not do and for how long, and blames nobody.',
    },
    {
      id: 'sum-2',
      section: 'summary',
      kind: 'clean',
      text: 'A configuration change raised the PDF export worker limit from 4 to 40 in every region at 10:14 UTC, and at 10:18 UTC a 1,200-notebook export took every connection in the database pool that live saves share.',
      cleanReason:
        'It gives the change, the numbers and the mechanism. Saying what a change did is not blaming whoever made it.',
    },
    {
      id: 'sum-3',
      section: 'summary',
      kind: 'clean',
      text: 'Reverting the limit, then canceling and re-queuing the waiting exports, brought save success back to 99.98%.',
      cleanReason: 'A plain record of what ended the outage, with the number that shows it ended.',
    },
    {
      id: 'imp-1',
      section: 'impact',
      kind: 'clean',
      text: 'Writers saw "Could not save — try again", and at the worst point 42% of saves failed.',
      cleanReason: 'Impact in the words customers saw on the screen, with a measured rate.',
    },
    {
      id: 'imp-2',
      section: 'impact',
      kind: 'clean',
      text: 'No stored notebook was lost. Writers who closed or refreshed the tab before 11:06 UTC lost the edits they had not yet saved.',
      cleanReason:
        'It states exactly what was and was not lost. Being honest about loss is not blame.',
    },
    {
      id: 'imp-3',
      section: 'impact',
      kind: 'clean',
      text: 'Support logged 180 tickets, most of them from schools preparing for exams.',
      cleanReason: 'A count and who it came from: impact, not fault.',
    },
    {
      id: 'tl-1',
      section: 'timeline',
      kind: 'clean',
      text: '10:14 UTC — Argh CD synced the export worker limit change (4 → 40) to all regions. The change had been reviewed and approved in GitNub the day before, to clear an exam-week export queue.',
      cleanReason:
        'What was deployed, when, and why it made sense at the time. The reason for a change is a fact the review needs.',
    },
    {
      id: 'tl-2',
      section: 'timeline',
      kind: 'blaming',
      text: '10:18 UTC — Maplewood Unified kicked off a huge 1,200-notebook export in the middle of a school morning without warning anyone.',
      blameReason:
        'A customer used a feature the product offers, at a size it allows. "Without warning anyone" makes that their fault.',
      candidates: [
        {
          id: 'tl-2-good',
          kind: 'good',
          text: '10:18 UTC — Maplewood Unified started a 1,200-notebook PDF export, a size the product allows. Within 90 seconds the 40 export workers held all 120 connections in the database pool.',
          explanation:
            'Keeps the size and the 90 seconds, says the export was within what the product allows, and puts the weight on what the system did with it.',
        },
        {
          id: 'tl-2-blame-shifted',
          kind: 'flawed',
          flaw: 'blame-shifted',
          text: '10:18 UTC — Maplewood Unified started a 1,200-notebook export. Customer Success had never told the district to run large exports outside school hours.',
          explanation:
            'The fault has moved from the customer to Customer Success. The pool that let one export block every save is still not in the sentence.',
        },
        {
          id: 'tl-2-passive',
          kind: 'flawed',
          flaw: 'passive-hides-fact',
          text: '10:18 UTC — An unusually high level of export activity was experienced on the platform.',
          explanation:
            'Nobody is blamed, and nobody can tell what happened: one export, 1,200 notebooks, 90 seconds to fill the pool.',
        },
        {
          id: 'tl-2-drops-fact',
          kind: 'flawed',
          flaw: 'drops-the-fact',
          text: '10:18 UTC — A customer started a PDF export.',
          explanation:
            'The size of the export and what it did to the pool are gone, and those are what the next reader needs.',
        },
      ],
    },
    {
      id: 'tl-3',
      section: 'timeline',
      kind: 'clean',
      text: '10:19 UTC — Live saves began to fail. Crash counts and CPU stayed normal, and no alert fired.',
      cleanReason:
        'It records what the system did and did not do. "No alert fired" is a fact about the alerts.',
    },
    {
      id: 'tl-4',
      section: 'timeline',
      kind: 'blaming',
      text: '10:26 UTC — On-call still had not noticed anything, and it took Taylor Brooks from Support to point out the save errors in #platform.',
      blameReason:
        '"Still had not noticed" faults the on-call engineer for not seeing something that nothing was showing them.',
      candidates: [
        {
          id: 'tl-4-good',
          kind: 'good',
          text: '10:26 UTC — Taylor Brooks in Support reported the save errors in #platform, seven minutes after they began. Paging rules watched crashed copies and CPU, and nothing measured whether saves succeeded.',
          explanation:
            'Keeps the seven minutes and who reported it, and gives the reason the page never came: nothing measured saves.',
        },
        {
          id: 'tl-4-blame-shifted',
          kind: 'flawed',
          flaw: 'blame-shifted',
          text: '10:26 UTC — Support had been receiving tickets for seven minutes before anyone there told engineering.',
          explanation:
            'Now Support is at fault for being slow. A person noticing tickets is not a detection system, whoever the person is.',
        },
        {
          id: 'tl-4-passive',
          kind: 'flawed',
          flaw: 'passive-hides-fact',
          text: '10:26 UTC — The issue was eventually brought to the attention of engineering.',
          explanation:
            '"Eventually" hides the seven minutes, and the sentence hides that the report came from Support and not from an alert.',
        },
        {
          id: 'tl-4-drops-fact',
          kind: 'flawed',
          flaw: 'drops-the-fact',
          text: '10:26 UTC — Kai Nakamura began investigating save errors.',
          explanation:
            'How the team found out is missing, so the gap in alerting that an action item has to close is missing too.',
        },
      ],
    },
    {
      id: 'tl-5',
      section: 'timeline',
      kind: 'clean',
      text: '10:28 UTC — Morgan Diaz took command, declared SEV-2 from customer impact and assigned roles: Kai Nakamura operations, Robin Okafor communications, Taylor Brooks customer liaison, Devon Park scribe.',
      cleanReason:
        'Naming people is not blaming them. A timeline says who did what; it leaves out whether they should have.',
    },
    {
      id: 'tl-6',
      section: 'timeline',
      kind: 'clean',
      text: '10:34 UTC — Kai Nakamura matched the start of the save errors to the 10:14 UTC deploy and opened a revert pull request, which merged at 10:44 UTC.',
      cleanReason: 'Who found what, and when, with no judgment attached.',
    },
    {
      id: 'tl-7',
      section: 'timeline',
      kind: 'blaming',
      text: '10:44 UTC — The revert did not free the pool, and because Kai Nakamura did not know how to cancel the queued exports, more time was lost waiting for the database on-call.',
      blameReason:
        'It turns a missing procedure into one engineer’s ignorance, and an escalation that protected a customer’s export into lost time.',
      candidates: [
        {
          id: 'tl-7-good',
          kind: 'good',
          text: '10:44 UTC — The revert synced and the pool stayed at 96%, because running exports keep their connections until they finish. No runbook covered canceling queued exports, so Morgan Diaz paged the database on-call, who joined in two minutes and canceled and re-queued them without losing Maplewood’s export.',
          explanation:
            'Keeps the 96%, why the revert was not enough, the missing runbook and the two minutes, and records the escalation as the decision it was.',
        },
        {
          id: 'tl-7-blame-shifted',
          kind: 'flawed',
          flaw: 'blame-shifted',
          text: '10:44 UTC — The revert did not free the pool. The database team had never bothered to document how to cancel queued exports, so the responders had to wait for them.',
          explanation:
            'The blame has moved from one engineer to another team. "Never bothered" is a guess about motive, not a fact about the runbook.',
        },
        {
          id: 'tl-7-passive',
          kind: 'flawed',
          flaw: 'passive-hides-fact',
          text: '10:44 UTC — Recovery was slower than had been hoped after the revert was applied.',
          explanation:
            'It hides why: connections held by running exports, and a step nobody in the room had a procedure for.',
        },
        {
          id: 'tl-7-drops-fact',
          kind: 'flawed',
          flaw: 'drops-the-fact',
          text: '10:44 UTC — The revert synced, and the database on-call was paged.',
          explanation:
            'True, and it leaves out the 96% pool and the missing runbook, so the reader cannot tell why a second team was needed.',
        },
      ],
    },
    {
      id: 'tl-8',
      section: 'timeline',
      kind: 'clean',
      text: '11:06 UTC — The pool drained to 29% and save success returned to 99.98%. Morgan Diaz handed command to Alex Chen in writing at 11:09 UTC.',
      cleanReason: 'The measured end of the outage and a handoff, both with their times.',
    },
    {
      id: 'cf-1',
      section: 'contributingFactors',
      kind: 'blaming',
      text: 'Root cause: human error. Sam Whitfield set the export worker limit to 40 without working out what it would do to the database.',
      blameReason:
        'It ends the investigation at a person. If Sam is the cause, the fix is a more careful Sam, and the pool, the pipeline and the alerts stay as they are.',
      candidates: [
        {
          id: 'cf-1-good',
          kind: 'good',
          text: 'Trigger: a reviewed configuration change raised the export worker limit from 4 to 40 to clear an exam-week queue. Nothing in the change, its review or the pipeline showed that 40 workers could hold all 120 connections of the pool that live saves use.',
          explanation:
            'Keeps the change and its numbers, says why it was made, and asks the useful question: what did the author and the reviewer have in front of them?',
        },
        {
          id: 'cf-1-blame-shifted',
          kind: 'flawed',
          flaw: 'blame-shifted',
          text: 'Root cause: the reviewer approved the change to 40 workers without questioning the number.',
          explanation:
            'The reviewer saw the same page the author did. Moving the fault one desk over changes nothing about that page.',
        },
        {
          id: 'cf-1-passive',
          kind: 'flawed',
          flaw: 'passive-hides-fact',
          text: 'Root cause: a misconfiguration was introduced into production.',
          explanation:
            'No person is blamed and no fact is left: which setting, what value, and why it was allowed through.',
        },
        {
          id: 'cf-1-drops-fact',
          kind: 'flawed',
          flaw: 'drops-the-fact',
          text: 'Trigger: a configuration change was deployed at 10:14 UTC.',
          explanation:
            'It drops the 4 → 40, the reason for the change and the shared pool, which are what the contributing factors are built from.',
        },
      ],
    },
    {
      id: 'well-1',
      section: 'whatWentWell',
      kind: 'clean',
      text: 'The editor kept unsaved edits in the browser, so writers who left the tab open lost nothing.',
      cleanReason: 'A safeguard that worked. A postmortem records those too.',
    },
    {
      id: 'well-2',
      section: 'whatWentWell',
      kind: 'clean',
      text: 'Paging the database on-call at 10:44 UTC, instead of trying a cancel nobody in the room had done before, kept Maplewood’s export from being thrown away.',
      cleanReason:
        'It credits a decision and says what it protected. Praise that states a fact is not blame of anyone else.',
    },
    {
      id: 'well-3',
      section: 'whatWentWell',
      kind: 'clean',
      text: 'Devon Park’s timeline had every decision with its time, and the timeline above was copied from it.',
      cleanReason: 'It names what made this document possible, which is worth repeating next time.',
    },
  ],
  factorPrompt:
    'The draft’s one-line root cause is now a trigger. These ten statements were on the whiteboard at the review. Keep the ones that belong under Contributing factors: conditions that were true before 10:14 UTC and are still true today.',
  factorCandidates: [
    {
      id: 'f-shared-pool',
      kind: 'factor',
      effect: 'made-possible',
      text: 'PDF export workers and live saves draw from one database pool of 120 connections, and nothing caps how many of them exports may hold.',
      explanation:
        'True before the change and true now. With a cap, 40 workers would have slowed exports and left saves alone.',
    },
    {
      id: 'f-no-bounds',
      kind: 'factor',
      effect: 'made-possible',
      text: 'The export worker limit accepts any number. Neither the config repository’s checks nor the review page shows how many database connections a value will take.',
      explanation:
        'This is why 40 looked reasonable to two people. The information that would have stopped it was not on the page.',
    },
    {
      id: 'f-all-regions',
      kind: 'factor',
      effect: 'made-worse',
      text: 'Argh CD applies a configuration change to every region in the same sync, so there was no region where 40 workers could fail first.',
      explanation:
        'It did not cause the outage, and it set its size: every writer instead of the writers in one region.',
    },
    {
      id: 'f-no-save-signal',
      kind: 'factor',
      effect: 'made-longer',
      text: 'Paging rules watch crashed copies and CPU. Nothing measures whether saves succeed, so the first report came from Support seven minutes in.',
      explanation:
        'It added seven minutes to every incident of this shape, whoever is on call and whatever the trigger.',
    },
    {
      id: 'f-revert-not-drain',
      kind: 'factor',
      effect: 'made-longer',
      text: 'Lowering the limit does not release connections that running exports already hold, and no runbook says how to cancel queued exports safely.',
      explanation:
        'The revert was the right first move and it was not enough. The 22 minutes after it are explained here.',
    },
    {
      id: 't-root-cause',
      kind: 'trap',
      trap: 'single-root-cause',
      text: 'Root cause: the export worker limit was set to 40.',
      explanation:
        'True, and it is the trigger. Set the limit back to 4 and every condition that turned one number into a 47-minute outage is still in place for the next number.',
    },
    {
      id: 't-human-error',
      kind: 'trap',
      trap: 'human-error',
      text: 'Human error: the author and the reviewer both missed that 40 was too high.',
      explanation:
        'Two careful people missing the same thing is evidence about what they were shown. That is where the investigation starts, and "human error" is where this sentence ends it.',
    },
    {
      id: 't-counterfactual',
      kind: 'trap',
      trap: 'counterfactual',
      text: 'The change should have been load tested in staging before it went out.',
      explanation:
        '"Should have" is a verdict on a person. The fact under it is that staging has no test that runs a district-sized export beside live saves, and written that way it could be fixed.',
    },
    {
      id: 't-normal-use',
      kind: 'trap',
      trap: 'normal-use',
      text: 'Maplewood Unified exported 1,200 notebooks at once during school hours.',
      explanation:
        'The product offers that export and sets no limit on it. A customer doing what the product allows belongs in the timeline, as the moment the conditions were met.',
    },
    {
      id: 't-symptom',
      kind: 'trap',
      trap: 'symptom',
      text: 'The database connection pool was at 100% from 10:19 UTC until the revert.',
      explanation:
        'That is what the outage looked like, not what made it possible. It belongs in the timeline.',
    },
  ],
  actionItems: [
    {
      id: 'ai-pool-cap',
      draftText: 'Look into the database pool.',
      whyVague:
        '"Look into" is finished the moment someone looks. It names no one, no date and no result.',
      title: 'Give exports their own capped pool',
      costDays: 3,
      dueDay: 3,
      candidates: [
        {
          id: 'ai-pool-cap-good',
          kind: 'good',
          text: 'Kai Nakamura: move export workers to their own pool of 24 connections, separate from live saves. Done when a 1,200-notebook export in staging at a limit of 40 leaves save success above 99.9%. Due Friday, May 15.',
          explanation:
            'One person, one date before exam week, and a test anyone can run that fails today and passes when the work is done.',
        },
        {
          id: 'ai-pool-cap-no-owner',
          kind: 'flawed',
          flaw: 'no-owner',
          text: 'The database team will separate export connections from live saves, shown by a 1,200-notebook staging export that leaves saves above 99.9%, by Friday, May 15.',
          explanation:
            'A team is not an owner. On Friday there is nobody to ask, and each of its members can believe another has it.',
        },
        {
          id: 'ai-pool-cap-no-date',
          kind: 'flawed',
          flaw: 'no-date',
          text: 'Kai Nakamura: move export workers to their own pool, shown by a 1,200-notebook staging export that leaves saves above 99.9%, once exam week is over and things are calmer.',
          explanation:
            'Exam week is the next time the conditions are met. "Once things are calmer" has no day on which it becomes late.',
        },
        {
          id: 'ai-pool-cap-not-checkable',
          kind: 'flawed',
          flaw: 'not-checkable',
          text: 'Kai Nakamura: make the database pool more resilient to export load by Friday, May 15.',
          explanation:
            'Owned and dated, and nobody but Kai can say whether "more resilient" has been reached.',
        },
      ],
    },
    {
      id: 'ai-config-guardrails',
      draftText: 'Be more careful with config changes.',
      whyVague:
        'It asks people to try harder at something two careful people already tried. Nothing about the next change is different.',
      title: 'Check worker limits, and sync one region first',
      costDays: 3,
      dueDay: 7,
      candidates: [
        {
          id: 'ai-config-guardrails-good',
          kind: 'good',
          text: 'Sam Whitfield: the config repository fails a worker limit that would take more connections than its pool share, and Argh CD syncs one region 15 minutes before the rest. Done when a test pull request setting the export limit to 40 fails its check. Due Thursday, May 21.',
          explanation:
            'It changes what the next author and reviewer are shown. The person who made the change owns it because they now know the gap best, not as a penalty.',
        },
        {
          id: 'ai-config-guardrails-person',
          kind: 'flawed',
          flaw: 'fixes-the-person',
          text: 'Sam Whitfield: retake the deploy safety training and present the mistake at the engineering all-hands. Done when the training record shows it. Due Thursday, May 21.',
          explanation:
            'It has an owner, a date and a check, and it changes one person. The next engineer to raise a limit meets the same page with the same missing number, and has learned to keep quiet about it.',
        },
        {
          id: 'ai-config-guardrails-no-owner',
          kind: 'flawed',
          flaw: 'no-owner',
          text: 'All engineers: work out the connections a worker limit will take before approving a config change, using a new line in the pull request template, from Thursday, May 21.',
          explanation:
            '"All engineers" is nobody, and a checklist line asks for the same vigilance that was already there on May 11.',
        },
        {
          id: 'ai-config-guardrails-not-checkable',
          kind: 'flawed',
          flaw: 'not-checkable',
          text: 'Sam Whitfield: make config rollouts safer by Thursday, May 21.',
          explanation:
            'On May 21 "safer" can be claimed or denied by anyone. There is nothing to look at.',
        },
      ],
    },
    {
      id: 'ai-save-alert',
      draftText: 'Improve monitoring.',
      whyVague:
        'Every postmortem ever written could carry this line. It does not say what should have paged, or when.',
      title: 'Page when saves fail',
      costDays: 1,
      dueDay: 4,
      candidates: [
        {
          id: 'ai-save-alert-good',
          kind: 'good',
          text: 'Alex Chen: page on-call when live save success is below 99% for two minutes. Done when a staging test that fails saves pages within three minutes. Due Monday, May 18.',
          explanation:
            'It names the signal customers felt, the threshold, the person and the day, and the test that proves the page arrives.',
        },
        {
          id: 'ai-save-alert-no-date',
          kind: 'flawed',
          flaw: 'no-date',
          text: 'Alex Chen: page on-call when live save success is below 99% for two minutes, proven by a staging test, in an upcoming monitoring sprint.',
          explanation:
            'Everything is here except the day. An item with no date is the first to be pushed when a feature needs the week.',
        },
        {
          id: 'ai-save-alert-not-checkable',
          kind: 'flawed',
          flaw: 'not-checkable',
          text: 'Alex Chen: add more dashboards and alerts for Notebooks saves by Monday, May 18.',
          explanation:
            'One new dashboard satisfies it. It does not say what must page, so nobody can check that the gap from 10:19 to 10:26 UTC is closed.',
        },
        {
          id: 'ai-save-alert-person',
          kind: 'flawed',
          flaw: 'fixes-the-person',
          text: 'Kai Nakamura: check the save-error graph every 30 minutes while on call, recorded in the on-call log, from Monday, May 18.',
          explanation:
            'It makes a person into the alert. It lasts until the first busy shift, and it would have caught this outage no sooner than Support did.',
        },
      ],
    },
    {
      id: 'ai-drain-runbook',
      draftText: 'Update the runbook.',
      whyVague: 'Which runbook, with what, by whom? One changed word would satisfy it.',
      title: 'Runbook: cancel and re-queue exports',
      costDays: 1,
      dueDay: 8,
      candidates: [
        {
          id: 'ai-drain-runbook-good',
          kind: 'good',
          text: 'Kai Nakamura: write the runbook page for canceling and re-queuing exports, with the commands the database on-call used. Done when an engineer who was not in INC-204 follows it in staging without asking anyone. Due Friday, May 22.',
          explanation:
            'The check is the one that matters for a runbook: someone who was not there can use it.',
        },
        {
          id: 'ai-drain-runbook-no-owner',
          kind: 'flawed',
          flaw: 'no-owner',
          text: '#platform: document how to cancel queued exports, tried in staging by someone who was not in INC-204, by Friday, May 22.',
          explanation:
            'A channel cannot be asked whether it is done. Everyone in it read the item and nobody was given it.',
        },
        {
          id: 'ai-drain-runbook-no-date',
          kind: 'flawed',
          flaw: 'no-date',
          text: 'Kai Nakamura: write the runbook page for canceling and re-queuing exports, tried in staging by an engineer who was not in INC-204, when there is time.',
          explanation:
            'There is never time. The commands are in one person’s scrollback today and will be gone in a month.',
        },
        {
          id: 'ai-drain-runbook-not-checkable',
          kind: 'flawed',
          flaw: 'not-checkable',
          text: 'Kai Nakamura: update the export runbook with the lessons from INC-204 by Friday, May 22.',
          explanation:
            'Any edit counts as done. It does not say what the page must let a reader do.',
        },
      ],
    },
  ],
  proposals: [
    {
      id: 'pr-second-approver',
      title: 'Second approver on every config change',
      summary:
        'Morgan Diaz: require two approvals on every pull request in the config repository. Done when branch protection shows two required reviewers. Proposed at the review; the 4 → 40 change already had one approval, and a second reader is shown the same page as the first.',
      costDays: 1,
    },
    {
      id: 'pr-rewrite-exporter',
      title: 'Rewrite the export service',
      summary:
        'Kai Nakamura: replace the export workers with a new rendering service that has its own database. Done when the old workers are switched off. Proposed at the review as the proper fix; it is three weeks of work.',
      costDays: 15,
    },
  ],
  planIntro:
    'The review was on Tuesday afternoon. From Wednesday, May 13, one engineer’s worth of time is free for follow-up work, so the items are done one after another in the order you rank them. Each sharpened item carries the date it promised.',
  workingDays: [
    'Wednesday, May 13',
    'Thursday, May 14',
    'Friday, May 15',
    'Monday, May 18',
    'Tuesday, May 19',
    'Wednesday, May 20',
    'Thursday, May 21',
    'Friday, May 22',
    'Monday, May 25',
    'Tuesday, May 26',
    'Wednesday, May 27',
    'Thursday, May 28',
    'Friday, May 29',
  ],
  exposures: [
    {
      id: 'exam-week-exports',
      afterDay: 3,
      label: 'Monday, May 18',
      title: 'Exam week opens with 2,300 notebooks waiting to export',
      preventedBy: ['ai-pool-cap'],
      shortenedBy: ['ai-save-alert'],
      slowMinutes: [31, 38],
      fastMinutes: [14, 18],
      preventedDetail:
        'The export queue was back, and so was the reason for the first change: the limit was raised to 20 to clear it. Exports filled their own 24 connections and went no further, and live saves never dipped.',
      recurredDetail:
        'The export queue was back, and so was the reason for the first change: the limit was raised to 20, half the shared pool, to clear it. Exam-week saves needed more than the other half and failed for {minutes} minutes before Support reported it.',
      shortenedDetail:
        'The export queue was back, and the limit was raised to 20, half the shared pool, to clear it. Exam-week saves needed more than the other half. The new alert paged within two minutes and saves still failed for {minutes} minutes: an alert shortens an outage and does not prevent one.',
    },
    {
      id: 'another-limit',
      afterDay: 9,
      label: 'Tuesday, May 26',
      title: 'A different limit goes through the same pipeline',
      preventedBy: ['ai-config-guardrails'],
      shortenedBy: ['ai-save-alert'],
      slowMinutes: [24, 30],
      fastMinutes: [9, 13],
      preventedDetail:
        'A pull request raised the search indexer’s worker limit from 8 to 80. Its check failed, naming the connections that value would take from the pool, and it never reached a region.',
      recurredDetail:
        'A pull request raised the search indexer’s worker limit from 8 to 80, was approved, and synced to every region at once. Indexers share the saves pool too, and saves failed for {minutes} minutes. A different setting and a different engineer met the same conditions.',
      shortenedDetail:
        'A pull request raised the search indexer’s worker limit from 8 to 80, was approved, and synced to every region at once. The save alert paged within two minutes and saves failed for {minutes} minutes. A different setting and a different engineer met the same conditions.',
    },
  ],
}
