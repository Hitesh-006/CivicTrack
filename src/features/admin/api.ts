import { requireSupabase } from '@/lib/supabase'
import type { AppRole } from '@/lib/database.types'

export type TeamFailure = 'forbidden' | 'not_found' | 'already_has_role' | 'own_admin' | 'invalid' | 'unknown'

export class TeamError extends Error {
  readonly kind: TeamFailure
  constructor(kind: TeamFailure) {
    super(kind)
    this.kind = kind
  }
}

function fail(error: unknown): never {
  const text = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''
  for (const kind of ['forbidden', 'not_found', 'already_has_role', 'own_admin'] as const) {
    if (text.includes(kind)) throw new TeamError(kind)
  }
  throw new TeamError(text.includes('invalid_input') ? 'invalid' : 'unknown')
}

export async function fetchStaff() {
  const { data, error } = await requireSupabase().rpc('staff_list')
  if (error) fail(error)
  return data!
}

export async function grantRole(email: string, role: AppRole) {
  const { error } = await requireSupabase().rpc('grant_role', { p_email: email.trim(), p_role: role })
  if (error) fail(error)
}

export async function revokeRole(userId: string, role: AppRole) {
  const { error } = await requireSupabase().rpc('revoke_role', { p_user: userId, p_role: role })
  if (error) fail(error)
}
