import { useTranslation } from 'react-i18next'

type Tone = 'open' | 'fixed' | 'again'

const events: { id: 'e1' | 'e2' | 'e3' | 'e4' | 'e5'; tone: Tone }[] = [
  { id: 'e1', tone: 'open' },
  { id: 'e2', tone: 'fixed' },
  { id: 'e3', tone: 'fixed' },
  { id: 'e4', tone: 'again' },
  { id: 'e5', tone: 'again' },
]

const dot: Record<Tone, string> = {
  open: 'bg-amber-400',
  fixed: 'bg-emerald-500',
  again: 'bg-red-500',
}

/** A road seen from above, with one stretch's history alongside. Illustrative, not real data. */
export function RoadTimeline() {
  const { t } = useTranslation()
  return (
    <figure>
      <figcaption className="mb-4 text-sm font-medium">
        {t('timeline.caption')}
        <span className="block font-normal text-muted-foreground">{t('timeline.note')}</span>
      </figcaption>
      <div className="relative">
        <div aria-hidden className="absolute inset-y-0 left-0 w-9 rounded-sm bg-road">
          <div
            className="absolute inset-y-2 left-1/2 w-[3px] -translate-x-1/2"
            style={{
              backgroundImage: 'repeating-linear-gradient(to bottom, var(--marking) 0 12px, transparent 12px 24px)',
            }}
          />
        </div>
        <ol className="reveal-on-scroll space-y-6">
          {events.map((event) => (
            <li key={event.id} className="relative pl-14">
              <span
                aria-hidden
                className={`absolute left-[18px] top-1.5 size-4 -translate-x-1/2 rounded-full border-2 border-white ${dot[event.tone]}`}
              />
              <p className="text-sm text-muted-foreground">{t(`timeline.${event.id}.date`)}</p>
              <p className="font-semibold">{t(`timeline.${event.id}.title`)}</p>
              <p className="text-sm text-muted-foreground">{t(`timeline.${event.id}.detail`)}</p>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  )
}
