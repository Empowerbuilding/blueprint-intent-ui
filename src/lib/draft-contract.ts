// The DRAFT contract: the typed contract (v2) of a project's board AS IT IS NOW, before any Lock & Emit.
// (Mitch's ruling of 17 December 2026: the 2D design-intent drawings are drawn and approved on the Designer
// Canvas BEFORE the lock. Blueprint's drawing tools read a typed contract; before the lock no emission exists,
// so GET /api/contract/<id>/draft gives them this. The exact answer is written down in DRAFT_CONTRACT_SHAPE.md.)
//
// A draft is NOT an emission and must never be taken for one:
//   - nothing is written: no row in intent_emissions, no version, no status, no notice;
//   - the answer says "draft": true first, and carries no "version" and no "emitted_at" at its top level;
//   - the contract inside says "draft": true, "version": 0 (emitted versions start at 1) and "emitted_at": null;
//     validateContractV2 and Blueprint's compiler refuse such a contract as an emitted one.
// The lock gates are NOT asked here (unreviewed rooms, blocking questions, the package, the approval): a draft
// is what the board holds, not what may be locked. What the approval gate would say is reported in "approval":
// (C4) by the SAME check on the SAME saved canvas state as Lock & Emit (approvalCheck with canvasLook), so a reader is
// never told "ready" for a lock the app will refuse. The draft itself is never refused for it: it is a read.

import { buildV2 } from '@/lib/emit-core'
import { contractSha, V2_SCHEMA, type ContractV2, type V2Room } from '@/lib/emit-v2'
import { hydrateMatrix } from '@/lib/canvas-matrix'
import { loadProcesses, processOf } from '@/lib/processes'
import { isConceptCode, isHouseCode, needsRooms, offersCards, offersRoomMenu, resolveRoomMenuSelection, selectionFromContract } from '@/lib/contract-selection'
import { isHouseSection } from '@/lib/vocab'
import { approvalAsked, approvalCheck, canvasLook, canvasProjection, roomAsked, stateProject, whyWaiting, type ApprovalCheck, type CanvasRecord } from '@/lib/emit-approval-check'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export type DraftRoom = {
  section_code: string
  name: string
  role: string | null
  needs_2d: boolean | null
  review_state: string | null
  asked: boolean
  approved: boolean
  canvas: CanvasRecord | null
}
export type DraftContract = Omit<ContractV2, 'emitted_at' | 'rooms'> & { draft: true; emitted_at: null; rooms: (V2Room & { review_state: string | null })[] }
export type DraftAnswer = {
  draft: true
  schema: string
  project_id: string
  project: { name: string; process: string }
  generated_at: string
  last_emitted_version: number | null
  ok: boolean
  errors: string[]
  warnings: string[]
  contract: DraftContract | null
  rooms: DraftRoom[]
  approval: ApprovalCheck
  canvas_state: { read: boolean; from: 'snapshot' | null; why_not: string | null }
}

/** Marks a typed contract as a draft and takes its fingerprint again, so that it still matches its own fingerprint. Pure. */
export function asDraft(contract: ContractV2, reviewStates: Map<string, string | null>): DraftContract {
  const draft = {
    ...contract,
    draft: true as const,
    version: 0,
    emitted_at: null,
    rooms: contract.rooms.map((r) => ({ ...r, review_state: reviewStates.get(r.section_code) ?? null })),
    sha256_intent: '',
  }
  draft.sha256_intent = contractSha(draft as unknown as ContractV2)
  return draft
}

