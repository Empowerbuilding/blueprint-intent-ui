// The approval before the lock (stage C3A, fourth roll, 18 December 2026; Mitch's ruling of 17 December 2026).
// 1. Lock & Emit refuses, with one reason that names the rooms, while a room that needs 2D is not approved on the
//    Designer Canvas; nothing is written on that refusal (no emission, no version, no notice). A room marked "no 2D"
//    is not asked. The gates of before keep their order and their words.
// 2. An emitted typed contract carries rooms[].canvas { approved, roomVersion, sheet_url, spec } for an approved room.
// 3. GET /api/contract/<id>/draft gives the typed contract of the board before any emission, marked as a draft, and
//    writes nothing.
// 4. (fix pass C3Ab) The saved canvas state is read as the engine really writes it: an entry is found by its ID ("106"), its
//    code is a label ("RM 106"); a state that names another project is a foreign copy and gives no sheet; sheet_url has two
//    forms and never a key; the key of the process is read case-blind.
// 5. (addendum C4, 18 December 2026; Mitch's ruling of that day, 11:12 AM Central) The lock is refused until EVERY asked room's
//    sheet is approved ON THE CANVAS: a room passes only when the board says 2d_approved AND the saved canvas state holds a
//    record of its own whose approved is exactly true. An agreement on the board alone is never enough; a saved state that
//    could not be looked at is an error, never a pass. The cases of the seven points of the task are titled "C4.1" to "C4.7",
//    the coordinator's decisions "C4 D1" to "C4 D3". Old cases whose set-up had only the board's approval now save a sheet too.
// Everything here runs on the in-memory database: no network, no canvas engine.
import { readFileSync } from 'node:fs'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, roomRow, houseRow, setEnv, captureFetch, notices, jsonOf, PROCESSES } from '../test-support/seeds.mjs'

const { buildAndEmit } = await import('@/lib/emit-core')
const { contractSha, validateContractV2 } = await import('@/lib/emit-v2')
const emitRoute = await import('@/app/api/emit/route')
// the new modules: a tree without them runs the checks of the server all the same, and fails them
const lib = await import('@/lib/emit-approval-check').catch(() => null)
const draftRoute = await import('@/app/api/contract/[id]/draft/route').catch(() => null)
const need = () => ok(lib, 'src/lib/emit-approval-check.ts is not there')
const needDraft = () => ok(draftRoute, 'src/app/api/contract/[id]/draft/route.ts is not there')

const D1D2 = { key: 'd1_to_d2', title: 'Draft 1 to Draft 2' }
const KITCHEN = (extra = {}) => roomRow(106, { name: 'Kitchen', needs_2d: true, ...extra })
const PANTRY = (extra = {}) => roomRow(107, { name: 'Pantry', needs_2d: true, role: 'pantry', ...extra })
const HALL = (extra = {}) => roomRow(108, { name: 'Hall', needs_2d: false, role: 'kitchen', ...extra })
const APPROVED = { review_state: '2d_approved' }
/** a project on Draft 1 to Draft 2 with these rooms */
const seedOf = (rooms, extra = {}) => emitSeed({ process: 'd1_to_d2', rooms: [houseRow(), ...rooms], ...extra })
/** the canvas state the app saved for the project: one entry per room */
const sheet = (code, status = 'approved', extra = {}) => ({
  id: String(code), code: String(code), name: 'Room ' + code, status, roomVersion: 'v23', sheetFile: 'room_' + code + '_v23.png', baselineFile: 'room_' + code + '_base.png',
  editableSpec: { island_length_in: { label: 'Island length', type: 'number', value: 96, unit: 'in' }, door_style: { label: 'Door style', type: 'select', value: 'shaker' }, broken: { label: 'No value', type: 'text' } },
  ...extra,
})
const saved = (...entries) => { globalThis.__codieMatrix = { p1: { project: 'Example', version: 'v16', rooms: entries, project_id: 'p1' } } }
const nothingSaved = () => { globalThis.__codieMatrix = {} }
/** (C4) the look the gate takes at a saved state of project p1 that holds these entries (a tree of before C4 has no look: undefined) */
const lookOf = (...entries) => (lib && lib.canvasLook ? lib.canvasLook({ project: 'Example', version: 'v16', rooms: entries, project_id: 'p1' }, 'p1') : undefined)
/** (C4) the three fields a waiting room has carried since C3A (it now also carries "reason" and "says") */
const old3 = (w) => ({ section_code: w.section_code, name: w.name, review_state: w.review_state })
/** buildAndEmit as a press, with the portal set so that a notice WOULD go out; returns the result, the database and the notices */
async function press(seed, opts = {}) {
  const db = createFakeDb(seed)
  const calls = captureFetch()
  const restore = setEnv({ PORTAL_URL: 'https://portal.test', PORTAL_SUPABASE_SERVICE_KEY: 'portal-key', INTENT_NOTIFY_CHANNEL: 'blueprint-michael' })
  try {
    const result = await buildAndEmit('p1', 'u1', { client: db.client, ...opts })
    return { result, db, sent: notices(calls), writes: db.state.calls.filter((c) => c.op !== 'select') }
  } finally {
    restore()
  }
}

// ---- the rule on its own (src/lib/emit-approval-check.ts) ----

test('rule: Draft 1 to Draft 2 asks for the approval; a process that is not listed does not', () => {
  need()
  eq([lib.approvalAsked(D1D2).asked, lib.approvalAsked({ key: 'd1_build', title: 'Draft 1 core set' }).asked, lib.approvalAsked({ key: 'eng_frame' }).asked, lib.approvalAsked({ key: 'constructor' }).asked], [true, false, false, false])
  ok(lib.approvalAsked(D1D2).why.includes('Draft 1 to Draft 2'), lib.approvalAsked(D1D2).why)
})

test('rule: the pack record overrules the list, only with a plain true or false', () => {
  need()
  const said = (process, v) => lib.approvalAsked(process, { pack_keys: { format: 1, approval_before_lock: v } }).asked
  eq([said(D1D2, false), said({ key: 'custom' }, true), said(D1D2, 'false'), said({ key: 'custom' }, 'true'), said({ key: 'custom' }, 1), said(D1D2, null)], [false, true, true, false, false, true])
  eq([lib.approvalAsked(D1D2, { pack_keys: 'approval_before_lock' }).asked, lib.approvalAsked(D1D2, { pack_keys: [{ approval_before_lock: false }] }).asked, lib.approvalAsked(D1D2, null).asked], [true, true, true])
})

test('rule: a room that needs 2D (or where nobody has said) is asked; "no 2D", the house and a room outside the package are not', () => {
  need()
  const rooms = [
    { section_code: '106', name: 'Kitchen', needs_2d: true, review_state: 'confirmed' },
    { section_code: '107', name: 'Pantry', needs_2d: null, review_state: 'unreviewed' },
    { section_code: '108', name: 'Hall', needs_2d: false, review_state: 'confirmed' },
    { section_code: 'HOUSE', name: 'House', needs_2d: null, review_state: 'confirmed' },
    { section_code: '109', name: 'Bath', needs_2d: true, review_state: 'confirmed', in_package: false },
    { section_code: '110', name: 'Closet', needs_2d: true, review_state: '2d_approved' },
  ]
  const got = lib.approvalCheck(rooms, lib.approvalAsked(D1D2), lookOf(sheet(110)))
  eq([got.asked, got.needed, got.approved, got.ready, got.waiting.map((w) => w.section_code)], [true, 3, 1, false, ['106', '107']])
})

test('rule: only the exact state 2d_approved counts as approved', () => {
  need()
  const states = ['2d_approved', '2D_APPROVED', 'approved', ' 2d_approved', 'confirmed', 'defaults_accepted', '', null, undefined, true]
  eq(states.map((s) => lib.approvalCheck([{ section_code: '1', name: 'A', needs_2d: true, review_state: s }], lib.approvalAsked(D1D2), lookOf(sheet(1))).ready), [true, false, false, false, false, false, false, false, false, false])
})

test('rule: a process that does not ask is ready whatever its rooms say, and gives no reason', () => {
  need()
  const got = lib.approvalCheck([{ section_code: '106', name: 'Kitchen', needs_2d: true, review_state: 'unreviewed' }], lib.approvalAsked({ key: 'd1_build' }))
  eq([got.asked, got.needed, got.waiting.length, got.ready, lib.approvalReasons(got)], [false, 0, 0, true, []])
})

test('rule: the refusal is ONE line that names every waiting room by number and name', () => {
  need()
  const check = lib.approvalCheck([
    { section_code: '106', name: 'Kitchen', needs_2d: true, review_state: 'confirmed' },
    { section_code: '107', name: 'Pantry · walk-in', needs_2d: true, review_state: 'unreviewed' },
    { section_code: '110', name: 'Closet', needs_2d: true, review_state: '2d_approved' },
  ], lib.approvalAsked(D1D2), lookOf(sheet(110)))
  const reasons = lib.approvalReasons(check)
  eq(reasons.length, 1)
  ok(reasons[0].includes('106 Kitchen') && reasons[0].includes('107 Pantry') && !reasons[0].includes('110 Closet'), reasons[0])
  ok(reasons[0].startsWith('2 rooms that need 2D drawings are not approved on the Designer Canvas'), reasons[0])
  ok(reasons[0].includes('Nothing was emitted') && reasons[0].includes('1 of 3 approved'), reasons[0])
  ok(!reasons[0].includes(' · '), 'the mark that separates the reasons on their way to the page is not in the line: ' + reasons[0])
  ok(!lib.approvalReasons(check, { pressed: false })[0].includes('Nothing was emitted'), 'before a press the line does not say that something was not emitted')
  eq(lib.approvalReasons(lib.approvalCheck([{ section_code: '110', name: 'Closet', needs_2d: true, review_state: '2d_approved' }], lib.approvalAsked(D1D2), lookOf(sheet(110)))), [])
})

// ---- what the contract says of a canvas sheet ----

test('canvas: a sheet becomes { approved, roomVersion, sheet_url, spec } with plain sizes and a path of the app', () => {
  need()
  eq(lib.canvasRecordOf(sheet(106)), { approved: true, roomVersion: 'v23', sheet_url: '/api/canvas/sheets/room_106_v23.png', spec: { door_style: 'shaker', island_length_in: 96 } })
  eq([lib.canvasRecordOf(sheet(106, 'draft')).approved, lib.canvasRecordOf(sheet(106, 'frozen')).approved, lib.canvasRecordOf(sheet(106, 'updated')).approved, lib.canvasRecordOf(sheet(106, 'Approved')).approved], [false, false, false, false])
  eq([lib.canvasRecordOf(undefined), lib.canvasRecordOf(null)], [null, null])
})

test('canvas: a link never carries a key, and a file name that climbs out is not a link', () => {
  need()
  eq([
    lib.sheetPath('https://files.test/room 106.png?token=SECRET&x=1#frag'), lib.sheetPath('../../etc/passwd'), lib.sheetPath('a/../b.png'), lib.sheetPath('sub dir/room#1.png'), lib.sheetPath(''), lib.sheetPath(null), lib.sheetPath(7),
  ], ['https://files.test/room 106.png', '', '', '/api/canvas/sheets/sub%20dir/room%231.png', '', '', ''])
})

