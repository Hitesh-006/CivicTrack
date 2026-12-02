import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button, buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/context'
import { fetchIssuesNearby } from '@/features/issues/api'
import { categoryLabels, formatDistance, statusLabels } from '@/features/issues/categories'
import { getProfile } from '@/features/profile/api'
import { fetchMyIssues } from '@/features/reports/api'
import { HOME_RADIUS_M } from '@/lib/config'

const sections = [
  ['Resolved issues', 'Appear once repair verification exists.', 8],
  ['Recurring issues', 'Appear once infrastructure memory exists.', 8],
  ['Civic Health Index', 'Needs verified issues and resident surveys.', 9],
  ['Surveys', 'Monthly neighbourhood surveys are planned.', 9],
] as const

export function DashboardPage() {
  const userId = useAuth().session?.user.id ?? ''
  const profile = useQuery({
    queryKey: ['profile', userId],
    queryFn: () => getProfile(userId),
    enabled: userId !== '',
  })

  const lat = profile.data?.home_lat ?? null
  const lng = profile.data?.home_lng ?? null
  const nearby = useQuery({
    queryKey: ['issues', 'nearby', lat, lng],
    queryFn: () => fetchIssuesNearby(lat!, lng!, HOME_RADIUS_M),
    enabled: lat !== null && lng !== null,
  })

  const mine = useQuery({ queryKey: ['my-issues'], queryFn: fetchMyIssues })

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

      <section className="mt-10" aria-labelledby="nearby-heading">
        <h2 id="nearby-heading" className="text-xl font-semibold">
          Nearby verified issues
        </h2>
        {lat === null ? (
          <p className="mt-2 text-muted-foreground">
            Choose your home locality on the <Link className="underline" to="/explore">map</Link> to see verified issues
            within {HOME_RADIUS_M / 1000} km.
          </p>
        ) : nearby.isPending ? (
          <p role="status" className="mt-2 text-muted-foreground">Loading nearby issues…</p>
        ) : nearby.isError ? (
          <div className="mt-2"><Notice tone="error">Could not load nearby issues.</Notice></div>
        ) : nearby.data.length === 0 ? (
          <p className="mt-2 text-muted-foreground">
            No verified issues within {HOME_RADIUS_M / 1000} km of your home locality yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y rounded-md border bg-card">
            {nearby.data.map((issue) => (
              <li key={issue.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:justify-between">
                <span className="font-medium">{issue.title}</span>
                <span className="text-sm text-muted-foreground">
                  {categoryLabels[issue.category]}, {statusLabels[issue.status]}, {formatDistance(issue.distance_m)} away
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10" aria-labelledby="mine-heading">
        <h2 id="mine-heading" className="text-xl font-semibold">
          Your reports
        </h2>
        {mine.isPending ? (
          <p role="status" className="mt-2 text-muted-foreground">Loading your reports…</p>
        ) : mine.isError ? (
          <div className="mt-2"><Notice tone="error">Could not load your reports.</Notice></div>
        ) : mine.data.length === 0 ? (
          <p className="mt-2 text-muted-foreground">You haven’t sent any reports yet.</p>
        ) : (
          <>
            <ul className="mt-3 divide-y rounded-md border bg-card">
              {mine.data.slice(0, 3).map((report) => (
                <li key={report.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:justify-between">
                  <span className="font-medium">{report.title}</span>
                  <span className="text-sm text-muted-foreground">{statusLabels[report.status]}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm">
              <Link className="underline" to="/my-reports">See all {mine.data.length} of your reports</Link>
            </p>
          </>
        )}
      </section>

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
