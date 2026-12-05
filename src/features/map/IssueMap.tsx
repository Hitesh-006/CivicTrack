import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import { createElement, useCallback, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { createRoot } from 'react-dom/client'
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { severityColor } from '@/features/issues/categories'
import { categoryIcons } from './categoryIcons'
import type { Bounds } from '@/features/issues/api'
import type { Geometry } from 'geojson'
import type { AreaCell, IssueSummary, WardStat } from '@/lib/database.types'
import { areaColors, areaTone, cellBounds } from './areaColors'

type LatLng = { lat: number; lng: number }

function toBounds(map: L.Map): Bounds {
  const b = map.getBounds()
  const round = (n: number) => Math.round(n * 1000) / 1000
  const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n))
  return {
    minLng: clamp(round(b.getWest()), 180),
    minLat: clamp(round(b.getSouth()), 90),
    maxLng: clamp(round(b.getEast()), 180),
    maxLat: clamp(round(b.getNorth()), 90),
  }
}

function Watcher({ onViewChange }: { onViewChange: (bounds: Bounds, zoom: number) => void }) {
  const map = useMapEvents({ moveend: () => onViewChange(toBounds(map), map.getZoom()) })
  useEffect(() => onViewChange(toBounds(map), map.getZoom()), [map, onViewChange])
  return null
}

/** Moves the map to fit an area chosen from the list beside it. */
function FitArea({ area }: { area: { bounds: [[number, number], [number, number]]; key: number } | null }) {
  const map = useMap()
  useEffect(() => {
    if (!area) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.fitBounds(area.bounds)
    else map.flyToBounds(area.bounds)
  }, [map, area?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/**
 * Zoomed out, each square is an area coloured by the share of its reports that were fixed.
 * The squares sit in their own pane blended with "multiply", so street and place names stay readable.
 */
function AreaGrid({ cells, size, describe }: { cells: AreaCell[]; size: number; describe: (cell: AreaCell) => string }) {
  const map = useMap()
  useEffect(() => {
    const pane = map.getPane('areas') ?? map.createPane('areas')
    pane.style.zIndex = '350'
    pane.style.mixBlendMode = 'multiply'
    const layer = L.layerGroup()
    const inset = size * 0.04
    for (const cell of cells) {
      const [[s, w], [n, e]] = cellBounds(cell, size)
      const tone = areaTone(cell.fixed_share)
      const color = areaColors[tone]
      const rect = L.rectangle(
        [
          [s + inset, w + inset],
          [n - inset, e - inset],
        ],
        // "Too few reports" stays faint so it does not read as a verdict.
        { pane: 'areas', color, weight: 1, opacity: tone === 'few' ? 0.5 : 0.9, fillColor: color, fillOpacity: tone === 'few' ? 0.2 : 0.45, className: 'area-cell' },
      )
      rect.bindTooltip(describe(cell), { sticky: true, direction: 'top' })
      rect.on('click', () => {
        const target = L.latLngBounds([s, w], [n, e])
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.fitBounds(target)
        else map.flyToBounds(target)
      })
      layer.addLayer(rect)
    }
    layer.addTo(map)
    return () => {
      layer.remove()
    }
  }, [map, cells, size, describe])
  return null
}

/** `focusKey` changes each time the user picks a place, so choosing the same place again recentres the map. */
function FlyTo({ target, focusKey }: { target: LatLng | null; focusKey: number }) {
  const map = useMap()
  const lat = target?.lat
  const lng = target?.lng
  useEffect(() => {
    if (lat === undefined || lng === undefined) return
    const zoom = Math.max(map.getZoom(), 14)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.setView([lat, lng], zoom)
    else map.flyTo([lat, lng], zoom)
  }, [map, lat, lng, focusKey])
  return null
}

/** Symbols are drawn to SVG text once, when the map loads, because Leaflet icons are plain HTML. */
const glyphs = Object.fromEntries(
  (Object.keys(categoryIcons) as IssueSummary['category'][]).map((category) => {
    const holder = document.createElement('div')
    const root = createRoot(holder)
    flushSync(() => root.render(createElement(categoryIcons[category], { size: 18, color: '#fff', strokeWidth: 2.25 })))
    const svg = holder.innerHTML
    root.unmount()
    return [category, svg]
  }),
) as Record<IssueSummary['category'], string>

const iconCache = new Map<string, L.DivIcon>()

/** A coloured disc (severity) holding the category symbol, with the severity number in a corner badge. */
function markerIcon(issue: IssueSummary, selected: boolean) {
  const key = `${issue.category}|${issue.severity}|${selected}`
  const cached = iconCache.get(key)
  if (cached) return cached
  const size = selected ? 38 : 32
  const glyph = glyphs[issue.category]
  const badge =
    issue.severity === null
      ? ''
      : `<span style="position:absolute;right:-5px;bottom:-5px;min-width:15px;height:15px;border-radius:9999px;background:#fff;color:#111;border:1.5px solid ${severityColor(
          issue.severity,
        )};font:700 10px/12px system-ui,sans-serif;text-align:center">${Number(issue.severity)}</span>`
  const icon = L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<span style="position:relative;display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:${severityColor(
      issue.severity,
    )};border:3px solid #fff;box-shadow:0 0 0 ${selected ? 3 : 1}px #14532d,0 1px 4px rgba(0,0,0,.4);box-sizing:border-box">${glyph}${badge}</span>`,
  })
  iconCache.set(key, icon)
  return icon
}


