// Concept Layout Bubbles — Geometry, Auto-Fitted Outlines, Hand Adjustments & Conflict Guard.
// Pure deterministic math on a 0.5-ft orthogonal grid (Node 24 direct TS import safe).

import {
  UNCONDITIONED_KINDS,
  type BubbleItem,
  type BubbleOutlines,
  type BubbleRefusal,
  type CardinalSide,
  type ConceptBubblesDocV1,
  type OutlineComponent,
  type PatioOutlineItem,
  type PointFt,
} from './types.ts'

/** Deterministic half-foot grid index (rounds +0.5 toward +Infinity identically in TS and Python). */
export const halfIdx = (v: number): number => Math.floor(Number(v) * 2 + 0.5)

export const snapHalfFt = (v: number): number => halfIdx(v) * 0.5

export function bubbleRadiusFt(areaSf: number): number {
  return Math.sqrt(Math.max(10, Number(areaSf) || 10) / Math.PI)
}

export function radiusToAreaSf(rFt: number): number {
  const clamped = Math.max(2.2, Math.min(35, rFt))
  return Math.max(15, Math.round((Math.PI * clamped * clamped) / 5) * 5)
}

export function cardinalUnitVec(side: CardinalSide): [number, number] {
  if (side === 'N') return [0, 1]
  if (side === 'S') return [0, -1]
  if (side === 'E') return [1, 0]
  return [-1, 0]
}

export function cardinalName(side: CardinalSide): string {
  return side === 'N' ? 'North' : side === 'S' ? 'South' : side === 'E' ? 'East' : 'West'
}

export function edgeIndexToCardinal(edgeIdx: number): CardinalSide {
  const m = ((edgeIdx % 4) + 4) % 4
  return m === 0 ? 'S' : m === 1 ? 'E' : m === 2 ? 'N' : 'W'
}

/** Edge 0 = South (minY), Edge 1 = East (maxX), Edge 2 = North (maxY), Edge 3 = West (minX). */
export function rectToPolygon(x: number, y: number, w: number, d: number): PointFt[] {
  const x0 = snapHalfFt(x)
  const y0 = snapHalfFt(y)
  const x1 = snapHalfFt(x + w)
  const y1 = snapHalfFt(y + d)
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]
}

export function polygonSignedAreaSf(poly: readonly PointFt[] | null | undefined): number {
  if (!Array.isArray(poly) || poly.length < 3) return 0
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    sum += x1 * y2 - x2 * y1
  }
  return sum * 0.5
}

export function polygonAreaSf(poly: readonly PointFt[] | null | undefined): number {
  return Math.abs(polygonSignedAreaSf(poly))
}

export function polygonBounds(
  poly: readonly PointFt[] | null | undefined,
): { minX: number; minY: number; maxX: number; maxY: number; w: number; d: number } | null {
  if (!Array.isArray(poly) || poly.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of poly) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, d: maxY - minY }
}

export function pointInPolygon(pt: PointFt, poly: readonly PointFt[]): boolean {
  const [px, py] = pt
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    const onSeg =
      (Math.abs(yi - yj) < 1e-6 &&
        Math.abs(yi - py) < 1e-6 &&
        px >= Math.min(xi, xj) - 1e-6 &&
        px <= Math.max(xi, xj) + 1e-6) ||
      (Math.abs(xi - xj) < 1e-6 &&
        Math.abs(xi - px) < 1e-6 &&
        py >= Math.min(yi, yj) - 1e-6 &&
        py <= Math.max(yi, yj) + 1e-6)
    if (onSeg) return true
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Deterministic 25-point disk quadrature for < 70% inside adjusted outline check. */
export function circleInsidePolygonsRatio(
  cx: number,
  cy: number,
  r: number,
  polys: ReadonlyArray<readonly PointFt[] | null | undefined>,
): number {
  const valid = polys.filter((p): p is readonly PointFt[] => Array.isArray(p) && p.length >= 3)
  if (valid.length === 0) return 1
  let hits = 0
  let total = 0
  const steps = [-0.8, -0.4, 0, 0.4, 0.8]
  for (const dx of steps) {
    for (const dy of steps) {
      if (dx * dx + dy * dy > 0.85) continue
      total++
      const pt: PointFt = [cx + dx * r, cy + dy * r]
      if (valid.some((poly) => pointInPolygon(pt, poly))) hits++
    }
  }
  return total > 0 ? hits / total : 1
}

export function garageAreaForBays(bays: number): number {
  if (bays <= 0) return 0
  if (bays === 1) return 280
  if (bays === 2) return 480
  return 240 * bays
}

/** 3+ car garage outline is linear along driveway (12 * bays × 22 ft). */
export function garageDimsForBays(bays: number, driveway: CardinalSide): { w: number; d: number } {
  const linearWidth = bays >= 3 ? 12 * bays : bays === 2 ? 24 : 14
  const depth = bays >= 3 ? 22 : 20
  if (driveway === 'N' || driveway === 'S') {
    return { w: linearWidth, d: depth }
  }
  return { w: depth, d: linearWidth }
}

// ============================================================================
// 0.5-ft Grid Reference Wrapping Engine (R1, R2, R3, R4)
// ============================================================================

type GridCellSet = Set<string>

const cellKey = (gx: number, gy: number): string => `${gx},${gy}`

function parseCellKey(k: string): [number, number] {
  const idx = k.indexOf(',')
  return [Number(k.slice(0, idx)), Number(k.slice(idx + 1))]
}

function cellBounds(cells: GridCellSet): { minGx: number; minGy: number; maxGx: number; maxGy: number } {
  let minGx = Infinity
  let minGy = Infinity
  let maxGx = -Infinity
  let maxGy = -Infinity
  for (const k of cells) {
    const [gx, gy] = parseCellKey(k)
    if (gx < minGx) minGx = gx
    if (gy < minGy) minGy = gy
    if (gx > maxGx) maxGx = gx
    if (gy > maxGy) maxGy = gy
  }
  return { minGx, minGy, maxGx, maxGy }
}

function dilateSquare(cells: GridCellSet, radiusCells: number): GridCellSet {
  const out: GridCellSet = new Set()
  for (const k of cells) {
    const [gx, gy] = parseCellKey(k)
    for (let dx = -radiusCells; dx <= radiusCells; dx++) {
      for (let dy = -radiusCells; dy <= radiusCells; dy++) {
        out.add(cellKey(gx + dx, gy + dy))
      }
    }
  }
  return out
}

function erodeSquare(cells: GridCellSet, radiusCells: number): GridCellSet {
  const out: GridCellSet = new Set()
  for (const k of cells) {
    const [gx, gy] = parseCellKey(k)
    let keep = true
    for (let dx = -radiusCells; dx <= radiusCells && keep; dx++) {
      for (let dy = -radiusCells; dy <= radiusCells; dy++) {
        if (!cells.has(cellKey(gx + dx, gy + dy))) {
          keep = false
          break
        }
      }
    }
    if (keep) out.add(k)
  }
  return out
}

function fillInteriorHoles(cells: GridCellSet): GridCellSet {
  if (cells.size === 0) return new Set()
  const { minGx, minGy, maxGx, maxGy } = cellBounds(cells)
  const loX = minGx - 1
  const hiX = maxGx + 1
  const loY = minGy - 1
  const hiY = maxGy + 1
  const ext: GridCellSet = new Set([cellKey(loX, loY)])
  const queue: Array<[number, number]> = [[loX, loY]]
  while (queue.length > 0) {
    const [cx, cy] = queue.pop()!
    const nbs: Array<[number, number]> = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ]
    for (const [nx, ny] of nbs) {
      if (nx < loX || nx > hiX || ny < loY || ny > hiY) continue
      const nk = cellKey(nx, ny)
      if (!ext.has(nk) && !cells.has(nk)) {
        ext.add(nk)
        queue.push([nx, ny])
      }
    }
  }
  const solid: GridCellSet = new Set()
  for (let gx = minGx; gx <= maxGx; gx++) {
    for (let gy = minGy; gy <= maxGy; gy++) {
      const k = cellKey(gx, gy)
      if (!ext.has(k)) solid.add(k)
    }
  }
  return solid
}

function isSingleSimpleShape(cells: GridCellSet): boolean {
  if (cells.size === 0) return true
  const rem: GridCellSet = new Set(cells)
  let comps = 0
  while (rem.size > 0) {
    comps++
    if (comps > 1) return false
    const first = rem.values().next().value!
    rem.delete(first)
    const queue: Array<[number, number]> = [parseCellKey(first)]
    while (queue.length > 0) {
      const [cx, cy] = queue.pop()!
      for (const [nx, ny] of [
        [cx + 1, cy],
        [cx - 1, cy],
        [cx, cy + 1],
        [cx, cy - 1],
      ] as const) {
        const nk = cellKey(nx, ny)
        if (rem.has(nk)) {
          rem.delete(nk)
          queue.push([nx, ny])
        }
      }
    }
  }
  for (const k of cells) {
    const [gx, gy] = parseCellKey(k)
    if (
      cells.has(cellKey(gx + 1, gy + 1)) &&
      !cells.has(cellKey(gx + 1, gy)) &&
      !cells.has(cellKey(gx, gy + 1))
    ) {
      return false
    }
    if (
      cells.has(cellKey(gx + 1, gy - 1)) &&
      !cells.has(cellKey(gx + 1, gy)) &&
      !cells.has(cellKey(gx, gy - 1))
    ) {
      return false
    }
  }
  return true
}

