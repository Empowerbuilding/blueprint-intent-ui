// sheetpick4app (21 December 2026):
// 1. d1_to_d2 sheet-card + room Lock & Emit (sheet-only, room-only, sheet+room, whole-house, 0-picked refusal, a107 needsRooms)
// 2. MEP trade cards (a108-1, a109-1, a110) greyed-out/disabled in UI and refused server-side on d1_to_d2, enabled/allowed on custom
// 3. New sheet cards (a100-4, a105-1, a106-5, a400) + unified non-empty standards verified against all 181 real intent_standards slugs
// 4. ROOM_FILE_BY_ROLE mappings (foyer/entry -> room-foyers, workshop -> room-workshops, game-room/media-bar -> room-media-bars, commercial-bar -> room-commercial-bars)
// 5. Emitted intent.json & intent_v2.json selection fields, accurate rooms[].in_emission, and WorkItem.board_card stamping
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { standInFor } from '../test-support/own.mjs'
import { STANDARDS, emitSeed, houseRow, roomRow, ticked, setEnv, captureFetch, jsonOf } from '../test-support/seeds.mjs'

globalThis.__ReactForSheetPick4 = React
standInFor({
  'next/link':
    "data:text/javascript,export default function Link({ href, children, ...rest }) { return globalThis.__ReactForSheetPick4.createElement('a', { href: typeof href === 'string' ? href : String(href || ''), ...rest }, children) }",
})

const {
  BUILDERS,
  CUSTOM,
  D1_TO_D2,
  D1_TO_D2_DEFERRED_CARDS,
  D1_TO_D2_DEFERRED_NOTE,
  D1_TO_D2_HOUSE_FIRST_CARDS,
  D1_TO_D2_HOUSE_FIRST_NOTE,
  SHEET_CARDS,
  cardDisabledReason,
  cardsAllowed,
  cardsShown,
  isCardDisabled,
  resolveRoomMenuSelection,
  resolveSelection,
} = await import('@/lib/contract-selection')
const {
  HOUSE_EXTRA_SLUGS,
  MEP_TRADE_DOC_SLUGS,
  PROJECT_STANDARD_SLUGS,
  ROOM_FILE_BY_ROLE,
  SHEET_CARD_DOC_SLUGS,
} = await import('@/lib/context-pack')
const { DOMAIN_DOC_SLUGS } = await import('@/lib/learnings')
const { buildAndEmit } = await import('@/lib/emit-core')
const { validateContractV2 } = await import('@/lib/emit-v2')
const { hasPageStandard } = await import('@/lib/emit-refusals')
const { ContractPackage } = await import('@/components/contract-package')
const { default: EmitPage } = await import('@/app/(app)/projects/[id]/emit/page')
const { addDecision } = await import('@/app/actions')
const emitRoute = await import('@/app/api/emit/route')

