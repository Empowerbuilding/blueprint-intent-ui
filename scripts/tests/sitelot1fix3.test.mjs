// ORDER sitelot1fix3 (28 December 2026):
//  1. The app never turns a map to the road by itself and never saves a map because a lot arrived.
//  2. An odd document from the engine never reaches the screen: the screen shows the starting map
//     of the app and one line saying the saved map could not be read, throws nothing, and saves nothing.

import * as RealReact from 'react'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__slf3RealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__slf3RealReact',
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
  '  const d = globalThis.__slf3HookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__slf3HookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn) { return fn }',
  'export function useRef(init) {',
  '  const d = globalThis.__slf3HookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__slf3HookDriver',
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
    'const R = globalThis.__slf3RealReact; export default function Link({ href, children, ...rest }) { return R.createElement("a", { href, ...rest }, children); }',
  ),
  'next/navigation': moduleUrl(
    'export const useRouter = () => ({ push() {}, replace() {}, refresh() {} }); export const usePathname = () => "/canvas"; export const useSearchParams = () => new URLSearchParams();',
  ),
})

const { ConceptBubblesWorkspace } = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const { BubbleCanvasEditor } = await import('@/components/canvas/bubbles/BubbleCanvasEditor')
const {
  makeBubble,
  mergeAdjustedOutlines,
  moveBubble,
  resizeBubble,
  seedEmptyOutlineMap,
  seedMichaelStarter,
  setDirections,
} = await import('@/lib/concept-bubbles/model')
const siteLotMod = await import('@/lib/concept-bubbles/site-lot')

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

/**
 * Engine starting map (`automation/concept_bubbles.py:seed_michael_starter`):
 *  - bubble IDs "101".."113"
 *  - half_baths: 0 (1 unplaced bath "bath_guest_1", target_living_sf: 1786)
 *  - roof[0].pitch_in_12: null
 *  - kitchen & dining ceilings configurable ('flat' as summarized in ORDER (b), or 'vaulted' from live Python)
 *  - 3 style_words: ['modern_barn', 'gable', 'timber_porch']
 */
