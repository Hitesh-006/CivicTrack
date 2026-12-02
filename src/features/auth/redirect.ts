/** Accepts only paths inside this app, so a login can't send users to another site. */
export function safeRedirect(from: unknown, fallback = '/profile'): string {
  if (typeof from !== 'string' || !from.startsWith('/')) return fallback
  return from.startsWith('//') || from.includes('\\') ? fallback : from
}
