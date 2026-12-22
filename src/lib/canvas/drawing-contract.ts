// Drawing Contract — how each room's design-intent drawing gets made, written for people.
//
// The source of truth is Blueprint's drawing contract JSON (schema barnhaus-intent-drawing-contract/1):
// the stages a drawing goes through, which pattern / settings / CAD engine each room is bound to, the QA
// gates, the tool-upgrade backlog and the registry of proven discipline engines. On top of it this module
// does three things, all pure (relative imports and erasable types only — scripts/test-libs.mjs reads it):
//   1. reads that JSON without trusting its shape (contract drift -> a missing row, never a crash);
//   2. holds plain-language names for the engines, stages and room types — worded from Blueprint's own
//      toolchain inventory (blueprint-michael, 2026-12-10 21:50Z), not invented here;
//   3. builds the draw plan: every drawing gets its best tool, made by one agent at a time — or by one
//      agent for every room of a kind (all closets at once). That is the small "draw the intents"
//      contract Michael asked for (2026-12-11 07:34Z); it changes nothing until Blueprint's engine runs it.

import { isHouseSection, normaliseRole } from '../vocab.ts'

export type ContractGate = { id: string; label: string; pass: boolean }

export type ContractStage = {
  stage: string
  title: string
  status: string
  tools: string[]
  artifact: string | null
  metrics: Record<string, number>
  library: Record<string, number>
  banned_tools: string[]
  deliverables_per_room: string[]
  gates: ContractGate[]
}

export type RoomBinding = {
  room_id: string
  room_label: string
  pattern: string
  settings: string
  engine: string
  upgrade: string
  target_sheet: string
}

export type ToolUpgrade = { id: string; target: string; feature: string; status: string }

export type DisciplineEngine = { discipline: string; engine_files: string[]; proven_on: string }

export type DrawingContract = {
  schema: string
  version: string
  generated_utc: string
  updated_utc: string
  project_id: string
  project_code: string
  design_principle: string
  stages: ContractStage[]
  room_bindings: RoomBinding[]
  tool_upgrade_backlog: ToolUpgrade[]
  proven_discipline_engines: DisciplineEngine[]
}

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : [])
const numRecord = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {}
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === 'number') out[k] = x
  }
  return out
}

/** The engine may hand the contract over bare or wrapped; find the object that carries the schema. */
function unwrapContract(raw: unknown): Record<string, unknown> | null {
  let r = raw
  for (let i = 0; i < 4 && r && typeof r === 'object'; i++) {
    const o = r as Record<string, unknown>
    if (typeof o.schema === 'string' && o.schema.includes('drawing-contract')) return o
    r = (o.contract ?? o.data ?? o.drawing_contract) as unknown
  }
  return null
}

/** Null when this is not a drawing contract (another schema, an error body, empty). */
export function readDrawingContract(raw: unknown): DrawingContract | null {
  const r = unwrapContract(raw)
  if (!r) return null
  return {
    schema: str(r.schema),
    version: str(r.version),
    generated_utc: str(r.generated_utc),
    updated_utc: str(r.updated_utc),
    project_id: str(r.project_id),
    project_code: str(r.project_code),
    design_principle: str(r.design_principle),
    stages: (Array.isArray(r.stages) ? r.stages : []).map((s) => {
      const o = (s ?? {}) as Record<string, unknown>
      return {
        stage: str(o.stage),
        title: str(o.title),
        status: str(o.status),
        tools: strList(o.tools),
        artifact: str(o.artifact) || null,
        metrics: numRecord(o.metrics),
        library: numRecord(o.library),
        banned_tools: strList(o.banned_tools),
        deliverables_per_room: strList(o.deliverables_per_room),
        gates: (Array.isArray(o.gates) ? o.gates : []).map((g) => {
          const go = (g ?? {}) as Record<string, unknown>
          return { id: str(go.id), label: str(go.label), pass: go.pass === true }
        }),
      }
    }),
    room_bindings: (Array.isArray(r.room_bindings) ? r.room_bindings : []).map((b) => {
      const o = (b ?? {}) as Record<string, unknown>
      return {
        room_id: str(o.room_id),
        room_label: str(o.room_label),
        pattern: str(o.pattern),
        settings: str(o.settings),
        engine: str(o.engine),
        upgrade: str(o.architectural_detail_or_tool_upgrade),
        target_sheet: str(o.target_sheet),
      }
    }),
    tool_upgrade_backlog: (Array.isArray(r.tool_upgrade_backlog) ? r.tool_upgrade_backlog : []).map((u) => {
      const o = (u ?? {}) as Record<string, unknown>
      return { id: str(o.id), target: str(o.target), feature: str(o.feature), status: str(o.status) }
    }),
    proven_discipline_engines: (Array.isArray(r.proven_discipline_engines) ? r.proven_discipline_engines : []).map(
      (d) => {
        const o = (d ?? {}) as Record<string, unknown>
        return { discipline: str(o.discipline), engine_files: strList(o.engine_files), proven_on: str(o.proven_on) }
      },
    ),
  }
}

