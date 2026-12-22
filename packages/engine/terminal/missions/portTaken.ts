import { commandOf, linuxSetup, listenersOf, processesOf } from '../linux'
import { chooser, fact } from '../seeding'
import type { GoalPart, Mission, Observed, Seeded } from '../types'

const PORT = 8080
const CULPRITS = ['release', 'socat', 'nc'] as const
const DECOYS = [
  { id: 'admin', port: 8000, what: 'The admin page' },
  { id: 'metrics', port: 18080, what: 'The metrics exporter' },
] as const

const releaseDir = (seeded: Seeded) => `/srv/search/releases/${fact(seeded, 'new')}`

function holders(observed: Observed, port: number) {
  const processes = processesOf(observed, 'processes')
  return listenersOf(observed, 'listeners')
    .filter((listener) => listener.port === port)
    .map((listener) => ({
      pid: listener.pid,
      process: processes.find((process) => process.pid === listener.pid),
    }))
}

const wrongHolders = (seeded: Seeded, observed: Observed) =>
  holders(observed, PORT).filter((holder) => holder.process?.cwd !== releaseDir(seeded))

export const PORT_TAKEN: Mission = {
  id: 'port-taken',
  runtime: 'linux',
  title: "Who's holding the port",
  situation: [
    {
      from: 'Alex',
      text: 'The new search release ({{new}}) won’t start: `Address already in use` on 8080. `/srv/search/current` points at it and `rc-service search start` is how it starts. Can you get it running?',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const culprit = c.pick('culprit', CULPRITS)
    const patch = c.int('patch', 1, 8)
    const month = c.int('month', 10, 12)
    const facts = { culprit, old: `2026.${month}.${patch}`, new: `2026.${month}.${patch + 1}` }
    return { seed, facts, setup: linuxSetup('port-taken', facts) }
  },

  probes: () => ({ listeners: { kind: 'listeners' }, processes: { kind: 'processes' } }),

  goal(seeded: Seeded, observed: Observed): readonly GoalPart[] {
    const on8080 = holders(observed, PORT)
    const wrong = wrongHolders(seeded, observed)[0]
    const serving = on8080.length > 0 && !wrong
    return [
      {
        id: 'search',
        met: serving,
        text: serving
          ? `Release ${fact(seeded, 'new')} of \`search\` is listening on 8080.`
          : wrong
            ? `8080 is held by \`${wrong.process ? commandOf(wrong.process) : 'something'}\` (pid ${wrong.pid}), which isn’t the release in \`/srv/search/current\`.`
            : 'Nothing is listening on 8080 yet.',
      },
      ...DECOYS.map(({ id, port, what }) => {
        const up = holders(observed, port).length > 0
        return {
          id,
          met: up,
          text: up
            ? `${what} is still up on ${port}.`
            : `${what} on ${port} is down. It wasn’t in the way.`,
        }
      }),
    ]
  },

  hints: [
    'Something already has 8080. Which process, and is it one we want?',
    '`ss -ltnp` shows the process behind each listening port.',
  ],

  solution: [
    {
      look: () => 'ss -ltnp',
      act: (s, o) => `kill ${wrongHolders(s, o)[0]?.pid ?? '<pid>'}`,
      done: (s, o) => wrongHolders(s, o).length === 0,
      why: {
        look: 'ss -ltnp lists every listening TCP port with the process that holds it',
        act: 'the process on 8080 is not the release we want; ask it to stop',
      },
    },
    {
      look: () => 'rc-service search status',
      act: () => 'rc-service search start',
      done: (s, o) => holders(o, PORT).length > 0 && wrongHolders(s, o).length === 0,
      why: {
        look: 'is the search service up now that the port is free?',
        act: 'start the release /srv/search/current points at',
      },
    },
  ],
}
