import { useTranslation } from 'react-i18next'
import { categoryIcons } from '@/features/map/categoryIcons'
import { severityColor } from '@/features/issues/categories'
import type { IssueCategory, IssueStatus } from '@/lib/database.types'
import { cn } from '@/lib/utils'

const tones: Record<IssueStatus, string> = {
  PENDING_REVIEW: 'bg-amber-100 text-amber-900',
  APPROVED: 'bg-blue-100 text-blue-900',
  REJECTED: 'bg-zinc-200 text-zinc-800',
  IN_PROGRESS: 'bg-sky-100 text-sky-900',
  RESOLUTION_PENDING_VERIFICATION: 'bg-violet-100 text-violet-900',
  RESOLVED: 'bg-emerald-100 text-emerald-900',
  RECURRING: 'bg-red-100 text-red-900',
}

/** The status as a small coloured label. The words carry the meaning; the colour only helps scanning. */
export function StatusChip({ status, className }: { status: IssueStatus; className?: string }) {
  const { t } = useTranslation()
  return (
    <span className={cn('inline-block rounded-full px-2.5 py-1 text-xs font-medium', tones[status], className)}>
      {t(`status.${status}`)}
    </span>
  )
}

/** The category symbol on a disc coloured by severity, matching the map markers. */
export function CategoryDisc({ category, severity, size = 40 }: { category: IssueCategory; severity: number | null; size?: number }) {
  const Icon = categoryIcons[category]
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full border-[3px] border-white text-white shadow ring-1 ring-black/10"
      style={{ background: severityColor(severity), width: size, height: size }}
    >
      <Icon size={Math.round(size * 0.47)} strokeWidth={2.25} />
    </span>
  )
}
