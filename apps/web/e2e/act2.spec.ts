import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'

import act1 from '../../../packages/content/outline/act-1.json' with { type: 'json' }
import act2 from '../../../packages/content/outline/act-2.json' with { type: 'json' }
import act3 from '../../../packages/content/outline/act-3.json' with { type: 'json' }

type Lab = {
  readonly fallbackOrder: readonly string[]
  readonly fault: { readonly kind: string; readonly target: string }
  readonly missionId?: string
  readonly scenarioId?: string
}

const PLACEMENTS: Readonly<Record<string, { readonly hop: string; readonly failed: string }>> = {
  'checkout-spins': { hop: 'billing', failed: 'It is slow at its own work' },
  'everything-writes-slowly': { hop: 'database', failed: 'Its queries are slow' },
  'old-price': { hop: 'edge', failed: 'The edge is serving an old copy from its cache' },
  'search-unavailable': { hop: 'search', failed: 'It is refusing connections' },
  'team-plan-errors': { hop: 'web', failed: 'A bug in the app is returning errors' },
  'cert-wrong-name': { hop: 'tls', failed: 'The certificate is for a different name' },
  'cert-missing-intermediate': { hop: 'tls', failed: 'The certificate chain is missing a link' },
}

const ROOM_OPENED =
  'Incident room opened. Share updates with stakeholders and publish structured status-page updates as you investigate.'
const FIRST_REPORT = /^Customers are starting to report errors/
const INVESTIGATING_ACK = /^Thanks for posting the investigating update/
const SYMPTOM_CLEARED = 'Lab symptom checks report all symptoms cleared.'
const COWORKER_CLEARED = /^Looks like the customer-facing symptom just cleared/
const RESOLVED_ACK = /^Status page is green/

async function noAxeViolations(page: Page, what: string) {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, what).toEqual([])
}

function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`Expected ${what}`)
  return value
}

const actOne = (page: Page) => page.getByRole('region', { name: 'Act 1: Foundations' })
const actTwo = (page: Page) => page.getByRole('region', { name: 'Act 2: On call' })
const actThree = (page: Page) => page.getByRole('region', { name: 'Act 3: Change' })
const alertsInbox = (page: Page) => page.getByRole('region', { name: 'Alerts inbox' })
const room = (page: Page) => page.getByRole('region', { name: 'Incident room' })
const lab = (page: Page) => page.getByRole('region', { name: 'Lab environment' })
const debrief = (page: Page) => page.getByRole('region', { name: 'After the outage' })
const roomTimeline = (page: Page) =>
  room(page)
    .getByRole('list', { name: 'Incident room timeline' })
    .getByRole('listitem')
    .locator('p')

function moduleCard(page: Page, module: { readonly number: number; readonly title: string }) {
  return actTwo(page)
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { level: 3, name: `Module ${module.number} ${module.title}` }),
    })
}

async function run(page: Page, command: string): Promise<string> {
  const entries = page.getByLabel('Shell output').locator('pre')
  const before = await entries.count()
  await page.getByRole('textbox', { name: /^Shell command/ }).fill(command)
  await page.getByRole('button', { name: 'Run command' }).click()
  await expect(entries).toHaveCount(before + 1)
  return (await entries.last().textContent()) ?? ''
}

