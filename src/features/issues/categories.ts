import type { IssueCategory } from '@/lib/database.types'

/** Display order. Names are translated through the `category.*` keys. */
export const categories: IssueCategory[] = [
  'pothole', 'damaged_road', 'garbage', 'illegal_dumping', 'blocked_drain', 'waterlogging',
  'streetlight', 'footpath', 'water_supply', 'infrastructure_damage', 'other',
]

/** Amber to deep red, each step dark enough for a white symbol. Colour supports the text label, never replaces it. */
export const severityColors = ['#a16207', '#d97706', '#ea580c', '#dc2626', '#7f1d1d'] as const
export function severityColor(severity: number | null): string {
  if (severity === null) return '#6b7280'
  return severityColors[Math.min(5, Math.max(1, Math.round(severity))) - 1] ?? '#6b7280'
}

export function formatDistance(meters: number, units: { m: string; km: string }): string {
  return meters < 1000 ? `${Math.round(meters / 10) * 10} ${units.m}` : `${(meters / 1000).toFixed(1)} ${units.km}`
}
