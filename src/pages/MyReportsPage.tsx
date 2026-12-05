import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { CategoryDisc, StatusChip } from '@/features/issues/IssueBadges'
import { fetchMyIssues, signedPhotoUrls } from '@/features/reports/api'
import { ReportActions } from '@/features/reports/ReportActions'
import { formatDate } from '@/i18n/format'
import { currentLanguage } from '@/i18n'

export function MyReportsPage() {
  const { t } = useTranslation()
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
      <h1 className="text-3xl font-bold tracking-tight">{t('myReports.title')}</h1>
      <p className="mt-2 text-muted-foreground">{t('myReports.onlyYou')}</p>

      {reports.isPending && <p role="status" className="mt-6">{t('myReports.loading')}</p>}
      {reports.isError && (
        <div className="mt-6 space-y-3">
          <Notice tone="error">{t('myReports.loadError')}</Notice>
          <Button variant="outline" onClick={() => reports.refetch()}>
            {t('common.tryAgain')}
          </Button>
        </div>
      )}
      {reports.data?.length === 0 && (
        <div className="mt-6 space-y-3">
          <p>{t('myReports.empty')}</p>
          <Link className={buttonVariants()} to="/report">
            {t('dashboard.reportIssue')}
          </Link>
        </div>
      )}
      {photos.isError && <div className="mt-4"><Notice tone="error">{t('myReports.photosError')}</Notice></div>}
      {reports.data && reports.data.length > 0 && (
        <ul className="m-pop mt-6 space-y-4">
          {reports.data.map((report) => (
            <li key={report.id} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
              {(() => {
                const cover = report.image_paths[0]
                const url = cover ? photos.data?.[cover] : undefined
                return url ? (
                  <img src={url} alt={t('myReports.photoAlt', { n: 1, title: report.title })} className="h-44 w-full object-cover" />
                ) : cover ? (
                  <p className="flex h-44 items-center justify-center bg-secondary text-sm text-muted-foreground">
                    {photos.isPending ? t('myReports.photoLoading') : t('myReports.photoMissing')}
                  </p>
                ) : null
              })()}
              <div className="p-4">
              <div className="flex items-start gap-3">
                <CategoryDisc category={report.category} severity={report.severity} />
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg leading-tight font-semibold">{report.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t('myReports.meta', {
                      category: t(`category.${report.category}`),
                      severity: report.severity === null ? t('severity.notRated') : t('severity.label', { n: report.severity }),
                      date: formatDate(report.created_at, currentLanguage()),
                    })}
                  </p>
                </div>
                <StatusChip status={report.status} className="shrink-0" />
              </div>
              <p className="mt-3 text-sm">{t(`statusNote.${report.status}`)}</p>
              {report.moderation_note && (
                <p className="mt-2 rounded-lg bg-secondary p-3 text-sm">
                  <span className="font-medium">{t('myReports.noteLabel')}</span> {report.moderation_note}
                </p>
              )}
              {report.duplicate_of && <p className="mt-2 text-sm">{t('myReports.duplicate')}</p>}
              {report.place_label && <p className="mt-1 text-sm">{t('myReports.landmark', { place: report.place_label })}</p>}
              {report.description && <p className="mt-2 whitespace-pre-line text-sm">{report.description}</p>}
              <p className="mt-2 text-sm text-muted-foreground">
                {t('myReports.pin', { latitude: report.lat.toFixed(5), longitude: report.lng.toFixed(5) })}
              </p>
              {report.image_paths.length > 1 && (
                <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {report.image_paths.slice(1).map((path, i) => {
                    const url = photos.data?.[path]
                    return (
                      <li key={path}>
                        {url ? (
                          <img src={url} alt={t('myReports.photoAlt', { n: i + 2, title: report.title })} className="aspect-square w-full rounded-lg border object-cover" />
                        ) : (
                          <span className="block text-sm text-muted-foreground">{photos.isPending ? t('myReports.photoLoading') : t('myReports.photoMissing')}</span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
              <ReportActions report={report} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