async function solveMission(page: Page, missionId: string) {
  switch (missionId) {
    case 'log-one-request': {
      const prompt = (await lab(page).textContent()) ?? ''
      const account = need(/acct-\d+/.exec(prompt)?.[0], 'the customer account in the prompt')
      const notes = need(
        /\/srv\/incidents\/INC-\d+\/notes\.txt/.exec(prompt)?.[0],
        'the incident notes path in the prompt'
      )
      const accessLines = await run(page, `grep ${account} /var/log/web/access.log`)
      const failedLine = need(
        accessLines.split('\n').find((line) => line.includes('status=502')),
        'the failed checkout line in web access log'
      )
      const requestId = need(/req=([a-z0-9-]+)/.exec(failedLine)?.[1], 'the failing request ID')
      const trace = await run(page, `grep -r ${requestId} /var/log`)
      const service = need(
        /ERROR (billing|payments)\b/.exec(trace)?.[1],
        'the service that logged the error'
      )
      await run(page, `echo "${requestId} ${service}" >> ${notes}`)
      return
    }
    case 'log-what-broke': {
      const prompt = (await lab(page).textContent()) ?? ''
      const notes = need(
        /\/srv\/incidents\/INC-\d+\/notes\.txt/.exec(prompt)?.[0],
        'the incident notes path in the prompt'
      )
      const errors = await run(
        page,
        "(zcat /var/log/billing/billing.log.2.gz; cat /var/log/billing/billing.log.1) | grep 'ERROR billing'"
      )
      const code = need(/code=(BIL-\d+)/.exec(errors)?.[1], 'the real billing error code')
      await run(page, `echo "${code}" >> ${notes}`)
      return
    }
    case 'runbook-verify': {
      const service = await run(page, 'cat /etc/inkwell/services/worker')
      const runbook = await run(page, 'cat /srv/runbooks/worker.md')
      const live = need(/config = (\S+)/.exec(service)?.[1], 'the live worker config path')
      const healthUrl = need(/health_url = (\S+)/.exec(service)?.[1], 'the worker health URL')
      const stale = need(/Config: (\S+)/.exec(runbook)?.[1], 'the stale config path')
      await run(
        page,
        `sed -i "s|${stale}|${live}|; s|Verify: TBD|Verify: curl -sf ${healthUrl}|" /srv/runbooks/worker.md`
      )
      return
    }
    case 'nightly-restart-runbook': {
      const log = await run(page, 'cat /var/log/worker/worker.log')
      const service = await run(page, 'cat /etc/inkwell/services/worker')
      const lockPath = need(/lockfile (\S+)/.exec(log)?.[1], 'the stale lockfile path')
      const verifyUrl = need(/verify_url = (\S+)/.exec(service)?.[1], 'the verify URL')
      await run(
        page,
        `rm ${lockPath} && printf 'Remove stale lockfile: %s\\nVerify: %s\\n' '${lockPath}' '${verifyUrl}' > /srv/runbooks/worker-nightly.md`
      )
      return
    }
    case 'runaway-remediator': {
      const prompt = (await lab(page).textContent()) ?? ''
      const notes = need(
        /\/srv\/incidents\/INC-\d+\/notes\.txt/.exec(prompt)?.[0],
        'the incident notes path in the prompt'
      )
      const remLog = await run(page, 'cat /var/log/automation/remediator.log')
      const trigger = need(/ERROR remediator (\S+)/.exec(remLog)?.[1], 'the trigger metric name')
      const settingKey = need(/rewriting (\S+) to 0/.exec(remLog)?.[1], 'the rewritten setting key')
      const backup = await run(page, 'cat /srv/backup/web.conf')
      const goodLine = need(
        backup.split('\n').find((line) => line.startsWith(`${settingKey} = `)),
        'the backup setting line'
      )
      await run(
        page,
        `sed -i 's/^enabled = .*/enabled = false/' /etc/inkwell/remediator.conf && sed -i 's/^${settingKey} = .*/${goodLine}/' /etc/inkwell/web.conf && echo "${trigger}" >> ${notes}`
      )
      return
    }
    case 'act2-oncall-capstone': {
      const prompt = (await lab(page).textContent()) ?? ''
      const notes = need(
        /\/srv\/incidents\/INC-\d+\/notes\.txt/.exec(prompt)?.[0],
        'the incident notes path in the prompt'
      )
      const errors = await run(
        page,
        "(zcat /var/log/checkout/checkout.log.1.gz; cat /var/log/checkout/checkout.log) | grep 'ERROR checkout'"
      )
      const code = need(/code=(CHK-\d+)/.exec(errors)?.[1], 'the 03:00 checkout error code')
      await run(
        page,
        `sed -i 's/^enabled = .*/enabled = false/' /etc/inkwell/auto-rotate.conf && cat /srv/tls/issued/leaf-current.pem /srv/tls/issued/intermediate.pem > /etc/inkwell/tls/fullchain.pem && echo "${code}" >> ${notes}`
      )
      return
    }
    default:
      throw new Error(`No solution written for mission ${missionId}`)
  }
}

