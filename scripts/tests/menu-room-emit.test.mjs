// Stage C (M1–M4, Section 5 items 1, 2, 3, 4, 6, 7): per-room Lock & Emit selection, gates, wire contract, and refusals.
import { test, eq, ok, run, redirectOf } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, roomRow, houseRow, ticked, setEnv, captureFetch, notices } from '../test-support/seeds.mjs'

const { buildAndEmit } = await import('@/lib/emit-core')
const { buildContractV2, validateContractV2 } = await import('@/lib/emit-v2')
const { emitContract } = await import('@/app/emit-actions')
const contractRoute = await import('@/app/api/contract/[id]/route')
const draftRoute = await import('@/app/api/contract/[id]/draft/route')

const sheet = (code, status = 'approved') => ({
  id: String(code),
  code: 'RM ' + code,
  name: 'Room ' + code,
  status,
  roomVersion: 'v10',
  sheetFile: 'room_' + code + '_v10.png',
  baselineFile: 'room_' + code + '_base.png',
  editableSpec: { width_in: { label: 'Width', type: 'number', value: 120, unit: 'in' } },
})

const saveCanvas = (...entries) => {
  globalThis.__codieMatrix = { p1: { project: 'Example', version: 'v1', rooms: entries, project_id: 'p1' } }
}

async function press(seed, opts = {}) {
  const db = createFakeDb(seed)
  const calls = captureFetch()
  const restore = setEnv({
    PORTAL_URL: 'https://portal.test',
    PORTAL_SUPABASE_SERVICE_KEY: 'portal-key',
    INTENT_NOTIFY_CHANNEL: 'blueprint-mitch',
  })
  try {
    const result = await buildAndEmit('p1', 'u1', { client: db.client, ...opts })
    return { result, db, sent: notices(calls), writes: db.state.calls.filter((c) => c.op !== 'select') }
  } finally {
    restore()
  }
}

const fiveRoomsBoard = (overrides = {}) => [
  houseRow(),
  roomRow(101, { name: 'Foyer', role: 'foyer', needs_2d: true, review_state: '2d_approved', ...(overrides[101] || {}) }),
  roomRow(102, { name: 'Closet', role: 'closet', needs_2d: true, review_state: '2d_approved', ...(overrides[102] || {}) }),
  roomRow(103, { name: 'Kitchen', role: 'kitchen', needs_2d: true, review_state: '2d_approved', ...(overrides[103] || {}) }),
  roomRow(104, { name: 'Bath', role: 'bath', needs_2d: true, review_state: '2d_approved', ...(overrides[104] || {}) }),
  roomRow(105, { name: 'Utility', role: 'laundry', needs_2d: false, review_state: 'confirmed', ...(overrides[105] || {}) }),
]

