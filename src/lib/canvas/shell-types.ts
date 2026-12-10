// Building Shell — whole-house 2D floorplan contract types + normalization.
// Source: Blueprint handoff 2026-12-09 03:00Z (portal barnhaus-codie-intent-app),
// "Interactive 2D Building Shell Floorplan as Page 1 of the Design Intent Canvas Tab".
//
// Coordinates: Revit decimal feet, [x_ft, y_ft], Y-UP in model space.
// Reference renderer: site customizer_2d.js (same drawing contract, dark sheet).
//
// Everything here is DEFENSIVE by design: the shell arrives from a Revit scan
// (intake_room_scan.py + extract_interior_components) via /api/prefill or
// POST /api/projects/[id]/shell, and contract drift must degrade to an empty
// plan — never a crash page (same rule as StudioStateV16 hydration).

export interface ShellPt {
  0: number
  1: number
  length: 2
}

export interface ShellBBox {
  min_x: number
  min_y: number
  max_x: number
  max_y: number
  width_ft: number
  depth_ft: number
}

export interface ShellZone {
  kind: 'living' | 'garage' | 'porch' | string
  polygon: Array<[number, number]>
}

export interface ShellFootprint {
  width_ft?: number
  depth_ft?: number
  zone_sf?: Record<string, number>
  /** Directive shape: zones: [{kind, polygon}]. Live scan shape: zones: {kind: [{polygon}]}. */
  zones: Array<ShellZone> | Record<string, Array<{ polygon?: Array<[number, number]> }>>
  exterior_walls_2d?: unknown
}

export interface ShellWall {
  id: number | string
  type_name?: string
  level?: string
  is_exterior?: boolean
  thickness_ft?: number
  p1: [number, number]
  p2: [number, number]
  length_ft?: number
  /** scan classification — "glass" walls draw as a thin light-blue line with no core */
  wall_class?: string
}

export interface ShellOpening {
  id: number | string
  category: 'door' | 'window' | string
  kind?: string
  family_name?: string
  type_name?: string
  level?: string
  loc: [number, number]
  width_ft?: number
  height_ft?: number
  rotation?: number
  host_wall_id?: number | string
  /**
   * Plan vectors (Revit feet, Y-up). Read in this order by openingOrientation():
   * swing_vec / hinge_vec / pocket_vec (explicit — the truth when present),
   * then Revit facing (swing to +facing) / hand (hinge on the -hand end).
   */
  facing?: [number, number]
  hand?: [number, number]
  swing_vec?: [number, number]
  hinge_vec?: [number, number]
  pocket_vec?: [number, number]
  /** flips the swing side (unset on scan data) */
  flipped?: boolean
}

export interface ShellRoom {
  id: number | string
  number?: string
  name?: string
  level?: string
  area_sf?: number
  center?: [number, number]
  polygon: Array<[number, number]>
  span_ft?: [number, number]
  zone?: string
}

export interface ShellComponent {
  id: number | string
  kind?: string
  subtype?: string
  is_upper_cab?: boolean
  family_name?: string
  type_name?: string
  level?: string
  loc: [number, number]
  width_ft?: number
  depth_ft?: number
  render_rot_deg?: number
  front_dir?: [number, number]
}

export interface ShellFloor {
  id: number | string
  type_name?: string
  level?: string
  polygon?: Array<[number, number]>
  bbox_poly?: Array<[number, number]>
}

export interface HouseShell {
  overall_bbox_ft?: Partial<ShellBBox> & { min?: [number, number]; max?: [number, number] }
  map_footprint?: ShellFootprint
  walls?: Array<ShellWall>
  openings?: Array<ShellOpening>
  rooms?: Array<ShellRoom>
  components?: Array<ShellComponent>
  floors?: Array<ShellFloor>
  levels?: Array<{ name?: string; elevation_ft?: number }>
}

/** Per-room review status for the intent overlay (matched by room number ↔ intent_rooms.section_code). */
export type ShellRoomStatus = '2d_approved' | 'confirmed' | 'needs_review' | 'unreviewed'

