import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { fetchNotifications, markAllRead } from '@/features/community/api'
import { currentLanguage } from '@/i18n'
import { formatDate } from '@/i18n/format'
import type { AppNotification } from '@/lib/database.types'
import { cn } from '@/lib/utils'

/** Rejected reports, feedback and hidden comments are not public, so they link to the user's own pages; the rest open the issue. */
function target(n: AppNotification) {
  if (n.kind === 'report_rejected') return '/my-reports'
  if (n.kind === 'feedback_answered') return '/feedback'
  if (n.kind === 'comment_hidden' || !n.issue_id) return null
  return `/issues/${n.issue_id}`
}

export function NotificationsPage() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const list = useQuery({ queryKey: ['notifications'], queryFn: fetchNotifications })
  const read = useMutation({
    mutationFn: markAllRead,
    onSuccess: () => client.invalidateQueries({ queryKey: ['unread-count'] }),
  })
  const hasUnread = list.data?.some((n) => n.read_at === null) ?? false

  // Opening the page counts as reading; the list keeps its "new" marks until the next visit.
  useEffect(() => {
    if (hasUnread && read.isIdle) read.mutate()
  }, [hasUnread, read])

  return (
    <main id="main" className="m-fade mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('notifications.title')}</h1>
      {list.isPending && <p className="mt-6" role="status">{t('common.loading')}</p>}
      {list.isError && (
        <div className="mt-6 space-y-3">
          <Notice tone="error">{t('notifications.loadError')}</Notice>
          <Button variant="outline" onClick={() => list.refetch()}>{t('common.tryAgain')}</Button>
        </div>
      )}
      {list.data?.length === 0 && <p className="mt-6 text-muted-foreground">{t('notifications.empty')}</p>}
      {list.data && list.data.length > 0 && (
        <ul className="m-slide mt-6 space-y-2">
          {list.data.map((n) => {
            const to = target(n)
            const text = t(`notifications.kinds.${n.kind}`, { title: n.issue_title ?? '' })
            return (
              <li key={n.id} className={cn('rounded-xl border bg-card px-4 py-3', n.read_at === null && 'border-primary bg-accent')}>
                <p className="text-sm">
                  {n.read_at === null && <span className="mr-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">{t('notifications.new')}</span>}
                  {to ? <Link className="underline" to={to}>{text}</Link> : text}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{formatDate(n.created_at, currentLanguage())}</p>
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}
