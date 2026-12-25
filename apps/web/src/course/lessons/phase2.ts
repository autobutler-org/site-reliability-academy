import type { RubricItem, SimulationLesson, TerminalLesson } from '../types'
import FOLLOW_THE_PACKET_BRIEF from './briefs/follow-the-packet.md?raw'
import LINUX_FILES_AND_LOGS_BRIEF from './briefs/linux-files-and-logs.md?raw'
import FOLLOW_THE_PACKET_NOTES from './notes/follow-the-packet.md?raw'

export const LINUX_FILES_AND_LOGS: TerminalLesson = {
  id: 'linux-files-and-logs',
  title: 'Files and logs, on call',
  summary:
    'Find the config a service really loads, read rotated logs to see what broke, follow one request across services, and fix one bad line without undoing the rest.',
  brief: LINUX_FILES_AND_LOGS_BRIEF,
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

/** The nine checks of docs/rubrics/request-path-diagram.md, in its order. */
export const REQUEST_PATH_RUBRIC: readonly RubricItem[] = [
  {
    id: 'every-hop',
    check: 'Does it show every hop, in order, from the browser to the database?',
    yesWhen:
      'DNS is drawn as a lookup the browser makes before connecting (not a box the request passes through), then the edge, the load balancer, `web`, and `search`, `billing` and the database behind `web`, with `billing` calling the database too.',
  },
  {
    id: 'protocol-port',
    check: 'Does every arrow name its protocol, with the port where the path fixes one?',
    yesWhen:
      'Every arrow has a protocol, and the four fixed ports are on their arrows: DNS on UDP 53, HTTPS on TCP 443, HTTP to `web` on TCP 8080, the database on TCP 5432.',
  },
  {
    id: 'tls-ends',
    check: 'Does it show where TLS ends?',
    yesWhen:
      "The public certificate's TLS is marked as ending at the edge, and the diagram says what happens between the edge and the load balancer (a second TLS connection, ending at the load balancer) and that it's plain HTTP after that.",
  },
  {
    id: 'timeouts',
    check: 'Does it show where each timeout sits, with its value, and whether they nest?',
    yesWhen:
      "The edge (60 s), load balancer (120 s), search (1 s) and billing (5 s) timeouts are on the calls they bound, and the diagram flags any caller that waits less than the call behind it, and any call whose timeout isn't known.",
  },
  {
    id: 'health-check',
    check: 'Does it show the health check?',
    yesWhen:
      "The load balancer's check is drawn from the load balancer to `web`, with what it asks (`GET /healthz`) and how often (every 10 s).",
  },
  {
    id: 'shared-by',
    check: 'Does it say what each hop is shared by?',
    yesWhen:
      "Each hop says whether every request crosses it or which requests or users do (one user, a resolver's users, a region, every uncached request, search only, checkout only).",
  },
  {
    id: 'failure-per-hop',
    check: 'Does each hop name one failure and the symptom that gives it away?',
    yesWhen:
      'All nine hops (`client`, `dns`, `tls`, `edge`, `lb`, `web`, `search`, `billing`, `database`) have a failure and the evidence that separates it from its neighbors.',
  },
  {
    id: 'how-to-look',
    check: "Does each hop say how you'd look at it?",
    yesWhen:
      '`dig` for DNS, `openssl s_client` for TLS, response headers for the edge, the target list for the load balancer, a dashboard, log or "where the time went" for the rest.',
  },
  {
    id: 'one-request-traced',
    check: 'Is one kind of request followed hop by hop?',
    yesWhen:
      'One request (checkout is the richest) is numbered through every hop it crosses and back, in order.',
  },
]

export const FOLLOW_THE_PACKET: SimulationLesson = {
  id: 'follow-the-packet',
  title: 'Follow the packet',
  summary:
    "Ten things go wrong with Inkwell. From what an on-call person gets (tickets, dashboards, logs and three commands) say where on the request's path each one broke, and what broke there. Then draw the path.",
  brief: FOLLOW_THE_PACKET_BRIEF,
  notes: FOLLOW_THE_PACKET_NOTES,
  do: {
    kind: 'simulation',
    tool: 'path',
    scenario: 'follow-the-packet',
    summary:
      'Ten scenarios, easy to hard, three to five minutes each. Open what you want to look at, then place the failure on a hop and say what failed there. A wrong placement costs nothing and tells you why. There is no clock. Your place in the scenarios is kept while this page is open and starts over when you leave it, so pick up from any scenario in the list.',
  },
  check: [
    {
      id: 'who-made-the-error',
      text: 'Tell which hop wrote an error from the page and its `server` header, and say why that comes before reading what the error says',
      from: 'follow-the-packet/team-plan-errors',
    },
    {
      id: 'missing-or-failing',
      text: 'Tell missing traffic from failing traffic, and explain why an error-rate graph only shows one of them',
      from: 'follow-the-packet/site-fading-out',
    },
    {
      id: 'where-tls-ends',
      text: "Read a certificate's name and dates with `openssl s_client`, and say where TLS ends on Inkwell's path",
      from: 'follow-the-packet/not-private',
    },
    {
      id: 'same-duration-is-a-timeout',
      text: "Spot a timeout from failures that all last the same time, and explain why a caller's timeout has to allow for the work behind it",
      from: 'follow-the-packet/big-exports-fail',
    },
    {
      id: 'where-the-time-goes',
      text: 'Find where a slow request spends its time, not where the slowness is noticed, and say what several slow things share',
      from: 'follow-the-packet/everything-writes-slowly',
    },
    {
      id: 'draw-the-path',
      text: 'Draw a request path from the browser to the database, with a protocol, a port and a timeout on each arrow',
      from: 'follow-the-packet/keep',
    },
  ],
  keep: {
    title: 'A request-path diagram',
    description:
      'Draw Inkwell\'s request path from memory and your notes, on paper or in any drawing tool: every hop from the browser to the database. Then score it against the nine checks below. There is no pass mark: each "no" names what to add, and the diagram is finished when all nine are yes. A diagram drawn from memory that misses a few, then fixed from your notes, is the exercise working.',
    rubric: REQUEST_PATH_RUBRIC,
  },
}

export const PHASE_2_LESSONS = [LINUX_FILES_AND_LOGS, FOLLOW_THE_PACKET]
