// Rows a test starts the in-memory database with: one project that passes every lock gate, so a test
// changes only the one thing it is about. Shapes follow the real tables.
export const standard = (slug, version, active = true) => ({ slug, version, active })

export const STANDARDS = [
  standard('page-a100', 5), standard('enscape-rendering-pipeline', 4), standard('page-a101', 6), standard('d1-playbook', 1), standard('page-a102', 7),
  standard('dimension-plan-standard', 1), standard('page-a103', 6), standard('page-a105', 11), standard('page-a106', 12),
  standard('exterior-elevations-cuts-details', 15), standard('page-a100-2', 6), standard('site-plan-standard', 7), standard('d1-to-d2-runbook', 8),
  standard('views-first-interior-pipeline', 1),
  // per-card table documents (SHEET_CARD_DOC_SLUGS)
  standard('page-a100-3', 2), standard('procedure-revit-bridge-sloped-site-grading-and-schwan-plan', 3),
  standard('modeling-discipline', 4),
  standard('page-a104', 9), standard('page-a106-2', 2),
  standard('page-a106-1', 3), standard('page-a106-4', 4),
  standard('details-standard', 5), standard('page-a106-3', 2), standard('page-a106-6', 2), standard('page-a106-7', 2), standard('page-a106-8', 2),
  standard('page-a105-1', 2),
  standard('page-a106-5', 2),
  standard('render-tool-prompt-library', 3), standard('page-a100-1', 2), standard('page-a107-exterior-3d', 2),
  standard('page-a100-4', 2), standard('page-a100-5', 1), standard('pool-design-standard', 2),
  standard('deubner-master-procedures', 2), standard('page-a107-interiors', 6), standard('page-a400-stairs', 2),
  standard('room-foyers', 1), standard('room-workshops', 1), standard('room-media-bars', 1), standard('room-commercial-bars', 2),
  // global, house, room, interior-domain and MEP trade packs
  standard('design-build-standard', 10), standard('d2-graphic-standard', 8), standard('detailed-2d-drawings', 6),
  standard('d2-playbook', 4), standard('component-library', 5), standard('library-index', 3),
  standard('room-kitchens', 6), standard('room-pantries', 2), standard('room-bars', 2), standard('room-bathrooms', 4),
  standard('room-closets', 3), standard('room-laundry', 2), standard('room-mudrooms', 2), standard('room-great-room-fireplace', 3),
  standard('interior-design-preplan', 3), standard('procedure-revit-bridge-live-casework-wall-build', 2),
  standard('procedure-revit-bridge-live-kitchen-build', 2), standard('procedure-revit-bridge-room-interior-sheet', 2),
  standard('electrical-plan-standard', 6), standard('lighting-standard', 7), standard('page-a108-1', 8),
  standard('plumbing-plan-standard', 4), standard('page-a109-1', 5),
  standard('hvac-plan-standard', 3), standard('page-a110-1', 4), standard('architectural-mep-coordination', 2),
]

// The pack record of each process that offers builders, as the app holds it (intent_processes.pack_version, pack_keys;
// migration 20261217120000_process_pack_record.sql fills the same four). Made on 17 December 2026 from Blueprint's packs
// (custom v2, d1_build v2, d1_to_d2 v1, d2_to_d3 v1) by the function pack_sync.py carries. Since that day Lock & Emit
// refuses a package of a process with no pack record, so a project "ready to lock" has one.
export const PACK_RECORDS = {
  custom: {"builders":{"builder-hybrid-framing-check":{"by_room":false,"item":false,"serves":true},"builder-interior-room-3d":{"by_room":true,"item":false,"serves":true},"builder-material-enscape":{"by_room":false,"item":false,"serves":true},"builder-model-tightener":{"by_room":false,"item":false,"serves":true},"builder-opening-schedule":{"by_room":false,"item":false,"serves":true},"builder-room-program-frank":{"by_room":false,"item":false,"serves":true},"builder-set-qa-packager":{"by_room":false,"item":true,"serves":true},"builder-site-grading":{"by_room":false,"item":false,"serves":true}},"cards":{"a100":{"by_room":false,"serves":true},"a100-1":{"by_room":false,"serves":true},"a100-2":{"by_room":false,"serves":true},"a100-4":{"by_room":false,"serves":true},"a101":{"by_room":false,"serves":true},"a102":{"by_room":false,"serves":true},"a103":{"by_room":false,"serves":true},"a105-a106":{"by_room":false,"serves":true},"a105-1":{"by_room":false,"serves":true},"a106-4":{"by_room":false,"serves":true},"a106-5":{"by_room":false,"serves":true},"a106-6-8":{"by_room":false,"serves":true},"a107":{"by_room":true,"serves":true},"a400":{"by_room":false,"serves":true},"a108-1":{"by_room":false,"serves":true},"a109-1":{"by_room":false,"serves":true},"a110":{"by_room":false,"serves":true}},"format":1,"pack_version":2,"selection":true,"stage":"custom"},
  d1_build: {"builders":{"builder-hybrid-framing-check":{"by_room":false,"item":false,"serves":true},"builder-interior-room-3d":{"by_room":true,"item":false,"serves":true},"builder-material-enscape":{"by_room":false,"item":false,"serves":true},"builder-model-tightener":{"by_room":false,"item":false,"serves":true},"builder-opening-schedule":{"by_room":false,"item":false,"serves":true},"builder-room-program-frank":{"by_room":false,"item":false,"serves":true},"builder-set-qa-packager":{"by_room":false,"item":true,"serves":true},"builder-site-grading":{"by_room":false,"item":false,"serves":true}},"cards":{"a100":{"by_room":false,"serves":true},"a100-2":{"by_room":false,"serves":true},"a101":{"by_room":false,"serves":true},"a102":{"by_room":false,"serves":true},"a103":{"by_room":false,"serves":true},"a105-a106":{"by_room":false,"serves":true}},"format":1,"pack_version":2,"selection":true,"stage":"d1_build"},
  d1_to_d2: {"builders":{},"cards":{},"format":1,"pack_version":1,"selection":false,"stage":"d1_to_d2"},
  d2_to_d3: {"builders":{},"cards":{},"format":1,"pack_version":1,"selection":false,"stage":"d2_to_d3"},
}
const withPack = (row) => (PACK_RECORDS[row.key] ? { ...row, pack_version: PACK_RECORDS[row.key].pack_version, pack_keys: PACK_RECORDS[row.key] } : row)

