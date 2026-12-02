import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useState } from 'react'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { PlaceSearch } from '@/features/geo/PlaceSearch'
import type { Place } from '@/features/geo/geoapify'
import { fetchIssuesInBounds, type Bounds } from '@/features/issues/api'
import { categories, categoryLabels, severityColor, severityLabel, statusLabels } from '@/features/issues/categories'
import { getProfile, saveHomePlace } from '@/features/profile/api'
import { PILOT_CENTER } from '@/lib/config'
import type { IssueCategory } from '@/lib/database.types'
import { env } from '@/lib/supabase'
import { useDebouncedValue } from '@/lib/useDebouncedValue'

const IssueMap = lazy(() => import('@/features/map/IssueMap').then((m) => ({ default: m.IssueMap })))

export function ExplorePage() {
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
    <main id="main" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Explore the map</h1>
      <p className="mt-2 max-w-[62ch] text-muted-foreground">
        Search for a locality to see verified issues around it. Only reports approved by CivicTrack moderators appear
        here.
      </p>

      {!geoKey ? (
        <div className="mt-6">
          <Notice tone="error">
            Place search and the map are not configured. Add <code>VITE_GEOAPIFY_API_KEY</code> to <code>.env.local</code>{' '}
            and restart (see README).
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
                    {save.isSuccess ? 'Saved as your home locality' : 'Use as my home locality'}
                  </Button>
                ) : (
                  <Link className="text-sm underline" to="/login" state={{ from: '/explore' }}>
                    Log in to save this as your home locality
                  </Link>
                )}
                {save.isSuccess && <Notice tone="success">Home locality saved.</Notice>}
                {save.isError && <Notice tone="error">Could not save your home locality.</Notice>}
              </div>
            )}
          </div>

          <details
            className="mt-6"
            open={filtersOpen}
            onToggle={(event) => setFiltersOpen(event.currentTarget.open)}
          >
            <summary className="cursor-pointer text-sm font-medium">
              Filters{picked.length > 0 || minSeverity !== null ? ' (active)' : ''}
            </summary>
          <fieldset className="mt-3">
            <legend className="text-sm font-medium">Show these kinds of issue</legend>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
              {categories.map((category) => (
                <label key={category} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={picked.includes(category)} onChange={() => toggle(category)} />
                  {categoryLabels[category]}
                </label>
              ))}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">With nothing ticked, all kinds are shown.</p>
          </fieldset>
          <div className="mt-4">
            <label htmlFor="severity" className="block text-sm font-medium">
              Minimum severity
            </label>
            <select
              id="severity"
              value={minSeverity ?? ''}
              onChange={(event) => setMinSeverity(event.target.value ? Number(event.target.value) : null)}
              className="mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">Any (including not yet rated)</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} of 5 or higher
                </option>
              ))}
            </select>
          </div>
          </details>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
            <div>
              <Suspense fallback={<p role="status">Loading map…</p>}>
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
              <p className="mt-2 text-sm text-muted-foreground">
                Marker colour shows severity: darker red is more severe, grey is not yet rated. Positions are approximate.
              </p>
            </div>

            <aside aria-label="Issues in view" className="space-y-4">
              {issues.isError && <Notice tone="error">Could not load issues for this area.</Notice>}
              {list.length >= 300 && (
                <Notice tone="success">Showing the newest 300 issues. Zoom in or use filters to see others.</Notice>
              )}
              {selected && (
                <section className="rounded-md border bg-card p-4" aria-labelledby="detail-title">
                  <h2 id="detail-title" className="font-semibold">
                    {selected.title}
                  </h2>
                  <dl className="mt-2 space-y-1 text-sm">
                    <div><dt className="inline font-medium">Kind: </dt><dd className="inline">{categoryLabels[selected.category]}</dd></div>
                    <div><dt className="inline font-medium">Status: </dt><dd className="inline">{statusLabels[selected.status]}</dd></div>
                    <div>
                      <dt className="inline font-medium">Severity: </dt>
                      <dd className="inline" style={{ color: severityColor(selected.severity) }}>{severityLabel(selected.severity)}</dd>
                    </div>
                    <div><dt className="inline font-medium">Reported: </dt><dd className="inline">{new Date(selected.created_at).toLocaleDateString('en-IN')}</dd></div>
                  </dl>
                  {selected.description && <p className="mt-2 text-sm text-muted-foreground">{selected.description}</p>}
                  <p className="mt-2 text-xs text-muted-foreground">Approved by CivicTrack moderators. Not an acknowledgement by any municipality.</p>
                </section>
              )}
              <section aria-labelledby="in-view-title">
                <h2 id="in-view-title" className="font-semibold">
                  Issues in this map view
                </h2>
                {issues.isPending && debouncedBounds !== null ? (
                  <p role="status" className="mt-2 text-sm text-muted-foreground">Loading issues…</p>
                ) : issues.isError && list.length === 0 ? null : list.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    No verified issues in this view. Move or zoom the map, or change the filters.
                  </p>
                ) : (
                  <ul className="mt-2 divide-y rounded-md border bg-card">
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
                            {categoryLabels[issue.category]}, {statusLabels[issue.status]}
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
