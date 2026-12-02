import { requireSupabase } from '@/lib/supabase'
import { setRecovery } from './recovery'

const appUrl = (path: string) => new URL(path, window.location.origin).toString()

export async function signUp(input: {
  email: string
  password: string
  displayName: string
  localityText: string
}) {
  const { data, error } = await requireSupabase().auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: appUrl('/auth/callback'),
      data: { display_name: input.displayName, home_locality_text: input.localityText },
    },
  })
  if (error) throw error
  return { signedIn: data.session !== null }
}

export async function signIn(input: { email: string; password: string }) {
  const { error } = await requireSupabase().auth.signInWithPassword(input)
  if (error) throw error
}

/** Signs out this browser only. */
export async function signOut() {
  const { auth } = requireSupabase()
  const { error } = await auth.signOut({ scope: 'local' })
  // The stored session can be removed even when the server call fails.
  if (error && (await auth.getSession()).data.session) throw error
}

export async function resendVerification(email: string) {
  const { error } = await requireSupabase().auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: appUrl('/auth/callback') },
  })
  if (error) throw error
}

export async function requestPasswordReset(email: string) {
  const { error } = await requireSupabase().auth.resetPasswordForEmail(email, {
    redirectTo: appUrl('/reset-password'),
  })
  if (error) throw error
}

export async function updatePassword(password: string) {
  const { error } = await requireSupabase().auth.updateUser({ password })
  if (error) throw error
  setRecovery(null)
}

export async function signOutOtherDevices() {
  const { error } = await requireSupabase().auth.signOut({ scope: 'others' })
  if (error) throw error
}
