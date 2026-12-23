import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'

import act1 from '../../../packages/content/outline/act-1.json' with { type: 'json' }

type Lab = (typeof act1.modules)[number]['outage']['runtime']

const PLACEMENTS: Readonly<Record<string, { readonly hop: string; readonly failed: string }>> = {
  'site-fading-out': { hop: 'dns', failed: 'The record points at the wrong address' },
  'not-private': { hop: 'tls', failed: 'The certificate has expired' },
  'one-district-down': { hop: 'client', failed: "The user's network blocks the connection" },
  'search-unavailable': { hop: 'search', failed: 'It is refusing connections' },
  'big-exports-fail': { hop: 'lb', failed: 'Its timeout is shorter than the work behind it' },
  'no-healthy-upstream': {
    hop: 'lb',
    failed: 'The health check is wrong, so no copy counts as healthy',
  },
}

async function noAxeViolations(page: Page, what: string) {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, what).toEqual([])
}

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Expected ${what}`)
  return value
}

async function run(page: Page, command: string): Promise<string> {
  const entries = page.getByLabel('Shell output').locator('pre')
  const before = await entries.count()
  await page.getByRole('textbox', { name: /^Shell command/ }).fill(command)
  await page.getByRole('button', { name: 'Run command' }).click()
  await expect(entries).toHaveCount(before + 1)
  return (await entries.last().textContent()) ?? ''
}

const valueOf = (config: string, key: string) =>
  new RegExp(`^${key} = (.*)$`, 'm').exec(config)?.[1]

async function solveMission(page: Page, missionId: string) {
  switch (missionId) {
    case 'config-hunt': {
      const service = await run(page, 'cat /etc/inkwell/services/billing')
      const live = need(valueOf(service, 'config'), 'the config billing loads')
      await run(page, `mkdir -p ~/handoff && cp ${live} ~/handoff/billing.conf`)
      return
    }
    case 'log-what-broke': {
      const errors = await run(page, 'grep -h ERROR /var/log/billing/billing.log*')
      const code = need(/code=(BIL-\d+)/.exec(errors)?.[1], 'the error code after two')
      const incident = (await run(page, 'ls /srv/incidents')).trim()
      await run(page, `echo ${code} >> /srv/incidents/${incident}/notes.txt`)
      return
    }
    case 'config-bad-line': {
      const lastNight = await run(page, 'cat /srv/backup/web.conf')
      const live = await run(page, 'cat /etc/inkwell/web.conf')
      const broken = need(
        live
          .split('\n')
          .map((line) => line.split(' = ')[0] ?? '')
          .find(
            (key) =>
              key !== 'version' &&
              valueOf(lastNight, key) !== undefined &&
              valueOf(lastNight, key) !== valueOf(live, key)
          ),
        'the line the deploy broke'
      )
      await run(
        page,
        `sed -i 's|^${broken} = .*|${broken} = ${valueOf(lastNight, broken)}|' /etc/inkwell/web.conf`
      )
      return
    }
    default:
      throw new Error(`No solution written for mission ${missionId}`)
  }
}

async function solveCluster(lab: Locator, fault: Lab['fault']) {
  await expect(lab.getByRole('heading', { level: 3, name: 'Simulated cluster' })).toBeVisible()
  await expect(lab.getByText(/simulated cluster symptoms? (is|are) still active/)).toBeVisible()
  switch (fault.kind) {
    case 'box-offline':
    case 'zone-failure':
      await lab.getByRole('button', { name: /^Bring Box [AB] online$/ }).click()
      break
    case 'pod-killed':
      await lab.getByRole('button', { name: 'Reconcile cluster' }).click()
      break
    default:
      await lab
        .getByRole('button', { name: `Roll back ${fault.target.replace('deployment/', '')}` })
        .click()
  }
  await expect(lab.getByText('All simulated cluster symptoms have cleared.')).toBeVisible()
}

async function solveLab(page: Page, runtime: Lab) {
  const lab = page.getByRole('region', { name: 'Lab environment' })
  const kind = runtime.fallbackOrder.at(-1)
  switch (kind) {
    case 'feauxbernetes':
      await solveCluster(lab, runtime.fault)
      return
    case 'linux-shell': {
      const missionId = need('missionId' in runtime ? runtime.missionId : undefined, 'a mission')
      await expect(lab.getByRole('heading', { level: 3, name: /^Terminal mission:/ })).toBeVisible()
      await solveMission(page, missionId)
      await expect(lab.getByText(/^Mission solved:/)).toBeVisible()
      return
    }
    case 'netpath': {
      const scenarioId = need(
        'scenarioId' in runtime ? runtime.scenarioId : undefined,
        'a scenario'
      )
      const answer = need(PLACEMENTS[scenarioId], `a placement for ${scenarioId}`)
      await expect(lab.getByText('2 request-path checks are still pending.')).toBeVisible()
      await lab.getByRole('radio', { name: new RegExp(`^${answer.hop}:`) }).check()
      await lab.getByRole('button', { name: 'Place it here' }).click()
      await lab.getByRole('radio', { name: answer.failed, exact: true }).check()
      await lab.getByRole('button', { name: 'That is what failed' }).click()
      await expect(lab.getByText(/^Failure placed and named:/).first()).toBeVisible()
      return
    }
    default:
      throw new Error(`No way to play runtime ${kind}`)
  }
}

async function backToCourseMap(page: Page) {
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Course map' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
}

async function playExercise(
  page: Page,
  title: string,
  runtime: Lab,
  options: { readonly restartFirst?: boolean; readonly axe?: string } = {}
) {
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await page.getByRole('button', { name: 'Start exercise' }).click()
  await expect(page.getByRole('button', { name: 'Submit attempt' })).toBeVisible()

  if (options.restartFirst) {
    const attemptId = page.locator('dt:text-is("Attempt ID") + dd')
    const first = await attemptId.textContent()
    await page.getByRole('button', { name: 'Restart exercise' }).click()
    await page
      .getByRole('dialog', { name: 'Restart this exercise?' })
      .getByRole('button', { name: 'Confirm restart' })
      .click()
    await expect(attemptId).not.toHaveText(need(first ?? undefined, 'an attempt ID'))
  }

  await solveLab(page, runtime)
  if (options.axe) await noAxeViolations(page, options.axe)
  await page.getByRole('button', { name: 'Submit attempt' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeVisible()
}

function moduleCard(page: Page, module: { readonly number: number; readonly title: string }) {
  return page
    .getByRole('region', { name: 'Act 1: Foundations' })
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { level: 3, name: `Module ${module.number} ${module.title}` }),
    })
}

test('Act I, from an empty browser: every module in order, then the act final unlocks Act II', async ({
  page,
}) => {
  test.setTimeout(240_000)

  await page.goto('./#/acts')
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
  await expect(page.getByRole('note')).toContainText('Preview')
  const foundations = page.getByRole('region', { name: 'Act 1: Foundations' })

  for (const [index, module] of act1.modules.entries()) {
    const where = `module 1.${module.number}`

    for (const lecture of module.lectures) {
      await foundations.getByRole('link', { name: lecture.title, exact: true }).click()
      await expect(page.getByRole('heading', { level: 1, name: lecture.title })).toBeVisible()
      await expect(page.getByText('Written brief')).toBeVisible()

      for (const question of lecture.quiz) {
        const correct = need(
          question.options.find((option) => option.id === question.correctOptionId),
          `a correct option for ${question.id}`
        )
        await page.getByRole('radio', { name: correct.label, exact: true }).check()
      }
      await page.getByRole('button', { name: 'Check answers' }).click()
      await expect(page.getByText('Quiz passed')).toBeVisible()
      await noAxeViolations(page, `${where}: ${lecture.id}, quiz passed`)

      await page.getByRole('link', { name: `Start practice: ${lecture.exercise.title}` }).click()
      await playExercise(page, lecture.exercise.title, lecture.exercise.runtime, {
        axe: `${where}: ${lecture.exercise.id}, solved`,
      })
      await backToCourseMap(page)
    }

    await foundations.getByRole('link', { name: module.outage.title, exact: true }).click()
    await playExercise(page, module.outage.title, module.outage.runtime, {
      restartFirst: index === 0,
      axe: `${where}: the outage, solved`,
    })
    await backToCourseMap(page)

    await expect(moduleCard(page, module).getByText('Passed', { exact: true })).toBeVisible()
    const next = act1.modules[index + 1]
    const afterNext = act1.modules[index + 2]
    if (next) {
      await expect(moduleCard(page, next).getByText('Unlocked', { exact: true })).toBeVisible()
    }
    if (afterNext) {
      await expect(moduleCard(page, afterNext).getByText('Locked', { exact: true })).toBeVisible()
    }
  }

  await expect(foundations.getByText('8 of 8 modules passed')).toBeVisible()
  await noAxeViolations(page, 'the course map, every Act I module passed')

  const actTwo = page.getByRole('region', { name: 'Act 2: On call' })
  await expect(actTwo.getByText('Unlocked', { exact: true })).toHaveCount(0)
  await foundations.getByRole('link', { name: act1.final.title }).click()
  await playExercise(page, act1.final.title, act1.final.runtime)
  await backToCourseMap(page)
  await expect(actTwo.getByText('Unlocked', { exact: true })).toHaveCount(1)
})

const savedTracks = (page: Page) =>
  page.evaluate(() => ({
    progress: localStorage.getItem('sra:progress:v1'),
    game: localStorage.getItem('feauxbernetes:v1'),
  }))

test("playing in Act I leaves a learner's track progress and game save as they were", async ({
  page,
}) => {
  await page.goto('./#/lesson/inkwell-change?track=practitioner')
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await page.goto('./play.html?lesson=inkwell-boxes&track=practitioner')
  await expect(page.getByRole('complementary', { name: 'Instructions' })).toBeVisible()

  await page.goto('./#/acts')
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
  const before = await savedTracks(page)
  expect(before.progress).not.toBeNull()
  expect(before.game).not.toBeNull()

  const lecture = need(act1.modules[0]?.lectures[0], 'the first lecture of Act I')
  await page
    .getByRole('region', { name: 'Act 1: Foundations' })
    .getByRole('link', { name: lecture.exercise.title, exact: true })
    .click()
  await playExercise(page, lecture.exercise.title, lecture.exercise.runtime)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: lecture.exercise.title })).toBeVisible()
  expect(await savedTracks(page)).toEqual(before)

  await page.goto('./#/lesson/inkwell-change?track=practitioner')
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
})
