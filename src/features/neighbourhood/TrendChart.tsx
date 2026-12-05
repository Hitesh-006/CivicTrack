import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { currentLanguage } from '@/i18n'
import type { TrendMonth } from '@/lib/database.types'

// Validated for colour-vision differences against the white card surface.
const SERIES = [
  { key: 'reported', color: '#3b6fd0' },
  { key: 'resolved', color: '#2f9e6e' },
] as const

const H = 220
const PAD = { top: 16, right: 8, bottom: 28, left: 32 }

function monthLabel(month: string, lang: string) {
  return new Intl.DateTimeFormat(lang, { month: 'short', timeZone: 'UTC' }).format(new Date(`${month}T00:00:00Z`))
}

/** Reports published and fixes confirmed per month, as grouped bars, with a table view. */
export function TrendChart({ months }: { months: TrendMonth[] }) {
  const { t } = useTranslation()
  const lang = currentLanguage()
  const [hover, setHover] = useState<number | null>(null)
  // Drawn at the real width so labels keep their size on phones.
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(560)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry!.contentRect.width))))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const max = Math.max(1, ...months.flatMap((m) => [m.reported, m.resolved]))
  const step = max <= 5 ? 1 : Math.ceil(max / 4)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step)
  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const group = plotW / months.length
  const bar = Math.min(18, (group - 14) / 2)
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH

  return (
    <figure className="space-y-2">
      <ul className="flex flex-wrap gap-4 text-sm" aria-label={t('neighbourhood.trend.legend')}>
        {SERIES.map((s) => (
          <li key={s.key} className="inline-flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-sm" style={{ background: s.color }} />
            {t(`neighbourhood.trend.${s.key}`)}
          </li>
        ))}
      </ul>
      <div className="relative" ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full" role="img" aria-label={t('neighbourhood.trend.alt')}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity={v === 0 ? 0.35 : 0.1} />
              <text x={PAD.left - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">{v}</text>
            </g>
          ))}
          {months.map((m, i) => {
            const x0 = PAD.left + i * group + (group - (bar * 2 + 2)) / 2
            return (
              <g key={m.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={PAD.left + i * group} y={PAD.top} width={group} height={plotH} fill="transparent" />
                {SERIES.map((s, j) => {
                  const v = m[s.key]
                  const h = (v / top) * plotH
                  return v > 0 ? (
                    <path
                      key={s.key}
                      fill={s.color}
                      opacity={hover === null || hover === i ? 1 : 0.45}
                      d={roundedTop(x0 + j * (bar + 2), y(v), bar, h, Math.min(4, h))}
                    />
                  ) : null
                })}
                <text x={PAD.left + i * group + group / 2} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                  {monthLabel(m.month, lang)}
                </text>
              </g>
            )
          })}
        </svg>
        {hover !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 rounded-md border bg-card px-2.5 py-1.5 text-xs shadow-sm"
            style={{ left: `${Math.min(75, ((PAD.left + hover * group) / W) * 100)}%` }}
          >
            <p className="font-medium">{monthLabel(months[hover]!.month, lang)}</p>
            {SERIES.map((s) => (
              <p key={s.key} className="flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-sm" style={{ background: s.color }} />
                {t(`neighbourhood.trend.${s.key}`)}: {months[hover]![s.key]}
              </p>
            ))}
          </div>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer underline">{t('neighbourhood.trend.table')}</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr className="border-b">
              <th className="py-1 font-medium">{t('neighbourhood.trend.month')}</th>
              <th className="py-1 font-medium">{t('neighbourhood.trend.reported')}</th>
              <th className="py-1 font-medium">{t('neighbourhood.trend.resolved')}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="border-b last:border-0">
                <td className="py-1">{monthLabel(m.month, lang)}</td>
                <td className="py-1">{m.reported}</td>
                <td className="py-1">{m.resolved}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}

/** A bar anchored to the baseline with only its top corners rounded. */
function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}
