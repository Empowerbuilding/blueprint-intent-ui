// Fix pass 2 (20 December 2026): opening /projects/[id]/canvas may not wait on the canvas engine.
// Loads the real src/lib/canvas/engine.ts against a local node:http server (bypassing stubs/canvas-engine.mjs)
// so timeouts, delays, and offline backoff are exercised end-to-end through ProjectCanvasPage -> ensureSiteRoomIfPresent.
import http from 'node:http'
import { pathToFileURL } from 'node:url'
import { createElement } from 'react'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, houseRow, roomRow } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

let currentEngineUrl = 'http://127.0.0.1:1'
let engineQueryTag = 0

async function loadRealEngineState(projectId, opts) {
  process.env.CANVAS_ENGINE_URL = currentEngineUrl
  const mod = await import(`../../src/lib/canvas/engine.ts?real_engine=${++engineQueryTag}`)
  return opts === undefined ? mod.engineState(projectId) : mod.engineState(projectId, opts)
}

globalThis.__fix2RealEngineState = loadRealEngineState
globalThis.__fix2CreateEl = createElement

const dataModule = (code) => 'data:text/javascript,' + encodeURIComponent(code)
const stubEngineUrl = pathToFileURL(new URL('../test-support/stubs/canvas-engine.mjs', import.meta.url).pathname).href

standInFor({
  'next/link': dataModule(
    "export default function Link({ href, children, ...rest }) { return globalThis.__fix2CreateEl('a', { href, ...rest }, children) }",
  ),
  'next/navigation': dataModule(
    [
      "const thrown = (kind, url) => { const e = new Error('NEXT_' + kind); e.redirect = url || null; e.kind = kind; return e }",
      "export function redirect(url) { throw thrown('REDIRECT', url) }",
      "export function permanentRedirect(url) { throw thrown('REDIRECT', url) }",
      "export function notFound() { throw thrown('NOT_FOUND', null) }",
      "export function useRouter() { return { push() {}, replace() {}, refresh() {} } }",
      "export function usePathname() { return '/projects/p1/canvas' }",
    ].join('; '),
  ),
  '@/lib/canvas/engine': dataModule(
    [
      `export * from ${JSON.stringify(stubEngineUrl)}`,
      'export function engineState(projectId, opts) {',
      '  return globalThis.__fix2RealEngineState(projectId, opts)',
      '}',
    ].join('\n'),
  ),
})

const { default: ProjectCanvasPage } = await import('@/app/(app)/projects/[id]/canvas/page')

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
  delete globalThis.__codieMatrix
  delete globalThis.__codieMatrixFn
  delete globalThis.__codieMatrixReads
  try {
    await fn(db)
  } finally {
    selectDb(null)
    delete globalThis.__codieMatrix
    delete globalThis.__codieMatrixFn
    delete globalThis.__codieMatrixReads
  }
}

async function withFakeNow(initialNow, fn) {
  const realNow = Date.now
  let clock = initialNow
  Date.now = () => clock
  const advance = (ms) => {
    clock += ms
  }
  try {
    await fn({ now: () => clock, advance })
  } finally {
    Date.now = realNow
  }
}

// Case 0: engineState default timeout remains unchanged (10s default preserved for other callers)
// while an explicit opts.timeoutMs overrides it cleanly.
test('fix2 engineState: accepts optional { timeoutMs } while keeping 10s default for other callers', async () => {
  const sockets = new Set()
  const srv = http.createServer((req, res) => {
    if (req.url?.includes('slow750')) {
      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ project_id: 'slow750', rooms: [] }))
      }, 750)
      return
    }
    // hang without answering
  })
  srv.on('connection', (s) => {
    sockets.add(s)
    s.on('close', () => sockets.delete(s))
  })
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
  currentEngineUrl = `http://127.0.0.1:${srv.address().port}`
  try {
    // Default call (no opts) waits past 600ms and succeeds at ~750ms
    const defaultRes = await loadRealEngineState('slow750')
    eq(defaultRes.ok, true)

    // Explicit short timeout aborts quickly
    const t0 = process.hrtime.bigint()
    const shortRes = await loadRealEngineState('hang', { timeoutMs: 120 })
    const elapsed = Number(process.hrtime.bigint() - t0) / 1e6
    eq([shortRes.ok, shortRes.status, shortRes.error], [false, 504, 'engine timeout'])
    ok(elapsed < 500, `expected explicit 120ms timeout to abort < 500ms, got ${Math.round(elapsed)}ms`)
  } finally {
    for (const s of sockets) s.destroy()
    await new Promise((resolve) => srv.close(resolve))
  }
})

