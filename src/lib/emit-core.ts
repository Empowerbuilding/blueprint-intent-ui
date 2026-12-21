import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { buildBriefMd, type Contract, type ContractDecision, type ContractRoom } from '@/lib/emit'
import { buildContractV2, type ContractV2, type KindRow, type ModelRuleRow } from '@/lib/emit-v2'
import { SHEET_CARD_DOC_SLUGS } from './context-pack.ts'
import { loadDefaults } from '@/lib/defaults'
import { sameAsBeingWritten, sameAsEmitted, type EmittedRow } from '@/lib/emit-same'
import { emitNotice } from '@/lib/emit-notice'
import { cardWithoutPageStandardReasons, processNotLiveReason, processWithoutPackReason, typedContractReasons } from '@/lib/emit-refusals'
import { nothingBuiltFor, nothingBuiltReasons, readPackRecord, type NothingBuilt } from '@/lib/emit-pack-check'
import { approvalAsked, approvalCheck, approvalReasons, canvasLook, canvasPath, canvasProjection, roomApproved, roomAsked, type WaitingRoom } from '@/lib/emit-approval-check'
import { hydrateMatrix } from '@/lib/canvas-matrix'
import { loadProcesses, processOf } from '@/lib/processes'
import { notifyChannelForProject, postNotice } from '@/lib/notify'
import {
  isConceptCode,
  isHouseCode,
  needsRooms,
  offersCards,
  offersRoomMenu,
  pinnedSlugs,
  resolveRoomMenuSelection,
  selectionFromContract,
  type PinnedStandard,
  type SelectionInput,
} from '@/lib/contract-selection'

// Contract v2 rides beside v1. `ok: false` is not a failed emit: v1 is emitted either way, and the
// list says what is still missing before the typed contract can be written.
export type V2Summary = { ok: boolean; errors: string[]; warnings: string[]; work_items: number; stored: boolean; contract: ContractV2 | null }

export type EmitResult =
  | {
      ok: false
      errors: string[]
      /** given when the refusal is a ticked sheet card or builder nothing would be built for (src/lib/emit-pack-check.ts) */
      nothingBuilt?: NothingBuilt[]
      /** given when the refusal is (also) a room that needs 2D and is not approved on the Designer Canvas (src/lib/emit-approval-check.ts) */
      waitingApproval?: WaitingRoom[]
      /** (C4) given when the saved canvas state could not be looked at for that approval: what could not be looked at, one sentence */
      approvalProblem?: string
    }
  | {
      ok: true
      version: number
      handoff: string
      briefMd: string
      contract: Contract
      v2: V2Summary
      /** false = nothing was persisted: a dry run, or a press that would have written what the last emission already holds */
      written: boolean
      /** the emission that already holds exactly this content, when there is one */
      unchanged: { version: number; emitted_at: string | null } | null
    }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

