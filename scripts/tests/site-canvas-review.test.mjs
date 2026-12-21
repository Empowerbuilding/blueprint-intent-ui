// Regression tests from sitecanvas1-app review + fix pass 1 (20 December 2026).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, houseRow, roomRow, cookieJar } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__revCreateEl = createElement
const moduleUrl = (src) => 'data:text/javascript,' + encodeURIComponent(src)

standInFor({
  react: moduleUrl(
    [
      "import { createRequire } from 'node:module'",
      "const real = createRequire(process.cwd() + '/package.json')('react')",
      'export default real',
      'export const { Children, Component, Fragment, Profiler, PureComponent, StrictMode, Suspense, act, cache, cloneElement, createContext, createElement, createRef, forwardRef, isValidElement, lazy, memo, startTransition, use, useActionState, useContext, useDebugValue, useDeferredValue, useId, useImperativeHandle, useInsertionEffect, useLayoutEffect, useOptimistic, useReducer, useSyncExternalStore, useTransition, version } = real',
      'export function useState(init) {',
      '  const d = globalThis.__studioHookDriver',
      '  if (!d) return real.useState(init)',
      '  const idx = d.stateIdx++',
      "  if (!(idx in d.states)) d.states[idx] = typeof init === 'function' ? init() : init",
      '  const set = (next) => {',
      "    d.states[idx] = typeof next === 'function' ? next(d.states[idx]) : next",
      '  }',
      '  return [d.states[idx], set]',
      '}',
      'export function useRef(init) {',
      '  const d = globalThis.__studioHookDriver',
      '  if (!d) return real.useRef(init)',
      '  const idx = d.refIdx++',
      '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
      '  return d.refs[idx]',
      '}',
      'export function useMemo(fn, deps) {',
      '  const d = globalThis.__studioHookDriver',
      '  return d ? fn() : real.useMemo(fn, deps)',
      '}',
      'export function useCallback(fn, deps) {',
      '  const d = globalThis.__studioHookDriver',
      '  return d ? fn : real.useCallback(fn, deps)',
      '}',
      'export function useEffect(fn, deps) {',
      '  const d = globalThis.__studioHookDriver',
      '  if (!d) return real.useEffect(fn, deps)',
      '  const idx = d.effectIdx++',
      '  const prev = d.effectDeps[idx]',
      '  const changed = !prev || !deps || deps.length !== prev.length || deps.some((v, i) => !Object.is(v, prev[i]))',
      '  if (changed) {',
      '    d.effectDeps[idx] = deps ? [...deps] : null',
      '    d.pendingEffects.push({ idx, fn })',
      '  }',
      '}',
    ].join('\n'),
  ),
  '@/components/action-notice': moduleUrl('export function ActionNotice() { return null }'),
  'next/link': moduleUrl(
    'export default function Link({ href, children, ...rest }) { return globalThis.__revCreateEl("a", { href, ...rest }, children) }',
  ),
  'next/navigation': moduleUrl(
    [
      'const thrown = (kind, url) => { const e = new Error("NEXT_" + kind); e.redirect = url || null; e.kind = kind; return e }',
      'export function redirect(url) { throw thrown("REDIRECT", url) }',
      'export function permanentRedirect(url) { throw thrown("REDIRECT", url) }',
      'export function notFound() { throw thrown("NOT_FOUND", null) }',
      'export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} } }',
      'export function usePathname() { return "/projects/p1/canvas" }',
    ].join('; '),
  ),
})