// ---- Item 1: two rooms ticked out of five ----
test('menu 1: locking two rooms out of five sets in_emission on v2 and v1 rooms, selected_rooms to the two, and house in_emission true', async () => {
  saveCanvas(sheet(101), sheet(102), sheet(103), sheet(104))
  const decisions = [
    { id: 'd102', project_id: 'p1', room_id: 'room102', topic: 'shelving', value: 'Built-in oak', status: 'active', source: 'owner', source_ref: null, kind: 'sheet.annotate', params: {}, created_at: '2026-12-19T01:00:00Z' },
    { id: 'd103', project_id: 'p1', room_id: 'room103', topic: 'island', value: 'Waterfall stone', status: 'active', source: 'owner', source_ref: null, kind: 'sheet.annotate', params: {}, created_at: '2026-12-19T01:00:00Z' },
    { id: 'dhouse', project_id: 'p1', room_id: 'house', topic: 'trim', value: 'Square painted', status: 'active', source: 'owner', source_ref: null, kind: 'sheet.annotate', params: {}, created_at: '2026-12-19T01:00:00Z' },
  ]
  const { result, db } = await press(
    emitSeed({ process: 'd1_to_d2', rooms: fiveRoomsBoard(), decisions }),
    { selection: ticked([], [], ['104', '102']) },
  )
  eq([result.ok, result.written, result.version], [true, true, 1])

  const row = db.rows('intent_emissions')[0]
  const v2 = row.intent_v2_json
  const v1 = row.intent_json

  eq(validateContractV2(v2, [{ kind: 'sheet.annotate' }, { kind: 'context' }]), [])
  eq(v2.selected_rooms, ['102', '104'])
  eq(v2.house.in_emission, true)
  eq(v2.house.work_items.length, 1)
  eq(
    v2.rooms.map((r) => [r.section_code, r.in_emission, r.work_items.length, Boolean(r.canvas && r.canvas.approved)]),
    [
      ['101', false, 0, false],
      ['102', true, 1, true],
      ['103', false, 0, false],
      ['104', true, 0, true],
      ['105', false, 0, false],
    ],
  )

  eq(v1.selected_rooms, ['102', '104'])
  eq(
    v1.rooms.map((r) => [r.section_code, r.in_emission]),
    [
      ['HOUSE', true],
      ['101', false],
      ['102', true],
      ['103', false],
      ['104', true],
      ['105', false],
    ],
  )

  // Verify the wire route GET /api/contract/<id>?version=1&schema=2 serves the exact fields
  selectDb(db)
  const restore = setEnv({ PREFILL_SECRET: 'secret-key', SUPABASE_SERVICE_ROLE_KEY: null })
  try {
    const urlV2 = 'http://test.local/api/contract/p1?version=1&schema=2'
    const reqV2 = Object.assign(new Request(urlV2, { headers: { 'x-prefill-secret': 'secret-key' } }), { nextUrl: new URL(urlV2) })
    const resV2 = await contractRoute.GET(reqV2, { params: Promise.resolve({ id: 'p1' }) })
    const bodyV2 = await resV2.json()
    eq(resV2.status, 200)
    eq(bodyV2.contract.selected_rooms, ['102', '104'])
    eq(bodyV2.contract.house.in_emission, true)
    eq(bodyV2.contract.rooms.map((r) => [r.section_code, r.in_emission]), [
      ['101', false],
      ['102', true],
      ['103', false],
      ['104', true],
      ['105', false],
    ])
  } finally {
    restore()
    selectDb(null)
  }
})

// ---- Item 2: whole-project invariant ----
test('menu 2: locking with every room ticked produces the exact same v1 and v2 contracts as locking without a selection', async () => {
  saveCanvas(sheet(101), sheet(102), sheet(103), sheet(104))
  const seed = () =>
    emitSeed({
      process: 'd1_to_d2',
      rooms: fiveRoomsBoard(),
      decisions: [
        { id: 'd1', project_id: 'p1', room_id: 'room101', topic: 'door', value: 'Pivot', status: 'active', source: 'owner', source_ref: null, kind: 'sheet.annotate', params: {}, created_at: '2026-12-19T01:00:00Z' },
      ],
    })

  const realToISO = Date.prototype.toISOString
  let allTicked
  let noSelection
  Date.prototype.toISOString = () => '2026-12-20T00:00:00.000Z'
  try {
    allTicked = await press(seed(), { selection: ticked([], [], ['101', '102', '103', '104', '105']) })
    noSelection = await press(seed())
  } finally {
    Date.prototype.toISOString = realToISO
  }
  eq([allTicked.result.ok, noSelection.result.ok], [true, true])

  eq(allTicked.result.contract, noSelection.result.contract)
  eq(allTicked.result.v2.contract, noSelection.result.v2.contract)
  eq(allTicked.result.v2.contract.sha256_intent, noSelection.result.v2.contract.sha256_intent)
  eq(allTicked.result.briefMd, noSelection.result.briefMd)

  // Direct buildContractV2 parity: rooms with explicit in_emission: true vs rooms with in_emission omitted
  const baseInput = {
    project: { name: 'Example', client: null, doc_title: 'Example.rvt' },
    version: 1,
    emittedAt: '2026-12-20T00:00:00Z',
    kinds: [{ kind: 'sheet.annotate', family: 'sheet', label: 'Annotate', executable: true, status: 'locked', stage_scope: ['d1_to_d2'], active: true }],
    modelRules: [],
    decisions: [],
    opens: [],
    redlines: [],
    images: [],
    defaultTopics: [],
  }
  const plainRooms = [
    { id: 'r1', section_code: '101', name: 'Kitchen', role: 'kitchen', needs_2d: true, shell_changed: false, model_state: {} },
    { id: 'r2', section_code: '102', name: 'Closet', role: 'closet', needs_2d: false, shell_changed: false, model_state: {} },
  ]
  const a = buildContractV2({ ...baseInput, rooms: plainRooms })
  const b = buildContractV2({ ...baseInput, rooms: plainRooms.map((r) => ({ ...r, in_emission: true })) })
  eq([a.ok, b.ok, a.contract.sha256_intent], [true, true, b.contract.sha256_intent])
  eq(a.contract, b.contract)
})

