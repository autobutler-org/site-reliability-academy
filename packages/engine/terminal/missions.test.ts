import { describe, expect, it } from 'vitest'

import { filesOf, observeFiles } from './__fixtures__/observe'
import { fill, isDone, nextSuggestion, situationOf } from './mission'
import {
  CONFIG_BAD_LINE,
  CONFIG_HUNT,
  findMission,
  LOG_ONE_REQUEST,
  LOG_WHAT_BROKE,
  MISSIONS,
} from './missions'
import { chooser, hasWord, HOME, shellSetup } from './seeding'
import type { Mission, Seeded } from './types'

const SEEDS = Array.from({ length: 25 }, (_, i) => i * 7919 + 1)

function goalOn(mission: Mission, seeded: Seeded, files: Record<string, string>) {
  const parts = mission.goal(seeded, observeFiles(mission, seeded, files))
  return { done: isDone(parts), part: (id: string) => parts.find((p) => p.id === id)! }
}

const append = (files: Record<string, string>, path: string, text: string) => ({
  ...files,
  [path]: `${files[path] ?? ''}${text}\n`,
})

describe('every terminal mission', () => {
  it('has a unique kebab-case id, a shell runtime here, two or three hints and a solution', () => {
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length)
    for (const mission of MISSIONS) {
      expect(mission.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(mission.runtime).toBe('shell')
      expect(mission.hints.length).toBeGreaterThanOrEqual(2)
      expect(mission.solution.length).toBeGreaterThan(0)
      expect(findMission(mission.id)).toBe(mission)
    }
    expect(findMission('nope')).toBeUndefined()
  })

  for (const mission of MISSIONS) {
    describe(mission.id, () => {
      it('seeds the same box twice for one seed, and different boxes for different seeds', () => {
        expect(mission.seed(42)).toEqual(mission.seed(42))
        const facts = new Set(SEEDS.map((seed) => JSON.stringify(mission.seed(seed).facts)))
        expect(facts.size).toBeGreaterThan(SEEDS.length / 2)
      })

      it('is not done on the seeded box alone', () => {
        for (const seed of SEEDS) {
          const seeded = mission.seed(seed)
          expect(goalOn(mission, seeded, filesOf(seeded)).done, `seed ${seed}`).toBe(false)
        }
      })

      it('fills every placeholder in its situation', () => {
        const messages = situationOf(mission, mission.seed(7))
        for (const message of messages) expect(message.text).not.toMatch(/\{\{/)
      })

      it('says why for every unmet part', () => {
        const seeded = mission.seed(3)
        for (const part of mission.goal(seeded, observeFiles(mission, seeded, filesOf(seeded)))) {
          expect(part.text.length).toBeGreaterThan(10)
        }
      })
    })
  }
})

describe('config-hunt', () => {
  const HANDOFF = `${HOME}/handoff/billing.conf`

  it('passes with a copy of the live config in ~/handoff', () => {
    for (const seed of SEEDS) {
      const seeded = CONFIG_HUNT.seed(seed)
      const files = filesOf(seeded)
      const live = String(seeded.facts.live)
      expect(goalOn(CONFIG_HUNT, seeded, { ...files, [HANDOFF]: files[live] }).done).toBe(true)
    }
  })

  it('names the service file as the way to tell, and seeds two files called billing.conf', () => {
    const seeded = CONFIG_HUNT.seed(11)
    const files = filesOf(seeded)
    expect(files['/etc/inkwell/services/billing']).toContain(String(seeded.facts.live))
    expect(Object.keys(files).filter((path) => path.endsWith('/billing.conf'))).toHaveLength(2)
  })

  it('fails a backup, the old copy or staging’s, naming where it came from', () => {
    const seeded = CONFIG_HUNT.seed(5)
    const files = filesOf(seeded)
    for (const decoy of ['bak', 'old', 'staging']) {
      const path = String(seeded.facts[decoy])
      expect(files[path]).not.toBe(files[String(seeded.facts.live)])
      const goal = goalOn(CONFIG_HUNT, seeded, { ...files, [HANDOFF]: files[path] })
      expect(goal.done).toBe(false)
      expect(goal.part('copied').met).toBe(true)
      expect(goal.part('live').text).toContain(path)
    }
  })

  it('fails an edited copy', () => {
    const seeded = CONFIG_HUNT.seed(5)
    const goal = goalOn(CONFIG_HUNT, seeded, { ...filesOf(seeded), [HANDOFF]: 'port = 1\n' })
    expect(goal.part('live').text).toContain('byte for byte')
  })
})

describe('log-what-broke', () => {
  const lines = (seeded: Seeded, file: string) =>
    filesOf(seeded)[`/var/log/billing/${file}`].trim().split('\n')
  const day = (seeded: Seeded) =>
    ['billing.log.2', 'billing.log.1', 'billing.log'].flatMap((file) => lines(seeded, file))

  it('makes the all-day warning the most common error, and the real one only in the window', () => {
    for (const seed of SEEDS) {
      const seeded = LOG_WHAT_BROKE.seed(seed)
      const { warning, real, from, to } = seeded.facts
      const all = day(seeded)
      const count = (code: unknown) => all.filter((line) => line.includes(`code=${code}`)).length
      expect(count(warning)).toBeGreaterThan(count(real))
      const times = all.filter((l) => l.includes(`code=${real}`)).map((l) => l.slice(11, 19))
      expect(times.every((time) => time >= String(from) && time < String(to))).toBe(true)
    }
  })

  it('splits the window across the compressed and the plain file', () => {
    for (const seed of SEEDS) {
      const seeded = LOG_WHAT_BROKE.seed(seed)
      const real = `code=${seeded.facts.real}`
      expect(lines(seeded, 'billing.log.2').some((l) => l.includes(real))).toBe(true)
      expect(lines(seeded, 'billing.log.1').some((l) => l.includes(real))).toBe(true)
      expect(seeded.setup).toMatchObject({ gzip: ['/var/log/billing/billing.log.2'] })
    }
  })

  it('passes with the real code in the notes', () => {
    for (const seed of SEEDS) {
      const seeded = LOG_WHAT_BROKE.seed(seed)
      const notes = String(seeded.facts.notes)
      const files = append(filesOf(seeded), notes, `Root error: ${seeded.facts.real}`)
      expect(goalOn(LOG_WHAT_BROKE, seeded, files).done).toBe(true)
    }
  })

  it('fails "take the most common error", with its own part', () => {
    const seeded = LOG_WHAT_BROKE.seed(9)
    const notes = String(seeded.facts.notes)
    const blamed = goalOn(
      LOG_WHAT_BROKE,
      seeded,
      append(filesOf(seeded), notes, String(seeded.facts.warning))
    )
    expect(blamed.part('real-error').met).toBe(false)
    expect(blamed.part('not-the-warning').met).toBe(false)
    expect(blamed.part('not-the-warning').text).toContain('all day')

    const both = append(
      append(filesOf(seeded), notes, String(seeded.facts.warning)),
      notes,
      String(seeded.facts.real)
    )
    expect(goalOn(LOG_WHAT_BROKE, seeded, both).done).toBe(false)
  })

  it('needs the code as a whole word', () => {
    const seeded = LOG_WHAT_BROKE.seed(9)
    const files = append(filesOf(seeded), String(seeded.facts.notes), `X${seeded.facts.real}9`)
    expect(goalOn(LOG_WHAT_BROKE, seeded, files).part('real-error').met).toBe(false)
  })
})

describe('log-one-request', () => {
  const logs = (seeded: Seeded) =>
    Object.entries(filesOf(seeded)).filter(([path]) => path.startsWith('/var/log/'))

  it('gives the account three requests, and only the failing service logs an ERROR for it', () => {
    for (const seed of SEEDS) {
      const seeded = LOG_ONE_REQUEST.seed(seed)
      const { account, request, failing } = seeded.facts
      const mentions = logs(seeded).flatMap(([, text]) =>
        text.split('\n').filter((line) => hasWord(line, String(account)))
      )
      expect(mentions, `seed ${seed}`).toHaveLength(3)
      const errors = logs(seeded).filter(([, text]) =>
        text.split('\n').some((line) => line.includes(String(request)) && line.includes('ERROR'))
      )
      expect(errors.map(([path]) => path)).toEqual([`/var/log/${failing}/${failing}.log`])
    }
  })

  it('passes with the failing request and service in the notes', () => {
    for (const seed of SEEDS) {
      const seeded = LOG_ONE_REQUEST.seed(seed)
      const { notes, request, failing } = seeded.facts
      const files = append(filesOf(seeded), String(notes), `${request} died in ${failing}`)
      expect(goalOn(LOG_ONE_REQUEST, seeded, files).done).toBe(true)
    }
  })

  it('fails one of the requests that worked, and blaming web, with their own parts', () => {
    const seeded = LOG_ONE_REQUEST.seed(4)
    const { notes, others } = seeded.facts
    const wrong = String(others).split(' ')[0]
    const goal = goalOn(
      LOG_ONE_REQUEST,
      seeded,
      append(filesOf(seeded), String(notes), `${wrong} web`)
    )
    expect(goal.part('request').text).toContain(`${wrong} is one of their requests that worked`)
    expect(goal.part('service').text).toContain('Web only passed the error on')
  })
})

describe('config-bad-line', () => {
  const LIVE = '/etc/inkwell/web.conf'
  const BACKUP = '/srv/backup/web.conf'
  const fixLine = (seeded: Seeded, text: string) =>
    text.replace(
      `${seeded.facts.key} = ${seeded.facts.bad}`,
      `${seeded.facts.key} = ${seeded.facts.good}`
    )

  it('differs from the backup in exactly the version and one broken line', () => {
    for (const seed of SEEDS) {
      const seeded = CONFIG_BAD_LINE.seed(seed)
      const files = filesOf(seeded)
      const live = files[LIVE].split('\n')
      const backup = files[BACKUP].split('\n')
      const changed = live.filter((line, i) => line !== backup[i])
      expect(changed.map((line) => line.split(' = ')[0]).sort(), `seed ${seed}`).toEqual(
        ['version', String(seeded.facts.key)].sort()
      )
      expect(seeded.facts.bad).not.toBe(seeded.facts.good)
    }
  })

  it('varies which key broke between seeds', () => {
    expect(new Set(SEEDS.map((seed) => CONFIG_BAD_LINE.seed(seed).facts.key)).size).toBeGreaterThan(
      1
    )
  })

  it('passes with only the broken line put back', () => {
    for (const seed of SEEDS) {
      const seeded = CONFIG_BAD_LINE.seed(seed)
      const files = filesOf(seeded)
      expect(
        goalOn(CONFIG_BAD_LINE, seeded, { ...files, [LIVE]: fixLine(seeded, files[LIVE]) }).done
      ).toBe(true)
    }
  })

  it('fails copying the backup over the live file: the version bump is lost', () => {
    const seeded = CONFIG_BAD_LINE.seed(8)
    const files = filesOf(seeded)
    const goal = goalOn(CONFIG_BAD_LINE, seeded, { ...files, [LIVE]: files[BACKUP] })
    expect(goal.part('fixed').met).toBe(true)
    expect(goal.part('version').met).toBe(false)
    expect(goal.part('version').text).toContain(String(seeded.facts.after))
  })

  it('fails another line changed along the way, and a deleted file', () => {
    const seeded = CONFIG_BAD_LINE.seed(8)
    const files = filesOf(seeded)
    const edited = fixLine(seeded, files[LIVE]).replace('workers = 4', 'workers = 8')
    expect(goalOn(CONFIG_BAD_LINE, seeded, { ...files, [LIVE]: edited }).part('rest').met).toBe(
      false
    )
    const gone = { ...files }
    delete gone[LIVE]
    expect(goalOn(CONFIG_BAD_LINE, seeded, gone).part('rest').text).toContain('missing')
  })
})

describe('Show me', () => {
  it('types the first step’s look, then its act, then nothing once the goal is met', () => {
    const seeded = CONFIG_HUNT.seed(1)
    const files = filesOf(seeded)
    const before = observeFiles(CONFIG_HUNT, seeded, files)
    const first = nextSuggestion(CONFIG_HUNT, seeded, before, new Set())
    expect(first).toMatchObject({ key: '0:look', command: 'cat /etc/inkwell/services/billing' })
    const second = nextSuggestion(CONFIG_HUNT, seeded, before, new Set([first!.key]))
    expect(second?.key).toBe('0:act')
    expect(second?.command).toContain(String(seeded.facts.live))
    const after = observeFiles(CONFIG_HUNT, seeded, {
      ...files,
      [`${HOME}/handoff/billing.conf`]: files[String(seeded.facts.live)],
    })
    expect(nextSuggestion(CONFIG_HUNT, seeded, after, new Set())).toBeUndefined()
  })

  it('moves past a step that only shows evidence once it has been shown', () => {
    const seeded = LOG_ONE_REQUEST.seed(2)
    const observed = observeFiles(LOG_ONE_REQUEST, seeded, filesOf(seeded))
    expect(nextSuggestion(LOG_ONE_REQUEST, seeded, observed, new Set())?.key).toBe('0:look')
    expect(nextSuggestion(LOG_ONE_REQUEST, seeded, observed, new Set(['0:look']))?.key).toBe(
      '1:look'
    )
  })
})

describe('helpers', () => {
  it('fill leaves unknown placeholders alone', () => {
    expect(
      fill('{{notes}} and {{nope}}', { seed: 1, facts: { notes: 'n.txt' }, setup: shellSetup({}) })
    ).toBe('n.txt and {{nope}}')
  })

  it('isDone needs at least one part', () => {
    expect(isDone([])).toBe(false)
  })

  it('chooser shuffles every option exactly once', () => {
    expect(chooser(3).shuffle('x', [1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4])
  })
})
