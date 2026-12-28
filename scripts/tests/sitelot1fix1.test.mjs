// ORDER sitelot1fix1 (27 December 2026):
//  (a) When a lot arrives for a project (lookup answers, or the bubble screen opens with a lot already there)
//      and the map still holds the untouched starting map's directions, the driveway and front door take the
//      side facing the lot's road and the view takes the opposite side, once (writing a mark in the document).
//  (b) A direction set by a person (or a map already laid out by a person) stays untouched when a lot arrives.
//  (c) The band of the road lies on the road edge of the lot: the same line, the same angle, flush at both ends.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as RealReact from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__slfRealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__slfRealReact',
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
  '  const d = globalThis.__slfHookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__slfHookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn, deps) {',
  '  const d = globalThis.__slfHookDriver',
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
  '  const d = globalThis.__slfHookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__slfHookDriver',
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
    'const R = globalThis.__slfRealReact; export default function Link({ href, children, ...rest }) { return R.createElement("a", { href, ...rest }, children); }',
  ),
  'next/navigation': moduleUrl(
    'export const useRouter = () => ({ push() {}, replace() {}, refresh() {} }); export const usePathname = () => "/canvas"; export const useSearchParams = () => new URLSearchParams();',
  ),
})

const { ConceptBubblesWorkspace } = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const { BubbleCanvasEditor } = await import('@/components/canvas/bubbles/BubbleCanvasEditor')
const {
  seedMichaelStarter,
  setDirections,
  moveBubble,
  adjustOutlineEdge,
  conceptToBubbles,
} = await import('@/lib/concept-bubbles/model')

const CAMPFIRE_PARCEL_VERTS = [
  [56.47, -33.35],
  [60.11, 34.48],
  [-59.67, 32.66],
  [-56.82, -35.17],
]

function makeCampfireBootstrap(roadEdgeIndex = 0) {
  return {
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
        road_edge_index: roadEdgeIndex,
        source: 'realie',
        vertices_ft: structuredClone(CAMPFIRE_PARCEL_VERTS),
      },
    },
    site_plan: {
      schema: 'site-plan-canvas/2',
      project_id: 'ad0660ef-969e-4128-8dc6-40a54db3101a',
      source: 'realie',
      parcel: {
        acreage: 0.183,
        origin_latlng: [29.8992177, -98.3542232],
        provenance: 'realie',
        road_edge_index: roadEdgeIndex,
        source: 'realie',
        vertices_ft: structuredClone(CAMPFIRE_PARCEL_VERTS),
      },
      road: {
        mode: 'parcel_edge',
        edge_index: roadEdgeIndex,
        surface: 'asphalt',
        width_ft: 24,
        label: 'PUBLIC ROAD / R.O.W.',
        centerline_ft: [
          structuredClone(CAMPFIRE_PARCEL_VERTS[roadEdgeIndex]),
          structuredClone(CAMPFIRE_PARCEL_VERTS[(roadEdgeIndex + 1) % 4]),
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
      },
    },
  }
}

