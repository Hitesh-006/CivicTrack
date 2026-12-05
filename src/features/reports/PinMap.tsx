import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'

export type LatLng = { lat: number; lng: number }

const pinIcon = L.divIcon({
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  html: '<span style="display:block;width:28px;height:28px;border-radius:9999px;background:#14532d;border:4px solid #fff;box-shadow:0 0 0 2px #14532d"></span>',
})

function Clicks({ onPick }: { onPick: (point: LatLng) => void }) {
  useMapEvents({ click: (event) => onPick({ lat: event.latlng.lat, lng: event.latlng.lng }) })
  return null
}

function Follow({ point }: { point: LatLng | null }) {
  const map = useMap()
  const lat = point?.lat
  const lng = point?.lng
  useEffect(() => {
    if (lat === undefined || lng === undefined) return
    const zoom = Math.max(map.getZoom(), 16)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.setView([lat, lng], zoom)
    else map.flyTo([lat, lng], zoom)
  }, [map, lat, lng])
  return null
}

type Props = { apiKey: string; start: LatLng; value: LatLng | null; onPick: (point: LatLng) => void }

/** Click the map or drag the pin. Keyboard users enter coordinates in the fields next to it. */
export function PinMap({ apiKey, start, value, onPick }: Props) {
  const { t } = useTranslation()
  return (
    <div role="region" aria-label={t('location.mapRegion')}>
      <MapContainer
        center={[(value ?? start).lat, (value ?? start).lng]}
        zoom={value ? 16 : 12}
        minZoom={8}
        maxBounds={[[-85, -180], [85, 180]]}
        maxBoundsViscosity={1}
        className="h-[20rem] w-full rounded-md border"
      >
        <TileLayer
          url={`https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(apiKey)}`}
          attribution='Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> | © <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
          maxZoom={18}
        />
        <Clicks onPick={onPick} />
        <Follow point={value} />
        {value && (
          <Marker
            position={[value.lat, value.lng]}
            icon={pinIcon}
            draggable
            keyboard={false}
            eventHandlers={{
              dragend: (event) => {
                const at = (event.target as L.Marker).getLatLng()
                onPick({ lat: at.lat, lng: at.lng })
              },
            }}
          />
        )}
      </MapContainer>
    </div>
  )
}