/** Nearby reports gather into one numbered disc, coloured by the most severe report inside it. */
function clusterIcon(count: number, worst: number | null) {
  const size = count < 10 ? 40 : count < 100 ? 46 : 52
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:${severityColor(
      worst,
    )};border:3px solid #fff;box-shadow:0 0 0 4px ${severityColor(worst)}55,0 2px 6px rgba(0,0,0,.35);color:#fff;font:700 14px/1 system-ui,sans-serif;box-sizing:border-box">${count}</span>`,
  })
}

function Clusters({ issues, selectedId, onSelect }: { issues: IssueSummary[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const { t } = useTranslation()
  const map = useMap()
  const group = useRef<L.MarkerClusterGroup | null>(null)
  const severities = useRef(new WeakMap<L.Layer, number | null>())

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const next = L.markerClusterGroup({
      maxClusterRadius: 50,
      // Close in, every report is shown on its own so the pin can be placed against the street.
      disableClusteringAtZoom: 17,
      showCoverageOnHover: false,
      animate: !reduced,
      animateAddingMarkers: false,
      iconCreateFunction: (cluster) => {
        const children = cluster.getAllChildMarkers()
        let worst: number | null = null
        for (const child of children) {
          const severity = severities.current.get(child) ?? null
          if (severity !== null && (worst === null || severity > worst)) worst = severity
        }
        return clusterIcon(children.length, worst)
      },
    })
    map.addLayer(next)
    group.current = next
    return () => {
      map.removeLayer(next)
      group.current = null
    }
  }, [map])

  useEffect(() => {
    const target = group.current
    if (!target) return
    target.clearLayers()
    target.addLayers(
      issues.map((issue) => {
        const marker = L.marker([issue.lat, issue.lng], {
          icon: markerIcon(issue, issue.id === selectedId),
          title: `${t(`category.${issue.category}`)}: ${issue.title}`,
          // The list beside the map is the keyboard route; 300 markers would otherwise be 300 tab stops.
          keyboard: false,
        })
        severities.current.set(marker, issue.severity)
        marker.on('click', () => onSelect(issue.id))
        return marker
      }),
    )
  }, [issues, selectedId, onSelect, t])

  return null
}

/** A ward or district to draw: its outline, bounds and the name to show. */
export type MapShape = { id: string; label: string; outline: Geometry; bbox: [number, number, number, number] }
export type AreaStat = Omit<WardStat, 'ward_id'>
export type ShapeLayerSpec = { key: 'districts' | 'wards'; shapes: MapShape[]; stats: Map<string, AreaStat>; look: 'fill' | 'outline' }

/**
 * Wards or districts. With `fill`, each shape is coloured like the squares (share of reports fixed);
 * shapes with no approved reports keep only a thin outline. With `outline`, only borders are drawn,
 * to orient people at street level. Districts sit under wards.
 */