function boxFillCells(minGx: number, minGy: number, maxGxInclusive: number, maxGyInclusive: number): GridCellSet {
  const out: GridCellSet = new Set()
  for (let gx = minGx; gx <= maxGxInclusive; gx++) {
    for (let gy = minGy; gy <= maxGyInclusive; gy++) {
      out.add(cellKey(gx, gy))
    }
  }
  return out
}

function traceOuterGridVertices(rawCells: GridCellSet): { verts: Array<[number, number]>; solid: GridCellSet } {
  let solid = fillInteriorHoles(rawCells)
  if (!isSingleSimpleShape(solid)) {
    const b = cellBounds(solid)
    solid = boxFillCells(b.minGx, b.minGy, b.maxGx, b.maxGy)
  }
  const edges = new Map<string, [number, number]>()
  const vList: Array<[number, number]> = []
  const addEdge = (x0: number, y0: number, x1: number, y1: number) => {
    edges.set(cellKey(x0, y0), [x1, y1])
    vList.push([x0, y0])
  }
  for (const k of solid) {
    const [gx, gy] = parseCellKey(k)
    if (!solid.has(cellKey(gx, gy - 1))) addEdge(gx, gy, gx + 1, gy)
    if (!solid.has(cellKey(gx + 1, gy))) addEdge(gx + 1, gy, gx + 1, gy + 1)
    if (!solid.has(cellKey(gx, gy + 1))) addEdge(gx + 1, gy + 1, gx, gy + 1)
    if (!solid.has(cellKey(gx - 1, gy))) addEdge(gx, gy + 1, gx, gy)
  }
  if (vList.length === 0) {
    return {
      verts: [
        [0, 0],
        [88, 0],
        [88, 72],
        [0, 72],
      ],
      solid,
    }
  }
  vList.sort((a, b) => (a[1] !== b[1] ? a[1] - b[1] : a[0] - b[0]))
  const start = vList[0]
  const loop: Array<[number, number]> = [start]
  let cur = edges.get(cellKey(start[0], start[1]))!
  let guard = 0
  const maxSteps = edges.size + 5
  while ((cur[0] !== start[0] || cur[1] !== start[1]) && guard < maxSteps) {
    loop.push(cur)
    const nxt = edges.get(cellKey(cur[0], cur[1]))
    if (!nxt) break
    cur = nxt
    guard++
  }
  const simp: Array<[number, number]> = []
  const n = loop.length
  for (let i = 0; i < n; i++) {
    const p0 = loop[(i - 1 + n) % n]
    const p1 = loop[i]
    const p2 = loop[(i + 1) % n]
    if ((p0[0] === p1[0] && p1[0] === p2[0]) || (p0[1] === p1[1] && p1[1] === p2[1])) {
      continue
    }
    simp.push(p1)
  }
  return { verts: simp, solid }
}

function gridVertsToPolyFt(verts: ReadonlyArray<[number, number]>): PointFt[] {
  return verts.map(([gx, gy]) => [gx * 0.5, gy * 0.5] as PointFt)
}

function polyToGridCells(poly: readonly PointFt[]): GridCellSet {
  const b = polygonBounds(poly)
  if (!b) return new Set()
  const x0 = halfIdx(b.minX)
  const x1 = halfIdx(b.maxX)
  const y0 = halfIdx(b.minY)
  const y1 = halfIdx(b.maxY)
  const out: GridCellSet = new Set()
  for (let gx = x0; gx < x1; gx++) {
    const cx = (gx + 0.5) * 0.5
    for (let gy = y0; gy < y1; gy++) {
      const cy = (gy + 0.5) * 0.5
      if (pointInPolygon([cx, cy], poly)) {
        out.add(cellKey(gx, gy))
      }
    }
  }
  return out
}

function removeJogsShorterThanCells(
  initialSolid: GridCellSet,
  minCells: number = 8,
): { verts: Array<[number, number]>; solid: GridCellSet } {
  let solid = new Set(initialSolid)
  let guard = 0
  while (guard < 200) {
    guard++
    const traced = traceOuterGridVertices(solid)
    const verts = traced.verts
    solid = traced.solid
    const n = verts.length
    if (n <= 4) return { verts, solid }

    interface JogCand {
      elen: number
      adjLen: number
      idx: number
      which: number
      rect: [number, number, number, number]
    }
    let best: JogCand | null = null

    const isBetter = (cand: JogCand, cur: JogCand | null): boolean => {
      if (!cur) return true
      if (cand.elen !== cur.elen) return cand.elen < cur.elen
      if (cand.adjLen !== cur.adjLen) return cand.adjLen < cur.adjLen
      if (cand.idx !== cur.idx) return cand.idx < cur.idx
      return cand.which < cur.which
    }

    for (let i = 0; i < n; i++) {
      const p0 = verts[(i - 1 + n) % n]
      const p1 = verts[i]
      const p2 = verts[(i + 1) % n]
      const p3 = verts[(i + 2) % n]
      const elen = Math.abs(p2[0] - p1[0]) + Math.abs(p2[1] - p1[1])
      if (elen >= minCells) continue
      const v0x = p1[0] - p0[0]
      const v0y = p1[1] - p0[1]
      const v1x = p2[0] - p1[0]
      const v1y = p2[1] - p1[1]
      const v2x = p3[0] - p2[0]
      const v2y = p3[1] - p2[1]
      const turn1 = v0x * v1y - v0y * v1x
      const turn2 = v1x * v2y - v1y * v2x
      if (turn1 < 0) {
        const cand: JogCand = {
          elen,
          adjLen: Math.abs(v0x) + Math.abs(v0y),
          idx: i,
          which: 1,
          rect: [
            Math.min(p0[0], p2[0]),
            Math.min(p0[1], p2[1]),
            Math.max(p0[0], p2[0]),
            Math.max(p0[1], p2[1]),
          ],
        }
        if (isBetter(cand, best)) best = cand
      }
      if (turn2 < 0) {
        const cand: JogCand = {
          elen,
          adjLen: Math.abs(v2x) + Math.abs(v2y),
          idx: i,
          which: 2,
          rect: [
            Math.min(p1[0], p3[0]),
            Math.min(p1[1], p3[1]),
            Math.max(p1[0], p3[0]),
            Math.max(p1[1], p3[1]),
          ],
        }
        if (isBetter(cand, best)) best = cand
      }
    }

    if (!best) return { verts, solid }
    const [rx0, ry0, rx1, ry1] = best.rect
    for (let gx = rx0; gx < rx1; gx++) {
      for (let gy = ry0; gy < ry1; gy++) {
        solid.add(cellKey(gx, gy))
      }
    }
  }
  return traceOuterGridVertices(solid)
}

/** R1: Expected house area for a storey (conditioned bubbles + unplaced baths + guest closets + 6% hall share). */
export function expectedAutoHouseAreaSf(doc: ConceptBubblesDocV1, storey: 'L1' | 'L2' = 'L1'): number {
  const cond = doc.bubbles.filter(
    (b) => b.storey === storey && !UNCONDITIONED_KINDS.has(b.kind) && (b.kind as string) !== 'porch',
  )
  let sumSf = 0
  for (const b of cond) {
    sumSf += Number(b.area_sf) || 0
  }
  if (storey === 'L1') {
    for (const ub of doc.unplaced_baths) {
      if ((ub.storey || 'L1') === 'L1') sumSf += Number(ub.area_sf) || 0
    }
  }
  let closetSf = 0
  if (doc.auto_guest_closets) {
    const explicitClosets = cond.filter((b) => b.kind === 'closet')
    for (const b of cond) {
      if (b.kind === 'bed') {
        const hasNearCloset = explicitClosets.some(
          (c) => Math.hypot(b.cx_ft - c.cx_ft, b.cy_ft - c.cy_ft) <= 9.0,
        )
        if (!hasNearCloset) closetSf += 15
      }
    }
  }
  const hallSf = Math.floor(sumSf * 0.06 + 0.5)
  const minFloor = storey === 'L1' ? 400 : 160
  return Math.max(minFloor, sumSf + closetSf + hallSf)
}

