// PROCESSES: the kinds of job a project can follow (table intent_processes). The process picks the stage pack
// Blueprint compiles the work order from. A new process is a row in the table, not a code change.
// (Mitch 2026-11-17: "design intent essentially needs a new process we can choose from so it knows what process
// to follow when setting up the work order".)

export type ProcessRow = {
  key: string
  title: string
  description: string
  status: 'live' | 'draft'
  sort: number
  // What the board of this process is made of and whether it has a 2D drawing step AFTER the lock (migration 20261120073600).
  // has_2d says nothing about the 2D drawn BEFORE the lock: since 17 December 2026 a room's design intent is drawn
  // and approved on the Designer Canvas before Lock & Emit, and whether a process asks for that approval is
  // decided in src/lib/emit-approval-check.ts (approvalAsked), not here.
  //   rooms = a room board pushed from the model scan (Draft 1 to Draft 2, Draft 2 to Draft 3)
  //   frame = one house-level section of frame lines pushed from the engineer's set: no rooms, no room scan
  // (Mitch 2026-11-20 07:33Z: "for engineerering it shoudlnt have to scan the rooms though why is it in ui")
  board: 'rooms' | 'frame'
  has_2d: boolean
  // The version of the stage pack a work order of this process is compiled from (migration 20261215054500).
  // Blueprint compiles from its own working copy of the pack; this repository holds a copy of it under
  // stages/<key>/pack.json. Empty until it is recorded. Lock & Emit refuses a contract from a live process
  // while it is empty (src/lib/emit-refusals.ts).
  pack_version: number | null
  // false when the pack version could not be read (a lost connection, or an app answering before the migration
  // has run). pack_version is then null as well, but that says nothing was read, not that nothing is recorded:
  // an emit then says that the pack version could not be read (work order of 14 December 2026, second correction).
  packVersionRead: boolean
  // THE PACK RECORD (migration 20261217120000_process_pack_record.sql): which keys of Blueprint's stage pack
  // of this process have work. Blueprint's pack_sync.py writes it at every pack push (POST /api/processes).
  // src/lib/emit-pack-check.ts reads it: a ticked sheet card or builder nothing would be built for is
  // refused at Lock & Emit. Not there before the migration has run, or before the first push.
  pack_keys?: unknown
}

export type ProcessShape = { board: 'rooms' | 'frame'; has2d: boolean }

// FLOW (2026-11-21, migration 20261121220000 era): which step pack the progress tracker shows.
// The board/has_2d pair answered "rooms or frame lines, 2D step or not" — two catalog products later that
// is no longer enough, because both of them GENERATE a sheet set as their deliverable, which the old
// five-step model has no step for at all.
//   rooms  — board → review → lock → build        (D1→D2, D2→D3. Until 17 December 2026 a 2D step stood between lock
//            and build; the tracker still shows it for a process whose row says has_2d true. Draft 1 to Draft 2 says
//            false since migration 20261218120000: its 2D is drawn and approved on the canvas BEFORE the lock)
//   frame  — board → review → lock → build        (engineer set → 3D frame; the engineer's set is its 2D)
//   lite   — board → review → lock → build → sheets (catalog framing package: members sized by calculation
//            from the plan model, no engineer set; the sheet set — framing plans, 3D views, takeoff — is
//            generated, so it gets its own step)
//   study  — board → review → lock → generate → package (the $99 study set: one plan row to confirm, then
//            pure generation in the open project — STUDY layouts, elevations, upsell page — then packaging
//            for the Shopify listing. No decisions, no 2D outlines)
//   package — board → review → lock → build (2026-12-13: the Draft 1 core set and the Custom Contract. The
//            contract says what to compile — the sheet cards, builders and rooms picked at Lock & Emit — so
//            the review before the lock is the house's; the other rooms are reviewed per package, when picked)
export type FlowKey = 'rooms' | 'frame' | 'lite' | 'study' | 'package'

