import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Eye, History, Gauge, type LucideIcon } from 'lucide-react'
import { ExampleCards } from '@/components/ExampleCards'
import { RoadTimeline } from '@/components/RoadTimeline'
import { buttonVariants } from '@/components/ui/button-variants'
import { useAuth } from '@/features/auth/context'
import { cn } from '@/lib/utils'

const wrap = 'mx-auto w-full max-w-6xl px-4 sm:px-6'
const h2 = 'text-2xl font-bold tracking-tight sm:text-3xl'

const differences = ['d1', 'd2', 'd3'] as const
const differenceIcons: Record<(typeof differences)[number], LucideIcon> = { d1: History, d2: Eye, d3: Gauge }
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
      <section className="relative isolate overflow-hidden">
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[radial-gradient(60rem_30rem_at_85%_-10%,oklch(0.9_0.08_155/0.55),transparent),radial-gradient(40rem_24rem_at_0%_100%,oklch(0.93_0.09_90/0.5),transparent)]"
        />
      <div className={cn(wrap, 'grid items-center gap-12 py-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:py-20')}>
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
        <ExampleCards />
      </div>
      </section>

      <section className="border-y bg-card">
        <div className={cn(wrap, 'py-14')}>
          <h2 className={cn(h2, 'sr-only')}>{t('landing.moreTitle')}</h2>
          <div className="grid gap-5 md:grid-cols-3">
            {differences.map((id) => {
              const Icon = differenceIcons[id]
              return (
                <article key={id} className="lift rounded-2xl border bg-background p-6 shadow-sm">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                    <Icon aria-hidden size={22} />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{t(`landing.${id}.title`)}</h3>
                  <p className="mt-2 text-muted-foreground">{t(`landing.${id}.text`)}</p>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      <section className={cn(wrap, 'grid items-start gap-12 py-14 lg:grid-cols-[1.1fr_0.9fr]')} aria-labelledby="how-heading">
        <div>
        <h2 id="how-heading" className={h2}>
          {t('landing.howTitle')}
        </h2>
        <ol className="mt-8 space-y-6">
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
        </div>
        <RoadTimeline />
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
