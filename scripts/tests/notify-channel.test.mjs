// Change 3 (work order 14 December 2026): one helper decides which portal channel a notice goes to —
// the project owner's channel, or else the channel the server is set to. It is used everywhere
// the app writes to the portal, so a notice about Michael's project never lands in Mitch's channel.
// (Second part of the work order, change 4: the rule first named "the channel of the last emission"
// between the two. The app never knew such a channel — it was always the server's — so the rule, the
// code and the comments now say only what the app does. Where a notice goes did not change.)
import { test, eq, run } from '../test-support/runner.mjs'
// the picture check is switched on when its module loads, so the setting is made before anything is
// imported and taken away again after (the vision model itself is a stand-in, see scripts/test-support/stubs)
process.env.INTENT_VISION_GATE = '1'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, setEnv, portalFor, MICHAEL, MITCH, notices } from '../test-support/seeds.mjs'

const { notifyChannelFor, blueprintChannelNamed } = await import('@/lib/notify-channel')
const { notifyBlueprint } = await import('@/lib/notify')
const { buildAndEmit } = await import('@/lib/emit-core')
const { rejectOutline } = await import('@/app/outlines-actions')
const { saveStandard } = await import('@/app/standards-actions')
// the picture check is switched on when its module loads, so the setting is made before the import and
// taken away again after it (the vision model itself is a stand-in, see scripts/test-support/stubs)
const { visionGateForOutline } = await import('@/lib/outline-vision')
delete process.env.INTENT_VISION_GATE

const MICHAELS_CHANNEL = 'blueprint-michael'
const MITCHS_CHANNEL = 'blueprint-mitch'
const form = (fields) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, String(v))
  return data
}
/** Michael's project: he created it, and it has one typed room */
const michaelsProject = (extra = {}) => {
  const db = createFakeDb(emitSeed(extra))
  db.rows('intent_projects')[0].created_by = 'u-michael'
  db.state.users['u-michael'] = { id: 'u-michael', email: MICHAEL.email }
  selectDb(db)
  return db
}
const clean = (fn) => async () => {
  const restore = setEnv({
    PORTAL_URL: 'https://portal.test',
    PORTAL_SUPABASE_SERVICE_KEY: 'portal-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    NEXT_PUBLIC_SUPABASE_URL: 'https://db.test',
    INTENT_NOTIFY_CHANNEL: null,
    INTENT_VISION_GATE: null,
  })
  try {
    await fn()
  } finally {
    restore()
    delete globalThis.fetch
    delete globalThis.__codieVisionCheck
    selectDb(null)
  }
}

// ---- the rule on its own (src/lib/notify-channel.ts) ----

test('channel rule: the project owner\'s channel comes first', () => {
  eq(notifyChannelFor({ ownerChannel: MICHAELS_CHANNEL, fallback: 'fallback' }), MICHAELS_CHANNEL)
})

test('channel rule: without a known owner it is the channel the server is set to', () => {
  eq([notifyChannelFor({ ownerChannel: null, fallback: 'fallback' }), notifyChannelFor({ ownerChannel: '', fallback: 'fallback' })], ['fallback', 'fallback'])
})

