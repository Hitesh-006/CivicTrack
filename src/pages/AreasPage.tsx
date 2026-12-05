import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { areaLabel, areaParent, areaPath, fetchAreaIndex, fetchCoverage, matchesArea } from '@/features/areas/api'
import { currentLanguage } from '@/i18n'
import { formatDate } from '@/i18n/format'
import type { AreaIndexEntry } from '@/lib/database.types'

const MAX_RESULTS = 40

function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    groups.set(k, [...(groups.get(k) ?? []), item])
  }
  return [...groups.entries()]
}

/** Where Drushtikona has official areas, and a report card for each ward and district. */
export function AreasPage() {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const coverage = useQuery({ queryKey: ['coverage'], queryFn: fetchCoverage, staleTime: 60 * 60_000 })
  const index = useQuery({ queryKey: ['area-index'], queryFn: fetchAreaIndex, staleTime: 60 * 60_000 })
  const [query, setQuery] = useState('')
  const typed = useDeferredValue(query)
  const all = useMemo(() => index.data ?? [], [index.data])
  const found = useMemo(() => (typed.trim() ? all.filter((a) => matchesArea(a, typed)) : []), [all, typed])
  const districtGroups = groupBy(
    all.filter((a) => a.kind === 'district'),
    (a) => a.state,
  )
  const wardGroups = groupBy(
    all.filter((a) => a.kind === 'ward'),
    (a) => areaParent(a, lang),
  )

  const link = (a: AreaIndexEntry) => (
    <Link className="hover:underline" to={areaPath(a)}>
      {areaLabel(a, t, lang)}
    </Link>
  )

  return (
    <main id="main" className="m-rise mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('cards.title')}</h1>
      <p className="mt-2 max-w-[70ch] text-muted-foreground">{t('cards.intro')}</p>

      <section aria-labelledby="coverage-title" className="mt-6">
        <h2 id="coverage-title" className="text-lg font-semibold">{t('cards.coverageTitle')}</h2>
        {coverage.isPending && <p role="status" className="mt-2">{t('common.loading')}</p>}
        {coverage.isError && (
          <div className="mt-2 space-y-2">
            <Notice tone="error">{t('cards.loadError')}</Notice>
            <Button variant="outline" onClick={() => coverage.refetch()}>{t('common.tryAgain')}</Button>
          </div>
        )}
        {coverage.data && (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {coverage.data.map((c) => (
              <li key={`${c.kind}-${c.place}`} className="rounded-2xl border bg-card p-4 shadow-sm">
                <p className="text-lg font-semibold">{c.place}</p>
                <p>{c.kind === 'wards' ? t('cards.wardsLoaded', { n: c.areas }) : t('cards.districtsLoaded', { n: c.areas })}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {c.kind === 'wards' ? t('cards.wardsMeaning') : t('cards.districtsMeaning')}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {c.channels === 0 ? t('cards.noChannels') : t('cards.channels', { n: c.channels })}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {c.valid_from
                    ? t('cards.boundary', { source: c.source, date: formatDate(c.valid_from, lang) })
                    : t('cards.boundaryUndated', { source: c.source })}
                </p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 max-w-[70ch] text-sm text-muted-foreground">{t('cards.elsewhere')}</p>
      </section>

      <section aria-labelledby="find-title" className="mt-8">
        <h2 id="find-title" className="text-lg font-semibold">{t('cards.findTitle')}</h2>
        <label htmlFor="area-search" className="mt-2 block text-sm font-medium">{t('cards.searchLabel')}</label>
        <div className="relative mt-1 max-w-md">
          <Search aria-hidden className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <input
            id="area-search"
            type="search"
            className="h-9 w-full rounded-md border border-input bg-background pr-3 pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-describedby="area-search-hint"
          />
        </div>
        <p id="area-search-hint" className="mt-1 text-xs text-muted-foreground">{t('cards.searchHint')}</p>
        {index.isError && <div className="mt-2"><Notice tone="error">{t('cards.loadError')}</Notice></div>}

        {typed.trim() ? (
          <div className="mt-3" aria-live="polite">
            <p className="text-sm">{found.length === 0 ? t('cards.noMatch') : t('cards.matches', { n: found.length })}</p>
            <ul className="mt-2 divide-y rounded-xl border bg-card">
              {found.slice(0, MAX_RESULTS).map((a) => (
                <li key={`${a.kind}-${a.code}`} className="px-3 py-2">
                  {link(a)}
                  <span className="block text-sm text-muted-foreground">{areaParent(a, lang)}</span>
                </li>
              ))}
            </ul>
            {found.length > MAX_RESULTS && <p className="mt-1 text-xs text-muted-foreground">{t('cards.more', { n: MAX_RESULTS })}</p>}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {districtGroups.map(([state, districts]) => (
              <details key={state} className="rounded-xl border bg-card p-3">
                <summary className="cursor-pointer font-medium">{t('cards.districtsGroup', { state, n: districts.length })}</summary>
                <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2 md:grid-cols-3">
                  {districts.map((a) => <li key={a.code}>{link(a)}</li>)}
                </ul>
              </details>
            ))}
            {wardGroups.map(([group, wards]) => (
              <details key={group} className="rounded-xl border bg-card p-3">
                <summary className="cursor-pointer font-medium">{t('cards.wardsGroup', { group, n: wards.length })}</summary>
                <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2 md:grid-cols-3">
                  {wards.map((a) => <li key={a.code}>{link(a)}</li>)}
                </ul>
              </details>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}