const { default: ProjectCanvasPage } = await import('@/app/(app)/projects/[id]/canvas/page')
const { default: ProjectPage } = await import('@/app/(app)/projects/[id]/page')
const { default: RoomPage } = await import('@/app/(app)/projects/[id]/rooms/[roomId]/page')
const { setReviewState, reopenRoom } = await import('@/app/actions')
const { buildContractV2 } = await import('@/lib/emit-v2')
const { approvalAsked, approvalCheck, approvalReasons, canvasLook } = await import('@/lib/emit-approval-check')
const { packForRole, domainPackForRole } = await import('@/lib/context-pack')
const { projectProgress } = await import('@/lib/progress')
const { ContractPackage } = await import('@/components/contract-package')
const { canvasHasSiteRoom, ensureSiteRoomIfPresent, resetSiteEngineReachability } = await import('@/lib/site-room')
const { deriveCardImpact } = await import('@/lib/change-orders')
const { suggestSheetGroup } = await import('@/lib/vocab')
const { CanvasStudio } = await import('@/components/canvas/live/CanvasStudio')
const { DrawingContractView, RoomContractBar } = await import('@/components/canvas/live/DrawingContract')
const { writeCanvasPlace } = await import('@/lib/canvas/slim')

function patchNotFilter(db) {
  const origFrom = db.client.from
  db.client.from = (table) => {
    const q = origFrom(table)
    q.not = (col, op, val) => (op === 'is' ? q.neq(col, val) : q)
    return q
  }
}

async function withReviewDb(seed, fn) {
  const db = createFakeDb(seed)
  patchNotFilter(db)
  selectDb(db)
  cookieJar()
  delete globalThis.__codieMatrix
  delete globalThis.__codieMatrixFn
  delete globalThis.__codieMatrixReads
  delete globalThis.__codieEngineState
  delete globalThis.__codieEngineStateCalls
  delete globalThis.__revEngineState
  resetSiteEngineReachability()
  try {
    await fn(db)
  } finally {
    selectDb(null)
    delete globalThis.__codieMatrix
    delete globalThis.__codieMatrixFn
    delete globalThis.__codieMatrixReads
    delete globalThis.__codieEngineState
    delete globalThis.__codieEngineStateCalls
    delete globalThis.__revEngineState
  }
}

// ---- Review's 7 checks (with corrected behaviour as normal assertions) ----

test('review Q1: non-SITE room with role site (e.g. B18 Site / Exterior) suppresses interior noLevel/noGroup/scanned_at warnings', () => {
  const res = buildContractV2({
    project: { name: 'LegacyBrief', client: 'Test', doc_title: 'Legacy.rvt' },
    version: 1,
    emittedAt: '2026-12-20T22:00:00Z',
    rooms: [
      { id: 'rh', section_code: 'HOUSE', name: 'House-Level (global)', role: null, needs_2d: null, shell_changed: false, level: null, sheet_group: null, model_state: null },
      { id: 'rb18', section_code: 'B18', name: 'Site / Exterior', role: 'site', needs_2d: false, shell_changed: false, level: null, sheet_group: null, model_state: null },
    ],
    decisions: [],
    opens: [],
    redlines: [],
    images: [],
    kinds: [{ kind: 'site.modify', active: true, executable: true, status: 'locked' }],
    modelRules: [],
    defaultTopics: [],
  })
  eq([res.ok, res.warnings], [true, []])
})

test('review Q2a: when saved matrix cannot be read (null), ProjectCanvasPage opens and writes nothing', () =>
  withReviewDb(
    emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }),
    async (db) => {
      globalThis.__codieMatrix = null
      const el = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      ok(Boolean(el), 'ProjectCanvasPage renders element')
      const writes = db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select')
      eq(writes.length, 0)
    },
  ))

test('review Q2b: failed initial intent_rooms read on ProjectCanvasPage never writes or overwrites an existing 2d_approved SITE row', () =>
  withReviewDb(
    emitSeed({
      rooms: [
        houseRow(),
        {
          id: 'site-existing',
          project_id: 'p1',
          section_code: 'SITE',
          name: 'Custom Ranch Site Plan',
          role: 'site',
          needs_2d: false,
          review_state: '2d_approved',
          sort_order: -5,
        },
      ],
    }),
    async (db) => {
      globalThis.__codieMatrix = {
        p1: { project_id: 'p1', rooms: [{ id: 'SITE', code: 'A100.2', status: 'approved' }] },
      }
      db.state.fail['intent_rooms:select'] = 'transient read timeout'
      await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      const writes = db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select')
      eq(writes.length, 0)
      const site = db.rows('intent_rooms').find((r) => r.section_code === 'SITE')
      eq(
        [site?.name, site?.needs_2d, site?.review_state, site?.sort_order],
        ['Custom Ranch Site Plan', false, '2d_approved', -5],
      )
    },
  ))

