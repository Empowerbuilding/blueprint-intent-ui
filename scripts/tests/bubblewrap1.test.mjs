// bubblewrap1 (26 December 2026): Verification of R1–R8 on the App side.
// Every test verifies its rule and fails when its guard lines are removed.

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '../..')

const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)
standInFor({
  'next/link': moduleUrl(
    "import { createElement } from 'react'; export default function Link({ href, children, ...rest }) { return createElement('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    "export function useRouter() { return { push() {}, replace() {}, refresh() {} } }; export function usePathname() { return '/projects/p1/canvas' }",
  ),
})

const {
  adjustOutlineEdge,
  bubbleRadiusFt,
  circleInsidePolygonsRatio,
  conceptToBubbles,
  detectOutlineConflicts,
  edgeOutwardCardinal,
  expectedAutoHouseAreaSf,
  fitAutoHousePolygon,
  garageDimsForBays,
  mergeAdjustedOutlines,
  moveBubble,
  pointInPolygon,
  polygonAreaSf,
  polygonBounds,
  resetOutlineToAuto,
  seedMichaelStarter,
  setDirections,
} = await import('@/lib/concept-bubbles/model')
const { UNCONDITIONED_KINDS } = await import('@/lib/concept-bubbles/types')
const { BubbleCanvasEditor } = await import('@/components/canvas/bubbles/BubbleCanvasEditor')
const { SelectedBubbleInspector } = await import('@/components/canvas/bubbles/SelectedBubbleInspector')

const EXPECTED_VECTORS_SHA256 = '46d2b30e2c6ef3cd0c3209f94cd925f9da2e3f3829f6069a92bf465ea5722923'
const vectorsPath = path.join(repoRoot, 'src/lib/concept-bubbles/outline_vectors.json')
const vectorsBytes = fs.readFileSync(vectorsPath)
const vectorsData = JSON.parse(vectorsBytes.toString('utf8'))

function checkRightAnglesAndHalfFoot(poly) {
  if (!Array.isArray(poly) || poly.length < 4) return false
  const n = poly.length
  for (let i = 0; i < n; i++) {
    const [x, y] = poly[i]
    if (Math.abs(x * 2 - Math.round(x * 2)) > 1e-6) return false
    if (Math.abs(y * 2 - Math.round(y * 2)) > 1e-6) return false
    const p0 = poly[(i - 1 + n) % n]
    const p1 = poly[i]
    const p2 = poly[(i + 1) % n]
    const v1x = p0[0] - p1[0]
    const v1y = p0[1] - p1[1]
    const v2x = p2[0] - p1[0]
    const v2y = p2[1] - p1[1]
    const l1 = Math.hypot(v1x, v1y)
    const l2 = Math.hypot(v2x, v2y)
    if (l1 < 1e-6 || l2 < 1e-6) return false
    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2)
    if (Math.abs(dot) > 0.01) return false
  }
  return true
}

function getVec(id) {
  const found = vectorsData.vectors.find((v) => v.id === id)
  if (!found) throw new Error(`Missing vector: ${id}`)
  return found
}

