// conceptwire1-app (20 December 2026): CONCEPT ("House Concept & Massing") emission,
// lock route auto-upsert, ProjectCanvasPage + CanvasStudio handling, and Lock & Emit menu.
import * as RealReact from 'react'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, houseRow, roomRow, ticked, setEnv, captureFetch } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

const nativeFetch = globalThis.fetch
globalThis.__conceptRealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)
const reactWrapperSource = [
  'const R = globalThis.__conceptRealReact',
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
  '  const d = globalThis.__conceptHookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__conceptHookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn) { return globalThis.__conceptHookDriver ? fn : R.useCallback(fn, []) }',
  'export function useRef(init) {',
  '  const d = globalThis.__conceptHookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__conceptHookDriver',
  '  if (!d) return R.useEffect(fn, deps)',
  '  const idx = d.effectIdx++',
  '  const prev = d.effectDeps[idx]',
  '  const changed = !prev || !deps || deps.length !== prev.length || deps.some((v, i) => !Object.is(v, prev[i]))',
  '  if (changed) { d.effectDeps[idx] = deps; d.pendingEffects.push({ idx, fn }) }',
  '}',
].join('\n')

standInFor({
  react: moduleUrl(reactWrapperSource),
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__conceptRealReact.createElement('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    [
      "const thrown = (kind, url) => { const e = new Error('NEXT_' + kind); e.redirect = url || null; e.kind = kind; return e }",
      "export function redirect(url) { throw thrown('REDIRECT', url) }",
      "export function permanentRedirect(url) { throw thrown('REDIRECT', url) }",
      "export function notFound() { throw thrown('NOT_FOUND', null) }",
      "export function useRouter() { return { push() {}, replace() {}, refresh() {} } }",
      "export function usePathname() { return '/projects/p1/canvas' }",
    ].join('; '),
  ),
  '@/lib/canvas/engine': moduleUrl(
    [
      'export async function engineRoomLock(...a) { if (globalThis.__fix2bRealEngine) return globalThis.__fix2bRealEngine.engineRoomLock(...a); (globalThis.__codieEngineCalls || (globalThis.__codieEngineCalls = [])).push(a); const r = globalThis.__codieEngineLock; return typeof r === "function" ? r(...a) : { ok: true, data: { id: a[0], status: a[1], locked: a[1] === "frozen" } } }',
      'export async function engineState(...a) { if (globalThis.__fix2bRealEngine) return globalThis.__fix2bRealEngine.engineState(...a); (globalThis.__codieEngineStateCalls || (globalThis.__codieEngineStateCalls = [])).push(a); const r = globalThis.__codieEngineState || globalThis.__revEngineState; return typeof r === "function" ? r(...a) : { ok: false, status: 504, code: "engine_unavailable", error: "engine unreachable" } }',
      'export async function engineSiteEditorGet(...a) { if (globalThis.__fix2bRealEngine) return globalThis.__fix2bRealEngine.engineSiteEditorGet(...a); (globalThis.__codieEngineSiteGetCalls || (globalThis.__codieEngineSiteGetCalls = [])).push(a); const r = globalThis.__codieEngineSiteGet; return typeof r === "function" ? r(...a) : { ok: false, status: 504, code: "engine_unavailable", error: "engine unreachable" } }',
      'export async function engineSiteEditorSave(...a) { if (globalThis.__fix2bRealEngine) return globalThis.__fix2bRealEngine.engineSiteEditorSave(...a); (globalThis.__codieEngineSiteSaveCalls || (globalThis.__codieEngineSiteSaveCalls = [])).push(a); const r = globalThis.__codieEngineSiteSave; return typeof r === "function" ? r(...a) : { ok: false, status: 504, code: "engine_unavailable", error: "engine unreachable" } }',
      'export async function engineConceptBubblesGet(...a) { return globalThis.__fix2bRealEngine.engineConceptBubblesGet(...a) }',
      'export async function engineConceptBubblesSave(...a) { return globalThis.__fix2bRealEngine.engineConceptBubblesSave(...a) }',
      'export async function engineConceptBubblesMake(...a) { return globalThis.__fix2bRealEngine.engineConceptBubblesMake(...a) }',
      'export async function engineConceptBubblesJob(...a) { return globalThis.__fix2bRealEngine.engineConceptBubblesJob(...a) }',
    ].join('\n'),
  ),
})

const realEngineForFix2b = await import(
  pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/lib/canvas/engine.ts')).href + '?fix2b=1'
)

const { POST: lockRoom } = await import('@/app/api/canvas/rooms/[id]/lock/route')
const { GET: getCanvasStateRoute } = await import('@/app/api/canvas/state/route')
const { GET: getConceptBubblesRoute } = await import('@/app/api/projects/[id]/concept-bubbles/route')
const { POST: postConceptBubblesMakeRoute } = await import('@/app/api/projects/[id]/concept-bubbles/make/route')
const { GET: getConceptBubblesJobRoute } = await import('@/app/api/projects/[id]/concept-bubbles/job/[jobId]/route')
const { default: ProjectCanvasPage } = await import('@/app/(app)/projects/[id]/canvas/page')
const { CanvasStudio, applyConceptPackedToState } = await import('@/components/canvas/live/CanvasStudio')
const {
  createStandinEngineServer,
  seedStandinProject,
  setStandinMakePolicy,
  finishStandinJob,
  readStandinStateJson,
} = await import('../test-support/bubbles-standin.mjs')
const {
  ConceptBubblesWorkspace,
  ConceptStageSwitch,
  CONCEPT_MAKING_TEXT,
  conceptLoadingStepText,
} = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const { seedMichaelStarter } = await import('@/lib/concept-bubbles/model')
const { SiteEditorModal } = await import('@/components/canvas/site-editor/SiteEditorModal')
const { canvasHasConceptRoom, ensureConceptRoomIfPresent, resetSiteEngineReachability } = await import('@/lib/site-room')
const { writeCanvasPlace } = await import('@/lib/canvas/slim')
const { renderToStaticMarkup } = await import('react-dom/server')
const { ContractPackage } = await import('@/components/contract-package')
const { default: EmitPage } = await import('@/app/(app)/projects/[id]/emit/page')
const { buildAndEmit } = await import('@/lib/emit-core')

const postLock = (roomId, body) =>
  lockRoom(
    new Request('http://test.local/api/canvas/rooms/' + roomId + '/lock', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: roomId }) },
  )

function patchNotFilter(db) {
  const origFrom = db.client.from
  db.client.from = (table) => {
    const q = origFrom(table)
    q.not = (col, op, val) => (op === 'is' ? q.neq(col, val) : q)
    return q
  }
}

async function withDb(seed, fn) {
  const db = createFakeDb(seed)
  patchNotFilter(db)
  selectDb(db)
  delete globalThis.__codieEngineCalls
  delete globalThis.__codieEngineLock
  delete globalThis.__codieMatrix
  delete globalThis.__codieMatrixSnapshots
  delete globalThis.__codieMatrixReads
  try {
    await fn(db)
  } finally {
    selectDb(null)
    delete globalThis.__codieEngineCalls
    delete globalThis.__codieEngineLock
    delete globalThis.__codieMatrix
    delete globalThis.__codieMatrixSnapshots
    delete globalThis.__codieMatrixReads
  }
}
const { validateContractV2 } = await import('@/lib/emit-v2')
const { D1_CORE_CARDS: CORE_D1_CARDS } = await import('@/lib/contract-selection')

async function runEmit(seed, selection) {
  const db = createFakeDb(seed)
  captureFetch()
  const restore = setEnv({
    PORTAL_URL: 'https://portal.test',
    PORTAL_SUPABASE_SERVICE_KEY: 'portal-key',
    INTENT_NOTIFY_CHANNEL: 'blueprint-mitch',
  })
  try {
    const result = await buildAndEmit('p1', 'u1', { client: db.client, selection })
    return { result, db }
  } finally {
    restore()
  }
}

const conceptCanvasSheet = (status = 'approved') => ({
  id: 'CONCEPT',
  room: 'CONCEPT',
  name: 'House Concept & Massing',
  level: 'All Levels',
  engine: 'concept_canvas_pack/1',
  status,
  roomVersion: 'v2',
  sheetFile: 'prelock_p1_CONCEPT_sheet_v2.png',
  editableSpec: { main_pitch: { label: 'Main Pitch', type: 'text', value: '8:12' } },
})

const conceptBoardRow = (overrides = {}) => ({
  id: 'room-concept',
  project_id: 'p1',
  section_code: 'CONCEPT',
  name: 'House Concept & Massing',
  role: 'concept',
  needs_2d: true,
  review_state: '2d_approved',
  sort_order: -2,
  level: null,
  sheet_group: null,
  model_state: null,
  ...overrides,
})

test('concept emit (d1_build): d1_build with core cards and CONCEPT ticked & approved emits valid contract with CONCEPT in selected_rooms', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', version: 'v1', rooms: [conceptCanvasSheet('approved')] },
  }
  const seed = emitSeed({
    process: 'd1_build',
    rooms: [conceptBoardRow(), houseRow()],
  })
  try {
    const { result, db } = await runEmit(seed, ticked(CORE_D1_CARDS, [], ['CONCEPT']))
    eq([result.ok, result.written, result.version], [true, true, 1])
    const row = db.rows('intent_emissions')[0]
    const v1 = row.intent_json
    const v2 = row.intent_v2_json
    eq(validateContractV2(v2, [{ kind: 'sheet.annotate' }, { kind: 'context' }]), [])
    eq([v1.process, v1.selected_rooms, v2.selected_rooms], ['d1_build', ['CONCEPT'], ['CONCEPT']])
    const conceptOut = v2.rooms.find((r) => r.section_code === 'CONCEPT')
    eq(
      [
        conceptOut?.section_code,
        conceptOut?.in_emission,
        conceptOut?.needs_2d,
        conceptOut?.canvas?.approved,
        conceptOut?.canvas?.roomVersion,
        conceptOut?.canvas?.sheet_url,
      ],
      ['CONCEPT', true, true, true, 'v2', '/api/canvas/sheets/prelock_p1_CONCEPT_sheet_v2.png'],
    )
  } finally {
    delete globalThis.__codieMatrix
  }
})

