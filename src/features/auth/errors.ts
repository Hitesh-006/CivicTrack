const messages: Record<string, string> = {
  invalid_credentials: 'Email or password is incorrect.',
  email_not_confirmed: 'Confirm your email address before logging in.',
  weak_password: 'Choose a stronger password.',
  same_password: 'Choose a password different from your current one.',
  over_email_send_rate_limit: 'Too many emails requested. Wait a while and try again.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  email_address_not_authorized:
    'This project cannot send email to that address yet. Use a Supabase team member address.',
  signup_disabled: 'Registration is currently closed.',
}

export function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

/** Never shows raw server text to the user. */
export function authErrorMessage(error: unknown): string {
  const code = errorCode(error)
  return (code && messages[code]) || 'Something went wrong. Check your connection and try again.'
}
