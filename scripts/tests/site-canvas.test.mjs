// sitecanvas1-app (20 December 2026): SITE (A100.2 Site Plan) lock route auto-upsert,
// ProjectCanvasPage auto-seeding + unmapped handling, and full Lock & Emit integration.
import { createElement } from 'react'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, houseRow, roomRow, ticked, setEnv, captureFetch } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__siteCreateEl = createElement
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

standInFor({
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__siteCreateEl('a', { href, ...rest }, children) }",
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
})

const { POST: lockRoom } = await import('@/app/api/canvas/rooms/[id]/lock/route')
const { default: ProjectCanvasPage } = await import('@/app/(app)/projects/[id]/canvas/page')
const { canvasHasSiteRoom, ensureSiteRoomIfPresent } = await import('@/lib/site-room')
const { buildAndEmit } = await import('@/lib/emit-core')
const { validateContractV2 } = await import('@/lib/emit-v2')

const postLock = (roomId, body) =>
  lockRoom(
    new Request('http://test.local/api/canvas/rooms/' + roomId + '/lock', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: roomId }) },
  )

async function withDb(seed, fn) {
  const db = createFakeDb(seed)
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

// ---- 1. Lock route auto-upsert & non-clobbering update for SITE ----

test('site lock route: approving SITE on a project with no SITE row creates SITE with role site, needs_2d true, 2d_approved, sort_order -1', () =>
  withDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk' }, { id: 'p2', name: 'Other' }],
      intent_rooms: [
        houseRow(),
        roomRow(114, { name: 'Master Bath' }),
        { id: 'p2-house', project_id: 'p2', section_code: 'HOUSE', name: 'House-Level (global)', review_state: 'confirmed', sort_order: 0 },
      ],
    },
    async (db) => {
      const res = await postLock('SITE', { status: 'approved', by: 'mitch@barnhaus', projectId: 'p1' })
      eq(res.status, 200)
      const p1Site = db.rows('intent_rooms').find((r) => r.project_id === 'p1' && r.section_code === 'SITE')
      const p2Site = db.rows('intent_rooms').find((r) => r.project_id === 'p2' && r.section_code === 'SITE')
      eq(
        [p1Site?.section_code, p1Site?.name, p1Site?.role, p1Site?.needs_2d, p1Site?.review_state, p1Site?.sort_order, p2Site],
        ['SITE', 'Site Plan (A100.2)', 'site', true, '2d_approved', -1, undefined],
      )
      eq(globalThis.__codieMatrixSnapshots, ['p1'])
    },
  ))

test('site lock route: unlocking or freezing SITE when missing creates SITE with review_state confirmed (case-insensitive id)', () =>
  withDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk' }],
      intent_rooms: [houseRow()],
    },
    async (db) => {
      const res = await postLock('site', { status: 'draft', by: 'michael@barnhaus', projectId: 'p1' })
      eq(res.status, 200)
      const site = db.rows('intent_rooms').find((r) => r.project_id === 'p1' && r.section_code === 'SITE')
      eq(
        [site?.section_code, site?.name, site?.role, site?.needs_2d, site?.review_state, site?.sort_order],
        ['SITE', 'Site Plan (A100.2)', 'site', true, 'confirmed', -1],
      )
    },
  ))

test('site lock route: locking/unlocking an existing SITE row updates review_state without clobbering custom name or needs_2d', () =>
  withDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk' }],
      intent_rooms: [
        houseRow(),
        {
          id: 'existing-site',
          project_id: 'p1',
          section_code: 'SITE',
          name: 'Custom Ranch Site Plan',
          role: 'site',
          needs_2d: false,
          review_state: 'confirmed',
          sort_order: -5,
        },
      ],
    },
    async (db) => {
      const resApprove = await postLock('SITE', { status: 'approved', by: 'mitch@barnhaus', projectId: 'p1' })
      eq(resApprove.status, 200)
      let siteRows = db.rows('intent_rooms').filter((r) => r.section_code === 'SITE')
      eq(siteRows.length, 1)
      eq(
        [siteRows[0].id, siteRows[0].name, siteRows[0].needs_2d, siteRows[0].review_state, siteRows[0].sort_order],
        ['existing-site', 'Custom Ranch Site Plan', false, '2d_approved', -5],
      )

      const resDraft = await postLock('SITE', { status: 'draft', by: 'mitch@barnhaus', projectId: 'p1' })
      eq(resDraft.status, 200)
      siteRows = db.rows('intent_rooms').filter((r) => r.section_code === 'SITE')
      eq(
        [siteRows[0].id, siteRows[0].name, siteRows[0].needs_2d, siteRows[0].review_state, siteRows[0].sort_order],
        ['existing-site', 'Custom Ranch Site Plan', false, 'confirmed', -5],
      )
    },
  ))