test('R1 & R2: automatic house outline wraps L, T, stepped and apart bubbles with 90-deg half-foot corners, >= expected area, and no <4ft jogs', () => {
  for (const vid of ['v1_michael_starter', 'v2_l_shape_8_corners', 'v3_t_shape', 'v4_two_groups_apart_box', 'v5_notch_2ft_removed']) {
    const v = getVec(vid)
    const fitted = mergeAdjustedOutlines(structuredClone(v.doc))
    const poly = fitted.outlines.house.polygon_ft
    ok(checkRightAnglesAndHalfFoot(poly), `${vid}: all corners right-angled on half feet`)
    const expArea = expectedAutoHouseAreaSf(v.doc, 'L1')
    ok(polygonAreaSf(poly) >= expArea - 1e-6, `${vid}: area ${polygonAreaSf(poly)} >= expected ${expArea}`)

    // Every heated L1 room lies inside the outline
    const condL1 = v.doc.bubbles.filter((b) => b.storey === 'L1' && !UNCONDITIONED_KINDS.has(b.kind))
    for (const b of condL1) {
      ok(pointInPolygon([b.cx_ft, b.cy_ft], poly), `${vid}: ${b.name} center inside outline`)
      const ratio = circleInsidePolygonsRatio(b.cx_ft, b.cy_ft, bubbleRadiusFt(b.area_sf), [poly])
      eq(ratio, 1, `${vid}: ${b.name} 100% inside outline`)
    }

    // No edge shorter than 4 feet on unpinned auto outlines
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i]
      const p2 = poly[(i + 1) % poly.length]
      const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
      ok(len >= 4.0 - 1e-6, `${vid}: edge ${i} length ${len} >= 4 ft`)
    }
  }

  // L has 8 corners, T has 8 corners, >20ft apart has 4 corners, 2ft notch has 4 corners (notch removed)
  eq(fitAutoHousePolygon(getVec('v2_l_shape_8_corners').doc, 'L1').length, 8)
  eq(fitAutoHousePolygon(getVec('v3_t_shape').doc, 'L1').length, 8)
  eq(fitAutoHousePolygon(getVec('v4_two_groups_apart_box').doc, 'L1').length, 4)
  eq(fitAutoHousePolygon(getVec('v5_notch_2ft_removed').doc, 'L1').length, 4)
})

test('R3: on a >4-corner outline, pinning one edge holds only that edge while unpinned edges follow bubbles and render unpinned in SVG', () => {
  const v2 = mergeAdjustedOutlines(structuredClone(getVec('v2_l_shape_8_corners').doc))
  const poly0 = v2.outlines.house.polygon_ft
  eq(poly0.length, 8)
  const hb0 = polygonBounds(poly0)

  const eastIdx = poly0.findIndex((p, idx) => {
    const p2 = poly0[(idx + 1) % poly0.length]
    return edgeOutwardCardinal(poly0, idx) === 'E' && Math.abs(p[0] - hb0.maxX) < 0.05 && Math.abs(p2[0] - hb0.maxX) < 0.05
  })
  ok(eastIdx >= 0, 'found outer East edge on 8-corner L outline')

  const pinned = adjustOutlineEdge(v2, 'house', eastIdx, 78.0)
  eq([pinned.outlines.house.mode, pinned.outlines.house.pinned_edges.length, polygonBounds(pinned.outlines.house.polygon_ft).maxX], ['adjusted', 1, 78])

  // Render BubbleCanvasEditor SVG: ONLY 1 house edge has 📌 pin badge; the other 7 edges stay dotted/unpinned!
  const html = renderToStaticMarkup(
    createElement(BubbleCanvasEditor, {
      doc: pinned,
      activeStorey: 'L1',
      splitStoreys: false,
      conceptPlan: null,
      refusals: detectOutlineConflicts(pinned),
      locked: false,
      onChangeStorey: () => {},
      onToggleTwoStoreys: () => {},
      onUpdateDoc: () => {},
    }),
  )
  const pinCount = (html.match(/📌/g) || []).length
  eq(pinCount, 1)

  // Move North wing Bedroom 3 further North -> pinned East edge stays at 78.0, while North maxY grows!
  const movedNorth = moveBubble(pinned, 'b_b3', 13, 58)
  const hbAfter = polygonBounds(movedNorth.outlines.house.polygon_ft)
  eq(hbAfter.maxX, 78)
  ok(hbAfter.maxY > polygonBounds(pinned.outlines.house.polygon_ft).maxY, 'unpinned North wing grew with moved bubble')
  eq(movedNorth.outlines.house.pinned_edges.length, 1)

  // Unpinning that single edge on an 8-corner outline returns mode to 'auto'
  const unpinned = resetOutlineToAuto(movedNorth, 'house', movedNorth.outlines.house.pinned_edges[0])
  eq(unpinned.outlines.house.mode, 'auto')
})

