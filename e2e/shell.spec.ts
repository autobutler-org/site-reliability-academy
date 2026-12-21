import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('the academy landing page, route navigation, and not-found page pass axe', async ({
  page,
}) => {
  await page.goto('./')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Learn Site Reliability Engineering by doing the job',
    })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 3, name: 'Acts of modules, each ending in an outage' })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 3, name: 'Bring your own AI assistant' })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 3, name: 'The browser first, then the cloud' })
  ).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations, '#/').toEqual([])

  await page.goto('./#/course')
  await expect(page).toHaveURL(/#\/course\/practitioner$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations, '#/course/practitioner').toEqual([])

  await page.getByRole('link', { name: 'Reliability for Everyone' }).first().click()
  await expect(page).toHaveURL(/#\/course\/everyone$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
  ).toBeVisible()

  await page.getByRole('link', { name: 'Acts' }).click()
  await expect(page).toHaveURL(/#\/acts$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations, '#/acts').toEqual([])

  await page.getByRole('link', { name: 'Your progress' }).click()
  await expect(page).toHaveURL(/#\/progress$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Your progress' })).toBeVisible()

  await page.goto('./#/no-such-page')
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations, '#/no-such-page').toEqual([])

  await page.getByRole('link', { name: 'course map' }).click()
  await expect(page).toHaveURL(/#\/course\/practitioner$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeVisible()
})

test('the three-column layout, tab switching, deep links and locked tabs', async ({ page }) => {
  await page.goto('./play.html')

  // Three columns.
  await expect(page.getByRole('complementary', { name: 'Instructions' })).toBeVisible()
  await expect(page.getByRole('main', { name: 'Browser' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Ops Console' })).toBeVisible()

  // Opens on Flack, redirected to its default channel (#12).
  await expect(page.getByRole('tab', { name: /Flack/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/#\/flack\/platform$/)

  // Tab switching, by click and by keyboard.
  await page.getByRole('tab', { name: 'Argh CD' }).click()
  await expect(page.getByRole('tab', { name: 'Argh CD' })).toHaveAttribute('aria-selected', 'true')
  // Argh CD (#14) redirects its bare index route to its default sub-route.
  await expect(page).toHaveURL(/#\/argh-cd\/applications$/)
  await expect(page.getByRole('textbox', { name: 'Address' })).toHaveValue(
    'argh-cd.inkwell.internal/applications'
  )

  // Deep-linking survives a reload.
  await page.reload()
  await expect(page.getByRole('tab', { name: 'Argh CD' })).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/#\/argh-cd\/applications$/)

  // A locked tab can't be opened by URL either: redirected back to wherever you were (Argh CD, at
  // this point in the test), with an explanation.
  await page.goto('./play.html#/gitnub')
  await expect(page.getByRole('tab', { name: 'Argh CD' })).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/#\/argh-cd\/applications$/)
  await expect(page.getByRole('status')).toContainText("GitNub isn't open to you yet")

  // ...and a locked tab can't be opened by clicking it either.
  const gitnub = page.getByRole('tab', { name: /GitNub/ })
  await expect(gitnub).toHaveAttribute('aria-disabled', 'true')
  // `aria-disabled` (not a real `disabled` attribute — the button stays focusable) makes
  // Playwright's actionability check refuse a plain click; force it, the way a mouse actually
  // could, to prove the tab still doesn't switch.
  await gitnub.click({ force: true })
  await expect(page.getByRole('tab', { name: 'Argh CD' })).toHaveAttribute('aria-selected', 'true')
})

test('below 1100px wide, the small-screen notice replaces the layout', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 })
  await page.goto('./play.html')
  await expect(page.getByRole('note')).toContainText('works best on a laptop or desktop')
  await expect(page.getByRole('tablist', { name: 'Apps' })).toBeHidden()
})
