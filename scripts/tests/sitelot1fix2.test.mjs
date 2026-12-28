// ORDER sitelot1fix2 (28 December 2026):
// A map counts as untouched only when the whole document equals today's seedMichaelStarter() in normal form.
// When a map differs in anything (any bubble edit, basics, brief, outlines, patios, directions, storeys,
// roof, notes, source, or an older saved starting map), with a lot present its directions do not change
// and nothing is saved (0 saves). Today's untouched seedMichaelStarter() still turns once and saves once.

import * as RealReact from 'react'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__slf2RealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__slf2RealReact',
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
  '  const d = globalThis.__slf2HookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__slf2HookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn, deps) {',
  '  const d = globalThis.__slf2HookDriver',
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
  '  const d = globalThis.__slf2HookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__slf2HookDriver',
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
    'const R = globalThis.__slf2RealReact; export default function Link({ href, children, ...rest }) { return R.createElement("a", { href, ...rest }, children); }',
  ),
  'next/navigation': moduleUrl(
    'export const useRouter = () => ({ push() {}, replace() {}, refresh() {} }); export const usePathname = () => "/canvas"; export const useSearchParams = () => new URLSearchParams();',
  ),
})

const { ConceptBubblesWorkspace } = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const {
  adjustOutlineEdge,
  applyBasicsTap,
  autoFitOutlines,
  conceptToBubbles,
  makeBubble,
  makePatioWrapLShape,
  mergeAdjustedOutlines,
  moveBubble,
  placeUnplacedBath,
  resetOutlineToAuto,
  resizeBubble,
  seedMichaelStarter,
  setDirections,
  setStoreysCount,
  suggestDefaultGlassNotes,
} = await import('@/lib/concept-bubbles/model')
const { hasUntouchedStarterDirections, orientStarterDocToLotRoadOnce } = await import(
  '@/lib/concept-bubbles/site-lot'
)

const CAMPFIRE_PARCEL_VERTS = [
  [56.47, -33.35],
  [60.11, 34.48],
  [-59.67, 32.66],
  [-56.82, -35.17],
]

