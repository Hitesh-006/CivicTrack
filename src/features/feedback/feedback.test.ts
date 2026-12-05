import { describe, expect, it } from 'vitest'
import { classify, SLOW_MS } from '@/features/status/checks'
import { PAGE_PATTERN, readPrefill } from './api'

const ID = '11111111-1111-4111-8111-111111111111'

describe('feedback links', () => {
  it('fills in a wrong-number report from the issue page', () => {
    const p = readPrefill(new URLSearchParams({ kind: 'wrong_channel', channel: ID, issue: ID, from: `/issues/${ID}`, about: 'GBA (WhatsApp 94806 85700)' }))
    expect(p).toEqual({ kind: 'wrong_channel', channel: ID, issue: ID, page: `/issues/${ID}`, about: 'GBA (WhatsApp 94806 85700)' })
  })
  it('drops anything that could point elsewhere or is not a known value', () => {
    const p = readPrefill(new URLSearchParams({ kind: 'rant', channel: 'x', issue: '1', from: 'https://evil.example/x' }))
    expect(p).toEqual({ kind: null, channel: null, issue: null, page: null, about: null })
    expect(readPrefill(new URLSearchParams({ from: '//evil.example' })).page).toBeNull()
    expect(PAGE_PATTERN.test('/wards/GBA2025-Central-12')).toBe(true)
    expect(PAGE_PATTERN.test('/issues/a?b=<script>')).toBe(false)
  })
})

describe('status checks', () => {
  it('calls a service slow above the limit and down when it did not answer', () => {
    expect(classify(120, true)).toBe('ok')
    expect(classify(SLOW_MS + 1, true)).toBe('slow')
    expect(classify(50, false)).toBe('down')
  })
})
