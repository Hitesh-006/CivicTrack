import { Link, Outlet } from 'react-router'
import { Logo } from '@/components/Logo'
import { LogoutError } from '@/components/LogoutError'
import { Notice } from '@/components/Notice'
import { SkipLink } from '@/components/SkipLink'
import { Button, buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { useLogout } from '@/features/auth/useLogout'
import { env } from '@/lib/supabase'

export function PublicLayout() {
  const { loading, session } = useAuth()
  const logout = useLogout()

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="border-b bg-card">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2 text-sm">
            <Link className="hidden px-2 py-1 hover:underline sm:inline" to="/explore">
              Explore
            </Link>
            <Link className="hidden px-2 py-1 hover:underline sm:inline" to="/status">
              System status
            </Link>
            {loading ? null : session ? (
              <>
                <Link className={buttonVariants({ size: 'sm' })} to="/dashboard">
                  Dashboard
                </Link>
                <Button size="sm" variant="outline" onClick={() => logout.mutate()} disabled={logout.isPending}>
                  Log out
                </Button>
              </>
            ) : (
              <>
                <Link className={buttonVariants({ size: 'sm', variant: 'outline' })} to="/login">
                  Log in
                </Link>
                <Link className={buttonVariants({ size: 'sm' })} to="/register">
                  Register
                </Link>
              </>
            )}
          </div>
        </nav>
      </header>
      {!env.ok && (
        <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
          <Notice tone="error">
            Supabase is not configured, so accounts will not work. Set the values listed in .env.example.
          </Notice>
        </div>
      )}
      {logout.isError && <LogoutError />}
      <div className="flex-1">
        <Outlet />
      </div>
      <footer className="border-t bg-card">
        <div className="mx-auto max-w-6xl space-y-2 px-4 py-8 text-sm text-muted-foreground sm:px-6">
          <p>CivicTrack is in development. Pilot area: Bengaluru.</p>
          <p>
            A report approved by CivicTrack moderators has not been acknowledged by any municipality.
          </p>
        </div>
      </footer>
    </div>
  )
}
