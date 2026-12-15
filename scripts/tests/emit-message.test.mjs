// Change 1 (work order 14 December 2026): the message the app sends when a contract is locked is a
// short event — project, version, process — and no longer carries the pasted contract JSON.
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { emitSeed, ticked, captureFetch, setEnv } from '../test-support/seeds.mjs'

const { buildAndEmit } = await import('@/lib/emit-core')

const LIMIT = 500

async function emitWithMessage(seed, selection) {
  const db = createFakeDb(seed)
  const calls = captureFetch()
  const restore = setEnv({ PORTAL_URL: 'https://portal.test', PORTAL_SUPABASE_SERVICE_KEY: 'portal-key', INTENT_NOTIFY_CHANNEL: null })
  try {
    const result = await buildAndEmit('p1', 'u1', { client: db.client, selection })
    const posted = calls.filter((c) => c.method === 'POST' && c.url.includes('portal_messages'))
    return { result, posted }
  } finally {
    restore()
    delete globalThis.fetch
  }
}

test('emit message: a locked contract posts exactly one message to the portal', async () => {
  const { result, posted } = await emitWithMessage(emitSeed())
  eq([result.ok, result.written, posted.length], [true, true, 1])
})

test('emit message: the message is under 500 characters', async () => {
  const { posted } = await emitWithMessage(emitSeed())
  const content = posted[0].body.content
  ok(typeof content === 'string', 'the message has no text')
  ok(content.length < LIMIT, 'the message is ' + content.length + ' characters; the limit is ' + LIMIT)
})

test('emit message: the pasted contract JSON is gone', async () => {
  const { posted } = await emitWithMessage(emitSeed())
  const content = posted[0].body.content
  eq([content.includes('```'), content.includes('pinned_standards'), content.includes('work_items')], [false, false, false])
})

test('emit message: it names the project, the version and the process', async () => {
  const { posted } = await emitWithMessage(emitSeed())
  const content = posted[0].body.content
  eq([content.includes('Example'), /v1\b/.test(content), content.includes('d1_build')], [true, true, true])
})

test('emit message: it still says where the contract is fetched', async () => {
  const { posted } = await emitWithMessage(emitSeed())
  ok(posted[0].body.content.includes('/api/contract/p1?version=1'), posted[0].body.content)
})

test('emit message: a Custom contract names its own process', async () => {
  const { posted } = await emitWithMessage(emitSeed({ process: 'custom' }), ticked(['a105-a106']))
  eq([posted[0].body.content.includes('custom'), posted[0].body.content.length < LIMIT], [true, true])
})

test('emit message: a long project name still keeps it under 500 characters', async () => {
  const seed = emitSeed()
  seed.intent_projects[0].name = 'A project with a very long name '.repeat(8).trim()
  const { posted } = await emitWithMessage(seed)
  ok(posted[0].body.content.length < LIMIT, 'the message is ' + posted[0].body.content.length + ' characters')
})

// Change 1, second part (Mitch, 15 December 2026): the notice is an event, never an instruction, and
// names no person. It no longer tells Blueprint to wait for anyone's go.
test('emit message: it is an event, not an instruction — nothing to do and nobody named', async () => {
  const { posted } = await emitWithMessage(emitSeed())
  const content = posted[0].body.content
  eq([/approved\s*:\s*true/i.test(content), /Mitch/.test(content), /\bFetch\b/.test(content), /\bDo NOT\b/.test(content)], [false, false, false, false])
})

// ---- the message builder on its own (src/lib/emit-notice.ts) ----
const { emitNotice, EMIT_NOTICE_LIMIT } = await import('@/lib/emit-notice')
const base = { projectId: 'p1', project: 'Example', version: 1, process: 'd1_build', typedWorkItems: 7 }

test('emit notice: a project name that fits is written in full', () => {
  ok(emitNotice(base).startsWith('📋 Intent contract v1 for Example locked & emitted.'), emitNotice(base))
})

test('emit notice: one work item reads in the singular', () => {
  eq([emitNotice({ ...base, typedWorkItems: 1 }).includes('Typed contract: 1 work item.'), emitNotice(base).includes('Typed contract: 7 work items.')], [true, true])
})

test('emit notice: a missing typed contract is said, not hidden', () => {
  ok(emitNotice({ ...base, typedWorkItems: null }).includes('Typed contract: not on this emission.'), emitNotice({ ...base, typedWorkItems: null }))
})

test('emit notice: a 10,000-character project name is shortened and the fetch address survives', () => {
  const text = emitNotice({ ...base, project: 'x'.repeat(10000) })
  eq([text.length < EMIT_NOTICE_LIMIT, text.includes('/api/contract/p1?version=1'), text.includes('… locked & emitted.')], [true, true, true])
})

await run()
