// 17 December 2026: the owner's Blueprint channel is STORED ON THE PROJECT (intent_projects.owner_channel).
// The contract answer and the notice channel read the stored value first; the look-up in the portal's list
// of users is only a fall-back, and is reported when it is used. A project is created with its channel, and
// POST /api/projects/owner-channel fills the projects made before.
import { test, eq, ok, run, redirectOf } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, setEnv, portalFor, MICHAEL, MITCH, notices, jsonOf, postJson } from '../test-support/seeds.mjs'

const { GET } = await import('@/app/api/contract/[id]/route')
const { buildAndEmit } = await import('@/lib/emit-core')
const { createProject } = await import('@/app/actions')
// the new files: a tree without them runs the other checks all the same, and fails them
const lib = await import('@/lib/owner-channel').catch(() => null)
const fill = await import('@/app/api/projects/owner-channel/route').catch(() => null)

const MICHAELS_CHANNEL = 'blueprint-michael'
const MITCHS_CHANNEL = 'blueprint-mitch'
const EMISSION = { project_id: 'p1', version: 1, intent_json: { project: { name: 'Example' } }, brief_md: '# Example', emitted_at: '2026-12-16T00:00:00Z', blueprint_status: 'pending', intent_v2_json: null, v2_errors: [] }
const BEFORE = { version: 1, intent_json: { project: { name: 'Example' } }, brief_md: '# Example', emitted_at: '2026-12-16T00:00:00Z', blueprint_status: 'pending' }

/** the project with one emission; created by this person's app user when one is given; storing this channel when one is given */
const projectOf = ({ creator = null, stored, seed = { emissions: [EMISSION] } } = {}) => {
  const db = createFakeDb(emitSeed(seed))
  db.state.user = null
  if (creator) {
    db.rows('intent_projects')[0].created_by = 'u-' + creator.id
    db.state.users['u-' + creator.id] = { id: 'u-' + creator.id, email: creator.email }
  }
  if (stored !== undefined) db.rows('intent_projects')[0].owner_channel = stored
  selectDb(db)
  return db
}
const contract = async () => {
  const url = 'http://test.local/api/contract/p1?version=1'
  const request = Object.assign(new Request(url, { headers: { 'x-prefill-secret': 'prefill-secret' } }), { nextUrl: new URL(url) })
  const res = await GET(request, { params: Promise.resolve({ id: 'p1' }) })
  return [res.status, await jsonOf(res)]
}
/** runs fn with the server log caught; returns what fn returned and the lines written with console.warn */
const withLog = async (fn) => {
  const lines = []
  const before = console.warn
  console.warn = (...args) => lines.push(args.join(' '))
  try {
    return [await fn(), lines]
  } finally {
    console.warn = before
  }
}
const clean = (fn) => async () => {
  const restore = setEnv({
    PREFILL_SECRET: 'prefill-secret',
    PORTAL_URL: 'https://portal.test',
    PORTAL_SUPABASE_SERVICE_KEY: 'portal-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    NEXT_PUBLIC_SUPABASE_URL: 'https://db.test',
    INTENT_NOTIFY_CHANNEL: null,
  })
  try {
    await fn()
  } finally {
    restore()
    delete globalThis.fetch
    selectDb(null)
  }
}
const portalReads = (calls) => calls.filter((c) => c.method === 'GET').length

// ---- the contract answer (src/app/api/contract/[id]/route.ts) ----

test('contract answer: the channel stored on the project is sent, marked as stored, and the portal is not asked', clean(async () => {
  // Michael created it; it was handed to Mitch: the stored channel decides, not who created it
  projectOf({ creator: MICHAEL, stored: MITCHS_CHANNEL })
  const calls = portalFor({ MICHAEL, MITCH })
  const [answer, log] = await withLog(contract)
  eq(answer, [200, { ...BEFORE, channel: MITCHS_CHANNEL, channel_from: 'project' }])
  eq([portalReads(calls), log.length], [0, 0])
}))

test('contract answer: the stored channel does not hang on the portal\'s list of users', clean(async () => {
  projectOf({ creator: MICHAEL, stored: MICHAELS_CHANNEL })
  portalFor({})
  eq(await contract(), [200, { ...BEFORE, channel: MICHAELS_CHANNEL, channel_from: 'project' }])
  projectOf({ stored: MITCHS_CHANNEL })
  portalFor({})
  eq(await contract(), [200, { ...BEFORE, channel: MITCHS_CHANNEL, channel_from: 'project' }])
}))