/** R1 + R2: Reference 6-step half-foot grid wrapping algorithm for automatic Level 1 house outline. */
export function fitAutoHousePolygon(doc: ConceptBubblesDocV1, storey: 'L1' | 'L2' = 'L1'): PointFt[] {
  const cond = doc.bubbles.filter(
    (b) => b.storey === storey && !UNCONDITIONED_KINDS.has(b.kind) && (b.kind as string) !== 'porch',
  )
  if (cond.length === 0) {
    return rectToPolygon(0, 0, 44, 36)
  }

  // Steps 1 & 2: Union of diameter squares on a 0.5-ft grid.
  const cells: GridCellSet = new Set()
  for (const b of cond) {
    const r = bubbleRadiusFt(b.area_sf)
    const x0 = halfIdx(b.cx_ft - r)
    const x1 = Math.max(x0 + 1, halfIdx(b.cx_ft + r))
    const y0 = halfIdx(b.cy_ft - r)
    const y1 = Math.max(y0 + 1, halfIdx(b.cy_ft + r))
    for (let gx = x0; gx < x1; gx++) {
      for (let gy = y0; gy < y1; gy++) {
        cells.add(cellKey(gx, gy))
      }
    }
  }

  // Step 3: Closing with a square of 4 feet (grow 2 feet = 4 cells, shrink 2 feet = 4 cells).
  let closed = fillInteriorHoles(erodeSquare(dilateSquare(cells, 4), 4))
  if (closed.size === 0) {
    closed = fillInteriorHoles(cells)
  }

  // Step 4: More than one shape left -> bounding box holding all of them.
  if (!isSingleSimpleShape(closed)) {
    const b = cellBounds(closed)
    closed = boxFillCells(b.minGx, b.minGy, b.maxGx, b.maxGy)
  }

  // Step 5: Grow by 2 feet (4 cells); then in steps of half a foot (1 cell) until expected area of R1 is reached.
  const expectedSf = expectedAutoHouseAreaSf(doc, storey)
  const targetCells = Math.ceil(expectedSf * 4 - 1e-6)
  let grown = fillInteriorHoles(dilateSquare(closed, 4))
  let growGuard = 0
  while (grown.size < targetCells && growGuard < 400) {
    grown = fillInteriorHoles(dilateSquare(grown, 1))
    growGuard++
  }

  // Step 6: Corners on half feet; jogs shallower than 4 feet (8 cells) removed.
  const { verts } = removeJogsShorterThanCells(grown, 8)
  return gridVertsToPolyFt(verts)
}

function fitAutoL2Box(
  doc: ConceptBubblesDocV1,
  hb: { minX: number; minY: number; maxX: number; maxY: number },
): PointFt[] {
  const cond = doc.bubbles.filter((b) => b.storey === 'L2' && !UNCONDITIONED_KINDS.has(b.kind))
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  if (cond.length === 0) {
    minX = hb.minX
    minY = hb.minY
    maxX = Math.min(hb.maxX, hb.minX + 24)
    maxY = Math.min(hb.maxY, hb.minY + 20)
  } else {
    for (const b of cond) {
      const r = bubbleRadiusFt(b.area_sf)
      if (b.cx_ft - r < minX) minX = b.cx_ft - r
      if (b.cy_ft - r < minY) minY = b.cy_ft - r
      if (b.cx_ft + r > maxX) maxX = b.cx_ft + r
      if (b.cy_ft + r > maxY) maxY = b.cy_ft + r
    }
    const expectedSf = expectedAutoHouseAreaSf(doc, 'L2')
    let w = Math.max(16, maxX - minX + 4)
    let d = Math.max(14, maxY - minY + 4)
    if (w * d < expectedSf) {
      const scale = Math.sqrt(expectedSf / (w * d))
      w *= scale
      d *= scale
    }
    const midX = (minX + maxX) * 0.5
    const midY = (minY + maxY) * 0.5
    minX = midX - w * 0.5
    maxX = midX + w * 0.5
    minY = midY - d * 0.5
    maxY = midY + d * 0.5
  }
  const cMinX = snapHalfFt(Math.max(hb.minX, minX))
  const cMinY = snapHalfFt(Math.max(hb.minY, minY))
  const cMaxX = snapHalfFt(Math.min(hb.maxX, Math.max(cMinX + 14, maxX)))
  const cMaxY = snapHalfFt(Math.min(hb.maxY, Math.max(cMinY + 14, maxY)))
  return rectToPolygon(cMinX, cMinY, Math.max(8, cMaxX - cMinX), Math.max(8, cMaxY - cMinY))
}

export function edgeOutwardCardinal(poly: readonly PointFt[], edgeIdx: number): CardinalSide {
  const n = poly.length
  if (n < 3) return edgeIndexToCardinal(edgeIdx)
  const ccw = polygonSignedAreaSf(poly) >= 0
  const i = ((edgeIdx % n) + n) % n
  const [x1, y1] = poly[i]
  const [x2, y2] = poly[(i + 1) % n]
  const dx = x2 - x1
  const dy = y2 - y1
  if (Math.abs(dy) <= Math.abs(dx)) {
    if (ccw) return dx >= 0 ? 'S' : 'N'
    return dx >= 0 ? 'N' : 'S'
  }
  if (ccw) return dy >= 0 ? 'E' : 'W'
  return dy >= 0 ? 'W' : 'E'
}

interface PinnedEdgeSpec {
  side: CardinalSide
  coordFt: number
  coordIdx: number
  spanLoFt: number
  spanHiFt: number
  sLo: number
  sHi: number
  isOuter: boolean
}

function extractPinnedEdgeSpecs(poly: readonly PointFt[], pinnedEdges: readonly number[]): PinnedEdgeSpec[] {
  const pb = polygonBounds(poly)
  if (!pb || poly.length < 4) return []
  const specs: PinnedEdgeSpec[] = []
  const n = poly.length
  for (const rawIdx of pinnedEdges) {
    if (!Number.isInteger(rawIdx) || rawIdx < 0 || rawIdx >= n) continue
    const p1 = poly[rawIdx]
    const p2 = poly[(rawIdx + 1) % n]
    const side = edgeOutwardCardinal(poly, rawIdx)
    if (side === 'S' || side === 'N') {
      const coordFt = snapHalfFt((p1[1] + p2[1]) * 0.5)
      const spanLoFt = snapHalfFt(Math.min(p1[0], p2[0]))
      const spanHiFt = snapHalfFt(Math.max(p1[0], p2[0]))
      const isOuter =
        (side === 'S' && Math.abs(coordFt - pb.minY) < 0.06) ||
        (side === 'N' && Math.abs(coordFt - pb.maxY) < 0.06)
      specs.push({
        side,
        coordFt,
        coordIdx: halfIdx(coordFt),
        spanLoFt,
        spanHiFt,
        sLo: halfIdx(spanLoFt),
        sHi: halfIdx(spanHiFt),
        isOuter,
      })
    } else {
      const coordFt = snapHalfFt((p1[0] + p2[0]) * 0.5)
      const spanLoFt = snapHalfFt(Math.min(p1[1], p2[1]))
      const spanHiFt = snapHalfFt(Math.max(p1[1], p2[1]))
      const isOuter =
        (side === 'E' && Math.abs(coordFt - pb.maxX) < 0.06) ||
        (side === 'W' && Math.abs(coordFt - pb.minX) < 0.06)
      specs.push({
        side,
        coordFt,
        coordIdx: halfIdx(coordFt),
        spanLoFt,
        spanHiFt,
        sLo: halfIdx(spanLoFt),
        sHi: halfIdx(spanHiFt),
        isOuter,
      })
    }
  }
  return specs
}

