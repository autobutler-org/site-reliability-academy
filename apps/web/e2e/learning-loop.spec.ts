import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'

import act1 from '../../../packages/content/outline/act-1.json' with { type: 'json' }

type Lecture = (typeof act1.modules)[number]['lectures'][number]

const COMMIT_SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
const HANDOFF_NOTE = 'Watch web for an hour after its next rollout.'
const ACTION_ITEM =
  'Robin adds a probe check to CI by March 3, done when a bad probe fails the build.'

const ROOM_OPENED =
  'Incident room opened. Share updates with stakeholders and publish structured status-page updates as you investigate.'
const FIRST_REPORT = /^Customers are starting to report errors/
const REPLY_ACK = /^Thanks for the update in the room/
const INVESTIGATING_ACK = /^Thanks for posting the investigating update/
const SYMPTOM_CLEARED = 'Lab symptom checks report all symptoms cleared.'
const COWORKER_CLEARED = /^Looks like the customer-facing symptom just cleared/
const RESOLVED_ACK = /^Status page is green/

async function noAxeViolations(page: Page, what: string) {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, what).toEqual([])
}

function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`Expected ${what}`)
  return value
}

const firstModule = need(act1.modules[0], 'the first module of Act I')
const secondModule = need(act1.modules[1], 'the second module of Act I')
const [firstLecture, secondLecture] = firstModule.lectures
const lectureOne = need(firstLecture, 'the first lecture of module 1.1')
const lectureTwo = need(secondLecture, 'the second lecture of module 1.1')

const foundations = (page: Page) => page.getByRole('region', { name: 'Act 1: Foundations' })
const attemptId = (page: Page) => page.locator('dt:text-is("Attempt ID") + dd')
const variant = (page: Page) => page.locator('dt:text-is("Variant") + dd')
const room = (page: Page) => page.getByRole('region', { name: 'Incident room' })
const lab = (page: Page) => page.getByRole('region', { name: 'Lab environment' })
const debrief = (page: Page) => page.getByRole('region', { name: 'After the outage' })
const roomTimeline = (page: Page) =>
  room(page)
    .getByRole('list', { name: 'Incident room timeline' })
    .getByRole('listitem')
    .locator('p')
const modeBanner = (page: Page, mode: string) =>
  page.getByRole('region', { name: `AI rules MODE: ${mode}` })

function moduleCard(page: Page, module: { readonly number: number; readonly title: string }) {
  return foundations(page)
    .getByRole('listitem')
    .filter({
      has: page.getByRole('heading', { level: 3, name: `Module ${module.number} ${module.title}` }),
    })
}

async function backToCourseMap(page: Page) {
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Course map' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
}

async function passLecture(page: Page, lecture: Lecture, where: string) {
  await foundations(page).getByRole('link', { name: lecture.title, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: lecture.title })).toBeVisible()
  const brief = page.getByRole('region', { name: 'Watch or read' })
  await expect(brief.getByText('Written brief')).toBeVisible()
  await expect(brief.getByText('Video not published yet.')).toBeVisible()
  await expect(page.locator('video')).toHaveCount(0)
  await noAxeViolations(page, `${where}: the lecture, before the quiz`)

  for (const question of lecture.quiz) {
    const correct = need(
      question.options.find((option) => option.id === question.correctOptionId),
      `a correct option for ${question.id}`
    )
    await page.getByRole('radio', { name: correct.label, exact: true }).check()
  }
  await page.getByRole('button', { name: 'Check answers' }).click()
  await expect(
    page.getByText(
      `You answered ${lecture.quiz.length} of ${lecture.quiz.length} questions correctly`
    )
  ).toBeVisible()
  await noAxeViolations(page, `${where}: the lecture, quiz passed`)

  await page.getByRole('link', { name: `Start practice: ${lecture.exercise.title}` }).click()
  await expect(page.getByRole('heading', { level: 1, name: lecture.exercise.title })).toBeVisible()
}

async function sayInRoom(page: Page, body: string) {
  await room(page).getByRole('textbox', { name: 'Room message' }).fill(body)
  await room(page).getByRole('button', { name: 'Send message' }).click()
  await expect(roomTimeline(page).filter({ hasText: body })).toHaveCount(1)
}