test('review Q2c: seeds SITE when SITE exists on live canvas engine but not yet in intent_project_matrices', () =>
  withReviewDb(
    emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }),
    async (db) => {
      globalThis.__codieMatrix = null
      globalThis.__revEngineState = async () => ({
        ok: true,
        status: 200,
        data: {
          project_id: 'p1',
          rooms: [{ id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'draft' }],
        },
      })
      const el = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      const seededInDb = Boolean(db.rows('intent_rooms').find((r) => r.section_code === 'SITE'))
      eq([seededInDb, Boolean(el.props.roomIdByCode.SITE)], [true, true])
    },
  ))

test('review Q3: ContractPackage blocks naming SITE when SITE is ticked and unapproved, and allows lock when SITE is unticked', () => {
  const asked = approvalAsked({ key: 'd1_to_d2', title: 'Draft 1 to Draft 2' })
  const look = canvasLook({
    project_id: 'p1',
    rooms: [
      { id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'draft' },
      { id: '114', code: 'RM 114', name: 'Master Bath', status: 'approved' },
    ],
  }, 'p1')
  const checkTicked = approvalCheck([
    { section_code: 'SITE', name: 'Site Plan (A100.2)', needs_2d: true, review_state: '2d_approved', in_package: true },
    { section_code: '114', name: 'Master Bath', needs_2d: true, review_state: '2d_approved', in_package: true },
  ], asked, look)
  const reasonsTicked = approvalReasons(checkTicked, { pressed: false, canvasPath: '/projects/p1/canvas' })
  ok(reasonsTicked.length === 1 && reasonsTicked[0].includes('SITE Site Plan (A100.2)'), 'names SITE when ticked')

  const makePkg = (selectedRooms) =>
    renderToStaticMarkup(
      createElement(ContractPackage, {
        projectId: 'p1',
        processKey: 'd1_to_d2',
        processTitle: 'Draft 1 to Draft 2',
        emit: async () => {},
        switchProcess: async () => {},
        cards: [],
        builders: [],
        defaults: { selected_sheet_cards: [], selected_builders: [], selected_rooms: selectedRooms },
        rooms: [
          { section_code: 'HOUSE', name: 'House-Level', review_state: 'confirmed', blocking: 0, needs_2d: null },
          { section_code: 'SITE', name: 'Site Plan (A100.2)', review_state: '2d_approved', blocking: 0, needs_2d: true, canvasApproved: false, waiting: checkTicked.waiting[0] },
          { section_code: '114', name: 'Master Bath', review_state: '2d_approved', blocking: 0, needs_2d: true, canvasApproved: true },
        ],
        gatesPass: true,
        gateCounts: { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
        current: null,
        nextVersion: 1,
        gates: null,
        quickApprove: null,
        warnings: null,
        footer: null,
        roomMenu: true,
        board: 'rooms',
        canvasApproval: { asked: true, why: asked.why, problem: null, canvasPath: '/projects/p1/canvas' },
      }),
    )

  const htmlTicked = makePkg(['SITE', '114'])
  const htmlUnticked = makePkg(['114'])
  eq(
    [htmlTicked.includes('not approved on the Designer Canvas: SITE Site Plan (A100.2)'), htmlUnticked.includes('not approved on the Designer Canvas')],
    [true, false],
  )
})

test('review Q5 & Q6: SITE room card protects 2d_approved from silent drop, allows explicit reopen, attaches global packForRole, and finds SITE sheet by id', () =>
  withReviewDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk', client: 'Synatschk', status: 'intake' }],
      intent_rooms: [
        houseRow(),
        {
          id: 'room-site',
          project_id: 'p1',
          section_code: 'SITE',
          name: 'Site Plan (A100.2)',
          role: 'site',
          needs_2d: true,
          shell_changed: false,
          review_state: '2d_approved',
          sort_order: -1,
          level: null,
          sheet_group: null,
          model_state: null,
        },
      ],
      intent_standards: [
        { slug: 'design-build-standard', title: 'Design Build Standard', category: 'core', version: 1, active: true },
        { slug: 'd2-graphic-standard', title: 'D2 Graphic Standard', category: 'core', version: 1, active: true },
        { slug: 'detailed-2d-drawings', title: 'Detailed 2D Drawings', category: 'core', version: 1, active: true },
      ],
    },
    async (db) => {
      eq(packForRole('site').map((p) => p.slug), ['design-build-standard', 'd2-graphic-standard', 'detailed-2d-drawings'])
      eq(domainPackForRole('site'), { refs: [], optional: [] })

      globalThis.__revEngineState = async () => ({
        ok: true,
        status: 200,
        data: {
          project_id: 'p1',
          rooms: [
            { id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'approved', roomVersion: 'v1', sheetFile: 'site_a100_2_v1.png' },
          ],
        },
      })
      const pageEl = await RoomPage({
        params: Promise.resolve({ id: 'p1', roomId: 'room-site' }),
        searchParams: Promise.resolve({}),
      })
      const html = renderToStaticMarkup(pageEl)
      ok(html.includes('✓ 2D approved'), 'renders 2D approved pill')

      let redir = null; try { await setReviewState('room-site', 'p1', 'confirmed') } catch (e) { redir = e && e.redirect }
      ok(String(redir).includes('err2d='), 'setReviewState refuses downgrade with err2d redirect')
      eq(db.rows('intent_rooms').find((r) => r.id === 'room-site')?.review_state, '2d_approved')

      await reopenRoom('room-site', 'p1')
      eq(db.rows('intent_rooms').find((r) => r.id === 'room-site')?.review_state, 'confirmed')

      eq(
        [html.includes('site_a100_2_v1.png'), html.includes('No canvas sheet for this room yet')],
        [true, false],
      )
    },
  ))

