import { describe, expect, it } from 'vitest'

import { HOME, isDone, nextSuggestion, type Mission, type Seeded } from '@sra/engine/terminal'
import { CONFIG_BAD_LINE, SHELL_MISSIONS } from '@sra/engine/terminal/missions'
import type { TerminalLike } from './runtime'
import { createShellRuntime, type ShellRuntime } from './shellRuntime'

const SEEDS = [1, 2, 3, 1234, 99991]

interface FakeTerminal extends TerminalLike {
  readonly output: () => string
  readonly type: (data: string) => void
  readonly enter: (keys: string) => Promise<void>
}

function fakeTerminal(): FakeTerminal {
  let output = ''
  let listener: ((data: string) => void) | undefined
  let prompted: (() => void) | undefined
  const type = (data: string) => listener?.(data)
  return {
    cols: 80,
    rows: 24,
    output: () => output,
    write: (data) => {
      output += data
      if (output.endsWith('$ ')) prompted?.()
    },
    onData: (next) => {
      listener = next
      return { dispose: () => (listener = undefined) }
    },
    type,
    enter: (keys) =>
      new Promise<void>((resolve) => {
        prompted = resolve
        type(keys)
      }),
  }
}

const box = (files: Record<string, string>): Seeded => ({
  seed: 1,
  facts: {},
  setup: { runtime: 'shell', files, gzip: [] },
})

async function goalOf(mission: Mission, runtime: ShellRuntime, seed: number) {
  const seeded = mission.seed(seed)
  return mission.goal(seeded, await runtime.probe(mission.probes(seeded)))
}

describe('the shell wrapper', () => {
  it('keeps the directory and environment between commands', async () => {
    const runtime = createShellRuntime()
    await runtime.start(box({ '/srv/a/x.txt': 'hi\n' }))
    expect((await runtime.exec('pwd')).stdout).toBe(`${HOME}\n`)
    await runtime.exec('cd /srv/a')
    expect(runtime.cwd()).toBe('/srv/a')
    expect((await runtime.exec('cat x.txt')).stdout).toBe('hi\n')
    await runtime.exec('export TEAM=sre')
    expect((await runtime.exec('echo $TEAM')).stdout).toBe('sre\n')
    expect((await runtime.exec('cd ~ && pwd')).stdout).toBe(`${HOME}\n`)
  })

  it('reset throws away what the learner did', async () => {
    const runtime = createShellRuntime()
    await runtime.start(box({ '/srv/a': 'a\n' }))
    await runtime.exec('rm /srv/a; cd /tmp')
    await runtime.reset()
    expect((await runtime.exec('cat /srv/a')).stdout).toBe('a\n')
    expect(runtime.cwd()).toBe(HOME)
  })

  it('answers file and dir probes, and refuses the ones it has no state for', async () => {
    const runtime = createShellRuntime()
    await runtime.start(box({ '/d/a': 'abc' }))
    const observed = await runtime.probe({
      a: { kind: 'file', path: '/d/a' },
      missing: { kind: 'file', path: '/d/nope' },
      dir: { kind: 'dir', path: '/d' },
      notDir: { kind: 'dir', path: '/d/a' },
    })
    expect(observed.a).toMatchObject({ kind: 'file', exists: true, size: 3, content: 'abc' })
    expect(observed.missing).toEqual({ kind: 'file', exists: false })
    expect(observed.dir).toMatchObject({
      exists: true,
      entries: [{ name: 'a', type: 'file', size: 3 }],
    })
    expect(observed.notDir).toMatchObject({ exists: false })
    await expect(runtime.probe({ p: { kind: 'processes' } })).rejects.toThrow('processes')
  })
})

