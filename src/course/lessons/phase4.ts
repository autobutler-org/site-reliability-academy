import type { RubricItem, SimulationLesson } from '../types'
import INCIDENT_COMMAND_AND_COMMS_BRIEF from './briefs/incident-command-and-comms.md?raw'
import INCIDENT_COMMAND_AND_COMMS_NOTES from './notes/incident-command-and-comms.md?raw'
import POSTMORTEM_CONTRIBUTING_FACTORS_BRIEF from './briefs/postmortem-contributing-factors.md?raw'
import POSTMORTEM_CONTRIBUTING_FACTORS_NOTES from './notes/postmortem-contributing-factors.md?raw'

/** The nine checks of docs/rubrics/status-updates.md, in its order. */
export const STATUS_UPDATES_RUBRIC: readonly RubricItem[] = [
  {
    id: 'impact-in-customer-words',
    check: 'Does each of the three updates say what customers cannot do, and since when?',
    yesWhen:
      'Each names the action that fails ("cannot save changes") and a start time, and none names an internal part such as a connection pool, a worker or a deploy tool.',
  },
  {
    id: 'safe-and-what-to-do',
    check:
      'Does each update sent during the outage say what is safe and what customers should do now?',
    yesWhen:
      'The first two updates each say that saved notebooks are intact and give the one instruction that protects unsaved work: keep the tab open.',
  },
  {
    id: 'only-confirmed-facts',
    check: 'Is everything in each update something that was confirmed at the time it was sent?',
    yesWhen:
      'The 10:28 update names no cause, no update before the last gives a time for recovery, and nothing in any of them is a guess.',
  },
  {
    id: 'next-update-kept',
    check:
      'Does each update before the last give a clock time for the next one, and is that time kept?',
    yesWhen:
      'The first two updates each end with "next update by" and a time in UTC, and the update that follows is dated at or before it.',
  },
  {
    id: 'blameless-close',
    check:
      'Does the last update say when it started and ended, why, and what happens next, without naming anyone?',
    yesWhen:
      'It gives both times, the cause in words a teacher would use, that no saved work was lost, and one follow-up with a date or an event, and it names no engineer, team or customer.',
  },
  {
    id: 'handoff-state-now',
    check: 'Does the handoff note open with the state of the incident right now?',
    yesWhen:
      'Its first lines give the severity, what customers see at 11:06 UTC, and whether the incident is mitigated or resolved.',
  },
  {
    id: 'handoff-done-with-times',
    check: 'Does the note list what was done and decided, each with its time?',
    yesWhen:
      'The severity call, the role assignments, the revert, the escalation and the recovery are each one line with a time, in order.',
  },
  {
    id: 'handoff-open-items-owned',
    check: 'Does every open item have one named owner and a time to check it?',
    yesWhen:
      'The recovery watch, the Resolved update, Maplewood’s export and the postmortem each have a person’s name and a time or date beside them.',
  },
  {
    id: 'handoff-command-named',
    check: 'Does the note say who holds each role now and who has command once it is accepted?',
    yesWhen:
      'It names the operations lead, communications lead, customer liaison and scribe, names the incoming commander, and says command passes when they acknowledge it.',
  },
]