test('review Q7: projectProgress counts SITE in N/M rooms reviewed and designedRooms', () => {
  const prog = projectProgress({
    flow: 'rooms',
    project: { id: 'p1', status: 'intake', emitted_version: null },
    rooms: [
      { id: 'rsite', section_code: 'SITE', name: 'Site Plan (A100.2)', review_state: 'confirmed', needs_2d: true },
      { id: 'rh', section_code: 'HOUSE', name: 'House-Level', review_state: 'confirmed', needs_2d: null },
      { id: 'r114', section_code: '114', name: 'Master Bath', review_state: 'unreviewed', needs_2d: true },
    ],
    openQuestions: [],
    unassignedImages: 0,
    outlines: [],
    changesSinceLock: 0,
  })
  const reviewStep = prog.steps.find((s) => s.key === 'review')
  eq([reviewStep?.detail, prog.counts.rooms, prog.counts.designedRooms], ['2/3 rooms reviewed', 3, 2])
})

// ---- Fix pass 1 regression tests ----

test('fix1: ensureSiteRoomIfPresent is insert-only when a SITE row already exists and returns that existing row', () =>
  withReviewDb(
    emitSeed({
      rooms: [
        houseRow(),
        {
          id: 'site-race',
          project_id: 'p1',
          section_code: 'SITE',
          name: 'Concurrent Locked Site',
          role: 'site',
          needs_2d: false,
          shell_changed: false,
          review_state: '2d_approved',
          sort_order: -9,
        },
      ],
    }),
    async (db) => {
      const initialWithoutSite = [
        { id: 'rh', section_code: 'HOUSE', name: 'House-Level', review_state: 'confirmed', needs_2d: null, shell_changed: false, role: null },
      ]
      const rows = await ensureSiteRoomIfPresent(
        db.client,
        'p1',
        initialWithoutSite,
        { project_id: 'p1', rooms: [{ id: 'SITE', code: 'A100.2', status: 'approved' }] },
      )
      const siteRows = db.rows('intent_rooms').filter((r) => r.project_id === 'p1' && r.section_code === 'SITE')
      eq(siteRows.length, 1)
      eq(
        [siteRows[0].id, siteRows[0].name, siteRows[0].role, siteRows[0].needs_2d, siteRows[0].review_state, siteRows[0].sort_order],
        ['site-race', 'Concurrent Locked Site', 'site', false, '2d_approved', -9],
      )
      const returnedSite = rows.find((r) => r.section_code === 'SITE')
      eq([returnedSite?.id, returnedSite?.name, returnedSite?.review_state, returnedSite?.needs_2d], ['site-race', 'Concurrent Locked Site', '2d_approved', false])
    },
  ))