test('canvas: an emitted contract names a sheet only for a room approved on the board AND on the canvas, never "approved": false', () => {
  need()
  const rooms = [
    { section_code: '106', name: 'Kitchen', review_state: '2d_approved' },
    { section_code: '107', name: 'Pantry', review_state: '2d_approved' },
    { section_code: '108', name: 'Hall', review_state: 'confirmed' },
    { section_code: '109', name: 'Bath', review_state: '2d_approved' },
  ]
  const state = { rooms: [sheet(106), sheet(107, 'draft'), sheet(108, 'approved')] }
  const got = lib.canvasProjection(rooms, state)
  eq([[...got.byCode.keys()], [...got.byCode.values()].every((r) => r.approved === true)], [['106'], true])
  eq(got.warnings.length, 1)
  ok(got.warnings[0].includes('107 Pantry') && got.warnings[0].includes('"draft"') && got.warnings[0].includes('109 Bath') && got.warnings[0].includes('holds no sheet') && !got.warnings[0].includes('106') && !got.warnings[0].includes('108'), got.warnings[0])
  // the draft shows what is there, approved or not
  eq([...lib.canvasProjection(rooms, state, { draft: true }).byCode.entries()].map(([k, v]) => [k, v.approved]), [['106', true], ['107', false], ['108', true]])
})

test('canvas: a state that could not be read, or is no state, gives no record and says so once', () => {
  need()
  const rooms = [{ section_code: '106', name: 'Kitchen', review_state: '2d_approved' }, { section_code: '108', name: 'Hall', review_state: 'confirmed' }]
  for (const state of [null, undefined, 'x', [], { rooms: 'x' }, { rooms: [null, 7, { status: 'approved' }] }]) {
    const got = lib.canvasProjection(rooms, state, { stateRead: false })
    eq([got.byCode.size, got.warnings.length], [0, 1])
    ok(got.warnings[0].includes('could not be read') && got.warnings[0].includes('106 Kitchen'), got.warnings[0])
  }
  eq(lib.canvasProjection([{ section_code: '108', name: 'Hall', review_state: 'confirmed' }], null, { stateRead: false }).warnings, [])
})

test('canvas: a room the saved state names twice gets neither sheet, and is never "approved"', () => {
  need()
  const rooms = [{ section_code: '106', name: 'Kitchen', review_state: '2d_approved' }]
  const got = lib.canvasProjection(rooms, { rooms: [sheet(106), sheet(106, 'draft')] })
  eq([got.byCode.size, got.warnings.length], [0, 1])
  ok(got.warnings[0].includes('106 Kitchen') && got.warnings[0].includes('named twice'), got.warnings[0])
  eq(lib.canvasProjection(rooms, { rooms: [sheet(106), sheet(106)] }, { draft: true }).byCode.get('106'), { approved: false, roomVersion: '', sheet_url: '', spec: {} })
})

// ---- the server refuses (src/lib/emit-core.ts) ----

test('refusal: a room that needs 2D and is not approved stops the lock, and the reason names it', async () => {
  saved(sheet(107))
  const { result } = await press(seedOf([KITCHEN(), PANTRY(APPROVED), HALL()]))
  eq(result.ok, false)
  eq(result.errors.length, 1)
  ok(result.errors[0].includes('106 Kitchen') && result.errors[0].includes('not approved on the Designer Canvas') && !result.errors[0].includes('107') && !result.errors[0].includes('108'), JSON.stringify(result.errors))
  eq(result.waitingApproval.map(old3), [{ section_code: '106', name: 'Kitchen', review_state: 'confirmed' }])
})

// (C4, D4) was "... no notice, no canvas read". The saved canvas state is now READ before the lock (that is how the gate looks
// for the approved sheet; C4.5 asserts the read); what a refusal must not do is WRITE: nothing in the database, and no copy of
// the canvas state saved (snapshotMatrix).
test('refusal: nothing is written: no emission, no version, the project stays unlocked, no notice, no write of the canvas state', async () => {
  nothingSaved()
  globalThis.__codieMatrixSnapshots = []
  const { db, sent, writes } = await press(seedOf([KITCHEN(), PANTRY()]))
  const project = db.rows('intent_projects')[0]
  eq([db.rows('intent_emissions').length, project.emitted_version, project.status, sent.length, writes.length, globalThis.__codieMatrixSnapshots.length], [0, 0, 'draft', 0, 0, 0])
})

test('refusal: "again" does not lift it, and a dry run reports the same words', async () => {
  nothingSaved()
  const seed = seedOf([KITCHEN()])
  const again = await press(seed, { again: true })
  const dry = await press(seed, { dryRun: true })
  const pressed = await press(seed)
  eq([again.result.ok, dry.result.ok, pressed.result.ok, again.db.rows('intent_emissions').length], [false, false, false, 0])
  eq([dry.result.errors, again.result.errors], [pressed.result.errors, pressed.result.errors])
})

test('refusal: the gates of before keep their order and their words, and the approval line comes after them', async () => {
  nothingSaved()
  const unreviewed = await press(seedOf([KITCHEN({ review_state: 'unreviewed' })], { opens: [{ id: 'o1', project_id: 'p1', room_id: null, question: 'Which stone?', answer: null, blocking: true }] }))
  eq(unreviewed.result.errors.slice(0, 2), ['Room 106 "Kitchen" is unreviewed', 'Blocking open question unanswered: "Which stone?"'])
  eq(unreviewed.result.errors.length, 3)
  ok(unreviewed.result.errors[2].includes('106 Kitchen (not reviewed yet)'), unreviewed.result.errors[2])
  // a process that is not live is refused before any gate, with its own words alone
  const notLive = await press(emitSeed({ process: 'new_process', rooms: [houseRow(), KITCHEN()] }))
  eq([notLive.result.ok, notLive.result.errors.length, /not live/.test(notLive.result.errors[0]), notLive.result.waitingApproval], [false, 1, true, undefined])
})

test('not asked: a room marked "no 2D" never stops the lock', async () => {
  saved(sheet(106))
  const { result, db, sent } = await press(seedOf([HALL(), KITCHEN(APPROVED)]))
  eq([result.ok, result.written, db.rows('intent_emissions').length, db.rows('intent_projects')[0].emitted_version, sent.length], [true, true, 1, 1, 1])
})

test('not asked: a process that does not ask is emitted as before, approved or not', async () => {
  nothingSaved()
  const { result, db } = await press(emitSeed({ process: 'd2_to_d3', rooms: [houseRow(), KITCHEN(), PANTRY({ review_state: 'unreviewed', needs_2d: false })] }))
  eq(result.ok, false) // the unreviewed room, as before
  eq(result.errors, ['Room 107 "Pantry" is unreviewed'])
  const good = await press(emitSeed({ process: 'd2_to_d3', rooms: [houseRow(), KITCHEN()] }))
  eq([good.result.ok, good.result.written, good.db.rows('intent_emissions').length, db.rows('intent_emissions').length], [true, true, 1, 0])
})

test('asked by the pack record: a process the list does not name refuses once its pack record says so, and Draft 1 to Draft 2 stops asking when its record says no', async () => {
  nothingSaved()
  const withKey = (key, value) => PROCESSES.map((p) => (p.key === key ? { ...p, pack_keys: { ...(p.pack_keys || { format: 1, stage: key, pack_version: 1, selection: false, cards: {}, builders: {} }), approval_before_lock: value } } : p))
  const on = seedOf([KITCHEN()]); on.intent_projects[0].process = 'd2_to_d3'; on.intent_processes = withKey('d2_to_d3', true)
  const off = seedOf([KITCHEN()]); off.intent_processes = withKey('d1_to_d2', false)
  const a = await press(on)
  const b = await press(off)
  eq([a.result.ok, a.db.rows('intent_emissions').length, b.result.ok, b.db.rows('intent_emissions').length], [false, 0, true, 1])
  ok(a.result.errors[0].includes('106 Kitchen'), JSON.stringify(a.result.errors))
})

// ---- the emitted contract carries the approved sheet ----

test('emitted: every approved room carries its canvas sheet on the typed contract, and its work is held to that sheet', async () => {
  saved(sheet(106), sheet(107, 'approved', { roomVersion: 'v24-r1', sheetFile: 'room_107_v24_r1.png' }), sheet(108, 'draft'))
  const decisions = [{ id: 'd1', project_id: 'p1', room_id: 'room106', topic: 'Sheet note', value: 'Note the island on the sheet', source: 'manual', source_ref: null, kind: 'sheet.annotate', params: null, status: 'active', created_at: '2026-12-01T00:00:00Z' }]
  const { result, db, sent } = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED), HALL()], { decisions }))
  eq([result.ok, result.written, result.version, sent.length], [true, true, 1, 1])
  const stored = db.rows('intent_emissions')[0].intent_v2_json
  const room = (code) => stored.rooms.find((r) => r.section_code === code)
  eq(room('106').canvas, { approved: true, roomVersion: 'v23', sheet_url: '/api/canvas/sheets/room_106_v23.png', spec: { door_style: 'shaker', island_length_in: 96 } })
  eq([room('107').canvas.approved, room('107').canvas.roomVersion, room('108').canvas], [true, 'v24-r1', null])
  ok(room('106').work_items.length === 1 && room('106').work_items[0].acceptance.includes('match locked sheet v23'), JSON.stringify(room('106').work_items))
  eq([stored.sha256_intent, validateContractV2(stored, [{ kind: 'sheet.annotate' }, { kind: 'context' }])], [contractSha(stored), []])
  // what Blueprint's gate reads on the emitted contract: rooms[].canvas.approved, a plain true, on every room that needs 2D
  eq(stored.rooms.filter((r) => r.needs_2d).map((r) => r.canvas && r.canvas.approved), [true, true])
  eq(result.v2.warnings.filter((w) => /canvas/.test(w)), [])
})

// (C4, changed) was: "emitted: a room approved on the board whose sheet the saved canvas state does not show as approved is
// emitted without a sheet, and a warning names it". Where the process asks, such a room is now REFUSED before the lock; the
// old sentence still holds where the process does not ask (last part).
test('C4.1 emitted (changed): a room approved on the board whose sheet the saved canvas state does not show as approved is NOT locked where the process asks (refused, named, nothing written); where it does not ask, it is emitted without a sheet and a warning names it', async () => {
  saved(sheet(106, 'draft'))
  const { result, db, sent, writes } = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED)]))
  eq([result.ok, db.rows('intent_emissions').length, db.rows('intent_projects')[0].emitted_version, sent.length, writes.length], [false, 0, 0, 0, 0])
  eq(result.errors.length, 1)
  ok(result.errors[0].includes('106 Kitchen (agreed on the board, but the canvas shows its sheet as "draft"') && result.errors[0].includes('107 Pantry (agreed on the board, but the canvas holds no sheet of it)'), result.errors[0])
  // no saved state at all: refused too, and the reason says that the state could not be looked at (it was a warning on an emission)
  nothingSaved()
  const none = await press(seedOf([KITCHEN(APPROVED)]))
  eq([none.result.ok, none.db.rows('intent_emissions').length], [false, 0])
  ok(none.result.errors[0].includes('could not be looked at') && none.result.errors[0].includes('106 Kitchen'), JSON.stringify(none.result.errors))
  // a process that does not ask (Draft 2 to Draft 3): as before, emitted without a sheet, and a warning names the rooms
  saved(sheet(106, 'draft'))
  const free = await press(emitSeed({ process: 'd2_to_d3', rooms: [houseRow(), KITCHEN(APPROVED), PANTRY(APPROVED)] }))
  eq([free.result.ok, free.result.written], [true, true])
  eq(free.db.rows('intent_emissions')[0].intent_v2_json.rooms.map((r) => r.canvas), [null, null])
  const said = free.result.v2.warnings.filter((w) => /canvas/.test(w))
  eq(said.length, 1)
  ok(said[0].includes('106 Kitchen') && said[0].includes('107 Pantry'), said[0])
  // the approval itself is still on that emission: the v1 contract carries review_state, as before
  eq(free.db.rows('intent_emissions')[0].intent_json.rooms.filter((r) => r.section_code !== 'HOUSE').map((r) => r.review_state), ['2d_approved', '2d_approved'])
  nothingSaved()
  const freeNone = await press(emitSeed({ process: 'd2_to_d3', rooms: [houseRow(), KITCHEN(APPROVED)] }))
  ok(freeNone.result.ok && freeNone.result.v2.warnings.some((w) => w.includes('could not be read') && w.includes('106 Kitchen')), JSON.stringify(freeNone.result.v2 && freeNone.result.v2.warnings))
})