test('contract answer: a project that stores none is looked up as before, the answer is not marked as stored, and the look-up is reported', clean(async () => {
  projectOf({ creator: MITCH })
  portalFor({ MICHAEL, MITCH })
  const [answer, log] = await withLog(contract)
  eq(answer, [200, { ...BEFORE, channel: MITCHS_CHANNEL }])
  ok(log.length === 1 && log[0].includes('p1') && log[0].includes('stores no owner channel') && log[0].includes('looked up') && log[0].includes(MITCHS_CHANNEL), JSON.stringify(log))
}))

test('contract answer: a stored value that is no Blueprint channel is not sent; the look-up is used and reported', clean(async () => {
  projectOf({ creator: MICHAEL, stored: 'general' })
  portalFor({ MICHAEL, MITCH })
  const [answer, log] = await withLog(contract)
  eq(answer, [200, { ...BEFORE, channel: MICHAELS_CHANNEL }])
  ok(log.length === 1 && log[0].includes('"general"') && log[0].includes('no Blueprint channel'), JSON.stringify(log))
}))

test('contract answer: with none stored and no known owner neither field is sent, and never the channel the server is set to', clean(async () => {
  const restore = setEnv({ INTENT_NOTIFY_CHANNEL: MITCHS_CHANNEL })
  try {
    projectOf({})
    portalFor({ MICHAEL, MITCH })
    const nobody = await contract()
    projectOf({ creator: MICHAEL })
    portalFor({})
    const stranger = await contract()
    eq([nobody, stranger], [[200, BEFORE], [200, BEFORE]])
  } finally {
    restore()
  }
}))

test('contract answer: a database that does not have the column yet is read as before', clean(async () => {
  const db = projectOf({ creator: MICHAEL })
  db.state.fail['intent_projects:select'] = 'column intent_projects.owner_channel does not exist'
  portalFor({ MICHAEL, MITCH })
  const [answer] = await withLog(contract)
  eq(answer, [200, { ...BEFORE, channel: MICHAELS_CHANNEL }])
}))

// ---- the notice (src/lib/notify.ts) ----

test('notice: an emit is announced in the stored channel, also when the portal does not know who created the project', clean(async () => {
  const db = projectOf({ creator: MICHAEL, stored: MITCHS_CHANNEL, seed: { process: 'd1_to_d2' } })
  const calls = portalFor({})
  const result = await buildAndEmit('p1', 'u1', { client: db.client })
  eq([result.ok, result.ok && result.written], [true, true])
  eq(notices(calls).map((n) => n.channel), [MITCHS_CHANNEL])
  ok(result.handoff === 'portal notified (' + MITCHS_CHANNEL + ')', result.handoff)
}))

test('notice: a project that stores none still goes to its creator\'s channel, by the look-up', clean(async () => {
  const db = projectOf({ creator: MITCH, seed: { process: 'd1_to_d2' } })
  const calls = portalFor({ MICHAEL, MITCH })
  const [result, log] = await withLog(() => buildAndEmit('p1', 'u1', { client: db.client }))
  eq([result.ok, notices(calls).map((n) => n.channel), log.filter((l) => l.includes('looked up')).length], [true, [MITCHS_CHANNEL], 1])
}))

// ---- a new project (src/app/actions.ts createProject) ----

const form = (fields) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, String(v))
  return data
}
/** what createProject redirected to, with the database it ran on */
const create = async (person, people) => {
  const db = createFakeDb(emitSeed())
  db.state.user = { id: 'u-' + person.id, email: person.email }
  selectDb(db)
  portalFor(people)
  let to = null
  try {
    await createProject(form({ name: 'New house', client: 'A client', process: 'd1_to_d2' }))
  } catch (e) {
    to = redirectOf(e)
  }
  return { db, to, made: db.rows('intent_projects').filter((p) => p.name === 'New house') }
}

test('new project: it is created with the Blueprint channel of the person who creates it', clean(async () => {
  const mitch = await create(MITCH, { MICHAEL, MITCH })
  const michael = await create(MICHAEL, { MICHAEL, MITCH })
  eq([mitch.made.map((p) => p.owner_channel), michael.made.map((p) => p.owner_channel)], [[MITCHS_CHANNEL], [MICHAELS_CHANNEL]])
  eq([mitch.made[0].created_by, String(mitch.to).startsWith('/projects/' + mitch.made[0].id)], ['u-' + MITCH.id, true])
}))

