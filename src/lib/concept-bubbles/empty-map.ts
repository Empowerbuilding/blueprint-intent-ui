// Pure helpers for ORDER emptymap1:
// 1. Empty starting map (60x40 outline centered in setback envelope or map, 1 or 2 storeys, 0 rooms).
// 2. Outline side & corner dragging (90-degree corners, every side >= 12 ft, rooms pushed inward so none is left outside).
// 3. Hallway tool (direction + length from drag, 4 ft width, Hallway bubble >= 4 ft / 16 SF).
// 4. Palette drag-drop placement (clamped fully inside outline, rejected with 1-line notice if room cannot fit).
// 5. Concept button checklist (tick/cross items in plain words matching engine requirements).
// 6-7. Engine starter detection vs saved user maps / catalog starts.
// 9. Piece 2: Add (`+` on side midpoint dragged out to L/T/U) and remove (>4 corners) corners, staying 90 degrees.

import type { SiteEditorBootstrap } from '@/lib/site-editor/types'
import {
  bubbleRadiusFt,
  makeBubble,
  mergeAdjustedOutlines,
  pointInPolygon,
  polygonAreaSf,
  polygonBounds,
  polygonSignedAreaSf,
  rectToPolygon,
  snapHalfFt,
  suggestDefaultGlassNotes,
} from './model.ts'
import { buildBubbleLotUnderlay } from './site-lot.ts'
import {
  UNCONDITIONED_KINDS,
  WET_ROOM_KINDS,
  type BubbleBasics,
  type BubbleDirections,
  type BubbleFrame,
  type BubbleItem,
  type BubbleRefusal,
  type BubbleRoomKind,
  type CardinalSide,
  type ConceptBubblesDocV1,
  type OutlineComponent,
  type PointFt,
} from './types.ts'

export const MIN_OUTLINE_SIDE_FT = 12
export const HALLWAY_WIDTH_FT = 4
export const MIN_HALLWAY_LENGTH_FT = 4
export const MIN_HALLWAY_AREA_SF = HALLWAY_WIDTH_FT * MIN_HALLWAY_LENGTH_FT // 16 SF
export const DEFAULT_EMPTY_OUTLINE_CENTER_FT: PointFt = [30, 20]
export const DEFAULT_EMPTY_OUTLINE_WIDTH_FT = 60
export const DEFAULT_EMPTY_OUTLINE_DEPTH_FT = 40

export const ROOM_DOES_NOT_FIT_NOTICE = (roomLabel: string): string =>
  `${roomLabel} does not fit inside the house outline — stretch the outline first.`

function segmentsProperlyIntersect(a1: PointFt, a2: PointFt, b1: PointFt, b2: PointFt): boolean {
  const cross = (o: PointFt, p: PointFt, q: PointFt) =>
    (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  const d1 = cross(a1, a2, b1)
  const d2 = cross(a1, a2, b2)
  const d3 = cross(b1, b2, a1)
  const d4 = cross(b1, b2, a2)
  if (((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) && ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6))) {
    return true
  }
  return false
}

export function polygonFullyInsidePolygon(inner: readonly PointFt[], outer: readonly PointFt[]): boolean {
  if (inner.length < 3 || outer.length < 3) return false
  for (const pt of inner) {
    if (!pointInPolygon(pt, outer)) return false
  }
  for (let i = 0; i < inner.length; i++) {
    const a1 = inner[i]
    const a2 = inner[(i + 1) % inner.length]
    const mid: PointFt = [(a1[0] + a2[0]) * 0.5, (a1[1] + a2[1]) * 0.5]
    if (!pointInPolygon(mid, outer)) return false
    for (let j = 0; j < outer.length; j++) {
      const b1 = outer[j]
      const b2 = outer[(j + 1) % outer.length]
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) return false
    }
  }
  return true
}

/**
 * Fit an axis-aligned rectangle inside `envelopeFt`, centered in the middle of the envelope,
 * up to 60x40 ft (or smaller when the envelope is smaller).
 */
export function fitInitialOutlineInEnvelope(
  envelopeFt: readonly PointFt[] | null | undefined,
  fallbackCenterFt: PointFt = DEFAULT_EMPTY_OUTLINE_CENTER_FT,
): PointFt[] {
  if (!envelopeFt || envelopeFt.length < 3) {
    const x0 = snapHalfFt(fallbackCenterFt[0] - DEFAULT_EMPTY_OUTLINE_WIDTH_FT * 0.5)
    const y0 = snapHalfFt(fallbackCenterFt[1] - DEFAULT_EMPTY_OUTLINE_DEPTH_FT * 0.5)
    return rectToPolygon(x0, y0, DEFAULT_EMPTY_OUTLINE_WIDTH_FT, DEFAULT_EMPTY_OUTLINE_DEPTH_FT)
  }

  const cx = snapHalfFt(envelopeFt.reduce((s, p) => s + p[0], 0) / envelopeFt.length)
  const cy = snapHalfFt(envelopeFt.reduce((s, p) => s + p[1], 0) / envelopeFt.length)

  const fast60x40 = rectToPolygon(
    snapHalfFt(cx - DEFAULT_EMPTY_OUTLINE_WIDTH_FT * 0.5),
    snapHalfFt(cy - DEFAULT_EMPTY_OUTLINE_DEPTH_FT * 0.5),
    DEFAULT_EMPTY_OUTLINE_WIDTH_FT,
    DEFAULT_EMPTY_OUTLINE_DEPTH_FT,
  )
  if (polygonFullyInsidePolygon(fast60x40, envelopeFt)) {
    return fast60x40
  }

  // Search centered rectangles up to 60x40 on 0.5-ft grid, preferring maximum area with balanced aspect
  let bestPoly: PointFt[] | null = null
  let bestScore = -1
  for (let w = DEFAULT_EMPTY_OUTLINE_WIDTH_FT; w >= MIN_OUTLINE_SIDE_FT; w -= 0.5) {
    for (let d = DEFAULT_EMPTY_OUTLINE_DEPTH_FT; d >= MIN_OUTLINE_SIDE_FT; d -= 0.5) {
      const score = w * d + Math.min(w, d) * 0.01
      if (score <= bestScore) continue
      const cand = rectToPolygon(snapHalfFt(cx - w * 0.5), snapHalfFt(cy - d * 0.5), w, d)
      if (polygonFullyInsidePolygon(cand, envelopeFt)) {
        bestScore = score
        bestPoly = cand
      }
    }
  }
  if (bestPoly) return bestPoly

  // If centroid is slightly off-center in a skewed or concave lot, search near bbox center too
  const b = polygonBounds(envelopeFt)!
  const bcx = snapHalfFt((b.minX + b.maxX) * 0.5)
  const bcy = snapHalfFt((b.minY + b.maxY) * 0.5)
  for (const [ox, oy] of [
    [bcx, bcy],
    [bcx - 4, bcy],
    [bcx + 4, bcy],
    [bcx, bcy - 4],
    [bcx, bcy + 4],
  ] as const) {
    for (let w = Math.min(DEFAULT_EMPTY_OUTLINE_WIDTH_FT, snapHalfFt(b.w)); w >= MIN_OUTLINE_SIDE_FT; w -= 0.5) {
      for (let d = Math.min(DEFAULT_EMPTY_OUTLINE_DEPTH_FT, snapHalfFt(b.d)); d >= MIN_OUTLINE_SIDE_FT; d -= 0.5) {
        const score = w * d + Math.min(w, d) * 0.01
        if (score <= bestScore) continue
        const cand = rectToPolygon(snapHalfFt(ox - w * 0.5), snapHalfFt(oy - d * 0.5), w, d)
        if (polygonFullyInsidePolygon(cand, envelopeFt)) {
          bestScore = score
          bestPoly = cand
        }
      }
    }
  }
  if (bestPoly) return bestPoly

  const fw = Math.max(MIN_OUTLINE_SIDE_FT, Math.min(DEFAULT_EMPTY_OUTLINE_WIDTH_FT, snapHalfFt(b.w - 1)))
  const fd = Math.max(MIN_OUTLINE_SIDE_FT, Math.min(DEFAULT_EMPTY_OUTLINE_DEPTH_FT, snapHalfFt(b.d - 1)))
  return rectToPolygon(snapHalfFt(bcx - fw * 0.5), snapHalfFt(bcy - fd * 0.5), fw, fd)
}

/**
 * Point 1 & 8: Create an empty starting map (1 house outline, 0 rooms, default directions S/N/S).
 * With a lot, the outline is 60x40 ft (or smaller if the setback envelope is smaller) centered in the setback envelope.
 * Without a lot, it is 60x40 ft in the middle of the map ([0..60, 0..40], centered at [30, 20]).
 * Two-storey projects get the exact same outline on L1 and L2.
 */