// Case 1: The engine never answers — seeding gives up within ~1 second and writes nothing.
test('fix2 case 1: engine never answers — canvas page load gives up within ~1s and writes nothing', async () => {
  let requests = 0
  const sockets = new Set()
  const srv = http.createServer(() => {
    requests++
    // deliberately never responds
  })
  srv.on('connection', (s) => {
    sockets.add(s)
    s.on('close', () => sockets.delete(s))
  })
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
  currentEngineUrl = `http://127.0.0.1:${srv.address().port}`

  try {
    await withFakeNow(1_000_000, async ({ advance }) => {
      await withDb(emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }), async (db) => {
        globalThis.__codieMatrix = null
        const t0 = process.hrtime.bigint()
        const el = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6

        ok(Boolean(el), 'ProjectCanvasPage renders when engine hangs')
        eq(requests, 1)
        ok(elapsedMs < 1100, `expected hung engine to give up within ~1s (600ms timeout), got ${Math.round(elapsedMs)}ms`)
        const writes = db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select')
        eq(writes.length, 0)

        // Advance past the 20s window so later tests start fresh
        advance(25_000)
      })
    })
  } finally {
    for (const s of sockets) s.destroy()
    await new Promise((resolve) => srv.close(resolve))
  }
})

// Case 2: The engine is offline — first page load waits no longer than the short timeout and makes no write;
// a second page load right after it makes no call to the engine at all.
test('fix2 case 2: engine is offline — first load finishes fast with 0 writes; immediate second load makes 0 engine calls', async () => {
  const tmp = http.createServer()
  await new Promise((resolve) => tmp.listen(0, '127.0.0.1', resolve))
  const closedPort = tmp.address().port
  await new Promise((resolve) => tmp.close(resolve))
  currentEngineUrl = `http://127.0.0.1:${closedPort}`

  let engineCalls = 0
  const prevFn = globalThis.__fix2RealEngineState
  globalThis.__fix2RealEngineState = async (projectId, opts) => {
    engineCalls++
    return prevFn(projectId, opts)
  }

  try {
    await withFakeNow(2_000_000, async ({ advance }) => {
      await withDb(emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }), async (db) => {
        globalThis.__codieMatrix = null

        const t0 = process.hrtime.bigint()
        const el1 = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        const elapsed1 = Number(process.hrtime.bigint() - t0) / 1e6

        ok(Boolean(el1), 'first page load renders')
        eq(engineCalls, 1)
        ok(elapsed1 <= 750, `expected first offline load <= short timeout, got ${Math.round(elapsed1)}ms`)
        eq(db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select').length, 0)

        // Second page load right after (2 seconds later, inside 20s window) makes NO call to engine
        advance(2_000)
        const t1 = process.hrtime.bigint()
        const el2 = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        const elapsed2 = Number(process.hrtime.bigint() - t1) / 1e6

        ok(Boolean(el2), 'second page load renders')
        eq(engineCalls, 1)
        ok(elapsed2 < 100, `expected skipped engine load < 100ms, got ${Math.round(elapsed2)}ms`)
        eq(db.state.calls.filter((c) => c.table === 'intent_rooms' && c.op !== 'select').length, 0)

        advance(25_000)
      })
    })
  } finally {
    globalThis.__fix2RealEngineState = prevFn
  }
})

