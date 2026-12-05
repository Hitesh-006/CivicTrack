import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { ImageError, preparePhoto, type PreparedPhoto } from './images'
import { MAX_PHOTOS } from './schemas'

export type Photo = PreparedPhoto & { id: string; previewUrl: string }

type Props = { photos: Photo[]; onChange: (photos: Photo[]) => void; label?: string }

/** Photos are shrunk in the browser before upload; only the shrunk copy leaves the device. */
export function PhotoPicker({ photos, onChange, label }: Props) {
  const { t } = useTranslation()
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const latest = useRef(photos)
  useEffect(() => {
    latest.current = photos
  }, [photos])

  // Release preview memory when the page closes.
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.previewUrl)), [])

  async function add(files: FileList | null) {
    if (!files || files.length === 0) return
    setMessage('')
    setBusy(true)
    const next = [...photos]
    const problems: string[] = []
    for (const file of Array.from(files)) {
      if (next.length >= MAX_PHOTOS) {
        problems.push(t('photos.maxReached', { max: MAX_PHOTOS }))
        break
      }
      try {
        const prepared = await preparePhoto(file)
        next.push({ ...prepared, id: crypto.randomUUID(), previewUrl: URL.createObjectURL(prepared.blob) })
      } catch (error) {
        problems.push(`${file.name}: ${error instanceof ImageError ? t(`photos.errors.${error.kind}`) : t('photos.unusable')}`)
      }
    }
    onChange(next)
    setMessage(problems.join(' '))
    setBusy(false)
    if (input.current) input.current.value = ''
  }

  function remove(id: string) {
    const gone = photos.find((p) => p.id === id)
    if (gone) URL.revokeObjectURL(gone.previewUrl)
    onChange(photos.filter((p) => p.id !== id))
  }

  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-medium">
        {label ?? t('photos.label', { max: MAX_PHOTOS })}
      </label>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={busy || photos.length >= MAX_PHOTOS}
        onChange={(event) => void add(event.target.files)}
        className="mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-2 file:text-sm"
      />
      <p className="mt-1 text-sm text-muted-foreground">
        {t('photos.hint')}
      </p>
      {busy && <p role="status" className="mt-1 text-sm">{t('photos.preparing')}</p>}
      {message && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {message}
        </p>
      )}
      {photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {photos.map((photo, index) => (
            <li key={photo.id} className="space-y-2">
              <img
                src={photo.previewUrl}
                alt={t('photos.selected', { n: index + 1 })}
                className="aspect-square w-full rounded-md border object-cover"
              />
              <Button type="button" variant="outline" size="sm" onClick={() => remove(photo.id)}>
                {t('photos.remove', { n: index + 1 })}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