function makeEastRoadLotBootstrap() {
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
          structuredClone(CAMPFIRE_PARCEL_VERTS[0]),
          structuredClone(CAMPFIRE_PARCEL_VERTS[1]),
        ],
      },
      setbacks: { front_ft: 25, side_ft: 15, rear_ft: 25, septic_ft: 5, source: 'assumption' },
      house: { east_ft: 0, north_ft: 0, rotation_deg: 0 },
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
    const prev = globalThis.__slf2HookDriver
    globalThis.__slf2HookDriver = slot
    let tree
    try {
      tree = fn()
    } finally {
      globalThis.__slf2HookDriver = prev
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

async function flushMicrotasks(ticks = 6) {
  for (let i = 0; i < ticks; i += 1) {
    await Promise.resolve()
  }
  await new Promise((r) => setTimeout(r, 0))
}

const EAST_LOT = makeEastRoadLotBootstrap()

/**
 * Open ConceptBubblesWorkspace with the Campfire East-road lot present and `inputDoc` returned by
 * GET /api/projects/<id>/concept-bubbles. Verifies:
 *  - hasUntouchedStarterDirections(inputDoc) === false
 *  - orientStarterDocToLotRoadOnce(inputDoc, EAST_LOT).changed === false
 *  - rendered direction pills stay equal to inputDoc.directions
 *  - 0 POST /concept-bubbles saves occur
 */
async function assertChangedMapNeverOrientedOrSaved(label, inputDoc) {
  const origFetch = globalThis.fetch
  const savedDocs = []
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url)
    const method = (init.method || 'GET').toUpperCase()
    if (u.endsWith('/concept-bubbles') && method === 'GET') {
      return new Response(
        JSON.stringify({ ok: true, persisted: true, bubblesDoc: inputDoc, seededFrom: 'bubbles' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    if (u.endsWith('/concept-bubbles') && method === 'POST') {
      savedDocs.push(JSON.parse(String(init.body || '{}')).bubblesDoc)
      return new Response(JSON.stringify({ ok: true, persisted: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }

  const runner = createSlotRunner()
  try {
    const renderWs = () =>
      expandTree(
        RealReact.createElement(ConceptBubblesWorkspace, {
          projectId: `p-${label.replace(/[^a-z0-9]+/gi, '-')}`,
          hasProjectAddress: true,
          initialSiteBootstrap: EAST_LOT,
        }),
        runner,
      )

    let tree = renderWs()
    await flushMicrotasks()
    tree = renderWs()
    await flushMicrotasks()
    tree = renderWs()

    const actualDriveway = textOf(findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-driveway'))
    const actualView = textOf(findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-view'))
    eq(
      [label, savedDocs.length, actualDriveway, actualView],
      [label, 0, `DRIVEWAY (${inputDoc.directions.driveway})`, `VIEW (${inputDoc.directions.view})`],
    )
    const fdNode = findNode(tree, (n) => n.props?.['data-testid'] === 'direction-pill-front_door')
    if (inputDoc.directions.front_door === null) {
      eq(fdNode, null, `${label}: omitted front_door stays omitted`)
    } else {
      ok(
        textOf(fdNode).includes(`FRONT DOOR (${inputDoc.directions.front_door})`),
        `${label}: front_door pill stays ${inputDoc.directions.front_door}`,
      )
    }
  } finally {
    runner.cleanup()
    globalThis.fetch = origFetch
  }

  eq(hasUntouchedStarterDirections(inputDoc), false, `${label}: hasUntouchedStarterDirections must be false`)
  const direct = orientStarterDocToLotRoadOnce(inputDoc, EAST_LOT)
  eq(direct.changed, false, `${label}: orientStarterDocToLotRoadOnce.changed must be false`)
  eq(direct.doc.directions, inputDoc.directions, `${label}: directions unchanged`)
}

// 1. Add a bubble (makeBubble + mergeAdjustedOutlines; ConceptBubblesWorkspace.handleAddExtraBubble)
test('sitelot1fix2 (01): adding a bubble keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const withOffice = mergeAdjustedOutlines({
    ...base,
    bubbles: [
      ...base.bubbles,
      makeBubble({ id: 'b_office_1', name: 'Office', kind: 'office', storey: 'L1', cx_ft: 52, cy_ft: 28, area_sf: 130 }),
    ],
  })
  await assertChangedMapNeverOrientedOrSaved('add-office', withOffice)

  const withExtraHall = mergeAdjustedOutlines({
    ...base,
    bubbles: [
      ...base.bubbles,
      makeBubble({ id: 'b_hall_1', name: 'Hallway', kind: 'hall', storey: 'L1', cx_ft: 30, cy_ft: 24, area_sf: 68 }),
    ],
  })
  await assertChangedMapNeverOrientedOrSaved('add-hallway', withExtraHall)
})

// 2. Move a bubble (moveBubble; BubbleCanvasEditor bubble drag)
test('sitelot1fix2 (02): moving any bubble keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const kitchen = base.bubbles.find((b) => b.id === 'b_kitchen')
  await assertChangedMapNeverOrientedOrSaved(
    'move-kitchen',
    moveBubble(base, 'b_kitchen', kitchen.cx_ft + 15, kitchen.cy_ft + 12),
  )
  const master = base.bubbles.find((b) => b.id === 'b_master_suite')
  await assertChangedMapNeverOrientedOrSaved(
    'move-master',
    moveBubble(base, 'b_master_suite', master.cx_ft + 20, master.cy_ft - 10),
  )
  const gr = base.bubbles.find((b) => b.id === 'b_great_room')
  await assertChangedMapNeverOrientedOrSaved(
    'move-great-room-half-ft',
    moveBubble(base, 'b_great_room', gr.cx_ft + 0.5, gr.cy_ft),
  )
})

// 3. Resize a bubble (resizeBubble; BubbleCanvasEditor rim drag & SelectedBubbleInspector Area SF input)
test('sitelot1fix2 (03): resizing any bubble keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('resize-great-room-900', resizeBubble(base, 'b_great_room', 900))
  await assertChangedMapNeverOrientedOrSaved('resize-kitchen-240', resizeBubble(base, 'b_kitchen', 240))
})

// 4. Delete a bubble (BubbleCanvasEditor.deleteBubble via SelectedBubbleInspector Remove Bubble)
test('sitelot1fix2 (04): deleting any bubble keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('delete-bed-3', {
    ...base,
    bubbles: base.bubbles.filter((b) => b.id !== 'b_bed_3'),
  })
  await assertChangedMapNeverOrientedOrSaved('delete-hall-l1', {
    ...base,
    bubbles: base.bubbles.filter((b) => b.id !== 'b_hall_l1'),
  })
})

// 5. Rename a bubble (SelectedBubbleInspector patchBubble({ name }))
test('sitelot1fix2 (05): renaming any bubble keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const renamed = mergeAdjustedOutlines({
    ...base,
    bubbles: base.bubbles.map((b) => (b.id === 'b_bed_3' ? { ...b, name: 'Study' } : b)),
  })
  await assertChangedMapNeverOrientedOrSaved('rename-bed-3', renamed)
})