function makeEngineStarterDoc({ kitchenDiningCeiling = 'flat' } = {}) {
  return {
    schema: 'concept-bubbles/1',
    source: {
      kind: 'starter',
      catalog_slug: null,
      seeded_from: 'none',
      baseline_concept_sha256: null,
    },
    directions: { driveway: 'S', view: 'N', front_door: 'S' },
    basics: {
      bedrooms: 3,
      full_baths: 2,
      half_baths: 0,
      has_great_room: true,
      has_kitchen: true,
      has_dining: true,
      parking_type: 'garage',
      parking_bays: 2,
    },
    auto_guest_closets: true,
    unplaced_baths: [
      { id: 'bath_guest_1', name: 'Bath 2', kind: 'bath', storey: 'L1', area_sf: 60, notes: [] },
    ],
    outlines: {
      garage: {
        mode: 'auto',
        pinned_edges: [],
        polygon_ft: [
          [1, -15],
          [25, -15],
          [25, 5],
          [1, 5],
        ],
      },
      connector: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      house: {
        mode: 'auto',
        pinned_edges: [],
        polygon_ft: [
          [-1, 5],
          [50.5, 5],
          [50.5, 45.5],
          [-1, 45.5],
        ],
      },
      l2: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      patios: [
        {
          id: 'patio_view',
          name: 'Covered View Patio',
          side: 'N',
          label_xy_ft: [24.75, 50.5],
          mode: 'auto',
          pinned_edges: [],
          polygon_ft: [
            [10.5, 45.5],
            [39, 45.5],
            [39, 55.5],
            [10.5, 55.5],
          ],
          roof_type: 'shed',
          pitch_in_12: 3,
          plate_height_ft: 10,
        },
      ],
    },
    brief: {
      target_living_sf: 1786,
      target_living_sf_locked: false,
      bedrooms: 3,
      full_baths: 2,
      half_baths: 0,
      storeys: 1,
      frame: 'hybrid_steel_wood',
      style_words: ['modern_barn', 'gable', 'timber_porch'],
    },
    storeys: [{ id: 'L1', revit_level: 'Level 1.0', elevation_ft: 0, plate_height_ft: 11 }],
    roof: [
      {
        id: 'roof_main',
        storey: 'L1',
        type: 'gable',
        ridge_axis: 'X',
        pitch_in_12: null,
        overhang_ft: 1.5,
        heel_offset_ft: 0.5,
      },
    ],
    porch_drop_in: 5,
    lot: null,
    notes: '',
    bubbles: [
      {
        id: '101',
        name: 'Great Room',
        kind: 'great_room',
        storey: 'L1',
        cx_ft: 30,
        cy_ft: 32,
        area_sf: 380,
        ceiling: 'vaulted',
        notes: ['one open space'],
        glass: [{ side: 'N', kind: 'slider', note: 'big slider', auto: true }],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 1,
        baseline: null,
      },
      {
        id: '102',
        name: 'Foyer',
        kind: 'foyer',
        storey: 'L1',
        cx_ft: 31,
        cy_ft: 12,
        area_sf: 60,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 1,
        baseline: null,
      },
      {
        id: '103',
        name: 'Garage',
        kind: 'garage',
        storey: 'L1',
        cx_ft: 13,
        cy_ft: -5,
        area_sf: 480,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: { bays: 2, door_face: 'S', door_look: 'dark_panel_top_lites' },
        kind_inferred: false,
        placement_rank: 2,
        baseline: null,
      },
      {
        id: '104',
        name: 'Mud / Laundry',
        kind: 'laundry',
        storey: 'L1',
        cx_ft: 19,
        cy_ft: 13.5,
        area_sf: 70,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 2,
        baseline: null,
      },
      {
        id: '105',
        name: 'Kitchen',
        kind: 'kitchen',
        storey: 'L1',
        cx_ft: 22,
        cy_ft: 20,
        area_sf: 180,
        ceiling: kitchenDiningCeiling,
        notes: ['kitchen island'],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 3,
        baseline: null,
      },
      {
        id: '106',
        name: 'Pantry',
        kind: 'pantry',
        storey: 'L1',
        cx_ft: 21.5,
        cy_ft: 13.5,
        area_sf: 40,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 3,
        baseline: null,
      },
      {
        id: '107',
        name: 'Dining',
        kind: 'dining',
        storey: 'L1',
        cx_ft: 22,
        cy_ft: 35.5,
        area_sf: 150,
        ceiling: kitchenDiningCeiling,
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 3,
        baseline: null,
      },
      {
        id: '108',
        name: 'Master Suite',
        kind: 'primary_bed',
        storey: 'L1',
        cx_ft: 39.5,
        cy_ft: 18,
        area_sf: 240,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 4,
        baseline: null,
      },
      {
        id: '109',
        name: 'Master Bath',
        kind: 'bath',
        storey: 'L1',
        cx_ft: 39.5,
        cy_ft: 29,
        area_sf: 110,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 4,
        baseline: null,
      },
      {
        id: '110',
        name: 'Master Closet',
        kind: 'closet',
        storey: 'L1',
        cx_ft: 39.5,
        cy_ft: 36.5,
        area_sf: 80,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 4,
        baseline: null,
      },
      {
        id: '111',
        name: 'Bedroom 2',
        kind: 'bed',
        storey: 'L1',
        cx_ft: 8.5,
        cy_ft: 35.5,
        area_sf: 145,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 5,
        baseline: null,
      },
      {
        id: '112',
        name: 'Bedroom 3',
        kind: 'bed',
        storey: 'L1',
        cx_ft: 8.5,
        cy_ft: 16,
        area_sf: 145,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 5,
        baseline: null,
      },
      {
        id: '113',
        name: 'Hallway',
        kind: 'hall',
        storey: 'L1',
        cx_ft: 14,
        cy_ft: 25.5,
        area_sf: 96,
        ceiling: 'flat',
        notes: [],
        glass: [],
        dismissed_auto_glass: false,
        stair_group_id: null,
        parking: null,
        kind_inferred: false,
        placement_rank: 4,
        baseline: null,
      },
    ],
  }
}

