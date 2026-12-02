type Tone = 'open' | 'fixed' | 'again'

const events: { date: string; title: string; detail: string; tone: Tone }[] = [
  { date: '12 Jan', title: 'Pothole reported', detail: 'Photo and map pin sent in. Moderators approve it.', tone: 'open' },
  { date: '20 Feb', title: 'Repair recorded', detail: 'After-repair photo added. Residents are asked to check it.', tone: 'fixed' },
  { date: '27 Feb', title: 'Residents confirm', detail: 'Enough confirmations: the issue is marked resolved.', tone: 'fixed' },
  { date: '18 Mar', title: 'Damage appears again', detail: 'Same stretch of road, same kind of damage.', tone: 'again' },
  { date: '2 Apr', title: 'Another resident reports it', detail: 'Logged as a recurrence of the first issue, not as a new one.', tone: 'again' },
]

const dot: Record<Tone, string> = {
  open: 'bg-amber-400',
  fixed: 'bg-emerald-500',
  again: 'bg-red-500',
}

/** A road seen from above, with one stretch's history alongside. Illustrative, not real data. */
export function RoadTimeline() {
  return (
    <figure>
      <figcaption className="mb-4 text-sm font-medium">
        Example: the history of one road segment
        <span className="block font-normal text-muted-foreground">
          Illustration of how CivicTrack will record a repeat problem. Not real reports.
        </span>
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
        <ol className="space-y-6">
          {events.map((event) => (
            <li key={event.date + event.title} className="relative pl-14">
              <span
                aria-hidden
                className={`absolute left-[18px] top-1.5 size-4 -translate-x-1/2 rounded-full border-2 border-white ${dot[event.tone]}`}
              />
              <p className="text-sm text-muted-foreground">{event.date}</p>
              <p className="font-semibold">{event.title}</p>
              <p className="text-sm text-muted-foreground">{event.detail}</p>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  )
}
