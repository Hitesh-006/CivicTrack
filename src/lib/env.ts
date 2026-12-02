import { z } from 'zod'

/** True for keys that bypass Row Level Security and must never reach a browser. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true
  const payload = key.split('.')[1]
  if (!payload) return false
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(base64)) as { role?: unknown }).role === 'service_role'
  } catch {
    return false
  }
}

const schema = z.object({
  VITE_SUPABASE_URL: z.url({
    protocol: /^https?$/,
    error: 'VITE_SUPABASE_URL must be a full URL',
  }),
  VITE_SUPABASE_PUBLISHABLE_KEY: z
    .string({ error: 'VITE_SUPABASE_PUBLISHABLE_KEY is missing' })
    .min(1, 'VITE_SUPABASE_PUBLISHABLE_KEY is empty')
    .refine((key) => !isSecretKey(key), 'A secret/service-role key must never be used here'),
  // Optional: without it the map and place search show a setup message.
  VITE_GEOAPIFY_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((key) => key || null),
  // Optional: Cloudflare Turnstile site key (public by design). The secret goes only in the Supabase dashboard.
  VITE_TURNSTILE_SITE_KEY: z
    .string()
    .trim()
    .optional()
    .transform((key) => key || null),
})

export type EnvResult =
  | { ok: true; url: string; key: string; geoapifyKey: string | null; turnstileKey: string | null }
  | { ok: false; errors: string[] }

export function parseEnv(source: Record<string, unknown>): EnvResult {
  const result = schema.safeParse(source)
  if (!result.success) {
    return { ok: false, errors: result.error.issues.map((issue) => issue.message) }
  }
  return {
    ok: true,
    url: result.data.VITE_SUPABASE_URL,
    key: result.data.VITE_SUPABASE_PUBLISHABLE_KEY,
    geoapifyKey: result.data.VITE_GEOAPIFY_API_KEY,
    turnstileKey: result.data.VITE_TURNSTILE_SITE_KEY,
  }
}
