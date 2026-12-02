import { describe, expect, it } from 'vitest'
import { categories, formatDistance, severityColor } from './categories'

describe('categories', () => {
  it('lists each category once', () => {
    expect(new Set(categories).size).toBe(categories.length)
    expect(categories).toHaveLength(11)
  })

  it('formats distances with the given units', () => {
    const units = { m: 'm', km: 'km' }
    expect(formatDistance(498, units)).toBe('500 m')
    expect(formatDistance(1530, units)).toBe('1.5 km')
    expect(formatDistance(1530, { m: 'ಮೀ', km: 'ಕಿಮೀ' })).toBe('1.5 ಕಿಮೀ')
  })

  it('gives each severity its own colour and unrated its own grey', () => {
    expect(severityColor(null)).not.toBe(severityColor(5))
    expect(new Set([1, 2, 3, 4, 5].map(severityColor)).size).toBe(5)
  })
})