test('concept emit (d1_build B0 standalone): d1_build with ONLY CONCEPT ticked emits valid contract even when interior rooms are untyped', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', version: 'v1', rooms: [conceptCanvasSheet('approved')] },
  }
  const seed = emitSeed({
    process: 'd1_build',
    rooms: [conceptBoardRow(), houseRow(), roomRow(101, { role: null, needs_2d: null, review_state: 'unreviewed' })],
  })
  try {
    const { result, db } = await runEmit(seed, ticked([], [], ['CONCEPT']))
    eq([result.ok, result.written, result.version], [true, true, 1])
    const v2 = db.rows('intent_emissions')[0].intent_v2_json
    eq(validateContractV2(v2, [{ kind: 'sheet.annotate' }, { kind: 'context' }]), [])
    eq(v2.selected_rooms, ['CONCEPT'])
    eq(v2.rooms.find((r) => r.section_code === 'CONCEPT')?.in_emission, true)
    eq(v2.rooms.find((r) => r.section_code === '101')?.in_emission, false)
  } finally {
    delete globalThis.__codieMatrix
  }
})

test('concept emit (d1_build unticked): present & unapproved CONCEPT when unticked sets in_emission false, omits CONCEPT from selected_rooms, and does not block emit', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', version: 'v1', rooms: [conceptCanvasSheet('draft')] },
  }
  const seed = emitSeed({
    process: 'd1_build',
    rooms: [conceptBoardRow({ review_state: 'unreviewed' }), houseRow(), roomRow(101)],
  })
  try {
    const { result, db } = await runEmit(seed, ticked(CORE_D1_CARDS, [], []))
    eq([result.ok, result.written, result.version], [true, true, 1])
    const row = db.rows('intent_emissions')[0]
    const v1 = row.intent_json
    const v2 = row.intent_v2_json
    eq(v1.selected_rooms, [])
    eq(v2.selected_rooms.includes('CONCEPT'), false)
    eq(v2.rooms.find((r) => r.section_code === 'CONCEPT')?.in_emission, false)
  } finally {
    delete globalThis.__codieMatrix
  }
})

test('concept emit (d1_build unapproved refusal): CONCEPT ticked without approved canvas page refuses and names CONCEPT', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', version: 'v1', rooms: [conceptCanvasSheet('draft')] },
  }
  const seed = emitSeed({
    process: 'd1_build',
    rooms: [conceptBoardRow({ review_state: '2d_approved' }), houseRow()],
  })
  try {
    const { result, db } = await runEmit(seed, ticked(CORE_D1_CARDS, [], ['CONCEPT']))
    eq(
      [result.ok, db.rows('intent_emissions').length, (result.errors || []).join(' ').includes('CONCEPT House Concept & Massing')],
      [false, 0, true],
    )
  } finally {
    delete globalThis.__codieMatrix
  }
})


// ---- Stage 3: Lock route auto-upsert & non-clobbering update for CONCEPT ----

test('concept lock route: approving CONCEPT on a project with no CONCEPT row creates CONCEPT with role concept, needs_2d true, 2d_approved, sort_order just before SITE', () =>
  withDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk' }, { id: 'p2', name: 'Other' }],
      intent_rooms: [
        { id: 'p1-site', project_id: 'p1', section_code: 'SITE', name: 'Site Plan (A100.2)', role: 'site', needs_2d: true, review_state: 'confirmed', sort_order: -1 },
        houseRow(),
        roomRow(114, { name: 'Master Bath' }),
        { id: 'p2-house', project_id: 'p2', section_code: 'HOUSE', name: 'House-Level (global)', review_state: 'confirmed', sort_order: 0 },
      ],
    },
    async (db) => {
      const res = await postLock('CONCEPT', { status: 'approved', by: 'mitch@barnhaus', projectId: 'p1' })
      eq(res.status, 200)
      const p1Concept = db.rows('intent_rooms').find((r) => r.project_id === 'p1' && r.section_code === 'CONCEPT')
      const p2Concept = db.rows('intent_rooms').find((r) => r.project_id === 'p2' && r.section_code === 'CONCEPT')
      eq(
        [p1Concept?.section_code, p1Concept?.name, p1Concept?.role, p1Concept?.needs_2d, p1Concept?.review_state, p1Concept?.sort_order, p2Concept],
        ['CONCEPT', 'House Concept & Massing', 'concept', true, '2d_approved', -2, undefined],
      )
      eq(globalThis.__codieMatrixSnapshots, ['p1'])
    },
  ))

test('concept lock route: freezing or unlocking CONCEPT when missing creates CONCEPT with review_state confirmed and sort_order before custom SITE sort_order', () =>
  withDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk' }],
      intent_rooms: [
        { id: 'p1-site', project_id: 'p1', section_code: 'SITE', name: 'Site Plan', role: 'site', needs_2d: true, review_state: 'confirmed', sort_order: -5 },
        houseRow(),
      ],
    },
    async (db) => {
      const res = await postLock('concept', { status: 'frozen', by: 'michael@barnhaus', projectId: 'p1' })
      eq(res.status, 200)
      const concept = db.rows('intent_rooms').find((r) => r.project_id === 'p1' && r.section_code === 'CONCEPT')
      eq(
        [concept?.section_code, concept?.name, concept?.role, concept?.needs_2d, concept?.review_state, concept?.sort_order],
        ['CONCEPT', 'House Concept & Massing', 'concept', true, 'confirmed', -6],
      )
    },
  ))

test('concept lock route: locking/unlocking an existing CONCEPT row updates review_state without clobbering custom name or needs_2d', () =>
  withDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk' }],
      intent_rooms: [
        houseRow(),
        {
          id: 'existing-concept',
          project_id: 'p1',
          section_code: 'CONCEPT',
          name: 'Custom Ranch Massing',
          role: 'concept',
          needs_2d: false,
          review_state: 'confirmed',
          sort_order: -10,
        },
      ],
    },
    async (db) => {
      const resApprove = await postLock('CONCEPT', { status: 'approved', by: 'mitch@barnhaus', projectId: 'p1' })
      eq(resApprove.status, 200)
      let rows = db.rows('intent_rooms').filter((r) => r.section_code === 'CONCEPT')
      eq(rows.length, 1)
      eq(
        [rows[0].id, rows[0].name, rows[0].needs_2d, rows[0].review_state, rows[0].sort_order],
        ['existing-concept', 'Custom Ranch Massing', false, '2d_approved', -10],
      )

      const resDraft = await postLock('CONCEPT', { status: 'draft', by: 'mitch@barnhaus', projectId: 'p1' })
      eq(resDraft.status, 200)
      rows = db.rows('intent_rooms').filter((r) => r.section_code === 'CONCEPT')
      eq(
        [rows[0].id, rows[0].name, rows[0].needs_2d, rows[0].review_state, rows[0].sort_order],
        ['existing-concept', 'Custom Ranch Massing', false, 'confirmed', -10],
      )
    },
  ))

test('concept lock route: failed intent_rooms read never writes and never overwrites an existing CONCEPT row', () =>
  withDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk' }],
      intent_rooms: [
        houseRow(),
        {
          id: 'existing-concept',
          project_id: 'p1',
          section_code: 'CONCEPT',
          name: 'Custom Ranch Massing',
          role: 'concept',
          needs_2d: false,
          review_state: '2d_approved',
          sort_order: -10,
        },
      ],
    },
    async (db) => {
      db.state.fail['intent_rooms:select'] = 'read failed'
      const res = await postLock('CONCEPT', { status: 'draft', by: 'mitch@barnhaus', projectId: 'p1' })
      const body = await res.json()
      eq([res.status, body.ok, body.code, /read failed/.test(body.error)], [500, false, 'board_not_updated', true])
      const writes = db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select')
      eq(writes.length, 0)
      const row = db.rows('intent_rooms').find((r) => r.section_code === 'CONCEPT')
      eq([row?.name, row?.needs_2d, row?.review_state], ['Custom Ranch Massing', false, '2d_approved'])
    },
  ))


// ---- Stage 4: Canvas page auto-seeding (600ms helper) + CanvasStudio never marks CONCEPT unmapped ----

test('concept canvas helper: canvasHasConceptRoom detects exact CONCEPT id and enforces project_id scoping', () => {
  const stateWithConcept = {
    project_id: 'p1',
    rooms: [{ id: 'CONCEPT', room: 'CONCEPT', name: 'House Concept & Massing', level: 'All Levels', engine: 'concept_canvas_pack/1' }],
  }
  eq(canvasHasConceptRoom(stateWithConcept, 'p1'), true)
  eq(canvasHasConceptRoom(stateWithConcept, 'P1', { requireProjectMatch: true }), true)
  eq(canvasHasConceptRoom(stateWithConcept, 'p2'), false)
  eq(canvasHasConceptRoom({ rooms: [{ id: 'CONCEPT', room: 'CONCEPT' }] }, 'p1'), true)
  eq(canvasHasConceptRoom({ rooms: [{ id: 'CONCEPT', room: 'CONCEPT' }] }, 'p1', { requireProjectMatch: true }), false)
  eq(canvasHasConceptRoom({ rooms: [{ id: ' concept ', room: 'CONCEPT' }] }, 'p1'), false)
  eq(canvasHasConceptRoom(null, 'p1'), false)
})

