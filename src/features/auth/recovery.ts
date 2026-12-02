// Remembers, for this tab, that the session came from a password reset link.
// A convenience for the UI; Supabase Auth enforces who may change a password.
const KEY = 'civictrack.recovery'

export function setRecovery(userId: string | null) {
  if (userId) sessionStorage.setItem(KEY, userId)
  else sessionStorage.removeItem(KEY)
}

export const isRecovery = (userId: string) => sessionStorage.getItem(KEY) === userId
