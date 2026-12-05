import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { buttonVariants } from '@/components/ui/button-variants'

type Props = { id: 'neighbourhood' | 'surveys' | 'feedback' | 'status'; phase: number }

/** Honest placeholder for a section that is not built yet. */
export function PlannedPage({ id, phase }: Props) {
  const { t } = useTranslation()
  return (
    <main id="main" className="m-fade mx-auto w-full max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-bold tracking-tight">{t(`planned.${id}.title`)}</h1>
      <p className="mt-3 text-muted-foreground">{t(`planned.${id}.summary`)}</p>
      <p className="mt-3 rounded-md border bg-card p-3 text-sm">{t('planned.notAvailable', { phase })}</p>
      <Link className={`${buttonVariants({ variant: 'outline' })} mt-6`} to="/">
        {t('common.backHome')}
      </Link>
    </main>
  )
}
