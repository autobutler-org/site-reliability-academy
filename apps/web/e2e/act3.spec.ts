import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import act2 from '../../../packages/content/outline/act-2.json' with { type: 'json' }
import act3 from '../../../packages/content/outline/act-3.json' with { type: 'json' }

async function noAxeViolations(page: Page, what: string) {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, what).toEqual([])
}

function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`Expected ${what}`)
  return value
}

const actTwo = (page: Page) => page.getByRole('region', { name: 'Act 2: On call' })
const actThree = (page: Page) => page.getByRole('region', { name: 'Act 3: Change' })
const alertsInbox = (page: Page) => page.getByRole('region', { name: 'Alerts inbox' })
const lab = (page: Page) => page.getByRole('region', { name: 'Lab environment' })

function moduleCard(page: Page, module: { readonly number: number; readonly title: string }) {
  return actThree(page)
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

async function backToCourseMap(page: Page) {
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Course map' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
}

async function unlockActThree(page: Page) {
  await page.goto('./#/acts')
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
  await actTwo(page).getByRole('link', { name: act2.final.title }).click()
  await expect(page.getByRole('heading', { level: 1, name: act2.final.title })).toBeVisible()
  await page.getByRole('button', { name: 'Start exercise' }).click()

  const inbox = alertsInbox(page)
  await expect(inbox.getByText('3 firing')).toBeVisible()
  await inbox.getByRole('button', { name: 'Acknowledge CheckoutAvailabilityBurn' }).click()
  await inbox.getByRole('button', { name: 'Acknowledge EdgeTlsVerifyFailure' }).click()
  await inbox.getByRole('button', { name: 'Silence NightlySnapshotCpuHigh' }).click()
  const silenceDialog = page.getByRole('dialog', { name: 'Silence NightlySnapshotCpuHigh' })
  await silenceDialog
    .getByRole('textbox', { name: 'Reason' })
    .fill('Routine nightly snapshot job with no user impact.')
  await silenceDialog.getByRole('button', { name: 'Create silence' }).click()

  const panel = lab(page)
  await expect(panel.getByRole('heading', { level: 3, name: /^Terminal mission:/ })).toBeVisible()
  const prompt = (await panel.textContent()) ?? ''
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
  await expect(panel.getByText(/^Mission solved:/)).toBeVisible()

  await page.getByRole('button', { name: 'Submit attempt' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeVisible()
  await backToCourseMap(page)
}

test('Act III module 3.1 from /acts: lecture brief, quiz and cluster-runner unavailable notice', async ({
  page,
}) => {
  test.setTimeout(120_000)

  const module31 = need(act3.modules[0], 'module 3.1')
  const module32 = need(act3.modules[1], 'module 3.2')
  const lecture311 = need(module31.lectures[0], 'lecture 3.1.1')
  const quiz = need(lecture311.quiz, 'lecture 3.1.1 quiz')
  const practice = lecture311.exercise

  await unlockActThree(page)
  await expect(actThree(page).getByText('0 of 10 modules passed')).toBeVisible()
  await expect(moduleCard(page, module31).getByText('Unlocked', { exact: true })).toBeVisible()
  await expect(moduleCard(page, module32).getByText('Locked', { exact: true })).toBeVisible()
  await noAxeViolations(page, 'course map with Act III unlocked')

  await actThree(page).getByRole('link', { name: lecture311.title, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: lecture311.title })).toBeVisible()
  await expect(page.getByText('Written brief')).toBeVisible()
  await expect(page.getByText(/hermetic, reproducible builds/i)).toBeVisible()
  await noAxeViolations(page, 'module 3.1: lecture 3.1.1 brief')

  for (const question of quiz) {
    const correct = need(
      question.options.find((option) => option.id === question.correctOptionId),
      `correct option for ${question.id}`
    )
    await page.getByRole('radio', { name: correct.label, exact: true }).check()
  }
  await page.getByRole('button', { name: 'Check answers' }).click()
  await expect(page.getByText('Quiz passed')).toBeVisible()
  await noAxeViolations(page, 'module 3.1: lecture 3.1.1 quiz passed')

  await page.getByRole('link', { name: `Start practice: ${practice.title}` }).click()
  await expect(page.getByRole('heading', { level: 1, name: practice.title })).toBeVisible()
  await expect(page.getByText('Cluster — Runs on your cluster.')).toBeVisible()
  const runnerNotice = page.getByRole('region', { name: 'Lab runner not available yet' })
  await expect(runnerNotice).toBeVisible()
  await expect(
    runnerNotice.getByText(
      /This exercise needs the lab runner on your own Kubernetes cluster, and the runner is not available yet\./
    )
  ).toBeVisible()

  const panel = lab(page)
  await expect(
    panel.getByRole('heading', { level: 3, name: 'Cluster lab runner unavailable' })
  ).toBeVisible()
  await expect(panel.getByText('Not available yet', { exact: true })).toBeVisible()
  await expect(panel.getByRole('heading', { name: 'Cluster runner handoff' })).toHaveCount(0)
  await expect(panel.locator('pre')).toHaveCount(0)
  await noAxeViolations(page, 'module 3.1: practice 3.1.1 before starting')

  await page.getByRole('button', { name: 'Start exercise' }).click()
  await expect(page.getByRole('button', { name: 'Submit attempt' })).toBeDisabled()
  await expect(
    page.getByText(
      'Cannot submit because this exercise needs the cluster lab runner on your own cluster, and the runner is not available yet.'
    )
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 2, name: 'Lab runner not available yet' })
  ).toBeVisible()
  await expect(
    panel.getByRole('heading', { level: 3, name: 'Cluster lab runner unavailable' })
  ).toBeVisible()
  await expect(panel.getByRole('heading', { name: 'Cluster runner handoff' })).toHaveCount(0)
  await expect(panel.locator('pre')).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toHaveCount(0)
  await noAxeViolations(page, 'module 3.1: practice 3.1.1 after starting without runner')
})
