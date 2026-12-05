import { describe, expect, it } from 'vitest'
import { wardCorporation, wardLabel, wardName } from './api'

const ward = {
  name: 'Ashokanagar', number: 25, corporation: 'Bengaluru Central', city: 'Bengaluru',
  name_local: 'ಅಶೋಕನಗರ', corporation_local: 'ಬೆಂಗಳೂರು ಕೇಂದ್ರ', local_lang: 'kn',
}
const t = ((key: string, values?: { name: string; n: number }) => (key === 'wards.label' ? `${values!.name} (ward ${values!.n})` : key)) as never

describe('ward names', () => {
  it('uses the Kannada name when the app is in Kannada, English otherwise', () => {
    expect(wardName(ward, 'kn')).toBe('ಅಶೋಕನಗರ')
    expect(wardName(ward, 'hi')).toBe('Ashokanagar')
    expect(wardCorporation(ward, 'kn')).toBe('ಬೆಂಗಳೂರು ಕೇಂದ್ರ')
    expect(wardCorporation(ward, 'en')).toBe('Bengaluru Central')
  })
  it('adds the ward number when there is one', () => {
    expect(wardLabel(ward, t, 'en')).toBe('Ashokanagar (ward 25)')
    expect(wardLabel({ ...ward, number: null }, t, 'en')).toBe('Ashokanagar')
  })
})
