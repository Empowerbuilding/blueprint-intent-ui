// WHERE THIS BELONGS IN THE APP: scripts/tests/contract-owner.test.mjs
// (the app's own tests are .mjs files in scripts/tests/, run by scripts/test-app.mjs with
// scripts/test-support/register.mjs; this file is plain JavaScript in that form. It was handed over
// under the name new-test.ts; put it in place under the name above.)
//
// Job 2 (16 December 2026): the JSON answer of GET /api/contract/<id>?version=<n> says whose project the
// emission is, in the top-level field "channel": the channel Blueprint shares with the project's owner.
// automation/run_from_emission.py takes the lane of a run from it. A project with no known owner does
// not get the field: the channel the server is set to must never stand in for an owner here.
// "owner" is not sent (see the header of the route): the portal has Mitch as "Mitchell" in these seeds,
// a name the run command refuses, and a named owner stops it from asking the channel.
import { test, eq, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, setEnv, portalFor, MICHAEL, MITCH, jsonOf } from '../test-support/seeds.mjs'

const { GET } = await import('@/app/api/contract/[id]/route')

const MICHAELS_CHANNEL = 'blueprint-michael'
const MITCHS_CHANNEL = 'blueprint-mitch'
/** the one emission of the project, as the table holds it */
const EMISSION = { project_id: 'p1', version: 1, intent_json: { project: { name: 'Example' } }, brief_md: '# Example', emitted_at: '2026-12-16T00:00:00Z', blueprint_status: 'pending', intent_v2_json: null, v2_errors: [] }
/** what the route answered before this change: these five fields, these values */
const BEFORE = { version: 1, intent_json: { project: { name: 'Example' } }, brief_md: '# Example', emitted_at: '2026-12-16T00:00:00Z', blueprint_status: 'pending' }

/** the project with its one emission; created by the app user of this person, when one is given */
const projectOf = (userId, person) => {
  const db = createFakeDb(emitSeed({ emissions: [EMISSION] }))
  db.state.user = null
  if (userId) {
    db.rows('intent_projects')[0].created_by = userId
    db.state.users[userId] = { id: userId, email: person.email }
  }
  selectDb(db)
  return db
}
/** the contract as a machine asks for it: the shared secret, the version */
const contract = async () => {
  const url = 'http://test.local/api/contract/p1?version=1'
  const request = Object.assign(new Request(url, { headers: { 'x-prefill-secret': 'prefill-secret' } }), { nextUrl: new URL(url) })
  const res = await GET(request, { params: Promise.resolve({ id: 'p1' }) })
  return [res.status, await jsonOf(res)]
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

test('contract answer: Michael\'s project carries his channel', clean(async () => {
  projectOf('u-michael', MICHAEL)
  portalFor({ MICHAEL, MITCH })
  eq(await contract(), [200, { ...BEFORE, channel: MICHAELS_CHANNEL }])
}))

test('contract answer: Mitch\'s project carries his channel, not the fallback', clean(async () => {
  projectOf('u-mitch', MITCH)
  portalFor({ MICHAEL, MITCH })
  eq(await contract(), [200, { ...BEFORE, channel: MITCHS_CHANNEL }])
}))

test('contract answer: with no known owner it carries neither an owner nor a channel, and never the channel the server is set to', clean(async () => {
  const restore = setEnv({ INTENT_NOTIFY_CHANNEL: MITCHS_CHANNEL })
  try {
    // nobody created the project
    projectOf(null)
    portalFor({ MICHAEL, MITCH })
    const nobody = await contract()
    // somebody created it, and the portal does not know that person
    projectOf('u-michael', MICHAEL)
    portalFor({})
    const stranger = await contract()
    eq([nobody, stranger], [[200, BEFORE], [200, BEFORE]])
    eq(['owner' in nobody[1], 'channel' in nobody[1], 'owner' in stranger[1], 'channel' in stranger[1]], [false, false, false, false])
  } finally {
    restore()
  }
}))

await run()
