// Contract v2 (Intent Pipeline v2, milestone M1): the typed, executable projection of the same data
// contract v1 is built from. Pure: no database, no clock. Built beside v1 at every Lock & Emit;
// v1 is never changed by anything in this file.
//
// v2 is only emitted when NOTHING is missing: every room has a role and a 2D yes/no, and every
// active decision and redline note has a kind from the vocabulary — or is marked as context: a line
// that constrains the work without asking for any. Context is NOT a kind: it is carried in a
// room-level list with its provenance, never as a work item, never routed. Anything missing is returned as
// a list, never guessed and never dropped.
// Relative imports and erasable types only: scripts/test-libs.mjs imports this file directly.

import { createHash } from 'node:crypto'
import { CONTEXT_KIND, SHELL_KINDS, isConceptSection, isHouseSection, isSiteSection, normaliseRole, tidyName } from './vocab.ts'
import { WORKER_MODEL_DEFAULT, housePack, packForRole, domainPackForRole, PROJECT_STANDARD_SLUGS, mepPackFor, mepTradeOfKind, MEP_TRADES, SHEET_CARD_DOC_SLUGS, sheetCardPackFor, type PackRef, type MepTrade } from './context-pack.ts'
import { tidyLayoutDetails } from './inspo-analysis.ts'
import { SHEET_TOKEN_RE, cardsForSheet, deriveSheetClaims } from './sheet-cards.ts'

export const V2_SCHEMA = 'intent-contract/2.1'

export type KindRow = { kind: string; family: string; label: string; executable: boolean; status: string; stage_scope: string | null; active: boolean }
export type ModelRuleRow = { rule_key: string; status: string; kinds: string[] | null }
export type V2Project = { name: string; client: string | null; doc_title: string | null }
export type V2RoomIn = {
  id: string
  section_code: string
  name: string
  role: string | null
  needs_2d: boolean | null
  shell_changed: boolean | null
  model_state: Record<string, unknown> | null
  /** the model's level name for the room; when empty, the level the scan recorded in model_state is used */
  level?: string | null
  /** the interior sheet group a person chose. null = nobody has said; '' = no interior sheet */
  sheet_group?: string | null
  /** Stage C: false when unticked for this emission (HOUSE is always true; omitted = true) */
  in_emission?: boolean
  /** canvas engine state projection (v2.1) */
  canvas?: {
    approved: boolean
    roomVersion: string
    sheet_url: string
    spec: Record<string, unknown>
  } | null
}
export type V2DecisionIn = {
  id: string
  room_id: string | null
  topic: string
  value: string
  source: string
  source_ref: string | null
  kind: string | null
  params: Record<string, unknown> | null
  /** optional sheet tag (intent_decisions.sheet_code, e.g. 'A105', 'A100.2') */
  sheet_code?: string | null
  /** optional explicit board card key (e.g. 'elevations', 'site', 'sections') */
  board_card?: string | null
}
export type V2OpenIn = { room_id: string | null; question: string; answer: string | null; default_if_unanswered: string | null; blocking: boolean }
export type V2RedlineIn = {
  id: string
  room_id: string | null
  note_type: string
  text: string
  source_ref: string | null
  kind: string | null
  sheet_code?: string | null
  board_card?: string | null
}
export type V2ImageIn = { room_id: string | null; storage_path: string; notes: string | null; tags: string[] | null; layout_details?: unknown }

