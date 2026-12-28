// ORDER sitelot1fix4 (28 December 2026):
//  1. The guard isReadableConceptBubblesDoc refuses only what the screen cannot show.
//  2. Missing optional fields are filled with engine/screen defaults in memory only before entering
//     screen state, existing fields are never replaced, and opening a map makes 0 saves.

import * as RealReact from 'react'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__slf4RealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__slf4RealReact',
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
  '  const d = globalThis.__slf4HookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__slf4HookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn) { return fn }',
  'export function useRef(init) {',
  '  const d = globalThis.__slf4HookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__slf4HookDriver',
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
    'const R = globalThis.__slf4RealReact; export default function Link({ href, children, ...rest }) { return R.createElement("a", { href, ...rest }, children); }',
  ),
  'next/navigation': moduleUrl(
    'export const useRouter = () => ({ push() {}, replace() {}, refresh() {} }); export const usePathname = () => "/canvas"; export const useSearchParams = () => new URLSearchParams();',
  ),
})

const { ConceptBubblesWorkspace } = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const { BubbleCanvasEditor } = await import('@/components/canvas/bubbles/BubbleCanvasEditor')
const { seedMichaelStarter } = await import('@/lib/concept-bubbles/model')
const siteLotMod = await import('@/lib/concept-bubbles/site-lot')

const EAST_LOT = {
  hasParcel: true,
  sitePlanExists: true,
  geocodeStatus: 'ok',
  parcelSource: 'realie_parcel',
  parcelFetchStatus: 'found',
  address: '414 Campfire Rd, Kerrville, TX 78028',
  site: {
    schema: 'site-plan/1',
    parcel: {
      source: 'realie_parcel',
      vertices_ft: [
        [56.47, -33.35],
        [60.11, 34.48],
        [-59.67, 32.66],
        [-56.82, -35.17],
      ],
      front_edge_index: 0,
      road_Auto_edge_index: 0,
      road_name: 'Campfire Rd',
      road_mode: 'edge',
      road_width_ft: 24,
      setbacks_ft: { front: 25, side: 15, rear: 25 },
      edges: [
        { index: 0, kind: 'road', setback_ft: 25 },
        { index: 1, kind: 'side', setback_ft: 15 },
        { index: 2, kind: 'rear', setback_ft: 25 },
        { index: 3, kind: 'side', setback_ft: 15 },
      ],
    },
    house_placement: { center_ft: [0, 0], rotation_deg: 0, edited_vertices_ft: [] },
    driveway: {
      corridor_polygon_ft: [],
      centerline_ft: [],
      width_ft: 14,
      Apron_centerline_ft: [],
      garage_attach_ft: [0, 0],
      road_attach_ft: [0, 0],
    },
    topography: null,
  },
}

