import { useMutation } from '@tanstack/react-query'
import { signOut } from './api'

export const useLogout = () => useMutation({ mutationFn: signOut })
