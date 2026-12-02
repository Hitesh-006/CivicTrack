import { useEffect, useRef, useState } from 'react'

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      callback: (token: string) => void
      'expired-callback': () => void
      'error-callback': () => void
    },
  ) => string
  remove: (id: string) => void
}
declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let loading: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => {
      if (window.turnstile) return resolve(window.turnstile)
      loading = null
      script.remove()
      reject(new Error('turnstile'))
    }
    script.onerror = () => {
      loading = null
      script.remove()
      reject(new Error('turnstile'))
    }
    document.head.append(script)
  })
  return loading
}

type Props = { siteKey: string; onToken: (token: string | null) => void }

/** Cloudflare's human check. Mount a fresh one (change its key) after every attempt: tokens work once. */
export function Turnstile({ siteKey, onToken }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const report = useRef(onToken)
  useEffect(() => {
    report.current = onToken
  }, [onToken])

  useEffect(() => {
    let id: string | null = null
    let cancelled = false
    loadTurnstile().then(
      (api) => {
        if (cancelled || !box.current) return
        id = api.render(box.current, {
          sitekey: siteKey,
          callback: (token) => report.current(token),
          'expired-callback': () => report.current(null),
          'error-callback': () => {
            report.current(null)
            setFailed(true)
          },
        })
      },
      () => !cancelled && setFailed(true),
    )
    return () => {
      cancelled = true
      if (id && window.turnstile) window.turnstile.remove(id)
    }
  }, [siteKey])

  return (
    <div>
      <div ref={box} />
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          The security check could not load. Check your connection, disable blockers for this site and reload the page.
        </p>
      )}
    </div>
  )
}
