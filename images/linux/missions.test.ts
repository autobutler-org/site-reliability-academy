import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { isDone, nextSuggestion, type Mission, type Seeded } from '@sra/engine/terminal'
import {
  DISK_FULL,
  DISK_STILL_FULL,
  LINUX_MISSIONS,
  PORT_TAKEN,
  RELOAD_WITHOUT_RESTART,
  RUNAWAY_JOB,
  TOO_MANY_OPEN_FILES,
} from '@sra/engine/terminal/missions'
import {
  createLinuxRuntime,
  type LinuxHost,
  type LinuxRuntime,
} from '../../src/features/terminal/linuxRuntime'
import type { TerminalLike } from '../../src/features/terminal/runtime'
import { bootV86 } from '../../src/features/terminal/v86Box'

const SNAPSHOTS = resolve(import.meta.dirname, 'build/snapshots')
const WASM = createRequire(import.meta.url).resolve('v86/build/v86.wasm')

const host: LinuxHost = {
  snapshot: (name) => {
    const file = resolve(SNAPSHOTS, `${name}.bin.zst`)
    if (!existsSync(file)) throw new Error(`${file} is missing: run \`make build/linux-image\``)
    const bytes = readFileSync(file)
    return Promise.resolve(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
  },
  boot: (snapshot) => bootV86(WASM, snapshot),
}

const timings: Record<string, Record<string, number>> = {}
const timed = async <T>(mission: Mission, what: string, work: () => Promise<T>): Promise<T> => {
  const before = performance.now()
  const result = await work()
  timings[mission.id] = { ...timings[mission.id], [what]: Math.round(performance.now() - before) }
  return result
}

afterAll(() => {
  writeFileSync(resolve(SNAPSHOTS, 'timings.json'), `${JSON.stringify(timings, null, 2)}\n`)
})

function fakeTerminal() {
  let output = ''
  let listener: ((data: string) => void) | undefined
  const term: TerminalLike = {
    cols: 100,
    rows: 16,
    write: (data) => void (output += data),
    onData: (next) => {
      listener = next
      return { dispose: () => (listener = undefined) }
    },
  }
  return { term, output: () => output, type: (data: string) => listener?.(data) }
}

const firstSeed = (mission: Mission, matches: (seeded: Seeded) => boolean): number => {
  const seed = Array.from({ length: 500 }, (_, i) => i + 1).find((n) => matches(mission.seed(n)))
  if (seed === undefined) throw new Error(`no seed of ${mission.id} matches`)
  return seed
}

const variants = (mission: Mission, fact: string, values: readonly string[]) =>
  values.map((value) => firstSeed(mission, (seeded) => seeded.facts[fact] === value))

const SEEDS: Readonly<Record<string, readonly number[]>> = {
  [DISK_FULL.id]: variants(DISK_FULL, 'biggest', ['live', 'rotated', 'dump']),
  [DISK_STILL_FULL.id]: [1],
  [PORT_TAKEN.id]: variants(PORT_TAKEN, 'culprit', ['release', 'socat', 'nc']),
  [RELOAD_WITHOUT_RESTART.id]: [1],
  [RUNAWAY_JOB.id]: [1, 2],
  [TOO_MANY_OPEN_FILES.id]: [1],
}

const goalOf = async (mission: Mission, runtime: LinuxRuntime, seeded: Seeded) =>
  mission.goal(seeded, await runtime.probe(mission.probes(seeded)))

const part = async (mission: Mission, runtime: LinuxRuntime, seeded: Seeded, id: string) =>
  (await goalOf(mission, runtime, seeded)).find((candidate) => candidate.id === id)

async function settled(check: () => Promise<boolean>, attempts = 3): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (await check()) return true
  }
  return false
}

async function eventually(check: () => Promise<boolean>, what: string) {
  if (!(await settled(check, 30))) throw new Error(`never happened: ${what}`)
}

