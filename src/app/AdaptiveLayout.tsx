import { useAuth } from '@/features/auth/context'
import { AppShell } from './AppShell'
import { PublicLayout } from './PublicLayout'

/** For pages visitors and residents can both open: signed-in users keep their menu. */
export function AdaptiveLayout() {
  const { session } = useAuth()
  return session ? <AppShell /> : <PublicLayout />
}
