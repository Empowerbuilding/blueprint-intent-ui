// The approval before the lock (Mitch's ruling of 17 December 2026, 12:12 PM Central: follow Michael's workflow).
//
// A room's 2D design-intent drawing is drawn and approved on the Designer Canvas BEFORE Lock & Emit. After
// the lock the build runs through; nobody approves a room inside a run. So the lock is where the approval
// is asked: Lock & Emit refuses, with one reason that names the rooms, while a room that needs 2D is not
// approved. Nothing is emitted on that refusal: no emission row, no version, no notice.
//
//   WHO IS ASKED   a room of the board whose "needs 2D" is not a plain no (yes, or nobody has said), that is
//                  not the HOUSE section, and that is in the package of the contract (a Draft 1 core set or
//                  Custom Contract waits only for the rooms ticked for it). A room marked "no 2D" is never asked.
//   APPROVED       BOTH (addendum C4; Mitch's ruling of 18 December 2026, 11:12 AM Central: a room that needs a 2D drawing
//                  must be approved ON THE CANVAS before it can be locked; an agreement on the board alone is never enough):
//                  intent_rooms.review_state is "2d_approved" (what the ✓ Approve of the Designer Canvas sets,
//                  src/app/api/canvas/rooms/[id]/lock/route.ts, and what an unlock takes back) AND the saved canvas state
//                  holds a record OF THE ROOM'S OWN whose approved is exactly true (canvasApproved below: the one decision).
//                  Whether other rooms carry a sheet changes nothing. A room with needs_2d false is not asked at all.
//   COULD NOT LOOK the saved canvas state is missing, names another project, or cannot be read: that is an ERROR, never a
//                  pass (canvasLook below). The lock is refused and the reason says what could not be looked at.
//   WHICH PROCESS  the process says whether it asks (approvalAsked below): the pack record Blueprint writes
//                  for the process when it carries the answer ("approval_before_lock": true | false in
//                  intent_processes.pack_keys), else the app's own short list (APPROVAL_BEFORE_LOCK).
//
// The second half of this file is what the contract carries of an approved sheet: rooms[].canvas of the
// typed contract ({ approved, roomVersion, sheet_url, spec }, src/lib/emit-v2.ts), read from the copy of
// the canvas state the app saves at every approval and redraw (src/lib/canvas-matrix.ts). Blueprint's
// compiler reads rooms[].canvas.approved on the emitted contract (automation/work_order_compile_v2.py,
// prelock_approvals).
//   WHICH ENTRY    the entry of a room in that state is found by its ID first ("106": what the Designer Canvas posts to the
//                  lock route, which writes intent_rooms by it); its code is a label there ("RM 106") and only the second way in.
//   WHOSE STATE    the state names its project (project_id); a state that names another project is a foreign copy: no
//                  sheet is taken from it and a warning says so. A state that names none is used, and said "not checked".
//
// PURE: no database, no clock, no network. Relative imports and erasable types only.

export const APPROVED_STATE = '2d_approved'

/** The processes that ask for the approval before the lock when their pack record does not say. One line per
 *  process; a process that is not listed does not ask. Draft 1 to Draft 2 is the step the ruling is about. */
export const APPROVAL_BEFORE_LOCK: Record<string, boolean> = {
  d1_to_d2: true,
}

/** the key of the pack record (intent_processes.pack_keys) that overrules the list above, when it is a plain true or false */
export const PACK_KEY_APPROVAL = 'approval_before_lock'

export type ApprovalAsked = { asked: boolean; why: string }

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const isHouse = (code: string) => code.trim().toUpperCase() === 'HOUSE'
const isConcept = (code: string) => code.trim().toUpperCase() === 'CONCEPT'
const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim()

/** the key of a process as the list is read by: without blanks round it and in lower case ("D1_TO_D2" is d1_to_d2) */
export const processKey = (key: unknown): string => clean(key).toLowerCase()