export function seedEmptyOutlineMap(opts?: {
  siteBootstrap?: SiteEditorBootstrap | null
  hasSavedSitePlan?: boolean
  houseAnchorFt?: PointFt
  storeys?: number
  frame?: BubbleFrame
  directions?: Partial<BubbleDirections>
  basics?: Partial<BubbleBasics>
  seededFrom?: string
}): ConceptBubblesDocV1 {
  const anchor = opts?.houseAnchorFt ?? DEFAULT_EMPTY_OUTLINE_CENTER_FT
  const lot = opts?.siteBootstrap
    ? buildBubbleLotUnderlay(opts.siteBootstrap, anchor, { hasSavedSitePlan: opts.hasSavedSitePlan })
    : null
  const envelope =
    lot && lot.hasSetbacks && lot.setbackPolygonFt.length >= 3
      ? lot.setbackPolygonFt
      : lot && lot.parcelVerticesFt.length >= 3
        ? lot.parcelVerticesFt
        : null
  const housePoly = fitInitialOutlineInEnvelope(envelope, anchor)
  const pins = housePoly.map((_, i) => i)
  const storeysCount = opts?.storeys === 2 ? 2 : 1
  const frame: BubbleFrame = opts?.frame ?? 'hybrid_steel_wood'

  const directions: BubbleDirections = {
    driveway: opts?.directions?.driveway ?? 'S',
    view: opts?.directions?.view ?? 'N',
    front_door: opts?.directions?.front_door === undefined ? 'S' : opts.directions.front_door,
  }

  const basics: BubbleBasics = {
    bedrooms: opts?.basics?.bedrooms ?? 0,
    full_baths: opts?.basics?.full_baths ?? 0,
    half_baths: opts?.basics?.half_baths ?? 0,
    has_great_room: opts?.basics?.has_great_room ?? false,
    has_kitchen: opts?.basics?.has_kitchen ?? false,
    has_dining: opts?.basics?.has_dining ?? false,
    parking_type: opts?.basics?.parking_type ?? 'none',
    parking_bays: opts?.basics?.parking_bays ?? 0,
  }

  const storeys =
    storeysCount === 2
      ? [
          { id: 'L1', revit_level: 'Level 1.0', elevation_ft: 0, plate_height_ft: 11 },
          { id: 'L2', revit_level: 'Level 2.0', elevation_ft: 11, plate_height_ft: 10 },
        ]
      : [{ id: 'L1', revit_level: 'Level 1.0', elevation_ft: 0, plate_height_ft: 11 }]

  const houseOutline: OutlineComponent = {
    mode: 'adjusted',
    pinned_edges: [...pins],
    polygon_ft: housePoly.map(([x, y]) => [x, y] as PointFt),
  }
  const l2Outline: OutlineComponent =
    storeysCount === 2
      ? {
          mode: 'adjusted',
          pinned_edges: [...pins],
          polygon_ft: housePoly.map(([x, y]) => [x, y] as PointFt),
        }
      : { mode: 'auto', pinned_edges: [], polygon_ft: null }

  const areaSf = Math.max(300, Math.round(polygonAreaSf(housePoly) * storeysCount))

  return {
    schema: 'concept-bubbles/1',
    source: {
      kind: 'custom',
      catalog_slug: null,
      seeded_from: opts?.seededFrom ?? 'none',
      baseline_concept_sha256: null,
    },
    directions,
    basics,
    auto_guest_closets: true,
    unplaced_baths: [],
    outlines: {
      garage: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      connector: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      house: houseOutline,
      l2: l2Outline,
      patios: [],
    },
    brief: {
      target_living_sf: areaSf,
      target_living_sf_locked: false,
      bedrooms: basics.bedrooms,
      full_baths: basics.full_baths,
      half_baths: basics.half_baths,
      storeys: storeysCount,
      frame,
      style_words: ['modern_barn', 'gable'],
    },
    storeys,
    roof: [
      {
        id: 'roof_main',
        storey: storeysCount === 2 ? 'L2' : 'L1',
        type: 'gable',
        ridge_axis: 'X',
        pitch_in_12: 6.0,
        overhang_ft: 1.5,
        heel_offset_ft: 0.5,
      },
    ],
    porch_drop_in: 5.0,
    lot: null,
    notes: '',
    bubbles: [],
  }
}

/**
 * Re-fit an untouched empty outline onto a newly arrived lot so opening/looking up a lot places
 * the empty outline inside its setback envelope. Does nothing if any room exists or if the outline
 * was already edited away from the default un-lotted 60x40 rectangle.
 */
export function fitUntouchedEmptyDocToLot(
  doc: ConceptBubblesDocV1,
  siteBootstrap: SiteEditorBootstrap | null | undefined,
  houseAnchorFt: PointFt,
  hasSavedSitePlan = false,
): ConceptBubblesDocV1 {
  if (!siteBootstrap || doc.bubbles.length > 0 || doc.unplaced_baths.length > 0) return doc
  if (doc.source.kind === 'catalog' || doc.source.kind === 'concept') return doc
  const poly = doc.outlines.house.polygon_ft
  if (!poly || poly.length !== 4) return doc
  const lot = buildBubbleLotUnderlay(siteBootstrap, houseAnchorFt, { hasSavedSitePlan })
  if (!lot) return doc
  const envelope =
    lot.hasSetbacks && lot.setbackPolygonFt.length >= 3
      ? lot.setbackPolygonFt
      : lot.parcelVerticesFt.length >= 3
        ? lot.parcelVerticesFt
        : null
  if (!envelope) return doc
  if (polygonFullyInsidePolygon(poly, envelope)) return doc

  const fitted = fitInitialOutlineInEnvelope(envelope, houseAnchorFt)
  const pins = fitted.map((_, i) => i)
  const storeysCount = doc.brief.storeys >= 2 ? 2 : 1
  return {
    ...doc,
    outlines: {
      ...doc.outlines,
      house: {
        mode: 'adjusted',
        pinned_edges: [...pins],
        polygon_ft: fitted.map(([x, y]) => [x, y] as PointFt),
      },
      l2:
        storeysCount === 2
          ? {
              mode: 'adjusted',
              pinned_edges: [...pins],
              polygon_ft: fitted.map(([x, y]) => [x, y] as PointFt),
            }
          : doc.outlines.l2,
    },
    brief: {
      ...doc.brief,
      target_living_sf: doc.brief.target_living_sf_locked
        ? doc.brief.target_living_sf
        : Math.max(300, Math.round(polygonAreaSf(fitted) * storeysCount)),
    },
  }
}

/**
 * Point 7: Tell an unsaved engine starter map (`seed_michael_starter` from `concept_bubbles.py`,
 * or offline route starter fallback) from a map saved by a person, derived from a concept, or loaded
 * from a catalog plan.
 *
 * Inspecting `save_bubbles_draft` in `automation/concept_make_job.py`:
 * - Every call to `save_bubbles_draft` passes through `cb.assert_valid_bubbles_doc`, which ALWAYS
 *   writes `"baseline_directions"` into `doc["source"]` (even when `None`), and `seed_basics_from_project`
 *   returns `persisted: true, seededFrom: "bubbles"`.
 * - By contrast, `seed_michael_starter` in `automation/concept_bubbles.py` (lines 971-972) constructs
 *   `doc["source"] = {"kind": "starter", "catalog_slug": None, "seeded_from": ..., "baseline_concept_sha256": None}`
 *   WITHOUT `"baseline_directions"`, WITHOUT `baseline_concept_sha256`, with `"kind": "starter"`,
 *   zero `outlines.baseline`, and `persisted: false`.
 */
export function isUnsavedEngineStarterDoc(
  doc: ConceptBubblesDocV1,
  meta?: { persisted?: boolean; seededFrom?: string | null },
): boolean {
  if (meta?.persisted === true) return false
  if (meta?.seededFrom === 'bubbles' || meta?.seededFrom === 'concept' || meta?.seededFrom === 'catalog') {
    return false
  }
  if (!Array.isArray(doc.bubbles) || doc.bubbles.length === 0) return false
  const src = doc.source as unknown as Record<string, unknown>
  if (src.kind !== 'starter') return false
  if (src.catalog_slug) return false
  if (src.baseline_concept_sha256) return false
  if (src.seeded_from === 'bubbles' || src.seeded_from === 'concept' || src.seeded_from === 'catalog') {
    return false
  }
  // `save_bubbles_draft` -> `assert_valid_bubbles_doc` always stamps `baseline_directions` in `source`
  if ('baseline_directions' in src) return false
  if (doc.outlines.baseline) return false
  if (doc.bubbles.some((b) => b.baseline != null || b.placement_rank == null)) return false

  // Python `cb.seed_michael_starter` assigns ascending numeric string IDs >= 101 ('101'..'10N') and `outlines.house.mode === 'auto'`
  // across all 1-storey, 2-storey, custom room-count, and custom-direction starter variants (and compact test fixtures).
  const isPythonNumericIds = doc.bubbles.every((b, idx) => {
    if (!/^\d+$/.test(b.id)) return false
    const num = Number(b.id)
    if (idx === 0) return num === 101
    return num > Number(doc.bubbles[idx - 1].id) && num <= 199
  })
  if (isPythonNumericIds && doc.outlines.house.mode === 'auto') {
    return true
  }

  // Legacy JS `seedMichaelStarter()` uses 'b_*' bubble IDs: verify exact default 1-storey S/N/S starter signature
  // without importing `seedMichaelStarter` back into `empty-map.ts` (avoiding circular ESM namespace binding).
  if (doc.outlines.house.mode !== 'auto') return false
  if (doc.directions.driveway !== 'S' || doc.directions.view !== 'N' || doc.directions.front_door !== 'S') {
    return false
  }
  if (
    doc.brief.storeys !== 1 ||
    doc.unplaced_baths.length !== 2 ||
    doc.unplaced_baths[0]?.id !== 'ub_bath_2' ||
    doc.unplaced_baths[1]?.id !== 'ub_half_bath_1'
  ) {
    return false
  }
  const expectedLegacyBubbles: ReadonlyArray<readonly [string, string, number, number, number]> = [
    ['b_great_room', 'great_room', 30, 32, 380],
    ['b_foyer', 'foyer', 31, 12, 60],
    ['b_garage', 'garage', 13, -5, 480],
    ['b_mud_laundry', 'laundry', 19, 13.5, 70],
    ['b_kitchen', 'kitchen', 22, 20, 180],
    ['b_pantry', 'pantry', 21.5, 13.5, 40],
    ['b_dining', 'dining', 22, 35.5, 150],
    ['b_master_suite', 'primary_bed', 39.5, 18, 240],
    ['b_master_bath', 'bath', 39.5, 29, 110],
    ['b_master_closet', 'closet', 39.5, 36.5, 80],
    ['b_bed_2', 'bed', 8.5, 35.5, 145],
    ['b_bed_3', 'bed', 8.5, 16, 145],
    ['b_hall_l1', 'hall', 14, 25.5, 96],
  ]
  if (doc.bubbles.length !== expectedLegacyBubbles.length) return false
  return doc.bubbles.every((b, idx) => {
    const [id, kind, cx, cy, sf] = expectedLegacyBubbles[idx]
    return b.id === id && b.kind === kind && b.cx_ft === cx && b.cy_ft === cy && b.area_sf === sf
  })
}

