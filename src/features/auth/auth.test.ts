import { describe, expect, it } from 'vitest'
import { authErrorMessage } from './errors'
import { safeRedirect } from './redirect'
import { registerSchema } from './schemas'

const valid = {
  displayName: 'Asha',
  email: ' asha@example.com ',
  localityText: 'Jayanagar',
  password: 'long-enough',
  confirmPassword: 'long-enough',
}
const ok = (change: Partial<typeof valid>) => registerSchema.safeParse({ ...valid, ...change }).success

describe('registerSchema', () => {
  it('accepts valid details and trims the email', () => {
    expect(registerSchema.parse(valid).email).toBe('asha@example.com')
  })

  it.each([
    { displayName: ' a ' },
    { email: 'not-an-email' },
    { localityText: '' },
    { password: 'short', confirmPassword: 'short' },
    { password: 'é'.repeat(37), confirmPassword: 'é'.repeat(37) },
    { confirmPassword: 'different' },
  ])('rejects %o', (change) => {
    expect(ok(change)).toBe(false)
  })
})

describe('safeRedirect', () => {
  it('keeps in-app paths', () => {
    expect(safeRedirect('/profile')).toBe('/profile')
  })

  it.each(['https://evil.test', '//evil.test', '/\\evil.test', 42, undefined])(
    'refuses %s',
    (from) => expect(safeRedirect(from)).toBe('/dashboard'),
  )
})

describe('authErrorMessage', () => {
  it('explains known errors', () => {
    expect(authErrorMessage({ code: 'invalid_credentials' })).toMatch(/incorrect/)
  })

  it('does not echo unknown server text', () => {
    expect(authErrorMessage({ code: 'x', message: 'internal detail' })).not.toMatch(/internal/)
  })
})