// Case 3: The engine answers normally and holds a SITE entry for this project — the row is seeded once, as before.
test('fix2 case 3: engine answers normally with SITE for this project — row is seeded once', async () => {
  let requests = 0
  const srv = http.createServer((req, res) => {
    requests++
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        project_id: 'p1',
        rooms: [
          { id: '114', code: 'RM 114', status: 'approved' },
          { id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'draft' },
          { id: 'CONCEPT', room: 'CONCEPT', name: 'House Concept & Massing', status: 'draft' },
        ],
      }),
    )
  })
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
  currentEngineUrl = `http://127.0.0.1:${srv.address().port}`

  try {
    await withFakeNow(3_000_000, async () => {
      await withDb(emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }), async (db) => {
        globalThis.__codieMatrix = null

        const el1 = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        eq(requests, 1)
        const siteRows1 = db.rows('intent_rooms').filter((r) => r.section_code === 'SITE')
        eq(siteRows1.length, 1)
        eq([siteRows1[0].name, siteRows1[0].role, siteRows1[0].review_state], ['Site Plan (A100.2)', 'site', 'confirmed'])
        ok(Boolean(el1.props.roomIdByCode.SITE), 'SITE is wired into roomIdByCode on first load')

        // Subsequent load already sees SITE in intent_rooms, so neither seeding nor engine state is repeated
        const el2 = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        eq(requests, 1)
        eq(db.rows('intent_rooms').filter((r) => r.section_code === 'SITE').length, 1)
        ok(Boolean(el2.props.roomIdByCode.SITE), 'SITE remains wired on second load')
      })
    })
  } finally {
    await new Promise((resolve) => srv.close(resolve))
  }
})

// Case 4: 20 seconds after an offline answer, a page load asks the engine again;
// and a successful answer clears the offline state early (does not trigger another 20s cooldown).
test('fix2 case 4: 20 seconds after an offline answer, a page load asks the engine again (and success ends offline state)', async () => {
  let requests = 0
  let mode = 'error'
  const srv = http.createServer((req, res) => {
    requests++
    if (mode === 'error') {
      res.writeHead(502, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: 'engine restarting' }))
      return
    }
    if (mode === 'healthy_no_site') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ project_id: 'p1', rooms: [{ id: '114', code: 'RM 114', status: 'approved' }] }))
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        project_id: 'p1',
        rooms: [{ id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'draft' }],
      }),
    )
  })
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
  currentEngineUrl = `http://127.0.0.1:${srv.address().port}`

  try {
    await withFakeNow(4_000_000, async ({ advance }) => {
      await withDb(emitSeed({ rooms: [houseRow(), roomRow(114, { name: 'Master Bath' })] }), async (db) => {
        globalThis.__codieMatrix = null

        // t = 0s: offline/error answer sets 20s cooldown
        await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        eq(requests, 1)
        eq(db.rows('intent_rooms').some((r) => r.section_code === 'SITE'), false)

        // t = 19.9s: still inside 20s window -> skipped
        mode = 'healthy_no_site'
        advance(19_900)
        await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        eq(requests, 1)

        // t = 20.0s: 20 seconds elapsed -> asks engine again; healthy answer (no SITE yet) ends offline state
        advance(100)
        await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        eq(requests, 2)
        eq(db.rows('intent_rooms').some((r) => r.section_code === 'SITE'), false)

        // t = 21.0s (only 1s later): because the t=20s answer succeeded, offline state is cleared and the next load asks right away
        mode = 'healthy_with_site'
        advance(1_000)
        const el = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
        eq(requests, 3)
        eq(db.rows('intent_rooms').some((r) => r.section_code === 'SITE'), true)
        ok(Boolean(el.props.roomIdByCode.SITE), 'SITE seeded once engine holds SITE')
      })
    })
  } finally {
    await new Promise((resolve) => srv.close(resolve))
  }
})

await run()
