import { describe, expect, it } from 'vitest'
import { checkSupabaseAuth } from './health'

const respond = (status: number): typeof fetch => async () => new Response(null, { status })
const check = (fetcher: typeof fetch) =>
  checkSupabaseAuth('https://example.supabase.co', 'key', fetcher)

describe('checkSupabaseAuth', () => {
  it('is operational on success', async () => {
    expect(await check(respond(200))).toBe('operational')
  })

  it('is down on a server error', async () => {
    expect(await check(respond(503))).toBe('down')
  })

  it('is unknown when the key is refused', async () => {
    expect(await check(respond(401))).toBe('unknown')
  })

  it('is unknown when the network fails', async () => {
    expect(await check(async () => Promise.reject(new TypeError('offline')))).toBe('unknown')
  })
})
