import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Phase 3 end to end (#9): a learner with an empty browser opens the Practitioner course map and
 * plays the Phase 3 weeks in order, through the real UI. Later weeks extend this playthrough in
 * place, so what one week leaves behind is tested against the next.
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

test('Phase 3, weeks 11 to 13: from the course map through SLIs, target, the error budget policy and burn-rate alerting', async ({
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

  // Week 12: the error budget policy, negotiated with a scripted product owner.
  await page.getByRole('link', { name: 'The error budget policy' }).click()
  await expect(page).toHaveURL(/#\/lesson\/error-budget-policy\?track=practitioner$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'The error budget policy' })
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: /TSB fined £48\.65m for operational resilience failings/ })
  ).toBeVisible()
  await expect(page.getByText(/the recording rules come with the local lab/).first()).toBeVisible()
  await expect(page.getByText(/Reliability for Everyone module 5/).first()).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Clause 1 of 4: When the budget is spent' })
  ).toBeVisible()
  await noAxeViolations(page, 'the week 12 lesson, before negotiating')

  // A first agreement with no teeth: nothing happens when the budget is spent.
  await page.getByRole('button', { name: /^Nothing automatic/ }).click()
  await expect(
    page.getByRole('heading', { name: 'Clause 3 of 4: What counts against the budget' })
  ).toBeFocused()
  await page.getByRole('button', { name: /^Everything a user felt counts/ }).click()
  await expect(page.getByText('Devon pushed back. Hold, or give way?')).toBeVisible()
  await noAxeViolations(page, 'the week 12 lesson, mid-negotiation')
  await page.getByRole('button', { name: 'Hold: it all counts' }).click()
  await page.getByRole('button', { name: /^While budget is left, product launches/ }).click()
  await expect(page.getByRole('heading', { name: 'The policy to sign' })).toBeFocused()
  await page.getByRole('button', { name: 'Sign it and start the quarter' }).click()
  for (let sprint = 1; sprint <= 6; sprint++) {
    await page.getByRole('button', { name: `Play sprint ${sprint} of 6` }).click()
    if (sprint < 6) {
      await expect(page.getByRole('heading', { name: `Sprint ${sprint} of 6` })).toBeFocused()
    }
  }
  await expect(page.getByRole('heading', { name: 'Morgan’s review' })).toBeFocused()
  await expect(page.getByText(/A budget with no consequence is a report/)).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Sprint 4 of 6' }).getByText(/down for 75 minutes/)
  ).toBeVisible()
  await expect(page.getByText('Ship, Ship, Override, Override, Override, Override')).toBeVisible()
  await noAxeViolations(page, 'the week 12 lesson, a toothless quarter reviewed')

  // Negotiate again: a freeze, an override with a price, an honest count, and a trade.
  await page.getByRole('button', { name: 'Negotiate again' }).click()
  await page.getByRole('button', { name: /^Feature launches stop/ }).click()
  await page.getByRole('button', { name: /^Nobody: the rule has no exceptions/ }).click()
  await expect(page.getByText(/a problem to take to the CTO/)).toBeVisible()
  await page.getByRole('button', { name: /^Add a path: the CTO decides/ }).click()
  await page.getByRole('button', { name: /^Everything a user felt counts/ }).click()
  await page.getByRole('button', { name: 'Hold: it all counts' }).click()
  await page.getByRole('button', { name: /^While budget is left, product launches/ }).click()
  await expect(
    page.getByRole('region', { name: 'The policy to sign' }).getByRole('listitem')
  ).toHaveCount(4)
  await page.getByRole('button', { name: 'Sign it and start the quarter' }).click()
  for (let sprint = 1; sprint <= 6; sprint++) {
    await page.getByRole('button', { name: `Play sprint ${sprint} of 6` }).click()
  }
  await expect(page.getByText(/The policy held: no launch went out/)).toBeVisible()
  await expect(page.getByText(/the hardened connection pool rode through it/)).toBeVisible()
  await expect(page.getByText('Ship, Ship, Fix, Ship, Ship, Ship')).toBeVisible()
  const agreements = page.getByRole('table', { name: 'Your agreements this visit' })
  await expect(agreements.getByRole('row')).toHaveCount(3)
  await expect(agreements.getByRole('row').nth(1)).toContainText('No, from sprint 3')
  await expect(agreements.getByRole('row').nth(2)).toContainText('Yes')
  await noAxeViolations(page, 'the week 12 lesson, an agreement that held')

  await page.setViewportSize({ width: 390, height: 800 })
  await noSideways(page, 'the week 12 lesson at phone width')
  await page.setViewportSize({ width: 1440, height: 900 })

  // The Keep is two documents written away from the page, scored against eight checks.
  const policyKeep = page.getByRole('region', { name: 'Keep' })
  await expect(
    policyKeep.getByRole('heading', {
      level: 3,
      name: 'An SLO document and an error budget policy',
    })
  ).toBeVisible()
  await expect(policyKeep.getByRole('status')).toContainText('0 of 8 are yes.')
  for (const check of await policyKeep.getByRole('checkbox').all()) await check.check()
  await expect(policyKeep.getByRole('status')).toContainText(
    'All 8 are yes: your work is finished.'
  )
  await noAxeViolations(page, 'the week 12 lesson, Keep scored')

  await completeLesson(page, 5)

  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Practitioner' })
    .click()
  await expect(page).toHaveURL(/#\/course\/practitioner$/)
  await expect(
    page.getByRole('link', { name: 'The error budget policy' }).locator('..')
  ).toContainText('Complete')

  // Week 13: Burn-rate alerting, reached directly from the course map.
  await page.getByRole('link', { name: 'Burn-rate alerting' }).click()
  await expect(page).toHaveURL(/#\/lesson\/alerting-on-slos\?track=practitioner$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Burn-rate alerting' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Knight Capital Americas LLC/ })).toBeVisible()
  await expect(page.getByText(/local-lab half of week 13/).first()).toBeVisible()
  await noAxeViolations(page, 'the week 13 lesson, before playing')

  // Step 1: replay the naive 5-minute threshold (3 blip noise pages + missed slow burn), then widen.
  const checkGoal = page.getByRole('region', { name: 'Check goal' })
  await checkGoal.getByRole('button', { name: 'Replay & check goal' }).click()
  await expect(checkGoal.getByRole('status')).toContainText('3 noise pages fired')

  const step1Rule = page.getByRole('group', { name: 'Error rate > 2% (5 min)' })
  await step1Rule.getByLabel('Long window').selectOption('60')
  await step1Rule.getByLabel('Burn-rate threshold (×)').fill('14.4')
  await checkGoal.getByRole('button', { name: 'Replay & check goal' }).click()
  await expect(checkGoal.getByRole('status')).toContainText('Goal met:')
  await expect(page.getByRole('region', { name: 'Step takeaway' })).toBeVisible()

  // Step 2: replay the single-window 1-hour rule (60 min reset lag), then add the 5-minute short window.
  await page.getByRole('button', { name: 'Next step: One burn-rate window' }).click()
  await expect(
    page.getByRole('heading', { level: 2, name: /Step 2: Why one burn-rate window is not enough/ })
  ).toBeVisible()
  await checkGoal.getByRole('button', { name: 'Replay & check goal' }).click()
  await expect(checkGoal.getByRole('status')).toContainText('Slow reset on:')

  const step2Rule = page.getByRole('group', { name: 'Single-window fast burn (1 hr @ 14.4×)' })
  await step2Rule.getByLabel('Short window').selectOption('5')
  await checkGoal.getByRole('button', { name: 'Replay & check goal' }).click()
  await expect(checkGoal.getByRole('status')).toContainText('Goal met:')

  // Step 3: replay fast-only (misses slow burn), then add 6 hr / 30 min @ 6× to reach the final goal.
  await page.getByRole('button', { name: 'Next step: Multi-window, multi-burn-rate' }).click()
  await expect(
    page.getByRole('heading', { level: 2, name: /Step 3: Multi-window, multi-burn-rate alerting/ })
  ).toBeVisible()
  await checkGoal.getByRole('button', { name: 'Replay & check goal' }).click()
  await expect(checkGoal.getByRole('status')).toContainText('Missed 1 of 2')

  await page.getByRole('button', { name: 'Add alert rule' }).click()
  const rule2 = page.getByRole('group', { name: 'Alert rule 2' })
  await rule2.getByLabel('Long window').selectOption('360')
  await rule2.getByLabel('Short window').selectOption('30')
  await rule2.getByLabel('Burn-rate threshold (×)').fill('6')
  await checkGoal.getByRole('button', { name: 'Replay & check goal' }).click()
  await expect(checkGoal.getByRole('status')).toContainText('Goal met: 2/2')
  await expect(
    page.getByText('All 3 steps complete. Write down your alert rules in the Keep below.')
  ).toBeVisible()
  await noAxeViolations(page, 'the week 13 lesson, progression complete')

  await page.setViewportSize({ width: 390, height: 800 })
  await noSideways(page, 'the week 13 lesson at phone width')
  await page.setViewportSize({ width: 1440, height: 900 })

  // Score the Keep against all seven rubric checks.
  const alertKeep = page.getByRole('region', { name: 'Keep' })
  await expect(
    alertKeep.getByRole('heading', { level: 3, name: 'Alert rules (browser half)' })
  ).toBeVisible()
  await expect(alertKeep.getByRole('status')).toContainText('0 of 7 are yes.')
  for (const check of await alertKeep.getByRole('checkbox').all()) await check.check()
  await expect(alertKeep.getByRole('status')).toContainText('All 7 are yes: your work is finished.')
  await noAxeViolations(page, 'the week 13 lesson, Keep scored')

  await completeLesson(page, 5)

  // Week 13 survives reload and shows Complete on the course map.
  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Practitioner' })
    .click()
  await expect(page).toHaveURL(/#\/course\/practitioner$/)
  await expect(page.getByRole('link', { name: 'Burn-rate alerting' }).locator('..')).toContainText(
    'Complete'
  )
})