/** R3: Hold only the pinned (dragged) edges on any right-angled polygon (4 or more corners); unpinned edges follow bubbles. */
export function mergePolygonWithPinnedEdges(
  autoPoly: readonly PointFt[],
  comp: OutlineComponent,
): OutlineComponent {
  if (comp.mode !== 'adjusted' || !comp.polygon_ft || comp.polygon_ft.length < 4) {
    return {
      mode: 'auto',
      pinned_edges: [],
      polygon_ft: autoPoly.map(([x, y]) => [x, y] as PointFt),
    }
  }
  const prevPoly = comp.polygon_ft
  const validPins = Array.from(
    new Set(comp.pinned_edges.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < prevPoly.length)),
  ).sort((a, b) => a - b)

  // All edges pinned (or legacy adjusted with empty pinned_edges): keep entire polygon fixed.
  if (validPins.length === 0 || validPins.length >= prevPoly.length) {
    const allIdx = validPins.length > 0 ? validPins : prevPoly.map((_, i) => i)
    return {
      mode: 'adjusted',
      pinned_edges: allIdx,
      polygon_ft: prevPoly.map(([x, y]) => [snapHalfFt(x), snapHalfFt(y)] as PointFt),
    }
  }

  const specs = extractPinnedEdgeSpecs(prevPoly, validPins)
  if (specs.length === 0) {
    return {
      mode: 'auto',
      pinned_edges: [],
      polygon_ft: autoPoly.map(([x, y]) => [x, y] as PointFt),
    }
  }

  let solid = polyToGridCells(autoPoly)
  const origBounds = solid.size > 0 ? cellBounds(solid) : { minGx: 0, minGy: 0, maxGx: 88, maxGy: 72 }

  for (const sp of specs) {
    if (sp.side === 'E') {
      const xPin = sp.coordIdx
      for (const k of Array.from(solid)) {
        const [gx, gy] = parseCellKey(k)
        if (gx >= xPin && (sp.isOuter || (gy >= sp.sLo && gy < sp.sHi))) {
          solid.delete(k)
        }
      }
      if (solid.size === 0) {
        solid = boxFillCells(xPin - 16, origBounds.minGy, xPin - 1, Math.max(origBounds.minGy + 15, origBounds.maxGy))
      }
      const rowsMax = new Map<number, number>()
      for (const k of solid) {
        const [gx, gy] = parseCellKey(k)
        if (gx < xPin) {
          const cur = rowsMax.get(gy)
          if (cur === undefined || gx > cur) rowsMax.set(gy, gx)
        }
      }
      let targetRows = Array.from(rowsMax.keys()).filter((gy) => gy >= sp.sLo && gy < sp.sHi)
      if (targetRows.length === 0) targetRows = Array.from(rowsMax.keys())
      for (const gy of targetRows) {
        const maxGx = rowsMax.get(gy)!
        for (let gx = maxGx + 1; gx < xPin; gx++) {
          solid.add(cellKey(gx, gy))
        }
      }
    } else if (sp.side === 'W') {
      const xPin = sp.coordIdx
      for (const k of Array.from(solid)) {
        const [gx, gy] = parseCellKey(k)
        if (gx < xPin && (sp.isOuter || (gy >= sp.sLo && gy < sp.sHi))) {
          solid.delete(k)
        }
      }
      if (solid.size === 0) {
        solid = boxFillCells(xPin, origBounds.minGy, xPin + 15, Math.max(origBounds.minGy + 15, origBounds.maxGy))
      }
      const rowsMin = new Map<number, number>()
      for (const k of solid) {
        const [gx, gy] = parseCellKey(k)
        if (gx >= xPin) {
          const cur = rowsMin.get(gy)
          if (cur === undefined || gx < cur) rowsMin.set(gy, gx)
        }
      }
      let targetRows = Array.from(rowsMin.keys()).filter((gy) => gy >= sp.sLo && gy < sp.sHi)
      if (targetRows.length === 0) targetRows = Array.from(rowsMin.keys())
      for (const gy of targetRows) {
        const minGx = rowsMin.get(gy)!
        for (let gx = xPin; gx < minGx; gx++) {
          solid.add(cellKey(gx, gy))
        }
      }
    } else if (sp.side === 'N') {
      const yPin = sp.coordIdx
      for (const k of Array.from(solid)) {
        const [gx, gy] = parseCellKey(k)
        if (gy >= yPin && (sp.isOuter || (gx >= sp.sLo && gx < sp.sHi))) {
          solid.delete(k)
        }
      }
      if (solid.size === 0) {
        solid = boxFillCells(origBounds.minGx, yPin - 16, Math.max(origBounds.minGx + 15, origBounds.maxGx), yPin - 1)
      }
      const colsMax = new Map<number, number>()
      for (const k of solid) {
        const [gx, gy] = parseCellKey(k)
        if (gy < yPin) {
          const cur = colsMax.get(gx)
          if (cur === undefined || gy > cur) colsMax.set(gx, gy)
        }
      }
      let targetCols = Array.from(colsMax.keys()).filter((gx) => gx >= sp.sLo && gx < sp.sHi)
      if (targetCols.length === 0) targetCols = Array.from(colsMax.keys())
      for (const gx of targetCols) {
        const maxGy = colsMax.get(gx)!
        for (let gy = maxGy + 1; gy < yPin; gy++) {
          solid.add(cellKey(gx, gy))
        }
      }
    } else {
      // 'S'
      const yPin = sp.coordIdx
      for (const k of Array.from(solid)) {
        const [gx, gy] = parseCellKey(k)
        if (gy < yPin && (sp.isOuter || (gx >= sp.sLo && gx < sp.sHi))) {
          solid.delete(k)
        }
      }
      if (solid.size === 0) {
        solid = boxFillCells(origBounds.minGx, yPin, Math.max(origBounds.minGx + 15, origBounds.maxGx), yPin + 15)
      }
      const colsMin = new Map<number, number>()
      for (const k of solid) {
        const [gx, gy] = parseCellKey(k)
        if (gy >= yPin) {
          const cur = colsMin.get(gx)
          if (cur === undefined || gy < cur) colsMin.set(gx, gy)
        }
      }
      let targetCols = Array.from(colsMin.keys()).filter((gx) => gx >= sp.sLo && gx < sp.sHi)
      if (targetCols.length === 0) targetCols = Array.from(colsMin.keys())
      for (const gx of targetCols) {
        const minGy = colsMin.get(gx)!
        for (let gy = yPin; gy < minGy; gy++) {
          solid.add(cellKey(gx, gy))
        }
      }
    }
  }

  const traced = traceOuterGridVertices(solid)
  const newPoly = gridVertsToPolyFt(traced.verts)

  // Map each pinned spec onto its matching edge index(es) on newPoly.
  const mappedPins = new Set<number>()
  for (const sp of specs) {
    let matched = false
    for (let i = 0; i < newPoly.length; i++) {
      if (edgeOutwardCardinal(newPoly, i) !== sp.side) continue
      const p1 = newPoly[i]
      const p2 = newPoly[(i + 1) % newPoly.length]
      if (sp.side === 'S' || sp.side === 'N') {
        const yEdge = (p1[1] + p2[1]) * 0.5
        const lo = Math.min(p1[0], p2[0])
        const hi = Math.max(p1[0], p2[0])
        if (Math.abs(yEdge - sp.coordFt) < 0.06 && Math.min(hi, sp.spanHiFt + 0.5) >= Math.max(lo, sp.spanLoFt - 0.5)) {
          mappedPins.add(i)
          matched = true
        }
      } else {
        const xEdge = (p1[0] + p2[0]) * 0.5
        const lo = Math.min(p1[1], p2[1])
        const hi = Math.max(p1[1], p2[1])
        if (Math.abs(xEdge - sp.coordFt) < 0.06 && Math.min(hi, sp.spanHiFt + 0.5) >= Math.max(lo, sp.spanLoFt - 0.5)) {
          mappedPins.add(i)
          matched = true
        }
      }
    }
    if (!matched) {
      for (let i = 0; i < newPoly.length; i++) {
        if (edgeOutwardCardinal(newPoly, i) !== sp.side) continue
        const p1 = newPoly[i]
        const p2 = newPoly[(i + 1) % newPoly.length]
        const c = sp.side === 'S' || sp.side === 'N' ? (p1[1] + p2[1]) * 0.5 : (p1[0] + p2[0]) * 0.5
        if (Math.abs(c - sp.coordFt) < 0.06) mappedPins.add(i)
      }
    }
  }

  return {
    mode: 'adjusted',
    pinned_edges: Array.from(mappedPins).sort((a, b) => a - b),
    polygon_ft: newPoly,
  }
}

function chooseConnectorWindow(
  indices: readonly number[],
  wallValByIdx: ReadonlyMap<number, number>,
  centerIdx: number,
  maxWidthCells: number = 20,
): [number, number] | null {
  if (indices.length === 0) return null
  // Split into contiguous runs
  const runs: Array<[number, number]> = []
  let runStart = indices[0]
  let prev = indices[0]
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] === prev + 1) {
      prev = indices[i]
    } else {
      runs.push([runStart, prev + 1])
      runStart = indices[i]
      prev = indices[i]
    }
  }
  runs.push([runStart, prev + 1])

  const goodRuns = runs.filter(([a, b]) => b - a >= 8)
  const useRuns = goodRuns.length > 0 ? goodRuns : runs.filter(([a, b]) => b - a >= 2)
  if (useRuns.length === 0) return null

  let bestWin: [number, number] | null = null
  let bestScore = Infinity
  for (const [ra, rb] of useRuns) {
    const w = Math.min(maxWidthCells, rb - ra)
    for (let s = ra; s <= rb - w; s++) {
      const e = s + w
      const firstWall = wallValByIdx.get(s)
      let flat = true
      for (let k = s + 1; k < e; k++) {
        if (wallValByIdx.get(k) !== firstWall) {
          flat = false
          break
        }
      }
      const mid = (s + e) * 0.5
      const score = (flat ? 0 : 1000) + Math.abs(mid - centerIdx) - w * 2
      if (score < bestScore) {
        bestScore = score
        bestWin = [s, e]
      }
    }
  }
  return bestWin
}

