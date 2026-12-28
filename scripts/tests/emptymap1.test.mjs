// ORDER emptymap1 (28 December 2026):
// Comprehensive tests for Piece 1 (Points 1-8) and Piece 2 (Point 9):
//  1. Empty starting map (0 bubbles, 1 rectangular outline, 60x40 or fitted in lot setbacks, L1==L2 on 2 storeys).
//  2. Dragging a side & corner (90 deg corners, >= 12 ft sides, rooms inside move in and are never left outside).
//  3. Hallway tool (`Hallway` button beside palette, drag makes 4-ft `hall` bubble >= 4 ft / 16 SF, multiple, movable, resizable >= 16 SF, deletable).
//  4. Dragging rooms from palette (lands inside, partly-outside clamped inside, too-large room rejected with 1-line notice, click-to-add stays).
//  5. Concept readiness checklist (blocks Make Concept / Update Plan until ready, plain-word tick/cross items).
//  6. Empty map browser caching until first room is added, saving from first room onward.
//  7. Saved maps & catalog/concept plans untouched; engine unsaved default house never shown (replaced by empty start).
//  8. Default directions stay DRIVEWAY (S), VIEW (N), FRONT DOOR (S).
//  9. Piece 2: `+` midpoint drag adds corners into L, T, U shapes (90 deg, >= 12 ft, rooms inside); corner removal works at > 4 corners and is refused at 4 corners.

import fs from 'node:fs'
import * as RealReact from 'react'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__em1RealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__em1RealReact',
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
  '  const d = globalThis.__em1HookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__em1HookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn) { return fn }',
  'export function useRef(init) {',
  '  const d = globalThis.__em1HookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__em1HookDriver',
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
    'const R = globalThis.__em1RealReact; export default function Link({ href, children, ...rest }) { return R.createElement("a", { href, ...rest }, children); }',
  ),
  'next/navigation': moduleUrl(
    'export const useRouter = () => ({ push() {}, replace() {}, refresh() {} }); export const usePathname = () => "/canvas"; export const useSearchParams = () => new URLSearchParams();',
  ),
})

const model = await import('@/lib/concept-bubbles/model')
const { buildBubbleLotUnderlay } = await import('@/lib/concept-bubbles/site-lot')
const { ConceptBubblesWorkspace } = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const { BubbleCanvasEditor } = await import('@/components/canvas/bubbles/BubbleCanvasEditor')
const { BubblePaletteAndBrief } = await import('@/components/canvas/bubbles/BubblePaletteAndBrief')

// Require new emptymap1 exports so running against unmodified origin/main fails cleanly and deterministically
const {
  MIN_OUTLINE_SIDE_FT,
  HALLWAY_WIDTH_FT,
  MIN_HALLWAY_AREA_SF,
  PALETTE_ROOM_CHIPS,
  seedEmptyOutlineMap,
  polygonFullyInsidePolygon,
  isValidOrthogonalOutline,
  isCircleFullyInsidePolygon,
  dragOutlineSide,
  dragOutlineCorner,
  splitOutlineSideByDrag,
  canRemoveOutlineCorner,
  removeOutlineCorner,
  computeHallwayFromDrag,
  addDrawnHallwayToDoc,
  dropPaletteRoomOnMap,
  evaluateConceptReadiness,
  isUnsavedEngineStarterDoc,
  bubbleRadiusFt,
  polygonBounds,
  moveBubble,
  resizeBubble,
  setStoreysCount,
  detectOutlineConflicts,
  seedMichaelStarter,
} = model

ok(typeof seedEmptyOutlineMap === 'function', 'seedEmptyOutlineMap exported from model')
ok(typeof dragOutlineSide === 'function', 'dragOutlineSide exported from model')
ok(typeof dragOutlineCorner === 'function', 'dragOutlineCorner exported from model')
ok(typeof addDrawnHallwayToDoc === 'function', 'addDrawnHallwayToDoc exported from model')
ok(typeof dropPaletteRoomOnMap === 'function', 'dropPaletteRoomOnMap exported from model')
ok(typeof evaluateConceptReadiness === 'function', 'evaluateConceptReadiness exported from model')
ok(typeof splitOutlineSideByDrag === 'function', 'splitOutlineSideByDrag exported from model')
ok(typeof removeOutlineCorner === 'function', 'removeOutlineCorner exported from model')

const deleteBubble = (d, id) => model.mergeAdjustedOutlines({ ...d, bubbles: d.bubbles.filter((b) => b.id !== id) })

const CAMPFIRE_PARCEL_VERTS = [
  [56.47, -33.35],
  [60.11, 34.48],
  [-59.67, 32.66],
  [-56.82, -35.17],
]

function makeLotBootstrap(verts = CAMPFIRE_PARCEL_VERTS, setbacks = { front_ft: 25, side_ft: 15, rear_ft: 25, septic_ft: 5, source: 'assumption' }) {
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
        road_edge_index: 0,
        source: 'realie',
        vertices_ft: structuredClone(verts),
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
        road_edge_index: 0,
        source: 'realie',
        vertices_ft: structuredClone(verts),
      },
      road: {
        mode: 'parcel_edge',
        edge_index: 0,
        surface: 'asphalt',
        width_ft: 24,
        label: 'PUBLIC ROAD / R.O.W.',
        centerline_ft: [structuredClone(verts[0]), structuredClone(verts[1])],
      },
      setbacks,
      house: { east_ft: 0, north_ft: 0, rotation_deg: 0 },
    },
  }
}