export const INCIDENT_COMMAND_AND_COMMS: SimulationLesson = {
  id: 'incident-command-and-comms',
  title: 'Incident command and status updates',
  summary:
    'Play one Inkwell outage twice: as incident commander, where every decision is about running the incident and none is about fixing it, then as communications lead, choosing three status updates against the clock. Leave with three status updates and a handoff note you wrote yourself.',
  brief: INCIDENT_COMMAND_AND_COMMS_BRIEF,
  notes: INCIDENT_COMMAND_AND_COMMS_NOTES,
  do: {
    kind: 'simulation',
    tool: 'wheel',
    scenario: 'notebooks-export-command',
    summary:
      'Play INC-204 as incident commander until you reach the goal, then as communications lead. The clock runs while you read, and Pause stops it. To pair up, have someone play Reliability for Everyone module 6, “In the incident room”, which is this same incident from the customer liaison’s seat, and compare what you each did at 10:34 UTC.',
  },
  check: [
    {
      id: 'severity-from-impact',
      text: 'Declare a severity from what customers cannot do, how many of them and whether their data is at risk, and say why neither a calm dashboard nor one red graph decides it',
      from: 'notebooks-export-command/commander-declare-sev2',
    },
    {
      id: 'why-commander-does-not-debug',
      text: 'Explain why the incident commander does not debug, even when they know the system best, by naming what stopped happening in the room when the commander opened the database console',
      from: 'notebooks-export-command/commander-debug-alone',
    },
    {
      id: 'roles-and-the-scribe',
      text: 'Name the roles a commander assigns (operations, communications, customer liaison, scribe), what each owns, and what the scribe’s timeline is used for after the incident',
      from: 'notebooks-export-command/commander-assign-roles',
    },
    {
      id: 'when-to-escalate',
      text: 'Say what you heard in the room that meant it was time to page someone else, and why escalating then cost less than letting the responder try',
      from: 'notebooks-export-command/commander-page-database-oncall',
    },
    {
      id: 'handoff-is-accepted',
      text: 'Say what a handoff note has to contain for someone who was not in the room, and when command has actually passed',
      from: 'notebooks-export-command/commander-handoff-written',
    },
    {
      id: 'why-next-update-not-eta',
      text: 'Explain why a status update promises the time of the next update and not the time of the fix, and what a useful update says when nothing has changed',
      from: 'notebooks-export-command/comms-progress-plain',
    },
  ],
  keep: {
    title: 'Three status updates and a handoff note',
    description:
      'Away from this page, on paper or in a text file, write four things for INC-204, the incident you just played, using the forms in the notes above: the status updates for 10:28, 10:44 and 11:06 UTC, and the handoff note the commander gives Alex at 11:06 UTC. In the simulation you chose the updates; here you write them, from memory and your notes, in your own words. Then score them against the nine checks below: the first five are for the status updates and the last four for the handoff note. There is no pass mark: each "no" names what to add. The same roles come back on a real drill with the local lab, which is not part of this Keep.',
    rubric: STATUS_UPDATES_RUBRIC,
  },
  reading: [
    {
      title: 'Site Reliability Engineering, chapter 14: Managing Incidents',
      href: 'https://sre.google/sre-book/managing-incidents/',
      note: 'an unmanaged incident and the same one managed, side by side: read it for what each role is allowed to ignore',
    },
    {
      title: 'The Site Reliability Workbook, chapter 9: Incident Response',
      href: 'https://sre.google/workbook/incident-response/',
      note: 'four real incidents and what each taught about declaring early, handing off and keeping one commander',
    },
    {
      title: 'PagerDuty Incident Response: Incident Commander',
      href: 'https://docs.pagerduty.com/ops-guides/incident-response-guide/incident-commander',
      note: 'a public incident-command guide: what a commander says out loud, how they delegate, and how command is handed over',
    },
    {
      title: 'PagerDuty Incident Response: Scribe',
      href: 'https://docs.pagerduty.com/ops-guides/incident-response-guide/scribe',
      note: 'what goes in the timeline while the incident is running, for the role this week asks you to assign and not to play',
    },
  ],
}

/** The eight checks of docs/rubrics/postmortem.md, in its order. */
export const POSTMORTEM_RUBRIC: readonly RubricItem[] = [
  {
    id: 'impact-in-customer-terms',
    check: 'Does it say what customers could not do, how many of them, and for how long?',
    yesWhen:
      'The summary or impact section names the action that failed in the customer’s words, a count or share of customers, a start and an end time, and what was and was not lost. No internal part stands in for the impact.',
  },
  {
    id: 'timeline-with-times',
    check: 'Does every timeline entry have a time, from the first effect on customers to recovery?',
    yesWhen:
      'Each entry starts with a clock time and a time zone is stated. The entries include when it started, when and how it was detected, when it was declared, each mitigation tried, and when it ended.',
  },
  {
    id: 'factors-not-one-cause',
    check:
      'Does it name a trigger and at least three contributing factors, with no single root cause?',
    yesWhen:
      'The trigger is one event, stated with why it made sense at the time. At least three separate conditions are listed that were true before the trigger, and between them they cover what made it possible and what made it last as long as it did.',
  },
  {
    id: 'no-sentence-blames',
    check: 'Is there no sentence that blames a person, a team or a customer?',
    yesWhen:
      'No sentence says or implies "should have", "failed to", "forgot", "careless" or "human error". People are named only with what they did, saw or decided, and a customer using the product is never the cause.',
  },
  {
    id: 'what-went-well',
    check: 'Does it say what went well, specifically?',
    yesWhen:
      'At least two things are listed that shortened the incident or limited the harm, each concrete enough to repeat on purpose. Anything that was luck is labeled as luck.',
  },
  {
    id: 'action-items-owned',
    check: 'Does every action item have exactly one named owner?',
    yesWhen:
      'Each item begins with one person’s name. None is owned by a team, a channel, "we" or "engineering".',
  },
  {
    id: 'action-items-dated',
    check: 'Does every action item have a date?',
    yesWhen:
      'Each item carries a calendar date, and the items that prevent a repeat are dated before the next time the same conditions will be met.',
  },
  {
    id: 'action-items-checkable',
    check: 'Could someone other than the owner tell that each action item is done?',
    yesWhen:
      'Each item says "done when" and names something to look at or run: a test that fails today, a page that fires, a person who was not there following the runbook. Each names the contributing factor it changes, and none changes only a person.',
  },
]

const POSTMORTEM_SUBJECT = 'Write the postmortem for one of your week 15 drills.'

/** Week 15's drills run on the local lab (epic #7). Set this to '' once they exist. */
const POSTMORTEM_SUBJECT_UNTIL_THE_LAB =
  ' Until the local lab ships, week 15 has no drills to write about: write it for INC-204, the incident you commanded in week 16, from the run you played and the notes you took.'