// Exact 181 active slugs verified in live intent_standards on 2026-12-21
const LIVE_INTENT_STANDARDS_SLUGS = new Set([
  'architectural-mep-coordination', 'COMMERCIAL_BARS.md', 'component-library', 'd1-playbook', 'd1-to-d2-runbook',
  'd2-graphic-standard', 'd2-playbook', 'design-build-standard', 'detailed-2d-drawings', 'details-standard',
  'deubner-master-procedures', 'dimension-plan-standard', 'electrical-plan-standard', 'enscape-rendering-pipeline',
  'exterior-elevations-cuts-details', 'hvac-plan-standard', 'interior-design-preplan', 'learnings-exterior',
  'learnings-global', 'learnings-interiors', 'learnings-site', 'library-index', 'lighting-standard',
  'modeling-discipline', 'page-a100', 'page-a100-1', 'page-a100-2', 'page-a100-3', 'page-a100-4', 'page-a100-5',
  'page-a101', 'page-a102', 'page-a103', 'page-a104', 'page-a105', 'page-a105-1', 'page-a106', 'page-a106-1',
  'page-a106-2', 'page-a106-3', 'page-a106-4', 'page-a106-5', 'page-a106-6', 'page-a106-7', 'page-a106-8',
  'page-a107-exterior-3d', 'page-a107-interiors', 'page-a108-1', 'page-a109-1', 'page-a110-1', 'page-a400-stairs',
  'page-index', 'plumbing-plan-standard', 'pool-design-standard',
  'procedure-revit-bridge-live-casework-wall-build', 'procedure-revit-bridge-live-kitchen-build',
  'procedure-revit-bridge-room-interior-sheet', 'procedure-revit-bridge-sloped-site-grading-and-schwan-plan',
  'procedure-room-interior-intent-drawing', 'render-tool-prompt-library', 'room-bars', 'room-bathrooms',
  'room-closets', 'room-commercial-bars', 'room-files-index', 'room-foyers', 'room-great-room-fireplace',
  'room-kitchens', 'room-laundry', 'room-media-bars', 'room-mudrooms', 'room-pantries', 'room-workshops',
  'site-plan-standard',
  'stage-custom-c1', 'stage-custom-c10', 'stage-custom-c11', 'stage-custom-c12', 'stage-custom-c13', 'stage-custom-c14',
  'stage-custom-c2', 'stage-custom-c3', 'stage-custom-c4', 'stage-custom-c5', 'stage-custom-c6', 'stage-custom-c7',
  'stage-custom-c8', 'stage-custom-c9', 'stage-custom-rule-keys',
  'stage-d1-build-b0', 'stage-d1-build-b1', 'stage-d1-build-b10', 'stage-d1-build-b11', 'stage-d1-build-b12',
  'stage-d1-build-b13', 'stage-d1-build-b14', 'stage-d1-build-b2', 'stage-d1-build-b3', 'stage-d1-build-b4',
  'stage-d1-build-b5', 'stage-d1-build-b6', 'stage-d1-build-b7', 'stage-d1-build-b8', 'stage-d1-build-b9',
  'stage-d1-build-rule-keys',
  'stage-d1-to-d2-2d', 'stage-d1-to-d2-p1', 'stage-d1-to-d2-p10', 'stage-d1-to-d2-p10s', 'stage-d1-to-d2-p11',
  'stage-d1-to-d2-p12', 'stage-d1-to-d2-p2s', 'stage-d1-to-d2-p3', 'stage-d1-to-d2-p4', 'stage-d1-to-d2-p5',
  'stage-d1-to-d2-p6', 'stage-d1-to-d2-p7', 'stage-d1-to-d2-p8', 'stage-d1-to-d2-p9', 'stage-d1-to-d2-rule-keys',
  'stage-d2-to-d3-2d', 'stage-d2-to-d3-rule-keys', 'stage-d2-to-d3-t1', 'stage-d2-to-d3-t10', 'stage-d2-to-d3-t11',
  'stage-d2-to-d3-t11c', 'stage-d2-to-d3-t12', 'stage-d2-to-d3-t13', 'stage-d2-to-d3-t14', 'stage-d2-to-d3-t15',
  'stage-d2-to-d3-t2s', 'stage-d2-to-d3-t3', 'stage-d2-to-d3-t4', 'stage-d2-to-d3-t5', 'stage-d2-to-d3-t6',
  'stage-d2-to-d3-t7', 'stage-d2-to-d3-t8', 'stage-d2-to-d3-t9',
  'stage-eng-frame-2d', 'stage-eng-frame-e1', 'stage-eng-frame-e2', 'stage-eng-frame-e3', 'stage-eng-frame-e4',
  'stage-eng-frame-e5', 'stage-eng-frame-e6', 'stage-eng-frame-e7', 'stage-eng-frame-e7r', 'stage-eng-frame-e8',
  'stage-eng-frame-e9', 'stage-eng-frame-eh', 'stage-eng-frame-er',
  'stage-eng-frame-lite-2d', 'stage-eng-frame-lite-e1', 'stage-eng-frame-lite-e2', 'stage-eng-frame-lite-e3',
  'stage-eng-frame-lite-e4', 'stage-eng-frame-lite-e5', 'stage-eng-frame-lite-e6', 'stage-eng-frame-lite-e7',
  'stage-eng-frame-lite-e7r', 'stage-eng-frame-lite-e8', 'stage-eng-frame-lite-e9', 'stage-eng-frame-lite-eh',
  'stage-eng-frame-lite-rule-keys', 'stage-eng-frame-lite-sh1', 'stage-eng-frame-lite-sh2', 'stage-eng-frame-lite-sh4',
  'stage-eng-frame-lite-sh7', 'stage-eng-frame-lite-sh8', 'stage-eng-frame-rule-keys', 'stage-eng-frame-sh1',
  'stage-eng-frame-sh2', 'stage-eng-frame-sh3', 'stage-eng-frame-sh4', 'stage-eng-frame-sh5', 'stage-eng-frame-sh6',
  'stage-eng-frame-sh7', 'stage-eng-frame-sh8',
  'stage-study-set-generate', 'stage-study-set-package', 'views-first-interior-pipeline',
])

const d1ToD2PackV6 = (selectionBool = false) => ({
  format: 1,
  stage: 'd1_to_d2',
  pack_version: 6,
  selection: selectionBool,
  approval_before_lock: true,
  cards: Object.fromEntries(
    SHEET_CARDS.map((c) => [
      c.key,
      {
        serves: !D1_TO_D2_DEFERRED_CARDS.includes(c.key),
        by_room: c.needsRooms === true,
      },
    ]),
  ),
  builders: {
    'builder-interior-room-3d': { serves: true, by_room: true, item: false },
    'builder-set-qa-packager': { serves: true, by_room: false, item: true },
  },
})

const seedWithD1ToD2Pack = (overrides = {}, selectionBool = false) => {
  const seed = emitSeed({ process: 'd1_to_d2', ...overrides })
  const rec = d1ToD2PackV6(selectionBool)
  seed.intent_processes = seed.intent_processes.map((p) =>
    p.key === 'd1_to_d2' ? { ...p, pack_version: rec.pack_version, pack_keys: rec } : p,
  )
  return seed
}

const canvasSheet = (code, status = 'approved') => ({
  id: String(code),
  code: 'RM ' + code,
  name: 'Room ' + code,
  status,
  roomVersion: 'v3',
  sheetFile: 'room_' + code + '_v3.png',
  editableSpec: {},
})