function createSlotRunner() {
  const slots = new Map()
  const getSlot = (key) => {
    if (!slots.has(key)) {
      slots.set(key, {
        states: {},
        refs: {},
        effectDeps: [],
        cleanups: {},
        pendingEffects: [],
        stateIdx: 0,
        refIdx: 0,
        effectIdx: 0,
      })
    }
    return slots.get(key)
  }
  return {
    runSlot(key, fn) {
      const slot = getSlot(key)
      slot.stateIdx = 0
      slot.refIdx = 0
      slot.effectIdx = 0
      slot.pendingEffects = []
      const prev = globalThis.__slf3HookDriver
      globalThis.__slf3HookDriver = slot
      let tree
      try {
        tree = fn()
      } finally {
        globalThis.__slf3HookDriver = prev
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
    },
    cleanup() {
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
    },
  }
}

function expandTree(node, runner, prefix = 'root', captureEditorProps = null) {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return node
  }
  if (Array.isArray(node)) {
    return node.map((ch, idx) => expandTree(ch, runner, `${prefix}.${idx}`, captureEditorProps))
  }
  if (typeof node === 'object' && typeof node.type === 'function') {
    if (node.type === BubbleCanvasEditor && captureEditorProps) {
      captureEditorProps(node.props)
    }
    const fnName = node.type.name || 'Anon'
    const rendered = runner.runSlot(`${prefix}:${fnName}`, () => node.type(node.props || {}))
    return expandTree(rendered, runner, `${prefix}:${fnName}`, captureEditorProps)
  }
  if (typeof node === 'object' && node.props && node.props.children !== undefined) {
    return {
      ...node,
      props: {
        ...node.props,
        children: expandTree(node.props.children, runner, `${prefix}>`, captureEditorProps),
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
  if (node.props?.children !== undefined) return findNode(node.props.children, pred)
  return null
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.props?.children)
}

function readPillLabels(tree) {
  const clean = (s) => s.replace(/×/g, '').trim()
  return {
    driveway: clean(textOf(findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-driveway'))),
    view: clean(textOf(findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-view'))),
    frontDoor: clean(textOf(findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-front_door'))),
  }
}

async function flushAsync() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
  await new Promise((r) => setTimeout(r, 0))
}

async function mountWorkspaceWithLotAndGet({ projectId, lot, getResponseFn }) {
  const origFetch = globalThis.fetch
  const savedDocs = []
  globalThis.fetch = async (input, init = {}) => {
    const u = String(typeof input === 'string' ? input : input.url)
    const method = (init.method || 'GET').toUpperCase()
    if (u.endsWith('/concept-bubbles') && method === 'GET') {
      return getResponseFn()
    }
    if (u.endsWith('/concept-bubbles') && method === 'POST') {
      savedDocs.push(JSON.parse(String(init.body || '{}')).bubblesDoc)
      return new Response(JSON.stringify({ ok: true, persisted: true }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }
  const runner = createSlotRunner()
  try {
    let latestEditorProps = null
    const render = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId,
          hasProjectAddress: true,
          initialSiteBootstrap: lot,
        }),
        runner,
        'root',
        (p) => {
          latestEditorProps = p
        },
      )
    const firstTree = render()
    const firstPills = readPillLabels(firstTree)
    const firstDoc = structuredClone(latestEditorProps?.doc)

    await flushAsync()
    let settledTree = render()
    await flushAsync()
    settledTree = render()

    const settledPills = readPillLabels(settledTree)
    const settledDoc = structuredClone(latestEditorProps?.doc)
    const statusNode = findNode(settledTree, (n) => n.props?.['data-testid'] === 'bubbles-status-notice')
    const hasLotLayer = Boolean(findNode(settledTree, (n) => n.props?.['data-testid'] === 'lot-parcel-polygon'))
    return {
      firstPills,
      firstDoc,
      settledPills,
      settledDoc,
      settledTree,
      savedDocs,
      statusText: textOf(statusNode),
      hasLotLayer,
    }
  } finally {
    runner.cleanup()
    globalThis.fetch = origFetch
  }
}

async function mountWorkspaceThenLookupLot({ projectId, lot, engineDoc }) {
  const origFetch = globalThis.fetch
  const savedDocs = []
  let repullCalls = 0
  globalThis.fetch = async (input, init = {}) => {
    const u = String(typeof input === 'string' ? input : input.url)
    const method = (init.method || 'GET').toUpperCase()
    if (u.endsWith('/concept-bubbles') && method === 'GET') {
      return new Response(JSON.stringify({ ok: true, persisted: false, bubblesDoc: structuredClone(engineDoc) }), {
        status: 200,
      })
    }
    if (u.endsWith('/concept-bubbles') && method === 'POST') {
      savedDocs.push(JSON.parse(String(init.body || '{}')).bubblesDoc)
      return new Response(JSON.stringify({ ok: true, persisted: true }), { status: 200 })
    }
    if (u.endsWith('/site-info') && method === 'PUT') {
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }
    if (u.endsWith('/site-editor/repull') && method === 'POST') {
      repullCalls += 1
      return new Response(JSON.stringify(lot), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }
  const runner = createSlotRunner()
  try {
    let latestEditorProps = null
    const render = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId,
          hasProjectAddress: false,
          initialSiteBootstrap: null,
        }),
        runner,
        'root',
        (p) => {
          latestEditorProps = p
        },
      )
    let tree = render()
    await flushAsync()
    tree = render()

    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-street').props.onChange({
      target: { value: '125 Campfire Way' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-city').props.onChange({
      target: { value: 'Spring Branch' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-state').props.onChange({
      target: { value: 'TX' },
    })
    findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-zip').props.onChange({
      target: { value: '78070' },
    })
    tree = render()
    await findNode(tree, (n) => n.props?.['data-testid'] === 'concept-address-form').props.onSubmit({
      preventDefault() {},
    })
    await flushAsync()
    tree = render()

    return {
      repullCalls,
      savedDocs,
      pills: readPillLabels(tree),
      finalDoc: structuredClone(latestEditorProps?.doc),
      hasLotLayer: Boolean(findNode(tree, (n) => n.props?.['data-testid'] === 'lot-parcel-polygon')),
    }
  } finally {
    runner.cleanup()
    globalThis.fetch = origFetch
  }
}

const EAST_LOT = makeCampfireBootstrap(0)
const EAST_LOT_AFTER_REPULL = siteLotMod.mergeRepullIntoBootstrap(null, EAST_LOT)
const APP_STARTER_NO_LOT = seedEmptyOutlineMap()
const APP_STARTER = seedEmptyOutlineMap({ siteBootstrap: EAST_LOT })
const APP_STARTER_REPULLED = seedEmptyOutlineMap({ siteBootstrap: EAST_LOT_AFTER_REPULL })
const LEGACY_HOUSE_BASE = seedMichaelStarter()

// ============================================================================
// (a) Starting map of the app is not changed and not saved (0 changes, 0 saves)
// ============================================================================
test('sitelot1fix3 (a): with the lot present, the starting map of the app is not changed and not saved (0 changes, 0 saves)', async () => {
  const opened = await mountWorkspaceWithLotAndGet({
    projectId: 'p-fix3-app-starter',
    lot: EAST_LOT,
    getResponseFn: () =>
      new Response(JSON.stringify({ ok: true, persisted: false, bubblesDoc: structuredClone(APP_STARTER) }), {
        status: 200,
      }),
  })
  ok(opened.hasLotLayer, 'Campfire lot underlay is rendered under the bubbles')
  eq(opened.firstPills, { driveway: 'DRIVEWAY (S)', view: 'VIEW (N)', frontDoor: 'FRONT DOOR (S)' })
  eq(opened.settledPills, { driveway: 'DRIVEWAY (S)', view: 'VIEW (N)', frontDoor: 'FRONT DOOR (S)' })
  eq(opened.settledDoc, APP_STARTER, '0 direction turns to starting map of the app when opened with lot')
  eq(opened.savedDocs.length, 0, '0 saves when opened with lot')

  const lookedUp = await mountWorkspaceThenLookupLot({
    projectId: 'p-fix3-app-lookup',
    lot: EAST_LOT,
    engineDoc: APP_STARTER_NO_LOT,
  })
  eq(lookedUp.repullCalls, 1, 'lot lookup executed')
  ok(lookedUp.hasLotLayer, 'lot underlay appeared after lookup')
  eq(lookedUp.pills, { driveway: 'DRIVEWAY (S)', view: 'VIEW (N)', frontDoor: 'FRONT DOOR (S)' })
  eq(lookedUp.finalDoc, APP_STARTER, 'empty outline fits inside lot setbacks with S/N/S preserved when lot arrives via lookup')
  eq(lookedUp.savedDocs.length, 0, '0 saves when lot arrives via lookup')

  eq('orientStarterDocToLotRoadOnce' in siteLotMod, false, 'orientStarterDocToLotRoadOnce removed')
  eq('hasUntouchedStarterDirections' in siteLotMod, false, 'hasUntouchedStarterDirections removed')
  eq('normalizeConceptBubblesDoc' in siteLotMod, false, 'normalizeConceptBubblesDoc removed')
})

// ============================================================================
// (b) Unsaved starting map of the engine is replaced by empty outline, keeps S/N/S, and is not saved (0 saves)
// ============================================================================
test('sitelot1fix3 (b): with the lot present, the starting map of the engine is not turned and not saved (empty start, 0 saves)', async () => {
  for (const ceilingMode of ['flat', 'vaulted']) {
    const engineStarter = makeEngineStarterDoc({ kitchenDiningCeiling: ceilingMode })
    const opened = await mountWorkspaceWithLotAndGet({
      projectId: `p-fix3-engine-${ceilingMode}`,
      lot: EAST_LOT,
      getResponseFn: () =>
        new Response(JSON.stringify({ ok: true, persisted: false, bubblesDoc: structuredClone(engineStarter) }), {
          status: 200,
        }),
    })
    ok(opened.hasLotLayer, `engine(${ceilingMode}): lot underlay rendered`)
    eq(
      opened.firstPills,
      { driveway: 'DRIVEWAY (S)', view: 'VIEW (N)', frontDoor: 'FRONT DOOR (S)' },
      `engine(${ceilingMode}): initial mount render keeps S/N/S before GET resolves`,
    )
    eq(
      opened.settledPills,
      { driveway: 'DRIVEWAY (S)', view: 'VIEW (N)', frontDoor: 'FRONT DOOR (S)' },
      `engine(${ceilingMode}): post-GET render keeps S/N/S`,
    )
    eq(opened.settledDoc, APP_STARTER, `engine(${ceilingMode}): unsaved engine house replaced by empty starting outline`)
    eq(opened.savedDocs.length, 0, `engine(${ceilingMode}): 0 saves`)
    eq(opened.statusText, '', `engine(${ceilingMode}): 0 unreadable-map notices`)

    const lookedUp = await mountWorkspaceThenLookupLot({
      projectId: `p-fix3-engine-lookup-${ceilingMode}`,
      lot: EAST_LOT,
      engineDoc: engineStarter,
    })
    ok(lookedUp.hasLotLayer, `engine(${ceilingMode}) lookup: lot underlay rendered`)
    eq(lookedUp.pills, { driveway: 'DRIVEWAY (S)', view: 'VIEW (N)', frontDoor: 'FRONT DOOR (S)' })
    eq(lookedUp.finalDoc, APP_STARTER, `engine(${ceilingMode}) lookup: empty starting outline fitted to lot`)
    eq(lookedUp.savedDocs.length, 0, `engine(${ceilingMode}) lookup: 0 saves`)
  }
})

// ============================================================================
// (c) A map a person changed is not changed and not saved (0 changes, 0 saves)
// ============================================================================
test('sitelot1fix3 (c): with the lot present, a map a person changed is not changed and not saved (0 changes, 0 saves)', async () => {
  let editedLayout = moveBubble(LEGACY_HOUSE_BASE, 'b_kitchen', 28, 24)
  editedLayout = resizeBubble(editedLayout, 'b_great_room', 460)
  const office = makeBubble({
    id: 'b_office_1',
    name: 'Office',
    kind: 'office',
    storey: 'L1',
    cx_ft: 10,
    cy_ft: 24,
    area_sf: 130,
  })
  editedLayout = mergeAdjustedOutlines({ ...editedLayout, bubbles: [...editedLayout.bubbles, office] })

  const editedDirs = setDirections(LEGACY_HOUSE_BASE, { driveway: 'W', view: 'E', front_door: 'S' })
  eq('baseline_directions' in editedLayout.source, false, 'moveBubble stamps no baseline_directions/user_set mark')
  eq('baseline_directions' in editedDirs.source, false, 'setDirections stamps no baseline_directions/user_set mark')

  for (const [label, personDoc, wantPills] of [
    ['layout-edited', editedLayout, { driveway: 'DRIVEWAY (S)', view: 'VIEW (N)', frontDoor: 'FRONT DOOR (S)' }],
    ['direction-edited', editedDirs, { driveway: 'DRIVEWAY (W)', view: 'VIEW (E)', frontDoor: 'FRONT DOOR (S)' }],
  ]) {
    const opened = await mountWorkspaceWithLotAndGet({
      projectId: `p-fix3-person-${label}`,
      lot: EAST_LOT,
      getResponseFn: () =>
        new Response(JSON.stringify({ ok: true, persisted: true, bubblesDoc: structuredClone(personDoc) }), {
          status: 200,
        }),
    })
    eq(
      opened.firstPills,
      { driveway: 'DRIVEWAY (S)', view: 'VIEW (N)', frontDoor: 'FRONT DOOR (S)' },
      `${label}: initial frame before GET resolves never turns to East road`,
    )
    eq(opened.settledPills, wantPills, `${label}: person directions kept`)
    eq(opened.settledDoc, personDoc, `${label}: 0 changes to person-edited map`)
    eq(opened.savedDocs.length, 0, `${label}: 0 saves`)

    const lookedUp = await mountWorkspaceThenLookupLot({
      projectId: `p-fix3-person-lookup-${label}`,
      lot: EAST_LOT,
      engineDoc: personDoc,
    })
    eq(lookedUp.pills, wantPills, `${label} lookup: person directions kept`)
    eq(lookedUp.finalDoc, personDoc, `${label} lookup: 0 changes`)
    eq(lookedUp.savedDocs.length, 0, `${label} lookup: 0 saves`)
  }
})

async function assertOddDocFallsBackCleanly(label, oddDoc, responseStatus = 200) {
  const res = await mountWorkspaceWithLotAndGet({
    projectId: `p-fix3-odd-${label}`,
    lot: EAST_LOT,
    getResponseFn: () =>
      new Response(
        JSON.stringify(
          responseStatus === 200 ? { ok: true, persisted: true, bubblesDoc: oddDoc } : { ok: false, error: 'Invalid bubbles document.' },
        ),
        { status: responseStatus },
      ),
  })
  ok(res.hasLotLayer, `${label}: lot underlay still renders cleanly`)
  eq(res.settledDoc, APP_STARTER, `${label}: screen shows the starting map of the app`)
  eq(
    res.settledPills,
    { driveway: 'DRIVEWAY (S)', view: 'VIEW (N)', frontDoor: 'FRONT DOOR (S)' },
    `${label}: starting map keeps S/N/S directions`,
  )
  ok(
    /saved map could not be read/i.test(res.statusText) && !res.statusText.includes('\n'),
    `${label}: shows one line saying the saved map could not be read (got "${res.statusText}")`,
  )
  eq(res.savedDocs.length, 0, `${label}: saves nothing (0 saves)`)
  ok(
    Boolean(findNode(res.settledTree, (n) => n.props?.['data-testid'] === 'outlines-layer-l1')),
    `${label}: empty house outline rendered on screen`,
  )
  eq(res.settledDoc.bubbles.length, 0, `${label}: empty starting map has 0 bubbles`)
  return res
}

// ============================================================================
// (d1) Odd document without `source`
// ============================================================================
test('sitelot1fix3 (d1): an odd document without source shows the starting map and notice line, throws nothing, and saves nothing', async () => {
  const odd = makeEngineStarterDoc()
  delete odd.source
  await assertOddDocFallsBackCleanly('missing-source', odd)
})

// ============================================================================
// (d2) Odd document without `outlines`
// ============================================================================
test('sitelot1fix3 (d2): an odd document without outlines shows the starting map and notice line, throws nothing, and saves nothing', async () => {
  const odd = makeEngineStarterDoc()
  delete odd.outlines
  await assertOddDocFallsBackCleanly('missing-outlines', odd)
})

// ============================================================================
// (d3) Odd document with `null` where an object is expected
// ============================================================================
test('sitelot1fix3 (d3): an odd document with null where an object is expected shows the starting map and notice line, throws nothing, and saves nothing', async () => {
  const baseEngine = makeEngineStarterDoc()
  const cases = [
    ['null-source', { ...structuredClone(baseEngine), source: null }],
    ['null-outlines', { ...structuredClone(baseEngine), outlines: null }],
    ['null-outlines-connector', { ...structuredClone(baseEngine), outlines: { ...structuredClone(baseEngine.outlines), connector: null } }],
    ['null-outlines-l2', { ...structuredClone(baseEngine), outlines: { ...structuredClone(baseEngine.outlines), l2: null } }],
    ['null-outlines-house', { ...structuredClone(baseEngine), outlines: { ...structuredClone(baseEngine.outlines), house: null } }],
    ['null-outlines-garage', { ...structuredClone(baseEngine), outlines: { ...structuredClone(baseEngine.outlines), garage: null } }],
    ['null-directions', { ...structuredClone(baseEngine), directions: null }],
    ['null-basics', { ...structuredClone(baseEngine), basics: null }],
    ['null-brief', { ...structuredClone(baseEngine), brief: null }],
    ['null-patio-item', { ...structuredClone(baseEngine), outlines: { ...structuredClone(baseEngine.outlines), patios: [null] } }],
    ['null-storey-item', { ...structuredClone(baseEngine), storeys: [null] }],
    ['null-roof-item', { ...structuredClone(baseEngine), roof: [null] }],
    ['null-unplaced-bath-item', { ...structuredClone(baseEngine), unplaced_baths: [null] }],
    [
      'null-glass-item',
      (() => {
        const d = structuredClone(baseEngine)
        d.bubbles[0].glass = [null]
        return d
      })(),
    ],
    ['null-doc', null],
  ]
  for (const [label, odd] of cases) {
    await assertOddDocFallsBackCleanly(label, odd)
  }
})

// ============================================================================
// (d4) Odd document with a `null` bubble
// ============================================================================
test('sitelot1fix3 (d4): an odd document with a null bubble shows the starting map and notice line, throws nothing, and saves nothing', async () => {
  const baseEngine = makeEngineStarterDoc()
  await assertOddDocFallsBackCleanly('null-bubble-tail', {
    ...structuredClone(baseEngine),
    bubbles: [...structuredClone(baseEngine.bubbles), null],
  })
  await assertOddDocFallsBackCleanly('null-bubble-head', {
    ...structuredClone(baseEngine),
    bubbles: [null, ...structuredClone(baseEngine.bubbles)],
  })
})

// ============================================================================
// (d5) Odd document with a bubble without `kind`
// ============================================================================
test('sitelot1fix3 (d5): an odd document with a bubble without kind shows the starting map and notice line, throws nothing, and saves nothing', async () => {
  for (const [label, badKind, deleteKey] of [
    ['missing-kind', undefined, true],
    ['null-kind', null, false],
    ['empty-kind', '   ', false],
  ]) {
    const odd = makeEngineStarterDoc()
    odd.bubbles = odd.bubbles.map((b, idx) => {
      if (idx !== 2) return b
      const copy = { ...b, id: 'b_corrupt_room', name: 'Corrupt Room' }
      if (deleteKey) delete copy.kind
      else copy.kind = badKind
      return copy
    })
    const res = await assertOddDocFallsBackCleanly(label, odd)
    eq(
      findNode(res.settledTree, (n) => n.props?.['data-testid'] === 'bubble-node-b_corrupt_room'),
      null,
      `${label}: odd bubble never reaches the screen`,
    )
  }
})

await run()