/** R4: Right-angled connector between house and garage on all 4 sides when apart; null when touching or overlapping. */
export function fitAutoConnectorPolygon(
  housePoly: readonly PointFt[] | null | undefined,
  garagePoly: readonly PointFt[] | null | undefined,
): PointFt[] | null {
  if (!housePoly || housePoly.length < 4 || !garagePoly || garagePoly.length < 4) return null
  const houseSolid = polyToGridCells(housePoly)
  const garSolid = polyToGridCells(garagePoly)
  if (houseSolid.size === 0 || garSolid.size === 0) return null

  // Check overlap or shared wall edge (>= 0.5 ft = 1 grid cell face).
  for (const k of garSolid) {
    if (houseSolid.has(k)) return null
    const [gx, gy] = parseCellKey(k)
    if (
      houseSolid.has(cellKey(gx + 1, gy)) ||
      houseSolid.has(cellKey(gx - 1, gy)) ||
      houseSolid.has(cellKey(gx, gy + 1)) ||
      houseSolid.has(cellKey(gx, gy - 1))
    ) {
      return null
    }
  }

  const gb = cellBounds(garSolid)
  const gx0 = gb.minGx
  const gx1 = gb.maxGx + 1
  const gy0 = gb.minGy
  const gy1 = gb.maxGy + 1
  const gcx = (gx0 + gx1) * 0.5
  const gcy = (gy0 + gy1) * 0.5

  const hb = cellBounds(houseSolid)

  interface BridgeCand {
    gap: number
    width: number
    prio: number
    cells: GridCellSet
  }
  const cands: BridgeCand[] = []

  // 1. Garage South of House (connector bridges North from gy1 up to house South wall)
  {
    const minHyByX = new Map<number, number>()
    const cols: number[] = []
    for (let gx = gx0; gx < gx1; gx++) {
      let minHy = Infinity
      for (let hy = gy1; hy <= hb.maxGy; hy++) {
        if (houseSolid.has(cellKey(gx, hy))) {
          minHy = hy
          break
        }
      }
      if (Number.isFinite(minHy)) {
        minHyByX.set(gx, minHy)
        cols.push(gx)
      }
    }
    const win = chooseConnectorWindow(cols, minHyByX, gcx, 20)
    if (win) {
      const cells: GridCellSet = new Set()
      let minGap = Infinity
      for (let gx = win[0]; gx < win[1]; gx++) {
        const hy = minHyByX.get(gx)!
        if (hy - gy1 < minGap) minGap = hy - gy1
        for (let gy = gy1; gy < hy; gy++) cells.add(cellKey(gx, gy))
      }
      if (cells.size > 0) cands.push({ gap: minGap, width: win[1] - win[0], prio: 0, cells })
    }
  }

  // 2. Garage North of House (connector bridges South from gy0 down to house North wall)
  {
    const maxHy1ByX = new Map<number, number>()
    const cols: number[] = []
    for (let gx = gx0; gx < gx1; gx++) {
      let maxHy = -Infinity
      for (let hy = gy0 - 1; hy >= hb.minGy; hy--) {
        if (houseSolid.has(cellKey(gx, hy))) {
          maxHy = hy + 1
          break
        }
      }
      if (Number.isFinite(maxHy)) {
        maxHy1ByX.set(gx, maxHy)
        cols.push(gx)
      }
    }
    const win = chooseConnectorWindow(cols, maxHy1ByX, gcx, 20)
    if (win) {
      const cells: GridCellSet = new Set()
      let minGap = Infinity
      for (let gx = win[0]; gx < win[1]; gx++) {
        const hy1 = maxHy1ByX.get(gx)!
        if (gy0 - hy1 < minGap) minGap = gy0 - hy1
        for (let gy = hy1; gy < gy0; gy++) cells.add(cellKey(gx, gy))
      }
      if (cells.size > 0) cands.push({ gap: minGap, width: win[1] - win[0], prio: 1, cells })
    }
  }

  // 3. Garage East of House (connector bridges West from gx0 to house East wall)
  {
    const maxHx1ByY = new Map<number, number>()
    const rows: number[] = []
    for (let gy = gy0; gy < gy1; gy++) {
      let maxHx = -Infinity
      for (let hx = gx0 - 1; hx >= hb.minGx; hx--) {
        if (houseSolid.has(cellKey(hx, gy))) {
          maxHx = hx + 1
          break
        }
      }
      if (Number.isFinite(maxHx)) {
        maxHx1ByY.set(gy, maxHx)
        rows.push(gy)
      }
    }
    const win = chooseConnectorWindow(rows, maxHx1ByY, gcy, 20)
    if (win) {
      const cells: GridCellSet = new Set()
      let minGap = Infinity
      for (let gy = win[0]; gy < win[1]; gy++) {
        const hx1 = maxHx1ByY.get(gy)!
        if (gx0 - hx1 < minGap) minGap = gx0 - hx1
        for (let gx = hx1; gx < gx0; gx++) cells.add(cellKey(gx, gy))
      }
      if (cells.size > 0) cands.push({ gap: minGap, width: win[1] - win[0], prio: 2, cells })
    }
  }

  // 4. Garage West of House (connector bridges East from gx1 to house West wall)
  {
    const minHxByY = new Map<number, number>()
    const rows: number[] = []
    for (let gy = gy0; gy < gy1; gy++) {
      let minHx = Infinity
      for (let hx = gx1; hx <= hb.maxGx; hx++) {
        if (houseSolid.has(cellKey(hx, gy))) {
          minHx = hx
          break
        }
      }
      if (Number.isFinite(minHx)) {
        minHxByY.set(gy, minHx)
        rows.push(gy)
      }
    }
    const win = chooseConnectorWindow(rows, minHxByY, gcy, 20)
    if (win) {
      const cells: GridCellSet = new Set()
      let minGap = Infinity
      for (let gy = win[0]; gy < win[1]; gy++) {
        const hx = minHxByY.get(gy)!
        if (hx - gx1 < minGap) minGap = hx - gx1
        for (let gx = gx1; gx < hx; gx++) cells.add(cellKey(gx, gy))
      }
      if (cells.size > 0) cands.push({ gap: minGap, width: win[1] - win[0], prio: 3, cells })
    }
  }

  if (cands.length > 0) {
    cands.sort((a, b) => (a.gap !== b.gap ? a.gap - b.gap : b.width !== a.width ? b.width - a.width : a.prio - b.prio))
    const { verts } = traceOuterGridVertices(cands[0].cells)
    return gridVertsToPolyFt(verts)
  }

  // 5. Diagonal offset: build a 10-ft (20-cell) wide L-shaped right-angled corridor between nearest house & garage cells.
  let bestH: [number, number] = [hb.minGx, hb.minGy]
  let bestG: [number, number] = [gx0, gy0]
  let bestDist = Infinity
  for (const hk of houseSolid) {
    const [hx, hy] = parseCellKey(hk)
    const cx = gx0 > hx ? gx0 : gx1 - 1 < hx ? gx1 - 1 : hx
    const cy = gy0 > hy ? gy0 : gy1 - 1 < hy ? gy1 - 1 : hy
    const d = Math.abs(cx - hx) + Math.abs(cy - hy)
    if (d < bestDist) {
      bestDist = d
      bestH = [hx, hy]
      bestG = [cx, cy]
    }
  }
  const wCells = 20
  const hyBand0 = bestG[1] >= bestH[1] ? Math.max(hb.minGy, bestH[1] - wCells + 1) : bestH[1]
  const hyBand1 = hyBand0 + wCells
  const gxBand0 = bestG[0] >= bestH[0] ? gx0 : Math.max(gx0, gx1 - wCells)
  const gxBand1 = Math.min(gx1, gxBand0 + wCells)

  const xLo = Math.min(bestH[0], gxBand0)
  const xHi = Math.max(bestH[0] + 1, gxBand1)
  const yLo = Math.min(hyBand0, bestG[1])
  const yHi = Math.max(hyBand1, bestG[1] + 1)

  const lCells: GridCellSet = new Set()
  for (let gx = xLo; gx < xHi; gx++) {
    for (let gy = hyBand0; gy < hyBand1; gy++) {
      const k = cellKey(gx, gy)
      if (!houseSolid.has(k) && !garSolid.has(k)) lCells.add(k)
    }
  }
  for (let gx = gxBand0; gx < gxBand1; gx++) {
    for (let gy = yLo; gy < yHi; gy++) {
      const k = cellKey(gx, gy)
      if (!houseSolid.has(k) && !garSolid.has(k)) lCells.add(k)
    }
  }
  if (lCells.size === 0) return null
  const { verts } = traceOuterGridVertices(lCells)
  return gridVertsToPolyFt(verts)
}

