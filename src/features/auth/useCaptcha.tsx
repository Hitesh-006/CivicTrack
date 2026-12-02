import { useCallback, useState } from 'react'
import { env } from '@/lib/supabase'
import { Turnstile } from './Turnstile'

/** Turnstile is optional: with no site key set, forms work as before and no token is sent. */
export function useCaptcha() {
  const siteKey = env.ok ? env.turnstileKey : null
  const [token, setToken] = useState<string | null>(null)
  const [generation, setGeneration] = useState(0)
  const reset = useCallback(() => {
    setToken(null)
    setGeneration((value) => value + 1)
  }, [])

  return {
    enabled: siteKey !== null,
    /** Undefined when the check is turned off. */
    token: siteKey === null ? undefined : (token ?? undefined),
    missing: siteKey !== null && token === null,
    reset,
    element: siteKey === null ? null : <Turnstile key={generation} siteKey={siteKey} onToken={setToken} />,
  }
}