test('site lock route: reports 500 board_not_updated when upsert fails on missing SITE row', () =>
  withDb(
    {
      intent_projects: [{ id: 'p1', name: 'Synatschk' }],
      intent_rooms: [houseRow()],
    },
    async (db) => {
      db.state.fail['intent_rooms:upsert'] = 'write failed'
      const res = await postLock('SITE', { status: 'approved', by: 'mitch@barnhaus', projectId: 'p1' })
      const body = await res.json()
      eq([res.status, body.ok, body.code, /write failed/.test(body.error)], [500, false, 'board_not_updated', true])
    },
  ))

// ---- 2. Canvas page & SITE helper: auto-seed SITE when matrix holds SITE, ignore foreign matrix ----

test('site canvas helper: canvasHasSiteRoom detects SITE entry and rejects foreign project_id', () => {
  const stateWithSite = {
    project_id: 'p1',
    rooms: [{ id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'updated' }],
  }
  eq(canvasHasSiteRoom(stateWithSite, 'p1'), true)
  eq(canvasHasSiteRoom(stateWithSite, 'p2'), false)
  eq(canvasHasSiteRoom({ rooms: [{ id: 'SITE', code: 'A100.2' }] }, 'p1'), true)
  eq(canvasHasSiteRoom({ rooms: [{ id: ' site ', code: 'A100.2' }] }, 'p1'), false)
  eq(canvasHasSiteRoom({ project_id: 'p1', rooms: [{ id: '114', code: 'RM 114' }] }, 'p1'), false)
  eq(canvasHasSiteRoom(null, 'p1'), false)
})

test('site canvas page: auto-seeds SITE row into intent_rooms and knownRoomIds when project matrix holds SITE', () =>
  withDb(
    (() => {
      const s = emitSeed({
        rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })],
      })
      s.intent_projects[0].house_shell = { walls: [{ x1: 0, y1: 0, x2: 10, y2: 0 }], rooms: [] }
      return s
    })(),
    async (db) => {
      globalThis.__codieMatrix = {
        p1: {
          project_id: 'p1',
          version: 'v16',
          rooms: [
            { id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'updated' },
            { id: '114', code: 'RM 114', name: 'Master Bath', status: 'approved' },
          ],
        },
      }
      const element = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      ok(element.props.knownRoomIds.includes('SITE'), 'knownRoomIds includes SITE')
      ok(Boolean(element.props.roomIdByCode.SITE), 'roomIdByCode maps SITE to seeded room id')
      const drawSite = element.props.drawRooms.find((r) => r.code === 'SITE')
      eq([drawSite?.name, drawSite?.role, drawSite?.needs_2d], ['Site Plan (A100.2)', 'site', true])

      const dbSite = db.rows('intent_rooms').find((r) => r.project_id === 'p1' && r.section_code === 'SITE')
      eq(
        [dbSite?.name, dbSite?.role, dbSite?.needs_2d, dbSite?.review_state, dbSite?.sort_order],
        ['Site Plan (A100.2)', 'site', true, 'confirmed', -1],
      )
    },
  ))

test('site canvas page: does not overwrite an existing 2d_approved SITE row or seed from a foreign project matrix', () =>
  withDb(
    emitSeed({
      rooms: [
        houseRow(),
        {
          id: 'site-1',
          project_id: 'p1',
          section_code: 'SITE',
          name: 'Approved Site Plan',
          role: 'site',
          needs_2d: true,
          review_state: '2d_approved',
          sort_order: -1,
        },
      ],
    }),
    async (db) => {
      globalThis.__codieMatrix = {
        p1: { project_id: 'p1', rooms: [{ id: 'SITE', code: 'A100.2', status: 'approved' }] },
      }
      const element = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
      eq(element.props.roomIdByCode.SITE, 'site-1')
      eq(globalThis.__codieMatrixReads || [], ['p1'])
      const dbSite = db.rows('intent_rooms').find((r) => r.id === 'site-1')
      eq([dbSite?.name, dbSite?.review_state], ['Approved Site Plan', '2d_approved'])

      const p2Rows = await ensureSiteRoomIfPresent(
        db.client,
        'p2',
        [],
        { project_id: 'p1', rooms: [{ id: 'SITE', code: 'A100.2' }] },
      )
      eq(p2Rows, [])
    },
  ))

