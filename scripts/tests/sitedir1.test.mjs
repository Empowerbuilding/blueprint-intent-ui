// sitedir1fix1 (26 December 2026):
//  1. SiteEditorModal shows repullJson.error when present, does not persist { ok: false } in sessionStorage,
//     and renders "Try lookup again" which clears the failed lookup cache and re-runs /repull.
//  2. bad_request matches engine sentence, and open/save timeouts describe opening or saving instead of lot lookup.

import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as RealReact from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(here, '../..')
const realEngineMod = await import(pathToFileURL(path.resolve(ROOT, 'src/lib/canvas/engine.ts')).href)

globalThis.__sd1RealReact = RealReact
globalThis.__sd1RealEngine = realEngineMod
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__sd1RealReact',
  'export default R',
  'export const createElement = R.createElement',
  'export const Fragment = R.Fragment',
  'export const createContext = R.createContext',
  'export const forwardRef = R.forwardRef',
  'export const memo = R.memo',
  'export const Children = R.Children',
  'export const cloneElement = R.cloneElement',
  'export const isValidElement = R.isValidElement',
  'export function useState(init) {',
  '  const d = globalThis.__sd1HookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__sd1HookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn, deps) {',
  '  const d = globalThis.__sd1HookDriver',
  '  if (!d) return R.useCallback(fn, deps || [])',
  '  const idx = (d.cbIdx = (d.cbIdx || 0) + 1)',
  '  d.cbs = d.cbs || {}',
  '  const prev = d.cbs[idx]',
  '  const same = prev && deps && prev.deps && deps.length === prev.deps.length && deps.every((v, i) => Object.is(v, prev.deps[i]))',
  '  if (same) return prev.fn',
  '  d.cbs[idx] = { fn, deps }',
  '  return fn',
  '}',
  'export function useRef(init) {',
  '  const d = globalThis.__sd1HookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__sd1HookDriver',
  '  if (!d) return R.useEffect(fn, deps)',
  '  const idx = d.effectIdx++',
  '  const prev = d.effectDeps[idx]',
  '  const changed = !prev || !deps || deps.length !== prev.length || deps.some((v, i) => !Object.is(v, prev[i]))',
  '  if (changed) { d.effectDeps[idx] = deps; d.pendingEffects.push({ idx, fn }) }',
  '}',
].join('\n')

const stubEngineUrl = pathToFileURL(path.resolve(here, '../test-support/stubs/canvas-engine.mjs')).href

standInFor({
  react: moduleUrl(reactWrapperSource),
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__sd1RealReact.createElement('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    [
      "export function useRouter() { return { push() {}, replace() {}, refresh() {} } }",
      "export function usePathname() { return '/projects/p1/canvas' }",
    ].join('; '),
  ),
  '@/lib/canvas/engine': moduleUrl(
    [
      `export * from ${JSON.stringify(stubEngineUrl)}`,
      'export function engineSiteEditorGet(projectId, opts) { return globalThis.__sd1RealEngine.engineSiteEditorGet(projectId, opts) }',
      'export function engineSiteEditorSave(projectId, body, opts) { return globalThis.__sd1RealEngine.engineSiteEditorSave(projectId, body, opts) }',
    ].join('\n'),
  ),
})

const {
  SiteEditorModal,
  clearSiteLotLookupCache,
} = await import('@/components/canvas/site-editor/SiteEditorModal')

function makeDriver() {
  return {
    states: {},
    refs: {},
    effectDeps: {},
    cbs: {},
    pendingEffects: [],
    stateIdx: 0,
    refIdx: 0,
    effectIdx: 0,
    cbIdx: 0,
  }
}

function resetIndices(driver) {
  driver.stateIdx = 0
  driver.refIdx = 0
  driver.effectIdx = 0
  driver.cbIdx = 0
}

function flushDriver(driver, cleanups) {
  for (const eff of driver.pendingEffects.splice(0)) {
    const c = eff.fn()
    if (typeof c === 'function' && cleanups) cleanups.push(c)
  }
}

function findNode(node, pred) {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findNode(child, pred)
      if (hit) return hit
    }
    return null
  }
  if (pred(node)) return node
  if (typeof node.type === 'function' && node.type !== SiteEditorModal) {
    try {
      const sub = node.type(node.props)
      const hit = findNode(sub, pred)
      if (hit) return hit
    } catch {
      // ignore stateful child expansion outside active driver
    }
  }
  return findNode(node.props?.children, pred)
}

