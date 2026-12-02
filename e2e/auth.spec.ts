import { expect, test, type Page } from '@playwright/test'
import { mockSupabase, user } from './support.ts'

async function logIn(page: Page) {
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill('long-enough')
  await page.getByRole('main').getByRole('button', { name: 'Log in' }).click()
}

test('protected page sends visitors to log in, then back', async ({ page }) => {
  await mockSupabase(page)
  await page.goto('/profile')
  await expect(page).toHaveURL(/\/login$/)
  await logIn(page)
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByLabel('Display name')).toHaveValue('Asha')
})

test('session survives a reload, profile saves, and logout ends it', async ({ page }) => {
  const calls = await mockSupabase(page)
  await page.goto('/login')
  await logIn(page)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Profile' }).click()
  await page.getByLabel('Display name').fill('  Asha R  ')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Profile saved.')).toBeVisible()
  expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
    display_name: 'Asha R',
    home_locality_text: 'Jayanagar',
  })

  await page.reload()
  await expect(page.getByLabel('Display name')).toHaveValue('Asha R')

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/profile')
  await expect(page).toHaveURL(/\/login$/)
})

test('wrong password shows a clear error', async ({ page }) => {
  await mockSupabase(page, { loginError: 'invalid_credentials' })
  await page.goto('/login')
  await logIn(page)
  await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect.')
})

test('unverified account can request another email', async ({ page }) => {
  const calls = await mockSupabase(page, { loginError: 'email_not_confirmed' })
  await page.goto('/login')
  await logIn(page)
  await page.getByRole('button', { name: 'Resend confirmation email' }).click()
  await expect(page.getByText('Confirmation email requested.')).toBeVisible()
  expect(calls.some((c) => c.path === '/auth/v1/resend')).toBe(true)
})

test('registration validates, then asks the user to check email', async ({ page }) => {
  const calls = await mockSupabase(page)
  await page.goto('/register')
  await page.getByRole('button', { name: 'Register' }).click()
  await expect(page.getByText('Enter a valid email address')).toBeVisible()
  expect(calls).toEqual([])

  await page.getByLabel('Display name').fill('Asha')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Home locality').fill('Jayanagar')
  await page.getByLabel('Password', { exact: true }).fill('long-enough')
  await page.getByLabel('Confirm password').fill('long-enough')
  await page.getByRole('button', { name: 'Register' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  expect(calls.find((c) => c.path === '/auth/v1/signup')?.body?.data).toEqual({
    display_name: 'Asha',
    home_locality_text: 'Jayanagar',
  })
})

test('password reset: request, open the link, set a new password', async ({ page }) => {
  const calls = await mockSupabase(page)
  await page.goto('/forgot-password')
  await page.getByLabel('Email').fill(user.email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('status')).toContainText('If an account exists')

  await page.goto('/reset-password?code=test-code')
  await page.getByLabel('New password', { exact: true }).fill('another-password')
  await page.getByLabel('Confirm new password').fill('another-password')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Your password has been changed.')).toBeVisible()
  expect(calls.some((c) => c.method === 'PUT' && c.path === '/auth/v1/user')).toBe(true)
  await expect
    .poll(() => calls.some((c) => c.path === '/auth/v1/logout' && c.query === '?scope=others'))
    .toBe(true)
})

test('password change still succeeds if signing out other devices fails', async ({ page }) => {
  await mockSupabase(page, { logoutFails: true })
  await page.goto('/forgot-password')
  await page.getByLabel('Email').fill(user.email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('status')).toContainText('If an account exists')
  await page.goto('/reset-password?code=test-code')
  await page.getByLabel('New password', { exact: true }).fill('another-password')
  await page.getByLabel('Confirm new password').fill('another-password')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Your password has been changed.')).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Other devices may still be signed in')
})

test('an ordinary login cannot use the reset form', async ({ page }) => {
  await mockSupabase(page)
  await page.goto('/login')
  await logIn(page)
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto('/reset-password')
  await expect(page.getByRole('alert')).toContainText('invalid or expired')
})

test('logout works even if the server call fails', async ({ page }) => {
  await mockSupabase(page, { logoutFails: true })
  await page.goto('/login')
  await logIn(page)
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('Could not log out')).toHaveCount(0)
})

test('reset and confirmation pages reject a visit without a valid link', async ({ page }) => {
  await mockSupabase(page)
  await page.goto('/reset-password')
  await expect(page.getByRole('alert')).toContainText('invalid or expired')
  await page.goto('/auth/callback')
  await expect(page.getByText('We could not log you in')).toBeVisible()
})

test('pages fit a phone screen', async ({ page }) => {
  await mockSupabase(page)
  await page.setViewportSize({ width: 320, height: 700 })
  for (const path of ['/', '/register', '/login', '/forgot-password', '/explore']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
})