test('fix1: no write when the engine is offline or throws, or when saved matrix read fails', () =>
  withReviewDb(
    emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }),
    async (db) => {
      globalThis.__codieMatrixFn = async () => {
        throw new Error('matrix read failed')
      }
      globalThis.__codieEngineState = async () => ({
        ok: false,
        status: 504,
        error: 'engine unreachable',
      })
      const elOffline = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      ok(Boolean(elOffline), 'ProjectCanvasPage still opens when matrix fails and engine is offline')

      resetSiteEngineReachability()
      globalThis.__codieMatrixFn = undefined
      globalThis.__codieMatrix = null
      globalThis.__codieEngineState = async () => {
        throw new Error('ECONNREFUSED')
      }
      const elThrown = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      ok(Boolean(elThrown), 'ProjectCanvasPage still opens when engine throws')

      const writes = db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select')
      eq(writes.length, 0)
    },
  ))

test('fix1: no write when the live engine state names another project or names no project', () =>
  withReviewDb(
    emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }),
    async (db) => {
      globalThis.__codieMatrix = null

      globalThis.__codieEngineState = async () => ({
        ok: true,
        status: 200,
        data: {
          project_id: 'other-project',
          rooms: [{ id: 'SITE', code: 'A100.2', status: 'draft' }],
        },
      })
      await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })

      globalThis.__codieEngineState = async () => ({
        ok: true,
        status: 200,
        data: {
          rooms: [{ id: 'SITE', code: 'A100.2', status: 'draft' }],
        },
      })
      await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })

      globalThis.__codieEngineState = async () => ({
        ok: true,
        status: 200,
        data: {
          project_id: '   ',
          rooms: [{ id: 'SITE', code: 'A100.2', status: 'draft' }],
        },
      })
      await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })

      const writes = db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select')
      eq(writes.length, 0)
      eq(Boolean(db.rows('intent_rooms').find((r) => r.section_code === 'SITE')), false)
    },
  ))

test('fix1: seeds SITE from the engine when the saved copy has rooms without SITE (and requires exact id SITE)', () =>
  withReviewDb(
    emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }),
    async (db) => {
      globalThis.__codieMatrix = {
        p1: {
          project_id: 'p1',
          rooms: [{ id: '114', code: 'RM 114', status: 'approved' }],
        },
      }
      // non-exact id ('site' lowercase or code 'A100.2' on another id) must NOT seed
      globalThis.__codieEngineState = async () => ({
        ok: true,
        status: 200,
        data: {
          project_id: 'p1',
          rooms: [
            { id: 'site', code: 'A100.2', status: 'draft' },
            { id: 'A100.2', code: 'A100.2', status: 'draft' },
          ],
        },
      })
      await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      eq(Boolean(db.rows('intent_rooms').find((r) => r.section_code === 'SITE')), false)

      // exact id 'SITE' with matching project_id seeds
      globalThis.__codieEngineState = async () => ({
        ok: true,
        status: 200,
        data: {
          project_id: 'p1',
          rooms: [
            { id: '114', code: 'RM 114', status: 'approved' },
            { id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'draft' },
          ],
        },
      })
      const el = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      const site = db.rows('intent_rooms').find((r) => r.section_code === 'SITE')
      eq([site?.section_code, site?.role, site?.needs_2d, site?.review_state], ['SITE', 'site', true, 'confirmed'])
      ok(el.props.knownRoomIds.includes('SITE'), 'knownRoomIds includes seeded SITE')
    },
  ))