/** The draft of a project, or null when there is no such project. Reads only; never throws for a board that cannot be typed (ok false). */
export async function buildDraft(supabase: Db, projectId: string, now: () => Date = () => new Date()): Promise<DraftAnswer | null> {
  const { data: project } = await supabase.from('intent_projects').select('id, name, client, emitted_version, process').eq('id', projectId).single()
  if (!project) return null

  const { data: rooms } = await supabase.from('intent_rooms').select('*').eq('project_id', projectId).order('sort_order')
  const [{ data: decisions }, { data: opens }, { data: redlines }, { data: images }] = await Promise.all([
    supabase.from('intent_decisions').select('*').eq('project_id', projectId).order('created_at'),
    supabase.from('intent_open_questions').select('*').eq('project_id', projectId).order('created_at'),
    supabase.from('intent_redline_notes').select('*').eq('project_id', projectId).order('created_at'),
    supabase.from('intent_inspo_images').select('*').eq('project_id', projectId),
  ])
  const board: Row[] = rooms || []
  const proc = processOf(await loadProcesses(supabase), project.process as string | null)

  // the package the Lock & Emit page starts from (the last emission's, else the process's own): a package waits only for its rooms
  let inPackage = (_code: string) => true
  let inEmission = (_code: string) => true
  if (offersCards(proc.key) || offersRoomMenu(proc.key, proc.board)) {
    let last = null
    if (project.emitted_version) {
      const { data: lastRows } = await supabase.from('intent_emissions').select('intent_json').eq('project_id', projectId).eq('version', project.emitted_version).limit(1)
      last = selectionFromContract((lastRows || [])[0]?.intent_json)
    }
    const resolved = resolveRoomMenuSelection(project.process as string | null, undefined, {
      rooms: board.map((r) => ({ section_code: String(r.section_code), role: r.role ? String(r.role) : null })),
      last,
      board: proc.board,
    })
    if (resolved.ok && resolved.selection) {
      const picked = new Set(resolved.selection.selected_rooms)
      inPackage = (code: string) => isHouseCode(code) || picked.has(code)
      const conceptOnly =
        offersCards(proc.key) &&
        !resolved.selection.selected_sheet_cards.length &&
        !resolved.selection.selected_builders.length &&
        resolved.selection.selected_rooms.length > 0
      if (offersRoomMenu(proc.key, proc.board) || needsRooms(resolved.selection) || conceptOnly) {
        inEmission = (code: string) => isHouseCode(code) || picked.has(code)
      } else if (offersCards(proc.key)) {
        inEmission = (code: string) => (isConceptCode(code) ? picked.has(code) : true)
      }
    }
  }

  // the canvas: the copy of its state the app saved at the last approval or redraw. No call to the canvas engine.
  const state = await hydrateMatrix(projectId)
  const canvas = canvasProjection(
    board.map((r) => ({ section_code: String(r.section_code), name: String(r.name || ''), review_state: r.review_state ?? null })),
    state,
    // projectId: a saved state that names another project is a foreign copy; nothing is taken from it ("canvas_state" says so)
    { draft: true, stateRead: !!state, projectId },
  )
  const canvasOf = (code: string) => canvas.byCode.get(code) ?? null

  const asked = approvalAsked({ key: proc.key, title: proc.title }, proc)
  const approvalRooms = board.map((r) => ({ section_code: String(r.section_code), name: String(r.name || ''), needs_2d: (r.needs_2d ?? null) as boolean | null, review_state: (r.review_state ?? null) as string | null, in_package: inPackage(String(r.section_code)) }))
  // (C4) the look Lock & Emit takes: no saved state, a foreign copy or a state that cannot be read is "could not look" (approval.problem)
  const look = canvasLook(state, projectId)
  const approval = approvalCheck(approvalRooms, asked, look)

  const generatedAt = now().toISOString()
  const v2 = await buildV2(supabase, {
    projectId,
    name: project.name,
    client: project.client,
    version: 0,
    emittedAt: generatedAt,
    rooms: board.map((r) => ({ ...r, in_emission: inEmission(String(r.section_code)), canvas: canvasOf(String(r.section_code)) })),
    activeDecisions: (decisions || []).filter((d: Row) => d.status === 'active'),
    opens: opens || [],
    redlines: redlines || [],
    images: images || [],
  })

  const states = new Map<string, string | null>(board.map((r) => [String(r.section_code), (r.review_state ?? null) as string | null]))
  return {
    draft: true,
    schema: V2_SCHEMA,
    project_id: projectId,
    project: { name: project.name, process: proc.key },
    generated_at: generatedAt,
    last_emitted_version: project.emitted_version ? Number(project.emitted_version) : null,
    ok: v2.ok && !!v2.contract,
    errors: v2.ok && v2.contract ? [] : v2.errors.length ? v2.errors : ['The typed contract could not be built from the board.'],
    warnings: [...v2.warnings, ...canvas.warnings],
    contract: v2.ok && v2.contract ? asDraft(v2.contract, states) : null,
    rooms: approvalRooms
      .filter((r) => !isHouseSection(r.section_code))
      .map((r) => {
        const row = board.find((b) => String(b.section_code) === r.section_code)
        return {
          section_code: r.section_code,
          name: r.name,
          role: row && row.role ? String(row.role) : null,
          needs_2d: r.needs_2d === true || r.needs_2d === false ? r.needs_2d : null,
          review_state: r.review_state,
          asked: (asked.asked || isConceptCode(r.section_code)) && roomAsked(r),
          // (C4) approved on the board AND on the canvas, by the gate's own decision (whyWaiting)
          approved: whyWaiting(r, look) === null,
          canvas: canvasOf(r.section_code),
        }
      }),
    approval,
    canvas_state: !state
      ? { read: false, from: null, why_not: 'no saved canvas state of this project could be read (nothing was ever approved or redrawn on its canvas, or the copy could not be read)' }
      : canvas.project === 'foreign'
        ? { read: false, from: null, why_not: 'the saved canvas state of this project names another project (project_id "' + stateProject(state).slice(0, 80) + '"): a foreign copy, nothing is taken from it' }
        : { read: true, from: 'snapshot', why_not: null },
  }
}