test('emitted: a second press with nothing changed still writes nothing (the sheet is part of what is compared)', async () => {
  saved(sheet(106))
  const db = createFakeDb(seedOf([KITCHEN(APPROVED)]))
  const restore = setEnv({ PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: null })
  try {
    const first = await buildAndEmit('p1', 'u1', { client: db.client })
    const second = await buildAndEmit('p1', 'u1', { client: db.client })
    saved(sheet(106, 'approved', { roomVersion: 'v24', sheetFile: 'room_106_v24.png' }))
    const third = await buildAndEmit('p1', 'u1', { client: db.client })
    eq([first.written, second.written, second.version, third.written, third.version, db.rows('intent_emissions').length], [true, false, 1, true, 2, 2])
  } finally {
    restore()
  }
})

// ---- POST /api/emit ----

test('route: POST /api/emit answers 422 with the reason and the waiting rooms, and has written nothing', async () => {
  saved(sheet(107))
  const db = createFakeDb(seedOf([KITCHEN(), PANTRY(APPROVED)]))
  selectDb(db)
  const restore = setEnv({ EMIT_SECRET: 'emit-secret', SUPABASE_SERVICE_ROLE_KEY: 'service-key', NEXT_PUBLIC_SUPABASE_URL: 'https://db.test', PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: null })
  try {
    const post = (body) => emitRoute.POST(new Request('http://test.local/api/emit', { method: 'POST', headers: { 'x-emit-secret': 'emit-secret', 'content-type': 'application/json' }, body: JSON.stringify(body) }))
    for (const body of [{ project_id: 'p1' }, { project_id: 'p1', again: true }, { project_id: 'p1', force: true, approved: true, waiting_approval: [] }, { project_id: 'p1', dry_run: true }]) {
      const res = await post(body)
      const answer = await jsonOf(res)
      eq([res.status, answer.ok, (answer.waiting_approval || []).map(old3)], [422, false, [{ section_code: '106', name: 'Kitchen', review_state: 'confirmed' }]])
      ok(answer.errors.length === 1 && answer.errors[0].includes('106 Kitchen'), JSON.stringify(answer.errors))
    }
    eq([db.rows('intent_emissions').length, db.rows('intent_projects')[0].emitted_version], [0, 0])
  } finally {
    restore()
  }
})

// ---- GET /api/contract/<id>/draft ----

const draftOf = async (db, { secret = 'prefill-secret', query = '', id = 'p1' } = {}) => {
  selectDb(db)
  const restore = setEnv({ PREFILL_SECRET: 'prefill-secret', SUPABASE_SERVICE_ROLE_KEY: 'service-key', NEXT_PUBLIC_SUPABASE_URL: 'https://db.test' })
  const calls = captureFetch()
  try {
    const url = 'http://test.local/api/contract/' + id + '/draft' + query
    const request = Object.assign(new Request(url, { headers: secret ? { 'x-prefill-secret': secret } : {} }), { nextUrl: new URL(url) })
    const res = await draftRoute.GET(request, { params: Promise.resolve({ id }) })
    return { status: res.status, body: await jsonOf(res), fetched: calls.length, writes: db.state.calls.filter((c) => c.op !== 'select') }
  } finally {
    restore()
  }
}

test('draft: before any emission the board is answered as a typed contract that says it is a draft', async () => {
  needDraft()
  saved(sheet(106, 'draft'), sheet(107))
  const db = createFakeDb(seedOf([KITCHEN(), PANTRY(APPROVED), HALL()]))
  const { status, body } = await draftOf(db)
  eq([status, body.draft, body.ok, body.errors, body.schema, body.project_id, body.project, body.last_emitted_version], [200, true, true, [], 'intent-contract/2.1', 'p1', { name: 'Example', process: 'd1_to_d2' }, null])
  eq(Object.keys(body)[0], 'draft')
  ok(!Number.isNaN(Date.parse(body.generated_at)), 'generated_at is a time: ' + body.generated_at)
  // nothing by which an emitted answer is read
  eq(['version', 'emitted_at', 'emission', 'intent_json', 'brief_md', 'blueprint_status'].filter((k) => k in body), [])
  const c = body.contract
  eq([c.draft, c.version, c.emitted_at, c.schema, c.sha256_intent === contractSha(c)], [true, 0, null, 'intent-contract/2.1', true])
  ok(validateContractV2(c, [{ kind: 'sheet.annotate' }, { kind: 'context' }]).some((e) => /version must be a number from 1/.test(e)), 'the check of an emitted contract refuses a draft')
  eq(c.rooms.map((r) => [r.section_code, r.needs_2d, r.review_state, r.canvas && r.canvas.approved]), [['106', true, 'confirmed', false], ['107', true, '2d_approved', true], ['108', false, 'confirmed', null]])
  eq(body.rooms.map((r) => [r.section_code, r.name, r.needs_2d, r.review_state, r.asked, r.approved, r.canvas && r.canvas.roomVersion]), [
    ['106', 'Kitchen', true, 'confirmed', true, false, 'v23'], ['107', 'Pantry', true, '2d_approved', true, true, 'v23'], ['108', 'Hall', false, 'confirmed', false, false, null],
  ])
  eq([body.approval.asked, body.approval.needed, body.approval.approved, body.approval.ready, body.approval.waiting.map(old3)], [true, 2, 1, false, [{ section_code: '106', name: 'Kitchen', review_state: 'confirmed' }]])
  eq(body.canvas_state, { read: true, from: 'snapshot', why_not: null })
})

test('draft: it writes nothing and sends nothing, and two drafts of one board have one fingerprint', async () => {
  needDraft()
  nothingSaved()
  const db = createFakeDb(seedOf([KITCHEN(), PANTRY()]))
  const a = await draftOf(db)
  const b = await draftOf(db)
  eq([a.writes.length, b.writes.length, a.fetched, db.rows('intent_emissions').length, db.rows('intent_projects')[0].emitted_version, db.rows('intent_projects')[0].status], [0, 0, 0, 0, 0, 'draft'])
  eq(a.body.contract.sha256_intent, b.body.contract.sha256_intent)
  eq([a.body.canvas_state.read, a.body.canvas_state.from, a.body.rooms.map((r) => r.canvas)], [false, null, [null, null]])
})

test('draft: the same door as the emitted contract: no secret and no session is 401, a wrong secret is 401', async () => {
  needDraft()
  nothingSaved()
  const db = createFakeDb(seedOf([KITCHEN()]))
  db.state.user = null
  const none = await draftOf(db, { secret: null })
  const wrong = await draftOf(db, { secret: 'not-the-secret' })
  eq([none.status, none.body, wrong.status, wrong.body], [401, { error: 'unauthorized' }, 401, { error: 'unauthorized' }])
  // the emitted route answers the same two requests the same way
  const emitted = await import('@/app/api/contract/[id]/route')
  selectDb(db)
  const restore = setEnv({ PREFILL_SECRET: 'prefill-secret' })
  try {
    const url = 'http://test.local/api/contract/p1'
    const res = await emitted.GET(Object.assign(new Request(url, { headers: { 'x-prefill-secret': 'not-the-secret' } }), { nextUrl: new URL(url) }), { params: Promise.resolve({ id: 'p1' }) })
    eq(res.status, 401)
  } finally {
    restore()
  }
  // with no secret set on the server, a request that sends an empty or any secret is not let in by it
  selectDb(db)
  const bare = setEnv({ PREFILL_SECRET: null })
  try {
    const url = 'http://test.local/api/contract/p1/draft'
    for (const sent of ['', 'undefined', 'anything']) {
      const res = await draftRoute.GET(Object.assign(new Request(url, { headers: { 'x-prefill-secret': sent } }), { nextUrl: new URL(url) }), { params: Promise.resolve({ id: 'p1' }) })
      eq(res.status, 401)
    }
  } finally {
    bare()
  }
})

test('draft: a board that cannot be typed is a 409 with the reasons, the rooms and the approvals, and no contract', async () => {
  needDraft()
  nothingSaved()
  const db = createFakeDb(seedOf([KITCHEN({ role: null }), roomRow(107, { name: 'Pantry', needs_2d: null, role: 'pantry' })]))
  const { status, body } = await draftOf(db)
  eq([status, body.draft, body.ok, body.contract], [409, true, false, null])
  ok(body.errors.some((e) => e.includes('no role chosen')) && body.errors.some((e) => e.includes('2D')), JSON.stringify(body.errors))
  eq(body.rooms.map((r) => [r.section_code, r.needs_2d, r.asked]), [['106', true, true], ['107', null, true]])
  eq([body.approval.needed, body.approval.ready], [2, false])
})

test('draft: a version is refused (a draft has none), an unknown project is a 404, and an emitted project still gives a draft with no version', async () => {
  needDraft()
  saved(sheet(106))
  const db = createFakeDb(seedOf([KITCHEN(APPROVED)]))
  const versioned = await draftOf(db, { query: '?version=1' })
  const unknown = await draftOf(db, { id: 'nope' })
  eq([versioned.status, versioned.body.draft, /no version/.test(versioned.body.error), unknown.status, unknown.body], [400, true, true, 404, { draft: true, error: 'project not found' }])
  const restore = setEnv({ PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: null })
  try {
    await buildAndEmit('p1', 'u1', { client: db.client })
  } finally {
    restore()
  }
  eq(db.rows('intent_emissions').length, 1)
  const after = await draftOf(db)
  eq([after.status, after.body.last_emitted_version, 'version' in after.body, after.body.contract.version, after.body.contract.draft, db.rows('intent_emissions').length], [200, 1, false, 0, true, 1])
})

test('draft: a process that does not ask says so, and a package counts only its rooms', async () => {
  needDraft()
  nothingSaved()
  const { body } = await draftOf(createFakeDb(emitSeed({ process: 'd2_to_d3', rooms: [houseRow(), KITCHEN()] })))
  eq([body.approval.asked, body.approval.needed, body.approval.ready, body.rooms[0].asked, body.rooms[0].approved], [false, 0, true, false, false])
})

