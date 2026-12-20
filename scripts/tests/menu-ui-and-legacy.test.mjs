// Stage C (M1 UI & M5 Legacy Emissions, Section 5 item 5 + UI verification):
// - Old emissions without in_emission and without selected_rooms read as holding every room everywhere.
// - ContractPackage & EmitPage render the Stage C room menu on non-card room-board processes, keep HOUSE always in without a tick,
//   fade unticked rooms, post hidden name="room" inputs, and leave card-package / frame processes unchanged.
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { standInFor } from '../test-support/own.mjs'
import { emitSeed, roomRow, houseRow } from '../test-support/seeds.mjs'

globalThis.__ReactForLinkStub = React
standInFor({
  'next/link':
    "data:text/javascript,export default function Link({ href, children, ...rest }) { return globalThis.__ReactForLinkStub.createElement('a', { href: typeof href === 'string' ? href : String(href || ''), ...rest }, children) }",
})

const {
  defaultRoomMenuSelection,
  emittedRoomCodes,
  isRoomInEmission,
  offersRoomMenu,
  selectionFromContract,
} = await import('@/lib/contract-selection')
const { projectProgress } = await import('@/lib/progress')
const { loadOverview } = await import('@/lib/overview')
const { sameAsEmitted } = await import('@/lib/emit-same')
const { deriveCardImpact } = await import('@/lib/change-orders')
const { ContractPackage } = await import('@/components/contract-package')
const EmitPageMod = await import('@/app/(app)/projects/[id]/emit/page')

const sheet = (code, status = 'approved') => ({
  id: String(code),
  code: 'RM ' + code,
  name: 'Room ' + code,
  status,
  roomVersion: 'v10',
  sheetFile: 'room_' + code + '_v10.png',
  baselineFile: 'room_' + code + '_base.png',
  editableSpec: {},
})

