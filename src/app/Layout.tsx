import { useMutation } from '@tanstack/react-query'
import { Link, Outlet } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { signOut } from '@/features/auth/api'
import { useAuth } from '@/features/auth/context'

export function Layout() {
  const { loading, session } = useAuth()
  const logout = useMutation({ mutationFn: signOut })

  return (
    <>
      <header className="border-b">
        <nav
          aria-label="Main"
          className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3"
        >
          <Link to="/" className="font-semibold text-green-900">
            CivicTrack
          </Link>
          <div className="flex items-center gap-4 text-sm">
            {loading ? null : session ? (
              <>
                <Link to="/profile">Profile</Link>
                <Button variant="outline" onClick={() => logout.mutate()} disabled={logout.isPending}>
                  Log out
                </Button>
              </>
            ) : (
              <>
                <Link to="/login">Log in</Link>
                <Link to="/register">Register</Link>
              </>
            )}
          </div>
        </nav>
      </header>
      {logout.isError && (
        <div className="mx-auto max-w-md px-4 pt-4">
          <Notice tone="error">Could not log out. Try again.</Notice>
        </div>
      )}
      <Outlet />
    </>
  )
}