function makePythonEngineStarter() {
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
    unplaced_baths: [{ id: 'bath_guest_1', name: 'Bath 2', kind: 'bath', storey: 'L1', area_sf: 60, notes: [] }],
    outlines: {
      garage: { mode: 'auto', pinned_edges: [], polygon_ft: [[1, -15], [25, -15], [25, 5], [1, 5]] },
      connector: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      house: { mode: 'auto', pinned_edges: [], polygon_ft: [[-1, 5], [50.5, 5], [50.5, 45.5], [-1, 45.5]] },
      l2: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      patios: [],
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
    roof: [{ id: 'roof_main', storey: 'L1', type: 'gable', ridge_axis: 'X', pitch_in_12: null, overhang_ft: 1.5, heel_offset_ft: 0.5 }],
    porch_drop_in: 5,
    lot: null,
    notes: '',
    bubbles: [
      { id: '101', name: 'Great Room', kind: 'great_room', storey: 'L1', cx_ft: 30, cy_ft: 32, area_sf: 380, ceiling: 'vaulted', notes: ['one open space'], glass: [], dismissed_auto_glass: false, stair_group_id: null, parking: null, kind_inferred: false, placement_rank: 1, baseline: null },
      { id: '102', name: 'Foyer', kind: 'foyer', storey: 'L1', cx_ft: 31, cy_ft: 12, area_sf: 60, ceiling: 'flat', notes: [], glass: [], dismissed_auto_glass: false, stair_group_id: null, parking: null, kind_inferred: false, placement_rank: 1, baseline: null },
      { id: '103', name: 'Garage', kind: 'garage', storey: 'L1', cx_ft: 13, cy_ft: -5, area_sf: 480, ceiling: 'flat', notes: [], glass: [], dismissed_auto_glass: false, stair_group_id: null, parking: { bays: 2, door_face: 'S', door_look: 'dark_panel_top_lites' }, kind_inferred: false, placement_rank: 2, baseline: null },
      { id: '105', name: 'Kitchen', kind: 'kitchen', storey: 'L1', cx_ft: 22, cy_ft: 20, area_sf: 180, ceiling: 'flat', notes: ['kitchen island'], glass: [], dismissed_auto_glass: false, stair_group_id: null, parking: null, kind_inferred: false, placement_rank: 3, baseline: null },
      { id: '108', name: 'Master Suite', kind: 'primary_bed', storey: 'L1', cx_ft: 39.5, cy_ft: 18, area_sf: 240, ceiling: 'flat', notes: [], glass: [], dismissed_auto_glass: false, stair_group_id: null, parking: null, kind_inferred: false, placement_rank: 4, baseline: null },
      { id: '109', name: 'Master Bath', kind: 'bath', storey: 'L1', cx_ft: 39.5, cy_ft: 29, area_sf: 110, ceiling: 'flat', notes: [], glass: [], dismissed_auto_glass: false, stair_group_id: null, parking: null, kind_inferred: false, placement_rank: 4, baseline: null },
      { id: '113', name: 'Hallway', kind: 'hall', storey: 'L1', cx_ft: 14, cy_ft: 25.5, area_sf: 96, ceiling: 'flat', notes: [], glass: [], dismissed_auto_glass: false, stair_group_id: null, parking: null, kind_inferred: false, placement_rank: 4, baseline: null },
    ],
  }
}

function createSlotRunner() {
  const slots = new Map()
  return {
    runSlot(key, fn) {
      if (!slots.has(key)) {
        slots.set(key, { states: [], refs: [], effectDeps: [], cleanups: {}, pendingEffects: [] })
      }
      const slot = slots.get(key)
      slot.stateIdx = 0
      slot.refIdx = 0
      slot.effectIdx = 0
      slot.pendingEffects = []
      const prev = globalThis.__em1HookDriver
      globalThis.__em1HookDriver = slot
      let tree
      try {
        tree = fn()
      } finally {
        globalThis.__em1HookDriver = prev
      }
      for (const eff of slot.pendingEffects.splice(0)) {
        if (typeof slot.cleanups[eff.idx] === 'function') {
          try { slot.cleanups[eff.idx]() } catch {}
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
            try { cl() } catch {}
          }
        }
      }
      slots.clear()
    },
  }
}

