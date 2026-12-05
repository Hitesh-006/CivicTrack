import { createBrowserRouter } from 'react-router'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { AdaptiveLayout } from './AdaptiveLayout'
import { AppShell } from './AppShell'
import { HydrateFallback } from './HydrateFallback'
import { PublicLayout } from './PublicLayout'


/** Pages load on demand so the first visit downloads less. */
export const router = createBrowserRouter([
  {
    hydrateFallbackElement: <HydrateFallback />,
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
          { path: 'explore', lazy: async () => ({ Component: (await import('@/pages/ExplorePage')).ExplorePage }) },
          { path: 'issues/:id', lazy: async () => ({ Component: (await import('@/pages/IssuePage')).IssuePage }) },
          { path: 'areas', lazy: async () => ({ Component: (await import('@/pages/AreasPage')).AreasPage }) },
          { path: 'wards/:code', lazy: async () => ({ Component: (await import('@/pages/AreaPage')).WardPage }) },
          { path: 'districts/:code', lazy: async () => ({ Component: (await import('@/pages/AreaPage')).DistrictPage }) },
          { path: 'status', lazy: async () => ({ Component: (await import('@/pages/StatusPage')).StatusPage }) },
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
              { path: 'report', lazy: async () => ({ Component: (await import('@/pages/ReportPage')).ReportPage }) },
              { path: 'neighbourhood', lazy: async () => ({ Component: (await import('@/pages/NeighbourhoodPage')).NeighbourhoodPage }) },
              { path: 'my-reports', lazy: async () => ({ Component: (await import('@/pages/MyReportsPage')).MyReportsPage }) },
              { path: 'surveys', lazy: async () => ({ Component: (await import('@/pages/SurveysPage')).SurveysPage }) },
              { path: 'feedback', lazy: async () => ({ Component: (await import('@/pages/FeedbackPage')).FeedbackPage }) },
              { path: 'notifications', lazy: async () => ({ Component: (await import('@/pages/NotificationsPage')).NotificationsPage }) },
              { path: 'moderation', lazy: async () => ({ Component: (await import('@/pages/ModerationPage')).ModerationPage }) },
              { path: 'team', lazy: async () => ({ Component: (await import('@/pages/TeamPage')).TeamPage }) },
            ],
          },
        ],
      },
    ],
  },
])
