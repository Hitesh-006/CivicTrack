import { LogOut, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { Logo } from '@/components/Logo'
import { LogoutError } from '@/components/LogoutError'
import { SkipLink } from '@/components/SkipLink'
import { Button } from '@/components/ui/button'
import { useLogout } from '@/features/auth/useLogout'
import { cn } from '@/lib/utils'
import { mainNav, secondaryNav, type NavItem } from './nav'

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate: () => void }) {
  return (
    <ul className="space-y-1">
      {items.map(({ to, label, icon: Icon }) => (
        <li key={to}>
          <NavLink
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium hover:bg-accent',
                isActive && 'bg-accent text-primary',
              )
            }
          >
            <Icon aria-hidden className="size-4" />
            {label}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

/** Signed-in layout. Route access is enforced by RequireAuth and, for data, by the database. */
export function AppShell() {
  const [open, setOpen] = useState(false)
  const logout = useLogout()
  const close = () => setOpen(false)

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <SkipLink />
      <aside className="border-b bg-card md:sticky md:top-0 md:h-dvh md:overflow-y-auto md:border-r md:border-b-0">
        <div className="flex items-center justify-between px-4 py-3">
          <Logo />
          <Button
            variant="outline"
            size="sm"
            className="md:hidden"
            aria-expanded={open}
            aria-controls="app-nav"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X aria-hidden className="size-4" /> : <Menu aria-hidden className="size-4" />}
            {open ? 'Close menu' : 'Menu'}
          </Button>
        </div>
        <nav id="app-nav" aria-label="Main" className={cn('px-3 pb-4', open ? 'block' : 'hidden', 'md:block')}>
          <NavList items={mainNav} onNavigate={close} />
          <hr className="my-3" />
          <NavList items={secondaryNav} onNavigate={close} />
          <Button
            variant="outline"
            className="mt-4 w-full"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
          >
            <LogOut aria-hidden className="size-4" />
            Log out
          </Button>
        </nav>
      </aside>
      <div>
        {logout.isError && <LogoutError />}
        <Outlet />
      </div>
    </div>
  )
}