test('new project: a person the portal names no Blueprint channel for creates nothing, and is told why', clean(async () => {
  const { to, made, db } = await create(MICHAEL, {})
  eq([made.length, db.state.calls.filter((c) => c.table === 'intent_projects' && c.op === 'insert').length], [0, 0])
  const said = new URL(String(to), 'http://test.local').searchParams.get('process_error') || ''
  ok(String(to).startsWith('/projects?') && said.startsWith('Nothing was created') && said.includes('Blueprint channel'), String(to))
}))

// ---- the fill of the projects made before (src/app/api/projects/owner-channel/route.ts) ----

const three = () => {
  const db = createFakeDb(emitSeed())
  db.state.user = null
  db.rows('intent_projects').splice(0, 1,
    { id: 'p-michael', name: 'A Michael', created_by: 'u-michael', emitted_version: 0, process: 'd1_to_d2', status: 'draft' },
    { id: 'p-nobody', name: 'B Nobody', created_by: null, emitted_version: 0, process: 'd1_to_d2', status: 'draft' },
    { id: 'p-stored', name: 'C Stored', created_by: 'u-michael', emitted_version: 0, process: 'd1_to_d2', status: 'draft', owner_channel: MITCHS_CHANNEL },
    { id: 'p-stranger', name: 'D Stranger', created_by: 'u-stranger', emitted_version: 0, process: 'd1_to_d2', status: 'draft' },
  )
  db.state.users['u-michael'] = { id: 'u-michael', email: MICHAEL.email }
  db.state.users['u-stranger'] = { id: 'u-stranger', email: 'stranger@example.test' }
  selectDb(db)
  portalFor({ MICHAEL, MITCH })
  return db
}
const post = async (body, headers) => {
  ok(fill && typeof fill.POST === 'function', 'POST /api/projects/owner-channel is not there')
  const res = await fill.POST(postJson('/api/projects/owner-channel', body, headers))
  return [res.status, await jsonOf(res)]
}
const channels = (db) => Object.fromEntries(db.rows('intent_projects').map((p) => [p.id, p.owner_channel ?? null]))

test('fill: every project that stores none is looked up once; a stored channel is left; what was not found is listed', clean(async () => {
  const db = three()
  const [status, answer] = await post({})
  eq([status, answer.ok, answer.dry, answer.filled, answer.not_found.map((p) => p.id), answer.left], [200, true, false, [{ id: 'p-michael', name: 'A Michael', channel: MICHAELS_CHANNEL }], ['p-nobody', 'p-stranger'], 2])
  ok(answer.not_found[0].why.includes('does not say who created it') && answer.not_found[1].why.includes('names no Blueprint channel'), JSON.stringify(answer.not_found))
  eq(channels(db), { 'p-michael': MICHAELS_CHANNEL, 'p-nobody': null, 'p-stored': MITCHS_CHANNEL, 'p-stranger': null })
}))

test('fill: a dry run says what would be filled and writes nothing', clean(async () => {
  const db = three()
  const [status, answer] = await post({ dry: true })
  eq([status, answer.dry, answer.filled.map((p) => p.id), db.state.calls.filter((c) => c.op !== 'select').length], [200, true, ['p-michael'], 0])
  eq(channels(db)['p-michael'], null)
}))

test('fill: one project is set by hand; a value that is no Blueprint channel, an unknown project and a wrong secret change nothing', clean(async () => {
  const db = three()
  const set = await post({ project_id: 'p-nobody', channel: MITCHS_CHANNEL })
  eq([set[0], set[1].filled, channels(db)['p-nobody']], [200, [{ id: 'p-nobody', name: 'B Nobody', channel: MITCHS_CHANNEL }], MITCHS_CHANNEL])
  const before = JSON.stringify(channels(db))
  const bad = await post({ project_id: 'p-stranger', channel: 'general' })
  const half = await post({ channel: MITCHS_CHANNEL })
  const unknown = await post({ project_id: 'p-none', channel: MITCHS_CHANNEL })
  const noSecret = await post({}, { 'x-prefill-secret': 'wrong' })
  eq([bad[0], half[0], unknown[0], noSecret[0], JSON.stringify(channels(db)) === before], [400, 400, 404, 401, true])
}))

// ---- the rule on its own (src/lib/owner-channel.ts) ----

test('rule: what counts as a Blueprint channel id', () => {
  ok(lib, 'src/lib/owner-channel.ts is not there')
  eq(['blueprint-michael', 'blueprint-mitch', 'general', 'Blueprint-Mitch', 'blueprint-', '', null, 'blueprint-mitch; drop'].map((v) => lib.isBlueprintChannel(v)), [true, true, false, false, false, false, false, false])
})

await run()
