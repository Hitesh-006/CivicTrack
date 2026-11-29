import { useQuery } from '@tanstack/react-query'
import { env } from '@/lib/supabase'
import { checkSupabaseAuth } from '@/lib/health'

/** Temporary Phase 1 page. Replaced by the landing page in Phase 3. */
export function FoundationPage() {
  const health = useQuery({
    queryKey: ['health', 'auth'],
    queryFn: () => (env.ok ? checkSupabaseAuth(env.url, env.key) : 'unknown'),
    enabled: env.ok,
  })

  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-neutral-900">
      <h1 className="text-3xl font-semibold text-green-900">CivicTrack</h1>
      <p className="mt-2 text-neutral-600">
        From reporting civic problems to understanding neighbourhood health.
      </p>
      <section className="mt-8 rounded-md border border-neutral-200 p-4">
        <h2 className="font-medium">Setup check</h2>
        {env.ok ? (
          <p className="mt-2" role="status">
            Supabase Auth:{' '}
            <strong>{health.isPending ? 'CHECKING' : (health.data ?? 'unknown').toUpperCase()}</strong>
          </p>
        ) : (
          <>
            <p className="mt-2" role="status">
              Supabase is not configured. Add these to <code>.env.local</code> and restart:
            </p>
            <ul className="mt-2 list-disc pl-5 text-sm text-red-800">
              {env.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  )
}
