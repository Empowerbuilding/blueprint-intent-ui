// Pure client-safe address validation and site-editor bootstrap helpers for Layout Bubbles (ORDER sitelot1).
// Matches the exact address rules of src/lib/site-info.ts and src/app/api/projects/[id]/site-editor/repull/route.ts
// without importing server-only Node modules into client components.

import { bubbleRadiusFt, polygonBounds } from '@/lib/concept-bubbles/model'
import type { CardinalSide, ConceptBubblesDocV1, PointFt } from '@/lib/concept-bubbles/types'
import { siteEditorMessage } from '@/lib/site-editor-messages'
import type { SiteEditorBootstrap } from '@/lib/site-editor/types'

export interface LotAddressFields {
  street: string
  city: string
  state: string
  zip: string
}

const ADDRESS_LIMITS: Record<keyof LotAddressFields, { label: string; max: number }> = {
  street: { label: 'Street address', max: 200 },
  city: { label: 'City', max: 120 },
  state: { label: 'State', max: 40 },
  zip: { label: 'ZIP code', max: 20 },
}

const SESSION_LOOKUP_PREFIX = 'intent_site_lookup:'

function cleanText(v: unknown): string {
  return typeof v === 'string'
    ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
    : ''
}

export function normalizeLotAddressFields(
  input: unknown,
): { ok: true; value: LotAddressFields } | { ok: false; error: string; code?: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, code: 'bad_request', error: 'Address body must be a JSON object.' }
  }
  const src = input as Record<string, unknown>
  const out: LotAddressFields = {
    street: cleanText(src.street),
    city: cleanText(src.city),
    state: cleanText(src.state),
    zip: cleanText(src.zip),
  }
  for (const key of Object.keys(ADDRESS_LIMITS) as (keyof LotAddressFields)[]) {
    const { label, max } = ADDRESS_LIMITS[key]
    if (out[key].length > max) {
      return { ok: false, error: `${label} must be ${max} characters or fewer.` }
    }
  }
  if (out.zip && !/^[A-Za-z0-9 -]{2,20}$/.test(out.zip)) {
    return {
      ok: false,
      error: 'ZIP code may contain only letters, digits, spaces and hyphens.',
    }
  }
  return { ok: true, value: out }
}

export function isCompleteLotAddressFields(
  addr: Partial<LotAddressFields> | null | undefined,
): addr is LotAddressFields {
  if (!addr) return false
  return Boolean(
    cleanText(addr.street) &&
      cleanText(addr.city) &&
      cleanText(addr.state) &&
      cleanText(addr.zip),
  )
}

export function validateLotAddressForLookup(
  input: unknown,
): { ok: true; value: LotAddressFields } | { ok: false; error: string; code?: string } {
  const norm = normalizeLotAddressFields(input)
  if (!norm.ok) return norm
  if (!isCompleteLotAddressFields(norm.value)) {
    return {
      ok: false,
      code: 'incomplete_address',
      error: siteEditorMessage('incomplete_address'),
    }
  }
  return norm
}

export function formatLotAddressFields(addr: Partial<LotAddressFields> | null | undefined): string {
  if (!addr) return ''
  const street = cleanText(addr.street)
  const city = cleanText(addr.city)
  const state = cleanText(addr.state)
  const zip = cleanText(addr.zip)
  const stateZip = [state, zip].filter(Boolean).join(' ')
  const locality = [city, stateZip].filter(Boolean).join(', ')
  return [street, locality].filter(Boolean).join(', ')
}

export function extractSiteAddressRecord(source: unknown): {
  present: boolean
  address: LotAddressFields
  formatted: string
  complete: boolean
} {
  const empty: LotAddressFields = { street: '', city: '', state: '', zip: '' }
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return { present: false, address: empty, formatted: '', complete: false }
  }
  const rec = source as { site_info?: unknown; address?: unknown }
  const infoObj =
    rec.site_info && typeof rec.site_info === 'object' && !Array.isArray(rec.site_info)
      ? (rec.site_info as { address?: unknown })
      : rec
  if (!infoObj.address || typeof infoObj.address !== 'object' || Array.isArray(infoObj.address)) {
    return { present: false, address: empty, formatted: '', complete: false }
  }
  const raw = infoObj.address as Record<string, unknown>
  const address: LotAddressFields = {
    street: cleanText(raw.street),
    city: cleanText(raw.city),
    state: cleanText(raw.state),
    zip: cleanText(raw.zip),
  }
  const formatted = cleanText(raw.formatted) || formatLotAddressFields(address)
  return {
    present: true,
    address,
    formatted,
    complete: isCompleteLotAddressFields(address),
  }
}