// ---- the saved canvas state as the canvas engine really writes it (fix pass C3Ab, 18 December 2026) ----
// Shaped like the state the engine saved for Project S-26 (27 entries, read on 18 December): an entry's ID is the room code
// of the board ("106": the Designer Canvas posts it to the lock route, which writes intent_rooms by it); its CODE is a label
// ("RM 106", "SHT A-101", "A-400") and equals the id on 7 of 27; status and roomVersion stand on few entries; a sheet file is
// a plain name or a full link to the storage; a size is editableSpec.<key>.value or a plain value; the state names its
// project at top level (project_id).
const STORAGE = 'https://storage.test/storage/v1/object/public/docs/blueprint/designer-canvas-v16-20261127/'
const engineEntry = (id, code, extra = {}) => ({
  id, code, name: 'Room ' + id + ' — Range Symmetry & Island', category: 'Kitchen & Pantry', level: 'Level 1 (10\'-0" / 120" Ceiling)',
  sheetFile: 's26_room' + id + '_matrix_v2.png', baselineFile: 's26_room' + id + '_matrix_v2.png', engine: 'build_room.build_v2',
  editableSpec: {
    range_width_in: { label: 'Pro Range Width', type: 'select', value: 48, options: [{ value: 36, label: '36" Pro Range' }, { value: 48, label: '48" Pro Range' }], group: 'Cooking Wall' },
    hood_width_in: { label: 'Custom Hood Width (+6" Rule)', type: 'number', value: 54.0, min: 42, max: 66, step: 6, unit: 'in', group: 'Cooking Wall' },
    trash_pullout_pos: { label: '18" Trash Pull-Out', type: 'select', value: 'left_of_sink', options: [], group: 'Island & Sink' },
  },
  transcripts: [{ status: 'CONFIRMED', meeting: '2026-11-11', topic: 'Dishwasher' }], shellAndNotes: { dimensions: 'Perimeter' }, knowledgeBase: { rules: [] }, hotspots: [],
  ...extra,
})
const ON_CANVAS = { status: 'approved', roomVersion: 'v31-r2', lastUpdatedAt: '2026-12-01T07:13:49Z' }
const engineState = (entries, top = {}) => ({
  project: 'Project S-26', subtitle: 'Live Python Studio', version: '16.0-R10-RESTORED', generatedAt: '2026-11-28T05:53:39Z', constraints: {}, defaultRoomId: 'A441',
  rooms: [
    engineEntry('A441', 'A441', { category: 'Whole-House, Exterior & Site', status: 'updated', roomVersion: 'v31', sheetFile: STORAGE + 's26_exterior_elevations_intent_a441_v31.png', sheetImage: 's26_exterior_elevations_intent_a441_v31.png', editableSpec: { sheetNumber: 'A-441', scaleRule: 'Strict 1:1 isotropic (sx == sy)' } }),
    engineEntry('A101', 'SHT A-101'),
    engineEntry('A400', 'A-400'),
    ...entries,
    engineEntry('104', 'RM 104'),
  ],
  library: {}, sheets: {}, project_id: 'p1', schemaVersion: '16.0-live', updatedAt: '2026-12-01T07:13:49Z',
  ...top,
})
const savedState = (state) => { globalThis.__codieMatrix = { p1: state } }
const ON_BOARD = [
  { section_code: '106', name: 'Kitchen', review_state: '2d_approved' },
  { section_code: '107', name: 'Pantry', review_state: '2d_approved' },
  { section_code: '104', name: 'Great Room', review_state: 'confirmed' },
]
const SIZES = { hood_width_in: 54, range_width_in: 48, trash_pullout_pos: 'left_of_sink' }

test('real state: the sheet of a room is found by the entry\'s ID ("106"), whatever label its code holds ("RM 106"): both approved rooms get their record', () => {
  need()
  const state = engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107', { ...ON_CANVAS, sheetFile: STORAGE + 's26_room107_pantry_designer_v2.png?token=SECRET' })])
  const got = lib.canvasProjection(ON_BOARD, state, { stateRead: true, projectId: 'p1' })
  eq([...got.byCode.entries()], [
    ['106', { approved: true, roomVersion: 'v31-r2', sheet_url: '/api/canvas/sheets/s26_room106_matrix_v2.png', spec: SIZES }],
    ['107', { approved: true, roomVersion: 'v31-r2', sheet_url: STORAGE + 's26_room107_pantry_designer_v2.png', spec: SIZES }],
  ])
  eq([got.warnings, got.project], [[], 'same'])
  // the draft shows every sheet the canvas holds of a room of the board, approved or not (104 has no status in the state)
  eq([...lib.canvasProjection(ON_BOARD, state, { draft: true, stateRead: true, projectId: 'p1' }).byCode.entries()].map(([k, v]) => [k, v.approved, v.roomVersion]), [['106', true, 'v31-r2'], ['107', true, 'v31-r2'], ['104', false, '']])
  // a sheet of the house (id "A441", a plain-value spec, a full link) is read the same way
  eq(lib.canvasRecordOf(lib.canvasEntries(state).get('A441')), { approved: false, roomVersion: 'v31', sheet_url: STORAGE + 's26_exterior_elevations_intent_a441_v31.png', spec: { scaleRule: 'Strict 1:1 isotropic (sx == sy)', sheetNumber: 'A-441' } })
})

test('real state: the id is the first way in and the code the second; an id given twice gives neither sheet', () => {
  need()
  const board = [{ section_code: '106', name: 'Kitchen', review_state: '2d_approved' }, { section_code: '110', name: 'Bath 2', review_state: '2d_approved' }, { section_code: 'RM 107', name: 'Pantry', review_state: '2d_approved' }]
  // 106: one entry has the ID, another carries "106" only as its label: the ID decides. 110: no entry has that id, one has it
  // as its code. "RM 107": a board that names its room by the label finds the entry by its code.
  const state = engineState([
    engineEntry('106', 'RM 106', ON_CANVAS),
    engineEntry('X9', '106', { status: 'draft', roomVersion: 'v1' }),
    { ...engineEntry('', '110', ON_CANVAS), id: undefined },
    engineEntry('107', 'RM 107', { ...ON_CANVAS, roomVersion: 'v7' }),
  ])
  const got = lib.canvasProjection(board, state, { projectId: 'p1' })
  eq([...got.byCode.entries()].map(([k, v]) => [k, v.approved, v.roomVersion]), [['106', true, 'v31-r2'], ['110', true, 'v31-r2'], ['RM 107', true, 'v7']])
  // the same id on two entries (their codes differ): which sheet was approved cannot be told, the room gets neither
  const twice = lib.canvasProjection(board.slice(0, 1), engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('106', 'RM 106 B', ON_CANVAS)]), { projectId: 'p1' })
  eq([twice.byCode.size, twice.warnings.length], [0, 1])
  ok(twice.warnings[0].includes('106 Kitchen') && twice.warnings[0].includes('named twice'), twice.warnings[0])
  // the same code on two entries, and no entry with that id: neither
  const twiceCode = lib.canvasProjection(board.slice(1, 2), engineState([engineEntry('B1', '110', ON_CANVAS), engineEntry('B2', '110', ON_CANVAS)]), { projectId: 'p1' })
  eq([twiceCode.byCode.size, twiceCode.warnings.length === 1 && twiceCode.warnings[0].includes('named twice')], [0, true])
  // an id written as a number is the same room
  eq(lib.canvasProjection(board.slice(0, 1), engineState([engineEntry(106, 'RM 106', ON_CANVAS)]), { projectId: 'p1' }).byCode.has('106'), true)
})

test('real state, on the server: Lock & Emit puts the sheet of both approved rooms on the typed contract, and the draft shows them', async () => {
  savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107', ON_CANVAS)]))
  const { result, db } = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED), HALL()]))
  eq([result.ok, result.written], [true, true])
  const stored = db.rows('intent_emissions')[0].intent_v2_json
  eq(stored.rooms.map((r) => [r.section_code, r.canvas]), [
    ['106', { approved: true, roomVersion: 'v31-r2', sheet_url: '/api/canvas/sheets/s26_room106_matrix_v2.png', spec: SIZES }],
    ['107', { approved: true, roomVersion: 'v31-r2', sheet_url: '/api/canvas/sheets/s26_room107_matrix_v2.png', spec: SIZES }],
    ['108', null],
  ])
  eq([result.v2.warnings.filter((w) => /canvas/.test(w)), stored.sha256_intent], [[], contractSha(stored)])
  needDraft()
  const { body } = await draftOf(createFakeDb(seedOf([KITCHEN(APPROVED), PANTRY(), HALL()])))
  eq(body.rooms.map((r) => [r.section_code, r.canvas && r.canvas.approved, r.canvas && r.canvas.roomVersion]), [['106', true, 'v31-r2'], ['107', true, 'v31-r2'], ['108', null, null]])
  eq([body.contract.rooms.map((r) => r.canvas && r.canvas.approved), body.canvas_state], [[true, true, null], { read: true, from: 'snapshot', why_not: null }])
})

test('foreign copy: a saved state that names ANOTHER project gives no record, and a warning says so', async () => {
  need()
  const entries = [engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107', ON_CANVAS)]
  const other = '52791d2e-4a72-45dc-bd79-8c539d5c4b2c'
  const foreign = engineState(entries, { project_id: other })
  for (const draft of [false, true]) {
    const got = lib.canvasProjection(ON_BOARD, foreign, { draft, stateRead: true, projectId: 'p1' })
    eq([got.byCode.size, got.project, got.warnings.length], [0, 'foreign', 1])
    ok(got.warnings[0].includes('another project') && got.warnings[0].includes(other) && got.warnings[0].includes('106 Kitchen') && got.warnings[0].includes('107 Pantry') && !got.warnings[0].includes('104'), got.warnings[0])
  }
  // a foreign copy is said also when no room of the board is approved yet (the draft would else show another house's sheets)
  const early = lib.canvasProjection([{ section_code: '106', name: 'Kitchen', review_state: 'confirmed' }], foreign, { draft: true, stateRead: true, projectId: 'p1' })
  eq([early.byCode.size, early.warnings.length, early.warnings[0].includes('another project')], [0, 1, true])
  // the same id in capitals or with blanks round it is the same project
  eq(lib.canvasProjection(ON_BOARD, engineState(entries, { project_id: ' P1 ' }), { projectId: 'p1' }).project, 'same')
  // a state that names no project cannot be compared: the sheets are taken, and a warning says that this was NOT checked
  const unnamed = lib.canvasProjection(ON_BOARD, engineState(entries, { project_id: undefined }), { projectId: 'p1' })
  eq([[...unnamed.byCode.keys()], unnamed.project, unnamed.warnings.length], [['106', '107'], 'not checked', 1])
  ok(unnamed.warnings[0].includes('not checked') && unnamed.warnings[0].includes('106') && unnamed.warnings[0].includes('107'), unnamed.warnings[0])
  // on the server (C4.6, changed; was: "the emission carries no sheet and says why; the lock itself is not held (the board's
  // approval decides it)"): a foreign copy is "could not look", so where the process asks the lock is REFUSED before anything
  // is written, and the reason names the other project
  savedState(foreign)
  const { result, db, writes } = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED)]))
  eq([result.ok, db.rows('intent_emissions').length, writes.length], [false, 0, 0])
  ok(result.errors.length === 1 && result.errors[0].includes('another project') && result.errors[0].includes(other) && result.errors[0].includes('106 Kitchen') && result.errors[0].includes('107 Pantry'), JSON.stringify(result.errors))
  // where the process does not ask, the old sentence holds: the emission carries no sheet of the foreign copy and says why
  const free = await press(emitSeed({ process: 'd2_to_d3', rooms: [houseRow(), KITCHEN(APPROVED), PANTRY(APPROVED)] }))
  eq([free.result.ok, free.result.written, free.db.rows('intent_emissions')[0].intent_v2_json.rooms.map((r) => r.canvas)], [true, true, [null, null]])
  ok(free.result.v2.warnings.some((w) => w.includes('another project') && w.includes('106 Kitchen')), JSON.stringify(free.result.v2.warnings))
  needDraft()
  const { body } = await draftOf(createFakeDb(seedOf([KITCHEN(APPROVED), PANTRY()])))
  eq([body.rooms.map((r) => r.canvas), body.contract.rooms.map((r) => r.canvas), body.canvas_state.read, body.canvas_state.from], [[null, null], [null, null], false, null])
  ok(/another project/.test(body.canvas_state.why_not) && body.warnings.some((w) => w.includes('another project')), JSON.stringify([body.canvas_state, body.warnings]))
  // (C4, D3) and the draft says that the lock would refuse, with the reason
  eq([body.approval.ready, /another project/.test(body.approval.problem || '')], [false, true])
})

