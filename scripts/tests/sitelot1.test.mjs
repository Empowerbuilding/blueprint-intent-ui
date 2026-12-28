// ORDER sitelot1 (27 December 2026):
//  1. The bubble map is not rendered for a project without an address and is rendered for one with an address
//     (across every door: new project, catalog start in CatalogStartPicker, older project).
//  2. Pressing "Look up the lot" sends all four fields (street, city, state, zip) to the lookup route,
//     keeps the answer on the project, and opens the bubble map with the lot.
//  3. A failed lookup keeps the address on the project and shows the engine sentence, "Try lookup again",
//     and "Continue without the lot lines".
//  4. The lot is drawn in feet under the bubbles (lot lines, setbacks with distances, road side, north arrow,
//     no topo), the viewBox holds lot and house together, and the "Lot" switch hides and shows the underlay.
//  5. The house dotted outline lies on the lot where site_plan.house places it (east_ft, north_ft, rotation_deg),
//     defaulting to (0, 0, 0) when a project has no place yet.

import * as RealReact from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__slRealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__slRealReact',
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
  '  const d = globalThis.__slHookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__slHookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn, deps) {',
  '  const d = globalThis.__slHookDriver',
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
  '  const d = globalThis.__slHookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__slHookDriver',
  '  if (!d) return R.useEffect(fn, deps)',
  '  const idx = d.effectIdx++',
  '  const prev = d.effectDeps[idx]',
  '  const changed = !prev || !deps || prev.length !== deps.length || deps.some((v, i) => !Object.is(v, prev[i]))',
  '  d.effectDeps[idx] = deps',
  '  if (changed) d.pendingEffects.push({ idx, fn })',
  '}',
].join('\n')

standInFor({
  react: moduleUrl(reactWrapperSource),
  'next/link': moduleUrl(
    'const R = globalThis.__slRealReact; export default function Link({ href, children, ...rest }) { return R.createElement("a", { href, ...rest }, children); }',
  ),
  'next/navigation': moduleUrl(
    'export const useRouter = () => ({ push() {}, replace() {}, refresh() {} }); export const usePathname = () => "/canvas"; export const useSearchParams = () => new URLSearchParams();',
  ),
})

const { CanvasStudio } = await import('@/components/canvas/live/CanvasStudio')
const { ConceptBubblesWorkspace } = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const { BubbleCanvasEditor } = await import('@/components/canvas/bubbles/BubbleCanvasEditor')
const { seedMichaelStarter, moveBubble } = await import('@/lib/concept-bubbles/model')

// Real Campfire parcel geometry (ad0660ef-969e-4128-8dc6-40a54db3101a, 0.183 ac, realie)
const CAMPFIRE_PARCEL_VERTS = [
  [56.47, -33.35],
  [60.11, 34.48],
  [-59.67, 32.66],
  [-56.82, -35.17],
]

function makeCampfireBootstrap(overrides = {}) {
  const base = {
    ok: true,
    project_id: 'ad0660ef-969e-4128-8dc6-40a54db3101a',
    has_address: true,
    locks_status: 'draft',
    parcel_pull: {
      schema: 'site-parcel-pull/1',
      source: 'realie',
      acreage: 0.183,
      origin_latlng: [29.8992177, -98.3542232],
      parcel: {
        acreage: 0.183,
        origin_latlng: [29.8992177, -98.3542232],
        provenance: 'realie',
        road_edge_index: 3,
        source: 'realie',
        vertices_ft: structuredClone(CAMPFIRE_PARCEL_VERTS),
      },
    },
    topo: {
      contours: [
        {
          elevation_ft: 1008,
          is_index: true,
          points_ft: [
            [-50, -20],
            [50, 20],
          ],
        },
      ],
    },
    site_plan: {
      schema: 'site-plan-canvas/2',
      project_id: 'ad0660ef-969e-4128-8dc6-40a54db3101a',
      source: 'realie',
      parcel: {
        acreage: 0.183,
        origin_latlng: [29.8992177, -98.3542232],
        provenance: 'realie',
        road_edge_index: 0,
        source: 'realie',
        vertices_ft: structuredClone(CAMPFIRE_PARCEL_VERTS),
      },
      road: {
        mode: 'parcel_edge',
        edge_index: 0,
        surface: 'asphalt',
        width_ft: 24,
        label: 'PUBLIC ROAD / R.O.W.',
        centerline_ft: [
          [56.47, -33.35],
          [60.11, 34.48],
        ],
      },
      setbacks: {
        front_ft: 25,
        side_ft: 15,
        rear_ft: 25,
        septic_ft: 5,
        source: 'assumption',
      },
      house: {
        east_ft: 0,
        north_ft: 0,
        rotation_deg: 0,
        ffe_datum_ft: 1008.87,
        footprint_ft: [
          [-22, -36.25],
          [25, -36.25],
          [25, 36.25],
          [-22, 36.25],
        ],
      },
    },
  }
  return { ...base, ...overrides }
}