async function started(mission: Mission, seed: number, onCommand?: () => void) {
  const runtime = createLinuxRuntime(host, { onCommand })
  const seeded = mission.seed(seed)
  await runtime.start(seeded)
  return { runtime, seeded }
}

for (const mission of LINUX_MISSIONS) {
  describe(`${mission.id} in a real box`, () => {
    it('seeding alone does not meet the goal; the reference solution does; reset undoes it', async () => {
      for (const seed of SEEDS[mission.id]) {
        const { runtime, seeded } = await timed(mission, 'startMs', () => started(mission, seed))
        const probes = mission.probes(seeded)
        const before = await timed(mission, 'probeMs', () => goalOf(mission, runtime, seeded))
        expect(isDone(before), `seed ${seed}, seeded`).toBe(false)

        for (const step of mission.solution) {
          for (let turn = 0; turn < 4; turn++) {
            const observed = await runtime.probe(probes)
            if (step.done(seeded, observed)) break
            await runtime.run(step.look(seeded, observed))
            if (!step.act) break
            const command = step.act(seeded, observed)
            const reply = await runtime.run(command)
            expect(reply.code, `${command}\n${reply.lines.join('\n')}`).toBe(0)
            await settled(async () => step.done(seeded, await runtime.probe(probes)))
          }
          if (step.act) {
            expect(
              step.done(seeded, await runtime.probe(probes)),
              `seed ${seed}: ${step.why.act}`
            ).toBe(true)
          }
        }
        expect(await goalOf(mission, runtime, seeded), `seed ${seed}, solved`).toSatisfy(isDone)

        await timed(mission, 'resetMs', () => runtime.reset())
        expect(isDone(await goalOf(mission, runtime, seeded)), `seed ${seed}, reset`).toBe(false)
        runtime.destroy()
      }
    })

    it('Show me and Enter, pressed over and over, solve it and then stop', async () => {
      const seed = SEEDS[mission.id][0]
      let quiet = () => {}
      const { runtime, seeded } = await started(mission, seed, () => quiet())
      const { term, output, type } = fakeTerminal()
      runtime.attach(term)
      const shown = new Set<string>()
      for (let press = 0; press < 12; press++) {
        const observed = await runtime.probe(mission.probes(seeded))
        const suggestion = nextSuggestion(mission, seeded, observed, shown)
        if (!suggestion) break
        shown.add(suggestion.key)
        runtime.suggest(suggestion.comment, suggestion.command)
        await new Promise<void>((done) => {
          quiet = done
          type('\r')
        })
      }
      await eventually(
        async () => isDone(await goalOf(mission, runtime, seeded)),
        `Show me solving ${mission.id}\n${output()}`
      )
      expect(output()).toContain('# ')
      expect(output()).not.toContain('not found')
      runtime.destroy()
    })
  })
}

