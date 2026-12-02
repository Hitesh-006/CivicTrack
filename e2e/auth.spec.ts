import { expect, test, type Page, type Route } from '@playwright/test'

// These tests exercise the app against a MOCKED Supabase. Database permissions are
// tested in supabase/tests; real email delivery is checked by hand (see README).

const user = {
  id: '00000000-0000-0000-0000-00000000000a',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'asha@example.com',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
}
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const expires = Math.floor(Date.now() / 1000) + 3600
const session = {
  access_token: `${part({ alg: 'HS256' })}.${part({ sub: user.id, exp: expires })}.sig`,
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: expires,
  user,
}

type Options = { loginError?: string; logoutFails?: boolean }

async function mockSupabase(page: Page, options: Options = {}) {
  const calls: {
    method: string
    path: string
    query: string
    body: Record<string, unknown> | null
  }[] = []
  let profile = { display_name: 'Asha', home_locality_text: 'Jayanagar' }

  await page.route('http://supabase.test/**', async (route: Route) => {
    const request = route.request()
    const url = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })

    const body = request.postDataJSON() as Record<string, unknown> | null
    calls.push({ method: request.method(), path: url.pathname, query: url.search, body })
    const json = (data: unknown, status = 200) => route.fulfill({ status, headers, json: data })

    switch (url.pathname) {
      case '/auth/v1/token':
        if (options.loginError) {
          return route.fulfill({
            status: 400,
            headers: { ...headers, 'x-supabase-api-version': '2024-01-01', 'access-control-expose-headers': 'x-supabase-api-version' },
            json: { code: options.loginError, message: 'server text' },
          })
        }
        return json(session)
      case '/auth/v1/signup':
        return json(user)
      case '/auth/v1/user':
        return json(user)
      case '/auth/v1/logout':
        return json({}, options.logoutFails ? 500 : 200)
      case '/auth/v1/recover':
      case '/auth/v1/resend':
        return json({})
      case '/rest/v1/profiles':
        if (request.method() === 'PATCH') {
          profile = { ...profile, ...body }
          return json({ id: user.id })
        }
        return json(profile)
      case '/rest/v1/user_roles':
        return json([])
      default:
        return json({}, 404)
    }
  })
  return calls
}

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
  await expect(page).toHaveURL(/\/profile$/)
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
  for (const path of ['/', '/register', '/login', '/forgot-password']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
})