function makeTwelveRoomLiveConceptDoc() {
  const doc = {"schema":"concept-bubbles/1","source":{"kind":"concept","catalog_slug":null,"seeded_from":"concept","baseline_concept_sha256":"703a3d40525e2ce92d601d5113abfe2fc365f8d7263d0f36487231817499f303","had_explicit_directions":false},"directions":{"driveway":"S","view":"N","front_door":"S"},"basics":{"bedrooms":3,"full_baths":2,"half_baths":0,"has_great_room":true,"has_kitchen":true,"has_dining":true,"parking_type":"garage","parking_bays":2},"auto_guest_closets":false,"unplaced_baths":[],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":[[60,0],[84,0],[84,30],[60,30]]},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[0,0],[84,0],[84,30],[0,30]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"patios":[{"id":"porch_entry","name":"Covered Entry Porch","side":"S","label_xy_ft":[29,-4],"mode":"adjusted","pinned_edges":[0,1,2,3],"polygon_ft":[[19,-8],[39,-8],[39,0],[19,0]],"roof_type":"gable","pitch_in_12":6,"plate_height_ft":10,"baseline":{"id":"porch_entry","name":"Covered Entry Porch","side":"S","label_xy_ft":[29,-4],"mode":"adjusted","pinned_edges":[0,1,2,3],"polygon_ft":[[19,-8],[39,-8],[39,0],[19,0]],"roof_type":"gable","pitch_in_12":6,"plate_height_ft":10}}],"baseline":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":[[60,0],[84,0],[84,30],[60,30]]},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[0,0],[84,0],[84,30],[0,30]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"patios":[{"id":"porch_entry","name":"Covered Entry Porch","side":"S","label_xy_ft":[29,-4],"mode":"adjusted","pinned_edges":[0,1,2,3],"polygon_ft":[[19,-8],[39,-8],[39,0],[19,0]],"roof_type":"gable","pitch_in_12":6,"plate_height_ft":10,"baseline":{"id":"porch_entry","name":"Covered Entry Porch","side":"S","label_xy_ft":[29,-4],"mode":"adjusted","pinned_edges":[0,1,2,3],"polygon_ft":[[19,-8],[39,-8],[39,0],[19,0]],"roof_type":"gable","pitch_in_12":6,"plate_height_ft":10}}]}},"brief":{"target_living_sf":1800,"bedrooms":3,"full_baths":2,"half_baths":0,"storeys":1,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable"],"target_living_sf_locked":true},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":10,"envelope_ft":[[0,0],[84,0],[84,30],[0,30]]}],"roof":[{"id":"roof_main","storey":"L1","type":"gable","ridge_axis":"X","footprint_rect_ft":[0,0,84,30],"pitch_in_12":6}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Primary Bedroom","kind":"primary_bed","storey":"L1","cx_ft":8,"cy_ft":9,"area_sf":288,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":{"cx_ft":8,"cy_ft":9,"area_sf":288,"name":"Primary Bedroom","kind":"primary_bed","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[0,0,16,18]}}},{"id":"102","name":"Primary Bath","kind":"bath","storey":"L1","cx_ft":5,"cy_ft":24,"area_sf":120,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":{"cx_ft":5,"cy_ft":24,"area_sf":120,"name":"Primary Bath","kind":"bath","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[0,18,10,12]}}},{"id":"103","name":"Primary Closet","kind":"closet","storey":"L1","cx_ft":13,"cy_ft":24,"area_sf":72,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":{"cx_ft":13,"cy_ft":24,"area_sf":72,"name":"Primary Closet","kind":"closet","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[10,18,6,12]}}},{"id":"104","name":"Great Room","kind":"great_room","storey":"L1","cx_ft":29,"cy_ft":9,"area_sf":468,"ceiling":"vaulted","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":{"cx_ft":29,"cy_ft":9,"area_sf":468,"name":"Great Room","kind":"great_room","storey":"L1","ceiling":"vaulted","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[16,0,26,18]}}},{"id":"105","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":23,"cy_ft":24,"area_sf":168,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":{"cx_ft":23,"cy_ft":24,"area_sf":168,"name":"Kitchen","kind":"kitchen","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[16,18,14,12]}}},{"id":"106","name":"Dining","kind":"dining","storey":"L1","cx_ft":36,"cy_ft":24,"area_sf":144,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":6,"baseline":{"cx_ft":36,"cy_ft":24,"area_sf":144,"name":"Dining","kind":"dining","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[30,18,12,12]}}},{"id":"107","name":"Bedroom 2","kind":"bed","storey":"L1","cx_ft":48,"cy_ft":6,"area_sf":144,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":7,"baseline":{"cx_ft":48,"cy_ft":6,"area_sf":144,"name":"Bedroom 2","kind":"bed","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[42,0,12,12]}}},{"id":"108","name":"Mudroom","kind":"mudroom","storey":"L1","cx_ft":57,"cy_ft":6,"area_sf":72,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":8,"baseline":{"cx_ft":57,"cy_ft":6,"area_sf":72,"name":"Mudroom","kind":"mudroom","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[54,0,6,12]}}},{"id":"109","name":"Hall","kind":"hall","storey":"L1","cx_ft":51,"cy_ft":15,"area_sf":108,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":9,"baseline":{"cx_ft":51,"cy_ft":15,"area_sf":108,"name":"Hall","kind":"hall","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[42,12,18,6]}}},{"id":"110","name":"Hall Bath","kind":"bath","storey":"L1","cx_ft":45,"cy_ft":24,"area_sf":72,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":10,"baseline":{"cx_ft":45,"cy_ft":24,"area_sf":72,"name":"Hall Bath","kind":"bath","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[42,18,6,12]}}},{"id":"111","name":"Bedroom 3","kind":"bed","storey":"L1","cx_ft":54,"cy_ft":24,"area_sf":144,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":11,"baseline":{"cx_ft":54,"cy_ft":24,"area_sf":144,"name":"Bedroom 3","kind":"bed","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":null,"cell":{"rect_ft":[48,18,12,12]}}},{"id":"112","name":"Garage","kind":"garage","storey":"L1","cx_ft":72,"cy_ft":15,"area_sf":720,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":true,"stair_group_id":null,"parking":{"bays":2,"door_face":"S","door_look":null},"kind_inferred":false,"placement_rank":12,"baseline":{"cx_ft":72,"cy_ft":15,"area_sf":720,"name":"Garage","kind":"garage","storey":"L1","ceiling":"flat","notes":[],"glass":[],"parking":{"bays":2,"door_face":"S","door_look":null},"cell":{"rect_ft":[60,0,24,30]}}}]}
  doc.source[['base', 'line_directions'].join('_')] = {"driveway":"S","view":"N","front_door":"S"}
  return structuredClone(doc)
}