describe('a recipe that fails in a real box', () => {
  const tried = async (mission: Mission, seed: number, command: string) => {
    const { runtime, seeded } = await started(mission, seed)
    await runtime.run(command)
    return { runtime, seeded }
  }

  it('disk-full: deleting the live log frees nothing and loses the log', async () => {
    const seed = SEEDS[DISK_FULL.id][0]
    const { runtime, seeded } = await tried(DISK_FULL, seed, 'rm /var/log/billing/billing.log')
    expect((await part(DISK_FULL, runtime, seeded, 'space'))?.met).toBe(false)
    const live = await part(DISK_FULL, runtime, seeded, 'live-log')
    expect(live?.met).toBe(false)
    expect(live?.text).toContain('deleted')
    runtime.destroy()
  })

  it('disk-full: when the live log is the biggest, one file is not enough', async () => {
    const seed = SEEDS[DISK_FULL.id][0]
    const { runtime, seeded } = await tried(DISK_FULL, seed, 'rm /var/log/billing/billing.log.1')
    expect((await part(DISK_FULL, runtime, seeded, 'space'))?.met).toBe(false)
    runtime.destroy()
  })

  it('disk-still-full: du finds nothing to delete, and emptying the open file works', async () => {
    const { runtime, seeded } = await started(DISK_STILL_FULL, 1)
    const du = await runtime.run('du -sm /var/log')
    expect(Number(du.lines[0].split(/\s/)[0])).toBeLessThan(4)
    const held = await runtime.run('lsof +L1')
    expect(held.lines.join('\n')).toContain(String(seeded.facts.name))
    await runtime.run(
      'for fd in /proc/$(cat /run/inkwell/web.pid)/fd/*; do case "$(readlink "$fd")" in *deleted*) : >"$fd" ;; esac; done'
    )
    expect(await goalOf(DISK_STILL_FULL, runtime, seeded)).toSatisfy(isDone)
    runtime.destroy()
  })

  it('port-taken: killing whatever is called search is not always enough', async () => {
    const seed = SEEDS[PORT_TAKEN.id][1]
    const { runtime, seeded } = await tried(
      PORT_TAKEN,
      seed,
      'pkill search; rc-service search start'
    )
    expect((await part(PORT_TAKEN, runtime, seeded, 'search'))?.met).toBe(false)
    runtime.destroy()
  })

  it('port-taken: clearing the wrong port takes the admin page down', async () => {
    const seed = SEEDS[PORT_TAKEN.id][0]
    const { runtime, seeded } = await tried(PORT_TAKEN, seed, 'fuser -k 8000/tcp')
    await eventually(
      async () => (await part(PORT_TAKEN, runtime, seeded, 'admin'))?.met === false,
      'the admin page going down'
    )
    runtime.destroy()
  })

  it('reload-without-restart: the pidfile hangs up on the backup', async () => {
    const { runtime, seeded } = await tried(
      RELOAD_WITHOUT_RESTART,
      1,
      'kill -HUP $(cat /run/web.pid)'
    )
    await eventually(
      async () => (await part(RELOAD_WITHOUT_RESTART, runtime, seeded, 'backup'))?.met === false,
      'the backup dying'
    )
    expect((await part(RELOAD_WITHOUT_RESTART, runtime, seeded, 'loaded'))?.met).toBe(false)
    runtime.destroy()
  })

  it('reload-without-restart: a restart loads the limit and drops the carts', async () => {
    const { runtime, seeded } = await tried(RELOAD_WITHOUT_RESTART, 1, 'rc-service web restart')
    expect((await part(RELOAD_WITHOUT_RESTART, runtime, seeded, 'loaded'))?.met).toBe(true)
    expect((await part(RELOAD_WITHOUT_RESTART, runtime, seeded, 'same-process'))?.met).toBe(false)
    runtime.destroy()
  })

  it('runaway-job: killing the job leaves crond to start it again', async () => {
    const { runtime, seeded } = await started(RUNAWAY_JOB, 1)
    await runtime.run(`pkill -x ${seeded.facts.job}`)
    await eventually(
      async () => (await part(RUNAWAY_JOB, runtime, seeded, 'stopped'))?.met === true,
      'the job stopping'
    )
    expect((await part(RUNAWAY_JOB, runtime, seeded, 'unscheduled'))?.met).toBe(false)
    runtime.destroy()
  })

  it('too-many-open-files: ulimit in your own shell, and a restart, change nothing for long', async () => {
    const { runtime, seeded } = await started(TOO_MANY_OPEN_FILES, 1)
    const log = await runtime.run('cat /var/log/billing/billing.log')
    expect(log.lines.join('\n')).toContain('Too many open files')
    await runtime.run('ulimit -n 4096; rc-service billing restart')
    expect((await part(TOO_MANY_OPEN_FILES, runtime, seeded, 'running'))?.met).toBe(false)
    const later = await runtime.run('sleep 9; tail -n 4 /var/log/billing/billing.log')
    expect(later.lines.join('\n')).toContain('Too many open files')
    runtime.destroy()
  })
})