const FLOW_BY_KEY: Record<string, FlowKey> = {
  d1_to_d2: 'rooms',
  d2_to_d3: 'rooms',
  eng_frame: 'frame',
  eng_frame_lite: 'lite',
  study_set: 'study',
  d1_build: 'package',
  custom: 'package',
}

export function flowOf(p: ProcessRow): FlowKey {
  return FLOW_BY_KEY[p.key] || (p.board === 'frame' ? 'frame' : 'rooms')
}

export const DEFAULT_PROCESS = 'd1_to_d2'

// What the pages fall back to when the table cannot be read (before the migration has run, or a read error):
// the one process that has always existed, so no page breaks and no project loses its label.
export const FALLBACK_PROCESSES: ProcessRow[] = [
  // the table could not be read, so neither could the pack version
  { key: 'd1_to_d2', title: 'Draft 1 to Draft 2', description: '', status: 'live', sort: 10, board: 'rooms', has_2d: false, pack_version: null, packVersionRead: false },
]

// The shape a process has when the table does not say (a database read before migration 20261120073600 has run):
// the one frame process that exists. Every other process is a room board with a 2D step, as before the columns existed.
// (Draft 1 to Draft 2 is NOT given "no 2D step" here: a database that old says nothing, and scripts/test-libs.mjs pins
// this table. Its row says has_2d false since migration 20261218120000.)
const SHAPE_WHEN_NOT_SAID: Record<string, { board: 'rooms' | 'frame'; has_2d: boolean }> = {
  eng_frame: { board: 'frame', has_2d: false },
}

type RawProcess = Omit<ProcessRow, 'board' | 'has_2d' | 'pack_version' | 'packVersionRead'> & { board?: unknown; has_2d?: unknown; pack_version?: unknown }

/** `packVersionRead` false = the row was read without the pack version (loadProcesses says when) */
function withShape(r: RawProcess, packVersionRead = false): ProcessRow {
  const fb = SHAPE_WHEN_NOT_SAID[r.key] || { board: 'rooms' as const, has_2d: true }
  return {
    ...r,
    board: r.board === 'frame' || r.board === 'rooms' ? r.board : fb.board,
    has_2d: typeof r.has_2d === 'boolean' ? r.has_2d : fb.has_2d,
    pack_version: typeof r.pack_version === 'number' ? r.pack_version : null,
    packVersionRead,
  }
}

export function shapeOf(p: ProcessRow): ProcessShape {
  return { board: p.board, has2d: p.has_2d }
}

type Reader = {
  from: (table: string) => { select: (cols: string) => { order: (col: string) => PromiseLike<{ data: unknown; error: unknown }> } }
}

export async function loadProcesses(supabase: unknown): Promise<ProcessRow[]> {
  const read = async (cols: string): Promise<RawProcess[] | null> => {
    try {
      const { data, error } = await (supabase as Reader).from('intent_processes').select(cols).order('sort')
      return error ? null : ((data || []) as RawProcess[])
    } catch {
      return null
    }
  }
  // One read with every column, the pack version and the pack record included.
  const whole = await read('key, title, description, status, sort, board, has_2d, pack_version, pack_keys')
  if (whole && whole.length > 0) return whole.map((r) => withShape(r, true))
  // The pack version could not be read: a lost connection, or an app answering before migration 20261215054500 or 20261217120000 (pack_keys)
  // has run. The processes are then read without it, so no page breaks. Every row says that the pack version
  // was not read (packVersionRead), so an emit says "the pack version could not be read; try again" and not
  // that none is recorded.
  const rows = (await read('key, title, description, status, sort, board, has_2d')) ?? (await read('key, title, description, status, sort'))
  if (!rows || rows.length === 0) return FALLBACK_PROCESSES
  return rows.map((r) => withShape(r, false))
}

export function processOf(processes: ProcessRow[], key: string | null | undefined): ProcessRow {
  const k = key || DEFAULT_PROCESS
  return processes.find((p) => p.key === k) || withShape({ key: k, title: k, description: '', status: 'draft', sort: 999 })
}
