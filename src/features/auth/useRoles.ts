import { useQuery } from '@tanstack/react-query'
import { getRoles } from '@/features/profile/api'
import { useAuth } from './context'

/**
 * The signed-in user's roles, used only to decide what to show. Every moderation action is
 * checked again by the database, so a tampered client gains nothing.
 */
export function useRoles() {
  const { session } = useAuth()
  const userId = session?.user.id
  const query = useQuery({
    queryKey: ['roles', userId],
    queryFn: () => getRoles(userId!),
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
  })
  const roles = query.data ?? []
  return { ...query, roles, isModerator: roles.includes('moderator') || roles.includes('admin'), isAdmin: roles.includes('admin') }
}