const withNotAndArrows = (db) => {
  const origFrom = db.client.from.bind(db.client)
  db.client.from = (table) => {
    const q = origFrom(table)
    q.not = (col, op, val) => (op === 'is' ? q.neq(col, val) : q)
    const origRun = q._run.bind(q)
    q._run = async () => {
      const requested = q._cols
      const jsonArrows =
        typeof requested === 'string' && requested.includes('->')
          ? requested.split(',').map((c) => c.trim()).filter((c) => c.includes('->'))
          : []
      if (jsonArrows.length) q._cols = '*'
      const res = await origRun()
      if (jsonArrows.length && Array.isArray(res.data)) {
        res.data = res.data.map((row) => {
          const next = { ...row }
          for (const expr of jsonArrows) {
            const m = /^(\w+)(-?->)(\w+)$/.exec(expr)
            if (m && row[m[1]] && typeof row[m[1]] === 'object') {
              const v = row[m[1]][m[3]]
              next[m[3]] = m[2] === '->>' && v != null ? String(v) : v
            }
          }
          return next
        })
      }
      return res
    }
    return q
  }
  return db
}

async function runEmit(seed, selection, opts = {}) {
  const db = createFakeDb(seed)
  captureFetch()
  const restore = setEnv({
    PORTAL_URL: 'https://portal.test',
    PORTAL_SUPABASE_SERVICE_KEY: 'portal-key',
    INTENT_NOTIFY_CHANNEL: 'blueprint-mitch',
  })
  try {
    const result = await buildAndEmit('p1', 'u1', { client: db.client, selection, ...opts })
    return { result, db }
  } finally {
    restore()
  }
}

test('standards audit: all 17 sheet cards have non-empty unified standards, page-* docs, and 100% real intent_standards slugs', () => {
  eq(LIVE_INTENT_STANDARDS_SLUGS.size, 181)
  eq(SHEET_CARDS.length, 17)
  for (const card of SHEET_CARDS) {
    ok(card.standards.length > 0, `card ${card.key} has empty standards`)
    ok(hasPageStandard(card.key), `card ${card.key} lacks a page-* standard`)
    if (card.boardCard && Object.prototype.hasOwnProperty.call(SHEET_CARD_DOC_SLUGS, card.boardCard)) {
      for (const tableSlug of SHEET_CARD_DOC_SLUGS[card.boardCard]) {
        ok(card.standards.includes(tableSlug), `card ${card.key} missing ${tableSlug} from SHEET_CARD_DOC_SLUGS.${card.boardCard}`)
      }
    }
  }
  const allReferencedSlugs = new Set([
    ...SHEET_CARDS.flatMap((c) => c.standards),
    ...BUILDERS.flatMap((b) => b.standards),
    ...Object.values(SHEET_CARD_DOC_SLUGS).flat(),
    ...Object.values(ROOM_FILE_BY_ROLE).filter(Boolean),
    ...Object.values(MEP_TRADE_DOC_SLUGS).flat(),
    ...PROJECT_STANDARD_SLUGS,
    ...HOUSE_EXTRA_SLUGS,
    ...Object.values(DOMAIN_DOC_SLUGS).flat(),
  ])
  const missingInLive = [...allReferencedSlugs].filter((s) => !LIVE_INTENT_STANDARDS_SLUGS.has(s))
  const seedSlugs = new Set(STANDARDS.map((s) => s.slug))
  const missingInSeeds = [...allReferencedSlugs].filter((s) => !s.startsWith('learnings-') && !seedSlugs.has(s))
  eq(missingInLive, [])
  eq(missingInSeeds, [])
})

