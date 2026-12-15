// Change 4 (work order 14 December 2026): four defects, each with its tests.
//   a. Standards route and standards actions: a push must say which version it expects, and a standard at
//      version N always has its history row.
//   b. Outline push: an approval carries over only to the same picture, and a failed insert no longer
//      hides the approved drawing.
//   c. Room lock: the route requires the project and no longer changes rooms in other projects.
//   d. Failed actions: an action that could not save says so where the person is.
import { test, eq, run, redirectOf } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { setEnv, postJson, jsonOf, cookieJar } from '../test-support/seeds.mjs'

const { POST: standardsPost } = await import('@/app/api/standards/route')
const { POST: pushOutline } = await import('@/app/api/push-outline/route')
const { POST: lockRoom } = await import('@/app/api/canvas/rooms/[id]/lock/route')
const { saveStandard, restoreVersion } = await import('@/app/standards-actions')
const { saveStandardVersion } = await import('@/lib/standards-history')
const { addDecision, addOpenQuestion, resolveOpen, addRedlineNote } = await import('@/app/actions')
const actions = await import('@/app/actions')
const { assignImageForm } = await import('@/app/emit-actions')
const { approveOutline, rejectOutline } = await import('@/app/outlines-actions')
const { renderToStaticMarkup } = await import('react-dom/server')

const form = (fields) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, String(v))
  return data
}
/** a clean setting for a test: the route secrets, an empty cookie jar, no engine answer set */
async function withApp(fn, seed = {}) {
  const db = createFakeDb(seed)
  selectDb(db)
  const restore = setEnv({
    PREFILL_SECRET: 'prefill-secret',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    NEXT_PUBLIC_SUPABASE_URL: 'https://db.test',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
    PORTAL_URL: null,
  })
  cookieJar()
  delete globalThis.__codieEngineCalls
  delete globalThis.__codieEngineLock
  try {
    await fn(db)
  } finally {
    restore()
    selectDb(null)
  }
}
const STANDARD = { id: 'std1', slug: 'page-a100', title: 'A100 Cover Sheet', content: 'the old text', version: 3, active: true }
const standardsSeed = (extra = {}) => ({ intent_standards: [{ ...STANDARD }], intent_standards_versions: [{ id: 'h3', standard_id: 'std1', version: 3, content: 'the old text' }], ...extra })
const catchRedirect = (promise) => promise.then(() => null, (e) => (e && e.redirect ? e : Promise.reject(e)))

// =====================================================================================
// a. Standards: the version must be named, and the history row must exist
// =====================================================================================

test('standards route: a push that does not say which version it expects is refused', () =>
  withApp(async () => {
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a100', content: 'the new text' }))
    eq([res.status, /expected_version/.test((await jsonOf(res)).error)], [400, true])
  }, standardsSeed()))

test('standards route: a refused push changes nothing', () =>
  withApp(async (db) => {
    await standardsPost(postJson('/api/standards', { slug: 'page-a100', content: 'the new text' }))
    eq([db.rows('intent_standards')[0].version, db.rows('intent_standards')[0].content], [3, 'the old text'])
  }, standardsSeed()))

test('standards route: a push naming the live version is saved, with its history row', () =>
  withApp(async (db) => {
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a100', content: 'the new text', expected_version: 3 }))
    const body = await jsonOf(res)
    eq([res.status, body.version, db.rows('intent_standards_versions').map((h) => h.version)], [200, 4, [3, 4]])
  }, standardsSeed()))

test('standards route: a push naming an older version than is live is refused as a conflict', () =>
  withApp(async (db) => {
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a100', content: 'the new text', expected_version: 2 }))
    eq([res.status, db.rows('intent_standards')[0].version], [409, 3])
  }, standardsSeed()))

