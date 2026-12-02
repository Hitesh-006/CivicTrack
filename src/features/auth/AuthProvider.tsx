import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { AuthContext, type AuthState } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<AuthState>({ loading: supabase !== null, session: null })

  useEffect(() => {
    if (!supabase) return
    // Emits INITIAL_SESSION once the stored session or email link has been processed.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Drop cached private data when the user leaves.
      if (event === 'SIGNED_OUT') queryClient.clear()
      setState({ loading: false, session })
    })
    return () => data.subscription.unsubscribe()
  }, [queryClient])

  return <AuthContext value={state}>{children}</AuthContext>
}
