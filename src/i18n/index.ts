import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import { isLanguageCode, languages, pickLanguage, type LanguageCode } from './languages'

const STORAGE_KEY = 'civictrack.language'
// Every language except English is a separate file, downloaded only when chosen.
const loaders = import.meta.glob<{ default: Record<string, unknown> }>('./locales/*.json')

function readSaved(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function save(code: LanguageCode) {
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    // Private windows can block storage; the choice then lasts until the page closes.
  }
}

/** Downloads a language's text without switching to it (for example, to write a complaint in Kannada). */
export async function ensureLanguage(code: LanguageCode) {
  if (!i18n.hasResourceBundle(code, 'translation')) {
    const load = loaders[`./locales/${code}.json`]
    if (load) i18n.addResourceBundle(code, 'translation', (await load()).default)
  }
}

export async function setLanguage(code: LanguageCode, remember = true) {
  await ensureLanguage(code)
  // A missing font only changes how text looks, so it never blocks the switch.
  await languages.find((language) => language.code === code)?.font?.().catch(() => undefined)
  await i18n.changeLanguage(code)
  document.documentElement.lang = code
  if (remember) save(code)
}

export async function initI18n() {
  await i18n.use(initReactI18next).init({
    resources: { en: { translation: en } },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false }, // React already escapes
    returnNull: false,
  })
  const chosen = pickLanguage(readSaved(), navigator.languages ?? [navigator.language])
  if (chosen !== 'en') await setLanguage(chosen, false)
  else document.documentElement.lang = 'en'
}

export const currentLanguage = (): LanguageCode => (isLanguageCode(i18n.language) ? i18n.language : 'en')
export { i18n }