export type WorkItem = {
  id: string
  kind: string
  room: string
  /** additive (2026-12-21, sheetpick4app): board card key when known from card/section/sheet_code (never guessed from prose) */
  board_card?: string
  summary: string
  params: Record<string, unknown>
  target: null
  provenance: { decision_id: string | null; redline_id?: string; source: string; evidence: string | null }
  acceptance: string[]
  depends_on: string[]
  judgment: null
}
/** a line that constrains the work without asking for any. Never a work item, never routed; provenance kept like a decision's. */
export type ContextLine = { text: string; provenance: { decision_id: string | null; redline_id?: string; source: string; evidence: string | null } }
export type V2Open = { question: string; default: string | null; blocking: boolean; answer: string | null }
export type V2Room = {
  section_code: string
  name: string
  role: string
  needs_2d: boolean | null
  /** Stage C: true when this room is in the emission, false when unticked. Older contracts omit it (= true). */
  in_emission?: boolean
  shell_changed: boolean
  /** the level the room is on, as the model names it. null = not known: the compiler does not split by level on a guess */
  level: string | null
  /** the room group whose interior sheet this room is drawn on. null = no interior sheet, or nobody has said */
  sheet_group: string | null
  model_state: Record<string, unknown>
  canvas?: {
    approved: boolean
    roomVersion: string
    sheet_url: string
    spec: Record<string, unknown>
  } | null
  work_items: WorkItem[]
  context: ContextLine[]
  opens: V2Open[]
  /** the pictures attached to the room. layout_details: what a floor plan can show of the picture, read by the vision analysis (spec A97); empty = not read, or nothing a plan can draw */
  inspo: { storage_path: string; notes: string | null; tags: string[]; layout_details: string[] }[]
  /** additive (2026-12-02): the learned standards docs this room's worker receives. References only —
   *  content stays in intent_standards; the runner fetches by slug at dispatch. Older contracts do not carry it. */
  context_pack?: PackRef[]
  /** additive (round 4): the DOMAIN layer — the docs every worker of this domain shares (interior pre-plan,
   *  procedures, the compiled learnings-<domain> doc). The runner reads the hierarchy from the contract;
   *  it never re-derives it. Older contracts do not carry it. */
  domain_pack?: PackRef[]
}
export type V2SelectionIn = {
  process?: string
  selected_sheet_cards?: string[]
  selected_builders?: string[]
  pinned_standards?: { slug: string; version: number }[]
}
export type ContractV2 = {
  schema: string
  project: { name: string; slug: string; doc: string | null; client: string | null }
  version: number
  emitted_at: string
  sha256_intent: string
  /** additive (2026-12-02): the model every build worker must run on. Pinned here so the pin is
   *  visible and versioned with the contract — not a field in ephemeral job config (S-26 postmortem).
   *  Older contracts do not carry it: the runner defaults to the anthropic lane on absence. */
  worker_model?: string
  /** additive (2026-12-21, sheetpick4app): package / sheet-card selection fields on typed contract */
  process?: string
  selected_sheet_cards?: string[]
  selected_builders?: string[]
  /** Stage C: sorted ticked room codes (without HOUSE). Older contracts omit it (= all rooms). */
  selected_rooms?: string[]
  pinned_standards?: { slug: string; version: number }[]
  vocabulary: { status: 'draft' | 'locked'; kinds: number }
  rooms: V2Room[]
  house: { in_emission?: boolean; work_items: WorkItem[]; context: ContextLine[]; opens: V2Open[]; defaults_applied: string[]; context_pack?: PackRef[]; build_specs?: V2BuildSpecs }
  site: { work_items: WorkItem[] }
  /** additive (2026-12-08): the MEP trade blocks — electrical, plumbing and HVAC are never
   *  blackboxed inside house or bundled together: each trade compiles as its own isolated
   *  single-trade worker with its own pinned trade standards. Older contracts do not carry it. */
  mep?: Record<MepTrade, V2MepBlock>
  /** additive (2026-12-20, cardpack1-app): per-card standards packs for every card of SHEET_CARD_DOC_SLUGS.
   *  Older contracts do not carry it. */
  cards?: Record<string, V2CardBlock>
}
/** one isolated single-trade worker's block: its work items + its pinned trade pack */
export type V2MepBlock = { work_items: WorkItem[]; context_pack?: PackRef[] }
/** one sheet card's pinned standards pack */
export type V2CardBlock = { context_pack: PackRef[] }
/** the confirmed per-project spec block (round 3, item 1): instance data, never a standards doc.
 *  Compiled from structured decision rows (topic prefix 'specs.') only — never run notes. */
export type V2BuildSpecs = {
  fields: Record<string, string>
  confirmed: boolean
  /** the decision rows the block was compiled from */
  provenance: { decision_id: string | null; source: string; evidence: string | null }[]
  /** the standards that inform it (slug references; versions live in the house pack) */
  standards: string[]
}
export type V2Result =
  | { ok: true; contract: ContractV2; warnings: string[]; work_items: number }
  | { ok: false; errors: string[]; warnings: string[] }

export const slugOf = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

/** the app's decision sources -> the contract's. A line typed by hand in the app stays "manual". */
export const SOURCE_MAP: Record<string, string> = { transcript: 'meeting', redline: 'redline', inspo: 'inspo', default: 'default', manual: 'manual' }

// same canonical form Blueprint's contract_fetch.py hashes: sorted keys, no spaces
const canon = (v: unknown): string =>
  Array.isArray(v)
    ? '[' + v.map(canon).join(',') + ']'
    : v && typeof v === 'object'
      ? '{' + Object.keys(v as object).sort().map((k) => JSON.stringify(k) + ':' + canon((v as Record<string, unknown>)[k])).join(',') + '}'
      : JSON.stringify(v === undefined ? null : v)
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')
/** the contract's own fingerprint: everything except the fingerprint field itself */
export function contractSha(contract: ContractV2): string {
  const rest: Record<string, unknown> = { ...contract }
  delete rest.sha256_intent
  return sha(canon(rest))
}
const itemId = (seed: string) => 'wi-' + sha(seed).slice(0, 8)
const short = (s: string, n = 70) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

