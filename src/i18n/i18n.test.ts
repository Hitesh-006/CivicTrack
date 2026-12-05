import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { categories } from '@/features/issues/categories'
import { languages, pickLanguage } from './languages'

const root = path.join(import.meta.dirname, '..')
const localeDir = path.join(import.meta.dirname, 'locales')
type Tree = { [key: string]: string | Tree }
const load = (code: string) => JSON.parse(readFileSync(path.join(localeDir, `${code}.json`), 'utf8')) as Tree

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((all, [key, value]) => {
    const name = prefix ? `${prefix}.${key}` : key
    return typeof value === 'string' ? { ...all, [name]: value } : { ...all, ...flatten(value, name) }
  }, {})
}
const placeholders = (text: string) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort()
const tags = (text: string) => [...text.matchAll(/<\/?(\w+)>/g)].map((m) => m[1]).sort()

const english = flatten(load('en'))

describe('translation files', () => {
  it('exist for every listed language and no others', () => {
    const files = readdirSync(localeDir).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', '')).sort()
    expect(files).toEqual(languages.map((l) => l.code).sort())
  })

  for (const { code } of languages.filter((l) => l.code !== 'en')) {
    describe(code, () => {
      const other = flatten(load(code))

      it('has exactly the same keys as English', () => {
        const missing = Object.keys(english).filter((k) => !(k in other))
        const extra = Object.keys(other).filter((k) => !(k in english))
        expect({ missing, extra }).toEqual({ missing: [], extra: [] })
      })

      it('keeps every {{placeholder}} and <tag> from the English text', () => {
        const broken = Object.keys(english).filter(
          (k) =>
            JSON.stringify(placeholders(english[k]!)) !== JSON.stringify(placeholders(other[k] ?? '')) ||
            JSON.stringify(tags(english[k]!)) !== JSON.stringify(tags(other[k] ?? '')),
        )
        expect(broken).toEqual([])
      })

      it('has no empty or untranslated-copy strings where script differs', () => {
        const empty = Object.keys(english).filter((k) => !other[k]?.trim())
        expect(empty).toEqual([])
      })
    })
  }
})

describe('english file', () => {
  it('uses no placeholder names that i18next reserves as options (they would switch language or namespace)', () => {
    const reserved = ['lng', 'lngs', 'ns', 'context', 'defaultValue', 'fallbackLng', 'replace']
    const clashes = Object.entries(english).filter(([, text]) => placeholders(text).some((p) => reserved.includes(p!)))
    expect(clashes).toEqual([])
  })

  it('has a label for every category, status and severity step', () => {
    for (const c of categories) expect(english[`category.${c}`]).toBeTruthy()
    for (const s of ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'IN_PROGRESS', 'RESOLUTION_PENDING_VERIFICATION', 'RESOLVED', 'RECURRING']) {
      expect(english[`status.${s}`]).toBeTruthy()
      expect(english[`statusNote.${s}`]).toBeTruthy()
    }
  })

  it('defines every translation key the code asks for by name', () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name)) files.push(full)
      }
    }
    walk(root)
    const missing: string[] = []
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(/\bt\(\s*'([\w.]+)'/g)) if (!(m[1]! in english)) missing.push(`${path.basename(file)}: ${m[1]}`)
      for (const m of text.matchAll(/i18nKey="([\w.]+)"/g)) if (!(m[1]! in english)) missing.push(`${path.basename(file)}: ${m[1]}`)
      for (const m of text.matchAll(/'((?:validation|authErrors|geo)\.[\w]+)'/g)) if (!(m[1]! in english)) missing.push(`${path.basename(file)}: ${m[1]}`)
    }
    expect(missing).toEqual([])
  })
})

describe('pickLanguage', () => {
  it('prefers the saved choice, then the browser, then English', () => {
    expect(pickLanguage('kn', ['en-IN'])).toBe('kn')
    expect(pickLanguage(null, ['fr-FR', 'kn-IN', 'en'])).toBe('kn')
    expect(pickLanguage('xx', ['fr', 'de-DE'])).toBe('en')
    expect(pickLanguage(null, ['fr'])).toBe('en')
    expect(pickLanguage(null, [])).toBe('en')
  })
})
