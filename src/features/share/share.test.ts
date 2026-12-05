import { describe, expect, it } from 'vitest'
import { matchesArea } from '@/features/areas/api'
import { wrapLines } from './card'
import { fileSlug, whatsappUrl } from './share'

// Every character is 10 units wide.
const measure = (s: string) => s.length * 10

describe('card text wrapping', () => {
  it('breaks between words and keeps everything when it fits', () => {
    expect(wrapLines('Deep pothole near the bus stop', 120, 3, measure)).toEqual(['Deep pothole', 'near the bus', 'stop'])
  })
  it('ends the last line with an ellipsis when text is cut', () => {
    const lines = wrapLines('one two three four five six seven', 90, 2, measure)
    expect(lines).toHaveLength(2)
    expect(lines[1]!.endsWith('…')).toBe(true)
    expect(lines.every((l) => measure(l) <= 90)).toBe(true)
  })
  it('cuts a single word that is too long for the line', () => {
    expect(wrapLines('Abcdefghijklmnop', 50, 2, measure)).toEqual(['Abcde', 'Fghi…'.replace('F', 'f')])
  })
  it('returns nothing for empty text', () => {
    expect(wrapLines('   ', 100, 2, measure)).toEqual([])
  })
})

describe('sharing', () => {
  it('builds a WhatsApp link with the text encoded', () => {
    expect(whatsappUrl('Pothole: 7 days\nhttps://x.in/i?a=1&b=2')).toBe(
      'https://wa.me/?text=Pothole%3A%207%20days%0Ahttps%3A%2F%2Fx.in%2Fi%3Fa%3D1%26b%3D2',
    )
  })
  it('makes safe file names in any script', () => {
    expect(fileSlug('Deep pothole / near "stop"')).toBe('Deep-pothole-near-stop')
    expect(fileSlug('ಶಿವಾಜಿನಗರ (ವಾರ್ಡ್ 12)')).toBe('ಶಿವಾಜಿನಗರ-ವಾರ್ಡ್-12')
    expect(fileSlug('///')).toBe('drushtikona')
  })
})

describe('report card search', () => {
  const ward = {
    kind: 'ward' as const, code: 'GBA2025-Central-12', number: 12, name: 'Shivajinagar', name_local: 'ಶಿವಾಜಿನಗರ',
    parent: 'Bengaluru Central', parent_local: 'ಬೆಂಗಳೂರು ಕೇಂದ್ರ', city: 'Bengaluru', state: 'Karnataka', local_lang: 'kn',
  }
  it('finds by English or Kannada name, corporation, or exact ward number', () => {
    expect(matchesArea(ward, 'shivaji')).toBe(true)
    expect(matchesArea(ward, 'ಶಿವಾಜಿ')).toBe(true)
    expect(matchesArea(ward, 'central')).toBe(true)
    expect(matchesArea(ward, '12')).toBe(true)
    expect(matchesArea(ward, '1')).toBe(false)
    expect(matchesArea(ward, 'jayanagar')).toBe(false)
  })
})