// ---- Item 5: emissions without in_emission and without selected_rooms read as whole projects ----
test('menu 5a: old emissions without in_emission and without selected_rooms count every room in helpers, defaults, sameAsEmitted, and change-orders', () => {
  const legacyV1 = {
    project: { name: 'Example', client: null, emitted_version: 1, emitted_at: '2026-12-01T00:00:00Z' },
    rooms: [
      { section_code: 'HOUSE', name: 'House-Level (global)', review_state: 'confirmed', area_sf: null, model_state: {}, decisions: [], open_questions: [], redline_notes: [], images: [] },
      { section_code: '101', name: 'Foyer', review_state: '2d_approved', area_sf: 120, model_state: {}, decisions: [], open_questions: [], redline_notes: [], images: [] },
      { section_code: '102', name: 'Closet', review_state: '2d_approved', area_sf: 80, model_state: {}, decisions: [], open_questions: [], redline_notes: [], images: [] },
      { section_code: '103', name: 'Kitchen', review_state: '2d_approved', area_sf: 300, model_state: {}, decisions: [], open_questions: [], redline_notes: [], images: [] },
    ],
    unassigned_images: 0,
    parked_images: 0,
  }
  const legacyV2 = {
    schema: 'intent-contract/2.0',
    project: { name: 'Example', slug: 'example', doc: null, client: null },
    version: 1,
    emitted_at: '2026-12-01T00:00:00Z',
    sha256_intent: 'abc',
    worker_model: 'x',
    vocabulary: { status: 'locked', kinds: 2 },
    rooms: [
      { section_code: '101', name: 'Foyer', role: 'foyer', needs_2d: true, shell_changed: false, level: 'Level 1', sheet_group: 'A107', model_state: {}, work_items: [], context: [], opens: [], inspo: [] },
      { section_code: '102', name: 'Closet', role: 'closet', needs_2d: true, shell_changed: false, level: 'Level 1', sheet_group: 'A107', model_state: {}, work_items: [], context: [], opens: [], inspo: [] },
      { section_code: '103', name: 'Kitchen', role: 'kitchen', needs_2d: true, shell_changed: false, level: 'Level 1', sheet_group: 'A107', model_state: {}, work_items: [], context: [], opens: [], inspo: [] },
    ],
    house: { work_items: [], context: [], opens: [], defaults_applied: [], build_specs: { fields: {}, confirmed: false, provenance: [], standards: [] } },
    site: { work_items: [] },
    electrical: { work_items: [] },
    plumbing: { work_items: [] },
    hvac: { work_items: [] },
    rules: [],
  }

  // Every room in legacyV1 and legacyV2 counts as in_emission
  eq(legacyV1.rooms.map((r) => isRoomInEmission(legacyV1, r)), [true, true, true, true])
  eq(legacyV2.rooms.map((r) => isRoomInEmission(legacyV2, r)), [true, true, true])
  eq(emittedRoomCodes(legacyV1), ['101', '102', '103'])
  eq(emittedRoomCodes(legacyV2), ['101', '102', '103'])

  // Starting selection on Lock & Emit ticks every board room when last emission is pre-Stage-C
  const lastSel = selectionFromContract(legacyV1)
  const startFromLegacy = defaultRoomMenuSelection('d1_to_d2', lastSel, ['101', '102', '103'], 'rooms')
  eq(startFromLegacy.selected_rooms, ['101', '102', '103'])

  // When last emission was a partial Stage C emission (only 102), starting selection ticks only 102
  const partialV1 = {
    ...legacyV1,
    selected_rooms: ['102'],
    rooms: legacyV1.rooms.map((r) => ({ ...r, in_emission: r.section_code === 'HOUSE' || r.section_code === '102' })),
  }
  const startFromPartial = defaultRoomMenuSelection('d1_to_d2', selectionFromContract(partialV1), ['101', '102', '103'], 'rooms')
  eq(startFromPartial.selected_rooms, ['102'])

  // sameAsEmitted treats an old whole-project emission as identical to a new whole-project emission with all rooms ticked
  const newWholeV1 = {
    ...legacyV1,
    selected_rooms: ['101', '102', '103'],
    rooms: legacyV1.rooms.map((r) => ({ ...r, in_emission: true })),
  }
  const newWholeV2 = {
    ...legacyV2,
    selected_rooms: ['101', '102', '103'],
    rooms: legacyV2.rooms.map((r) => ({ ...r, in_emission: true })),
    house: { ...legacyV2.house, in_emission: true },
  }
  eq(
    sameAsEmitted({ version: 1, intent_json: legacyV1, intent_v2_json: legacyV2, v2_errors: null }, newWholeV1, newWholeV2, null),
    true,
  )

  // deriveCardImpact treats all legacyV2 rooms as in the emission, so changing room 103 registers impact
  const boardAfterChange = [
    { section_code: '101', name: 'Foyer', role: 'foyer', needs_2d: true, level: 'Level 1', sheet_group: 'A107', shell_changed: false, lines: [] },
    { section_code: '102', name: 'Closet', role: 'closet', needs_2d: true, level: 'Level 1', sheet_group: 'A107', shell_changed: false, lines: [] },
    { section_code: '103', name: 'Kitchen', role: 'kitchen', needs_2d: true, level: 'Level 1', sheet_group: 'A107', shell_changed: true, lines: [] },
  ]
  const legacyImpact = deriveCardImpact({ last: legacyV2, rooms: boardAfterChange, houseLines: [], specs: { fields: {}, confirmed: false } })
  ok(legacyImpact.size > 0, 'expected change on room 103 to count against legacy whole-project emission')
  const partialV2 = {
    ...legacyV2,
    selected_rooms: ['102'],
    rooms: legacyV2.rooms.map((r) => ({ ...r, in_emission: r.section_code === '102' })),
  }
  const partialImpact = deriveCardImpact({ last: partialV2, rooms: boardAfterChange, houseLines: [], specs: { fields: {}, confirmed: false } })
  eq(partialImpact.size, 0)
})

