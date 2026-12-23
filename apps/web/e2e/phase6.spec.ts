import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Phase 6 end to end (#13): a learner with an empty browser opens the Practitioner course map and
 * plays the Phase 6 weeks (24–26) in order, through the real UI, so what one week leaves behind is
 * tested against the next.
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

test('Phase 6, weeks 24–26: from the course map through failure models, NALSD, and the wider job to completion', async ({
  page,
}) => {
  await page.goto('./#/course/practitioner')
  await expect(page.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeVisible()

  const week24Card = page.getByText('Week 24', { exact: true }).locator('..')
  await expect(week24Card).not.toContainText('Coming soon')
  const week25Card = page.getByText('Week 25', { exact: true }).locator('..')
  await expect(week25Card).not.toContainText('Coming soon')
  const week26Card = page.getByText('Week 26', { exact: true }).locator('..')
  await expect(week26Card).not.toContainText('Coming soon')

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

  // Week 25: open from the course map and play the 7-step Image Server NALSD workshop.
  await page.getByRole('link', { name: 'Non-abstract large system design' }).click()
  await expect(page).toHaveURL(/#\/lesson\/non-abstract-system-design\?track=practitioner$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Non-abstract large system design' })
  ).toBeVisible()
  await expect(
    page.getByRole('link', {
      name: 'Bringing Pokémon GO to life on Google Cloud',
      exact: true,
    })
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Keep' })).toBeVisible()
  await noAxeViolations(page, 'the week 25 lesson, before playing')

  // Step 1: Requirements and SLOs.
  await page.getByRole('radio', { name: /99\.9% availability/ }).check()
  await page.getByRole('button', { name: 'Check answer' }).click()
  await expect(page.getByText('Sound design')).toBeVisible()
  await page.getByRole('button', { name: 'Next step: A design that works on one machine' }).click()

  // Step 2: Single-machine baseline.
  await expect(page.getByLabel('Single-machine architecture diagram')).toBeVisible()
  await page.getByRole('radio', { name: /four concrete walls/ }).check()
  await page.getByRole('button', { name: 'Check answer' }).click()
  await page.getByRole('button', { name: 'Next step: Scale peak requests per second' }).click()

  // Step 3: Peak RPS — enter the 24-hour average first (wrong sum), see the named mistake, then fix it.
  const rpsInput = page.getByLabel('Peak read requests per second', { exact: true })
  await rpsInput.fill('868')
  await page.getByRole('button', { name: 'Check estimate' }).click()
  await expect(page.getByText(/Likely mistake: Average used instead of peak/)).toBeVisible()
  await noAxeViolations(page, 'the week 25 lesson, after one wrong sum')

  await rpsInput.fill('2604')
  await page.getByRole('button', { name: 'Check estimate' }).click()
  await expect(page.getByText('Within tolerance')).toBeVisible()
  await page
    .getByRole('button', { name: 'Next step: Scale annual storage with replication' })
    .click()

  // Step 4: Annual replicated storage.
  await page.getByLabel('Replicated storage per year', { exact: true }).fill('1.31')
  await page.getByRole('button', { name: 'Check estimate' }).click()
  await expect(page.getByText('Within tolerance')).toBeVisible()
  await page.getByRole('button', { name: 'Next step: Scale peak egress bandwidth' }).click()

  // Step 5: Peak egress bandwidth.
  await page.getByLabel('Peak egress bandwidth', { exact: true }).fill('4.17')
  await page.getByRole('button', { name: 'Check estimate' }).click()
  await expect(page.getByText('Within tolerance')).toBeVisible()
  await page
    .getByRole('button', { name: 'Next step: Size machines for a lost failure domain' })
    .click()

  // Step 6: Three-zone serving fleet with failure-domain headroom.
  await page
    .getByLabel('Serving machines across 3 zones (survive 1 lost zone)', { exact: true })
    .fill('6')
  await page.getByRole('button', { name: 'Check estimate' }).click()
  await expect(page.getByText('Within tolerance')).toBeVisible()
  await page
    .getByRole('button', { name: 'Next step: What breaks first and what it costs to fix' })
    .click()

  // Step 7: What breaks first and what it costs to fix.
  const summaryTable = page.getByRole('table', { name: /Sized architecture summary/ })
  await expect(summaryTable).toContainText('2,604 req/s')
  await expect(summaryTable).toContainText('1.31 PB')
  await expect(summaryTable).toContainText('4.17 Gbps')
  await expect(summaryTable).toContainText('6 instances')
  await page.getByRole('radio', { name: /adding a CDN cuts origin egress/ }).check()
  await page.getByRole('button', { name: 'Check answer' }).click()

  await expect(page.getByText('Goal met: all 7 steps complete.')).toBeVisible()
  await noAxeViolations(page, 'the week 25 lesson, goal met')

  await page.setViewportSize({ width: 390, height: 800 })
  await noSideways(page, 'the week 25 lesson at phone width')
  await page.setViewportSize({ width: 1440, height: 900 })

  // Score the Keep rubric and complete the checklist.
  const keepRegion = page.getByRole('region', { name: 'Keep', exact: true })
  const rubricBoxes = keepRegion.getByRole('checkbox')
  await expect(rubricBoxes).toHaveCount(7)
  for (const box of await rubricBoxes.all()) await box.check()
  await expect(keepRegion.getByRole('status')).toContainText('All 7 are yes')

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
    page.getByRole('link', { name: 'Non-abstract large system design' }).locator('..')
  ).toContainText('Complete')

  // Week 26: open from the course map and play SRE-lead engagement + PRR to completion.
  await page
    .getByRole('link', { name: 'Production readiness, security, and SRE engagement' })
    .click()
  await expect(page).toHaveURL(
    /#\/lesson\/production-readiness-and-engagement\?track=practitioner$/
  )
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Production readiness, security, and SRE engagement',
    })
  ).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Watch', exact: true }).getByRole('link', {
      name: 'Mozilla Hacks: Technical Details on the Recent Firefox Add-on Outage',
      exact: true,
    })
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Keep' })).toBeVisible()
  await noAxeViolations(page, 'the week 26 lesson, before playing')

  // Part 1: over-commit SRE first to see team burnout, then choose sustainable intake + hand-back.
  const part1 = page.getByRole('region', {
    name: 'SRE lead engagement decisions and team health',
  })
  const billingGroup = part1.getByRole('group', { name: 'District Billing & Ledger' })
  const gradebookGroup = part1.getByRole('group', { name: 'Inkwell Gradebook Sync' })
  const legacyGroup = part1.getByRole('group', { name: 'Legacy PDF & CSV Exports' })
  const portalGroup = part1.getByRole('group', { name: 'District Admin Portal' })

  await billingGroup.getByRole('radio', { name: /Embedded \(3 units\)/ }).check()
  await gradebookGroup.getByRole('radio', { name: /Embedded \(3 units\)/ }).check()
  await legacyGroup.getByRole('radio', { name: /Embedded \(3 units\)/ }).check()
  await portalGroup.getByRole('radio', { name: /Consulting \(2 units\)/ }).check()
  await part1.getByRole('button', { name: 'Play next two quarters' }).click()
  await expect(part1.getByText('SRE team burned out')).toBeVisible()
  await expect(part1.getByRole('table', { name: 'SRE team health across Q1 and Q2' })).toBeVisible()
  await noAxeViolations(page, 'the week 26 lesson, after over-committed burnout')

  await gradebookGroup.getByRole('radio', { name: /Consulting \(2 units\)/ }).check()
  await legacyGroup.getByRole('radio', { name: /Hand pager back \(0 units\)/ }).check()
  await portalGroup.getByRole('radio', { name: /Platform \(1 unit\)/ }).check()
  await part1.getByRole('button', { name: 'Play next two quarters' }).click()
  await expect(part1.getByText('Part 1 met')).toBeVisible()

  // Part 2: unconditional launch fails too-loose; accurate blockers + Not yet succeeds defensibly.
  const part2 = page.getByRole('region', {
    name: 'Production readiness review for Inkwell Gradebook Sync',
  })
  const decisionGroup = part2.getByRole('group', { name: 'Your launch readiness decision' })
  await decisionGroup.getByRole('radio', { name: /^Launch Approve general/ }).check()
  await part2.getByRole('button', { name: 'Play the launch' }).click()
  await expect(part2.getByText('Too loose', { exact: true })).toBeVisible()

  for (const title of [
    'Outbound SIS mutual-TLS certificate expires in 19 days with no owner',
    'Launch migration drops a live column with no backward-compatible rollback',
    'Single shared `gradebook_admin` superuser credential across app and humans',
    'No audit trail for production cluster or database changes',
    'Nightly snapshots enabled, but restore failed in staging and was never re-tested',
  ]) {
    await part2
      .getByRole('group', { name: title })
      .getByRole('radio', { name: 'Launch-blocking finding' })
      .check()
  }
  for (const title of [
    'Per-district Support latency breakdown panel queued for week 2',
    'Draft runbook for secondary manual CSV override tool',
  ]) {
    await part2
      .getByRole('group', { name: title })
      .getByRole('radio', { name: 'Non-blocking finding (follow-up)' })
      .check()
  }
  await decisionGroup.getByRole('radio', { name: /^Not yet/ }).check()
  await part2.getByRole('button', { name: 'Play the launch' }).click()
  await expect(part2.getByText('Defensible decision', { exact: true })).toBeVisible()
  await expect(page.getByText('Goal met')).toBeVisible()
  await noAxeViolations(page, 'the week 26 lesson, goal met')

  await page.setViewportSize({ width: 390, height: 800 })
  await noSideways(page, 'the week 26 lesson at phone width')
  await page.setViewportSize({ width: 1440, height: 900 })

  // Score the Keep rubric and complete the checklist.
  const week26Keep = page.getByRole('region', { name: 'Keep', exact: true })
  const week26Rubric = week26Keep.getByRole('checkbox')
  await expect(week26Rubric).toHaveCount(7)
  for (const box of await week26Rubric.all()) await box.check()
  await expect(week26Keep.getByRole('status')).toContainText('All 7 are yes')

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
    page
      .getByRole('link', { name: 'Production readiness, security, and SRE engagement' })
      .locator('..')
  ).toContainText('Complete')
})
