import { useTranslation } from 'react-i18next'
import { Link, Navigate } from 'react-router'
import { PageShell } from '@/components/PageShell'
import { useAuth } from '@/features/auth/context'

/** Where the confirmation email lands. The Supabase client reads the code itself. */
export function AuthCallbackPage() {
  const { t } = useTranslation()
  const { loading, session } = useAuth()

  if (session) return <Navigate to="/dashboard" replace />

  return (
    <PageShell title={t('auth.callback.title')}>
      {loading ? (
        <p role="status">{t('auth.callback.confirming')}</p>
      ) : (
        <>
          <p>{t('auth.callback.failed')}</p>
          <Link className="underline" to="/login">{t('auth.callback.retry')}</Link>
        </>
      )}
    </PageShell>
  )
}