test('sheet_url: two forms, a path of the app for a file name and the bare link for a full link, and neither ever carries a key', () => {
  need()
  eq([
    lib.sheetPath('s26_room106_107_kitchen_pantry_matrix_v2.png'),
    lib.sheetPath(STORAGE + 's26_a441_v31.png'),
    lib.sheetPath(STORAGE + 's26_a441_v31.png?token=SECRET&apikey=KEY#frag'),
    lib.sheetPath('https://storage.test/sign/a.png;jsessionid=SECRET'),
    lib.sheetPath('https://user:SECRET@storage.test/a.png'),
    lib.sheetPath('https://SECRET@storage.test/a.png'),
    lib.sheetPath('HTTPS://storage.test/a.png'),
    lib.sheetPath('https://'),
    lib.sheetPath('https:///a.png'),
    lib.sheetPath('room.png?token=SECRET'),
    lib.sheetPath('?token=SECRET'),
  ], [
    '/api/canvas/sheets/s26_room106_107_kitchen_pantry_matrix_v2.png',
    STORAGE + 's26_a441_v31.png',
    STORAGE + 's26_a441_v31.png',
    'https://storage.test/sign/a.png',
    '',
    '',
    'https://storage.test/a.png',
    '',
    '',
    '/api/canvas/sheets/room.png',
    '',
  ])
  // every answer is one of the two forms or empty, and none holds the secret
  for (const f of ['a.png', 'https://h.test/a.png?k=SECRET', 'http://h.test/a.png#SECRET', 'x/y z.png', 'https://SECRET:SECRET@h.test/a.png', 'a.png?SECRET']) {
    const got = lib.sheetPath(f)
    ok((got === '' || got.startsWith('/api/canvas/sheets/') || /^https?:\/\/[^/@?#;]+(\/[^?#;]*)?$/.test(got)) && !got.includes('SECRET'), f + ' -> ' + got)
  }
})

test('rule: the key of the process is read case-blind and without blanks round it', () => {
  need()
  eq([lib.approvalAsked({ key: 'D1_TO_D2' }).asked, lib.approvalAsked({ key: ' D1_to_D2 ' }).asked, lib.approvalAsked({ key: 'd1_to_d2x' }).asked, lib.approvalAsked({ key: undefined }).asked, lib.approvalAsked({ key: null }).asked, lib.approvalAsked({ key: 'CONSTRUCTOR' }).asked], [true, true, false, false, false, false])
  // the pack record still overrules, also for a key in capitals; and the gate then waits for the room
  eq(lib.approvalAsked({ key: 'D1_TO_D2' }, { pack_keys: { approval_before_lock: false } }).asked, false)
  const check = lib.approvalCheck([{ section_code: '106', name: 'Kitchen', needs_2d: true, review_state: 'confirmed' }], lib.approvalAsked({ key: 'D1_TO_D2', title: 'Draft 1 to Draft 2' }))
  eq([check.ready, lib.approvalReasons(check).length], [false, 1])
})

// (C4.7, changed) was: "beside a sheet: a room approved on the board with no approved sheet, in a contract where another room
// carries one, is emitted with canvas null, and the warning says what a reader of the canvas makes of it". Such a room is now
// refused BEFORE the lock, so the sentence BESIDE_A_SHEET (a refusal after the lock) is out of the pack: the constant, its use,
// CanvasRoom.needs_2d and this test of it.
test('C4.7 beside a sheet (changed): a room approved on the board with no approved sheet, in a project where another room carries one, is REFUSED before the lock; the sentence "Other rooms of this contract carry a canvas sheet" is gone from the pack', async () => {
  need()
  // 106 approved on the canvas; 107 approved on the board only (its sheet has no status: an approval of before the canvas);
  // 108 approved on the board, gets no 2D drawings
  savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107')]))
  const { result, db, sent, writes } = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED), HALL(APPROVED)]))
  eq([result.ok, db.rows('intent_emissions').length, db.rows('intent_projects')[0].emitted_version, sent.length, writes.length], [false, 0, 0, 0, 0])
  eq(result.errors.length, 1)
  ok(result.errors[0].includes('107 Pantry (agreed on the board, but the canvas shows its sheet with no status') && !result.errors[0].includes('106') && !result.errors[0].includes('108'), result.errors[0])
  eq(result.waitingApproval.map((w) => [w.section_code, w.reason]), [['107', 'sheet_not_approved']])
  // the constant is gone, and no file of the gate holds the sentence or its name
  eq([lib.BESIDE_A_SHEET, 'BESIDE_A_SHEET' in lib], [undefined, false])
  for (const file of ['lib/emit-approval-check.ts', 'lib/emit-core.ts', 'lib/draft-contract.ts', 'app/api/emit/route.ts', 'components/emit-process-steps.tsx']) {
    const source = readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8')
    ok(!source.includes('BESIDE_A_SHEET') && !source.includes('Other rooms of this contract carry a canvas sheet') && !/refuses (that room|those rooms) after the lock/.test(source), file + ' still holds the sentence')
  }
  // where the process does not ask, the room is emitted as before with canvas null and the warning names it; the warning no
  // longer speaks of other rooms or of a refusal after the lock
  const free = await press(emitSeed({ process: 'd2_to_d3', rooms: [houseRow(), KITCHEN(APPROVED), PANTRY(APPROVED), HALL(APPROVED)] }))
  eq([free.result.ok, free.result.written], [true, true])
  const stored = free.db.rows('intent_emissions')[0].intent_v2_json
  eq(stored.rooms.map((r) => [r.section_code, r.canvas ? r.canvas.approved : null, 'review_state' in r]), [['106', true, false], ['107', null, false], ['108', null, false]])
  eq(free.db.rows('intent_emissions')[0].intent_json.rooms.filter((r) => r.section_code !== 'HOUSE').map((r) => r.review_state), ['2d_approved', '2d_approved', '2d_approved'])
  const said = free.result.v2.warnings.filter((w) => /canvas/.test(w))
  eq(said.length, 1)
  ok(said[0].includes('107 Pantry') && said[0].includes('108 Hall') && !said[0].includes('106 Kitchen') && !/Other rooms of this contract|after the lock|refuses/.test(said[0]), said[0])
})

// ---- the Lock & Emit page: the process, who is waiting, and why the button is off ----

const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { ContractPackage } = await import('@/components/contract-package')
const steps = await import('@/components/emit-process-steps').catch(() => null)
const needSteps = () => ok(steps, 'src/components/emit-process-steps.tsx is not there')
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
// (C4) the saved state of these page cases holds an approved sheet of every room of the board, so the board's word decides as before
const checkOf = (rooms, process = D1D2) => lib.approvalCheck(rooms, lib.approvalAsked(process), lookOf(...rooms.map((r) => sheet(r.section_code))))
const stepsHtml = (approval, extra = {}) =>
  renderToStaticMarkup(createElement(steps.EmitProcessSteps, { projectId: 'p1', processTitle: 'Draft 1 to Draft 2', approval, board: { total: 3, unreviewed: 0 }, lock: { emittedVersion: 0, holdsBoard: false }, ...extra }))
const BOARD = [
  { section_code: '106', name: 'Kitchen', needs_2d: true, review_state: 'confirmed' },
  { section_code: '107', name: 'Pantry & <b>', needs_2d: true, review_state: 'unreviewed' },
  { section_code: '110', name: 'Closet', needs_2d: true, review_state: '2d_approved' },
  { section_code: '108', name: 'Hall', needs_2d: false, review_state: 'confirmed' },
]

test('page: the process reads board, canvas review, lock, build, with the count of rooms approved and waiting', () => {
  need(); needSteps()
  const html = stepsHtml(checkOf(BOARD))
  const labels = [...html.matchAll(/<span class="font-medium">([\s\S]*?)<\/span>/g)].map((m) => text(m[1]))
  eq(labels, ['1. Board', '2. Canvas review', '3. Lock & Emit', '4. Build'])
  eq([...html.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]), ['done', 'now', 'later', 'later'])
  ok(text(html).includes('1 of 3 approved, 2 waiting'), text(html))
  ok(text(html).includes('no approval inside the run'), text(html))
})

test('page: each waiting room is named, with a link to the project\'s Designer Canvas; an approved room and a "no 2D" room are not listed', () => {
  need(); needSteps()
  const html = stepsHtml(checkOf(BOARD))
  const links = [...html.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], text(m[2])])
  eq(links, [['/projects/p1/canvas?room=106', '106 Kitchen (reviewed, not approved)'], ['/projects/p1/canvas?room=107', '107 Pantry & <b> (not reviewed yet)'].map((s) => s.replace('<b>', '&lt;b&gt;'))])
  ok(html.includes('data-approval-waiting') && !html.includes('data-approval-ready') && !html.includes('<b>'), 'a room name is text, never markup')
  ok(text(html).includes('2 rooms that need 2D drawings are waiting for approval on the Designer Canvas (1 of 3 approved)'), text(html))
})

test('page: with every room approved it says so, and the lock is the step that is next', () => {
  need(); needSteps()
  const html = stepsHtml(checkOf(BOARD.map((r) => ({ ...r, review_state: r.needs_2d ? '2d_approved' : r.review_state }))))
  eq([...html.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]), ['done', 'done', 'now', 'later'])
  ok(html.includes('data-approval-ready') && !html.includes('<a ') && text(html).includes('All 3 rooms that need 2D drawings are approved'), text(html))
  const emitted = stepsHtml(checkOf(BOARD.map((r) => ({ ...r, review_state: '2d_approved' }))), { lock: { emittedVersion: 4, holdsBoard: true } })
  eq([...emitted.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]), ['done', 'done', 'done', 'now'])
  ok(text(emitted).includes('v4 holds this board'), text(emitted))
})

test('page: a process that does not ask says that canvas approval is not asked, and names no room', () => {
  need(); needSteps()
  const html = stepsHtml(checkOf(BOARD, { key: 'd1_build', title: 'Draft 1 core set' }), { processTitle: 'Draft 1 core set' })
  ok(html.includes('data-approval-not-asked') && !html.includes('<a ') && text(html).includes('not asked for Draft 1 core set'), text(html))
})

test('page: the Lock & Emit button is off and the reason, with the rooms, is written under it', () => {
  need()
  const reasons = lib.approvalReasons(checkOf(BOARD), { pressed: false })
  const render = (refusals) =>
    renderToStaticMarkup(
      createElement(ContractPackage, {
        projectId: 'p1', processKey: 'd1_to_d2', processTitle: 'Draft 1 to Draft 2', emit: () => {}, switchProcess: () => {}, cards: [], builders: [], defaults: null,
        rooms: BOARD.map((r) => ({ section_code: r.section_code, name: r.name, review_state: r.review_state, blocking: 0 })),
        gatesPass: true, gateCounts: null, current: null, nextVersion: 1, gates: null, quickApprove: null, warnings: null, footer: null, refusals,
        pack: { pack_version: 1, pack_keys: PROCESSES.find((p) => p.key === 'd1_to_d2').pack_keys },
      }),
    )
  const button = (html) => {
    const tags = [...html.matchAll(/<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0])
    const found = tags.find((t) => /Lock &amp; Emit|Cannot lock/.test(t))
    ok(found, 'no Lock & Emit button in the page:\n' + tags.join('\n'))
    return { disabled: /\sdisabled(=| |>)/.test(found), text: text(found) }
  }
  const off = render(reasons)
  eq([button(off).disabled, /Cannot lock yet/.test(button(off).text)], [true, true])
  const box = text((off.match(/<div[^>]*data-refusals[\s\S]*?<\/div>\s*<\/div>/) || [off])[0])
  ok(box.includes('106 Kitchen') && box.includes('107 Pantry') && box.includes('not approved on the Designer Canvas') && !box.includes('Nothing was emitted'), box)
  eq(button(render([])).disabled, false)
})

