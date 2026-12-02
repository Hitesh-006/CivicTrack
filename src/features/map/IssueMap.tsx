import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect } from 'react'
import { CircleMarker, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { categoryLabels, severityColor } from '@/features/issues/categories'
import type { Bounds } from '@/features/issues/api'
import type { IssueSummary } from '@/lib/database.types'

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

function Watcher({ onBoundsChange }: { onBoundsChange: (bounds: Bounds) => void }) {
  const map = useMapEvents({ moveend: () => onBoundsChange(toBounds(map)) })
  useEffect(() => onBoundsChange(toBounds(map)), [map, onBoundsChange])
  return null
}

/** `focusKey` changes each time the user picks a place, so choosing the same place again recentres the map. */
function FlyTo({ target, focusKey }: { target: LatLng | null; focusKey: number }) {
  const map = useMap()
  useEffect(() => {
    if (!target) return
    const zoom = Math.max(map.getZoom(), 14)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.setView([target.lat, target.lng], zoom)
    else map.flyTo([target.lat, target.lng], zoom)
  }, [map, target?.lat, target?.lng, focusKey])
  return null
}

function dotIcon(issue: IssueSummary, selected: boolean) {
  const size = selected ? 26 : 20
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${severityColor(
      issue.severity,
    )};border:3px solid #fff;box-shadow:0 0 0 ${selected ? 3 : 1}px #14532d"></span>`,
  })
}

type Props = {
  apiKey: string
  start: LatLng
  target: LatLng | null
  focusKey: number
  issues: IssueSummary[]
  selectedId: string | null
  onSelect: (id: string) => void
  onBoundsChange: (bounds: Bounds) => void
}

export function IssueMap({ apiKey, start, target, focusKey, issues, selectedId, onSelect, onBoundsChange }: Props) {
  return (
    // react-leaflet does not pass aria attributes through, so the label sits on a wrapper.
    <div role="region" aria-label="Map of verified issues">
    <MapContainer
      center={[start.lat, start.lng]}
      zoom={12}
      minZoom={8}
      maxBounds={[[-85, -180], [85, 180]]}
      maxBoundsViscosity={1}
      className="h-[22rem] w-full rounded-md border lg:h-[34rem]"
    >
      <TileLayer
        url={`https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(apiKey)}`}
        attribution='Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> | © <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
        maxZoom={18}
      />
      <Watcher onBoundsChange={onBoundsChange} />
      <FlyTo target={target} focusKey={focusKey} />
      {target && <CircleMarker center={[target.lat, target.lng]} radius={7} pathOptions={{ color: '#14532d', fillOpacity: 0.2 }} />}
      {issues.map((issue) => (
        <Marker
          key={issue.id}
          position={[issue.lat, issue.lng]}
          icon={dotIcon(issue, issue.id === selectedId)}
          title={`${categoryLabels[issue.category]}: ${issue.title}`}
          // The list beside the map is the keyboard route; 300 markers would otherwise be 300 tab stops.
          keyboard={false}
          eventHandlers={{ click: () => onSelect(issue.id) }}
        />
      ))}
    </MapContainer>
    </div>
  )
}