async function publishStatus(page: Page, status: string, summary: string) {
  await room(page).getByRole('combobox', { name: 'Status', exact: true }).selectOption(status)
  await room(page).getByRole('textbox', { name: 'Status-page summary' }).fill(summary)
  await room(page).getByRole('button', { name: 'Publish status update' }).click()
  await expect(room(page).getByText(`Status page: ${status}`)).toBeVisible()
}

async function submitAndPass(page: Page) {
  await page.getByRole('button', { name: 'Submit attempt' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
}

async function savedAppState(page: Page): Promise<Record<string, unknown>> {
  const raw = await page.evaluate(() => localStorage.getItem('sra:app:v1'))
  const parsed: unknown = JSON.parse(need(raw, 'a saved sra:app:v1'))
  if (typeof parsed !== 'object' || parsed === null) throw new Error('sra:app:v1 is not an object')
  return { ...parsed }
}

async function playFirstPractice(page: Page) {
  const exercise = lectureOne.exercise
  await expect(modeBanner(page, 'learn')).toBeVisible()
  await noAxeViolations(page, `${exercise.id}: before starting`)

  await page.getByRole('button', { name: 'Start exercise' }).click()
  await expect(page.getByRole('button', { name: 'Submit attempt' })).toBeVisible()
  await expect(modeBanner(page, 'build')).toBeVisible()
  await expect(page.getByRole('timer')).toHaveCount(0)
  await expect(
    lab(page).getByText(/simulated cluster symptoms? (is|are) still active/)
  ).toBeVisible()

  const hints = page.getByRole('region', { name: 'Hint ladder' })
  await hints.getByRole('button', { name: /^Reveal hint 1 of \d+$/ }).click()
  await expect(
    hints.getByRole('list', { name: 'Revealed hints' }).getByRole('listitem')
  ).toHaveCount(1)
  await expect(page.locator('dt:text-is("Hints used") + dd')).toHaveText(/^1 of \d+$/)

  await page.getByRole('checkbox', { name: 'Enable scripted stakeholders' }).check()
  await expect(roomTimeline(page)).toHaveText([ROOM_OPENED, FIRST_REPORT])
  await sayInRoom(page, 'One copy of web is missing. Reconciling now.')
  await expect(roomTimeline(page)).toHaveText([
    ROOM_OPENED,
    FIRST_REPORT,
    'One copy of web is missing. Reconciling now.',
    REPLY_ACK,
  ])

  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(
    page.getByText('Practice is paused. Resume when you are ready to continue.')
  ).toBeVisible()
  await expect(room(page).getByText(/^Incident timeline is paused\./)).toBeVisible()
  await expect(lab(page).getByRole('button', { name: 'Reconcile cluster' })).toBeDisabled()
  await noAxeViolations(page, `${exercise.id}: paused, one hint used, stakeholders on`)
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(lab(page).getByRole('button', { name: 'Reconcile cluster' })).toBeEnabled()

  const firstAttempt = need(await attemptId(page).textContent(), 'an attempt ID')
  const firstVariant = need(await variant(page).textContent(), 'a variant')
  await page.getByRole('button', { name: 'Restart exercise' }).click()
  const dialog = page.getByRole('dialog', { name: 'Restart this exercise?' })
  await expect(dialog.getByRole('radio', { name: /^Same variant/ })).toBeChecked()
  await noAxeViolations(page, `${exercise.id}: the restart dialog`)
  await dialog.getByRole('button', { name: 'Confirm restart' }).click()
  await expect(dialog).toBeHidden()
  await expect(attemptId(page)).not.toHaveText(firstAttempt)
  await expect(variant(page)).toHaveText(firstVariant)
  await expect(page.locator('dt:text-is("Hints used") + dd')).toHaveText(/^0 of \d+$/)
  await expect(
    page.getByRole('table', { name: 'Previous attempts for this exercise' }).getByRole('rowheader')
  ).toHaveText([firstAttempt])
  await expect(roomTimeline(page)).toHaveText([ROOM_OPENED, FIRST_REPORT])

  await lab(page).getByRole('button', { name: 'Reconcile cluster' }).click()
  await expect(lab(page).getByText('All simulated cluster symptoms have cleared.')).toBeVisible()
  await submitAndPass(page)
  await expect(modeBanner(page, 'learn')).toBeVisible()
  await noAxeViolations(page, `${exercise.id}: passed`)
}

async function playSecondPractice(page: Page) {
  await page.getByRole('button', { name: 'Start exercise' }).click()
  await expect(
    lab(page).getByText(/simulated cluster symptoms? (is|are) still active/)
  ).toBeVisible()
  await lab(page)
    .getByRole('button', { name: /^Bring Box [AB] online$/ })
    .click()
  await expect(lab(page).getByText('All simulated cluster symptoms have cleared.')).toBeVisible()
  await submitAndPass(page)
  await noAxeViolations(page, `${lectureTwo.exercise.id}: passed`)
}

async function startOutage(page: Page) {
  await expect(
    page.getByRole('heading', { level: 1, name: firstModule.outage.title })
  ).toBeVisible()
  await expect(page.getByRole('region', { name: 'No AI during outages' })).toBeVisible()
  await expect(modeBanner(page, 'outage')).toBeVisible()
  await noAxeViolations(page, 'the outage, before starting')

  await page.getByRole('button', { name: 'Start exercise' }).click()
  await expect(page.getByRole('button', { name: 'Submit attempt' })).toBeVisible()
  await expect(page.getByRole('timer', { name: 'Elapsed time' })).toBeVisible()
  await expect(page.getByRole('meter', { name: 'Error budget spent' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Hint ladder' })).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Enable scripted stakeholders' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Alerts inbox' })).toBeVisible()
  await expect(roomTimeline(page)).toHaveText([ROOM_OPENED, FIRST_REPORT])
}

async function workOutageUntilReload(page: Page) {
  await sayInRoom(page, 'Yes: web is degraded after its last rollout. Looking now.')
  await publishStatus(
    page,
    'Investigating',
    'Some pages are failing to load. We are investigating.'
  )
  await expect(roomTimeline(page)).toHaveText([
    ROOM_OPENED,
    FIRST_REPORT,
    'Yes: web is degraded after its last rollout. Looking now.',
    REPLY_ACK,
    'Some pages are failing to load. We are investigating.',
    INVESTIGATING_ACK,
  ])

  await page
    .getByRole('textbox', { name: 'Investigation notes' })
    .fill('web 1.2.1 has a bad probe. Rolling back to 1.2.0.')
  await page.getByRole('checkbox', { name: 'Enable opt-in paging window' }).check()
  await page.getByRole('checkbox', { name: 'Take this final without a clock' }).check()
  await expect(page.getByRole('timer')).toHaveCount(0)
  await expect(
    page.getByText('Untimed mode is on. No clock is shown, for the same grade.')
  ).toBeVisible()
  await noAxeViolations(page, 'the outage, running without a clock, room in use')
}

async function reloadMidOutage(page: Page) {
  const runningAttempt = need(await attemptId(page).textContent(), 'an attempt ID')
  const runningVariant = need(await variant(page).textContent(), 'a variant')
  await room(page).getByRole('textbox', { name: 'Room message' }).fill('A reply I never sent')
  await page.getByRole('button', { name: 'Restart exercise' }).click()
  await expect(page.getByRole('dialog', { name: 'Restart this exercise?' })).toBeVisible()

  await page.reload()

  await expect(
    page.getByRole('heading', { level: 1, name: firstModule.outage.title })
  ).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('dt:text-is("Status") + dd')).toHaveText('Running')
  await expect(attemptId(page)).toHaveText(runningAttempt)
  await expect(variant(page)).toHaveText(runningVariant)
  await expect(modeBanner(page, 'outage')).toBeVisible()
  await expect(
    page.getByRole('checkbox', { name: 'Take this final without a clock' })
  ).toBeChecked()
  await expect(page.getByRole('timer')).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Investigation notes' })).toHaveValue(
    'web 1.2.1 has a bad probe. Rolling back to 1.2.0.'
  )
  await expect(page.getByRole('checkbox', { name: 'Enable opt-in paging window' })).toBeChecked()
  await expect(room(page).getByText('Status page: Investigating')).toBeVisible()
  await expect(roomTimeline(page)).toHaveText([
    ROOM_OPENED,
    FIRST_REPORT,
    'Yes: web is degraded after its last rollout. Looking now.',
    REPLY_ACK,
    'Some pages are failing to load. We are investigating.',
    INVESTIGATING_ACK,
  ])
  await expect(room(page).getByRole('textbox', { name: 'Room message' })).toHaveValue('')
  await expect(
    lab(page).getByText(/simulated cluster symptoms? (is|are) still active/)
  ).toBeVisible()
  await noAxeViolations(page, 'the outage, reloaded mid-attempt')

  const stored = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    everything: JSON.stringify({ ...localStorage }),
  }))
  expect(stored.local).toEqual(['sra:app:v1'])
  expect(stored.session).toEqual([])
  expect(stored.everything).not.toMatch(/token|csrf|secret|kubeconfig|A reply I never sent/i)

  const saved = await savedAppState(page)
  expect(Object.keys(saved).sort()).toEqual(
    ['exercises', 'gradeRecords', 'grades', 'learner', 'lectures', 'pagingWindow', 'version'].sort()
  )
  expect(saved['learner']).toBeNull()
  expect(saved['grades']).toEqual([
    { exerciseId: lectureOne.exercise.id, outcome: 'passed' },
    { exerciseId: lectureTwo.exercise.id, outcome: 'passed' },
  ])
}

