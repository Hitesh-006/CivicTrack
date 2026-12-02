import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { PlaceSearch } from '@/features/geo/PlaceSearch'
import type { Place } from '@/features/geo/geoapify'
import { fetchIssuesInBounds, type Bounds } from '@/features/issues/api'
import { categories, severityColor } from '@/features/issues/categories'
import { getProfile, saveHomePlace } from '@/features/profile/api'
import { PILOT_CENTER } from '@/lib/config'
import type { IssueCategory } from '@/lib/database.types'
import { formatDate } from '@/i18n/format'
import { currentLanguage } from '@/i18n'
import { env } from '@/lib/supabase'
import { useDebouncedValue } from '@/lib/useDebouncedValue'

import { MapLegend } from '@/features/map/MapLegend'

const IssueMap = lazy(() => import('@/features/map/IssueMap').then((m) => ({ default: m.IssueMap })))

export function ExplorePage() {
  const { t } = useTranslation()
  const geoKey = env.ok ? env.geoapifyKey : null
  const userId = useAuth().session?.user.id ?? ''
  const queryClient = useQueryClient()
  const [place, setPlace] = useState<Place | null>(null)
  const [bounds, setBounds] = useState<Bounds | null>(null)
  const [picked, setPicked] = useState<IssueCategory[]>([])
  const [minSeverity, setMinSeverity] = useState<number | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [focusKey, setFocusKey] = useState(0)
  // Open on wide screens; collapsed on phones so the map stays near the top.
  const [filtersOpen, setFiltersOpen] = useState(() => window.matchMedia('(min-width: 1024px)').matches)

  const profile = useQuery({
    queryKey: ['profile', userId],
    queryFn: () => getProfile(userId),
    enabled: userId !== '',
  })
  const home =
    profile.data?.home_lat != null && profile.data.home_lng != null
      ? { lat: profile.data.home_lat, lng: profile.data.home_lng }
      : null
  const target = place ? { lat: place.lat, lng: place.lng } : home

  const debouncedBounds = useDebouncedValue(bounds, 300)
  const issues = useQuery({
    queryKey: ['issues', 'bounds', debouncedBounds, picked, minSeverity],
    queryFn: () => fetchIssuesInBounds(debouncedBounds!, { categories: picked, minSeverity }),
    enabled: debouncedBounds !== null,
    placeholderData: keepPreviousData,
  })
  const list = issues.data ?? []
  const selected = list.find((issue) => issue.id === selectedId) ?? null

  const save = useMutation({
    mutationFn: (chosen: Place) => saveHomePlace(userId, chosen),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['profile', userId] }),
  })
  const onBoundsChange = useCallback((next: Bounds) => setBounds(next), [])
  const toggle = (category: IssueCategory) =>
    setPicked((current) => (current.includes(category) ? current.filter((c) => c !== category) : [...current, category]))

  return (
    <main id="main" className="m-fade mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('explore.title')}</h1>
      <p className="mt-2 max-w-[62ch] text-muted-foreground">
        {t('explore.intro')}
      </p>

      {!geoKey ? (
        <div className="mt-6">
          <Notice tone="error">
            <Trans i18nKey="explore.notConfigured" components={{ code: <code /> }} />
          </Notice>
        </div>
      ) : (
        <>
          <div className="mt-6 max-w-xl">
            <PlaceSearch
              apiKey={geoKey}
              onSelect={(chosen) => {
                setPlace(chosen)
                setFocusKey((n) => n + 1)
                save.reset()
              }}
            />
            {place && (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {userId ? (
                  <Button variant="outline" disabled={save.isPending || save.isSuccess} onClick={() => save.mutate(place)}>
                    {save.isSuccess ? t('explore.homeSaved') : t('explore.useHome')}
                  </Button>
                ) : (
                  <Link className="text-sm underline" to="/login" state={{ from: '/explore' }}>
                    {t('explore.loginToSave')}
                  </Link>
                )}
                {save.isSuccess && <Notice tone="success">{t('explore.homeSavedNotice')}</Notice>}
                {save.isError && <Notice tone="error">{t('explore.homeSaveError')}</Notice>}
              </div>
            )}
          </div>

          <details
            className="mt-6"
            open={filtersOpen}
            onToggle={(event) => setFiltersOpen(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-medium">
              {picked.length > 0 || minSeverity !== null ? t('explore.filtersActive') : t('explore.filters')}
            </summary>
          <fieldset className="mt-3">
            <legend className="text-sm font-medium">{t('explore.kinds')}</legend>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
              {categories.map((category) => (
                <label key={category} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={picked.includes(category)} onChange={() => toggle(category)} />
                  {t(`category.${category}`)}
                </label>
              ))}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{t('explore.allShown')}</p>
          </fieldset>
          <div className="mt-4">
            <label htmlFor="severity" className="block text-sm font-medium">
              {t('explore.minSeverity')}
            </label>
            <select
              id="severity"
              value={minSeverity ?? ''}
              onChange={(event) => setMinSeverity(event.target.value ? Number(event.target.value) : null)}
              className="mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">{t('explore.anySeverity')}</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {t('severity.orHigher', { n })}
                </option>
              ))}
            </select>
          </div>
          </details>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
            <div>
              <Suspense fallback={<p role="status">{t('explore.loadingMap')}</p>}>
                <IssueMap
                  apiKey={geoKey}
                  start={target ?? PILOT_CENTER}
                  target={target}
                  focusKey={focusKey}
                  issues={list}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onBoundsChange={onBoundsChange}
                />
              </Suspense>
              <MapLegend />
              <p className="mt-2 text-sm text-muted-foreground">{t('explore.approximate')}</p>
            </div>

            <aside aria-label={t('explore.inView')} className="space-y-4">
              {issues.isError && <Notice tone="error">{t('explore.loadError')}</Notice>}
              {list.length >= 300 && (
                <Notice tone="success">{t('explore.capped')}</Notice>
              )}
              {selected && (
                <section className="rounded-md border bg-card p-4" aria-labelledby="detail-title">
                  <h2 id="detail-title" className="font-semibold">
                    {selected.title}
                  </h2>
                  <dl className="mt-2 space-y-1 text-sm">
                    <div><dt className="inline font-medium">{t('explore.kind')}: </dt><dd className="inline">{t(`category.${selected.category}`)}</dd></div>
                    <div><dt className="inline font-medium">{t('explore.statusLabel')}: </dt><dd className="inline">{t(`status.${selected.status}`)}</dd></div>
                    <div>
                      <dt className="inline font-medium">{t('explore.severityLabel')}: </dt>
                      <dd className="inline" style={{ color: severityColor(selected.severity) }}>{selected.severity === null ? t('severity.notRated') : t('severity.label', { n: selected.severity })}</dd>
                    </div>
                    <div><dt className="inline font-medium">{t('explore.reported')}: </dt><dd className="inline">{formatDate(selected.created_at, currentLanguage())}</dd></div>
                  </dl>
                  {selected.description && <p className="mt-2 text-sm text-muted-foreground">{selected.description}</p>}
                  <p className="mt-2 text-xs text-muted-foreground">{t('explore.approvedNote')}</p>
                </section>
              )}
              <section aria-labelledby="in-view-title">
                <h2 id="in-view-title" className="font-semibold">
                  {t('explore.inViewTitle')}
                </h2>
                {issues.isPending && debouncedBounds !== null ? (
                  <p role="status" className="mt-2 text-sm text-muted-foreground">{t('explore.loadingIssues')}</p>
                ) : issues.isError && list.length === 0 ? null : list.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {t('explore.none')}
                  </p>
                ) : (
                  <ul className="m-slide mt-2 divide-y rounded-md border bg-card">
                    {list.map((issue) => (
                      <li key={issue.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(issue.id)}
                          aria-pressed={issue.id === selectedId}
                          className="w-full px-3 py-2 text-left text-sm hover:bg-accent aria-pressed:bg-accent"
                        >
                          <span className="block font-medium">{issue.title}</span>
                          <span className="text-muted-foreground">
                            {t(`category.${issue.category}`)}, {t(`status.${issue.status}`)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </main>
  )
}