function makeCompleteBaseDoc() {
  const doc = makeTwelveRoomLiveConceptDoc()
  doc.roof[0].overhang_ft = 1.5
  doc.roof[0].heel_offset_ft = 0.5
  return doc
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
      const prev = globalThis.__slf4HookDriver
      globalThis.__slf4HookDriver = slot
      try {
        return fn()
      } finally {
        globalThis.__slf4HookDriver = prev
      }
    },
    flushEffects() {
      let ran = 0
      for (const slot of slots.values()) {
        const pending = slot.pendingEffects.splice(0)
        for (const eff of pending) {
          if (typeof slot.cleanups[eff.idx] === 'function') slot.cleanups[eff.idx]()
          const cleanup = eff.fn()
          slot.cleanups[eff.idx] = typeof cleanup === 'function' ? cleanup : undefined
          ran += 1
        }
      }
      return ran
    },
    cleanup() {
      for (const slot of slots.values()) {
        for (const fn of Object.values(slot.cleanups)) {
          if (typeof fn === 'function') fn()
        }
      }
    },
  }
}

function expandTree(node, runner, prefix = 'root', captureEditorProps = null) {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return node
  }
  if (Array.isArray(node)) {
    return node.map((child, i) => expandTree(child, runner, `${prefix}.${i}`, captureEditorProps))
  }
  if (typeof node === 'object' && typeof node.type === 'function') {
    if (node.type === BubbleCanvasEditor && captureEditorProps) {
      captureEditorProps(node.props)
    }
    const fnName = node.type.displayName || node.type.name || 'Anon'
    const slotKey = `${prefix}/${fnName}:${node.key ?? ''}`
    const rendered = runner.runSlot(slotKey, () => node.type(node.props))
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

async function flushAsync() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
  await new Promise((r) => setTimeout(r, 0))
}

async function mountWorkspaceWithDoc(projectId, docPayload, status = 200) {
  const origFetch = globalThis.fetch
  const savedDocs = []
  globalThis.fetch = async (input, init = {}) => {
    const u = String(typeof input === 'string' ? input : input.url)
    const method = (init.method || 'GET').toUpperCase()
    if (u.endsWith('/concept-bubbles') && method === 'GET') {
      return new Response(
        JSON.stringify(
          status === 200
            ? { ok: true, persisted: false, seededFrom: 'concept', bubblesDoc: docPayload }
            : { ok: false, error: 'Invalid bubbles' },
        ),
        { status },
      )
    }
    if (u.endsWith('/concept-bubbles') && method === 'POST') {
      savedDocs.push(JSON.parse(String(init.body || '{}')).bubblesDoc)
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }
    throw new Error(`Unexpected fetch ${method} ${u}`)
  }
  const runner = createSlotRunner()
  try {
    let editorProps = null
    const renderPass = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId,
          projectHasAddress: true,
          initialSiteBootstrap: EAST_LOT,
        }),
        runner,
        'root',
        (props) => {
          editorProps = props
        },
      )
    renderPass()
    runner.flushEffects()
    await flushAsync()
    let settledTree = renderPass()
    for (let i = 0; i < 3; i += 1) {
      if (runner.flushEffects() === 0) break
      await flushAsync()
      settledTree = renderPass()
    }
    const noticeNode = findNode(settledTree, (n) => n.props?.['data-testid'] === 'bubbles-status-notice')
    return {
      settledTree,
      settledDoc: structuredClone(editorProps?.doc),
      statusText: noticeNode ? textOf(noticeNode) : '',
      savedDocs,
    }
  } finally {
    runner.cleanup()
    globalThis.fetch = origFetch
  }
}