// ---- addendum C4 (18 December 2026): the lock is refused until every asked room's sheet is approved ON THE CANVAS ----
// Mitch's ruling of 18 December 2026, 11:12 AM Central. The states are built on the shape of the engine's real one
// (engineEntry / engineState above) on the server, and with the short sheet() for the pure function.

const needC4 = () => {
  need()
  ok(typeof lib.canvasApproved === 'function' && typeof lib.canvasLook === 'function' && typeof lib.whyWaiting === 'function', 'C4 is not built: src/lib/emit-approval-check.ts has no canvasApproved / canvasLook / whyWaiting')
}
const ASKED = () => lib.approvalAsked(D1D2)
const board = (code, name, review_state = '2d_approved', needs_2d = true) => ({ section_code: String(code), name, needs_2d, review_state })
const BATH = (extra = {}) => roomRow(109, { name: 'Bath', needs_2d: true, ...extra })
const CLOSET = (extra = {}) => roomRow(110, { name: 'Closet', needs_2d: true, ...extra })
/** what a refusal must leave untouched: no emission, no version, the project unlocked, no notice, no write, no copy of the canvas state saved */
const nothingWritten = ({ db, sent, writes }) => [db.rows('intent_emissions').length, db.rows('intent_projects')[0].emitted_version, db.rows('intent_projects')[0].status, sent.length, writes.length, (globalThis.__codieMatrixSnapshots || []).length]
const NOTHING = [0, 0, 'draft', 0, 0, 0]
const linksOf = (html) => [...html.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], text(m[2])])
const OTHER_PROJECT = '52791d2e-4a72-45dc-bd79-8c539d5c4b2c'

test('C4.1 rule: a room agreed on the board only (2d_approved, no canvas record) is NOT approved: it waits, and the words say that the canvas holds no sheet of it', () => {
  need()
  const check = lib.approvalCheck([board(106, 'Kitchen')], ASKED(), lookOf())
  eq([check.ready, check.needed, check.approved, check.waiting.map((w) => [w.section_code, w.reason, w.says])], [false, 1, 0, [['106', 'no_sheet', 'agreed on the board, but the canvas holds no sheet of it']]])
  const line = lib.approvalReasons(check)
  eq(line.length, 1)
  ok(line[0].includes('106 Kitchen (agreed on the board, but the canvas holds no sheet of it)') && line[0].includes('needs its own sheet approved on the canvas') && line[0].includes('0 of 1 approved'), line[0])
  // approved on the board AND on the canvas: it passes, and nothing is said
  const both = lib.approvalCheck([board(106, 'Kitchen')], ASKED(), lookOf(sheet(106)))
  eq([both.ready, both.approved, both.waiting, both.problem, lib.approvalReasons(both)], [true, 1, [], null, []])
})

test('C4.1 server: Lock & Emit refuses a room agreed on the board whose sheet the canvas does not hold, names it, and writes nothing; with its sheet approved on the canvas the same room is locked', async () => {
  // the engine's state as it really is: sheets of the house and of other rooms, none of room 106
  savedState(engineState([]))
  const refused = await press(seedOf([KITCHEN(APPROVED), HALL()]))
  eq([refused.result.ok, ...nothingWritten(refused)], [false, ...NOTHING])
  eq(refused.result.errors.length, 1)
  ok(refused.result.errors[0].includes('106 Kitchen (agreed on the board, but the canvas holds no sheet of it)') && refused.result.errors[0].includes('not approved on the Designer Canvas') && refused.result.errors[0].includes('Nothing was emitted'), refused.result.errors[0])
  savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS)]))
  const locked = await press(seedOf([KITCHEN(APPROVED), HALL()]))
  eq([locked.result.ok, locked.result.written, locked.db.rows('intent_emissions').length, locked.db.rows('intent_projects')[0].status], [true, true, 1, 'locked'])
})

test('C4.1 words: the cases are told apart, because the cure differs: agreed on the board with no sheet on the canvas; the canvas shows its sheet as <status>; not reviewed; reviewed, not approved', () => {
  need()
  const rooms = [board(106, 'Kitchen'), board(107, 'Pantry'), board(109, 'Bath', 'confirmed'), board(110, 'Closet', 'unreviewed'), board(111, 'Mud Room'), board(112, 'Office')]
  const check = lib.approvalCheck(rooms, ASKED(), lookOf(sheet(107, 'draft'), sheet(111, 'x', { status: undefined }), sheet(112)))
  eq(check.waiting.map(lib.waitingLabel), [
    '106 Kitchen (agreed on the board, but the canvas holds no sheet of it)',
    '107 Pantry (agreed on the board, but the canvas shows its sheet as "draft", not as approved)',
    '109 Bath (reviewed, not approved)',
    '110 Closet (not reviewed yet)',
    '111 Mud Room (agreed on the board, but the canvas shows its sheet with no status, so not as approved)',
  ])
  eq([check.waiting.map((w) => w.reason), check.needed, check.approved, check.ready], [['no_sheet', 'sheet_not_approved', 'board', 'board', 'sheet_not_approved'], 6, 1, false])
  const line = lib.approvalReasons(check)[0]
  for (const w of check.waiting) ok(line.includes(lib.waitingLabel(w)), 'the one line names ' + w.section_code + ': ' + line)
})

test('C4.2 rule: there is no condition "where another room carries a sheet": a project with no approved sheet at all is refused for every asked room, a project with some for all the others', () => {
  need()
  const rooms = [board(106, 'Kitchen'), board(107, 'Pantry'), board(109, 'Bath')]
  const of = (...entries) => { const c = lib.approvalCheck(rooms, ASKED(), lookOf(...entries)); return [c.ready, c.approved, c.waiting.map((w) => w.section_code)] }
  eq(of(), [false, 0, ['106', '107', '109']])
  eq(of(sheet(106, 'draft'), sheet(107, 'updated'), sheet(109, 'frozen')), [false, 0, ['106', '107', '109']])
  eq(of(sheet(106)), [false, 1, ['107', '109']])
  eq(of(sheet(106), sheet(107)), [false, 2, ['109']])
  eq(of(sheet(106), sheet(107), sheet(109)), [true, 3, []])
})

test('C4.2 server: with no approved sheet in the whole saved state every asked room is refused; with one room approved on the canvas the others are refused all the same, and only they are named', async () => {
  // the real state of 18 December: the entries of the rooms carry no status at all
  savedState(engineState([engineEntry('106', 'RM 106'), engineEntry('107', 'RM 107')]))
  const none = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED), HALL()]))
  eq([none.result.ok, ...nothingWritten(none)], [false, ...NOTHING])
  eq(none.result.waitingApproval.map((w) => [w.section_code, w.reason]), [['106', 'sheet_not_approved'], ['107', 'sheet_not_approved']])
  savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107')]))
  const one = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED), HALL()]))
  eq([one.result.ok, ...nothingWritten(one)], [false, ...NOTHING])
  eq(one.result.waitingApproval.map((w) => w.section_code), ['107'])
  ok(one.result.errors.length === 1 && one.result.errors[0].includes('107 Pantry') && !one.result.errors[0].includes('106') && one.result.errors[0].includes('1 of 2 approved'), JSON.stringify(one.result.errors))
})

test('C4.3 rule: ONE function decides on a canvas record, and only approved === true is an approval: "false", "False", "true", null, 0, 1, "no", [], {}, an empty record, a missing key and no record at all are not', () => {
  needC4()
  const VALUES = ['false', 'False', 'true', 'TRUE', 'approved', 'yes', 'no', '', null, undefined, 0, 1, [], [true], {}, { approved: true }, Number.NaN]
  eq(VALUES.map((v) => lib.canvasApproved({ approved: v, roomVersion: 'v23', sheet_url: '/api/canvas/sheets/a.png', spec: {} })), VALUES.map(() => false))
  // an empty record, a record without the key, no record at all, and things that are no record
  const RECORDS = [{}, { roomVersion: 'v23', sheet_url: '/api/canvas/sheets/a.png', spec: {} }, { Approved: true }, null, undefined, 'approved', true, 1, [], [{ approved: true }], Object.assign([], { approved: true })]
  eq(RECORDS.map((r) => lib.canvasApproved(r)), RECORDS.map(() => false))
  eq([lib.canvasApproved({ approved: true }), lib.canvasApproved(lib.canvasRecordOf(sheet(106))), lib.canvasApproved(lib.canvasRecordOf(sheet(106, 'draft'))), lib.canvasApproved(lib.canvasRecordOf(undefined))], [true, true, false, false])
  // the gate and the contract both go through it: the source names no other test of a record's approval
  const source = readFileSync(new URL('../../src/lib/emit-approval-check.ts', import.meta.url), 'utf8')
  eq([(source.match(/\.approved === true/g) || []).length, /record\.approved\b(?! === true)/.test(source), /record && record\.approved/.test(source)], [1, false, false])
})

test('C4.3 saved state: a status that is not exactly the word "approved" ("Approved", " approved ", true, 1, a list, an object, no status) gives approved false, never true, and the gate says how the canvas shows the sheet', () => {
  needC4()
  const STATUSES = ['Approved', 'APPROVED', ' approved ', 'approved ', 'approved\n', 'approve', true, 1, ['approved'], { approved: true }, null, undefined, '', 'draft', 'frozen', 'updated', 'false']
  eq(STATUSES.map((s) => lib.canvasRecordOf(sheet(106, 'x', { status: s })).approved), STATUSES.map(() => false))
  eq([lib.canvasRecordOf({ id: '106', sheetFile: 'a.png' }).approved, lib.canvasRecordOf(sheet(106, 'approved')).approved], [false, true])
  const gate = (s) => lib.approvalCheck([board(106, 'Kitchen')], ASKED(), lookOf(sheet(106, 'x', { status: s })))
  eq(STATUSES.map((s) => [gate(s).ready, gate(s).approved, gate(s).waiting.map((w) => w.reason).join()]), STATUSES.map(() => [false, 0, 'sheet_not_approved']))
  eq([gate('Approved'), gate(' approved '), gate(true), gate(['approved']), gate(undefined)].map((c) => c.waiting[0].says), [
    'agreed on the board, but the canvas shows its sheet as "Approved", not as approved',
    'agreed on the board, but the canvas shows its sheet as " approved ", not as approved',
    'agreed on the board, but the canvas shows its sheet with a status that is not the word "approved"',
    'agreed on the board, but the canvas shows its sheet with a status that is not the word "approved"',
    'agreed on the board, but the canvas shows its sheet with no status, so not as approved',
  ])
  eq(gate('approved').ready, true)
})

test('C4.3 server: a saved sheet whose status is "Approved", " approved ", true, 1, a list or an object does not open the lock', async () => {
  for (const status of ['Approved', ' approved ', true, 1, ['approved'], { approved: true }]) {
    savedState(engineState([engineEntry('106', 'RM 106', { ...ON_CANVAS, status })]))
    const got = await press(seedOf([KITCHEN(APPROVED)]))
    eq([JSON.stringify(status), got.result.ok, ...nothingWritten(got)], [JSON.stringify(status), false, ...NOTHING])
    eq(got.result.waitingApproval.map((w) => [w.section_code, w.reason]), [['106', 'sheet_not_approved']])
  }
})

