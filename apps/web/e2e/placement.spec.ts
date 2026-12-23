import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

async function noAxeViolations(page: Page, what: string) {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations, what).toEqual([])
}

async function rows(page: Page) {
  return page
    .locator('.xterm-rows > div')
    .evaluateAll((all) =>
      all.map((row) => (row.textContent ?? '').replace(/\u00a0/g, ' ').trimEnd()).filter(Boolean)
    )
}

async function boxReady(page: Page) {
  await expect(page.getByRole('button', { name: 'Check my work' })).toBeEnabled()
  await expect.poll(async () => (await rows(page)).at(-1)).toMatch(/\$$/)
  await page.locator('.xterm').click()
}

async function run(page: Page, command: string) {
  await page.keyboard.type(command)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await rows(page)).at(-1)).toMatch(/\$$/)
}

async function printed(page: Page, line: RegExp) {
  await expect.poll(async () => (await rows(page)).some((row) => line.test(row))).toBe(true)
  const found = (await rows(page)).flatMap((row) => line.exec(row)?.[1] ?? [])
  return found.at(-1) ?? ''
}

test('week 5: passing the placement check places the week out and leaves the portfolio empty', async ({
  page,
}) => {
  await page.goto('./#/course/practitioner')
  await page.getByRole('link', { name: 'Take the week 5 placement check' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Week 5 placement check' })
  ).toBeVisible()
  await expect(page.getByText('If you pass:')).toBeVisible()
  await expect(page.getByRole('main')).toContainText(
    'Passing marks the week done; your portfolio entry for it stays empty.'
  )
  await noAxeViolations(page, 'the placement check, before it starts')

  await page.getByRole('button', { name: 'Start the placement check' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Mission 1 of 2' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3, name: 'Find the real config' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Get a hint' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Show me' })).toHaveCount(0)
  await boxReady(page)
  await noAxeViolations(page, 'a terminal mission in the placement check')

  await run(page, 'cat /etc/inkwell/services/billing')
  const config = await printed(page, /^config = (\/srv\/\S+\/billing\.conf)$/)
  await run(page, `mkdir -p ~/handoff && cp ${config} ~/handoff/`)
  await page.getByRole('button', { name: 'Check my work' }).click()

  await expect(page.getByRole('heading', { level: 2, name: 'Mission 2 of 2' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3, name: 'Follow one checkout' })).toBeVisible()
  await expect(page.getByText('1 passed so far.')).toBeVisible()
  const messages = (await page.getByRole('list', { name: 'Messages' }).textContent()) ?? ''
  const account = /acct-\d+/.exec(messages)?.[0]
  const notes = /\/srv\/incidents\/INC-\d+\/notes\.txt/.exec(messages)?.[0]
  expect(account, 'the account in the complaint').toBeTruthy()
  expect(notes, 'the incident notes file').toBeTruthy()
  await boxReady(page)

  await run(page, `grep -r ${account} /var/log/web | grep status=502 | grep -o 'req-[a-z0-9]*'`)
  const request = await printed(page, /^(req-[a-z0-9]{6})$/)
  await run(page, `grep -rh ${request} /var/log | grep -o 'ERROR [a-z]*'`)
  const service = await printed(page, /^ERROR (billing|payments)$/)
  await run(page, `echo "${request} failed in ${service}" >> ${notes}`)
  await page.getByRole('button', { name: 'Check my work' }).click()

  await expect(page.getByRole('status')).toContainText('Passed. Week 5 is placed out')
  await noAxeViolations(page, 'the placement check, passed')

  await page.getByRole('link', { name: 'Back to the course map' }).click()
  const week = page.getByRole('listitem').filter({ hasText: 'Week 5' }).first()
  await expect(week).toContainText('Placed out. This week counts as done')
  await expect(week.getByRole('link', { name: /placement check/ })).toHaveCount(0)
  const lesson = week.getByRole('listitem').filter({ hasText: 'Files and logs, on call' })
  await expect(lesson).toContainText('Placed out')
  await expect(lesson).not.toContainText('Complete')
  await noAxeViolations(page, 'the course map with a placed-out week')

  await page.reload()
  await expect(week).toContainText('Placed out. This week counts as done')

  await page.goto('./#/portfolio')
  const entry = page.locator('section').filter({
    has: page.getByRole('heading', { level: 2, name: 'Files and logs, on call' }),
  })
  await expect(entry).toContainText('Status: Placed out')
  await expect(entry).toContainText('Empty. This week was placed out of')
  await expect(entry).not.toContainText(/complete/i)
  await noAxeViolations(page, 'the portfolio with a placed-out week')

  await page.goto('./#/lesson/linux-files-and-logs?track=practitioner')
  await expect(page.getByText('Placed out.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark lesson complete' })).toBeVisible()
  await noAxeViolations(page, 'a placed-out lesson')
})

test('week 6: failing the placement check costs nothing and lands in the lesson', async ({
  page,
}) => {
  await page.goto('./#/lesson/follow-the-packet?track=practitioner')
  await page.getByRole('link', { name: 'Take the week 6 placement check' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Week 6 placement check' })
  ).toBeVisible()
  await noAxeViolations(page, 'the week 6 placement check, before it starts')

  await page.getByRole('button', { name: 'Start the placement check' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Scenario 1 of 3' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3, name: '1. A plain white 503' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Get a hint' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Show me' })).toHaveCount(0)
  await noAxeViolations(page, 'a path scenario in the placement check')

  await page.getByRole('radio', { name: /^web:/ }).check()
  await page.getByRole('button', { name: 'Place it here' }).click()

  await expect(page).toHaveURL(/#\/lesson\/follow-the-packet\?track=practitioner$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Follow the packet' })).toBeVisible()
  await expect(page.getByText("The placement check didn't pass this time")).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 3, name: '1. Something went wrong' })
  ).toBeVisible()
  await noAxeViolations(page, 'the lesson after a failed placement check')

  await page.goto('./#/course/practitioner')
  const week = page.getByRole('listitem').filter({ hasText: 'Week 6' }).first()
  await expect(week).not.toContainText('Placed out')
  await expect(week.getByRole('link', { name: 'Take the week 6 placement check' })).toBeVisible()
})
