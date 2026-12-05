import { useQuery } from '@tanstack/react-query'
import { Clock, MapPin } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { CategoryDisc, StatusChip } from '@/features/issues/IssueBadges'
import { band, fetchAreaHealth, fetchAreaTrend, RADII } from '@/features/neighbourhood/api'
import { TrendChart } from '@/features/neighbourhood/TrendChart'
import { getProfile } from '@/features/profile/api'
import { daysBetween } from '@/features/resolution/api'
import { fetchSurveys } from '@/features/surveys/api'
import type { AreaHealth, AreaRadius, IssueCategory } from '@/lib/database.types'
import { cn } from '@/lib/utils'

const bandStyle = {
  good: { text: 'text-emerald-800', bar: 'bg-emerald-600', chip: 'bg-emerald-100 text-emerald-900' },
  fair: { text: 'text-amber-800', bar: 'bg-amber-500', chip: 'bg-amber-100 text-amber-900' },
  poor: { text: 'text-red-800', bar: 'bg-red-600', chip: 'bg-red-100 text-red-900' },
}
const MIN_PUBLISHED = 5

function Part({ label, weight, value, fact }: { label: string; weight: number; value: number | null; fact: string }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">
          {label} <span className="font-normal text-muted-foreground">{t('neighbourhood.weight', { n: weight })}</span>
        </span>
        <span className="tabular-nums">{value === null ? t('neighbourhood.noData') : `${value}/100`}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
        {value !== null && <div className={cn('h-full rounded-full', bandStyle[band(value)].bar)} style={{ width: `${value}%` }} />}
      </div>
      <p className="text-xs text-muted-foreground">{fact}</p>
    </div>
  )
}

function HealthCard({ h, radiusKm }: { h: AreaHealth; radiusKm: number }) {
  const { t } = useTranslation()
  const median = h.median_fix_days === null ? null : Number(h.median_fix_days)
  const b = h.score === null ? null : band(h.score)
  return (
    <section aria-labelledby="chi-title" className="rounded-2xl border bg-card p-5 shadow-sm">
      <h2 id="chi-title" className="text-lg font-semibold">{t('neighbourhood.chiTitle')}</h2>
      <p className="text-sm text-muted-foreground">{t('neighbourhood.chiScope', { km: radiusKm })}</p>
      <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,13rem)_1fr]">
        <div>
          {h.score === null || b === null ? (
            <div className="rounded-xl border border-dashed p-4">
              <p className="text-lg font-semibold">{t('neighbourhood.notEnough')}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('neighbourhood.notEnoughBody', { n: h.published, min: MIN_PUBLISHED })}
              </p>
            </div>
          ) : (
            <div>
              <p className={cn('text-6xl font-bold tabular-nums tracking-tight', bandStyle[b].text)}>
                {h.score}
                <span className="text-xl font-medium text-muted-foreground">/100</span>
              </p>
              <p className={cn('mt-2 inline-block rounded-full px-3 py-1 text-sm font-medium', bandStyle[b].chip)}>
                {t(`neighbourhood.bands.${b}`)}
              </p>
            </div>
          )}
        </div>
        <div className="space-y-4">
          <Part
            label={t('neighbourhood.parts.fixRate')}
            weight={40}
            value={h.fix_rate_score}
            fact={h.published === 0 ? t('neighbourhood.facts.nonePublished') : t('neighbourhood.facts.fixRate', { n: h.resolved, total: h.published })}
          />
          <Part
            label={t('neighbourhood.parts.speed')}
            weight={20}
            value={h.speed_score}
            fact={median === null ? t('neighbourhood.facts.noFixes') : t('neighbourhood.facts.speed', { days: median })}
          />
          <Part
            label={t('neighbourhood.parts.backlog')}
            weight={25}
            value={h.backlog_score}
            fact={h.open_now === 0 ? t('neighbourhood.facts.noOpen') : t('neighbourhood.facts.backlog', { n: h.overdue_now, total: h.open_now })}
          />
          <Part
            label={t('neighbourhood.parts.recurrence')}
            weight={15}
            value={h.recurrence_score}
            fact={h.published === 0 ? t('neighbourhood.facts.nonePublished') : t('neighbourhood.facts.recurrence', { n: h.recurrences, total: h.published })}
          />
        </div>
      </div>
      <details className="mt-5 text-sm">
        <summary className="cursor-pointer underline">{t('neighbourhood.howTitle')}</summary>
        <div className="mt-2 max-w-[70ch] space-y-2 text-muted-foreground">
          <p>{t('neighbourhood.how1', { min: MIN_PUBLISHED })}</p>
          <p>{t('neighbourhood.how2')}</p>
          <p>{t('neighbourhood.how3')}</p>
        </div>
      </details>
    </section>
  )
}

