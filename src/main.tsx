import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { router } from '@/app/router'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { initI18n } from '@/i18n'
import './index.css'

const queryClient = new QueryClient()
const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

// Wait for the chosen language so the page never flashes in the wrong one.
void initI18n().then(() =>
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  ),
)
