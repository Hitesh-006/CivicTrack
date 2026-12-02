import { describe, expect, it } from 'vitest'
import { fitWithin, sniffImageType } from './images'
import { reportSchema } from './schemas'

const valid = {
  category: 'pothole', title: 'Deep pothole near school', description: '', severity: '',
  placeLabel: '', lat: '12.9716', lng: '77.5946',
}

describe('reportSchema', () => {
  it('accepts a minimal report and converts the coordinates', () => {
    const r = reportSchema.parse(valid)
    expect(r).toMatchObject({ lat: 12.9716, lng: 77.5946, severity: null, category: 'pothole' })
  })

  it('trims text and parses severity', () => {
    const r = reportSchema.parse({ ...valid, title: '  Big hole here  ', severity: '4', placeLabel: '  By the bus stop ' })
    expect(r).toMatchObject({ title: 'Big hole here', severity: 4, placeLabel: 'By the bus stop' })
  })

  it.each([
    ['category', { category: '' }],
    ['title', { title: 'abc' }],
    ['title', { title: 'x'.repeat(121) }],
    ['description', { description: 'x'.repeat(2001) }],
    ['placeLabel', { placeLabel: 'a' }],
    ['lat', { lat: '' }],
    ['lat', { lat: '91' }],
    ['lat', { lat: 'north' }],
    ['lng', { lng: '181' }],
    ['severity', { severity: '9' }],
  ])('rejects a bad %s', (field, change) => {
    const result = reportSchema.safeParse({ ...valid, ...change })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path[0]).toBe(field)
  })
})

describe('image helpers', () => {
  it('recognises photo formats by their signature, not their name', () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg')
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10]))).toBe('png')
    expect(sniffImageType(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp')
    expect(sniffImageType(new TextEncoder().encode('<svg xmlns='))).toBeNull()
    expect(sniffImageType(new TextEncoder().encode('GIF89a'))).toBeNull()
    expect(sniffImageType(new Uint8Array())).toBeNull()
  })

  it('shrinks large photos and leaves small ones alone', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 })
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 })
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 })
    expect(fitWithin(10_000, 1, 1600).height).toBe(1)
  })
})