// ============================================================================
// Orthogonal Polygon Integrity, Side/Corner Editing & Room Containment (Point 2 & Piece 2 Point 9)
// ============================================================================

export function simplifyOrthogonalPolygon(pts: readonly PointFt[]): PointFt[] {
  const cleaned: PointFt[] = []
  for (const [rx, ry] of pts) {
    const x = snapHalfFt(rx)
    const y = snapHalfFt(ry)
    if (cleaned.length === 0 || Math.hypot(x - cleaned[cleaned.length - 1][0], y - cleaned[cleaned.length - 1][1]) > 1e-4) {
      cleaned.push([x, y])
    }
  }
  if (cleaned.length >= 2) {
    const first = cleaned[0]
    const last = cleaned[cleaned.length - 1]
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-4) {
      cleaned.pop()
    }
  }
  let loop = cleaned
  let changed = true
  while (changed && loop.length >= 4) {
    changed = false
    const next: PointFt[] = []
    const n = loop.length
    for (let i = 0; i < n; i++) {
      const p0 = loop[(i - 1 + n) % n]
      const p1 = loop[i]
      const p2 = loop[(i + 1) % n]
      const sameX = Math.abs(p0[0] - p1[0]) < 1e-4 && Math.abs(p1[0] - p2[0]) < 1e-4
      const sameY = Math.abs(p0[1] - p1[1]) < 1e-4 && Math.abs(p1[1] - p2[1]) < 1e-4
      if (sameX || sameY) {
        changed = true
        continue
      }
      next.push(p1)
    }
    loop = next
  }
  return loop
}

export function isValidOrthogonalOutline(
  poly: readonly PointFt[],
  minSideFt: number = MIN_OUTLINE_SIDE_FT,
): boolean {
  if (poly.length < 4 || poly.length % 2 !== 0) return false
  if (polygonAreaSf(poly) < minSideFt * minSideFt - 1e-3) return false
  const n = poly.length

  for (let i = 0; i < n; i++) {
    const p0 = poly[(i - 1 + n) % n]
    const p1 = poly[i]
    const p2 = poly[(i + 1) % n]
    const dx1 = p1[0] - p0[0]
    const dy1 = p1[1] - p0[1]
    const dx2 = p2[0] - p1[0]
    const dy2 = p2[1] - p1[1]
    const len1 = Math.hypot(dx1, dy1)
    const len2 = Math.hypot(dx2, dy2)
    if (len1 < minSideFt - 1e-4 || len2 < minSideFt - 1e-4) return false

    const e1Axis = (Math.abs(dx1) < 1e-4 ? 'V' : Math.abs(dy1) < 1e-4 ? 'H' : null)
    const e2Axis = (Math.abs(dx2) < 1e-4 ? 'V' : Math.abs(dy2) < 1e-4 ? 'H' : null)
    if (!e1Axis || !e2Axis || e1Axis === e2Axis) return false
  }

  // Check zero self-intersection or touching non-adjacent edges
  for (let i = 0; i < n; i++) {
    const a1 = poly[i]
    const a2 = poly[(i + 1) % n]
    for (let j = i + 1; j < n; j++) {
      if (j === i || j === i + 1 || (i === 0 && j === n - 1)) continue
      const b1 = poly[j]
      const b2 = poly[(j + 1) % n]
      if (segmentsTouchOrCross(a1, a2, b1, b2)) return false
    }
  }
  return true
}

function segmentsTouchOrCross(a1: PointFt, a2: PointFt, b1: PointFt, b2: PointFt): boolean {
  const ax0 = Math.min(a1[0], a2[0])
  const ax1 = Math.max(a1[0], a2[0])
  const ay0 = Math.min(a1[1], a2[1])
  const ay1 = Math.max(a1[1], a2[1])
  const bx0 = Math.min(b1[0], b2[0])
  const bx1 = Math.max(b1[0], b2[0])
  const by0 = Math.min(b1[1], b2[1])
  const by1 = Math.max(b1[1], b2[1])
  if (ax1 < bx0 - 1e-5 || bx1 < ax0 - 1e-5 || ay1 < by0 - 1e-5 || by1 < ay0 - 1e-5) {
    return false
  }
  const aHoriz = Math.abs(a1[1] - a2[1]) < 1e-4
  const bHoriz = Math.abs(b1[1] - b2[1]) < 1e-4
  if (aHoriz && bHoriz) {
    return Math.abs(a1[1] - b1[1]) < 1e-4 && Math.min(ax1, bx1) >= Math.max(ax0, bx0) - 1e-5
  }
  if (!aHoriz && !bHoriz) {
    return Math.abs(a1[0] - b1[0]) < 1e-4 && Math.min(ay1, by1) >= Math.max(ay0, by0) - 1e-5
  }
  const h = aHoriz ? [ax0, ax1, a1[1]] : [bx0, bx1, b1[1]]
  const v = aHoriz ? [b1[0], by0, by1] : [a1[0], ay0, ay1]
  return v[0] >= h[0] - 1e-5 && v[0] <= h[1] + 1e-5 && h[2] >= v[1] - 1e-5 && h[2] <= v[2] + 1e-5
}

export function distancePointToSegmentFt(px: number, py: number, a: PointFt, b: PointFt): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-9) return Math.hypot(px - a[0], py - a[1])
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / lenSq))
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
}

export function minDistanceToPolygonBoundaryFt(px: number, py: number, poly: readonly PointFt[]): number {
  let minD = Infinity
  for (let i = 0; i < poly.length; i++) {
    const d = distancePointToSegmentFt(px, py, poly[i], poly[(i + 1) % poly.length])
    if (d < minD) minD = d
  }
  return minD
}

export function isCircleFullyInsidePolygon(
  cx: number,
  cy: number,
  r: number,
  poly: readonly PointFt[],
  tol: number = 0.05,
): boolean {
  if (poly.length < 4) return false
  if (!pointInPolygon([cx, cy], poly)) return false
  return minDistanceToPolygonBoundaryFt(cx, cy, poly) + tol >= r
}

/**
 * Find the nearest center `[cx, cy]` (on the 0.5-ft grid) where a circle of radius `r` lies
 * completely inside `poly`. Returns `null` if no spot inside `poly` can hold a circle of radius `r`.
 */
export function clampCircleInsidePolygon(
  wantCx: number,
  wantCy: number,
  r: number,
  poly: readonly PointFt[],
): PointFt | null {
  if (poly.length < 4) return null
  const sx = snapHalfFt(wantCx)
  const sy = snapHalfFt(wantCy)
  if (isCircleFullyInsidePolygon(sx, sy, r, poly)) {
    return [sx, sy]
  }
  const b = polygonBounds(poly)
  if (!b) return null
  const loX = snapHalfFt(b.minX + r)
  const hiX = snapHalfFt(b.maxX - r)
  const loY = snapHalfFt(b.minY + r)
  const hiY = snapHalfFt(b.maxY - r)
  if (loX > hiX + 0.05 || loY > hiY + 0.05) {
    return null
  }

  // Fast box case (4-corner axis-aligned rectangle)
  if (poly.length === 4) {
    const cx = snapHalfFt(Math.max(b.minX + r, Math.min(b.maxX - r, wantCx)))
    const cy = snapHalfFt(Math.max(b.minY + r, Math.min(b.maxY - r, wantCy)))
    if (isCircleFullyInsidePolygon(cx, cy, r, poly)) {
      return [cx, cy]
    }
  }

  // Fast expanding shell search from clamped bbox point `[startX, startY]` outward on 0.5-ft grid
  const startX = snapHalfFt(Math.max(loX, Math.min(hiX, wantCx)))
  const startY = snapHalfFt(Math.max(loY, Math.min(hiY, wantCy)))
  if (isCircleFullyInsidePolygon(startX, startY, r, poly)) {
    return [startX, startY]
  }

  let best: PointFt | null = null
  let bestDistSq = Infinity
  const maxHalfSteps = Math.ceil(Math.max(hiX - loX, hiY - loY) * 2) + 2

  for (let ring = 1; ring <= maxHalfSteps; ring++) {
    const minPossibleDist = Math.max(0, (ring - 1) * 0.5)
    if (best && minPossibleDist * minPossibleDist >= bestDistSq) {
      break
    }
    const rad = ring * 0.5
    const x0 = Math.max(loX, snapHalfFt(startX - rad))
    const x1 = Math.min(hiX, snapHalfFt(startX + rad))
    const y0 = Math.max(loY, snapHalfFt(startY - rad))
    const y1 = Math.min(hiY, snapHalfFt(startY + rad))
    const nx = Math.max(0, Math.round((x1 - x0) * 2))
    const ny = Math.max(0, Math.round((y1 - y0) * 2))

    for (let ix = 0; ix <= nx; ix++) {
      const gx = x0 + ix * 0.5
      for (const gy of [y0, y1]) {
        if (Math.abs(gy - startY) < rad - 1e-6 && gy !== loY && gy !== hiY) continue
        const dSq = (gx - wantCx) * (gx - wantCx) + (gy - wantCy) * (gy - wantCy)
        if (dSq < bestDistSq && isCircleFullyInsidePolygon(gx, gy, r, poly)) {
          bestDistSq = dSq
          best = [snapHalfFt(gx), snapHalfFt(gy)]
        }
      }
    }
    for (let iy = 1; iy <= ny - 1; iy++) {
      const gy = y0 + iy * 0.5
      for (const gx of [x0, x1]) {
        if (Math.abs(gx - startX) < rad - 1e-6 && gx !== loX && gx !== hiX) continue
        const dSq = (gx - wantCx) * (gx - wantCx) + (gy - wantCy) * (gy - wantCy)
        if (dSq < bestDistSq && isCircleFullyInsidePolygon(gx, gy, r, poly)) {
          bestDistSq = dSq
          best = [snapHalfFt(gx), snapHalfFt(gy)]
        }
      }
    }
  }
  return best
}

