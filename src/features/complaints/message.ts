import type { TFunction } from 'i18next'
import { daysBetween } from '@/features/resolution/api'
import { districtLabel, wardLabel } from '@/features/wards/api'
import { formatDate } from '@/i18n/format'
import type { LanguageCode } from '@/i18n/languages'
import type { ChannelKind, Complaint, IssueCategory, IssuePlace } from '@/lib/database.types'

export type MessageIssue = {
  title: string
  description: string | null
  category: IssueCategory
  lat: number
  lng: number
  created_at: string
  support_count: number
}

/** "Shivajinagar (ward 12), Bengaluru Central, Bengaluru" or "Mandya district, Karnataka"; null outside loaded areas. */
export function placeText(place: IssuePlace | null, t: TFunction, lang: LanguageCode) {
  if (!place) return null
  if (place.ward_name) {
    const ward = wardLabel(
      { name: place.ward_name, name_local: place.ward_name_local, number: place.ward_number, local_lang: place.local_lang },
      t,
      lang,
    )
    const corporation = place.local_lang === lang && place.corporation_local ? place.corporation_local : place.corporation
    return [ward, corporation, place.city].filter(Boolean).join(', ')
  }
  if (place.district_name) {
    const district = districtLabel({ name: place.district_name, name_local: place.district_name_local, local_lang: place.local_lang }, t, lang)
    return [district, place.state].filter(Boolean).join(', ')
  }
  return null
}

export const mapLink = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`

/**
 * The complaint text a resident sends to the authority. Plain text, so it works on WhatsApp, in a portal
 * form or read out on a call. `t` is fixed to the chosen language.
 */
export function complaintMessage(
  issue: MessageIssue,
  place: IssuePlace | null,
  url: string,
  t: TFunction,
  lang: LanguageCode,
  now = new Date(),
) {
  const where = placeText(place, t, lang)
  const details = issue.description?.trim()
  const lines = [
    t('complaints.message.subject', { category: t(`category.${issue.category}`), title: issue.title }),
    '',
    where ? t('complaints.message.area', { place: where }) : null,
    t('complaints.message.location', { latitude: issue.lat.toFixed(6), longitude: issue.lng.toFixed(6), map: mapLink(issue.lat, issue.lng) }),
    details ? t('complaints.message.details', { text: details.length > 300 ? `${details.slice(0, 299)}…` : details }) : null,
    t('complaints.message.reported', {
      date: formatDate(issue.created_at, lang),
      days: daysBetween(issue.created_at, now),
      n: issue.support_count,
    }),
    t('complaints.message.photos', { url }),
    '',
    t('complaints.message.ask'),
  ]
  return lines.filter((line) => line !== null).join('\n')
}

/** Where a channel's button goes. WhatsApp and email open with the message filled in. */
export function channelHref(kind: ChannelKind, value: string, message: string, subject: string) {
  switch (kind) {
    case 'whatsapp':
      return `https://wa.me/${value}?text=${encodeURIComponent(message)}`
    case 'phone':
      return `tel:${value}`
    case 'email':
      return `mailto:${value}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`
    case 'web':
      return value
  }
}

/** How a phone number is shown: Indian mobile numbers as "94806 85700", short codes as they are. */
export function displayNumber(kind: ChannelKind, value: string) {
  if (kind !== 'whatsapp' && kind !== 'phone') return value
  const local = value.length === 12 && value.startsWith('91') ? value.slice(2) : value
  return local.length === 10 ? `${local.slice(0, 5)} ${local.slice(5)}` : local
}

/** Days a complaint has waited without any answer (null once the authority answered). */
export function daysWaiting(c: Pick<Complaint, 'status' | 'filed_on'>, now = new Date()) {
  return c.status === 'filed' ? daysBetween(`${c.filed_on}T00:00:00+05:30`, now) : null
}