function expandTree(node, runner, prefix = 'root', capture = null) {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') return node
  if (Array.isArray(node)) return node.map((ch, idx) => expandTree(ch, runner, `${prefix}.${idx}`, capture))
  if (typeof node === 'object' && typeof node.type === 'function') {
    capture?.(node)
    const fnName = node.type.name || 'Anon'
    const rendered = runner.runSlot(`${prefix}:${fnName}`, () => node.type(node.props || {}))
    return expandTree(rendered, runner, `${prefix}:${fnName}`, capture)
  }
  if (typeof node === 'object' && node.props && node.props.children !== undefined) {
    return { ...node, props: { ...node.props, children: expandTree(node.props.children, runner, `${prefix}>`, capture) } }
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

function findAllNodes(node, pred, acc = []) {
  if (!node || typeof node !== 'object') return acc
  if (Array.isArray(node)) {
    for (const ch of node) findAllNodes(ch, pred, acc)
    return acc
  }
  if (pred(node)) acc.push(node)
  if (node.props?.children !== undefined) findAllNodes(node.props.children, pred, acc)
  return acc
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

// ============================================================================
// 1 & 8. Empty starting map (with/without lot, small envelope, 2 storeys) & S/N/S directions
// ============================================================================
test('emptymap1 (1 & 8): starting map is empty with 1 rectangular outline (60x40 or fitted in lot setbacks), identical on L1 & L2 for 2 storeys, and keeps S/N/S directions', () => {
  // Without a lot: 60x40 in the middle of the map, 0 bubbles
  const noLot = seedEmptyOutlineMap()
  eq(noLot.bubbles.length, 0, '0 bubbles on empty start without lot')
  eq(noLot.unplaced_baths.length, 0, '0 unplaced baths on empty start')
  eq(noLot.outlines.garage.polygon_ft, null, 'no garage outline on empty start')
  eq(noLot.outlines.patios.length, 0, 'no patios on empty start')
  eq(noLot.directions, { driveway: 'S', view: 'N', front_door: 'S' }, 'default directions S/N/S')
  const hb0 = polygonBounds(noLot.outlines.house.polygon_ft)
  eq([hb0.w, hb0.d], [60, 40], '60x40 ft without lot')
  ok(isValidOrthogonalOutline(noLot.outlines.house.polygon_ft, MIN_OUTLINE_SIDE_FT), '90-degree 4-corner house outline')

  // With Campfire lot: rectangle inside setback envelope, <= 60x40, S/N/S preserved
  const campfireLot = makeLotBootstrap()
  const withCampfire = seedEmptyOutlineMap({ siteBootstrap: campfireLot })
  const underlay = buildBubbleLotUnderlay(campfireLot, [30, 20])
  eq(withCampfire.bubbles.length, 0, '0 bubbles on empty start with Campfire lot')
  eq(withCampfire.directions, { driveway: 'S', view: 'N', front_door: 'S' }, 'directions stay S/N/S on East-road lot')
  ok(polygonFullyInsidePolygon(withCampfire.outlines.house.polygon_ft, underlay.setbackPolygonFt), 'house outline lies fully inside Campfire setback envelope')
  const hbCamp = polygonBounds(withCampfire.outlines.house.polygon_ft)
  ok(hbCamp.w <= 60 && hbCamp.d <= 40 && hbCamp.w >= 12 && hbCamp.d >= 12, `outline <= 60x40 (${hbCamp.w}x${hbCamp.d})`)

  // Smaller lot envelope (< 60x40): 70x54 parcel with 15-ft setbacks -> 40x24 setback envelope
  const tightParcel = [
    [35, -27],
    [35, 27],
    [-35, 27],
    [-35, -27],
  ]
  const tightBootstrap = makeLotBootstrap(tightParcel, { front_ft: 15, side_ft: 15, rear_ft: 15, septic_ft: 5, source: 'assumption' })
  const tightDoc = seedEmptyOutlineMap({ siteBootstrap: tightBootstrap })
  const tightUnderlay = buildBubbleLotUnderlay(tightBootstrap, [30, 20])
  const hbTight = polygonBounds(tightDoc.outlines.house.polygon_ft)
  ok(hbTight.w < 60 && hbTight.d < 40, `smaller envelope shrinks outline below 60x40 (got ${hbTight.w}x${hbTight.d})`)
  ok(polygonFullyInsidePolygon(tightDoc.outlines.house.polygon_ft, tightUnderlay.setbackPolygonFt), 'tight outline lies fully inside smaller setback envelope')

  // Two storeys: identical outline on L1 and L2, and 0 auto-stair bubbles on empty map
  const twoStorey = seedEmptyOutlineMap({ siteBootstrap: campfireLot, storeys: 2 })
  eq(twoStorey.bubbles.length, 0, '2-storey empty start still has 0 bubbles')
  eq(twoStorey.outlines.l2.polygon_ft, twoStorey.outlines.house.polygon_ft, '2-storey seed has identical outline on L1 and L2')

  const toggledTwo = setStoreysCount(withCampfire, 2)
  eq(toggledTwo.bubbles.length, 0, 'toggling empty 1-storey map to 2 storeys adds 0 bubbles')
  eq(toggledTwo.outlines.l2.polygon_ft, toggledTwo.outlines.house.polygon_ft, 'toggling empty map to 2 storeys copies outline to L2')
})

// ============================================================================
// 2. Editing the outline: side drag, corner drag, 90 deg, >= 12 ft, no room left outside
// ============================================================================
test('emptymap1 (2): side and corner drags keep 90-degree corners, clamp sides >= 12 ft, and push rooms inward so none is left outside', () => {
  let doc = seedEmptyOutlineMap() // [0..60, 0..40]

  // Drag East side (edge 1: [60,0]->[60,40]) out to 72 ft, then try to crush past West side (x=0) to x=4 (< 12 ft)
  doc = dragOutlineSide(doc, 'house', 1, 72)
  eq(polygonBounds(doc.outlines.house.polygon_ft).maxX, 72, 'East side dragged out to 72 ft')
  ok(isValidOrthogonalOutline(doc.outlines.house.polygon_ft, 12), 'outline stays 90-deg orthogonal after outward side drag')

  const clamped12 = dragOutlineSide(doc, 'house', 1, 4)
  eq(polygonBounds(clamped12.outlines.house.polygon_ft).w, 12, 'East side clamps at 12 ft minimum width (never < 12 ft)')
  ok(isValidOrthogonalOutline(clamped12.outlines.house.polygon_ft, 12), 'clamped 12-ft outline has 90-deg corners')

  // Drag NE corner (corner 2: [72, 40]) to [50, 32], then try [5, 5] (< 12 ft both axes)
  doc = dragOutlineCorner(doc, 'house', 2, 50, 32)
  eq([polygonBounds(doc.outlines.house.polygon_ft).w, polygonBounds(doc.outlines.house.polygon_ft).d], [50, 32], 'NE corner moved both adjacent sides to 50x32')
  ok(isValidOrthogonalOutline(doc.outlines.house.polygon_ft, 12), '90-deg corners after corner drag')

  const cornerClamped = dragOutlineCorner(doc, 'house', 2, 3, 2)
  eq([polygonBounds(cornerClamped.outlines.house.polygon_ft).w, polygonBounds(cornerClamped.outlines.house.polygon_ft).d], [12, 12], 'corner drag clamps both sides at 12 ft minimum')

  // Place a Bedroom near the East/North corner and move East side and NE corner inward: room moves in and is never left outside
  const bedChip = PALETTE_ROOM_CHIPS.find((c) => c.kind === 'bed')
  const dropped = dropPaletteRoomOnMap(doc, bedChip, [42, 24], 'L1', 1)
  ok(dropped.ok, 'Bedroom placed near NE corner')
  doc = dropped.doc
  const rBed = bubbleRadiusFt(bedChip.area_sf)
  ok(isCircleFullyInsidePolygon(doc.bubbles[0].cx_ft, doc.bubbles[0].cy_ft, rBed, doc.outlines.house.polygon_ft), 'Bedroom starts inside')

  doc = dragOutlineSide(doc, 'house', 1, 30) // East wall moves from 50 in to 30, pushing Bedroom west
  eq(polygonBounds(doc.outlines.house.polygon_ft).maxX, 30, 'East wall moved inward to 30 ft')
  ok(doc.bubbles[0].cx_ft <= 30 - rBed + 0.05, 'Bedroom moved inward with the East wall')
  ok(isCircleFullyInsidePolygon(doc.bubbles[0].cx_ft, doc.bubbles[0].cy_ft, rBed, doc.outlines.house.polygon_ft), 'Bedroom stays 100% inside after side moves in')

  // Attempt to crush East wall narrower than the Bedroom's diameter: wall stops cleanly and room stays inside
  const crushed = dragOutlineSide(doc, 'house', 1, 5)
  ok(isCircleFullyInsidePolygon(crushed.bubbles[0].cx_ft, crushed.bubbles[0].cy_ft, rBed, crushed.outlines.house.polygon_ft), 'Bedroom never left outside even under extreme inward drag')
})

// ============================================================================
// 3. Hallway drawer tool: `Hallway` button beside palette, 4 ft width, multiple, movable, resizable (>= 4 ft / 16 SF), deletable
// ============================================================================
test('emptymap1 (3): Hallway button beside palette draws 4-ft-wide hall bubbles along drag direction/length; multiple allowed; movable, resizable >= 16 SF, deletable', () => {
  let doc = seedEmptyOutlineMap()

  // Horizontal drag (24 ft long x 4 ft wide = 96 SF) and vertical drag (14 ft long x 4 ft wide = 56 SF)
  const gHoriz = computeHallwayFromDrag([12, 20], [36, 21])
  eq([gHoriz.axis, gHoriz.width_ft, gHoriz.length_ft, gHoriz.area_sf], ['X', 4, 24, 96])
  eq(HALLWAY_WIDTH_FT, 4)

  const gShort = computeHallwayFromDrag([20, 20], [20.5, 20.2])
  eq([gShort.width_ft, gShort.length_ft, gShort.area_sf], [4, 4, 16], 'tiny drag clamps to minimum 4x4 ft (16 SF)')

  const h1 = addDrawnHallwayToDoc(doc, [12, 20], [36, 20.5], 'L1', 1)
  ok(h1.ok, 'first hallway drawn')
  doc = h1.doc
  const h2 = addDrawnHallwayToDoc(doc, [34, 10], [34.5, 28], 'L1', 2)
  ok(h2.ok, 'second hallway drawn')
  doc = h2.doc

  eq(doc.bubbles.length, 2, 'two hallways drawn on map')
  eq(doc.bubbles.map((b) => [b.kind, b.name, b.area_sf]), [['hall', 'Hallway', 96], ['hall', 'Hallway 2', 72]])
  for (const b of doc.bubbles) {
    ok(isCircleFullyInsidePolygon(b.cx_ft, b.cy_ft, bubbleRadiusFt(b.area_sf), doc.outlines.house.polygon_ft), `${b.name} lies inside outline`)
  }

  // Move, resize larger, resize smaller (clamps at 16 SF = 4x4 ft, never under 4 ft), and delete
  doc = moveBubble(doc, h1.bubble.id, 25, 22)
  eq([doc.bubbles[0].cx_ft, doc.bubbles[0].cy_ft], [25, 22], 'hallway can be moved')
  doc = resizeBubble(doc, h1.bubble.id, 120)
  eq(doc.bubbles[0].area_sf, 120, 'hallway can be enlarged')
  doc = resizeBubble(doc, h1.bubble.id, 5)
  eq(doc.bubbles[0].area_sf, MIN_HALLWAY_AREA_SF, 'hallway never shrinks below 16 SF (4x4 ft)')
  doc = deleteBubble(doc, h2.bubble.id)
  eq(doc.bubbles.map((b) => b.id), [h1.bubble.id], 'second hallway deleted cleanly')

  // Verify `Hallway` button renders beside palette in BubblePaletteAndBrief
  const runner = createSlotRunner()
  let toggled = 0
  const palTree = expandTree(
    RealReact.createElement(BubblePaletteAndBrief, {
      doc,
      activeStorey: 'L1',
      busyAction: null,
      refusals: [],
      changes: [],
      hallwayToolActive: false,
      onToggleHallwayTool: () => { toggled += 1 },
      onUpdateDoc() {},
      onSetStoreys() {},
      onAddExtraBubble() {},
      onAddPatioLabel() {},
      onSaveDraft() {},
      onUpdatePlan() {},
      onMakeConceptAndRenders() {},
    }),
    runner,
  )
  const hallBtn = findNode(palTree, (n) => n.props?.['data-testid'] === 'btn-hallway-tool')
  ok(Boolean(hallBtn), 'Hallway button rendered beside palette')
  eq(textOf(hallBtn).trim(), 'Hallway')
  hallBtn.props.onClick()
  eq(toggled, 1, 'clicking Hallway toggles drawer tool')
  runner.cleanup()
})

// ============================================================================
// 4. Palette drag-and-drop & click-to-add: inside placement, outside clamping, oversize rejection
// ============================================================================
test('emptymap1 (4): palette rooms drop inside outline, clamp inward when let go partly/outside, reject with 1-line message when unable to fit, and preserve click-to-add', () => {
  let doc = seedEmptyOutlineMap() // [0..60, 0..40]
  const kitchenChip = PALETTE_ROOM_CHIPS.find((c) => c.kind === 'kitchen')
  const greatChip = PALETTE_ROOM_CHIPS.find((c) => c.kind === 'great_room')
  const shopChip = PALETTE_ROOM_CHIPS.find((c) => c.kind === 'shop')

  // Inside drop lands right where let go
  const inside = dropPaletteRoomOnMap(doc, kitchenChip, [20, 22], 'L1', 1)
  ok(inside.ok)
  eq([inside.bubble.cx_ft, inside.bubble.cy_ft], [20, 22])
  doc = inside.doc

  // Partly/outside drop (at [58, 39], protruding past East=60 and North=40) clamps to nearest spot fully inside
  const clampedDrop = dropPaletteRoomOnMap(doc, greatChip, [58, 39], 'L1', 2)
  ok(clampedDrop.ok)
  const rGreat = bubbleRadiusFt(greatChip.area_sf)
  ok(
    isCircleFullyInsidePolygon(clampedDrop.bubble.cx_ft, clampedDrop.bubble.cy_ft, rGreat, clampedDrop.doc.outlines.house.polygon_ft),
    'partly-outside drop moved to nearest place fully inside outline',
  )

  // Shrink empty outline to 14x14 ft -> Shop (600 SF, diameter ~27.6 ft > 14 ft) does NOT fit at all
  let tinyDoc = seedEmptyOutlineMap()
  tinyDoc = dragOutlineCorner(tinyDoc, 'house', 2, 14, 14)
  eq([polygonBounds(tinyDoc.outlines.house.polygon_ft).w, polygonBounds(tinyDoc.outlines.house.polygon_ft).d], [14, 14])
  const rejected = dropPaletteRoomOnMap(tinyDoc, shopChip, [7, 7], 'L1', 1)
  eq(rejected.ok, false, 'oversized room is NOT added')
  eq(rejected.doc.bubbles.length, 0, 'bubble count remains 0')
  ok(
    typeof rejected.message === 'string' && rejected.message.length > 10 && !rejected.message.includes('\n'),
    `shows single-line rejection message: "${rejected.message}"`,
  )
})

// ============================================================================
// 5. Concept button readiness checklist: tick/cross items, blocks concept when incomplete, all ticked when ready
// ============================================================================
test('emptymap1 (5): readiness checklist shows plain-word tick/cross items, blocks concept start when missing items, and ticks all items when ready', () => {
  // Empty outline -> not ready (roof pitch is ticked, room items crossed)
  let doc = seedEmptyOutlineMap()
  const rEmpty = evaluateConceptReadiness(doc, detectOutlineConflicts(doc))
  eq(rEmpty.ready, false, 'empty outline is not ready for concept')
  eq(rEmpty.items.find((i) => i.key === 'living_and_kitchen')?.ok, false)
  eq(rEmpty.items.find((i) => i.key === 'bedroom')?.ok, false)
  eq(rEmpty.items.find((i) => i.key === 'bathroom')?.ok, false)
  eq(rEmpty.items.find((i) => i.key === 'hallway')?.ok, false)
  eq(rEmpty.items.find((i) => i.key === 'roof_pitch')?.ok, true)
  eq(rEmpty.items.find((i) => i.key === 'outline_and_fit')?.ok, false)

  // Size outline to 38x28 (1,064 SF) and place Great Room (380), Kitchen (180), Primary Bed (240), Bath (65), and 4-ft Hallway (80) -> sum 945 SF (*1.06 = 1002 SF, within 6% of 1064 SF)
  doc = dragOutlineCorner(doc, 'house', 2, 38, 28)
  doc = addDrawnHallwayToDoc(doc, [10, 14], [30, 14], 'L1', 1).doc
  doc = dropPaletteRoomOnMap(doc, PALETTE_ROOM_CHIPS.find((c) => c.kind === 'great_room'), [12, 20], 'L1', 2).doc
  doc = dropPaletteRoomOnMap(doc, PALETTE_ROOM_CHIPS.find((c) => c.kind === 'kitchen'), [28, 22], 'L1', 3).doc
  doc = dropPaletteRoomOnMap(doc, PALETTE_ROOM_CHIPS.find((c) => c.kind === 'primary_bed'), [12, 8], 'L1', 4).doc
  doc = dropPaletteRoomOnMap(doc, PALETTE_ROOM_CHIPS.find((c) => c.kind === 'bath'), [28, 7], 'L1', 5).doc

  const rReady = evaluateConceptReadiness(doc, detectOutlineConflicts(doc))
  eq(rReady.ready, true, `all checklist items ticked when rooms + hallway fit outline: ${JSON.stringify(rReady.items)}`)
  ok(rReady.items.every((i) => i.ok), 'every item has ok === true')

  // Remove one item (delete Bath) -> ready becomes false and bathroom item shows cross + plain-words line
  const bathBubble = doc.bubbles.find((b) => b.kind === 'bath')
  const missingBathDoc = deleteBubble(doc, bathBubble.id)
  const rMissingBath = evaluateConceptReadiness(missingBathDoc, detectOutlineConflicts(missingBathDoc))
  eq(rMissingBath.ready, false, 'missing bathroom blocks concept readiness')
  const bathItem = rMissingBath.items.find((i) => i.key === 'bathroom')
  eq([bathItem?.ok, bathItem?.label], [false, 'Add at least one full bathroom'])

  // Render BubblePaletteAndBrief in both states and verify button disabled state + ✓ / ✗ markers
  const runner = createSlotRunner()
  let makeClicks = 0
  const treeMissing = expandTree(
    RealReact.createElement(BubblePaletteAndBrief, {
      doc: missingBathDoc,
      activeStorey: 'L1',
      busyAction: null,
      refusals: detectOutlineConflicts(missingBathDoc),
      changes: [],
      onUpdateDoc() {},
      onSetStoreys() {},
      onAddExtraBubble() {},
      onAddPatioLabel() {},
      onSaveDraft() {},
      onUpdatePlan: () => { makeClicks += 1 },
      onMakeConceptAndRenders: () => { makeClicks += 1 },
    }),
    runner,
  )
  const makeBtnMissing = findNode(treeMissing, (n) => n.props?.['data-testid'] === 'btn-make-concept-renders')
  eq(makeBtnMissing.props.disabled, true, 'Make Concept button disabled while checklist incomplete')
  makeBtnMissing.props.onClick()
  eq(makeClicks, 0, 'Make Concept click ignored while checklist incomplete')
  const bathRowNode = findNode(treeMissing, (n) => n.props?.['data-testid'] === 'readiness-item-bathroom')
  ok(textOf(bathRowNode).includes('✗') && textOf(bathRowNode).includes('Add at least one full bathroom'), 'crossed bathroom item shown')

  const treeReady = expandTree(
    RealReact.createElement(BubblePaletteAndBrief, {
      doc,
      activeStorey: 'L1',
      busyAction: null,
      refusals: detectOutlineConflicts(doc),
      changes: [],
      onUpdateDoc() {},
      onSetStoreys() {},
      onAddExtraBubble() {},
      onAddPatioLabel() {},
      onSaveDraft() {},
      onUpdatePlan: () => { makeClicks += 1 },
      onMakeConceptAndRenders: () => { makeClicks += 1 },
    }),
    runner,
  )
  const makeBtnReady = findNode(treeReady, (n) => n.props?.['data-testid'] === 'btn-make-concept-renders')
  eq(makeBtnReady.props.disabled, false, 'Make Concept button enabled when all checklist items ticked')
  const checklistReady = findNode(treeReady, (n) => n.props?.['data-testid'] === 'concept-readiness-checklist')
  eq(checklistReady.props['data-ready'], 'true')
  ok(!textOf(checklistReady).includes('✗'), 'zero crosses when ready')
  runner.cleanup()
})

// ============================================================================
// 6 & 7. Workspace persistence (browser empty cache -> save from 1st room), old saved maps, engine starter suppression, catalog start
// ============================================================================
test('emptymap1 (6 & 7): workspace replaces unsaved engine starter with empty outline, caches empty edits in browser until 1st room saves, and preserves saved maps & catalog plans', async () => {
  const origFetch = globalThis.fetch
  const origWindow = globalThis.window
  const storage = new Map()
  globalThis.window = {
    ...(origWindow || {}),
    sessionStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => { storage.set(k, String(v)) },
      removeItem: (k) => { storage.delete(k) },
    },
    addEventListener() {},
    removeEventListener() {},
  }

  const campfireLot = makeLotBootstrap()
  const engineStarter = makePythonEngineStarter()
  eq(isUnsavedEngineStarterDoc(engineStarter, { persisted: false, seededFrom: 'none' }), true, 'detects unsaved Python engine starter')
  eq(
    isUnsavedEngineStarterDoc(
      { ...engineStarter, source: { ...engineStarter.source, baseline_directions: { driveway: 'S', view: 'N', front_door: 'S' } } },
      { persisted: false },
    ),
    false,
    'baseline_directions from save_bubbles_draft marks map as saved',
  )

  const postSaves = []
  let makeCalls = 0
  let getPayload = { ok: true, persisted: false, bubblesDoc: structuredClone(engineStarter) }

  globalThis.fetch = async (input, init = {}) => {
    const u = String(typeof input === 'string' ? input : input.url)
    const method = (init.method || 'GET').toUpperCase()
    if (u.endsWith('/concept-bubbles') && method === 'GET') {
      return new Response(JSON.stringify(getPayload), { status: 200 })
    }
    if (u.endsWith('/concept-bubbles') && method === 'POST') {
      postSaves.push(JSON.parse(String(init.body || '{}')).bubblesDoc)
      return new Response(JSON.stringify({ ok: true, persisted: true }), { status: 200 })
    }
    if (u.endsWith('/concept-bubbles/make')) {
      makeCalls += 1
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }

  try {
    // (A) Project without a saved map where engine answers with seed_michael_starter -> opens empty outline, 0 saves
    const runnerA = createSlotRunner()
    let editorPropsA = null
    let palettePropsA = null
    const renderA = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId: 'p-em1-unsaved',
          hasProjectAddress: true,
          initialSiteBootstrap: campfireLot,
        }),
        runnerA,
        'root',
        (n) => {
          if (n.type === BubbleCanvasEditor) editorPropsA = n.props
          if (n.type === BubblePaletteAndBrief) palettePropsA = n.props
        },
      )
    renderA()
    await flushAsync()
    renderA()

    eq(editorPropsA.doc.bubbles.length, 0, 'engine default house is NEVER shown; starts empty with 0 bubbles')
    eq(postSaves.length, 0, '0 saves on mount')

    // Edit empty outline (0 rooms): kept in browser sessionStorage, 0 server POSTs
    const stretchedEmpty = dragOutlineSide(editorPropsA.doc, 'house', 1, 54)
    editorPropsA.onUpdateDoc(stretchedEmpty)
    renderA()
    await palettePropsA.onSaveDraft()
    renderA()
    eq(postSaves.length, 0, '0 server POSTs while map has 0 rooms')
    ok(storage.has('intent_empty_outline_draft:p-em1-unsaved'), 'edited empty outline cached in browser sessionStorage')

    // Attempt Make Concept on empty map -> blocked before calling engine
    await palettePropsA.onMakeConceptAndRenders()
    eq(makeCalls, 0, 'Make Concept blocked on empty map (0 engine calls)')

    // Click-to-add first room from palette -> stays working, triggers first server draft save, clears empty browser cache
    palettePropsA.onAddExtraBubble(PALETTE_ROOM_CHIPS.find((c) => c.kind === 'kitchen'))
    await flushAsync()
    renderA()
    eq(editorPropsA.doc.bubbles.length, 1, 'click-to-add placed Kitchen inside outline')
    eq(postSaves.length, 1, 'draft saved automatically from the first room onward')
    eq(storage.has('intent_empty_outline_draft:p-em1-unsaved'), false, 'browser empty-outline cache cleared once saved')
    runnerA.cleanup()

    // (B) Saved map (persisted: true, 13 rooms) opens unchanged with all rooms
    const savedUserDoc = seedMichaelStarter()
    getPayload = { ok: true, persisted: true, seededFrom: 'bubbles', bubblesDoc: structuredClone(savedUserDoc) }
    const runnerB = createSlotRunner()
    let editorPropsB = null
    const renderB = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId: 'p-em1-saved',
          hasProjectAddress: true,
          initialSiteBootstrap: campfireLot,
        }),
        runnerB,
        'root',
        (n) => { if (n.type === BubbleCanvasEditor) editorPropsB = n.props },
      )
    renderB()
    await flushAsync()
    renderB()
    eq(editorPropsB.doc.bubbles.length, savedUserDoc.bubbles.length, 'saved map opens with all 13 rooms intact')
    eq(editorPropsB.doc, savedUserDoc, 'saved map untouched')
    runnerB.cleanup()

    // (C) Catalog plan start (`source.kind === 'catalog'`) keeps all its rooms even if persisted===false
    const catalogDoc = {
      ...structuredClone(savedUserDoc),
      source: { kind: 'catalog', catalog_slug: 'modern-barn-2400', seeded_from: 'catalog', baseline_concept_sha256: null },
    }
    getPayload = { ok: true, persisted: false, seededFrom: 'catalog', bubblesDoc: catalogDoc }
    const runnerC = createSlotRunner()
    let editorPropsC = null
    const renderC = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId: 'p-em1-catalog',
          hasProjectAddress: true,
          initialSiteBootstrap: campfireLot,
        }),
        runnerC,
        'root',
        (n) => { if (n.type === BubbleCanvasEditor) editorPropsC = n.props },
      )
    renderC()
    await flushAsync()
    renderC()
    eq(editorPropsC.doc.bubbles.length, catalogDoc.bubbles.length, 'catalog start keeps all its rooms')
    eq(editorPropsC.doc.source.catalog_slug, 'modern-barn-2400')
    runnerC.cleanup()
  } finally {
    globalThis.fetch = origFetch
    globalThis.window = origWindow
  }
})