test('R4: garage outline centres on garage bubble on all 4 sides (touching = no connector; apart = 4-side right-angled connector)', () => {
  for (const vid of [
    'v6a_garage_north_touching',
    'v6b_garage_north_apart',
    'v6c_garage_east_touching',
    'v6d_garage_east_apart',
    'v6e_garage_west_touching',
    'v6f_garage_west_apart',
    'v6g_garage_south_touching',
    'v6h_garage_south_apart',
  ]) {
    const v = getVec(vid)
    const out = mergeAdjustedOutlines(structuredClone(v.doc))
    const garBubble = out.bubbles.find((b) => b.kind === 'garage')
    const gb = polygonBounds(out.outlines.garage.polygon_ft)
    const dims = garageDimsForBays(garBubble.parking.bays, out.directions.driveway)
    eq([gb.w, gb.d], [dims.w, dims.d])
    eq([(gb.minX + gb.maxX) * 0.5, (gb.minY + gb.maxY) * 0.5], [garBubble.cx_ft, garBubble.cy_ft])
    ok(pointInPolygon([garBubble.cx_ft, garBubble.cy_ft], out.outlines.garage.polygon_ft), `${vid}: garage bubble inside outline`)

    if (vid.endsWith('_touching')) {
      eq(out.outlines.connector.polygon_ft, null)
    } else {
      const conn = out.outlines.connector.polygon_ft
      ok(Array.isArray(conn) && conn.length === 4, `${vid}: straight 4-corner connector present on all 4 sides`)
      ok(checkRightAnglesAndHalfFoot(conn), `${vid}: connector right-angled on half feet`)
      const cb = polygonBounds(conn)
      const hb = polygonBounds(out.outlines.house.polygon_ft)
      if (vid.includes('_north_')) {
        eq([cb.minY, cb.maxY], [hb.maxY, gb.minY])
      } else if (vid.includes('_south_')) {
        eq([cb.minY, cb.maxY], [gb.maxY, hb.minY])
      } else if (vid.includes('_east_')) {
        eq([cb.minX, cb.maxX], [hb.maxX, gb.minX])
      } else if (vid.includes('_west_')) {
        eq([cb.minX, cb.maxX], [gb.maxX, hb.minX])
      }
    }
  }
})

test('R5: Driveway <-> Garage bubble and Front Door <-> Foyer bubble agree in both directions; View left untouched', () => {
  let doc = seedMichaelStarter(
    { bedrooms: 3, full_baths: 2, half_baths: 1, parking_type: 'garage', parking_bays: 2 },
    { driveway: 'S', view: 'N', front_door: 'S' },
  )

  // 1. Drag Driveway label to East -> Garage bubble moves to East side of house
  doc = setDirections(doc, { driveway: 'E' })
  const hb1 = polygonBounds(doc.outlines.house.polygon_ft)
  const gar1 = doc.bubbles.find((b) => b.kind === 'garage')
  eq(doc.directions.driveway, 'E')
  ok(gar1.cx_ft > hb1.maxX, 'Garage bubble moved to East side when Driveway label moved East')

  // 2. Drag Garage bubble to North -> Driveway label moves to North
  doc = moveBubble(doc, gar1.id, 20, hb1.maxY + 14)
  eq([doc.directions.driveway, doc.bubbles.find((b) => b.id === gar1.id).parking.door_face], ['N', 'N'])

  // 3. Drag Front Door label to West -> Foyer bubble moves to West side of house
  doc = setDirections(doc, { front_door: 'W' })
  const foy1 = doc.bubbles.find((b) => b.kind === 'foyer')
  const otherXs = doc.bubbles.filter((b) => b.storey === 'L1' && b.kind !== 'garage' && b.kind !== 'foyer').map((b) => b.cx_ft)
  eq(doc.directions.front_door, 'W')
  ok(foy1.cx_ft <= Math.min(...otherXs) + 2, 'Foyer bubble moved to West side when Front Door label moved West')

  // 4. Drag Foyer bubble to North -> Front Door label moves to North
  const hb2 = polygonBounds(doc.outlines.house.polygon_ft)
  doc = moveBubble(doc, foy1.id, 25, hb2.maxY + 2)
  eq(doc.directions.front_door, 'N')

  // 5. Rotating View label updates patio_view without moving Garage or Foyer
  const garBeforeView = doc.bubbles.find((b) => b.kind === 'garage')
  const foyBeforeView = doc.bubbles.find((b) => b.kind === 'foyer')
  doc = setDirections(doc, { view: 'E' })
  const garAfterView = doc.bubbles.find((b) => b.kind === 'garage')
  const foyAfterView = doc.bubbles.find((b) => b.kind === 'foyer')
  eq([garAfterView.cx_ft, garAfterView.cy_ft], [garBeforeView.cx_ft, garBeforeView.cy_ft])
  eq([foyAfterView.cx_ft, foyAfterView.cy_ft], [foyBeforeView.cx_ft, foyBeforeView.cy_ft])
  eq(doc.outlines.patios.find((p) => p.id === 'patio_view').side, 'E')
})