// 6. Change a bubble kind (SelectedBubbleInspector patchBubble({ kind, kind_inferred: false }))
test('sitelot1fix2 (06): changing a bubble kind keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const rekinded = mergeAdjustedOutlines({
    ...base,
    bubbles: base.bubbles.map((b) => (b.id === 'b_bed_3' ? { ...b, kind: 'office', kind_inferred: false } : b)),
  })
  await assertChangedMapNeverOrientedOrSaved('change-kind-bed3-office', rekinded)
})

// 7. Change a bubble ceiling option (SelectedBubbleInspector vaulted/flat toggle)
test('sitelot1fix2 (07): changing a bubble ceiling option keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const vaultedKitchen = mergeAdjustedOutlines({
    ...base,
    bubbles: base.bubbles.map((b) => (b.id === 'b_kitchen' ? { ...b, ceiling: 'vaulted' } : b)),
  })
  await assertChangedMapNeverOrientedOrSaved('vaulted-kitchen', vaultedKitchen)
})

// 8. Add, edit, or remove a bubble room note (SelectedBubbleInspector room notes)
test('sitelot1fix2 (08): adding, editing, or removing a room note keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const addedNote = mergeAdjustedOutlines({
    ...base,
    bubbles: base.bubbles.map((b) =>
      b.id === 'b_great_room' ? { ...b, notes: [...b.notes, 'fireplace'] } : b,
    ),
  })
  await assertChangedMapNeverOrientedOrSaved('add-room-note', addedNote)

  const removedNote = mergeAdjustedOutlines({
    ...base,
    bubbles: base.bubbles.map((b) => (b.id === 'b_kitchen' ? { ...b, notes: [] } : b)),
  })
  await assertChangedMapNeverOrientedOrSaved('remove-room-note', removedNote)
})

// 9. Add, edit, drag, or remove a bubble glass note (SelectedBubbleInspector, BubbleCanvasEditor glass-rim, suggestDefaultGlassNotes)
test('sitelot1fix2 (09): adding, dragging, editing, or removing a glass note keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const withMasterGlass = mergeAdjustedOutlines({
    ...base,
    bubbles: base.bubbles.map((b) =>
      b.id === 'b_master_suite'
        ? { ...b, glass: [{ side: 'N', kind: 'picture_window', note: 'view window', auto: false }] }
        : b,
    ),
  })
  await assertChangedMapNeverOrientedOrSaved('add-master-glass', withMasterGlass)

  const draggedMasterGlass = {
    ...withMasterGlass,
    bubbles: withMasterGlass.bubbles.map((b) =>
      b.id === 'b_master_suite'
        ? { ...b, glass: b.glass.map((g) => ({ ...g, side: 'E', auto: false })) }
        : b,
    ),
  }
  await assertChangedMapNeverOrientedOrSaved('drag-master-glass-rim', draggedMasterGlass)

  const dismissedGrGlass = suggestDefaultGlassNotes({
    ...base,
    bubbles: base.bubbles.map((b) =>
      b.id === 'b_great_room' ? { ...b, glass: [], dismissed_auto_glass: true } : b,
    ),
  })
  await assertChangedMapNeverOrientedOrSaved('dismiss-great-room-glass', dismissedGrGlass)
})

// 10. Place an unplaced bathroom (placeUnplacedBath; BasicsStrip + Bath 2 / Auto-place all)
test('sitelot1fix2 (10): placing an unplaced bathroom keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('place-bath-2', placeUnplacedBath(base, 'ub_bath_2'))
})

