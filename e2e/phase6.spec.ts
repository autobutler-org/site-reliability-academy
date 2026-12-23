import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Phase 6 end to end (#13): a learner with an empty browser opens the Practitioner course map and
 * plays the Phase 6 weeks in order, through the real UI. Weeks 25 and 26 extend this playthrough
 * in place, so what one week leaves behind is tested against the next.
 */

test.setTimeout(2 * 60_000)

async function noAxeViolations(page: Page, what: string) {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, what).toEqual([])
}

async function noSideways(page: Page, what: string) {
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  )
  expect(overflows, what).toBe(false)
}

async function completeLesson(page: Page, items: number) {
  const checkboxes = page.getByRole('region', { name: 'Check', exact: true }).getByRole('checkbox')
  await expect(checkboxes).toHaveCount(items)
  for (const checkbox of await checkboxes.all()) await checkbox.check()
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
}

const WEEK_24_CORRECT: readonly (readonly [string, string])[] = [
  [
    '2. Leader crash right after an async write',
    'A surviving follower is promoted to leader, but an acknowledged write is lost',
  ],
  [
    '3. Leaderless quorum with R + W = N under partition',
    'The write succeeds on one side, and a read returns stale data',
  ],
  [
    '4. Even 2-vs-2 split across two zones',
    'No quorum remains: no new leader is elected and writes are refused',
  ],
  [
    '5. Adding a fourth replica without changing R and W',
    'Split brain: both sides accept conflicting writes independently',
  ],
  [
    '6. Two replicas on one node pool',
    'No quorum remains: no new leader is elected and writes are refused',
  ],
]

test('Phase 6, week 24: from the course map through distributed-systems failure models to completion', async ({
  page,
}) => {
  await page.goto('./#/course/practitioner')
  await expect(page.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeVisible()

  const week24Card = page.getByText('Week 24', { exact: true }).locator('..')
  await expect(week24Card).not.toContainText('Coming soon')

  await page.getByRole('link', { name: 'Replication, quorums, and failure domains' }).click()
  await expect(page).toHaveURL(/#\/lesson\/distributed-systems-failure-models\?track=practitioner$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Replication, quorums, and failure domains' })
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: /GitHub's October 21 post-incident analysis/ })
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Keep' })).toHaveCount(0)
  await noAxeViolations(page, 'the week 24 lesson, before playing')

  // Scenario 1: make one wrong prediction to verify missed feedback and explanation.
  await expect(
    page.getByRole('heading', {
      level: 3,
      name: '1. Isolated leader on a 3-zone synchronous store',
    })
  ).toBeVisible()
  await page
    .getByRole('radio', { name: 'Split brain: both sides accept conflicting writes independently' })
    .check()
  await page.getByRole('button', { name: 'Run simulation and compare' }).click()

  const firstComparison = page.getByRole('region', { name: 'Simulation comparison' })
  await expect(firstComparison).toContainText('Prediction missed')
  await expect(firstComparison).toContainText(
    'Majority side elects a new leader and keeps serving; minority side refuses writes'
  )
  await expect(page.getByRole('button', { name: /1\. Isolated leader.*\(missed\)/ })).toBeVisible()
  await noAxeViolations(page, 'the week 24 lesson, after one wrong prediction')

  await page.getByRole('button', { name: 'Next scenario' }).click()

  // Scenarios 2 to 6: predict each outcome correctly to reach the 5-of-6 goal.
  for (let index = 0; index < WEEK_24_CORRECT.length; index += 1) {
    const [heading, choice] = WEEK_24_CORRECT[index]
    await expect(page.getByRole('heading', { level: 3, name: heading })).toBeVisible()
    await page.getByRole('radio', { name: choice }).check()
    await page.getByRole('button', { name: 'Run simulation and compare' }).click()

    const comparison = page.getByRole('region', { name: 'Simulation comparison' })
    await expect(comparison).toContainText('Prediction matched')
    await expect(comparison.getByRole('list', { name: 'Execution trace' })).toBeVisible()

    if (index < WEEK_24_CORRECT.length - 1) {
      await page.getByRole('button', { name: 'Next scenario' }).click()
    }
  }

  await expect(page.getByRole('status')).toContainText(
    'Goal met: 5 of 6 scenarios predicted correctly (required: 5).'
  )
  await noAxeViolations(page, 'the week 24 lesson, goal met')

  await page.setViewportSize({ width: 390, height: 800 })
  await noSideways(page, 'the week 24 lesson at phone width')
  await page.setViewportSize({ width: 1440, height: 900 })

  await completeLesson(page, 5)

  // Completion survives reload and shows Complete on the Practitioner course map.
  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Practitioner' })
    .click()
  await expect(page).toHaveURL(/#\/course\/practitioner$/)
  await expect(
    page.getByRole('link', { name: 'Replication, quorums, and failure domains' }).locator('..')
  ).toContainText('Complete')
})
