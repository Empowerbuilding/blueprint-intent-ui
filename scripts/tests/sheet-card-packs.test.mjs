// Per-card standards on SheetCardPage and buildAndEmit (20 December 2026, cardpack1-app):
// - every card in SHEET_CARD_DOC_SLUGS renders its own documents with live title + version,
//   shows "pending push" when a document row is absent, and uses heading "Domain layer — this card"
// - interiors, the 3 MEP trades, and buildSpecs keep their lists and headings
// - buildAndEmit reads intent_standards once, stops with "Card <card> names a document that is not in the library: <slug>"
//   and writes no contract when any table slug is missing, and attaches live versions to cards, house, rooms and trades packs
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, setEnv } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__cardPackEl = createElement
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

standInFor({
  '@/components/action-notice': moduleUrl('export function ActionNotice() { return null }'),
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__cardPackEl('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    [
      "const thrown = (kind, url) => { const e = new Error('NEXT_' + kind); e.redirect = url || null; e.kind = kind; return e }",
      "export function redirect(url) { throw thrown('REDIRECT', url) }",
      "export function notFound() { throw thrown('NOT_FOUND', null) }",
    ].join('; '),
  ),
})

const { default: SheetCardPage } = await import('@/app/(app)/projects/[id]/sheetcard/[key]/page')
const { buildAndEmit } = await import('@/lib/emit-core')
const { SHEET_CARD_DOC_SLUGS, MEP_TRADES } = await import('@/lib/context-pack')

const withNot = (db) => {
  const origFrom = db.client.from.bind(db.client)
  db.client.from = (table) => {
    const q = origFrom(table)
    q.not = (col, op, val) => (op === 'is' ? q.neq(col, val) : q)
    return q
  }
  return db
}

const renderCard = async (key) =>
  renderToStaticMarkup(await SheetCardPage({ params: Promise.resolve({ id: 'p1', key }), searchParams: Promise.resolve({}) }))

const plainText = (s) => s.replace(/<[^>]+>/g, ' ').replace(/<!--.*?-->/g, '').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&apos;/g, "'").replace(/\s+/g, ' ').trim()

test('sheet card page: site card lists its six site documents with live title/version and pending push when absent', async () => {
  const seed = emitSeed()
  seed.intent_standards = [
    ...(seed.intent_standards || []).filter(
      (s) => !['site-plan-standard', 'pool-design-standard', 'page-a100-2', 'page-a100-3', 'page-a100-5', 'procedure-revit-bridge-sloped-site-grading-and-schwan-plan'].includes(s.slug),
    ),
    { id: 'st-site-1', slug: 'site-plan-standard', title: 'Site Plan Standard', version: 4, active: true, content: 'x' },
    { id: 'st-site-pool', slug: 'pool-design-standard', title: 'Pool Design Standard', version: 2, active: true, content: 'x' },
    { id: 'st-site-2', slug: 'page-a100-2', title: 'Page A100.2 — Site Plan', version: 7, active: true, content: 'x' },
    { id: 'st-site-3', slug: 'page-a100-3', title: 'Page A100.3 — Grading', version: 2, active: true, content: 'x' },
    { id: 'st-site-5', slug: 'page-a100-5', title: 'Page A100.5 — Solar Study', version: 1, active: true, content: 'x' },
    // procedure-revit-bridge-sloped-site-grading-and-schwan-plan intentionally omitted to verify pending push
  ]
  selectDb(withNot(createFakeDb(seed)))
  try {
    const t = plainText(await renderCard('site'))
    ok(t.includes('Domain layer — this card'), 'site card uses Domain layer — this card heading')
    ok(t.includes('Site Plan Standard v4 site-plan-standard'), 'site-plan-standard title and v4 rendered')
    ok(t.includes('Pool Design Standard v2 pool-design-standard'), 'pool-design-standard title and v2 rendered')
    ok(t.includes('Page A100.2 — Site Plan v7 page-a100-2'), 'page-a100-2 title and v7 rendered')
    ok(t.includes('Page A100.3 — Grading v2 page-a100-3'), 'page-a100-3 title and v2 rendered')
    ok(t.includes('Page A100.5 — Solar Study v1 page-a100-5'), 'page-a100-5 title and v1 rendered')
    ok(t.includes('procedure-revit-bridge-sloped-site-grading-and-schwan-plan pending push'), 'missing doc shows pending push')
    eq(t.includes('exterior-elevations-cuts-details'), false)
    for (const key of ['elevations', 'sections', 'details', 'roof']) {
      ok(plainText(await renderCard(key)).includes('deubner-master-procedures'), key + ' renders deubner-master-procedures')
    }
  } finally {
    selectDb(null)
  }
})