// ---- Item 3: unticked unapproved/unreviewed/blocked room does not stop lock; ticked unapproved room stops it ----
test('menu 3: an unticked room that is unapproved, unreviewed, or has a blocking question does not stop the lock; a ticked unapproved room stops it and names that room', async () => {
  // Only room 102 (Closet) is approved on the canvas; 101 has no canvas sheet, 103 is unreviewed with a blocking question, 104 has draft canvas sheet
  saveCanvas(sheet(102, 'approved'), sheet(104, 'draft'))
  const rooms = fiveRoomsBoard({
    101: { review_state: '2d_approved' }, // missing sheet on canvas
    102: { review_state: '2d_approved' }, // ready!
    103: { review_state: 'unreviewed' },  // unreviewed + blocking question below
    104: { review_state: '2d_approved' }, // sheet is only draft on canvas
  })
  const opens = [
    { id: 'q103', project_id: 'p1', room_id: 'room103', question: 'Island sink?', answer: null, default_if_unanswered: null, blocking: true, resolved: false, created_at: '2026-12-19T01:00:00Z' },
  ]

  // Ticking only 102 succeeds despite 101, 103, and 104 not being ready
  const okCloset = await press(emitSeed({ process: 'd1_to_d2', rooms, opens }), { selection: ticked([], [], ['102']) })
  eq([okCloset.result.ok, okCloset.result.written, okCloset.db.rows('intent_emissions').length], [true, true, 1])
  eq(okCloset.db.rows('intent_emissions')[0].intent_v2_json.selected_rooms, ['102'])

  // Ticking 102 and 104 (not approved on canvas) stops the lock, names 104 Bath, and writes nothing
  const badCanvas = await press(emitSeed({ process: 'd1_to_d2', rooms, opens }), { selection: ticked([], [], ['102', '104']) })
  eq([badCanvas.result.ok, badCanvas.db.rows('intent_emissions').length, badCanvas.db.rows('intent_projects')[0].emitted_version, badCanvas.sent.length], [false, 0, 0, 0])
  ok(badCanvas.result.errors.some((e) => e.includes('104 Bath') && !e.includes('101') && !e.includes('103')), JSON.stringify(badCanvas.result.errors))

  // Ticking 102 and 103 (unreviewed + blocking question) stops on review and blocking question for 103
  const badBoard = await press(emitSeed({ process: 'd1_to_d2', rooms, opens }), { selection: ticked([], [], ['102', '103']) })
  eq([badBoard.result.ok, badBoard.db.rows('intent_emissions').length], [false, 0])
  ok(badBoard.result.errors.some((e) => e.includes('Room 103 "Kitchen" is unreviewed')), JSON.stringify(badBoard.result.errors))
  ok(badBoard.result.errors.some((e) => e.includes('Blocking open question unanswered: "Island sink?"')), JSON.stringify(badBoard.result.errors))

  // A house-level blocking question still stops the lock even when only ready room 102 is ticked
  saveCanvas(sheet(101), sheet(102), sheet(103), sheet(104))
  const houseOpen = [
    { id: 'qh', project_id: 'p1', room_id: null, question: 'Roof pitch?', answer: null, default_if_unanswered: null, blocking: true, resolved: false, created_at: '2026-12-19T01:00:00Z' },
  ]
  const badHouse = await press(emitSeed({ process: 'd1_to_d2', rooms: fiveRoomsBoard(), opens: houseOpen }), { selection: ticked([], [], ['102']) })
  eq([badHouse.result.ok, badHouse.db.rows('intent_emissions').length], [false, 0])
  ok(badHouse.result.errors.some((e) => e.includes('Blocking open question unanswered: "Roof pitch?"')), JSON.stringify(badHouse.result.errors))
})