test('d1_to_d2 sheet-only lock & emit: ticks Exterior Elevations alone with 0 rooms, skips unapproved/untyped interior rooms, and sets in_emission false', async () => {
  // Room 106 is untyped & unreviewed; room 113 is approved; SITE is draft on canvas
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', rooms: [canvasSheet('113', 'approved'), canvasSheet('SITE', 'draft')] },
  }
  const rooms = [
    { id: 'rsite', project_id: 'p1', section_code: 'SITE', name: 'Site Plan (A100.2)', role: 'site', needs_2d: true, review_state: '2d_approved', sort_order: -1, model_state: {} },
    houseRow(),
    roomRow(106, { name: 'Kitchen', role: null, needs_2d: null, review_state: 'unreviewed' }),
    roomRow(113, { name: 'M Bath', role: 'primary-bath', needs_2d: true, review_state: '2d_approved' }),
  ]
  const decisions = [
    { id: 'dh1', project_id: 'p1', room_id: 'house', topic: 'A105 west windows', value: 'Swap to casements', status: 'active', source: 'redline', source_ref: null, kind: 'sheet.annotate', sheet_code: 'A105', params: {}, created_at: '2026-12-21T10:00:00Z' },
    // Untyped decision on unticked room 106 must NOT block a sheet-only lock!
    { id: 'd106', project_id: 'p1', room_id: 'room106', topic: 'island', value: '10ft island', status: 'active', source: 'manual', source_ref: null, kind: null, params: {}, created_at: '2026-12-21T10:00:00Z' },
  ]
  try {
    const { result, db } = await runEmit(seedWithD1ToD2Pack({ rooms, decisions }), ticked(['a105-a106'], [], []))
    eq([result.ok, result.written, result.version], [true, true, 1])

    const emitted = db.rows('intent_emissions')[0]
    const v1 = emitted.intent_json
    const v2 = emitted.intent_v2_json

    eq(validateContractV2(v2, [{ kind: 'sheet.annotate' }, { kind: 'context' }]), [])
    eq([v1.process, v1.selected_sheet_cards, v1.selected_builders, v1.selected_rooms], ['d1_to_d2', ['a105-a106'], [], []])
    eq([v2.process, v2.selected_sheet_cards, v2.selected_builders, v2.selected_rooms], ['d1_to_d2', ['a105-a106'], [], []])
    ok(v1.pinned_standards.some((p) => p.slug === 'page-a105' && p.version >= 1), 'v1 carries pinned_standards with live versions')
    eq(v2.pinned_standards, v1.pinned_standards)
    eq(v2.house.work_items[0].board_card, 'elevations')

    // Every non-HOUSE room has in_emission: false on BOTH v1 and v2
    eq(
      v1.rooms.map((r) => [r.section_code, r.in_emission]),
      [
        ['SITE', false],
        ['HOUSE', true],
        ['106', false],
        ['113', false],
      ],
    )
    eq(
      v2.rooms.map((r) => [r.section_code, r.in_emission, r.work_items.length]),
      [
        ['SITE', false, 0],
        ['106', false, 0],
        ['113', false, 0],
      ],
    )
  } finally {
    delete globalThis.__codieMatrix
  }
})

test('d1_to_d2 combined sheet + room, room-only, whole-house, a107 needsRooms, and 0-picked refusal', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', rooms: [canvasSheet('113', 'approved'), canvasSheet('106', 'draft')] },
  }
  const rooms = [
    houseRow(),
    roomRow(106, { name: 'Kitchen', role: 'kitchen', needs_2d: true, review_state: '2d_approved' }),
    roomRow(113, { name: 'M Bath', role: 'primary-bath', needs_2d: true, review_state: '2d_approved' }),
  ]
  try {
    // 1) Sheet + Room 113 (while 106 is still draft on canvas) -> succeeds!
    const both = await runEmit(seedWithD1ToD2Pack({ rooms }, true), ticked(['a105-a106', 'a400'], [], ['113']))
    eq([both.result.ok, both.result.written], [true, true])
    const v1Both = both.db.rows('intent_emissions')[0].intent_json
    const v2Both = both.db.rows('intent_emissions')[0].intent_v2_json
    eq([v1Both.selected_sheet_cards, v1Both.selected_rooms], [['a105-a106', 'a400'], ['113']])
    eq([v2Both.selected_sheet_cards, v2Both.selected_rooms], [['a105-a106', 'a400'], ['113']])
    ok(v2Both.pinned_standards.some((p) => p.slug === 'page-a400-stairs'), 'pins page-a400-stairs for a400')
    eq(v2Both.rooms.map((r) => [r.section_code, r.in_emission]), [['106', false], ['113', true]])

    // 2) Room-only (113) -> succeeds with selected_sheet_cards: []
    const roomOnly = await runEmit(seedWithD1ToD2Pack({ rooms }), ticked([], [], ['113']))
    eq([roomOnly.result.ok, roomOnly.db.rows('intent_emissions')[0].intent_v2_json.selected_sheet_cards, roomOnly.db.rows('intent_emissions')[0].intent_v2_json.selected_rooms], [true, [], ['113']])

    // 3) Whole-house (106 + 113 both approved) -> succeeds with all rooms in_emission: true
    globalThis.__codieMatrix = {
      p1: { project_id: 'p1', rooms: [canvasSheet('113', 'approved'), canvasSheet('106', 'approved')] },
    }
    const whole = await runEmit(seedWithD1ToD2Pack({ rooms }), ticked([], [], ['106', '113']))
    eq([whole.result.ok, whole.db.rows('intent_emissions')[0].intent_v2_json.rooms.every((r) => r.in_emission === true)], [true, true])

    // 4) a107 Interior Room Sheets with 0 rooms -> refused; with room 113 -> succeeds!
    const a107NoRoom = await runEmit(seedWithD1ToD2Pack({ rooms }), ticked(['a107'], [], []))
    eq([a107NoRoom.result.ok, a107NoRoom.db.rows('intent_emissions').length], [false, 0])
    ok(a107NoRoom.result.errors.some((e) => e.includes('Interior Room Sheets works room by room: pick at least one room')), JSON.stringify(a107NoRoom.result.errors))

    const a107With113 = await runEmit(seedWithD1ToD2Pack({ rooms }), ticked(['a107'], [], ['113']))
    eq([a107With113.result.ok, a107With113.db.rows('intent_emissions')[0].intent_v2_json.selected_sheet_cards], [true, ['a107']])
    ok(a107With113.db.rows('intent_emissions')[0].intent_v2_json.pinned_standards.some((p) => p.slug === 'page-a107-interiors'))

    // 5) 0 sheet cards, 0 builders, 0 rooms -> refused, nothing written!
    const nothing = await runEmit(seedWithD1ToD2Pack({ rooms }), ticked([], [], []))
    eq([nothing.result.ok, nothing.db.rows('intent_emissions').length], [false, 0])
    ok(nothing.result.errors.some((e) => e.includes('At least one room must be ticked')), JSON.stringify(nothing.result.errors))
  } finally {
    delete globalThis.__codieMatrix
  }
})