// ============================================================================
// 9. Piece 2: Add corners via `+` side handle (L, T, U shapes) & remove corners when > 4 corners
// ============================================================================
test('emptymap1 (9 / Piece 2): dragging + on a side forms 90-degree L, T, and U outlines (>= 12 ft sides, rooms inside), and corners can be removed above 4 corners', () => {
  const base = seedEmptyOutlineMap() // [[0,0],[60,0],[60,40],[0,40]]

  // At 4 corners, corner removal is refused and no remove handle renders
  eq(canRemoveOutlineCorner(base, 'house', 0), false, 'cannot remove corner at 4 corners')
  eq(removeOutlineCorner(base, 'house', 0), base, 'removeOutlineCorner is a no-op at 4 corners')

  // L shape: drag `+` on North side (edge 2: [60,40]->[0,40]) toward East half up to y=56 -> 6 corners
  const lDoc = splitOutlineSideByDrag(base, 'house', 2, [45, 56], { shape: 'L' })
  eq(lDoc.outlines.house.polygon_ft.length, 6, 'L split creates 6-corner orthogonal outline')
  ok(isValidOrthogonalOutline(lDoc.outlines.house.polygon_ft, 12), 'L outline has 90-degree corners and all sides >= 12 ft')

  // T shape: drag `+` from middle of North side (x=30) outward to y=54 -> 8 corners
  const tDoc = splitOutlineSideByDrag(base, 'house', 2, [30, 54])
  eq(tDoc.outlines.house.polygon_ft.length, 8, 'middle outward drag creates 8-corner T outline')
  ok(isValidOrthogonalOutline(tDoc.outlines.house.polygon_ft, 12), 'T outline has 90-degree corners and all sides >= 12 ft')

  // U shape: drag `+` from middle of North side (x=30) inward to y=26 -> 8 corners
  // Place a room at [30, 33] first to prove inward U recess pushes the room safely inside the U!
  const withRoom = dropPaletteRoomOnMap(base, PALETTE_ROOM_CHIPS.find((c) => c.kind === 'bath'), [30, 33], 'L1', 1).doc
  const uDoc = splitOutlineSideByDrag(withRoom, 'house', 2, [30, 26])
  eq(uDoc.outlines.house.polygon_ft.length, 8, 'middle inward drag creates 8-corner U outline')
  ok(isValidOrthogonalOutline(uDoc.outlines.house.polygon_ft, 12), 'U outline has 90-degree corners and all sides >= 12 ft')
  const movedBath = uDoc.bubbles[0]
  ok(
    isCircleFullyInsidePolygon(movedBath.cx_ft, movedBath.cy_ft, bubbleRadiusFt(movedBath.area_sf), uDoc.outlines.house.polygon_ft),
    'room pushed safely inside when side splits inward into U shape',
  )

  // Verify BubbleCanvasEditor renders `+` handles on sides >= 24 ft and `×` remove handles ONLY when > 4 corners
  const runner = createSlotRunner()
  const tree4 = expandTree(
    RealReact.createElement(BubbleCanvasEditor, {
      doc: base,
      conceptPlan: null,
      activeStorey: 'L1',
      splitStoreys: false,
      refusals: [],
      onChangeStorey() {},
      onToggleTwoStoreys() {},
      onUpdateDoc() {},
    }),
    runner,
  )
  eq(findAllNodes(tree4, (n) => String(n.props?.['data-testid'] || '').startsWith('outline-add-corner-house-')).length, 4, '4 + handles on 60x40 rectangle')
  eq(findAllNodes(tree4, (n) => String(n.props?.['data-testid'] || '').startsWith('outline-remove-corner-house-')).length, 0, '0 remove handles at 4 corners')

  const tree6 = expandTree(
    RealReact.createElement(BubbleCanvasEditor, {
      doc: lDoc,
      conceptPlan: null,
      activeStorey: 'L1',
      splitStoreys: false,
      refusals: [],
      onChangeStorey() {},
      onToggleTwoStoreys() {},
      onUpdateDoc() {},
    }),
    runner,
  )
  const removeNodes = findAllNodes(tree6, (n) => String(n.props?.['data-testid'] || '').startsWith('outline-remove-corner-house-'))
  ok(removeNodes.length > 0, `remove-corner handles rendered on 6-corner L shape (count=${removeNodes.length})`)
  runner.cleanup()

  // Remove a corner from the 6-corner L shape -> returns cleanly to a valid 4-corner 90-degree rectangle
  const removableIdx = lDoc.outlines.house.polygon_ft.findIndex((_, idx) => canRemoveOutlineCorner(lDoc, 'house', idx))
  ok(removableIdx >= 0, 'found removable corner on L shape')
  const backTo4 = removeOutlineCorner(lDoc, 'house', removableIdx)
  eq(backTo4.outlines.house.polygon_ft.length, 4, 'removing corner from 6-corner L returns to 4-corner rectangle')
  ok(isValidOrthogonalOutline(backTo4.outlines.house.polygon_ft, 12), 'restored 4-corner outline is 90-degree valid')
})

await run()
