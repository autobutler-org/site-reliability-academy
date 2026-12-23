import type { RubricItem, SimulationLesson } from '../types'
import INCIDENT_COMMAND_AND_COMMS_BRIEF from './briefs/incident-command-and-comms.md?raw'
import INCIDENT_COMMAND_AND_COMMS_NOTES from './notes/incident-command-and-comms.md?raw'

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

export const PHASE_4_LESSONS = [INCIDENT_COMMAND_AND_COMMS]
