// sectionsdefer2 (24 December 2026):
// Building Sections (a106-4) on Draft 1 to Draft 2 is locked while one or more rooms of the project are
// missing from the contract, and unlocks when every room of the project is in the contract.
// Covers:
//  1. buildingSectionsLock with all rooms missing, 1 room missing, 0 board rooms, every room picked, unused _alreadyBuiltRooms, and custom
//  2. resolveSelection, buildAndEmit, and POST /api/emit refusing a106-4 on d1_to_d2 while a room is missing and accepting it when every room is picked
//  3. EmitPage SSR (props + HTML) showing the lock + missing-count caption when a room is missing and unlocked when all rooms are picked
//  4. Interactive ContractPackage room checkbox toggling: 3 rooms missing -> 1 room missing -> all rooms picked (unlocks & ticks a106-4) -> unticking 1 room re-locks & unticks a106-4
//  5. Exterior Elevations (a105-a106), the 3 MEP cards (a108-1, a109-1, a110), and Custom Contract unchanged
import * as RealReact from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run, redirectOf } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { standInFor } from '../test-support/own.mjs'
import { emitSeed, houseRow, roomRow, ticked, setEnv, captureFetch } from '../test-support/seeds.mjs'

globalThis.__srlRealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__srlRealReact',
  'export default R',
  'export const createElement = R.createElement',
  'export const Fragment = R.Fragment',
  'export const createContext = R.createContext',
  'export const forwardRef = R.forwardRef',
  'export const memo = R.memo',
  'export const Children = R.Children',
  'export const cloneElement = R.cloneElement',
  'export const isValidElement = R.isValidElement',
  'export function useState(init) {',
  '  const d = globalThis.__srlHookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn, deps) { return globalThis.__srlHookDriver ? fn() : R.useMemo(fn, deps || []) }',
  'export function useCallback(fn, deps) { return globalThis.__srlHookDriver ? fn : R.useCallback(fn, deps || []) }',
  'export function useRef(init) {',
  '  const d = globalThis.__srlHookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = (d.refIdx = (d.refIdx || 0) + 1)',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect() {}',
].join('\n')

standInFor({
  react: moduleUrl(reactWrapperSource),
  'next/link':
    "data:text/javascript,export default function Link({ href, children, ...rest }) { return globalThis.__srlRealReact.createElement('a', { href: typeof href === 'string' ? href : String(href || ''), ...rest }, children) }",
})

const {
  BUILDING_SECTIONS_CARD,
  CUSTOM,
  D1_TO_D2,
  D1_TO_D2_DEFERRED_CARDS,
  D1_TO_D2_DEFERRED_NOTE,
  SHEET_CARDS,
  buildingSectionsLock,
  cardDisabledReason,
  cardsAllowed,
  isCardDisabled,
  resolveRoomMenuSelection,
  resolveSelection,
} = await import('@/lib/contract-selection')
const { buildAndEmit } = await import('@/lib/emit-core')
const { buildDraft } = await import('@/lib/draft-contract')
const { emitContract } = await import('@/app/emit-actions')
const { ContractPackage } = await import('@/components/contract-package')
const { default: EmitPage } = await import('@/app/(app)/projects/[id]/emit/page')

