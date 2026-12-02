import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { RoadTimeline } from '@/components/RoadTimeline'
import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { cn } from '@/lib/utils'

const wrap = 'mx-auto w-full max-w-6xl px-4 sm:px-6'
const h2 = 'text-2xl font-bold tracking-tight sm:text-3xl'

const differences = ['d1', 'd2', 'd3'] as const
const steps = ['s1', 's2', 's3', 's4', 's5'] as const
const weights = [
  ['w1', 25],
  ['w2', 20],
  ['w3', 15],
  ['w4', 15],
  ['w5', 15],
  ['w6', 10],
] as const

export function LandingPage() {
  const { t } = useTranslation()
  const { session } = useAuth()

  return (
    <main id="main">
      <section className={cn(wrap, 'grid items-start gap-12 py-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:py-20')}>
        <div>
          <h1 className="max-w-[18ch] text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            {t('landing.heroTitle')}
          </h1>
          <p className="mt-6 max-w-[56ch] text-lg text-muted-foreground">
            {t('landing.heroText')}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {session ? (
              <Link className={buttonVariants({ size: 'lg' })} to="/dashboard">
                {t('landing.openDashboard')}
              </Link>
            ) : (
              <Link className={buttonVariants({ size: 'lg' })} to="/register">
                {t('common.createAccount')}
              </Link>
            )}
            <Link className={buttonVariants({ size: 'lg', variant: 'outline' })} to="/explore">
              {t('landing.exploreHoods')}
            </Link>
          </div>
        </div>
        <RoadTimeline />
      </section>

      <section className="border-y bg-card">
        <div className={cn(wrap, 'grid gap-10 py-14 lg:grid-cols-[1fr_1.6fr]')}>
          <h2 className={cn(h2, 'max-w-[16ch]')}>{t('landing.moreTitle')}</h2>
          <dl className="divide-y">
            {differences.map((id) => (
              <div key={id} className="py-5 first:pt-0 last:pb-0">
                <dt className="text-lg font-semibold">{t(`landing.${id}.title`)}</dt>
                <dd className="mt-1 max-w-[62ch] text-muted-foreground">{t(`landing.${id}.text`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className={cn(wrap, 'py-14')} aria-labelledby="how-heading">
        <h2 id="how-heading" className={h2}>
          {t('landing.howTitle')}
        </h2>
        <ol className="mt-8 grid gap-x-10 gap-y-6 md:grid-cols-2">
          {steps.map((id, index) => (
            <li key={id} className="flex gap-4">
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="font-semibold">{t(`landing.${id}.title`)}</h3>
                <p className="mt-1 max-w-[52ch] text-muted-foreground">{t(`landing.${id}.text`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y bg-card" aria-labelledby="chi-heading">
        <div className={cn(wrap, 'grid gap-10 py-14 lg:grid-cols-2 lg:gap-16')}>
          <div>
            <h2 id="chi-heading" className={h2}>
              {t('landing.chiTitle')}
            </h2>
            <p className="mt-4 max-w-[56ch] text-muted-foreground">
              {t('landing.chiText')}
            </p>
            <p className="mt-4 max-w-[56ch] text-sm text-muted-foreground">
              {t('landing.chiNote')}
            </p>
          </div>
          <ul className="space-y-3" aria-label={t('landing.chiWeights')}>
            {weights.map(([id, weight]) => (
              <li key={id}>
                <div className="flex justify-between text-sm font-medium">
                  <span>{t(`landing.${id}`)}</span>
                  <span>{weight}%</span>
                </div>
                <div aria-hidden className="mt-1 h-2 rounded-sm bg-secondary">
                  <div className="h-full rounded-sm bg-primary" style={{ width: `${(weight / 25) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={cn(wrap, 'grid gap-10 py-14 lg:grid-cols-[1fr_1.6fr]')} aria-labelledby="community-heading">
        <h2 id="community-heading" className={cn(h2, 'max-w-[16ch]')}>
          {t('landing.neighboursTitle')}
        </h2>
        <ul className="max-w-[62ch] space-y-3 text-muted-foreground">
          {(['n1', 'n2', 'n3', 'n4'] as const).map((id) => (
            <li key={id}>{t(`landing.${id}`)}</li>
          ))}
        </ul>
      </section>

      <section className="bg-primary text-primary-foreground">
        <div className={cn(wrap, 'flex flex-col gap-6 py-12 sm:flex-row sm:items-center sm:justify-between')}>
          <div>
            <h2 className={h2}>{t('landing.standsTitle')}</h2>
            <p className="mt-2 max-w-[60ch] text-primary-foreground/90">{t('landing.standsText')}</p>
          </div>
          {!session && (
            <Link className={cn(buttonVariants({ size: 'lg', variant: 'secondary' }), 'shrink-0')} to="/register">
              {t('common.createAccount')}
            </Link>
          )}
        </div>
      </section>
    </main>
  )
}
