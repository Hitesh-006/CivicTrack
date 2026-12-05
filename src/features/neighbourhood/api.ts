import { requireSupabase } from '@/lib/supabase'
import type { AreaRadius } from '@/lib/database.types'

export const RADII: AreaRadius[] = [500, 1000, 2000, 5000]

/** Bands for the Civic Health Index. Kept here so the page and its explanation agree. */
export function band(score: number): 'good' | 'fair' | 'poor' {
  if (score >= 70) return 'good'
  if (score >= 40) return 'fair'
  return 'poor'
}

export async function fetchAreaHealth(lat: number, lng: number, radius: AreaRadius) {
  const { data, error } = await requireSupabase().rpc('area_health', { p_lat: lat, p_lng: lng, p_radius_m: radius })
  if (error) throw error
  return data[0]!
}

export async function fetchAreaTrend(lat: number, lng: number, radius: AreaRadius) {
  const { data, error } = await requireSupabase().rpc('area_trend', { p_lat: lat, p_lng: lng, p_radius_m: radius })
  if (error) throw error
  return data
}