function fitAutoPatioRect(
  houseBounds: { minX: number; minY: number; maxX: number; maxY: number },
  patio: PatioOutlineItem,
  bubbles: readonly BubbleItem[],
  housePoly?: readonly PointFt[] | null,
  obstacles?: ReadonlyArray<{ minX: number; minY: number; maxX: number; maxY: number } | null>,
): { poly: PointFt[]; label: PointFt } {
  const isEntry = patio.name.toLowerCase().includes('entry') || patio.name.toLowerCase().includes('front')
  const depth = isEntry ? 8 : 10
  const side = patio.side
  const houseW = Math.max(14, houseBounds.maxX - houseBounds.minX)
  const houseD = Math.max(14, houseBounds.maxY - houseBounds.minY)
  const anchor =
    bubbles.find((b) => b.storey === 'L1' && (isEntry ? b.kind === 'foyer' : b.kind === 'great_room')) ||
    bubbles.find((b) => b.storey === 'L1' && b.kind === 'great_room')

  let wallCoord =
    side === 'N' ? houseBounds.maxY : side === 'S' ? houseBounds.minY : side === 'E' ? houseBounds.maxX : houseBounds.minX
  let availLo = side === 'N' || side === 'S' ? houseBounds.minX : houseBounds.minY
  let availHi = side === 'N' || side === 'S' ? houseBounds.maxX : houseBounds.maxY

  if (housePoly && housePoly.length >= 4) {
    const segs: Array<[number, number]> = []
    for (let i = 0; i < housePoly.length; i++) {
      const p1 = housePoly[i]
      const p2 = housePoly[(i + 1) % housePoly.length]
      if ((side === 'N' || side === 'S') && Math.abs(p1[1] - p2[1]) < 0.06 && Math.abs(p1[1] - wallCoord) < 0.06) {
        segs.push([Math.min(p1[0], p2[0]), Math.max(p1[0], p2[0])])
      } else if ((side === 'E' || side === 'W') && Math.abs(p1[0] - p2[0]) < 0.06 && Math.abs(p1[0] - wallCoord) < 0.06) {
        segs.push([Math.min(p1[1], p2[1]), Math.max(p1[1], p2[1])])
      }
    }
    if (segs.length > 0) {
      segs.sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
      if (segs[0][1] - segs[0][0] >= 6) {
        availLo = segs[0][0]
        availHi = segs[0][1]
      }
    }
  }

  for (const obs of obstacles ?? []) {
    if (!obs) continue
    if (side === 'N' && obs.maxY > wallCoord + 0.5 && obs.minY < wallCoord + depth) {
      if (availHi - obs.maxX >= obs.minX - availLo && availHi - obs.maxX >= 6) availLo = Math.max(availLo, obs.maxX)
      else if (obs.minX - availLo >= 6) availHi = Math.min(availHi, obs.minX)
    } else if (side === 'S' && obs.minY < wallCoord - 0.5 && obs.maxY > wallCoord - depth) {
      if (availHi - obs.maxX >= obs.minX - availLo && availHi - obs.maxX >= 6) availLo = Math.max(availLo, obs.maxX)
      else if (obs.minX - availLo >= 6) availHi = Math.min(availHi, obs.minX)
    } else if (side === 'E' && obs.maxX > wallCoord + 0.5 && obs.minX < wallCoord + depth) {
      if (availHi - obs.maxY >= obs.minY - availLo && availHi - obs.maxY >= 6) availLo = Math.max(availLo, obs.maxY)
      else if (obs.minY - availLo >= 6) availHi = Math.min(availHi, obs.minY)
    } else if (side === 'W' && obs.minX < wallCoord - 0.5 && obs.maxX > wallCoord - depth) {
      if (availHi - obs.maxY >= obs.minY - availLo && availHi - obs.maxY >= 6) availLo = Math.max(availLo, obs.maxY)
      else if (obs.minY - availLo >= 6) availHi = Math.min(availHi, obs.minY)
    }
  }

  const availSpan = Math.max(6, availHi - availLo)
  if (side === 'N' || side === 'S') {
    const targetSpan = isEntry ? 14 : snapHalfFt(Math.min(houseW, Math.max(14, houseW * 0.55)))
    const span = snapHalfFt(Math.min(availSpan, targetSpan))
    const cx = anchor ? anchor.cx_ft : (availLo + availHi) * 0.5
    const x0 = snapHalfFt(Math.max(availLo, Math.min(availHi - span, cx - span * 0.5)))
    const y0 = side === 'N' ? wallCoord : snapHalfFt(wallCoord - depth)
    return {
      poly: rectToPolygon(x0, y0, span, depth),
      label: [snapHalfFt(x0 + span * 0.5), snapHalfFt(y0 + depth * 0.5)],
    }
  }
  const targetSpan = isEntry ? 14 : snapHalfFt(Math.min(houseD, Math.max(14, houseD * 0.55)))
  const span = snapHalfFt(Math.min(availSpan, targetSpan))
  const cy = anchor ? anchor.cy_ft : (availLo + availHi) * 0.5
  const y0 = snapHalfFt(Math.max(availLo, Math.min(availHi - span, cy - span * 0.5)))
  const x0 = side === 'E' ? wallCoord : snapHalfFt(wallCoord - depth)
  return {
    poly: rectToPolygon(x0, y0, depth, span),
    label: [snapHalfFt(x0 + depth * 0.5), snapHalfFt(y0 + span * 0.5)],
  }
}

/** R6: True once any bubble has moved, resized, changed kind/storey, or been added without baseline. */
export function hasAnyBubbleMoved(doc: ConceptBubblesDocV1): boolean {
  if ((doc.unplaced_baths?.length ?? 0) > 0) return true
  const nonPorch = doc.bubbles.filter((b) => (b.kind as string) !== 'porch')
  if (nonPorch.length === 0) return false
  for (const b of nonPorch) {
    const base = b.baseline as Record<string, unknown> | null | undefined
    if (!base || typeof base !== 'object') return true
    if (typeof base.cx_ft !== 'number' || typeof base.cy_ft !== 'number' || typeof base.area_sf !== 'number') {
      return true
    }
    if (Math.abs(b.cx_ft - base.cx_ft) > 1e-3) return true
    if (Math.abs(b.cy_ft - base.cy_ft) > 1e-3) return true
    if (Math.abs(b.area_sf - base.area_sf) > 1e-2) return true
    if (typeof base.kind === 'string' && b.kind !== base.kind) return true
    if (typeof base.storey === 'string' && b.storey !== base.storey) return true
  }
  return false
}

function hasUntouchedBaselineEnvelope(doc: ConceptBubblesDocV1): boolean {
  return Boolean(
    doc.outlines?.baseline &&
      typeof doc.outlines.baseline === 'object' &&
      !hasAnyBubbleMoved(doc),
  )
}