test('concept canvas page: auto-seeds CONCEPT row before SITE when project matrix holds CONCEPT, even if SITE already exists', () =>
  withDb(
    emitSeed({
      rooms: [
        { id: 'site-1', project_id: 'p1', section_code: 'SITE', name: 'Site Plan (A100.2)', role: 'site', needs_2d: true, review_state: '2d_approved', sort_order: -1 },
        houseRow(),
        roomRow(114, { name: 'Master Bath' }),
      ],
    }),
    async (db) => {
      globalThis.__codieMatrix = {
        p1: {
          project_id: 'p1',
          rooms: [
            { id: 'CONCEPT', room: 'CONCEPT', name: 'House Concept & Massing', level: 'All Levels', engine: 'concept_canvas_pack/1', status: 'draft' },
            { id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'approved' },
          ],
        },
      }
      const element = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      ok(element.props.knownRoomIds.includes('CONCEPT'), 'knownRoomIds includes CONCEPT')
      ok(Boolean(element.props.roomIdByCode.CONCEPT), 'roomIdByCode maps CONCEPT to seeded room id')
      const drawConcept = element.props.drawRooms.find((r) => r.code === 'CONCEPT')
      eq([drawConcept?.name, drawConcept?.role, drawConcept?.needs_2d], ['House Concept & Massing', 'concept', true])

      const dbConcept = db.rows('intent_rooms').find((r) => r.project_id === 'p1' && r.section_code === 'CONCEPT')
      const dbSite = db.rows('intent_rooms').find((r) => r.project_id === 'p1' && r.section_code === 'SITE')
      eq(
        [dbConcept?.name, dbConcept?.role, dbConcept?.needs_2d, dbConcept?.review_state, dbConcept?.sort_order, dbSite?.review_state],
        ['House Concept & Massing', 'concept', true, 'confirmed', -2, '2d_approved'],
      )

      // Subsequent load when BOTH CONCEPT and SITE exist makes zero matrix reads and zero writes
      delete globalThis.__codieMatrixReads
      const callsBefore = db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select').length
      await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      eq(globalThis.__codieMatrixReads || [], [])
      eq(db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select').length, callsBefore)
    },
  ))

test('concept canvas page: seeds CONCEPT from live engine with 600ms timeout option and backs off 20s when offline', () =>
  withDb(
    emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }),
    async (db) => {
      resetSiteEngineReachability()
      globalThis.__codieMatrix = null
      const engineCalls = []
      globalThis.__codieEngineState = async (pid, opts) => {
        engineCalls.push([pid, opts])
        return {
          ok: true,
          status: 200,
          data: {
            project_id: 'p1',
            rooms: [{ id: 'CONCEPT', room: 'CONCEPT', name: 'House Concept & Massing', status: 'draft' }],
          },
        }
      }
      try {
        const el = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        eq(engineCalls, [['p1', { timeoutMs: 600 }]])
        ok(Boolean(el.props.roomIdByCode.CONCEPT), 'CONCEPT seeded from live engine')
        const row = db.rows('intent_rooms').find((r) => r.section_code === 'CONCEPT')
        eq([row?.name, row?.role, row?.needs_2d, row?.sort_order], ['House Concept & Massing', 'concept', true, -2])
      } finally {
        delete globalThis.__codieEngineState
        resetSiteEngineReachability()
      }

      // Foreign project matrix is rejected by ensureConceptRoomIfPresent
      const p2Rows = await ensureConceptRoomIfPresent(
        db.client,
        'p2',
        [],
        { project_id: 'p1', rooms: [{ id: 'CONCEPT', room: 'CONCEPT' }] },
      )
      eq(p2Rows, [])
    },
  ))

function findElements(node, pred, acc = []) {
  if (!node || typeof node !== 'object') return acc
  if (Array.isArray(node)) {
    for (const c of node) findElements(c, pred, acc)
    return acc
  }
  if (pred(node)) acc.push(node)
  if (node.props && node.props.children !== undefined) {
    findElements(node.props.children, pred, acc)
  }
  return acc
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && node.props) return textOf(node.props.children)
  return ''
}

