import { useTranslation } from 'react-i18next'
import { categories, severityColor } from '@/features/issues/categories'
import { categoryIcons } from './categoryIcons'
import { areaColors } from './areaColors'

/** Explains the marker symbols and colours. Lives under the map so it never covers it. */
export function MapLegend({ mode = 'pins' }: { mode?: 'grid' | 'pins' }) {
  const { t } = useTranslation()
  return (
    <div className="mt-3 space-y-3 rounded-md border bg-card p-3 text-sm">
      {mode === 'grid' && (
        <div>
          <p className="font-medium">{t('areas.legendTitle')}</p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {(['good', 'fair', 'poor', 'few'] as const).map((tone) => (
              <li key={tone} className="flex items-center gap-1.5">
                <span aria-hidden="true" className="inline-block size-4 rounded-sm" style={{ background: areaColors[tone] }} />
                {t(`areas.legend.${tone}`)}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">{t('areas.legendNote')}</p>
        </div>
      )}
      <div>
        <p className="font-medium">{t('legend.severityTitle')}</p>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <li key={n} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-flex size-5 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: severityColor(n) }}
              >
                {n}
              </span>
              {n === 1 ? t('legend.minor') : n === 5 ? t('legend.dangerous') : n}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block size-5 rounded-full" style={{ background: severityColor(null) }} />
            {t('legend.notRated')}
          </li>
        </ul>
      </div>
      <details>
        <summary className="cursor-pointer font-medium">{t('legend.categories')}</summary>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {categories.map((c) => {
            const Icon = categoryIcons[c]
            return (
              <li key={c} className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-flex size-6 items-center justify-center rounded-full bg-slate-700 text-white">
                  <Icon size={14} strokeWidth={2.25} />
                </span>
                {t(`category.${c}`)}
              </li>
            )
          })}
        </ul>
      </details>
    </div>
  )
}
