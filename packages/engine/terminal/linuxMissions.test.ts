import { describe, expect, it } from 'vitest'

import { crontab, dir, disk, file, listeners, proc, processes, withProbe } from './__fixtures__/box'
import { isDone, nextSuggestion, situationOf } from './mission'
import {
  DISK_FULL,
  DISK_STILL_FULL,
  LINUX_MISSIONS,
  PORT_TAKEN,
  RELOAD_WITHOUT_RESTART,
  RUNAWAY_JOB,
  TOO_MANY_OPEN_FILES,
} from './missions'
import type { Mission, Observed, Seeded } from './types'

const SEEDS = Array.from({ length: 25 }, (_, i) => i * 7919 + 1)
const LIVE = '/var/log/billing/billing.log'

const BILLING = proc(600, '/usr/local/bin/billing --pidfile /run/inkwell/billing.pid', {
  openFiles: ['/dev/null', LIVE],
})

/** The box as each mission's seed step leaves it. */
const SEEDED: Readonly<Record<string, (seeded: Seeded) => Observed>> = {
  [DISK_FULL.id]: (s) => ({
    disk: disk(0),
    processes: processes(BILLING),
    billing: dir({
      'billing.log': s.facts.biggest === 'live' ? 15 : 10,
      'billing.log.1': s.facts.biggest === 'rotated' ? 12 : 7,
      'billing.log.2.gz': 0.1,
    }),
    web: dir({ [`heapdump-${s.facts.number}.hprof`]: s.facts.biggest === 'dump' ? 12 : 7 }),
  }),
  [DISK_STILL_FULL.id]: () => ({
    disk: disk(1),
    processes: processes(
      proc(610, '/usr/local/bin/web --listen 8080', {
        openFiles: ['/var/log/web/web.log', '/var/log/web/debug.log (deleted)'],
      })
    ),
    web: dir({ 'web.log': 0.01, 'web.log.1.gz': 0.1 }),
  }),
  [PORT_TAKEN.id]: (s) => ({
    listeners: listeners({ 8000: 579, 8080: 623, 18080: 609 }),
    processes: processes(
      proc(579, '/usr/local/bin/admin --listen 8000'),
      proc(609, '/usr/local/bin/metrics --listen 18080'),
      s.facts.culprit === 'release'
        ? proc(623, './bin/search --listen 8080', { cwd: `/srv/search/releases/${s.facts.old}` })
        : proc(623, s.facts.culprit === 'socat' ? 'socat TCP-LISTEN:8080,fork' : 'nc -lk -p 8080')
    ),
  }),
  [RELOAD_WITHOUT_RESTART.id]: () => ({
    active: file('# what web (pid 620) is running with\nrate_limit_per_min = 600\n'),
    started: file('4738\n'),
    processes: processes(
      proc(620, '/usr/local/bin/web --config /etc/inkwell/web.conf', { startTime: 4738 }),
      proc(621, 'web: worker', { ppid: 620, startTime: 4739 }),
      proc(622, 'web: worker', { ppid: 620, startTime: 4739 }),
      proc(630, '/usr/local/bin/backup --busy 5')
    ),
  }),
  [RUNAWAY_JOB.id]: (s) => ({
    processes: processes(
      proc(640, `flock -n /run/${s.facts.job}.lock /usr/local/bin/${s.facts.job} --busy 20`),
      proc(641, `/usr/local/bin/${s.facts.job} --busy 20`, { ppid: 640 }),
      proc(642, '/usr/local/bin/backup --busy 15')
    ),
    crontab: crontab(
      '# min hour day month weekday command',
      '0 2 * * * run-parts /etc/periodic/daily',
      `* * * * * flock -n /run/${s.facts.job}.lock /usr/local/bin/${s.facts.job} --busy 20`
    ),
  }),
  [TOO_MANY_OPEN_FILES.id]: () => ({
    processes: processes({ ...BILLING, nofile: 64 }),
    conf: file('# Billing.\nrc_ulimit="-n 64"\nopts="--leak-every 3000"\n'),
  }),
}

