#!/usr/bin/env node
// Deletes photos that were uploaded more than a day ago but never attached to a report or a fix claim
// (for example, the tab was closed before sending). Files must be deleted through the Storage API,
// so this runs outside the database with the server key, nightly from GitHub Actions.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/cleanup-orphans.mjs [--dry-run]
import { createClient } from '@supabase/supabase-js'

export async function cleanup(supabase, { dryRun = false, log = console.log, maxRounds = 20 } = {}) {
  let removed = 0
  for (let round = 0; round < maxRounds; round++) {
    const { data, error } = await supabase.rpc('orphan_photos', { p_limit: 500 })
    if (error) throw new Error(`Listing orphan photos failed: ${error.message}`)
    if (!data || data.length === 0) break
    const names = data.map((row) => row.name)
    if (dryRun) {
      log(`Would delete ${names.length} photo(s), oldest ${data[0].created_at}`)
      return names.length
    }
    for (let i = 0; i < names.length; i += 100) {
      const batch = names.slice(i, i + 100)
      const { error: removeError } = await supabase.storage.from('issue-images').remove(batch)
      if (removeError) throw new Error(`Deleting photos failed: ${removeError.message}`)
      removed += batch.length
    }
    if (data.length < 500) break
  }
  log(`Deleted ${removed} orphan photo(s).`)
  return removed
}

if (process.argv[1]?.endsWith('cleanup-orphans.mjs')) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.log('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set; nothing to do. See README, "Nightly photo cleanup".')
    process.exit(0)
  }
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  cleanup(supabase, { dryRun: process.argv.includes('--dry-run') }).catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
