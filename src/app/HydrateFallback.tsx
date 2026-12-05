import { useTranslation } from 'react-i18next'

/** Shown while a page's code is loading. */
export function HydrateFallback() {
  const { t } = useTranslation()
  return (
    <p role="status" className="p-8 text-center">
      {t('common.loading')}
    </p>
  )
}