async function solveCluster(panel: Locator, fault: Lab['fault']) {
  await expect(panel.getByRole('heading', { level: 3, name: 'Simulated cluster' })).toBeVisible()
  await expect(panel.getByText(/simulated cluster symptoms? (is|are) still active/)).toBeVisible()
  switch (fault.kind) {
    case 'box-offline':
    case 'zone-failure':
      await panel.getByRole('button', { name: /^Bring Box [AB] online$/ }).click()
      break
    case 'pod-killed':
      await panel.getByRole('button', { name: 'Reconcile cluster' }).click()
      break
    default:
      await panel
        .getByRole('button', { name: `Roll back ${fault.target.replace('deployment/', '')}` })
        .click()
  }
  await expect(panel.getByText('All simulated cluster symptoms have cleared.')).toBeVisible()
}

async function solveLab(page: Page, runtime: Lab) {
  const panel = lab(page)
  const kind = runtime.fallbackOrder.at(-1)
  switch (kind) {
    case 'feauxbernetes':
      await solveCluster(panel, runtime.fault)
      return
    case 'linux-shell': {
      const missionId = need(runtime.missionId, 'a shell mission ID')
      await expect(
        panel.getByRole('heading', { level: 3, name: /^Terminal mission:/ })
      ).toBeVisible()
      await solveMission(page, missionId)
      await expect(panel.getByText(/^Mission solved:/)).toBeVisible()
      return
    }
    case 'netpath': {
      const scenarioId = need(runtime.scenarioId, 'a netpath scenario ID')
      const answer = need(PLACEMENTS[scenarioId], `a placement for ${scenarioId}`)
      await expect(panel.getByText('2 request-path checks are still pending.')).toBeVisible()
      await panel.getByRole('radio', { name: new RegExp(`^${answer.hop}:`) }).check()
      await panel.getByRole('button', { name: 'Place it here' }).click()
      await panel.getByRole('radio', { name: answer.failed, exact: true }).check()
      await panel.getByRole('button', { name: 'That is what failed' }).click()
      await expect(panel.getByText(/^Failure placed and named:/).first()).toBeVisible()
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
    await expect(attemptId).not.toHaveText(need(first, 'an attempt ID'))
  }

  await solveLab(page, runtime)
  if (options.axe) await noAxeViolations(page, options.axe)
  await page.getByRole('button', { name: 'Submit attempt' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeVisible()
}

async function unlockActTwo(page: Page) {
  await page.goto('./#/acts')
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
  await actOne(page).getByRole('link', { name: act1.final.title }).click()
  await playExercise(page, act1.final.title, act1.final.runtime)
  await backToCourseMap(page)
}

async function publishStatus(page: Page, status: string, summary: string) {
  await room(page).getByRole('combobox', { name: 'Status', exact: true }).selectOption(status)
  await room(page).getByRole('textbox', { name: 'Status-page summary' }).fill(summary)
  await room(page).getByRole('button', { name: 'Publish status update' }).click()
  await expect(room(page).getByText(`Status page: ${status}`)).toBeVisible()
}

test('Act II module 2.1 from /acts: lecture briefs and quizzes, paired practice exercises and outage unlock module 2.2', async ({
  page,
}) => {
  test.setTimeout(180_000)

  const module21 = need(act2.modules[0], 'module 2.1')
  const module22 = need(act2.modules[1], 'module 2.2')
  const module23 = need(act2.modules[2], 'module 2.3')
  const outage21Runtime = need(module21.outage.runtime, 'module 2.1 outage runtime')

  await unlockActTwo(page)
  await expect(actTwo(page).getByText('0 of 9 modules passed')).toBeVisible()
  await expect(moduleCard(page, module21).getByText('Unlocked', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module22).getByText('Locked', { exact: true })).toBeVisible()
  await noAxeViolations(page, 'course map with Act II unlocked')

  for (const lecture of module21.lectures) {
    const practiceRuntime = need(lecture.exercise.runtime, `${lecture.exercise.id} runtime`)
    const quiz = need(lecture.quiz, `${lecture.id} quiz`)

    await actTwo(page).getByRole('link', { name: lecture.title, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: lecture.title })).toBeVisible()
    await expect(page.getByText('Written brief')).toBeVisible()

    for (const question of quiz) {
      const correct = need(
        question.options.find((option) => option.id === question.correctOptionId),
        `correct option for ${question.id}`
      )
      await page.getByRole('radio', { name: correct.label, exact: true }).check()
    }
    await page.getByRole('button', { name: 'Check answers' }).click()
    await expect(page.getByText('Quiz passed')).toBeVisible()
    await noAxeViolations(page, `module 2.1: ${lecture.id}, quiz passed`)

    await page.getByRole('link', { name: `Start practice: ${lecture.exercise.title}` }).click()
    await playExercise(page, lecture.exercise.title, practiceRuntime, {
      axe: `module 2.1: ${lecture.exercise.id}, solved`,
    })
    await backToCourseMap(page)
  }

  await actTwo(page).getByRole('link', { name: module21.outage.title, exact: true }).click()
  await playExercise(page, module21.outage.title, outage21Runtime, {
    restartFirst: true,
    axe: 'module 2.1: outage solved',
  })
  await backToCourseMap(page)

  await expect(actTwo(page).getByText('1 of 9 modules passed')).toBeVisible()
  await expect(moduleCard(page, module21).getByText('Passed', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module22).getByText('Unlocked', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module23).getByText('Locked', { exact: true })).toBeVisible()
  await noAxeViolations(page, 'course map after passing module 2.1')
})

test('Act II modules 2.2–2.4: rollback triage, incident room status updates, and the 2.4 disguised rematch with debrief and rematch panels', async ({
  page,
}) => {
  test.setTimeout(180_000)

  const module21 = need(act2.modules[0], 'module 2.1')
  const module22 = need(act2.modules[1], 'module 2.2')
  const module23 = need(act2.modules[2], 'module 2.3')
  const module24 = need(act2.modules[3], 'module 2.4')
  const module25 = need(act2.modules[4], 'module 2.5')

  await unlockActTwo(page)

  await actTwo(page).getByRole('link', { name: module21.outage.title, exact: true }).click()
  await playExercise(
    page,
    module21.outage.title,
    need(module21.outage.runtime, 'module 2.1 outage runtime')
  )
  await backToCourseMap(page)
  await expect(moduleCard(page, module22).getByText('Unlocked', { exact: true })).toBeVisible()

  await actTwo(page).getByRole('link', { name: module22.outage.title, exact: true }).click()
  await playExercise(
    page,
    module22.outage.title,
    need(module22.outage.runtime, 'module 2.2 outage runtime'),
    { axe: 'module 2.2: outage solved' }
  )
  await backToCourseMap(page)
  await expect(moduleCard(page, module22).getByText('Passed', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module23).getByText('Unlocked', { exact: true })).toBeVisible()

  await actTwo(page).getByRole('link', { name: module23.outage.title, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: module23.outage.title })).toBeVisible()
  await page.getByRole('button', { name: 'Start exercise' }).click()
  await expect(roomTimeline(page)).toHaveText([ROOM_OPENED, FIRST_REPORT])

  await publishStatus(
    page,
    'Investigating',
    'Multiple Inkwell services are degraded. We are investigating and will update within 15 minutes.'
  )
  await expect(roomTimeline(page)).toHaveText([
    ROOM_OPENED,
    FIRST_REPORT,
    'Multiple Inkwell services are degraded. We are investigating and will update within 15 minutes.',
    INVESTIGATING_ACK,
  ])

  await solveLab(page, need(module23.outage.runtime, 'module 2.3 outage runtime'))
  await publishStatus(
    page,
    'Resolved',
    'All services have recovered after restoring the offline compute node.'
  )
  await expect(roomTimeline(page)).toHaveText([
    ROOM_OPENED,
    FIRST_REPORT,
    'Multiple Inkwell services are degraded. We are investigating and will update within 15 minutes.',
    INVESTIGATING_ACK,
    SYMPTOM_CLEARED,
    COWORKER_CLEARED,
    'All services have recovered after restoring the offline compute node.',
    RESOLVED_ACK,
  ])
  await noAxeViolations(page, 'module 2.3: outage solved with incident room updates')
  await page.getByRole('button', { name: 'Submit attempt' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeVisible()
  await backToCourseMap(page)
  await expect(moduleCard(page, module23).getByText('Passed', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module24).getByText('Unlocked', { exact: true })).toBeVisible()

  await actTwo(page).getByRole('link', { name: module24.outage.title, exact: true }).click()
  await playExercise(
    page,
    module24.outage.title,
    need(module24.outage.runtime, 'module 2.4 outage runtime'),
    { axe: 'module 2.4: rematch outage solved' }
  )

  const panel = debrief(page)
  await expect(
    panel.getByRole('list', { name: 'Stages of this outage' }).getByRole('listitem')
  ).toHaveText(['1. Outage', '2. Debrief', '3. Rematch'])

  await panel
    .getByRole('textbox', { name: 'Summary' })
    .fill(
      'Team-plan customers saw editor errors after web 2.9.0 deployed without handling missing seat counts. Rolling back ended the impact.'
    )
  await panel
    .getByRole('textbox', { name: 'User impact and error budget spent' })
    .fill('Team-plan editor loads failed for several minutes, spending part of the monthly budget.')
  await panel
    .getByRole('textbox', { name: 'Entry 1: what happened, was seen or was decided' })
    .fill(
      'Ruled out the nightly database backup CPU climb and confirmed web 2.9.0 threw on team-plan accounts.'
    )
  await panel
    .getByRole('textbox', { name: 'Contributing factor 1' })
    .fill('Release tests did not cover team-plan accounts with an unset seat count.')
  await panel
    .getByRole('textbox', { name: 'Action item 1' })
    .fill(
      'Alex adds a regression test for unset team seat counts by May 19, done when CI fails on a missing seat count.'
    )
  await panel
    .getByRole('textbox', { name: 'Handoff note' })
    .fill('Keep an eye on team-plan editor 5xx during the next web rollout.')
  await panel.getByRole('button', { name: 'Submit postmortem' }).click()
  await expect(panel.getByText('Structure complete')).toBeVisible()

  await panel.getByRole('checkbox', { name: /^I read it against the rubric/ }).check()
  await panel.getByRole('button', { name: 'Continue to the rematch' }).click()
  await expect(
    panel.getByRole('heading', {
      level: 3,
      name: 'Rematch: the same incident, with your assistant',
    })
  ).toBeVisible()
  await expect(
    panel.getByRole('textbox', { name: 'Incident evidence for your assistant' })
  ).toBeVisible()
  await noAxeViolations(page, 'module 2.4: rematch panel')

  await panel
    .getByRole('textbox', { name: 'Where the assistant was faster' })
    .fill('It summarized the timeline of changes and alerts right away.')
  await panel
    .getByRole('textbox', { name: 'Where the assistant was confidently wrong' })
    .fill(
      'It blamed the database CPU climb without checking whether the same backup ran yesterday.'
    )
  await panel.getByRole('button', { name: 'Record comparison' }).click()
  await expect(panel.getByText('Debrief complete')).toBeVisible()
  await expect(
    panel.getByRole('heading', { level: 3, name: 'Your rematch comparison' })
  ).toBeVisible()
  await noAxeViolations(page, 'module 2.4: debrief and rematch complete')

  await backToCourseMap(page)
  await expect(actTwo(page).getByText('4 of 9 modules passed')).toBeVisible()
  await expect(moduleCard(page, module24).getByText('Passed', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module25).getByText('Unlocked', { exact: true })).toBeVisible()
})

test('Act II modules 2.5–2.9 and Act II final: full module 2.5 loop, shift alert noise rejection in 2.8, missing intermediate in 2.9, and unlocking Act III', async ({
  page,
}) => {
  test.setTimeout(180_000)

  const module25 = need(act2.modules[4], 'module 2.5')
  const module26 = need(act2.modules[5], 'module 2.6')
  const module27 = need(act2.modules[6], 'module 2.7')
  const module28 = need(act2.modules[7], 'module 2.8')
  const module29 = need(act2.modules[8], 'module 2.9')
  const module31 = need(act3.modules[0], 'module 3.1')

  await unlockActTwo(page)

  for (const earlier of act2.modules.slice(0, 4)) {
    await actTwo(page).getByRole('link', { name: earlier.outage.title, exact: true }).click()
    await playExercise(
      page,
      earlier.outage.title,
      need(earlier.outage.runtime, `${earlier.outage.id} runtime`)
    )
    await backToCourseMap(page)
  }

  await expect(moduleCard(page, module25).getByText('Unlocked', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module26).getByText('Locked', { exact: true })).toBeVisible()

  for (const lecture of module25.lectures) {
    const practiceRuntime = need(lecture.exercise.runtime, `${lecture.exercise.id} runtime`)
    const quiz = need(lecture.quiz, `${lecture.id} quiz`)

    await actTwo(page).getByRole('link', { name: lecture.title, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: lecture.title })).toBeVisible()
    await expect(page.getByText('Written brief')).toBeVisible()

    for (const question of quiz) {
      const correct = need(
        question.options.find((option) => option.id === question.correctOptionId),
        `correct option for ${question.id}`
      )
      await page.getByRole('radio', { name: correct.label, exact: true }).check()
    }
    await page.getByRole('button', { name: 'Check answers' }).click()
    await expect(page.getByText('Quiz passed')).toBeVisible()

    await page.getByRole('link', { name: `Start practice: ${lecture.exercise.title}` }).click()
    await playExercise(page, lecture.exercise.title, practiceRuntime)
    await backToCourseMap(page)
  }

  await actTwo(page).getByRole('link', { name: module25.outage.title, exact: true }).click()
  await playExercise(
    page,
    module25.outage.title,
    need(module25.outage.runtime, 'module 2.5 outage runtime'),
    { axe: 'module 2.5: outage solved' }
  )
  await backToCourseMap(page)
  await expect(moduleCard(page, module25).getByText('Passed', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module26).getByText('Unlocked', { exact: true })).toBeVisible()

  for (const mid of [module26, module27]) {
    await actTwo(page).getByRole('link', { name: mid.outage.title, exact: true }).click()
    await playExercise(page, mid.outage.title, need(mid.outage.runtime, `${mid.outage.id} runtime`))
    await backToCourseMap(page)
  }
  await expect(moduleCard(page, module28).getByText('Unlocked', { exact: true })).toBeVisible()

  await actTwo(page).getByRole('link', { name: module28.outage.title, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: module28.outage.title })).toBeVisible()
  await page.getByRole('button', { name: 'Start exercise' }).click()
  const inbox28 = alertsInbox(page)
  await expect(inbox28.getByText('3 firing')).toBeVisible()

  await inbox28.getByRole('button', { name: 'Acknowledge BillingCheckoutErrorsHigh' }).click()
  await inbox28.getByRole('button', { name: 'Acknowledge SearchReplicaUnavailable' }).click()
  await inbox28.getByRole('button', { name: 'Acknowledge BackupHostCpuHigh' }).click()
  await expect(inbox28.getByRole('tab', { name: 'Acknowledged (3)' })).toBeVisible()
  await solveLab(page, need(module28.outage.runtime, 'module 2.8 outage runtime'))
  await page.getByRole('button', { name: 'Submit attempt' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt failed' })).toBeVisible()

  await page.getByRole('button', { name: 'Start new attempt' }).click()
  await expect(inbox28.getByText('3 firing')).toBeVisible()
  await inbox28.getByRole('button', { name: 'Acknowledge BillingCheckoutErrorsHigh' }).click()
  await inbox28.getByRole('button', { name: 'Acknowledge SearchReplicaUnavailable' }).click()
  await inbox28.getByRole('button', { name: 'Silence BackupHostCpuHigh' }).click()
  const silenceDialog = page.getByRole('dialog', { name: 'Silence BackupHostCpuHigh' })
  await silenceDialog
    .getByRole('textbox', { name: 'Reason' })
    .fill('Routine nightly snapshot on isolated backup host; no customer traffic.')
  await silenceDialog.getByRole('button', { name: 'Create silence' }).click()
  await expect(inbox28.getByRole('tab', { name: 'Acknowledged (2)' })).toBeVisible()
  await expect(inbox28.getByRole('tab', { name: 'Silenced (1)' })).toBeVisible()
  await solveLab(page, need(module28.outage.runtime, 'module 2.8 outage runtime'))
  await noAxeViolations(page, 'module 2.8: shift alerts triaged and cluster mitigated')
  await page.getByRole('button', { name: 'Submit attempt' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeVisible()
  await backToCourseMap(page)
  await expect(moduleCard(page, module28).getByText('Passed', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module29).getByText('Unlocked', { exact: true })).toBeVisible()

  await actTwo(page).getByRole('link', { name: module29.outage.title, exact: true }).click()
  await playExercise(
    page,
    module29.outage.title,
    need(module29.outage.runtime, 'module 2.9 outage runtime'),
    { axe: 'module 2.9: missing intermediate solved' }
  )
  await backToCourseMap(page)
  await expect(actTwo(page).getByText('9 of 9 modules passed')).toBeVisible()

  await actTwo(page).getByRole('link', { name: act2.final.title, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: act2.final.title })).toBeVisible()
  await page.getByRole('button', { name: 'Start exercise' }).click()
  const inboxFinal = alertsInbox(page)
  await expect(inboxFinal.getByText('3 firing')).toBeVisible()
  await inboxFinal.getByRole('button', { name: 'Acknowledge CheckoutAvailabilityBurn' }).click()
  await inboxFinal.getByRole('button', { name: 'Acknowledge EdgeTlsVerifyFailure' }).click()
  await inboxFinal.getByRole('button', { name: 'Silence NightlySnapshotCpuHigh' }).click()
  const finalSilence = page.getByRole('dialog', { name: 'Silence NightlySnapshotCpuHigh' })
  await finalSilence
    .getByRole('textbox', { name: 'Reason' })
    .fill('Routine nightly snapshot job with no user impact.')
  await finalSilence.getByRole('button', { name: 'Create silence' }).click()
  await solveLab(page, need(act2.final.runtime, 'Act II final runtime'))
  await noAxeViolations(page, 'Act II final: alerts triaged and capstone solved')
  await page.getByRole('button', { name: 'Submit attempt' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeVisible()
  await backToCourseMap(page)

  await expect(
    actThree(page)
      .getByRole('listitem')
      .filter({
        has: page.getByRole('heading', {
          level: 3,
          name: `Module ${module31.number} ${module31.title}`,
        }),
      })
      .getByText('Unlocked', { exact: true })
  ).toBeVisible()
})