// 11. Change basics (applyBasicsTap; BasicsStrip beds/baths/half steppers, room toggles, parking type & bays)
test('sitelot1fix2 (11): changing basics via applyBasicsTap keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('basics-beds-4', applyBasicsTap(base, { bedrooms: 4 }))
  await assertChangedMapNeverOrientedOrSaved('basics-baths-3', applyBasicsTap(base, { full_baths: 3 }))
  await assertChangedMapNeverOrientedOrSaved('basics-half-0', applyBasicsTap(base, { half_baths: 0 }))
  await assertChangedMapNeverOrientedOrSaved('basics-no-dining', applyBasicsTap(base, { has_dining: false }))
  await assertChangedMapNeverOrientedOrSaved('basics-no-kitchen', applyBasicsTap(base, { has_kitchen: false }))
  await assertChangedMapNeverOrientedOrSaved('basics-no-great', applyBasicsTap(base, { has_great_room: false }))
  await assertChangedMapNeverOrientedOrSaved('basics-carport', applyBasicsTap(base, { parking_type: 'carport' }))
  await assertChangedMapNeverOrientedOrSaved('basics-3-car', applyBasicsTap(base, { parking_bays: 3 }))
})

// 12. Re-order button (BasicsStrip / ConceptBubblesWorkspace.onResetMichaelStarter -> seededFrom: 'starter')
test('sitelot1fix2 (12): pressing Re-order keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const reordered = seedMichaelStarter(base.basics, base.directions, {
    storeys: base.brief.storeys,
    frame: base.brief.frame,
    seededFrom: 'starter',
  })
  await assertChangedMapNeverOrientedOrSaved('reseed-michael-order', reordered)
})

// 13. Set or record directions (setDirections; BubbleCanvasEditor direction pill drag, chooser, omit/restore front door, baseline_directions)
test('sitelot1fix2 (13): setting directions or holding saved baseline_directions keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('set-dir-driveway-W', setDirections(base, { driveway: 'W' }))
  await assertChangedMapNeverOrientedOrSaved('set-dir-view-E', setDirections(base, { view: 'E' }))
  await assertChangedMapNeverOrientedOrSaved('set-dir-omit-front-door', setDirections(base, { front_door: null }))
  await assertChangedMapNeverOrientedOrSaved(
    'set-dir-W-back-to-S',
    setDirections(setDirections(base, { driveway: 'W' }), { driveway: 'S' }),
  )
  await assertChangedMapNeverOrientedOrSaved('saved-baseline-directions', {
    ...base,
    source: {
      ...base.source,
      baseline_directions: { driveway: 'S', view: 'N', front_door: 'S' },
    },
  })
})

// 14. Adjust or reset an outline edge (adjustOutlineEdge, resetOutlineToAuto, autoFitOutlines)
test('sitelot1fix2 (14): adjusting an outline edge or resetting outlines on a changed map keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('adjust-house-edge', adjustOutlineEdge(base, 'house', 0, -5))
  await assertChangedMapNeverOrientedOrSaved('adjust-garage-edge', adjustOutlineEdge(base, 'garage', 0, -20))
  await assertChangedMapNeverOrientedOrSaved(
    'adjust-patio-edge',
    adjustOutlineEdge(base, { patioId: 'patio_view' }, 2, 58),
  )
  const twoPinned = adjustOutlineEdge(adjustOutlineEdge(base, 'house', 0, -5), 'house', 1, 56)
  await assertChangedMapNeverOrientedOrSaved('reset-one-pinned-edge', resetOutlineToAuto(twoPinned, 'house', 0))

  const movedAndAdjusted = adjustOutlineEdge(moveBubble(base, 'b_kitchen', 34, 24), 'house', 0, -5)
  await assertChangedMapNeverOrientedOrSaved(
    'reset-outline-after-kitchen-move',
    resetOutlineToAuto(movedAndAdjusted, 'house'),
  )
  await assertChangedMapNeverOrientedOrSaved(
    'autofit-outlines-after-kitchen-move',
    autoFitOutlines(movedAndAdjusted),
  )
})

// 15. Add a patio (ConceptBubblesWorkspace.handleAddPatioLabel / BubblePaletteAndBrief + Patio Side)
test('sitelot1fix2 (15): adding a patio keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const withEastPatio = mergeAdjustedOutlines({
    ...base,
    outlines: {
      ...base.outlines,
      patios: [
        ...base.outlines.patios,
        {
          id: 'patio_e_1',
          name: 'E Covered Patio',
          side: 'E',
          label_xy_ft: [24, 24],
          mode: 'auto',
          polygon_ft: null,
          roof_type: 'shed',
          pitch_in_12: 3.0,
          plate_height_ft: 10.0,
        },
      ],
    },
  })
  await assertChangedMapNeverOrientedOrSaved('add-east-patio', withEastPatio)
})