describe('gzip, gunzip and zcat', () => {
  it('round-trip a file, and read one with zcat or through a pipe', async () => {
    const runtime = createShellRuntime()
    await runtime.start(box({ '/l/app.log': 'one\ntwo\n' }))
    await runtime.exec('gzip /l/app.log')
    expect((await runtime.exec('ls /l')).stdout).toBe('app.log.gz\n')
    expect((await runtime.exec('zcat /l/app.log.gz | grep two')).stdout).toBe('two\n')
    expect((await runtime.exec('cat /l/app.log.gz | gunzip | wc -l')).stdout.trim()).toBe('2')
    expect((await runtime.exec('gzip -dc /l/app.log.gz')).stdout).toBe('one\ntwo\n')
    await runtime.exec('cd /l && gunzip -k app.log.gz')
    expect((await runtime.exec('ls')).stdout).toBe('app.log\napp.log.gz\n')
  })

  it('say what went wrong', async () => {
    const runtime = createShellRuntime()
    await runtime.start(box({ '/plain.txt': 'x' }))
    expect((await runtime.exec('zcat /plain.txt')).stderr).toContain('not in gzip format')
    expect((await runtime.exec('zcat /nope.gz')).stderr).toContain('No such file')
    expect((await runtime.exec('gunzip /plain.txt')).stderr).toContain('unknown suffix')
    expect((await runtime.exec('gzip -z /plain.txt')).exitCode).toBe(1)
  })
})

for (const mission of SHELL_MISSIONS) {
  describe(`${mission.id} in a real shell`, () => {
    it('seeding alone does not meet the goal; seeding plus the reference solution does', async () => {
      for (const seed of SEEDS) {
        const runtime = createShellRuntime()
        const seeded = mission.seed(seed)
        await runtime.start(seeded)
        expect(isDone(await goalOf(mission, runtime, seed)), `seed ${seed}, seeded`).toBe(false)
        for (const step of mission.solution) {
          const observed = await runtime.probe(mission.probes(seeded))
          await runtime.exec(step.look(seeded, observed))
          if (step.act) {
            const result = await runtime.exec(step.act(seeded, observed))
            expect(result.stderr, step.act(seeded, observed)).toBe('')
          }
        }
        expect(await goalOf(mission, runtime, seed), `seed ${seed}, solved`).toSatisfy(isDone)
      }
    })

    it('Show me and Enter, pressed over and over, solve it and then stop', async () => {
      for (const seed of SEEDS) {
        const runtime = createShellRuntime()
        const term = fakeTerminal()
        const seeded = mission.seed(seed)
        await runtime.start(seeded)
        runtime.attach(term)
        const shown = new Set<string>()
        for (let press = 0; press < 10; press++) {
          const observed = await runtime.probe(mission.probes(seeded))
          const suggestion = nextSuggestion(mission, seeded, observed, shown)
          if (!suggestion) break
          shown.add(suggestion.key)
          runtime.suggest(suggestion.comment, suggestion.command)
          await term.enter('\r')
        }
        const goal = await goalOf(mission, runtime, seed)
        expect(goal, `seed ${seed}\n${term.output()}`).toSatisfy(isDone)
        expect(term.output()).toContain('# ')
        expect(term.output()).not.toContain('command not found')
      }
    })
  })
}

describe('a recipe that fails in a real shell', () => {
  it('config-bad-line: copying the backup over the live file loses the version bump', async () => {
    const runtime = createShellRuntime()
    await runtime.start(CONFIG_BAD_LINE.seed(5))
    await runtime.exec('cp /srv/backup/web.conf /etc/inkwell/web.conf')
    const goal = await goalOf(CONFIG_BAD_LINE, runtime, 5)
    expect(goal.find((part) => part.id === 'version')?.met).toBe(false)
  })
})

describe('the terminal', () => {
  it('runs typed lines, recalls history, and shows the directory in the prompt', async () => {
    let checks = 0
    const runtime = createShellRuntime(() => void checks++)
    const term = fakeTerminal()
    await runtime.start(box({ '/srv/x': 'x\n' }))
    runtime.attach(term)
    expect(term.output()).toContain('~')
    const run = (keys: string) => term.enter(keys)
    await run('cd /srv\r')
    expect(checks).toBe(1)
    expect(term.output()).toContain('/srv\x1b[0m$ ')
    await run('echo hello\r')
    expect(term.output()).toContain('hello\r\n')
    await run('\x1b[A\r')
    expect(term.output().match(/hello\r\n/g)).toHaveLength(2)
    term.type('nonsense\x03')
    expect(term.output()).toContain('^C')
  })
})