const d1ToD2Pack = () => ({
  format: 1,
  stage: 'd1_to_d2',
  pack_version: 6,
  selection: false,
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

const seedD1ToD2 = (overrides = {}) => {
  const seed = emitSeed({ process: 'd1_to_d2', ...overrides })
  const rec = d1ToD2Pack()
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

async function runEmit(seed, selection) {
  const db = createFakeDb(seed)
  captureFetch()
  const restore = setEnv({ PORTAL_URL: null })
  try {
    const result = await buildAndEmit('p1', 'u1', { client: db.client, selection })
    return { result, db }
  } finally {
    restore()
  }
}

function cardLabelHtml(html, cardKey) {
  const m = new RegExp(`<label[^>]*data-sheet-card="${cardKey}"[^>]*>[\\s\\S]*?<\\/label>`).exec(html)
  return m ? m[0] : ''
}

function findElement(node, predicate) {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findElement(child, predicate)
      if (hit) return hit
    }
    return null
  }
  if (predicate(node)) return node
  if (node.props && node.props.children) return findElement(node.props.children, predicate)
  return null
}

test('readiness rule: buildingSectionsLock locks when 1 room or all rooms are missing (naming count), unlocks when every room is picked, and leaves custom / MEP / Exterior Elevations unchanged', () => {
  const projectRooms = ['HOUSE', 'SITE', 'CONCEPT', '101', '106', '113']

  const allMissing = buildingSectionsLock(D1_TO_D2, [], projectRooms)
  eq([allMissing.locked, allMissing.totalRooms, allMissing.missingCount, allMissing.missingRooms], [true, 3, 3, ['101', '106', '113']])
  ok(allMissing.reason && allMissing.reason.includes('3 rooms missing'), String(allMissing.reason))

  const oneMissing = buildingSectionsLock(D1_TO_D2, ['101', '113'], projectRooms)
  eq([oneMissing.locked, oneMissing.totalRooms, oneMissing.missingCount, oneMissing.missingRooms], [true, 3, 1, ['106']])
  ok(oneMissing.reason && oneMissing.reason.includes('1 room missing'), String(oneMissing.reason))

  const noneMissing = buildingSectionsLock(D1_TO_D2, ['101', '106', '113'], projectRooms)
  eq(noneMissing, { locked: false, totalRooms: 3, missingRooms: [], missingCount: 0, reason: null })

  // Reserved 4th parameter (_alreadyBuiltRooms) is accepted and not active yet
  const withReservedArg = buildingSectionsLock(D1_TO_D2, ['101'], projectRooms, ['106', '113'])
  eq([withReservedArg.locked, withReservedArg.missingCount], [true, 2])

  // Custom Contract and other processes are never locked by buildingSectionsLock
  eq(buildingSectionsLock(CUSTOM, [], projectRooms), { locked: false, totalRooms: 0, missingRooms: [], missingCount: 0, reason: null })

  // Static isCardDisabled stays strictly for the 3 MEP cards
  eq(isCardDisabled(D1_TO_D2, BUILDING_SECTIONS_CARD), false)
  eq(isCardDisabled(D1_TO_D2, 'a105-a106'), false)
  eq(D1_TO_D2_DEFERRED_CARDS.map((k) => isCardDisabled(D1_TO_D2, k)), [true, true, true])
  eq(cardsAllowed(D1_TO_D2).length, 14)
})

test('server lock refusal & unlock: resolveSelection, buildAndEmit, and emitContract refuse Building Sections when rooms are missing and accept it when every room is picked (custom & Exterior Elevations & MEP unchanged)', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', rooms: [canvasSheet('101', 'approved'), canvasSheet('106', 'approved'), canvasSheet('113', 'approved')] },
  }
  const rooms = [
    houseRow(),
    roomRow(101, { name: 'Foyer', role: 'foyer', needs_2d: true, review_state: '2d_approved' }),
    roomRow(106, { name: 'Kitchen', role: 'kitchen', needs_2d: true, review_state: '2d_approved' }),
    roomRow(113, { name: 'M Bath', role: 'primary-bath', needs_2d: true, review_state: '2d_approved' }),
  ]

  try {
    // 1) All 3 rooms missing -> refused in resolveSelection & buildAndEmit
    const r0 = resolveSelection(D1_TO_D2, { cards: ['a106-4'], rooms: [] }, { rooms: ['101', '106', '113', 'HOUSE'], last: null })
    eq(r0.ok, false)
    ok(r0.errors[0].includes('Building Sections') && r0.errors[0].includes('a106-4') && r0.errors[0].includes('3 rooms missing'), r0.errors[0])

    const emit0 = await runEmit(seedD1ToD2({ rooms }), ticked(['a106-4'], [], []))
    eq([emit0.result.ok, emit0.db.rows('intent_emissions').length], [false, 0])
    ok(emit0.result.errors[0].includes('Building Sections') && emit0.result.errors[0].includes('3 rooms missing'), emit0.result.errors[0])

    // 2) 1 room missing (101 & 113 ticked, 106 missing) -> refused naming 1 room missing
    const r1 = resolveRoomMenuSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '113'] }, { rooms: ['101', '106', '113', 'HOUSE'], last: null, board: 'rooms' })
    eq(r1.ok, false)
    ok(r1.errors[0].includes('Building Sections') && r1.errors[0].includes('1 room missing'), r1.errors[0])

    const emit1 = await runEmit(seedD1ToD2({ rooms }), ticked(['a106-4'], [], ['101', '113']))
    eq([emit1.result.ok, emit1.db.rows('intent_emissions').length], [false, 0])
    ok(emit1.result.errors[0].includes('1 room missing'), emit1.result.errors[0])

    // 3) Every room picked (101, 106, 113) -> accepted & emitted on d1_to_d2!
    const rAll = resolveSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '106', '113'] }, { rooms: ['101', '106', '113', 'HOUSE'], last: null })
    eq(rAll, { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: ['101', '106', '113'] } })

    const emitAll = await runEmit(seedD1ToD2({ rooms }), ticked(['a106-4'], [], ['101', '106', '113']))
    eq([emitAll.result.ok, emitAll.result.written], [true, true])
    const v2All = emitAll.db.rows('intent_emissions')[0].intent_v2_json
    eq([v2All.selected_sheet_cards, v2All.selected_rooms], [['a106-4'], ['101', '106', '113']])
    ok(v2All.pinned_standards.some((p) => p.slug === 'page-a106-1') && v2All.pinned_standards.some((p) => p.slug === 'page-a106-4'))

    // 4) Exterior Elevations (a105-a106) still emits with 0 rooms on d1_to_d2
    const emitElev = await runEmit(seedD1ToD2({ rooms }), ticked(['a105-a106'], [], []))
    eq([emitElev.result.ok, emitElev.result.written], [true, true])

    // 5) MEP cards remain refused on d1_to_d2 even when ALL rooms are picked
    for (const mepKey of D1_TO_D2_DEFERRED_CARDS) {
      const emitMep = await runEmit(seedD1ToD2({ rooms }), ticked([mepKey], [], ['101', '106', '113']))
      eq([emitMep.result.ok, emitMep.db.rows('intent_emissions').length], [false, 0])
      ok(emitMep.result.errors[0].includes(mepKey) && emitMep.result.errors[0].includes(D1_TO_D2_DEFERRED_NOTE), emitMep.result.errors[0])
    }

    // 6) Custom Contract emits a106-4 with 0 rooms picked as before
    const emitCustom = await runEmit(emitSeed({ process: CUSTOM, rooms }), ticked(['a106-4'], [], []))
    eq([emitCustom.result.ok, emitCustom.result.written], [true, true])
    eq(emitCustom.db.rows('intent_emissions')[0].intent_v2_json.selected_sheet_cards, ['a106-4'])

    // 7) emitContract server action (FormData post) refuses a106-4 with 1 room missing and emits when all 3 rooms are picked
    const dbAction = createFakeDb(seedD1ToD2({ rooms }))
    selectDb(dbAction)
    captureFetch()
    const restore = setEnv({ PORTAL_URL: null })
    try {
      const badForm = new FormData()
      badForm.set('project_id', 'p1')
      badForm.append('card', 'a106-4')
      badForm.append('room', '101')
      badForm.append('room', '113')
      let badError = ''
      try {
        await emitContract(badForm)
      } catch (err) {
        badError = redirectOf(err, 'error') || ''
      }
      eq(dbAction.rows('intent_emissions').length, 0)
      ok(badError.includes('Building Sections') && badError.includes('1 room missing'), badError)

      const okForm = new FormData()
      okForm.set('project_id', 'p1')
      okForm.append('card', 'a106-4')
      okForm.append('room', '101')
      okForm.append('room', '106')
      okForm.append('room', '113')
      let okEmitted = ''
      try {
        await emitContract(okForm)
      } catch (err) {
        okEmitted = redirectOf(err, 'emitted') || ''
      }
      eq(dbAction.rows('intent_emissions').length, 1)
      eq(okEmitted, '1')
    } finally {
      restore()
      selectDb(null)
    }
  } finally {
    delete globalThis.__codieMatrix
  }
})

