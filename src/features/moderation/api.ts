import { requireSupabase } from '@/lib/supabase'
import type { IssueCategory } from '@/lib/database.types'

export type ModerationFailure =
  | 'not_pending'
  | 'own_report'
  | 'forbidden'
  | 'reason_required'
  | 'invalid_duplicate'
  | 'invalid'
  | 'unknown'

export class ModerationError extends Error {
  readonly kind: ModerationFailure
  constructor(kind: ModerationFailure) {
    super(kind)
    this.kind = kind
  }
}

const kinds: ModerationFailure[] = ['not_pending', 'own_report', 'forbidden', 'reason_required', 'invalid_duplicate']

export function classifyModeration(error: unknown): ModerationFailure {
  const text = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''
  for (const kind of kinds) if (text.includes(kind)) return kind
  if (text.includes('invalid_input')) return 'invalid'
  return 'unknown'
}

export async function fetchQueue() {
  const { data, error } = await requireSupabase().rpc('moderation_queue', { p_limit: 50 })
  if (error) throw error
  return data
}

export async function fetchHistory() {
  const { data, error } = await requireSupabase().rpc('moderation_history', { p_limit: 30 })
  if (error) throw error
  return data
}

export async function fetchDuplicates(issueId: string) {
  const { data, error } = await requireSupabase().rpc('duplicate_candidates', { p_issue: issueId })
  if (error) throw error
  return data
}

export type DecisionInput =
  | { issueId: string; decision: 'approve'; category: IssueCategory; severity: number | null; note: string }
  | { issueId: string; decision: 'reject'; note: string; duplicateOf: string | null }

export async function moderate(input: DecisionInput) {
  const note = input.note.trim()
  const { data, error } = await requireSupabase().rpc(
    'moderate_issue',
    input.decision === 'approve'
      ? {
          p_issue: input.issueId,
          p_decision: 'approve',
          p_note: note === '' ? null : note,
          p_category: input.category,
          p_severity: input.severity,
        }
      : { p_issue: input.issueId, p_decision: 'reject', p_note: note, p_duplicate_of: input.duplicateOf },
  )
  if (error) throw new ModerationError(classifyModeration(error))
  return data
}
