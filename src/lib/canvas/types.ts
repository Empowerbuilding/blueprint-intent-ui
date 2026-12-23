// Designer Canvas — engine contract types.
// Source: Blueprint handoff 2026-11-28 (portal barnhaus-codie-intent-app).
// Engine: canvas_live_server.py (HTTP, port 8787) — see GET /api/state.
//
// PENDING contract asks (flagged in INTENT-CANVAS-TAB-SCOPE.md):
//  #1 RoomCanvasEntry.status / roomVersion — added here as optional fields;
//     engine should populate them so lock badges + write-gating are data-driven.
//  #2 redraw on a frozen room should answer { ok:false, code:"room_frozen" }.

export interface StudioConstraints {
  /** Engine sends either 0 or a string like "ZERO (Standing Hold Active)". */
  revitWrites: number | string
  frozenRoomsProtected?: boolean
  clientPii?: string
}

/** A single editable spec control on a room sheet (4-Input Inspector — tab 1). */
export interface EditableSpecField {
  label: string
  type: 'number' | 'select' | 'text'
  value: number | string
  min?: number
  max?: number
  step?: number
  options?: Array<string | { value: string; label: string }>
  unit?: string
  group?: string
}

export interface TranscriptEntry {
  status: 'CONFIRMED' | 'OPEN'
  meeting: string
  topic: string
  quote: string
  kind?: string
}

export interface PlanNote {
  note: string
  resolution: string
}

export interface ShellAndNotes {
  dimensions: string
  revitElements: string[]
  planNotes: PlanNote[]
}

export interface KnowledgeBase {
  standardDoc: string
  rules: string[]
  preCommandedRevitCalls?: Array<{ call: number; op: string; target: string }>
}

export interface Hotspot {
  id: string
  label: string
  /** Percent coords over the sheet image. */
  xPct: number
  yPct: number
  wPct: number
  hPct: number
  /** Clicking this hotspot focuses this editableSpec key in the inspector. */
  specKey?: string
}

export type RoomStatus = 'frozen' | 'updated' | 'approved' | 'draft'

/** Contract v2.1: per-view panels inside a composite sheet (v30+ sheets A441+). */
export interface SheetView {
  id: string
  title?: string
  /** v2.2 field name for the chip label. */
  label?: string
  kind?: string
  scale?: string
  /** Region of the sheet PNG in natural pixels — object or [x, y, w, h]. v2.2 sends `rect`. */
  bbox?: { x: number; y: number; w: number; h: number } | number[]
  rect?: { x: number; y: number; w: number; h: number } | number[]
  pxPerInch?: number
}

export interface RoomCanvasEntry {
  id: string
  code: string
  name: string
  category: string
  level: string
  /** 3200x2240 architectural matrix PNG — served by the engine under /sheets/<sheetFile>. */
  sheetFile: string
  /** Approved baseline PNG for the 1-click before/after compare toggle. */
  baselineFile: string
  /** Engine duplicate of sheetFile observed in live data — same filename so far. */
  sheetImage?: string
  engine: string
  lastRedrawMs?: number
  lastUpdatedAt?: string
  editableSpec: Record<string, EditableSpecField>
  transcripts: TranscriptEntry[]
  shellAndNotes: ShellAndNotes
  knowledgeBase: KnowledgeBase
  hotspots?: Hotspot[]
  /** Contract v2 (2026-11-28): live on all rooms. */
  status?: RoomStatus
  /** Contract v2: per-room sheet version, e.g. "v23" / "v23-r1". */
  roomVersion?: string
  /** Optional file mtime epoch ms when a sheet PNG is updated in place (e.g. Phase 2 live renders on CONCEPT_sheet_v<n>.png). */
  sheetUpdatedAt?: number
  /** Contract v2.1: per-view panels (v30+ sheets) — powers view chips + zoom-to-region. */
  views?: SheetView[]
  /** Order 2 (redraw2): latest room change outcome from outlines/change_log/latest/<room>.json. */
  change?: RoomChangeSummary | null
}

export type CanvasRoom = RoomCanvasEntry

export type ChangeState = 'done' | 'not_done' | 'in_work'

export interface CanvasPictureInput {
  name: string
  mimeType: string
  dataBase64: string
}

export interface ChecksSnap {
  state: 'pass' | 'open' | 'fail' | 'not drawn' | string
  open_walls: number
  open_views: number
  pic_pass: number
  pic_fail: number
  pic_not_checked: number
  failing_walls: string[]
}

export interface RoomChangeSummary {
  requestId?: string
  state: ChangeState
  via?: 'rules' | 'edit_session' | 'new_part' | 'forwarder_limit' | string
  redrawn?: boolean
  instruction?: string
  reason?: string
  pictureCount?: number
  checksBefore?: ChecksSnap | null
  checksAfter?: ChecksSnap | null
  sheetFile?: string
  roomVersion?: string
  updatedAt?: string
}

export interface TunableSetting {
  key: string
  value: number | string
  min?: number
  max?: number
  step?: number
  unit?: string
}

export interface PatternEntry {
  id: string
  name: string
  type: string
  settingsType: string
  title: string
  description: string
  status: string
  mode: string
  /** library_patterns/lib_<id>.png — served under /sheets/. */
  imageFile: string
  wallWidthIn: number
  ceilingIn: number
  referencedKeysCount: number
  tunableSettings: TunableSetting[]
}

export interface PatternLibraryCatalog {
  patternCount: number
  roomSettingsFileCount: number
  totalSettingsKeys: number
  primitiveCount: number
  patterns: PatternEntry[]
  settingsByType: Record<string, Record<string, unknown>>
  primitives: Array<Record<string, unknown>>
}

