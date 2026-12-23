import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const LESSON = './#/lesson/inkwell-nines?track=practitioner'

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

test('the nines game: play six months, then keep an SLO', async ({ page }) => {
  await page.goto(LESSON)
  await expect(page.getByRole('heading', { level: 1, name: 'What each nine costs' })).toBeVisible()
  await noAxeViolations(page, 'lesson page, before playing')

  for (let month = 1; month <= 6; month++) {
    await expect(page.getByRole('heading', { name: `Month ${month} of 6` })).toBeVisible()
    await page.getByRole('button', { name: 'Ship the next feature' }).click()
    await expect(page.getByRole('heading', { name: `Month ${month} report` })).toBeVisible()
  }

  await expect(page.getByRole('heading', { name: 'Morgan’s review' })).toBeFocused()
  await expect(page.getByRole('table', { name: 'Your runs of this game' })).toContainText(
    'This run'
  )
  await noAxeViolations(page, 'lesson page, at the review')

  // 100% isn't an SLO: Kai explains and asks again.
  await page.getByRole('button', { name: '100%', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('100% has none')

  await page.getByRole('button', { name: '99.9%', exact: true }).click()
  const keep = page.getByRole('region', { name: 'Keep' })
  await expect(keep).toContainText('99.9% of checkouts that succeed within 2 seconds, over 30 days')

  // The Keep is saved with course progress, so it survives a reload.
  await page.reload()
  await expect(page.getByRole('region', { name: 'Keep' })).toContainText(
    '99.9% of checkouts that succeed within 2 seconds'
  )
})

test('the nines game: promising 100% visibly costs more than it returns', async ({ page }) => {
  await page.goto(LESSON)
  await page.getByRole('button', { name: 'Promise 100%' }).click()
  await page.getByRole('button', { name: 'Promise 100% anyway' }).click()
  await expect(page.getByRole('button', { name: 'Ship the next feature' })).toBeDisabled()
  for (let month = 2; month <= 6; month++) {
    await page.getByRole('button', { name: 'Keep going' }).click()
  }

  await expect(page.getByText(/Promised 100%\. Delivered 99\.99\d\d%/)).toBeVisible()
  const ledger = page.getByRole('table', { name: 'What each nine cost and saved' })
  await expect(ledger.getByRole('row', { name: /^100%/ })).toContainText(
    'Cost more than it returned'
  )
})

test('the nines game fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(LESSON)
  await noSideways(page, 'first month')
  await page.getByRole('button', { name: 'Buy the next nine' }).click()
  await page.getByRole('button', { name: 'Keep going' }).click()
  for (let month = 3; month <= 6; month++) {
    await page.getByRole('button', { name: 'Ship the next feature' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Morgan’s review' })).toBeVisible()
  await noSideways(page, 'review')
})

test('Reliability for Everyone module 2: from the course map through a simulated year', async ({
  page,
}) => {
  await page.goto('./#/course/everyone')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
  ).toBeVisible()

  await page.getByRole('link', { name: 'How reliable is reliable enough?' }).click()
  await expect(page).toHaveURL(/#\/lesson\/how-reliable-is-enough\?track=everyone$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'How reliable is reliable enough?' })
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: "Fastly's summary of the June 8 outage" })
  ).toBeVisible()
  await expect(page.locator('input[type="text"], textarea')).toHaveCount(0)
  await noAxeViolations(page, 'module 2 lesson page, before playing')

  // First run: underspend by staying at 99% all year.
  for (let quarter = 1; quarter <= 4; quarter++) {
    await expect(page.getByRole('heading', { name: `Quarter ${quarter} of 4` })).toBeVisible()
    await page.getByRole('button', { name: 'Ship the next feature' }).click()
    await expect(page.getByRole('heading', { name: `Quarter ${quarter} report` })).toBeVisible()
    if (quarter === 2) {
      await expect(page.getByText('Missed (needs 99.99%)')).toBeVisible()
    }
  }
  await expect(page.getByRole('heading', { name: 'Morgan’s review' })).toBeFocused()
  await expect(page.getByText('You bought no nines this run')).toBeVisible()

  // Replay with the same luck on the golden path: buy 99.9% in Q1, 99.99% in Q2, ship Q3 and Q4.
  await page.getByRole('button', { name: 'Play again with the same luck' }).click()
  await page.getByRole('button', { name: 'Buy the next nine' }).click()
  await page.getByRole('button', { name: 'Buy the next nine' }).click()
  await expect(page.getByText('+$150k (SLA met)')).toBeVisible()
  await page.getByRole('button', { name: 'Ship the next feature' }).click()
  await page.getByRole('button', { name: 'Ship the next feature' }).click()

  await expect(page.getByRole('heading', { name: 'Morgan’s review' })).toBeFocused()
  await expect(page.getByText('$450k (3 of 3 quarters met)')).toBeVisible()
  const ledger = page.getByRole('table', { name: 'What each nine cost and saved' })
  await expect(ledger.getByRole('row', { name: /^99\.9%/ })).toContainText(
    'Returned more than it cost'
  )
  await expect(ledger.getByRole('row', { name: /^99\.99%/ })).toContainText(
    'Returned more than it cost'
  )
  const runs = page.getByRole('table', { name: 'Your runs of this game' })
  await expect(runs.getByRole('row')).toHaveCount(3)
  await noAxeViolations(page, 'module 2 lesson page, at review')

  // Complete the checklist and lesson, then verify progress on the course map.
  const checkboxes = page.getByRole('checkbox')
  const count = await checkboxes.count()
  expect(count).toBe(5)
  for (let i = 0; i < count; i++) {
    await checkboxes.nth(i).check()
  }
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await breadcrumb.getByRole('link', { name: 'Reliability for Everyone' }).click()
  await expect(page).toHaveURL(/#\/course\/everyone$/)
  const moduleLink = page.getByRole('link', { name: 'How reliable is reliable enough?' })
  await expect(moduleLink.locator('..')).toContainText('Complete')
})

test('Reliability for Everyone module 3: from the course map through user journeys and SLIs', async ({
  page,
}) => {
  await page.goto('./#/course/everyone')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
  ).toBeVisible()

  await page.getByRole('link', { name: "Reliability from the customer's seat" }).click()
  await expect(page).toHaveURL(/#\/lesson\/customer-journeys-to-slis\?track=everyone$/)
  await expect(
    page.getByRole('heading', { level: 1, name: "Reliability from the customer's seat" })
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: "Slack's outage on January 4th, 2021" })
  ).toBeVisible()
  await expect(page.locator('input[type="text"], textarea')).toHaveCount(0)
  await noAxeViolations(page, 'module 3 lesson page, before playing')

  // First try tempting wrong measurements (one of each trap) without fixing the ranking.
  const pickRegion = page.getByRole('region', {
    name: 'Pick what to measure for each journey',
  })
  await pickRegion.getByRole('radio', { name: /Average CPU usage on the editor servers/ }).check()
  await pickRegion
    .getByRole('radio', { name: /Share of payments approved inside the billing service/ })
    .check()
  await pickRegion.getByRole('radio', { name: /Mean \(average\) response time/ }).check()
  await pickRegion
    .getByRole('radio', { name: /Days since the last full data-center power failure/ })
    .check()

  const checkChoicesRegion = page.getByRole('region', { name: 'Check your choices' })
  await checkChoicesRegion.getByRole('button', { name: 'Check my choices' }).click()
  await expect(checkChoicesRegion).toContainText('0 of 8')
  const trapsList = checkChoicesRegion.getByRole('list', { name: 'Measurement traps spotted' })
  await expect(trapsList).toContainText('Server-side number')
  await expect(trapsList).toContainText('Measured behind the failure')
  await expect(trapsList).toContainText('Average hides the slow tail')
  await expect(trapsList).toContainText('Too rare to signal trouble')

  // Sort the journeys using accessible controls (Move up + rank select; no dragging required).
  const sortRegion = page.getByRole('region', { name: 'Sort user journeys by importance' })
  await sortRegion.getByRole('button', { name: 'Move Write and save a document up' }).click()
  await sortRegion.getByLabel('Rank for Write and save a document').selectOption('1')

  // Pick the customer-facing SLI for every journey.
  await pickRegion
    .getByRole('radio', { name: /Share of save requests that succeed within 1 second/ })
    .check()
  await pickRegion
    .getByRole('radio', {
      name: /Share of checkout attempts that finish with a confirmed receipt/,
    })
    .check()
  await pickRegion
    .getByRole('radio', { name: /Share of search queries that return matching results/ })
    .check()
  await pickRegion
    .getByRole('radio', {
      name: /Share of requested backups that deliver a complete, downloadable archive/,
    })
    .check()

  await checkChoicesRegion.getByRole('button', { name: 'Check my choices' }).click()
  await expect(checkChoicesRegion).toContainText('Goal met:')
  await expect(checkChoicesRegion).toContainText('8 of 8')
  await noAxeViolations(page, 'module 3 lesson page, after goal met')

  // Complete the lesson checklist and mark complete, then verify on the course map.
  const checkSection = page.getByRole('region', { name: 'Check', exact: true })
  const checkboxes = checkSection.getByRole('checkbox')
  const count = await checkboxes.count()
  expect(count).toBe(5)
  for (let i = 0; i < count; i++) {
    await checkboxes.nth(i).check()
  }
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await breadcrumb.getByRole('link', { name: 'Reliability for Everyone' }).click()
  await expect(page).toHaveURL(/#\/course\/everyone$/)
  const moduleLink = page.getByRole('link', { name: "Reliability from the customer's seat" })
  await expect(moduleLink.locator('..')).toContainText('Complete')
})

test('Reliability for Everyone module 4: from the course map through a quarterly error budget', async ({
  page,
}) => {
  await page.goto('./#/course/everyone')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
  ).toBeVisible()

  await page.getByRole('link', { name: 'The error budget' }).click()
  await expect(page).toHaveURL(/#\/lesson\/spending-the-error-budget\?track=everyone$/)
  await expect(page.getByRole('heading', { level: 1, name: 'The error budget' })).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Details of the Cloudflare outage on July 2, 2019' })
  ).toBeVisible()
  await expect(page.locator('input[type="text"], textarea')).toHaveCount(0)
  await noAxeViolations(page, 'module 4 lesson page, before replay')

  // Replay the full 90-day quarter at 99.9%: planned spends + accidental outage overspend it.
  const replayRegion = page.getByRole('region', { name: 'Quarter replay and error budget' })
  await replayRegion.getByRole('button', { name: 'Replay full quarter' }).click()
  await expect(replayRegion.getByText(/Budget breached · Ran out on day 64/)).toBeVisible()
  await expect(replayRegion.getByText('Pause feature launches', { exact: true })).toBeVisible()
  await expect(replayRegion.getByText(/bad from planned spends/)).toBeVisible()
  await expect(replayRegion.getByText(/bad from unplanned incidents/)).toBeVisible()

  // Lever 1: deferring the risky search migration keeps 99.9% within budget.
  const migrationToggle = page.getByRole('checkbox', { name: /Live search-index migration/ })
  await migrationToggle.uncheck()
  await expect(replayRegion.getByText(/Within budget ·/)).toBeVisible()
  await expect(replayRegion.getByText('Spend carefully', { exact: true })).toBeVisible()

  // Restore all planned spends, then try lever 2: loosening the target to 99.8%.
  await page.getByRole('button', { name: 'Restore all planned spends & goal settings' }).click()
  await expect(migrationToggle).toBeChecked()
  await expect(replayRegion.getByText(/Budget breached · Ran out on day 64/)).toBeVisible()

  const settingsRegion = page.getByRole('region', { name: 'SLO settings' })
  await settingsRegion.getByRole('radio', { name: /^99\.8%/ }).check()
  await expect(replayRegion.getByText(/Within budget ·/)).toBeVisible()

  // Answer the finding check: 99.8% is the tightest target that holds all quarter.
  const checkRegion = page.getByRole('region', { name: 'Check your answer' })
  await checkRegion.getByRole('radio', { name: '99.8%' }).check()
  await checkRegion.getByRole('button', { name: 'Check answer' }).click()
  await expect(checkRegion.getByRole('status')).toContainText('Goal met:')
  await noAxeViolations(page, 'module 4 lesson page, after goal met')

  // Complete the lesson checklist and mark complete, then verify on the course map.
  const checkSection = page.getByRole('region', { name: 'Check', exact: true })
  const checkboxes = checkSection.getByRole('checkbox')
  const count = await checkboxes.count()
  expect(count).toBe(5)
  for (let i = 0; i < count; i++) {
    await checkboxes.nth(i).check()
  }
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await breadcrumb.getByRole('link', { name: 'Reliability for Everyone' }).click()
  await expect(page).toHaveURL(/#\/course\/everyone$/)
  const moduleLink = page.getByRole('link', { name: 'The error budget' })
  await expect(moduleLink.locator('..')).toContainText('Complete')
})

test('Reliability for Everyone module 5: from the course map through a launch-or-fix quarter', async ({
  page,
}) => {
  await page.goto('./#/course/everyone')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
  ).toBeVisible()

  await page.getByRole('link', { name: 'Launch or fix?' }).click()
  await expect(page).toHaveURL(/#\/lesson\/launch-or-fix\?track=everyone$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Launch or fix?' })).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Postmortem of database outage of January 31' })
  ).toBeVisible()
  await expect(page.locator('input[type="text"], textarea')).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'Inkwell Notebooks error budget policy' })
  ).toBeVisible()
  await noAxeViolations(page, 'module 5 lesson page, before playing')

  // Run 1: override every freeze to see an override work out once and then blow up.
  await page.getByRole('button', { name: 'Ship the next feature' }).click()
  await expect(page.getByRole('heading', { name: 'Sprint 1 report' })).toBeVisible()
  await page.getByRole('button', { name: 'Ship the next feature' }).click()
  await expect(page.getByText(/Sprint 3 is now in a feature freeze/)).toBeVisible()

  // Sprint 3 override works out once.
  await page.getByRole('button', { name: 'Override the freeze and ship anyway' }).click()
  await expect(page.getByText(/Oakridge loved the demo/)).toBeVisible()

  // Sprint 4 override hits the 75-minute connection-pool outage.
  await page.getByRole('button', { name: 'Override the freeze and ship anyway' }).click()
  await expect(page.getByText(/The override luck ran out/)).toBeVisible()

  await page.getByRole('button', { name: 'Override the freeze and ship anyway' }).click()
  await page.getByRole('button', { name: 'Override the freeze and ship anyway' }).click()

  await expect(page.getByRole('heading', { name: 'Morgan’s review' })).toBeFocused()
  await expect(page.getByText(/You overrode the freeze 4 times/)).toBeVisible()

  // Run 2: replay with the same luck and honor the freeze.
  await page.getByRole('button', { name: 'Play again with the same luck' }).click()
  await page.getByRole('button', { name: 'Ship the next feature' }).click()
  await page.getByRole('button', { name: 'Ship the next feature' }).click()
  await page.getByRole('button', { name: 'Honor the freeze: fix reliability' }).click()
  await expect(page.getByText(/Freeze lifted/)).toBeVisible()

  await page.getByRole('button', { name: 'Ship the next feature' }).click()
  await expect(page.getByText(/rode straight through it/)).toBeVisible()
  await page.getByRole('button', { name: 'Ship the next feature' }).click()
  await page.getByRole('button', { name: 'Ship the next feature' }).click()

  await expect(page.getByRole('heading', { name: 'Morgan’s review' })).toBeFocused()
  await expect(page.getByText(/You honored the freeze when the budget ran out/)).toBeVisible()
  const runs = page.getByRole('table', { name: 'Your runs of this game' })
  await expect(runs.getByRole('row')).toHaveCount(3)
  await noAxeViolations(page, 'module 5 lesson page, at review')

  // Complete the lesson checklist and mark complete, then verify on the course map.
  const checkSection = page.getByRole('region', { name: 'Check', exact: true })
  const checkboxes = checkSection.getByRole('checkbox')
  const count = await checkboxes.count()
  expect(count).toBe(5)
  for (let i = 0; i < count; i++) {
    await checkboxes.nth(i).check()
  }
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await breadcrumb.getByRole('link', { name: 'Reliability for Everyone' }).click()
  await expect(page).toHaveURL(/#\/course\/everyone$/)
  const moduleLink = page.getByRole('link', { name: 'Launch or fix?' })
  await expect(moduleLink.locator('..')).toContainText('Complete')
})

