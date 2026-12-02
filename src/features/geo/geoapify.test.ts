import { describe, expect, it } from 'vitest'
import { GeoSearchError, homeLabel, searchPlaces, toPlace } from './geoapify'

const good = {
  place_id: 'abc',
  formatted: 'Jayanagar, Bengaluru, Karnataka, India',
  name: 'Jayanagar',
  city: 'Bengaluru',
  state: 'Karnataka',
  country_code: 'in',
  lat: 12.925,
  lon: 77.593,
}
const reply = (status: number, body: unknown): typeof fetch => async () =>
  new Response(JSON.stringify(body), { status })

describe('toPlace', () => {
  it('maps a result and upper-cases the country', () => {
    expect(toPlace(good)).toMatchObject({ id: 'abc', name: 'Jayanagar', countryCode: 'IN', lng: 77.593 })
  })

  it.each([
    { ...good, lat: 200 },
    { ...good, lon: 'x' },
    { ...good, place_id: '' },
    { ...good, country_code: 'IND' },
    null,
    'text',
  ])('drops invalid result %o', (raw) => {
    expect(toPlace(raw)).toBeNull()
  })

  it('falls back to the first part of the address when there is no name', () => {
    expect(toPlace({ ...good, name: undefined })?.name).toBe('Bengaluru')
    expect(toPlace({ ...good, name: undefined, city: undefined })?.name).toBe('Jayanagar')
  })
})

describe('homeLabel', () => {
  it('joins name and city without repeating', () => {
    expect(homeLabel(toPlace(good)!)).toBe('Jayanagar, Bengaluru')
    expect(homeLabel({ ...toPlace(good)!, name: 'Bengaluru' })).toBe('Bengaluru')
  })

  it('falls back to the full label when the short name is too short', () => {
    expect(homeLabel({ ...toPlace(good)!, name: 'A', city: null })).toBe('Jayanagar, Bengaluru, Karnataka, India')
  })

  it('stays within 100 characters', () => {
    expect(homeLabel({ ...toPlace(good)!, name: 'x'.repeat(300) }).length).toBeLessThanOrEqual(100)
  })
})

describe('searchPlaces', () => {
  it('sends the key, country filter and text, and keeps only valid results', async () => {
    let requested = new URL('http://x')
    const fetcher: typeof fetch = async (input) => {
      requested = new URL(String(input))
      return new Response(JSON.stringify({ results: [good, { broken: true }] }))
    }
    const places = await searchPlaces('jayan', { apiKey: 'k1', fetcher })
    expect(places).toHaveLength(1)
    expect(requested.searchParams.get('apiKey')).toBe('k1')
    expect(requested.searchParams.get('text')).toBe('jayan')
    expect(requested.searchParams.get('filter')).toBe('countrycode:in')
  })

  it.each([
    [401, 'key'],
    [403, 'key'],
    [429, 'quota'],
    [500, 'response'],
  ])('maps HTTP %i to %s', async (status, kind) => {
    await expect(searchPlaces('abc', { apiKey: 'k', fetcher: reply(status, {}) })).rejects.toMatchObject({ kind })
  })

  it('rejects a malformed body', async () => {
    await expect(searchPlaces('abc', { apiKey: 'k', fetcher: reply(200, { results: 'no' }) })).rejects.toBeInstanceOf(
      GeoSearchError,
    )
  })

  it('reports a network failure', async () => {
    const fetcher: typeof fetch = async () => Promise.reject(new TypeError('offline'))
    await expect(searchPlaces('abc', { apiKey: 'k', fetcher })).rejects.toMatchObject({ kind: 'network' })
  })
})
