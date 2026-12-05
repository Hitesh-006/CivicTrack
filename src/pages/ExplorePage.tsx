import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { PlaceSearch } from '@/features/geo/PlaceSearch'
import type { Place } from '@/features/geo/geoapify'
import { cellSizeFor, fetchAreaGrid, fetchIssuesInBounds, PIN_ZOOM, type Bounds } from '@/features/issues/api'
import { categories, severityColor } from '@/features/issues/categories'
import { getProfile, saveHomePlace } from '@/features/profile/api'
import { PILOT_CENTER } from '@/lib/config'
import type { DistrictShape, IssueCategory, WardShape } from '@/lib/database.types'
import { formatDate } from '@/i18n/format'
import { currentLanguage } from '@/i18n'
import { env } from '@/lib/supabase'
import { useDebouncedValue } from '@/lib/useDebouncedValue'

import { MapLegend } from '@/features/map/MapLegend'
import { AreaSummary } from '@/features/map/AreaSummary'
import { districtLabel, fetchDistrictOutlines, fetchDistrictStats, fetchWardOutlines, fetchWardStats, wardCorporation, wardLabel, WARD_ZOOM } from '@/features/wards/api'
import type { MapShape, AreaStat, ShapeLayerSpec } from '@/features/map/IssueMap'
import { categoryIcons } from '@/features/map/categoryIcons'

const IssueMap = lazy(() => import('@/features/map/IssueMap').then((m) => ({ default: m.IssueMap })))

const NO_WARDS: WardShape[] = []
const NO_DISTRICTS: DistrictShape[] = []