test('standards route: when the history row cannot be written the standard is not moved to a version without one', () =>
  withApp(async (db) => {
    db.state.fail['intent_standards_versions:insert'] = 'history table is full'
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a100', content: 'the new text', expected_version: 3 }))
    const body = await jsonOf(res)
    eq([res.status, db.rows('intent_standards')[0].version, db.rows('intent_standards')[0].content, /history/.test(body.error)], [500, 3, 'the old text', true])
  }, standardsSeed()))

test('standards route: a new standard whose history row cannot be written is not left behind', () =>
  withApp(async (db) => {
    db.state.fail['intent_standards_versions:insert'] = 'history table is full'
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a999', content: 'a new document', expected_version: 0 }))
    eq([res.status, db.rows('intent_standards').map((s) => s.slug)], [500, ['page-a100']])
  }, standardsSeed()))

test('standards route: a new standard is saved with its version 1 history row', () =>
  withApp(async (db) => {
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a999', content: 'a new document', expected_version: 0 }))
    const body = await jsonOf(res)
    eq([res.status, body.created, db.rows('intent_standards_versions').filter((h) => h.version === 1).length], [200, true, 1])
  }, standardsSeed()))

test('standards action: a save whose history row cannot be written is reported and changes nothing', () =>
  withApp(async (db) => {
    db.state.fail['intent_standards_versions:insert'] = 'history table is full'
    const error = await catchRedirect(saveStandard(form({ id: 'std1', content: 'the new text', note: '', expected_version: 3 })))
    eq([db.rows('intent_standards')[0].version, db.rows('intent_standards')[0].content, /history/.test(redirectOf(error, 'error') || '')], [3, 'the old text', true])
  }, standardsSeed()))

test('standards action: a save writes the history row', () =>
  withApp(async (db) => {
    const error = await catchRedirect(saveStandard(form({ id: 'std1', content: 'the new text', note: 'why', expected_version: 3 })))
    eq([redirectOf(error, 'saved'), db.rows('intent_standards_versions').map((h) => [h.version, h.content, h.note])], ['1', [[3, 'the old text', undefined], [4, 'the new text', 'why']]])
  }, standardsSeed()))

test('standards action: a restore whose history row cannot be written is reported and changes nothing', () =>
  withApp(async (db) => {
    db.state.fail['intent_standards_versions:insert'] = 'history table is full'
    db.rows('intent_standards')[0].content = 'a later text'
    const error = await catchRedirect(restoreVersion(form({ id: 'std1', version: 3 })))
    eq([db.rows('intent_standards')[0].content, /history/.test(redirectOf(error, 'error') || '')], ['a later text', true])
  }, standardsSeed()))

test('standards action: a restore writes the history row', () =>
  withApp(async (db) => {
    const error = await catchRedirect(restoreVersion(form({ id: 'std1', version: 3 })))
    eq([redirectOf(error, 'saved'), db.rows('intent_standards_versions').length], ['1', 2])
  }, standardsSeed({ intent_standards: [{ ...STANDARD, content: 'a later text', version: 4 }] })))

// =====================================================================================
// b. Outline push: the approval follows the picture, and a failed insert hides nothing
// =====================================================================================

const GEOMETRY = { units: 'in', extent: { w: 240, h: 180 }, elements: [{ id: 'island1', kind: 'island', label: 'Island', x: 40, y: 60, w: 96, h: 48 }] }
const PICTURE_A = Buffer.from('picture A: the approved drawing')
const PICTURE_B = Buffer.from('picture B: a different drawing')
const ROOM = { id: 'room-b3', project_id: 'p1', section_code: 'B3', name: 'Basement', review_state: 'confirmed' }
const APPROVED = {
  id: 'outline-approved',
  project_id: 'p1',
  room_id: 'room-b3',
  outline_type: 'plan',
  label: 'Zone map',
  storage_path: 'p1/room-b3/approved.png',
  geometry: GEOMETRY,
  status: 'approved',
  approved_by: 'u1',
  approved_at: '2026-12-01T00:00:00.000Z',
  checks: {},
}
const outlineSeed = () => ({
  intent_projects: [{ id: 'p1', name: 'Example', status: 'draft', process: 'd1_build', emitted_version: 0 }],
  intent_rooms: [ROOM],
  intent_outlines: [{ ...APPROVED }],
  intent_rules: [],
  intent_rulebook_versions: [],
  intent_check_exceptions: [],
  intent_decisions: [],
})
/** the approved picture is in storage; the fake database's rows are separate copies */
function withApprovedPicture(db) {
  db.state.files.set(APPROVED.storage_path, PICTURE_A)
  return db
}
const push = (picture, geometry = GEOMETRY, label = 'Zone map') =>
  pushOutline(
    postJson('/api/push-outline', {
      project_id: 'p1',
      room: 'B3',
      outline: { type: 'plan', label, image_b64: picture.toString('base64'), media_type: 'image/png', geometry, pushed_by: 'blueprint' },
    }),
  )

