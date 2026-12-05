import { useQuery } from '@tanstack/react-query'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { MapPinned, PlusCircle } from 'lucide-react'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { fetchIssuesNearby } from '@/features/issues/api'
import { CategoryDisc, StatusChip } from '@/features/issues/IssueBadges'
import { formatDistance } from '@/features/issues/categories'
import { getProfile } from '@/features/profile/api'
import { fetchMyIssues } from '@/features/reports/api'
import { HOME_RADIUS_M } from '@/lib/config'

export function DashboardPage() {
  const { t } = useTranslation()
  const userId = useAuth().session?.user.id ?? ''
  const profile = useQuery({
    queryKey: ['profile', userId],
    queryFn: () => getProfile(userId),
    enabled: userId !== '',
  })

  const lat = profile.data?.home_lat ?? null
  const lng = profile.data?.home_lng ?? null
  const nearby = useQuery({
    queryKey: ['issues', 'nearby', lat, lng],
    queryFn: () => fetchIssuesNearby(lat!, lng!, HOME_RADIUS_M),
    enabled: lat !== null && lng !== null,
  })
  const mine = useQuery({ queryKey: ['my-issues'], queryFn: fetchMyIssues })
  const km = HOME_RADIUS_M / 1000

  return (
    <main id="main" className="m-rise mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        {profile.data ? t('dashboard.welcome', { name: profile.data.display_name }) : t('dashboard.welcomeBare')}
      </h1>
      {profile.isPending && <p role="status" className="mt-2 text-muted-foreground">{t('dashboard.loadingProfile')}</p>}
      {profile.isError && (
        <div className="mt-4 space-y-3">
          <Notice tone="error">{t('dashboard.profileError')}</Notice>
          <Button variant="outline" onClick={() => profile.refetch()}>
            {t('common.tryAgain')}
          </Button>
        </div>
      )}
      {profile.data && (
        <p className="mt-2 text-muted-foreground">
          {profile.data.home_locality_text ? (
            t('dashboard.homeLocality', { place: profile.data.home_locality_text })
          ) : (
            <>
              {t('dashboard.noHome')} <Link className="underline" to="/profile">{t('dashboard.addInProfile')}</Link>
            </>
          )}
        </p>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link to="/report" className="lift flex items-center gap-4 rounded-2xl bg-primary p-5 text-primary-foreground shadow-sm">
          <PlusCircle aria-hidden size={32} />
          <span className="text-lg font-semibold">{t('dashboard.reportIssue')}</span>
        </Link>
        <Link to="/explore" className="lift flex items-center gap-4 rounded-2xl border bg-card p-5 shadow-sm">
          <MapPinned aria-hidden size={32} className="text-primary" />
          <span className="text-lg font-semibold">{t('dashboard.exploreMap')}</span>
        </Link>
      </div>

      {mine.data && mine.data.length > 0 && (
        <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
          {[
            ['dashboard.stat.total', mine.data.length],
            ['dashboard.stat.pending', mine.data.filter((r) => r.status === 'PENDING_REVIEW').length],
            ['dashboard.stat.live', mine.data.filter((r) => r.status !== 'PENDING_REVIEW' && r.status !== 'REJECTED').length],
          ].map(([key, value]) => (
            <div key={key} className="rounded-2xl border bg-card px-2 py-3">
              <dd className="text-2xl font-bold">{value}</dd>
              <dt className="text-xs text-muted-foreground sm:text-sm">{t(key as string)}</dt>
            </div>
          ))}
        </dl>
      )}

      <section className="mt-10" aria-labelledby="nearby-heading">
        <h2 id="nearby-heading" className="text-xl font-semibold">
          {t('dashboard.nearbyTitle')}
        </h2>
        {lat === null ? (
          <p className="mt-2 text-muted-foreground">
            <Trans
              i18nKey="dashboard.nearbyPrompt"
              values={{ km }}
              components={{ maplink: <Link className="underline" to="/explore" /> }}
            />
          </p>
        ) : nearby.isPending ? (
          <p role="status" className="mt-2 text-muted-foreground">{t('dashboard.nearbyLoading')}</p>
        ) : nearby.isError ? (
          <div className="mt-2"><Notice tone="error">{t('dashboard.nearbyError')}</Notice></div>
        ) : nearby.data.length === 0 ? (
          <p className="mt-2 text-muted-foreground">{t('dashboard.nearbyEmpty', { km })}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {nearby.data.map((issue) => (
              <li key={issue.id} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5">
                <CategoryDisc category={issue.category} severity={issue.severity} size={36} />
                <div className="min-w-0 flex-1">
                  <Link className="block truncate font-medium hover:underline" to={`/issues/${issue.id}`}>
                    {issue.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {t('dashboard.nearbyItem', {
                      category: t(`category.${issue.category}`),
                      status: t(`status.${issue.status}`),
                      distance: formatDistance(issue.distance_m, { m: t('common.mUnit'), km: t('common.kmUnit') }),
                    })}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10" aria-labelledby="mine-heading">
        <h2 id="mine-heading" className="text-xl font-semibold">
          {t('dashboard.mineTitle')}
        </h2>
        {mine.isPending ? (
          <p role="status" className="mt-2 text-muted-foreground">{t('dashboard.mineLoading')}</p>
        ) : mine.isError ? (
          <div className="mt-2"><Notice tone="error">{t('dashboard.mineError')}</Notice></div>
        ) : mine.data.length === 0 ? (
          <p className="mt-2 text-muted-foreground">{t('dashboard.mineEmpty')}</p>
        ) : (
          <>
            <ul className="mt-3 space-y-2">
              {mine.data.slice(0, 3).map((report) => (
                <li key={report.id} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5">
                  <CategoryDisc category={report.category} severity={report.severity} size={36} />
                  <span className="min-w-0 flex-1 truncate font-medium">{report.title}</span>
                  <StatusChip status={report.status} className="shrink-0" />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm">
              <Link className="underline" to="/my-reports">{t('dashboard.seeAll', { count: mine.data.length })}</Link>
            </p>
          </>
        )}
      </section>
    </main>
  )
}