function createSlotRunner() {
  const slots = new Map()
  const getSlot = (key) => {
    if (!slots.has(key)) {
      slots.set(key, {
        states: [],
        refs: [],
        cbs: {},
        effectDeps: [],
        cleanups: {},
        pendingEffects: [],
        stateIdx: 0,
        refIdx: 0,
        cbIdx: 0,
        effectIdx: 0,
      })
    }
    return slots.get(key)
  }
  const runSlot = (key, fn) => {
    const slot = getSlot(key)
    slot.stateIdx = 0
    slot.refIdx = 0
    slot.cbIdx = 0
    slot.effectIdx = 0
    slot.pendingEffects = []
    const prev = globalThis.__slHookDriver
    globalThis.__slHookDriver = slot
    let tree
    try {
      tree = fn()
    } finally {
      globalThis.__slHookDriver = prev
    }
    for (const eff of slot.pendingEffects.splice(0)) {
      if (typeof slot.cleanups[eff.idx] === 'function') {
        try {
          slot.cleanups[eff.idx]()
        } catch {}
      }
      const cl = eff.fn()
      slot.cleanups[eff.idx] = typeof cl === 'function' ? cl : undefined
    }
    return tree
  }
  const cleanup = () => {
    for (const slot of slots.values()) {
      for (const cl of Object.values(slot.cleanups)) {
        if (typeof cl === 'function') {
          try {
            cl()
          } catch {}
        }
      }
    }
    slots.clear()
  }
  return { runSlot, cleanup }
}

function expandTree(node, runner, prefix = 'root') {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return node
  }
  if (Array.isArray(node)) {
    return node.map((ch, idx) => expandTree(ch, runner, `${prefix}.${idx}`))
  }
  if (typeof node === 'object' && typeof node.type === 'function') {
    const fnName = node.type.name || 'Anon'
    const rendered = runner.runSlot(`${prefix}:${fnName}`, () => node.type(node.props || {}))
    return expandTree(rendered, runner, `${prefix}:${fnName}`)
  }
  if (typeof node === 'object' && node.props && node.props.children !== undefined) {
    return {
      ...node,
      props: {
        ...node.props,
        children: expandTree(node.props.children, runner, `${prefix}>`),
      },
    }
  }
  return node
}

function findNode(node, pred) {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const ch of node) {
      const r = findNode(ch, pred)
      if (r) return r
    }
    return null
  }
  if (pred(node)) return node
  const ch = node.props?.children
  if (ch !== undefined) return findNode(ch, pred)
  return null
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.props?.children)
}

function withFakeDom(fn) {
  const origWin = globalThis.window
  const origDoc = globalThis.document
  const origSS = globalThis.sessionStorage
  const store = new Map()
  const ss = {
    get length() {
      return store.size
    },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(k, String(v))
    },
    removeItem: (k) => {
      store.delete(k)
    },
  }
  globalThis.window = {
    location: { search: '', pathname: '/canvas', hash: '', protocol: 'https:' },
    sessionStorage: ss,
    addEventListener() {},
    removeEventListener() {},
  }
  globalThis.document = {
    cookie: '',
    addEventListener() {},
    removeEventListener() {},
    getElementById() {
      return null
    },
  }
  globalThis.sessionStorage = ss
  return Promise.resolve()
    .then(() => fn(ss))
    .finally(() => {
      globalThis.window = origWin
      globalThis.document = origDoc
      globalThis.sessionStorage = origSS
    })
}

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms))

function parseSvgPointsToBubbleFt(pointsAttr) {
  return pointsAttr
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((pair) => {
      const [sx, sy] = pair.split(',').map(Number)
      return [sx, -sy]
    })
}