// pack_version: the version of the stage pack recorded on the process (stages/<key>/pack.json), as the migration
// 20261215054500 records it for every process that is live. The repository holds a copy of each pack.
export const PROCESSES = [
  { key: 'd1_to_d2', title: 'Draft 1 to Draft 2', description: '', status: 'live', sort: 10, board: 'rooms', has_2d: true, pack_version: 1 },
  { key: 'd2_to_d3', title: 'Draft 2 to Draft 3', description: '', status: 'live', sort: 20, board: 'rooms', has_2d: true, pack_version: 1 },
  { key: 'eng_frame', title: 'Engineer set to 3D frame', description: '', status: 'live', sort: 30, board: 'frame', has_2d: false, pack_version: 3 },
  { key: 'eng_frame_lite', title: 'Framing package', description: '', status: 'live', sort: 40, board: 'rooms', has_2d: false, pack_version: 3 },
  { key: 'study_set', title: 'Study set', description: '', status: 'live', sort: 50, board: 'rooms', has_2d: false, pack_version: 4 },
  { key: 'd1_build', title: 'Draft 1 core set', description: '', status: 'live', sort: 60, board: 'rooms', has_2d: true, pack_version: 2 },
  { key: 'custom', title: 'Custom Contract', description: '', status: 'live', sort: 70, board: 'rooms', has_2d: true, pack_version: 2 },
  { key: 'new_process', title: 'A process not yet live', description: '', status: 'draft', sort: 80, board: 'rooms', has_2d: true },
].map(withPack)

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

/** a fetch reply carrying JSON, as the portal's REST API answers */
export const jsonResponse = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

/** Blueprint's channels in the portal, as the real list stands: one per person it works with, named for that person */
export const BLUEPRINT_CHANNELS = [
  { id: 'blueprint-mitch', name: 'mitch', channel_type: 'dm', agent_id: 'agent-blueprint' },
  { id: 'blueprint-juanito', name: 'juanito', channel_type: 'chat', agent_id: 'agent-blueprint' },
  { id: 'blueprint-scratch', name: 'scratch', channel_type: 'channel', agent_id: 'agent-blueprint' },
  { id: 'blueprint-michael', name: 'michael', channel_type: 'dm', agent_id: 'agent-blueprint' },
]

/**
 * The portal as seen by the app: reads of portal_users and portal_channels are answered from `people`
 * (by email), every write is recorded. Returns the recorded calls.
 */
export function portalFor(people = {}) {
  return captureFetch((call) => {
    if (call.method !== 'GET') return { ok: true, status: 201 }
    if (call.url.includes('/portal_users?')) {
      const email = decodeURIComponent((call.url.match(/email=eq\.([^&]+)/) || [])[1] || '').toLowerCase()
      return jsonResponse(Object.values(people).filter((person) => String(person.email).toLowerCase() === email))
    }
    if (call.url.includes('/portal_channels?')) return jsonResponse(BLUEPRINT_CHANNELS)
    return jsonResponse([])
  })
}

export const MICHAEL = { id: 'portal-michael', email: 'michael@example.test', name: 'Michael' }
export const MITCH = { id: 'portal-mitch', email: 'mitch@example.test', name: 'Mitchell' }

/** the notices written to the portal: { channel, content } */
export const notices = (calls) => calls.filter((c) => c.method === 'POST' && c.url.includes('portal_messages')).map((c) => ({ channel: c.body.channel_id, content: c.body.content }))

/** a request to a machine route: the shared secret header, a JSON body */
export const postJson = (path, body, headers = {}) =>
  new Request('http://test.local' + path, { method: 'POST', headers: { 'x-prefill-secret': 'prefill-secret', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

/** the body of a route's JSON answer */
export const jsonOf = async (res) => JSON.parse(await res.text())

/** the app's own cookie jar for a test: resets it and returns what the app wrote */
export function cookieJar() {
  globalThis.__codieCookies = new Map()
  return globalThis.__codieCookies
}