/** R1–R6: Fit auto outlines while holding every hand-pinned edge fixed (and preserving untouched baseline outlines). */
export function mergeAdjustedOutlines(doc: ConceptBubblesDocV1): ConceptBubblesDocV1 {
  const keepBaseline = hasUntouchedBaselineEnvelope(doc)
  const baseOut = (doc.outlines.baseline ?? null) as Record<string, { polygon_ft?: PointFt[] | null }> | null
  const baseHousePoly = baseOut?.house?.polygon_ft ?? null
  const baseGaragePoly = baseOut?.garage?.polygon_ft ?? null
  const baseConnPoly = baseOut?.connector?.polygon_ft ?? null

  const autoHousePoly =
    keepBaseline && doc.outlines.house.mode === 'auto' && baseHousePoly && baseHousePoly.length >= 4
      ? baseHousePoly.map(([x, y]) => [x, y] as PointFt)
      : fitAutoHousePolygon(doc, 'L1')

  const house: OutlineComponent =
    keepBaseline && doc.outlines.house.mode === 'auto' && baseHousePoly && baseHousePoly.length >= 4
      ? { mode: 'auto', pinned_edges: [], polygon_ft: autoHousePoly }
      : mergePolygonWithPinnedEdges(autoHousePoly, doc.outlines.house)

  const hb = polygonBounds(house.polygon_ft) || { minX: 0, minY: 0, maxX: 44, maxY: 36, w: 44, d: 36 }

  const garageBubble = doc.bubbles.find((b) => b.kind === 'garage' || b.kind === 'carport' || b.kind === 'shop')
  let garage: OutlineComponent = { mode: 'auto', pinned_edges: [], polygon_ft: null }
  let connector: OutlineComponent =
    doc.outlines.connector?.mode === 'adjusted' && doc.outlines.connector.polygon_ft
      ? {
          mode: 'adjusted',
          pinned_edges: [...doc.outlines.connector.pinned_edges],
          polygon_ft: doc.outlines.connector.polygon_ft.map(([x, y]) => [x, y] as PointFt),
        }
      : { mode: 'auto', pinned_edges: [], polygon_ft: null }

  if (garageBubble && (garageBubble.kind === 'shop' || (doc.basics.parking_type !== 'none' && doc.basics.parking_bays > 0))) {
    if (keepBaseline && doc.outlines.garage.mode === 'auto' && baseGaragePoly && baseGaragePoly.length >= 4) {
      garage = {
        mode: 'auto',
        pinned_edges: [],
        polygon_ft: baseGaragePoly.map(([x, y]) => [x, y] as PointFt),
      }
      if (connector.mode !== 'adjusted') {
        connector = {
          mode: 'auto',
          pinned_edges: [],
          polygon_ft: baseConnPoly && baseConnPoly.length >= 4 ? baseConnPoly.map(([x, y]) => [x, y] as PointFt) : null,
        }
      }
    } else {
      let dims: { w: number; d: number }
      if (garageBubble.kind === 'shop') {
        const w = snapHalfFt(Math.max(14, Math.sqrt(garageBubble.area_sf * 1.15)))
        const d = snapHalfFt(Math.max(14, garageBubble.area_sf / w))
        dims = { w, d }
      } else {
        const bays = garageBubble.parking?.bays ?? doc.basics.parking_bays
        const face = doc.directions.driveway || garageBubble.parking?.door_face || 'S'
        dims = garageDimsForBays(bays, face)
      }
      const gx = snapHalfFt(garageBubble.cx_ft - dims.w * 0.5)
      const gy = snapHalfFt(garageBubble.cy_ft - dims.d * 0.5)
      const autoGaragePoly = rectToPolygon(gx, gy, dims.w, dims.d)
      garage = mergePolygonWithPinnedEdges(autoGaragePoly, doc.outlines.garage)

      if (connector.mode !== 'adjusted') {
        const connPoly = fitAutoConnectorPolygon(house.polygon_ft, garage.polygon_ft)
        connector = { mode: 'auto', pinned_edges: [], polygon_ft: connPoly }
      }
    }
  } else if (doc.outlines.garage.mode === 'adjusted' && doc.outlines.garage.polygon_ft) {
    garage = {
      ...doc.outlines.garage,
      polygon_ft: doc.outlines.garage.polygon_ft.map(([x, y]) => [x, y] as PointFt),
    }
  }

  let l2: OutlineComponent = { mode: 'auto', pinned_edges: [], polygon_ft: null }
  if (doc.brief.storeys >= 2) {
    const baseL2Poly = baseOut?.l2?.polygon_ft ?? null
    if (keepBaseline && doc.outlines.l2.mode === 'auto' && baseL2Poly && baseL2Poly.length >= 4) {
      l2 = { mode: 'auto', pinned_edges: [], polygon_ft: baseL2Poly.map(([x, y]) => [x, y] as PointFt) }
    } else {
      const autoL2Poly = fitAutoL2Box(doc, hb)
      l2 = mergePolygonWithPinnedEdges(autoL2Poly, doc.outlines.l2)
    }
  }

  const garBounds = polygonBounds(garage.polygon_ft)
  const connBounds = polygonBounds(connector.polygon_ft)
  const patios = doc.outlines.patios.map((p) => {
    if (p.mode === 'adjusted' && p.polygon_ft && p.polygon_ft.length >= 4) {
      return { ...p, polygon_ft: p.polygon_ft.map(([x, y]) => [x, y] as PointFt) }
    }
    const fitted = fitAutoPatioRect(hb, p, doc.bubbles, house.polygon_ft, [garBounds, connBounds])
    return { ...p, mode: 'auto' as const, polygon_ft: fitted.poly, label_xy_ft: fitted.label }
  })

  return {
    ...doc,
    outlines: {
      garage,
      connector,
      house,
      l2,
      patios,
      ...(doc.outlines.baseline ? { baseline: doc.outlines.baseline } : {}),
    },
  }
}

export function autoFitOutlines(doc: ConceptBubblesDocV1): ConceptBubblesDocV1 {
  const reset: BubbleOutlines = {
    garage: { mode: 'auto', pinned_edges: [], polygon_ft: null },
    connector: { mode: 'auto', pinned_edges: [], polygon_ft: null },
    house: { mode: 'auto', pinned_edges: [], polygon_ft: null },
    l2: { mode: 'auto', pinned_edges: [], polygon_ft: null },
    patios: doc.outlines.patios.map((p) => ({ ...p, mode: 'auto', pinned_edges: [], polygon_ft: null })),
  }
  return mergeAdjustedOutlines({ ...doc, outlines: reset })
}

export function moveOrthogonalPolygonEdge(
  poly: readonly PointFt[],
  edgeIndex: number,
  targetCoordFt: number,
): PointFt[] {
  const n = poly.length
  if (n < 4) return poly.map(([x, y]) => [x, y])
  const i = ((edgeIndex % n) + n) % n
  const j = (i + 1) % n
  const [x1, y1] = poly[i]
  const [x2, y2] = poly[j]
  const next = poly.map(([x, y]) => [x, y] as PointFt)
  const v = snapHalfFt(targetCoordFt)
  if (Math.abs(x1 - x2) < 0.01) {
    next[i] = [v, y1]
    next[j] = [v, y2]
  } else if (Math.abs(y1 - y2) < 0.01) {
    next[i] = [x1, v]
    next[j] = [x2, v]
  }
  return next
}

export function adjustOutlineEdge(
  doc: ConceptBubblesDocV1,
  target: 'house' | 'garage' | 'l2' | { patioId: string },
  edgeIndex: number,
  targetCoordFt: number,
): ConceptBubblesDocV1 {
  if (typeof target === 'object') {
    const patios = doc.outlines.patios.map((p) => {
      if (p.id !== target.patioId || !p.polygon_ft) return p
      const poly = moveOrthogonalPolygonEdge(p.polygon_ft, edgeIndex, targetCoordFt)
      const pins = Array.from(new Set([...(p.pinned_edges ?? []), edgeIndex])).sort((a, b) => a - b)
      return { ...p, mode: 'adjusted' as const, pinned_edges: pins, polygon_ft: poly, baseline: null }
    })
    return mergeAdjustedOutlines({ ...doc, outlines: { ...doc.outlines, patios } })
  }
  const comp = doc.outlines[target]
  if (!comp.polygon_ft) return doc
  const poly = moveOrthogonalPolygonEdge(comp.polygon_ft, edgeIndex, targetCoordFt)
  const pins = Array.from(new Set([...comp.pinned_edges, edgeIndex])).sort((a, b) => a - b)
  const updated: OutlineComponent = { mode: 'adjusted', pinned_edges: pins, polygon_ft: poly }
  return mergeAdjustedOutlines({
    ...doc,
    outlines: { ...doc.outlines, [target]: updated },
  })
}

export function resetOutlineToAuto(
  doc: ConceptBubblesDocV1,
  target: 'house' | 'garage' | 'l2' | { patioId: string },
  edgeIndex?: number,
): ConceptBubblesDocV1 {
  if (typeof target === 'object') {
    const patios = doc.outlines.patios.map((p) =>
      p.id === target.patioId ? { ...p, mode: 'auto' as const, pinned_edges: [], polygon_ft: null } : p,
    )
    return mergeAdjustedOutlines({ ...doc, outlines: { ...doc.outlines, patios } })
  }
  const comp = doc.outlines[target]
  if (edgeIndex !== undefined && comp.mode === 'adjusted' && (comp.polygon_ft?.length ?? 0) >= 4) {
    const remaining = comp.pinned_edges.filter((e) => e !== edgeIndex)
    const nextComp: OutlineComponent =
      remaining.length === 0
        ? { mode: 'auto', pinned_edges: [], polygon_ft: comp.polygon_ft }
        : { ...comp, pinned_edges: remaining }
    return mergeAdjustedOutlines({ ...doc, outlines: { ...doc.outlines, [target]: nextComp } })
  }
  return mergeAdjustedOutlines({
    ...doc,
    outlines: { ...doc.outlines, [target]: { mode: 'auto', pinned_edges: [], polygon_ft: null } },
  })
}