function cardsOfSheetToken(token: string, claims: Map<string, string>): string[] {
  const via = cardsForSheet(token, claims)
  if (via.length) return via
  // A106 (bare, without decimal) is the second exterior elevation sheet on Whitaker/Synatschk (a105-a106)
  if (token.trim().toUpperCase() === 'A106') return ['elevations']
  return []
}

function resolveWorkItemBoardCard(args: {
  explicitCard: string | null | undefined
  sheetCode: string | null | undefined
  roomCode: string
  roomRole: string | null | undefined
  kind: string
  structuredHeader: string | null | undefined
  claims: Map<string, string>
}): string | undefined {
  const explicit = String(args.explicitCard || '').trim()
  if (explicit) return explicit

  const sc = String(args.sheetCode || '').trim()
  if (sc) {
    const fromCode = [...new Set(Array.from(sc.matchAll(SHEET_TOKEN_RE), (m) => m[0]).flatMap((t) => cardsOfSheetToken(t, args.claims)))]
    if (fromCode.length === 1) return fromCode[0]
  }

  if (isSiteSection(args.roomCode, args.roomRole) || args.kind.startsWith('site.')) return 'site'

  const trade = mepTradeOfKind(args.kind)
  if (args.roomCode === 'HOUSE' && trade) return trade

  if (args.roomCode !== 'HOUSE' && !isConceptSection(args.roomCode, args.roomRole)) return 'interiors'

  // On HOUSE items, check structured topic / redline sheet reference for exact sheet tokens (never free-form value prose)
  const head = String(args.structuredHeader || '').trim()
  if (args.roomCode === 'HOUSE' && head) {
    const tokens = [...new Set(Array.from(head.matchAll(SHEET_TOKEN_RE), (m) => m[0]))]
    const matched = [...new Set(tokens.flatMap((t) => cardsOfSheetToken(t, args.claims)))]
    if (matched.length === 1) return matched[0]
  }

  return undefined
}