test('sheet card page: cover and generalNotes show Domain layer — this card and their own rows', async () => {
  const seed = emitSeed()
  seed.intent_standards = [
    ...(seed.intent_standards || []).filter((s) => s.slug !== 'page-a100-4'),
    { id: 'st-gn', slug: 'page-a100-4', title: 'Page A100.4 — General Notes', version: 3, active: true, content: 'x' },
  ]
  selectDb(withNot(createFakeDb(seed)))
  try {
    const coverText = plainText(await renderCard('cover'))
    ok(coverText.includes('Domain layer — this card'), 'cover uses Domain layer — this card')
    for (const slug of ['enscape-rendering-pipeline', 'render-tool-prompt-library', 'page-a100', 'page-a100-1', 'page-a107-exterior-3d']) {
      ok(coverText.includes(slug), 'cover lists ' + slug)
    }
    const gnText = plainText(await renderCard('generalNotes'))
    ok(gnText.includes('Domain layer — this card'), 'generalNotes uses Domain layer — this card')
    ok(gnText.includes('Page A100.4 — General Notes v3 page-a100-4'), 'generalNotes renders page-a100-4 v3')
  } finally {
    selectDb(null)
  }
})

test('sheet card page: interiors, MEP trades, and buildSpecs keep their lists and headings', async () => {
  selectDb(withNot(createFakeDb(emitSeed())))
  try {
    const intText = plainText(await renderCard('interiors'))
    ok(intText.includes('Domain layer — all interior workers'), 'interiors keeps its heading')
    ok(intText.includes('interior-design-preplan'), 'interiors keeps its domain list')

    const elecText = plainText(await renderCard('electrical'))
    ok(elecText.includes("Domain layer — this trade only — never another trade's docs"), 'electrical keeps its heading')
    ok(elecText.includes('electrical-plan-standard'), 'electrical keeps its trade docs')
    eq(elecText.includes('plumbing-plan-standard'), false)

    const specsText = plainText(await renderCard('buildSpecs'))
    ok(specsText.includes('Domain layer — this family'), 'buildSpecs keeps its heading')
    ok(specsText.includes('compiled from D1 roof + dimension notes'), 'buildSpecs keeps showing that it compiles the spec block')
  } finally {
    selectDb(null)
  }
})

test('buildAndEmit: missing table slug stops emit with Card <card> names a document that is not in the library: <slug> and writes no contract', async () => {
  const putBack = setEnv({ PORTAL_SUPABASE_URL: null, PORTAL_SERVICE_ROLE_KEY: null })
  try {
    const seed = emitSeed()
    seed.intent_standards = seed.intent_standards.filter((s) => s.slug !== 'page-a100-2')
    const db = createFakeDb(seed)
    const result = await buildAndEmit('p1', 'u1', { client: db.client })
    eq(result.ok, false)
    eq(result.errors, ['Card site names a document that is not in the library: page-a100-2'])
    eq(db.rows('intent_emissions').length, 0)
  } finally {
    putBack()
  }
})

test('buildAndEmit: reads intent_standards once and attaches live versions to cards, house, room, and trade packs', async () => {
  const putBack = setEnv({ PORTAL_SUPABASE_URL: null, PORTAL_SERVICE_ROLE_KEY: null })
  try {
    const seed = emitSeed()
    seed.intent_standards = seed.intent_standards.map((s) => ({ ...s, title: 'Std ' + s.slug }))
    const db = createFakeDb(seed)
    let standardsReads = 0
    const origFrom = db.client.from.bind(db.client)
    db.client.from = (table) => {
      if (table === 'intent_standards') standardsReads++
      return origFrom(table)
    }
    const result = await buildAndEmit('p1', 'u1', { client: db.client })
    eq(result.ok, true)
    eq(standardsReads, 1)
    const v2 = result.v2.contract
    ok(v2 && v2.cards, 'typed contract carries cards block')
    eq(Object.keys(v2.cards).sort(), Object.keys(SHEET_CARD_DOC_SLUGS).sort())

    // Every cards entry carries title + version
    for (const [cardKey, expectedSlugs] of Object.entries(SHEET_CARD_DOC_SLUGS)) {
      const pack = v2.cards[cardKey].context_pack
      eq(pack.map((p) => p.slug), expectedSlugs)
      ok(pack.every((p) => typeof p.version === 'number' && p.version >= 1 && p.title === 'Std ' + p.slug), 'cards.' + cardKey + ' carries title + version')
    }
    // House pack carries versions
    ok(v2.house.context_pack.length > 0 && v2.house.context_pack.every((p) => typeof p.version === 'number' && p.version >= 1), 'house pack carries versions')
    // Room packs carry versions
    const room = v2.rooms.find((r) => r.section_code === '101')
    ok(room && room.context_pack.length > 0 && room.context_pack.every((p) => typeof p.version === 'number' && p.version >= 1), 'room context_pack carries versions')
    ok(room && room.domain_pack.length > 0 && room.domain_pack.every((p) => typeof p.version === 'number' && p.version >= 1), 'room domain_pack carries versions')
    // Trade packs carry versions
    for (const t of MEP_TRADES) {
      const tPack = v2.mep[t].context_pack
      ok(tPack.length > 0 && tPack.every((p) => typeof p.version === 'number' && p.version >= 1), 'mep.' + t + ' pack carries versions')
    }
  } finally {
    putBack()
  }
})

await run()