export function makePatioWrapLShape(doc: ConceptBubblesDocV1, patioId: string): ConceptBubblesDocV1 {
  const hb = polygonBounds(doc.outlines.house.polygon_ft)
  if (!hb) return doc
  const patios = doc.outlines.patios.map((p) => {
    if (p.id !== patioId) return p
    let poly: PointFt[]
    if (p.side === 'W') {
      poly = [
        [hb.minX - 10, hb.minY],
        [hb.minX, hb.minY],
        [hb.minX, hb.maxY],
        [hb.minX + 14, hb.maxY],
        [hb.minX + 14, hb.maxY + 8],
        [hb.minX - 10, hb.maxY + 8],
      ]
    } else if (p.side === 'E') {
      poly = [
        [hb.maxX, hb.minY],
        [hb.maxX + 10, hb.minY],
        [hb.maxX + 10, hb.maxY + 8],
        [hb.maxX - 14, hb.maxY + 8],
        [hb.maxX - 14, hb.maxY],
        [hb.maxX, hb.maxY],
      ]
    } else if (p.side === 'N') {
      poly = [
        [hb.minX - 8, hb.maxY - 14],
        [hb.minX, hb.maxY - 14],
        [hb.minX, hb.maxY],
        [hb.maxX, hb.maxY],
        [hb.maxX, hb.maxY + 10],
        [hb.minX - 8, hb.maxY + 10],
      ]
    } else {
      poly = [
        [hb.minX - 8, hb.minY - 10],
        [hb.maxX, hb.minY - 10],
        [hb.maxX, hb.minY],
        [hb.minX, hb.minY],
        [hb.minX, hb.minY + 14],
        [hb.minX - 8, hb.minY + 14],
      ]
    }
    return {
      ...p,
      mode: 'adjusted' as const,
      pinned_edges: [0, 1, 2, 3, 4, 5],
      polygon_ft: poly,
    }
  })
  return { ...doc, outlines: { ...doc.outlines, patios } }
}

function findCrossedPinnedEdge(
  poly: readonly PointFt[],
  pinnedEdges: readonly number[],
  cx: number,
  cy: number,
  r: number,
): { edgeIdx: number; side: CardinalSide } {
  const candidates = pinnedEdges.length > 0 ? pinnedEdges : poly.map((_, idx) => idx)
  let bestIdx = candidates[0] ?? 0
  let bestOver = -Infinity
  for (const idx of candidates) {
    if (idx < 0 || idx >= poly.length) continue
    const side = edgeOutwardCardinal(poly, idx)
    const p1 = poly[idx]
    const p2 = poly[(idx + 1) % poly.length]
    let over = -Infinity
    if (side === 'E') over = cx + r - (p1[0] + p2[0]) * 0.5
    else if (side === 'W') over = (p1[0] + p2[0]) * 0.5 - (cx - r)
    else if (side === 'N') over = cy + r - (p1[1] + p2[1]) * 0.5
    else over = (p1[1] + p2[1]) * 0.5 - (cy - r)
    if (over > bestOver) {
      bestOver = over
      bestIdx = idx
    }
  }
  return { edgeIdx: bestIdx, side: edgeOutwardCardinal(poly, bestIdx) }
}

export function detectOutlineConflicts(doc: ConceptBubblesDocV1): BubbleRefusal[] {
  const refusals: BubbleRefusal[] = []
  const house = doc.outlines.house
  const hb = polygonBounds(house.polygon_ft)

  if (house.mode === 'adjusted' && house.polygon_ft && hb) {
    const condL1 = doc.bubbles.filter((b) => b.storey === 'L1' && !UNCONDITIONED_KINDS.has(b.kind))
    for (const b of condL1) {
      const r = bubbleRadiusFt(b.area_sf)
      const ratio = circleInsidePolygonsRatio(b.cx_ft, b.cy_ft, r, [
        house.polygon_ft,
        doc.outlines.connector.polygon_ft,
      ])
      if (ratio < 0.7) {
        const crossed = findCrossedPinnedEdge(house.polygon_ft, house.pinned_edges, b.cx_ft, b.cy_ft, r)
        const sideWord = cardinalName(crossed.side)
        refusals.push({
          code: 'outline_bubble_outside',
          message: `${b.name} no longer fits inside your hand-adjusted ${sideWord} House Outline — move ${b.name} inside, drag the ${sideWord} wall out, or click 'Re-fit edge'.`,
          bubble_ids: [b.id],
          outline_target: 'house',
          pinned_edge: crossed.edgeIdx,
        })
      }
    }

    const allClosed =
      house.pinned_edges.length === 0 ||
      house.polygon_ft.every((_, idx) => house.pinned_edges.includes(idx))
    if (allClosed && condL1.length > 0) {
      const gbInHouse = polygonBounds(doc.outlines.garage.polygon_ft)
      const garOverlapSf =
        gbInHouse
          ? Math.max(0, Math.min(hb.maxX, gbInHouse.maxX) - Math.max(hb.minX, gbInHouse.minX)) *
            Math.max(0, Math.min(hb.maxY, gbInHouse.maxY) - Math.max(hb.minY, gbInHouse.minY))
          : 0
      const insetPorchSf = doc.outlines.patios.reduce((acc, pt) => {
        if (!pt.baseline || !pt.polygon_ft) return acc
        const pb0 = polygonBounds(pt.polygon_ft)
        if (!pb0) return acc
        const ow = Math.max(0, Math.min(hb.maxX, pb0.maxX) - Math.max(hb.minX, pb0.minX))
        const od = Math.max(0, Math.min(hb.maxY, pb0.maxY) - Math.max(hb.minY, pb0.minY))
        return acc + ow * od
      }, 0)
      const houseArea =
        Math.max(0, polygonAreaSf(house.polygon_ft) - garOverlapSf - insetPorchSf) +
        polygonAreaSf(doc.outlines.connector.polygon_ft)
      const bubbleSum =
        condL1.reduce((acc, b) => acc + b.area_sf, 0) +
        doc.unplaced_baths.filter((u) => u.storey === 'L1').reduce((acc, u) => acc + u.area_sf, 0) +
        (doc.auto_guest_closets ? condL1.filter((b) => b.kind === 'bed').length * 15 : 0)
      const expected = Math.max(200, bubbleSum * 1.06)
      if (Math.abs(houseArea - expected) / expected > 0.15) {
        const largest = [...condL1].sort((a, b) => b.area_sf - a.area_sf)[0]
        refusals.push({
          code: 'outline_area_mismatch',
          message: `Closed hand-adjusted House Outline is ${Math.round(houseArea)} SF, which differs by more than ±15% from your conditioned bubbles (${Math.round(expected)} SF expected${largest ? `, led by ${largest.name}` : ''}).`,
          bubble_ids: largest ? [largest.id] : [],
          outline_target: 'house',
          pinned_edge: null,
        })
      }
    }
  }

  const garage = doc.outlines.garage
  const garageBubble = doc.bubbles.find((b) => b.kind === 'garage' || b.kind === 'carport')
  if (garage.mode === 'adjusted' && garage.polygon_ft && garageBubble) {
    const gb = polygonBounds(garage.polygon_ft)!
    const bays = garageBubble.parking?.bays ?? doc.basics.parking_bays
    const alongDrive = doc.directions.driveway === 'N' || doc.directions.driveway === 'S' ? gb.w : gb.d
    const depth = doc.directions.driveway === 'N' || doc.directions.driveway === 'S' ? gb.d : gb.w
    const minWidth = bays <= 1 ? 12 : 10 * bays
    if (alongDrive < minWidth || depth < 18) {
      refusals.push({
        code: 'outline_garage_narrow',
        message: `Adjusted ${bays}-car Garage Outline is ${Math.round(alongDrive)} ft wide on the ${cardinalName(doc.directions.driveway)} driveway side (needs >= ${minWidth} ft linear width and >= 18 ft depth) — lengthen the Garage Outline.`,
        bubble_ids: [garageBubble.id],
        outline_target: 'garage',
        pinned_edge: null,
      })
    }
    const gRatio = circleInsidePolygonsRatio(
      garageBubble.cx_ft,
      garageBubble.cy_ft,
      bubbleRadiusFt(garageBubble.area_sf),
      [garage.polygon_ft],
    )
    if (gRatio < 0.7) {
      refusals.push({
        code: 'outline_garage_bubble_outside',
        message: `${garageBubble.name} no longer fits inside your hand-adjusted Garage Outline — move ${garageBubble.name} inside or re-fit the Garage Outline.`,
        bubble_ids: [garageBubble.id],
        outline_target: 'garage',
        pinned_edge: null,
      })
    }
  }

  if (hb && house.polygon_ft) {
    for (const p of doc.outlines.patios) {
      if (p.mode !== 'adjusted' || !p.polygon_ft) continue
      const pBasePoly = (p.baseline as { polygon_ft?: unknown } | null | undefined)?.polygon_ft
      if (Array.isArray(pBasePoly) && JSON.stringify(pBasePoly) === JSON.stringify(p.polygon_ft)) {
        continue
      }
      const pb = polygonBounds(p.polygon_ft)
      if (!pb) continue
      const overlapW = Math.min(hb.maxX, pb.maxX) - Math.max(hb.minX, pb.minX)
      const overlapD = Math.min(hb.maxY, pb.maxY) - Math.max(hb.minY, pb.minY)
      if (overlapW > 1.5 && overlapD > 1.5 && p.polygon_ft.length === 4) {
        refusals.push({
          code: 'outline_patio_conflict',
          message: `Hand-adjusted ${p.name} overlaps interior house rooms by more than 1.5 ft — shift the patio edge outward or re-fit it.`,
          outline_target: p.id,
          pinned_edge: null,
        })
      }
    }
  }

  return refusals
}