export function hasRealPulledParcel(bootstrap: SiteEditorBootstrap | null | undefined): boolean {
  if (!bootstrap || typeof bootstrap !== 'object') return false
  const pp = bootstrap.parcel_pull
  if (pp && typeof pp === 'object' && !Array.isArray(pp)) {
    const rec = pp as Record<string, unknown>
    const inner =
      rec.parcel && typeof rec.parcel === 'object' && !Array.isArray(rec.parcel)
        ? (rec.parcel as Record<string, unknown>)
        : rec
    if (Array.isArray(inner.vertices_ft) && inner.vertices_ft.length >= 3) return true
  }
  return false
}

export function resolveProjectAddressPresence(
  siteEditorPayload: unknown,
  siteInfoPayload: unknown,
): {
  hasAddress: boolean
  unmockedStub: boolean
  address: LotAddressFields
} {
  const fromInfo = extractSiteAddressRecord(siteInfoPayload)
  const fromEditor = extractSiteAddressRecord(siteEditorPayload)
  const pickedAddress = fromInfo.present ? fromInfo.address : fromEditor.address

  const editorObj =
    siteEditorPayload && typeof siteEditorPayload === 'object' && !Array.isArray(siteEditorPayload)
      ? (siteEditorPayload as SiteEditorBootstrap & Record<string, unknown>)
      : null

  const editorHasBool = Boolean(editorObj && typeof editorObj.has_address === 'boolean')
  const editorHasLot = Boolean(
    editorObj && (editorObj.has_address === true || hasRealPulledParcel(editorObj)),
  )

  if (editorHasLot || fromInfo.complete || fromEditor.complete) {
    return { hasAddress: true, unmockedStub: false, address: pickedAddress }
  }
  if (editorHasBool || fromInfo.present || fromEditor.present) {
    return { hasAddress: false, unmockedStub: false, address: pickedAddress }
  }
  return { hasAddress: true, unmockedStub: true, address: pickedAddress }
}

export function cacheLotLookupInSession(
  projectId: string,
  addr: LotAddressFields,
  patch: Record<string, unknown>,
): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return
    const key = `${SESSION_LOOKUP_PREFIX}${projectId}::${addr.street.toLowerCase()}|${addr.city.toLowerCase()}|${addr.state.toLowerCase()}|${addr.zip.toLowerCase()}`
    window.sessionStorage.setItem(key, JSON.stringify({ ok: true, bootstrapPatch: patch }))
  } catch {
    // ignore sessionStorage restrictions
  }
}

export function mergeRepullIntoBootstrap(
  base: SiteEditorBootstrap | null | undefined,
  patch: Record<string, unknown>,
): SiteEditorBootstrap {
  const safeBase: SiteEditorBootstrap = base ?? { ok: true, has_address: false }
  const repullPlan =
    patch.site_plan && typeof patch.site_plan === 'object' && !Array.isArray(patch.site_plan)
      ? (patch.site_plan as Record<string, unknown>)
      : null
  const repullParcelPull =
    patch.parcel_pull && typeof patch.parcel_pull === 'object' && !Array.isArray(patch.parcel_pull)
      ? (patch.parcel_pull as Record<string, unknown>)
      : null
  const pulledParcel =
    repullParcelPull &&
    typeof repullParcelPull.parcel === 'object' &&
    repullParcelPull.parcel !== null &&
    !Array.isArray(repullParcelPull.parcel)
      ? (repullParcelPull.parcel as Record<string, unknown>)
      : repullParcelPull && Array.isArray(repullParcelPull.vertices_ft)
        ? repullParcelPull
        : null

  let nextSitePlan: SiteEditorBootstrap['site_plan'] =
    (repullPlan as SiteEditorBootstrap['site_plan']) ?? safeBase.site_plan ?? null
  if (!repullPlan && pulledParcel) {
    const prevPlan =
      safeBase.site_plan && typeof safeBase.site_plan === 'object'
        ? (safeBase.site_plan as Record<string, unknown>)
        : {}
    const prevParcel =
      prevPlan.parcel && typeof prevPlan.parcel === 'object'
        ? (prevPlan.parcel as Record<string, unknown>)
        : {}
    const nextOrigin =
      (Array.isArray(pulledParcel.origin_latlng) ? pulledParcel.origin_latlng : null) ??
      (repullParcelPull && Array.isArray(repullParcelPull.origin_latlng)
        ? repullParcelPull.origin_latlng
        : null) ??
      prevParcel.origin_latlng
    nextSitePlan = {
      ...prevPlan,
      source: String(pulledParcel.source ?? repullParcelPull?.source ?? 'realie'),
      parcel: {
        ...prevParcel,
        ...pulledParcel,
        ...(nextOrigin ? { origin_latlng: nextOrigin } : {}),
        origin_synthetic: false,
      },
    } as unknown as SiteEditorBootstrap['site_plan']
  }

  return {
    ...safeBase,
    ...patch,
    ok: true,
    has_address: true,
    banner: null,
    mapbox_token:
      typeof patch.mapbox_token === 'string' && patch.mapbox_token
        ? patch.mapbox_token
        : (safeBase.mapbox_token ?? null),
    locks_status:
      patch.locks_status !== undefined
        ? (patch.locks_status as SiteEditorBootstrap['locks_status'])
        : safeBase.locks_status,
    site_plan: nextSitePlan,
  }
}