test('R6: stored document with outlines.baseline stays untouched until a bubble moves, then outline follows bubbles', () => {
  const v8a = getVec('v8a_baseline_untouched')
  const untouched = mergeAdjustedOutlines(structuredClone(v8a.doc))
  eq(untouched.outlines.house.polygon_ft, [[0, 0], [42, 0], [42, 48], [0, 48]])
  eq(untouched.outlines.garage.polygon_ft, [[18, 0], [42, 0], [42, 20], [18, 20]])

  // Move 1 bubble -> outlines.baseline no longer freezes automatic house or garage outline
  const movedHouse = moveBubble(untouched, '109', 30.0, 36.5)
  ok(
    JSON.stringify(movedHouse.outlines.house.polygon_ft) !== JSON.stringify([[0, 0], [42, 0], [42, 48], [0, 48]]),
    'house outline follows bubbles once a bubble moves',
  )
  const movedGar = moveBubble(untouched, '101', 30.0, -14.0)
  const gb = polygonBounds(movedGar.outlines.garage.polygon_ft)
  eq([(gb.minX + gb.maxX) * 0.5, (gb.minY + gb.maxY) * 0.5], [30.0, -14.0])
})

test('R7: outline_vectors.json matches pinned SHA-256 and every vector matches expected corners to the half foot', () => {
  const sha = crypto.createHash('sha256').update(vectorsBytes).digest('hex')
  eq(sha, EXPECTED_VECTORS_SHA256)
  ok(vectorsData.vectors.length >= 17, 'all required R7 vectors present')

  for (const vec of vectorsData.vectors) {
    const out = mergeAdjustedOutlines(structuredClone(vec.doc))
    eq(out.outlines.house.polygon_ft, vec.expected.house, `${vec.id}: house polygon`)
    eq(out.outlines.house.mode, vec.expected.house_mode, `${vec.id}: house mode`)
    eq(out.outlines.house.pinned_edges, vec.expected.house_pinned_edges, `${vec.id}: house pinned_edges`)
    eq(out.outlines.garage.polygon_ft, vec.expected.garage, `${vec.id}: garage polygon`)
    eq(out.outlines.connector.polygon_ft, vec.expected.connector, `${vec.id}: connector polygon`)
  }
})

test('R8: SelectedBubbleInspector idle hint line explains that the dotted outline follows the rooms and a dragged room takes its outline with it', () => {
  const doc = seedMichaelStarter()
  const html = renderToStaticMarkup(
    createElement(SelectedBubbleInspector, {
      doc,
      selectedBubbleId: null,
      selectedPatioId: null,
      locked: false,
      onUpdateDoc: () => {},
      onDeleteBubble: () => {},
    }),
  )
  ok(html.includes('data-testid="bubble-inspector-idle"'), 'renders idle inspector bar')
  ok(html.includes('dotted outline follows the rooms'), 'mentions dotted outline follows the rooms')
  ok(html.includes('dragged room takes its outline with it'), 'mentions dragged room takes its outline with it')
  ok(html.includes('Drag any wall outline edge to pin &amp; adjust'), 'preserves pin & adjust hint')
})

await run()