async function finishOutage(page: Page) {
  await sayInRoom(page, 'Back after a reload. Rolling web back now.')
  await page.getByRole('checkbox', { name: 'Take this final without a clock' }).uncheck()
  await expect(page.getByRole('timer', { name: 'Elapsed time' })).toBeVisible()

  await lab(page).getByRole('button', { name: 'Roll back web' }).click()
  await expect(lab(page).getByText('All simulated cluster symptoms have cleared.')).toBeVisible()
  await publishStatus(page, 'Resolved', 'Pages are loading again. We rolled back the last release.')
  await expect(roomTimeline(page)).toHaveText([
    ROOM_OPENED,
    FIRST_REPORT,
    'Yes: web is degraded after its last rollout. Looking now.',
    REPLY_ACK,
    'Some pages are failing to load. We are investigating.',
    INVESTIGATING_ACK,
    'Back after a reload. Rolling web back now.',
    SYMPTOM_CLEARED,
    COWORKER_CLEARED,
    'Pages are loading again. We rolled back the last release.',
    RESOLVED_ACK,
  ])
  await noAxeViolations(page, 'the outage, symptom cleared and status resolved')

  await submitAndPass(page)
  await expect(page.getByText('Recorded time')).toBeVisible()
  await expect(room(page).getByText(/^Incident room is read-only after submission\./)).toBeVisible()
  await room(page).getByRole('button', { name: 'Show closing note' }).click()
  await expect(room(page).getByText('Plain-text description:')).toBeVisible()
}