function syncBriefCountsAndArea(doc: ConceptBubblesDocV1): ConceptBubblesDocV1 {
  const bubbles = doc.bubbles
  const beds = bubbles.filter((b) => b.kind === 'primary_bed' || b.kind === 'bed').length
  const fullBaths =
    bubbles.filter((b) => b.kind === 'bath').length +
    doc.unplaced_baths.filter((u) => u.kind === 'bath').length
  const halfBaths =
    bubbles.filter((b) => b.kind === 'half_bath').length +
    doc.unplaced_baths.filter((u) => u.kind === 'half_bath').length
  const hasGreat = bubbles.some((b) => b.kind === 'great_room' || b.kind === 'living')
  const hasKitchen = bubbles.some((b) => b.kind === 'kitchen')
  const hasDining = bubbles.some((b) => b.kind === 'dining')
  const gar = bubbles.find((b) => b.kind === 'garage' || b.kind === 'carport')
  const parkingType = gar ? (gar.kind === 'carport' ? 'carport' : 'garage') : 'none'
  const parkingBays = gar ? (gar.parking?.bays ?? (doc.basics.parking_bays || 2)) : 0

  const condSf =
    bubbles.filter((b) => !UNCONDITIONED_KINDS.has(b.kind)).reduce((s, b) => s + b.area_sf, 0) +
    doc.unplaced_baths.reduce((s, u) => s + u.area_sf, 0) +
    (doc.auto_guest_closets ? bubbles.filter((b) => b.kind === 'bed').length * 15 : 0)

  const houseAreaSf = Math.max(
    300,
    Math.round(polygonAreaSf(doc.outlines.house.polygon_ft) * (doc.brief.storeys >= 2 ? 2 : 1)),
  )
  const targetLivingSf = doc.brief.target_living_sf_locked
    ? doc.brief.target_living_sf
    : condSf > 0
      ? Math.round(condSf)
      : houseAreaSf

  return {
    ...doc,
    basics: {
      bedrooms: beds,
      full_baths: fullBaths,
      half_baths: halfBaths,
      has_great_room: hasGreat,
      has_kitchen: hasKitchen,
      has_dining: hasDining,
      parking_type: parkingType,
      parking_bays: parkingBays,
    },
    brief: {
      ...doc.brief,
      bedrooms: beds,
      full_baths: fullBaths,
      half_baths: halfBaths,
      target_living_sf: targetLivingSf,
    },
  }
}

function pushRoomsInsideEditedOutline(
  bubbles: readonly BubbleItem[],
  target: 'house' | 'l2',
  nextPoly: readonly PointFt[],
  syncL2WithHouse: boolean,
): BubbleItem[] | null {
  const updated: BubbleItem[] = []
  const movedStairCoords = new Map<string, PointFt>()

  for (const b of bubbles) {
    const checkHouse =
      target === 'house' &&
      ((b.storey === 'L1' && !UNCONDITIONED_KINDS.has(b.kind) && (b.kind as string) !== 'porch') ||
        (syncL2WithHouse && b.storey === 'L2'))
    const checkL2 = target === 'l2' && b.storey === 'L2'
    if (!checkHouse && !checkL2) {
      updated.push(b)
      continue
    }
    const r = bubbleRadiusFt(b.area_sf)
    if (b.stair_group_id && movedStairCoords.has(b.stair_group_id)) {
      const [sx, sy] = movedStairCoords.get(b.stair_group_id)!
      updated.push({ ...b, cx_ft: sx, cy_ft: sy })
      continue
    }
    const clamped = clampCircleInsidePolygon(b.cx_ft, b.cy_ft, r, nextPoly)
    if (!clamped) {
      return null // Outline cannot move in further without leaving a room outside!
    }
    if (b.stair_group_id && (clamped[0] !== b.cx_ft || clamped[1] !== b.cy_ft)) {
      movedStairCoords.set(b.stair_group_id, clamped)
    }
    updated.push(
      clamped[0] === b.cx_ft && clamped[1] === b.cy_ft
        ? b
        : { ...b, cx_ft: clamped[0], cy_ft: clamped[1] },
    )
  }

  if (movedStairCoords.size > 0) {
    return updated.map((b) => {
      if (b.stair_group_id && movedStairCoords.has(b.stair_group_id)) {
        const [sx, sy] = movedStairCoords.get(b.stair_group_id)!
        return { ...b, cx_ft: sx, cy_ft: sy }
      }
      return b
    })
  }
  return updated
}

function applyEditedOutlinePolygon(
  doc: ConceptBubblesDocV1,
  target: 'house' | 'l2',
  candidatePoly: readonly PointFt[],
  opts?: { preserveVertexCount?: number; skipMergeOutlines?: boolean },
): ConceptBubblesDocV1 {
  const simplified = simplifyOrthogonalPolygon(candidatePoly)
  if (opts?.preserveVertexCount != null && simplified.length !== opts.preserveVertexCount) {
    return doc
  }
  if (!isValidOrthogonalOutline(simplified, MIN_OUTLINE_SIDE_FT)) {
    return doc
  }
  const signedArea = polygonSignedAreaSf(simplified)
  if (Math.abs(signedArea) < MIN_OUTLINE_SIDE_FT * MIN_OUTLINE_SIDE_FT - 1e-3) {
    return doc
  }
  const currentPoly = doc.outlines[target].polygon_ft
  if (currentPoly && currentPoly.length >= 4) {
    const currentSignedArea = polygonSignedAreaSf(currentPoly)
    if (Math.abs(currentSignedArea) > 1e-6 && Math.sign(signedArea) !== Math.sign(currentSignedArea)) {
      return doc
    }
  } else if (signedArea <= 0) {
    return doc
  }

  // If editing L2 directly, L2 must also stay inside L1 house outline
  if (target === 'l2' && doc.outlines.house.polygon_ft && doc.outlines.house.polygon_ft.length >= 4) {
    if (!polygonFullyInsidePolygon(simplified, doc.outlines.house.polygon_ft)) {
      return doc
    }
  }

  const l2MatchesHouse =
    target === 'house' &&
    doc.brief.storeys >= 2 &&
    JSON.stringify(doc.outlines.l2.polygon_ft) === JSON.stringify(doc.outlines.house.polygon_ft)

  // If editing house on 2-storey and L2 is separate, ensure L2 remains inside house
  if (target === 'house' && doc.brief.storeys >= 2 && !l2MatchesHouse && doc.outlines.l2.polygon_ft) {
    if (!polygonFullyInsidePolygon(doc.outlines.l2.polygon_ft, simplified)) {
      return doc
    }
  }

  const pushedBubbles = pushRoomsInsideEditedOutline(doc.bubbles, target, simplified, l2MatchesHouse)
  if (!pushedBubbles) {
    return doc
  }

  const pins = simplified.map((_, i) => i)
  const nextComp: OutlineComponent = {
    mode: 'adjusted',
    pinned_edges: pins,
    polygon_ft: simplified,
  }
  const nextOutlines = {
    ...doc.outlines,
    [target]: nextComp,
    ...(l2MatchesHouse
      ? {
          l2: {
            mode: 'adjusted' as const,
            pinned_edges: [...pins],
            polygon_ft: simplified.map(([x, y]) => [x, y] as PointFt),
          },
        }
      : {}),
  }

  const synced = syncBriefCountsAndArea({
    ...doc,
    bubbles: pushedBubbles,
    outlines: nextOutlines,
  })
  return opts?.skipMergeOutlines ? synced : mergeAdjustedOutlines(synced)
}