test('concept CanvasStudio: CONCEPT is never shown as unmapped even when absent from knownRoomIds and without code/category', async () => {
  const memStore = new Map()
  const fakeSessionStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)) },
    removeItem: (k) => { memStore.delete(k) },
  }
  writeCanvasPlace(fakeSessionStorage, 'p1', { mode: 'rooms', room: 'CONCEPT' })

  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const origFetch = globalThis.fetch

  const driver = { states: [], refs: [], effectDeps: [], pendingEffects: [], stateIdx: 0, refIdx: 0, effectIdx: 0 }
  const renderStudio = (props) => {
    driver.stateIdx = 0
    driver.refIdx = 0
    driver.effectIdx = 0
    driver.pendingEffects = []
    return CanvasStudio(props)
  }
  const cleanups = []
  const flushEffects = () => {
    for (const eff of driver.pendingEffects.splice(0)) {
      const cleanup = eff.fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    }
  }

  globalThis.window = { location: { search: '', protocol: 'https:' }, addEventListener() {}, removeEventListener() {} }
  globalThis.document = { cookie: '', addEventListener() {}, removeEventListener() {}, getElementById() { return null } }
  globalThis.sessionStorage = fakeSessionStorage
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.startsWith('/api/canvas/state')) {
      return new Response(
        JSON.stringify({
          project_id: 'p1',
          defaultRoomId: 'CONCEPT',
          rooms: [
            {
              id: 'CONCEPT',
              room: 'CONCEPT',
              name: 'House Concept & Massing',
              level: 'All Levels',
              engine: 'concept_canvas_pack/1',
              roomVersion: 'v1',
              status: 'draft',
              sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png',
              editableSpec: {},
            },
            {
              id: 'A999',
              code: 'SHT A999',
              name: 'SHT A999 — Mystery Sheet',
              category: 'Sheets',
              status: 'draft',
              sheetFile: 'a999.png',
              editableSpec: {},
            },
            {
              id: '114',
              code: 'RM 114',
              name: 'RM 114 — Master Bath',
              category: 'Bath',
              status: 'approved',
              sheetFile: 'rm114.png',
              editableSpec: {},
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  }

  const props = {
    projectId: 'p1',
    projectLabel: 'Synatschk',
    knownRoomIds: ['HOUSE', '114'], // CONCEPT deliberately omitted to verify !isConceptSection(r.id) guard
    roomIdByCode: { CONCEPT: 'room-concept', '114': 'room-114' },
    drawRooms: [
      { code: 'CONCEPT', name: 'House Concept & Massing', role: 'concept', needs_2d: true },
      { code: '114', name: 'Master Bath', role: 'primary-bath', needs_2d: true },
    ],
  }

  globalThis.__conceptHookDriver = driver
  try {
    renderStudio(props)
    flushEffects()
    await new Promise((r) => setTimeout(r, 20))
    const tree = renderStudio(props)
    flushEffects()

    const navButtons = findElements(tree, (el) => el.type === 'button' && (el.key === 'CONCEPT' || el.key === 'A999'))
    const conceptBtn = navButtons.find((b) => b.key === 'CONCEPT')
    const unmappedBtn = navButtons.find((b) => b.key === 'A999')
    ok(Boolean(conceptBtn), 'CONCEPT button rendered in room navigator')
    ok(Boolean(unmappedBtn), 'A999 button rendered in room navigator')
    eq(textOf(conceptBtn).includes('CONCEPT'), true)
    eq(textOf(conceptBtn).includes('⚠'), false)
    eq(textOf(unmappedBtn).includes('⚠'), true)
  } finally {
    for (const fn of cleanups) { try { fn() } catch {} }
    delete globalThis.__conceptHookDriver
    globalThis.window = origWindow
    globalThis.document = origDocument
    globalThis.sessionStorage = origSessionStorage
    globalThis.fetch = origFetch
  }
})


// ---- Stage 5: Lock & Emit menu lists CONCEPT and allows ticking on 0 to Draft 1 (d1_build) and other processes ----

test('concept Lock & Emit menu: ContractPackage lists and ticks CONCEPT on d1_build (0 to Draft 1), custom, d1_to_d2, and d2_to_d3', () => {
  const noop = async () => {}
  const roomsWithApprovedConcept = [
    { section_code: 'CONCEPT', name: 'House Concept & Massing', review_state: '2d_approved', blocking: 0, needs_2d: true, canvasApproved: true, waiting: null, v2Errors: [] },
    { section_code: 'HOUSE', name: 'House-Level (global)', review_state: 'confirmed', blocking: 0, needs_2d: null, canvasApproved: false, waiting: null, v2Errors: [] },
    { section_code: '101', name: 'Great Room', review_state: 'confirmed', blocking: 0, needs_2d: true, canvasApproved: false, waiting: null, v2Errors: [] },
  ]

  // 1) 0 to Draft 1 (d1_build) with CONCEPT ticked & canvas-approved -> listed, posts hidden room=CONCEPT, ready to lock!
  const htmlD1Ticked = renderToStaticMarkup(
    RealReact.createElement(ContractPackage, {
      projectId: 'p1',
      processKey: 'd1_build',
      processTitle: '0 to Draft 1',
      emit: noop,
      switchProcess: noop,
      cards: [{ key: 'a100', title: 'Cover Sheet', sheets: ['A100'], note: '', standards: [{ slug: 'page-a100', version: 1 }] }],
      builders: [],
      defaults: { process: 'd1_build', selected_sheet_cards: ['a100'], selected_builders: [], selected_rooms: ['CONCEPT'] },
      rooms: roomsWithApprovedConcept,
      gatesPass: true,
      gateCounts: { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
      current: null,
      nextVersion: 1,
      gates: null,
      quickApprove: null,
      warnings: null,
      footer: null,
      refusals: [],
      canvasApproval: { asked: false, why: 'the process 0 to Draft 1 does not ask for it', problem: null, canvasPath: '/projects/p1/canvas' },
    }),
  )
  ok(htmlD1Ticked.includes('data-concept-menu'), 'd1_build renders CONCEPT picker section')
  eq(htmlD1Ticked.includes('data-room-menu'), false)
  ok(htmlD1Ticked.includes('data-room-row="CONCEPT" data-room-ticked="true"'), 'CONCEPT row rendered as ticked on d1_build')
  ok(htmlD1Ticked.includes('House Concept &amp; Massing') && htmlD1Ticked.includes('✓ Canvas approved'), 'CONCEPT row shows title and canvas approval')
  eq([...htmlD1Ticked.matchAll(/name="room" value="([^"]+)"/g)].map((m) => m[1]), ['CONCEPT'])
  ok(!htmlD1Ticked.includes('data-refusals'), 'approved CONCEPT on d1_build has zero refusals')
  ok(htmlD1Ticked.includes('>Lock &amp; Emit contract v1<'), 'Lock & Emit button enabled on d1_build with CONCEPT ticked')

  // 2) 0 to Draft 1 (d1_build) with unapproved CONCEPT ticked -> disables Lock & Emit and names CONCEPT
  const roomsWithUnapprovedConcept = [
    {
      section_code: 'CONCEPT',
      name: 'House Concept & Massing',
      review_state: '2d_approved',
      blocking: 0,
      needs_2d: true,
      canvasApproved: false,
      waiting: { section_code: 'CONCEPT', name: 'House Concept & Massing', review_state: '2d_approved', reason: 'sheet_not_approved', says: 'agreed on the board, but the canvas shows its sheet as "draft", not as approved' },
      v2Errors: [],
    },
    roomsWithApprovedConcept[1],
  ]
  const htmlD1UnapprovedTicked = renderToStaticMarkup(
    RealReact.createElement(ContractPackage, {
      projectId: 'p1',
      processKey: 'd1_build',
      processTitle: '0 to Draft 1',
      emit: noop,
      switchProcess: noop,
      cards: [{ key: 'a100', title: 'Cover Sheet', sheets: ['A100'], note: '', standards: [{ slug: 'page-a100', version: 1 }] }],
      builders: [],
      defaults: { process: 'd1_build', selected_sheet_cards: ['a100'], selected_builders: [], selected_rooms: ['CONCEPT'] },
      rooms: roomsWithUnapprovedConcept,
      gatesPass: true,
      gateCounts: { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
      current: null,
      nextVersion: 1,
      gates: null,
      quickApprove: null,
      warnings: null,
      footer: null,
      refusals: [],
      canvasApproval: { asked: false, why: 'the process 0 to Draft 1 does not ask for it', problem: null, canvasPath: '/projects/p1/canvas' },
    }),
  )
  ok(htmlD1UnapprovedTicked.includes('data-refusals') && htmlD1UnapprovedTicked.includes('CONCEPT House Concept &amp; Massing'), 'unapproved ticked CONCEPT on d1_build shows refusal naming CONCEPT')

  // 3) Custom Contract & d1_to_d2 & d2_to_d3 also list CONCEPT and allow ticking it
  const htmlCustom = renderToStaticMarkup(
    RealReact.createElement(ContractPackage, {
      projectId: 'p1',
      processKey: 'custom',
      processTitle: 'Custom Contract',
      emit: noop,
      switchProcess: noop,
      cards: [],
      builders: [{ key: 'builder-set-qa-packager', title: 'Set QA', note: '', standards: [] }],
      defaults: { process: 'custom', selected_sheet_cards: [], selected_builders: [], selected_rooms: ['CONCEPT'] },
      rooms: roomsWithApprovedConcept,
      gatesPass: true,
      gateCounts: { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
      current: null,
      nextVersion: 1,
      gates: null,
      quickApprove: null,
      warnings: null,
      footer: null,
      refusals: [],
      canvasApproval: { asked: false, why: '', problem: null, canvasPath: '/projects/p1/canvas' },
    }),
  )
  ok(htmlCustom.includes('data-room-row="CONCEPT" data-room-ticked="true"'), 'CONCEPT listed and ticked on custom')
  ok(htmlCustom.includes('>Lock &amp; Emit contract v1<'), 'standalone CONCEPT enabled on custom')

  const htmlD2D3 = renderToStaticMarkup(
    RealReact.createElement(ContractPackage, {
      projectId: 'p1',
      processKey: 'd2_to_d3',
      processTitle: 'Draft 2 to Draft 3',
      emit: noop,
      switchProcess: noop,
      cards: [],
      builders: [],
      defaults: { process: 'd2_to_d3', selected_sheet_cards: [], selected_builders: [], selected_rooms: ['CONCEPT', '101'] },
      rooms: roomsWithUnapprovedConcept.concat([roomsWithApprovedConcept[2]]),
      gatesPass: true,
      gateCounts: { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
      current: null,
      nextVersion: 1,
      gates: null,
      quickApprove: null,
      warnings: null,
      footer: null,
      refusals: [],
      roomMenu: true,
      board: 'rooms',
      canvasApproval: { asked: false, why: '', problem: null, canvasPath: '/projects/p1/canvas' },
    }),
  )
  ok(htmlD2D3.includes('data-room-menu') && htmlD2D3.includes('data-room-row="CONCEPT" data-room-ticked="true"'), 'CONCEPT listed and ticked in room-menu processes')
  ok(htmlD2D3.includes('Not approved on canvas'), 'CONCEPT shows Not approved on canvas rather than Canvas optional on d2_to_d3')
})

test('concept EmitPage SSR (d1_build): loads CONCEPT row with live canvas approval state and renders CONCEPT checkbox on Lock & Emit page', () =>
  withDb(
    emitSeed({
      process: 'd1_build',
      rooms: [conceptBoardRow(), houseRow(), roomRow(101)],
    }),
    async () => {
      globalThis.__codieMatrix = {
        p1: { project_id: 'p1', version: 'v1', rooms: [conceptCanvasSheet('approved')] },
      }
      const el = await EmitPage({
        params: Promise.resolve({ id: 'p1' }),
        searchParams: Promise.resolve({}),
      })
      const html = renderToStaticMarkup(el)
      ok(html.includes('data-concept-menu'), 'EmitPage renders CONCEPT menu on d1_build')
      ok(html.includes('data-room-row="CONCEPT" data-room-ticked="false"'), 'CONCEPT row starts unticked on fresh d1_build')
      ok(html.includes('✓ Canvas approved'), 'EmitPage hydrates saved canvas state for CONCEPT on d1_build')
    },
  ))

test('hallway1 D3 (CanvasStudio): ConceptBubblesWorkspace stays mounted when viewing Concept Sheet and updates sheet img src with a new stamp when job ends without reload', async () => {
  const memStore = new Map()
  const fakeSessionStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)) },
    removeItem: (k) => { memStore.delete(k) },
  }
  writeCanvasPlace(fakeSessionStorage, 'p1', { mode: 'rooms', room: 'CONCEPT' })

  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const origFetch = globalThis.fetch

  const p1Stamp = 1798320450000
  let serverSheetUpdatedAt = p1Stamp

  const driver = { states: [], refs: [], effectDeps: [], pendingEffects: [], stateIdx: 0, refIdx: 0, effectIdx: 0 }
  const renderStudio = (props) => {
    driver.stateIdx = 0
    driver.refIdx = 0
    driver.effectIdx = 0
    driver.pendingEffects = []
    return CanvasStudio(props)
  }
  const cleanups = []
  const flushEffects = () => {
    for (const eff of driver.pendingEffects.splice(0)) {
      const cleanup = eff.fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    }
  }

  globalThis.window = { location: { search: '', protocol: 'https:' }, addEventListener() {}, removeEventListener() {} }
  globalThis.document = { cookie: '', addEventListener() {}, removeEventListener() {}, getElementById() { return null } }
  globalThis.sessionStorage = fakeSessionStorage
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.startsWith('/api/canvas/state')) {
      return new Response(
        JSON.stringify({
          project_id: 'p1',
          defaultRoomId: 'CONCEPT',
          rooms: [
            {
              id: 'CONCEPT',
              room: 'CONCEPT',
              name: 'House Concept & Massing',
              level: 'All Levels',
              engine: 'concept_canvas_pack/1',
              roomVersion: 'v1',
              status: 'pending',
              sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png',
              sheetUpdatedAt: serverSheetUpdatedAt,
              editableSpec: {},
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  }

  const props = {
    projectId: 'p1',
    projectLabel: 'Hallway1 Test',
    knownRoomIds: ['CONCEPT'],
    roomIdByCode: { CONCEPT: 'room-concept' },
    drawRooms: [{ code: 'CONCEPT', name: 'House Concept & Massing', role: 'concept', needs_2d: true }],
  }

  globalThis.__conceptHookDriver = driver
  try {
    renderStudio(props)
    flushEffects()
    await new Promise((r) => setTimeout(r, 20))

    // 1. User is viewing the Concept Sheet (Phase 1 draft, stamp = p1Stamp) while job runs
    const treeSheet1 = renderStudio(props)
    flushEffects()
    const wsOnSheet = findElements(treeSheet1, (el) => el.type === ConceptBubblesWorkspace)
    eq(wsOnSheet.length, 1, 'ConceptBubblesWorkspace stays mounted while Concept Sheet is open so job poller is never cancelled')
    eq(wsOnSheet[0].props.hidden, true, 'ConceptBubblesWorkspace is hidden while viewing Concept Sheet')

    const imgsBefore = findElements(treeSheet1, (el) => el.type === 'img' && String(el.props?.src || '').includes('prelock_p1_CONCEPT_sheet_v1.png'))
    eq(imgsBefore.length, 1)
    const srcBefore = imgsBefore[0].props.src
    eq(srcBefore, `/api/canvas/sheets/prelock_p1_CONCEPT_sheet_v1.png?t=${p1Stamp}`)

    // 2. Also verify starting on Layout Bubbles -> Phase 1 packs -> job finishes -> auto-switches to Concept Sheet with changed stamp (even if /api/canvas/state returned equal stamp)
    wsOnSheet[0].props.onConceptPacked({
      version: 'v1',
      sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png',
      sheetUpdatedAt: p1Stamp,
    })
    const treeBubbles = renderStudio(props)
    flushEffects()
    const wsOnBubbles = findElements(treeBubbles, (el) => el.type === ConceptBubblesWorkspace)
    eq([wsOnBubbles.length, wsOnBubbles[0].props.hidden], [1, false], 'Phase 1 shows Layout Bubbles')

    // User switches to Concept Sheet while job is still running (3:27 PM scenario)
    const switchInsideToolbar = findElements(wsOnBubbles[0].props.headerToolbar, (el) => typeof el.props?.onSelectView === 'function')
    eq(switchInsideToolbar.length, 1)
    switchInsideToolbar[0].props.onSelectView('sheet')

    const treeMidJob = renderStudio(props)
    flushEffects()
    const wsMidJob = findElements(treeMidJob, (el) => el.type === ConceptBubblesWorkspace)
    eq([wsMidJob.length, wsMidJob[0].props.hidden], [1, true], 'Switching to Concept Sheet mid-job keeps poller mounted')

    // 3. Render job ends (3:32 PM): even with same sheetFile name, stamp advances and img src updates without reload
    const p2Stamp = p1Stamp + 420_000
    // Deliberately leave serverSheetUpdatedAt at p1Stamp first to prove mergeRefreshedConceptStamp never regresses the stamp
    wsMidJob[0].props.onConceptPacked({
      version: 'v1',
      sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png',
      sheetUpdatedAt: p2Stamp,
      phase2Done: true,
    })
    await new Promise((r) => setTimeout(r, 20))
    const treeAfterDone = renderStudio(props)
    flushEffects()

    const imgsAfter = findElements(treeAfterDone, (el) => el.type === 'img' && String(el.props?.src || '').includes('prelock_p1_CONCEPT_sheet_v1.png'))
    eq(imgsAfter.length, 1, 'Concept Sheet is shown automatically when job ends')
    const srcAfter = imgsAfter[0].props.src
    ok(srcAfter !== srcBefore, `Sheet picture URL changed on job completion without reload: ${srcBefore} -> ${srcAfter}`)
    eq(srcAfter, `/api/canvas/sheets/prelock_p1_CONCEPT_sheet_v1.png?t=${p2Stamp}`)
  } finally {
    for (const fn of cleanups) { try { fn() } catch {} }
    delete globalThis.__conceptHookDriver
    globalThis.window = origWindow
    globalThis.document = origDocument
    globalThis.sessionStorage = origSessionStorage
    globalThis.fetch = origFetch
  }
})

// hallway1 D1' (addendum, 26 Dec 5:00 PM): while the job runs, no sheet of that version stands in
// the place of the result - a loading state does. After an error one line plus a way to start again.
test("hallway1 D1' (CanvasStudio): the job's loading state replaces the sheet, and an error shows one line with a way to start again", async () => {
  const memStore = new Map()
  const fakeSessionStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)) },
    removeItem: (k) => { memStore.delete(k) },
  }
  writeCanvasPlace(fakeSessionStorage, 'p1', { mode: 'rooms', room: 'CONCEPT' })

  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const origFetch = globalThis.fetch

  const stamp = 1798320450000
  const driver = { states: [], refs: [], effectDeps: [], pendingEffects: [], stateIdx: 0, refIdx: 0, effectIdx: 0 }
  const renderStudio = (props) => {
    driver.stateIdx = 0; driver.refIdx = 0; driver.effectIdx = 0; driver.pendingEffects = []
    return CanvasStudio(props)
  }
  const cleanups = []
  const flushEffects = () => {
    for (const eff of driver.pendingEffects.splice(0)) {
      const cleanup = eff.fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    }
  }

  globalThis.window = { location: { search: '', protocol: 'https:' }, addEventListener() {}, removeEventListener() {} }
  globalThis.document = { cookie: '', addEventListener() {}, removeEventListener() {}, getElementById() { return null } }
  globalThis.sessionStorage = fakeSessionStorage
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.startsWith('/api/canvas/state')) {
      return new Response(
        JSON.stringify({
          project_id: 'p1',
          defaultRoomId: 'CONCEPT',
          rooms: [
            {
              id: 'CONCEPT',
              room: 'CONCEPT',
              name: 'House Concept & Massing',
              level: 'All Levels',
              engine: 'concept_canvas_pack/1',
              roomVersion: 'v1',
              status: 'pending',
              sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png',
              sheetUpdatedAt: stamp,
              editableSpec: {},
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  globalThis.__conceptHookDriver = driver

  try {
    const props = {
      projectId: 'p1',
      projectLabel: 'Hallway1 D1 Test',
      knownRoomIds: ['CONCEPT'],
      roomIdByCode: { CONCEPT: 'room-concept' },
      drawRooms: [{ code: 'CONCEPT', name: 'House Concept & Massing', role: 'concept', needs_2d: true }],
    }
    renderStudio(props)
    flushEffects()
    await new Promise((r) => setTimeout(r, 20))

    // Switch to the Concept Sheet place, where the result is shown.
    let tree = renderStudio(props)
    flushEffects()
    let ws = findElements(tree, (el) => el.type === ConceptBubblesWorkspace)
    eq(ws.length, 1, 'the bubbles workspace is mounted on the concept stage')
    const toolbarSwitch = findElements(ws[0].props.headerToolbar, (el) => typeof el.props?.onSelectView === 'function')
    if (toolbarSwitch.length) toolbarSwitch[0].props.onSelectView('sheet')

    tree = renderStudio(props)
    flushEffects()
    ws = findElements(tree, (el) => el.type === ConceptBubblesWorkspace)
    ok(typeof ws[0].props.onRenderJobState === 'function', "D1': the workspace is given onRenderJobState")

    // The sheet is there before the job starts.
    const imgsIdle = findElements(tree, (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png'))
    eq(imgsIdle.length, 1, 'the saved sheet is shown while no job runs')

    // 1. The job starts: the loading state takes the place of the sheet.
    ws[0].props.onRenderJobState({ phase: 'running', version: 'v2', status: 'rendering', readyCount: 2 })
    const treeRunning = renderStudio(props)
    flushEffects()
    const loading = findElements(treeRunning, (el) => el.props?.['data-testid'] === 'concept-making-loading')
    eq(loading.length, 1, "D1': the loading state stands in the place of the result while the job runs")
    const loadingText = JSON.stringify(loading[0])
    ok(loadingText.includes(CONCEPT_MAKING_TEXT), `D1': the words "${CONCEPT_MAKING_TEXT}" are shown`)
    const step = findElements(treeRunning, (el) => el.props?.['data-testid'] === 'concept-making-step')
    eq(step.length, 1, "D1': the step of the job is named when the status names one")
    const imgsRunning = findElements(treeRunning, (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png'))
    eq(imgsRunning.length, 0, "D1': NO sheet of that version is shown while the job runs")

    // 2. The job ends with an error: one line and a way to start again. No sheet.
    ws[0].props.onRenderJobState({ phase: 'failed', version: 'v2', error: 'the render tool refused' })
    const treeFailed = renderStudio(props)
    flushEffects()
    const failed = findElements(treeFailed, (el) => el.props?.['data-testid'] === 'concept-making-failed-line')
    eq(failed.length, 1, "D1': after an error one line says it did not finish and why")
    ok(JSON.stringify(failed[0]).includes('the render tool refused'), "D1': the line names why")
    const retry = findElements(treeFailed, (el) => el.props?.['data-testid'] === 'concept-making-retry')
    eq(retry.length, 1, "D1': after an error there is a way to start it again")
    const imgsFailed = findElements(treeFailed, (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png'))
    eq(imgsFailed.length, 0, "D1': no sheet is shown as the result after an error")

    // 3. The job ends well: the loading state goes and the sheet is back (D3).
    ws[0].props.onRenderJobState({ phase: 'idle' })
    const treeDone = renderStudio(props)
    flushEffects()
    eq(findElements(treeDone, (el) => el.props?.['data-testid'] === 'concept-making-loading').length, 0)
    const imgsDone = findElements(treeDone, (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png'))
    eq(imgsDone.length, 1, 'the finished sheet takes the place of the loading state when the job ends')
  } finally {
    for (const fn of cleanups) { try { fn() } catch {} }
    delete globalThis.__conceptHookDriver
    globalThis.window = origWindow
    globalThis.document = origDocument
    globalThis.sessionStorage = origSessionStorage
    globalThis.fetch = origFetch
  }
})

// hallway1 D1': the step line, on its own.
test("hallway1 D1' (helper): conceptLoadingStepText names the step only while the job runs", () => {
  eq(conceptLoadingStepText({ phase: 'idle' }), null)
  eq(conceptLoadingStepText({ phase: 'failed', version: 'v2', error: 'x' }), null)
  eq(conceptLoadingStepText({ phase: 'running', version: 'v2', status: 'rendering', readyCount: 3 }), 'Concept v2 · rendering · 3/4 views ready')
  eq(conceptLoadingStepText({ phase: 'running', version: 'v2', status: null, readyCount: 0 }), 'Concept v2')
})

const waitMs = (ms) => new Promise((r) => setTimeout(r, ms))

function makeStudioSlotHarness({ projectId, initialRooms, handleFetch }) {
  const memStore = new Map()
  const fakeSessionStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)) },
    removeItem: (k) => { memStore.delete(k) },
  }
  writeCanvasPlace(fakeSessionStorage, projectId, { mode: 'rooms', room: 'CONCEPT' })

  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const origFetch = globalThis.fetch

  globalThis.window = { location: { search: '', protocol: 'https:' }, addEventListener() {}, removeEventListener() {} }
  globalThis.document = { cookie: '', addEventListener() {}, removeEventListener() {}, getElementById() { return null } }
  globalThis.sessionStorage = fakeSessionStorage

  const savedStarterDoc = () => {
    const d = seedMichaelStarter()
    return {
      ...d,
      roof: d.roof.map((r) => ({ ...r, pitch_in_12: 6 })),
      source: { ...d.source, seeded_from: 'bubbles', baseline_directions: { ...d.directions } },
    }
  }
  let serverRooms = structuredClone(initialRooms)
  globalThis.fetch = async (url, init) => {
    const u = String(url)
    if (/^https?:\/\/127\.0\.0\.1:/i.test(u)) {
      return nativeFetch(url, init)
    }
    const custom = await handleFetch?.(u, init, {
      getRooms: () => serverRooms,
      setRooms: (r) => { serverRooms = r },
    })
    if (custom) return custom
    if (u.startsWith('/api/canvas/state')) {
      return new Response(
        JSON.stringify({ project_id: projectId, defaultRoomId: 'CONCEPT', rooms: serverRooms }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    if (u.endsWith('/concept-bubbles') && (!init?.method || init.method === 'GET')) {
      return new Response(
        JSON.stringify({ ok: true, persisted: true, seededFrom: 'bubbles', bubblesDoc: savedStarterDoc() }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  }

  const slots = new Map()
  const getSlot = (key) => {
    if (!slots.has(key)) {
      slots.set(key, {
        states: [],
        refs: [],
        effectDeps: [],
        cleanups: {},
        pendingEffects: [],
        stateIdx: 0,
        refIdx: 0,
        effectIdx: 0,
      })
    }
    return slots.get(key)
  }
  const runWithSlot = (key, fn) => {
    const slot = getSlot(key)
    slot.stateIdx = 0
    slot.refIdx = 0
    slot.effectIdx = 0
    slot.pendingEffects = []
    const prev = globalThis.__conceptHookDriver
    globalThis.__conceptHookDriver = slot
    let out
    try {
      out = fn()
    } finally {
      globalThis.__conceptHookDriver = prev
    }
    for (const eff of slot.pendingEffects.splice(0)) {
      if (typeof slot.cleanups[eff.idx] === 'function') {
        try { slot.cleanups[eff.idx]() } catch {}
      }
      const cl = eff.fn()
      slot.cleanups[eff.idx] = typeof cl === 'function' ? cl : undefined
    }
    return out
  }
  const unmountSlot = (key) => {
    const slot = slots.get(key)
    if (!slot) return false
    for (const k of Object.keys(slot.cleanups)) {
      if (typeof slot.cleanups[k] === 'function') {
        try { slot.cleanups[k]() } catch {}
      }
    }
    slots.delete(key)
    return true
  }

  const props = {
    projectId,
    projectLabel: 'Concept Harness',
    knownRoomIds: ['CONCEPT', '101'],
    roomIdByCode: { CONCEPT: 'room-concept', '101': 'room-101' },
    drawRooms: [
      { code: 'CONCEPT', name: 'House Concept & Massing', role: 'concept', needs_2d: true },
      { code: '101', name: 'Great Room', role: 'room', needs_2d: true },
    ],
  }

  let unmountedBubblesCount = 0
  const render = () => {
    const studioTree = runWithSlot('studio', () => CanvasStudio(props))
    const wsEls = findElements(studioTree, (el) => el.type === ConceptBubblesWorkspace)
    let bubblesTree = null
    if (wsEls.length > 0) {
      bubblesTree = runWithSlot('bubbles', () => ConceptBubblesWorkspace(wsEls[0].props))
    } else if (unmountSlot('bubbles')) {
      unmountedBubblesCount += 1
    }
    return {
      studioTree,
      wsEl: wsEls[0] ?? null,
      bubblesTree,
      getUnmountedBubblesCount: () => unmountedBubblesCount,
    }
  }

  const cleanupAll = () => {
    for (const k of [...slots.keys()]) unmountSlot(k)
    delete globalThis.__conceptHookDriver
    globalThis.window = origWindow
    globalThis.document = origDocument
    globalThis.sessionStorage = origSessionStorage
    globalThis.fetch = origFetch
  }

  const reload = () => {
    unmountSlot('bubbles')
    unmountSlot('studio')
    return render()
  }

  return {
    render,
    reload,
    cleanupAll,
    getServerRooms: () => serverRooms,
    setServerRooms: (r) => { serverRooms = r },
  }
}

test('hallway1fix1 Change 1 Case (a): poller stays alive when user goes to another stage/room and comes back; finished sheet shows without reload', async () => {
  let jobPolls = 0
  let jobStatus = 'running'
  const h = makeStudioSlotHarness({
    projectId: 'pa',
    initialRooms: [
      {
        id: 'CONCEPT',
        room: 'CONCEPT',
        name: 'House Concept & Massing',
        level: 'All Levels',
        engine: 'concept_canvas_pack/1',
        roomVersion: 'v1',
        status: 'pending',
        sheetFile: 'prelock_pa_CONCEPT_sheet_v1.png',
        sheetUpdatedAt: 1000,
        editableSpec: {},
      },
      {
        id: '101',
        code: '101',
        room: '101',
        name: 'Great Room',
        level: 'Level 1',
        engine: 'room/1',
        roomVersion: 'v1',
        status: 'pending',
        sheetFile: 'room_101.png',
        sheetUpdatedAt: 1000,
        editableSpec: {},
      },
    ],
    handleFetch: async (u, init) => {
      if (u.endsWith('/concept-bubbles/make') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            version: 'v2',
            sheetFile: 'prelock_pa_CONCEPT_sheet_v2.png',
            sheetUpdatedAt: 2000,
            renderJobId: 'job-a',
            changes: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (u.endsWith('/concept-bubbles/job/job-a')) {
        jobPolls += 1
        return new Response(
          JSON.stringify({
            ok: true,
            status: jobStatus,
            version: 'v2',
            sheetFile: 'prelock_pa_CONCEPT_sheet_v2.png',
            sheetUpdatedAt: 3000,
            renders: jobStatus === 'done' ? ['a', 'b', 'c', 'd'] : ['a'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return null
    },
  })
  try {
    h.render()
    await waitMs(25)
    h.render()
    await waitMs(25)
    let snap = h.render()

    const inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
    ok(Boolean(inspector), 'found Make Concept & Renders handler')
    inspector.props.onMakeConceptAndRenders()
    await waitMs(25)
    snap = h.render()

    // Leave concept stage for room 101 (unmounts ConceptBubblesWorkspace)
    const navBtn101 = findElements(snap.studioTree, (el) => el.type === 'button' && el.key === '101')[0]
    ok(Boolean(navBtn101), 'found nav button for room 101')
    navBtn101.props.onClick()
    snap = h.render()
    eq(snap.wsEl, null, 'ConceptBubblesWorkspace unmounted while away from concept stage')
    eq(snap.getUnmountedBubblesCount(), 1)
    const pollsAtLeave = jobPolls

    // Prove the poller timer keeps ticking while the user is STILL on another stage/room
    await waitMs(1560)
    ok(jobPolls > pollsAtLeave, 'background poller ticked while user was still on room 101')

    // Server finishes job-a while user is away
    jobStatus = 'done'
    h.setServerRooms([
      {
        id: 'CONCEPT',
        room: 'CONCEPT',
        name: 'House Concept & Massing',
        level: 'All Levels',
        engine: 'concept_canvas_pack/1',
        roomVersion: 'v2',
        status: 'pending',
        sheetFile: 'prelock_pa_CONCEPT_sheet_v2.png',
        sheetUpdatedAt: 3000,
        editableSpec: {},
      },
      h.getServerRooms()[1],
    ])

    // User comes back to CONCEPT stage
    const navBtnConcept = findElements(snap.studioTree, (el) => el.type === 'button' && el.key === 'CONCEPT')[0]
    navBtnConcept.props.onClick()
    snap = h.render()
    await waitMs(40)
    snap = h.render()

    ok(jobPolls > pollsAtLeave, 'poller kept running and observed done status')
    const loadingEls = findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-loading')
    eq(loadingEls.length, 0, 'loading state is not stuck')
    const v2Imgs = findElements(
      snap.studioTree,
      (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v2.png'),
    )
    eq(v2Imgs.length, 1, 'finished v2 sheet shows without a reload')
  } finally {
    h.cleanupAll()
  }
})

test('hallway1fix1 Change 1 Case (b): poller stays alive when user opens Site Editor and closes it; finished sheet shows without reload', async () => {
  let jobPolls = 0
  let jobStatus = 'running'
  const h = makeStudioSlotHarness({
    projectId: 'pb',
    initialRooms: [
      {
        id: 'CONCEPT',
        room: 'CONCEPT',
        name: 'House Concept & Massing',
        level: 'All Levels',
        engine: 'concept_canvas_pack/1',
        roomVersion: 'v1',
        status: 'pending',
        sheetFile: 'prelock_pb_CONCEPT_sheet_v1.png',
        sheetUpdatedAt: 1000,
        editableSpec: {},
      },
    ],
    handleFetch: async (u, init) => {
      if (u.endsWith('/concept-bubbles/make') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            version: 'v2',
            sheetFile: 'prelock_pb_CONCEPT_sheet_v2.png',
            sheetUpdatedAt: 2000,
            renderJobId: 'job-b',
            changes: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (u.endsWith('/concept-bubbles/job/job-b')) {
        jobPolls += 1
        return new Response(
          JSON.stringify({
            ok: true,
            status: jobStatus,
            version: 'v2',
            sheetFile: 'prelock_pb_CONCEPT_sheet_v2.png',
            sheetUpdatedAt: 3000,
            renders: ['a', 'b', 'c', 'd'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return null
    },
  })
  try {
    h.render()
    await waitMs(25)
    h.render()
    await waitMs(25)
    let snap = h.render()
    const inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
    inspector.props.onMakeConceptAndRenders()
    await waitMs(25)
    snap = h.render()

    // Open Site Editor while job-b runs
    snap.wsEl.props.onOpenSitePlan()
    snap = h.render()
    const siteModals = findElements(snap.studioTree, (el) => el.type === SiteEditorModal)
    eq(siteModals.length, 1, 'SiteEditorModal opened')
    eq(snap.wsEl, null, 'ConceptBubblesWorkspace unmounted while SiteEditorModal is open')
    const pollsAtSiteOpen = jobPolls

    // Server finishes job-b; user closes SiteEditorModal and returns to CONCEPT
    jobStatus = 'done'
    h.setServerRooms([
      {
        id: 'CONCEPT',
        room: 'CONCEPT',
        name: 'House Concept & Massing',
        level: 'All Levels',
        engine: 'concept_canvas_pack/1',
        roomVersion: 'v2',
        status: 'pending',
        sheetFile: 'prelock_pb_CONCEPT_sheet_v2.png',
        sheetUpdatedAt: 3000,
        editableSpec: {},
      },
    ])
    siteModals[0].props.onClose()
    snap = h.render()
    const navBtnConcept = findElements(
      snap.studioTree,
      (el) => el.type === 'button' && String(el.key || '').includes('CONCEPT'),
    )[0]
    navBtnConcept.props.onClick()
    snap = h.render()
    await waitMs(40)
    snap = h.render()

    ok(jobPolls > pollsAtSiteOpen, 'poller stayed alive across SiteEditorModal open/close')
    const loadingEls = findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-loading')
    eq(loadingEls.length, 0, 'loading state is not stuck after closing SiteEditorModal')
    const v2Imgs = findElements(
      snap.studioTree,
      (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v2.png'),
    )
    eq(v2Imgs.length, 1, 'finished v2 sheet shows without a reload after closing SiteEditorModal')
  } finally {
    h.cleanupAll()
  }
})

test('hallway1fix1 Change 2 Case (c): project with no sheet and no job shows bubbles today, and Update Plan still works', async () => {
  const h = makeStudioSlotHarness({
    projectId: 'pc',
    initialRooms: [],
    handleFetch: async (u, init, ctx) => {
      if (u.endsWith('/concept-bubbles/make') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'))
        if (!body.renderLive && !body.render_live) {
          ctx.setRooms([
            {
              id: 'CONCEPT',
              room: 'CONCEPT',
              name: 'House Concept & Massing',
              level: 'All Levels',
              engine: 'concept_canvas_pack/1',
              roomVersion: 'v1',
              status: 'pending',
              sheetFile: 'prelock_pc_CONCEPT_sheet_v1.png',
              sheetUpdatedAt: 1500,
              editableSpec: {},
            },
          ])
          return new Response(
            JSON.stringify({
              ok: true,
              version: 'v1',
              sheetFile: 'prelock_pc_CONCEPT_sheet_v1.png',
              sheetUpdatedAt: 1500,
              renderJobId: null,
              changes: [],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        }
      }
      return null
    },
  })
  try {
    h.render()
    await waitMs(25)
    h.render()
    await waitMs(25)
    let snap = h.render()
    ok(Boolean(snap.wsEl) && snap.wsEl.props.hidden === false, 'new project shows Layout Bubbles')
    const switchElBefore = findElements(snap.wsEl.props.headerToolbar, (el) => el.type === ConceptStageSwitch)[0]
    eq(switchElBefore.props.hasSheet, false, 'no sheet yet')
    const switchTreeBefore = ConceptStageSwitch(switchElBefore.props)
    const sheetBtnBefore = findElements(switchTreeBefore, (el) => el.props?.['data-testid'] === 'switch-concept-sheet')[0]
    eq(sheetBtnBefore.props.disabled, true, 'Concept Sheet button is disabled before Update Plan')
    eq(findElements(snap.studioTree, (el) => el.type === 'img').length, 0)

    // Click "Update Plan"
    const inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onUpdatePlan === 'function')[0]
    inspector.props.onUpdatePlan()
    await waitMs(25)
    snap = h.render()

    const switchElAfter = findElements(snap.wsEl.props.headerToolbar, (el) => el.type === ConceptStageSwitch)[0]
    eq(switchElAfter.props.hasSheet, true, 'Update Plan enables Concept Sheet')
    switchElAfter.props.onSelectView('sheet')
    snap = h.render()
    const updatePlanImgs = findElements(
      snap.studioTree,
      (el) => el.type === 'img' && String(el.props?.src || '').includes('prelock_pc_CONCEPT_sheet_v1.png'),
    )
    eq(updatePlanImgs.length, 1, 'Update Plan sheet renders on Concept Sheet')
  } finally {
    h.cleanupAll()
  }
})

test('hallway1fix1 Change 2 (new project Make Concept & Renders): shows loading state and failure line on a brand-new project and from bubbles view', async () => {
  let jobMode = 'running'
  const h = makeStudioSlotHarness({
    projectId: 'pnew',
    initialRooms: [],
    handleFetch: async (u, init) => {
      if (u.endsWith('/concept-bubbles/make') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            version: 'v1',
            sheetFile: 'prelock_pnew_CONCEPT_sheet_v1.png',
            sheetUpdatedAt: 2100,
            renderJobId: 'job-new',
            changes: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (u.endsWith('/concept-bubbles/job/job-new')) {
        if (jobMode === 'running') {
          return new Response(
            JSON.stringify({ ok: true, status: 'running', version: 'v1', renders: ['r1'] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        }
        return new Response(
          JSON.stringify({
            ok: true,
            status: 'failed',
            version: 'v1',
            sheetFile: 'prelock_pnew_CONCEPT_sheet_v1.png',
            sheetUpdatedAt: 2200,
            error: 'Render worker crashed',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return null
    },
  })
  try {
    h.render()
    await waitMs(25)
    h.render()
    await waitMs(25)
    let snap = h.render()
    const inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
    inspector.props.onMakeConceptAndRenders()
    await waitMs(25)
    snap = h.render()

    // New project (conceptHasSheet === false) immediately displays loading state in the result place
    eq(snap.wsEl.props.hidden, true, 'bubbles view hidden while loading state stands in result place')
    const loadingOnNew = findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-loading')
    eq(loadingOnNew.length, 1, 'loading state renders on a brand-new project with no prior sheet')
    ok(JSON.stringify(loadingOnNew[0]).includes(CONCEPT_MAKING_TEXT))
    eq(findElements(snap.studioTree, (el) => el.type === 'img').length, 0, 'no sheet shown while running')

    // User switches to Layout Bubbles while job runs, then job fails -> page switches to failure line
    const switchOnSheet = findElements(snap.studioTree, (el) => el.type === ConceptStageSwitch)[0]
    switchOnSheet.props.onSelectView('bubbles')
    snap = h.render()
    eq(snap.wsEl.props.hidden, false, 'user is in Layout Bubbles view')

    jobMode = 'failed'
    await waitMs(1560)
    snap = h.render()
    const failedLine = findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-failed-line')
    const retryBtn = findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-retry')
    eq(failedLine.length, 1, 'failure line renders even when user was in Layout Bubbles view')
    ok(JSON.stringify(failedLine[0]).includes('Render worker crashed'))
    eq(retryBtn.length, 1, 'Start it again button renders')
    eq(findElements(snap.studioTree, (el) => el.type === 'img').length, 0, 'no sheet shown after failure')
  } finally {
    h.cleanupAll()
  }
})

test('hallway1fix1 Change 3 Case (d): failed run stores no phase-1 draft sheet and promotes none, also after Start it again or refresh', async () => {
  // Unit guard on applyConceptPackedToState
  const baseState = {
    project_id: 'pd',
    rooms: [],
    constraints: { revitWrites: 0, frozenRoomsProtected: false },
    library: { patternCount: 0, roomSettingsFileCount: 0, totalSettingsKeys: 0, primitiveCount: 0, patterns: [], settingsByType: {}, primitives: [] },
  }
  eq(
    applyConceptPackedToState(baseState, {
      version: 'v1',
      sheetFile: 'prelock_pd_CONCEPT_sheet_v1.png',
      phase2Failed: true,
      error: 'Render worker crashed',
    }),
    baseState,
    'applyConceptPackedToState refuses to store phase-1 draft sheet when phase2Failed is true',
  )

  const h = makeStudioSlotHarness({
    projectId: 'pd',
    initialRooms: [],
    handleFetch: async (u, init) => {
      if (u.endsWith('/concept-bubbles/make') && init?.method === 'POST') {
        // hallway1fix2b: Phase 1 of renderLive:true does NOT write draft sheet into state.json
        return new Response(
          JSON.stringify({
            ok: true,
            version: 'v1',
            sheetFile: 'prelock_pd_CONCEPT_sheet_v1.png',
            sheetUpdatedAt: 2100,
            renderJobId: 'job-fail',
            changes: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (u.endsWith('/concept-bubbles/job/job-fail')) {
        return new Response(
          JSON.stringify({
            ok: true,
            status: 'failed',
            version: 'v1',
            sheetFile: null,
            sheetUpdatedAt: null,
            error: 'Render worker crashed',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return null
    },
  })
  try {
    h.render()
    await waitMs(25)
    h.render()
    await waitMs(25)
    let snap = h.render()

    let inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
    inspector.props.onMakeConceptAndRenders()
    await waitMs(25)
    snap = h.render()

    const failedLine1 = findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-failed-line')
    const retryBtn1 = findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-retry')
    const imgsWhileFailed = findElements(
      snap.studioTree,
      (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png'),
    )
    eq(failedLine1.length, 1, 'Case (d): one failure line shown')
    eq(retryBtn1.length, 1, 'Case (d): Start it again button shown')
    eq(imgsWhileFailed.length, 0, 'Case (d): no sheet shown on failure screen')

    // User presses "Start it again"
    retryBtn1[0].props.onClick()
    snap = h.render()
    const switchAfterRetry = findElements(snap.wsEl.props.headerToolbar, (el) => el.type === ConceptStageSwitch)[0]
    eq(switchAfterRetry.props.hasSheet, false)
    switchAfterRetry.props.onSelectView('sheet')
    snap = h.render()
    eq(
      findElements(snap.studioTree, (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png')).length,
      0,
      'Case (d): no phase-1 draft sheet can be viewed after Start it again',
    )

    // Even if onConceptPacked is invoked with phase2Failed, no sheet is stored or promoted
    snap.wsEl.props.onConceptPacked({
      version: 'v1',
      sheetFile: 'prelock_pd_CONCEPT_sheet_v1.png',
      phase2Failed: true,
      error: 'Render worker crashed',
    })
    snap = h.render()
    eq(
      findElements(snap.studioTree, (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png')).length,
      0,
      'Case (d): phase2Failed onConceptPacked stores and promotes no sheet',
    )
    const switchAfterGuard = findElements(snap.wsEl.props.headerToolbar, (el) => el.type === ConceptStageSwitch)[0]
    eq(switchAfterGuard.props.hasSheet, false)

    // Unmount + remount browser reload assertion (imgsAfterReload === 0)
    h.reload()
    await waitMs(25)
    h.render()
    await waitMs(25)
    snap = h.render()
    const imgsAfterReload = findElements(
      snap.studioTree,
      (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png'),
    ).length
    eq(imgsAfterReload, 0, 'Case (d): browser reload after failed run shows no sheet of failed run')

    inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
    inspector.props.onMakeConceptAndRenders()
    await waitMs(25)
    snap = h.render()
    eq(
      findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-failed-line').length,
      1,
      'Case (d): second failed run from Layout Bubbles also shows failure line',
    )
    eq(findElements(snap.studioTree, (el) => el.type === 'img').length, 0)
  } finally {
    h.cleanupAll()
  }
})

async function withRealConceptRoutesHarness({ projectId, withPriorSheet = false, withSavedBubbles = true }, fn) {
  const standin = createStandinEngineServer({ secret: 'fix2b-secret' })
  await new Promise((r) => standin.listen(0, '127.0.0.1', r))
  const port = standin.address().port
  const restoreEnv = setEnv({
    CANVAS_ENGINE_URL: `http://127.0.0.1:${port}`,
    CANVAS_ENGINE_SECRET: 'fix2b-secret',
  })
  seedStandinProject(projectId, { withCampfireConcept: withPriorSheet })
  const db = createFakeDb({
    intent_projects: [{ id: projectId, name: 'Fix2b Project', created_by: 'u-mitch' }],
    intent_approvers: [{ user_id: 'u-mitch' }],
    intent_rooms: [],
    intent_decisions: [],
    intent_emissions: [],
  })
  patchNotFilter(db)
  db.state.user = { id: 'u-mitch', email: 'mitchell@empowerbuilding.ai' }
  selectDb(db)
  globalThis.__codieMatrixSnapshots = []
  globalThis.__fix2bRealEngine = realEngineForFix2b

  const h = makeStudioSlotHarness({
    projectId,
    initialRooms: [],
    handleFetch: async (u, init) => {
      const fullUrl = u.startsWith('http') ? u : `http://test.local${u}`
      const parsed = new URL(fullUrl)
      if (parsed.pathname === '/api/canvas/state') {
        return getCanvasStateRoute(new Request(fullUrl, init))
      }
      const mBubbles = parsed.pathname.match(/^\/api\/projects\/([^/]+)\/concept-bubbles$/)
      if (mBubbles && (!init?.method || init.method === 'GET')) {
        return getConceptBubblesRoute(new Request(fullUrl, init), {
          params: Promise.resolve({ id: decodeURIComponent(mBubbles[1]) }),
        })
      }
      const mMake = parsed.pathname.match(/^\/api\/projects\/([^/]+)\/concept-bubbles\/make$/)
      if (mMake && init?.method === 'POST') {
        return postConceptBubblesMakeRoute(new Request(fullUrl, init), {
          params: Promise.resolve({ id: decodeURIComponent(mMake[1]) }),
        })
      }
      const mJob = parsed.pathname.match(/^\/api\/projects\/([^/]+)\/concept-bubbles\/job\/([^/]+)$/)
      if (mJob) {
        return getConceptBubblesJobRoute(new Request(fullUrl, init), {
          params: Promise.resolve({
            id: decodeURIComponent(mJob[1]),
            jobId: decodeURIComponent(mJob[2]),
          }),
        })
      }
      return null
    },
  })

  if (withSavedBubbles) {
    const d = seedMichaelStarter()
    await realEngineForFix2b.engineConceptBubblesSave(projectId, {
      ...d,
      roof: d.roof.map((r) => ({ ...r, pitch_in_12: 6 })),
      source: { ...d.source, seeded_from: 'bubbles', baseline_directions: { ...d.directions } },
    })
  }

  const renderAndSettle = async () => {
    h.render()
    await waitMs(35)
    h.render()
    await waitMs(45)
    h.render()
    await waitMs(45)
    return h.render()
  }

  const reloadAndSettle = async () => {
    h.reload()
    await waitMs(35)
    h.render()
    await waitMs(45)
    h.render()
    await waitMs(45)
    return h.render()
  }

  try {
    await fn({ h, projectId, renderAndSettle, reloadAndSettle })
  } finally {
    delete globalThis.__fix2bRealEngine
    setStandinMakePolicy(projectId, null)
    h.cleanupAll()
    selectDb(null)
    delete globalThis.__codieMatrixSnapshots
    restoreEnv()
    await new Promise((r) => standin.close(r))
  }
}

test('hallway1fix2b Proof 1 & Proof 2: failed run followed by reload (and Start it again + reload) shows no sheet of the failed run on new and prior-sheet projects', async () => {
  // (1a & 2a) Brand-new project: failed v1 run -> reload -> imgsAfterReload === 0; Start it again -> reload -> imgsAfterReload === 0
  await withRealConceptRoutesHarness(
    { projectId: 'p-fix2b-new', withPriorSheet: false },
    async ({ h, projectId, renderAndSettle, reloadAndSettle }) => {
      setStandinMakePolicy(projectId, { simulateRenderFail: true, autoSettleMs: 10, errorText: 'Render worker crashed' })
      let snap = await renderAndSettle()

      const inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
      ok(Boolean(inspector), 'Proof 1 new: found Make Concept & Renders handler')
      inspector.props.onMakeConceptAndRenders()
      await waitMs(60)
      snap = h.render()
      await waitMs(1580)
      snap = h.render()

      eq(
        findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-failed-line').length,
        1,
        'Proof 1 new: failure line shown before reload',
      )
      eq(globalThis.__codieMatrixSnapshots.length, 0, 'Proof 1 new: snapshotMatrix never called on failed run')
      eq((readStandinStateJson(projectId)?.rooms || []).length, 0, 'Proof 1 new: state.json holds no CONCEPT sheet')

      // Browser reload directly after failure
      snap = await reloadAndSettle()
      const imgsAfterReloadNew = findElements(
        snap.studioTree,
        (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png'),
      ).length
      eq(imgsAfterReloadNew, 0, 'Proof 1 new: imgsAfterReload === 0 after reload on new project')

      // Proof 2 on new project: fail again -> press "Start it again" -> reload -> no sheet of failed run
      const inspector2 = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
      inspector2.props.onMakeConceptAndRenders()
      await waitMs(60)
      snap = h.render()
      await waitMs(1580)
      snap = h.render()
      const retryBtn = findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-retry')[0]
      ok(Boolean(retryBtn), 'Proof 2 new: Start it again button shown')
      retryBtn.props.onClick()
      snap = h.render()

      snap = await reloadAndSettle()
      eq(
        findElements(snap.studioTree, (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_')).length,
        0,
        'Proof 2 new: no sheet of failed run after Start it again + reload',
      )
    },
  )

  // (1b & 2b) Project that already had v1 sheet before: failed v2 run -> reload -> no v2 sheet (imgsAfterReload === 0), v1 intact
  await withRealConceptRoutesHarness(
    { projectId: 'p-fix2b-prior', withPriorSheet: true },
    async ({ h, projectId, renderAndSettle, reloadAndSettle }) => {
      setStandinMakePolicy(projectId, { simulateRenderFail: true, autoSettleMs: 10, errorText: 'Render worker crashed' })
      let snap = await renderAndSettle()

      // Switch from v1 Concept Sheet to Layout Bubbles to start v2 run
      const sw = findElements(snap.studioTree, (el) => el.type === ConceptStageSwitch)[0]
      sw.props.onSelectView('bubbles')
      snap = h.render()
      await waitMs(40)
      snap = h.render()

      const inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
      inspector.props.onMakeConceptAndRenders()
      await waitMs(60)
      snap = h.render()
      await waitMs(1580)
      snap = h.render()

      eq(
        findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-failed-line').length,
        1,
        'Proof 1 prior: failure line shown for failed v2',
      )
      eq(globalThis.__codieMatrixSnapshots.length, 0, 'Proof 1 prior: snapshotMatrix never called for failed v2')

      // Browser reload after failure
      snap = await reloadAndSettle()
      const imgsAfterReloadFailedV2 = findElements(
        snap.studioTree,
        (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v2.png'),
      ).length
      const imgsPriorV1 = findElements(
        snap.studioTree,
        (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png'),
      ).length
      eq(imgsAfterReloadFailedV2, 0, 'Proof 1 prior: imgsAfterReload === 0 for failed v2 sheet')
      eq(imgsPriorV1, 1, 'Proof 1 prior: confirmed v1 sheet from before the run remains intact')
    },
  )
})

test('hallway1fix2b Proof 3 & Proof 4: reload while run is going on shows loading state and zero run sheet, then shows finished new sheet without another reload and stores it in state.json', async () => {
  // (a) Prior-sheet project running v2 + reload mid-run -> loading state, zero v2 img, then finishes without another reload
  await withRealConceptRoutesHarness(
    { projectId: 'p-fix2b-running', withPriorSheet: true },
    async ({ h, projectId, renderAndSettle, reloadAndSettle }) => {
      setStandinMakePolicy(projectId, { manualJobControl: true, initialRenders: ['render_01_front_golden.png'] })
      let snap = await renderAndSettle()

      const sw = findElements(snap.studioTree, (el) => el.type === ConceptStageSwitch)[0]
      sw.props.onSelectView('bubbles')
      snap = h.render()
      await waitMs(40)
      snap = h.render()

      const inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
      inspector.props.onMakeConceptAndRenders()
      await waitMs(60)
      snap = h.render()

      const stateWhileRunning = readStandinStateJson(projectId)
      eq(
        (stateWhileRunning?.rooms || []).find((r) => r.id === 'CONCEPT')?.roomVersion,
        'v1',
        'Proof 3: state.json still holds v1 while v2 run is going on',
      )
      eq(globalThis.__codieMatrixSnapshots.length, 0, 'Proof 3: snapshotMatrix not called while v2 run is going on')

      // Reload the page while the run is going on
      snap = await reloadAndSettle()

      const loadingAfterReload = findElements(
        snap.studioTree,
        (el) => el.props?.['data-testid'] === 'concept-making-loading',
      )
      const v2ImgsWhileRunning = findElements(
        snap.studioTree,
        (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v2.png'),
      )
      eq(loadingAfterReload.length, 1, 'Proof 3: loading state Making your concept and the renders… shows again after reload')
      eq(v2ImgsWhileRunning.length, 0, 'Proof 3: sheet of the in-progress run does not show after reload')

      // Now the run ends well on the server; result must appear WITHOUT another reload
      const stResp = await (await getCanvasStateRoute(new Request(`http://test.local/api/canvas/state?project_id=${projectId}`))).json()
      const activeJobId = stResp.activeConceptRenderJob?.jobId
      ok(Boolean(activeJobId), 'Proof 3: activeConceptRenderJob exposed by /api/canvas/state')
      finishStandinJob(projectId, activeJobId, 'done')

      await waitMs(1580)
      snap = h.render()
      await waitMs(60)
      snap = h.render()

      eq(
        findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-loading').length,
        0,
        'Proof 3 & 4: loading state clears when run finishes',
      )
      eq(
        findElements(snap.studioTree, (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v2.png')).length,
        1,
        'Proof 3 & 4: finished v2 sheet shows without another reload',
      )
      const stateAfterDone = readStandinStateJson(projectId)
      const conceptRoomDone = (stateAfterDone?.rooms || []).find((r) => r.id === 'CONCEPT')
      eq(
        [conceptRoomDone?.roomVersion, conceptRoomDone?.sheetFile, globalThis.__codieMatrixSnapshots.includes(projectId)],
        ['v2', `prelock_${projectId}_CONCEPT_sheet_v2.png`, true],
        'Proof 4: state.json and snapshotMatrix hold the new finished v2 sheet',
      )
    },
  )

  // (b) Brand-new project running v1 + reload mid-run -> loading state, zero img, then finishes without another reload
  await withRealConceptRoutesHarness(
    { projectId: 'p-fix2b-running-new', withPriorSheet: false },
    async ({ h, projectId, renderAndSettle, reloadAndSettle }) => {
      setStandinMakePolicy(projectId, { manualJobControl: true })
      let snap = await renderAndSettle()
      const inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onMakeConceptAndRenders === 'function')[0]
      inspector.props.onMakeConceptAndRenders()
      await waitMs(60)
      snap = h.render()

      snap = await reloadAndSettle()
      eq(
        findElements(snap.studioTree, (el) => el.props?.['data-testid'] === 'concept-making-loading').length,
        1,
        'Proof 3 new: loading state shows again after reload on new project',
      )
      eq(findElements(snap.studioTree, (el) => el.type === 'img').length, 0, 'Proof 3 new: no sheet img while running')

      const stResp = await (await getCanvasStateRoute(new Request(`http://test.local/api/canvas/state?project_id=${projectId}`))).json()
      finishStandinJob(projectId, stResp.activeConceptRenderJob.jobId, 'done')

      await waitMs(1580)
      snap = h.render()
      await waitMs(60)
      snap = h.render()
      eq(
        findElements(snap.studioTree, (el) => el.type === 'img' && String(el.props?.src || '').includes('CONCEPT_sheet_v1.png')).length,
        1,
        'Proof 3 & 4 new: finished v1 sheet shows without another reload on new project',
      )
    },
  )
})

test('hallway1fix2b Proof 5: Update Plan without renders writes its sheet into state.json and snapshotMatrix at once, as before', async () => {
  await withRealConceptRoutesHarness(
    { projectId: 'p-fix2b-update', withPriorSheet: false },
    async ({ h, projectId, renderAndSettle }) => {
      let snap = await renderAndSettle()

      const inspector = findElements(snap.bubblesTree, (el) => typeof el.props?.onUpdatePlan === 'function')[0]
      ok(Boolean(inspector), 'Proof 5: found Update Plan handler')
      inspector.props.onUpdatePlan()
      await waitMs(80)
      snap = h.render()

      const stateNow = readStandinStateJson(projectId)
      const conceptNow = (stateNow?.rooms || []).find((r) => r.id === 'CONCEPT')
      eq(
        [conceptNow?.roomVersion, conceptNow?.sheetFile, globalThis.__codieMatrixSnapshots.includes(projectId)],
        ['v1', `prelock_${projectId}_CONCEPT_sheet_v1.png`, true],
        'Proof 5: Update Plan writes sheet into state.json and calls snapshotMatrix at once',
      )
    },
  )
})

await run()