export interface IntentRoomStatus {
  code: string
  name?: string
  status: ShellRoomStatus
}

// ---- parsing guards -------------------------------------------------------

const finitePair = (v: unknown): v is [number, number] =>
  Array.isArray(v) &&
  v.length >= 2 &&
  typeof v[0] === 'number' && Number.isFinite(v[0]) &&
  typeof v[1] === 'number' && Number.isFinite(v[1])

const finitePoly = (v: unknown): Array<[number, number]> =>
  Array.isArray(v) ? v.filter(finitePair) : []

export interface NormalizedShell {
  bbox: ShellBBox | null
  zones: Array<ShellZone>
  walls: Array<ShellWall>
  openings: Array<ShellOpening>
  rooms: Array<ShellRoom>
  components: Array<ShellComponent>
  floors: Array<ShellFloor>
  levels: Array<{ key: string; label: string; sort: number }>
}

/**
 * Normalizes the raw house_shell JSON: drops NaN/short entries, derives the
 * bbox when absent (walls + rooms + zones), returns null-rooms on garbage.
 */
export function normalizeShell(raw: unknown): NormalizedShell | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as HouseShell

  const walls = (Array.isArray(s.walls) ? s.walls : []).filter(
    (w) => finitePair(w?.p1) && finitePair(w?.p2) && Math.hypot(w.p2[0] - w.p1[0], w.p2[1] - w.p1[1]) > 0.05,
  )
  const rooms = (Array.isArray(s.rooms) ? s.rooms : []).filter((r) => finitePoly(r?.polygon).length >= 3)
  const openings = (Array.isArray(s.openings) ? s.openings : []).filter((o) => finitePair(o?.loc))
  const components = (Array.isArray(s.components) ? s.components : []).filter((c) => finitePair(c?.loc))
  const floors = (Array.isArray(s.floors) ? s.floors : []).filter(
    (f) => finitePoly(f?.polygon).length >= 3 || finitePoly(f?.bbox_poly).length >= 3,
  )

  const zones: Array<ShellZone> = []
  const fp = s.map_footprint
  if (fp && typeof fp === 'object') {
    if (Array.isArray(fp.zones)) {
      for (const z of fp.zones) {
        const poly = finitePoly((z as ShellZone)?.polygon)
        if (poly.length >= 3 && (z as ShellZone)?.kind) zones.push({ kind: (z as ShellZone).kind, polygon: poly })
      }
    } else if (fp.zones && typeof fp.zones === 'object') {
      for (const [kind, arr] of Object.entries(fp.zones as Record<string, Array<{ polygon?: Array<[number, number]> }>>)) {
        if (!Array.isArray(arr)) continue
        for (const z of arr) {
          const poly = finitePoly(z?.polygon)
          if (poly.length >= 3) zones.push({ kind, polygon: poly })
        }
      }
    }
  }

  if (!walls.length && !rooms.length && !zones.length) return null

  const bbox = normalizeBbox(s.overall_bbox_ft, walls, rooms, zones)
  const levels = shellLevels({ ...s, walls, rooms }, bbox)

  return { bbox, zones, walls, openings, rooms, components, floors, levels }
}

