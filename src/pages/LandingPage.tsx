import { Link } from 'react-router'
import { RoadTimeline } from '@/components/RoadTimeline'
import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { cn } from '@/lib/utils'

const wrap = 'mx-auto w-full max-w-6xl px-4 sm:px-6'
const h2 = 'text-2xl font-bold tracking-tight sm:text-3xl'

const differences = [
  {
    title: 'Infrastructure memory',
    text: 'Each road stretch keeps its history: reports, repairs, evidence and when the damage came back. A returning problem is shown as a recurrence, not as a fresh complaint.',
  },
  {
    title: 'Verified resolution',
    text: 'A repair is not marked resolved on someone’s say-so. After-repair evidence is added, and residents confirm or dispute it. A disputed repair goes back for investigation.',
  },
  {
    title: 'Civic Health Index',
    text: 'Each locality gets a transparent score from 0 to 100 built from verified issues, resolution and resident surveys, with its data freshness and confidence shown.',
  },
]

const steps = [
  ['Report', 'Add a photo, a category and a pin on the map. We ask for a neighbourhood, not your home address.'],
  ['Review', 'Moderators check the report. Approval means it met CivicTrack’s standards, not that a municipality has acknowledged it. Urgent hazards are reviewed first.'],
  ['Repair evidence', 'When a repair is claimed, after-repair evidence is attached to the issue.'],
  ['Resident check', 'Neighbours confirm the repair or dispute it. Disputes reopen the issue.'],
  ['History kept', 'The full timeline stays on record. If the same problem returns, it is linked to the original.'],
]

const weights = [
  ['Road condition', 25],
  ['Cleanliness and waste', 20],
  ['Drainage', 15],
  ['Streetlights', 15],
  ['Issue resolution', 15],
  ['Resident satisfaction', 10],
] as const

export function LandingPage() {
  const { session } = useAuth()

  return (
    <main id="main">
      <section className={cn(wrap, 'grid items-start gap-12 py-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:py-20')}>
        <div>
          <h1 className="max-w-[18ch] text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            A repair isn’t finished until residents say it is.
          </h1>
          <p className="mt-6 max-w-[56ch] text-lg text-muted-foreground">
            CivicTrack is a community platform for reporting potholes, garbage, drains and streetlights, and for keeping
            their history, so repeat damage and false “resolved” claims are easy to see. It starts with Bengaluru.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {session ? (
              <Link className={buttonVariants({ size: 'lg' })} to="/dashboard">
                Open your dashboard
              </Link>
            ) : (
              <Link className={buttonVariants({ size: 'lg' })} to="/register">
                Create an account
              </Link>
            )}
            <Link className={buttonVariants({ size: 'lg', variant: 'outline' })} to="/explore">
              Explore neighbourhoods
            </Link>
          </div>
        </div>
        <RoadTimeline />
      </section>

      <section className="border-y bg-card">
        <div className={cn(wrap, 'grid gap-10 py-14 lg:grid-cols-[1fr_1.6fr]')}>
          <h2 className={cn(h2, 'max-w-[16ch]')}>More than a complaint box</h2>
          <dl className="divide-y">
            {differences.map((item) => (
              <div key={item.title} className="py-5 first:pt-0 last:pb-0">
                <dt className="text-lg font-semibold">{item.title}</dt>
                <dd className="mt-1 max-w-[62ch] text-muted-foreground">{item.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className={cn(wrap, 'py-14')} aria-labelledby="how-heading">
        <h2 id="how-heading" className={h2}>
          How it works
        </h2>
        <ol className="mt-8 grid gap-x-10 gap-y-6 md:grid-cols-2">
          {steps.map(([title, text], index) => (
            <li key={title} className="flex gap-4">
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 max-w-[52ch] text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y bg-card" aria-labelledby="chi-heading">
        <div className={cn(wrap, 'grid gap-10 py-14 lg:grid-cols-2 lg:gap-16')}>
          <div>
            <h2 id="chi-heading" className={h2}>
              A neighbourhood score you can inspect
            </h2>
            <p className="mt-4 max-w-[56ch] text-muted-foreground">
              The Civic Health Index combines six parts into one number from 0 to 100. Reporting more problems does not
              lower a score by itself, and a locality with too little data shows “insufficient data” instead of a guess.
            </p>
            <p className="mt-4 max-w-[56ch] text-sm text-muted-foreground">
              These weights are our starting proposal, not a proven measure. They are configurable and will be documented
              in full.
            </p>
          </div>
          <ul className="space-y-3" aria-label="Initial Civic Health Index weights">
            {weights.map(([label, weight]) => (
              <li key={label}>
                <div className="flex justify-between text-sm font-medium">
                  <span>{label}</span>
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
          Built for neighbours
        </h2>
        <ul className="max-w-[62ch] space-y-3 text-muted-foreground">
          <li>Support an approved issue once per account, comment, and report content that doesn’t belong.</li>
          <li>Confirm a repair or dispute a false one.</li>
          <li>Share an issue with the responsible authority through its public contact or complaint links.</li>
          <li>No Aadhaar or government ID is needed. Phone numbers, emails and home addresses are never shown publicly.</li>
        </ul>
      </section>

      <section className="bg-primary text-primary-foreground">
        <div className={cn(wrap, 'flex flex-col gap-6 py-12 sm:flex-row sm:items-center sm:justify-between')}>
          <div>
            <h2 className={h2}>Where CivicTrack stands</h2>
            <p className="mt-2 max-w-[60ch] text-primary-foreground/90">
              Accounts and profiles work today. Reporting, maps, verification and scoring are being built in stages.
            </p>
          </div>
          {!session && (
            <Link className={cn(buttonVariants({ size: 'lg', variant: 'secondary' }), 'shrink-0')} to="/register">
              Create an account
            </Link>
          )}
        </div>
      </section>
    </main>
  )
}