test('channel rule: there are two steps, the owner and the server\'s channel, and the code and its comments say only that', async () => {
  const { readFileSync } = await import('node:fs')
  const said = ['src/lib/notify-channel.ts', 'src/lib/notify.ts'].map((file) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8')).join('\n')
  eq([/last emission|lastEmissionChannel/i.test(said), Object.keys(await import('@/lib/notify-channel')).includes('emissionChannel')], [false, false])
})

test('channel rule: a person is matched to the Blueprint channel named for them', () => {
  const list = [
    { id: 'blueprint-mitch', name: 'mitch', channel_type: 'dm' },
    { id: 'blueprint-juanito', name: 'juanito', channel_type: 'chat' },
    { id: 'blueprint-michael', name: 'michael', channel_type: 'dm' },
  ]
  eq([blueprintChannelNamed('Michael', list), blueprintChannelNamed('Mitchell', list), blueprintChannelNamed('Larry', list), blueprintChannelNamed('', list)], [MICHAELS_CHANNEL, MITCHS_CHANNEL, null, null])
})

// ---- the one writer (src/lib/notify.ts) ----

test('notice: a notice about Michael\'s project goes to Michael\'s channel, not Mitch\'s', clean(async () => {
  const db = michaelsProject()
  const calls = portalFor({ MICHAEL, MITCH })
  const sent = await notifyBlueprint('outline rejected', { projectId: 'p1', client: db.client, adminClient: db.client })
  eq([sent, notices(calls).map((n) => n.channel)], [true, [MICHAELS_CHANNEL]])
}))

test('notice: a project nobody in the portal owns, already emitted, goes to the channel the server is set to', clean(async () => {
  const db = createFakeDb(emitSeed())
  db.rows('intent_projects')[0].emitted_version = 2
  selectDb(db)
  const calls = portalFor({})
  await notifyBlueprint('outline rejected', { projectId: 'p1', client: db.client, adminClient: db.client })
  eq(notices(calls).map((n) => n.channel), [MICHAELS_CHANNEL])
}))

test('notice: a project with no owner and no emission goes to the channel the server is set to', clean(async () => {
  const db = createFakeDb(emitSeed())
  selectDb(db)
  const calls = portalFor({})
  await notifyBlueprint('outline rejected', { projectId: 'p1', client: db.client, adminClient: db.client })
  eq(notices(calls).map((n) => n.channel), [MICHAELS_CHANNEL])
}))

test('notice: a project with no known owner goes to the channel the server is set to, emitted or not', clean(async () => {
  const db = createFakeDb(emitSeed())
  db.rows('intent_projects')[0].emitted_version = 1
  selectDb(db)
  const restore = setEnv({ INTENT_NOTIFY_CHANNEL: 'blueprint-juanito' })
  try {
    const calls = portalFor({})
    await notifyBlueprint('outline rejected', { projectId: 'p1', client: db.client, adminClient: db.client })
    db.rows('intent_projects')[0].emitted_version = 0
    await notifyBlueprint('outline rejected', { projectId: 'p1', client: db.client, adminClient: db.client })
    eq(notices(calls).map((n) => n.channel), ['blueprint-juanito', 'blueprint-juanito'])
  } finally {
    restore()
  }
}))

test('notice: when the portal cannot say who the owner is, the notice still goes out', clean(async () => {
  const db = michaelsProject()
  const calls = portalFor({})
  const sent = await notifyBlueprint('outline rejected', { projectId: 'p1', client: db.client, adminClient: db.client })
  eq([sent, notices(calls).length], [true, 1])
}))

test('notice: a notice that is about no project follows the person it names as editor', clean(async () => {
  const calls = portalFor({ MICHAEL, MITCH })
  await notifyBlueprint('standards updated', { email: MITCH.email })
  await notifyBlueprint('standards updated', { email: MICHAEL.email })
  await notifyBlueprint('standards updated')
  eq(notices(calls).map((n) => n.channel), [MITCHS_CHANNEL, MICHAELS_CHANNEL, MICHAELS_CHANNEL])
}))

// ---- the four other places that wrote to the portal ----

test('emit handoff: the contract notice for Michael\'s project goes to his channel', clean(async () => {
  const db = michaelsProject()
  const calls = portalFor({ MICHAEL, MITCH })
  const result = await buildAndEmit('p1', 'u-michael', { client: db.client })
  eq([result.ok, notices(calls).map((n) => n.channel)], [true, [MICHAELS_CHANNEL]])
}))

/** Mitch's project: he created it. Its notices must not go to Michael's channel, the fallback */
const mitchsProject = () => {
  const db = createFakeDb(emitSeed())
  db.rows('intent_projects')[0].created_by = 'u-mitch'
  db.state.users['u-mitch'] = { id: 'u-mitch', email: MITCH.email }
  selectDb(db)
  return db
}

test('emit handoff: the contract notice for Mitch\'s project goes to his channel, not the fallback', clean(async () => {
  const db = mitchsProject()
  const calls = portalFor({ MICHAEL, MITCH })
  const result = await buildAndEmit('p1', 'u-mitch', { client: db.client })
  eq([result.ok, notices(calls).map((n) => n.channel)], [true, [MITCHS_CHANNEL]])
}))

test('emit handoff: with the owner unknown it goes to the channel the server is set to', clean(async () => {
  const db = createFakeDb(emitSeed())
  selectDb(db)
  const restore = setEnv({ INTENT_NOTIFY_CHANNEL: 'blueprint-juanito' })
  try {
    const calls = portalFor({})
    await buildAndEmit('p1', null, { client: db.client })
    eq(notices(calls).map((n) => n.channel), ['blueprint-juanito'])
  } finally {
    restore()
  }
}))

test('outline rejected: the notice about Michael\'s project goes to his channel', clean(async () => {
  const db = michaelsProject()
  db.rows('intent_outlines').push({ id: 'o1', project_id: 'p1', room_id: 'room101', outline_type: 'plan', label: 'Zone map', status: 'pushed', feedback: null })
  db.state.user = { id: 'u-mitch', email: MITCH.email }
  const calls = portalFor({ MICHAEL, MITCH })
  await rejectOutline(form({ project_id: 'p1', room_id: 'room101', outline_id: 'o1', feedback: 'door swings the wrong way' }))
  const sent = notices(calls)
  eq([sent.length, sent[0] && sent[0].channel, db.rows('intent_outlines')[0].status], [1, MICHAELS_CHANNEL, 'rejected'])
}))

test('outline rejected: the notice about Mitch\'s project goes to his channel, not the fallback', clean(async () => {
  const db = mitchsProject()
  db.rows('intent_outlines').push({ id: 'o1', project_id: 'p1', room_id: 'room101', outline_type: 'plan', label: 'Zone map', status: 'pushed', feedback: null })
  const calls = portalFor({ MICHAEL, MITCH })
  await rejectOutline(form({ project_id: 'p1', room_id: 'room101', outline_id: 'o1', feedback: 'wrong' }))
  eq(notices(calls).map((n) => n.channel), [MITCHS_CHANNEL])
}))

test('standard saved: the notice follows the person who saved it', clean(async () => {
  const db = createFakeDb({
    intent_standards: [{ id: 'std1', slug: 'page-a100', title: 'A100 Cover Sheet', content: 'old', version: 3, active: true }],
    intent_standards_versions: [],
  })
  selectDb(db)
  db.state.user = { id: 'u-michael', email: MICHAEL.email }
  await saveStandard(form({ id: 'std1', content: 'second draft', note: '', expected_version: 3 })).catch((e) => e)
  const calls = portalFor({ MICHAEL, MITCH })
  db.state.user = { id: 'u-mitch', email: MITCH.email }
  await saveStandard(form({ id: 'std1', content: 'third draft', note: '', expected_version: 4 })).catch((e) => e)
  eq(notices(calls).map((n) => n.channel), [MITCHS_CHANNEL])
}))

test('vision conflict: the notice about Michael\'s project goes to his channel', clean(async () => {
  const db = michaelsProject()
  db.rows('intent_outlines').push({ id: 'o1', project_id: 'p1', room_id: 'room101', outline_type: 'plan', label: 'Zone map', status: 'pushed', checks: {} })
  globalThis.__codieVisionCheck = { status: 'ok', model: 'test', results: [{ topic: 'island', verdict: 'conflict', note: 'no island drawn' }] }
  const calls = portalFor({ MICHAEL, MITCH })
  await visionGateForOutline(db.client, { outlineId: 'o1', projectId: 'p1', roomId: 'room101', storagePath: 'p1/room101/plan.png', outlineType: 'plan', roomName: 'Kitchen' })
  const sent = notices(calls)
  eq([sent.length, sent[0] && sent[0].channel], [1, MICHAELS_CHANNEL])
}))

test('vision conflict: the notice about Mitch\'s project goes to his channel, not the fallback', clean(async () => {
  const db = mitchsProject()
  db.rows('intent_outlines').push({ id: 'o1', project_id: 'p1', room_id: 'room101', outline_type: 'plan', label: 'Zone map', status: 'pushed', checks: {} })
  globalThis.__codieVisionCheck = { status: 'ok', model: 'test', results: [{ topic: 'island', verdict: 'conflict', note: 'no island drawn' }] }
  const calls = portalFor({ MICHAEL, MITCH })
  await visionGateForOutline(db.client, { outlineId: 'o1', projectId: 'p1', roomId: 'room101', storagePath: 'p1/room101/plan.png', outlineType: 'plan', roomName: 'Kitchen' })
  eq(notices(calls).map((n) => n.channel), [MITCHS_CHANNEL])
}))

test('nowhere in the app does a notice about Michael\'s project go to Mitch\'s channel', clean(async () => {
  const db = michaelsProject()
  db.rows('intent_outlines').push({ id: 'o1', project_id: 'p1', room_id: 'room101', outline_type: 'plan', label: 'Zone map', status: 'pushed', checks: {} })
  globalThis.__codieVisionCheck = { status: 'ok', model: 'test', results: [{ topic: 'island', verdict: 'conflict', note: 'no island drawn' }] }
  const calls = portalFor({ MICHAEL, MITCH })
  await buildAndEmit('p1', 'u-michael', { client: db.client })
  await notifyBlueprint('outline rejected', { projectId: 'p1', client: db.client, adminClient: db.client })
  await visionGateForOutline(db.client, { outlineId: 'o1', projectId: 'p1', roomId: 'room101', storagePath: 'p1/room101/plan.png', outlineType: 'plan', roomName: 'Kitchen' })
  const channels = notices(calls).map((n) => n.channel)
  eq([channels.length >= 3, channels.includes(MITCHS_CHANNEL)], [true, false])
}))

await run()
