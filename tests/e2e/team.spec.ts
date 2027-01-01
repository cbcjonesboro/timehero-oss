import { expect, test, type Page } from '@playwright/test'

// Robin's chain is Dana, then the administrator (prisma/seed.ts).
const APPROVER = 'pastor@example.test'
const STAFF = 'music@example.test'

async function signIn(page: Page, email: string) {
  await page.context().clearCookies()
  await page.goto('/signin')
  await page.getByLabel('Employee email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/')
}

test('an approver sees the people they approve', async ({ page }) => {
  await signIn(page, APPROVER)
  await page.getByRole('link', { name: 'My team' }).click()
  await expect(page.getByRole('heading', { name: 'Balances' })).toBeVisible()
  await page.locator('a[href^="/team/"]', { hasText: 'Robin' }).click()
  await expect(page.getByRole('heading', { name: /Robin/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Comp time this year' })).toBeVisible()
})

test('someone who approves nobody has no team menu', async ({ page }) => {
  await signIn(page, STAFF)
  await expect(page.getByRole('link', { name: 'My team' })).toHaveCount(0)
  await page.goto('/team')
  await expect(page.getByText('Nobody’s requests come to you')).toBeVisible()
})