function normalizeBbox(
  b: HouseShell['overall_bbox_ft'],
  walls: Array<ShellWall>,
  rooms: Array<ShellRoom>,
  zones: Array<ShellZone>,
): ShellBBox | null {
  let min_x = Infinity, min_y = Infinity, max_x = -Infinity, max_y = -Infinity
  const add = (x: number, y: number) => {
    if (x < min_x) min_x = x
    if (y < min_y) min_y = y
    if (x > max_x) max_x = x
    if (y > max_y) max_y = y
  }
  if (b && typeof b === 'object') {
    const mn = Array.isArray((b as { min?: [number, number] }).min) ? (b as { min: [number, number] }).min : null
    const mx = Array.isArray((b as { max?: [number, number] }).max) ? (b as { max: [number, number] }).max : null
    if (mn && mx) { add(mn[0], mn[1]); add(mx[0], mx[1]) }
    else {
      const bb = b as Partial<ShellBBox>
      if (Number.isFinite(bb.min_x) && Number.isFinite(bb.min_y) && Number.isFinite(bb.max_x) && Number.isFinite(bb.max_y)) {
        add(bb.min_x!, bb.min_y!); add(bb.max_x!, bb.max_y!)
      }
    }
  }
  for (const w of walls) { add(w.p1[0], w.p1[1]); add(w.p2[0], w.p2[1]) }
  for (const r of rooms) for (const p of r.polygon) add(p[0], p[1])
  for (const z of zones) for (const p of z.polygon) add(p[0], p[1])
  if (min_x === Infinity) return null
  return { min_x, min_y, max_x, max_y, width_ft: max_x - min_x, depth_ft: max_y - min_y }
}

/**
 * "Level 1.0" / "Level 1" / "L1" / "" → key "1". Walls/rooms/openings with an
 * empty level attach to the LOWEST level (missing metadata on the scan side).
 */
export function normalizeLevel(name: unknown): { key: string | null; label: string } {
  const raw = String(name ?? '').trim()
  if (!raw) return { key: null, label: '' }
  const m = raw.match(/(?:level|lvl|l)\s*\.?\s*(-?\d+(?:\.\d+)?)/i) ?? raw.match(/^(-?\d+(?:\.\d+)?)$/)
  if (!m) return { key: null, label: raw }
  const num = parseFloat(m[1])
  const key = String(num)
  const label = num === Math.trunc(num) ? `Level ${Math.trunc(num)}` : `Level ${num}`
  return { key, label }
}

function shellLevels(s: Pick<HouseShell, 'walls' | 'rooms' | 'levels'>, bbox: ShellBBox | null): Array<{ key: string; label: string; sort: number }> {
  const keys = new Map<string, { label: string; sort: number }>()
  let sawEmpty = false
  const add = (lv: unknown) => {
    const { key, label } = normalizeLevel(lv)
    if (key == null) { sawEmpty = true; return }
    if (!keys.has(key)) {
      const sort = parseFloat(key)
      keys.set(key, { label: label || 'Level', sort: Number.isFinite(sort) ? sort : 99 })
    } else if (label) {
      keys.set(key, { ...keys.get(key)!, label })
    }
  }
  for (const w of s.walls ?? []) add(w.level)
  for (const r of s.rooms ?? []) add(r.level)
  if (keys.size === 0 && sawEmpty && bbox) {
    // A shell with no level metadata at all: single implicit "Level 1".
    keys.set('1', { label: 'Level 1', sort: 1 })
  }
  return Array.from(keys.entries())
    .map(([key, v]) => ({ key, ...v }))
    .sort((a, b) => a.sort - b.sort)
}

export interface LevelGeometry {
  levelKey: string
  levelLabel: string
  walls: Array<ShellWall>
  openings: Array<ShellOpening>
  rooms: Array<ShellRoom>
  components: Array<ShellComponent>
  floors: Array<ShellFloor>
  zones: Array<ShellZone>
  /** lower-floor exterior walls for the dashed upper-level underlay */
  underlayWalls: Array<ShellWall>
  /** every wall in the shell by id — opening host lookup (ids are unique across levels) */
  wallById: Map<string, ShellWall>
}

/**
 * Filters a normalized shell to one level (empty level strings ride along with
 * the LOWEST level — matching the reference renderer's `!o.level ||` rule).
 */