/** Does this process ask for the approval before the lock, and where does the answer come from. */
export function approvalAsked(process: { key: string; title?: string | null }, pack?: { pack_keys?: unknown } | null): ApprovalAsked {
  const title = clean(process.title) || clean(process.key)
  const said = isObject(pack?.pack_keys) ? (pack!.pack_keys as Record<string, unknown>)[PACK_KEY_APPROVAL] : undefined
  if (said === true) return { asked: true, why: 'the stage pack of ' + title + ' asks for it (pack record, ' + PACK_KEY_APPROVAL + ')' }
  if (said === false) return { asked: false, why: 'the stage pack of ' + title + ' does not ask for it (pack record, ' + PACK_KEY_APPROVAL + ')' }
  if (APPROVAL_BEFORE_LOCK[processKey(process.key)] === true) return { asked: true, why: 'the process ' + title + ' asks for it (the app\'s own list)' }
  return { asked: false, why: 'the process ' + title + ' does not ask for it' }
}

export type ApprovalRoom = {
  section_code: string
  name: string
  needs_2d: boolean | null | undefined
  review_state: string | null | undefined
  /** false = the room is not in the package of this contract. Left out = it is. */
  in_package?: boolean
}
/** (C4) why a room waits. "board" = the board does not say 2d_approved (not reviewed / reviewed, not approved). The other four
 *  are rooms AGREED ON THE BOARD whose sheet is not approved on the canvas: "no_sheet" = the canvas holds no sheet of it;
 *  "sheet_not_approved" = the canvas shows its sheet with another status; "named_twice" = the state names the room twice, so
 *  its record cannot be read; "not_looked" = the saved canvas state could not be looked at as a whole (ApprovalCheck.problem). */
export type WaitingReason = 'board' | 'no_sheet' | 'sheet_not_approved' | 'named_twice' | 'not_looked'
export type WaitingRoom = {
  section_code: string
  name: string
  review_state: string
  /** (C4) why it waits, as a word a client can switch on */
  reason: WaitingReason
  /** (C4) the same in plain words, as the page and the refusal say it: "agreed on the board, but the canvas holds no sheet of it" */
  says: string
}
export type ApprovalCheck = {
  asked: boolean
  why: string
  /** rooms that must be approved before the lock */
  needed: number
  approved: number
  waiting: WaitingRoom[]
  /** (C4) null, or one sentence: what of the saved canvas state could not be looked at. Set only when the process asks and at
   *  least one room is asked; the gate then refuses (ready false) and every asked room waits. */
  problem: string | null
  /** true = this gate does not refuse a Lock & Emit pressed now */
  ready: boolean
}

/** must this room be approved before the lock, when the process asks */
export function roomAsked(room: ApprovalRoom): boolean {
  return room.needs_2d !== false && !isHouse(String(room.section_code ?? '')) && room.in_package !== false
}

/** approved ON THE BOARD: one half of the approval (the other half is the room's canvas record, canvasApproved) */
export const roomApproved = (room: { review_state?: string | null }): boolean => room.review_state === APPROVED_STATE

/** THE DECISION ON A CANVAS RECORD (C4): is this record an approval. The one place where it is decided, for the gate and for
 *  what the contract carries. Only ONE answer is a yes: a record (an object, not a list) whose "approved" is exactly the truth
 *  value true. The words "true", "false", "False", "no", the numbers 1 and 0, null, a list, an object, an empty record, a
 *  record without the key and no record at all are all a NO. */
export const canvasApproved = (record: unknown): boolean => isObject(record) && record.approved === true

const STATE_WORDS: Record<string, string> = { unreviewed: 'not reviewed yet', confirmed: 'reviewed, not approved', defaults_accepted: 'defaults accepted, not approved' }

/** what the canvas says of a sheet that is not approved, for the words of a waiting room */
const statusWords = (status: unknown): string =>
  typeof status === 'string' && status.trim()
    ? 'the canvas shows its sheet as ' + JSON.stringify(status.slice(0, 40)) + ', not as approved'
    : status === undefined || status === null || status === ''
      ? 'the canvas shows its sheet with no status, so not as approved'
      : 'the canvas shows its sheet with a status that is not the word "approved"'

/** (C4) Why this room is not approved, or null when it is: approved on the board AND its own canvas record says approved
 *  exactly true. The words tell the cases apart because the cure differs. look = canvasLook() of the saved canvas state. */