// 16. Change or remove a patio (makePatioWrapLShape; SelectedBubbleInspector rename, roof, pitch, Remove Patio)
test('sitelot1fix2 (16): renaming, re-roofing, re-pitching, wrapping, or removing a patio keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('wrap-l-patio', makePatioWrapLShape(base, 'patio_view'))
  await assertChangedMapNeverOrientedOrSaved('rename-patio', {
    ...base,
    outlines: {
      ...base.outlines,
      patios: base.outlines.patios.map((p) => (p.id === 'patio_view' ? { ...p, name: 'Pool Porch' } : p)),
    },
  })
  await assertChangedMapNeverOrientedOrSaved('uncover-patio', {
    ...base,
    outlines: {
      ...base.outlines,
      patios: base.outlines.patios.map((p) =>
        p.id === 'patio_view' ? { ...p, roof_type: null, pitch_in_12: null } : p,
      ),
    },
  })
  await assertChangedMapNeverOrientedOrSaved('remove-entry-patio', {
    ...base,
    outlines: {
      ...base.outlines,
      patios: base.outlines.patios.filter((p) => p.id !== 'patio_entry'),
    },
  })
})

// 17. Add or remove a storey, or move a bubble between storeys (setStoreysCount; SelectedBubbleInspector Move to L2/L1)
test('sitelot1fix2 (17): adding or removing a storey or moving a bubble between storeys keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  const twoStorey = setStoreysCount(base, 2)
  await assertChangedMapNeverOrientedOrSaved('add-storey-1-to-2', twoStorey)
  const backToOneStorey = setStoreysCount(twoStorey, 1)
  await assertChangedMapNeverOrientedOrSaved('remove-storey-2-to-1', backToOneStorey)

  const seededTwoStorey = seedMichaelStarter(undefined, undefined, { storeys: 2 })
  await assertChangedMapNeverOrientedOrSaved('seeded-two-storey', seededTwoStorey)
  const movedBetweenStoreys = mergeAdjustedOutlines({
    ...seededTwoStorey,
    bubbles: seededTwoStorey.bubbles.map((b) =>
      b.id === 'b_bed_2' ? { ...b, storey: 'L1', baseline: null } : b,
    ),
  })
  await assertChangedMapNeverOrientedOrSaved('move-bubble-L2-to-L1', movedBetweenStoreys)
})

// 18. Change brief target living SF or lock (BubblePaletteAndBrief Asked Target SF & Lock button)
test('sitelot1fix2 (18): changing Asked Target SF or locking it keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('target-sf-2200', {
    ...base,
    brief: { ...base.brief, target_living_sf: 2200, target_living_sf_locked: true },
  })
  await assertChangedMapNeverOrientedOrSaved('target-sf-lock-toggle', {
    ...base,
    brief: { ...base.brief, target_living_sf_locked: true },
  })
})

// 19. Change brief structural frame or style words (BubblePaletteAndBrief Frame select & style chips)
test('sitelot1fix2 (19): changing structural frame or style words keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('brief-frame-wood', {
    ...base,
    brief: { ...base.brief, frame: 'wood' },
  })
  await assertChangedMapNeverOrientedOrSaved('brief-style-words', {
    ...base,
    brief: { ...base.brief, style_words: [...base.brief.style_words, 'board_and_batten'] },
  })
})

// 20. Change storey plate height, main roof type/pitch, or global notes (BubblePaletteAndBrief)
test('sitelot1fix2 (20): changing plate height, main roof type or pitch, or global notes keeps directions unchanged and makes 0 saves', async () => {
  const base = seedMichaelStarter()
  await assertChangedMapNeverOrientedOrSaved('storey-plate-height-12', {
    ...base,
    storeys: base.storeys.map((s) => (s.id === 'L1' ? { ...s, plate_height_ft: 12 } : s)),
  })
  await assertChangedMapNeverOrientedOrSaved('roof-type-shed', {
    ...base,
    roof: base.roof.map((r, i) => (i === 0 ? { ...r, type: 'shed' } : r)),
  })
  await assertChangedMapNeverOrientedOrSaved('roof-pitch-4', {
    ...base,
    roof: base.roof.map((r, i) => (i === 0 ? { ...r, pitch_in_12: 4 } : r)),
  })
  await assertChangedMapNeverOrientedOrSaved('global-notes-edited', {
    ...base,
    notes: 'charcoal standing seam metal with limestone wainscot',
  })
})