function candidateSideMove(
  poly: readonly PointFt[],
  edgeIndex: number,
  targetCoordFt: number,
): PointFt[] {
  const n = poly.length
  const i = ((edgeIndex % n) + n) % n
  const j = (i + 1) % n
  const [x1, y1] = poly[i]
  const [x2, y2] = poly[j]
  const next = poly.map(([x, y]) => [x, y] as PointFt)
  const v = snapHalfFt(targetCoordFt)
  if (Math.abs(x1 - x2) < 1e-3) {
    next[i] = [v, y1]
    next[j] = [v, y2]
  } else if (Math.abs(y1 - y2) < 1e-3) {
    next[i] = [x1, v]
    next[j] = [x2, v]
  }
  return next
}

/**
 * Check that every non-adjacent parallel wall whose span overlaps edge `edgeIndex` (or touches its span)
 * stays at least `minClearanceFt` (`12 ft`) away from edge `edgeIndex` so walls never squeeze past or pinch
 * another parallel wall closer than 12 ft.
 */
function hasParallelWallClearance(
  poly: readonly PointFt[],
  edgeIndex: number,
  minClearanceFt: number = MIN_OUTLINE_SIDE_FT,
): boolean {
  const n = poly.length
  const i = ((edgeIndex % n) + n) % n
  const a1 = poly[i]
  const a2 = poly[(i + 1) % n]
  const aVert = Math.abs(a1[0] - a2[0]) < 1e-3
  const aCoord = aVert ? a1[0] : a1[1]
  const aMin = Math.min(aVert ? a1[1] : a1[0], aVert ? a2[1] : a2[0])
  const aMax = Math.max(aVert ? a1[1] : a1[0], aVert ? a2[1] : a2[0])

  for (let k = 0; k < n; k++) {
    if (k === i || k === (i + 1) % n || k === (i - 1 + n) % n) continue
    const b1 = poly[k]
    const b2 = poly[(k + 1) % n]
    const bVert = Math.abs(b1[0] - b2[0]) < 1e-3
    if (bVert !== aVert) continue
    const bMin = Math.min(bVert ? b1[1] : b1[0], bVert ? b2[1] : b2[0])
    const bMax = Math.max(bVert ? b1[1] : b1[0], bVert ? b2[1] : b2[0])
    if (Math.min(aMax, bMax) > Math.max(aMin, bMin) + 1e-4) {
      const bCoord = bVert ? b1[0] : b1[1]
      if (Math.abs(aCoord - bCoord) < minClearanceFt - 1e-4) {
        return false
      }
    }
  }
  return true
}

/**
 * Point 2: Drag a side of the house/L2 outline to `targetCoordFt`.
 * Advances monotonically from `curCoord` toward `goalCoord` in 0.5-ft increments without jumping over
 * invalid states, clamping cleanly against the 12-ft minimum side/wall rule, winding sign, and room containment.
 */
export function dragOutlineSide(
  doc: ConceptBubblesDocV1,
  target: 'house' | 'l2',
  edgeIndex: number,
  targetCoordFt: number,
): ConceptBubblesDocV1 {
  const poly = doc.outlines[target].polygon_ft
  if (!poly || poly.length < 4) return doc
  const n = poly.length
  const i = ((edgeIndex % n) + n) % n
  const j = (i + 1) % n
  const isVert = Math.abs(poly[i][0] - poly[j][0]) < 1e-3
  const curCoord = snapHalfFt(isVert ? poly[i][0] : poly[i][1])
  const goalCoord = snapHalfFt(targetCoordFt)
  if (Math.abs(goalCoord - curCoord) < 1e-4) return doc

  const step = goalCoord > curCoord ? 0.5 : -0.5
  const totalSteps = Math.round(Math.abs(goalCoord - curCoord) * 2)
  let lastGoodDoc = doc
  let activePoly = poly

  for (let s = 1; s <= totalSteps; s++) {
    const c = snapHalfFt(curCoord + s * step)
    const cand = candidateSideMove(activePoly, i, c)
    if (!hasParallelWallClearance(cand, i, MIN_OUTLINE_SIDE_FT)) {
      break
    }
    const attempt = applyEditedOutlinePolygon(lastGoodDoc, target, cand, {
      preserveVertexCount: n,
      skipMergeOutlines: true,
    })
    if (attempt === lastGoodDoc) {
      break
    }
    lastGoodDoc = attempt
    activePoly = lastGoodDoc.outlines[target].polygon_ft ?? activePoly
    if (activePoly.length !== n) {
      break
    }
  }
  return lastGoodDoc === doc ? doc : mergeAdjustedOutlines(lastGoodDoc)
}

function candidateCornerMove(
  poly: readonly PointFt[],
  cornerIndex: number,
  targetXFt: number,
  targetYFt: number,
): PointFt[] {
  const n = poly.length
  const i = ((cornerIndex % n) + n) % n
  const prevIdx = (i - 1 + n) % n
  const nextIdx = (i + 1) % n
  const pPrev = poly[prevIdx]
  const pCur = poly[i]
  const pNext = poly[nextIdx]
  const tx = snapHalfFt(targetXFt)
  const ty = snapHalfFt(targetYFt)
  const out = poly.map(([x, y]) => [x, y] as PointFt)
  out[i] = [tx, ty]

  // Edge prev->cur: if vertical, prev shares X; if horizontal, prev shares Y
  if (Math.abs(pPrev[0] - pCur[0]) < 1e-3) {
    out[prevIdx] = [tx, pPrev[1]]
  } else {
    out[prevIdx] = [pPrev[0], ty]
  }
  // Edge cur->next: if vertical, next shares X; if horizontal, next shares Y
  if (Math.abs(pNext[0] - pCur[0]) < 1e-3) {
    out[nextIdx] = [tx, pNext[1]]
  } else {
    out[nextIdx] = [pNext[0], ty]
  }
  return out
}

/**
 * Point 2: Drag a corner of the house/L2 outline to `(targetXFt, targetYFt)`, moving its two adjacent sides
 * monotonically in 0.5-ft increments (decoupling X and Y per step so sliding past a clamped wall still advances
 * smoothly along the free axis) while keeping all corners at 90 degrees, all sides >= 12 ft, winding sign intact,
 * and all rooms inside.
 */
export function dragOutlineCorner(
  doc: ConceptBubblesDocV1,
  target: 'house' | 'l2',
  cornerIndex: number,
  targetXFt: number,
  targetYFt: number,
): ConceptBubblesDocV1 {
  const poly = doc.outlines[target].polygon_ft
  if (!poly || poly.length < 4) return doc
  const n = poly.length
  const i = ((cornerIndex % n) + n) % n
  const prevEdgeIdx = (i - 1 + n) % n
  const nextEdgeIdx = i
  const goalX = snapHalfFt(targetXFt)
  const goalY = snapHalfFt(targetYFt)

  let lastGoodDoc = doc
  let activePoly = poly
  let lastX = snapHalfFt(activePoly[i][0])
  let lastY = snapHalfFt(activePoly[i][1])

  const tryCornerStep = (nx: number, ny: number): ConceptBubblesDocV1 | null => {
    const cand = candidateCornerMove(activePoly, i, nx, ny)
    if (
      !hasParallelWallClearance(cand, prevEdgeIdx, MIN_OUTLINE_SIDE_FT) ||
      !hasParallelWallClearance(cand, nextEdgeIdx, MIN_OUTLINE_SIDE_FT)
    ) {
      return null
    }
    const attempt = applyEditedOutlinePolygon(lastGoodDoc, target, cand, {
      preserveVertexCount: n,
      skipMergeOutlines: true,
    })
    return attempt !== lastGoodDoc ? attempt : null
  }

  let xBlocked = Math.abs(goalX - lastX) < 1e-4
  let yBlocked = Math.abs(goalY - lastY) < 1e-4

  const maxIters =
    Math.ceil(Math.max(Math.abs(goalX - lastX), Math.abs(goalY - lastY)) * 2) + 4

  for (let iter = 0; iter < maxIters; iter++) {
    if (Math.abs(goalX - lastX) < 1e-4) xBlocked = true
    if (Math.abs(goalY - lastY) < 1e-4) yBlocked = true
    if (xBlocked && yBlocked) break

    const nextX = xBlocked ? lastX : snapHalfFt(lastX + (goalX > lastX ? 0.5 : -0.5))
    const nextY = yBlocked ? lastY : snapHalfFt(lastY + (goalY > lastY ? 0.5 : -0.5))

    let stepped: ConceptBubblesDocV1 | null = null
    if (!xBlocked && !yBlocked) {
      stepped = tryCornerStep(nextX, nextY)
      if (stepped) {
        lastGoodDoc = stepped
        activePoly = lastGoodDoc.outlines[target].polygon_ft ?? activePoly
        lastX = nextX
        lastY = nextY
        continue
      }
      const tryXOnly = tryCornerStep(nextX, lastY)
      if (tryXOnly) {
        lastGoodDoc = tryXOnly
        activePoly = lastGoodDoc.outlines[target].polygon_ft ?? activePoly
        lastX = nextX
        yBlocked = true
        continue
      }
      const tryYOnly = tryCornerStep(lastX, nextY)
      if (tryYOnly) {
        lastGoodDoc = tryYOnly
        activePoly = lastGoodDoc.outlines[target].polygon_ft ?? activePoly
        lastY = nextY
        xBlocked = true
        continue
      }
      break
    } else if (!xBlocked) {
      stepped = tryCornerStep(nextX, lastY)
      if (!stepped) break
      lastGoodDoc = stepped
      activePoly = lastGoodDoc.outlines[target].polygon_ft ?? activePoly
      lastX = nextX
    } else if (!yBlocked) {
      stepped = tryCornerStep(lastX, nextY)
      if (!stepped) break
      lastGoodDoc = stepped
      activePoly = lastGoodDoc.outlines[target].polygon_ft ?? activePoly
      lastY = nextY
    }
  }

  return lastGoodDoc === doc ? doc : mergeAdjustedOutlines(lastGoodDoc)
}