test('C4.4 rule: a room with needs_2d false is not asked: it never waits and its missing sheet never refuses, whatever the board and the saved state say; with no asked room there is nothing to look for', () => {
  need()
  const hall = (state) => board(108, 'Hall', state, false)
  const looks = [undefined, null, lookOf(), lookOf(sheet(108, 'draft')), lib.canvasLook && lib.canvasLook(null, 'p1'), lib.canvasLook && lib.canvasLook({ project_id: 'another', rooms: [] }, 'p1')]
  for (const look of looks) {
    for (const state of ['2d_approved', 'confirmed']) {
      const check = lib.approvalCheck([hall(state)], ASKED(), look)
      eq([check.asked, check.needed, check.waiting, check.ready, check.problem === null, lib.approvalReasons(check)], [true, 0, [], true, true, []])
    }
  }
  // beside an asked room it changes nothing: only the asked room is counted and looked for
  const mixed = lib.approvalCheck([hall('2d_approved'), board(106, 'Kitchen')], ASKED(), lookOf(sheet(106)))
  eq([mixed.needed, mixed.approved, mixed.ready, mixed.waiting], [1, 1, true, []])
})

test('C4.4 server: a room marked "no 2D" never waits and its missing sheet never refuses; with no asked room the saved state is not even read by the gate', async () => {
  nothingSaved()
  globalThis.__codieMatrixReads = []
  const alone = await press(seedOf([HALL()]))
  eq([alone.result.ok, alone.result.written, globalThis.__codieMatrixReads.length], [true, true, 0])
  // approved on the board, no sheet, beside an asked room approved on both: locked; the "no 2D" room is emitted with canvas null
  saved(sheet(106))
  const { result, db } = await press(seedOf([KITCHEN(APPROVED), HALL(APPROVED)]))
  eq([result.ok, result.written], [true, true])
  eq(db.rows('intent_emissions')[0].intent_v2_json.rooms.map((r) => [r.section_code, r.needs_2d, r.canvas && r.canvas.approved]), [['106', true, true], ['108', false, null]])
})

test('C4.5 server: the refusal comes BEFORE the lock, in a press, with "again" and in a dry run: the saved state is read once, nothing is written, and the answer names EVERY waiting room with its reason and the canvas', async () => {
  savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107', { status: 'draft' })]))
  for (const opts of [{}, { again: true }, { dryRun: true }]) {
    globalThis.__codieMatrixReads = []
    globalThis.__codieMatrixSnapshots = []
    const got = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED), BATH(APPROVED), CLOSET(), HALL()]), opts)
    eq([got.result.ok, ...nothingWritten(got)], [false, ...NOTHING])
    eq(globalThis.__codieMatrixReads, ['p1'])
    eq(got.result.errors.length, 1)
    eq(got.result.waitingApproval.map((w) => [w.section_code, w.name, w.review_state, w.reason]), [['107', 'Pantry', '2d_approved', 'sheet_not_approved'], ['109', 'Bath', '2d_approved', 'no_sheet'], ['110', 'Closet', 'confirmed', 'board']])
    const line = got.result.errors[0]
    for (const w of got.result.waitingApproval) ok(line.includes(lib.waitingLabel(w)), 'the line names ' + w.section_code + ' with its reason: ' + line)
    ok(!line.includes('106') && !line.includes('108') && line.includes('Open the Designer Canvas (/projects/p1/canvas)') && line.includes('approve the sheet of each room') && line.includes('1 of 4 approved') && !line.includes(' · '), line)
  }
})

test('C4.5 route: POST /api/emit answers 422 and has written nothing; "waiting_approval" keeps its old fields and carries the reason, the words and the canvas path of every waiting room', async () => {
  needSteps()
  savedState(engineState([engineEntry('107', 'RM 107', { status: 'updated' })]))
  const db = createFakeDb(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED), HALL()]))
  selectDb(db)
  const restore = setEnv({ EMIT_SECRET: 'emit-secret', SUPABASE_SERVICE_ROLE_KEY: 'service-key', NEXT_PUBLIC_SUPABASE_URL: 'https://db.test', PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: null })
  try {
    const post = (body) => emitRoute.POST(new Request('http://test.local/api/emit', { method: 'POST', headers: { 'x-emit-secret': 'emit-secret', 'content-type': 'application/json' }, body: JSON.stringify(body) }))
    for (const body of [{ project_id: 'p1' }, { project_id: 'p1', dry_run: true }, { project_id: 'p1', again: true, force: true, approved: true, waiting_approval: [] }]) {
      const res = await post(body)
      const answer = await jsonOf(res)
      eq([res.status, answer.ok], [422, false])
      eq(answer.waiting_approval, [
        { section_code: '106', name: 'Kitchen', review_state: '2d_approved', reason: 'no_sheet', says: 'agreed on the board, but the canvas holds no sheet of it', canvas_path: '/projects/p1/canvas?room=106' },
        { section_code: '107', name: 'Pantry', review_state: '2d_approved', reason: 'sheet_not_approved', says: 'agreed on the board, but the canvas shows its sheet as "updated", not as approved', canvas_path: '/projects/p1/canvas?room=107' },
      ])
      // the path is the link the Lock & Emit page gives
      eq(answer.waiting_approval.map((w) => w.canvas_path), ['106', '107'].map((code) => steps.canvasHref('p1', code)))
      eq(['approval_problem' in answer, answer.errors.length, answer.errors[0].includes('106 Kitchen') && answer.errors[0].includes('107 Pantry')], [false, 1, true])
    }
    eq([db.rows('intent_emissions').length, db.rows('intent_projects')[0].emitted_version, db.state.calls.filter((c) => c.op !== 'select').length], [0, 0, 0])
  } finally {
    restore()
  }
})

test('C4.5 page: the Lock & Emit page shows the same rooms as waiting on the canvas, each with its reason and its link to the Designer Canvas', () => {
  need(); needSteps()
  const rooms = [board(106, 'Kitchen'), board(107, 'Pantry'), board(109, 'Bath', 'confirmed'), board(110, 'Closet'), board(108, 'Hall', '2d_approved', false)]
  const check = lib.approvalCheck(rooms, ASKED(), lookOf(sheet(107, 'draft'), sheet(110)))
  const html = stepsHtml(check)
  eq(linksOf(html), [
    ['/projects/p1/canvas?room=106', '106 Kitchen (agreed on the board, but the canvas holds no sheet of it)'],
    ['/projects/p1/canvas?room=107', '107 Pantry (agreed on the board, but the canvas shows its sheet as "draft", not as approved)'],
    ['/projects/p1/canvas?room=109', '109 Bath (reviewed, not approved)'],
  ])
  eq([...html.matchAll(/data-waiting-reason="([a-z_]+)"/g)].map((m) => m[1]), ['no_sheet', 'sheet_not_approved', 'board'])
  ok(html.includes('data-approval-waiting') && !html.includes('data-approval-ready') && !html.includes('data-approval-not-looked'), html)
  ok(text(html).includes('3 rooms that need 2D drawings are waiting for approval on the Designer Canvas (1 of 4 approved)') && text(html).includes('An agreement on the board alone is not enough'), text(html))
  eq([...html.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]), ['done', 'now', 'later', 'later'])
  // the reason under the button (the page's own line, before a press) names the same rooms with the same words
  const line = lib.approvalReasons(check, { pressed: false, canvasPath: '/projects/p1/canvas' })[0]
  for (const [, label] of linksOf(html)) ok(line.includes(label), label + ' is not in: ' + line)
  ok(!line.includes('Nothing was emitted'), line)
})

test('C4.5 page: the page reads the saved canvas state itself and hands it to the same check as the server (the source of page.tsx and of emit-core.ts)', () => {
  const source = (file) => readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8')
  for (const file of ['app/(app)/projects/[id]/emit/page.tsx', 'lib/emit-core.ts']) {
    const s = source(file)
    ok(/await hydrateMatrix\((id|projectId)\)/.test(s), file + ' does not read the saved canvas state')
    ok(/approvalCheck\(approvalRooms, approvalAsks, \w+ \? canvasLook\(/.test(s), file + ' does not hand the look at the saved canvas state to approvalCheck')
  }
  ok(/^import \{ hydrateMatrix \} from '@\/lib\/canvas-matrix'$/m.test(source('app/(app)/projects/[id]/emit/page.tsx')), 'the page does not import hydrateMatrix')
})

test('C4.6 rule: "could not look" is an ERROR, never a pass: no saved state, a foreign copy, a state that is no object or holds no list of rooms, an entry that is no object, and no look at all', () => {
  needC4()
  const rooms = [board(106, 'Kitchen'), board(107, 'Pantry', 'confirmed'), board(108, 'Hall', '2d_approved', false)]
  const entries = [sheet(106), sheet(107)]
  const LOOKS = {
    'no saved state (null)': lib.canvasLook(null, 'p1'),
    'no saved state (nothing)': lib.canvasLook(undefined, 'p1'),
    'a foreign copy': lib.canvasLook({ project_id: 'another-project', rooms: entries }, 'p1'),
    'a state that is a word': lib.canvasLook('approved', 'p1'),
    'a state that is a number': lib.canvasLook(7, 'p1'),
    'a state that is true': lib.canvasLook(true, 'p1'),
    'a state that is a list': lib.canvasLook(entries, 'p1'),
    'a state with no list of rooms': lib.canvasLook({ project_id: 'p1' }, 'p1'),
    'a state whose rooms are no list': lib.canvasLook({ project_id: 'p1', rooms: { 106: sheet(106) } }, 'p1'),
    'an entry that is null': lib.canvasLook({ project_id: 'p1', rooms: [sheet(106), null] }, 'p1'),
    'an entry that is a word': lib.canvasLook({ project_id: 'p1', rooms: ['106', sheet(106)] }, 'p1'),
    'an entry that is a list': lib.canvasLook({ project_id: 'p1', rooms: [sheet(106), [sheet(107)]] }, 'p1'),
    'no look handed in': undefined,
    'a null handed in': null,
  }
  for (const [name, look] of Object.entries(LOOKS)) {
    if (look) eq([name, look.ok, look.entries.size, /could not be looked at/.test(look.problem)], [name, false, 0, true])
    const check = lib.approvalCheck(rooms, ASKED(), look)
    eq([name, check.ready, check.approved, check.waiting.map((w) => [w.section_code, w.reason]), typeof check.problem], [name, false, 0, [['106', 'not_looked'], ['107', 'board']], 'string'])
    const line = lib.approvalReasons(check)
    ok(line.length === 1 && line[0].includes(check.problem) && line[0].includes('106 Kitchen (agreed on the board; its sheet on the canvas could not be looked at)') && line[0].includes('Open the Designer Canvas') && line[0].includes('saves the canvas state') && !line[0].includes(' · '), name + ': ' + line[0])
  }
  ok(LOOKS['a foreign copy'].problem.includes('another project') && LOOKS['a foreign copy'].problem.includes('another-project') && LOOKS['a foreign copy'].project === 'foreign', LOOKS['a foreign copy'].problem)
  ok(LOOKS['no saved state (null)'].problem.includes('no saved copy') && LOOKS['a state that is a list'].problem.includes('list of rooms') && /entry 2 of the 2 /.test(LOOKS['an entry that is null'].problem) && /entry 1 of the 2 /.test(LOOKS['an entry that is a word'].problem), JSON.stringify(Object.values(LOOKS).map((l) => l && l.problem)))
  // a room the state names twice: the record of THAT room cannot be read, so it waits; the other rooms are looked at as usual
  const twice = lib.approvalCheck([board(106, 'Kitchen'), board(107, 'Pantry')], ASKED(), lookOf(sheet(106), sheet(106), sheet(107)))
  eq([twice.ready, twice.problem, twice.waiting.map((w) => [w.section_code, w.reason])], [false, null, [['106', 'named_twice']]])
  ok(twice.waiting[0].says.includes('names it twice'), twice.waiting[0].says)
  // a look that worked
  const good = lib.canvasLook({ project_id: ' P1 ', rooms: entries }, 'p1')
  eq([good.ok, good.problem, good.project, [...good.entries.keys()]], [true, '', 'same', ['106', '107']])
  // no asked room: nothing to look for, so a failed look is no error
  for (const look of Object.values(LOOKS)) {
    const check = lib.approvalCheck([board(108, 'Hall', '2d_approved', false)], ASKED(), look)
    eq([check.ready, check.problem, lib.approvalReasons(check)], [true, null, []])
  }
})

test('C4.6 server: no saved state, a foreign copy and a state that cannot be read each REFUSE the lock before anything is written (press and dry run), and the reason says what could not be looked at and what to do', async () => {
  const STATES = [
    ['no saved state', undefined, 'no saved copy'],
    ['a foreign copy', engineState([engineEntry('106', 'RM 106', ON_CANVAS)], { project_id: OTHER_PROJECT }), OTHER_PROJECT],
    ['a state with no list of rooms', { project: 'Project S-26', project_id: 'p1' }, 'list of rooms'],
    ['a state whose rooms are a word', { project_id: 'p1', rooms: 'x' }, 'list of rooms'],
    ['a state that is a list', [engineEntry('106', 'RM 106', ON_CANVAS)], 'list of rooms'],
    ['an entry that is no object', engineState([engineEntry('106', 'RM 106', ON_CANVAS), null]), 'is not a record'],
  ]
  for (const [name, state, words] of STATES) {
    if (state === undefined) nothingSaved()
    else savedState(state)
    for (const opts of [{}, { dryRun: true }]) {
      globalThis.__codieMatrixSnapshots = []
      const got = await press(seedOf([KITCHEN(APPROVED), PANTRY(), HALL()]), opts)
      eq([name, got.result.ok, ...nothingWritten(got)], [name, false, ...NOTHING])
      eq([name, got.result.errors.length], [name, 1])
      const problem = got.result.approvalProblem
      ok(typeof problem === 'string' && problem.includes('could not be looked at') && problem.includes(words), name + ': ' + problem)
      const line = got.result.errors[0]
      ok(line.includes(problem) && line.includes('106 Kitchen') && line.includes('107 Pantry') && !line.includes('108') && line.includes('Open the Designer Canvas (/projects/p1/canvas), approve the sheet of each room there') && line.includes('saves the canvas state'), name + ': ' + line)
      eq([name, got.result.waitingApproval.map((w) => [w.section_code, w.reason])], [name, [['106', 'not_looked'], ['107', 'board']]])
    }
  }
  // a room the state names twice: its record cannot be read; it is refused, the room beside it is not named
  savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('106', 'RM 106 B', ON_CANVAS), engineEntry('107', 'RM 107', ON_CANVAS)]))
  const twice = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED)]))
  eq([twice.result.ok, ...nothingWritten(twice)], [false, ...NOTHING])
  eq([twice.result.waitingApproval.map((w) => [w.section_code, w.reason]), 'approvalProblem' in twice.result], [[['106', 'named_twice']], false])
  ok(twice.result.errors[0].includes('106 Kitchen') && twice.result.errors[0].includes('names it twice') && !twice.result.errors[0].includes('107'), twice.result.errors[0])
  // with NO asked room there is nothing to look for: the lock goes on as before, whatever the saved state is
  for (const [name, state] of STATES) {
    if (state === undefined) nothingSaved()
    else savedState(state)
    const free = await press(seedOf([HALL(APPROVED)]))
    eq([name, free.result.ok, free.result.written], [name, true, true])
  }
})

