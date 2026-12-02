import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button, buttonVariants } from '@/components/ui/button'
import { categoryLabels, severityLabel, statusLabels, statusNote } from '@/features/issues/categories'
import { fetchMyIssues, signedPhotoUrls } from '@/features/reports/api'

export function MyReportsPage() {
  const reports = useQuery({ queryKey: ['my-issues'], queryFn: fetchMyIssues })
  const paths = reports.data?.flatMap((r) => r.image_paths) ?? []
  const photos = useQuery({
    queryKey: ['my-issue-photos', paths],
    queryFn: () => signedPhotoUrls(paths),
    enabled: paths.length > 0,
    staleTime: 5 * 60_000,
  })

  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">My reports</h1>
      <p className="mt-2 text-muted-foreground">Only you can see this page.</p>

      {reports.isPending && <p role="status" className="mt-6">Loading your reports…</p>}
      {reports.isError && (
        <div className="mt-6 space-y-3">
          <Notice tone="error">Could not load your reports.</Notice>
          <Button variant="outline" onClick={() => reports.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {reports.data?.length === 0 && (
        <div className="mt-6 space-y-3">
          <p>You haven’t reported anything yet.</p>
          <Link className={buttonVariants()} to="/report">
            Report an issue
          </Link>
        </div>
      )}
      {photos.isError && <div className="mt-4"><Notice tone="error">Could not load your photos.</Notice></div>}
      {reports.data && reports.data.length > 0 && (
        <ul className="mt-6 space-y-4">
          {reports.data.map((report) => (
            <li key={report.id} className="rounded-md border bg-card p-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                <h2 className="text-lg font-semibold">{report.title}</h2>
                <span className="text-sm font-medium">{statusLabels[report.status]}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{statusNote[report.status]}</p>
              <p className="mt-2 text-sm">
                {categoryLabels[report.category]} · Severity {severityLabel(report.severity)} · Sent{' '}
                {new Date(report.created_at).toLocaleDateString()}
              </p>
              {report.place_label && <p className="mt-1 text-sm">Landmark: {report.place_label}</p>}
              {report.description && <p className="mt-2 whitespace-pre-line text-sm">{report.description}</p>}
              <p className="mt-2 text-sm text-muted-foreground">
                Pin: {report.lat.toFixed(5)}, {report.lng.toFixed(5)}
              </p>
              {report.image_paths.length > 0 && (
                <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {report.image_paths.map((path, i) => {
                    const url = photos.data?.[path]
                    return (
                      <li key={path}>
                        {url ? (
                          <img src={url} alt={`Photo ${i + 1} of ${report.title}`} className="aspect-square w-full rounded-md border object-cover" />
                        ) : (
                          <span className="block text-sm text-muted-foreground">{photos.isPending ? 'Loading photo…' : 'Photo unavailable'}</span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
