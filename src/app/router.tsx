import { createBrowserRouter } from 'react-router'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { PlannedPage } from '@/pages/PlannedPage'
import { AdaptiveLayout } from './AdaptiveLayout'
import { AppShell } from './AppShell'
import { PublicLayout } from './PublicLayout'

const planned = (title: string, phase: number, summary: string) => (
  <PlannedPage title={title} phase={phase} summary={summary} />
)

/** Pages load on demand so the first visit downloads less. */
export const router = createBrowserRouter([
  {
    hydrateFallbackElement: (
      <p role="status" className="p-8 text-center">
        Loading…
      </p>
    ),
    children: [
      {
        element: <PublicLayout />,
        children: [
          { index: true, lazy: async () => ({ Component: (await import('@/pages/LandingPage')).LandingPage }) },
          { path: 'register', lazy: async () => ({ Component: (await import('@/pages/RegisterPage')).RegisterPage }) },
          { path: 'login', lazy: async () => ({ Component: (await import('@/pages/LoginPage')).LoginPage }) },
          { path: 'forgot-password', lazy: async () => ({ Component: (await import('@/pages/ForgotPasswordPage')).ForgotPasswordPage }) },
          { path: 'reset-password', lazy: async () => ({ Component: (await import('@/pages/ResetPasswordPage')).ResetPasswordPage }) },
          { path: 'auth/callback', lazy: async () => ({ Component: (await import('@/pages/AuthCallbackPage')).AuthCallbackPage }) },
          { path: '*', lazy: async () => ({ Component: (await import('@/pages/NotFoundPage')).NotFoundPage }) },
        ],
      },
      {
        element: <AdaptiveLayout />,
        children: [
          { path: 'explore', element: planned('Explore the map', 4, 'Search a locality and see verified issues on a map.') },
          { path: 'status', element: planned('System status', 11, 'Live checks for the website, sign-in, database and map services.') },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { path: 'dashboard', lazy: async () => ({ Component: (await import('@/pages/DashboardPage')).DashboardPage }) },
              { path: 'profile', lazy: async () => ({ Component: (await import('@/pages/ProfilePage')).ProfilePage }) },
              { path: 'report', element: planned('Report an issue', 5, 'Submit a photo, category and map pin for a civic problem.') },
              { path: 'neighbourhood', element: planned('My neighbourhood', 9, 'Issues, history and the Civic Health Index for your locality.') },
              { path: 'my-reports', element: planned('My reports', 5, 'Track the reports you have submitted.') },
              { path: 'surveys', element: planned('Surveys', 9, 'Short periodic surveys about your neighbourhood.') },
              { path: 'feedback', element: planned('Feedback', 11, 'Report bugs, suggest features and flag wrong map information.') },
            ],
          },
        ],
      },
    ],
  },
])