export function whyWaiting(room: { section_code: string; review_state?: string | null }, look: CanvasLook): { reason: WaitingReason; says: string } | null {
  if (!roomApproved(room)) {
    const state = clean(room.review_state) || 'not set'
    return { reason: 'board', says: STATE_WORDS[state] || state }
  }
  if (!look.ok) return { reason: 'not_looked', says: 'agreed on the board; its sheet on the canvas could not be looked at' }
  const entry = look.entries.get(clean(room.section_code))
  if (!entry) return { reason: 'no_sheet', says: 'agreed on the board, but the canvas holds no sheet of it' }
  if (entry.status === NAMED_TWICE) return { reason: 'named_twice', says: 'agreed on the board, but the saved canvas state names it twice, so which sheet was approved cannot be told' }
  if (canvasApproved(canvasRecordOf(entry))) return null
  return { reason: 'sheet_not_approved', says: 'agreed on the board, but ' + statusWords(entry.status) }
}

/** The decision of the gate: who is asked, who is approved, who is still waiting.
 *  look = canvasLook(<the saved canvas state>, <project id>). (C4) A room is approved only when the board says 2d_approved AND
 *  the look finds a record of its own that says approved exactly true. A look that failed, or NO look handed in at all, is an
 *  error and never a pass: every asked room then waits and "problem" says what could not be looked at. With no asked room
 *  (the process does not ask, or no room needs 2D) there is nothing to look for: ready, no problem. */
export function approvalCheck(rooms: ApprovalRoom[], asked: ApprovalAsked, look?: CanvasLook | null): ApprovalCheck {
  const need = rooms.filter((r) => roomAsked(r) && (asked.asked || isConcept(String(r.section_code ?? ''))))
  const effectiveAsked = asked.asked || need.length > 0
  const effectiveWhy = asked.asked
    ? asked.why
    : need.length > 0
      ? 'CONCEPT must be approved on the Designer Canvas before it is locked'
      : asked.why
  const seen: CanvasLook = look || { ok: false, problem: 'The saved canvas state of this project was not looked at.', project: 'not checked', entries: new Map() }
  const waiting: WaitingRoom[] = []
  for (const r of need) {
    const why = whyWaiting({ section_code: String(r.section_code), review_state: r.review_state }, seen)
    if (why) waiting.push({ section_code: String(r.section_code), name: clean(r.name), review_state: clean(r.review_state) || 'not set', reason: why.reason, says: why.says })
  }
  const problem = need.length && !seen.ok ? seen.problem : null
  return { asked: effectiveAsked, why: effectiveWhy, needed: need.length, approved: need.length - waiting.length, waiting, problem, ready: waiting.length === 0 && !problem }
}

/** "106 Kitchen (reviewed, not approved)" · "107 Pantry (agreed on the board, but the canvas holds no sheet of it)" */
export const waitingLabel = (w: WaitingRoom): string => (w.section_code + ' ' + w.name).trim() + ' (' + (w.says || STATE_WORDS[w.review_state] || w.review_state) + ')'

/** the project's Designer Canvas as a path of the app, opened for a room when one is named (the link the Lock & Emit page gives
 *  for a waiting room; the canvas page reads no query yet: the link lands on the project's canvas) */
export const canvasPath = (projectId: string, roomCode?: string): string =>
  '/projects/' + encodeURIComponent(projectId) + '/canvas' + (roomCode === undefined ? '' : '?room=' + encodeURIComponent(roomCode))

/** The reason Lock & Emit refuses with: ONE line that names every waiting room. [] when the gate does not refuse.
 *  pressed false = the same line for the page before a press (it leaves out "Nothing was emitted").
 *  canvasPath = the project's Designer Canvas (canvasPath above), named in the line when given.
 *  (C4) The line says of each room WHY it waits (waitingLabel), and when the saved canvas state could not be looked at it
 *  says what could not be looked at, and what to do: approve the sheet on the Designer Canvas, which saves the state.
 *  (The lines of a refusal are joined with " · " on their way to the page, so a line never holds that mark.) */