async function completeDebrief(page: Page) {
  const panel = debrief(page)
  await expect(modeBanner(page, 'debrief')).toBeVisible()
  await expect(
    panel.getByRole('list', { name: 'Stages of this outage' }).getByRole('listitem')
  ).toHaveText(['1. Outage', '2. Debrief'])
  await expect(panel.getByRole('heading', { level: 3, name: 'Blameless postmortem' })).toBeVisible()
  await noAxeViolations(page, 'the debrief, postmortem empty')

  const summary = panel.getByRole('textbox', { name: 'Summary' })
  const blameCheck = panel.getByRole('status', { name: 'Blameless language check' })
  await summary.fill('Someone forgot to test the probe before the rollout.')
  await expect(blameCheck).toContainText('forgot')
  await expect(blameCheck).not.toContainText('nothing flagged')
  await summary.fill(
    'Readers could not load pages for about a minute after web 1.2.1 rolled out with a probe that never passed. Rolling back to 1.2.0 ended it.'
  )
  await expect(blameCheck).toContainText('nothing flagged')

  await panel.getByRole('textbox', { name: 'Commit SHA (optional)' }).fill(COMMIT_SHA)
  await panel
    .getByRole('textbox', { name: 'User impact and error budget spent' })
    .fill(
      'About half of page loads failed for a minute, a small share of the monthly error budget.'
    )
  await panel
    .getByRole('textbox', { name: 'Entry 1: what happened, was seen or was decided' })
    .fill('web 1.2.1 began rolling out and one copy stopped passing its probe.')
  await panel.getByRole('button', { name: 'Add timeline entry' }).click()
  await panel.getByRole('spinbutton', { name: 'Entry 2: minutes after the start' }).fill('1')
  await panel
    .getByRole('textbox', { name: 'Entry 2: what happened, was seen or was decided' })
    .fill('Rolled web back to 1.2.0 and the symptom checks cleared.')
  await panel
    .getByRole('textbox', { name: 'Contributing factor 1' })
    .fill('The new probe was never run against a live copy before the rollout.')
  await panel.getByRole('textbox', { name: 'Action item 1' }).fill(ACTION_ITEM)
  await panel.getByRole('textbox', { name: 'Handoff note' }).fill(HANDOFF_NOTE)

  await panel.getByRole('button', { name: 'Submit postmortem' }).click()
  await expect(panel.getByText('Structure complete')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await noAxeViolations(page, 'the debrief, postmortem checked')

  await panel.getByRole('checkbox', { name: /^I read it against the rubric/ }).check()
  await panel.getByRole('button', { name: 'Close the debrief' }).click()
  await expect(panel.getByText('Debrief complete')).toBeVisible()
  await expect(panel.getByRole('checkbox', { name: ACTION_ITEM })).not.toBeChecked()
  await expect(panel.getByText(/rematch|prevention/i)).toHaveCount(0)
  await expect(modeBanner(page, 'learn')).toBeVisible()
  await noAxeViolations(page, 'the debrief, closed')
}

async function seeHandoffInNextModule(page: Page) {
  const nextPractice = need(secondModule.lectures[0], 'the first lecture of module 1.2').exercise
  await foundations(page).getByRole('link', { name: nextPractice.title, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: nextPractice.title })).toBeVisible()
  const carried = page.getByRole('region', {
    name: `Carried over from Module ${firstModule.number}: ${firstModule.title}`,
  })
  await expect(carried.getByText(HANDOFF_NOTE)).toBeVisible()
  await expect(carried.getByRole('checkbox', { name: ACTION_ITEM })).not.toBeChecked()
  await noAxeViolations(page, 'the next module, handoff carried over')
  await backToCourseMap(page)
}

