import { useTranslation } from 'react-i18next'
import { Notice } from './Notice'

export function LogoutError() {
  const { t } = useTranslation()
  return (
    <div className="mx-auto max-w-md px-4 pt-4">
      <Notice tone="error">{t('layout.logoutError')}</Notice>
    </div>
  )
}