export const POSTMORTEM_CONTRIBUTING_FACTORS: SimulationLesson = {
  id: 'postmortem-contributing-factors',
  title: 'Postmortems: contributing factors and action items that get done',
  summary:
    'Read four real public write-ups against three questions, then take the first draft of INC-204’s postmortem through review: rewrite the timeline entries that blame, replace its one-line root cause with contributing factors, and turn "improve monitoring" into action items someone can finish. Leave with a postmortem you wrote yourself.',
  brief: POSTMORTEM_CONTRIBUTING_FACTORS_BRIEF,
  notes: POSTMORTEM_CONTRIBUTING_FACTORS_NOTES,
  do: {
    kind: 'simulation',
    tool: 'postmortem',
    scenario: 'notebooks-export-review',
    summary:
      'Do the reading club in the notes above first. Then review the first draft of the INC-204 postmortem in three parts: the blame, the contributing factors, and the action items. Each part can be checked as often as you like.',
  },
  check: [
    {
      id: 'naming-is-not-blaming',
      text: 'Tell a sentence that blames a person from one that only names them, and say what a timeline entry keeps about a person and what it leaves out',
      from: 'notebooks-export-review/tl-5',
    },
    {
      id: 'rewrite-keeps-the-facts',
      text: 'Rewrite a blaming timeline entry so that every time and number survives, and say what a passive rewrite and a moved blame each get wrong',
      from: 'notebooks-export-review/passive-hides-fact',
    },
    {
      id: 'why-human-error-starts',
      text: 'Explain why "human error" is where an investigation starts and not where it ends, using what the author and the reviewer of the 4 → 40 change were shown',
      from: 'notebooks-export-review/human-error',
    },
    {
      id: 'trigger-and-factors',
      text: 'Tell the trigger of an incident from its contributing factors, and say what is still true the next morning if only the trigger is fixed',
      from: 'notebooks-export-review/single-root-cause',
    },
    {
      id: 'owner-date-check',
      text: 'Turn "improve monitoring" into an action item with one owner, a date and a check someone else can run, and say why an item that retrains a person fails even with all three',
      from: 'notebooks-export-review/ai-save-alert',
    },
    {
      id: 'why-rank-by-next-exposure',
      text: 'Explain why the item that prevents the nearest repeat is ranked ahead of one that only shortens it, and ahead of the rewrite that would fix it properly',
      from: 'notebooks-export-review/exam-week-exports',
    },
  ],
  keep: {
    title: 'A postmortem',
    description: `Away from this page, on paper or in a text file, write a postmortem using the form in the notes above. ${POSTMORTEM_SUBJECT}${POSTMORTEM_SUBJECT_UNTIL_THE_LAB} The draft you reviewed in the exercise is not yours to copy: write your own timeline, your own contributing factors and your own action items, in your own words. Then score it against the eight checks below. There is no pass mark: each "no" names what to add.`,
    rubric: POSTMORTEM_RUBRIC,
  },
  reading: [
    {
      title: 'Amazon: Summary of the Amazon S3 Service Disruption in the Northern Virginia Region',
      href: 'https://aws.amazon.com/message/41926/',
      note: 'reading club: a mistyped command in the first paragraph, and a write-up that keeps going past it',
    },
    {
      title: 'FAA: statements on the NOTAM system outage',
      href: 'https://www.faa.gov/newsroom/faa-notam-statement',
      note: 'reading club: a public account that gives a person’s action as the cause and stops there',
    },
    {
      title: 'Cloudflare: outage on December 5, 2025',
      href: 'https://blog.cloudflare.com/5-december-2025-outage/',
      note: 'reading club: a repeat incident, written by a company that says its earlier action items were not finished',
    },
    {
      title: 'NASA: Mars Climate Orbiter Mishap Investigation Board, Phase I report (PDF)',
      href: 'https://llis.nasa.gov/llis_lib/pdf/1009464main1_0641-mr.pdf',
      note: 'reading club, from outside software operations: one root cause and eight contributing causes, side by side',
    },
    {
      title: 'Site Reliability Engineering, chapter 15: Postmortem Culture: Learning from Failure',
      href: 'https://sre.google/sre-book/postmortem-culture/',
      note: 'what blameless means and when a postmortem is owed; read its example alongside your own',
    },
    {
      title: 'The Site Reliability Workbook, chapter 10: Postmortem Culture: Learning from Failure',
      href: 'https://sre.google/workbook/postmortem-culture/',
      note: 'a bad postmortem and a good one for the same incident, taken apart line by line',
    },
    {
      title: 'The Howie Guide to post-incident investigations',
      href: 'https://docs.pagerduty.com/ops-guides/howie-guide',
      note: 'how to investigate before you write: who to talk to, what to ask, and how to find what people were looking at',
    },
    {
      title: 'John Allspaw: The Infinite Hows (or, the Dangers of the Five Whys)',
      href: 'https://www.kitchensoap.com/2014/11/14/the-infinite-hows-or-the-dangers-of-the-five-whys/',
      note: 'the argument against a single root cause, and for asking "how" where you were about to ask "why"',
    },
  ],
}

export const PHASE_4_LESSONS = [INCIDENT_COMMAND_AND_COMMS, POSTMORTEM_CONTRIBUTING_FACTORS]