// ---- plain-language names ---------------------------------------------------

export type EngineGroup = 'shell' | 'solve' | 'draw' | 'builder' | 'sheet' | 'detail' | 'canvas' | 'banned' | 'other'

export const ENGINE_GROUP_LABEL: Record<EngineGroup, string> = {
  shell: 'Floorplan shell',
  solve: 'Matching the room to its templates',
  draw: 'Drawing the room',
  builder: 'Room-type builders (proven on past projects)',
  sheet: 'Whole-house sheets',
  detail: 'Construction details',
  canvas: 'Designer Canvas runtime',
  banned: 'Blocked — never draws intent',
  other: 'Other',
}

type EngineDef = { name: string; role: string; group: EngineGroup }

/** Keyed by file name without the folder or the .py ending. Worded from Blueprint's toolchain inventory. */
const ENGINE_INFO: Record<string, EngineDef> = {
  canvas_scan_view: {
    name: 'Shell scan view',
    role: 'Turns the real Revit model into the floorplan shell every drawing sits on: walls, steel columns, doors, sliders, windows, vaulted roof planes and fixtures at their true positions.',
    group: 'shell',
  },
  intake_room_scan: { name: 'Room scan intake', role: 'Lists the scanned model’s rooms for the canvas. Listed by the contract for Stage 1.', group: 'shell' },
  wall_pattern: {
    name: 'Wall pattern solver',
    role: 'Fits a validated wall pattern to a real wall: flexes the bays, keeps columns and openings clear, checks the centre-line symmetry.',
    group: 'solve',
  },
  room_settings: { name: 'Room settings', role: 'Loads a room’s saved settings file (the numbers behind a drawing) and wires them into a redraw.', group: 'solve' },
  canvas_room_solver: { name: 'Room solver', role: 'Works out each room’s four walls, its ceiling or vault profile, and where its section cuts go.', group: 'solve' },
  room_matrix_compiler: { name: 'Room matrix compiler', role: 'Compiles a solved room into the matrix the CAD engine draws from.', group: 'solve' },
  wall_detail: {
    name: 'Architectural detail engine',
    role: 'Draws the real millwork, masonry and fixtures: cabinet stiles and rails, door swings, slab counters, cased shelving, stone / brick / tile coursing, firebox and mantel, dimension chains and height datums.',
    group: 'draw',
  },
  blueprint_cad_engine: {
    name: 'Vector CAD engine',
    role: 'Projects 3D geometry to 2D true to scale and applies the Barnhaus lineweights and architectural fills.',
    group: 'draw',
  },
  matrix_cad_cs: { name: 'Plan & cross-section projector', role: 'Draws true-scale enlarged top-down plans and cross-sections (CS-A / CS-B).', group: 'draw' },
  room_redraw: { name: 'Instant redraw', role: 'Redraws a room the moment one of its settings changes.', group: 'draw' },
  generate_kitchen_canvas: { name: 'Kitchen builder', role: 'Draws a kitchen from its matrix compiler output. Proven on the S-26 kitchen and pantry.', group: 'builder' },
  build_guest_baths_v16: { name: 'Master & guest bath builder', role: 'Draws every bath of a house in one pass. Proven on the S-26 master and guest baths.', group: 'builder' },
  build_closets_v18: { name: 'Closet builder (v18)', role: 'Draws every closet of a house in one pass. Proven on the S-26 his / hers and guest closets.', group: 'builder' },
  build_closets_v16: { name: 'Closet builder (v16)', role: 'Listed with v18 as part of the closet builder in the contract.', group: 'builder' },
  build_laundry_109_v21: { name: 'Mud & laundry builder', role: 'Draws the mudroom and laundry. Proven on the S-26 mud & laundry (room 109).', group: 'builder' },
  build_bar_storage_108_103_v24: { name: 'Bar, pantry & outdoor grill builder', role: 'Draws bars, pantries and outdoor grills. Proven on the S-26 wet bar & storage.', group: 'builder' },
  render_m26_room_101_cad: { name: 'Great Room fireplace-wall builder', role: 'Plots the fireplace wall straight onto the scanned wall envelope. Made the McGee Great Room 101 sheet — the benchmark drawing.', group: 'builder' },
  m26_room_101_v3_upgrade: { name: 'Great Room builder — v3 upgrade', role: 'The second half of the Great Room builder; together they drew the McGee Great Room 101 benchmark sheet.', group: 'builder' },
  canvas_intent3_site: { name: 'Site plan sheet engine', role: 'Full-sheet vector CAD for site and grading plans.', group: 'sheet' },
  canvas_intent3_plan: { name: 'Floor plan sheet engine', role: 'Full-sheet vector CAD for overall floor plans.', group: 'sheet' },
  canvas_intent3_elev: { name: 'Elevation sheet engine', role: 'Full-sheet vector CAD for exterior elevations.', group: 'sheet' },
  canvas_intent3_sect: { name: 'Building section sheet engine', role: 'Full-sheet vector CAD for building sections.', group: 'sheet' },
  canvas_intent3_det: { name: 'Detail sheet engine', role: 'Full-sheet vector CAD for detail sheets.', group: 'sheet' },
  canvas_intent3_lib: { name: 'Sheet library', role: 'The shared pieces the whole-house sheet engines draw with.', group: 'sheet' },
  kit_lib: { name: 'Detail kit library', role: 'The shared pieces for 2D construction assembly details.', group: 'detail' },
  ws_gen: { name: 'Wall-section details', role: '2D wall-section assemblies: eave and rafter connections.', group: 'detail' },
  droof_gen: { name: 'Roof details', role: '2D roof assembly details.', group: 'detail' },
  droof_gen_patio: { name: 'Patio roof details', role: '2D patio beam and soffit details.', group: 'detail' },
  dwin_gen: { name: 'Window details', role: '2D window head, jamb and sill details.', group: 'detail' },
  canvas_live_server: { name: 'Canvas engine (port 8787)', role: 'Part of the Designer Canvas runtime, which serves the 4-panel master sheets, the clickable specKey vector hit-boxes, redline sketches and live parameter redraws. It is the process the app talks to.', group: 'canvas' },
  canvas_live_engine: { name: 'Canvas drawing engine', role: 'Part of the Designer Canvas runtime, which serves the 4-panel master sheets, the clickable specKey vector hit-boxes, redline sketches and live parameter redraws.', group: 'canvas' },
  canvas_views: { name: 'Canvas views', role: 'Part of the Designer Canvas runtime, which serves the 4-panel master sheets, the clickable specKey vector hit-boxes, redline sketches and live parameter redraws.', group: 'canvas' },
  canvas_vectors: { name: 'Canvas vectors', role: 'Part of the Designer Canvas runtime, which serves the 4-panel master sheets, the clickable specKey vector hit-boxes, redline sketches and live parameter redraws.', group: 'canvas' },
  canvas_sketch_store: { name: 'Canvas sketch store', role: 'Part of the Designer Canvas runtime, which serves the 4-panel master sheets, the clickable specKey vector hit-boxes, redline sketches and live parameter redraws.', group: 'canvas' },
  outline_draft: { name: 'Box plotter', role: 'The old coarse zone-box plotter. Banned: it drew generic boxes instead of plotting onto the scanned walls.', group: 'banned' },
  outline_render: { name: 'Box plotter renderer', role: 'Rendered the box plotter’s output. Banned with it.', group: 'banned' },
}