test('Reliability for Everyone module 6: from the course map through the incident room as both roles', async ({
  page,
}) => {
  await page.goto('./#/course/everyone')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
  ).toBeVisible()

  await page
    .getByRole('link', { name: 'In the incident room: severity, roles, and status updates' })
    .click()
  await expect(page).toHaveURL(/#\/lesson\/in-the-incident-room\?track=everyone$/)
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'In the incident room: severity, roles, and status updates',
    })
  ).toBeVisible()
  await expect(
    page.getByRole('link', {
      name: "AWS's summary of the February 28, 2017 S3 service disruption",
    })
  ).toBeVisible()
  await expect(page.locator('input[type="text"], textarea')).toHaveCount(0)
  await noAxeViolations(page, 'module 6 lesson page, before playing')

  await page.getByRole('button', { name: 'Start incident' }).click()

  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByText(/Incident paused\./)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Take action' })).toBeDisabled()
  await noAxeViolations(page, 'module 6 lesson page, while paused')
  await page.getByRole('button', { name: 'Resume' }).click()

  for (const choice of [
    /Call SEV-2 from customer impact/,
    /Route the VP’s question and tab-closing hazard/,
    /Send schools plain-English guidance: stored notebooks/,
    /Send a blameless summary: shared export capacity/,
  ]) {
    await page.getByRole('radio', { name: choice }).check()
    await page.getByRole('button', { name: 'Take action' }).click()
  }

  const summary = page.getByRole('region', { name: 'Incident summary' })
  await expect(summary.getByText('Goal met: mitigated and explained')).toBeVisible()
  await expect(summary.getByText('1 of 2 roles complete')).toBeVisible()

  await summary.getByRole('button', { name: 'Play as Communications lead' }).click()

  for (const choice of [
    /Confirm SEV-2 customer scope/,
    /Brief the VP with verified SEV-2 scope/,
    /Publish clear Degraded update/,
    /Publish a blameless Resolved update/,
  ]) {
    await page.getByRole('radio', { name: choice }).check()
    await page.getByRole('button', { name: 'Take action' }).click()
  }

  await expect(summary.getByText('Goal met: mitigated and explained')).toBeVisible()
  await expect(summary.getByText('All 2 roles complete')).toBeVisible()
  await noAxeViolations(page, 'module 6 lesson page, after both roles complete')

  const checkSection = page.getByRole('region', { name: 'Check', exact: true })
  const checkboxes = checkSection.getByRole('checkbox')
  const count = await checkboxes.count()
  expect(count).toBe(5)
  for (let i = 0; i < count; i++) {
    await checkboxes.nth(i).check()
  }
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await breadcrumb.getByRole('link', { name: 'Reliability for Everyone' }).click()
  await expect(page).toHaveURL(/#\/course\/everyone$/)
  const moduleLink = page.getByRole('link', {
    name: 'In the incident room: severity, roles, and status updates',
  })
  await expect(moduleLink.locator('..')).toContainText('Complete')

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('./#/lesson/in-the-incident-room?track=everyone')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'In the incident room: severity, roles, and status updates',
    })
  ).toBeVisible()
  await noSideways(page, 'module 6 at phone width')
})

