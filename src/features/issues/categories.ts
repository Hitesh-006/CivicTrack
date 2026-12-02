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

/** What each status means to the person who reported it. */
export const statusNote: Record<IssueStatus, string> = {
  PENDING_REVIEW: 'Waiting for moderator review. Only you can see it.',
  APPROVED: 'Approved and visible on the public map.',
  REJECTED: 'A moderator did not approve this report. It is not public.',
  IN_PROGRESS: 'Repair is in progress.',
  RESOLUTION_PENDING_VERIFICATION: 'A repair was reported and is waiting for residents to check it.',
  RESOLVED: 'Resolved.',
  RECURRING: 'This problem has come back.',
}

export const severityLabel = (severity: number | null) =>
  severity === null ? 'Not yet rated' : `${severity} of 5`

/** Amber to deep red, each step dark enough for a white symbol. Colour supports the text label, never replaces it. */
export const severityColors = ['#a16207', '#c2410c', '#dc2626', '#b91c1c', '#7f1d1d'] as const
export function severityColor(severity: number | null): string {
  if (severity === null) return '#6b7280'
  return severityColors[Math.min(5, Math.max(1, Math.round(severity))) - 1] ?? '#6b7280'
}

export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`
}
