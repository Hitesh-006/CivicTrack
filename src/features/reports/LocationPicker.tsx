import { lazy, Suspense, useState } from 'react'
import { Field } from '@/components/forms/Field'
import { Button } from '@/components/ui/button'
import { PlaceSearch } from '@/features/geo/PlaceSearch'
import type { Place } from '@/features/geo/geoapify'
import { PILOT_CENTER } from '@/lib/config'
import type { LatLng } from './PinMap'

const PinMap = lazy(() => import('./PinMap').then((m) => ({ default: m.PinMap })))

const round = (n: number) => Math.round(n * 1e6) / 1e6

type Props = {
  apiKey: string | null
  lat: string
  lng: string
  errors: { lat?: string; lng?: string }
  onChange: (lat: string, lng: string) => void
  onPlace: (place: Place) => void
}

/** Pin on a map, search, "use my location", or typed coordinates: all four set the same two values. */
export function LocationPicker({ apiKey, lat, lng, errors, onChange, onPlace }: Props) {
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState('')

  const parsed = Number(lat) >= -90 && Number(lat) <= 90 && Number(lng) >= -180 && Number(lng) <= 180 && lat.trim() !== '' && lng.trim() !== ''
  const point: LatLng | null = parsed ? { lat: Number(lat), lng: Number(lng) } : null
  const set = (p: LatLng) => onChange(String(round(p.lat)), String(round(p.lng)))

  function useMyLocation() {
    setLocateError('')
    if (!('geolocation' in navigator)) {
      setLocateError('Your browser cannot share your location. Use the map or search instead.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false)
        set({ lat: position.coords.latitude, lng: position.coords.longitude })
      },
      (error) => {
        setLocating(false)
        setLocateError(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied. Use the map or search instead.'
            : 'Could not find your location. Use the map or search instead.',
        )
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    )
  }

  return (
    <fieldset className="space-y-4">
      <legend className="text-base font-semibold">Where is it?</legend>
      {apiKey ? (
        <>
          <PlaceSearch
            apiKey={apiKey}
            onSelect={(place) => {
              set(place)
              onPlace(place)
            }}
          />
          <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading map…</p>}>
            <PinMap apiKey={apiKey} start={PILOT_CENTER} value={point} onPick={set} />
          </Suspense>
          <p className="text-sm text-muted-foreground">
            Click the map to drop the pin, then drag it to adjust. Zoom in so the pin sits on the exact spot.
          </p>
        </>
      ) : (
        <p className="rounded-md border bg-card p-3 text-sm">
          The map is not configured, so enter the coordinates below or use your location.
        </p>
      )}
      <div>
        <Button type="button" variant="outline" onClick={useMyLocation} disabled={locating}>
          {locating ? 'Finding you…' : 'Use my current location'}
        </Button>
        {locateError && (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {locateError}
          </p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Latitude"
          name="lat"
          inputMode="decimal"
          autoComplete="off"
          value={lat}
          onChange={(event) => onChange(event.target.value, lng)}
          error={errors.lat}
          hint="For example 12.9716"
        />
        <Field
          label="Longitude"
          name="lng"
          inputMode="decimal"
          autoComplete="off"
          value={lng}
          onChange={(event) => onChange(lat, event.target.value)}
          error={errors.lng}
          hint="For example 77.5946"
        />
      </div>
    </fieldset>
  )
}