export type EngineInfo = { id: string; file: string; name: string; role: string; group: EngineGroup; known: boolean }

/** 'automation/wall_detail.py' or 'wall_detail' -> what it is, in words. */
export function engineInfo(file: string): EngineInfo {
  const id = String(file || '')
    .trim()
    .replace(/\\/g, '/')
    .split('/')
    .pop()!
    .replace(/\.py$/, '')
  const def = ENGINE_INFO[id]
  return def
    ? { id, file, name: def.name, role: def.role, group: def.group, known: true }
    : {
        id,
        file,
        name: id || file,
        role: 'No plain-language definition yet — ask Blueprint what this one does.',
        group: 'other',
        known: false,
      }
}

/** 'wall_detail + matrix_cad_cs' -> ['wall_detail', 'matrix_cad_cs'] */
export function engineList(engineField: string): string[] {
  return String(engineField || '')
    .split(/\+|,|\/|&/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Every engine the contract names, grouped for display, each listed once. */
export function contractEngines(c: DrawingContract | null): Array<{ group: EngineGroup; label: string; engines: EngineInfo[] }> {
  const seen = new Map<string, EngineInfo>()
  const add = (file: string) => {
    const info = engineInfo(file)
    if (info.id && !seen.has(info.id)) seen.set(info.id, info)
  }
  for (const s of c?.stages ?? []) {
    for (const t of s.tools) add(t)
    for (const t of s.banned_tools) add(t)
  }
  for (const d of c?.proven_discipline_engines ?? []) for (const f of d.engine_files) add(f)
  // the runtime behind the Designer Canvas tab is not in the contract's tool lists — it is what serves them here
  for (const id of ['canvas_live_server', 'canvas_live_engine', 'canvas_views', 'canvas_vectors', 'canvas_sketch_store']) add(id)
  const groups: EngineGroup[] = ['shell', 'solve', 'draw', 'builder', 'sheet', 'detail', 'canvas', 'banned', 'other']
  return groups
    .map((group) => ({ group, label: ENGINE_GROUP_LABEL[group], engines: [...seen.values()].filter((e) => e.group === group) }))
    .filter((g) => g.engines.length > 0)
}

/** The four panels every room's master sheet carries (Blueprint's drawing contract, 2026-12-11 00:30Z). */
export const SHEET_PANELS: Array<{ n: string; title: string; text: string }> = [
  { n: '1', title: 'Enlarged CAD plan', text: 'The room’s plan drawn on the scanned walls: cut walls, doors with their swings, windows, fixtures and millwork, with the two section arrows.' },
  { n: '2', title: 'Primary wall — full height', text: 'The main wall drawn to its real width and height, with openings, clerestories and the vaulted or flat ceiling it meets.' },
  { n: '3', title: 'Cross-section / second wall', text: 'A true-scale cut through the room, so heights, datums and the ceiling profile can be read.' },
  { n: '4', title: 'Scan vs. scope', text: 'What the existing model has next to what the intent adds, so the 3D modelling cards can see the difference.' },
]

/** What each stage means in one or two sentences. Keyed by the contract's stage name. */
export const STAGE_PLAIN: Record<string, string> = {
  '1_floorplan_shell_scan':
    'The real model is read into a floorplan shell: every wall, column, door, window, roof plane and fixture at its true position. Every drawing is plotted onto this shell — never onto a guessed box.',
  '2_pattern_settings_binding':
    'Each room is matched to the templates it should be drawn from: a validated wall pattern (a saved drawing recipe) and a settings file (the numbers), fitted to the room’s real walls.',
  '3_vector_cad_compile':
    'The room-type’s own CAD engine draws the room true to scale — the four-panel master sheet and a standalone wall elevation. The box plotter is banned here.',
  '4_qa_gate_and_tool_loop':
    'A sheet only counts once it passes the five checks. Detail ideas worth building can be promoted into the 3D scope, and patterns that had to be invented become shared library templates.',
}

export const STAGE_PLAIN_ORDER = ['1_floorplan_shell_scan', '2_pattern_settings_binding', '3_vector_cad_compile', '4_qa_gate_and_tool_loop']

export const DISCIPLINE_LABEL: Record<string, string> = {
  kitchen_scullery: 'Kitchens & sculleries',
  master_and_guest_baths: 'Master & guest baths',
  closets_wardrobes: 'Closets & wardrobes',
  laundry_mudroom: 'Mud & laundry',
  bar_pantry_outdoor_grill: 'Bars, pantries & outdoor grills',
  fireplace_great_room: 'Fireplace / great rooms',
  whole_house_site_plan_elev_sect_det: 'Site, plans, elevations, sections & details',
}

// ---- which tool draws which room --------------------------------------------

export type PatternStatus = 'validated' | 'proving' | 'queued' | 'none'

export type RoomTypePlan = {
  discipline: string | null // a discipline with a proven engine = every room of this kind is drawn by one agent
  engine: string
  pattern: string
  patternStatus: PatternStatus
  upgrade: string | null
}

const NONE: string | null = null
const GD = 'wall_detail + matrix_cad_cs'
const GP = 'wall_detail + wall_pattern'
const GB = 'wall_detail + blueprint_cad_engine'
const BM = 'blueprint_cad_engine + matrix_cad_cs'

/**
 * Per room type: the best tool we have for it. Disciplines and their engines come from the contract's
 * proven_discipline_engines registry; patterns come from Blueprint's validated-pattern list and the
 * tool-upgrade backlog (UPG-01…07). 'none' = no pattern exists yet, so the room needs one drawn bespoke.
 */
export const ROOM_TYPE_PLANS: Record<string, RoomTypePlan> = {
  kitchen: { discipline: 'kitchen_scullery', engine: GB, pattern: 'kitchen_cooking_wall + kitchen_island', patternStatus: 'validated', upgrade: null },
  pantry: { discipline: 'bar_pantry_outdoor_grill', engine: GP, pattern: 'pantry_shelf_wall + pantry_tall_wall', patternStatus: 'validated', upgrade: null },
  dining: { discipline: NONE, engine: BM, pattern: 'dining_wine_buffet_wall', patternStatus: 'queued', upgrade: 'UPG-05' },
  great: { discipline: 'fireplace_great_room', engine: GD, pattern: 'fireplace_wall_shelves', patternStatus: 'validated', upgrade: null },
  living: { discipline: 'fireplace_great_room', engine: GD, pattern: 'media_wall', patternStatus: 'validated', upgrade: null },
  'game-room': { discipline: 'fireplace_great_room', engine: GD, pattern: 'media_wall', patternStatus: 'validated', upgrade: null },
  'media-bar': { discipline: 'fireplace_great_room', engine: GD, pattern: 'media_wall', patternStatus: 'validated', upgrade: null },
  bar: { discipline: 'bar_pantry_outdoor_grill', engine: GB, pattern: 'bar_service_wall', patternStatus: 'validated', upgrade: null },
  'commercial-bar': { discipline: 'bar_pantry_outdoor_grill', engine: GB, pattern: 'bar_service_wall', patternStatus: 'validated', upgrade: null },
  office: { discipline: NONE, engine: GB, pattern: 'office_bookcase_credenza', patternStatus: 'proving', upgrade: 'UPG-03' },
  entry: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  foyer: { discipline: NONE, engine: GP, pattern: 'foyer_bench_wall', patternStatus: 'validated', upgrade: null },
  hallway: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  stair: { discipline: NONE, engine: BM, pattern: 'stair_guardrail_wall', patternStatus: 'queued', upgrade: 'UPG-06' },
  loft: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  'primary-bedroom': { discipline: NONE, engine: BM, pattern: 'media_wall_bedroom → bedroom_headboard', patternStatus: 'proving', upgrade: 'UPG-04' },
  bedroom: { discipline: NONE, engine: BM, pattern: 'media_wall_bedroom → bedroom_headboard', patternStatus: 'proving', upgrade: 'UPG-04' },
  'primary-bath': { discipline: 'master_and_guest_baths', engine: GD, pattern: 'bath_vanity_wall + bath_shower_wall', patternStatus: 'validated', upgrade: null },
  bath: { discipline: 'master_and_guest_baths', engine: GD, pattern: 'bath_vanity_wall + bath_shower_wall', patternStatus: 'validated', upgrade: null },
  sauna: { discipline: 'master_and_guest_baths', engine: GD, pattern: 'bath_shower_wall', patternStatus: 'validated', upgrade: null },
  closet: { discipline: 'closets_wardrobes', engine: GP, pattern: 'closet_focal_wall + closet_side_wall', patternStatus: 'validated', upgrade: null },
  wic: { discipline: 'closets_wardrobes', engine: GP, pattern: 'closet_focal_wall + closet_side_wall', patternStatus: 'validated', upgrade: null },
  mud: { discipline: 'laundry_mudroom', engine: GP, pattern: 'mud_bench_wall', patternStatus: 'validated', upgrade: null },
  laundry: { discipline: 'laundry_mudroom', engine: GP, pattern: 'laundry_machine_wall', patternStatus: 'validated', upgrade: null },
  mech: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  storage: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  safe: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  garage: { discipline: NONE, engine: BM, pattern: 'garage_overhead_bay', patternStatus: 'proving', upgrade: 'UPG-07' },
  workshop: { discipline: NONE, engine: GP, pattern: 'workshop_bench_wall', patternStatus: 'validated', upgrade: null },
  gym: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  adu: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  patio: { discipline: NONE, engine: 'blueprint_cad_engine + droof_gen_patio', pattern: 'patio_colonnade', patternStatus: 'proving', upgrade: 'UPG-02' },
  porch: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  'outdoor-kitchen': { discipline: 'bar_pantry_outdoor_grill', engine: GB, pattern: 'bar_service_wall → outdoor_grill_hood', patternStatus: 'proving', upgrade: 'UPG-02' },
  pool: { discipline: NONE, engine: BM, pattern: '', patternStatus: 'none', upgrade: null },
  site: { discipline: 'whole_house_site_plan_elev_sect_det', engine: 'canvas_intent3_site', pattern: 'site plan sheet', patternStatus: 'validated', upgrade: null },
}

export const PATTERN_STATUS_LABEL: Record<PatternStatus, string> = {
  validated: 'Validated pattern',
  proving: 'Proving a new pattern',
  queued: 'Pattern queued next',
  none: 'No pattern yet — drawn bespoke',
}

// ---- the draw plan ----------------------------------------------------------

export type PlanRoom = { code: string; name: string; role: string | null; needs_2d: boolean | null }

export type ResolvedPlan = {
  discipline: string | null
  engine: string
  pattern: string
  settings: string
  patternStatus: PatternStatus
  upgrade: string | null
  /** the contract names this exact room (a binding written for it), as opposed to its room type */
  boundToRoom: boolean
}

export type DrawPlanRoom = PlanRoom & { plan: ResolvedPlan }

export type DrawBatch = {
  key: string
  /** who does the work, in words: "Closets & wardrobes — all 4 at once" */
  label: string
  discipline: string | null
  engine: string
  batched: boolean
  rooms: DrawPlanRoom[]
}

export type DrawPlan = {
  drawings: number
  workers: number
  batches: DrawBatch[]
  /** rooms with no pattern of their kind yet: each needs a one-off drawing */
  unbound: DrawPlanRoom[]
  /** rooms on the board that are not drawn (typed needs_2d = false, or house-level) */
  skipped: number
}

/**
 * The contract's binding for one room, by room number ('room_110' or '110'). Never guessed from the name,
 * and only for the project the contract was written for — room 110 of another house is another room.
 */
export function bindingForRoom(c: DrawingContract | null, code: string, projectId?: string): RoomBinding | null {
  const n = String(code || '').trim().toLowerCase().replace(/^room_/, '')
  if (!n || !c || !projectId || c.project_id !== projectId) return null
  return c.room_bindings.find((b) => b.room_id.toLowerCase().replace(/^room_/, '') === n) ?? null
}

export function resolvePlan(c: DrawingContract | null, room: PlanRoom, projectId?: string): ResolvedPlan {
  const role = normaliseRole(room.role)
  const typed = role ? ROOM_TYPE_PLANS[role] : undefined
  const binding = bindingForRoom(c, room.code, projectId)
  return {
    discipline: typed?.discipline ?? null,
    engine: binding?.engine || typed?.engine || 'wall_detail + matrix_cad_cs',
    pattern: binding?.pattern || typed?.pattern || '',
    settings: binding?.settings || '',
    patternStatus: binding ? (/proving/i.test(binding.pattern) ? 'proving' : 'validated') : (typed?.patternStatus ?? 'none'),
    upgrade: typed?.upgrade ?? null,
    boundToRoom: !!binding,
  }
}

/**
 * One worker per drawing — unless every room of a kind shares a proven builder, in which case one worker
 * draws them all in a pass (the closets, the baths). Pure: nothing here starts a drawing.
 */
export function buildDrawPlan(
  rooms: PlanRoom[],
  c: DrawingContract | null,
  projectId?: string,
): DrawPlan {
  const included: DrawPlanRoom[] = []
  let skipped = 0
  for (const r of rooms) {
    if (isHouseSection(String(r.code || ''))) continue
    // "[Retired Bucket — …]" rows are where lines were parked while a card moved; they are not rooms
    const retired = /^\[retired/i.test(String(r.name || '').trim())
    // a room the contract binds is drawn unless the board says "no drawing" for it (a person typed that)
    const drawn = !retired && (r.needs_2d === true || (r.needs_2d !== false && bindingForRoom(c, r.code, projectId) != null))
    if (!drawn) {
      if (r.needs_2d != null) skipped++
      continue
    }
    included.push({ ...r, role: normaliseRole(r.role), plan: resolvePlan(c, r, projectId) })
  }

  const groups = new Map<string, DrawPlanRoom[]>()
  const singles: DrawPlanRoom[] = []
  for (const r of included) {
    const d = r.plan.discipline
    // a discipline counts as shared when the contract lists it, or (contract unreachable) when it is one of
    // the seven the contract has registered so far — never on a guess made per room
    if (d && (c ? c.proven_discipline_engines.some((x) => x.discipline === d) : d in DISCIPLINE_LABEL)) {
      const list = groups.get(d)
      if (list) list.push(r)
      else groups.set(d, [r])
    } else {
      singles.push(r)
    }
  }

  const batchEngine = (d: string, fallback: string): string => {
    const files = c?.proven_discipline_engines.find((x) => x.discipline === d)?.engine_files ?? []
    // the group's own builder leads; the shared drawing engines ride along under it
    const shared = new Set(['wall_detail', 'blueprint_cad_engine', 'matrix_cad_cs', 'wall_pattern'])
    const infos = files.map((f) => engineInfo(f))
    const own = infos.filter((i) => !shared.has(i.id)).map((i) => i.name)
    return own.length ? own.join(' + ') : fallback
  }

  const batches: DrawBatch[] = []
  for (const [d, list] of groups) {
    const label = DISCIPLINE_LABEL[d] ?? d
    batches.push({
      key: 'discipline:' + d,
      label: list.length > 1 ? `${label} — all ${list.length} at once, one agent` : `${label} — one agent`,
      discipline: d,
      engine: batchEngine(d, list[0]!.plan.engine),
      batched: list.length > 1,
      rooms: list,
    })
  }
  for (const r of singles) {
    batches.push({
      key: 'single:' + r.code,
      label: `${r.code} ${r.name} — one agent`,
      discipline: null,
      engine: engineList(r.plan.engine).map((f) => engineInfo(f).name).join(' + ') || r.plan.engine,
      batched: false,
      rooms: [r],
    })
  }
  // the shared builders first (biggest group first), then the one-off rooms in board order
  batches.sort((a, b) => Number(b.batched) - Number(a.batched) || (a.batched ? b.rooms.length - a.rooms.length : 0))

  return {
    drawings: included.length,
    workers: batches.length,
    batches,
    unbound: included.filter((r) => r.plan.patternStatus === 'none'),
    skipped,
  }
}
