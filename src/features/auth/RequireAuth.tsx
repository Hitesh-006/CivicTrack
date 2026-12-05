import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './context'

/**
 * Navigation convenience only. Data is protected by Row Level Security in the database.
 */
export function RequireAuth() {
  const { t } = useTranslation()
  const { loading, session } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <p className="p-8 text-center" role="status">
        {t('common.loading')}
      </p>
    )
  }
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <Outlet />
}