export function buildContractV2(input: {
  project: V2Project
  version: number
  emittedAt: string
  rooms: V2RoomIn[]
  decisions: V2DecisionIn[] // ACTIVE lines only
  opens: V2OpenIn[]
  redlines: V2RedlineIn[]
  images: V2ImageIn[]
  kinds: KindRow[]
  modelRules: ModelRuleRow[]
  defaultTopics: string[]
  /** additive (2026-12-02): live intent_standards rows (slug, title, version) so the emitted pack
   *  references carry version pins. Optional and pure: without it the pack is slug references only. */
  standards?: { slug: string; title?: string | null; version?: number | null }[]
  /** Stage C: optional ticked room codes (without HOUSE); rooms may also set in_emission directly */
  selectedRooms?: string[]
  /** additive (2026-12-21, sheetpick4app): optional contract selection metadata stamped on ContractV2 */
  selection?: V2SelectionIn
}): V2Result {
  const errors: string[] = []
  const warnings: string[] = []
  const vocab = new Map(input.kinds.filter((k) => k.active).map((k) => [k.kind, k]))
  const kindsOfWork = input.kinds.filter((k) => k.active && k.executable)
  if (!kindsOfWork.length) return { ok: false, errors: ['The list of kinds of work could not be read, so nothing can be typed.'], warnings }
  // a check is attached to a work item only once an approver has accepted it
  const acceptanceFor = (kind: string) =>
    input.modelRules.filter((r) => r.status === 'accepted' && (r.kinds || []).includes(kind)).map((r) => r.rule_key).sort()

  const roomById = new Map(input.rooms.map((r) => [r.id, r]))
  const houseRow = input.rooms.find((r) => isHouseSection(r.section_code)) || null
  const claims = deriveSheetClaims(input.decisions.map((d) => String(d.topic || '')))
  const selectedSet = input.selectedRooms
    ? new Set(input.selectedRooms.map((s) => String(s).trim()).filter((s) => s && !isHouseSection(s)))
    : null
  const roomInEmission = (r: V2RoomIn): boolean => {
    if (isHouseSection(r.section_code)) return true
    if (typeof r.in_emission === 'boolean') return r.in_emission
    if (selectedSet) return selectedSet.has(r.section_code)
    return true
  }
  const isEmittedRoomId = (roomId: string | null): boolean => {
    if (!roomId) return true
    const r = roomById.get(roomId)
    return !r || roomInEmission(r)
  }
  const where = (roomId: string | null) => {
    const r = roomId ? roomById.get(roomId) : null
    return !r || isHouseSection(r.section_code) ? 'House-level' : 'Room ' + r.section_code + ' ' + r.name
  }
  const codeOf = (roomId: string | null) => {
    const r = roomId ? roomById.get(roomId) : null
    return !r || isHouseSection(r.section_code) ? 'HOUSE' : r.section_code
  }
  const roleOf = (roomId: string | null) => {
    const r = roomId ? roomById.get(roomId) : null
    return !r || isHouseSection(r.section_code) ? null : r.role
  }
  const isHouse = (roomId: string | null) => codeOf(roomId) === 'HOUSE'

  // ---- every line becomes a work item, a context line, or an error ----
  const items = new Map<string, WorkItem[]>() // by room code
  const context = new Map<string, ContextLine[]>()
  const push = <T,>(m: Map<string, T[]>, k: string, v: T) => m.set(k, [...(m.get(k) || []), v])
  const seen = new Set<string>()
  const kindOk = (kind: string | null, label: string): kind is string => {
    if (!kind) {
      errors.push(label + ': no kind of work chosen')
      return false
    }
    if (!vocab.has(kind)) {
      errors.push(label + ': "' + kind + '" is not in the list of kinds of work')
      return false
    }
    return true
  }
  for (const d of input.decisions) {
    if (!isEmittedRoomId(d.room_id)) continue
    const label = where(d.room_id) + ' — decision "' + short(d.topic + ': ' + d.value) + '"'
    if (!kindOk(d.kind, label)) continue
    const source = SOURCE_MAP[d.source] || d.source
    const roomCode = codeOf(d.room_id)
    if (!vocab.get(d.kind)!.executable) {
      push(context, roomCode, { text: d.topic + ': ' + d.value, provenance: { decision_id: d.id, source, evidence: d.source_ref } })
      continue
    }
    const id = itemId('decision:' + d.id)
    if (seen.has(id)) errors.push(label + ': work item id ' + id + ' is used twice')
    seen.add(id)
    const rawParams = d.params && typeof d.params === 'object' && !Array.isArray(d.params) ? d.params : {}
    const paramBoardCard = typeof rawParams.board_card === 'string' ? rawParams.board_card : null
    const cleanParams =
      paramBoardCard !== null
        ? Object.fromEntries(Object.entries(rawParams).filter(([k]) => k !== 'board_card'))
        : rawParams
    const boardCard = resolveWorkItemBoardCard({
      explicitCard: d.board_card ?? paramBoardCard,
      sheetCode: d.sheet_code,
      roomCode,
      roomRole: roleOf(d.room_id),
      kind: d.kind,
      structuredHeader: d.topic,
      claims,
    })
    push(items, roomCode, {
      id,
      kind: d.kind,
      room: roomCode,
      ...(boardCard ? { board_card: boardCard } : {}),
      summary: d.topic + ': ' + d.value,
      params: cleanParams,
      target: null,
      provenance: { decision_id: d.id, source, evidence: d.source_ref },
      acceptance: acceptanceFor(d.kind),
      depends_on: [],
      judgment: null,
    })
  }
  for (const n of input.redlines) {
    if (!isEmittedRoomId(n.room_id)) continue
    const label = where(n.room_id) + ' — redline note "' + short(n.text) + '"'
    if (!kindOk(n.kind, label)) continue
    const roomCode = codeOf(n.room_id)
    if (!vocab.get(n.kind)!.executable) {
      push(context, roomCode, { text: n.note_type + ': ' + n.text, provenance: { decision_id: null, redline_id: n.id, source: 'redline', evidence: n.source_ref } })
      continue
    }
    const id = itemId('redline:' + n.id)
    if (seen.has(id)) errors.push(label + ': work item id ' + id + ' is used twice')
    seen.add(id)
    const boardCard = resolveWorkItemBoardCard({
      explicitCard: n.board_card,
      sheetCode: n.sheet_code,
      roomCode,
      roomRole: roleOf(n.room_id),
      kind: n.kind,
      structuredHeader: n.source_ref,
      claims,
    })
    push(items, roomCode, {
      id,
      kind: n.kind,
      room: roomCode,
      ...(boardCard ? { board_card: boardCard } : {}),
      summary: n.note_type + ': ' + n.text,
      params: { note_type: n.note_type },
      target: null,
      provenance: { decision_id: null, redline_id: n.id, source: 'redline', evidence: n.source_ref },
      acceptance: acceptanceFor(n.kind),
      depends_on: [],
      judgment: null,
    })
  }

  const opensOf = (pick: (o: V2OpenIn) => boolean): V2Open[] =>
    input.opens.filter(pick).map((o) => ({ question: o.question, default: o.default_if_unanswered, blocking: o.blocking, answer: o.answer }))

  // ---- worker context packs (additive, 2026-12-02): room file by role + project standards.
  // References only; titles and version pins attach when the caller passes the live standards rows. ----
  const stdBySlug = new Map((input.standards || []).map((s) => [s.slug, s]))
  const refine = (refs: PackRef[]): PackRef[] =>
    refs.map((p) => {
      const s = stdBySlug.get(p.slug)
      if (!s) return p
      return {
        slug: p.slug,
        ...(s.title ? { title: s.title } : {}),
        ...(s.version != null ? { version: s.version } : {}),
      }
    })

  // ---- build specs (additive, round 3): the anchor block compiled from structured rows only ----
  const specRows = input.decisions.filter((d) => d.topic.startsWith('specs.') && d.topic !== 'specs.confirmed')
  const specsConfirmed = input.decisions.some((d) => d.topic === 'specs.confirmed')
  const buildSpecs: V2BuildSpecs = {
    fields: Object.fromEntries(specRows.map((d) => [d.topic.slice('specs.'.length), d.value])),
    confirmed: specsConfirmed,
    provenance: specRows.map((d) => ({ decision_id: d.id, source: SOURCE_MAP[d.source] || d.source, evidence: d.source_ref })),
    standards: [...PROJECT_STANDARD_SLUGS],
  }

  // ---- rooms ----
  const rooms: V2Room[] = []
  const noLevel: string[] = []
  const noGroup: string[] = []
  for (const r of input.rooms) {
    if (isHouseSection(r.section_code)) continue
    const inEmission = roomInEmission(r)
    const isNonInterior = isSiteSection(r.section_code, r.role) || isConceptSection(r.section_code, r.role)
    const label = 'Room ' + r.section_code + ' ' + r.name
    const role = normaliseRole(r.role)
    if (inEmission) {
      if (!r.role) errors.push(label + ': no role chosen')
      else if (!role) errors.push(label + ': "' + r.role + '" is not in the list of room roles')
      if (r.needs_2d !== true && r.needs_2d !== false) errors.push(label + ': nobody has said whether it gets 2D drawings')
    }
    const mine = inEmission ? items.get(r.section_code) || [] : []
    const ms = (r.model_state || {}) as Record<string, unknown>
    if (inEmission && !isNonInterior && ms.scanned_at == null) warnings.push(label + ': the model scan carries no scan time, so a stale scan cannot be detected')
    const level = tidyName(r.level) || tidyName(typeof ms.level === 'string' ? ms.level : '') || null
    const sheetGroup = tidyName(r.sheet_group) || null
    if (inEmission && !isNonInterior) {
      if (!level) noLevel.push(label)
      if (r.sheet_group == null) noGroup.push(label)
    }
    rooms.push({
      section_code: r.section_code,
      name: r.name,
      role: role || '',
      needs_2d: r.needs_2d === true || r.needs_2d === false ? r.needs_2d : null,
      in_emission: inEmission,
      shell_changed: r.shell_changed === true || mine.some((w) => SHELL_KINDS.includes(w.kind)),
      level,
      sheet_group: sheetGroup,
      model_state: { ...ms, scanned_at: ms.scanned_at ?? null, bridge_build: ms.bridge_build ?? null },
      work_items: inEmission
        ? mine.map((w) =>
            r.canvas?.approved && r.canvas?.roomVersion
              ? { ...w, acceptance: Array.from(new Set([...w.acceptance, `match locked sheet ${r.canvas.roomVersion}`])) }
              : w,
          )
        : [],
      canvas: r.canvas || null,
      context: context.get(r.section_code) || [],
      opens: opensOf((o) => !!o.room_id && roomById.get(o.room_id)?.section_code === r.section_code),
      context_pack: refine(packForRole(role)),
      domain_pack: (() => {
        const d = domainPackForRole(role)
        const learnings = d.optional.filter((s) => stdBySlug.has(s)).map((s) => ({ slug: s }))
        return refine([...d.refs, ...learnings])
      })(),
      inspo: input.images
        .filter((i) => !!i.room_id && roomById.get(i.room_id)?.section_code === r.section_code)
        .map((i) => ({ storage_path: i.storage_path, notes: i.notes, tags: i.tags || [], layout_details: tidyLayoutDetails(i.layout_details) })),
    })
  }
  const emittedRoomsCount = rooms.filter((r) => r.in_emission !== false && !isSiteSection(r.section_code, r.role) && !isConceptSection(r.section_code, r.role)).length
  if (emittedRoomsCount && noLevel.length === emittedRoomsCount) warnings.push('No room carries a level, so floors and ceilings are compiled as one phase for the whole house.')
  else for (const l of noLevel) warnings.push(l + ': no level, so its floors and ceilings are compiled apart from the rooms that have one')
  if (emittedRoomsCount && noGroup.length === emittedRoomsCount) warnings.push('No room has a sheet group yet, so the sheets are compiled as one phase and the interior sheets are not split by room group.')
  else for (const l of noGroup) warnings.push(l + ': nobody has said which interior sheet it goes on, so no interior sheet is compiled for it')
  const codes = rooms.map((r) => r.section_code)
  for (const c of new Set(codes.filter((c, i) => codes.indexOf(c) !== i))) errors.push('Room number ' + c + ' is on the board twice')

  // ---- house-level lines: site work goes to its own section ----
  const houseItems = items.get('HOUSE') || []
  if (!input.project.doc_title) warnings.push('The project has no Revit file title yet, so Blueprint cannot check it is in the right file from the contract alone.')
  if (errors.length) return { ok: false, errors, warnings }

  const selectedRoomsOut = [...rooms.filter((r) => r.in_emission !== false).map((r) => r.section_code)].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  )
  const sel = input.selection
  const contract: ContractV2 = {
    schema: V2_SCHEMA,
    project: { name: input.project.name, slug: slugOf(input.project.name), doc: input.project.doc_title || null, client: input.project.client },
    version: input.version,
    emitted_at: input.emittedAt,
    sha256_intent: '',
    worker_model: WORKER_MODEL_DEFAULT,
    ...(sel?.process !== undefined ? { process: sel.process } : {}),
    ...(sel?.selected_sheet_cards !== undefined ? { selected_sheet_cards: [...sel.selected_sheet_cards] } : {}),
    ...(sel?.selected_builders !== undefined ? { selected_builders: [...sel.selected_builders] } : {}),
    selected_rooms: selectedRoomsOut,
    ...(sel?.pinned_standards !== undefined
      ? { pinned_standards: sel.pinned_standards.map((p) => ({ slug: p.slug, version: p.version })) }
      : {}),
    vocabulary: { status: kindsOfWork.every((k) => k.status === 'locked') ? 'locked' : 'draft', kinds: kindsOfWork.length },
    rooms,
    house: {
      in_emission: true,
      work_items: houseItems.filter((w) => !w.kind.startsWith('site.') && mepTradeOfKind(w.kind) === null),
      context: context.get('HOUSE') || [],
      opens: opensOf((o) => isHouse(o.room_id)),
      defaults_applied: input.defaultTopics.map((t) => 'default:' + t),
      context_pack: refine(housePack()),
      build_specs: buildSpecs,
    },
    site: { work_items: houseItems.filter((w) => w.kind.startsWith('site.')) },
    mep: Object.fromEntries(
      MEP_TRADES.map((t) => [
        t,
        {
          work_items: houseItems.filter((w) => mepTradeOfKind(w.kind) === t),
          context_pack: refine(mepPackFor(t)),
        },
      ]),
    ) as Record<MepTrade, V2MepBlock>,
    cards: Object.fromEntries(
      Object.keys(SHEET_CARD_DOC_SLUGS).map((key) => [
        key,
        {
          context_pack: refine(sheetCardPackFor(key)),
        },
      ]),
    ) as Record<string, V2CardBlock>,
  }
  void houseRow
  contract.sha256_intent = contractSha(contract)
  const count = rooms.reduce((n, r) => n + r.work_items.length, 0) + houseItems.length
  return { ok: true, contract, warnings, work_items: count }
}

