export type LanguageCode = 'en' | 'kn' | 'hi' | 'ta' | 'te' | 'ml' | 'mr' | 'bn'

export type Language = {
  code: LanguageCode
  /** Written in the language itself, so people can find theirs. */
  name: string
  /** False until a native speaker has checked the wording. */
  reviewed: boolean
  /** Loaded only when the language is chosen. */
  font?: () => Promise<unknown>
}

export const languages: Language[] = [
  { code: 'en', name: 'English', reviewed: true },
  { code: 'kn', name: 'ಕನ್ನಡ', reviewed: false, font: () => import('@fontsource-variable/noto-sans-kannada') },
  { code: 'hi', name: 'हिन्दी', reviewed: false, font: () => import('@fontsource-variable/noto-sans-devanagari') },
  { code: 'ta', name: 'தமிழ்', reviewed: false, font: () => import('@fontsource-variable/noto-sans-tamil') },
  { code: 'te', name: 'తెలుగు', reviewed: false, font: () => import('@fontsource-variable/noto-sans-telugu') },
  { code: 'ml', name: 'മലയാളം', reviewed: false, font: () => import('@fontsource-variable/noto-sans-malayalam') },
  { code: 'mr', name: 'मराठी', reviewed: false, font: () => import('@fontsource-variable/noto-sans-devanagari') },
  { code: 'bn', name: 'বাংলা', reviewed: false, font: () => import('@fontsource-variable/noto-sans-bengali') },
]

export const isLanguageCode = (value: string | null | undefined): value is LanguageCode =>
  languages.some((language) => language.code === value)

/** The saved choice first, then the browser's preferred languages, then English. */
export function pickLanguage(saved: string | null, preferred: readonly string[]): LanguageCode {
  if (isLanguageCode(saved)) return saved
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0]
    if (isLanguageCode(base)) return base
  }
  return 'en'
}