test('MEP trade cards (a108-1, a109-1, a110) & 4 new cards: MEP refused on d1_to_d2 (resolveSelection, buildAndEmit, POST /api/emit) and allowed on custom; new cards emit on both', async () => {
  // Refused on d1_to_d2 even if pack_keys had serves:true
  for (const mepKey of ['a108-1', 'a109-1', 'a110']) {
    const rSel = resolveSelection(D1_TO_D2, { cards: [mepKey], rooms: [] }, { rooms: ['101', 'HOUSE'], last: null })
    const rMenu = resolveRoomMenuSelection(D1_TO_D2, { cards: [mepKey], rooms: [] }, { rooms: ['101', 'HOUSE'], last: null, board: 'rooms' })
    eq([rSel.ok, rMenu.ok], [false, false])
    ok(rSel.errors[0].includes(mepKey) && rSel.errors[0].includes(D1_TO_D2_DEFERRED_NOTE), rSel.errors[0])

    const { result, db } = await runEmit(seedWithD1ToD2Pack(), ticked([mepKey], [], []))
    eq([result.ok, db.rows('intent_emissions').length], [false, 0])
    ok(result.errors[0].includes(mepKey) && result.errors[0].includes('deferred on Draft 1 to Draft 2'), result.errors[0])
  }

  // Allowed on custom (all 3 MEP cards + all 4 new cards a100-4, a105-1, a106-5, a400)
  const customAll = await runEmit(
    emitSeed({ process: CUSTOM }),
    ticked(['a100-4', 'a105-1', 'a106-5', 'a400', 'a108-1', 'a109-1', 'a110'], [], []),
  )
  eq([customAll.result.ok, customAll.result.written], [true, true])
  eq(
    customAll.db.rows('intent_emissions')[0].intent_v2_json.selected_sheet_cards,
    ['a100-4', 'a105-1', 'a106-5', 'a400', 'a108-1', 'a109-1', 'a110'],
  )

  // All 4 new cards also emit cleanly on d1_to_d2
  const d2NewCards = await runEmit(
    seedWithD1ToD2Pack(),
    ticked(['a100-4', 'a105-1', 'a106-5', 'a400'], [], []),
  )
  eq([d2NewCards.result.ok, d2NewCards.result.written], [true, true])
  eq(d2NewCards.db.rows('intent_emissions')[0].intent_v2_json.selected_sheet_cards, ['a100-4', 'a105-1', 'a106-5', 'a400'])

  // Before pack_sync.py push --stage d1_to_d2 updates pack_keys (default seeds.mjs has cards: {}), emit-pack-check refuses card selection cleanly
  const beforePush = await runEmit(emitSeed({ process: 'd1_to_d2' }), ticked(['a105-a106'], [], []))
  eq([beforePush.result.ok, (beforePush.result.nothingBuilt || []).map((x) => x.key)], [false, ['a105-a106']])

  // POST /api/emit programmatic selection: refuses MEP on d1_to_d2 with 422, emits a105-a106 alone with 200
  const dbRoute = createFakeDb(seedWithD1ToD2Pack())
  selectDb(dbRoute)
  captureFetch()
  const restore = setEnv({
    EMIT_SECRET: 'emit-secret',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    NEXT_PUBLIC_SUPABASE_URL: 'https://db.test',
    PORTAL_URL: null,
  })
  try {
    const badRes = await emitRoute.POST(
      new Request('http://test.local/api/emit', {
        method: 'POST',
        headers: { 'x-emit-secret': 'emit-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ project_id: 'p1', selected_sheet_cards: ['a108-1'], selected_rooms: [] }),
      }),
    )
    const badBody = await jsonOf(badRes)
    eq([badRes.status, badBody.ok, dbRoute.rows('intent_emissions').length], [422, false, 0])

    const okRes = await emitRoute.POST(
      new Request('http://test.local/api/emit', {
        method: 'POST',
        headers: { 'x-emit-secret': 'emit-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ project_id: 'p1', selected_sheet_cards: ['a105-a106'], selected_rooms: [] }),
      }),
    )
    const okBody = await jsonOf(okRes)
    eq([okRes.status, okBody.ok, okBody.written, dbRoute.rows('intent_emissions').length], [200, true, true, 1])
    eq(dbRoute.rows('intent_emissions')[0].intent_v2_json.selected_sheet_cards, ['a105-a106'])
    eq(dbRoute.rows('intent_emissions')[0].intent_v2_json.selected_rooms, [])
  } finally {
    restore()
    selectDb(null)
  }
})

test('Lock & Emit UI (EmitPage SSR + ContractPackage): d1_to_d2 renders House Sheets and Rooms side-by-side, greys out MEP cards, and enables sheet-only lock', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', rooms: [canvasSheet('113', 'approved'), canvasSheet('106', 'draft')] },
  }
  const rooms = [
    houseRow(),
    roomRow(106, { name: 'Kitchen', role: 'kitchen', needs_2d: true, review_state: 'unreviewed' }),
    roomRow(113, { name: 'M Bath', role: 'primary-bath', needs_2d: true, review_state: '2d_approved' }),
  ]
  const seed = seedWithD1ToD2Pack({ rooms })
  const db = withNotAndArrows(createFakeDb(seed))
  selectDb(db)
  try {
    const pageEl = await EmitPage({
      params: Promise.resolve({ id: 'p1' }),
      searchParams: Promise.resolve({}),
    })
    const html = renderToStaticMarkup(pageEl)
    ok(html.includes('data-sheet-and-room-picker') && html.includes('lg:grid-cols-2'), 'side-by-side grid rendered on d1_to_d2')
    ok(html.includes('data-sheet-cards-menu') && html.includes('House sheets in this emission'), 'House sheets column rendered')
    ok(html.includes('data-room-menu') && html.includes('Rooms in this emission'), 'Rooms column rendered')

    // All 17 cards rendered: 13 enabled (incl. a105-a106 Exterior Elevations) + 4 disabled (3 MEP + a106-4 Building Sections)
    const allowedKeys = cardsAllowed(D1_TO_D2).map((c) => c.key)
    eq(cardsShown(D1_TO_D2).length, 17)
    eq(allowedKeys.length, 13)
    ok(allowedKeys.includes('a105-a106'), 'Exterior Elevations (a105-a106) stays allowed on d1_to_d2')
    ok(!allowedKeys.includes('a106-4'), 'Building Sections (a106-4) is excluded from cardsAllowed(D1_TO_D2)')
    ok(D1_TO_D2_DEFERRED_CARDS.every((k) => !allowedKeys.includes(k)), 'all 3 MEP cards are excluded from cardsAllowed(D1_TO_D2)')

    const cardLabelHtml = (cardKey) => {
      const m = new RegExp(`<label[^>]*data-sheet-card="${cardKey}"[^>]*>[\\s\\S]*?<\\/label>`).exec(html)
      return m ? m[0] : ''
    }
    for (const c of SHEET_CARDS) {
      const wantDisabled = isCardDisabled(D1_TO_D2, c.key)
      ok(
        html.includes(`data-sheet-card="${c.key}" data-card-disabled="${wantDisabled ? 'true' : 'false'}"`),
        `card ${c.key} disabled attribute mismatch`,
      )
    }
    const deferredBadges = [...html.matchAll(/<span[^>]*data-card-deferred[^>]*>([^<]*)<\/span>/g)].map((m) => m[1])
    eq(deferredBadges.length, 4)
    eq(deferredBadges.filter((txt) => txt === D1_TO_D2_DEFERRED_NOTE).length, 3)
    eq(deferredBadges.filter((txt) => txt === D1_TO_D2_HOUSE_FIRST_NOTE).length, 1)
    ok(cardLabelHtml('a106-4').includes('data-card-disabled="true"') && cardLabelHtml('a106-4').includes(D1_TO_D2_HOUSE_FIRST_NOTE), 'a106-4 renders disabled with house-first caption')
    ok(cardLabelHtml('a105-a106').includes('data-card-disabled="false"') && !cardLabelHtml('a105-a106').includes('data-card-deferred'), 'a105-a106 renders enabled without disabled caption')
    for (const mepKey of D1_TO_D2_DEFERRED_CARDS) {
      ok(cardLabelHtml(mepKey).includes('data-card-disabled="true"') && cardLabelHtml(mepKey).includes(D1_TO_D2_DEFERRED_NOTE), `${mepKey} renders disabled with MEP deferred caption`)
    }
    ok(
      html.includes('Building Sections need the whole house modelled first and are not offered on Draft 1 to Draft 2.'),
      'renders Building Sections house-first explanation sentence in House sheets header',
    )

    // Sheet-only selection in ContractPackage on d1_to_d2 enables Lock & Emit button despite unreviewed/unapproved room 106!
    const packRec = d1ToD2PackV6(false)
    const noop = async () => {}
    const pkgCards = SHEET_CARDS.map((c) => ({
      key: c.key,
      title: c.title,
      sheets: c.sheets,
      note: c.note,
      standards: c.standards.map((slug) => ({ slug, version: 2 })),
      needsRooms: c.needsRooms === true,
      disabled: isCardDisabled(D1_TO_D2, c.key),
      disabledReason: cardDisabledReason(D1_TO_D2, c.key),
    }))
    const pkgRooms = [
      { section_code: 'HOUSE', name: 'House-Level', review_state: 'confirmed', blocking: 0, needs_2d: null, canvasApproved: false, waiting: null, v2Errors: [] },
      { section_code: '106', name: 'Kitchen', review_state: 'unreviewed', blocking: 2, needs_2d: true, canvasApproved: false, waiting: { section_code: '106', name: 'Kitchen', review_state: 'unreviewed', reason: 'board', says: 'unreviewed' }, v2Errors: ['Room 106 Kitchen: no role chosen'] },
    ]
    const htmlSheetOnly = renderToStaticMarkup(
      React.createElement(ContractPackage, {
        projectId: 'p1',
        processKey: 'd1_to_d2',
        processTitle: 'Draft 1 to Draft 2',
        emit: noop,
        switchProcess: noop,
        cards: pkgCards,
        builders: [],
        defaults: { process: 'd1_to_d2', selected_sheet_cards: ['a105-a106', 'a108-1'], selected_builders: [], selected_rooms: [] },
        rooms: pkgRooms,
        gatesPass: false,
        gateCounts: { houseBlocking: 0, totalBlocking: 2, unassignedImages: 0 },
        current: null,
        nextVersion: 1,
        gates: null,
        warnings: null,
        footer: null,
        refusals: [],
        pack: { pack_version: packRec.pack_version, pack_keys: packRec },
        roomMenu: true,
        board: 'rooms',
        canvasApproval: { asked: true, why: 'process', problem: null, canvasPath: '/projects/p1/canvas' },
        houseV2Errors: [],
      }),
    )
    // Disabled a108-1 stripped from hidden inputs; only a105-a106 posted; 0 rooms posted; button ENABLED!
    eq([...htmlSheetOnly.matchAll(/name="card" value="([^"]+)"/g)].map((m) => m[1]), ['a105-a106'])
    eq([...htmlSheetOnly.matchAll(/name="room" value="([^"]+)"/g)].map((m) => m[1]), [])
    ok(!htmlSheetOnly.includes('data-refusals'), 'sheet-only d1_to_d2 has zero refusals despite unready room 106')
    ok(htmlSheetOnly.includes('>Lock &amp; Emit contract v1<'), 'Lock & Emit button is enabled for sheet-only d1_to_d2')
  } finally {
    selectDb(null)
    delete globalThis.__codieMatrix
  }
})

test('board_card stamping from SheetCardPage addDecision + ROOM_FILE_BY_ROLE room packs in emitted intent_v2.json', async () => {
  const rooms = [
    houseRow(),
    roomRow(101, { name: 'Foyer', role: 'foyer', needs_2d: false }),
    roomRow(102, { name: 'Entry Vestibule', role: 'entry', needs_2d: false }),
    roomRow(103, { name: 'Shop', role: 'workshop', needs_2d: false }),
    roomRow(104, { name: 'Media Lounge', role: 'game-room', needs_2d: false }),
    roomRow(105, { name: 'Media Bar', role: 'media-bar', needs_2d: false }),
    roomRow(106, { name: 'Tasting Bar', role: 'commercial-bar', needs_2d: false }),
  ]
  const db = createFakeDb(seedWithD1ToD2Pack({ rooms }))
  selectDb(db)
  captureFetch()
  const restore = setEnv({ PORTAL_URL: null })
  try {
    // Submit a sheet note through addDecision just as /projects/p1/sheetcard/elevations does
    const form = new FormData()
    form.set('project_id', 'p1')
    form.set('room_id', 'house')
    form.set('card_key', 'elevations')
    form.set('sheet_code', 'A106')
    form.set('kind', 'sheet.annotate')
    form.set('topic', 'front porch tags')
    form.set('value', 'Align top-row window tags')
    await addDecision(form)

    // Also add notes for generalNotes (A100.4), materials (A105.1), energy (A106.5), stair (A400), and house-wide finish without a card
    const form2 = new FormData()
    form2.set('project_id', 'p1')
    form2.set('room_id', 'house')
    form2.set('card_key', 'details')
    form2.set('sheet_code', 'A400')
    form2.set('kind', 'sheet.annotate')
    form2.set('topic', 'stair callout')
    form2.set('value', 'Dimension tread nosing')
    await addDecision(form2)

    const form3 = new FormData()
    form3.set('project_id', 'p1')
    form3.set('room_id', 'house')
    form3.set('kind', 'sheet.annotate')
    form3.set('topic', 'general finish')
    form3.set('value', 'Consistent matte black hardware')
    await addDecision(form3)

    const res = await buildAndEmit('p1', 'u1', {
      client: db.client,
      selection: ticked(['a105-a106', 'a400'], [], ['101', '102', '103', '104', '105', '106']),
    })
    eq([res.ok, res.written], [true, true])
    const v2 = db.rows('intent_emissions')[0].intent_v2_json
    eq(validateContractV2(v2, [{ kind: 'sheet.annotate' }, { kind: 'context' }]), [])

    // Verify board_card stamped cleanly on card notes and omitted on non-card house prose
    eq(
      v2.house.work_items.map((w) => [w.summary.split(':')[0], w.board_card ?? null, w.params]),
      [
        ['front porch tags', 'elevations', {}],
        ['stair callout', 'details', {}],
        ['general finish', null, {}],
      ],
    )

    // Verify every new ROOM_FILE_BY_ROLE mapping attaches with live version pin on rooms[].context_pack
    const firstSlugOf = (code) => v2.rooms.find((r) => r.section_code === code)?.context_pack?.[0]
    eq(
      [
        firstSlugOf('101')?.slug,
        firstSlugOf('102')?.slug,
        firstSlugOf('103')?.slug,
        firstSlugOf('104')?.slug,
        firstSlugOf('105')?.slug,
        firstSlugOf('106')?.slug,
        ['101', '102', '103', '104', '105', '106'].every((c) => typeof firstSlugOf(c)?.version === 'number' && firstSlugOf(c).version >= 1),
      ],
      ['room-foyers', 'room-foyers', 'room-workshops', 'room-media-bars', 'room-media-bars', 'room-commercial-bars', true],
    )
  } finally {
    restore()
    selectDb(null)
  }
})

test('sectionsdefer1: Building Sections (a106-4) is refused on d1_to_d2 (resolveSelection, buildAndEmit, POST /api/emit) with house-first note and accepted on custom, while Exterior Elevations (a105-a106) and MEP cards stay as before', async () => {
  eq(D1_TO_D2_HOUSE_FIRST_CARDS, ['a106-4'])
  eq([isCardDisabled(D1_TO_D2, 'a106-4'), cardDisabledReason(D1_TO_D2, 'a106-4')], [true, D1_TO_D2_HOUSE_FIRST_NOTE])
  eq([isCardDisabled(CUSTOM, 'a106-4'), cardDisabledReason(CUSTOM, 'a106-4'), cardsAllowed(CUSTOM).some((c) => c.key === 'a106-4')], [false, null, true])
  eq([isCardDisabled(D1_TO_D2, 'a105-a106'), cardDisabledReason(D1_TO_D2, 'a105-a106'), cardsAllowed(D1_TO_D2).some((c) => c.key === 'a105-a106')], [false, null, true])

  const rSel = resolveSelection(D1_TO_D2, { cards: ['a106-4'], rooms: [] }, { rooms: ['101', 'HOUSE'], last: null })
  const rMenu = resolveRoomMenuSelection(D1_TO_D2, { cards: ['a106-4'], rooms: [] }, { rooms: ['101', 'HOUSE'], last: null, board: 'rooms' })
  eq([rSel.ok, rMenu.ok], [false, false])
  ok(
    rSel.errors[0].includes('Building Sections') &&
      rSel.errors[0].includes('a106-4') &&
      rSel.errors[0].includes(D1_TO_D2_HOUSE_FIRST_NOTE) &&
      rSel.errors[0].includes('not offered on Draft 1 to Draft 2') &&
      !rSel.errors[0].includes('Draft 2 to Draft 3'),
    rSel.errors[0],
  )
  eq(rMenu.errors, rSel.errors)

  // Accepted on custom via resolveSelection and buildAndEmit
  const rCustom = resolveSelection(CUSTOM, { cards: ['a106-4'], rooms: [] }, { rooms: ['101', 'HOUSE'], last: null })
  eq(rCustom, { ok: true, selection: { process: 'custom', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: [] } })

  const d2Blocked = await runEmit(seedWithD1ToD2Pack(), ticked(['a106-4'], [], []))
  eq([d2Blocked.result.ok, d2Blocked.db.rows('intent_emissions').length], [false, 0])
  ok(
    d2Blocked.result.errors[0].includes('a106-4') && d2Blocked.result.errors[0].includes(D1_TO_D2_HOUSE_FIRST_NOTE),
    d2Blocked.result.errors[0],
  )

  const customSections = await runEmit(emitSeed({ process: CUSTOM }), ticked(['a106-4'], [], []))
  eq([customSections.result.ok, customSections.result.written], [true, true])
  eq(customSections.db.rows('intent_emissions')[0].intent_v2_json.selected_sheet_cards, ['a106-4'])
  ok(customSections.db.rows('intent_emissions')[0].intent_v2_json.pinned_standards.some((p) => p.slug === 'page-a106-1'))
  ok(customSections.db.rows('intent_emissions')[0].intent_v2_json.pinned_standards.some((p) => p.slug === 'page-a106-4'))

  // POST /api/emit refuses a106-4 on d1_to_d2 with 422 and house-first note
  const dbRoute = createFakeDb(seedWithD1ToD2Pack())
  selectDb(dbRoute)
  captureFetch()
  const restore = setEnv({
    EMIT_SECRET: 'emit-secret',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    NEXT_PUBLIC_SUPABASE_URL: 'https://db.test',
    PORTAL_URL: null,
  })
  try {
    const badRes = await emitRoute.POST(
      new Request('http://test.local/api/emit', {
        method: 'POST',
        headers: { 'x-emit-secret': 'emit-secret', 'content-type': 'application/json' },
        body: JSON.stringify({ project_id: 'p1', selected_sheet_cards: ['a106-4'], selected_rooms: [] }),
      }),
    )
    const badBody = await jsonOf(badRes)
    eq([badRes.status, badBody.ok, dbRoute.rows('intent_emissions').length], [422, false, 0])
    ok(badBody.errors[0].includes('a106-4') && badBody.errors[0].includes(D1_TO_D2_HOUSE_FIRST_NOTE), JSON.stringify(badBody.errors))
  } finally {
    restore()
    selectDb(null)
  }
})

await run()
