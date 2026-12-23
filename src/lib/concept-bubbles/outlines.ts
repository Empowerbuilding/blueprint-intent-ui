// Concept Layout Bubbles — Geometry, Auto-Fitted Outlines, Hand Adjustments & Conflict Guard (R6).
// Pure deterministic math (Node 24 direct TS import safe).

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

export const snapHalfFt = (v: number): number => Math.round(v * 2) / 2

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

export function polygonAreaSf(poly: readonly PointFt[] | null | undefined): number {
  if (!Array.isArray(poly) || poly.length < 3) return 0
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) * 0.5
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
      (yi === yj && yi === py && px >= Math.min(xi, xj) && px <= Math.max(xi, xj)) ||
      (xi === xj && xi === px && py >= Math.min(yi, yj) && py <= Math.max(yi, yj))
    if (onSeg) return true
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Deterministic 25-point disk quadrature for R6 (< 70% inside adjusted outline check). */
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

/** R6: 3+ car garage outline is linear along driveway (12 * bays × 22 ft). */
export function garageDimsForBays(bays: number, driveway: CardinalSide): { w: number; d: number } {
  const linearWidth = bays >= 3 ? 12 * bays : bays === 2 ? 24 : 14
  const depth = bays >= 3 ? 22 : 20
  if (driveway === 'N' || driveway === 'S') {
    return { w: linearWidth, d: depth }
  }
  return { w: depth, d: linearWidth }
}

