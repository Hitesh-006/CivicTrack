import { describe, expect, it } from 'vitest'
import { categories, categoryLabels, formatDistance, severityColor, severityLabel } from './categories'

describe('issue labels', () => {
  it('has a label for every category', () => {
    expect(categories).toHaveLength(Object.keys(categoryLabels).length)
    expect(categories.every((c) => categoryLabels[c].length > 0)).toBe(true)
  })

  it('formats distances', () => {
    expect(formatDistance(498)).toBe('500 m')
    expect(formatDistance(1530)).toBe('1.5 km')
  })

  it('handles unrated severity', () => {
    expect(severityLabel(null)).toBe('Not yet rated')
    expect(severityLabel(4)).toBe('4 of 5')
    expect(severityColor(null)).not.toBe(severityColor(5))
    expect(new Set([1, 2, 3, 4, 5].map(severityColor)).size).toBe(5)
  })
})