/** structural check of an emitted v2 contract against the vocabulary. [] = valid. */
export function validateContractV2(contract: unknown, kinds: { kind: string }[]): string[] {
  const out: string[] = []
  const c = contract as ContractV2
  if (!c || typeof c !== 'object') return ['not an object']
  if (c.schema !== 'intent-contract/2.0' && c.schema !== 'intent-contract/2.1') out.push('schema is not intent-contract/2.0 or 2.1')
  if (!c.project || !c.project.name || !c.project.slug) out.push('project.name and project.slug are required')
  if (typeof c.version !== 'number' || c.version < 1) out.push('version must be a number from 1')
  if (!c.emitted_at) out.push('emitted_at is required')
  if (!Array.isArray(c.rooms)) return [...out, 'rooms must be a list']
  if (!c.house || !Array.isArray(c.house.work_items) || !Array.isArray(c.house.defaults_applied)) out.push('house.work_items and house.defaults_applied are required')
  if (!c.site || !Array.isArray(c.site.work_items)) out.push('site.work_items is required')
  const known = new Set(kinds.map((k) => k.kind))
  const ids = new Set<string>()
  const checkItem = (w: WorkItem, whereAt: string) => {
    if (!w.id || !/^wi-[0-9a-f]{8}$/.test(w.id)) out.push(whereAt + ': bad work item id ' + w.id)
    if (ids.has(w.id)) out.push(whereAt + ': work item id ' + w.id + ' is used twice')
    ids.add(w.id)
    if (!known.has(w.kind)) out.push(whereAt + ' ' + w.id + ': unknown kind ' + w.kind)
    if (w.kind === CONTEXT_KIND) out.push(whereAt + ' ' + w.id + ': a context line is not a work item')
    if (w.board_card !== undefined && (typeof w.board_card !== 'string' || !w.board_card.trim())) {
      out.push(whereAt + ' ' + w.id + ': board_card must be a non-empty card key')
    }
    if (!w.summary) out.push(whereAt + ' ' + w.id + ': no summary')
    if (!w.provenance || !w.provenance.source) out.push(whereAt + ' ' + w.id + ': no provenance')
    if (!Array.isArray(w.acceptance) || !Array.isArray(w.depends_on)) out.push(whereAt + ' ' + w.id + ': acceptance and depends_on must be lists')
    if (!w.params || typeof w.params !== 'object') out.push(whereAt + ' ' + w.id + ': params must be an object')
  }
  if (c.process !== undefined && (typeof c.process !== 'string' || !c.process.trim())) {
    out.push('process must be a non-empty string')
  }
  if (
    c.selected_sheet_cards !== undefined &&
    (!Array.isArray(c.selected_sheet_cards) || c.selected_sheet_cards.some((x) => typeof x !== 'string' || !x.trim()))
  ) {
    out.push('selected_sheet_cards must be a list of sheet card keys')
  }
  if (
    c.selected_builders !== undefined &&
    (!Array.isArray(c.selected_builders) || c.selected_builders.some((x) => typeof x !== 'string' || !x.trim()))
  ) {
    out.push('selected_builders must be a list of builder keys')
  }
  if (
    c.selected_rooms !== undefined &&
    (!Array.isArray(c.selected_rooms) ||
      c.selected_rooms.some((x) => typeof x !== 'string' || !x.trim() || isHouseSection(x)))
  ) {
    out.push('selected_rooms must be a list of non-HOUSE room codes')
  }
  if (c.pinned_standards !== undefined) {
    if (!Array.isArray(c.pinned_standards)) out.push('pinned_standards must be a list')
    else {
      for (const p of c.pinned_standards) {
        if (!p || typeof p !== 'object' || typeof p.slug !== 'string' || !p.slug.trim() || typeof p.version !== 'number' || !Number.isInteger(p.version) || p.version < 1) {
          out.push('pinned_standards entries must carry a slug and integer version >= 1')
        }
      }
    }
  }
  if (c.house?.in_emission !== undefined && c.house.in_emission !== true) {
    out.push('house.in_emission must be true')
  }
  for (const r of c.rooms) {
    const at = 'room ' + r.section_code
    if (r.in_emission !== undefined && typeof r.in_emission !== 'boolean') out.push(at + ': in_emission must be true or false')
    if (r.in_emission !== false && !normaliseRole(r.role)) out.push(at + ': role "' + r.role + '" is not in the list')
    if (r.in_emission === false && Array.isArray(r.work_items) && r.work_items.length > 0) {
      out.push(at + ': an unticked room cannot carry work items')
    }
    if (r.in_emission === false) {
      if (r.needs_2d !== null && typeof r.needs_2d !== 'boolean') out.push(at + ': needs_2d must be true, false or null')
    } else if (typeof r.needs_2d !== 'boolean') {
      out.push(at + ': needs_2d must be true or false')
    }
    if (typeof r.shell_changed !== 'boolean') out.push(at + ': shell_changed must be true or false')
    for (const f of ['level', 'sheet_group'] as const) {
      const v = (r as Record<string, unknown>)[f]
      if (v !== undefined && v !== null && (typeof v !== 'string' || !v.trim())) out.push(at + ': ' + f + ' must be a name or empty')
    }
    if (!Array.isArray(r.work_items) || !Array.isArray(r.opens) || !Array.isArray(r.inspo)) {
      out.push(at + ': work_items, opens and inspo must be lists')
      continue
    }
    for (const p of r.inspo) {
      const ld = (p as Record<string, unknown>)?.layout_details
      if (ld !== undefined && (!Array.isArray(ld) || ld.some((x) => typeof x !== 'string'))) out.push(at + ': layout_details of a picture must be a list of texts')
    }
    if (r.context_pack !== undefined && !Array.isArray(r.context_pack)) out.push(at + ': context_pack must be a list')
    if (Array.isArray(r.context_pack)) {
      for (const ref of r.context_pack) {
        if (!ref || typeof ref !== 'object' || !ref.slug || typeof ref.slug !== 'string') out.push(at + ': every context_pack entry must carry a slug')
      }
    }
    if (r.domain_pack !== undefined && !Array.isArray(r.domain_pack)) out.push(at + ': domain_pack must be a list')
    if (Array.isArray(r.domain_pack)) {
      for (const ref of r.domain_pack) {
        if (!ref || typeof ref !== 'object' || !ref.slug || typeof ref.slug !== 'string') out.push(at + ': every domain_pack entry must carry a slug')
      }
    }
    for (const w of r.work_items) {
      checkItem(w, at)
      if (w.room !== r.section_code) out.push(at + ' ' + w.id + ': room field says ' + w.room)
    }
  }
  for (const w of c.house?.work_items || []) checkItem(w, 'house')
  for (const w of c.site?.work_items || []) checkItem(w, 'site')
  if (c.mep !== undefined) {
    if (!c.mep || typeof c.mep !== 'object' || Array.isArray(c.mep)) out.push('mep must be an object')
    else {
      for (const t of MEP_TRADES) {
        const b = (c.mep as Record<string, V2MepBlock | undefined>)[t]
        if (b === undefined) continue
        if (!b || !Array.isArray(b.work_items)) out.push('mep.' + t + '.work_items must be a list')
        else for (const w of b.work_items) {
          checkItem(w, 'mep.' + t)
          if (!w.kind.startsWith('mep.' + t)) out.push('mep.' + t + ' ' + w.id + ': kind ' + w.kind + ' does not belong to this trade')
        }
        if (b.context_pack !== undefined && !Array.isArray(b.context_pack)) out.push('mep.' + t + '.context_pack must be a list')
        if (Array.isArray(b.context_pack)) {
          for (const ref of b.context_pack) {
            if (!ref || typeof ref !== 'object' || !ref.slug || typeof ref.slug !== 'string') out.push('mep.' + t + '.context_pack entries must carry a slug')
          }
        }
      }
    }
  }
  if (c.worker_model !== undefined && (typeof c.worker_model !== 'string' || !c.worker_model.trim())) out.push('worker_model must be a model name')
  if (c.house?.context_pack !== undefined && !Array.isArray(c.house.context_pack)) out.push('house.context_pack must be a list')
  if (Array.isArray(c.house?.context_pack)) {
    for (const ref of c.house.context_pack) {
      if (!ref || typeof ref !== 'object' || !ref.slug || typeof ref.slug !== 'string') out.push('house.context_pack entries must carry a slug')
    }
  }
  const bs = c.house?.build_specs
  if (bs !== undefined) {
    if (!bs || typeof bs !== 'object' || Array.isArray(bs)) out.push('house.build_specs must be an object')
    else {
      if (!bs.fields || typeof bs.fields !== 'object' || Array.isArray(bs.fields)) out.push('house.build_specs.fields must be an object')
      if (typeof bs.confirmed !== 'boolean') out.push('house.build_specs.confirmed must be true or false')
      if (bs.fields && typeof bs.fields === 'object' && !Array.isArray(bs.fields)) {
        for (const [k, v] of Object.entries(bs.fields)) {
          if (!k.trim() || typeof v !== 'string' || !v.trim()) out.push('house.build_specs.fields entries must be non-empty texts')
        }
      }
    }
  }
  if (c.cards !== undefined) {
    if (!c.cards || typeof c.cards !== 'object' || Array.isArray(c.cards)) out.push('cards must be an object')
    else {
      for (const [k, b] of Object.entries(c.cards as Record<string, unknown>)) {
        if (!b || typeof b !== 'object' || Array.isArray(b)) {
          out.push('cards.' + k + ' must be an object')
          continue
        }
        const cp = (b as { context_pack?: unknown }).context_pack
        if (!Array.isArray(cp)) out.push('cards.' + k + '.context_pack must be a list')
        else {
          for (const ref of cp) {
            const slug = (ref as { slug?: unknown } | null)?.slug
            if (!ref || typeof ref !== 'object' || Array.isArray(ref) || typeof slug !== 'string' || !slug.trim()) {
              out.push('cards.' + k + '.context_pack entries must carry a slug')
            }
          }
        }
      }
    }
  }
  if (c.sha256_intent !== contractSha(c)) out.push('sha256_intent does not match the contract')
  return out
}