// ---- Item 4: unticked room with needs_2d: null does not stop lock; ticked room with needs_2d: null stops it ----
test('menu 4: an unticked room with no yes/no on drawings (needs_2d null) does not stop the lock and keeps needs_2d as the project has it; a ticked room with none stops it', async () => {
  saveCanvas(sheet(102, 'approved'))
  const rooms = fiveRoomsBoard({
    101: { needs_2d: null, role: null, review_state: 'unreviewed' },
    102: { needs_2d: true, role: 'closet', review_state: '2d_approved' },
    103: { needs_2d: true, role: 'kitchen', review_state: 'unreviewed' },
    104: { needs_2d: false, role: 'bath', review_state: 'confirmed' },
    105: { needs_2d: null, role: 'laundry', review_state: 'confirmed' },
  })

  // Unticked rooms 101 and 105 have needs_2d: null; ticking 102 and 104 locks cleanly and writes each room's needs_2d as the project has it
  const locked = await press(emitSeed({ process: 'd1_to_d2', rooms }), { selection: ticked([], [], ['102', '104']) })
  eq([locked.result.ok, locked.result.written, locked.db.rows('intent_emissions').length], [true, true, 1])
  const emittedV2 = locked.db.rows('intent_emissions')[0].intent_v2_json
  eq(validateContractV2(emittedV2, [{ kind: 'sheet.annotate' }, { kind: 'context' }]), [])
  eq(
    emittedV2.rooms.map((r) => [r.section_code, r.in_emission, r.needs_2d]),
    [
      ['101', false, null],
      ['102', true, true],
      ['103', false, true],
      ['104', true, false],
      ['105', false, null],
    ],
  )

  // Ticking room 105 (reviewed, no canvas needed if false, but needs_2d is null!) stops the lock and writes nothing
  const refused = await press(
    emitSeed({
      process: 'd2_to_d3', // d2_to_d3 does not ask canvas approval, isolating the v2 needs_2d check
      rooms: [
        houseRow(),
        roomRow(102, { name: 'Closet', role: 'closet', needs_2d: false, review_state: 'confirmed' }),
        roomRow(105, { name: 'Utility', role: 'laundry', needs_2d: null, review_state: 'confirmed' }),
      ],
    }),
    { selection: ticked([], [], ['102', '105']) },
  )
  eq([refused.result.ok, refused.db.rows('intent_emissions').length, refused.db.rows('intent_projects')[0].emitted_version], [false, 0, 0])
  ok(refused.result.errors.some((e) => e.includes('Room 105 Utility') && e.includes('2D drawings')), JSON.stringify(refused.result.errors))
})

