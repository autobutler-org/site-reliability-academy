import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const LESSON = './#/lesson/follow-the-packet?track=practitioner'
const SCENARIOS = [
  'Something went wrong',
  'Search is unavailable',
  'A plain white 503',
  'Your connection is not private',
  'More and more people',
  'The old price',
  'Gateway Timeout',
  'Checkout spins',
  'Slow saves, slow exports, slow checkout',
  "Maplewood can't load Inkwell",
]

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

async function place(page: Page, hop: string) {
  await page.getByRole('radio', { name: new RegExp(`^${hop}:`) }).check()
  await page.getByRole('button', { name: 'Place it here' }).click()
}

test('week 6: every scenario in order, then the request-path diagram', async ({ page }) => {
  await page.goto(LESSON)
  await expect(page.getByRole('heading', { level: 1, name: 'Follow the packet' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 4, name: /^dig:/ })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3, name: `1. ${SCENARIOS[0]}` })).toBeVisible()
  await noAxeViolations(page, 'the first scenario, before playing')

  await place(page, 'database')
  const placements = page.getByRole('list', { name: 'Placements so far' })
  await expect(placements).toContainText('the backup')
  await expect(placements).not.toContainText(/incorrect/i)
  await noAxeViolations(page, 'after a wrong placement')

  await page
    .getByRole('list', { name: "Inkwell's request path" })
    .getByRole('listitem')
    .filter({ hasText: 'The website and editor' })
    .getByRole('button', { name: 'Log' })
    .click()
  await expect(page.getByRole('article', { name: 'web log' })).toContainText('TypeError')
  await place(page, 'web')
  await page.getByRole('radio', { name: 'A bug in the app is returning errors' }).check()
  await page.getByRole('button', { name: 'That is what failed' }).click()
  const wrapUp = page.getByRole('region', { name: 'Wrap-up' })
  await expect(wrapUp).toContainText(
    'This attempt: 1 observation opened, 0 hints, 1 wrong placement.'
  )
  await page.getByRole('button', { name: 'Next scenario' }).click()

  for (const [index, title] of SCENARIOS.entries()) {
    if (index === 0) continue
    await expect(
      page.getByRole('heading', { level: 3, name: `${index + 1}. ${title}` })
    ).toBeVisible()
    for (let rung = 0; rung < 3; rung++) {
      await page.getByRole('button', { name: 'Get a hint' }).click()
    }
    await page.getByRole('button', { name: 'Show me' }).click()
    await expect(wrapUp).toContainText('shown the answer')
    await expect(
      page.getByRole('button', { name: new RegExp(`^${index + 1}\\. .*\\(solved\\)$`) })
    ).toBeVisible()
    if (index < SCENARIOS.length - 1)
      await page.getByRole('button', { name: 'Next scenario' }).click()
  }
  await expect(page.getByText('All 10 scenarios solved.')).toBeVisible()
  await noAxeViolations(page, 'the last scenario, solved')

  const keep = page.getByRole('region', { name: 'Keep' })
  await expect(keep.getByRole('status')).toContainText('0 of 9 are yes.')
  for (const check of await keep.getByRole('checkbox').all()) await check.check()
  await expect(keep.getByRole('status')).toContainText('All 9 are yes: your diagram is finished.')
  await noAxeViolations(page, 'the Keep, scored')
})

test('week 6: commands from menus, at phone width, and any scenario after a reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto(LESSON)
  await page.getByRole('button', { name: /^4\. Your connection is not private/ }).click()
  await page.getByLabel('Command', { exact: true }).selectOption('openssl')
  await page.getByLabel('From', { exact: true }).selectOption('probe-ap')
  await page.getByRole('button', { name: 'Run' }).click()
  await expect(
    page.getByRole('article', { name: 'openssl s_client inkwell.example, from a probe in ap' })
  ).toContainText('Verify return code: 10 (certificate has expired)')
  await page
    .getByRole('list', { name: "Inkwell's request path" })
    .getByRole('listitem')
    .filter({ hasText: 'Accounts, documents, orders' })
    .getByRole('button', { name: 'Dashboard', exact: true })
    .click()
  await expect(page.getByRole('article', { name: 'Database dashboard' })).toContainText(
    'Connections in use: 20 of 100'
  )
  await noSideways(page, 'a command and a dashboard open, at phone width')
  await noAxeViolations(page, 'a command and a dashboard open, at phone width')

  await page.reload()
  await expect(page.getByText('0 of 10 scenarios solved.')).toBeVisible()
  await page.getByRole('button', { name: /^6\. The old price/ }).click()
  await expect(page.getByRole('article', { name: /^curl -v .*pricing/ })).toContainText(
    'age: 12600'
  )
})