/** Builds contract v2 from the rows v1 was just built from. Never throws: a problem here must not touch v1. */
export async function buildV2(
  supabase: Awaited<ReturnType<typeof createClient>>,
  args: {
    projectId: string
    name: string
    client: string | null
    version: number
    emittedAt: string
    rooms: Row[]
    activeDecisions: Row[]
    opens: Row[]
    redlines: Row[]
    images: Row[]
    standards?: { slug: string; title?: string | null; version?: number | null }[]
  },
): Promise<V2Summary> {
  const none = (errors: string[]): V2Summary => ({ ok: false, errors, warnings: [], work_items: 0, stored: false, contract: null })
  try {
    const [{ data: kinds, error: kindsErr }, { data: rules }, { data: docRow }, defaults] = await Promise.all([
      supabase.from('intent_kinds').select('kind, family, label, executable, status, stage_scope, active'),
      supabase.from('intent_model_rules').select('rule_key, status, kinds'),
      supabase.from('intent_projects').select('doc_title').eq('id', args.projectId).maybeSingle(),
      loadDefaults(supabase),
    ])
    if (kindsErr || !kinds) return none(['The list of kinds of work could not be read' + (kindsErr ? ' (' + kindsErr.message + ')' : '') + '.'])
    const built = buildContractV2({
      project: { name: args.name, client: args.client, doc_title: (docRow as { doc_title?: string | null } | null)?.doc_title || null },
      version: args.version,
      emittedAt: args.emittedAt,
      rooms: args.rooms.map((r) => ({ id: r.id, section_code: r.section_code, name: r.name, role: r.role ?? null, needs_2d: r.needs_2d ?? null, shell_changed: r.shell_changed ?? null, model_state: r.model_state || {}, level: r.level ?? null, sheet_group: r.sheet_group ?? null, in_emission: typeof r.in_emission === 'boolean' ? r.in_emission : undefined, canvas: r.canvas ?? null })),
      decisions: args.activeDecisions.map((d) => ({ id: d.id, room_id: d.room_id ?? null, topic: d.topic, value: d.value, source: d.source, source_ref: d.source_ref ?? null, kind: d.kind ?? null, params: d.params ?? null })),
      opens: args.opens.map((o) => ({ room_id: o.room_id ?? null, question: o.question, answer: o.answer ?? null, default_if_unanswered: o.default_if_unanswered ?? null, blocking: !!o.blocking })),
      redlines: args.redlines.map((n) => ({ id: n.id, room_id: n.room_id ?? null, note_type: n.note_type, text: n.text, source_ref: n.source_ref ?? null, kind: n.kind ?? null })),
      images: args.images.filter((i) => i.room_id).map((i) => ({ room_id: i.room_id, storage_path: i.storage_path, notes: i.notes ?? null, tags: i.tags || [], layout_details: i.layout_details ?? [] })),
      kinds: kinds as KindRow[],
      modelRules: (rules || []) as ModelRuleRow[],
      defaultTopics: defaults.map((d) => d.topic),
      standards: args.standards,
    })
    if (!built.ok) return { ok: false, errors: built.errors, warnings: built.warnings, work_items: 0, stored: false, contract: null }
    return { ok: true, errors: [], warnings: built.warnings, work_items: built.work_items, stored: false, contract: built.contract }
  } catch (e) {
    return none(['Contract v2 could not be built: ' + (e instanceof Error ? e.message : String(e))])
  }
}

// Machine client (service role) for secret-gated automation paths.
export async function serviceClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return null
  return createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** one stored emission of a project, with what is needed to compare it with a contract built now */
async function emissionAt(supabase: Awaited<ReturnType<typeof createClient>>, projectId: string, version: number): Promise<EmittedRow | null> {
  if (!version) return null
  const { data } = await supabase
    .from('intent_emissions')
    .select('version, emitted_at, intent_json, intent_v2_json, v2_errors, brief_md')
    .eq('project_id', projectId)
    .eq('version', version)
    .limit(1)
  return ((data && data[0]) as EmittedRow | undefined) || null
}

