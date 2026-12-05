import { env, requireSupabase } from '@/lib/supabase'

export type CheckId = 'database' | 'signin' | 'photos' | 'map'
export type CheckState = 'ok' | 'slow' | 'down' | 'off'
export type CheckResult = { id: CheckId; state: CheckState; ms: number | null }

/** Above this, a service counts as slow. */
export const SLOW_MS = 1500
const TIMEOUT_MS = 8000

export function classify(ms: number, ok: boolean): CheckState {
  if (!ok) return 'down'
  return ms > SLOW_MS ? 'slow' : 'ok'
}

/** Times one request; any answer below 500 counts as "the service answered". Network errors and timeouts are "down". */
async function timed(id: CheckId, run: (signal: AbortSignal) => Promise<boolean>): Promise<CheckResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const start = performance.now()
  try {
    const ok = await run(controller.signal)
    const ms = Math.round(performance.now() - start)
    return { id, state: classify(ms, ok), ms }
  } catch {
    return { id, state: 'down', ms: null }
  } finally {
    clearTimeout(timer)
  }
}

const answered = (res: Response) => res.status < 500

/** Runs every check from this browser, at the same time. Results describe right now, from here. */
export async function runChecks(): Promise<CheckResult[]> {
  if (!env.ok) return (['database', 'signin', 'photos', 'map'] as const).map((id) => ({ id, state: 'off', ms: null }))
  const { url, key, geoapifyKey } = env
  const headers = { apikey: key }
  return Promise.all([
    timed('database', async (signal) => {
      const { error } = await requireSupabase().rpc('system_status').abortSignal(signal)
      return !error
    }),
    timed('signin', async (signal) => (await fetch(`${url}/auth/v1/health`, { headers, signal })).ok),
    timed('photos', async (signal) => answered(await fetch(`${url}/storage/v1/bucket`, { headers: { ...headers, Authorization: `Bearer ${key}` }, signal }))),
    geoapifyKey
      ? timed('map', async (signal) =>
          (await fetch(`https://maps.geoapify.com/v1/tile/osm-bright/1/1/0.png?apiKey=${encodeURIComponent(geoapifyKey)}`, { signal })).ok,
        )
      : Promise.resolve<CheckResult>({ id: 'map', state: 'off', ms: null }),
  ])
}

export async function fetchSystemStatus() {
  const { data, error } = await requireSupabase().rpc('system_status')
  if (error) throw error
  return data[0]!
}

export const buildTime = (): string | null => (typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : null)
