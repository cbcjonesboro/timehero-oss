import { expect, test } from '@playwright/test'

import { ADMIN } from './people'

/** A one-pixel PNG. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

test('an uploaded logo replaces the name in the header, and can be removed', async ({ page }) => {
  await page.goto('/signin')
  await page.getByLabel('Employee email').fill(ADMIN)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/')

  await page.goto('/admin/settings')
  await page.getByLabel('Image file').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PIXEL })
  await page.getByRole('button', { name: 'Upload logo' }).click()

  const header = page.getByRole('banner')
  await expect(header.getByRole('img', { name: /TimeHero/ })).toBeVisible()

  await page.getByRole('button', { name: 'Remove logo' }).click()
  await page.getByRole('button', { name: 'Confirm remove' }).click()
  await expect(header.getByRole('link', { name: 'TimeHero', exact: true })).toBeVisible()
  await expect(header.getByRole('img')).toHaveCount(0)
})
