import { Link } from 'react-router'

/** A road seen from above: the mark and the name stay together. */
export function Logo() {
  return (
    <Link to="/" className="inline-flex items-center gap-2 font-bold tracking-tight text-primary">
      <svg aria-hidden viewBox="0 0 24 24" className="size-6" focusable="false">
        <rect width="24" height="24" rx="5" className="fill-primary" />
        <path d="M9 22 11 2M15 22 13 2" stroke="white" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        <path d="M12 20v-3M12 13v-3M12 6V4" stroke="oklch(0.83 0.16 90)" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      Drushtikona
    </Link>
  )
}