// ---- 3. End-to-end Lock & Emit (buildAndEmit) with SITE ----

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

const siteCanvasSheet = (status = 'approved') => ({
  id: 'SITE',
  code: 'A100.2',
  name: 'A100.2 — Site Plan',
  status,
  roomVersion: 'v3',
  sheetFile: 'site_a100_2_v3.png',
  editableSpec: { pad_elev_ft: { label: 'Pad Elevation', type: 'number', value: 912, unit: 'ft' } },
})

const bath114Sheet = (status = 'approved') => ({
  id: '114',
  code: 'RM 114',
  name: 'Master Bath',
  status,
  roomVersion: 'v7',
  sheetFile: 'room_114_v7.png',
  editableSpec: {},
})

test('site lock & emit: standalone SITE ticked & canvas-approved emits cleanly with selected_rooms ["SITE"] and zero interior warnings', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', version: 'v16', rooms: [siteCanvasSheet('approved'), bath114Sheet('draft')] },
  }
  const seed = emitSeed({
    process: 'd1_to_d2',
    rooms: [
      {
        id: 'room-site',
        project_id: 'p1',
        section_code: 'SITE',
        name: 'Site Plan (A100.2)',
        role: 'site',
        needs_2d: true,
        review_state: '2d_approved',
        sort_order: -1,
        level: null,
        sheet_group: null,
        model_state: null,
      },
      houseRow(),
      roomRow(114, { name: 'Master Bath', role: 'primary-bath', needs_2d: true, review_state: 'confirmed' }),
    ],
  })
  try {
    const { result, db } = await runEmit(seed, ticked([], [], ['SITE']))
    eq([result.ok, result.written, result.version], [true, true, 1])
    const v2 = db.rows('intent_emissions')[0].intent_v2_json
    eq(validateContractV2(v2, [{ kind: 'sheet.annotate' }, { kind: 'context' }]), [])
    eq(v2.selected_rooms, ['SITE'])
    const siteOut = v2.rooms.find((r) => r.section_code === 'SITE')
    const bathOut = v2.rooms.find((r) => r.section_code === '114')
    eq([siteOut?.in_emission, siteOut?.canvas?.approved, bathOut?.in_emission], [true, true, false])
  } finally {
    delete globalThis.__codieMatrix
  }
})

test('site lock & emit: unticked unapproved SITE does NOT block interior room 114 emission', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', version: 'v16', rooms: [siteCanvasSheet('draft'), bath114Sheet('approved')] },
  }
  const seed = emitSeed({
    process: 'd1_to_d2',
    rooms: [
      {
        id: 'room-site',
        project_id: 'p1',
        section_code: 'SITE',
        name: 'Site Plan (A100.2)',
        role: 'site',
        needs_2d: true,
        review_state: 'confirmed',
        sort_order: -1,
        level: null,
        sheet_group: null,
        model_state: null,
      },
      houseRow(),
      roomRow(114, { name: 'Master Bath', role: 'primary-bath', needs_2d: true, review_state: '2d_approved' }),
    ],
  })
  try {
    const { result, db } = await runEmit(seed, ticked([], [], ['114']))
    eq([result.ok, result.written, result.version], [true, true, 1])
    const v2 = db.rows('intent_emissions')[0].intent_v2_json
    eq(v2.selected_rooms, ['114'])
    eq(v2.rooms.find((r) => r.section_code === 'SITE')?.in_emission, false)
  } finally {
    delete globalThis.__codieMatrix
  }
})

test('site lock & emit: ticked SITE without canvas approval refuses Lock & Emit naming SITE and writes nothing', async () => {
  globalThis.__codieMatrix = {
    p1: { project_id: 'p1', version: 'v16', rooms: [siteCanvasSheet('draft')] },
  }
  const seed = emitSeed({
    process: 'd1_to_d2',
    rooms: [
      {
        id: 'room-site',
        project_id: 'p1',
        section_code: 'SITE',
        name: 'Site Plan (A100.2)',
        role: 'site',
        needs_2d: true,
        review_state: '2d_approved',
        sort_order: -1,
        level: null,
        sheet_group: null,
        model_state: null,
      },
      houseRow(),
    ],
  })
  try {
    const { result, db } = await runEmit(seed, ticked([], [], ['SITE']))
    eq([result.ok, db.rows('intent_emissions').length, (result.errors || []).join(' ').includes('SITE Site Plan (A100.2)')], [false, 0, true])
  } finally {
    delete globalThis.__codieMatrix
  }
})

await run()
