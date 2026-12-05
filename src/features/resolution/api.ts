import { requireSupabase } from '@/lib/supabase'
import type { ClaimDecision } from '@/lib/database.types'
import type { PreparedPhoto } from '@/features/reports/images'

const BUCKET = 'issue-images'

export type ResolutionFailure =
  | 'already_claimed'
  | 'not_open'
  | 'own_claim'
  | 'not_pending'
  | 'cooldown'
  | 'rate_limit'
  | 'reason_required'
  | 'forbidden'
  | 'not_found'
  | 'photo'
  | 'invalid'
  | 'unknown'

export class ResolutionError extends Error {
  readonly kind: ResolutionFailure
  constructor(kind: ResolutionFailure) {
    super(kind)
    this.kind = kind
  }
}

const known = [
  'already_claimed', 'not_open', 'own_claim', 'not_pending', 'cooldown', 'rate_limit',
  'reason_required', 'forbidden', 'not_found',
] as const

export function classifyResolution(error: unknown): ResolutionFailure {
  if (error instanceof ResolutionError) return error.kind
  const text = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''
  for (const kind of known) if (text.includes(kind)) return kind
  if (text.includes('invalid_image')) return 'photo'
  if (text.includes('invalid_input')) return 'invalid'
  return 'unknown'
}

function fail(error: unknown): never {
  throw new ResolutionError(classifyResolution(error))
}

const blank = (value: string) => (value.trim() === '' ? null : value.trim())

export async function fetchTimeline(id: string) {
  const { data, error } = await requireSupabase().rpc('issue_timeline', { p_issue: id })
  if (error) throw error
  return data
}

export async function fetchResolution(id: string) {
  const { data, error } = await requireSupabase().rpc('resolution_state', { p_issue: id })
  if (error) throw error
  return data[0] ?? null
}

/** Uploads the "after" photos, then makes the claim. If the claim fails, the photos are removed again. */
export async function claimResolution(id: string, note: string, photos: PreparedPhoto[]) {
  const supabase = requireSupabase()
  const paths: string[] = []
  try {
    for (const photo of photos) {
      const path = `${crypto.randomUUID()}/${crypto.randomUUID()}.${photo.ext}`
      const { error } = await supabase.storage.from(BUCKET).upload(path, photo.blob, { contentType: photo.blob.type, upsert: false })
      if (error) throw new ResolutionError('photo')
      paths.push(path)
    }
    const { error } = await supabase.rpc('claim_resolution', { p_issue: id, p_note: blank(note), p_image_paths: paths })
    if (error) fail(error)
  } catch (error) {
    if (paths.length > 0) await supabase.storage.from(BUCKET).remove(paths).catch(() => undefined)
    fail(error)
  }
}

export async function voteResolution(id: string, fixed: boolean) {
  const { data, error } = await requireSupabase().rpc('vote_resolution', { p_issue: id, p_fixed: fixed })
  if (error) fail(error)
  return data[0]!
}

export async function markInProgress(id: string, note: string) {
  const { error } = await requireSupabase().rpc('mark_in_progress', { p_issue: id, p_note: blank(note) })
  if (error) fail(error)
}

export async function recordEscalation(id: string, authority: string, reference: string, note: string) {
  const { error } = await requireSupabase().rpc('record_escalation', {
    p_issue: id,
    p_authority: authority.trim(),
    p_reference: blank(reference),
    p_note: blank(note),
  })
  if (error) fail(error)
}

export async function decideResolution(id: string, decision: ClaimDecision, note: string) {
  const { data, error } = await requireSupabase().rpc('decide_resolution', { p_issue: id, p_decision: decision, p_note: note.trim() })
  if (error) fail(error)
  return data
}

export async function fetchFollowup() {
  const { data, error } = await requireSupabase().rpc('followup_queue', { p_limit: 100 })
  if (error) throw error
  return data
}

/** Whole days between two moments, never negative. */
export function daysBetween(from: string, to: Date = new Date()) {
  return Math.max(0, Math.floor((to.getTime() - new Date(from).getTime()) / 86_400_000))
}

/** An issue counts as overdue after 30 days without being resolved. */
export const OVERDUE_DAYS = 30