export function levelGeometry(shell: NormalizedShell, levelKey: string): LevelGeometry | null {
  const level = shell.levels.find((l) => l.key === levelKey)
  if (!level) return null
  const lowest = shell.levels[0]?.key === levelKey

  const inLevel = (lv: unknown) => {
    const { key } = normalizeLevel(lv)
    if (key == null) return lowest
    return key === levelKey
  }

  const walls = shell.walls.filter((w) => inLevel(w.level))
  const rooms = shell.rooms.filter((r) => inLevel(r.level))
  const openings = shell.openings.filter((o) => inLevel(o.level))
  const components = shell.components.filter((c) => inLevel(c.level))
  const floors = shell.floors.filter((f) => inLevel(f.level))
  const zones = shell.zones // footprint zones carry no level — always shown

  const activeIds = new Set(walls.map((w) => String(w.id)))
  const underlayKey = shell.levels.find((l) => l.sort < level.sort)?.key
  const underlayWalls = underlayKey
    ? shell.walls.filter((w) => {
        const { key } = normalizeLevel(w.level)
        return key === underlayKey && w.is_exterior && !activeIds.has(String(w.id))
      })
    : []

  const wallById = new Map(shell.walls.map((w) => [String(w.id), w] as const))
  return { levelKey, levelLabel: level.label, walls, openings, rooms, components, floors, zones, underlayWalls, wallById }
}

/** room.number ↔ intent_rooms.section_code match (both trimmed, case-insensitive). */
export function roomNumberMatches(a: unknown, b: unknown): boolean {
  const na = String(a ?? '').trim()
  const nb = String(b ?? '').trim()
  if (!na || !nb) return false
  return na.toLowerCase() === nb.toLowerCase()
}

/**
 * Intent review status → overlay tint tier.
 * confirmed / 2d_approved = emerald · needs review / drift = amber · else clean paper.
 */
export function intentRoomStatus(input: {
  review_state?: string | null
  needs_2d?: boolean | null
  shell_changed?: boolean | null
}): ShellRoomStatus {
  const rs = String(input.review_state ?? '').trim().toLowerCase()
  if (rs === '2d_approved') return '2d_approved'
  if (rs === 'confirmed') return 'confirmed'
  if (input.needs_2d || input.shell_changed || rs === 'needs_review' || rs === 'needs review' || rs === 'drift') {
    return 'needs_review'
  }
  return 'unreviewed'
}

// ---- formatting -----------------------------------------------------------

/** 12.5 ft → 12'-6"; 12 ft → 12'-0" (architectural, like the site renderer). */
export function formatFtIn(ft: number | undefined | null): string {
  const v = typeof ft === 'number' && Number.isFinite(ft) ? ft : 0
  const neg = v < 0
  const totalIn = Math.round(Math.abs(v) * 12)
  const f = Math.floor(totalIn / 12)
  const i = totalIn % 12
  return `${neg ? '-' : ''}${f}'-${i}"`
}

/** Room label span: "24'-0" × 18'-6"" from span_ft or polygon extents. */
export function roomSpanLabel(r: ShellRoom): string | null {
  if (Array.isArray(r.span_ft) && Number.isFinite(r.span_ft[0]) && Number.isFinite(r.span_ft[1])) {
    return `${formatFtIn(r.span_ft[0])} × ${formatFtIn(r.span_ft[1])}`
  }
  const poly = r.polygon
  if (poly.length < 2) return null
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity
  for (const p of poly) {
    if (p[0] < minx) minx = p[0]
    if (p[0] > maxx) maxx = p[0]
    if (p[1] < miny) miny = p[1]
    if (p[1] > maxy) maxy = p[1]
  }
  const w = maxx - minx, d = maxy - miny
  if (!Number.isFinite(w) || !Number.isFinite(d) || (w <= 0 && d <= 0)) return null
  return `${formatFtIn(w)} × ${formatFtIn(d)}`
}

/**
 * Opening sub-kinds, in classification order. Only `door` and `double_door`
 * draw a leaf with a 90° arc.
 * Mirrors the site reference renderer's classifyOpening() 1:1 (Blueprint
 * contract update 2026-12-10) — same regexes, same first-match order.
 */
export type OpeningKind =
  | 'window'
  | 'garage'
  | 'cased_opening'
  | 'pocket'
  | 'shower_door'
  | 'slider'
  | 'double_door'
  | 'door'

