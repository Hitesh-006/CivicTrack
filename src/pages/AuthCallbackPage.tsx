import { Link, Navigate } from 'react-router'
import { PageShell } from '@/components/PageShell'
import { useAuth } from '@/features/auth/context'

/** Where the confirmation email lands. The Supabase client reads the code itself. */
export function AuthCallbackPage() {
  const { loading, session } = useAuth()

  if (session) return <Navigate to="/dashboard" replace />

  return (
    <PageShell title="Email confirmation">
      {loading ? (
        <p role="status">Confirming…</p>
      ) : (
        <>
          <p>
            We could not log you in from this link. If you opened it in a different browser, your
            email may already be confirmed. An expired link will not work.
          </p>
          <Link className="underline" to="/login">Log in or request a new link</Link>
        </>
      )}
    </PageShell>
  )
}
