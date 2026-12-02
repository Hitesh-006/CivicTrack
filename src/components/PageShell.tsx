import type { ReactNode } from 'react'

export function PageShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main id="main" className="mx-auto w-full max-w-md px-4 py-10">
      <h1 className="m-title text-2xl font-semibold">{title}</h1>
      <div className="m-form mt-6 space-y-4">{children}</div>
    </main>
  )
}
