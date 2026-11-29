import { createClient } from '@supabase/supabase-js'
import { parseEnv } from './env'

export const env = parseEnv(import.meta.env)

/** Null until valid environment variables are provided. */
export const supabase = env.ok ? createClient(env.url, env.key) : null
