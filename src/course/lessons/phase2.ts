import type { TerminalLesson } from '../types'

export const LINUX_FILES_AND_LOGS: TerminalLesson = {
  id: 'linux-files-and-logs',
  title: 'Files and logs, on call',
  summary:
    'Find the config a service really loads, read rotated logs to see what broke, follow one request across services, and fix one bad line without undoing the rest.',
  do: {
    kind: 'terminal',
    missions: ['config-hunt', 'log-what-broke', 'log-one-request', 'config-bad-line'],
    summary:
      'Four messages from the team, each answered in a terminal. Type real commands: the goal checks what you leave behind, not what you typed, so any way that works counts. The terminal is a simulated shell in your browser. It has no editor, so `sed -i` changes a line. Each mission is a box seeded for you; leaving the page starts fresh boxes.',
  },
  check: [
    {
      id: 'which-config',
      text: "Find the file a service actually loads, and say why `find` alone can't tell you",
      from: 'config-hunt/goal',
    },
    {
      id: 'rotated-logs',
      text: 'Search rotated and compressed logs together for one window of time',
      from: 'log-what-broke/goal',
    },
    {
      id: 'common-is-not-cause',
      text: "Explain why the most common error isn't necessarily the one that broke things",
      from: 'log-what-broke/goal',
    },
    {
      id: 'follow-one-request',
      text: "Follow one request ID through several services' logs to the one that failed it",
      from: 'log-one-request/goal',
    },
    {
      id: 'one-line-not-the-file',
      text: "Put back one bad line without undoing the change around it, and say why copying the backup back isn't the fix",
      from: 'config-bad-line/goal',
    },
  ],
}

export const PHASE_2_LESSONS = [LINUX_FILES_AND_LOGS]