async function expectOwnNumbers(review: Locator) {
  const numbers = review.getByRole('region', { name: 'Your reliability numbers' })
  await expect(numbers.locator('dt:text-is("Outages reviewed") + dd')).toHaveText('1')
  await expect(numbers.locator('dt:text-is("Mean time to mitigate") + dd')).toHaveText(/\d/)
  await expect(numbers.locator('dt:text-is("Error budget spent") + dd')).toHaveText(/%$/)
  const progression = review.getByRole('region', { name: 'Your progression' })
  await expect(progression.getByRole('rowheader')).toHaveCount(1)
  await expect(progression.getByRole('row').nth(1)).toContainText(firstModule.outage.title)
  await expect(progression.getByRole('row').nth(1)).toContainText('Passed')
  await expect(progression.getByRole('row').nth(1)).toContainText('Your first attempt')
}

async function openActReview(page: Page) {
  await foundations(page).getByRole('link', { name: 'Act 1 review' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Act 1 review: Foundations' })
  ).toBeVisible()
  const review = page.getByRole('main')
  await expectOwnNumbers(review)
  await expect(review.getByText(/leaderboard|rank/i)).toHaveCount(0)

  const artifacts = review.getByRole('region', { name: 'Portfolio artifacts' })
  await expect(artifacts.getByRole('listitem')).toHaveCount(1)
  await expect(artifacts.getByRole('listitem')).toContainText('Postmortem')
  await expect(artifacts.getByRole('listitem')).toContainText(COMMIT_SHA.slice(0, 7))

  const favors = review.getByRole('region', { name: 'Coworker favors' })
  await expect(favors.getByText('Private', { exact: true })).toBeVisible()
  await expect(favors.getByText('Not graded', { exact: true })).toBeVisible()
  for (const kind of ['Taught', 'Helped', 'Declined well', 'Ignored']) {
    await expect(favors.locator(`dt:text-is("${kind}") + dd`)).toContainText('0 favors')
  }
  await expect(favors.getByText('No favors recorded yet.')).toBeVisible()
  await noAxeViolations(page, 'the act review')
  return review
}

test('one Act I module, all the way round: lecture, practice, outage, debrief, act review', async ({
  page,
}) => {
  test.setTimeout(180_000)

  await page.goto('./#/acts')
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
  await expect(page.getByRole('note')).toContainText('Preview')
  await noAxeViolations(page, 'the course map, as a preview')

  await passLecture(page, lectureOne, lectureOne.id)
  await playFirstPractice(page)
  await backToCourseMap(page)
  await expect(page.getByRole('note')).toHaveCount(0)
  await expect(moduleCard(page, firstModule).getByText('Unlocked', { exact: true })).toBeVisible()
  await expect(moduleCard(page, secondModule).getByText('Locked', { exact: true })).toBeVisible()
  await noAxeViolations(page, 'the course map, one practice passed')

  await passLecture(page, lectureTwo, lectureTwo.id)
  await playSecondPractice(page)
  await backToCourseMap(page)

  await foundations(page).getByRole('link', { name: firstModule.outage.title, exact: true }).click()
  await startOutage(page)
  await workOutageUntilReload(page)
  await reloadMidOutage(page)
  await finishOutage(page)

  await page.reload()
  await expect(page.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeVisible()
  await completeDebrief(page)

  await backToCourseMap(page)
  await expect(moduleCard(page, firstModule).getByText('Passed', { exact: true })).toBeVisible()
  await expect(moduleCard(page, secondModule).getByText('Unlocked', { exact: true })).toBeVisible()
  await expect(foundations(page).getByText('1 of 8 modules passed')).toBeVisible()
  await noAxeViolations(page, 'the course map, module 1.1 passed')

  await seeHandoffInNextModule(page)
  const review = await openActReview(page)

  await page.reload()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Act 1 review: Foundations' })
  ).toBeVisible()
  await expectOwnNumbers(review)
})

const savedTracks = (page: Page) =>
  page.evaluate(() => ({
    progress: localStorage.getItem('sra:progress:v1'),
    game: localStorage.getItem('feauxbernetes:v1'),
  }))

async function expectNothingGated(page: Page, where: string) {
  await expect(page.getByRole('link', { name: /sign in/i }), where).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /sign in|subscribe|upgrade|checkout/i }),
    where
  ).toHaveCount(0)
  await expect(page.getByText(/sign in required|needs you to be signed in/i), where).toHaveCount(0)
  await expect(page.getByRole('alert'), where).toHaveCount(0)
}

