export type ServiceState = 'operational' | 'down' | 'unknown'

/** Calls Supabase Auth's health endpoint. Network failures are UNKNOWN, not DOWN. */
export async function checkSupabaseAuth(
  url: string,
  key: string,
  fetcher: typeof fetch = fetch,
): Promise<ServiceState> {
  try {
    const response = await fetcher(new URL('/auth/v1/health', url), {
      headers: { apikey: key },
      signal: AbortSignal.timeout(8000),
    })
    if (response.ok) return 'operational'
    return response.status >= 500 ? 'down' : 'unknown'
  } catch {
    return 'unknown'
  }
}
