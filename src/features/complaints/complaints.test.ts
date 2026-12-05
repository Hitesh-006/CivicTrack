import i18next from 'i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import en from '@/i18n/locales/en.json'
import kn from '@/i18n/locales/kn.json'
import type { IssuePlace } from '@/lib/database.types'
import { REFERENCE_PATTERN, todayInIndia } from './api'
import { channelHref, complaintMessage, daysWaiting, displayNumber, placeText } from './message'

const i18n = i18next.createInstance()
beforeAll(async () => {
  await i18n.init({ resources: { en: { translation: en }, kn: { translation: kn } }, lng: 'en', interpolation: { escapeValue: false } })
})

const issue = {
  title: 'Deep pothole near the bus stop',
  description: 'Two-wheelers swerve into traffic to avoid it.',
  category: 'pothole' as const,
  lat: 12.9756,
  lng: 77.605,
  created_at: '2026-11-01T10:00:00+05:30',
  support_count: 7,
}
const ward: IssuePlace = {
  ward_id: 'w', ward_code: 'GBA2025-Central-12', ward_number: 12, ward_name: 'Shivajinagar', ward_name_local: 'ಶಿವಾಜಿನಗರ',
  corporation: 'Bengaluru Central', corporation_local: 'ಬೆಂಗಳೂರು ಕೇಂದ್ರ', city: 'Bengaluru',
  district_id: 'd', district_code: 'KA-572', district_name: 'Bengaluru Urban', district_name_local: 'ಬೆಂಗಳೂರು ನಗರ',
  state: 'Karnataka', local_lang: 'kn',
}
const district: IssuePlace = { ...ward, ward_id: null, ward_code: null, ward_number: null, ward_name: null, ward_name_local: null, corporation: null, corporation_local: null, city: null, district_name: 'Mandya', district_name_local: 'ಮಂಡ್ಯ' }
const now = new Date('2026-12-05T12:00:00+05:30')

describe('complaint message', () => {
  it('has everything an official needs, in plain text', () => {
    const text = complaintMessage(issue, ward, 'https://drushtikona.example/issues/1', i18n.getFixedT('en'), 'en', now)
    expect(text.split('\n')).toEqual([
      'Complaint: Pothole – Deep pothole near the bus stop',
      '',
      'Area: Shivajinagar (ward 12), Bengaluru Central, Bengaluru',
      'Location: 12.975600, 77.605000 (map: https://www.google.com/maps?q=12.975600,77.605000)',
      'Details: Two-wheelers swerve into traffic to avoid it.',
      'Reported by residents on Drushtikona on 1 Nov 2026, open for 34 days. Residents supporting it: 7.',
      'Photos and updates: https://drushtikona.example/issues/1',
      '',
      'Please fix this and share the complaint number. Thank you.',
    ])
  })

  it('can be written in Kannada with Kannada place names', () => {
    const text = complaintMessage(issue, ward, 'https://x.example/i', i18n.getFixedT('kn'), 'kn', now)
    expect(text).toContain('ದೂರು:')
    expect(text).toContain('ಶಿವಾಜಿನಗರ')
    expect(text).toContain('ಬೆಂಗಳೂರು ಕೇಂದ್ರ')
  })

  it('names the district outside wards, and leaves the area out where nothing is loaded', () => {
    const t = i18n.getFixedT('en')
    expect(placeText(district, t, 'en')).toBe('Mandya district, Karnataka')
    const text = complaintMessage({ ...issue, description: null }, null, 'u', t, 'en', now)
    expect(text).not.toContain('Area:')
    expect(text).not.toContain('Details:')
  })

  it('shortens very long details', () => {
    const text = complaintMessage({ ...issue, description: 'x'.repeat(500) }, null, 'u', i18n.getFixedT('en'), 'en', now)
    expect(text).toContain(`Details: ${'x'.repeat(299)}…`)
  })
})

describe('channels', () => {
  it('opens WhatsApp and email with the message filled in', () => {
    expect(channelHref('whatsapp', '919480685700', 'Hi & bye', 's')).toBe('https://wa.me/919480685700?text=Hi%20%26%20bye')
    expect(channelHref('phone', '1533', 'm', 's')).toBe('tel:1533')
    expect(channelHref('email', 'a@b.in', 'm', 'Sub')).toBe('mailto:a@b.in?subject=Sub&body=m')
    expect(channelHref('web', 'https://ipgrs.karnataka.gov.in/', 'm', 's')).toBe('https://ipgrs.karnataka.gov.in/')
  })
  it('shows numbers the way people write them', () => {
    expect(displayNumber('whatsapp', '919480685700')).toBe('94806 85700')
    expect(displayNumber('phone', '1533')).toBe('1533')
  })
})

describe('complaint records', () => {
  it('accepts complaint numbers as authorities issue them, without spaces', () => {
    for (const ok of ['1234567', 'GBA/2026/1234567', 'SR-77.1', 'A#9']) expect(REFERENCE_PATTERN.test(ok)).toBe(true)
    for (const bad of ['12 34', '/123', '', 'x'.repeat(41), 'ದೂರು1']) expect(REFERENCE_PATTERN.test(bad)).toBe(false)
  })
  it('counts days without an answer from the filing date, in India', () => {
    expect(daysWaiting({ status: 'filed', filed_on: '2026-12-01' }, now)).toBe(4)
    expect(daysWaiting({ status: 'acknowledged', filed_on: '2026-12-01' }, now)).toBeNull()
  })
  it("uses India's date, which is ahead of UTC late in the evening", () => {
    expect(todayInIndia(new Date('2026-12-05T20:00:00Z'))).toBe('2026-12-06')
    expect(todayInIndia(new Date('2026-12-05T10:00:00Z'))).toBe('2026-12-05')
  })
})