export function approvalReasons(check: ApprovalCheck, opts: { pressed?: boolean; canvasPath?: string } = {}): string[] {
  if (!check.asked || (check.waiting.length === 0 && !check.problem)) return []
  const n = check.waiting.length
  const names = check.waiting.map(waitingLabel).join(', ').replace(/ · /g, ' - ')
  return [
    (n === 1 ? '1 room that needs 2D drawings is' : n + ' rooms that need 2D drawings are') +
      ' not approved on the Designer Canvas: ' + names + '. ' +
      (check.problem ? clean(check.problem).replace(/ · /g, ' - ') + ' ' : '') +
      (opts.pressed === false ? '' : 'Nothing was emitted. ') + 'Open the Designer Canvas' + (opts.canvasPath ? ' (' + opts.canvasPath + ')' : '') +
      ', approve the sheet of ' + (n === 1 ? 'the room' : 'each room') +
      ' there (✓ Approve; that also saves the canvas state this check reads), then press Lock & Emit again. An agreement on the board alone is not enough: each room named here needs its own sheet approved on the canvas.' +
      ' A room that gets no 2D drawings is marked "no 2D" on its card and is then not asked. (' +
      check.approved + ' of ' + check.needed + ' approved.)',
  ]
}

// ---------------------------------------------------------------------------------------------------
// rooms[].canvas of the typed contract

export type CanvasRecord = { approved: boolean; roomVersion: string; sheet_url: string; spec: Record<string, unknown> }

/** Where the sheet of a room is, as the contract says it (rooms[].canvas.sheet_url). A reader meets TWO forms and tells them
 *  by the first character:
 *    "/api/canvas/sheets/<file>"   a PATH OF THE APP, no host (the form of sheetProxyUrl, src/lib/canvas/types.ts): what a plain
 *                                  file name in the canvas state gives. It is served behind the app's session.
 *    "https://<host>/<path>"       the BARE LINK the canvas state itself holds for the sheet (the engine writes a full link to
 *                                  the storage for some sheets): scheme, host and path as they stand, nothing else. The host is
 *                                  whatever the state names; this function does not judge it.
 *  NEVER A KEY in either form: a query, a fragment and anything after a semicolon are cut off, and a link with a user part
 *  (user:password@host) is no link at all (""). "" also when the canvas names no file, or a name that climbs out ("..", "\"). */
export function sheetPath(file: unknown): string {
  const f = typeof file === 'string' ? file.trim() : ''
  if (!f || f.includes('..') || f.includes('\\')) return ''
  if (/^https?:\/\//i.test(f)) {
    const link = /^(https?):\/\/([^/]*)(\/.*)?$/i.exec(f.split('?')[0].split('#')[0].split(';')[0])
    if (!link || !link[2] || link[2].includes('@')) return ''
    return link[1].toLowerCase() + '://' + link[2] + (link[3] || '')
  }
  const segments = f.split('?')[0].split('/').filter(Boolean)
  return segments.length ? '/api/canvas/sheets/' + segments.map((seg) => encodeURIComponent(seg)).join('/') : ''
}

/** the sizes of a sheet as plain values: { name: value }. A field without a plain value is left out. */
export function specOf(editableSpec: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!isObject(editableSpec)) return out
  for (const key of Object.keys(editableSpec).sort()) {
    const field = editableSpec[key]
    const value = isObject(field) ? field.value : field
    if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) out[key] = value
  }
  return out
}

/** what stands for a room the state names more than once: no sheet is picked for it, and it is never "approved" */
export const NAMED_TWICE = 'named twice in the canvas state'

/** The entries of a canvas state (the engine's GET /api/state, or the copy saved in intent_project_matrices), by the room
 *  code of the BOARD (intent_rooms.section_code).
 *  BY ID FIRST: an entry's id is what the Designer Canvas posts to the lock route, and the lock route writes intent_rooms
 *  where section_code equals it: every approval proves id == section_code. In the engine's real state the entry's CODE is a
 *  label and mostly differs (id "106", code "RM 106"; id "A101", code "SHT A-101"), so the code is only the second way in:
 *  it finds an entry where no entry of the state has that id.
 *  A state that is no object, or holds no list of rooms, gives an empty map: nothing is known, nothing is guessed.
 *  An id two entries share (or, among the codes, a code two entries share) gets neither sheet: which one was approved
 *  cannot be told. */
export function canvasEntries(state: unknown): Map<string, Record<string, unknown>> {
  const byId = new Map<string, Record<string, unknown>>()
  const byCode = new Map<string, Record<string, unknown>>()
  const put = (map: Map<string, Record<string, unknown>>, key: string, entry: Record<string, unknown>) =>
    map.set(key, map.has(key) ? { id: key, code: key, status: NAMED_TWICE } : entry)
  const rooms = isObject(state) && Array.isArray(state.rooms) ? state.rooms : []
  for (const entry of rooms) {
    if (!isObject(entry)) continue
    const id = clean(entry.id)
    const code = clean(entry.code)
    if (id) put(byId, id, entry)
    if (code && code !== id) put(byCode, code, entry)
  }
  const out = new Map(byId)
  for (const [code, entry] of byCode) if (!out.has(code)) out.set(code, entry)
  return out
}

