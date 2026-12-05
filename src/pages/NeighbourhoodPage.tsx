import { useQuery } from '@tanstack/react-query'
import { MapPin } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { fetchAreaHealth, fetchAreaTrend, RADII } from '@/features/neighbourhood/api'
import { HealthCard, OpenProblems } from '@/features/neighbourhood/HealthCard'
import { TrendChart } from '@/features/neighbourhood/TrendChart'
import { getProfile } from '@/features/profile/api'
import { fetchSurveys } from '@/features/surveys/api'
import { fetchWardForPoint, fetchWardHealth, fetchWardTrend, wardCorporation, wardLabel } from '@/features/wards/api'
import { currentLanguage } from '@/i18n'
import type { AreaRadius } from '@/lib/database.types'
import { cn } from '@/lib/utils'

export function NeighbourhoodPage() {
  const { t } = useTranslation()
  const userId = useAuth().session?.user.id ?? ''
  // null means "my ward" (when the home place is inside a loaded ward).
  const [radius, setRadius] = useState<AreaRadius | null>(null)
  const profile = useQuery({ queryKey: ['profile', userId], queryFn: () => getProfile(userId), enabled: userId !== '' })
  const lat = profile.data?.home_lat ?? null
  const lng = profile.data?.home_lng ?? null
  const ready = lat !== null && lng !== null
  const ward = useQuery({ queryKey: ['ward-for', lat, lng], queryFn: () => fetchWardForPoint(lat!, lng!), enabled: ready, staleTime: Infinity })
  const myWard = ward.data ?? null
  const decided = ready && !ward.isPending
  const useWard = radius === null && myWard !== null
  const circle: AreaRadius = radius ?? 1000
  const health = useQuery({
    queryKey: useWard ? ['ward-health', myWard!.id] : ['area-health', lat, lng, circle],
    queryFn: () => (useWard ? fetchWardHealth(myWard!.id) : fetchAreaHealth(lat!, lng!, circle)),
    enabled: decided,
  })
  const trend = useQuery({
    queryKey: useWard ? ['ward-trend', myWard!.id] : ['area-trend', lat, lng, circle],
    queryFn: () => (useWard ? fetchWardTrend(myWard!.id) : fetchAreaTrend(lat!, lng!, circle)),
    enabled: decided,
  })
  const surveys = useQuery({ queryKey: ['surveys'], queryFn: fetchSurveys, enabled: ready })
  const openSurveys = surveys.data?.filter((s) => s.is_open && s.in_my_area && !s.answered).length ?? 0
  const km = circle / 1000
  const lang = currentLanguage()
  const scope = useWard
    ? t('wards.chiScope', { ward: wardLabel(myWard!, t, lang), corporation: wardCorporation(myWard!, lang) })
    : t('neighbourhood.chiScope', { km })

  return (
    <main id="main" className="m-rise mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('planned.neighbourhood.title')}</h1>
      {profile.isPending && <p role="status" className="mt-2">{t('common.loading')}</p>}
      {profile.isError && <div className="mt-4"><Notice tone="error">{t('dashboard.profileError')}</Notice></div>}
      {profile.data && !ready && (
        <div className="mt-6 rounded-2xl border bg-card p-6">
          <p className="font-medium">{t('neighbourhood.noHome')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('neighbourhood.noHomeBody')}</p>
          <Link className="mt-3 inline-block underline" to="/profile">{t('dashboard.addInProfile')}</Link>
        </div>
      )}

      {ready && (
        <>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="inline-flex items-center gap-1.5 text-muted-foreground">
              <MapPin aria-hidden className="size-4" />
              {myWard ? t('wards.homeIn', { ward: wardLabel(myWard, t, lang), corporation: wardCorporation(myWard, lang) }) : profile.data?.home_locality_text ?? t('neighbourhood.aroundHome')}
            </p>
            <div role="group" aria-label={t('neighbourhood.radius')} className="inline-flex rounded-full border bg-card p-1">
              {myWard && (
                <button
                  type="button"
                  aria-pressed={useWard}
                  onClick={() => setRadius(null)}
                  className={cn('rounded-full px-3 py-1 text-sm', useWard ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary')}
                >
                  {t('wards.myWard')}
                </button>
              )}
              {RADII.map((r) => {
                const on = !useWard && circle === r
                return (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setRadius(r)}
                    className={cn('rounded-full px-3 py-1 text-sm', on ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary')}
                  >
                    {t('neighbourhood.km', { n: r / 1000 })}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-5 space-y-6">
            {health.isPending && <p role="status">{t('common.loading')}</p>}
            {health.isError && (
              <div className="space-y-2">
                <Notice tone="error">{t('neighbourhood.loadError')}</Notice>
                <Button variant="outline" onClick={() => health.refetch()}>{t('common.tryAgain')}</Button>
              </div>
            )}
            {health.data && <HealthCard h={health.data} scope={scope} />}
            {useWard && (
              <Link className="inline-block underline" to={`/wards/${encodeURIComponent(myWard!.code)}`}>
                {t('cards.myWardCard')}
              </Link>
            )}

            {openSurveys > 0 && (
              <Link to="/surveys" className="lift block rounded-2xl border-2 border-primary/40 bg-card p-4 font-medium">
                {t('neighbourhood.surveysWaiting', { n: openSurveys })}
              </Link>
            )}

            <section aria-labelledby="trend-title" className="rounded-2xl border bg-card p-5 shadow-sm">
              <h2 id="trend-title" className="text-lg font-semibold">{t('neighbourhood.trend.title')}</h2>
              {trend.isError && <Notice tone="error">{t('neighbourhood.loadError')}</Notice>}
              {trend.data && <TrendChart months={trend.data} />}
            </section>

            {health.data && (
              <OpenProblems h={health.data} empty={useWard ? t('wards.openEmpty') : t('neighbourhood.openEmpty', { km })} />
            )}
          </div>
        </>
      )}
    </main>
  )
}
