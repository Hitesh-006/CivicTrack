import { requireSupabase } from '@/lib/supabase'
import type { FlagReason } from '@/lib/database.types'

export type CommunityFailure = 'own_report' | 'own_comment' | 'rate_limit' | 'not_found' | 'invalid' | 'forbidden' | 'unknown'

export class CommunityError extends Error {
  readonly kind: CommunityFailure
  constructor(kind: CommunityFailure) {
    super(kind)
    this.kind = kind
  }
}

function fail(error: unknown): never {
  const text = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''
  for (const kind of ['own_report', 'own_comment', 'rate_limit', 'not_found', 'forbidden'] as const) {
    if (text.includes(kind)) throw new CommunityError(kind)
  }
  if (text.includes('invalid_input')) throw new CommunityError('invalid')
  throw new CommunityError('unknown')
}

export async function fetchIssue(id: string) {
  const { data, error } = await requireSupabase().rpc('issue_detail', { p_issue: id })
  if (error) throw error
  return data[0] ?? null
}

export async function fetchComments(id: string) {
  const { data, error } = await requireSupabase().rpc('comments_for_issue', { p_issue: id })
  if (error) throw error
  return data
}

export async function toggleSupport(id: string) {
  const { data, error } = await requireSupabase().rpc('toggle_support', { p_issue: id })
  if (error) fail(error)
  return data[0]!
}

export async function addComment(id: string, body: string) {
  const { data, error } = await requireSupabase().rpc('add_comment', { p_issue: id, p_body: body.trim() })
  if (error) fail(error)
  return data
}

export async function deleteComment(id: string) {
  const { error } = await requireSupabase().rpc('delete_comment', { p_comment: id })
  if (error) fail(error)
}

export async function flagComment(id: string, reason: FlagReason) {
  const { error } = await requireSupabase().rpc('flag_comment', { p_comment: id, p_reason: reason })
  if (error) fail(error)
}

export async function fetchFlagged() {
  const { data, error } = await requireSupabase().rpc('flagged_comments')
  if (error) throw error
  return data
}

export async function moderateComment(id: string, decision: 'hide' | 'keep') {
  const { error } = await requireSupabase().rpc('moderate_comment', { p_comment: id, p_decision: decision })
  if (error) fail(error)
}

export async function fetchNotifications() {
  const { data, error } = await requireSupabase().rpc('my_notifications')
  if (error) throw error
  return data
}

export async function fetchUnreadCount() {
  const { data, error } = await requireSupabase().rpc('unread_notification_count')
  if (error) throw error
  return data
}

export async function markAllRead() {
  const { error } = await requireSupabase().rpc('mark_notifications_read')
  if (error) throw error
}

export async function fetchContributions() {
  const { data, error } = await requireSupabase().rpc('my_contributions')
  if (error) throw error
  return data[0] ?? { approved_reports: 0, supports_received: 0, comments_written: 0, supports_given: 0, fixes_confirmed: 0, verifications: 0 }
}

/** Badges are earned only from verified work: approved reports, support from neighbours, confirmed fixes. */
export const badges = [
  { id: 'firstReport', metric: 'approved_reports', target: 1 },
  { id: 'watcher', metric: 'approved_reports', target: 5 },
  { id: 'champion', metric: 'approved_reports', target: 20 },
  { id: 'backed', metric: 'supports_received', target: 10 },
  { id: 'voice', metric: 'comments_written', target: 10 },
  { id: 'fixSpotter', metric: 'fixes_confirmed', target: 1 },
  { id: 'verifier', metric: 'verifications', target: 5 },
] as const
