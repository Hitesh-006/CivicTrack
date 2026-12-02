import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <Link className="mt-4 inline-block text-green-800 underline" to="/">
        Back to home
      </Link>
    </main>
  )
}
