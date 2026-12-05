import type { TFunction } from 'i18next'
import { requireSupabase } from '@/lib/supabase'
import type { IssueFilters } from '@/features/issues/api'

/** From this zoom, loaded wards are drawn instead of squares. Below it, wards are too small to see. */
export const WARD_ZOOM = 10

export async function fetchWardOutlines() {
  const { data, error } = await requireSupabase().rpc('ward_outlines')
  if (error) throw error
  return data
}

export async function fetchWardStats(filters: IssueFilters) {
  const { data, error } = await requireSupabase().rpc('ward_stats', {
    categories: filters.categories.length > 0 ? filters.categories : null,
    min_severity: filters.minSeverity,
  })
  if (error) throw error
  return data
}

export async function fetchWardForPoint(lat: number, lng: number) {
  const { data, error } = await requireSupabase().rpc('ward_for_point', { p_lat: lat, p_lng: lng })
  if (error) throw error
  return data[0] ?? null
}

export async function fetchWardHealth(id: string) {
  const { data, error } = await requireSupabase().rpc('ward_health', { p_ward: id })
  if (error) throw error
  return data[0]!
}

export async function fetchWardTrend(id: string) {
  const { data, error } = await requireSupabase().rpc('ward_trend', { p_ward: id })
  if (error) throw error
  return data
}

type Named = { name: string; number: number | null; corporation?: string | null; city?: string; name_local?: string | null; corporation_local?: string | null; local_lang?: string | null }

/** The ward's name in the app's language when the source has it (Kannada for Bengaluru), else the English name. */
export function wardName(w: Named, lang: string) {
  return w.local_lang === lang && w.name_local ? w.name_local : w.name
}

export function wardCorporation(w: Named, lang: string) {
  return (w.local_lang === lang && w.corporation_local ? w.corporation_local : w.corporation) ?? w.city ?? ''
}

/** "Jayanagar (ward 167)" style label; the number is left out when the source has none. */
export function wardLabel(w: Named, t: TFunction, lang: string) {
  const name = wardName(w, lang)
  return w.number === null ? name : t('wards.label', { name, n: w.number })
}

export async function fetchDistrictOutlines() {
  const { data, error } = await requireSupabase().rpc('district_outlines')
  if (error) throw error
  return data
}

/** With outsideWards, reports inside loaded wards are left out (they are counted in their wards). */
export async function fetchDistrictStats(filters: IssueFilters, outsideWards: boolean) {
  const { data, error } = await requireSupabase().rpc('district_stats', {
    categories: filters.categories.length > 0 ? filters.categories : null,
    min_severity: filters.minSeverity,
    outside_wards: outsideWards,
  })
  if (error) throw error
  return data
}

/** "Mandya district", in the app's language when the source has a local name. */
export function districtLabel(d: { name: string; name_local: string | null; local_lang: string | null }, t: TFunction, lang: string) {
  return t('districts.label', { name: d.local_lang === lang && d.name_local ? d.name_local : d.name })
}