export interface LotHousePlacement {
  eastFt: number
  northFt: number
  rotationDeg: number
}

export interface BubbleLotEdge {
  index: number
  aFt: PointFt
  bFt: PointFt
  midFt: PointFt
  labelPosFt: PointFt
  lengthFt: number
  isRoadEdge: boolean
}

export interface BubbleLotSetbackEdge {
  index: number
  kind: 'front' | 'side' | 'rear'
  distFt: number
  aFt: PointFt
  bFt: PointFt
  midFt: PointFt
}

export interface BubbleLotRoad {
  mode: 'parcel_edge' | 'drawn'
  edgeIndex: number
  widthFt: number
  label: string
  edgeFt: [PointFt, PointFt]
  bandPolygonFt: PointFt[]
  centerlineFt: PointFt[]
  labelPosFt: PointFt
  labelAngleDeg: number
}

export interface BubbleLotUnderlay {
  houseAnchorFt: PointFt
  housePlacement: LotHousePlacement
  lotOriginBubbleFt: PointFt
  acreage: number | null
  source: string
  parcelVerticesLotFt: PointFt[]
  parcelVerticesFt: PointFt[]
  parcelEdges: BubbleLotEdge[]
  hasSetbacks: boolean
  setbacks: { frontFt: number; sideFt: number; rearFt: number } | null
  setbackPolygonFt: PointFt[]
  setbackEdges: BubbleLotSetbackEdge[]
  road: BubbleLotRoad
  northArrowAngleDeg: number
  viewBoundsPointsFt: PointFt[]
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100
}

function round4(n: number): number {
  return Math.round((Number(n) || 0) * 10000) / 10000
}

export function computeBubbleDocHouseCenterFt(doc: ConceptBubblesDocV1 | null | undefined): PointFt {
  const outlines = doc && typeof doc === 'object' ? doc.outlines : null
  const patios = Array.isArray(outlines?.patios) ? outlines.patios : []
  const polys = [
    outlines?.house?.polygon_ft ?? null,
    outlines?.garage?.polygon_ft ?? null,
    outlines?.connector?.polygon_ft ?? null,
    outlines?.l2?.polygon_ft ?? null,
    ...patios.map((p) => (p && typeof p === 'object' ? (p.polygon_ft ?? null) : null)),
  ]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const poly of polys) {
    const pb = polygonBounds(poly)
    if (!pb) continue
    if (pb.minX < minX) minX = pb.minX
    if (pb.minY < minY) minY = pb.minY
    if (pb.maxX > maxX) maxX = pb.maxX
    if (pb.maxY > maxY) maxY = pb.maxY
  }
  if (!Number.isFinite(minX)) {
    const bubbles = Array.isArray(doc?.bubbles) ? doc.bubbles : []
    for (const b of bubbles) {
      if (!b || typeof b !== 'object') continue
      const r = bubbleRadiusFt(b.area_sf)
      if (b.cx_ft - r < minX) minX = b.cx_ft - r
      if (b.cy_ft - r < minY) minY = b.cy_ft - r
      if (b.cx_ft + r > maxX) maxX = b.cx_ft + r
      if (b.cy_ft + r > maxY) maxY = b.cy_ft + r
    }
  }
  if (!Number.isFinite(minX)) {
    return [22, 18]
  }
  return [round2((minX + maxX) * 0.5), round2((minY + maxY) * 0.5)]
}

export function signedPolygonAreaFt(pts: readonly PointFt[]): number {
  let a = 0
  for (let i = 0; i < pts.length; i += 1) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    a += x1 * y2 - x2 * y1
  }
  return a * 0.5
}