function fitAutoHouseBox(
  doc: ConceptBubblesDocV1,
  storey: 'L1' | 'L2',
): { minX: number; minY: number; maxX: number; maxY: number } {
  const cond = doc.bubbles.filter((b) => b.storey === storey && !UNCONDITIONED_KINDS.has(b.kind))
  if (cond.length === 0) {
    return { minX: 0, minY: 0, maxX: 44, maxY: 36 }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let sumSf = 0
  let guestBeds = 0
  for (const b of cond) {
    const r = bubbleRadiusFt(b.area_sf)
    if (b.cx_ft - r < minX) minX = b.cx_ft - r
    if (b.cy_ft - r < minY) minY = b.cy_ft - r
    if (b.cx_ft + r > maxX) maxX = b.cx_ft + r
    if (b.cy_ft + r > maxY) maxY = b.cy_ft + r
    sumSf += b.area_sf
    if (b.kind === 'bed') guestBeds++
  }
  if (storey === 'L1') {
    for (const ub of doc.unplaced_baths) {
      if (ub.storey === 'L1') sumSf += ub.area_sf
    }
  }
  const closetSf = doc.auto_guest_closets ? guestBeds * 15 : 0
  const hallSf = Math.round(sumSf * 0.06)
  const expectedSf = Math.max(400, sumSf + closetSf + hallSf)

  let w = Math.max(20, maxX - minX)
  let d = Math.max(18, maxY - minY)
  const curSf = w * d
  if (curSf > 0 && curSf < expectedSf) {
    const scale = Math.sqrt(expectedSf / curSf)
    const midX = (minX + maxX) * 0.5
    const midY = (minY + maxY) * 0.5
    w = Math.max(18, w * scale)
    d = Math.max(16, d * scale)
    minX = midX - w * 0.5
    maxX = midX + w * 0.5
    minY = midY - d * 0.5
    maxY = midY + d * 0.5
  }
  return {
    minX: snapHalfFt(minX),
    minY: snapHalfFt(minY),
    maxX: snapHalfFt(maxX),
    maxY: snapHalfFt(maxY),
  }
}

function fitAutoPatioRect(
  houseBounds: { minX: number; minY: number; maxX: number; maxY: number },
  patio: PatioOutlineItem,
  bubbles: readonly BubbleItem[],
): { poly: PointFt[]; label: PointFt } {
  const depth = 10
  const houseW = Math.max(14, houseBounds.maxX - houseBounds.minX)
  const houseD = Math.max(14, houseBounds.maxY - houseBounds.minY)
  const isEntry = patio.name.toLowerCase().includes('entry') || patio.name.toLowerCase().includes('front')
  const anchor =
    bubbles.find((b) => b.storey === 'L1' && (isEntry ? b.kind === 'foyer' : b.kind === 'great_room')) ||
    bubbles.find((b) => b.storey === 'L1' && b.kind === 'great_room')
  if (patio.side === 'N' || patio.side === 'S') {
    const span = snapHalfFt(Math.min(houseW, Math.max(14, houseW * 0.55)))
    const cx = anchor ? anchor.cx_ft : (houseBounds.minX + houseBounds.maxX) * 0.5
    const x0 = snapHalfFt(Math.max(houseBounds.minX, Math.min(houseBounds.maxX - span, cx - span * 0.5)))
    const y0 = patio.side === 'N' ? houseBounds.maxY : snapHalfFt(houseBounds.minY - depth)
    return {
      poly: rectToPolygon(x0, y0, span, depth),
      label: [snapHalfFt(x0 + span * 0.5), snapHalfFt(y0 + depth * 0.5)],
    }
  }
  const span = snapHalfFt(Math.min(houseD, Math.max(14, houseD * 0.55)))
  const cy = anchor ? anchor.cy_ft : (houseBounds.minY + houseBounds.maxY) * 0.5
  const y0 = snapHalfFt(Math.max(houseBounds.minY, Math.min(houseBounds.maxY - span, cy - span * 0.5)))
  const x0 = patio.side === 'E' ? houseBounds.maxX : snapHalfFt(houseBounds.minX - depth)
  return {
    poly: rectToPolygon(x0, y0, depth, span),
    label: [snapHalfFt(x0 + depth * 0.5), snapHalfFt(y0 + span * 0.5)],
  }
}

function mergeBoxWithPinnedEdges(
  autoBox: { minX: number; minY: number; maxX: number; maxY: number },
  comp: OutlineComponent,
): OutlineComponent {
  if (comp.mode !== 'adjusted' || !comp.polygon_ft || comp.polygon_ft.length < 3) {
    return {
      mode: 'auto',
      pinned_edges: [],
      polygon_ft: rectToPolygon(autoBox.minX, autoBox.minY, autoBox.maxX - autoBox.minX, autoBox.maxY - autoBox.minY),
    }
  }
  if (comp.polygon_ft.length !== 4) {
    return { ...comp, polygon_ft: comp.polygon_ft.map(([x, y]) => [x, y]) }
  }
  const prev = polygonBounds(comp.polygon_ft)!
  const pins = comp.pinned_edges.length > 0 ? comp.pinned_edges : [0, 1, 2, 3]
  const minY = pins.includes(0) ? prev.minY : autoBox.minY
  const maxX = pins.includes(1) ? prev.maxX : autoBox.maxX
  const maxY = pins.includes(2) ? prev.maxY : autoBox.maxY
  const minX = pins.includes(3) ? prev.minX : autoBox.minX
  const safeMaxX = maxX > minX + 8 ? maxX : minX + 8
  const safeMaxY = maxY > minY + 8 ? maxY : minY + 8
  return {
    mode: 'adjusted',
    pinned_edges: [...pins],
    polygon_ft: rectToPolygon(minX, minY, safeMaxX - minX, safeMaxY - minY),
  }
}

function hasExistingBaselineEnvelope(doc: ConceptBubblesDocV1): boolean {
  return Boolean(
    doc.source.baseline_concept_sha256 &&
      doc.outlines.baseline &&
      typeof doc.outlines.baseline === 'object',
  )
}

/** R6: Fit auto outlines while holding every hand-adjusted edge/polygon (and baseline concept footprint) 100% fixed. */
export function mergeAdjustedOutlines(doc: ConceptBubblesDocV1): ConceptBubblesDocV1 {
  const keepBaseline = hasExistingBaselineEnvelope(doc)
  const baseOut = (doc.outlines.baseline ?? null) as Record<string, { polygon_ft?: PointFt[] | null }> | null
  const baseHousePoly = baseOut?.house?.polygon_ft ?? null
  const baseGaragePoly = baseOut?.garage?.polygon_ft ?? null

  const autoHouse =
    keepBaseline && doc.outlines.house.mode === 'auto' && baseHousePoly && baseHousePoly.length >= 4
      ? polygonBounds(baseHousePoly)!
      : fitAutoHouseBox(doc, 'L1')
  const house: OutlineComponent =
    keepBaseline && doc.outlines.house.mode === 'auto' && baseHousePoly && baseHousePoly.length >= 4
      ? { mode: 'auto', pinned_edges: [], polygon_ft: baseHousePoly.map(([x, y]) => [x, y] as PointFt) }
      : mergeBoxWithPinnedEdges(autoHouse, doc.outlines.house)
  const hb = polygonBounds(house.polygon_ft) || autoHouse

  const garageBubble = doc.bubbles.find((b) => b.kind === 'garage' || b.kind === 'carport')
  let garage: OutlineComponent = { mode: 'auto', pinned_edges: [], polygon_ft: null }
  let connector: OutlineComponent = { mode: 'auto', pinned_edges: [], polygon_ft: null }
  if (garageBubble && doc.basics.parking_type !== 'none' && doc.basics.parking_bays > 0) {
    const bays = garageBubble.parking?.bays ?? doc.basics.parking_bays
    const dims = garageDimsForBays(bays, doc.directions.driveway)
    let gx = snapHalfFt(garageBubble.cx_ft - dims.w * 0.5)
    let gy = snapHalfFt(garageBubble.cy_ft - dims.d * 0.5)
    if (doc.directions.driveway === 'S') {
      gy = snapHalfFt(Math.min(gy, hb.minY - dims.d * 0.35))
      gx = snapHalfFt(Math.max(hb.minX - 6, Math.min(hb.maxX - dims.w + 8, gx)))
    } else if (doc.directions.driveway === 'N') {
      gy = snapHalfFt(Math.max(gy, hb.maxY - dims.d * 0.65))
      gx = snapHalfFt(Math.max(hb.minX - 6, Math.min(hb.maxX - dims.w + 8, gx)))
    } else if (doc.directions.driveway === 'E') {
      gx = snapHalfFt(hb.maxX)
      gy = snapHalfFt(Math.max(hb.minY - 4, Math.min(hb.maxY - dims.d + 4, gy)))
    } else {
      gx = snapHalfFt(hb.minX - dims.w)
      gy = snapHalfFt(Math.max(hb.minY - 4, Math.min(hb.maxY - dims.d + 4, gy)))
    }
    const autoGarage = { minX: gx, minY: gy, maxX: gx + dims.w, maxY: gy + dims.d }
    garage =
      keepBaseline && doc.outlines.garage.mode === 'auto' && baseGaragePoly && baseGaragePoly.length >= 4
        ? { mode: 'auto', pinned_edges: [], polygon_ft: baseGaragePoly.map(([x, y]) => [x, y] as PointFt) }
        : mergeBoxWithPinnedEdges(autoGarage, doc.outlines.garage)
    const gb = polygonBounds(garage.polygon_ft)
    if (gb) {
      if (gb.minX > hb.maxX) {
        const cy0 = snapHalfFt(Math.max(hb.minY, Math.min(hb.maxY - 10, (gb.minY + gb.maxY) * 0.5 - 5)))
        connector = { mode: 'auto', pinned_edges: [], polygon_ft: rectToPolygon(hb.maxX, cy0, gb.minX - hb.maxX, 10) }
      } else if (gb.maxX < hb.minX) {
        const cy0 = snapHalfFt(Math.max(hb.minY, Math.min(hb.maxY - 10, (gb.minY + gb.maxY) * 0.5 - 5)))
        connector = { mode: 'auto', pinned_edges: [], polygon_ft: rectToPolygon(gb.maxX, cy0, hb.minX - gb.maxX, 10) }
      }
    }
  }

  let l2: OutlineComponent = { mode: 'auto', pinned_edges: [], polygon_ft: null }
  if (doc.brief.storeys >= 2) {
    const rawL2 = fitAutoHouseBox(doc, 'L2')
    const clampedL2 = {
      minX: Math.max(hb.minX, rawL2.minX),
      minY: Math.max(hb.minY, rawL2.minY),
      maxX: Math.min(hb.maxX, Math.max(hb.minX + 16, rawL2.maxX)),
      maxY: Math.min(hb.maxY, Math.max(hb.minY + 14, rawL2.maxY)),
    }
    l2 = mergeBoxWithPinnedEdges(clampedL2, doc.outlines.l2)
  }

  const patios = doc.outlines.patios.map((p) => {
    if (p.mode === 'adjusted' && p.polygon_ft && p.polygon_ft.length >= 4) {
      return { ...p, polygon_ft: p.polygon_ft.map(([x, y]) => [x, y] as PointFt) }
    }
    const fitted = fitAutoPatioRect(hb, p, doc.bubbles)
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
  if (edgeIndex !== undefined && comp.mode === 'adjusted' && comp.polygon_ft?.length === 4) {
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
        let crossedEdge = 1
        if (b.cx_ft + r * 0.3 > hb.maxX) crossedEdge = 1
        else if (b.cx_ft - r * 0.3 < hb.minX) crossedEdge = 3
        else if (b.cy_ft + r * 0.3 > hb.maxY) crossedEdge = 2
        else if (b.cy_ft - r * 0.3 < hb.minY) crossedEdge = 0
        const sideWord = cardinalName(edgeIndexToCardinal(crossedEdge))
        refusals.push({
          code: 'outline_bubble_outside',
          message: `${b.name} no longer fits inside your hand-adjusted ${sideWord} House Outline — move ${b.name} inside, drag the ${sideWord} wall out, or click 'Re-fit edge'.`,
          bubble_ids: [b.id],
          outline_target: 'house',
          pinned_edge: crossedEdge,
        })
      }
    }

    const allClosed =
      house.polygon_ft.length !== 4 ||
      house.pinned_edges.length === 0 ||
      ([0, 1, 2, 3] as const).every((e) => house.pinned_edges.includes(e))
    if (allClosed) {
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
      // Existing concept porch (including an inset barndominium porch) untouched from baseline is not a conflict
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