test('fix1: project overview interiors card count excludes SITE', () =>
  withReviewDb(
    {
      ...emitSeed({
        project: { id: 'p1', name: 'Synatschk', client: 'Synatschk', status: 'emitted', emitted_version: 1 },
        rooms: [
          houseRow(),
          {
            id: 'room-site',
            project_id: 'p1',
            section_code: 'SITE',
            name: 'Site Plan (A100.2)',
            role: 'site',
            needs_2d: true,
            review_state: '2d_approved',
            sort_order: -1,
            shell_changed: false,
            level: null,
            sheet_group: null,
          },
          roomRow(114, { name: 'Master Bath', role: 'primary-bath', needs_2d: true, review_state: '2d_approved' }),
        ],
      }),
      intent_projects: [{ id: 'p1', name: 'Synatschk', client: 'Synatschk', status: 'emitted', emitted_version: 1, process: 'd1_to_d2', created_by: null }],
      intent_emissions: [
        {
          id: 'em-1',
          project_id: 'p1',
          version: 1,
          emitted_at: '2026-12-20T22:00:00Z',
          intent_json: {},
          intent_v2_json: {
            rooms: [
              { section_code: 'HOUSE', in_emission: true, work_items: [], context: [] },
              { section_code: 'SITE', role: 'site', needs_2d: true, in_emission: true, work_items: [], context: [] },
              { section_code: '114', role: 'primary-bath', needs_2d: true, in_emission: true, level: 'Level 1', sheet_group: 'A107', work_items: [], context: [] },
            ],
          },
        },
      ],
      intent_run_phases: [
        {
          project_id: 'p1',
          phase_key: 'A107.1@v1',
          label: 'Master Bath A107.1',
          state: 'done',
          note: 'pass',
          sort: 1,
          updated_at: new Date().toISOString(),
        },
      ],
    },
    async () => {
      const pageEl = await ProjectPage({
        params: Promise.resolve({ id: 'p1' }),
        searchParams: Promise.resolve({}),
      })
      const html = renderToStaticMarkup(pageEl)
      const interiorsMatch = html.match(/href="\/projects\/p1\/sheetcard\/interiors"[^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span>/)
      eq(interiorsMatch?.[1], 'pass')
    },
  ))

test('fix1: drift on SITE after lock is filed under the site card rather than interiors', () => {
  const impact = deriveCardImpact({
    last: {
      rooms: [
        {
          section_code: 'SITE',
          name: 'Site Plan (A100.2)',
          role: 'site',
          needs_2d: true,
          in_emission: true,
          level: null,
          sheet_group: null,
          shell_changed: false,
          work_items: [{ kind: 'site.modify', summary: 'driveway: gravel' }],
          context: [],
        },
      ],
    },
    rooms: [
      {
        section_code: 'SITE',
        name: 'Site Plan (A100.2)',
        role: 'site',
        needs_2d: true,
        level: null,
        sheet_group: null,
        shell_changed: false,
        lines: [{ text: 'driveway: concrete', kind: 'site.modify' }],
      },
    ],
    houseLines: [],
    specs: { fields: {}, confirmed: false },
  })
  eq(impact.has('interiors'), false)
  eq(impact.has('site'), true)
  eq(impact.get('site')?.[0]?.entity, 'Room SITE Site Plan (A100.2)')
})

test('fix1: suggestSheetGroup returns null for role site', () => {
  eq(suggestSheetGroup('site'), null)
  eq(suggestSheetGroup(' SITE '), null)
  eq(suggestSheetGroup('primary-bath'), 'primary bath')
  eq(suggestSheetGroup('kitchen'), 'kitchen')
})

test('fix1: project id is compared without case in canvasHasSiteRoom and ensureSiteRoomIfPresent', () =>
  withReviewDb(
    emitSeed({
      project: { id: 'a1b2c3d4-e5f6', name: 'CaseTest', client: 'Test', status: 'intake' },
      rooms: [{ ...houseRow(), project_id: 'a1b2c3d4-e5f6' }],
    }),
    async (db) => {
      eq(
        canvasHasSiteRoom(
          { project_id: 'A1B2C3D4-E5F6', rooms: [{ id: 'SITE', code: 'A100.2' }] },
          'a1b2c3d4-e5f6',
        ),
        true,
      )
      eq(
        canvasHasSiteRoom(
          { project_id: 'A1B2C3D4-E5F6', rooms: [{ id: 'SITE', code: 'A100.2' }] },
          'a1b2c3d4-e5f6',
          { requireProjectMatch: true },
        ),
        true,
      )

      globalThis.__codieMatrix = null
      globalThis.__codieEngineState = async () => ({
        ok: true,
        status: 200,
        data: {
          project_id: 'A1B2C3D4-E5F6',
          rooms: [{ id: 'SITE', code: 'A100.2', status: 'draft' }],
        },
      })
      const rows = await ensureSiteRoomIfPresent(db.client, 'a1b2c3d4-e5f6', [
        { id: 'rh', section_code: 'HOUSE', name: 'House-Level', review_state: 'confirmed', needs_2d: null, shell_changed: false, role: null },
      ])
      eq(Boolean(rows.find((r) => r.section_code === 'SITE')), true)
    },
  ))

function findElements(node, predicate, acc = []) {
  if (!node || typeof node !== 'object') return acc
  if (Array.isArray(node)) {
    for (const item of node) findElements(item, predicate, acc)
    return acc
  }
  if (predicate(node)) acc.push(node)
  const children = node.props && node.props.children
  if (children !== undefined) findElements(children, predicate, acc)
  return acc
}

test('fix1: CanvasStudio and RoomPage find the site page by its id SITE (onOpenRoom, RoomContractBar, and room card)', async () => {
  const memStore = new Map()
  const fakeSessionStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)) },
    removeItem: (k) => { memStore.delete(k) },
  }
  writeCanvasPlace(fakeSessionStorage, 'p1', { mode: 'contract', room: '114' })

  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const origFetch = globalThis.fetch

  const cleanups = []
  const driver = {
    states: [],
    refs: [],
    effectDeps: [],
    pendingEffects: [],
    stateIdx: 0,
    refIdx: 0,
    effectIdx: 0,
  }
  const renderStudio = (props) => {
    driver.stateIdx = 0
    driver.refIdx = 0
    driver.effectIdx = 0
    driver.pendingEffects = []
    return CanvasStudio(props)
  }
  const flushEffects = () => {
    const batch = driver.pendingEffects.splice(0)
    for (const eff of batch) {
      const cleanup = eff.fn()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    }
  }

  globalThis.window = {
    location: { search: '', protocol: 'https:' },
    addEventListener() {},
    removeEventListener() {},
  }
  globalThis.document = {
    cookie: '',
    addEventListener() {},
    removeEventListener() {},
    getElementById() { return null },
  }
  globalThis.sessionStorage = fakeSessionStorage
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.startsWith('/api/canvas/state')) {
      return new Response(
        JSON.stringify({
          project_id: 'p1',
          defaultRoomId: '114',
          rooms: [
            { id: '114', code: 'RM 114', name: 'RM 114 — Master Bath', category: 'Bath', status: 'approved', sheetFile: 'rm114_v1.png', sheetImage: 'rm114_v1.png', editableSpec: {} },
            { id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', category: 'Site', status: 'draft', sheetFile: 'site_a100_2_v1.png', sheetImage: 'site_a100_2_v1.png', editableSpec: {} },
            { id: 'r-wb3', code: 'B3', name: 'B3 — Guest Bath', category: 'Bath', status: 'draft', sheetFile: 'b3_v1.png', sheetImage: 'b3_v1.png', editableSpec: {} },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    if (u.startsWith('/api/canvas/drawing-contract')) {
      return new Response(
        JSON.stringify({ ok: true, source: 'engine', contract: { stages: [], engines: [], rooms: {} } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  }

  const studioProps = {
    projectId: 'p1',
    projectLabel: 'Synatschk',
    knownRoomIds: ['HOUSE', '114'],
    roomIdByCode: { SITE: 'room-site', '114': 'room-114', B3: 'room-b3' },
    drawRooms: [
      { code: 'SITE', name: 'Site Plan (A100.2)', role: 'site', needs_2d: true },
      { code: '114', name: 'Master Bath', role: 'primary-bath', needs_2d: true },
      { code: 'B3', name: 'Guest Bath', role: 'bath', needs_2d: true },
    ],
  }

  globalThis.__studioHookDriver = driver
  try {
    renderStudio(studioProps)
    flushEffects()
    await new Promise((r) => setTimeout(r, 20))
    let tree = renderStudio(studioProps)
    flushEffects()

    // In Drawing Contract mode, find DrawingContractView and trigger onOpenRoom('SITE')
    const contractViews = findElements(tree, (el) => el.type === DrawingContractView)
    eq(contractViews.length, 1)
    contractViews[0].props.onOpenRoom('SITE')

    tree = renderStudio(studioProps)
    flushEffects()

    // Active room must now be SITE (RoomContractBar receives drawRooms entry { code: 'SITE' })
    const barsForSite = findElements(tree, (el) => el.type === RoomContractBar)
    eq(barsForSite.length, 1)
    eq(barsForSite[0].props.room?.code, 'SITE')

    // SITE nav button is never flagged unmapped (⚠) even when knownRoomIds omits 'SITE'
    const navWarnings = findElements(
      tree,
      (el) => el.type === 'span' && typeof el.props?.title === 'string' && el.props.title.includes('No intent room with this code'),
    )
    // r-wb3 is not in knownRoomIds ['HOUSE', '114'] so it gets 1 warning; SITE gets none
    eq(navWarnings.length, 1)

    // Fallback code lookup still works for rooms whose engine id differs from code (e.g. r-wb3 -> B3)
    contractViews[0].props.onOpenRoom('B3')
    tree = renderStudio(studioProps)
    const barsForB3 = findElements(tree, (el) => el.type === RoomContractBar)
    eq(barsForB3.length, 1)
    eq(barsForB3[0].props.room?.code, 'B3')
  } finally {
    for (const fn of cleanups) {
      try { fn() } catch {}
    }
    delete globalThis.__studioHookDriver
    globalThis.window = origWindow
    globalThis.document = origDocument
    globalThis.sessionStorage = origSessionStorage
    globalThis.fetch = origFetch
  }

  // Room card lookup by id for SITE ({ id: 'SITE', code: 'A100.2' })
  await withReviewDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk', client: 'Synatschk', status: 'intake' }],
      intent_rooms: [
        houseRow(),
        {
          id: 'room-site',
          project_id: 'p1',
          section_code: 'SITE',
          name: 'Site Plan (A100.2)',
          role: 'site',
          needs_2d: true,
          shell_changed: false,
          review_state: 'confirmed',
          sort_order: -1,
          level: null,
          sheet_group: null,
          model_state: null,
        },
      ],
      intent_standards: [],
    },
    async () => {
      globalThis.__codieEngineState = async () => ({
        ok: true,
        status: 200,
        data: {
          project_id: 'p1',
          rooms: [{ id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'draft', roomVersion: 'v2', sheetFile: 'site_a100_2_v2.png' }],
        },
      })
      const el = await RoomPage({
        params: Promise.resolve({ id: 'p1', roomId: 'room-site' }),
        searchParams: Promise.resolve({}),
      })
      const html = renderToStaticMarkup(el)
      eq([html.includes('site_a100_2_v2.png'), html.includes('not drawn yet')], [true, false])
    },
  )
})

await run()
