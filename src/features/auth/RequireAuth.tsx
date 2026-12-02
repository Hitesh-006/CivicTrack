import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './context'

/**
 * Navigation convenience only. Data is protected by Row Level Security in the database.
 */
export function RequireAuth() {
  const { loading, session } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <p className="p-8 text-center" role="status">
        Loading…
      </p>
    )
  }
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}