/** the project a canvas state says it is of (its top-level project_id); "" when it names none */
export const stateProject = (state: unknown): string => (isObject(state) ? clean(state.project_id) : '')

/** (C4) What a look at the saved canvas state of a project gave. ok false = COULD NOT LOOK: an error, never a pass. */
export type CanvasLook = {
  ok: boolean
  /** "" when ok; else one sentence in plain words: what could not be looked at */
  problem: string
  /** whose state it is (as CanvasProjection.project): a state that names no project is used and is "not checked" */
  project: 'same' | 'foreign' | 'not checked'
  /** the entries by the room code of the board (canvasEntries); empty when the look failed */
  entries: Map<string, Record<string, unknown>>
}

const COULD_NOT_LOOK = 'The saved canvas state of this project could not be looked at: '

/** (C4) The look the approval gate takes at the saved canvas state (what hydrateMatrix answered; projectId = the project of
 *  the lock). It FAILS, as a whole, when
 *    - there is no saved state (null or nothing: the app holds no copy, or the read failed; hydrateMatrix cannot tell the two);
 *    - the state is no object or holds no list of rooms, or an entry of that list is no object (whose record it is cannot be
 *      told, so no record of that state is trusted);
 *    - the state names ANOTHER project (a foreign copy).
 *  A state that names NO project is used (project "not checked"), as since C3Ab. A room the state names twice is not a failure
 *  of the whole look: that one room's record cannot be read (NAMED_TWICE) and that room waits (whyWaiting). */
export function canvasLook(state: unknown, projectId?: string | null): CanvasLook {
  const failed = (why: string, project: CanvasLook['project'] = 'not checked'): CanvasLook => ({ ok: false, problem: COULD_NOT_LOOK + why, project, entries: new Map() })
  if (state === null || state === undefined) {
    return failed('the app holds no saved copy of it, or the copy could not be read (nothing was ever approved or redrawn on the canvas of this project, or the read failed).')
  }
  if (!isObject(state) || !Array.isArray(state.rooms)) return failed('the saved copy is not a canvas state with a list of rooms.')
  const bad = state.rooms.findIndex((entry) => !isObject(entry))
  if (bad >= 0) return failed('entry ' + (bad + 1) + ' of the ' + state.rooms.length + ' in its list of rooms is not a record, so whose sheet it is cannot be told.')
  const mine = clean(projectId)
  const theirs = stateProject(state)
  if (mine && theirs && theirs.toLowerCase() !== mine.toLowerCase()) {
    return failed('the saved copy names another project (it says project_id "' + theirs.slice(0, 80) + '", this project is "' + mine.slice(0, 80) + '"), so it is a foreign copy and no sheet is taken from it.', 'foreign')
  }
  return { ok: true, problem: '', project: mine && theirs ? 'same' : 'not checked', entries: canvasEntries(state) }
}

/** what the contract says of one canvas sheet; null when the canvas holds no sheet of the room.
 *  (C4) "approved" is true ONLY when the entry's status is exactly the word "approved": "Approved", " approved ", a truth
 *  value, a number, a list, an object and no status all give approved false, never true. */
export function canvasRecordOf(entry: Record<string, unknown> | undefined | null): CanvasRecord | null {
  if (!entry) return null
  const file = entry.sheetFile || entry.sheetImage
  return {
    approved: entry.status === 'approved',
    roomVersion: typeof entry.roomVersion === 'string' ? entry.roomVersion.trim() : '',
    sheet_url: sheetPath(file),
    spec: specOf(entry.editableSpec),
  }
}

export type CanvasRoom = {
  section_code: string
  name: string
  review_state: string | null | undefined
}
export type CanvasProjection = {
  /** room code -> its record; a room that is not in the map carries no canvas record (null on the contract) */
  byCode: Map<string, CanvasRecord>
  /** what a person should know: a room approved on the board whose sheet the canvas state does not show as approved;
   *  a foreign copy; a state whose project could not be compared */
  warnings: string[]
  /** whose state it is: "same" = it names this project; "foreign" = it names another one (nothing was taken from it);
   *  "not checked" = the state or the caller names no project, so the two could not be compared */
  project: 'same' | 'foreign' | 'not checked'
}

