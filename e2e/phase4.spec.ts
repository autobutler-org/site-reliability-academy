import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Phase 4 end to end (#10): a learner with an empty browser opens the Practitioner course map and
 * plays the Phase 4 weeks in order, through the real UI. Week 16 is the first one built; later
 * weeks extend this playthrough in place, so what one week leaves behind is tested against the
 * next.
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

/** Takes one decision in the running incident: pick the choice, then act on it. */
async function decide(page: Page, choice: RegExp) {
  await page.getByRole('radio', { name: choice }).check()
  await page.getByRole('button', { name: 'Take action' }).click()
}

test('Phase 4, week 16: from the course map through INC-204 as commander, then as comms', async ({
  page,
}) => {
  await page.goto('./#/course/practitioner')
  await expect(page.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeVisible()
  await expect(
    page.getByRole('complementary', { name: 'A reminder before you take the pager' })
  ).toBeVisible()

  await page.getByRole('link', { name: 'Incident command and status updates' }).click()
  await expect(page).toHaveURL(/#\/lesson\/incident-command-and-comms\?track=practitioner$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Incident command and status updates' })
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: /post-incident review of the April 2022 outage/ })
  ).toBeVisible()
  await expect(page.getByText(/Reliability for Everyone module 6/).first()).toBeVisible()
  await expect(
    page.getByText(/The same roles come back on a real drill with the local lab/).first()
  ).toBeVisible()
  const briefing = page.getByRole('region', {
    name: 'Briefing: The May 12 Notebooks export outage: command and comms',
  })
  await expect(briefing.getByRole('radio', { name: /Incident commander/ })).toBeChecked()
  await noAxeViolations(page, 'the week 16 lesson, before playing')

  // A first run as the engineer who knows the database best: the commander who debugs alone.
  await briefing.getByRole('button', { name: 'Start incident' }).click()
  const incident = page.getByRole('region', {
    name: 'Active incident: The May 12 Notebooks export outage: command and comms',
  })
  await expect(
    incident.getByRole('heading', { name: /You take command, and nobody has called a severity/ })
  ).toBeVisible()
  await decide(page, /^Declare SEV-2 from customer impact/)
  await decide(page, /^Keep it small: you coordinate/)
  await expect(incident.getByLabel('Last action outcome')).toContainText('Took three roles at once')
  await decide(page, /^Open a database console yourself/)
  await expect(
    incident.getByRole('heading', { name: /nobody is running the incident/ })
  ).toBeVisible()
  await noAxeViolations(page, 'the week 16 lesson, mid-incident')
  await decide(page, /^Keep going: you are one query away/)
  const summary = incident.getByRole('region', { name: 'Incident summary' })
  await expect(summary).toContainText('Goal not yet met')
  await expect(
    summary.getByRole('heading', { name: 'Two people debugged, and nobody commanded' })
  ).toBeVisible()
  await noAxeViolations(page, 'the week 16 lesson, an incident nobody commanded')

  // Again, staying in the seat. Pause once to read the room before assigning roles.
  await summary.getByRole('button', { name: 'Play again' }).click()
  await decide(page, /^Declare SEV-2 from customer impact/)
  await expect(
    incident.getByRole('heading', { name: /six people are typing at once/ })
  ).toBeVisible()
  await incident.getByRole('button', { name: 'Pause' }).click()
  await expect(incident.getByText('Incident paused.')).toBeVisible()
  await expect(incident.getByRole('button', { name: 'Take action' })).toBeDisabled()
  const frozen = await incident.getByTestId('wheel-clock').textContent()
  await page.waitForTimeout(2_100)
  await expect(incident.getByTestId('wheel-clock')).toHaveText(frozen ?? '')
  await noAxeViolations(page, 'the week 16 lesson, paused')
  await incident.getByRole('button', { name: 'Resume' }).click()
  await expect(incident.getByText('Incident paused.')).toBeHidden()

  await decide(page, /^Say "I am incident commander" and name one owner per job/)
  await decide(page, /^Keep Kai on the revert/)
  await decide(page, /^Page the database on-call now/)
  await decide(page, /^Write Alex a handoff note from Devon’s timeline/)
  await expect(summary).toContainText('Goal met: mitigated and explained')
  await expect(summary).toContainText('1 of 2 roles complete')
  await expect(
    summary.getByRole('heading', { name: 'You ran the incident and never touched the database' })
  ).toBeVisible()
  // The scorecard compares this run with the one before it, and with nobody else.
  const scorecard = summary.getByRole('region', { name: 'Scorecard' })
  await expect(scorecard.getByRole('row', { name: /Culture points/ })).toContainText(
    'Higher than last time'
  )
  await noAxeViolations(page, 'the week 16 lesson, commander goal met')

  // The same incident from the communications lead's seat: three status updates.
  await summary.getByRole('button', { name: 'Play as Communications lead' }).click()
  await expect(
    incident.getByRole('heading', { name: /the status page still says Operational/ })
  ).toBeVisible()
  await decide(page, /^Investigating: what is broken, what is safe/)
  await expect(incident.getByRole('heading', { name: /Your 10:45 update is due/ })).toBeVisible()
  await decide(page, /^Identified: the cause in plain words/)
  await expect(incident.getByRole('heading', { name: /the last update is yours/ })).toBeVisible()
  await decide(page, /^Resolved: when it was broken/)
  await expect(summary).toContainText('Goal met: mitigated and explained')
  await expect(summary).toContainText('All 2 roles complete')
  await noAxeViolations(page, 'the week 16 lesson, both roles complete')

  await page.setViewportSize({ width: 390, height: 800 })
  await noSideways(page, 'the week 16 lesson at phone width')
  await page.setViewportSize({ width: 1440, height: 900 })

  // The Keep is written away from the page: three updates and a handoff note, nine checks.
  const keep = page.getByRole('region', { name: 'Keep' })
  await expect(
    keep.getByRole('heading', { level: 3, name: 'Three status updates and a handoff note' })
  ).toBeVisible()
  await expect(keep.getByRole('status')).toContainText('0 of 9 are yes.')
  for (const check of await keep.getByRole('checkbox').all()) await check.check()
  await expect(keep.getByRole('status')).toContainText('All 9 are yes: your work is finished.')
  await noAxeViolations(page, 'the week 16 lesson, Keep scored')

  await completeLesson(page, 6)

  // Week 16 survives a reload and shows as complete on the course map.
  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Practitioner' })
    .click()
  await expect(page).toHaveURL(/#\/course\/practitioner$/)
  await expect(
    page.getByRole('link', { name: 'Incident command and status updates' }).locator('..')
  ).toContainText('Complete')
})
