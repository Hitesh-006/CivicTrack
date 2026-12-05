#!/usr/bin/env node
// Converts an official ward-boundary KML file into a Supabase migration that loads the `wards` table.
//
//   node scripts/import-wards.mjs <file.kml> [--city Bengaluru] [--state Karnataka] [--prefix GBA2025]
//        [--valid-from 2025-11-19] [--source "..."] [--corporation-format "Bengaluru {}"]
//        [--local-lang kn] [--corporation-local-format "ಬೆಂಗಳೂರು {}"] [--out <file.sql>]
//
// Ward numbers may restart in each corporation, so a ward's code includes its corporation.
// With --local-lang, names in that language (fields ending in _kn, for example) are stored too.
//
// It finds the ward name, number and corporation in each placemark's fields, prints what it found,
// and refuses to write anything if a ward has no name or no area.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DOMParser } from '@xmldom/xmldom'
import { kml } from '@tmcw/togeojson'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const file = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')))
if (!file) {
  console.error('Usage: node scripts/import-wards.mjs <file.kml> [--city ..] [--prefix ..] [--valid-from YYYY-MM-DD] [--out ..]')
  process.exit(1)
}
const city = option('city', 'Bengaluru')
const state = option('state', 'Karnataka')
const prefix = option('prefix', 'GBA2025')
const validFrom = option('valid-from', '2025-11-19')
const source = option('source', 'Greater Bengaluru Authority final ward delimitation, notified 19 Nov 2025 (via OpenCity.in, Public Domain)')
const corporationFormat = option('corporation-format', 'Bengaluru {}')
const localLang = option('local-lang', 'kn')
const corporationLocalFormat = option('corporation-local-format', 'ಬೆಂಗಳೂರು {}')

/** Picks the first property whose key matches, ignoring case, spaces and underscores. */
export function pick(props, patterns) {
  const entries = Object.entries(props ?? {}).map(([k, v]) => [k.toLowerCase().replace(/[\s_\-.]/g, ''), v])
  for (const pattern of patterns) {
    const hit = entries.find(([k, v]) => pattern.test(k) && v !== null && String(v).trim() !== '')
    if (hit) return String(hit[1]).trim()
  }
  return null
}

const NAME = [/^wardname(en|english)?$/, /^wardnameeng/, /^name(en|english)?$/, /wardname/, /^name$/]
const NUMBER = [/^wardno$/, /^wardnumber$/, /^wardnum$/, /^wardid$/, /^wardno\w*/, /^no$/, /^number$/]
const CORP = [/^corporation$/, /^corporationname$/, /^corp$/, /^cityname$/, /^ulbname$/]
const local = (lang) => ({
  name: [new RegExp(`^wardname${lang}$`), new RegExp(`^name${lang}$`)],
  corp: [new RegExp(`^corporation${lang}$`), new RegExp(`^corp${lang}$`)],
})

const round = (n) => Math.round(n * 1e6) / 1e6
const ring = (coords) => `(${coords.map(([x, y]) => `${round(x)} ${round(y)}`).join(', ')})`
const polygon = (rings) => `(${rings.map(ring).join(', ')})`
export function toWkt(geometry) {
  if (!geometry) return null
  if (geometry.type === 'Polygon') return `MULTIPOLYGON(${polygon(geometry.coordinates)})`
  if (geometry.type === 'MultiPolygon') return `MULTIPOLYGON(${geometry.coordinates.map(polygon).join(', ')})`
  if (geometry.type === 'GeometryCollection') {
    const parts = geometry.geometries.flatMap((g) =>
      g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [])
    return parts.length ? `MULTIPOLYGON(${parts.map(polygon).join(', ')})` : null
  }
  return null
}