// ============================================================================
// Piece 2 (Point 9): Add (`+` on side midpoint dragged out/in to L, T, U) & Remove Corners (> 4 corners)
// ============================================================================

/**
 * Split edge `edgeIndex` by dragging its `+` handle away from the side by `targetCoordFt`:
 * - Dragging near one end of the side (< 12 ft from a corner, or past the middle toward one corner
 *   when the side is < 36 ft) turns the side into 3 sides (an **L** step of 2 new corners), provided
 *   the side is >= 24 ft (12 + 12) and the step depth is >= 12 ft.
 * - Dragging from the middle of a long side (>= 36 ft = 12 + 12 + 12) pulls out or recesses a centered
 *   12+ ft middle bay, turning the outline into a **T** (outward) or **U** (inward) shape (4 new corners),
 *   or an **L** step when `alongCoordFt` is dragged closer to either corner.
 */
export function splitOutlineSideByDrag(
  doc: ConceptBubblesDocV1,
  target: 'house' | 'l2',
  edgeIndex: number,
  dragPointFt: PointFt,
  opts?: { shape?: 'auto' | 'L' | 'TU' },
): ConceptBubblesDocV1 {
  const poly = doc.outlines[target].polygon_ft
  if (!poly || poly.length < 4) return doc
  const n = poly.length
  const i = ((edgeIndex % n) + n) % n
  const j = (i + 1) % n
  const p1 = poly[i]
  const p2 = poly[j]
  const isVert = Math.abs(p1[0] - p2[0]) < 1e-3
  const edgeCoord = isVert ? p1[0] : p1[1]
  const targetCoord = snapHalfFt(isVert ? dragPointFt[0] : dragPointFt[1])
  const delta = snapHalfFt(targetCoord - edgeCoord)
  if (Math.abs(delta) < MIN_OUTLINE_SIDE_FT) {
    return doc
  }

  const s1 = isVert ? p1[1] : p1[0]
  const s2 = isVert ? p2[1] : p2[0]
  const dir = s2 >= s1 ? 1 : -1
  const len = Math.abs(s2 - s1)
  if (len < MIN_OUTLINE_SIDE_FT * 2 - 1e-4) {
    return doc
  }

  const dragAlong = snapHalfFt(isVert ? dragPointFt[1] : dragPointFt[0])
  const distFromP1 = Math.max(0, Math.min(len, (dragAlong - s1) * dir))
  const wantShape = opts?.shape ?? 'auto'

  const makePt = (along: number, perp: number): PointFt =>
    isVert ? [snapHalfFt(perp), snapHalfFt(along)] : [snapHalfFt(along), snapHalfFt(perp)]

  const candidates: PointFt[][] = []

  // T / U candidate (middle bay pulled out or pushed in) when side >= 36 ft (12 + 12 + 12)
  if (len >= MIN_OUTLINE_SIDE_FT * 3 - 1e-4 && wantShape !== 'L') {
    const nearMiddle =
      wantShape === 'TU' ||
      (distFromP1 >= MIN_OUTLINE_SIDE_FT && distFromP1 <= len - MIN_OUTLINE_SIDE_FT && Math.abs(distFromP1 - len * 0.5) <= len * 0.18)
    if (nearMiddle) {
      const bayWidth = snapHalfFt(Math.max(MIN_OUTLINE_SIDE_FT, Math.min(len - 2 * MIN_OUTLINE_SIDE_FT, Math.round((len / 3) * 2) * 0.5)))
      const offset1 = snapHalfFt(
        Math.max(MIN_OUTLINE_SIDE_FT, Math.min(len - MIN_OUTLINE_SIDE_FT - bayWidth, distFromP1 - bayWidth * 0.5)),
      )
      const a1 = s1 + dir * offset1
      const a2 = a1 + dir * bayWidth
      const nextPoly: PointFt[] = [
        ...poly.slice(0, i + 1),
        makePt(a1, edgeCoord),
        makePt(a1, edgeCoord + delta),
        makePt(a2, edgeCoord + delta),
        makePt(a2, edgeCoord),
        ...poly.slice(i + 1),
      ]
      candidates.push(nextPoly)
    }
  }

  // L candidate: split edge at breakAlong (clamped >= 12 ft from both ends) and step one half to edgeCoord + delta
  if (wantShape !== 'TU') {
    const clampedDist = snapHalfFt(
      Math.max(MIN_OUTLINE_SIDE_FT, Math.min(len - MIN_OUTLINE_SIDE_FT, Math.abs(distFromP1 - len * 0.5) < 1 ? len * 0.5 : distFromP1)),
    )
    const breakAlong = s1 + dir * clampedDist
    const moveSecondHalf = distFromP1 >= len * 0.5

    const buildLCand = (secondHalf: boolean): PointFt[] => {
      if (secondHalf) {
        // p1 -> (breakAlong, edgeCoord) -> (breakAlong, edgeCoord+delta) -> (s2, edgeCoord+delta) [replaces p2]
        const copy = poly.map(([x, y]) => [x, y] as PointFt)
        copy[j] = makePt(s2, edgeCoord + delta)
        return [
          ...copy.slice(0, i + 1),
          makePt(breakAlong, edgeCoord),
          makePt(breakAlong, edgeCoord + delta),
          ...copy.slice(i + 1),
        ]
      }
      // [replaces p1 with (s1, edgeCoord+delta)] -> (breakAlong, edgeCoord+delta) -> (breakAlong, edgeCoord) -> p2
      const copy = poly.map(([x, y]) => [x, y] as PointFt)
      copy[i] = makePt(s1, edgeCoord + delta)
      return [
        ...copy.slice(0, i + 1),
        makePt(breakAlong, edgeCoord + delta),
        makePt(breakAlong, edgeCoord),
        ...copy.slice(i + 1),
      ]
    }

    candidates.push(buildLCand(moveSecondHalf))
    candidates.push(buildLCand(!moveSecondHalf))
  }

  for (const cand of candidates) {
    const res = applyEditedOutlinePolygon(doc, target, cand)
    if (res !== doc) return res
  }
  return doc
}

/**
 * Piece 2 (Point 9): Remove a corner when the outline has > 4 corners, keeping all remaining corners at 90 degrees.
 */
export function canRemoveOutlineCorner(
  doc: ConceptBubblesDocV1,
  target: 'house' | 'l2',
  cornerIndex: number,
): boolean {
  const poly = doc.outlines[target].polygon_ft
  if (!poly || poly.length <= 4) return false
  return removeOutlineCorner(doc, target, cornerIndex) !== doc
}

export function removeOutlineCorner(
  doc: ConceptBubblesDocV1,
  target: 'house' | 'l2',
  cornerIndex: number,
): ConceptBubblesDocV1 {
  const poly = doc.outlines[target].polygon_ft
  if (!poly || poly.length <= 4) return doc
  const n = poly.length
  const i = ((cornerIndex % n) + n) % n
  const prevIdx = (i - 1 + n) % n
  const nextIdx = (i + 1) % n
  const pPrev = poly[prevIdx]
  const pCur = poly[i]
  const pNext = poly[nextIdx]

  // Try snapping corner i to collapse edge (prev->cur) or edge (cur->next), or replacing the L-notch (prev, cur, next) with its opposite orthogonal corner
  const oppositeCorner: PointFt =
    Math.abs(pPrev[0] - pCur[0]) < 1e-3 ? [pNext[0], pPrev[1]] : [pPrev[0], pNext[1]]

  const withoutTriplet = poly.filter((_, idx) => idx !== prevIdx && idx !== i && idx !== nextIdx)
  const insertAt = Math.min(prevIdx, i, nextIdx)
  const flippedNotch: PointFt[] =
    (prevIdx === n - 1 && i === 0) || (i === n - 1 && nextIdx === 0)
      ? [oppositeCorner, ...withoutTriplet]
      : [...withoutTriplet.slice(0, insertAt), oppositeCorner, ...withoutTriplet.slice(insertAt)]

  const candidates: PointFt[][] = [
    flippedNotch,
    candidateCornerMove(poly, i, pPrev[0], pPrev[1]),
    candidateCornerMove(poly, i, pNext[0], pNext[1]),
  ]

  for (const cand of candidates) {
    const simplified = simplifyOrthogonalPolygon(cand)
    if (simplified.length >= n) continue
    const res = applyEditedOutlinePolygon(doc, target, simplified)
    if (res !== doc) return res
  }
  return doc
}

// ============================================================================
// Point 3: Hallway Drawer Tool (direction + length from drag, width = 4 ft)
// ============================================================================

export interface HallwayDrawGeometry {
  axis: 'X' | 'Y'
  cx_ft: number
  cy_ft: number
  width_ft: number
  length_ft: number
  area_sf: number
  rect_ft: [number, number, number, number]
}