test('C4.6 route and draft: POST /api/emit carries "approval_problem" in its 422 answer; the draft is still answered (a read), and says not ready with the same reason and the same waiting rooms', async () => {
  needDraft()
  nothingSaved()
  const db = createFakeDb(seedOf([KITCHEN(APPROVED), PANTRY(), HALL()]))
  selectDb(db)
  const restore = setEnv({ EMIT_SECRET: 'emit-secret', SUPABASE_SERVICE_ROLE_KEY: 'service-key', NEXT_PUBLIC_SUPABASE_URL: 'https://db.test', PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: null })
  let answer
  try {
    const res = await emitRoute.POST(new Request('http://test.local/api/emit', { method: 'POST', headers: { 'x-emit-secret': 'emit-secret', 'content-type': 'application/json' }, body: JSON.stringify({ project_id: 'p1' }) }))
    answer = await jsonOf(res)
    eq([res.status, answer.ok, typeof answer.approval_problem, db.rows('intent_emissions').length], [422, false, 'string', 0])
    ok(answer.approval_problem.includes('could not be looked at') && answer.errors.length === 1 && answer.errors[0].includes(answer.approval_problem), JSON.stringify(answer))
    eq(answer.waiting_approval.map((w) => [w.section_code, w.review_state, w.reason, w.canvas_path]), [['106', '2d_approved', 'not_looked', '/projects/p1/canvas?room=106'], ['107', 'confirmed', 'board', '/projects/p1/canvas?room=107']])
  } finally {
    restore()
  }
  const { status, body } = await draftOf(createFakeDb(seedOf([KITCHEN(APPROVED), PANTRY(), HALL()])))
  eq([status, body.ok, body.approval.ready, body.approval.approved, body.approval.problem], [200, true, false, 0, answer.approval_problem])
  eq(body.approval.waiting, answer.waiting_approval.map(({ canvas_path, ...w }) => w))
  eq([body.rooms.map((r) => [r.section_code, r.asked, r.approved]), body.canvas_state.read], [[['106', true, false], ['107', true, false], ['108', false, false]], false])
})

test('C4.6 page: a saved canvas state that could not be looked at is shown as an error, and every asked room is listed as waiting with its link', () => {
  needC4(); needSteps()
  const rooms = [board(106, 'Kitchen'), board(107, 'Pantry', 'confirmed'), board(108, 'Hall', '2d_approved', false)]
  for (const look of [lib.canvasLook(null, 'p1'), lib.canvasLook({ project_id: OTHER_PROJECT, rooms: [sheet(106)] }, 'p1')]) {
    const check = lib.approvalCheck(rooms, ASKED(), look)
    const html = stepsHtml(check)
    ok(html.includes('data-approval-not-looked') && html.includes('data-approval-waiting') && !html.includes('data-approval-ready'), html)
    ok(text(html).includes(check.problem) && text(html).includes('This is an error, not a pass'), text(html))
    eq(linksOf(html), [['/projects/p1/canvas?room=106', '106 Kitchen (agreed on the board; its sheet on the canvas could not be looked at)'], ['/projects/p1/canvas?room=107', '107 Pantry (reviewed, not approved)']])
    eq([...html.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]), ['done', 'now', 'later', 'later'])
  }
})

test('C4.7 the sentence is out: the pack exports no BESIDE_A_SHEET, a room handed to canvasProjection needs no needs_2d, and no warning speaks of a refusal after the lock', () => {
  needC4()
  eq('BESIDE_A_SHEET' in lib, false)
  // 106 carries a sheet, 107 is approved on the board only: the warning names 107 and stops there, with or without needs_2d on the rooms
  const state = engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107')])
  const plain = lib.canvasProjection(ON_BOARD.slice(0, 2), state, { projectId: 'p1' })
  const withNeeds = lib.canvasProjection(ON_BOARD.slice(0, 2).map((r) => ({ ...r, needs_2d: true })), state, { projectId: 'p1' })
  eq([plain.warnings.length, [...plain.byCode.keys()], withNeeds.warnings], [1, ['106'], plain.warnings])
  ok(plain.warnings[0].includes('107 Pantry') && plain.warnings[0].endsWith('Blueprint gets no sheet version, link or sizes for it.') && !/Other rooms|after the lock|refuses/.test(plain.warnings[0]), plain.warnings[0])
})

test('C4 D1: the board still counts too: a sheet approved on the canvas does not pass a room the board does not call 2d_approved (an unlock); and after a lock that passed, every asked room of the emitted contract carries a canvas record with approved true', async () => {
  need()
  const unlocked = lib.approvalCheck([board(106, 'Kitchen', 'confirmed')], ASKED(), lookOf(sheet(106)))
  eq([unlocked.ready, unlocked.waiting.map((w) => [w.reason, w.says])], [false, [['board', 'reviewed, not approved']]])
  savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107', ON_CANVAS), engineEntry('109', 'RM 109', ON_CANVAS)]))
  const held = await press(seedOf([KITCHEN(), PANTRY(APPROVED)]))
  eq([held.result.ok, ...nothingWritten(held)], [false, ...NOTHING])
  eq(held.result.waitingApproval.map((w) => [w.section_code, w.reason]), [['106', 'board']])
  // every asked room approved on both: locked, and each of them carries its record
  const { result, db } = await press(seedOf([KITCHEN(APPROVED), PANTRY(APPROVED), BATH(APPROVED), HALL(APPROVED)]))
  eq([result.ok, result.written], [true, true])
  const stored = db.rows('intent_emissions')[0].intent_v2_json
  eq(stored.rooms.map((r) => [r.section_code, r.needs_2d, r.canvas ? r.canvas.approved : null]), [['106', true, true], ['107', true, true], ['108', false, null], ['109', true, true]])
  eq(stored.rooms.filter((r) => r.needs_2d !== false).every((r) => lib.canvasApproved(r.canvas)), true)
  eq(stored.rooms.filter((r) => r.canvas && r.canvas.approved !== true).length, 0)
})

test('C4 D2: a saved state that names NO project is treated as C3Ab left it: it is used (the lock passes on its sheets) and a warning says "not checked"', async () => {
  needC4()
  const unnamed = engineState([engineEntry('106', 'RM 106', ON_CANVAS)], { project_id: undefined })
  const look = lib.canvasLook(unnamed, 'p1')
  eq([look.ok, look.project, look.entries.has('106')], [true, 'not checked', true])
  savedState(unnamed)
  const { result, db } = await press(seedOf([KITCHEN(APPROVED)]))
  eq([result.ok, result.written, db.rows('intent_emissions')[0].intent_v2_json.rooms.map((r) => r.canvas && r.canvas.approved)], [true, true, [true]])
  ok(result.v2.warnings.some((w) => w.includes('not checked') && w.includes('106')), JSON.stringify(result.v2.warnings))
})

test('C4 D3: the draft says of the approvals what the lock would say: ready only when the lock would pass, the same waiting rooms and the same reason; rooms[].approved means approved on the board AND on the canvas', async () => {
  needDraft()
  const rooms = () => [KITCHEN(APPROVED), PANTRY(APPROVED), HALL(APPROVED)]
  const CASES = [
    ['agreed on the board only', () => savedState(engineState([])), false, [false, false, false]],
    ['one room on the canvas', () => savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107')])), false, [true, false, false]],
    ['both rooms on the canvas', () => savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107', ON_CANVAS)])), true, [true, true, false]],
    ['no saved state', nothingSaved, false, [false, false, false]],
    ['a foreign copy', () => savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107', ON_CANVAS)], { project_id: OTHER_PROJECT })), false, [false, false, false]],
    ['an entry that is no object', () => savedState(engineState([engineEntry('106', 'RM 106', ON_CANVAS), engineEntry('107', 'RM 107', ON_CANVAS), 7])), false, [false, false, false]],
  ]
  for (const [name, setUp, ready, approved] of CASES) {
    setUp()
    const lock = await press(seedOf(rooms()), { dryRun: true })
    const { status, body, writes } = await draftOf(createFakeDb(seedOf(rooms())))
    eq([name, status, writes.length, lock.result.ok, body.approval.ready], [name, 200, 0, ready, ready])
    eq([name, body.approval.waiting, body.approval.problem], [name, lock.result.waitingApproval || [], lock.result.approvalProblem || null])
    eq([name, body.rooms.map((r) => r.section_code), body.rooms.map((r) => r.asked), body.rooms.map((r) => r.approved)], [name, ['106', '107', '108'], [true, true, false], approved])
  }
})

await run()
