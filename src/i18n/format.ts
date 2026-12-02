import type { LanguageCode } from './languages'

/** Latin digits in every language, so numbers match the map and the database. */
const locale = (code: LanguageCode) => `${code}-IN-u-nu-latn`

export const formatDate = (iso: string, code: LanguageCode) =>
  new Date(iso).toLocaleDateString(locale(code), { day: 'numeric', month: 'short', year: 'numeric' })
