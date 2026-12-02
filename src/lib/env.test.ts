import { describe, expect, it } from 'vitest'
import { parseEnv } from './env'

const url = 'https://example.supabase.co'
const jwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.y`
const parse = (key: string) =>
  parseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key })

describe('parseEnv', () => {
  it('accepts a publishable key', () => {
    expect(parse('sb_publishable_test').ok).toBe(true)
  })

  it('accepts a legacy anon key', () => {
    expect(parse(jwt('anon')).ok).toBe(true)
  })

  it('rejects a secret key', () => {
    expect(parse('sb_secret_test').ok).toBe(false)
  })

  it('rejects a legacy service-role key', () => {
    expect(parse(jwt('service_role')).ok).toBe(false)
  })

  it('reports both variables when nothing is set', () => {
    const result = parseEnv({})
    expect(result.ok ? [] : result.errors).toHaveLength(2)
  })

  it('treats the map key as optional', () => {
    const source = { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' }
    const without = parseEnv(source)
    expect(without.ok && without.geoapifyKey).toBe(null)
    const blank = parseEnv({ ...source, VITE_GEOAPIFY_API_KEY: '  ' })
    expect(blank.ok && blank.geoapifyKey).toBe(null)
    const given = parseEnv({ ...source, VITE_GEOAPIFY_API_KEY: ' abc ' })
    expect(given.ok && given.geoapifyKey).toBe('abc')
  })

  it('treats the Turnstile site key as optional', () => {
    const source = { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' }
    expect(parseEnv(source).ok && (parseEnv(source) as { turnstileKey: unknown }).turnstileKey).toBe(null)
    const given = parseEnv({ ...source, VITE_TURNSTILE_SITE_KEY: ' 0x4AAA ' })
    expect(given.ok && given.turnstileKey).toBe('0x4AAA')
  })

  it('rejects a malformed URL', () => {
    expect(
      parseEnv({ VITE_SUPABASE_URL: 'nope', VITE_SUPABASE_PUBLISHABLE_KEY: 'k' }).ok,
    ).toBe(false)
  })
})
