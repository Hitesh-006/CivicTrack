import { describe, expect, it, vi } from 'vitest'
// @ts-expect-error plain JavaScript module
import { cleanup } from './cleanup-orphans.mjs'

function fake(pages: string[][]) {
  const removed: string[][] = []
  let call = 0
  const supabase = {
    rpc: vi.fn(async () => ({ data: (pages[call++] ?? []).map((name) => ({ name, created_at: '2026-12-01T00:00:00Z' })), error: null })),
    storage: { from: () => ({ remove: vi.fn(async (names: string[]) => { removed.push(names); return { error: null } }) }) },
  }
  return { supabase, removed }
}

describe('orphan photo cleanup', () => {
  it('deletes listed photos in batches of 100 through the Storage API', async () => {
    const names = Array.from({ length: 250 }, (_, i) => `u/${i}.jpg`)
    const { supabase, removed } = fake([names])
    expect(await cleanup(supabase, { log: () => undefined })).toBe(250)
    expect(removed.map((b) => b.length)).toEqual([100, 100, 50])
    expect(supabase.rpc).toHaveBeenCalledWith('orphan_photos', { p_limit: 500 })
  })
  it('only reports in a dry run', async () => {
    const { supabase, removed } = fake([['a.jpg', 'b.jpg']])
    expect(await cleanup(supabase, { dryRun: true, log: () => undefined })).toBe(2)
    expect(removed).toEqual([])
  })
  it('stops with a clear error when listing fails', async () => {
    const supabase = { rpc: async () => ({ data: null, error: { message: 'permission denied' } }), storage: { from: () => ({}) } }
    await expect(cleanup(supabase, { log: () => undefined })).rejects.toThrow('Listing orphan photos failed: permission denied')
  })
})
