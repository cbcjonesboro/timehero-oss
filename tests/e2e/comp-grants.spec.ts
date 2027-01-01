import { expect, test, type Page } from '@playwright/test'

import { ADMIN } from './people'

const WORKER = 'music@example.test' // Robin: salaried exempt, no permissions

async function signIn(page: Page, email: string) {
  await page.context().clearCookies()
  await page.goto('/signin')
  await page.getByLabel('Employee email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/')
}

test('an administrator schedules, changes and cancels a comp grant', async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto('/admin/comp-grants')

  const ahead = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10)
  await page.getByLabel('Event', { exact: true }).fill('Spring concert')
  await page.getByLabel('Date of the event').fill(ahead)
  await page.getByLabel('Comp time for each person').fill('4h')
  await page.getByRole('checkbox', { name: /Robin/ }).check()
  await page.getByRole('button', { name: 'Create grant' }).click()

  await expect(page).toHaveURL(/\/admin\/comp-grants\/[a-z0-9]+$/)
  await expect(page.getByText('Scheduled: it will be added')).toBeVisible()

  await page.getByLabel('Comp time for each person').fill('1d')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  await page.getByRole('button', { name: 'Cancel grant' }).click()
  await page.getByRole('button', { name: 'Confirm cancel grant' }).click()
  await expect(page).toHaveURL(/\/admin\/comp-grants$/)
})

test('someone without the permission cannot open comp grants', async ({ page }) => {
  await signIn(page, WORKER)
  await page.goto('/admin/comp-grants')
  await expect(page.getByRole('heading', { name: 'Comp grants' })).toHaveCount(0)
})