/**
 * rooms[].canvas for a contract.
 *   emitted (draft false): a record ONLY for a room that is 2d_approved on the board AND whose sheet the canvas state shows
 *     as approved (canvasApproved). Never a record that says approved false. A room approved on the board without an approved
 *     sheet in the state gets no record and one warning line. (C4) Where the process asks for the approval before the lock,
 *     the gate has refused such a room BEFORE the lock (approvalCheck), so this warning is then left for a room that is not
 *     asked (a room marked "no 2D", a room outside the package) and for a process that does not ask.
 *   draft: the record of every room the canvas holds a sheet of, approved or not.
 * stateRead false = the canvas state could not be read at all (said once, not per room).
 * projectId = the project of the contract. A state that names ANOTHER project (its top-level project_id) is a foreign copy
 *   (the canvas engine is not scoped to one project, and the copy is taken from whatever it holds): no record is taken from
 *   it, emitted or draft, and one warning says so. A state that names no project is used and said "not checked".
 */
export function canvasProjection(rooms: CanvasRoom[], state: unknown, opts: { draft?: boolean; stateRead?: boolean; projectId?: string | null } = {}): CanvasProjection {
  const mine = clean(opts.projectId)
  const theirs = stateProject(state)
  const project: CanvasProjection['project'] = mine && theirs ? (theirs.toLowerCase() === mine.toLowerCase() ? 'same' : 'foreign') : 'not checked'
  const foreign = project === 'foreign'
  const entries = foreign ? new Map<string, Record<string, unknown>>() : canvasEntries(state)
  const byCode = new Map<string, CanvasRecord>()
  const warnings: string[] = []
  const unread = opts.stateRead === false
  const without: string[] = []
  /** rooms whose sheet an EMITTED contract carries (approved on the board and on the canvas) */
  const carrying: string[] = []
  for (const room of rooms) {
    const code = String(room.section_code ?? '')
    if (isHouse(code)) continue
    const entry = entries.get(clean(code))
    const record = canvasRecordOf(entry)
    const onBoard = roomApproved(room)
    if (opts.draft) {
      if (record) byCode.set(code, record)
    } else if (onBoard && record && canvasApproved(record)) {
      byCode.set(code, record)
    }
    if (onBoard && canvasApproved(record)) carrying.push(code)
    if (onBoard && !canvasApproved(record)) {
      without.push((code + ' ' + clean(room.name)).trim() + (unread || foreign ? '' : record ? ' (the canvas shows its sheet as "' + (clean(entry?.status) || 'no status') + '")' : ' (the canvas holds no sheet of it)'))
    }
  }
  const noSheetFor = (without.length === 1 ? 'room ' : without.length + ' rooms: ') + without.join(', ')
  const onContract = '. The approval itself is on the contract (review_state); Blueprint gets no sheet version, link or sizes for ' + (without.length === 1 ? 'it' : 'them') + '.'
  if (foreign) {
    warnings.push(
      'The saved canvas state of this project names another project (it says project_id "' + theirs.slice(0, 80) + '", this project is "' + mine.slice(0, 80) + '"): it is a foreign copy, and no sheet is taken from it' +
        (without.length ? ', so the contract names no canvas sheet for ' + noSheetFor + onContract : '.'),
    )
  } else if (without.length) {
    warnings.push(
      (unread ? 'The saved canvas state of this project could not be read, so the contract names no canvas sheet for ' : 'Approved on the board, but with no approved sheet in the saved canvas state, so the contract names no canvas sheet for ') +
        noSheetFor + onContract,
    )
  }
  const taken = opts.draft ? [...byCode.keys()] : carrying
  if (!foreign && mine && !theirs && taken.length) {
    warnings.push(
      'The saved canvas state of this project names no project (it has no project_id): that the canvas sheet' + (taken.length === 1 ? ' of room ' : 's of rooms ') + taken.join(', ') +
        (taken.length === 1 ? ' is' : ' are') + ' of this project was not checked.',
    )
  }
  return { byCode, warnings, project }
}