test('outline push: the same picture with the same elements keeps its approval', () =>
  withApp(async (db) => {
    withApprovedPicture(db)
    const body = await jsonOf(await push(PICTURE_A))
    eq([body.carried_over, db.rows('intent_outlines').find((o) => o.id === body.outline_id).status], [true, 'approved'])
  }, outlineSeed()))

test('outline push: a different picture with the same elements does not keep the approval', () =>
  withApp(async (db) => {
    withApprovedPicture(db)
    const body = await jsonOf(await push(PICTURE_B))
    const pushed = db.rows('intent_outlines').find((o) => o.id === body.outline_id)
    eq([body.carried_over, pushed.status, pushed.approved_by === undefined], [false, 'pushed', true])
  }, outlineSeed()))

test('outline push: a failed insert leaves the approved drawing approved and visible', () =>
  withApp(async (db) => {
    withApprovedPicture(db)
    db.state.fail['intent_outlines:insert'] = 'insert failed'
    const res = await push(PICTURE_B)
    eq([res.status, db.rows('intent_outlines').map((o) => [o.id, o.status])], [500, [['outline-approved', 'approved']]])
  }, outlineSeed()))

test('outline push: after a successful push the earlier drawing is superseded', () =>
  withApp(async (db) => {
    withApprovedPicture(db)
    const body = await jsonOf(await push(PICTURE_B))
    eq([body.superseded, db.rows('intent_outlines').find((o) => o.id === 'outline-approved').status], [1, 'superseded'])
  }, outlineSeed()))

test('outline push: when the earlier drawing cannot be marked superseded the answer says so', () =>
  withApp(async (db) => {
    withApprovedPicture(db)
    db.state.fail['intent_outlines:update'] = 'update failed'
    const body = await jsonOf(await push(PICTURE_B))
    eq([body.complete, body.not_stored.some((n) => /superseded/.test(n.what)), db.rows('intent_outlines').find((o) => o.id === 'outline-approved').status], [false, true, 'approved'])
  }, outlineSeed()))

test('outline push: a push to a 2D-approved room keeps that state only when the approval carried over', () =>
  withApp(async (db) => {
    withApprovedPicture(db)
    db.rows('intent_rooms')[0].review_state = '2d_approved'
    db.state.fail['intent_outlines:insert'] = 'insert failed'
    await push(PICTURE_B)
    eq(db.rows('intent_rooms')[0].review_state, '2d_approved')
  }, outlineSeed()))

// =====================================================================================
// c. Room lock: the project is required, and other projects are not touched
// =====================================================================================