// ---- Item 6: unknown room code and zero ticked rooms are refused with nothing written (including emitContract form action) ----
test('menu 6: a ticked code that is not a room of the project is refused, and a lock with no room ticked is refused (nothing written)', async () => {
  saveCanvas(sheet(101), sheet(102))
  const makeSeed = () =>
    emitSeed({
      process: 'd1_to_d2',
      rooms: [
        houseRow(),
        roomRow(101, { name: 'Foyer', role: 'foyer', needs_2d: true, review_state: '2d_approved' }),
        roomRow(102, { name: 'Closet', role: 'closet', needs_2d: true, review_state: '2d_approved' }),
      ],
    })

  const unknownRoom = await press(makeSeed(), { selection: ticked([], [], ['101', '999']) })
  eq([unknownRoom.result.ok, unknownRoom.db.rows('intent_emissions').length, unknownRoom.writes.length, unknownRoom.sent.length], [false, 0, 0, 0])
  ok(unknownRoom.result.errors.some((e) => e.includes("Room 999 is not on this project's board")), JSON.stringify(unknownRoom.result.errors))

  const zeroRooms = await press(makeSeed(), { selection: ticked([], [], []) })
  eq([zeroRooms.result.ok, zeroRooms.db.rows('intent_emissions').length, zeroRooms.writes.length, zeroRooms.sent.length], [false, 0, 0, 0])
  ok(zeroRooms.result.errors.some((e) => e.includes('At least one room must be ticked')), JSON.stringify(zeroRooms.result.errors))

  const houseOnly = await press(makeSeed(), { selection: ticked([], [], ['HOUSE']) })
  eq([houseOnly.result.ok, houseOnly.db.rows('intent_emissions').length, houseOnly.writes.length], [false, 0, 0])
  ok(houseOnly.result.errors.some((e) => e.includes('At least one room must be ticked')), JSON.stringify(houseOnly.result.errors))

  // Server action emitContract(formData): 0 hidden room fields refuses; posting room=102 locks Room 102
  const db = createFakeDb(makeSeed())
  selectDb(db)
  const calls = captureFetch()
  const restore = setEnv({ PORTAL_URL: null, PREFILL_SECRET: 'secret-key', SUPABASE_SERVICE_ROLE_KEY: null })
  try {
    const emptyForm = new FormData()
    emptyForm.set('project_id', 'p1')
    const errRedir = await emitContract(emptyForm).then(() => null, (e) => e)
    ok(redirectOf(errRedir, 'error')?.includes('At least one room must be ticked'), redirectOf(errRedir))
    eq(db.rows('intent_emissions').length, 0)

    const oneRoomForm = new FormData()
    oneRoomForm.set('project_id', 'p1')
    oneRoomForm.append('room', '102')
    const okRedir = await emitContract(oneRoomForm).then(() => null, (e) => e)
    eq(redirectOf(okRedir, 'emitted'), '1')
    eq(db.rows('intent_emissions').length, 1)
    eq(db.rows('intent_emissions')[0].intent_v2_json.selected_rooms, ['102'])
    eq(notices(calls).length, 0)

    // Draft endpoint also scopes to the last partial emission (102) without writing anything
    const draftUrl = 'http://test.local/api/contract/p1/draft'
    const draftReq = Object.assign(new Request(draftUrl, { headers: { 'x-prefill-secret': 'secret-key' } }), { nextUrl: new URL(draftUrl) })
    const draftRes = await draftRoute.GET(draftReq, { params: Promise.resolve({ id: 'p1' }) })
    const draftBody = await draftRes.json()
    eq([draftRes.status, draftBody.ok, draftBody.approval.ready, draftBody.contract.selected_rooms], [200, true, true, ['102']])
  } finally {
    restore()
    selectDb(null)
  }
})

// ---- Item 7: the picture gate is unchanged ----
test('menu 7: the picture gate is unchanged — an unassigned picture still stops a single-room lock until assigned or parked', async () => {
  saveCanvas(sheet(102, 'approved'))
  const rooms = fiveRoomsBoard({
    101: { review_state: 'unreviewed', needs_2d: null, role: null },
    102: { review_state: '2d_approved', needs_2d: true, role: 'closet' },
  })
  const unassigned = [
    { id: 'img1', project_id: 'p1', room_id: null, parked: false, storage_path: 'p1/closet.jpg', notes: null, tags: [] },
  ]

  const blocked = await press(emitSeed({ process: 'd1_to_d2', rooms, images: unassigned }), { selection: ticked([], [], ['102']) })
  eq([blocked.result.ok, blocked.db.rows('intent_emissions').length, blocked.writes.length, blocked.sent.length], [false, 0, 0, 0])
  ok(blocked.result.errors.some((e) => e.includes('1 inspo image(s) unassigned (assign or park them)')), JSON.stringify(blocked.result.errors))

  // Assigning the picture even to an unticked room (or parking it) satisfies the picture gate
  const assignedToOtherRoom = [
    { id: 'img1', project_id: 'p1', room_id: 'room101', parked: false, storage_path: 'p1/foyer.jpg', notes: null, tags: [] },
  ]
  const passed = await press(emitSeed({ process: 'd1_to_d2', rooms, images: assignedToOtherRoom }), { selection: ticked([], [], ['102']) })
  eq([passed.result.ok, passed.result.written, passed.db.rows('intent_emissions').length], [true, true, 1])
})

await run()