export function NeighbourhoodPage() {
  const { t } = useTranslation()
  const userId = useAuth().session?.user.id ?? ''
  const [radius, setRadius] = useState<AreaRadius>(1000)
  const profile = useQuery({ queryKey: ['profile', userId], queryFn: () => getProfile(userId), enabled: userId !== '' })
  const lat = profile.data?.home_lat ?? null
  const lng = profile.data?.home_lng ?? null
  const ready = lat !== null && lng !== null
  const health = useQuery({ queryKey: ['area-health', lat, lng, radius], queryFn: () => fetchAreaHealth(lat!, lng!, radius), enabled: ready })
  const trend = useQuery({ queryKey: ['area-trend', lat, lng, radius], queryFn: () => fetchAreaTrend(lat!, lng!, radius), enabled: ready })
  const surveys = useQuery({ queryKey: ['surveys'], queryFn: fetchSurveys, enabled: ready })
  const openSurveys = surveys.data?.filter((s) => s.is_open && s.in_my_area && !s.answered).length ?? 0
  const km = radius / 1000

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
              {profile.data?.home_locality_text ?? t('neighbourhood.aroundHome')}
            </p>
            <div role="group" aria-label={t('neighbourhood.radius')} className="inline-flex rounded-full border bg-card p-1">
              {RADII.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={radius === r}
                  onClick={() => setRadius(r)}
                  className={cn('rounded-full px-3 py-1 text-sm', radius === r ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary')}
                >
                  {t('neighbourhood.km', { n: r / 1000 })}
                </button>
              ))}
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
            {health.data && <HealthCard h={health.data} radiusKm={km} />}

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
              <section aria-labelledby="open-title" className="rounded-2xl border bg-card p-5 shadow-sm">
                <h2 id="open-title" className="text-lg font-semibold">{t('neighbourhood.openTitle', { n: health.data.open_now })}</h2>
                {health.data.open_now === 0 ? (
                  <p className="mt-2 text-muted-foreground">{t('neighbourhood.openEmpty', { km })}</p>
                ) : (
                  <>
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {(Object.entries(health.data.open_by_category) as [IssueCategory, number][])
                        .sort((a, b) => b[1] - a[1])
                        .map(([category, n]) => (
                          <li key={category} className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm">
                            <CategoryDisc category={category} severity={null} size={22} />
                            {t(`category.${category}`)}: {n}
                          </li>
                        ))}
                    </ul>
                    <h3 className="mt-5 font-medium">{t('neighbourhood.waitingLongest')}</h3>
                    <ul className="mt-2 space-y-2">
                      {health.data.oldest_open.map((o) => (
                        <li key={o.id} className="flex items-center gap-3 rounded-xl border px-3 py-2.5">
                          <CategoryDisc category={o.category} severity={o.severity} size={32} />
                          <div className="min-w-0 flex-1">
                            <Link className="block truncate font-medium hover:underline" to={`/issues/${o.id}`}>{o.title}</Link>
                            <p className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                              <Clock aria-hidden className="size-3.5" />
                              {t('resolution.openFor', { n: daysBetween(o.published_at) })}
                            </p>
                          </div>
                          <StatusChip status={o.status} className="shrink-0" />
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}
          </div>
        </>
      )}
    </main>
  )
}