const lock = (roomId, body) => lockRoom(new Request('http://test.local/api/canvas/rooms/' + roomId + '/lock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: roomId }) })
const TWO_PROJECTS = {
  intent_projects: [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two' }],
  intent_rooms: [
    { id: 'room-p1-b3', project_id: 'p1', section_code: 'B3', name: 'Basement', review_state: 'confirmed' },
    { id: 'room-p2-b3', project_id: 'p2', section_code: 'B3', name: 'Basement', review_state: 'confirmed' },
  ],
}

test('room lock: without the project the route answers 400 and does not call the engine', () =>
  withApp(async () => {
    const res = await lock('room-p1-b3', { status: 'approved', by: 'design-intent-ui' })
    eq([res.status, /project/i.test((await jsonOf(res)).error), (globalThis.__codieEngineCalls || []).length], [400, true, 0])
  }, TWO_PROJECTS))

test('room lock: locking a room changes that room in its own project only', () =>
  withApp(async (db) => {
    const res = await lock('B3', { status: 'approved', by: 'design-intent-ui', projectId: 'p1' })
    eq([res.status, db.rows('intent_rooms').map((r) => [r.project_id, r.review_state])], [200, [['p1', '2d_approved'], ['p2', 'confirmed']]])
  }, TWO_PROJECTS))

test('room lock: unlocking a room changes that room in its own project only', () =>
  withApp(async (db) => {
    db.rows('intent_rooms').forEach((r) => (r.review_state = '2d_approved'))
    await lock('B3', { status: 'draft', by: 'design-intent-ui', projectId: 'p2' })
    eq(db.rows('intent_rooms').map((r) => [r.project_id, r.review_state]), [['p1', '2d_approved'], ['p2', 'confirmed']])
  }, TWO_PROJECTS))

// =====================================================================================
// d. Room lock, second part (work order of 14 December 2026): the board's error is answered
// =====================================================================================

test('room lock: when the board cannot record the lock, the route answers with that error, not 200', () =>
  withApp(async (db) => {
    db.state.fail['intent_rooms:update'] = 'connection lost'
    const res = await lock('B3', { status: 'approved', by: 'design-intent-ui', projectId: 'p1' })
    const body = await jsonOf(res)
    eq([res.status, body.ok, body.error, db.rows('intent_rooms')[0].review_state], [500, false, 'The engine locked room B3, but the board could not record it: connection lost. Press it again; reload the canvas if the room looks unchanged.', 'confirmed'])
  }, TWO_PROJECTS))

test('room lock: the same for an unlock, and the engine was asked once', () =>
  withApp(async (db) => {
    db.state.fail['intent_rooms:update'] = 'connection lost'
    const body = await jsonOf(await lock('B3', { status: 'draft', by: 'design-intent-ui', projectId: 'p1' }))
    eq([body.error, (globalThis.__codieEngineCalls || []).length], ['The engine unlocked room B3, but the board could not record it: connection lost. Press it again; reload the canvas if the room looks unchanged.', 1])
  }, TWO_PROJECTS))

// (Second correction, 15 December 2026: the engine holds rooms that are not board rooms, such as A400. A lock of
// such a room is not an error: the route answers 200 with the engine's answer, and the board is left alone.)
test('room lock: a room with no board row is locked as before, 200 with the engine\'s answer', () =>
  withApp(async (db) => {
    const res = await lock('A400', { status: 'approved', by: 'design-intent-ui', projectId: 'p1' })
    eq([res.status, await jsonOf(res), db.rows('intent_rooms').map((r) => r.review_state), (globalThis.__codieEngineCalls || []).length], [200, { id: 'A400', status: 'approved', locked: false }, ['confirmed', 'confirmed'], 1])
  }, TWO_PROJECTS))

test('room lock: a lock the board records is answered as before', () =>
  withApp(async () => {
    const res = await lock('B3', { status: 'approved', by: 'design-intent-ui', projectId: 'p1' })
    eq(res.status, 200)
  }, TWO_PROJECTS))

// =====================================================================================
// e. Failed actions: the person is told where they are
// =====================================================================================

const failureShown = () => {
  const raw = (globalThis.__codieCookies || new Map()).get('intent_action_error')
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return { bad: raw } }
}
const PROJECT = { id: 'p1', name: 'Example', status: 'draft', process: 'd1_build', emitted_version: 0 }
const ROOM_ROW = { id: 'room-b3', project_id: 'p1', section_code: 'B3', name: 'Basement', review_state: 'confirmed', needs_2d: false, sort_order: 1, model_state: {} }

test('failed action: marking the build started, when the save fails, says so and changes nothing', () =>
  withApp(async (db) => {
    db.state.fail['intent_projects:update'] = 'connection lost'
    await actions.setProjectStatus('p1', 'building')
    const shown = failureShown()
    eq([db.rows('intent_projects')[0].status, !!shown && /connection lost/.test(shown.reason)], ['draft', true])
  }, { intent_projects: [{ ...PROJECT }] }))

test('failed action: marking the build started, when it saves, says nothing', () =>
  withApp(async () => {
    await actions.setProjectStatus('p1', 'building')
    eq(failureShown(), null)
  }, { intent_projects: [{ ...PROJECT }] }))

test('failed action: a decision line that cannot be saved is reported', () =>
  withApp(async (db) => {
    db.state.fail['intent_decisions:insert'] = 'connection lost'
    await addDecision(form({ project_id: 'p1', room_id: 'room-b3', topic: 'island', value: '8 ft' }))
    eq([db.rows('intent_decisions').length, /connection lost/.test((failureShown() || {}).reason || '')], [0, true])
  }, { intent_projects: [{ ...PROJECT }], intent_rooms: [ROOM_ROW], intent_decisions: [] }))

test('failed action: an open question that cannot be saved is reported', () =>
  withApp(async (db) => {
    db.state.fail['intent_open_questions:insert'] = 'connection lost'
    await addOpenQuestion(form({ project_id: 'p1', room_id: 'room-b3', question: 'Which way does the door swing?' }))
    eq(/connection lost/.test((failureShown() || {}).reason || ''), true)
  }, { intent_open_questions: [] }))

test('failed action: an answer that cannot be saved is reported', () =>
  withApp(async (db) => {
    db.state.fail['intent_open_questions:update'] = 'connection lost'
    await resolveOpen(form({ project_id: 'p1', room_id: 'room-b3', id: 'q1', answer: 'inward' }))
    eq(/connection lost/.test((failureShown() || {}).reason || ''), true)
  }, { intent_open_questions: [{ id: 'q1', project_id: 'p1', room_id: 'room-b3', question: 'Q', answer: null }] }))

test('failed action: a redline note that cannot be saved is reported', () =>
  withApp(async (db) => {
    db.state.fail['intent_redline_notes:insert'] = 'connection lost'
    await addRedlineNote(form({ project_id: 'p1', room_id: 'room-b3', text: 'move the window' }))
    eq(/connection lost/.test((failureShown() || {}).reason || ''), true)
  }, { intent_redline_notes: [] }))

test('failed action: a room review state that cannot be saved is reported', () =>
  withApp(async (db) => {
    db.state.fail['intent_rooms:update'] = 'connection lost'
    await actions.setReviewState('room-b3', 'p1', 'confirmed')
    eq([db.rows('intent_rooms')[0].review_state, /connection lost/.test((failureShown() || {}).reason || '')], ['unreviewed', true])
  }, { intent_rooms: [{ ...ROOM_ROW, review_state: 'unreviewed' }] }))

test('failed action: an image assignment that cannot be saved is reported', () =>
  withApp(async (db) => {
    db.state.fail['intent_inspo_images:update'] = 'connection lost'
    await assignImageForm(form({ project_id: 'p1', image_id: 'img1', room_id: 'room-b3' }))
    eq(/connection lost/.test((failureShown() || {}).reason || ''), true)
  }, { intent_inspo_images: [{ id: 'img1', project_id: 'p1', room_id: null, parked: false }] }))

test('failed action: approving a drawing that cannot be saved is reported', () =>
  withApp(async (db) => {
    db.state.fail['intent_outlines:update'] = 'connection lost'
    await approveOutline(form({ project_id: 'p1', room_id: 'room-b3', outline_id: 'outline-approved' }))
    eq([db.rows('intent_outlines')[0].status, /connection lost/.test((failureShown() || {}).reason || '')], ['pushed', true])
  }, { ...outlineSeed(), intent_outlines: [{ ...APPROVED, status: 'pushed', approved_by: null, approved_at: null }] }))

test('failed action: rejecting a drawing that cannot be saved is reported, and Blueprint is not woken', () =>
  withApp(async (db) => {
    db.state.fail['intent_outlines:update'] = 'connection lost'
    let woke = false
    globalThis.fetch = async () => { woke = true; return { ok: true, status: 200 } }
    try {
      await rejectOutline(form({ project_id: 'p1', room_id: 'room-b3', outline_id: 'outline-approved', feedback: 'wrong door' }))
    } finally {
      delete globalThis.fetch
    }
    eq([db.rows('intent_outlines')[0].status, /connection lost/.test((failureShown() || {}).reason || ''), woke], ['pushed', true, false])
  }, { ...outlineSeed(), intent_outlines: [{ ...APPROVED, status: 'pushed' }] }))

test('failed action: the notice is shown on the page as a red alert with the reason', async () => {
  const { ActionNotice } = await import('@/components/action-notice')
  const jar = cookieJar()
  jar.set('intent_action_error', JSON.stringify({ what: 'The decision line', reason: 'connection lost' }))
  const html = renderToStaticMarkup(await ActionNotice())
  eq([/role="alert"/.test(html), html.includes('The decision line'), html.includes('connection lost')], [true, true, true])
  cookieJar()
})

test('failed action: with no failure to show the notice renders nothing', async () => {
  const { ActionNotice } = await import('@/components/action-notice')
  cookieJar()
  eq(renderToStaticMarkup(await ActionNotice()), '')
})

test('failed action: the four pages that hold these forms show the notice', async () => {
  const pages = [
    'src/app/(app)/projects/[id]/page.tsx',
    'src/app/(app)/projects/[id]/rooms/[roomId]/page.tsx',
    'src/app/(app)/projects/[id]/images/page.tsx',
    'src/app/(app)/projects/[id]/sheetcard/[key]/page.tsx',
  ]
  const { readFileSync } = await import('node:fs')
  eq(
    pages.map((p) => /<ActionNotice\s*\/>/.test(readFileSync(new URL('../../' + p, import.meta.url), 'utf8'))),
    [true, true, true, true],
  )
})

test('standards route: a push for a new document that already exists is refused as a conflict', () =>
  withApp(async () => {
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a100', content: 'the new text', expected_version: 0 }))
    eq(res.status, 409)
  }, standardsSeed()))

test('standards route: a version that is not a whole number is refused', () =>
  withApp(async () => {
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a100', content: 'the new text', expected_version: 'three' }))
    eq(res.status, 400)
  }, standardsSeed()))

test('outline push: when neither picture can be read the approval is not carried over', () =>
  withApp(async (db) => {
    const body = await jsonOf(await push(PICTURE_A))
    eq([body.carried_over, db.rows('intent_outlines').find((o) => o.id === body.outline_id).status], [false, 'pushed'])
  }, outlineSeed()))

// =====================================================================================
// a, second part (work order of 14 December 2026): two pushes of one standard at the same moment
// =====================================================================================

/** one push of a standard, made from the document as that push read it */
const pushFrom = (db, read, content) => saveStandardVersion(db.client, { existing: read, fields: { content }, note: null })
/** the database between two pushes: right after the document is first read, another save replaces it */
function anotherSaveAfterTheRead(db) {
  const from = db.client.from
  let reads = 0
  db.client.from = (table) => {
    const query = from(table)
    if (table !== 'intent_standards') return query
    // (an awaited object has its `then` called with the two callbacks: it settles by calling one of them)
    query.then = (settled, failed) =>
      query._run().then((answer) => {
        if (query._op === 'select' && reads++ === 0) Object.assign(db.rows('intent_standards')[0], { version: 4, content: 'the other save' })
        return answer
      }).then(settled, failed)
    return query
  }
}
const CONFLICT = 'version conflict: the document is at v4 now, not v3 — it was saved by someone else while this change was being made, so nothing was saved. Read it again and make the change from there.'

test('standards save: a second push made from the same version is a conflict and changes nothing', () =>
  withApp(async (db) => {
    const read = { ...STANDARD }
    const first = await pushFrom(db, read, 'the first push')
    const second = await pushFrom(db, read, 'the second push')
    eq([first.ok, second, db.rows('intent_standards')[0].version, db.rows('intent_standards')[0].content, db.rows('intent_standards_versions').map((h) => [h.version, h.content])],
      [true, { ok: false, conflict: true, error: CONFLICT }, 4, 'the first push', [[3, 'the old text'], [4, 'the first push']]])
  }, standardsSeed()))

test('standards save: the first push stays saved when the second arrives and the history table refuses its row', () =>
  withApp(async (db) => {
    const read = { ...STANDARD }
    await pushFrom(db, read, 'the first push')
    db.state.fail['intent_standards_versions:insert'] = 'duplicate key value violates unique constraint "intent_standards_versions_standard_id_version_key"'
    const second = await pushFrom(db, read, 'the second push')
    eq([second.ok, second.conflict, db.rows('intent_standards')[0].version, db.rows('intent_standards')[0].content, db.rows('intent_standards_versions').length], [false, true, 4, 'the first push', 2])
  }, standardsSeed()))

test('standards save: the conflict is still told when the version that is live now cannot be read', () =>
  withApp(async (db) => {
    const read = { ...STANDARD }
    await pushFrom(db, read, 'the first push')
    db.state.fail['intent_standards:select'] = 'connection lost'
    const second = await pushFrom(db, read, 'the second push')
    eq([second.ok, second.error], [false, 'version conflict: the document is no longer at v3 — it was saved by someone else while this change was being made, so nothing was saved. Read it again and make the change from there.'])
  }, standardsSeed()))

test('standards save: a document that another save replaced is not put back over it', () =>
  withApp(async (db) => {
    db.state.fail['intent_standards_versions:insert'] = 'history table is full'
    const from = db.client.from
    db.client.from = (table) => {
      const query = from(table)
      if (table === 'intent_standards_versions') {
        const insert = query.insert.bind(query)
        query.insert = (payload) => {
          // while this history row is refused, a later save (made from v4) replaces the document
          Object.assign(db.rows('intent_standards')[0], { version: 5, content: 'the later save' })
          return insert(payload)
        }
      }
      return query
    }
    const saved = await pushFrom(db, { ...STANDARD }, 'this push')
    eq([saved.ok, saved.error, db.rows('intent_standards')[0].version, db.rows('intent_standards')[0].content],
      [false, 'the history row for v4 could not be written (history table is full), and the document was not put back to v3, because another save replaced it meanwhile', 5, 'the later save'])
  }, standardsSeed()))

test('standards route: a push that lost the race with another save is answered as a conflict and changes nothing', () =>
  withApp(async (db) => {
    anotherSaveAfterTheRead(db)
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a100', content: 'the new text', expected_version: 3 }))
    const body = await jsonOf(res)
    eq([res.status, body.error, db.rows('intent_standards')[0].content], [409, CONFLICT, 'the other save'])
  }, standardsSeed()))

test('standards action: a save that lost the race with another save is reported and changes nothing', () =>
  withApp(async (db) => {
    anotherSaveAfterTheRead(db)
    const error = await catchRedirect(saveStandard(form({ id: 'std1', content: 'the new text', note: '', expected_version: 3 })))
    eq([decodeURIComponent(redirectOf(error, 'error') || ''), db.rows('intent_standards')[0].content, db.rows('intent_standards_versions').length], [CONFLICT, 'the other save', 1])
  }, standardsSeed()))

// =====================================================================================
// f. Rulebook: the version the editor opened on (work order of 14 December 2026, third part, change 4)
// =====================================================================================

const EDITOR_CONFLICT =
  'version conflict: the document was saved by someone else since your editor opened it (it is at v4 now; your editor opened it at v3), so nothing was saved. Copy your change, reload the page, and save it again from the newer version.'

test('standards action: a save from an editor opened on an older version is a conflict and changes nothing', () =>
  withApp(async (db) => {
    const error = await catchRedirect(saveStandard(form({ id: 'std1', content: 'the new text', note: '', expected_version: 3 })))
    eq([decodeURIComponent(redirectOf(error, 'error') || ''), db.rows('intent_standards')[0].version, db.rows('intent_standards')[0].content, db.rows('intent_standards_versions').length],
      [EDITOR_CONFLICT, 4, 'a later text', 1])
  }, standardsSeed({ intent_standards: [{ ...STANDARD, content: 'a later text', version: 4 }] })))

test('standards action: a save from an editor opened on the live version is saved', () =>
  withApp(async (db) => {
    const error = await catchRedirect(saveStandard(form({ id: 'std1', content: 'the new text', note: '', expected_version: 4 })))
    eq([redirectOf(error, 'saved'), db.rows('intent_standards')[0].version], ['1', 5])
  }, standardsSeed({ intent_standards: [{ ...STANDARD, content: 'a later text', version: 4 }] })))

test('standards action: a save from an editor that does not say its version is refused, and the person is told to reload', () =>
  withApp(async (db) => {
    const error = await catchRedirect(saveStandard(form({ id: 'std1', content: 'the new text', note: '' })))
    eq([/reload the page/.test(decodeURIComponent(redirectOf(error, 'error') || '')), db.rows('intent_standards')[0].version], [true, 3])
  }, standardsSeed()))

test('rulebook page: the editor sends the version it opened on with the save', async () => {
  const { readFileSync } = await import('node:fs')
  const page = readFileSync(new URL('../../src/app/(app)/rulebook/standards/page.tsx', import.meta.url), 'utf8')
  eq(/<input type="hidden" name="expected_version" value=\{current\.version\} \/>/.test(page), true)
})

// =====================================================================================
// g. Two pushes that create the same document at the same moment (work order of 14 December 2026, third part, change 5)
// =====================================================================================

const CREATED_TWICE =
  'version conflict: another push created the document "page-a999" while this one was being made, so nothing was saved. Read the document again, and make your change from its current version.'
const DUPLICATE = { message: 'duplicate key value violates unique constraint "intent_standards_slug_key"', code: '23505' }

test('standards save: a second push that creates a document that now exists is a conflict and writes nothing', () =>
  withApp(async (db) => {
    db.state.fail['intent_standards:insert'] = { ...DUPLICATE }
    const saved = await saveStandardVersion(db.client, { existing: null, fields: { slug: 'page-a999', content: 'a new document' }, note: null })
    eq([saved, db.rows('intent_standards').map((s) => s.slug), db.rows('intent_standards_versions').length], [{ ok: false, conflict: true, error: CREATED_TWICE }, ['page-a100'], 1])
  }, standardsSeed()))

test('standards route: the second of two pushes that create the same document is answered as a conflict', () =>
  withApp(async (db) => {
    db.state.fail['intent_standards:insert'] = { ...DUPLICATE }
    const res = await standardsPost(postJson('/api/standards', { slug: 'page-a999', content: 'a new document', expected_version: 0 }))
    eq([res.status, (await jsonOf(res)).error, db.rows('intent_standards').map((s) => s.slug)], [409, CREATED_TWICE, ['page-a100']])
  }, standardsSeed()))

test('standards save: another database error on a create is not read as a conflict', () =>
  withApp(async (db) => {
    db.state.fail['intent_standards:insert'] = { message: 'connection lost', code: '08006' }
    const saved = await saveStandardVersion(db.client, { existing: null, fields: { slug: 'page-a999', content: 'a new document' }, note: null })
    eq([saved.ok, saved.conflict, saved.error], [false, undefined, 'connection lost'])
  }, standardsSeed()))

await run()