test('menu 5b: progress tracker, overview, and EmitPage treat old emissions without in_emission as whole projects and partial emissions by their ticked rooms', async () => {
  globalThis.__codieMatrix = {
    p1: { project: 'Example', version: 'v1', rooms: [sheet(101), sheet(102), sheet(103)], project_id: 'p1' },
  }
  const rooms = [
    houseRow(),
    roomRow(101, { name: 'Foyer', needs_2d: true, review_state: '2d_approved' }),
    roomRow(102, { name: 'Closet', needs_2d: true, review_state: '2d_approved' }),
    roomRow(103, { name: 'Kitchen', needs_2d: true, review_state: '2d_approved' }),
  ]
  const legacyEmissionRow = {
    id: 'em-legacy',
    project_id: 'p1',
    version: 1,
    emitted_at: '2026-12-18T10:00:00Z',
    blueprint_status: 'received',
    v2_work_items: 0,
    v2_errors: null,
    intent_json: {
      project: { name: 'Example', client: null, emitted_version: 1, emitted_at: '2026-12-18T10:00:00Z' },
      rooms: rooms.map((r) => ({ section_code: r.section_code, name: r.name, review_state: r.review_state })),
      unassigned_images: 0,
      parked_images: 0,
    },
    intent_v2_json: null,
  }

  // Progress & overview on legacy emission: whole project (all 3 rooms), no "X of Y rooms" partial suffix
  const withNot = (db) => {
    const origFrom = db.client.from.bind(db.client)
    db.client.from = (table) => {
      const q = origFrom(table)
      q.not = (col, op, val) => (op === 'is' ? q.neq(col, val) : q)
      const origRun = q._run.bind(q)
      q._run = async () => {
        const requested = q._cols
        const jsonArrows = typeof requested === 'string' && requested.includes('->')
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
  const dbLegacy = withNot(createFakeDb({
    ...emitSeed({ process: 'd1_to_d2', rooms, emissions: [legacyEmissionRow] }),
    intent_projects: [{ id: 'p1', name: 'Example', client: null, emitted_version: 1, process: 'd1_to_d2', status: 'locked', created_at: '2026-12-18T00:00:00Z' }],
  }))
  selectDb(dbLegacy)
  try {
    const [ovLegacy] = await loadOverview('p1')
    eq(ovLegacy.progress.steps.find((s) => s.key === 'lock')?.detail, 'contract v1')

    const pageEl = await EmitPageMod.default({
      params: Promise.resolve({ id: 'p1' }),
      searchParams: Promise.resolve({}),
    })
    const html = renderToStaticMarkup(pageEl)
    ok(html.includes('all 3 rooms'), 'expected Emission History to show "all 3 rooms" for pre-Stage-C emission')
    ok(html.includes('3 of 3 rooms ticked'), 'expected room menu to tick all 3 rooms after pre-Stage-C emission')
    eq((html.match(/name="room"/g) || []).length, 3)
  } finally {
    selectDb(null)
  }

  // Now test partial emission (only room 102 emitted while 103 is still unreviewed on the board)
  const roomsPartial = [
    houseRow(),
    roomRow(101, { name: 'Foyer', needs_2d: true, review_state: 'unreviewed' }),
    roomRow(102, { name: 'Closet', needs_2d: true, review_state: '2d_approved' }),
    roomRow(103, { name: 'Kitchen', needs_2d: null, role: null, review_state: 'unreviewed' }),
  ]
  const partialEmissionRow = {
    id: 'em-partial',
    project_id: 'p1',
    version: 2,
    emitted_at: '2026-12-19T10:00:00Z',
    blueprint_status: 'received',
    v2_work_items: 1,
    v2_errors: null,
    intent_json: {
      project: { name: 'Example', client: null, emitted_version: 2, emitted_at: '2026-12-19T10:00:00Z' },
      selected_rooms: ['102'],
      rooms: roomsPartial.map((r) => ({
        section_code: r.section_code,
        name: r.name,
        review_state: r.review_state,
        in_emission: r.section_code === 'HOUSE' || r.section_code === '102',
      })),
      unassigned_images: 0,
      parked_images: 0,
    },
    intent_v2_json: null,
  }
  const dbPartial = withNot(createFakeDb({
    ...emitSeed({ process: 'd1_to_d2', rooms: roomsPartial, emissions: [partialEmissionRow] }),
    intent_projects: [{ id: 'p1', name: 'Example', client: null, emitted_version: 2, process: 'd1_to_d2', status: 'locked', created_at: '2026-12-18T00:00:00Z' }],
  }))
  selectDb(dbPartial)
  try {
    const [ovPartial] = await loadOverview('p1')
    eq(ovPartial.progress.steps.find((s) => s.key === 'lock')?.detail, 'contract v2 · 1 of 3 rooms')
    eq(ovPartial.progress.current, 'build')

    const pageEl = await EmitPageMod.default({
      params: Promise.resolve({ id: 'p1' }),
      searchParams: Promise.resolve({}),
    })
    const html = renderToStaticMarkup(pageEl)
    ok(html.includes('1 of 3 rooms (102)'), 'expected Emission History to show "1 of 3 rooms (102)"')
    ok(html.includes('1 of 3 rooms ticked'), 'expected room menu to pre-tick only room 102 from newest partial emission')
    eq([...html.matchAll(/name="room" value="([^"]+)"/g)].map((m) => m[1]), ['102'])
    ok(html.includes('1 of 1 approved · 0 waiting'), 'expected canvas gate to count only ticked room 102')
    ok(!html.includes('data-refusals'), 'unticked unready room 103 causes zero refusals on EmitPage')
  } finally {
    selectDb(null)
  }

  // Direct pure projectProgress check: old emission (emittedRoomCodes: null) vs partial emission (['102'])
  const pWhole = projectProgress({
    flow: 'rooms',
    project: { id: 'p1', status: 'locked', emitted_version: 1 },
    rooms: roomsPartial,
    openQuestions: [],
    unassignedImages: 0,
    outlines: [],
    changesSinceLock: 0,
    emittedRoomCodes: null,
  })
  eq(pWhole.current, 'review') // unreviewed rooms 101 & 103 hold back whole-project review

  const pPartial = projectProgress({
    flow: 'rooms',
    project: { id: 'p1', status: 'locked', emitted_version: 1 },
    rooms: roomsPartial,
    openQuestions: [],
    unassignedImages: 0,
    outlines: [],
    changesSinceLock: 0,
    emittedRoomCodes: ['102'],
  })
  eq([pPartial.current, pPartial.steps.find((s) => s.key === 'lock')?.detail], ['build', 'contract v1 · 1 of 3 rooms'])
})

// ---- M1 UI check: ContractPackage room menu markup, HOUSE row, fading, canvas status, hidden inputs, and non-menu processes ----
test('menu M1 UI: ContractPackage shows HOUSE without tick, fades unticked rooms, shows canvas approval per room, posts hidden room fields, and leaves card/frame processes unchanged', () => {
  eq([offersRoomMenu('d1_to_d2', 'rooms'), offersRoomMenu('d2_to_d3', 'rooms'), offersRoomMenu('d1_build', 'rooms'), offersRoomMenu('custom', 'rooms'), offersRoomMenu('eng_frame', 'frame')], [true, true, false, false, false])

  const noop = async () => {}
  const pkgRooms = [
    { section_code: 'HOUSE', name: 'House-Level (global)', review_state: 'confirmed', blocking: 0, needs_2d: null, canvasApproved: false, waiting: null, v2Errors: [] },
    { section_code: '101', name: 'Foyer', review_state: 'unreviewed', blocking: 1, needs_2d: true, canvasApproved: false, waiting: { section_code: '101', name: 'Foyer', review_state: 'unreviewed', reason: 'board', says: 'not reviewed yet' }, v2Errors: ['Room 101 Foyer: nobody has said whether it gets 2D drawings'] },
    { section_code: '114', name: 'Master Closet', review_state: '2d_approved', blocking: 0, needs_2d: true, canvasApproved: true, waiting: null, v2Errors: [] },
    { section_code: '115', name: 'Mech Closet', review_state: 'confirmed', blocking: 0, needs_2d: false, canvasApproved: false, waiting: null, v2Errors: [] },
  ]

  // Only ready rooms 114 and 115 ticked; unready 101 unticked -> faded, no refusals, button enabled!
  const htmlReady = renderToStaticMarkup(
    React.createElement(ContractPackage, {
      projectId: 'p1',
      processKey: 'd1_to_d2',
      processTitle: 'Draft 1 to Draft 2',
      emit: noop,
      switchProcess: noop,
      cards: [],
      builders: [],
      defaults: { process: 'd1_to_d2', selected_sheet_cards: [], selected_builders: [], selected_rooms: ['114', '115'] },
      rooms: pkgRooms,
      gatesPass: true,
      gateCounts: { houseBlocking: 0, totalBlocking: 1, unassignedImages: 0 },
      current: null,
      nextVersion: 1,
      gates: null,
      warnings: null,
      footer: null,
      refusals: [],
      roomMenu: true,
      board: 'rooms',
      canvasApproval: { asked: true, why: 'process', problem: null, canvasPath: '/projects/p1/canvas?tab=rooms' },
      houseV2Errors: [],
    }),
  )

  ok(htmlReady.includes('data-room-menu'), 'room menu rendered')
  ok(htmlReady.includes('data-room-row="HOUSE" data-house-row="true"') && htmlReady.includes('Always in emission'), 'HOUSE row shown as always in emission')
  ok(htmlReady.includes('data-room-row="101" data-room-ticked="false"') && htmlReady.includes('opacity-50'), 'unticked room 101 is faded')
  ok(htmlReady.includes('data-room-row="114" data-room-ticked="true"') && htmlReady.includes('✓ Canvas approved'), 'ticked room 114 shows canvas approved')
  ok(htmlReady.includes('No 2D drawing'), 'room 115 with needs_2d=false shows No 2D drawing')
  ok(htmlReady.includes('Not approved on canvas'), 'room 101 shows Not approved on canvas')
  eq([...htmlReady.matchAll(/name="room" value="([^"]+)"/g)].map((m) => m[1]), ['114', '115'])
  ok(!htmlReady.includes('data-refusals'), 'unticked room 101 causes zero refusals')
  ok(htmlReady.includes('1 of 1 approved · 0 waiting'), 'canvas gate counts only asked ticked room 114')
  ok(htmlReady.includes('>Lock &amp; Emit contract v1<'), 'lock button is enabled with ready label')

  // Zero rooms ticked -> button disabled with room menu guidance
  const htmlEmpty = renderToStaticMarkup(
    React.createElement(ContractPackage, {
      projectId: 'p1',
      processKey: 'd1_to_d2',
      processTitle: 'Draft 1 to Draft 2',
      emit: noop,
      switchProcess: noop,
      cards: [],
      builders: [],
      defaults: { process: 'd1_to_d2', selected_sheet_cards: [], selected_builders: [], selected_rooms: [] },
      rooms: pkgRooms,
      gatesPass: true,
      gateCounts: { houseBlocking: 0, totalBlocking: 1, unassignedImages: 0 },
      current: null,
      nextVersion: 1,
      gates: null,
      warnings: null,
      footer: null,
      refusals: [],
      roomMenu: true,
      board: 'rooms',
      canvasApproval: { asked: true, why: 'process', problem: null, canvasPath: '/projects/p1/canvas?tab=rooms' },
      houseV2Errors: [],
    }),
  )
  ok(htmlEmpty.includes('>Tick at least one room to lock and emit<'), 'zero ticked rooms disables lock button with prompt')
  ok(htmlEmpty.includes('At least one room must be ticked to lock and emit'), 'zero ticked rooms displays room menu error')

  // Card process d1_build does NOT render data-room-menu
  const htmlD1 = renderToStaticMarkup(
    React.createElement(ContractPackage, {
      projectId: 'p1',
      processKey: 'd1_build',
      processTitle: 'Draft 1 core set',
      emit: noop,
      switchProcess: noop,
      cards: [{ key: 'a100', title: 'Cover', sheets: ['A100'], note: '', standards: [], needsRooms: false }],
      builders: [],
      defaults: { process: 'd1_build', selected_sheet_cards: ['a100'], selected_builders: [], selected_rooms: [] },
      rooms: pkgRooms,
      gatesPass: true,
      gateCounts: { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
      current: null,
      nextVersion: 1,
      gates: null,
      warnings: null,
      footer: null,
      refusals: [],
    }),
  )
  eq(htmlD1.includes('data-room-menu'), false)
})

await run()