function ShapeLayer({ spec, describe }: { spec: ShapeLayerSpec; describe: (label: string, stat: AreaStat | undefined) => string }) {
  const map = useMap()
  const { key, shapes, stats, look } = spec
  useEffect(() => {
    const pane = map.getPane(key) ?? map.createPane(key)
    pane.style.zIndex = key === 'districts' ? '330' : '340'
    pane.style.mixBlendMode = 'multiply'
    const layer = L.layerGroup()
    for (const shape of shapes) {
      const stat = stats.get(shape.id)
      const filled = look === 'fill' && stat !== undefined
      const tone = areaTone(stat?.fixed_share ?? null)
      const color = filled ? areaColors[tone] : '#475569'
      const drawn = L.geoJSON(shape.outline, {
        pane: key,
        style: {
          color,
          weight: filled ? 1.5 : key === 'districts' ? 1.25 : 1,
          opacity: filled ? 0.9 : 0.55,
          fillColor: color,
          fillOpacity: filled ? (tone === 'few' ? 0.2 : 0.45) : 0,
          className: `${key === 'wards' ? 'ward-area' : 'district-area'}${filled ? ' area-filled' : ''}`,
        },
        interactive: look === 'fill',
      })
      if (look === 'fill') {
        drawn.bindTooltip(describe(shape.label, stat), { sticky: true, direction: 'top' })
        drawn.on('click', () => {
          const [w, s, e, n] = shape.bbox
          const target = L.latLngBounds([s, w], [n, e])
          if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.fitBounds(target)
          else map.flyToBounds(target)
        })
      }
      layer.addLayer(drawn)
    }
    layer.addTo(map)
    return () => {
      layer.remove()
    }
  }, [map, key, shapes, stats, look, describe])
  return null
}

type Props = {
  apiKey: string
  start: LatLng
  startZoom: number
  target: LatLng | null
  focusKey: number
  mode: 'grid' | 'pins'
  issues: IssueSummary[]
  cells: AreaCell[]
  cellSize: number
  area: { bounds: [[number, number], [number, number]]; key: number } | null
  layers: ShapeLayerSpec[]
  selectedId: string | null
  onSelect: (id: string) => void
  onViewChange: (bounds: Bounds, zoom: number) => void
}

export function IssueMap(props: Props) {
  const { apiKey, start, startZoom, target, focusKey, mode, issues, cells, cellSize, area, layers, selectedId, onSelect, onViewChange } = props
  const { t } = useTranslation()
  const describe = useCallback(
    (cell: AreaCell) =>
      cell.fixed_share === null
        ? t('areas.tooltipFew', { open: cell.open_count, fixed: cell.fixed_count })
        : t('areas.tooltip', { open: cell.open_count, fixed: cell.fixed_count, overdue: cell.overdue_count, share: cell.fixed_share }),
    [t],
  )
  const describeShape = useCallback(
    (name: string, stat: AreaStat | undefined) => {
      if (!stat) return t('wards.tooltipNone', { name })
      return stat.fixed_share === null
        ? t('wards.tooltipFew', { name, open: stat.open_count, fixed: stat.fixed_count })
        : t('wards.tooltip', { name, open: stat.open_count, fixed: stat.fixed_count, overdue: stat.overdue_count, share: stat.fixed_share })
    },
    [t],
  )
  return (
    // react-leaflet does not pass aria attributes through, so the label sits on a wrapper.
    <div role="region" aria-label={t('explore.mapRegion')}>
    <MapContainer
      center={[start.lat, start.lng]}
      zoom={startZoom}
      minZoom={6}
      maxBounds={[[-85, -180], [85, 180]]}
      maxBoundsViscosity={1}
      className="h-[26rem] w-full rounded-2xl border shadow-sm lg:h-[calc(100dvh-15rem)] lg:min-h-[32rem]"
    >
      <TileLayer
        url={`https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(apiKey)}`}
        attribution='Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> | © <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
        maxZoom={18}
      />
      <Watcher onViewChange={onViewChange} />
      <FlyTo target={target} focusKey={focusKey} />
      <FitArea area={area} />
      {target && <CircleMarker center={[target.lat, target.lng]} radius={7} pathOptions={{ color: '#14532d', fillOpacity: 0.2 }} />}
      {layers.map((spec) => spec.shapes.length > 0 && <ShapeLayer key={spec.key} spec={spec} describe={describeShape} />)}
      {mode === 'grid' ? (
        <AreaGrid cells={cells} size={cellSize} describe={describe} />
      ) : (
        <Clusters issues={issues} selectedId={selectedId} onSelect={onSelect} />
      )}
    </MapContainer>
    </div>
  )
}