test('EmitPage SSR: shows Building Sections locked with missing-room count when a room is missing, and unlocked when every room is picked', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', rooms: [canvasSheet('101', 'approved'), canvasSheet('106', 'approved'), canvasSheet('113', 'approved')] },
  }
  const rooms = [
    houseRow(),
    roomRow(101, { name: 'Foyer', role: 'foyer', needs_2d: true, review_state: '2d_approved' }),
    roomRow(106, { name: 'Kitchen', role: 'kitchen', needs_2d: true, review_state: '2d_approved' }),
    roomRow(113, { name: 'M Bath', role: 'primary-bath', needs_2d: true, review_state: '2d_approved' }),
  ]

  // A) Previous partial emission ticked only ['101', '113'] (1 room missing: 106)
  const partialEmission = {
    id: 'em1',
    project_id: 'p1',
    version: 1,
    emitted_at: '2026-12-24T10:00:00Z',
    blueprint_status: 'received',
    v2_work_items: 1,
    v2_errors: null,
    intent_json: {
      project: { name: 'Example', client: null, emitted_version: 1, emitted_at: '2026-12-24T10:00:00Z' },
      process: 'd1_to_d2',
      selected_sheet_cards: [],
      selected_builders: [],
      selected_rooms: ['101', '113'],
      rooms: rooms.map((r) => ({
        section_code: r.section_code,
        name: r.name,
        review_state: r.review_state,
        in_emission: r.section_code === 'HOUSE' || r.section_code === '101' || r.section_code === '113',
      })),
      unassigned_images: 0,
      parked_images: 0,
    },
    intent_v2_json: null,
  }
  const seedMissingOne = seedD1ToD2({ rooms, emissions: [partialEmission] })
  seedMissingOne.intent_projects[0].emitted_version = 1
  seedMissingOne.intent_projects[0].status = 'locked'

  const dbMissingOne = withNotAndArrows(createFakeDb(seedMissingOne))
  selectDb(dbMissingOne)
  try {
    const pageMissingOne = await EmitPage({
      params: Promise.resolve({ id: 'p1' }),
      searchParams: Promise.resolve({}),
    })
    const pkgEl = findElement(pageMissingOne, (el) => el.type === ContractPackage)
    ok(Boolean(pkgEl), 'EmitPage renders ContractPackage')
    const ssrSectionsCard = pkgEl.props.cards.find((c) => c.key === 'a106-4')
    eq(ssrSectionsCard.disabled, true)
    ok(ssrSectionsCard.disabledReason && ssrSectionsCard.disabledReason.includes('1 room missing'), String(ssrSectionsCard.disabledReason))

    const htmlMissingOne = renderToStaticMarkup(pageMissingOne)
    ok(
      htmlMissingOne.includes('Building Sections unlock when every room of the project is ticked in this contract.'),
      'renders Building Sections unlock explanation sentence in House sheets header',
    )
    const sectionsHtml = cardLabelHtml(htmlMissingOne, 'a106-4')
    eq(sectionsHtml.includes('data-card-disabled="true"'), Boolean(ssrSectionsCard.disabled))
    ok(sectionsHtml.includes('data-card-disabled="true"') && sectionsHtml.includes('1 room missing'), 'SSR renders a106-4 locked with 1 room missing caption')
    const elevHtml = cardLabelHtml(htmlMissingOne, 'a105-a106')
    ok(elevHtml.includes('data-card-disabled="false"') && !elevHtml.includes('data-card-deferred'), 'SSR renders a105-a106 unlocked')
    for (const mepKey of D1_TO_D2_DEFERRED_CARDS) {
      const mepHtml = cardLabelHtml(htmlMissingOne, mepKey)
      ok(mepHtml.includes('data-card-disabled="true"') && mepHtml.includes(D1_TO_D2_DEFERRED_NOTE), `${mepKey} stays locked with MEP caption`)
    }
  } finally {
    selectDb(null)
  }

  // B) Fresh project (defaults to all 3 rooms picked) -> Building Sections unlocked on SSR
  const dbAllRooms = withNotAndArrows(createFakeDb(seedD1ToD2({ rooms })))
  selectDb(dbAllRooms)
  try {
    const pageAllRooms = await EmitPage({
      params: Promise.resolve({ id: 'p1' }),
      searchParams: Promise.resolve({}),
    })
    const pkgEl = findElement(pageAllRooms, (el) => el.type === ContractPackage)
    const ssrSectionsCard = pkgEl.props.cards.find((c) => c.key === 'a106-4')
    eq([ssrSectionsCard.disabled, ssrSectionsCard.disabledReason], [false, null])

    const htmlAllRooms = renderToStaticMarkup(pageAllRooms)
    const sectionsHtml = cardLabelHtml(htmlAllRooms, 'a106-4')
    eq(sectionsHtml.includes('data-card-disabled="true"'), Boolean(ssrSectionsCard.disabled))
    ok(sectionsHtml.includes('data-card-disabled="false"') && !sectionsHtml.includes('data-card-deferred'), 'SSR renders a106-4 unlocked when all rooms are picked')
    eq((htmlAllRooms.match(/data-card-deferred/g) || []).length, 3)
  } finally {
    selectDb(null)
    delete globalThis.__codieMatrix
  }
})