const OPENING_GARAGE_RE = /overhead|rollup|roll-up|garage|sectional/
const OPENING_CASED_STRONG_RE =
  /int-opening|ext-opening|opening-craftsman|archway|arch_opening|pass-through|passthrough|cymbal_opening|cased[ _-]?opening/
const OPENING_CASED_WEAK_RE = /cased|casing|opening/
const OPENING_NOT_CASED_RE = /door|window|overhead|garage|sliding|pocket|bifold/
const OPENING_POCKET_RE = /pocket/
const OPENING_SHOWER_RE = /shower_door|shower door|shower_glass|frameless_glass_shower/
const OPENING_SLIDER_RE = /sliding|slider|multi-slide|multislide|barn_door|barn door|bifold|bi-fold/
const OPENING_DOUBLE_RE = /double|french|pair|2-leaf|twin/

export interface OpeningClass {
  subKind: OpeningKind
  /** "sliding" on a window whose family/type says sliding|slider */
  winStyle: 'sliding' | ''
}

/** subKind comes from family_name + " " + type_name (lower case); first match wins. */
export function classifyOpening(
  o: Pick<ShellOpening, 'category' | 'kind' | 'family_name' | 'type_name'>,
): OpeningClass {
  const famBlob = `${o.family_name || ''} ${o.type_name || ''}`.toLowerCase()
  if (o.category === 'window' || o.kind === 'window') {
    return { subKind: 'window', winStyle: /sliding|slider/.test(famBlob) ? 'sliding' : '' }
  }
  let subKind: OpeningKind = 'door'
  if (OPENING_GARAGE_RE.test(famBlob)) subKind = 'garage'
  else if (OPENING_CASED_STRONG_RE.test(famBlob) || (OPENING_CASED_WEAK_RE.test(famBlob) && !OPENING_NOT_CASED_RE.test(famBlob)))
    subKind = 'cased_opening'
  else if (OPENING_POCKET_RE.test(famBlob)) subKind = 'pocket'
  else if (OPENING_SHOWER_RE.test(famBlob)) subKind = 'shower_door'
  else if (OPENING_SLIDER_RE.test(famBlob)) subKind = 'slider'
  else if (OPENING_DOUBLE_RE.test(famBlob)) subKind = 'double_door'
  return { subKind, winStyle: '' }
}

const OPENING_KIND_LABELS: Record<OpeningKind, string> = {
  window: 'WINDOW',
  garage: 'OVERHEAD DOOR',
  cased_opening: 'CASED OPENING',
  pocket: 'POCKET DOOR',
  shower_door: 'SHOWER GLASS DOOR',
  slider: 'SLIDING DOOR',
  double_door: 'DOUBLE DOOR',
  door: 'DOOR',
}

export function openingKindLabel(subKind: OpeningKind | string): string {
  return OPENING_KIND_LABELS[subKind as OpeningKind] || String(subKind || 'opening').toUpperCase()
}

/**
 * Effective opening width in feet (reference geometry rule): scan width, else
 * 3 ft; a garage bay narrower than 3'-6" takes the width from its type name
 * ("16'W x 14'H") or 12 ft.
 */