const sql = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`)

export function convert(text) {
  const dom = new DOMParser().parseFromString(text, 'text/xml')
  const features = kml(dom).features.filter((f) => f.geometry)
  const rows = []
  const problems = []
  features.forEach((f, i) => {
    const props = { ...f.properties }
    const name = pick(props, NAME)
    const numberText = pick(props, NUMBER)
    const number = numberText && /^\d+$/.test(numberText) ? Number(numberText) : null
    const corpRaw = pick(props, CORP)
    const corporation = corpRaw ? corporationFormat.replace('{}', corpRaw) : null
    const names = local(localLang)
    const nameLocal = pick(props, names.name)
    const corpLocalRaw = pick(props, names.corp)
    const corporationLocal = corpLocalRaw ? corporationLocalFormat.replace('{}', corpLocalRaw) : null
    const wkt = toWkt(f.geometry)
    if (!name) problems.push(`Placemark ${i + 1}: no ward name (fields: ${Object.keys(props).join(', ')})`)
    if (!wkt) problems.push(`Placemark ${i + 1} (${name ?? '?'}): no polygon`)
    rows.push({ name, number, corporation, corpKey: corpRaw, nameLocal, corporationLocal, wkt })
  })
  const codes = new Set()
  for (const r of rows) {
    r.code = [prefix, r.corpKey, r.number ?? r.name].filter(Boolean).join('-').replace(/\s+/g, '').slice(0, 40)
    if (codes.has(r.code)) problems.push(`Duplicate ward code ${r.code}`)
    codes.add(r.code)
  }
  return { rows, problems, fields: features[0] ? Object.keys(features[0].properties ?? {}) : [] }
}

if (import.meta.url === `file://${path.resolve(process.argv[1])}` || process.argv[1]?.endsWith('import-wards.mjs')) {
  const { rows, problems, fields } = convert(readFileSync(file, 'utf8'))
  console.log(`Placemarks with shapes: ${rows.length}`)
  console.log(`Fields in the first placemark: ${fields.join(', ')}`)
  console.log('First three:', rows.slice(0, 3).map((r) => `${r.code} | ${r.number} | ${r.name} | ${r.nameLocal ?? '-'} | ${r.corporation} | ${r.corporationLocal ?? '-'}`))
  const perCorp = {}
  for (const r of rows) perCorp[r.corporation ?? '-'] = (perCorp[r.corporation ?? '-'] ?? 0) + 1
  console.log('Wards per corporation:', perCorp)
  if (problems.length) {
    console.error(`\nNot written. ${problems.length} problem(s):\n${problems.slice(0, 20).join('\n')}`)
    process.exit(2)
  }
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  const out = option('out', `supabase/migrations/${stamp}_${prefix.toLowerCase()}_wards.sql`)
  const lines = [
    `-- Ward boundaries: ${source}.`,
    `-- Generated by scripts/import-wards.mjs from ${path.basename(file)}; ${rows.length} wards. Do not edit by hand.`,
    `delete from public.wards where code like ${sql(`${prefix}-%`)};`,
    'insert into public.wards (code, number, name, corporation, name_local, corporation_local, local_lang, city, state, boundary, source, valid_from) values',
    rows
      .map((r) =>
        `(${sql(r.code)}, ${r.number ?? 'null'}, ${sql(r.name)}, ${sql(r.corporation)}, ${sql(r.nameLocal)}, ${sql(r.corporationLocal)}, ${r.nameLocal ? sql(localLang) : 'null'}, ${sql(city)}, ${sql(state)}, ` +
        `extensions.st_multi(extensions.st_collectionextract(extensions.st_makevalid(extensions.st_geomfromtext(${sql(r.wkt)}, 4326)), 3))::extensions.geography, ` +
        `${sql(source)}, ${sql(validFrom)})`)
      .join(',\n') + ';',
    '-- Link existing reports to their wards.',
    'select private.assign_wards();',
    '-- Cut the wards out of district shapes on the map (when districts are loaded).',
    "do $$ begin if exists (select 1 from pg_proc where proname = 'refresh_district_outlines') then perform private.refresh_district_outlines(); end if; end $$;",
    '',
  ]
  writeFileSync(out, lines.join('\n'))
  console.log(`\nWrote ${out}`)
}