test('ContractPackage interactive room toggling: caption updates from 3 rooms missing to 1 room missing, unlocks when the last room is ticked, and re-locks when a room is unticked', () => {
  const packRec = d1ToD2Pack()
  const noop = async () => {}
  const pkgRooms = [
    { section_code: 'HOUSE', name: 'House-Level', review_state: 'confirmed', blocking: 0, needs_2d: null, canvasApproved: false, waiting: null, v2Errors: [] },
    { section_code: '101', name: 'Foyer', review_state: '2d_approved', blocking: 0, needs_2d: true, canvasApproved: true, waiting: null, v2Errors: [] },
    { section_code: '106', name: 'Kitchen', review_state: '2d_approved', blocking: 0, needs_2d: true, canvasApproved: true, waiting: null, v2Errors: [] },
    { section_code: '113', name: 'M Bath', review_state: '2d_approved', blocking: 0, needs_2d: true, canvasApproved: true, waiting: null, v2Errors: [] },
  ]
  const initialLock = buildingSectionsLock(D1_TO_D2, [], pkgRooms)
  const pkgCards = SHEET_CARDS.map((c) => ({
    key: c.key,
    title: c.title,
    sheets: c.sheets,
    note: c.note,
    standards: c.standards.map((slug) => ({ slug, version: 2 })),
    needsRooms: c.needsRooms === true,
    disabled: isCardDisabled(D1_TO_D2, c.key) || (c.key === 'a106-4' && initialLock.locked),
    disabledReason: cardDisabledReason(D1_TO_D2, c.key) ?? (c.key === 'a106-4' ? initialLock.reason : null),
  }))

  const props = {
    projectId: 'p1',
    processKey: 'd1_to_d2',
    processTitle: 'Draft 1 to Draft 2',
    emit: noop,
    switchProcess: noop,
    cards: pkgCards,
    builders: [],
    defaults: { process: 'd1_to_d2', selected_sheet_cards: ['a105-a106'], selected_builders: [], selected_rooms: [] },
    rooms: pkgRooms,
    gatesPass: true,
    gateCounts: { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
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
  }

  const driver = { states: {}, refs: {}, stateIdx: 0, refIdx: 0 }
  globalThis.__srlHookDriver = driver
  const renderTree = () => {
    driver.stateIdx = 0
    driver.refIdx = 0
    return ContractPackage(props)
  }
  const clickRoomCheckbox = (tree, code) => {
    const label = findElement(tree, (el) => el.props && el.props['data-room-row'] === code)
    const input = findElement(label, (el) => el.type === 'input' && el.props?.type === 'checkbox')
    ok(Boolean(input && typeof input.props.onChange === 'function'), `found checkbox for room ${code}`)
    input.props.onChange()
  }
  const clickCardCheckbox = (tree, cardKey) => {
    const label = findElement(tree, (el) => el.props && el.props['data-sheet-card'] === cardKey)
    const input = findElement(label, (el) => el.type === 'input' && el.props?.type === 'checkbox')
    ok(Boolean(input && typeof input.props.onChange === 'function'), `found checkbox for card ${cardKey}`)
    input.props.onChange()
  }

  try {
    // 1) Initial state: 0 of 3 rooms ticked -> locked with "3 rooms missing"
    let tree = renderTree()
    let html = renderToStaticMarkup(tree)
    ok(cardLabelHtml(html, 'a106-4').includes('data-card-disabled="true"') && cardLabelHtml(html, 'a106-4').includes('3 rooms missing'), 'starts locked with 3 rooms missing')
    ok(cardLabelHtml(html, 'a105-a106').includes('data-card-disabled="false"'), 'a105-a106 starts enabled')

    // 2) Tick rooms 101 and 106 -> 2 of 3 rooms ticked -> caption changes to "1 room missing"
    clickRoomCheckbox(tree, '101')
    tree = renderTree()
    clickRoomCheckbox(tree, '106')
    tree = renderTree()
    html = renderToStaticMarkup(tree)
    ok(cardLabelHtml(html, 'a106-4').includes('data-card-disabled="true"') && cardLabelHtml(html, 'a106-4').includes('1 room missing'), 'updates caption to 1 room missing')

    // 3) Tick the last room 113 -> 3 of 3 rooms ticked -> Building Sections unlocks (even though initial SSR card prop had disabled: true!)
    clickRoomCheckbox(tree, '113')
    tree = renderTree()
    html = renderToStaticMarkup(tree)
    ok(
      cardLabelHtml(html, 'a106-4').includes('data-card-disabled="false"') && !cardLabelHtml(html, 'a106-4').includes('data-card-deferred'),
      'unlocks a106-4 when the last room is picked',
    )
    // MEP cards remain locked
    for (const mepKey of D1_TO_D2_DEFERRED_CARDS) {
      ok(cardLabelHtml(html, mepKey).includes('data-card-disabled="true"'), `${mepKey} remains locked when all rooms are picked`)
    }

    // 4) Tick Building Sections (a106-4) now that it is unlocked -> posted in hidden card inputs
    clickCardCheckbox(tree, 'a106-4')
    tree = renderTree()
    html = renderToStaticMarkup(tree)
    eq([...html.matchAll(/name="card" value="([^"]+)"/g)].map((m) => m[1]), ['a105-a106', 'a106-4'])

    // 5) Untick room 106 -> Building Sections re-locks with "1 room missing" and drops from hidden card inputs
    clickRoomCheckbox(tree, '106')
    tree = renderTree()
    html = renderToStaticMarkup(tree)
    ok(cardLabelHtml(html, 'a106-4').includes('data-card-disabled="true"') && cardLabelHtml(html, 'a106-4').includes('1 room missing'), 're-locks with 1 room missing when a room is unticked')
    eq([...html.matchAll(/name="card" value="([^"]+)"/g)].map((m) => m[1]), ['a105-a106'])
  } finally {
    delete globalThis.__srlHookDriver
  }
})

test('sectionsdefer3: buildAndEmit and buildDraft accept Building Sections when non-room rows (B18 role=site, C01 role=concept) are unticked or ticked, and count only missing real rooms', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', rooms: [canvasSheet('101', 'approved'), canvasSheet('106', 'approved'), canvasSheet('113', 'approved')] },
  }
  const realRooms = [
    houseRow(),
    roomRow(101, { name: 'Foyer', role: 'foyer', needs_2d: true, review_state: '2d_approved' }),
    roomRow(106, { name: 'Kitchen', role: 'kitchen', needs_2d: true, review_state: '2d_approved' }),
    roomRow(113, { name: 'M Bath', role: 'primary-bath', needs_2d: true, review_state: '2d_approved' }),
  ]
  const b18SiteRow = {
    id: 'rb18',
    project_id: 'p1',
    section_code: 'B18',
    name: 'Site / Exterior',
    role: 'site',
    needs_2d: false,
    shell_changed: false,
    review_state: 'confirmed',
    sort_order: 98,
    model_state: {},
  }
  const c01ConceptRow = {
    id: 'rc01',
    project_id: 'p1',
    section_code: 'C01',
    name: 'House Concept & Massing',
    role: 'concept',
    needs_2d: false,
    shell_changed: false,
    review_state: 'confirmed',
    sort_order: 99,
    model_state: {},
  }

  try {
    // 1) B18 (role: 'site') unticked, all 3 real rooms picked -> buildAndEmit ok: true, buildDraft ok: true (B18 stays out of emission)
    const roomsB18 = [...realRooms, b18SiteRow]
    const emitB18 = await runEmit(seedD1ToD2({ rooms: roomsB18 }), ticked(['a106-4'], [], ['101', '106', '113']))
    eq([emitB18.result.ok, emitB18.result.written], [true, true])
    eq(emitB18.db.rows('intent_emissions')[0].intent_v2_json.selected_rooms, ['101', '106', '113'])

    // Add an untyped decision on unticked B18: buildDraft only returns ok: true when resolveRoomMenuSelection succeeds and keeps B18 in_emission: false
    const seedDraftB18 = seedD1ToD2({
      rooms: roomsB18,
      emissions: emitB18.db.rows('intent_emissions'),
      decisions: [{ id: 'd-b18-untyped', project_id: 'p1', room_id: 'rb18', topic: 'grading note', value: 'check slope', status: 'active', kind: null, source: 'transcript', created_at: '2026-12-24T10:00:00Z' }],
    })
    seedDraftB18.intent_projects[0].emitted_version = 1
    seedDraftB18.intent_projects[0].status = 'locked'
    const draftB18 = await buildDraft(createFakeDb(seedDraftB18).client, 'p1')
    eq([draftB18.ok, draftB18.contract.rooms.find((r) => r.section_code === 'B18').in_emission], [true, false])

    // 2) C01 (role: 'concept') unticked, all 3 real rooms picked -> buildAndEmit ok: true, buildDraft ok: true (C01 stays out of emission)
    const roomsC01 = [...realRooms, c01ConceptRow]
    const emitC01 = await runEmit(seedD1ToD2({ rooms: roomsC01 }), ticked(['a106-4'], [], ['101', '106', '113']))
    eq([emitC01.result.ok, emitC01.result.written], [true, true])
    eq(emitC01.db.rows('intent_emissions')[0].intent_v2_json.selected_rooms, ['101', '106', '113'])

    const seedDraftC01 = seedD1ToD2({
      rooms: roomsC01,
      emissions: emitC01.db.rows('intent_emissions'),
      decisions: [{ id: 'd-c01-untyped', project_id: 'p1', room_id: 'rc01', topic: 'massing note', value: 'ridge line', status: 'active', kind: null, source: 'transcript', created_at: '2026-12-24T10:00:00Z' }],
    })
    seedDraftC01.intent_projects[0].emitted_version = 1
    seedDraftC01.intent_projects[0].status = 'locked'
    const draftC01 = await buildDraft(createFakeDb(seedDraftC01).client, 'p1')
    eq([draftC01.ok, draftC01.contract.rooms.find((r) => r.section_code === 'C01').in_emission], [true, false])

    // 3) Both B18 (role: 'site') and C01 (role: 'concept') ticked alongside all 3 real rooms -> buildAndEmit ok: true, buildDraft ok: true
    const roomsBoth = [...realRooms, b18SiteRow, c01ConceptRow]
    const emitBoth = await runEmit(seedD1ToD2({ rooms: roomsBoth }), ticked(['a106-4'], [], ['101', '106', '113', 'B18', 'C01']))
    eq([emitBoth.result.ok, emitBoth.result.written], [true, true])
    eq(emitBoth.db.rows('intent_emissions')[0].intent_v2_json.selected_rooms, ['101', '106', '113', 'B18', 'C01'])

    const seedDraftBoth = seedD1ToD2({ rooms: roomsBoth, emissions: emitBoth.db.rows('intent_emissions') })
    seedDraftBoth.intent_projects[0].emitted_version = 1
    seedDraftBoth.intent_projects[0].status = 'locked'
    const draftBoth = await buildDraft(createFakeDb(seedDraftBoth).client, 'p1')
    eq(
      [
        draftBoth.ok,
        draftBoth.contract.rooms.find((r) => r.section_code === 'B18').in_emission,
        draftBoth.contract.rooms.find((r) => r.section_code === 'C01').in_emission,
      ],
      [true, true, true],
    )

    // 4) Real room 106 missing beside B18 and C01 -> buildAndEmit refuses naming 1 room missing of 3 (neither B18 nor C01 counted)
    const emitRealMissing = await runEmit(seedD1ToD2({ rooms: roomsBoth }), ticked(['a106-4'], [], ['101', '113']))
    eq([emitRealMissing.result.ok, emitRealMissing.db.rows('intent_emissions').length], [false, 0])
    ok(
      emitRealMissing.result.errors[0].includes('1 room missing from this contract') &&
        emitRealMissing.result.errors[0].includes('tick all 3 rooms'),
      emitRealMissing.result.errors[0],
    )
  } finally {
    delete globalThis.__codieMatrix
  }
})

test('sectionsdefer3: EmitPage SSR and ContractPackage keep server flag and rendered HTML identical for non-room role rows (B18 site, C01 concept)', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', rooms: [canvasSheet('101', 'approved'), canvasSheet('106', 'approved'), canvasSheet('113', 'approved')] },
  }
  const realRooms = [
    houseRow(),
    roomRow(101, { name: 'Foyer', role: 'foyer', needs_2d: true, review_state: '2d_approved' }),
    roomRow(106, { name: 'Kitchen', role: 'kitchen', needs_2d: true, review_state: '2d_approved' }),
    roomRow(113, { name: 'M Bath', role: 'primary-bath', needs_2d: true, review_state: '2d_approved' }),
  ]
  const b18SiteRow = {
    id: 'rb18',
    project_id: 'p1',
    section_code: 'B18',
    name: 'Site / Exterior',
    role: 'site',
    needs_2d: false,
    shell_changed: false,
    review_state: 'confirmed',
    sort_order: 98,
    model_state: {},
  }
  const c01ConceptRow = {
    id: 'rc01',
    project_id: 'p1',
    section_code: 'C01',
    name: 'House Concept & Massing',
    role: 'concept',
    needs_2d: false,
    shell_changed: false,
    review_state: 'confirmed',
    sort_order: 99,
    model_state: {},
  }

  const storedWithRooms = (boardRooms, selectedRooms, selectedCards = []) => ({
    id: 'em1',
    project_id: 'p1',
    version: 1,
    emitted_at: '2026-12-24T10:00:00Z',
    blueprint_status: 'received',
    v2_work_items: 2,
    v2_errors: null,
    intent_json: {
      project: { name: 'Example', client: null, emitted_version: 1, emitted_at: '2026-12-24T10:00:00Z' },
      process: 'd1_to_d2',
      selected_sheet_cards: selectedCards,
      selected_builders: [],
      selected_rooms: selectedRooms,
      rooms: boardRooms.map((r) => ({
        section_code: r.section_code,
        name: r.name,
        review_state: r.review_state,
        in_emission: r.section_code === 'HOUSE' || selectedRooms.includes(r.section_code),
      })),
      unassigned_images: 0,
      parked_images: 0,
    },
    intent_v2_json: null,
  })

  const renderEmitSsr = async (boardRooms, selectedRooms) => {
    const emissions = selectedRooms ? [storedWithRooms(boardRooms, selectedRooms)] : []
    const seed = seedD1ToD2({ rooms: boardRooms, emissions })
    if (selectedRooms) {
      seed.intent_projects[0].emitted_version = 1
      seed.intent_projects[0].status = 'locked'
    }
    const db = withNotAndArrows(createFakeDb(seed))
    selectDb(db)
    try {
      const page = await EmitPage({ params: Promise.resolve({ id: 'p1' }), searchParams: Promise.resolve({}) })
      const pkgEl = findElement(page, (el) => el.type === ContractPackage)
      const ssrCard = pkgEl.props.cards.find((c) => c.key === 'a106-4')
      const html = renderToStaticMarkup(page)
      const secHtml = cardLabelHtml(html, 'a106-4')
      const htmlDisabled = secHtml.includes('data-card-disabled="true"')
      eq(htmlDisabled, Boolean(ssrCard.disabled))
      return { ssrCard, secHtml, html, pkgProps: pkgEl.props }
    } finally {
      selectDb(null)
    }
  }

  try {
    // A) B18 (role: 'site') unticked, all 3 real rooms picked -> server & HTML both unlocked, no caption
    const ssrB18 = await renderEmitSsr([...realRooms, b18SiteRow], ['101', '106', '113'])
    eq([ssrB18.ssrCard.disabled, ssrB18.ssrCard.disabledReason], [false, null])
    ok(ssrB18.secHtml.includes('data-card-disabled="false"') && !ssrB18.secHtml.includes('data-card-deferred') && !ssrB18.secHtml.includes('room missing'), ssrB18.secHtml)

    // B) C01 (role: 'concept') unticked, all 3 real rooms picked -> server & HTML both unlocked, no caption
    const ssrC01 = await renderEmitSsr([...realRooms, c01ConceptRow], ['101', '106', '113'])
    eq([ssrC01.ssrCard.disabled, ssrC01.ssrCard.disabledReason], [false, null])
    ok(ssrC01.secHtml.includes('data-card-disabled="false"') && !ssrC01.secHtml.includes('data-card-deferred') && !ssrC01.secHtml.includes('room missing'), ssrC01.secHtml)

    // C) Both B18 and C01 ticked alongside all 3 real rooms -> server & HTML both unlocked, no caption
    const ssrBothTicked = await renderEmitSsr([...realRooms, b18SiteRow, c01ConceptRow], ['101', '106', '113', 'B18', 'C01'])
    eq([ssrBothTicked.ssrCard.disabled, ssrBothTicked.ssrCard.disabledReason], [false, null])
    ok(ssrBothTicked.secHtml.includes('data-card-disabled="false"') && !ssrBothTicked.secHtml.includes('data-card-deferred'), ssrBothTicked.secHtml)

    // D) Real room 106 missing beside unticked B18 and C01 -> server & HTML both locked with "1 room missing"
    const ssrRealMissing = await renderEmitSsr([...realRooms, b18SiteRow, c01ConceptRow], ['101', '113'])
    eq(ssrRealMissing.ssrCard.disabled, true)
    ok(ssrRealMissing.ssrCard.disabledReason && ssrRealMissing.ssrCard.disabledReason.includes('1 room missing'), String(ssrRealMissing.ssrCard.disabledReason))
    ok(ssrRealMissing.secHtml.includes('data-card-disabled="true"') && ssrRealMissing.secHtml.includes('1 room missing'), ssrRealMissing.secHtml)

    // E) Interactive ContractPackage with B18 (site) and C01 (concept) unticked: ticking a106-4 produces zero room-menu errors and keeps submit enabled
    const ssrBothUnticked = await renderEmitSsr([...realRooms, b18SiteRow, c01ConceptRow], ['101', '106', '113'])
    eq([ssrBothUnticked.ssrCard.disabled, ssrBothUnticked.ssrCard.disabledReason], [false, null])
    const driver = { states: {}, refs: {}, stateIdx: 0, refIdx: 0 }
    globalThis.__srlHookDriver = driver
    const renderPkg = () => {
      driver.stateIdx = 0
      driver.refIdx = 0
      return ContractPackage(ssrBothUnticked.pkgProps)
    }
    try {
      let tree = renderPkg()
      const cardLabel = findElement(tree, (el) => el.props && el.props['data-sheet-card'] === 'a106-4')
      const cardInput = findElement(cardLabel, (el) => el.type === 'input' && el.props?.type === 'checkbox')
      cardInput.props.onChange()
      tree = renderPkg()
      let html = renderToStaticMarkup(tree)
      ok(cardLabelHtml(html, 'a106-4').includes('data-card-disabled="false"'), 'a106-4 stays enabled in ContractPackage')
      eq(html.includes('data-room-menu-errors'), false)
      eq([...html.matchAll(/name="card" value="([^"]+)"/g)].map((m) => m[1]), ['a106-4'])
      ok(html.includes('Lock &amp; Emit contract v2'), 'EmitButton is enabled with no errors when B18/C01 are unticked')

      // Unticking real room 106 (even after ticking B18) re-locks a106-4 with "1 room missing" and unticks a106-4
      const b18Label = findElement(tree, (el) => el.props && el.props['data-room-row'] === 'B18')
      findElement(b18Label, (el) => el.type === 'input' && el.props?.type === 'checkbox').props.onChange()
      tree = renderPkg()
      const r106Label = findElement(tree, (el) => el.props && el.props['data-room-row'] === '106')
      findElement(r106Label, (el) => el.type === 'input' && el.props?.type === 'checkbox').props.onChange()
      tree = renderPkg()
      html = renderToStaticMarkup(tree)
      ok(cardLabelHtml(html, 'a106-4').includes('data-card-disabled="true"') && cardLabelHtml(html, 'a106-4').includes('1 room missing'), 're-locks with 1 room missing')
      eq([...html.matchAll(/name="card" value="([^"]+)"/g)].map((m) => m[1]), [])
    } finally {
      delete globalThis.__srlHookDriver
    }

    // F) Non-roomMenu branch of ContractPackage (resolveSelection) also preserves role on rooms
    const htmlNoRoomMenu = renderToStaticMarkup(
      RealReact.createElement(ContractPackage, {
        ...ssrBothUnticked.pkgProps,
        roomMenu: false,
        defaults: { process: 'd1_to_d2', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: ['101', '106', '113'] },
      }),
    )
    eq(htmlNoRoomMenu.includes('is locked on Draft 1 to Draft 2'), false)
    ok(htmlNoRoomMenu.includes('Lock &amp; Emit contract v2'), 'resolveSelection branch of ContractPackage keeps EmitButton enabled')
  } finally {
    delete globalThis.__codieMatrix
  }
})

await run()
