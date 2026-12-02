import { useQuery } from '@tanstack/react-query'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button, buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { fetchIssuesNearby } from '@/features/issues/api'
import { formatDistance } from '@/features/issues/categories'
import { getProfile } from '@/features/profile/api'
import { fetchMyIssues } from '@/features/reports/api'
import { HOME_RADIUS_M } from '@/lib/config'

const sections = [
  ['resolved', 8],
  ['recurring', 8],
  ['chi', 9],
  ['surveys', 9],
] as const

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
      <h1 className="text-3xl font-bold tracking-tight">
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

      <div className="mt-6 flex flex-wrap gap-3">
        <Link className={buttonVariants()} to="/report">
          {t('dashboard.reportIssue')}
        </Link>
        <Link className={buttonVariants({ variant: 'outline' })} to="/explore">
          {t('dashboard.exploreMap')}
        </Link>
      </div>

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
          <ul className="mt-3 divide-y rounded-md border bg-card">
            {nearby.data.map((issue) => (
              <li key={issue.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:justify-between">
                <span className="font-medium">{issue.title}</span>
                <span className="text-sm text-muted-foreground">
                  {t('dashboard.nearbyItem', {
                    category: t(`category.${issue.category}`),
                    status: t(`status.${issue.status}`),
                    distance: formatDistance(issue.distance_m, { m: t('common.mUnit'), km: t('common.kmUnit') }),
                  })}
                </span>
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
            <ul className="mt-3 divide-y rounded-md border bg-card">
              {mine.data.slice(0, 3).map((report) => (
                <li key={report.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:justify-between">
                  <span className="font-medium">{report.title}</span>
                  <span className="text-sm text-muted-foreground">{t(`status.${report.status}`)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm">
              <Link className="underline" to="/my-reports">{t('dashboard.seeAll', { count: mine.data.length })}</Link>
            </p>
          </>
        )}
      </section>

      <section className="mt-10" aria-labelledby="hood-heading">
        <h2 id="hood-heading" className="text-xl font-semibold">
          {t('dashboard.hoodTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('dashboard.hoodNote')}</p>
        <ul className="mt-4 divide-y rounded-md border bg-card">
          {sections.map(([id, phase]) => (
            <li key={id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between">
              <span className="font-medium">{t(`dashboard.sec.${id}.title`)}</span>
              <span className="text-sm text-muted-foreground">
                {t(`dashboard.sec.${id}.note`)} {t('dashboard.phase', { n: phase })}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