function createSlotRunner() {
  const slots = new Map()
  const getSlot = (key) => {
    if (!slots.has(key)) {
      slots.set(key, {
        states: {},
        refs: {},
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
    const prev = globalThis.__slfHookDriver
    globalThis.__slfHookDriver = slot
    let tree
    try {
      tree = fn()
    } finally {
      globalThis.__slfHookDriver = prev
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

async function flushMicrotasks(ticks = 6) {
  for (let i = 0; i < ticks; i += 1) {
    await new Promise((r) => setTimeout(r, 0))
  }
}

// ============================================================================
// Test (a): When a lot arrives, driveway and front door take the road side and view takes opposite, once
// ============================================================================
test('sitelot1fix1 (a): when a lot arrives on a starting map, driveway and front door face the road side and view faces opposite, once', async () => {
  // 1. Opening the bubble screen when the lot is already there (Campfire road on East)
  const eastLot = makeCampfireBootstrap(0)
  const htmlOpen = renderToStaticMarkup(
    RealReact.createElement(ConceptBubblesWorkspace, {
      projectId: 'p-lot-east',
      hasProjectAddress: true,
      initialSiteBootstrap: eastLot,
    }),
  )
  ok(htmlOpen.includes('DRIVEWAY (E)'), 'opening with East-road lot sets DRIVEWAY (E)')
  ok(htmlOpen.includes('FRONT DOOR (E)'), 'opening with East-road lot sets FRONT DOOR (E)')
  ok(htmlOpen.includes('VIEW (W)'), 'opening with East-road lot sets VIEW (W) opposite road')

  // 2. Interactive lookup flow: lot arrives via lookup -> orients once, writes mark in document, and never re-orients
  const origFetch = globalThis.fetch
  const savedDocs = []
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url)
    const method = (init.method || 'GET').toUpperCase()
    if (u.endsWith('/concept-bubbles') && method === 'GET') {
      return new Response(
        JSON.stringify({ ok: true, persisted: false, bubblesDoc: seedMichaelStarter(), seededFrom: 'none' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    if (u.endsWith('/concept-bubbles') && method === 'POST') {
      const body = JSON.parse(String(init.body || '{}'))
      savedDocs.push(body.bubblesDoc)
      return new Response(JSON.stringify({ ok: true, persisted: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (u.endsWith('/site-info') && method === 'PUT') {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (u.endsWith('/site-editor/repull') && method === 'POST') {
      return new Response(JSON.stringify(eastLot), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }

  const runner = createSlotRunner()
  try {
    let currentBootstrap = null
    const renderWs = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId: 'p-lookup-once',
          hasProjectAddress: currentBootstrap ? true : false,
          initialSiteBootstrap: currentBootstrap,
        }),
        runner,
      )

    let tree = renderWs()
    await flushMicrotasks()
    tree = renderWs()

    // Enter address and run lookup
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-street').props.onChange({
      target: { value: '123 Campfire Rd' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-city').props.onChange({
      target: { value: 'Canyon Lake' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-state').props.onChange({
      target: { value: 'TX' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-zip').props.onChange({
      target: { value: '78133' },
    })
    tree = renderWs()

    const form = findNode(tree, (n) => n.type === 'form')
    await form.props.onSubmit({ preventDefault() {} })
    await flushMicrotasks()
    currentBootstrap = eastLot
    tree = renderWs()
    await flushMicrotasks()
    tree = renderWs()

    eq(
      textOf(findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-driveway')),
      'DRIVEWAY (E)',
      'lookup arrival sets DRIVEWAY (E)',
    )
    ok(
      textOf(findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-front_door')).includes(
        'FRONT DOOR (E)',
      ),
      'lookup arrival sets FRONT DOOR (E)',
    )
    eq(
      textOf(findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-view')),
      'VIEW (W)',
      'lookup arrival sets VIEW (W)',
    )

    // Verify the one-time mark was written into the persisted document with the lot address and new sides
    ok(savedDocs.length === 1, `auto-orientation persisted once (got ${savedDocs.length} saves)`)
    const mark = savedDocs[0]?.source?.baseline_directions?.lot_road_applied
    eq(
      [mark?.address, mark?.road_side, mark?.driveway, mark?.front_door, mark?.view],
      ['123 Campfire Rd, Canyon Lake, TX 78133', 'E', 'E', 'E', 'W'],
      'document carries lot_road_applied mark with address and new sides',
    )

    // Prove it happens ONLY ONCE: even if a North-road lot arrives afterwards on the marked document,
    // the already-marked document is not re-oriented again
    currentBootstrap = makeCampfireBootstrap(1) // edge 1 = North
    tree = renderWs()
    await flushMicrotasks()
    tree = renderWs()
    eq(
      textOf(findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-driveway')),
      'DRIVEWAY (E)',
      'marked document is not auto-oriented a second time',
    )
    eq(savedDocs.length, 1, 'no second auto-orientation save occurs')
  } finally {
    runner.cleanup()
    globalThis.fetch = origFetch
  }
})

// ============================================================================
// Test (b): A direction set by a person (or a map already laid out by a person) stays when the lot arrives
// ============================================================================
test('sitelot1fix1 (b): a direction set by a person or an already laid-out map is never changed when a lot arrives', () => {
  const eastLot = makeCampfireBootstrap(0) // road is on East ('E')

  function renderDirectionsWithLot(doc) {
    let updated = null
    const html = renderToStaticMarkup(
      RealReact.createElement(BubbleCanvasEditor, {
        doc,
        activeStorey: 'L1',
        splitStoreys: false,
        siteBootstrap: eastLot,
        refusals: [],
        onChangeStorey: () => {},
        onToggleTwoStoreys: () => {},
        onUpdateDoc: (next) => {
          updated = next
        },
      }),
    )
    return { html, updated }
  }

  // Case 1: Person explicitly set driveway to West ('W')
  const userWestDoc = setDirections(seedMichaelStarter(), { driveway: 'W' })
  const r1 = renderDirectionsWithLot(userWestDoc)
  ok(
    r1.html.includes('DRIVEWAY (W)') && r1.html.includes('FRONT DOOR (S)') && r1.html.includes('VIEW (N)'),
    'person-set DRIVEWAY (W) stays W when East-road lot arrives',
  )
  eq(r1.updated, null, 'no doc update triggered on person-set W direction')

  // Case 2: Person explicitly chose South ('S') — even after switching away and back to South!
  // Verify that setDirections records the person's choice in the document (`source.baseline_directions.user_set === true`)
  // and that an untouched starter turns to DRIVEWAY (E) while the person-chosen South stays DRIVEWAY (S).
  const untouchedControl = renderDirectionsWithLot(seedMichaelStarter())
  ok(
    untouchedControl.html.includes('DRIVEWAY (E)') && untouchedControl.html.includes('FRONT DOOR (E)'),
    'control: untouched starter map turns to DRIVEWAY (E) / FRONT DOOR (E) on East-road lot',
  )
  const userSouthDoc = setDirections(setDirections(seedMichaelStarter(), { driveway: 'W' }), { driveway: 'S' })
  eq(
    [userSouthDoc.directions.driveway, userSouthDoc.directions.view, userSouthDoc.directions.front_door],
    ['S', 'N', 'S'],
    'person-chosen South shares S/N/S values with default',
  )
  eq(
    userSouthDoc.source?.baseline_directions?.user_set,
    true,
    'setDirections marks source.baseline_directions.user_set = true to distinguish person-chosen S from starter S',
  )
  const r2 = renderDirectionsWithLot(userSouthDoc)
  ok(
    r2.html.includes('DRIVEWAY (S)') && r2.html.includes('FRONT DOOR (S)') && r2.html.includes('VIEW (N)'),
    'person-chosen DRIVEWAY (S) is distinguished from untouched starter and stays S when East-road lot arrives',
  )

  // Case 3: Person dragged the Garage bubble or adjusted a house outline edge (laid-out map)
  const movedGarageDoc = moveBubble(seedMichaelStarter(), 'b_garage', 16, -6)
  // Reset garage back onto South side so directions are still S/N/S, or adjust an outline edge on starter
  const adjustedOutlineDoc = adjustOutlineEdge(seedMichaelStarter(), 'house', 0, 3)
  const r3a = renderDirectionsWithLot(movedGarageDoc)
  ok(
    r3a.html.includes('DRIVEWAY (S)') && r3a.html.includes('VIEW (N)'),
    'map with user-moved garage keeps its directions when lot arrives',
  )
  const r3b = renderDirectionsWithLot(adjustedOutlineDoc)
  ok(
    r3b.html.includes('DRIVEWAY (S)') && r3b.html.includes('VIEW (N)'),
    'map with user-adjusted outline keeps its directions when lot arrives',
  )

  // Case 4: Existing concept plan converted via conceptToBubbles (source.kind === 'concept', directions S/N/S)
  const conceptDoc = conceptToBubbles({
    schema: 'concept-canvas/1',
    directions: { driveway: 'S', view: 'N', front_door: 'S' },
    brief: { bedrooms: 2, full_baths: 2, storeys: 1 },
    footprint_ft: [
      [0, 0],
      [40, 0],
      [40, 30],
      [0, 30],
    ],
    rooms: [
      { code: '101', name: 'Great Room', storey: 'L1', kind: 'great_room', rect_ft: [0, 15, 24, 15] },
      { code: '102', name: 'Primary Bed', storey: 'L1', kind: 'primary_bed', rect_ft: [24, 0, 16, 15] },
    ],
  })
  const r4 = renderDirectionsWithLot(conceptDoc)
  ok(
    r4.html.includes('DRIVEWAY (S)') && r4.html.includes('FRONT DOOR (S)') && r4.html.includes('VIEW (N)'),
    'existing concept plan keeps its directions when lot arrives',
  )
})

// ============================================================================
// Test (c): The band of the road lies on the road edge of the lot (shares endpoints and angle, outward by width only)
// ============================================================================
test('sitelot1fix1 (c): the band of the road shares the exact endpoints and angle of the lot road edge, moved outward by band width only', () => {
  const doc = seedMichaelStarter()

  function signedAreaFt(poly) {
    let area2 = 0
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i]
      const b = poly[(i + 1) % poly.length]
      area2 += a[0] * b[1] - b[0] * a[1]
    }
    return area2 * 0.5
  }

  for (const rotationDeg of [0, 33.5]) {
    for (const edgeIdx of [0, 1, 2, 3]) {
      const boot = makeCampfireBootstrap(edgeIdx)
      boot.site_plan.house.rotation_deg = rotationDeg
      const roadWidthFt = boot.site_plan.road.width_ft
      const html = renderToStaticMarkup(
        RealReact.createElement(BubbleCanvasEditor, {
          doc,
          activeStorey: 'L1',
          splitStoreys: false,
          siteBootstrap: boot,
          refusals: [],
          onChangeStorey: () => {},
          onToggleTwoStoreys: () => {},
          onUpdateDoc: () => {},
        }),
      )

      const parcelMatch = html.match(/data-testid="lot-parcel-polygon"[^>]*points="([^"]+)"/)
      const bandMatch = html.match(/data-testid="lot-road-band"[^>]*points="([^"]+)"/)
      const edgeMatch = html.match(
        /data-testid="lot-road-edge"[^>]*x1="([^"]+)"[^>]*y1="([^"]+)"[^>]*x2="([^"]+)"[^>]*y2="([^"]+)"/,
      )
      ok(
        Boolean(parcelMatch && bandMatch && edgeMatch),
        `rot=${rotationDeg} edge=${edgeIdx}: rendered parcel, road band, and road edge`,
      )

      const parcelPts = parseSvgPointsToBubbleFt(parcelMatch[1])
      const bandPts = parseSvgPointsToBubbleFt(bandMatch[1])
      const lineA = [Number(edgeMatch[1]), -Number(edgeMatch[2])]
      const lineB = [Number(edgeMatch[3]), -Number(edgeMatch[4])]

      const lotEdgeA = parcelPts[edgeIdx]
      const lotEdgeB = parcelPts[(edgeIdx + 1) % 4]

      // 1. Exact same endpoints on the lot edge: [bandPts[0], bandPts[1]] and road highlight line equal [lotEdgeA, lotEdgeB]
      ok(
        Math.hypot(bandPts[0][0] - lotEdgeA[0], bandPts[0][1] - lotEdgeA[1]) < 1e-6 &&
          Math.hypot(bandPts[1][0] - lotEdgeB[0], bandPts[1][1] - lotEdgeB[1]) < 1e-6 &&
          Math.hypot(lineA[0] - lotEdgeA[0], lineA[1] - lotEdgeA[1]) < 1e-6 &&
          Math.hypot(lineB[0] - lotEdgeB[0], lineB[1] - lotEdgeB[1]) < 1e-6,
        `rot=${rotationDeg} edge=${edgeIdx}: road band inner edge shares exact endpoints with lot road edge`,
      )

      // 2. Exact same angle and length (never longer than the road edge at either end)
      const rdx = lotEdgeB[0] - lotEdgeA[0]
      const rdy = lotEdgeB[1] - lotEdgeA[1]
      const edgeLen = Math.hypot(rdx, rdy)
      const odx = bandPts[2][0] - bandPts[3][0]
      const ody = bandPts[2][1] - bandPts[3][1]
      const outerLen = Math.hypot(odx, ody)
      const roadAngleDeg = (Math.atan2(rdy, rdx) * 180) / Math.PI
      const outerAngleDeg = (Math.atan2(ody, odx) * 180) / Math.PI
      let angleDiffDeg = Math.abs(roadAngleDeg - outerAngleDeg)
      if (angleDiffDeg > 180) angleDiffDeg = 360 - angleDiffDeg
      ok(
        angleDiffDeg < 1e-4 && Math.abs(outerLen - edgeLen) < 1e-6,
        `rot=${rotationDeg} edge=${edgeIdx}: road band outer edge has exact same angle (${outerAngleDeg.toFixed(6)}° vs ${roadAngleDeg.toFixed(6)}°) and length (${outerLen.toFixed(6)} vs ${edgeLen.toFixed(6)})`,
      )

      // 3. Outer endpoints are lotEdgeA and lotEdgeB moved to the outside by roadWidthFt and by nothing more
      const ux = rdx / edgeLen
      const uy = rdy / edgeLen
      const ccw = signedAreaFt(parcelPts) >= 0
      const outNx = ccw ? uy : -uy
      const outNy = ccw ? -ux : ux
      const capAx = bandPts[3][0] - lotEdgeA[0]
      const capAy = bandPts[3][1] - lotEdgeA[1]
      const capBx = bandPts[2][0] - lotEdgeB[0]
      const capBy = bandPts[2][1] - lotEdgeB[1]
      const alongA = capAx * ux + capAy * uy
      const alongB = capBx * ux + capBy * uy
      const perpA = capAx * outNx + capAy * outNy
      const perpB = capBx * outNx + capBy * outNy
      ok(
        Math.abs(alongA) < 1e-6 &&
          Math.abs(alongB) < 1e-6 &&
          Math.abs(perpA - roadWidthFt) < 1e-6 &&
          Math.abs(perpB - roadWidthFt) < 1e-6,
        `rot=${rotationDeg} edge=${edgeIdx}: outer points moved outside by width only (alongA=${alongA.toExponential(2)}, alongB=${alongB.toExponential(2)}, perpA=${perpA.toFixed(6)}, perpB=${perpB.toFixed(6)})`,
      )
    }
  }
})

await run()