function makeStudyBootstrap(projectId = 'p1') {
  return {
    ok: true,
    project_id: projectId,
    has_address: false,
    locks_status: 'draft',
    mapbox_token: null,
    parcel_pull: null,
    topo: null,
    house_detail: {
      footprint_ft: [
        [-20, -25],
        [20, -25],
        [20, 25],
        [-20, 25],
      ],
    },
    site_plan: null,
  }
}

function makePulledLotResponse() {
  return {
    ok: true,
    has_address: true,
    parcel_pull: {
      schema: 'site-parcel-pull/1',
      source: 'realie',
      parcel: {
        vertices_ft: [
          [-75, -90],
          [75, -90],
          [75, 90],
          [-75, 90],
        ],
        origin_latlng: [30.2752, -98.8719],
      },
    },
    site_plan: {
      schema: 'site-plan/2',
      source: 'realie',
      parcel: {
        vertices_ft: [
          [-75, -90],
          [75, -90],
          [75, 90],
          [-75, 90],
        ],
        origin_latlng: [30.2752, -98.8719],
      },
      setbacks: { front_ft: 25, rear_ft: 20, left_ft: 10, right_ft: 10 },
      house: {
        center_ft: [0, 0],
        rotation_deg: 0,
        footprint_ft: [
          [-20, -25],
          [20, -25],
          [20, 25],
          [-20, 25],
        ],
        concrete_aprons_ft: [],
        garage_face: 'S',
      },
      driveway: { enabled: true, approach_edge: 'S', width_ft: 16, fire_apron_width_ft: 20, surface: 'concrete' },
      utilities: {
        water: { mode: 'off', point_ft: null },
        sewer: { mode: 'off', point_ft: null },
        septic: { enabled: false, polygon_ft: null },
        electrical: { mode: 'off', point_ft: null },
        gas: { mode: 'off', point_ft: null },
      },
    },
  }
}

function withFakeBrowser(fn) {
  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const mem = new Map()
  const fakeStorage = {
    get length() {
      return mem.size
    },
    key: (i) => Array.from(mem.keys())[i] ?? null,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      mem.set(k, String(v))
    },
    removeItem: (k) => {
      mem.delete(k)
    },
  }
  globalThis.sessionStorage = fakeStorage
  globalThis.window = {
    location: { search: '', pathname: '/projects/p-retry/canvas', hash: '', protocol: 'https:' },
    history: { replaceState() {} },
    sessionStorage: fakeStorage,
    addEventListener() {},
    removeEventListener() {},
  }
  globalThis.document = {
    createElement: () => ({ style: {}, getContext: () => null }),
  }
  return Promise.resolve()
    .then(() => fn({ mem, fakeStorage }))
    .finally(() => {
      globalThis.window = origWindow
      globalThis.document = origDocument
      globalThis.sessionStorage = origSessionStorage
    })
}