const goalOn = (mission: Mission, seeded: Seeded, observed: Observed) => {
  const parts = mission.goal(seeded, observed)
  return {
    done: isDone(parts),
    met: (id: string) => parts.find((part) => part.id === id)!.met,
    text: (id: string) => parts.find((part) => part.id === id)!.text,
  }
}

const start = (mission: Mission, seed = 1) => {
  const seeded = mission.seed(seed)
  return { seeded, observed: SEEDED[mission.id](seeded) }
}

describe('every linux mission', () => {
  for (const mission of LINUX_MISSIONS) {
    describe(mission.id, () => {
      it('seeds the same box twice for one seed, restored from its own snapshot', () => {
        expect(mission.seed(42)).toEqual(mission.seed(42))
        const { setup } = mission.seed(42)
        expect(mission.runtime).toBe('linux')
        expect(setup).toMatchObject({ runtime: 'linux', snapshot: mission.id })
        expect(setup.runtime === 'linux' && setup.script).toMatch(
          new RegExp(`^/opt/sra/missions/${mission.id} seed( \\w+=[\\w.-]+)*$`)
        )
      })

      it('is not done on the seeded box, and says why for every part', () => {
        for (const seed of SEEDS) {
          const { seeded, observed } = start(mission, seed)
          const parts = mission.goal(seeded, observed)
          expect(isDone(parts), `seed ${seed}`).toBe(false)
          for (const part of parts) expect(part.text.length).toBeGreaterThan(10)
        }
      })

      it('is not done when the box says nothing at all', () => {
        const seeded = mission.seed(1)
        expect(isDone(mission.goal(seeded, {}))).toBe(false)
        for (const step of mission.solution) {
          expect(step.look(seeded, {})).not.toBe('')
          expect(step.act?.(seeded, {})).not.toBe('')
        }
      })

      it('fills every placeholder in its situation', () => {
        for (const message of situationOf(mission, mission.seed(7))) {
          expect(message.text).not.toMatch(/\{\{/)
        }
      })

      it('offers a look and then an act from Show me', () => {
        const { seeded, observed } = start(mission)
        const first = nextSuggestion(mission, seeded, observed, new Set())
        expect(first?.key).toBe('0:look')
        const shown = new Set(mission.solution.map((_, index) => `${index}:look`))
        expect(nextSuggestion(mission, seeded, observed, shown)?.key).toMatch(/:act$/)
      })
    })
  }

  it('differs between seeds where the design seeds it', () => {
    const seeded = [DISK_FULL, DISK_STILL_FULL, PORT_TAKEN, RELOAD_WITHOUT_RESTART, RUNAWAY_JOB]
    for (const mission of seeded) {
      const facts = new Set(SEEDS.map((seed) => JSON.stringify(mission.seed(seed).facts)))
      expect(facts.size, mission.id).toBeGreaterThan(2)
    }
  })
})

describe('disk-full', () => {
  const freed = (observed: Observed, megabytes: number) =>
    withProbe(observed, 'disk', disk(megabytes))

  it('passes once a quarter is free and billing still has its log', () => {
    const { seeded, observed } = start(DISK_FULL)
    expect(goalOn(DISK_FULL, seeded, freed(observed, 8)).done).toBe(true)
    expect(goalOn(DISK_FULL, seeded, freed(observed, 7.9)).met('space')).toBe(false)
  })

  it('Show me removes the biggest file nobody is writing to, never the live log', () => {
    for (const seed of SEEDS) {
      const { seeded, observed } = start(DISK_FULL, seed)
      const shown = new Set(['0:look', '1:look'])
      const command = nextSuggestion(DISK_FULL, seeded, observed, shown)?.command
      expect(command).toEqual(
        seeded.facts.biggest === 'dump'
          ? `rm /var/log/web/heapdump-${seeded.facts.number}.hprof`
          : seeded.facts.biggest === 'rotated'
            ? 'rm /var/log/billing/billing.log.1'
            : expect.stringMatching(/^rm \/var\/log\/(billing\/billing\.log\.1|web\/heapdump-)/)
      )
    }
    const { seeded, observed } = start(DISK_FULL)
    expect(nextSuggestion(DISK_FULL, seeded, freed(observed, 9), new Set())).toBeUndefined()
  })

  it('deleting the live log fails: the space is held and the log is lost', () => {
    const { seeded, observed } = start(DISK_FULL)
    const deleted = {
      ...observed,
      processes: processes({ ...BILLING, openFiles: [`${LIVE} (deleted)`] }),
      billing: dir({ 'billing.log.1': 7 }),
    }
    const goal = goalOn(DISK_FULL, seeded, deleted)
    expect(goal.met('live-log')).toBe(false)
    expect(goal.text('live-log')).toContain('deleted')
    const recreated = { ...deleted, disk: disk(20), billing: dir({ 'billing.log': 0 }) }
    expect(goalOn(DISK_FULL, seeded, recreated).met('live-log')).toBe(false)
  })

  it('says which of billing and its log is missing', () => {
    const { seeded, observed } = start(DISK_FULL)
    const stopped = goalOn(DISK_FULL, seeded, { ...observed, processes: processes() })
    expect(stopped.met('running')).toBe(false)
    expect(stopped.text('live-log')).toContain('doesn’t have')
    const gone = {
      ...observed,
      processes: processes({ ...BILLING, openFiles: [] }),
      billing: dir({}),
    }
    expect(goalOn(DISK_FULL, seeded, gone).text('live-log')).toContain('gone')
  })
})

describe('disk-still-full', () => {
  it('passes when the space is back, by a restart or by emptying the open file', () => {
    const { seeded, observed } = start(DISK_STILL_FULL)
    expect(goalOn(DISK_STILL_FULL, seeded, withProbe(observed, 'disk', disk(30))).done).toBe(true)
    expect(
      nextSuggestion(DISK_STILL_FULL, seeded, observed, new Set(['0:look', '1:look']))
    ).toMatchObject({ command: 'rc-service web restart' })
  })

  it('stopping web, or deleting its log directory, is not the fix', () => {
    const { seeded, observed } = start(DISK_STILL_FULL)
    const free = withProbe(observed, 'disk', disk(30))
    expect(
      goalOn(DISK_STILL_FULL, seeded, { ...free, processes: processes() }).met('running')
    ).toBe(false)
    expect(goalOn(DISK_STILL_FULL, seeded, { ...free, web: dir({}) }).met('log')).toBe(false)
  })
})

describe('port-taken', () => {
  const release = (seeded: Seeded) =>
    proc(700, '/srv/search/current/bin/search --listen 8080', {
      cwd: `/srv/search/releases/${seeded.facts.new}`,
    })

  it('passes when the new release holds 8080 and the decoys are up', () => {
    for (const seed of SEEDS) {
      const { seeded, observed } = start(PORT_TAKEN, seed)
      const fixed = {
        listeners: listeners({ 8000: 579, 8080: 700, 18080: 609 }),
        processes: processes(proc(579, 'admin'), proc(609, 'metrics'), release(seeded)),
      }
      expect(goalOn(PORT_TAKEN, seeded, fixed).done, `seed ${seed}`).toBe(true)
      expect(goalOn(PORT_TAKEN, seeded, observed).text('search')).toContain('pid 623')
    }
  })

  it('Show me kills the holder, whatever it is called, then starts search', () => {
    const { seeded, observed } = start(PORT_TAKEN)
    const shown = new Set(['0:look'])
    expect(nextSuggestion(PORT_TAKEN, seeded, observed, shown)?.command).toBe('kill 623')
    const freed = withProbe(observed, 'listeners', listeners({ 8000: 579, 18080: 609 }))
    expect(goalOn(PORT_TAKEN, seeded, freed).text('search')).toContain('Nothing is listening')
    shown.add('1:look')
    expect(nextSuggestion(PORT_TAKEN, seeded, freed, shown)?.command).toBe(
      'rc-service search start'
    )
  })

  it('names a holder it has no process for, and fails when a decoy goes down', () => {
    const { seeded, observed } = start(PORT_TAKEN)
    const unknown = withProbe(observed, 'processes', processes())
    expect(goalOn(PORT_TAKEN, seeded, unknown).text('search')).toContain('something')
    const noAdmin = withProbe(observed, 'listeners', listeners({ 8080: 623, 18080: 609 }))
    expect(goalOn(PORT_TAKEN, seeded, noAdmin).met('admin')).toBe(false)
    expect(goalOn(PORT_TAKEN, seeded, noAdmin).met('metrics')).toBe(true)
  })
})

describe('reload-without-restart', () => {
  const reloaded = (seeded: Seeded, observed: Observed) =>
    withProbe(observed, 'active', file(`port = 8080\nrate_limit_per_min = ${seeded.facts.limit}\n`))

  it('passes when the same master has loaded the new limit', () => {
    for (const seed of SEEDS) {
      const { seeded, observed } = start(RELOAD_WITHOUT_RESTART, seed)
      expect(goalOn(RELOAD_WITHOUT_RESTART, seeded, reloaded(seeded, observed)).done).toBe(true)
    }
  })

  it('Show me signals the master, not a worker and not the pid in the pidfile', () => {
    const { seeded, observed } = start(RELOAD_WITHOUT_RESTART)
    const act = nextSuggestion(RELOAD_WITHOUT_RESTART, seeded, observed, new Set(['0:look']))
    expect(act?.command).toBe('kill -HUP 620')
  })

  it('a restart loads the limit and drops the carts; the pidfile kills the backup', () => {
    const { seeded, observed } = start(RELOAD_WITHOUT_RESTART)
    const restarted = withProbe(
      reloaded(seeded, observed),
      'processes',
      processes(proc(900, '/usr/local/bin/web', { startTime: 9000 }), proc(630, 'backup'))
    )
    const goal = goalOn(RELOAD_WITHOUT_RESTART, seeded, restarted)
    expect(goal.met('loaded')).toBe(true)
    expect(goal.met('same-process')).toBe(false)
    expect(goal.text('same-process')).toContain('restarted')

    const hungUp = withProbe(
      observed,
      'processes',
      processes(proc(620, 'web', { startTime: 4738 }))
    )
    expect(goalOn(RELOAD_WITHOUT_RESTART, seeded, hungUp).met('backup')).toBe(false)
    expect(goalOn(RELOAD_WITHOUT_RESTART, seeded, hungUp).met('same-process')).toBe(true)
    const stopped = withProbe(observed, 'processes', processes())
    expect(goalOn(RELOAD_WITHOUT_RESTART, seeded, stopped).text('same-process')).toContain('isn’t')
  })
})

describe('runaway-job', () => {
  const backup = proc(642, '/usr/local/bin/backup --busy 15')

  it('passes with the job stopped, its crontab line off and the backup running', () => {
    for (const seed of SEEDS) {
      const { seeded, observed } = start(RUNAWAY_JOB, seed)
      const job = seeded.facts.job
      const commented = {
        processes: processes(backup),
        crontab: crontab(`# * * * * * flock -n /run/${job}.lock /usr/local/bin/${job} --busy 20`),
      }
      expect(goalOn(RUNAWAY_JOB, seeded, commented).done, `seed ${seed}`).toBe(true)
      expect(goalOn(RUNAWAY_JOB, seeded, { ...commented, crontab: crontab() }).done).toBe(true)
      expect(goalOn(RUNAWAY_JOB, seeded, observed).met('backup')).toBe(true)
    }
  })

  it('killing the job leaves crond to start it again; killing the backup is wrong', () => {
    const { seeded, observed } = start(RUNAWAY_JOB)
    const killed = withProbe(observed, 'processes', processes(backup))
    expect(goalOn(RUNAWAY_JOB, seeded, killed).met('stopped')).toBe(true)
    expect(goalOn(RUNAWAY_JOB, seeded, killed).met('unscheduled')).toBe(false)
    const everything = withProbe(observed, 'processes', processes())
    expect(goalOn(RUNAWAY_JOB, seeded, everything).met('backup')).toBe(false)
  })

  it('Show me turns the crontab line off before it stops the job', () => {
    const { seeded, observed } = start(RUNAWAY_JOB)
    const job = seeded.facts.job
    const shown = new Set(['0:look', '1:look'])
    expect(nextSuggestion(RUNAWAY_JOB, seeded, observed, shown)?.command).toBe(
      `sed -i '/bin\\/${job} /s/^/# /' /etc/crontabs/root`
    )
    const unscheduled = withProbe(observed, 'crontab', crontab())
    shown.add('2:look')
    expect(nextSuggestion(RUNAWAY_JOB, seeded, unscheduled, shown)?.command).toBe(`pkill -x ${job}`)
  })
})

describe('too-many-open-files', () => {
  const conf = (line: string) => file(`# Billing.\n${line}\nopts=""\n`)
  const raised = processes({ ...BILLING, nofile: 4096 })

  it('passes when the running billing and its config both allow 1024', () => {
    const { seeded } = start(TOO_MANY_OPEN_FILES)
    for (const line of [
      'rc_ulimit="-n 4096"',
      "rc_ulimit='-c 0 -n 1024'",
      'rc_ulimit="-n unlimited"',
    ]) {
      const observed = { processes: raised, conf: conf(line) }
      expect(goalOn(TOO_MANY_OPEN_FILES, seeded, observed).done, line).toBe(true)
    }
  })

  it('the config alone, or the process alone, is half of it', () => {
    const { seeded, observed } = start(TOO_MANY_OPEN_FILES)
    const edited = withProbe(observed, 'conf', conf('rc_ulimit="-n 4096"'))
    expect(goalOn(TOO_MANY_OPEN_FILES, seeded, edited).met('kept')).toBe(true)
    expect(goalOn(TOO_MANY_OPEN_FILES, seeded, edited).text('running')).toContain('64 files')
    const onlyNow = withProbe(observed, 'processes', raised)
    expect(goalOn(TOO_MANY_OPEN_FILES, seeded, onlyNow).met('kept')).toBe(false)
    for (const line of ['rc_ulimit="-n 512"', '# rc_ulimit="-n 4096"', '']) {
      const low = { processes: raised, conf: conf(line) }
      expect(goalOn(TOO_MANY_OPEN_FILES, seeded, low).met('kept'), line).toBe(false)
    }
    const stopped = withProbe(edited, 'processes', processes())
    expect(goalOn(TOO_MANY_OPEN_FILES, seeded, stopped).text('running')).toContain('isn’t running')
  })

  it('Show me edits the service config, then restarts billing', () => {
    const { seeded, observed } = start(TOO_MANY_OPEN_FILES)
    const shown = new Set(['0:look'])
    expect(nextSuggestion(TOO_MANY_OPEN_FILES, seeded, observed, new Set())?.command).toBe(
      "grep 'open files' /proc/600/limits"
    )
    expect(nextSuggestion(TOO_MANY_OPEN_FILES, seeded, observed, shown)?.command).toContain(
      'sed -i'
    )
    const edited = withProbe(observed, 'conf', conf('rc_ulimit="-n 4096"'))
    shown.add('1:look')
    expect(nextSuggestion(TOO_MANY_OPEN_FILES, seeded, edited, shown)?.command).toBe(
      'rc-service billing restart'
    )
  })
})
