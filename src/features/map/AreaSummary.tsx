import { ZoomIn } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/Notice'
import type { Bounds } from '@/features/issues/api'
import type { AreaCell } from '@/lib/database.types'
import type { ShapeLayerSpec } from './IssueMap'
import { areaColors, areaTone, cellBounds } from './areaColors'

type LatLngBounds = [[number, number], [number, number]]
type Props = {
  layers: ShapeLayerSpec[]
  /** Second line for each shape: corporation for wards, state for districts. */
  places: Map<string, string>
  /** The map window; only shapes overlapping it are counted. */
  view: Bounds | null
  cells: AreaCell[] | undefined
  cellSize: number
  loading: boolean
  failed: boolean
  onShow: (bounds: LatLngBounds) => void
}

type Entry = { key: string; title: string; place: string; open: number; fixed: number; share: number | null; bounds: LatLngBounds }

const overlaps = (bbox: [number, number, number, number], v: Bounds | null) =>
  !v || (bbox[0] <= v.maxLng && bbox[2] >= v.minLng && bbox[1] <= v.maxLat && bbox[3] >= v.minLat)

/** Beside the zoomed-out map: totals for the view and the wards, districts or areas with most open problems, as buttons. */
export function AreaSummary({ layers, places, view, cells, cellSize, loading, failed, onShow }: Props) {
  const { t } = useTranslation()
  const entries: Entry[] = [
    ...layers.flatMap((layer) =>
      layer.shapes.flatMap((shape) => {
        const s = layer.stats.get(shape.id)
        if (!s || !overlaps(shape.bbox, view)) return []
        const [west, south, east, north] = shape.bbox
        return [{
          key: shape.id, title: shape.label, place: places.get(shape.id) ?? '',
          open: s.open_count, fixed: s.fixed_count, share: s.fixed_share, bounds: [[south, west], [north, east]] as LatLngBounds,
        }]
      }),
    ),
    ...(cells ?? []).map((c) => {
      const bounds = cellBounds(c, cellSize)
      const lat = ((bounds[0][0] + bounds[1][0]) / 2).toFixed(2)
      const lng = ((bounds[0][1] + bounds[1][1]) / 2).toFixed(2)
      return { key: `${c.cell_x}:${c.cell_y}`, title: t('areas.near', { latitude: lat, longitude: lng }), place: '', open: c.open_count, fixed: c.fixed_count, share: c.fixed_share, bounds }
    }),
  ]
  const inView = (key: ShapeLayerSpec['key']) => layers.some((l) => l.key === key && l.shapes.some((shape) => overlaps(shape.bbox, view)))
  const open = entries.reduce((n, e) => n + e.open, 0)
  const fixed = entries.reduce((n, e) => n + e.fixed, 0)
  const attention = entries
    .filter((e) => e.open > 0)
    .sort((a, b) => b.open - a.open || (a.share ?? 101) - (b.share ?? 101))
    .slice(0, 6)
  const ready = cells !== undefined
  return (
    <section aria-labelledby="areas-title" className="space-y-3">
      <h2 id="areas-title" className="font-semibold">
        {inView('wards') ? t('wards.title') : inView('districts') ? t('districts.title') : t('areas.title')}
      </h2>
      <p className="text-sm text-muted-foreground">{t('areas.zoomHint')}</p>
      {failed && <Notice tone="error">{t('explore.loadError')}</Notice>}
      {loading && <p role="status" className="text-sm text-muted-foreground">{t('explore.loadingIssues')}</p>}
      {ready && (
        <dl className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl border bg-card px-2 py-2">
            <dd className="text-xl font-bold tabular-nums">{open}</dd>
            <dt className="text-xs text-muted-foreground">{t('areas.open')}</dt>
          </div>
          <div className="rounded-xl border bg-card px-2 py-2">
            <dd className="text-xl font-bold tabular-nums">{fixed}</dd>
            <dt className="text-xs text-muted-foreground">{t('areas.fixed')}</dt>
          </div>
        </dl>
      )}
      {ready && entries.length === 0 && <p className="text-sm text-muted-foreground">{t('areas.none')}</p>}
      {attention.length > 0 && (
        <div>
          <h3 className="text-sm font-medium">{t('areas.mostOpen')}</h3>
          <ul className="mt-2 space-y-2">
            {attention.map((e) => {
              const tone = areaTone(e.share)
              return (
                <li key={e.key}>
                  <button
                    type="button"
                    onClick={() => onShow(e.bounds)}
                    className="flex w-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent"
                  >
                    <span aria-hidden className="size-4 shrink-0 rounded-sm" style={{ background: areaColors[tone] }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{e.title}</span>
                      <span className="text-muted-foreground">
                        {t('areas.itemTitle', { open: e.open, fixed: e.fixed })}, {t(`areas.tones.${tone}`)}
                        {e.place && <>, {e.place}</>}
                      </span>
                    </span>
                    <ZoomIn aria-hidden className="size-4 shrink-0" />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
