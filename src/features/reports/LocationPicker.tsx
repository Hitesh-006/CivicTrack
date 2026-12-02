import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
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
  const { t } = useTranslation()
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState('')

  const parsed = Number(lat) >= -90 && Number(lat) <= 90 && Number(lng) >= -180 && Number(lng) <= 180 && lat.trim() !== '' && lng.trim() !== ''
  const point: LatLng | null = parsed ? { lat: Number(lat), lng: Number(lng) } : null
  const set = (p: LatLng) => onChange(String(round(p.lat)), String(round(p.lng)))

  function useMyLocation() {
    setLocateError('')
    if (!('geolocation' in navigator)) {
      setLocateError(t('location.noGeolocation'))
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
            ? t('location.denied')
            : t('location.failed'),
        )
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    )
  }

  return (
    <fieldset className="space-y-4">
      <legend className="text-base font-semibold">{t('location.legend')}</legend>
      {apiKey ? (
        <>
          <PlaceSearch
            apiKey={apiKey}
            onSelect={(place) => {
              set(place)
              onPlace(place)
            }}
          />
          <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">{t('location.loadingMap')}</p>}>
            <PinMap apiKey={apiKey} start={PILOT_CENTER} value={point} onPick={set} />
          </Suspense>
          <p className="text-sm text-muted-foreground">
            {t('location.instructions')}
          </p>
        </>
      ) : (
        <p className="rounded-md border bg-card p-3 text-sm">
          {t('location.notConfigured')}
        </p>
      )}
      <div>
        <Button type="button" variant="outline" onClick={useMyLocation} disabled={locating}>
          {locating ? t('location.finding') : t('location.useMine')}
        </Button>
        {locateError && (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {locateError}
          </p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t('location.latitude')}
          name="lat"
          inputMode="decimal"
          autoComplete="off"
          value={lat}
          onChange={(event) => onChange(event.target.value, lng)}
          error={errors.lat}
          hint={t('location.latHint')}
        />
        <Field
          label={t('location.longitude')}
          name="lng"
          inputMode="decimal"
          autoComplete="off"
          value={lng}
          onChange={(event) => onChange(lat, event.target.value)}
          error={errors.lng}
          hint={t('location.lngHint')}
        />
      </div>
    </fieldset>
  )
}