// 1. Live 12-room CONCEPT_v1 via engine concept_to_bubbles
test('sitelot1fix4 (1): live 12-room concept_to_bubbles map opens with all 12 rooms, no notice line, engine roof defaults in memory, and 0 saves', async () => {
  const doc12 = makeTwelveRoomLiveConceptDoc()
  eq('overhang_ft' in doc12.roof[0], false)
  eq('heel_offset_ft' in doc12.roof[0], false)
  eq(siteLotMod.isReadableConceptBubblesDoc(doc12), true)

  const res = await mountWorkspaceWithDoc('p-fix4-12room', structuredClone(doc12))
  eq(res.statusText, '')
  eq(res.savedDocs.length, 0)
  eq(res.settledDoc.bubbles.length, 12)
  for (const b of doc12.bubbles) {
    ok(
      findNode(res.settledTree, (n) => n.props?.['data-testid'] === `bubble-node-${b.id}`),
      `renders bubble ${b.id} (${b.name})`,
    )
  }
  eq(res.settledDoc.roof[0].overhang_ft, 1.5)
  eq(res.settledDoc.roof[0].heel_offset_ft, 0.5)
  eq(res.settledDoc.roof[0].id, 'roof_main')
  eq(res.settledDoc.roof[0].storey, 'L1')
  eq(res.settledDoc.roof[0].pitch_in_12, 6)
  eq(res.settledDoc.directions, doc12.directions)
})

// 2. roof[i].overhang_ft left out on its own
test('sitelot1fix4 (2): roof[i].overhang_ft left out on its own defaults to 1.5 without replacing existing values and makes 0 saves', async () => {
  const doc = makeCompleteBaseDoc()
  doc.roof = [
    { ...doc.roof[0], heel_offset_ft: 0.75 },
    { ...doc.roof[0], id: 'roof_wing', overhang_ft: 2.25, heel_offset_ft: 0.5 },
    { ...doc.roof[0], id: 'roof_zero', overhang_ft: 0, heel_offset_ft: 0.5 },
  ]
  delete doc.roof[0].overhang_ft

  const res = await mountWorkspaceWithDoc('p-fix4-ovh', doc)
  eq(res.statusText, '')
  eq(res.savedDocs.length, 0)
  eq(res.settledDoc.bubbles.length, 12)
  eq(res.settledDoc.roof[0].overhang_ft, 1.5)
  eq(res.settledDoc.roof[0].heel_offset_ft, 0.75)
  eq(res.settledDoc.roof[1].overhang_ft, 2.25)
  eq(res.settledDoc.roof[2].overhang_ft, 0)
})

// 3. roof[i].heel_offset_ft left out on its own
test('sitelot1fix4 (3): roof[i].heel_offset_ft left out on its own defaults to 0.5 without replacing existing values and makes 0 saves', async () => {
  const doc = makeCompleteBaseDoc()
  doc.roof = [
    { ...doc.roof[0], overhang_ft: 2.0 },
    { ...doc.roof[0], id: 'roof_wing', overhang_ft: 1.5, heel_offset_ft: 0.85 },
    { ...doc.roof[0], id: 'roof_zero', overhang_ft: 1.5, heel_offset_ft: 0 },
  ]
  delete doc.roof[0].heel_offset_ft

  const res = await mountWorkspaceWithDoc('p-fix4-heel', doc)
  eq(res.statusText, '')
  eq(res.savedDocs.length, 0)
  eq(res.settledDoc.bubbles.length, 12)
  eq(res.settledDoc.roof[0].heel_offset_ft, 0.5)
  eq(res.settledDoc.roof[0].overhang_ft, 2.0)
  eq(res.settledDoc.roof[1].heel_offset_ft, 0.85)
  eq(res.settledDoc.roof[2].heel_offset_ft, 0)
})

