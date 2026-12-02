const known = new Set([
  'invalid_credentials',
  'email_not_confirmed',
  'weak_password',
  'same_password',
  'over_email_send_rate_limit',
  'over_request_rate_limit',
  'email_address_not_authorized',
  'signup_disabled',
])

export function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  return typeof error.code === 'string' ? error.code : undefined
}

/** A translation key. Never shows raw server text to the user. */
export function authErrorKey(error: unknown): string {
  const code = errorCode(error)
  return code && known.has(code) ? `authErrors.${code}` : 'authErrors.generic'
}
