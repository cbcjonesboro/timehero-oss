import { expect, test, type Page } from '@playwright/test'

import { ADMIN } from './people'

const WORKER = 'music@example.test' // Robin: salaried exempt, chain is Dana, then Morgan
const STEP_1 = 'pastor@example.test' // Dana
const STEP_2 = ADMIN // Morgan
const HOURLY = 'custodian@example.test' // Sam

async function signIn(page: Page, email: string) {
  await page.context().clearCookies()
  await page.goto('/signin')
  await page.getByLabel('Employee email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/')
}

/**
 * Form errors only. A bare getByRole('alert') also matches Next's route
 * announcer, which appears once the client router hydrates.
 */
function formAlert(page: Page) {
  return page.locator('p[role="alert"], span[role="alert"]')
}

/**
 * Recent days, starting somewhere different on each run, so a log left by an
 * earlier run does not trip the one-log-a-day rule. Only days in the current
 * benefit year: comp from a closed one is banked by the rollover's rules, which
 * is not what this test is about. "Today" is the example organization's.
 */
function candidateDays(): string[] {
  const inOrgZone = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' })
  const today = inOrgZone.format(new Date())
  const days = Array.from({ length: 60 }, (_, i) =>
    new Date(Date.parse(`${today}T00:00:00Z`) - i * 86_400_000).toISOString().slice(0, 10),
  ).filter((day) => day.slice(0, 4) === today.slice(0, 4))
  const start = Math.floor(Date.now() / 1000) % days.length
  return [...days.slice(start), ...days.slice(0, start)].slice(0, 10)
}

async function approveAs(page: Page, email: string, path: string) {
  await signIn(page, email)
  await page.goto('/approvals')
  await page.locator(`a[href="${path}"]:visible`).filter({ hasText: 'Review' }).click()
  await page.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your decision' })).toHaveCount(0)
}

test('an exempt employee banks approved overtime as comp time', async ({ page }) => {
  await signIn(page, WORKER)
  await page.getByRole('navigation').getByRole('link', { name: 'Bank comp time' }).click()
  await page.getByRole('main').getByRole('link', { name: 'Bank comp time' }).click()

  let submitted = false
  for (const day of candidateDays()) {
    await page.getByLabel('First date').fill(day)
    await page.locator(`select[name="day.${day}"]`).selectOption({ label: 'Half day' })
    await page.getByLabel('What it was for').fill('Evening rehearsal for the Christmas concert')
    await page.getByRole('button', { name: 'Submit for approval' }).click()
    await page.waitForURL(/\/overtime\/(?!new$)[a-z0-9]+$/, { timeout: 3000 }).catch(() => {})
    if (/\/overtime\/(?!new$)[a-z0-9]+$/.test(new URL(page.url()).pathname)) {
      submitted = true
      break
    }
    await expect(formAlert(page).first()).toContainText('already logged')
  }
  expect(submitted, 'every candidate day already had a log').toBe(true)

  const path = new URL(page.url()).pathname
  await expect(page.getByText('Pending', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'If approved' })).toBeVisible()

  await approveAs(page, STEP_1, path)
  await approveAs(page, STEP_2, path)

  await signIn(page, WORKER)
  await page.goto(path)
  await expect(page.getByText('Approved', { exact: true })).toBeVisible()
  await expect(page.getByText(/banked/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ledger' })).toBeVisible()

  // An administrator who is not the worker can find it and is offered Undo.
  await signIn(page, ADMIN)
  await page.goto('/admin/requests')
  const value = await page
    .getByLabel('Employee')
    .locator('option', { hasText: /Robin/ })
    .getAttribute('value')
  await page.getByLabel('Employee').selectOption(value ?? '')
  await page.getByRole('button', { name: 'Show' }).click()
  await page.locator(`a[href="${path}#cancel"]:visible`).click()
  await expect(page.getByRole('button', { name: 'Cancel comp time' })).toBeVisible()

  // Spendable: Comp Time is offered on the request form.
  await signIn(page, WORKER)
  await page.goto('/requests/new')
  await expect(page.getByLabel('Leave type').locator('option', { hasText: /^Comp Time/ })).toHaveCount(1)
})

/**
 * Days from last year, which an administrator may still enter. They cannot
 * collide with the test above: early in January the current year has too few.
 */
function lastYearDays(): string[] {
  const year = new Date().getUTCFullYear() - 1
  const first = Math.floor(Date.now() / 1000) % 300
  return Array.from({ length: 10 }, (_, i) =>
    new Date(Date.UTC(year, 0, 1 + first + i)).toISOString().slice(0, 10),
  )
}

test('an administrator banks comp time for someone, through their approvers', async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto('/admin/employees')
  await page.locator('a[href^="/admin/employees/c"]:visible').filter({ hasText: 'Robin' }).first().click()
  await page.locator('main a[href^="/admin/employees/"][href$="/overtime"]').click()
  await expect(page.getByRole('heading', { name: /Bank comp time for Robin/ })).toBeVisible()

  let saved = false
  for (const day of lastYearDays()) {
    await page.getByLabel('First date').fill(day)
    await expect(page.locator(`select[name="day.${day}"]`)).toBeVisible()
    await page.getByLabel('What it was for').fill('Christmas services')
    await page.getByLabel('Why you are entering it for them').fill('Still pending on the old form')
    await page.getByRole('button', { name: 'Submit for approval' }).click()
    await Promise.race([
      page.waitForURL(/\/overtime\/[a-z0-9]+$/),
      formAlert(page).first().waitFor(),
    ])
    if (/\/overtime\/[a-z0-9]+$/.test(new URL(page.url()).pathname)) {
      saved = true
      break
    }
  }
  expect(saved).toBe(true)
  await expect(page.getByRole('heading', { name: /for Robin/ })).toBeVisible()
  await expect(page.getByText('Pending', { exact: true }).first()).toBeVisible()
})

test('a run of dates is one entry with an amount for each', async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto('/admin/employees')
  await page.locator('a[href^="/admin/employees/c"]:visible').filter({ hasText: 'Robin' }).first().click()
  await page.locator('main a[href^="/admin/employees/"][href$="/overtime"]').click()

  const year = new Date().getUTCFullYear() - 1
  const [first, second] = [`${year}-12-28`, `${year}-12-29`]
  await page.getByLabel('First date').fill(first)
  await page.getByLabel('Last date').fill(second)
  await page.locator(`select[name="day.${second}"]`).selectOption({ label: '2 days' })
  await expect(page.getByText('Total: 3 days')).toBeVisible()
  await page.getByLabel('What it was for').fill('Winter camp')
  await page.getByLabel('Why you are entering it for them').fill('Still pending on the old form')
  await page.getByRole('button', { name: 'Submit for approval' }).click()

  await expect(page).toHaveURL(/\/overtime\/[a-z0-9]+$/)
  await expect(page.getByRole('list', { name: 'Dates' }).getByRole('listitem')).toHaveCount(2)
})

test('an hourly employee is not offered overtime and cannot log it', async ({ page }) => {
  await signIn(page, HOURLY)
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Bank comp time' })).toHaveCount(0)

  await page.goto('/overtime/new')
  await expect(page.getByText(/only for salaried exempt staff/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Submit for approval' })).toHaveCount(0)
})

test.describe('at phone width', () => {
  test.use({ viewport: { width: 360, height: 780 } })

  for (const path of ['/overtime', '/overtime/new']) {
    test(`${path} fits without scrolling sideways`, async ({ page }) => {
      await signIn(page, WORKER)
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
    })
  }
})
