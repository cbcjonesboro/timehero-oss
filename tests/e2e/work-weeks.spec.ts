import { expect, test } from '@playwright/test'

import { ADMIN } from './people'

test('a work week can be added, offered on a person, and deleted', async ({ page }) => {
  await page.goto('/signin')
  await page.getByLabel('Employee email').fill(ADMIN)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/')

  const name = `Sunday to Thursday ${Date.now()}`
  await page.goto('/admin/settings')
  const add = page.locator('form', { has: page.getByRole('button', { name: 'Add work week' }) })
  await add.getByLabel('Work week name').fill(name)
  for (const day of ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday']) {
    await add.getByLabel(day).check()
  }
  await add.getByRole('button', { name: 'Add work week' }).click()
  await expect(page.getByRole('button', { name: `Delete ${name}` })).toBeVisible()

  await page.goto('/admin/employees/new')
  await page.getByLabel('Work week').selectOption({ label: name })

  await page.goto('/admin/settings')
  await page.getByRole('button', { name: `Delete ${name}` }).click()
  await page.getByRole('button', { name: 'Confirm delete' }).click()
  await expect(page.getByRole('button', { name: `Delete ${name}` })).toHaveCount(0)
})