// 4. roof[i].id left out on its own
test('sitelot1fix4 (4): roof[i].id left out on its own defaults from its place in the list without replacing existing ids and makes 0 saves', async () => {
  const doc = makeCompleteBaseDoc()
  doc.roof = [
    { ...doc.roof[0] },
    { ...doc.roof[0], id: 'roof_garage_wing' },
    { ...doc.roof[0], id: null },
  ]
  delete doc.roof[0].id

  const res = await mountWorkspaceWithDoc('p-fix4-roof-id', doc)
  eq(res.statusText, '')
  eq(res.savedDocs.length, 0)
  eq(res.settledDoc.bubbles.length, 12)
  eq(res.settledDoc.roof[0].id, 'roof_1')
  eq(res.settledDoc.roof[1].id, 'roof_garage_wing')
  eq(res.settledDoc.roof[2].id, 'roof_3')
})

// 5. roof[i].storey left out or null on its own
test('sitelot1fix4 (5): roof[i].storey left out or null on its own defaults to the first storey without replacing existing storeys and makes 0 saves', async () => {
  const doc = makeCompleteBaseDoc()
  doc.brief.storeys = 2
  doc.storeys = [
    { id: 'L1', revit_level: 'Level 1.0', elevation_ft: 0, plate_height_ft: 11 },
    { id: 'L2', revit_level: 'Level 2.0', elevation_ft: 12, plate_height_ft: 9 },
  ]
  doc.roof = [
    { ...doc.roof[0] },
    { ...doc.roof[0], id: 'roof_null_st', storey: null },
    { ...doc.roof[0], id: 'roof_upper', storey: 'L2' },
  ]
  delete doc.roof[0].storey

  const res = await mountWorkspaceWithDoc('p-fix4-roof-storey', doc)
  eq(res.statusText, '')
  eq(res.savedDocs.length, 0)
  eq(res.settledDoc.roof[0].storey, 'L1')
  eq(res.settledDoc.roof[1].storey, 'L1')
  eq(res.settledDoc.roof[2].storey, 'L2')
})

// 6. storeys[i].elevation_ft left out on its own
test('sitelot1fix4 (6): storeys[i].elevation_ft left out on its own defaults to 0 for first storey and sum of heights below for others without replacing existing values and makes 0 saves', async () => {
  const doc = makeCompleteBaseDoc()
  doc.brief.storeys = 2
  doc.storeys = [
    { id: 'L1', revit_level: 'Level 1.0', plate_height_ft: 11 },
    { id: 'L2', revit_level: 'Level 2.0', plate_height_ft: 9.5 },
    { id: 'L3', revit_level: 'Level 3.0', plate_height_ft: 8.5 },
  ]
  const res = await mountWorkspaceWithDoc('p-fix4-elev-all', doc)
  eq(res.statusText, '')
  eq(res.savedDocs.length, 0)
  eq(
    res.settledDoc.storeys.map((s) => s.elevation_ft),
    [0, 11, 20.5],
  )

  const docKeep = makeCompleteBaseDoc()
  docKeep.brief.storeys = 2
  docKeep.storeys = [
    { id: 'L1', revit_level: 'Level 1.0', plate_height_ft: 11 },
    { id: 'L2', revit_level: 'Level 2.0', elevation_ft: 12, plate_height_ft: 9 },
  ]
  const resKeep = await mountWorkspaceWithDoc('p-fix4-elev-keep', docKeep)
  eq(resKeep.statusText, '')
  eq(resKeep.savedDocs.length, 0)
  eq(
    resKeep.settledDoc.storeys.map((s) => s.elevation_ft),
    [0, 12],
  )
})

