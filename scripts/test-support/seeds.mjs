// Rows a test starts the in-memory database with: one project that passes every lock gate, so a test
// changes only the one thing it is about. Shapes follow the real tables.
export const standard = (slug, version, active = true) => ({ slug, version, active })

export const STANDARDS = [
  standard('page-a100', 5), standard('enscape-rendering-pipeline', 4), standard('page-a101', 6), standard('d1-playbook', 1), standard('page-a102', 7),
  standard('dimension-plan-standard', 1), standard('page-a103', 6), standard('page-a105', 11), standard('page-a106', 12),
  standard('exterior-elevations-cuts-details', 15), standard('page-a100-2', 6), standard('site-plan-standard', 7), standard('d1-to-d2-runbook', 8),
  standard('views-first-interior-pipeline', 1),
]

export const PROCESSES = [
  { key: 'd1_to_d2', title: 'Draft 1 to Draft 2', description: '', status: 'live', sort: 10, board: 'rooms', has_2d: true },
  { key: 'd2_to_d3', title: 'Draft 2 to Draft 3', description: '', status: 'live', sort: 20, board: 'rooms', has_2d: true },
  { key: 'eng_frame', title: 'Engineer set to 3D frame', description: '', status: 'live', sort: 30, board: 'frame', has_2d: false },
  { key: 'eng_frame_lite', title: 'Framing package', description: '', status: 'live', sort: 40, board: 'rooms', has_2d: false },
  { key: 'study_set', title: 'Study set', description: '', status: 'live', sort: 50, board: 'rooms', has_2d: false },
  { key: 'd1_build', title: 'Draft 1 core set', description: '', status: 'live', sort: 60, board: 'rooms', has_2d: true },
  { key: 'custom', title: 'Custom Contract', description: '', status: 'live', sort: 70, board: 'rooms', has_2d: true },
  { key: 'new_process', title: 'A process not yet live', description: '', status: 'draft', sort: 80, board: 'rooms', has_2d: true },
]

export const KINDS = [
  { kind: 'context', family: 'context', label: 'Context', executable: false, status: 'locked', stage_scope: null, active: true },
  { kind: 'sheet.annotate', family: 'sheet', label: 'Annotate a sheet', executable: true, status: 'locked', stage_scope: null, active: true },
]

export const houseRow = (review_state = 'confirmed') => ({ id: 'house', project_id: 'p1', section_code: 'HOUSE', name: 'House-Level (global)', review_state, sort_order: 0, model_state: {} })

/** a room that is typed (role + a 2D answer), so the typed contract can be built from it */
export const roomRow = (n, extra = {}) => ({
  id: 'room' + n,
  project_id: 'p1',
  section_code: String(n),
  name: extra.name || 'Kitchen ' + n,
  role: extra.role === undefined ? 'kitchen' : extra.role,
  needs_2d: extra.needs_2d === undefined ? false : extra.needs_2d,
  review_state: extra.review_state || 'confirmed',
  sort_order: n - 100,
  model_state: {},
  level: 'Level 1',
  sheet_group: 'A107',
})

export const PROJECT_ID = 'p1'

/**
 * One project, ready to lock unless a test says otherwise.
 *  process  the project's process (default d1_build)
 *  rooms    its board (default: the house row and one typed room)
 *  typed    false = the room has no role and no 2D answer, so the typed contract cannot be built
 */
export function emitSeed({ process = 'd1_build', rooms, typed = true, standards, emissions, decisions, opens, images } = {}) {
  const db = {
    intent_projects: [{ id: PROJECT_ID, name: 'Example', client: null, emitted_version: 0, process, status: 'draft', created_by: null }],
    intent_processes: PROCESSES,
    intent_rooms: rooms || [houseRow(), typed ? roomRow(101) : roomRow(101, { role: null, needs_2d: null })],
    intent_decisions: decisions || [],
    intent_open_questions: opens || [],
    intent_redline_notes: [],
    intent_inspo_images: images || [],
    intent_emissions: emissions || [],
    intent_standards: standards || STANDARDS,
    intent_kinds: KINDS,
    intent_model_rules: [],
    intent_defaults: [],
  }
  return db
}

/** what a person ticked on the Lock & Emit page, in the shape the server action passes on */
export const ticked = (cards = [], builders = [], rooms = []) => ({ cards, builders, rooms })

/** Replaces fetch for one test: every call is recorded and answered with a 200. `calls` holds { url, body }. */
export function captureFetch(reply = () => ({ ok: true, status: 200 })) {
  const calls = []
  globalThis.fetch = async (url, init) => {
    const call = { url: String(url), method: (init && init.method) || 'GET', headers: (init && init.headers) || {}, body: null }
    if (init && typeof init.body === 'string') {
      try { call.body = JSON.parse(init.body) } catch { call.body = init.body }
    }
    calls.push(call)
    return reply(call)
  }
  return calls
}

/** The portal settings the server reads, for one test. Returns a function that puts them back. */
export function setEnv(values) {
  const before = {}
  for (const [k, v] of Object.entries(values)) {
    before[k] = process.env[k]
    if (v == null) delete process.env[k]
    else process.env[k] = v
  }
  return () => {
    for (const [k, v] of Object.entries(before)) {
      if (v == null) delete process.env[k]
      else process.env[k] = v
    }
  }
}