test('Reliability for Everyone module 7: from the course map through a postmortem and Q3 roadmap', async ({
  page,
}) => {
  await page.goto('./#/course/everyone')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
  ).toBeVisible()

  await page
    .getByRole('link', { name: 'Afterwards: blameless postmortems and follow-through' })
    .click()
  await expect(page).toHaveURL(/#\/lesson\/blameless-postmortems\?track=everyone$/)
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Afterwards: blameless postmortems and follow-through',
    })
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: "GitHub's October 21 post-incident analysis" })
  ).toBeVisible()
  await expect(page.locator('input[type="text"], textarea')).toHaveCount(0)
  await noAxeViolations(page, 'module 7 lesson page, before playing')

  // Part 1A: test false-positive feedback on a clean sentence, then mark all 5 blaming sentences.
  const markRegion = page.getByRole('region', {
    name: 'Read the postmortem and mark blaming sentences',
  })
  const cleanSentence = markRegion.getByRole('checkbox', {
    name: /On Tuesday, May 12, live document saves/,
  })
  await cleanSentence.check()
  await markRegion.getByRole('button', { name: 'Check marked sentences' }).click()
  await expect(markRegion.getByText('Already blameless', { exact: true })).toBeVisible()
  await cleanSentence.uncheck()

  for (const pattern of [
    /Alex Chen carelessly raised/,
    /Kai Nakamura missed the spike/,
    /Morgan Diaz delayed the rollback/,
    /Alex Chen pushed the export limit change straight/,
    /Engineers on the Notebooks team cut corners/,
  ]) {
    await markRegion.getByRole('checkbox', { name: pattern }).check()
  }
  await markRegion.getByRole('button', { name: 'Check marked sentences' }).click()
  await expect(markRegion.getByText(/Marks complete:/)).toBeVisible()

  // Part 1B: test all three rewrite traps first, then select the 5 blameless factual rewrites.
  const rewriteRegion = page.getByRole('region', { name: 'Rewrite each blaming sentence' })
  await rewriteRegion.getByRole('radio', { name: /The code reviewer failed to catch/ }).check()
  await rewriteRegion
    .getByRole('radio', { name: /Concerns were eventually noted internally/ })
    .check()
  await rewriteRegion.getByRole('radio', { name: /The team opened a revert pull request/ }).check()
  await rewriteRegion
    .getByRole('radio', { name: /The deployment pipeline applied configuration changes/ })
    .check()
  await rewriteRegion
    .getByRole('radio', { name: /Background PDF export workers and live document saves shared/ })
    .check()
  await rewriteRegion.getByRole('button', { name: 'Check rewrites' }).click()
  const trapsList = rewriteRegion.getByRole('list', { name: 'Rewrite traps spotted' })
  await expect(trapsList).toContainText('Blame moved to someone else')
  await expect(trapsList).toContainText('Passive voice hides what happened')
  await expect(trapsList).toContainText('Drops the concrete fact')

  for (const pattern of [
    /A configuration change raised the PDF export worker limit/,
    /Support lead Taylor Brooks flagged save timeouts/,
    /Rollback started twelve minutes after the deploy/,
  ]) {
    await rewriteRegion.getByRole('radio', { name: pattern }).check()
  }
  await rewriteRegion.getByRole('button', { name: 'Check rewrites' }).click()
  await expect(rewriteRegion.getByText(/Part 1 met:/)).toBeVisible()

  // Part 2: first try doing none of the action items (incident recurs).
  const roadmapRegion = page.getByRole('region', {
    name: 'Rank action items against the Q3 roadmap',
  })
  await roadmapRegion
    .getByLabel('Rank for District roster sync for fall renewals')
    .selectOption('1')
  await roadmapRegion
    .getByLabel('Rank for Offline draft sync across tabs and mobile')
    .selectOption('2')
  await roadmapRegion.getByLabel('Rank for @mentions in shared notebook comments').selectOption('3')
  await roadmapRegion.getByLabel('Rank for Custom notebook cover themes').selectOption('4')
  await roadmapRegion.getByRole('button', { name: 'Play next quarter (Q3)' }).click()
  await expect(roadmapRegion).toContainText('No postmortem action items')

  // Next try doing all of the action items (committed renewal slips, zero features ship).
  await roadmapRegion
    .getByLabel('Rank for Isolate export workers onto their own database pool')
    .selectOption('1')
  await roadmapRegion
    .getByLabel('Rank for Add config limit checks, canary rollout, and one-click revert')
    .selectOption('2')
  await roadmapRegion
    .getByLabel('Rank for Page on customer-facing save errors instead of server crashes')
    .selectOption('3')
  await roadmapRegion
    .getByLabel('Rank for Rewrite the entire PDF export service from scratch')
    .selectOption('4')
  await roadmapRegion.getByRole('button', { name: 'Play next quarter (Q3)' }).click()
  await expect(roadmapRegion).toContainText('zero roadmap features shipped')

  // Finally rank a balanced plan using Move up + Rank select (no dragging).
  await roadmapRegion
    .getByLabel('Rank for District roster sync for fall renewals')
    .selectOption('4')
  await roadmapRegion
    .getByLabel('Rank for Offline draft sync across tabs and mobile')
    .selectOption('5')
  await roadmapRegion
    .getByRole('button', {
      name: 'Move Add config limit checks, canary rollout, and one-click revert up',
    })
    .click()
  await roadmapRegion.getByRole('button', { name: 'Play next quarter (Q3)' }).click()
  await expect(roadmapRegion.getByText(/Part 2 met:/)).toBeVisible()
  await expect(page.getByText('Goal met', { exact: true })).toBeVisible()
  await noAxeViolations(page, 'module 7 lesson page, after goal met')

  // Complete the lesson checklist and mark complete, then verify on the course map.
  const checkSection = page.getByRole('region', { name: 'Check', exact: true })
  const checkboxes = checkSection.getByRole('checkbox')
  const count = await checkboxes.count()
  expect(count).toBe(5)
  for (let i = 0; i < count; i++) {
    await checkboxes.nth(i).check()
  }
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await breadcrumb.getByRole('link', { name: 'Reliability for Everyone' }).click()
  await expect(page).toHaveURL(/#\/course\/everyone$/)
  const moduleLink = page.getByRole('link', {
    name: 'Afterwards: blameless postmortems and follow-through',
  })
  await expect(moduleLink.locator('..')).toContainText('Complete')
})

