import type { IssueCategory, IssueStatus } from '@/lib/database.types'

export const categoryLabels: Record<IssueCategory, string> = {
  pothole: 'Pothole',
  damaged_road: 'Damaged road',
  garbage: 'Overflowing garbage',
  illegal_dumping: 'Illegal dumping',
  blocked_drain: 'Blocked drain',
  waterlogging: 'Waterlogging',
  streetlight: 'Damaged streetlight',
  footpath: 'Broken footpath',
  water_supply: 'Water supply issue',
  infrastructure_damage: 'Public infrastructure damage',
  other: 'Other',
}
export const categories = Object.keys(categoryLabels) as IssueCategory[]

export const statusLabels: Record<IssueStatus, string> = {
  PENDING_REVIEW: 'Pending review',
  APPROVED: 'Open',
  REJECTED: 'Rejected',
  IN_PROGRESS: 'Repair in progress',
  RESOLUTION_PENDING_VERIFICATION: 'Repair awaiting resident check',
  RESOLVED: 'Resolved',
  RECURRING: 'Recurring problem',
}

export const severityLabel = (severity: number | null) =>
  severity === null ? 'Not yet rated' : `${severity} of 5`

/** Colour supports the text label, never replaces it. */
export function severityColor(severity: number | null): string {
  if (severity === null) return '#6b7280'
  if (severity >= 4) return '#b91c1c'
  if (severity === 3) return '#c2410c'
  return '#a16207'
}

export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`
}
