import { requireSupabase } from '@/lib/supabase'
import type { IssueCategory, IssueSummary } from '@/lib/database.types'

export type Bounds = { minLng: number; minLat: number; maxLng: number; maxLat: number }
export type IssueFilters = { categories: IssueCategory[]; minSeverity: number | null }

export async function fetchIssuesInBounds(bounds: Bounds, filters: IssueFilters): Promise<IssueSummary[]> {
  const { data, error } = await requireSupabase().rpc('issues_in_bounds', {
    min_lng: bounds.minLng,
    min_lat: bounds.minLat,
    max_lng: bounds.maxLng,
    max_lat: bounds.maxLat,
    categories: filters.categories.length > 0 ? filters.categories : null,
    min_severity: filters.minSeverity,
  })
  if (error) throw error
  return data
}

export async function fetchIssuesNearby(lat: number, lng: number, radiusM: number) {
  const { data, error } = await requireSupabase().rpc('issues_nearby', {
    center_lat: lat,
    center_lng: lng,
    radius_m: radiusM,
    max_rows: 20,
  })
  if (error) throw error
  return data
}

/** Below this zoom the map shows coloured areas; from it on, individual reports. */
export const PIN_ZOOM = 13

/** Grid cell size in degrees: 1° at zoom 6, halving with each zoom level, so a cell stays about 46 px wide. */
export function cellSizeFor(zoom: number) {
  return 2 ** (6 - Math.min(12, Math.max(6, Math.round(zoom))))
}

export async function fetchAreaGrid(bounds: Bounds, cellDeg: number, filters: IssueFilters, outsideWards = false, outsideDistricts = false) {
  const { data, error } = await requireSupabase().rpc('area_grid', {
    min_lng: bounds.minLng,
    min_lat: bounds.minLat,
    max_lng: bounds.maxLng,
    max_lat: bounds.maxLat,
    cell_deg: cellDeg,
    categories: filters.categories.length > 0 ? filters.categories : null,
    min_severity: filters.minSeverity,
    outside_wards: outsideWards,
    outside_districts: outsideDistricts,
  })
  if (error) throw error
  return data
}
