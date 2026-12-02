import { z } from 'zod'
import { PILOT_CENTER, SEARCH_COUNTRY } from '@/lib/config'

export type Place = {
  id: string
  /** Full text shown in the search box. */
  label: string
  /** Short name, e.g. the neighbourhood. */
  name: string
  city: string | null
  state: string | null
  countryCode: string
  lat: number
  lng: number
}

export class GeoSearchError extends Error {
  readonly kind: 'key' | 'quota' | 'network' | 'response'
  constructor(kind: 'key' | 'quota' | 'network' | 'response') {
    super(kind)
    this.kind = kind
  }
}

const optionalText = z.string().trim().min(1).max(100).optional().catch(undefined)

const resultSchema = z.object({
  place_id: z.string().min(1).max(200),
  formatted: z.string().trim().min(1).max(300),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  country_code: z.string().length(2),
  name: optionalText,
  suburb: optionalText,
  district: optionalText,
  city: optionalText,
  state: optionalText,
})

export function toPlace(raw: unknown): Place | null {
  const parsed = resultSchema.safeParse(raw)
  if (!parsed.success) return null
  const r = parsed.data
  return {
    id: r.place_id,
    label: r.formatted,
    name: r.name ?? r.suburb ?? r.district ?? r.city ?? r.formatted.split(',')[0]!.trim(),
    city: r.city ?? null,
    state: r.state ?? null,
    countryCode: r.country_code.toUpperCase(),
    lat: r.lat,
    lng: r.lon,
  }
}

/** Short, trimmed text for the profile (the database allows 2 to 100 characters). */
export function homeLabel(place: Place): string {
  const parts = [place.name, place.city].filter((part, i, all) => part && all.indexOf(part) === i)
  const label = parts.join(', ').slice(0, 100).trim()
  return label.length >= 2 ? label : place.label.slice(0, 100).trim()
}

type Options = {
  apiKey: string
  signal?: AbortSignal
  fetcher?: typeof fetch
  country?: string
  near?: { lat: number; lng: number }
}

/** Geoapify address autocomplete. Invalid results are dropped rather than trusted. */
export async function searchPlaces(text: string, options: Options): Promise<Place[]> {
  const { apiKey, signal, fetcher = fetch, country = SEARCH_COUNTRY, near = PILOT_CENTER } = options
  const url = new URL('https://api.geoapify.com/v1/geocode/autocomplete')
  url.search = new URLSearchParams({
    text,
    format: 'json',
    limit: '6',
    lang: 'en',
    filter: `countrycode:${country}`,
    bias: `proximity:${near.lng},${near.lat}`,
    apiKey,
  }).toString()

  let response: Response
  try {
    response = await fetcher(url, { signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new GeoSearchError('network')
  }
  if (response.status === 401 || response.status === 403) throw new GeoSearchError('key')
  if (response.status === 429) throw new GeoSearchError('quota')
  if (!response.ok) throw new GeoSearchError('response')

  const body: unknown = await response.json().catch(() => null)
  const results = (body as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) throw new GeoSearchError('response')
  return results.map(toPlace).filter((place): place is Place => place !== null)
}

export const searchErrorMessage: Record<GeoSearchError['kind'], string> = {
  key: 'The place search key was refused. Check VITE_GEOAPIFY_API_KEY and its allowed origins.',
  quota: 'The daily place search limit has been reached. Try again tomorrow.',
  network: 'Could not reach the place search. Check your connection.',
  response: 'Place search returned an unexpected answer. Try again later.',
}