export function computeHallwayFromDrag(
  startFt: PointFt,
  endFt: PointFt,
): HallwayDrawGeometry {
  const dx = endFt[0] - startFt[0]
  const dy = endFt[1] - startFt[1]
  const axis: 'X' | 'Y' = Math.abs(dx) >= Math.abs(dy) ? 'X' : 'Y'
  const rawSpan = axis === 'X' ? Math.abs(dx) : Math.abs(dy)
  const lengthFt = Math.max(MIN_HALLWAY_LENGTH_FT, snapHalfFt(rawSpan))
  const widthFt = HALLWAY_WIDTH_FT

  let x0: number
  let y0: number
  let w: number
  let d: number
  if (axis === 'X') {
    const dir = dx >= 0 ? 1 : -1
    const sx = snapHalfFt(startFt[0])
    const ex = snapHalfFt(sx + dir * lengthFt)
    x0 = Math.min(sx, ex)
    y0 = snapHalfFt(startFt[1] - widthFt * 0.5)
    w = lengthFt
    d = widthFt
  } else {
    const dir = dy >= 0 ? 1 : -1
    const sy = snapHalfFt(startFt[1])
    const ey = snapHalfFt(sy + dir * lengthFt)
    x0 = snapHalfFt(startFt[0] - widthFt * 0.5)
    y0 = Math.min(sy, ey)
    w = widthFt
    d = lengthFt
  }

  return {
    axis,
    cx_ft: snapHalfFt(x0 + w * 0.5),
    cy_ft: snapHalfFt(y0 + d * 0.5),
    width_ft: widthFt,
    length_ft: lengthFt,
    area_sf: Math.max(MIN_HALLWAY_AREA_SF, Math.round(w * d)),
    rect_ft: [x0, y0, w, d],
  }
}

export function addDrawnHallwayToDoc(
  doc: ConceptBubblesDocV1,
  startFt: PointFt,
  endFt: PointFt,
  storey: 'L1' | 'L2',
  seqId?: string | number,
): { ok: true; doc: ConceptBubblesDocV1; bubble: BubbleItem } | { ok: false; doc: ConceptBubblesDocV1; message: string } {
  const geom = computeHallwayFromDrag(startFt, endFt)
  const targetOutline =
    storey === 'L2' && doc.outlines.l2.polygon_ft && doc.outlines.l2.polygon_ft.length >= 4
      ? doc.outlines.l2.polygon_ft
      : doc.outlines.house.polygon_ft

  const r = bubbleRadiusFt(geom.area_sf)
  let cx = geom.cx_ft
  let cy = geom.cy_ft
  if (targetOutline && targetOutline.length >= 4) {
    const clamped = clampCircleInsidePolygon(cx, cy, r, targetOutline)
    if (!clamped) {
      return { ok: false, doc, message: ROOM_DOES_NOT_FIT_NOTICE('Hallway') }
    }
    cx = clamped[0]
    cy = clamped[1]
  }

  const existingHalls = doc.bubbles.filter((b) => b.kind === 'hall').length
  const id = seqId != null ? `b_hall_${seqId}` : `b_hall_${existingHalls + 1}_${doc.bubbles.length + 1}`
  const bubble = makeBubble({
    id,
    name: existingHalls === 0 ? 'Hallway' : `Hallway ${existingHalls + 1}`,
    kind: 'hall',
    storey,
    cx_ft: cx,
    cy_ft: cy,
    area_sf: Math.max(MIN_HALLWAY_AREA_SF, geom.area_sf),
    placement_rank: 4,
  })

  const nextDoc = mergeAdjustedOutlines(
    syncBriefCountsAndArea({
      ...doc,
      bubbles: [...doc.bubbles, bubble],
    }),
  )
  return { ok: true, doc: nextDoc, bubble }
}

// ============================================================================
// Point 4: Palette Room Items & Drag-Drop Placement Inside Outline
// ============================================================================

export interface PaletteRoomChip {
  label: string
  kind: BubbleRoomKind
  area_sf: number
  ceiling?: 'flat' | 'vaulted'
  notes?: string[]
  bays?: number
}

export const PALETTE_ROOM_CHIPS: ReadonlyArray<PaletteRoomChip> = [
  { label: 'Great Room', kind: 'great_room', area_sf: 380, ceiling: 'vaulted', notes: ['one open space'] },
  { label: 'Kitchen', kind: 'kitchen', area_sf: 180, notes: ['kitchen island'] },
  { label: 'Dining', kind: 'dining', area_sf: 150 },
  { label: 'Primary Bed', kind: 'primary_bed', area_sf: 240 },
  { label: 'Bedroom', kind: 'bed', area_sf: 145 },
  { label: 'Bath', kind: 'bath', area_sf: 65 },
  { label: 'Powder Bath', kind: 'half_bath', area_sf: 35 },
  { label: 'Closet', kind: 'closet', area_sf: 55 },
  { label: 'Mud / Laundry', kind: 'laundry', area_sf: 70 },
  { label: 'Pantry', kind: 'pantry', area_sf: 45 },
  { label: 'Foyer', kind: 'foyer', area_sf: 60 },
  { label: 'Office', kind: 'office', area_sf: 130 },
  { label: 'Bonus Room', kind: 'bonus', area_sf: 220 },
  { label: 'Garage', kind: 'garage', area_sf: 480, bays: 2 },
  { label: 'Shop', kind: 'shop', area_sf: 600 },
]

export function dropPaletteRoomOnMap(
  doc: ConceptBubblesDocV1,
  item: PaletteRoomChip,
  dropFt: PointFt,
  activeStorey: 'L1' | 'L2' = 'L1',
  seqId?: string | number,
): { ok: true; doc: ConceptBubblesDocV1; bubble: BubbleItem } | { ok: false; doc: ConceptBubblesDocV1; message: string } {
  const isUncond = UNCONDITIONED_KINDS.has(item.kind)
  const targetStorey: 'L1' | 'L2' = isUncond ? 'L1' : (activeStorey ?? 'L1')
  const targetOutline =
    targetStorey === 'L2' && doc.outlines.l2.polygon_ft && doc.outlines.l2.polygon_ft.length >= 4
      ? doc.outlines.l2.polygon_ft
      : doc.outlines.house.polygon_ft

  const r = bubbleRadiusFt(item.area_sf)
  let cx = snapHalfFt(dropFt[0])
  let cy = snapHalfFt(dropFt[1])

  if (targetOutline && targetOutline.length >= 4) {
    const clamped = clampCircleInsidePolygon(cx, cy, r, targetOutline)
    if (!clamped) {
      return {
        ok: false,
        doc,
        message: ROOM_DOES_NOT_FIT_NOTICE(item.label),
      }
    }
    cx = clamped[0]
    cy = clamped[1]
  }

  // Avoid exact center-on-center drop (< 0.35 * min(ra, rb)) with an existing room on the same storey
  const sameStorey = doc.bubbles.filter((b) => b.storey === targetStorey)
  const collides = (x: number, y: number) =>
    sameStorey.some((ob) => Math.hypot(x - ob.cx_ft, y - ob.cy_ft) < 0.4 * Math.min(r, bubbleRadiusFt(ob.area_sf)))
  if (collides(cx, cy) && targetOutline && targetOutline.length >= 4) {
    let nudged: PointFt | null = null
    for (let rad = 2; rad <= 30 && !nudged; rad += 2) {
      for (const [ox, oy] of [
        [rad, 0],
        [-rad, 0],
        [0, rad],
        [0, -rad],
        [rad, rad],
        [-rad, rad],
        [rad, -rad],
        [-rad, -rad],
      ] as const) {
        const cand = clampCircleInsidePolygon(cx + ox, cy + oy, r, targetOutline)
        if (cand && !collides(cand[0], cand[1])) {
          nudged = cand
          break
        }
      }
    }
    if (nudged) {
      cx = nudged[0]
      cy = nudged[1]
    }
  }

  const sameKindCount = doc.bubbles.filter((b) => b.kind === item.kind).length
  const name =
    item.kind === 'bed'
      ? `Bedroom ${doc.bubbles.filter((b) => b.kind === 'primary_bed' || b.kind === 'bed').length + 1}`
      : sameKindCount === 0
        ? item.label
        : `${item.label} ${sameKindCount + 1}`
  const id = seqId != null ? `b_${item.kind}_${seqId}` : `b_${item.kind}_${doc.bubbles.length + 1}`

  const bubble = makeBubble({
    id,
    name,
    kind: item.kind,
    storey: targetStorey,
    cx_ft: cx,
    cy_ft: cy,
    area_sf: item.area_sf,
    ceiling: item.ceiling ?? 'flat',
    notes: item.notes ? [...item.notes] : [],
    parking:
      item.kind === 'garage' || item.kind === 'carport'
        ? {
            type: item.kind,
            bays: item.bays ?? 2,
            door_face: doc.directions.driveway,
            door_look: 'dark_panel_top_lites',
          }
        : null,
  })

  // Note: If the user drops a conditioned room inside a closed hand-adjusted outline, keep the user's outline!
  // If they drop a garage/carport inside the house outline, keep the house outline intact (separate garage only when outside).
  const nextWithBubble = suggestDefaultGlassNotes(
    syncBriefCountsAndArea({
      ...doc,
      bubbles: [...doc.bubbles, bubble],
    }),
  )
  const nextDoc = mergeAdjustedOutlines(nextWithBubble)
  return { ok: true, doc: nextDoc, bubble }
}

// ============================================================================
// Point 5: Concept Readiness Checklist (plain words, tick or cross)
// ============================================================================

export interface ConceptReadinessItem {
  key: string
  ok: boolean
  label: string
}

export interface ConceptReadinessSummary {
  ready: boolean
  items: ConceptReadinessItem[]
}

/**
 * Evaluate in pure deterministic client math whether `doc` holds everything the engine needs
 * (`assert_valid_bubbles_doc`, `_preflight_non_assumed_and_overlaps`, `validate_outline_conflicts`,
 * `bubbles_to_concept`, and `concept_layout.py` hallway/stair/wet-stack rules).
 */
