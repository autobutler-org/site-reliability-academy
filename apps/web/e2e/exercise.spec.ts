import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('renders the acts-and-modules course map with all acts, runs-in badges, navigation, and zero axe violations', async ({
  page,
}) => {
  await page.goto('./#/acts')
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
  await expect(page.getByRole('note')).toContainText('Preview')

  for (const act of [
    'Act 1: Foundations',
    'Act 2: On call',
    'Act 3: Change',
    'Act 4: Seeing',
    'Act 5: Resilience',
    'Act 6: AI',
    'Act 7: The loop',
  ]) {
    await expect(page.getByRole('region', { name: act })).toBeVisible()
  }

  for (const label of ['Browser', 'Cluster', 'Browser and cluster']) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
  }

  const courseMapAxe = await new AxeBuilder({ page }).analyze()
  expect(courseMapAxe.violations, 'acts course map').toEqual([])

  await page.getByRole('link', { name: 'Module 1.1 outage' }).click()
  await expect(page).toHaveURL(/#\/exercise\/outage-1-1$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Module 1.1 outage' })).toBeVisible()

  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Course map' })
    .click()
  await expect(page).toHaveURL(/#\/acts$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
})

test('starts, restarts with confirmation preserving notes, and submits a sample exercise with zero axe violations', async ({
  page,
}) => {
  await page.goto('./#/acts')
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()

  await page.getByRole('link', { name: 'Module 1.1 outage' }).click()
  await expect(page).toHaveURL(/#\/exercise\/outage-1-1$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Module 1.1 outage' })).toBeVisible()
  await expect(page.getByText(/Browser — Runs in your browser/)).toBeVisible()
  await expect(page.getByRole('timer', { name: 'Elapsed time' })).toHaveText('00:00')

  const initialAxe = await new AxeBuilder({ page }).analyze()
  expect(initialAxe.violations, 'initial exercise page').toEqual([])

  const notes = page.getByRole('textbox', { name: 'Investigation notes' })
  await notes.fill('Pod stuck in ImagePullBackOff because the registry secret is missing.')

  await page.getByRole('button', { name: 'Start exercise' }).click()
  await expect(page.getByRole('button', { name: 'Submit attempt' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Restart exercise' })).toBeVisible()

  const firstAttemptId = await page.locator('dt:text-is("Attempt ID") + dd').textContent()
  const firstVariant = await page.locator('dt:text-is("Variant") + dd').textContent()
  expect(firstAttemptId).toBeTruthy()
  expect(firstVariant).toBeTruthy()

  const untimedToggle = page.getByRole('checkbox', { name: 'Take this final without a clock' })
  await untimedToggle.check()
  await expect(page.getByRole('timer')).toHaveCount(0)
  await expect(page.getByText(/No clock is shown, for the same grade/)).toBeVisible()
  await untimedToggle.uncheck()
  await expect(page.getByRole('timer', { name: 'Elapsed time' })).toBeVisible()

  const restartButton = page.getByRole('button', { name: 'Restart exercise' })
  await restartButton.click()

  const dialog = page.getByRole('dialog', { name: 'Restart this exercise?' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText(/What will be reset/)).toBeVisible()
  await expect(dialog.getByText(/What will not be reset/)).toBeVisible()
  await expect(dialog.getByText(/notes are kept and will not be destroyed/)).toBeVisible()

  const focusInsideDialog = await dialog.evaluate((el) => el.contains(document.activeElement))
  expect(focusInsideDialog).toBe(true)

  const dialogAxe = await new AxeBuilder({ page }).analyze()
  expect(dialogAxe.violations, 'restart dialog open').toEqual([])

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(restartButton).toBeFocused()
  await expect(page.locator('dt:text-is("Attempt ID") + dd')).toHaveText(firstAttemptId!)
  await expect(notes).toHaveValue(
    'Pod stuck in ImagePullBackOff because the registry secret is missing.'
  )

  await restartButton.click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Confirm restart' }).click()
  await expect(dialog).toBeHidden()

  await expect(page.locator('dt:text-is("Attempt ID") + dd')).not.toHaveText(firstAttemptId!)
  await expect(page.locator('dt:text-is("Variant") + dd')).not.toHaveText(firstVariant!)
  await expect(notes).toHaveValue(
    'Pod stuck in ImagePullBackOff because the registry secret is missing.'
  )
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt history' })).toBeVisible()

  await page.getByRole('button', { name: 'Submit attempt' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeVisible()
  await expect(
    page
      .getByRole('status')
      .getByText('Pod stuck in ImagePullBackOff because the registry secret is missing.')
  ).toBeVisible()

  const gradedAxe = await new AxeBuilder({ page }).analyze()
  expect(gradedAxe.violations, 'graded exercise page').toEqual([])
})

test('the exercise page works at phone width without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('./#/exercise/outage-1-1')
  await expect(page.getByRole('heading', { level: 1, name: 'Module 1.1 outage' })).toBeVisible()
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  )
  expect(overflows).toBe(false)
})