// 7. brief.half_baths left out on its own
test('sitelot1fix4 (7): brief.half_baths left out on its own defaults to 0 without replacing existing values and makes 0 saves', async () => {
  const doc = makeCompleteBaseDoc()
  delete doc.brief.half_baths

  const res = await mountWorkspaceWithDoc('p-fix4-half-baths', doc)
  eq(res.statusText, '')
  eq(res.savedDocs.length, 0)
  eq(res.settledDoc.bubbles.length, 12)
  eq(res.settledDoc.brief.half_baths, 0)

  const docKeep = makeCompleteBaseDoc()
  docKeep.brief.half_baths = 2
  const resKeep = await mountWorkspaceWithDoc('p-fix4-half-baths-keep', docKeep)
  eq(resKeep.settledDoc.brief.half_baths, 2)
  eq(resKeep.savedDocs.length, 0)
})

// 8. brief.style_words left out on its own
test('sitelot1fix4 (8): brief.style_words left out on its own defaults to [] so brief pills render cleanly without replacing existing words and makes 0 saves', async () => {
  const doc = makeCompleteBaseDoc()
  delete doc.brief.style_words

  const res = await mountWorkspaceWithDoc('p-fix4-style-words', doc)
  eq(res.statusText, '')
  eq(res.savedDocs.length, 0)
  eq(res.settledDoc.bubbles.length, 12)
  eq(res.settledDoc.brief.style_words, [])
  ok(findNode(res.settledTree, (n) => n.props?.['data-testid'] === 'bubble-palette-and-brief'))

  const docKeep = makeCompleteBaseDoc()
  docKeep.brief.style_words = ['modern_barn', 'shed_roof']
  const resKeep = await mountWorkspaceWithDoc('p-fix4-style-words-keep', docKeep)
  eq(resKeep.settledDoc.brief.style_words, ['modern_barn', 'shed_roof'])
  eq(resKeep.savedDocs.length, 0)
})

// 9. lot as a path ("site/site_plan.json") on its own
test('sitelot1fix4 (9): lot as a path string opens on screen keeping lot as-is and makes 0 saves', async () => {
  const doc = makeCompleteBaseDoc()
  doc.lot = 'site/site_plan.json'

  const res = await mountWorkspaceWithDoc('p-fix4-lot-path', doc)
  eq(res.statusText, '')
  eq(res.savedDocs.length, 0)
  eq(res.settledDoc.bubbles.length, 12)
  eq(res.settledDoc.lot, 'site/site_plan.json')
})

