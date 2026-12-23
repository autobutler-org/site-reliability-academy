import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Phase 4 end to end (#10): a learner with an empty browser opens the Practitioner course map and
 * plays the Phase 4 weeks in order, through the real UI: week 16, then week 17. Later weeks
 * extend this playthrough in place, so what one week leaves behind is tested against the next.
 */

test.setTimeout(3 * 60_000)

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

test('Phase 4, weeks 16 and 17: INC-204 as commander, then as comms, then its postmortem', async ({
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

  // Week 17, from the same course map: the postmortem for the incident just commanded.
  const week17 = page.getByRole('link', {
    name: 'Postmortems: contributing factors and action items that get done',
  })
  await expect(page.getByText('Week 17').locator('xpath=ancestor::li[1]')).not.toContainText(
    'Coming soon'
  )
  await week17.click()
  await expect(page).toHaveURL(/#\/lesson\/postmortem-contributing-factors\?track=practitioner$/)
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Postmortems: contributing factors and action items that get done',
    })
  ).toBeVisible()

  // The reading club: four public write-ups, linked and never reproduced.
  await expect(page.getByRole('heading', { name: 'The reading club' })).toBeVisible()
  for (const [name, href] of [
    [/the S3 service disruption of February 28, 2017/, 'https://aws.amazon.com/message/41926/'],
    [/statements on the NOTAM system outage/, 'https://www.faa.gov/newsroom/faa-notam-statement'],
    [/the outage of December 5, 2025/, 'https://blog.cloudflare.com/5-december-2025-outage/'],
    [
      /Mars Climate Orbiter Mishap Investigation Board/,
      'https://llis.nasa.gov/llis_lib/pdf/1009464main1_0641-mr.pdf',
    ],
  ] as const) {
    await expect(page.getByRole('link', { name }).first()).toHaveAttribute('href', href)
  }
  await expect(page.getByRole('article', { name: 'Postmortem INC-204' })).toBeVisible()
  await noAxeViolations(page, 'the week 17 lesson, before playing')

  // Part 1: a sentence that names people is not one that blames them.
  const marks = page.getByRole('region', {
    name: 'Read the postmortem and mark blaming sentences',
  })
  const named = marks.getByRole('checkbox', { name: /Morgan Diaz took command/ })
  await named.check()
  await marks.getByRole('button', { name: 'Check marked sentences' }).click()
  await expect(marks.getByText(/Naming people is not blaming them/)).toBeVisible()
  await named.uncheck()
  for (const sentence of [
    /Maplewood Unified kicked off a huge/,
    /On-call still had not noticed anything/,
    /because Kai Nakamura did not know how to cancel/,
    /Root cause: human error\. Sam Whitfield/,
  ]) {
    await marks.getByRole('checkbox', { name: sentence }).check()
  }
  await marks.getByRole('button', { name: 'Check marked sentences' }).click()
  await expect(marks.getByText(/Marks complete:/)).toBeVisible()

  const rewrites = page.getByRole('region', { name: 'Rewrite each blaming sentence' })
  await rewrites
    .getByRole('radio', { name: /The issue was eventually brought to the attention/ })
    .check()
  for (const rewrite of [
    /a size the product allows/,
    /No runbook covered canceling queued exports/,
    /Trigger: a reviewed configuration change/,
  ]) {
    await rewrites.getByRole('radio', { name: rewrite }).check()
  }
  await rewrites.getByRole('button', { name: 'Check rewrites' }).click()
  await expect(rewrites.getByText('Passive voice hides what happened').first()).toBeVisible()
  await rewrites.getByRole('radio', { name: /nothing measured whether saves succeeded/ }).check()
  await rewrites.getByRole('button', { name: 'Check rewrites' }).click()
  await expect(rewrites.getByText(/Part 1 met:/)).toBeVisible()
  await noAxeViolations(page, 'the week 17 lesson, blame rewritten')

  // Part 2: the tempting one-line cause first, then the five conditions.
  const factors = page.getByRole('region', {
    name: 'Separate contributing factors from a root cause',
  })
  const oneLine = factors.getByRole('checkbox', {
    name: 'Root cause: the export worker limit was set to 40.',
  })
  const humanError = factors.getByRole('checkbox', {
    name: /Human error: the author and the reviewer/,
  })
  await oneLine.check()
  await humanError.check()
  await factors.getByRole('button', { name: 'Check contributing factors' }).click()
  await expect(factors.getByText('One cause standing in for all of them')).toBeVisible()
  await expect(factors.getByText('Stops at human error')).toBeVisible()
  await noAxeViolations(page, 'the week 17 lesson, a root cause refused')
  await oneLine.uncheck()
  await humanError.uncheck()
  for (const factor of [
    /draw from one database pool of 120 connections/,
    /The export worker limit accepts any number/,
    /applies a configuration change to every region in the same sync/,
    /Nothing measures whether saves succeed/,
    /Lowering the limit does not release connections/,
  ]) {
    await factors.getByRole('checkbox', { name: factor }).check()
  }
  await factors.getByRole('button', { name: 'Check contributing factors' }).click()
  await expect(factors.getByText(/Part 2 met:/)).toBeVisible()

  // Part 3: an action item that retrains a person has an owner, a date and a check, and is wrong.
  const actions = page.getByRole('region', {
    name: 'Give every action item an owner, a date and a check',
  })
  const plan = page.getByRole('region', { name: 'Rank the action items and play what follows' })
  await expect(plan.getByText(/to unlock the ranking/)).toBeVisible()
  await actions.getByRole('radio', { name: /retake the deploy safety training/ }).check()
  for (const item of [
    /^Kai Nakamura: move export workers to their own pool of 24 connections/,
    /^Alex Chen: page on-call when live save success is below 99% for two minutes\. Done when/,
    /^Kai Nakamura: write the runbook page for canceling and re-queuing exports, with the commands/,
  ]) {
    await actions.getByRole('radio', { name: item }).check()
  }
  await actions.getByRole('button', { name: 'Check action items' }).click()
  await expect(actions.getByText('Changes a person, not the system').first()).toBeVisible()
  await actions
    .getByRole('radio', { name: /^Sam Whitfield: the config repository fails a worker limit/ })
    .check()
  await actions.getByRole('button', { name: 'Check action items' }).click()
  await expect(actions.getByText(/Ready to rank:/)).toBeVisible()

  // The order the review happened to leave them in: the incident comes back twice.
  await expect(plan.getByText('Late', { exact: true })).toHaveCount(4)
  await page.setViewportSize({ width: 390, height: 800 })
  await noSideways(page, 'the week 17 ranking at phone width, with late items')
  await page.setViewportSize({ width: 1440, height: 900 })
  await plan.getByRole('button', { name: 'Play the next two weeks' }).click()
  await expect(plan.getByText(/It happened again:/)).toBeVisible()
  await expect(plan.getByText(/^Recurred \(\d+ min\)$/)).toHaveCount(2)
  await noAxeViolations(page, 'the week 17 lesson, the incident repeated')

  for (const [title, rank] of [
    ['Give exports their own capped pool', '1'],
    ['Page when saves fail', '2'],
    ['Check worker limits, and sync one region first', '3'],
    ['Runbook: cancel and re-queue exports', '4'],
  ] as const) {
    await plan.getByLabel(`Rank for ${title}`).selectOption(rank)
  }
  await expect(plan.getByText('Late', { exact: true })).toHaveCount(0)
  await plan.getByRole('button', { name: 'Play the next two weeks' }).click()
  await expect(plan.getByText(/Part 3 met:/)).toBeVisible()
  await expect(plan.getByText('Prevented', { exact: true })).toHaveCount(2)
  await expect(page.getByText('Goal met', { exact: true })).toBeVisible()
  await noAxeViolations(page, 'the week 17 lesson, goal met')

  await page.setViewportSize({ width: 390, height: 800 })
  await noSideways(page, 'the week 17 lesson at phone width')
  await page.setViewportSize({ width: 1440, height: 900 })

  // The Keep is a postmortem written away from the page, for INC-204 until the lab has drills.
  const postmortem = page.getByRole('region', { name: 'Keep' })
  await expect(postmortem.getByRole('heading', { level: 3, name: 'A postmortem' })).toBeVisible()
  await expect(postmortem.getByText(/Until the local lab ships/)).toBeVisible()
  await expect(postmortem.getByRole('status')).toContainText('0 of 8 are yes.')
  for (const check of await postmortem.getByRole('checkbox').all()) await check.check()
  await expect(postmortem.getByRole('status')).toContainText(
    'All 8 are yes: your work is finished.'
  )
  await noAxeViolations(page, 'the week 17 lesson, Keep scored')

  await completeLesson(page, 6)

  // Both weeks are complete on the course map after a reload.
  await page.reload()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Practitioner' })
    .click()
  for (const title of [
    'Incident command and status updates',
    'Postmortems: contributing factors and action items that get done',
  ]) {
    await expect(page.getByRole('link', { name: title }).locator('..')).toContainText('Complete')
  }
})
