import type { TFunction } from 'i18next'
import { districtLabel, wardLabel } from '@/features/wards/api'
import type { LanguageCode } from '@/i18n/languages'
import { requireSupabase } from '@/lib/supabase'
import type { AreaIndexEntry, AreaKind } from '@/lib/database.types'

export async function fetchAreaCard(kind: AreaKind, code: string) {
  const { data, error } = await requireSupabase().rpc('area_card', { p_kind: kind, p_code: code })
  if (error) throw error
  return data[0] ?? null
}

export async function fetchAreaHealth(kind: AreaKind, id: string) {
  const { data, error } =
    kind === 'ward'
      ? await requireSupabase().rpc('ward_health', { p_ward: id })
      : await requireSupabase().rpc('district_health', { p_district: id })
  if (error) throw error
  return data[0]!
}

export async function fetchAreaTrend(kind: AreaKind, id: string) {
  const { data, error } =
    kind === 'ward'
      ? await requireSupabase().rpc('ward_trend', { p_ward: id })
      : await requireSupabase().rpc('district_trend', { p_district: id })
  if (error) throw error
  return data
}

export async function fetchAreaIndex() {
  const { data, error } = await requireSupabase().rpc('area_index')
  if (error) throw error
  return data
}

export async function fetchCoverage() {
  const { data, error } = await requireSupabase().rpc('coverage')
  if (error) throw error
  return data
}

type Area = Pick<AreaIndexEntry, 'kind' | 'name' | 'name_local' | 'number' | 'local_lang' | 'parent' | 'parent_local' | 'city' | 'state'>

export const areaPath = (a: { kind: AreaKind; code: string }) => `/${a.kind === 'ward' ? 'wards' : 'districts'}/${encodeURIComponent(a.code)}`

/** "Jayanagar (ward 167)" or "Mandya district", in the app's language when the source has it. */
export function areaLabel(a: Area, t: TFunction, lang: LanguageCode) {
  return a.kind === 'ward'
    ? wardLabel({ name: a.name, name_local: a.name_local, number: a.number, local_lang: a.local_lang }, t, lang)
    : districtLabel(a, t, lang)
}

/** What the area belongs to: "Bengaluru Central, Bengaluru" for a ward, "Karnataka" for a district. */
export function areaParent(a: Area, lang: LanguageCode) {
  if (a.kind === 'district') return a.state
  const corporation = a.local_lang === lang && a.parent_local ? a.parent_local : a.parent
  return [corporation, a.city].filter(Boolean).join(', ')
}

/** Matches typed text against English and local names and the ward number. */
export function matchesArea(a: AreaIndexEntry, query: string) {
  const q = query.trim().toLocaleLowerCase()
  if (!q) return true
  if (/^\d+$/.test(q)) return a.number === Number(q)
  return [a.name, a.name_local ?? '', a.parent ?? '', a.parent_local ?? ''].some((s) => s.toLocaleLowerCase().includes(q))
}
