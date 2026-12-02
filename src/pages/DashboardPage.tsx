import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button, buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { getProfile } from '@/features/profile/api'

const sections = [
  ['Active verified issues', 'Appear once issue reporting and moderation exist.', 5],
  ['Recently reported issues', 'Appear once issue reporting and moderation exist.', 5],
  ['Resolved issues', 'Appear once repair verification exists.', 8],
  ['Recurring issues', 'Appear once infrastructure memory exists.', 8],
  ['Civic Health Index', 'Needs verified issues and resident surveys.', 9],
  ['Surveys', 'Monthly neighbourhood surveys are planned.', 9],
  ['Your reports', 'Appear once you can submit reports.', 5],
] as const

export function DashboardPage() {
  const userId = useAuth().session?.user.id ?? ''
  const profile = useQuery({
    queryKey: ['profile', userId],
    queryFn: () => getProfile(userId),
    enabled: userId !== '',
  })

  return (
    <main id="main" className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">
        {profile.data ? `Welcome, ${profile.data.display_name}` : 'Welcome'}
      </h1>
      {profile.isPending && <p role="status" className="mt-2 text-muted-foreground">Loading your profile…</p>}
      {profile.isError && (
        <div className="mt-4 space-y-3">
          <Notice tone="error">Could not load your profile.</Notice>
          <Button variant="outline" onClick={() => profile.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {profile.data && (
        <p className="mt-2 text-muted-foreground">
          {profile.data.home_locality_text ? (
            <>
              Home locality: {profile.data.home_locality_text}. It is not yet matched to a verified locality.
            </>
          ) : (
            <>
              You haven’t set a home locality. <Link className="underline" to="/profile">Add one in your profile.</Link>
            </>
          )}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <Link className={buttonVariants()} to="/report">
          Report an issue
        </Link>
        <Link className={buttonVariants({ variant: 'outline' })} to="/explore">
          Explore the map
        </Link>
      </div>

      <section className="mt-10" aria-labelledby="hood-heading">
        <h2 id="hood-heading" className="text-xl font-semibold">
          Your neighbourhood
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Nothing is shown here until real data exists. These sections fill in as each feature is built.
        </p>
        <ul className="mt-4 divide-y rounded-md border bg-card">
          {sections.map(([title, note, phase]) => (
            <li key={title} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between">
              <span className="font-medium">{title}</span>
              <span className="text-sm text-muted-foreground">
                {note} Phase {phase}.
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