export function computeInsetEnvelopeFt(
  vertsFt: readonly PointFt[],
  perEdgeOffsetFt: readonly number[],
): PointFt[] {
  const n = vertsFt.length
  if (n < 3) return []
  const ccw = signedPolygonAreaFt(vertsFt) >= 0
  const lines: Array<{ p: PointFt; d: PointFt }> = []
  for (let i = 0; i < n; i += 1) {
    const a = vertsFt[i]
    const b = vertsFt[(i + 1) % n]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    if (len < 1e-6) continue
    const nx = ccw ? -dy / len : dy / len
    const ny = ccw ? dx / len : -dx / len
    const off = Math.max(0, Number(perEdgeOffsetFt[i]) || 0)
    lines.push({
      p: [a[0] + nx * off, a[1] + ny * off],
      d: [dx / len, dy / len],
    })
  }
  if (lines.length < 3) return []
  const out: PointFt[] = []
  for (let i = 0; i < lines.length; i += 1) {
    const prev = lines[(i - 1 + lines.length) % lines.length]
    const cur = lines[i]
    const denom = prev.d[0] * cur.d[1] - prev.d[1] * cur.d[0]
    if (Math.abs(denom) < 1e-6) {
      out.push([round2(cur.p[0]), round2(cur.p[1])])
    } else {
      const rx = cur.p[0] - prev.p[0]
      const ry = cur.p[1] - prev.p[1]
      const t = (rx * cur.d[1] - ry * cur.d[0]) / denom
      out.push([round2(prev.p[0] + prev.d[0] * t), round2(prev.p[1] + prev.d[1] * t)])
    }
  }
  return out
}

/**
 * Transform a point [east_ft, north_ft] on the site plan into bubble feet [bx, by]
 * so the house centered at `houseAnchorFt` lies at `(eastFt, northFt)` with CCW `rotationDeg` on the lot.
 */
