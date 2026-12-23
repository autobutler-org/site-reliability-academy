import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Phase 3 end to end (#9): a learner with an empty browser opens the Practitioner course map and
 * plays the Phase 3 weeks in order, through the real UI. Week 11 is the first one built; later
 * weeks extend this playthrough in place, so what one week leaves behind is tested against the
 * next.
 */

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

/** Ticks the lesson's whole checklist and marks it complete, as the Check section asks. */
async function completeLesson(page: Page, items: number) {
  const checkboxes = page.getByRole('region', { name: 'Check', exact: true }).getByRole('checkbox')
  await expect(checkboxes).toHaveCount(items)
  for (const checkbox of await checkboxes.all()) await checkbox.check()
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
}

const PAGE = 'A reader opens a published page'
const EDITOR = 'A writer opens the editor and starts typing'
const FEED = 'A subscriber’s feed shows the newest posts'
const EARNINGS = 'A writer checks this month’s earnings'

/** The SLI type, the way of counting and the measuring point that hold for each journey. */
const SPECIFICATIONS: readonly (readonly [string, RegExp, RegExp, RegExp])[] = [
  [PAGE, /^Availability/, /^Request-based/, /^Load balancer/],
  [EDITOR, /^Latency/, /^Request-based/, /^Client/],
  [FEED, /^Freshness/, /^Request-based/, /^Server/],
  [EARNINGS, /^Correctness/, /^Window-based/, /^Synthetic probe/],
]

async function specify(page: Page, journey: string, choices: readonly RegExp[]) {
  const card = page.getByRole('region', { name: journey })
  for (const name of choices) await card.getByRole('radio', { name }).check()
}

test('Phase 3, week 11: from the course map through SLI specifications to a target', async ({
  page,
}) => {
  await page.goto('./#/course/practitioner')
  await expect(page.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeVisible()

  await page.getByRole('link', { name: 'SLIs from user journeys' }).click()
  await expect(page).toHaveURL(/#\/lesson\/slis-from-user-journeys\?track=practitioner$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'SLIs from user journeys' })
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'More details about the October 4 outage' })
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 3, name: 'The SLI specification form' })
  ).toBeVisible()
  await noAxeViolations(page, 'the SLI lesson, before playing')

  // A first attempt that measures everything on the server, the number most teams already have.
  for (const [journey, type, basis] of SPECIFICATIONS) {
    await specify(page, journey, [type, basis, /^Server/])
  }
  const checkRegion = page.getByRole('region', { name: 'Check your specifications' })
  await checkRegion.getByRole('button', { name: 'Check my specifications' }).click()
  await expect(checkRegion).toContainText('Not yet:')
  await expect(checkRegion).toContainText('9 of 12')

  // The failure each wrong point missed is marked on the journey it belongs to.
  const pageFailures = page
    .getByRole('region', { name: PAGE })
    .getByRole('list', { name: /Last month’s failures/ })
    .getByRole('listitem')
  await expect(pageFailures.filter({ hasText: 'No healthy upstream' })).toContainText(
    'Your measuring point missed it'
  )
  await expect(pageFailures.filter({ hasText: 'long comment threads' })).toContainText(
    'Your measuring point saw it'
  )
  await expect(page.getByRole('region', { name: EDITOR })).toContainText(
    'Only the client’s own timing moved.'
  )
  await expect(page.getByRole('region', { name: EARNINGS })).toContainText(
    'Code cannot count its own mistakes'
  )
  // The feed is the one journey the server is right for, so its SLI is written out already.
  await expect(page.getByRole('region', { name: FEED })).toContainText('SLI implementation')
  await noAxeViolations(page, 'the SLI lesson, after a miss')

  for (const [journey, , , point] of SPECIFICATIONS) await specify(page, journey, [point])
  await checkRegion.getByRole('button', { name: 'Check my specifications' }).click()
  await expect(checkRegion).toContainText('Goal met:')
  await expect(checkRegion).toContainText('12 of 12')
  await expect(page.getByRole('region', { name: PAGE })).toContainText(
    'The proportion of valid page requests served successfully.'
  )
  await noAxeViolations(page, 'the SLI lesson, goal met')

  await page.setViewportSize({ width: 390, height: 800 })
  await noSideways(page, 'the SLI lesson at phone width')
  await page.setViewportSize({ width: 1440, height: 900 })

  // The Keep is written away from the page and scored here against the rubric.
  const keep = page.getByRole('region', { name: 'Keep' })
  await expect(keep.getByRole('heading', { level: 3, name: 'SLI specifications' })).toBeVisible()
  await expect(keep.getByRole('status')).toContainText('0 of 7 are yes.')
  for (const check of await keep.getByRole('checkbox').all()) await check.check()
  await expect(keep.getByRole('status')).toContainText('All 7 are yes: your work is finished.')
  await noAxeViolations(page, 'the SLI lesson, Keep scored')

  await completeLesson(page, 6)

  // On to the second lesson by the pager, as a learner would.
  await page
    .getByRole('navigation', { name: 'Lessons' })
    .getByRole('link', { name: /From an SLI to a target/ })
    .click()
  await expect(page).toHaveURL(/#\/lesson\/sli-to-slo-target\?track=practitioner$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'From an SLI to a target' })
  ).toBeVisible()
  await expect(page.getByRole('link', { name: /Roblox Return to Service/ })).toBeVisible()
  await noAxeViolations(page, 'the target lesson, before replay')

  // What sales was asked for: 99.9% does not survive the day of quiet 2% failures.
  const replay = page.getByRole('region', { name: 'Month replay and error budget' })
  await replay.getByRole('button', { name: 'Replay full month' }).click()
  await expect(replay.getByText(/Budget breached · Ran out on day 18/)).toBeVisible()

  const answer = page.getByRole('region', { name: 'Check your answer' })
  await answer.getByRole('radio', { name: '99.9%' }).check()
  await answer.getByRole('button', { name: 'Check answer' }).click()
  await expect(answer.getByRole('status')).toContainText('Not yet:')
  await expect(answer.getByRole('status')).toContainText('ran out on day 18')

  // Walk down the ladder: 99.8% holds for the whole month.
  await page
    .getByRole('region', { name: 'SLO settings' })
    .getByRole('radio', { name: /^99\.8%/ })
    .check()
  await expect(replay.getByText(/Within budget ·/)).toBeVisible()
  await answer.getByRole('radio', { name: '99.8%' }).check()
  await answer.getByRole('button', { name: 'Check answer' }).click()
  await expect(answer.getByRole('status')).toContainText('Goal met:')
  await noAxeViolations(page, 'the target lesson, goal met')

  await completeLesson(page, 4)

  // Both lessons survive a reload and show as complete on the course map.
  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Practitioner' })
    .click()
  await expect(page).toHaveURL(/#\/course\/practitioner$/)
  for (const title of ['SLIs from user journeys', 'From an SLI to a target']) {
    await expect(page.getByRole('link', { name: title }).locator('..')).toContainText('Complete')
  }
})
