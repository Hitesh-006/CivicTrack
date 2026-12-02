import { Link } from 'react-router'
import { buttonVariants } from '@/components/ui/button'

type Props = { title: string; phase: number; summary: string }

/** Honest placeholder for a section that is not built yet. */
export function PlannedPage({ title, phase, summary }: Props) {
  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="mt-3 text-muted-foreground">{summary}</p>
      <p className="mt-3 rounded-md border bg-card p-3 text-sm">
        This section is not available yet. It is planned for phase {phase} of the build.
      </p>
      <Link className={`${buttonVariants({ variant: 'outline' })} mt-6`} to="/">
        Back to home
      </Link>
    </main>
  )
}