// 10. Guard boundary: left-out outlines & lists open with defaults while all odd documents of point 1 / sitelot1fix3 are refused
test('sitelot1fix4 (10): left-out outlines and lists open with defaults while all odd documents of sitelot1fix3 are refused with starter map, notice line, and 0 saves', async () => {
  const sparse = makeCompleteBaseDoc()
  delete sparse.outlines.connector
  delete sparse.outlines.l2
  delete sparse.outlines.patios
  delete sparse.unplaced_baths
  delete sparse.bubbles[0].notes
  delete sparse.bubbles[0].glass

  const resSparse = await mountWorkspaceWithDoc('p-fix4-sparse-ok', sparse)
  eq(resSparse.statusText, '')
  eq(resSparse.savedDocs.length, 0)
  eq(resSparse.settledDoc.bubbles.length, 12)
  eq(resSparse.settledDoc.outlines.connector, { mode: 'auto', pinned_edges: [] })
  eq(resSparse.settledDoc.outlines.l2, { mode: 'auto', pinned_edges: [] })
  eq(resSparse.settledDoc.outlines.patios, [])
  eq(resSparse.settledDoc.unplaced_baths, [])
  eq(resSparse.settledDoc.bubbles[0].notes, [])
  eq(resSparse.settledDoc.bubbles[0].glass, [])

  const noLists = makeCompleteBaseDoc()
  delete noLists.outlines.house
  delete noLists.outlines.garage
  delete noLists.bubbles
  delete noLists.storeys
  delete noLists.roof
  const resNoLists = await mountWorkspaceWithDoc('p-fix4-nolists-ok', noLists)
  eq(resNoLists.statusText, '')
  eq(resNoLists.savedDocs.length, 0)
  eq(resNoLists.settledDoc.outlines.house, { mode: 'auto', pinned_edges: [] })
  eq(resNoLists.settledDoc.outlines.garage, { mode: 'auto', pinned_edges: [] })
  eq(resNoLists.settledDoc.bubbles, [])
  eq(resNoLists.settledDoc.storeys, [])
  eq(resNoLists.settledDoc.roof, [])

  const base = makeCompleteBaseDoc()
  const { seedEmptyOutlineMap } = await import('@/lib/concept-bubbles/model')
  const expectedStarter = seedEmptyOutlineMap()
  const oddDocs = [
    ['null-doc', null],
    ['array-doc', []],
    ['missing-source', (() => { const d = structuredClone(base); delete d.source; return d })()],
    ['null-source', { ...structuredClone(base), source: null }],
    ['missing-directions', (() => { const d = structuredClone(base); delete d.directions; return d })()],
    ['null-directions', { ...structuredClone(base), directions: null }],
    ['missing-basics', (() => { const d = structuredClone(base); delete d.basics; return d })()],
    ['null-basics', { ...structuredClone(base), basics: null }],
    ['missing-brief', (() => { const d = structuredClone(base); delete d.brief; return d })()],
    ['null-brief', { ...structuredClone(base), brief: null }],
    ['missing-outlines', (() => { const d = structuredClone(base); delete d.outlines; return d })()],
    ['null-outlines', { ...structuredClone(base), outlines: null }],
    ['null-house', { ...structuredClone(base), outlines: { ...structuredClone(base.outlines), house: null } }],
    ['null-garage', { ...structuredClone(base), outlines: { ...structuredClone(base.outlines), garage: null } }],
    ['null-connector', { ...structuredClone(base), outlines: { ...structuredClone(base.outlines), connector: null } }],
    ['null-l2', { ...structuredClone(base), outlines: { ...structuredClone(base.outlines), l2: null } }],
    ['null-bubbles', { ...structuredClone(base), bubbles: null }],
    ['nonlist-bubbles', { ...structuredClone(base), bubbles: {} }],
    ['null-storeys', { ...structuredClone(base), storeys: null }],
    ['null-roof', { ...structuredClone(base), roof: null }],
    ['null-unplaced', { ...structuredClone(base), unplaced_baths: null }],
    ['null-patios', { ...structuredClone(base), outlines: { ...structuredClone(base.outlines), patios: null } }],
    ['null-bubble-item', { ...structuredClone(base), bubbles: [...structuredClone(base.bubbles), null] }],
    ['null-storey-item', { ...structuredClone(base), storeys: [null] }],
    ['null-roof-item', { ...structuredClone(base), roof: [null] }],
    ['null-unplaced-item', { ...structuredClone(base), unplaced_baths: [null] }],
    ['null-patio-item', { ...structuredClone(base), outlines: { ...structuredClone(base.outlines), patios: [null] } }],
    ['null-glass-item', (() => { const d = structuredClone(base); d.bubbles[0].glass = [null]; return d })()],
    ['bubble-missing-kind', (() => { const d = structuredClone(base); delete d.bubbles[0].kind; return d })()],
    ['bubble-null-kind', (() => { const d = structuredClone(base); d.bubbles[0].kind = null; return d })()],
    ['bubble-number-kind', (() => { const d = structuredClone(base); d.bubbles[0].kind = 42; return d })()],
    ['bubble-blank-kind', (() => { const d = structuredClone(base); d.bubbles[0].kind = '   '; return d })()],
  ]
  for (const [label, odd] of oddDocs) {
    eq(siteLotMod.isReadableConceptBubblesDoc(odd), false)
    const r = await mountWorkspaceWithDoc(`p-fix4-odd-${label}`, odd)
    eq(r.settledDoc, expectedStarter)
    eq(r.statusText, siteLotMod.UNREADABLE_SAVED_MAP_NOTICE)
    eq(r.statusText.includes('\n'), false)
    eq(r.savedDocs.length, 0)
  }
})

await run()
