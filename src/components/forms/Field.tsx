import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'

type Props = ComponentProps<'input'> & { label: string; name: string; error?: string; hint?: string }

/** `error` is a translation key from the validation schemas. */
export function Field({ label, error, hint, name, ...input }: Props) {
  const { t } = useTranslation()
  const describedBy = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(' ')
  return (
    <div>
      <label className="block text-sm font-medium" htmlFor={name}>
        {label}
      </label>
      <input
        {...input}
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
      />
      {hint && (
        <p id={`${name}-hint`} className="mt-1 text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} className="mt-1 text-sm text-destructive">
          {t(error)}
        </p>
      )}
    </div>
  )
}
