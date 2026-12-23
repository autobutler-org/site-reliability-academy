import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const LESSON = './#/lesson/linux-files-and-logs?track=practitioner'
const MISSIONS = [
  'Find the real config',
  'What went wrong at 14:00',
  'Follow one checkout',
  'Fix the one bad line',
]

async function noAxeViolations(page: Page, what: string) {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, what).toEqual([])
}

async function lastRow(page: Page) {
  return page.locator('.xterm-rows > div').evaluateAll((rows) =>
    rows
      .map((row) => (row.textContent ?? '').replace(/\u00a0/g, ' ').trimEnd())
      .filter(Boolean)
      .at(-1)
  )
}

async function solveWithShowMe(page: Page) {
  const goal = page.getByRole('heading', { level: 4 })
  await expect(goal).toHaveText('Goal')
  await page.getByRole('button', { name: 'Get a hint' }).click()
  await page.getByRole('button', { name: 'Get a hint' }).click()
  for (let press = 0; press < 6 && (await goal.textContent()) !== 'Solved'; press++) {
    await page.getByRole('button', { name: 'Show me' }).click()
    await expect.poll(() => lastRow(page)).not.toMatch(/\$$/)
    await page.keyboard.press('Enter')
    await expect.poll(() => lastRow(page)).toMatch(/\$$/)
  }
  await expect(goal).toHaveText('Solved')
}

test('week 5: every shell mission, solved with Show me, in order', async ({ page }) => {
  await page.goto(LESSON)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Files and logs, on call' })
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 4, name: 'Goal' })).toBeVisible()
  await noAxeViolations(page, 'the first mission, before playing')

  for (const [index, title] of MISSIONS.entries()) {
    await expect(page.getByRole('heading', { level: 3, name: title })).toBeVisible()
    await solveWithShowMe(page)
    await expect(page.getByRole('button', { name: new RegExp(`${title}.*solved`) })).toBeVisible()
    if (index < MISSIONS.length - 1)
      await page.getByRole('button', { name: 'Next mission' }).click()
  }
  await expect(page.getByRole('button', { name: 'Next mission' })).toHaveCount(0)
  await noAxeViolations(page, 'the last mission, solved')

  await page.getByRole('button', { name: 'Reset this box' }).click()
  await expect(page.getByRole('heading', { level: 4 })).toHaveText('Goal')
  await expect(page.getByText('The line the deploy broke is still broken.')).toBeVisible()
})

test('week 5: typing in the terminal, and zcat in the browser', async ({ page }) => {
  await page.goto(LESSON)
  await page.getByRole('button', { name: /What went wrong at 14:00/ }).click()
  await expect(page.getByRole('heading', { level: 4, name: 'Goal' })).toBeVisible()
  await page.locator('.xterm').click()
  await page.keyboard.type('zcat /var/log/billing/billing.log.2.gz | head -1')
  await page.keyboard.press('Enter')
  await expect.poll(() => lastRow(page)).toMatch(/\$$/)
  await expect(page.locator('.xterm-rows')).toContainText('INFO billing charge ok')
  await expect(page.locator('.xterm-rows')).not.toContainText('not in gzip format')
})