export function openingWidthFt(o: Pick<ShellOpening, 'width_ft' | 'type_name'>, subKind: OpeningKind): number {
  let w = typeof o.width_ft === 'number' && Number.isFinite(o.width_ft) && o.width_ft > 0 ? o.width_ft : 3.0
  if (subKind === 'garage' && w <= 3.5) {
    const m = String(o.type_name ?? '').match(/(\d{1,2})\s*'/)
    w = m ? parseFloat(m[1]) : 12.0
  }
  return w
}

const WALL_STRUCT_RE =
  /(\b2\s*x\s*\d+\b|stud|frame|\bcmu\b|cinder|masonry|\bint\b|interior|\bext\b|exterior|pony|sheetrock|pdf vector)/i

/** Glass panel wall: scan wall_class "glass", or "glass" in the type name on a non-structural wall. */
export function isGlassPanelWall(w: Pick<ShellWall, 'wall_class' | 'type_name'> | null | undefined): boolean {
  if (w && w.wall_class === 'glass') return true
  const tn = String((w && w.type_name) || '')
  return /\bglass\b/i.test(tn) && !WALL_STRUCT_RE.test(tn)
}

/** Wall thickness in feet: scan value, else the reference defaults (0.55 exterior / 0.38 interior). */
export function wallThicknessFt(w: Pick<ShellWall, 'thickness_ft' | 'is_exterior'>): number {
  const t = w.thickness_ft
  return typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : w.is_exterior ? 0.55 : 0.38
}

/** Opening screen angle: host wall direction beats raw rotation (Y flip handled by caller). */
export function openingModelAngle(o: ShellOpening, wallById: Map<string, ShellWall>): number {
  const host = o.host_wall_id != null ? wallById.get(String(o.host_wall_id)) : undefined
  if (host) return Math.atan2(host.p2[1] - host.p1[1], host.p2[0] - host.p1[0])
  const rot = typeof o.rotation === 'number' && Number.isFinite(o.rotation) ? o.rotation : 0
  return rot
}

export interface OpeningOrientation {
  /** +1 = leaf opens toward local +Y */
  swing: 1 | -1
  /** +1 = hinge on the +X jamb */
  hinge: 1 | -1
  /** +1 = pocket on the +X side */
  pocket: 1 | -1
  /** true when the scan supplied orientation (full-width leaf + jamb ticks) */
  fromRevit: boolean
}

/**
 * Swing side and hinge end of a hinged opening, in the opening's local plan
 * frame: local +X = wall tangent (cos a, sin a), local +Y = (mSign·sin a, −mSign·cos a).
 *
 * Read in this order (mirrors the reference openingOrientation()):
 *   1. swing_vec / hinge_vec / pocket_vec — explicit plan vectors from the scan (the truth).
 *   2. Revit facing (swing to +facing) and hand (hinge on the −hand end, pocket on the +hand end).
 *      Which end of `hand` carries the hinge differs by family, so a scan should write (1).
 *   3. Neither: hinge at −halfPx, swing to local +Y.
 */
export function openingOrientation(
  o: Pick<ShellOpening, 'facing' | 'hand' | 'swing_vec' | 'hinge_vec' | 'pocket_vec'>,
  wallAngle: number,
  mSign = 1,
): OpeningOrientation {
  const out: OpeningOrientation = { swing: 1, hinge: -1, pocket: 1, fromRevit: false }
  const a = Number.isFinite(wallAngle) ? wallAngle : 0
  const vec = (v: unknown): [number, number] | null => {
    if (!Array.isArray(v) || v.length < 2) return null
    const [x, y] = v as [unknown, unknown]
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null
    return x !== 0 || y !== 0 ? [x, y] : null
  }
  const across = (v: [number, number]) => v[0] * (mSign * Math.sin(a)) + v[1] * -mSign * Math.cos(a)
  const along = (v: [number, number]) => v[0] * Math.cos(a) + v[1] * Math.sin(a)

  const sw = vec(o.swing_vec) || vec(o.facing)
  if (sw) {
    const d = across(sw)
    if (Math.abs(d) > 0.2) {
      out.swing = d > 0 ? 1 : -1
      out.fromRevit = true
    }
  }
  const hingeVec = vec(o.hinge_vec)
  const hand = vec(o.hand)
  if (hingeVec) {
    const d = along(hingeVec)
    if (Math.abs(d) > 0.2) {
      out.hinge = d > 0 ? 1 : -1
      out.fromRevit = true
    }
  } else if (hand) {
    const d = along(hand)
    if (Math.abs(d) > 0.2) {
      out.hinge = d > 0 ? -1 : 1
      out.fromRevit = true
    }
  }
  const pk = vec(o.pocket_vec) || hand
  if (pk) {
    const d = along(pk)
    if (Math.abs(d) > 0.2) out.pocket = d > 0 ? 1 : -1
  }
  return out
}