const practitionerProgress = (page: Page) =>
  page.getByRole('main').getByRole('listitem').filter({ hasText: 'Practitioner:' })

async function siteNav(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name }).click()
}

test('tracks and acts side by side: nothing asks a visitor to sign in, and an act leaves the track saves alone', async ({
  page,
}) => {
  test.setTimeout(120_000)

  await page.goto('./')
  await expectNothingGated(page, 'the landing page')
  await siteNav(page, 'Practitioner')
  await expect(page.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeVisible()
  await expectNothingGated(page, 'the practitioner course map')

  await page.goto('./#/lesson/inkwell-change?track=practitioner')
  await page.getByRole('button', { name: 'Mark lesson complete' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
  await expectNothingGated(page, 'a track lesson')
  await page.goto('./play.html?lesson=inkwell-boxes&track=practitioner')
  await expect(page.getByRole('complementary', { name: 'Instructions' })).toBeVisible()
  await expectNothingGated(page, 'the game')
  await page.goto('./#/progress')
  await expect(practitionerProgress(page)).toContainText(/[1-9]\d* of \d+ lessons complete/)
  const progressBefore = need(await practitionerProgress(page).textContent(), 'a progress line')
  await expectNothingGated(page, 'the progress page')

  const before = await savedTracks(page)
  expect(before.progress).not.toBeNull()
  expect(before.game).not.toBeNull()

  await siteNav(page, 'Acts')
  await expect(page.getByRole('heading', { level: 1, name: 'Course map' })).toBeVisible()
  await expectNothingGated(page, 'the acts course map')

  await passLecture(page, lectureOne, 'side by side')
  await expectNothingGated(page, 'a practice exercise, before starting')
  await page.getByRole('button', { name: 'Start exercise' }).click()
  await lab(page).getByRole('button', { name: 'Reconcile cluster' }).click()
  await expect(lab(page).getByText('All simulated cluster symptoms have cleared.')).toBeVisible()
  await submitAndPass(page)
  await expectNothingGated(page, 'a practice exercise, passed')
  await backToCourseMap(page)

  await foundations(page).getByRole('link', { name: firstModule.outage.title, exact: true }).click()
  await page.getByRole('button', { name: 'Start exercise' }).click()
  await lab(page).getByRole('button', { name: 'Roll back web' }).click()
  await expect(lab(page).getByText('All simulated cluster symptoms have cleared.')).toBeVisible()
  await submitAndPass(page)
  await completeDebrief(page)
  await expectNothingGated(page, 'an outage, debrief closed')

  await page.goto('./#/account')
  await expect(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible()
  await expect(page.getByText(/^This copy of the academy has no accounts\./)).toBeVisible()
  await expectNothingGated(page, 'the account page')
  await noAxeViolations(page, 'the account page')

  await siteNav(page, 'Portfolio')
  await expect(page.getByRole('heading', { level: 1, name: 'Your portfolio' })).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 2, name: 'Your first SLO' }).first()
  ).toBeVisible()
  await page.getByRole('link', { name: 'Act 1 review: Foundations' }).click()
  await expectOwnNumbers(page.getByRole('main'))
  await expectNothingGated(page, 'the act review')

  expect(await savedTracks(page)).toEqual(before)
  await page.reload()
  await expectOwnNumbers(page.getByRole('main'))
  expect(await savedTracks(page)).toEqual(before)

  await siteNav(page, 'Your progress')
  await expect(practitionerProgress(page)).toHaveText(progressBefore)
  await siteNav(page, 'Practitioner')
  await expect(page.getByRole('link', { name: 'Continue' })).toHaveAttribute(
    'href',
    '#/lesson/inkwell-change?track=practitioner'
  )
  await page.getByRole('link', { name: 'Continue' }).click()
  await expect(page.getByRole('button', { name: /Completed/ })).toBeVisible()
  await page.goto('./play.html?lesson=inkwell-boxes&track=practitioner')
  await expect(page.getByRole('complementary', { name: 'Instructions' })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Lesson' })
    .getByRole('link', { name: '← Back to lesson' })
    .click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Boxes, and what turns them back on' })
  ).toBeVisible()
})

test.fixme(
  'an outage pages the learner: alerts to acknowledge and silence, a noise alert among them',
  {
    annotation: {
      type: 'gap',
      description:
        'No exercise fires an alert on the in-memory client: defaultExercises in apps/web/src/api/memory.ts gives none of them scriptedAlerts, and nothing in the site calls ingestAlertmanager. The inbox reads "No firing alerts." for the whole of every attempt, so there is nothing to acknowledge or silence.',
    },
  },
  async ({ page }) => {
    await page.goto('./#/exercise/outage-1-1')
    await page.getByRole('button', { name: 'Start exercise' }).click()
    const inbox = page.getByRole('region', { name: 'Alerts inbox' })
    const firing = inbox.getByRole('table').getByRole('rowheader')
    await expect(firing.nth(1)).toBeVisible()

    await inbox
      .getByRole('button', { name: /^Acknowledge / })
      .first()
      .click()
    await expect(inbox.getByRole('tab', { name: 'Acknowledged (1)' })).toBeVisible()

    await inbox
      .getByRole('button', { name: /^Silence / })
      .first()
      .click()
    const silence = page.getByRole('dialog', { name: /^Silence / })
    await silence.getByRole('textbox', { name: 'Reason' }).fill('Known noise: unrelated to web.')
    await noAxeViolations(page, 'the silence dialog')
    await silence.getByRole('button', { name: 'Create silence' }).click()
    await expect(inbox.getByRole('tab', { name: 'Silenced (1)' })).toBeVisible()
    await noAxeViolations(page, 'the alerts inbox, one acknowledged and one silenced')
  }
)

test('a reload keeps a committed postmortem on the act review and a passed lecture quiz passed', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const quizPassed = page.getByText(
    `You answered ${lectureOne.quiz.length} of ${lectureOne.quiz.length} questions correctly`
  )

  await page.goto('./#/acts')
  await passLecture(page, lectureOne, 'kept records')

  await page.goto('./#/exercise/outage-1-1')
  await page.getByRole('button', { name: 'Start exercise' }).click()
  await lab(page).getByRole('button', { name: 'Roll back web' }).click()
  await expect(lab(page).getByText('All simulated cluster symptoms have cleared.')).toBeVisible()
  await submitAndPass(page)
  await completeDebrief(page)
  await backToCourseMap(page)
  await openActReview(page)

  await page.reload()
  const artifacts = page.getByRole('region', { name: 'Portfolio artifacts' })
  await expect(artifacts.getByRole('listitem')).toHaveCount(1)
  await expect(artifacts.getByRole('listitem')).toContainText('Postmortem')
  await expect(artifacts.getByRole('listitem')).toContainText(COMMIT_SHA.slice(0, 7))

  await page.goto('./#/acts')
  await foundations(page).getByRole('link', { name: lectureOne.title, exact: true }).click()
  await expect(quizPassed).toBeVisible()
  await page.reload()
  await expect(quizPassed).toBeVisible()
})
