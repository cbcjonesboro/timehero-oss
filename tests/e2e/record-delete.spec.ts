import { expect, test } from '@playwright/test'

import { ADMIN } from './people'

/** Adding, renaming and deleting a department from its admin screens. */
test('an administrator renames and deletes an unused department', async ({ page }) => {
  const name = `Delete me ${Date.now().toString(36)}`
  await page.goto('/signin')
  await page.getByLabel('Employee email').fill(ADMIN)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/')

  await page.goto('/admin/departments')
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Add department' }).click()

  await page.getByRole('link', { name: `Edit ${name}` }).click()
  await expect(page.getByRole('heading', { name: `Edit ${name}` })).toBeVisible()
  await page.getByLabel('Name').fill(`${name} renamed`)
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  await page.goto('/admin/departments')
  const row = page.getByRole('listitem').filter({ hasText: `${name} renamed` })
  await row.getByRole('button', { name: 'Delete' }).click()
  await row.getByRole('button', { name: 'Confirm delete' }).click()
  await expect(row).toHaveCount(0)

  // One with staff in it shows why it cannot be deleted instead.
  await expect(page.getByText(/in this department/).first()).toBeVisible()
})
