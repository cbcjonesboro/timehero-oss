import { expect, test, type Page } from '@playwright/test'

import { ADMIN } from './people'

const REQUESTER = 'custodian@example.test'

async function signIn(page: Page, email: string) {
  await page.context().clearCookies()
  await page.goto('/signin')
  await page.getByLabel('Employee email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/')
}

test('an administrator adds a tracked-only type and an employee records it', async ({ page }) => {
  const run = Date.now().toString(36)
  const name = `Other ${run}`

  await signIn(page, ADMIN)
  await page.goto('/admin/leave-types')
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Code').fill(`OTHER_${run}`.toUpperCase())
  await page.getByLabel('Tracked only (no balance)').check()
  await page.getByLabel('Requires a description').check()
  await page.getByRole('button', { name: 'Add leave type' }).click()
  await expect(page.getByText('Leave type added.')).toBeVisible()

  await signIn(page, REQUESTER)
  await page.goto('/requests/new')
  await page.getByLabel('Leave type').selectOption({ label: name })

  // The next weekday that has a picker (a holiday has none).
  let date = ''
  for (let i = 1; i < 15 && !date; i++) {
    const day = new Date(Date.now() + i * 86_400_000)
    if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue
    const iso = day.toISOString().slice(0, 10)
    await page.getByLabel('First day').fill(iso)
    await page.getByLabel('Last day').fill(iso)
    if ((await page.locator(`select[name="day.${iso}"]`).count()) > 0) date = iso
  }
  expect(date, 'no non-holiday weekday found').not.toBe('')
  await page.locator(`select[name="day.${date}"]`).selectOption({ label: 'Full day' })
  await expect(page.getByText('Nothing comes out of a balance.')).toBeVisible()

  await page
    .getByLabel('What is it for, and why does no other leave type fit?')
    .fill('Election judge; not jury duty')
  await page.getByRole('button', { name: 'Submit request' }).click()
  await expect(page).toHaveURL(/\/requests\/(?!new$)[a-z0-9]+$/)
  await expect(page.getByText('Election judge; not jury duty')).toBeVisible()

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Other time away' })).toBeVisible()
  await expect(page.getByRole('rowheader', { name })).toBeVisible()
  await expect(page.getByLabel(`${name} balance`)).toHaveCount(0)

  // Retire it, so it does not pile up in the sample organization.
  await signIn(page, ADMIN)
  await page.goto('/admin/leave-types')
  await page.getByRole('link', { name: `Edit ${name}` }).click()
  await page.getByLabel('Active').uncheck()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
})