export function evaluateConceptReadiness(
  doc: ConceptBubblesDocV1,
  extraRefusals: readonly BubbleRefusal[] = [],
): ConceptReadinessSummary {
  const items: ConceptReadinessItem[] = []
  const interiorBubbles = doc.bubbles.filter((b) => (b.kind as string) !== 'porch')
  const condBubbles = interiorBubbles.filter((b) => !UNCONDITIONED_KINDS.has(b.kind))

  // 1. Living space & kitchen
  const hasLiving = condBubbles.some((b) => b.kind === 'great_room' || b.kind === 'living')
  const hasKitchen = condBubbles.some((b) => b.kind === 'kitchen')
  items.push({
    key: 'living_and_kitchen',
    ok: hasLiving && hasKitchen,
    label:
      hasLiving && hasKitchen
        ? 'Great room and kitchen placed'
        : !hasLiving && !hasKitchen
          ? 'Add a great room and a kitchen'
          : !hasLiving
            ? 'Add a great room (or living room)'
            : 'Add a kitchen',
  })

  // 2. Bedroom
  const bedCount = condBubbles.filter((b) => b.kind === 'primary_bed' || b.kind === 'bed').length
  items.push({
    key: 'bedroom',
    ok: bedCount >= 1,
    label: bedCount >= 1 ? `${bedCount} ${bedCount === 1 ? 'bedroom' : 'bedrooms'} placed` : 'Add at least one bedroom',
  })

  // 3. Full bathroom
  const bathCount =
    condBubbles.filter((b) => b.kind === 'bath').length +
    doc.unplaced_baths.filter((u) => u.kind === 'bath').length
  items.push({
    key: 'bathroom',
    ok: bathCount >= 1,
    label: bathCount >= 1 ? `${bathCount} full ${bathCount === 1 ? 'bathroom' : 'bathrooms'} placed` : 'Add at least one full bathroom',
  })

  // 4. Hallway >= 4 ft on every storey that has a bedroom or bathroom
  const storeysList: Array<'L1' | 'L2'> = doc.brief.storeys >= 2 ? ['L1', 'L2'] : ['L1']
  const storeysMissingHall: string[] = []
  for (const st of storeysList) {
    const hasBedOrBath =
      condBubbles.some(
        (b) =>
          b.storey === st &&
          (b.kind === 'primary_bed' || b.kind === 'bed' || b.kind === 'bath' || b.kind === 'half_bath'),
      ) || doc.unplaced_baths.some((u) => u.storey === st)
    if (!hasBedOrBath) continue
    const hasValidHall = condBubbles.some(
      (b) => b.storey === st && b.kind === 'hall' && Number(b.area_sf) >= MIN_HALLWAY_AREA_SF - 1e-3,
    )
    if (!hasValidHall) {
      storeysMissingHall.push(st === 'L1' ? 'Level 1' : 'Level 2')
    }
  }
  items.push({
    key: 'hallway',
    ok: storeysMissingHall.length === 0 && (bedCount >= 1 || bathCount >= 1),
    label:
      storeysMissingHall.length > 0
        ? `Draw a 4 ft hallway on ${storeysMissingHall.join(' and ')}`
        : bedCount >= 1 || bathCount >= 1
          ? '4 ft hallway drawn for bedrooms and bathrooms'
          : 'Draw a 4 ft hallway for bedrooms and bathrooms',
  })

  // 5. Roof pitch explicitly given (never blank for non-flat roofs or covered patios)
  const missingMainPitch = (doc.roof || []).some(
    (rf) => rf.type !== 'flat' && (rf.pitch_in_12 == null || !Number.isFinite(Number(rf.pitch_in_12)) || Number(rf.pitch_in_12) <= 0),
  )
  const missingPatioPitch = (doc.outlines.patios || []).some(
    (pt) =>
      pt.roof_type != null &&
      pt.roof_type !== 'flat' &&
      (pt.pitch_in_12 == null || !Number.isFinite(Number(pt.pitch_in_12)) || Number(pt.pitch_in_12) <= 0),
  )
  const pitchOk = (doc.roof?.length ?? 0) > 0 && !missingMainPitch && !missingPatioPitch
  items.push({
    key: 'roof_pitch',
    ok: pitchOk,
    label: pitchOk ? 'Roof pitch entered' : 'Enter a roof pitch (for example 6:12)',
  })

  // 6. Outline shape & room fit (90-degree corners, >= 12 ft sides, no center-on-center overlap, rooms match closed outline within ±15% or unpinned)
  const housePoly = doc.outlines.house.polygon_ft
  const outlineGeomOk = Boolean(housePoly && housePoly.length >= 4 && isValidOrthogonalOutline(housePoly, MIN_OUTLINE_SIDE_FT))
  let overlapMsg: string | null = null
  for (const st of storeysList) {
    const stBs = interiorBubbles.filter((b) => b.storey === st)
    for (let i = 0; i < stBs.length && !overlapMsg; i++) {
      for (let j = i + 1; j < stBs.length; j++) {
        const ra = bubbleRadiusFt(stBs[i].area_sf)
        const rb = bubbleRadiusFt(stBs[j].area_sf)
        const dist = Math.hypot(stBs[i].cx_ft - stBs[j].cx_ft, stBs[i].cy_ft - stBs[j].cy_ft)
        if (dist < 0.35 * Math.min(ra, rb)) {
          overlapMsg = `Separate overlapping rooms (${stBs[i].name} and ${stBs[j].name})`
          break
        }
      }
    }
  }
  const clientConflicts = extraRefusals.filter((r) => r.code.startsWith('outline_'))
  const fitOk = outlineGeomOk && !overlapMsg && clientConflicts.length === 0 && interiorBubbles.length > 0
  let fitLabel = 'Rooms fit the house outline'
  if (!outlineGeomOk) {
    fitLabel = 'House outline needs 90-degree corners and sides at least 12 ft'
  } else if (overlapMsg) {
    fitLabel = overlapMsg
  } else if (clientConflicts.length > 0) {
    const c0 = clientConflicts[0]
    if (c0.code === 'outline_area_mismatch') {
      fitLabel = 'Match room sizes to the house outline (within 15%) or re-fit an edge'
    } else {
      fitLabel = c0.message
    }
  } else if (interiorBubbles.length === 0) {
    fitLabel = 'Drag rooms inside the house outline'
  }
  items.push({
    key: 'outline_and_fit',
    ok: fitOk,
    label: fitLabel,
  })

  // 7. Locked Target Living SF within ±5% (only shown when user locked Asked Target SF)
  if (doc.brief.target_living_sf_locked) {
    const condSf =
      condBubbles.reduce((s, b) => s + b.area_sf, 0) +
      doc.unplaced_baths.reduce((s, u) => s + u.area_sf, 0) +
      (doc.auto_guest_closets ? condBubbles.filter((b) => b.kind === 'bed').length * 15 : 0)
    const targetSf = Math.max(1, Number(doc.brief.target_living_sf) || 1)
    const within5 = Math.abs(condSf - targetSf) <= 0.05 * targetSf + 1e-6
    items.push({
      key: 'locked_target_sf',
      ok: within5,
      label: within5
        ? `Living area (${Math.round(condSf)} SF) matches locked target (${Math.round(targetSf)} SF)`
        : `Match living area (${Math.round(condSf)} SF) to locked target (${Math.round(targetSf)} SF, ±5%) or switch target to Auto`,
    })
  }

  // 8. Two-storey checks (only when storeys === 2)
  if (doc.brief.storeys >= 2) {
    const hasStairL1 = interiorBubbles.some((b) => b.storey === 'L1' && b.kind === 'stair')
    const hasStairL2 = interiorBubbles.some((b) => b.storey === 'L2' && b.kind === 'stair')
    items.push({
      key: 'two_storey_stair',
      ok: hasStairL1 && hasStairL2,
      label:
        hasStairL1 && hasStairL2
          ? 'Stair placed on Level 1 and Level 2'
          : 'Add a stair on both Level 1 and Level 2',
    })

    const l1Wets = interiorBubbles.filter((b) => b.storey === 'L1' && WET_ROOM_KINDS.has(b.kind))
    const l2Wets = interiorBubbles.filter((b) => b.storey === 'L2' && WET_ROOM_KINDS.has(b.kind))
    let wetStackOk = true
    let badWetName = ''
    for (const w2 of l2Wets) {
      if (l1Wets.length === 0) {
        wetStackOk = false
        badWetName = w2.name
        break
      }
      const r2 = bubbleRadiusFt(w2.area_sf)
      const nearEnough = l1Wets.some((w1) => {
        const r1 = bubbleRadiusFt(w1.area_sf)
        return Math.hypot(w2.cx_ft - w1.cx_ft, w2.cy_ft - w1.cy_ft) <= r1 + r2 + 8.0
      })
      if (!nearEnough) {
        wetStackOk = false
        badWetName = w2.name
        break
      }
    }
    if (l2Wets.length > 0) {
      items.push({
        key: 'two_storey_wet_stack',
        ok: wetStackOk,
        label: wetStackOk
          ? 'Level 2 bathrooms/laundry stack near Level 1 plumbing'
          : `Move ${badWetName} over Level 1 plumbing (within 8 ft)`,
      })
    }
  }

  return {
    ready: items.every((it) => it.ok),
    items,
  }
}