export function ExplorePage() {
  const { t } = useTranslation()
  const geoKey = env.ok ? env.geoapifyKey : null
  const userId = useAuth().session?.user.id ?? ''
  const queryClient = useQueryClient()
  const [place, setPlace] = useState<Place | null>(null)
  const [view, setView] = useState<{ bounds: Bounds; zoom: number } | null>(null)
  const [area, setArea] = useState<{ bounds: [[number, number], [number, number]]; key: number } | null>(null)
  const [picked, setPicked] = useState<IssueCategory[]>([])
  const [minSeverity, setMinSeverity] = useState<number | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [focusKey, setFocusKey] = useState(0)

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

  const debouncedView = useDebouncedValue(view, 300)
  const debouncedBounds = debouncedView?.bounds ?? null
  const zoom = debouncedView?.zoom ?? null
  const mode = zoom !== null && zoom < PIN_ZOOM ? 'grid' : 'pins'
  const cellSize = cellSizeFor(zoom ?? PIN_ZOOM)
  const issues = useQuery({
    queryKey: ['issues', 'bounds', debouncedBounds, picked, minSeverity],
    queryFn: () => fetchIssuesInBounds(debouncedBounds!, { categories: picked, minSeverity }),
    enabled: debouncedBounds !== null && mode === 'pins',
    placeholderData: keepPreviousData,
  })
  // Ward shapes change only when boundaries are reloaded, so they are fetched once per visit.
  const wardsVisible = zoom !== null && zoom >= WARD_ZOOM
  const outlines = useQuery({ queryKey: ['ward-outlines'], queryFn: fetchWardOutlines, enabled: wardsVisible, staleTime: Infinity })
  const wards = outlines.data ?? NO_WARDS
  const useWards = wardsVisible && wards.length > 0
  const wardStats = useQuery({
    queryKey: ['ward-stats', picked, minSeverity],
    queryFn: () => fetchWardStats({ categories: picked, minSeverity }),
    enabled: useWards && mode === 'grid',
    placeholderData: keepPreviousData,
  })
  const statsById = useMemo(() => new Map((wardStats.data ?? []).map((s): [string, AreaStat] => [s.ward_id, s])), [wardStats.data])

  // Districts are coloured wherever wards are not loaded (inside cities with wards, only the rest of the district).
  const districtOutlines = useQuery({ queryKey: ['district-outlines'], queryFn: fetchDistrictOutlines, enabled: mode === 'grid', staleTime: Infinity })
  const districts = districtOutlines.data ?? NO_DISTRICTS
  const useDistricts = mode === 'grid' && districts.length > 0
  const districtStats = useQuery({
    queryKey: ['district-stats', picked, minSeverity, useWards],
    queryFn: () => fetchDistrictStats({ categories: picked, minSeverity }, useWards),
    enabled: useDistricts,
    placeholderData: keepPreviousData,
  })
  const districtStatsById = useMemo(
    () => new Map((districtStats.data ?? []).map((s): [string, AreaStat] => [s.district_id, s])),
    [districtStats.data],
  )
  const outlinesReady = !districtOutlines.isPending && (!wardsVisible || !outlines.isPending)
  const grid = useQuery({
    queryKey: ['area-grid', debouncedBounds, cellSize, picked, minSeverity, useWards, useDistricts],
    queryFn: () => fetchAreaGrid(debouncedBounds!, cellSize, { categories: picked, minSeverity }, useWards, useDistricts),
    enabled: debouncedBounds !== null && mode === 'grid' && outlinesReady,
    placeholderData: keepPreviousData,
  })

  const lang = currentLanguage()
  const wardShapes = useMemo<MapShape[]>(
    () => wards.map((w) => ({ id: w.id, label: wardLabel(w, t, lang), outline: w.outline, bbox: w.bbox })),
    [wards, t, lang],
  )
  const districtShapes = useMemo<MapShape[]>(
    () =>
      districts.map((d) => ({
        id: d.id,
        label: districtLabel(d, t, lang),
        outline: useWards && d.outline_outside_wards ? d.outline_outside_wards : d.outline,
        bbox: d.bbox,
      })),
    [districts, useWards, t, lang],
  )
  const places = useMemo(
    () => new Map<string, string>([...wards.map((w): [string, string] => [w.id, wardCorporation(w, lang)]), ...districts.map((d): [string, string] => [d.id, d.state])]),
    [wards, districts, lang],
  )
  const layers: ShapeLayerSpec[] = [
    ...(useDistricts ? [{ key: 'districts' as const, shapes: districtShapes, stats: districtStatsById, look: 'fill' as const }] : []),
    ...(useWards ? [{ key: 'wards' as const, shapes: wardShapes, stats: statsById, look: mode === 'grid' ? ('fill' as const) : ('outline' as const) }] : []),
  ]
  const list = issues.data ?? []
  const selected = list.find((issue) => issue.id === selectedId) ?? null

  const save = useMutation({
    mutationFn: (chosen: Place) => saveHomePlace(userId, chosen),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['profile', userId] }),
  })
  const onViewChange = useCallback((bounds: Bounds, nextZoom: number) => setView({ bounds, zoom: nextZoom }), [])
  const toggle = (category: IssueCategory) =>
    setPicked((current) => (current.includes(category) ? current.filter((c) => c !== category) : [...current, category]))

  return (
    <main id="main" className="m-fade mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('explore.title')}</h1>
      <p className="mt-1 max-w-[70ch] text-sm text-muted-foreground">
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
          <div className="mt-4 max-w-xl">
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

          <div className="mt-4 min-w-0 space-y-3 rounded-2xl border bg-card p-3 shadow-sm">
            <fieldset className="min-w-0">
              <legend className="sr-only">{t('explore.kinds')}</legend>
              <div className="relative flex gap-2 overflow-x-auto pb-1">
                {categories.map((category) => {
                  const Icon = categoryIcons[category]
                  return (
                    <label key={category} className="shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        className="peer sr-only"
                        checked={picked.includes(category)}
                        onChange={() => toggle(category)}
                      />
                      <span className="flex items-center gap-1.5 rounded-full border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-accent peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                        <Icon aria-hidden size={15} />
                        {t(`category.${category}`)}
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <div className="flex items-center gap-2">
                <label htmlFor="severity" className="font-medium">
                  {t('explore.minSeverity')}
                </label>
                <select
                  id="severity"
                  value={minSeverity ?? ''}
                  onChange={(event) => setMinSeverity(event.target.value ? Number(event.target.value) : null)}
                  className="rounded-md border border-input bg-background px-2 py-1.5"
                >
                  <option value="">{t('explore.anySeverity')}</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {t('severity.orHigher', { n })}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-muted-foreground">{t('explore.allShown')}</p>
              {(picked.length > 0 || minSeverity !== null) && (
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    setPicked([])
                    setMinSeverity(null)
                  }}
                >
                  {t('explore.clearFilters')}
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_22rem]">
            <div>
              <Suspense fallback={<p role="status">{t('explore.loadingMap')}</p>}>
                <IssueMap
                  apiKey={geoKey}
                  start={target ?? PILOT_CENTER}
                  startZoom={target ? 14 : 11}
                  target={target}
                  focusKey={focusKey}
                  mode={mode}
                  issues={list}
                  cells={grid.data ?? []}
                  cellSize={cellSize}
                  area={area}
                  layers={layers}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onViewChange={onViewChange}
                />
              </Suspense>
              <MapLegend mode={mode} />
              <p className="mt-2 text-sm text-muted-foreground">{t('explore.approximate')}</p>
            </div>

            <aside aria-label={t('explore.inView')} className="space-y-4">
              {mode === 'grid' ? (
                <AreaSummary
                  layers={layers}
                  places={places}
                  view={debouncedBounds}
                  cells={grid.data}
                  cellSize={cellSize}
                  loading={grid.isPending && debouncedBounds !== null}
                  failed={grid.isError}
                  onShow={(bounds) => setArea((current) => ({ bounds, key: (current?.key ?? 0) + 1 }))}
                />
              ) : (
              <>
              {issues.isError && <Notice tone="error">{t('explore.loadError')}</Notice>}
              {list.length >= 300 && (
                <Notice tone="success">{t('explore.capped')}</Notice>
              )}
              {selected && (
                <section
                  className="overflow-hidden rounded-2xl border bg-card shadow-sm"
                  aria-labelledby="detail-title"
                >
                  <div aria-hidden className="h-1.5" style={{ background: severityColor(selected.severity) }} />
                  <div className="p-4">
                  <h2 id="detail-title" className="font-semibold">
                    {selected.title}
                  </h2>
                  <dl className="mt-2 space-y-1 text-sm">
                    <div><dt className="inline font-medium">{t('explore.kind')}: </dt><dd className="inline">{t(`category.${selected.category}`)}</dd></div>
                    <div><dt className="inline font-medium">{t('explore.statusLabel')}: </dt><dd className="inline">{t(`status.${selected.status}`)}</dd></div>
                    <div>
                      <dt className="inline font-medium">{t('explore.severityLabel')}: </dt>
                      <dd className="inline font-medium" style={{ color: severityColor(selected.severity) }}>{selected.severity === null ? t('severity.notRated') : t('severity.label', { n: selected.severity })}</dd>
                    </div>
                    <div><dt className="inline font-medium">{t('explore.reported')}: </dt><dd className="inline">{formatDate(selected.created_at, currentLanguage())}</dd></div>
                  </dl>
                  {selected.description && <p className="mt-2 text-sm text-muted-foreground">{selected.description}</p>}
                  <p className="mt-2 text-xs text-muted-foreground">{t('explore.approvedNote')}</p>
                  <Link className="mt-3 inline-block text-sm font-medium underline" to={`/issues/${selected.id}`}>
                    {t('explore.openIssue')}
                  </Link>
                  </div>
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
                  <ul className="m-slide mt-2 max-h-[28rem] space-y-2 overflow-y-auto pr-1 lg:max-h-[calc(100dvh-26rem)]">
                    {list.map((issue) => {
                      const Icon = categoryIcons[issue.category]
                      return (
                        <li key={issue.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedId(issue.id)}
                            aria-pressed={issue.id === selectedId}
                            className="flex w-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent aria-pressed:border-primary aria-pressed:bg-accent"
                          >
                            <span
                              aria-hidden
                              className="flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-white text-white shadow ring-1 ring-black/10"
                              style={{ background: severityColor(issue.severity) }}
                            >
                              <Icon size={17} strokeWidth={2.25} />
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-medium">{issue.title}</span>
                              <span className="text-muted-foreground">
                                {t(`category.${issue.category}`)}, {t(`status.${issue.status}`)}
                              </span>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
              </>
              )}
            </aside>
          </div>
        </>
      )}
    </main>
  )
}