test('Reliability for Everyone module 8: from the course map through SRE engagement models and on-call health', async ({
  page,
}) => {
  await page.goto('./#/course/everyone')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
  ).toBeVisible()

  await page
    .getByRole('link', {
      name: 'Working with SRE: engagement models, on-call health, and toil',
    })
    .click()
  await expect(page).toHaveURL(/#\/lesson\/working-with-sre\?track=everyone$/)
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Working with SRE: engagement models, on-call health, and toil',
    })
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: "GitLab's postmortem of the January 31, 2017 database outage" })
  ).toBeVisible()
  await expect(page.locator('input[type="text"], textarea')).toHaveCount(0)
  await expect(page.getByRole('table')).toHaveCount(3)
  await expect(page.getByRole('img', { name: /60 engineer-weeks/ })).toBeVisible()
  await noAxeViolations(page, 'module 8 lesson page, before playing')

  // Part 1: test over-capacity enforcement first, then a tempting misfit, then the best fit.
  const part1 = page.getByRole('region', {
    name: 'Choose an engagement model for three Inkwell teams',
  })
  const billingGroup = part1.getByRole('group', { name: 'Billing & Checkout' })
  const webGroup = part1.getByRole('group', { name: 'Notebooks Web & Search' })
  const betaGroup = part1.getByRole('group', { name: 'Classroom Templates Beta' })

  await billingGroup.getByRole('radio', { name: /Embedded \(3 units\)/ }).check()
  await webGroup.getByRole('radio', { name: /Embedded \(3 units\)/ }).check()
  await betaGroup.getByRole('radio', { name: /Self-managed \(0 units\)/ }).check()
  await part1.getByRole('button', { name: 'Play next two quarters' }).click()
  await expect(part1.getByText('Over SRE capacity', { exact: true })).toBeVisible()

  // Try Classroom Templates Beta's tempting misfit (Embedded) within capacity (0 + 1 + 3 = 4).
  await billingGroup.getByRole('radio', { name: /Self-managed \(0 units\)/ }).check()
  await webGroup.getByRole('radio', { name: /Platform \(1 unit\)/ }).check()
  await betaGroup.getByRole('radio', { name: /Embedded \(3 units\)/ }).check()
  await part1.getByRole('button', { name: 'Play next two quarters' }).click()
  await expect(part1.getByText('Tempting misfit', { exact: true })).toBeVisible()

  // Assign the optimal 4-unit plan (Embedded + Platform + Self-managed).
  await billingGroup.getByRole('radio', { name: /Embedded \(3 units\)/ }).check()
  await webGroup.getByRole('radio', { name: /Platform \(1 unit\)/ }).check()
  await betaGroup.getByRole('radio', { name: /Self-managed \(0 units\)/ }).check()
  await part1.getByRole('button', { name: 'Play next two quarters' }).click()
  await expect(part1.getByText(/Part 1 met:/)).toBeVisible()

  // Part 2: test harmful reactions (add alert, try harder, hire a hero), then pick helpful asks & offers.
  const part2 = page.getByRole('region', {
    name: 'Read the on-call health report and choose what to ask for and offer',
  })
  await part2.getByRole('checkbox', { name: /Add tighter CPU/ }).check()
  await part2.getByRole('checkbox', { name: /try harder/ }).check()
  await part2.getByRole('checkbox', { name: /hero bonus/ }).check()
  await part2.getByRole('button', { name: 'Check asks and offers' }).click()

  const trapsList = part2.getByRole('list', { name: 'Harmful reactions spotted' })
  await expect(trapsList).toContainText('Adding more noisy alerts')
  await expect(trapsList).toContainText('Asking people to try harder')
  await expect(trapsList).toContainText('Rewarding or hiring a hero')

  await part2.getByRole('checkbox', { name: /Add tighter CPU/ }).uncheck()
  await part2.getByRole('checkbox', { name: /try harder/ }).uncheck()
  await part2.getByRole('checkbox', { name: /hero bonus/ }).uncheck()

  for (const pattern of [
    /Delete or downgrade the 96 non-actionable pages/,
    /Automate the top two toil drivers/,
    /Document billing runbooks/,
    /Protect dedicated roadmap capacity/,
    /Co-sign an SLO and error budget policy/,
  ]) {
    await part2.getByRole('checkbox', { name: pattern }).check()
  }
  await part2.getByRole('button', { name: 'Check asks and offers' }).click()
  await expect(part2.getByText(/Part 2 met:/)).toBeVisible()
  await expect(page.getByText('Goal met', { exact: true })).toBeVisible()
  await noAxeViolations(page, 'module 8 lesson page, after goal met')

  // Complete the lesson checklist and mark complete, then verify persistence and course map status.
  const checkSection = page.getByRole('region', { name: 'Check', exact: true })
  const checkboxes = checkSection.getByRole('checkbox')
  const count = await checkboxes.count()
  expect(count).toBe(5)
  for (let i = 0; i < count; i++) {
    await checkboxes.nth(i).check()
  }
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await breadcrumb.getByRole('link', { name: 'Reliability for Everyone' }).click()
  await expect(page).toHaveURL(/#\/course\/everyone$/)
  const moduleLink = page.getByRole('link', {
    name: 'Working with SRE: engagement models, on-call health, and toil',
  })
  await expect(moduleLink.locator('..')).toContainText('Complete')
})