test('1 (Change 1): SiteEditorModal shows repullJson.error sentence, keeps no failure in sessionStorage, and Try lookup again clears failure and succeeds', async () => {
  const origFetch = globalThis.fetch
  try {
    await withFakeBrowser(async ({ mem }) => {
      clearSiteLotLookupCache()

      let repullAttempt = 0
      const engineSentence = 'The lot records service did not answer just now. Try again in a minute.'
      globalThis.fetch = async (input, init) => {
        const u = String(typeof input === 'string' ? input : input.url)
        if (u === '/api/projects/p-retry/site-editor' && (!init?.method || init.method === 'GET')) {
          return new Response(JSON.stringify(makeStudyBootstrap('p-retry')), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        if (u === '/api/projects/p-retry/site-info') {
          return new Response(
            JSON.stringify({
              ok: true,
              site_info: {
                project_id: 'p-retry',
                address: {
                  street: '1420 Ranch Road 1376',
                  city: 'Fredericksburg',
                  state: 'TX',
                  zip: '78624',
                  formatted: '1420 Ranch Road 1376, Fredericksburg, TX 78624',
                },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        }
        if (u === '/api/projects/p-retry/site-editor/repull' && init?.method === 'POST') {
          repullAttempt += 1
          if (repullAttempt === 1) {
            return new Response(
              JSON.stringify({ ok: false, code: 'lot_service_unavailable', error: engineSentence }),
              { status: 502, headers: { 'content-type': 'application/json' } },
            )
          }
          return new Response(JSON.stringify(makePulledLotResponse()), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        throw new Error('Unexpected URL: ' + u)
      }

      const driver = makeDriver()
      const cleanups = []
      globalThis.__sd1HookDriver = driver
      const renderModal = () => {
        resetIndices(driver)
        return SiteEditorModal({
          projectId: 'p-retry',
          projectLabel: 'Hill Country Barn',
          roomLocked: false,
          hasSavedSitePlan: false,
          onClose() {},
          onSaved() {},
        })
      }

      try {
        renderModal()
        flushDriver(driver, cleanups)
        await new Promise((r) => setTimeout(r, 25))
        let tree = renderModal()
        flushDriver(driver, cleanups)
        let html = renderToStaticMarkup(tree)

        eq(repullAttempt, 1, 'first open ran lookup once')
        ok(html.includes(engineSentence), 'modal displays repullJson.error sentence from server')
        eq(html.includes('The lot was not found for'), false, 'modal does not overwrite engine sentence with fixed fallback')
        eq(mem.size, 0, 'failed lookup is NOT saved in window.sessionStorage across F5 reloads')

        const retryBtn = findNode(tree, (n) => n?.props?.['data-testid'] === 'site-editor-retry-lookup')
        ok(Boolean(retryBtn), 'Try lookup again button is rendered on failed lookup')

        // Click "Try lookup again" inside the open modal
        retryBtn.props.onClick()
        renderModal()
        flushDriver(driver, cleanups)
        await new Promise((r) => setTimeout(r, 25))
        tree = renderModal()
        flushDriver(driver, cleanups)
        html = renderToStaticMarkup(tree)

        eq(repullAttempt, 2, 'pressing Try lookup again cleared failure and ran /repull a second time')
        eq(html.includes('data-testid="site-editor-lookup-failed"'), false, 'failure banner cleared after retry succeeded')
        ok(html.includes('0.62 ac parcel'), 'pulled parcel loaded after retry succeeded')
        eq(mem.size, 1, 'succeeded lookup IS cached in sessionStorage')
      } finally {
        for (const c of cleanups) {
          try {
            c()
          } catch {}
        }
        delete globalThis.__sd1HookDriver
      }
    })
  } finally {
    clearSiteLotLookupCache()
    globalThis.fetch = origFetch
  }
})

test('2 (Change 3): bad_request sentence matches engine and open/save timeouts name opening or saving instead of lot lookup', async () => {
  const { SITE_EDITOR_MESSAGES, siteEditorMessage } = await import('@/lib/site-editor-messages')
  eq(
    siteEditorMessage('bad_request'),
    'We could not open this project. Reload the page and try again.',
    'bad_request matches engine HOMEOWNER_MESSAGES["bad_request"]',
  )
  eq(
    SITE_EDITOR_MESSAGES.bad_request,
    'We could not open this project. Reload the page and try again.',
    'SITE_EDITOR_MESSAGES.bad_request matches engine',
  )

  const origFetch = globalThis.fetch
  try {
    globalThis.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        const abortErr = () => {
          const e = new Error('This operation was aborted')
          e.name = 'AbortError'
          reject(e)
        }
        if (init?.signal?.aborted) return abortErr()
        init?.signal?.addEventListener('abort', abortErr, { once: true })
      })

    const openTo = await realEngineMod.engineSiteEditorGet('11111111-2222-4333-8444-555555555555', {
      timeoutMs: 15,
    })
    eq(openTo.ok, false, 'open timeout fails cleanly')
    eq(openTo.status, 504, 'open timeout status 504')
    eq(openTo.code, 'engine_timeout', 'open timeout code')
    eq(
      openTo.error,
      'Opening your site plan took too long. Try again in a minute.',
      'open timeout names opening the site plan, not lot lookup',
    )
    eq(openTo.error.includes('lot lookup'), false, 'open timeout does not say lot lookup')

    const saveTo = await realEngineMod.engineSiteEditorSave(
      '11111111-2222-4333-8444-555555555555',
      { sitePlan: { version: 'v1' } },
      { timeoutMs: 15 },
    )
    eq(saveTo.ok, false, 'save timeout fails cleanly')
    eq(saveTo.status, 504, 'save timeout status 504')
    eq(saveTo.code, 'engine_timeout', 'save timeout code')
    eq(
      saveTo.error,
      'Saving your site plan took too long. Try again in a minute.',
      'save timeout names saving the site plan, not lot lookup',
    )
    eq(saveTo.error.includes('lot lookup'), false, 'save timeout does not say lot lookup')

    // Repull timeout still names the lot lookup
    const pid = '11111111-2222-4333-8444-555555555555'
    const uid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
    const seed = emitSeed()
    seed.intent_projects = [{ id: pid, name: 'Oak Ridge Residence', status: 'design', created_by: uid }]
    const db = createFakeDb(seed)
    db.state.user = { id: uid, email: 'homeowner@example.test' }
    selectDb(db)
    try {
      globalThis.fetch = async () => {
        const e = new Error('This operation was aborted')
        e.name = 'AbortError'
        throw e
      }
      const repullRoute = await import('@/app/api/projects/[id]/site-editor/repull/route')
      const repullRes = await repullRoute.POST(
        new Request(`http://localhost/api/projects/${pid}/site-editor/repull`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            address: { street: '742 Test Rd', city: 'Boerne', state: 'TX', zip: '78006' },
          }),
        }),
        { params: Promise.resolve({ id: pid }) },
      )
      const repullBody = await repullRes.json()
      eq(repullRes.status, 504, 'repull timeout status 504')
      eq(
        repullBody.error,
        'The lot lookup took too long. Try again in a minute.',
        'repull timeout still names the lot lookup',
      )
    } finally {
      selectDb(null)
    }
  } finally {
    globalThis.fetch = origFetch
  }
})

test('3 (Change 5): site-editor GET/PUT and repull POST send auth.project.name to the engine', async () => {
  const pid = '22222222-3333-4444-8555-666666666666'
  const uid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
  const realName = 'Madison Hill — Creek Ranch'
  const seed = emitSeed()
  seed.intent_projects = [{ id: pid, name: realName, status: 'design', created_by: uid }]
  const db = createFakeDb(seed)
  db.state.user = { id: uid, email: 'homeowner@example.test' }
  selectDb(db)

  const seen = []
  const origFetch = globalThis.fetch
  try {
    globalThis.fetch = async (url, init) => {
      const headers = init?.headers ?? {}
      const rawBody = typeof init?.body === 'string' ? JSON.parse(init.body) : null
      seen.push({
        url: String(url),
        method: init?.method || 'GET',
        headers,
        body: rawBody,
      })
      return new Response(JSON.stringify({ ok: true, project_id: pid, version: 'v1', room: { id: 'SITE' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }

    const siteRoute = await import('@/app/api/projects/[id]/site-editor/route')
    const repullRoute = await import('@/app/api/projects/[id]/site-editor/repull/route')

    const getRes = await siteRoute.GET(new Request(`http://localhost/api/projects/${pid}/site-editor`), {
      params: Promise.resolve({ id: pid }),
    })
    eq(getRes.status, 200, 'GET site-editor 200')
    eq(seen.length, 1, 'GET forwarded once')
    eq(
      decodeURIComponent(seen[0].headers['x-project-name'] || ''),
      realName,
      'GET sends auth.project.name in x-project-name header',
    )

    const putRes = await siteRoute.PUT(
      new Request(`http://localhost/api/projects/${pid}/site-editor`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sitePlan: { schema: 'site-plan-canvas/2' } }),
      }),
      { params: Promise.resolve({ id: pid }) },
    )
    eq(putRes.status, 200, 'PUT site-editor 200')
    eq(seen.length, 2, 'PUT forwarded once')
    eq(seen[1].body?.project_name, realName, 'PUT sends auth.project.name as project_name in body')
    eq(
      decodeURIComponent(seen[1].headers['x-project-name'] || ''),
      realName,
      'PUT sends auth.project.name in x-project-name header',
    )

    const repRes = await repullRoute.POST(
      new Request(`http://localhost/api/projects/${pid}/site-editor/repull`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          address: { street: '742 Test Rd', city: 'Boerne', state: 'TX', zip: '78006' },
        }),
      }),
      { params: Promise.resolve({ id: pid }) },
    )
    eq(repRes.status, 200, 'POST repull 200')
    eq(seen.length, 3, 'POST repull forwarded once')
    eq(seen[2].body?.project_name, realName, 'POST repull sends auth.project.name as project_name in body')
    eq(
      decodeURIComponent(seen[2].headers['x-project-name'] || ''),
      realName,
      'POST repull sends auth.project.name in x-project-name header',
    )
  } finally {
    globalThis.fetch = origFetch
    selectDb(null)
  }
})

await run()