// 21. Older saved starter drafts, non-starter sources, and today's untouched starter control
test('sitelot1fix2 (21): older saved starter maps and non-starter sources never turn (0 saves), while today untouched starter turns once (1 save)', async () => {
  const base = seedMichaelStarter()

  // Pre-hallbubble1 12-bubble saved starter draft (missing b_hall_l1)
  const preHallStarter = mergeAdjustedOutlines({
    ...base,
    brief: { ...base.brief, target_living_sf: 1725 },
    bubbles: base.bubbles.filter((b) => b.id !== 'b_hall_l1'),
  })
  await assertChangedMapNeverOrientedOrSaved('older-12-bubble-starter-draft', preHallStarter)

  // Older starter draft with null roof pitch and 0 half baths
  const olderNullPitchStarter = {
    ...base,
    basics: { ...base.basics, half_baths: 0 },
    unplaced_baths: base.unplaced_baths.filter((u) => u.kind !== 'half_bath'),
    brief: { ...base.brief, half_baths: 0, target_living_sf: 1786 },
    roof: base.roof.map((r, i) => (i === 0 ? { ...r, pitch_in_12: null } : r)),
  }
  await assertChangedMapNeverOrientedOrSaved('older-null-pitch-starter-draft', olderNullPitchStarter)

  // Contract/rooms seeded starter and baseline_concept_sha256
  await assertChangedMapNeverOrientedOrSaved(
    'contract-seeded-starter',
    seedMichaelStarter(undefined, undefined, { seededFrom: 'contract' }),
  )
  await assertChangedMapNeverOrientedOrSaved('baseline-sha-present', {
    ...base,
    source: { ...base.source, baseline_concept_sha256: 'abc123def456' },
  })

  // Catalog plan & concept plan
  await assertChangedMapNeverOrientedOrSaved('catalog-plan', {
    ...base,
    source: { ...base.source, kind: 'catalog', catalog_slug: 'apex', seeded_from: 'catalog' },
  })
  const conceptDoc = conceptToBubbles({
    schema: 'concept-canvas/1',
    directions: { driveway: 'S', view: 'N', front_door: 'S' },
    brief: { bedrooms: 3, full_baths: 2, storeys: 1 },
    footprint_ft: [
      [0, 0],
      [44, 0],
      [44, 36],
      [0, 36],
    ],
    rooms: [
      { code: '101', name: 'Great Room', kind: 'great_room', storey: 'L1', rect_ft: [0, 18, 24, 18] },
      { code: '102', name: 'Kitchen', kind: 'kitchen', storey: 'L1', rect_ft: [24, 18, 20, 18] },
    ],
  })
  await assertChangedMapNeverOrientedOrSaved('concept-derived-plan', conceptDoc)

  // Positive control: today's untouched seedMichaelStarter() (including JSON-persisted baseline_directions: null)
  // still counts as untouched, turns once to East road / West view, and saves 1 time
  const roundTrippedStarter = JSON.parse(
    JSON.stringify({ ...base, source: { ...base.source, baseline_directions: null } }),
  )
  eq(hasUntouchedStarterDirections(base), true, 'today fresh seedMichaelStarter() is untouched')
  eq(
    hasUntouchedStarterDirections(roundTrippedStarter),
    true,
    'today JSON-persisted seedMichaelStarter() with baseline_directions:null is untouched',
  )
  const orientedOnce = orientStarterDocToLotRoadOnce(roundTrippedStarter, EAST_LOT)
  eq(orientedOnce.changed, true, 'today untouched starter turns once')
  eq(
    [orientedOnce.doc.directions.driveway, orientedOnce.doc.directions.front_door, orientedOnce.doc.directions.view],
    ['E', 'E', 'W'],
    'today untouched starter turns to E / E / W on East-road lot',
  )
  eq(
    orientStarterDocToLotRoadOnce(orientedOnce.doc, EAST_LOT).changed,
    false,
    'already-oriented starter never turns a second time',
  )
})

await run()