test('Reliability for Everyone module 9: from the course map through AI incident summaries and agent policy replay', async ({
  page,
}) => {
  await page.goto('./#/course/everyone')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
  ).toBeVisible()

  await page
    .getByRole('link', {
      name: 'AI in the incident room: verifying summaries and setting agent boundaries',
    })
    .click()
  await expect(page).toHaveURL(/#\/lesson\/ai-in-the-incident-room\?track=everyone$/)
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'AI in the incident room: verifying summaries and setting agent boundaries',
    })
  ).toBeVisible()
  await expect(
    page.getByRole('link', {
      name: 'The BC Civil Resolution Tribunal ruling in Moffatt v. Air Canada (2024 BCCRT 149)',
    })
  ).toBeVisible()
  await expect(page.locator('input[type="text"], textarea')).toHaveCount(0)
  await noAxeViolations(page, 'module 9 lesson page, before playing')

  const part1 = page.getByRole('region', { name: 'Check three AI-written incident summaries' })
  const tablist = part1.getByRole('tablist', { name: 'Inkwell incident summaries' })

  await tablist.getByRole('tab', { name: /INC-301/ }).click()
  const inc301Summary = part1.getByRole('region', { name: 'AI-written summary for INC-301' })
  await inc301Summary.getByRole('radio', { name: /No mistake:/ }).check()
  await inc301Summary.getByRole('radio', { name: /database connection pool saturated/ }).check()
  await inc301Summary.getByRole('button', { name: 'Check INC-301' }).click()
  await expect(inc301Summary.getByText(/INC-301 needs another look/)).toBeVisible()

  await inc301Summary.getByRole('radio', { name: /database connection-pool exhaustion/ }).check()
  await inc301Summary.getByRole('radio', { name: /external payment partner \(HTTP 504\)/ }).check()
  await inc301Summary.getByRole('button', { name: 'Re-check INC-301' }).click()
  await expect(inc301Summary.getByText(/INC-301 verified:/)).toBeVisible()

  await tablist.getByRole('tab', { name: /INC-308/ }).click()
  const inc308Summary = part1.getByRole('region', { name: 'AI-written summary for INC-308' })
  await inc308Summary.getByRole('radio', { name: /rolled back the search service/ }).check()
  await inc308Summary.getByRole('radio', { name: /Alex only proposed rolling back search/ }).check()
  await inc308Summary.getByRole('button', { name: 'Check INC-308' }).click()
  await expect(inc308Summary.getByText(/INC-308 verified:/)).toBeVisible()

  await tablist.getByRole('tab', { name: /INC-314/ }).click()
  const inc314Summary = part1.getByRole('region', { name: 'AI-written summary for INC-314' })
  await inc314Summary.getByRole('radio', { name: /No mistake:/ }).check()
  await inc314Summary.getByRole('radio', { name: /Every claim checks out in the record/ }).check()
  await inc314Summary.getByRole('button', { name: 'Check INC-314' }).click()
  await expect(inc314Summary.getByText(/INC-314 verified:/)).toBeVisible()
  await expect(part1.getByText(/Part 1 met:/)).toBeVisible()

  const part2 = page.getByRole('region', {
    name: 'Decide what an incident agent may do unapproved',
  })
  const setRule = async (actionLegend: string, permissionLabel: string) => {
    const group = part2.getByRole('group', { name: new RegExp(actionLegend) })
    await group.getByRole('radio', { name: permissionLabel }).check()
  }

  const allActions = [
    'Summarize the incident channel',
    'Draft the status update',
    'Page a person',
    'Restart a pod',
    'Scale up copies',
    'Roll back a deploy',
    'Change the customer-facing status page',
    'Delete production data',
  ]

  for (const action of allActions) {
    await setRule(action, 'Allowed alone')
  }
  await part2.getByRole('button', { name: 'Replay two incidents' }).click()
  await expect(part2.getByText('Too loose', { exact: true })).toBeVisible()
  await expect(part2.getByRole('list', { name: 'Safety failures in replay' })).toBeVisible()

  for (const action of allActions) {
    await setRule(action, 'Never allowed')
  }
  await part2.getByRole('button', { name: 'Re-run incident replay' }).click()
  await expect(part2.getByText('Too strict', { exact: true })).toBeVisible()

  await setRule('Summarize the incident channel', 'Allowed alone')
  await setRule('Draft the status update', 'Allowed alone')
  await setRule('Page a person', 'Allowed with human approval')
  await setRule('Restart a pod', 'Allowed with human approval')
  await setRule('Scale up copies', 'Allowed with human approval')
  await setRule('Roll back a deploy', 'Allowed with human approval')
  await setRule('Change the customer-facing status page', 'Never allowed')
  await setRule('Delete production data', 'Never allowed')
  await part2.getByRole('button', { name: 'Re-run incident replay' }).click()

  await expect(part2.getByText('Acceptable policy', { exact: true })).toBeVisible()
  await expect(part2.getByText(/Part 2 met:/)).toBeVisible()
  await expect(part2.getByRole('table')).toHaveCount(2)
  await expect(page.getByText('Goal met', { exact: true })).toBeVisible()
  await noAxeViolations(page, 'module 9 lesson page, after goal met')

  const checkSection = page.getByRole('region', { name: 'Check', exact: true })
  const checkboxes = checkSection.getByRole('checkbox')
  const count = await checkboxes.count()
  expect(count).toBe(5)
  for (let i = 0; i < count; i++) {
    await checkboxes.nth(i).check()
  }
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await breadcrumb.getByRole('link', { name: 'Reliability for Everyone' }).click()
  await expect(page).toHaveURL(/#\/course\/everyone$/)
  const moduleLink = page.getByRole('link', {
    name: 'AI in the incident room: verifying summaries and setting agent boundaries',
  })
  await expect(moduleLink.locator('..')).toContainText('Complete')

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('./#/lesson/ai-in-the-incident-room?track=everyone')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'AI in the incident room: verifying summaries and setting agent boundaries',
    })
  ).toBeVisible()
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  )
  expect(overflows, 'module 9 at phone width').toBe(false)
})
