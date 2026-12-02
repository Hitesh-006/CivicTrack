import { createClient } from '@supabase/supabase-js'
import { setRecovery } from '@/features/auth/recovery'
import type { Database } from './database.types'
import { parseEnv } from './env'

export const env = parseEnv(import.meta.env)

/** Null until valid environment variables are provided. */
export const supabase = env.ok
  ? createClient<Database>(env.url, env.key, { auth: { flowType: 'pkce' } })
  : null

// Subscribed as the client is created, so the reset-link event cannot be missed.
supabase?.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY' && session) setRecovery(session.user.id)
  if (event === 'SIGNED_OUT') setRecovery(null)
})

export function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. See README.md.')
  return supabase
}