// `again`: write a new version although nothing changed since the last one. Only a person asks for that, in so many
// words (the second button of the emit page, or "again": true on the secret-gated route).
export async function buildAndEmit(
  projectId: string,
  userId: string | null,
  opts: {
    dryRun?: boolean
    again?: boolean
    client?: Awaited<ReturnType<typeof createClient>>
    /** what was ticked on the Lock & Emit page (2026-12-13). Left out = the default package of the project's process:
     *  the pre-loaded Draft 1 core set, or the selection the last emission already carried. */
    selection?: SelectionInput
  } = {}
): Promise<EmitResult> {
  const supabase = opts.client || (await createClient())

  const { data: project } = await supabase
    .from('intent_projects')
    .select('id, name, client, emitted_version, process')
    .eq('id', projectId)
    .single()
  if (!project) return { ok: false, errors: ['project not found'] }

  // ---- REFUSALS (work order 14 December 2026, src/lib/emit-refusals.ts) ----
  // A process that is not live gets no work order compiled, so its contract is not emitted at all.
  const proc = processOf(await loadProcesses(supabase), project.process as string | null)
  const processNotLive = processNotLiveReason(proc.status, proc.title)
  if (processNotLive) return { ok: false, errors: [processNotLive] }
  // A live process with no pack version recorded gets no work order compiled either: the compiler stops on
  // the missing pack (work order of 14 December 2026, third part, change 9).
  const noPack = processWithoutPackReason(proc)
  if (noPack) return { ok: false, errors: [noPack] }

  const { data: rooms } = await supabase
    .from('intent_rooms')
    .select('*')
    .eq('project_id', projectId)
    .order('sort_order')

  const [{ data: decisions }, { data: opens }, { data: redlines }, { data: images }] = await Promise.all([
    supabase.from('intent_decisions').select('*').eq('project_id', projectId).order('created_at'),
    supabase.from('intent_open_questions').select('*').eq('project_id', projectId).order('created_at'),
    supabase.from('intent_redline_notes').select('*').eq('project_id', projectId).order('created_at'),
    supabase.from('intent_inspo_images').select('*').eq('project_id', projectId),
  ])

  // ---- PACKAGE (2026-12-13): what this contract compiles ----
  // A Draft 1 core set or Custom contract carries the sheet cards, builders and rooms picked for it; the
  // Draft 1 to Draft 2 / Draft 2 to Draft 3 contracts can carry builders added to them. The last emission
  // is read here (not again below): it is both the default package and what the repeat guard compares with.
  const lastRow = await emissionAt(supabase, projectId, project.emitted_version || 0)
  const resolved = resolveRoomMenuSelection(project.process as string | null, opts.selection, {
    rooms: (rooms || []).map((r) => String(r.section_code)),
    last: lastRow ? selectionFromContract(lastRow.intent_json) : null,
    board: proc.board,
  })
  if (!resolved.ok) return { ok: false, errors: resolved.errors }
  const selection = resolved.selection
  // a picked sheet card must pin the document that says how its sheet is laid out
  const withoutPage = selection ? cardWithoutPageStandardReasons(selection.selected_sheet_cards) : []
  if (withoutPage.length) return { ok: false, errors: withoutPage }
  // ---- REFUSAL: a ticked sheet card or builder nothing would be built for (plan row B7 part 2, 17 December 2026) ----
  // Read from the pack record Blueprint writes for the process (intent_processes.pack_version, pack_keys), never
  // from a list in this code. Each reason names the card or builder. Nothing is emitted, in a dry run as in a press.
  const nothingBuilt = nothingBuiltFor(selection, { key: proc.key, title: proc.title }, readPackRecord(proc.key, proc))
  if (nothingBuilt.length) return { ok: false, errors: nothingBuiltReasons(nothingBuilt), nothingBuilt }
  const selectionDriven = !!selection && offersCards(selection.process)
  const roomMenu = !!selection && offersRoomMenu(selection.process, proc.board)
  const conceptOnlyPackage =
    selectionDriven &&
    !!selection &&
    !selection.selected_sheet_cards.length &&
    !selection.selected_builders.length &&
    selection.selected_rooms.length > 0
  const roomFiltered = (selectionDriven && !!selection && (needsRooms(selection) || conceptOnlyPackage)) || roomMenu
  // read intent_standards once for the whole emit: verify every per-card table document exists in the
  // library, verify any selection-pinned standards exist, and pass the live rows to buildV2 so every
  // pack of the typed contract (cards, house, rooms, trades) carries its live version.
  type LiveStandardRow = { slug: string; title?: string | null; version: number | null; active: boolean | null }
  const { data: stdRows, error: stdErr } = await supabase
    .from('intent_standards')
    .select('slug, title, version, active')
  if (stdErr) return { ok: false, errors: ['The pinned standards could not be read: ' + stdErr.message] }
  const liveStandards = ((stdRows || []) as LiveStandardRow[]).filter(
    (s) => !!s && typeof s.slug === 'string' && s.active === true && Number.isInteger(s.version) && (s.version as number) >= 1,
  )
  const live = new Map(liveStandards.map((s) => [s.slug, s]))
  const cardPackMissing: string[] = []
  for (const [cardKey, cardSlugs] of Object.entries(SHEET_CARD_DOC_SLUGS)) {
    for (const slug of cardSlugs) {
      if (!live.has(slug)) {
        cardPackMissing.push(`Card ${cardKey} names a document that is not in the library: ${slug}`)
      }
    }
  }
  if (cardPackMissing.length) return { ok: false, errors: cardPackMissing }

  // every standard the package pins, at the version live now. A pin that cannot be resolved is refused
  // here: the runner hard-stops on a missing pin, so a contract never leaves with one.
  let pinned: PinnedStandard[] = []
  if (selection) {
    const slugs = pinnedSlugs(selection)
    if (slugs.length) {
      const missing = slugs.filter((slug) => !live.has(slug))
      if (missing.length) {
        return {
          ok: false,
          errors: [
            'A standard this package pins is not in the library, so nothing was emitted: ' + missing.join(', ') +
              '. Ask Blueprint to push it, or untick the card or builder that needs it.',
          ],
        }
      }
      pinned = slugs.map((slug) => ({ slug, version: live.get(slug)!.version as number }))
    }
  }
  // the lock gates of a selection-driven contract look at its package: the picked rooms, the house rows
  // and the house-level lines. A surgical package does not wait for the rooms it does not touch.
  const codeOfRoom = new Map((rooms || []).map((r) => [r.id as string, String(r.section_code)]))
  const inPackage = (roomId: string | null | undefined): boolean => {
    if (!selectionDriven && !roomMenu) return true
    const code = roomId ? codeOfRoom.get(roomId) : null
    return !code || isHouseCode(code) || (!!selection && selection.selected_rooms.includes(code))
  }
  const roomInEmission = (sectionCode: string): boolean => {
    if (isHouseCode(sectionCode)) return true
    if (selectionDriven && isConceptCode(sectionCode)) {
      return !!selection && selection.selected_rooms.includes(sectionCode)
    }
    if (!roomFiltered) return true
    return !!selection && selection.selected_rooms.includes(sectionCode)
  }

  // ---- GATES ----
  const gateErrors: string[] = []
  for (const room of (rooms || []).filter((r) => inPackage(r.id))) {
    if (room.review_state === 'unreviewed') gateErrors.push(`Room ${room.section_code} "${room.name}" is unreviewed`)
  }
  for (const o of (opens || []).filter((o) => !o.answer && o.blocking && inPackage(o.room_id))) {
    gateErrors.push(`Blocking open question unanswered: "${o.question}"`)
  }
  const unassigned = (images || []).filter((i) => !i.room_id && !i.parked)
  if (unassigned.length) gateErrors.push(`${unassigned.length} inspo image(s) unassigned (assign or park them)`)
  // ---- GATE: the approval before the lock (Mitch's ruling of 17 December 2026; src/lib/emit-approval-check.ts) ----
  // A room that needs 2D is drawn and approved on the Designer Canvas BEFORE the lock; nothing is approved inside a
  // run. While one is waiting nothing is emitted (no emission row, no version, no notice), in a dry run as in a press,
  // and the one reason names every waiting room. A room marked "no 2D" is not asked; a package waits only for its rooms.
  // (C4, Mitch's ruling of 18 December 2026, 11:12 AM Central) APPROVED = 2d_approved on the board AND a record of the room's
  // own in the saved canvas state whose approved is exactly true; an agreement on the board alone is never enough. So the
  // saved state is READ here, before the lock (a read: nothing is written by it), once, where the process asks and at least
  // one room is asked. No saved state, a foreign copy or a state that cannot be read is an error, never a pass (canvasLook).
  const approvalRooms = (rooms || []).map((r) => ({ section_code: String(r.section_code), name: String(r.name || ''), needs_2d: r.needs_2d ?? null, review_state: r.review_state ?? null, in_package: inPackage(r.id) }))
  const approvalAsks = approvalAsked({ key: proc.key, title: proc.title }, proc)
  const looked = approvalRooms.some((r) => roomAsked(r) && (approvalAsks.asked || isConceptCode(r.section_code)))
  let canvasState = looked ? await hydrateMatrix(projectId).catch(() => null) : null
  const approval = approvalCheck(approvalRooms, approvalAsks, looked ? canvasLook(canvasState, projectId) : null)
  gateErrors.push(...approvalReasons(approval, { canvasPath: canvasPath(projectId) }))
  if (gateErrors.length) {
    return { ok: false, errors: gateErrors, ...(approval.waiting.length ? { waitingApproval: approval.waiting } : {}), ...(approval.problem ? { approvalProblem: approval.problem } : {}) }
  }

  // ---- CONTRACT ----
  const activeDecisions = (decisions || []).filter((d) => d.status === 'active')
  const byId = new Map<string, ContractDecision>()
  for (const d of activeDecisions) {
    byId.set(d.id, {
      topic: d.topic,
      value: d.value,
      source: d.source,
      source_ref: d.source_ref,
      meeting_date: d.meeting_date,
      superseded_by: [],
    })
  }
  for (const d of decisions || []) {
    if (d.status === 'superseded' && d.superseded_by) {
      byId.get(d.superseded_by)?.superseded_by?.push({ value: d.value, meeting_date: d.meeting_date })
    }
  }

  const contractRooms: ContractRoom[] = (rooms || []).map((room) => ({
    section_code: room.section_code,
    name: room.name,
    review_state: room.review_state,
    in_emission: roomInEmission(String(room.section_code)),
    area_sf: room.area_sf,
    model_state: room.model_state || {},
    decisions: activeDecisions.filter((d) => d.room_id === room.id).map((d) => byId.get(d.id)!).filter(Boolean),
    open_questions: (opens || [])
      .filter((o) => o.room_id === room.id)
      .map((o) => ({ question: o.question, answer: o.answer, default_if_unanswered: o.default_if_unanswered, blocking: o.blocking })),
    redline_notes: (redlines || [])
      .filter((n) => n.room_id === room.id)
      .map((n) => ({ note_type: n.note_type, text: n.text, source_ref: n.source_ref })),
    images: (images || [])
      .filter((i) => i.room_id === room.id)
      .map((i) => ({ storage_path: i.storage_path, notes: i.notes, tags: i.tags || [] })),
  }))

  // ---- house-level content (room_id NULL) must not be dropped ----
  // Global decisions/opens/redlines merge into the HOUSE section — synthesized
  // if the board has no HOUSE room — so "one material per role, house-wide"
  // style decisions actually reach the contract.
  const houseDecisions = activeDecisions.filter((d) => !d.room_id).map((d) => byId.get(d.id)!).filter(Boolean)
  const houseOpens = (opens || []).filter((o) => !o.room_id)
  const houseRedlines = (redlines || []).filter((n) => !n.room_id)
  if (houseDecisions.length || houseOpens.length || houseRedlines.length) {
    let house = contractRooms.find((r) => r.section_code === 'HOUSE')
    if (!house) {
      const houseRoomRow = (rooms || []).find((r) => r.section_code === 'HOUSE')
      house = {
        section_code: 'HOUSE',
        name: houseRoomRow?.name || 'House',
        review_state: houseRoomRow?.review_state || 'n/a — global',
        in_emission: true,
        area_sf: houseRoomRow?.area_sf || null,
        model_state: houseRoomRow?.model_state || {},
        decisions: [],
        open_questions: [],
        redline_notes: [],
        images: [],
      }
      contractRooms.push(house)
    }
    house.decisions.push(...houseDecisions)
    house.open_questions.push(
      ...houseOpens.map((o) => ({ question: o.question, answer: o.answer, default_if_unanswered: o.default_if_unanswered, blocking: o.blocking }))
    )
    house.redline_notes.push(...houseRedlines.map((n) => ({ note_type: n.note_type, text: n.text, source_ref: n.source_ref })))
  }

  const version = (project.emitted_version || 0) + 1
  const contract: Contract = {
    project: { name: project.name, client: project.client, emitted_version: version, emitted_at: new Date().toISOString() },
    rooms: contractRooms,
    unassigned_images: 0,
    parked_images: (images || []).filter((i) => i.parked).length,
  }
  if (selectionDriven && selection) {
    contract.process = selection.process
    contract.selected_sheet_cards = [...selection.selected_sheet_cards]
    contract.selected_builders = [...selection.selected_builders]
    contract.selected_rooms = [...selection.selected_rooms]
    contract.pinned_standards = pinned
  } else if (selection) {
    // builders added to a playbook-driven contract: additive only. It names no sheet cards and no process,
    // so its work order is still compiled from the playbook it was emitted under.
    if (selection.selected_builders.length) {
      contract.selected_builders = [...selection.selected_builders]
      contract.pinned_standards = pinned
    }
    if (roomMenu || selection.selected_rooms.length) {
      contract.selected_rooms = [...selection.selected_rooms]
    }
  }
  const briefMd = buildBriefMd(contract)

  // ---- rooms[].canvas of the typed contract (process design A1, 17 December 2026) ----
  // A room approved on the Designer Canvas carries its locked sheet on its contract block: { approved, roomVersion,
  // sheet_url, spec }. Read from the copy of the canvas state the app saved at the approval (intent_project_matrices,
  // src/lib/canvas-matrix.ts): no call to the canvas engine is made here, so a dry run and a press read the same.
  // A room approved on the board whose sheet that copy does not show as approved gets no record, and a warning says so.
  // The entry of a room is found by its ID (= section_code: the lock route proves it), its code being a label ("RM 106").
  // (C4) Where the gate above looked at the saved state, THAT read is used here too (one read, so the gate and the contract
  // cannot see two states): every asked room then carries a record with approved true. The warning is left for a room that
  // is not asked and for a process that does not ask.
  const emittedBoardRooms = (rooms || []).filter((r) => roomInEmission(String(r.section_code)))
  const approvedRooms = emittedBoardRooms.filter((r) => roomApproved(r))
  if (!looked && approvedRooms.length) canvasState = await hydrateMatrix(projectId)
  const canvas = canvasProjection(
    emittedBoardRooms.map((r) => ({ section_code: String(r.section_code), name: String(r.name || ''), review_state: r.review_state ?? null })),
    canvasState,
    // projectId: a saved state that names another project is a foreign copy; no sheet is taken from it (the warning says so)
    { stateRead: !approvedRooms.length || !!canvasState, projectId },
  )

  // contract v2: same rows, typed. Built after v1 and never allowed to change or block it.
  const v2 = await buildV2(supabase, {
    projectId,
    name: project.name,
    client: project.client,
    version,
    emittedAt: contract.project.emitted_at,
    rooms: (rooms || []).map((r) => ({
      ...r,
      in_emission: roomInEmission(String(r.section_code)),
      canvas: roomInEmission(String(r.section_code)) ? (canvas.byCode.get(String(r.section_code)) ?? null) : null,
    })),
    activeDecisions,
    opens: opens || [],
    redlines: redlines || [],
    images: images || [],
    standards: liveStandards,
  })

  // ---- REFUSALS: the typed contract ----
  // The typed contract is no longer written beside whatever is emitted: a project it cannot be built
  // from is not emitted. The same reasons reach the page through a dry run.
  if (!v2.ok) return { ok: false, errors: typedContractReasons(v2.errors) }
  v2.warnings = [...v2.warnings, ...canvas.warnings]

  // ---- REPEAT GUARD (flag 52) ----
  // A press that would write exactly what the last emission holds writes nothing: no new version, no second message.
  const v2Missing = v2.ok ? null : v2.errors
  const last = lastRow
  const unchanged = last && sameAsEmitted(last, contract, v2.contract, v2Missing) ? { version: last.version, emitted_at: last.emitted_at ?? null } : null

  if (opts.dryRun) {
    return { ok: true, written: false, unchanged, version, handoff: '(dry run — nothing persisted, no portal post)', briefMd, contract, v2 }
  }
  if (unchanged && !opts.again) {
    return {
      ok: true,
      written: false,
      unchanged,
      version: unchanged.version,
      handoff: `(nothing changed since v${unchanged.version} — no new version written, no portal post)`,
      briefMd: last?.brief_md || briefMd,
      contract,
      v2: { ...v2, stored: v2.ok },
    }
  }

  // ---- PERSIST ----
  const { error: emitError } = await supabase.from('intent_emissions').insert({
    project_id: projectId,
    version,
    intent_json: contract,
    brief_md: briefMd,
    emitted_by: userId,
  })
  if (emitError) {
    // two presses in the same instant: the database refused the second row of this version (unique project + version)
    if ((emitError as { code?: string }).code === '23505') {
      const other = await emissionAt(supabase, projectId, version)
      if (other && sameAsBeingWritten(other, contract, v2.contract, v2Missing)) {
        return {
          ok: true,
          written: false,
          unchanged: { version: other.version, emitted_at: other.emitted_at ?? null },
          version: other.version,
          handoff: `(v${other.version} was written by another press a moment ago — no second version, no second portal post)`,
          briefMd: other.brief_md || briefMd,
          contract,
          v2: { ...v2, stored: v2.ok },
        }
      }
      return { ok: false, errors: [`Contract v${version} was written a moment ago by another press, and it does not hold the same content. Nothing was written by this press. Reload this page and look at v${version} before emitting again.`] }
    }
    return { ok: false, errors: [emitError.message] }
  }
  await supabase.from('intent_projects').update({ emitted_version: version, status: 'locked' }).eq('id', projectId)

  // v2 is written onto the same emission in a second step, so v1 is on record whatever happens here
  try {
    const { data: stored, error: v2Error } = await supabase
      .from('intent_emissions')
      .update({ intent_v2_json: v2.contract, v2_errors: v2.ok ? null : v2.errors, v2_work_items: v2.ok ? v2.work_items : null })
      .eq('project_id', projectId)
      .eq('version', version)
      .select('version')
    v2.stored = !v2Error && !!stored && stored.length > 0
    if (!v2.stored && v2.ok) v2.errors = ['Contract v2 was built but could not be stored' + (v2Error ? ': ' + v2Error.message : '.')]
  } catch (e) {
    v2.stored = false
    if (v2.ok) v2.errors = ['Contract v2 was built but could not be stored: ' + (e instanceof Error ? e.message : String(e))]
  }
  // ---- PORTAL HANDOFF ----
  // Where the notice goes is decided by src/lib/notify-channel.ts: the project owner's channel, else the
  // channel of the last emission, else the channel the server is set to.
  let handoffNote = '(portal handoff skipped — not configured)'
  try {
    const channel = await notifyChannelForProject(projectId, supabase, await serviceClient())
    const content = emitNotice({
      projectId,
      project: project.name,
      version,
      process: selectionDriven && selection ? selection.process : (project.process as string | null),
      typedWorkItems: v2.ok && v2.stored ? v2.work_items : null,
    })
    const sent = await postNotice(channel, content)
    handoffNote = sent ? `portal notified (${channel})` : 'portal post failed — the contract is saved; tell Blueprint, or emit it again'
  } catch (e) {
    handoffNote = `portal fetch failed: ${e}`
  }

  return { ok: true, written: true, unchanged: null, version, handoff: handoffNote, briefMd, contract, v2 }
}