// ============================================================================
// Test 1: Bubble map is NOT rendered without an address and IS rendered with one
// ============================================================================
test('sitelot1 (1): the bubble map is not rendered for a project without an address and is rendered for one with an address', async () => {
  const origFetch = globalThis.fetch

  // A. Via CanvasStudio on a new project AND older project without an address
  await withFakeDom(async () => {
    for (const scenario of [
      { pid: 'p-new-noaddr', rooms: [] },
      {
        pid: 'p-older-noaddr',
        rooms: [
          {
            id: '101',
            code: '101',
            name: 'Great Room',
            category: 'Interior',
            level: 'Level 1',
            sheetFile: 'r101.png',
            baselineFile: '',
            engine: 'room/1',
            status: 'draft',
            editableSpec: {},
            transcripts: [],
            shellAndNotes: { dimensions: '', revitElements: [], planNotes: [] },
            knowledgeBase: { standardDoc: '', rules: [] },
          },
          {
            id: 'CONCEPT',
            code: 'CONCEPT',
            name: 'House Concept & Massing',
            category: 'Concept',
            level: 'All Levels',
            sheetFile: '',
            baselineFile: '',
            engine: 'concept_bubbles/1',
            status: 'draft',
            editableSpec: {},
            transcripts: [],
            shellAndNotes: { dimensions: '', revitElements: [], planNotes: [] },
            knowledgeBase: { standardDoc: '', rules: [] },
          },
        ],
      },
    ]) {
      const runner = createSlotRunner()
      try {
        globalThis.fetch = async (input) => {
          const u = String(typeof input === 'string' ? input : input.url)
          if (u.startsWith('/api/canvas/state')) {
            return new Response(
              JSON.stringify({ project_id: scenario.pid, defaultRoomId: 'CONCEPT', rooms: scenario.rooms }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            )
          }
          if (u === `/api/projects/${scenario.pid}/site-editor`) {
            return new Response(
              JSON.stringify({ ok: true, has_address: false, parcel_pull: null }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            )
          }
          if (u === `/api/projects/${scenario.pid}/site-info`) {
            return new Response(
              JSON.stringify({
                ok: true,
                site_info: {
                  project_id: scenario.pid,
                  address: { street: '', city: '', state: '', zip: '', formatted: '' },
                },
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            )
          }
          return new Response(JSON.stringify({ ok: true }), { status: 200 })
        }

        const renderAll = () =>
          expandTree(
            RealReact.createElement(CanvasStudio, {
              projectId: scenario.pid,
              projectLabel: 'No Address Check',
              knownRoomIds: ['CONCEPT'],
            }),
            runner,
          )

        renderAll()
        await wait(25)
        const treeNoAddr = renderAll()

        ok(
          Boolean(findNode(treeNoAddr, (n) => n.props?.['data-testid'] === 'concept-address-step')),
          `${scenario.pid}: renders address step first`,
        )
        const lookupBtn = findNode(treeNoAddr, (n) => n.props?.['data-testid'] === 'btn-lookup-lot')
        ok(Boolean(lookupBtn) && textOf(lookupBtn).trim() === 'Look up the lot', 'shows button "Look up the lot"')
        eq(
          findNode(treeNoAddr, (n) => n.props?.['data-testid'] === 'bubble-canvas-editor'),
          null,
          `${scenario.pid}: bubble map is NOT rendered without an address`,
        )
        eq(
          findNode(treeNoAddr, (n) => n.props?.['data-testid'] === 'open-catalog-picker'),
          null,
          `${scenario.pid}: CatalogStartPicker door is NOT reachable before address`,
        )
        eq(
          findNode(treeNoAddr, (n) => n.props?.['data-testid'] === 'catalog-start-picker'),
          null,
          `${scenario.pid}: CatalogStartPicker drawer is NOT rendered before address`,
        )
      } finally {
        runner.cleanup()
      }
    }

    // B. Project WITH an address skips the address step and renders the bubble map
    const runnerWithAddr = createSlotRunner()
    try {
      const pid = 'p-has-addr'
      globalThis.fetch = async (input) => {
        const u = String(typeof input === 'string' ? input : input.url)
        if (u.startsWith('/api/canvas/state')) {
          return new Response(
            JSON.stringify({ project_id: pid, defaultRoomId: 'CONCEPT', rooms: [] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        }
        if (u === `/api/projects/${pid}/site-editor`) {
          return new Response(JSON.stringify(makeCampfireBootstrap({ project_id: pid })), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        if (u === `/api/projects/${pid}/site-info`) {
          return new Response(
            JSON.stringify({
              ok: true,
              site_info: {
                project_id: pid,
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
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }

      const renderAll = () =>
        expandTree(
          RealReact.createElement(CanvasStudio, {
            projectId: pid,
            projectLabel: 'With Address Check',
            knownRoomIds: ['CONCEPT'],
          }),
          runnerWithAddr,
        )

      renderAll()
      await wait(25)
      const treeWithAddr = renderAll()

      eq(
        findNode(treeWithAddr, (n) => n.props?.['data-testid'] === 'concept-address-step'),
        null,
        'project with address skips address step (no second address editor on bubble screen)',
      )
      ok(
        Boolean(findNode(treeWithAddr, (n) => n.props?.['data-testid'] === 'bubble-canvas-editor')),
        'project with address renders BubbleCanvasEditor',
      )
      ok(
        Boolean(findNode(treeWithAddr, (n) => n.props?.['data-testid'] === 'bubbles-svg-L1')),
        'project with address renders bubbles SVG',
      )
    } finally {
      runnerWithAddr.cleanup()
    }
  }).finally(() => {
    globalThis.fetch = origFetch
  })
})

// ============================================================================
// Test 2: Lookup request carries the four fields (street, city, state, zip)
// ============================================================================
test('sitelot1 (2): the request of the lot lookup carries the four fields (street, city, state, zip) and enforces site-editor checks', async () => {
  const origFetch = globalThis.fetch
  const runner = createSlotRunner()
  const repullBodies = []
  const siteInfoBodies = []
  const pid = 'p-lookup-4fields'

  await withFakeDom(async (ss) => {
    globalThis.fetch = async (input, init) => {
      const u = String(typeof input === 'string' ? input : input.url)
      if (u === `/api/projects/${pid}/site-info` && init?.method === 'PUT') {
        siteInfoBodies.push(JSON.parse(String(init.body)))
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }
      if (u === `/api/projects/${pid}/site-editor/repull` && init?.method === 'POST') {
        repullBodies.push(JSON.parse(String(init.body)))
        return new Response(JSON.stringify(makeCampfireBootstrap({ project_id: pid })), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    const renderWs = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId: pid,
          hasProjectAddress: false,
        }),
        runner,
      )

    let tree = renderWs()

    // Incomplete address check (city missing) -> shows site-editor incomplete_address message, 0 lookup calls
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-street').props.onChange({
      target: { value: '214 River Bluff Rd' },
    })
    tree = renderWs()
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-form').props.onSubmit({
      preventDefault() {},
    })
    tree = renderWs()
    const errNode = findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-error')
    ok(
      Boolean(errNode) && textOf(errNode).includes('street, city, state and ZIP'),
      'enforces site-editor completeness check before calling lookup route',
    )
    eq(repullBodies.length, 0, '0 lookup calls when city is missing')

    // Complete all four fields and press Look up the lot
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-city').props.onChange({
      target: { value: 'Wimberley' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-state').props.onChange({
      target: { value: 'TX' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-zip').props.onChange({
      target: { value: '78676' },
    })
    tree = renderWs()
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-form').props.onSubmit({
      preventDefault() {},
    })
    await wait(25)
    tree = renderWs()

    eq(repullBodies.length, 1, 'called POST /api/projects/[id]/site-editor/repull once')
    eq(
      repullBodies[0],
      {
        address: {
          street: '214 River Bluff Rd',
          city: 'Wimberley',
          state: 'TX',
          zip: '78676',
        },
      },
      'lookup request carries all four fields (street, city, state, zip)',
    )
    eq(
      siteInfoBodies[0],
      {
        street: '214 River Bluff Rd',
        city: 'Wimberley',
        state: 'TX',
        zip: '78676',
      },
      'saved address on project via PUT /api/projects/[id]/site-info',
    )
    ok(ss.length >= 1, 'kept lookup answer in session cache for site editor parity')
    ok(
      Boolean(findNode(tree, (n) => n.props?.['data-testid'] === 'bubble-canvas-editor')),
      'opened bubble map after lookup succeeded',
    )
    ok(
      Boolean(findNode(tree, (n) => n.props?.['data-testid'] === 'bubble-lot-underlay')),
      'lot underlay is rendered under the bubbles from the lookup response',
    )
  }).finally(() => {
    runner.cleanup()
    globalThis.fetch = origFetch
  })
})

// ============================================================================
// Test 3: Failed lookup shows the engine sentence and the ways on; address stays
// ============================================================================
test('sitelot1 (3): a failed lookup keeps the address on the project and shows the engine sentence, Try lookup again, and Continue without the lot lines', async () => {
  const origFetch = globalThis.fetch
  const runner = createSlotRunner()
  const pid = 'p-lot-not-found'
  const engineSentence = 'We could not find a recorded lot at that address. Check the address and try again.'
  let repullCount = 0
  let savedOnProject = null

  await withFakeDom(async () => {
    globalThis.fetch = async (input, init) => {
      const u = String(typeof input === 'string' ? input : input.url)
      if (u === `/api/projects/${pid}/site-info` && init?.method === 'PUT') {
        savedOnProject = JSON.parse(String(init.body))
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }
      if (u === `/api/projects/${pid}/site-editor/repull` && init?.method === 'POST') {
        repullCount += 1
        return new Response(
          JSON.stringify({ ok: false, code: 'lot_not_found', error: engineSentence }),
          { status: 404, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    const renderWs = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId: pid,
          hasProjectAddress: false,
        }),
        runner,
      )

    let tree = renderWs()
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-street').props.onChange({
      target: { value: '999 Unrecorded Ranch Rd' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-city').props.onChange({
      target: { value: 'Blanco' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-state').props.onChange({
      target: { value: 'TX' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-zip').props.onChange({
      target: { value: '78606' },
    })
    tree = renderWs()
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-form').props.onSubmit({
      preventDefault() {},
    })
    await wait(25)
    tree = renderWs()

    // Address stays on the project
    eq(
      savedOnProject,
      { street: '999 Unrecorded Ranch Rd', city: 'Blanco', state: 'TX', zip: '78606' },
      'address stays saved on the project when lot lookup fails',
    )
    eq(
      findNode(tree, (n) => n.props?.['data-testid'] === 'bubble-canvas-editor'),
      null,
      'bubble map still gated while Lot not found state is shown',
    )

    const msgNode = findNode(tree, (n) => n.props?.['data-testid'] === 'concept-lot-not-found-message')
    ok(Boolean(msgNode) && textOf(msgNode).trim() === engineSentence, 'shows exact engine sentence')

    const retryBtn = findNode(tree, (n) => n.props?.['data-testid'] === 'btn-try-lookup-again')
    const contBtn = findNode(tree, (n) => n.props?.['data-testid'] === 'btn-continue-without-lot-lines')
    ok(Boolean(retryBtn) && textOf(retryBtn).trim() === 'Try lookup again', 'shows "Try lookup again"')
    ok(
      Boolean(contBtn) && textOf(contBtn).trim() === 'Continue without the lot lines',
      'shows "Continue without the lot lines"',
    )

    // Pressing "Try lookup again" re-runs the lookup
    await retryBtn.props.onClick()
    await wait(15)
    eq(repullCount, 2, 'Try lookup again re-runs POST /site-editor/repull')

    // Pressing "Continue without the lot lines" enters the bubble map without fake synthetic lot lines
    tree = renderWs()
    findNode(tree, (n) => n.props?.['data-testid'] === 'btn-continue-without-lot-lines').props.onClick()
    tree = renderWs()
    ok(
      Boolean(findNode(tree, (n) => n.props?.['data-testid'] === 'bubble-canvas-editor')),
      'Continue without the lot lines opens BubbleCanvasEditor',
    )
    eq(
      findNode(tree, (n) => n.props?.['data-testid'] === 'bubble-lot-underlay'),
      null,
      'no synthetic lot lines are drawn after Continue without the lot lines',
    )
  }).finally(() => {
    runner.cleanup()
    globalThis.fetch = origFetch
  })
})

// ============================================================================
// Test 4: Lot is drawn in feet, view holds lot and house, Lot switch toggles
// ============================================================================
test('sitelot1 (4): the lot is drawn in feet under the bubbles (setbacks, road side, north arrow, zero topo), the view holds lot and house, and the Lot switch hides/shows it', () => {
  const doc = seedMichaelStarter()
  const bootstrap = makeCampfireBootstrap()

  const html = renderToStaticMarkup(
    RealReact.createElement(BubbleCanvasEditor, {
      doc,
      activeStorey: 'L1',
      splitStoreys: false,
      siteBootstrap: bootstrap,
      refusals: [],
      onChangeStorey: () => {},
      onToggleTwoStoreys: () => {},
      onUpdateDoc: () => {},
    }),
  )

  // Underlay sits UNDER the bubbles in SVG document order
  const underlayIdx = html.indexOf('data-testid="bubble-lot-underlay"')
  const firstBubbleIdx = html.indexOf('data-testid="bubble-node-')
  const outlinesIdx = html.indexOf('data-testid="outlines-layer-l1"')
  ok(underlayIdx > 0 && underlayIdx < firstBubbleIdx && underlayIdx < outlinesIdx, 'lot underlay is drawn beneath bubbles and house outlines')

  // Road side, setbacks with distances, north arrow, and zero topography lines
  ok(html.includes('data-testid="lot-road-side"') && html.includes('PUBLIC ROAD / R.O.W.'), 'draws road side and label')
  ok(
    html.includes('data-testid="lot-setback-polygon"') &&
      html.includes("25&#x27; front") &&
      html.includes("15&#x27; side") &&
      html.includes("25&#x27; rear"),
    'draws setback lines with their distances in feet',
  )
  ok(html.includes('data-testid="lot-north-arrow"'), 'draws north arrow')
  eq(html.includes('1008'), false, 'draws zero topography / elevation contour lines')

  // Parse rendered lot-parcel-polygon points and verify 1:1 edge lengths in feet match Campfire parcel
  const polyMatch = html.match(/data-testid="lot-parcel-polygon"[^>]*points="([^"]+)"/)
  ok(Boolean(polyMatch), 'rendered lot-parcel-polygon')
  const drawnPtsFt = parseSvgPointsToBubbleFt(polyMatch[1])
  eq(drawnPtsFt.length, 4, '4 parcel vertices rendered')

  for (let i = 0; i < 4; i += 1) {
    const aOrig = CAMPFIRE_PARCEL_VERTS[i]
    const bOrig = CAMPFIRE_PARCEL_VERTS[(i + 1) % 4]
    const expectedLenFt = Math.hypot(bOrig[0] - aOrig[0], bOrig[1] - aOrig[1])
    const aDrawn = drawnPtsFt[i]
    const bDrawn = drawnPtsFt[(i + 1) % 4]
    const drawnLenFt = Math.hypot(bDrawn[0] - aDrawn[0], bDrawn[1] - aDrawn[1])
    ok(
      Math.abs(drawnLenFt - expectedLenFt) < 0.08,
      `edge ${i} drawn in exact feet (${drawnLenFt.toFixed(2)}' vs ${expectedLenFt.toFixed(2)}')`,
    )
  }

  // Parse SVG viewBox and verify it holds BOTH the lot and the house together
  const vbMatch = html.match(/data-testid="bubbles-svg-L1"[^>]*viewBox="([^"]+)"/)
  ok(Boolean(vbMatch), 'rendered bubbles-svg-L1 viewBox')
  const [vbMinX, vbMinSvgY, vbW, vbH] = vbMatch[1].split(/\s+/).map(Number)
  const vbMaxX = vbMinX + vbW
  const vbMaxY = -vbMinSvgY
  const vbMinY = vbMaxY - vbH

  for (const [px, py] of [...drawnPtsFt, ...doc.outlines.house.polygon_ft, ...doc.outlines.garage.polygon_ft]) {
    ok(
      px >= vbMinX && px <= vbMaxX && py >= vbMinY && py <= vbMaxY,
      `viewBox [${vbMinX.toFixed(1)}..${vbMaxX.toFixed(1)}, ${vbMinY.toFixed(1)}..${vbMaxY.toFixed(1)}] holds point (${px}, ${py})`,
    )
  }

  // Lot without setbacks omits setback polygon
  const noSbBootstrap = makeCampfireBootstrap({
    site_plan: { ...bootstrap.site_plan, setbacks: { front_ft: 0, side_ft: 0, rear_ft: 0 } },
  })
  const htmlNoSb = renderToStaticMarkup(
    RealReact.createElement(BubbleCanvasEditor, {
      doc,
      activeStorey: 'L1',
      splitStoreys: false,
      siteBootstrap: noSbBootstrap,
      refusals: [],
      onChangeStorey: () => {},
      onToggleTwoStoreys: () => {},
      onUpdateDoc: () => {},
    }),
  )
  eq(htmlNoSb.includes('data-testid="lot-setback-polygon"'), false, 'setback lines omitted when lot has none')

  // Interactive "Lot" switch hides and shows underlay while bubbles move as today
  const runner = createSlotRunner()
  try {
    let curDoc = doc
    const renderEd = () =>
      expandTree(
        RealReact.createElement(BubbleCanvasEditor, {
          doc: curDoc,
          activeStorey: 'L1',
          splitStoreys: false,
          siteBootstrap: bootstrap,
          refusals: [],
          onChangeStorey: () => {},
          onToggleTwoStoreys: () => {},
          onUpdateDoc: (next) => {
            curDoc = next
          },
        }),
        runner,
      )

    let tree = renderEd()
    const lotToggle = findNode(tree, (n) => n.props?.['data-testid'] === 'toggle-lot-underlay')
    ok(Boolean(lotToggle) && textOf(lotToggle).includes('Lot'), 'renders "Lot" switch')
    ok(Boolean(findNode(tree, (n) => n.props?.['data-testid'] === 'bubble-lot-underlay')), 'underlay visible when Lot switch is ON')

    // Turn Lot OFF
    lotToggle.props.onClick()
    tree = renderEd()
    eq(
      findNode(tree, (n) => n.props?.['data-testid'] === 'bubble-lot-underlay'),
      null,
      'underlay hidden when Lot switch is OFF',
    )

    // Turn Lot back ON and verify moving a bubble still works identically
    findNode(tree, (n) => n.props?.['data-testid'] === 'toggle-lot-underlay').props.onClick()
    curDoc = moveBubble(curDoc, curDoc.bubbles[0].id, 31.5, 29.0)
    tree = renderEd()
    ok(Boolean(findNode(tree, (n) => n.props?.['data-testid'] === 'bubble-lot-underlay')), 'underlay visible again when Lot switch is ON')
    eq([curDoc.bubbles[0].cx_ft, curDoc.bubbles[0].cy_ft], [31.5, 29.0], 'bubble movement works unchanged')
  } finally {
    runner.cleanup()
  }
})

// ============================================================================
// Test 5: House dotted outline lies at site_plan.house (east_ft, north_ft, rotation_deg)
// ============================================================================
test('sitelot1 (5): the house dotted outline lies on the lot at (east_ft, north_ft, rotation_deg) of site_plan.house, and defaults to (0, 0, 0) when unplaced', () => {
  const doc = seedMichaelStarter()

  // Helper: recover the rendered house dotted outline center and [east_ft, north_ft, rotation_deg] in lot space directly from the rendered SVG vertices!
  function measureRenderedHouseOnLot(bootstrap) {
    const html = renderToStaticMarkup(
      RealReact.createElement(BubbleCanvasEditor, {
        doc,
        activeStorey: 'L1',
        splitStoreys: false,
        siteBootstrap: bootstrap,
        refusals: [],
        onChangeStorey: () => {},
        onToggleTwoStoreys: () => {},
        onUpdateDoc: () => {},
      }),
    )
    // Measure the rendered dotted outline bounding box directly from the SVG markup
    let minHx = Infinity,
      minHy = Infinity,
      maxHx = -Infinity,
      maxHy = -Infinity
    const outlineLayerIdx = html.indexOf('data-testid="outlines-layer-l1"')
    const outlineEndIdx = html.indexOf('data-testid="direction-pill-', outlineLayerIdx)
    const outlineHtml =
      outlineLayerIdx >= 0 ? html.slice(outlineLayerIdx, outlineEndIdx > outlineLayerIdx ? outlineEndIdx : undefined) : html
    for (const m of outlineHtml.matchAll(/<polygon[^>]*points="([^"]+)"/g)) {
      for (const [x, y] of parseSvgPointsToBubbleFt(m[1])) {
        if (x < minHx) minHx = x
        if (y < minHy) minHy = y
        if (x > maxHx) maxHx = x
        if (y > maxHy) maxHy = y
      }
    }
    const houseCenterBubbleFt = [(minHx + maxHx) * 0.5, (minHy + maxHy) * 0.5]

    const polyMatch = html.match(/data-testid="lot-parcel-polygon"[^>]*points="([^"]+)"/)
    ok(Boolean(polyMatch), 'rendered lot-parcel-polygon for placement check')
    const drawnVerts = parseSvgPointsToBubbleFt(polyMatch[1])

    // Recover the rigid mapping B(L) = originB + e_lot * L_east + n_lot * L_north from v0 and v1 of Campfire parcel
    const [e0, n0] = CAMPFIRE_PARCEL_VERTS[0]
    const [e1, n1] = CAMPFIRE_PARCEL_VERTS[1]
    const de = e1 - e0
    const dn = n1 - n0
    const lenSq = de * de + dn * dn
    const dBx = drawnVerts[1][0] - drawnVerts[0][0]
    const dBy = drawnVerts[1][1] - drawnVerts[0][1]
    // Notice in B(L): dB = R(-theta) * (de, dn) = (de*cos + dn*sin, -de*sin + dn*cos)
    const cosT = (dBx * de + dBy * dn) / lenSq
    const sinT = (dBx * dn - dBy * de) / lenSq
    const rotDeg = (Math.atan2(sinT, cosT) * 180) / Math.PI

    // Lot origin B([0, 0]) = drawnVerts[0] - R(-theta) * (e0, n0)
    const lotOriginBx = drawnVerts[0][0] - (e0 * cosT + n0 * sinT)
    const lotOriginBy = drawnVerts[0][1] - (-e0 * sinT + n0 * cosT)

    // House center relative to lot origin, mapped back to lot (east_ft, north_ft) via R(+theta)
    const ux = houseCenterBubbleFt[0] - lotOriginBx
    const uy = houseCenterBubbleFt[1] - lotOriginBy
    const measuredEastFt = ux * cosT - uy * sinT
    const measuredNorthFt = ux * sinT + uy * cosT

    const northMatch = html.match(/data-testid="lot-north-arrow"[^>]*data-angle-deg="([^"]+)"/)
    const northAngleDeg = northMatch ? Number(northMatch[1]) : NaN
    return { measuredEastFt, measuredNorthFt, rotDeg, northAngleDeg, html }
  }

  // Case A: Project with parcel_pull only (no site_plan.house placement yet) -> defaults to (0, 0, 0°)
  const unplacedBootstrap = {
    ok: true,
    has_address: true,
    parcel_pull: makeCampfireBootstrap().parcel_pull,
    site_plan: null,
  }
  const mA = measureRenderedHouseOnLot(unplacedBootstrap)
  ok(
    Math.abs(mA.measuredEastFt) < 0.1 && Math.abs(mA.measuredNorthFt) < 0.1 && Math.abs(mA.rotDeg) < 0.1,
    `unplaced project defaults to site-editor origin (0, 0, 0°), got (${mA.measuredEastFt.toFixed(2)}, ${mA.measuredNorthFt.toFixed(2)}, ${mA.rotDeg.toFixed(2)}°)`,
  )

  // Case B: Placed at east_ft = 28, north_ft = -14, rotation_deg = 0
  const bootB = makeCampfireBootstrap()
  bootB.site_plan.house.east_ft = 28
  bootB.site_plan.house.north_ft = -14
  bootB.site_plan.house.rotation_deg = 0
  const mB = measureRenderedHouseOnLot(bootB)
  ok(
    Math.abs(mB.measuredEastFt - 28) < 0.1 &&
      Math.abs(mB.measuredNorthFt - -14) < 0.1 &&
      Math.abs(mB.rotDeg - 0) < 0.1,
    `house drawn at (28, -14, 0°), got (${mB.measuredEastFt.toFixed(2)}, ${mB.measuredNorthFt.toFixed(2)}, ${mB.rotDeg.toFixed(2)}°)`,
  )

  // Case C: Placed at east_ft = 20, north_ft = 10, rotation_deg = 90
  const bootC = makeCampfireBootstrap()
  bootC.site_plan.house.east_ft = 20
  bootC.site_plan.house.north_ft = 10
  bootC.site_plan.house.rotation_deg = 90
  const mC = measureRenderedHouseOnLot(bootC)
  ok(
    Math.abs(mC.measuredEastFt - 20) < 0.1 &&
      Math.abs(mC.measuredNorthFt - 10) < 0.1 &&
      Math.abs(mC.rotDeg - 90) < 0.1 &&
      mC.northAngleDeg === 90,
    `house drawn at (20, 10, 90°) with rotated north arrow, got (${mC.measuredEastFt.toFixed(2)}, ${mC.measuredNorthFt.toFixed(2)}, ${mC.rotDeg.toFixed(2)}°, north=${mC.northAngleDeg}°)`,
  )
})

await run()
