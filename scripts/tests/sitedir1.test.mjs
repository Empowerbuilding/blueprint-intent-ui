// sitedir1fix1 (26 December 2026):
//  1. SiteEditorModal shows repullJson.error when present, does not persist { ok: false } in sessionStorage,
//     and renders "Try lookup again" which clears the failed lookup cache and re-runs /repull.

import * as RealReact from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__sd1RealReact = RealReact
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

await run()