export interface StudioStateV16 {
  project: string
  subtitle: string
  version: string
  generatedAt: string
  constraints: StudioConstraints
  defaultRoomId: string
  rooms: RoomCanvasEntry[]
  library: PatternLibraryCatalog
}

/** GET /api/health */
export interface EngineHealth {
  ok: boolean
  service: string
  project: string
  port: number
  revitWrites: number
  roomCount: number
  patternCount: number
  settingsKeys: number
  timestamp: string
}

/** POST /api/redraw (request shape) */
export interface RedrawRequest {
  roomId: string
  specUpdates: Record<string, number | string>
  /** v2.2 alias — sent alongside specUpdates until the canonical name is confirmed. */
  spec?: Record<string, number | string>
  /** Free-text "tell it what to change" note — engine should honor if present. */
  instruction?: string
  updateComposite?: boolean
  pictures?: CanvasPictureInput[]
  requestedBy?: string
  projectId?: string
}

/** POST /api/redraw (success shape) */
export interface RedrawResponse {
  ok: boolean
  roomId: string
  sheetFile: string
  roomVersion?: string
  renderMs: number
  updatedRoom: RoomCanvasEntry
  redrawn?: boolean
  specUpdatesNotApplied?: string[]
  changeState?: ChangeState
  reason?: string
  requestId?: string
  checksBefore?: ChecksSnap | null
  checksAfter?: ChecksSnap | null
  logTail?: string
}

/** POST /api/redraw-pattern (success shape) */
export interface RedrawPatternResponse {
  ok: boolean
  patternId: string
  imageFile: string
  renderMs: number
  updatedPattern: PatternEntry
}

/** Contract v2: POST /api/rooms/:id/lock — engine-side freeze/unlock. */
export interface RoomLockResponse {
  ok: boolean
  roomId: string
  status: RoomStatus
  room: RoomCanvasEntry
}

/** Contract v2: GET /api/vectors/:roomId — CAD overlay geometry. */
export interface VectorElement {
  id: string
  view: string
  type: string
  label: string
  specKey?: string
  /** SVG path data in the response viewBox (0 0 3200 2240, 1:1 with the sheet). */
  svgPath?: string
  rect?: { x: number; y: number; w: number; h: number }
  pct?: { xPct: number; yPct: number; wPct: number; hPct: number }
  stroke?: string
  fill?: string
  /** Human-readable dimension string. */
  dimensions?: string
  /** Contract v2.2: structured millwork sizing. */
  lwd?: { l?: number; w?: number; d?: number; h?: number; unit?: string; label?: string }
}

export interface VectorsResponse {
  ok: boolean
  roomId: string
  roomVersion: string
  status: RoomStatus
  /** e.g. "0 0 3200 2240" — 1:1 with the sheet PNG. */
  viewBox: string
  views: string[]
  elementCount: number
  elements: VectorElement[]
}

// ---- Contract v2.1: datum-snap grids + persistent sketches (Blueprint DL module) ----

export interface BayGrid {
  id: string
  axis: 'x' | 'y'
  pos: number
  label: string
}

export interface DatumLine {
  id: string
  inches?: number
  y?: number
  label: string
}

export interface DatumsResponse {
  ok: boolean
  roomId: string
  viewBox: string
  pxPerInch: number
  bayGrids: BayGrid[]
  datums: DatumLine[]
}

/** Reference DL module element: line/horiz/vert (x1..y2), rect (x,y,w,h), circle/arc (cx,cy,r), spline/tag (pts). */
export interface SketchElement {
  id: string
  type: string
  style?: string
  x1?: number
  y1?: number
  x2?: number
  y2?: number
  x?: number
  y?: number
  w?: number
  h?: number
  cx?: number
  cy?: number
  r?: number
  pts?: Array<{ x: number; y: number }>
  lengthPx?: number
  lengthFormatted?: string
  angleDeg?: number
  [key: string]: unknown
}

export interface SketchDoc {
  roomId: string
  scale?: string
  elements: SketchElement[]
  note?: string
  updatedAt?: string
  [key: string]: unknown
}

export interface EngineError {
  ok: false
  error: string
  code?: string
}

/** Helper — URL-safe path for a sheet served through the Next.js proxy. */
export function sheetProxyUrl(file: string): string {
  const safe = file
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
  return `/api/canvas/sheets/${safe}`
}

/** Helper — sheet source: absolute URLs pass through, engine-relative paths go via the proxy. */
export function sheetSrc(file: string): string {
  return /^https?:\/\//i.test(file) ? file : sheetProxyUrl(file)
}

/**
 * Version-pinned sheet source for a room entry.
 * Always requests the exact filename named by the engine; if the filename does not already
 * embed the room's version token, appends ?v=<roomVersion> so the browser never serves a picture
 * from an earlier version that shared the same file name.
 */
export function roomSheetSrc(
  room: Pick<RoomCanvasEntry, 'sheetFile' | 'roomVersion' | 'sheetUpdatedAt'>,
): string {
  const file = String(room.sheetFile ?? '').trim()
  if (!file) return ''
  const base = sheetSrc(file)
  const ver = String(room.roomVersion ?? '').trim()
  const stamp = typeof room.sheetUpdatedAt === 'number' && room.sheetUpdatedAt > 0 ? String(room.sheetUpdatedAt) : ''
  const appendQuery = (url: string, key: string, val: string) =>
    `${url}${url.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(val)}`
  if (!ver) return stamp ? appendQuery(base, 't', stamp) : base
  const tail = file.split('/').pop() ?? file
  const escaped = ver.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const embedded = new RegExp(`(^|[_.-])${escaped}([_.-]|$)`, 'i').test(tail)
  const withVer = embedded ? base : appendQuery(base, 'v', ver)
  return stamp ? appendQuery(withVer, 't', stamp) : withVer
}
