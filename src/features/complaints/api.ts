import { requireSupabase } from '@/lib/supabase'
import type { ComplaintAnswer } from '@/lib/database.types'

export type ComplaintFailure = 'duplicate' | 'rate_limit' | 'not_open' | 'not_found' | 'unchanged' | 'invalid' | 'forbidden' | 'unknown'

export class ComplaintError extends Error {
  readonly kind: ComplaintFailure
  constructor(kind: ComplaintFailure) {
    super(kind)
    this.kind = kind
  }
}

function fail(error: unknown): never {
  const text = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''
  for (const kind of ['duplicate', 'rate_limit', 'not_open', 'not_found', 'unchanged', 'forbidden'] as const) {
    if (text.includes(kind)) throw new ComplaintError(kind)
  }
  if (text.includes('invalid_input')) throw new ComplaintError('invalid')
  throw new ComplaintError('unknown')
}

/** Complaint numbers: letters, digits and / # . _ - (no spaces), up to 40 characters. Same rule as the database. */
export const REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/#._-]{0,39}$/

export async function fetchIssuePlace(issue: string) {
  const { data, error } = await requireSupabase().rpc('issue_place', { p_issue: issue })
  if (error) throw error
  return data[0] ?? null
}

export async function fetchFilingChannels(issue: string) {
  const { data, error } = await requireSupabase().rpc('filing_channels', { p_issue: issue })
  if (error) throw error
  return data
}

export async function fetchComplaints(issue: string) {
  const { data, error } = await requireSupabase().rpc('issue_complaints', { p_issue: issue })
  if (error) throw error
  return data
}

export type NewComplaint = { channel: string | null; authority: string | null; reference: string | null; filedOn: string }

export async function recordComplaint(issue: string, c: NewComplaint) {
  const { data, error } = await requireSupabase().rpc('record_complaint', {
    p_issue: issue,
    p_channel: c.channel,
    p_authority: c.authority,
    p_reference: c.reference,
    p_filed_on: c.filedOn,
  })
  if (error) fail(error)
  return data
}

export async function updateComplaint(id: string, status: ComplaintAnswer, reference: string | null = null) {
  const { error } = await requireSupabase().rpc('update_complaint', { p_complaint: id, p_status: status, p_reference: reference })
  if (error) fail(error)
}

export async function removeComplaint(id: string) {
  const { error } = await requireSupabase().rpc('remove_complaint', { p_complaint: id })
  if (error) fail(error)
}

/** Today's date in India (complaints are dated as people in India see the calendar). */
export function todayInIndia(now = new Date()) {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)
}