export function lotFtToBubbleFt(
  lotPt: PointFt,
  houseAnchorFt: PointFt,
  placement: LotHousePlacement,
): PointFt {
  const rad = ((Number(placement.rotationDeg) || 0) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dx = Number(lotPt[0]) - (Number(placement.eastFt) || 0)
  const dy = Number(lotPt[1]) - (Number(placement.northFt) || 0)
  return [
    round2(houseAnchorFt[0] + dx * cos + dy * sin),
    round2(houseAnchorFt[1] - dx * sin + dy * cos),
  ]
}

export function bubbleFtToLotFt(
  bubblePt: PointFt,
  houseAnchorFt: PointFt,
  placement: LotHousePlacement,
): PointFt {
  const rad = ((Number(placement.rotationDeg) || 0) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const ux = Number(bubblePt[0]) - houseAnchorFt[0]
  const uy = Number(bubblePt[1]) - houseAnchorFt[1]
  return [
    round2((Number(placement.eastFt) || 0) + ux * cos - uy * sin),
    round2((Number(placement.northFt) || 0) + ux * sin + uy * cos),
  ]
}

function cleanRingFt(raw: unknown): PointFt[] {
  if (!Array.isArray(raw)) return []
  const pts: PointFt[] = []
  for (const item of raw) {
    if (!Array.isArray(item) || item.length < 2) continue
    const e = Number(item[0])
    const n = Number(item[1])
    if (!Number.isFinite(e) || !Number.isFinite(n)) continue
    if (pts.length > 0) {
      const prev = pts[pts.length - 1]
      if (Math.hypot(e - prev[0], n - prev[1]) < 0.05) continue
    }
    pts.push([round2(e), round2(n)])
  }
  if (pts.length >= 2) {
    const first = pts[0]
    const last = pts[pts.length - 1]
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.05) {
      pts.pop()
    }
  }
  return pts
}

function svgReadableAngleDeg(aFt: PointFt, bFt: PointFt): number {
  const dx = bFt[0] - aFt[0]
  const dySvg = -(bFt[1] - aFt[1])
  let deg = (Math.atan2(dySvg, dx) * 180) / Math.PI
  if (deg > 90) deg -= 180
  if (deg < -90) deg += 180
  return round4(deg)
}

export function buildBubbleLotUnderlay(
  bootstrap: SiteEditorBootstrap | null | undefined,
  houseAnchorFt: PointFt,
  opts?: { hasSavedSitePlan?: boolean },
): BubbleLotUnderlay | null {
  if (!bootstrap || typeof bootstrap !== 'object') return null

  const sp = bootstrap.site_plan ?? null
  const ppRec =
    bootstrap.parcel_pull && typeof bootstrap.parcel_pull === 'object' && !Array.isArray(bootstrap.parcel_pull)
      ? (bootstrap.parcel_pull as Record<string, unknown>)
      : null
  const ppParcel =
    ppRec && typeof ppRec.parcel === 'object' && ppRec.parcel !== null && !Array.isArray(ppRec.parcel)
      ? (ppRec.parcel as Record<string, unknown>)
      : ppRec && Array.isArray(ppRec.vertices_ft)
        ? ppRec
        : null

  const pulledVerts = cleanRingFt(ppParcel?.vertices_ft)
  const spParcel = sp?.parcel ?? null
  const spVerts = cleanRingFt(spParcel?.vertices_ft)
  const isSyntheticStudy =
    Boolean(spParcel?.origin_synthetic) ||
    spParcel?.source === 'drawn_study' ||
    sp?.source === 'drawn_study'

  const hasPulled = pulledVerts.length >= 3
  const hasRealSp = spVerts.length >= 3 && (!isSyntheticStudy || Boolean(opts?.hasSavedSitePlan))

  if (!hasPulled && !hasRealSp) return null

  const parcelVerticesLotFt = hasRealSp ? spVerts : pulledVerts
  const n = parcelVerticesLotFt.length
  if (n < 3) return null

  // Default house placement on a new site plan in studio_state.js / site_editor_state.py is (0, 0, 0°).
  const rawHouse = sp?.house
  const housePlacement: LotHousePlacement = {
    eastFt: Number.isFinite(Number(rawHouse?.east_ft)) ? Number(rawHouse!.east_ft) : 0,
    northFt: Number.isFinite(Number(rawHouse?.north_ft)) ? Number(rawHouse!.north_ft) : 0,
    rotationDeg: Number.isFinite(Number(rawHouse?.rotation_deg)) ? Number(rawHouse!.rotation_deg) : 0,
  }

  const toBubble = (pt: PointFt): PointFt => lotFtToBubbleFt(pt, houseAnchorFt, housePlacement)
  const parcelVerticesFt = parcelVerticesLotFt.map(toBubble)
  const lotOriginBubbleFt = toBubble([0, 0])

  const rawEdgeIdx = Number.isInteger(sp?.road?.edge_index)
    ? Number(sp?.road?.edge_index)
    : Number.isInteger(spParcel?.road_edge_index)
      ? Number(spParcel?.road_edge_index)
      : Number.isInteger(ppParcel?.road_edge_index)
        ? Number(ppParcel?.road_edge_index)
        : 0
  const roadEdgeIndex = ((rawEdgeIdx % n) + n) % n
  const roadWidthFt = Math.max(14, Number(sp?.road?.width_ft) || 24)
  const roadLabel =
    typeof sp?.road?.label === 'string' && sp.road.label.trim()
      ? sp.road.label.trim()
      : 'PUBLIC ROAD'
  const roadMode = sp?.road?.mode === 'drawn' ? 'drawn' : 'parcel_edge'

  const edgeA = parcelVerticesFt[roadEdgeIndex]
  const edgeB = parcelVerticesFt[(roadEdgeIndex + 1) % n]
  const bubbleCcw = signedPolygonAreaFt(parcelVerticesFt) >= 0
  const edgeDx = edgeB[0] - edgeA[0]
  const edgeDy = edgeB[1] - edgeA[1]
  const edgeLen = Math.hypot(edgeDx, edgeDy) || 1
  const roadOutNx = bubbleCcw ? edgeDy / edgeLen : -edgeDy / edgeLen
  const roadOutNy = bubbleCcw ? -edgeDx / edgeLen : edgeDx / edgeLen

  const outerA: PointFt = [edgeA[0] + roadOutNx * roadWidthFt, edgeA[1] + roadOutNy * roadWidthFt]
  const outerB: PointFt = [edgeB[0] + roadOutNx * roadWidthFt, edgeB[1] + roadOutNy * roadWidthFt]
  const midOutA: PointFt = [
    edgeA[0] + roadOutNx * roadWidthFt * 0.5,
    edgeA[1] + roadOutNy * roadWidthFt * 0.5,
  ]
  const midOutB: PointFt = [
    edgeB[0] + roadOutNx * roadWidthFt * 0.5,
    edgeB[1] + roadOutNy * roadWidthFt * 0.5,
  ]

  const bandPolygonFt: PointFt[] = [edgeA, edgeB, outerB, outerA]
  const drawnCenterLot = cleanRingFt(sp?.road?.centerline_ft)
  const centerlineFt: PointFt[] =
    roadMode === 'drawn' && drawnCenterLot.length >= 2
      ? drawnCenterLot.map(toBubble)
      : [midOutA, midOutB]
  const clMidIdx = Math.floor((centerlineFt.length - 1) * 0.5)
  const clA = centerlineFt[clMidIdx] ?? edgeA
  const clB = centerlineFt[Math.min(centerlineFt.length - 1, clMidIdx + 1)] ?? edgeB
  const labelPosFt: PointFt = [round4((clA[0] + clB[0]) * 0.5), round4((clA[1] + clB[1]) * 0.5)]

  const parcelEdges: BubbleLotEdge[] = parcelVerticesFt.map((aFt, idx) => {
    const bFt = parcelVerticesFt[(idx + 1) % n]
    const dx = bFt[0] - aFt[0]
    const dy = bFt[1] - aFt[1]
    const len = Math.hypot(dx, dy) || 1
    const outNx = bubbleCcw ? dy / len : -dy / len
    const outNy = bubbleCcw ? -dx / len : dx / len
    const midFt: PointFt = [round2((aFt[0] + bFt[0]) * 0.5), round2((aFt[1] + bFt[1]) * 0.5)]
    const isRoadEdge = idx === roadEdgeIndex
    const offset = isRoadEdge ? -2.6 : 3.0
    return {
      index: idx,
      aFt,
      bFt,
      midFt,
      labelPosFt: [round2(midFt[0] + outNx * offset), round2(midFt[1] + outNy * offset)],
      lengthFt: Math.round(len * 10) / 10,
      isRoadEdge,
    }
  })

  // Setbacks — drawn only when the lot has positive setback distances (never any topo lines).
  const rawSb = sp?.setbacks
  const frontFt = rawSb ? Math.max(0, Number(rawSb.front_ft) || 0) : 0
  const sideFt = rawSb ? Math.max(0, Number(rawSb.side_ft) || 0) : 0
  const rearFt = rawSb ? Math.max(0, Number(rawSb.rear_ft) || 0) : 0
  const hasAnySetback = frontFt > 0 || sideFt > 0 || rearFt > 0

  let setbackPolygonFt: PointFt[] = []
  const setbackEdges: BubbleLotSetbackEdge[] = []
  if (hasAnySetback) {
    const rearIdx = n === 4 ? (roadEdgeIndex + 2) % 4 : (roadEdgeIndex + Math.floor(n / 2)) % n
    const kinds: Array<'front' | 'side' | 'rear'> = []
    const dists: number[] = []
    for (let i = 0; i < n; i += 1) {
      if (i === roadEdgeIndex) {
        kinds.push('front')
        dists.push(frontFt)
      } else if (i === rearIdx) {
        kinds.push('rear')
        dists.push(rearFt)
      } else {
        kinds.push('side')
        dists.push(sideFt)
      }
    }
    const envLot = computeInsetEnvelopeFt(parcelVerticesLotFt, dists)
    if (
      envLot.length === n &&
      Math.sign(signedPolygonAreaFt(envLot)) === Math.sign(signedPolygonAreaFt(parcelVerticesLotFt))
    ) {
      setbackPolygonFt = envLot.map(toBubble)
      for (let i = 0; i < n; i += 1) {
        if (dists[i] <= 0) continue
        const sa = setbackPolygonFt[i]
        const sbPt = setbackPolygonFt[(i + 1) % n]
        const mid: PointFt = [round2((sa[0] + sbPt[0]) * 0.5), round2((sa[1] + sbPt[1]) * 0.5)]
        let labelPt = mid
        if (Math.hypot(mid[0] - houseAnchorFt[0], mid[1] - houseAnchorFt[1]) < 42) {
          const c1: PointFt = [
            round2(sa[0] + (sbPt[0] - sa[0]) * 0.14),
            round2(sa[1] + (sbPt[1] - sa[1]) * 0.14),
          ]
          const c2: PointFt = [
            round2(sa[0] + (sbPt[0] - sa[0]) * 0.86),
            round2(sa[1] + (sbPt[1] - sa[1]) * 0.86),
          ]
          const d1 = Math.hypot(c1[0] - houseAnchorFt[0], c1[1] - houseAnchorFt[1])
          const d2 = Math.hypot(c2[0] - houseAnchorFt[0], c2[1] - houseAnchorFt[1])
          labelPt = d1 >= d2 ? c1 : c2
        }
        setbackEdges.push({
          index: i,
          kind: kinds[i],
          distFt: round2(dists[i]),
          aFt: sa,
          bFt: sbPt,
          midFt: labelPt,
        })
      }
    }
  }

  const rawAcreage = Number(spParcel?.acreage ?? ppParcel?.acreage ?? ppRec?.acreage)
  const acreage = Number.isFinite(rawAcreage) && rawAcreage > 0 ? round2(rawAcreage) : null
  const source = String(spParcel?.source ?? sp?.source ?? ppParcel?.source ?? ppRec?.source ?? 'lot')

  return {
    houseAnchorFt,
    housePlacement,
    lotOriginBubbleFt,
    acreage,
    source,
    parcelVerticesLotFt,
    parcelVerticesFt,
    parcelEdges,
    hasSetbacks: setbackPolygonFt.length >= 3,
    setbacks: hasAnySetback ? { frontFt, sideFt, rearFt } : null,
    setbackPolygonFt,
    setbackEdges,
    road: {
      mode: roadMode,
      edgeIndex: roadEdgeIndex,
      widthFt: roadWidthFt,
      label: roadLabel,
      edgeFt: [edgeA, edgeB],
      bandPolygonFt,
      centerlineFt,
      labelPosFt,
      labelAngleDeg:
        roadMode === 'drawn' && drawnCenterLot.length >= 2
          ? svgReadableAngleDeg(clA, clB)
          : svgReadableAngleDeg(edgeA, edgeB),
    },
    northArrowAngleDeg: round2(housePlacement.rotationDeg),
    viewBoundsPointsFt: [...parcelVerticesFt, ...bandPolygonFt, ...centerlineFt],
  }
}

export const UNREADABLE_SAVED_MAP_NOTICE = 'The saved map could not be read.'

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function isCardinalSide(v: unknown): v is CardinalSide {
  return v === 'N' || v === 'S' || v === 'E' || v === 'W'
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function isPointPair(v: unknown): v is PointFt {
  return Array.isArray(v) && v.length >= 2 && isFiniteNumber(v[0]) && isFiniteNumber(v[1])
}

function isNullablePolygonFt(v: unknown): boolean {
  return v === null || (Array.isArray(v) && v.every(isPointPair))
}

function isOutlineComponentShape(v: unknown): boolean {
  if (!isPlainRecord(v)) return false
  if (v.mode !== 'auto' && v.mode !== 'adjusted') return false
  if (!Array.isArray(v.pinned_edges) || !v.pinned_edges.every(isFiniteNumber)) return false
  if (!isNullablePolygonFt(v.polygon_ft)) return false
  return true
}

export function isReadableConceptBubblesDoc(raw: unknown): raw is ConceptBubblesDocV1 {
  if (!isPlainRecord(raw) || raw.schema !== 'concept-bubbles/1') return false

  if (!isPlainRecord(raw.source)) return false
  if (typeof raw.source.kind !== 'string' || !raw.source.kind.trim()) return false
  if (
    raw.source.catalog_slug !== null &&
    raw.source.catalog_slug !== undefined &&
    typeof raw.source.catalog_slug !== 'string'
  ) {
    return false
  }
  if (
    raw.source.seeded_from !== null &&
    raw.source.seeded_from !== undefined &&
    typeof raw.source.seeded_from !== 'string'
  ) {
    return false
  }

  if (!isPlainRecord(raw.directions)) return false
  if (!isCardinalSide(raw.directions.driveway) || !isCardinalSide(raw.directions.view)) return false
  if (raw.directions.front_door !== null && !isCardinalSide(raw.directions.front_door)) return false

  if (!isPlainRecord(raw.basics)) return false
  if (
    !isFiniteNumber(raw.basics.bedrooms) ||
    !isFiniteNumber(raw.basics.full_baths) ||
    !isFiniteNumber(raw.basics.half_baths) ||
    !isFiniteNumber(raw.basics.parking_bays) ||
    typeof raw.basics.has_great_room !== 'boolean' ||
    typeof raw.basics.has_kitchen !== 'boolean' ||
    typeof raw.basics.has_dining !== 'boolean' ||
    typeof raw.basics.parking_type !== 'string'
  ) {
    return false
  }

  if (raw.auto_guest_closets !== undefined && typeof raw.auto_guest_closets !== 'boolean') return false

  if (!Array.isArray(raw.unplaced_baths)) return false
  for (const ub of raw.unplaced_baths) {
    if (!isPlainRecord(ub)) return false
    if (
      typeof ub.id !== 'string' ||
      !ub.id.trim() ||
      typeof ub.name !== 'string' ||
      typeof ub.kind !== 'string' ||
      !ub.kind.trim() ||
      typeof ub.storey !== 'string' ||
      !ub.storey.trim() ||
      !isFiniteNumber(ub.area_sf)
    ) {
      return false
    }
    if (!Array.isArray(ub.notes) || !ub.notes.every((n) => typeof n === 'string')) return false
  }

  if (!isPlainRecord(raw.outlines)) return false
  if (
    !isOutlineComponentShape(raw.outlines.house) ||
    !isOutlineComponentShape(raw.outlines.garage) ||
    !isOutlineComponentShape(raw.outlines.connector) ||
    !isOutlineComponentShape(raw.outlines.l2)
  ) {
    return false
  }
  if (!Array.isArray(raw.outlines.patios)) return false
  for (const p of raw.outlines.patios) {
    if (!isPlainRecord(p)) return false
    if (
      typeof p.id !== 'string' ||
      !p.id.trim() ||
      typeof p.name !== 'string' ||
      !isCardinalSide(p.side) ||
      !isPointPair(p.label_xy_ft) ||
      (p.mode !== 'auto' && p.mode !== 'adjusted') ||
      !isNullablePolygonFt(p.polygon_ft) ||
      !isFiniteNumber(p.plate_height_ft)
    ) {
      return false
    }
    if (p.pinned_edges !== undefined && (!Array.isArray(p.pinned_edges) || !p.pinned_edges.every(isFiniteNumber))) {
      return false
    }
    if (p.roof_type !== null && p.roof_type !== undefined && typeof p.roof_type !== 'string') return false
    if (p.pitch_in_12 !== null && p.pitch_in_12 !== undefined && !isFiniteNumber(p.pitch_in_12)) return false
    if (p.baseline !== null && p.baseline !== undefined && !isPlainRecord(p.baseline)) return false
  }
  if (
    raw.outlines.baseline !== null &&
    raw.outlines.baseline !== undefined &&
    !isPlainRecord(raw.outlines.baseline)
  ) {
    return false
  }

  if (!isPlainRecord(raw.brief)) return false
  if (
    !isFiniteNumber(raw.brief.target_living_sf) ||
    typeof raw.brief.target_living_sf_locked !== 'boolean' ||
    !isFiniteNumber(raw.brief.bedrooms) ||
    !isFiniteNumber(raw.brief.full_baths) ||
    !isFiniteNumber(raw.brief.half_baths) ||
    !isFiniteNumber(raw.brief.storeys) ||
    typeof raw.brief.frame !== 'string' ||
    !Array.isArray(raw.brief.style_words) ||
    !raw.brief.style_words.every((w) => typeof w === 'string')
  ) {
    return false
  }

  if (!Array.isArray(raw.storeys)) return false
  for (const st of raw.storeys) {
    if (!isPlainRecord(st)) return false
    if (
      typeof st.id !== 'string' ||
      !st.id.trim() ||
      typeof st.revit_level !== 'string' ||
      !isFiniteNumber(st.elevation_ft) ||
      !isFiniteNumber(st.plate_height_ft)
    ) {
      return false
    }
  }

  if (!Array.isArray(raw.roof)) return false
  for (const rf of raw.roof) {
    if (!isPlainRecord(rf)) return false
    if (
      typeof rf.id !== 'string' ||
      !rf.id.trim() ||
      typeof rf.storey !== 'string' ||
      !rf.storey.trim() ||
      typeof rf.type !== 'string' ||
      !isFiniteNumber(rf.overhang_ft) ||
      !isFiniteNumber(rf.heel_offset_ft)
    ) {
      return false
    }
    if (rf.pitch_in_12 !== null && rf.pitch_in_12 !== undefined && !isFiniteNumber(rf.pitch_in_12)) return false
  }

  if (raw.porch_drop_in !== undefined && raw.porch_drop_in !== null && !isFiniteNumber(raw.porch_drop_in)) {
    return false
  }
  if (raw.lot !== null && raw.lot !== undefined) {
    if (!isPlainRecord(raw.lot)) return false
    if (
      raw.lot.setbacks_ft !== null &&
      raw.lot.setbacks_ft !== undefined &&
      !isPlainRecord(raw.lot.setbacks_ft)
    ) {
      return false
    }
  }
  if (typeof raw.notes !== 'string') return false

  if (!Array.isArray(raw.bubbles)) return false
  for (const b of raw.bubbles) {
    if (!isPlainRecord(b)) return false
    if (
      typeof b.id !== 'string' ||
      !b.id.trim() ||
      typeof b.name !== 'string' ||
      typeof b.kind !== 'string' ||
      !b.kind.trim() ||
      typeof b.storey !== 'string' ||
      !b.storey.trim() ||
      !isFiniteNumber(b.cx_ft) ||
      !isFiniteNumber(b.cy_ft) ||
      !isFiniteNumber(b.area_sf) ||
      b.area_sf <= 0 ||
      typeof b.ceiling !== 'string' ||
      !b.ceiling.trim()
    ) {
      return false
    }
    if (!Array.isArray(b.notes) || !b.notes.every((n) => typeof n === 'string')) return false
    if (!Array.isArray(b.glass)) return false
    for (const g of b.glass) {
      if (!isPlainRecord(g)) return false
      if (!isCardinalSide(g.side) || typeof g.kind !== 'string' || !g.kind.trim() || typeof g.note !== 'string') {
        return false
      }
    }
    if (b.parking !== null && b.parking !== undefined && !isPlainRecord(b.parking)) return false
    if (b.baseline !== null && b.baseline !== undefined && !isPlainRecord(b.baseline)) return false
  }

  return true
}
