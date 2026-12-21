import { fmtDateTime, viewerTimeZone } from '@/lib/time'
import { decisionGaps, decisionFreshness } from '@/lib/decision-gaps'
import { UnsavedGuard } from '@/components/unsaved-guard'
import { createClient } from '@/lib/supabase/server'
import { emitContract } from '@/app/emit-actions'
import { acceptSuggested2d } from '@/app/typing-actions'
import { confirmAllRooms } from '@/app/actions'
import { isHouseSection, suggestNeeds2d } from '@/lib/vocab'
import { buildAndEmit, buildV2 } from '@/lib/emit-core'
import { WORKER_MODEL_DEFAULT } from '@/lib/context-pack'
import { loadModelRules } from '@/lib/model-rules'
import { PageHeader } from '@/components/page-header'
import { canvasHref } from '@/lib/canvas/slim'
import { ContractPackage, type PackageBuilder, type PackageCard, type PackageRoom } from '@/components/contract-package'
import { ContractInspector, type PinnedStandardDetail } from '@/components/contract-inspector'
import { setProjectProcess } from '@/app/actions'
import { loadProcesses, processOf } from '@/lib/processes'
import { processNotLiveReason, processWithoutPackReason, typedContractReasons } from '@/lib/emit-refusals'
import { approvalAsked, approvalCheck, approvalReasons, canvasLook, canvasPath, roomAsked } from '@/lib/emit-approval-check'
import { hydrateMatrix } from '@/lib/canvas-matrix'
import { EmitProcessSteps } from '@/components/emit-process-steps'
import {
  BUILDERS,
  D1_BUILD,
  cardsAllowed,
  isConceptCode,
  needsRooms,
  defaultRoomMenuSelection,
  emittedRoomCodes,
  offersBuilders,
  offersCards,
  offersRoomMenu,
  selectionFromContract,
} from '@/lib/contract-selection'
import Link from 'next/link'
import { notFound } from 'next/navigation'

/** one line of the emission history; the three package fields are there when the database selected them */
type EmissionHistoryRow = {
  id: string
  version: number
  emitted_at: string
  blueprint_status: string | null
  v2_work_items: number | null
  v2_errors: unknown
  process?: string | null
  selected_sheet_cards?: unknown
  selected_builders?: unknown
  selected_rooms?: unknown
  rooms?: unknown
}

export default async function EmitPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string; emitted?: string; handoff?: string; v2?: string; same?: string; set2d?: string; set2dfailed?: string; process_saved?: string }>
}) {
  const { id } = await params
  const tz = await viewerTimeZone()
  const { error, emitted, handoff, v2: v2Param, same, set2d, set2dfailed, process_saved } = await searchParams
  const supabase = await createClient()

  const { data: project } = await supabase
    .from('intent_projects')
    .select('id, name, client, status, emitted_version, process')
    .eq('id', id)
    .single()
  if (!project) notFound()

  const { data: rooms } = await supabase
    .from('intent_rooms')
    .select('id, section_code, name, review_state')
    .eq('project_id', id)
    .order('sort_order')

  // ---- the package & Stage C room menu: which sheet cards, builders and rooms this contract compiles ----
  const processes = await loadProcesses(supabase)
  const proc = processOf(processes, project.process)
  const processKey = proc.key
  const selectionDriven = offersCards(processKey)
  const roomMenu = offersRoomMenu(processKey, proc.board)
  const pickBuilders = offersBuilders(processKey)
  let lastSelection = null
  if ((project.emitted_version || 0) > 0) {
    const { data: lastRow } = await supabase
      .from('intent_emissions')
      .select('intent_json')
      .eq('project_id', id)
      .eq('version', project.emitted_version as number)
      .limit(1)
    lastSelection = selectionFromContract((lastRow || [])[0]?.intent_json)
  }
  const defaults = defaultRoomMenuSelection(
    processKey,
    lastSelection,
    (rooms || []).map((r) => String(r.section_code)),
    proc.board,
  )
  const startRooms = (selectionDriven || roomMenu) && defaults ? new Set(defaults.selected_rooms) : null
  const conceptOnlyDefault =
    selectionDriven &&
    !!defaults &&
    !defaults.selected_sheet_cards.length &&
    !defaults.selected_builders.length &&
    defaults.selected_rooms.length > 0
  const roomInStartingEmission = (code: string) =>
    isHouseSection(code) ||
    !startRooms ||
    (selectionDriven && isConceptCode(code)
      ? startRooms.has(code)
      : (selectionDriven && !!defaults && !needsRooms(defaults) && !conceptOnlyDefault) || startRooms.has(code))

  // the typed contract (v2): what would be written if the contract were emitted now, or what is missing
  const [{ data: v2Rooms }, { data: v2Decisions }, { data: v2Opens }, { data: v2Redlines }, { data: v2Images }] = await Promise.all([
    supabase.from('intent_rooms').select('*').eq('project_id', id).order('sort_order'),
    supabase.from('intent_decisions').select('*').eq('project_id', id).eq('status', 'active').order('created_at'),
    supabase.from('intent_open_questions').select('*').eq('project_id', id).order('created_at'),
    supabase.from('intent_redline_notes').select('*').eq('project_id', id).order('created_at'),
    supabase.from('intent_inspo_images').select('*').eq('project_id', id),
  ])
  const v2EmittedAt = new Date().toISOString()
  const v2AllRooms = await buildV2(supabase, {
    projectId: id,
    name: project.name,
    client: project.client,
    version: (project.emitted_version || 0) + 1,
    emittedAt: v2EmittedAt,
    rooms: v2Rooms || [],
    activeDecisions: v2Decisions || [],
    opens: v2Opens || [],
    redlines: v2Redlines || [],
    images: v2Images || [],
  })
  const hasExcludedStartRooms = (v2Rooms || []).some((r) => !roomInStartingEmission(String(r.section_code)))
  const v2 = hasExcludedStartRooms
    ? await buildV2(supabase, {
        projectId: id,
        name: project.name,
        client: project.client,
        version: (project.emitted_version || 0) + 1,
        emittedAt: v2EmittedAt,
        rooms: (v2Rooms || []).map((r) => ({ ...r, in_emission: roomInStartingEmission(String(r.section_code)) })),
        activeDecisions: v2Decisions || [],
        opens: v2Opens || [],
        redlines: v2Redlines || [],
        images: v2Images || [],
      })
    : v2AllRooms
  const v2ErrorsByCode = new Map<string, string[]>()
  const houseV2Errors: string[] = []
  const knownRoomCodes = new Set((v2Rooms || []).map((r) => String(r.section_code)))
  for (const err of v2AllRooms.errors) {
    const m = /^Room (\S+)[: ]/.exec(err)
    if (m && knownRoomCodes.has(m[1])) v2ErrorsByCode.set(m[1], [...(v2ErrorsByCode.get(m[1]) || []), err])
    else houseV2Errors.push(err)
  }
  // rooms with no 2D yes / no saved, and the answer their card suggests (one press below saves it for all of them)
  const no2d = ((v2Rooms || []) as { id: string; name: string; section_code: string; needs_2d: boolean | null }[])
    .filter((r) => r.needs_2d == null && !isHouseSection(String(r.section_code || '')))
    .map((r) => ({ label: r.section_code + ' ' + r.name, yes: suggestNeeds2d(String(r.name || ''), String(r.section_code || '')) }))
  const no2dYes = no2d.filter((r) => r.yes).map((r) => r.label)
  const no2dNo = no2d.filter((r) => !r.yes).map((r) => r.label)
  // the queue of model checks: only accepted ones are attached to work items, so an empty accepted list means empty phase exits
  const modelRules = await loadModelRules(supabase)
  const checksAccepted = (modelRules || []).filter((m) => m.status === 'accepted').length
  const checksProposed = (modelRules || []).filter((m) => m.status === 'proposed').length
  const roomIdByCode = new Map((rooms || []).map((r) => [r.section_code, r.id]))
  // a gap names its room ("Room 103 Kitchen: ..." / "House-level — ..."): link it there
  const gapHref = (gap: string) => {
    const m = /^Room (\S+) /.exec(gap)
    const roomId = m ? roomIdByCode.get(m[1]) : gap.startsWith('House-level') ? roomIdByCode.get('HOUSE') : undefined
    return roomId ? `/projects/${id}/rooms/${roomId}?view=decide#typing` : null
  }

  // decision-gap audit (2026-11-14 pilot review item 2): rooms where evidence exists but no
  // decision covers it. Non-blocking warning at emit time — the person decides with eyes open.
  const { data: roomRowsForGaps } = await (await createClient()).from('intent_rooms').select('id, section_code, name').eq('project_id', id).order('section_code')
  const gaps = await decisionGaps(await createClient(), id, (roomRowsForGaps || []) as { id: string; section_code: string; name: string }[])
  const fresh = await decisionFreshness(await createClient(), id)

  // unanswered blocking questions, by room: a package's gates count the ones on its rooms and on the house
  const [{ data: blockingRows }, { count: unassignedImgs }] = await Promise.all([
    supabase
      .from('intent_open_questions')
      .select('room_id')
      .eq('project_id', id)
      .eq('blocking', true)
      .is('answer', null),
    supabase
      .from('intent_inspo_images')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', id)
      .is('room_id', null)
      .eq('parked', false),
  ])
  const blockingByRoom = new Map<string, number>()
  let houseBlocking = 0
  for (const o of (blockingRows || []) as { room_id: string | null }[]) {
    if (!o.room_id) houseBlocking++
    else blockingByRoom.set(o.room_id, (blockingByRoom.get(o.room_id) || 0) + 1)
  }
  const blockingOpen = (blockingRows || []).length

  const unreviewed = (rooms || []).filter((r) => r.review_state === 'unreviewed')
  const confirmed = (rooms || []).filter((r) => r.review_state === 'confirmed').length
  const defaultsAccepted = (rooms || []).filter((r) => r.review_state === 'defaults_accepted').length
  const total = rooms?.length || 0

  const pickSlugs = [...new Set([...cardsAllowed(processKey).flatMap((c) => c.standards), ...(pickBuilders ? BUILDERS.flatMap((b) => b.standards) : [])])]
  const { data: stdRows } = await supabase.from('intent_standards').select('slug, version, active, title').in('slug', pickSlugs.length ? pickSlugs : ['_none_'])
  const liveVersion = new Map(
    ((stdRows || []) as { slug: string; version: number | null; active: boolean | null; title: string | null }[]).map((s) => [s.slug, s.active === true && s.version ? s.version : null])
  )
  const stdMap = new Map(((stdRows || []) as { slug: string; version: number | null; active: boolean | null; title: string | null }[]).map((s) => [s.slug, s]))
  const pinnedStandardsDetail: PinnedStandardDetail[] = pickSlugs.map((slug) => {
    const s = stdMap.get(slug)
    return {
      slug,
      version: s?.active === true && s?.version ? s.version : 0,
      title: s?.title || undefined,
      active: s?.active === true && !!s?.version,
    }
  })
  const pinned = (slug: string) => ({ slug, version: liveVersion.get(slug) ?? null })
  const packageCards: PackageCard[] = cardsAllowed(processKey).map((c) => ({
    key: c.key,
    title: c.title,
    sheets: c.sheets,
    note: c.note,
    standards: c.standards.map(pinned),
  }))
  const packageBuilders: PackageBuilder[] = pickBuilders
    ? BUILDERS.map((b) => ({ key: b.key, title: b.title, note: b.note, standards: b.standards.map(pinned) }))
    : []
  // the house's own blocking questions: lines with no room, plus lines on the HOUSE rows
  const houseRoomIds = new Set((rooms || []).filter((r) => isHouseSection(String(r.section_code || ''))).map((r) => String(r.id)))
  const houseBlockingAll = houseBlocking + [...houseRoomIds].reduce((n, rid) => n + (blockingByRoom.get(rid) || 0), 0)

  // ---- the approval before the lock (18 December 2026, src/lib/emit-approval-check.ts) ----
  // Each room that needs 2D is drawn and approved on the Designer Canvas before the lock. The same check the
  // server refuses on is made here, so the page says who is still waiting and the button says why it is off.
  // For a package or room menu the page counts the rooms ticked to start with; the server counts the rooms ticked at the press.
  // (C4, Mitch's ruling of 18 December 2026) Approved = 2d_approved on the board AND the room's own sheet approved in the saved
  // canvas state. This page is a server component, so it reads that saved state itself, the way the server does at the press
  // (hydrateMatrix, a read), and hands it to the same check (canvasLook).
  const allApprovalRooms = ((v2Rooms || []) as { section_code: string; name: string; needs_2d: boolean | null; review_state: string | null }[]).map((r) => ({
    section_code: String(r.section_code),
    name: String(r.name || ''),
    needs_2d: r.needs_2d ?? null,
    review_state: r.review_state ?? null,
    in_package: true,
  }))
  const approvalRooms = allApprovalRooms.map((r) => ({
    ...r,
    in_package: startRooms ? startRooms.has(String(r.section_code)) : true,
  }))
  const approvalAsks = approvalAsked({ key: proc.key, title: proc.title }, proc)
  const hasConceptOnBoard = allApprovalRooms.some((r) => isConceptCode(r.section_code))
  const anyRoomAsked = allApprovalRooms.some((r) => roomAsked(r) && (approvalAsks.asked || isConceptCode(r.section_code)))
  const savedCanvasState = anyRoomAsked ? await hydrateMatrix(id).catch(() => null) : null
  const approvalLooks = approvalRooms.some((r) => roomAsked(r) && (approvalAsks.asked || isConceptCode(r.section_code)))
  const approval = approvalCheck(approvalRooms, approvalAsks, approvalLooks ? canvasLook(savedCanvasState, id) : null)
  const allRoomsApproval =
    roomMenu || hasConceptOnBoard
      ? approvalCheck(allApprovalRooms, approvalAsks, anyRoomAsked ? canvasLook(savedCanvasState, id) : null)
      : approval
  const approvalRefusals = approvalReasons(approval, { pressed: false, canvasPath: canvasPath(id) })

  const v2RoomMap = new Map(
    ((v2Rooms || []) as { section_code: string; needs_2d?: boolean | null }[]).map((r) => [String(r.section_code), r]),
  )
  const waitingByCode = new Map(allRoomsApproval.waiting.map((w) => [String(w.section_code), w]))
  const packageRooms: PackageRoom[] = (rooms || []).map((r) => {
    const code = String(r.section_code)
    const needs2d = v2RoomMap.get(code)?.needs_2d ?? null
    const house = isHouseSection(code)
    const waiting = waitingByCode.get(code) || null
    const canvasApproved = !house && needs2d !== false && (approvalAsks.asked || isConceptCode(code)) ? !allRoomsApproval.problem && !waiting : false
    return {
      section_code: code,
      name: String(r.name || ''),
      review_state: String(r.review_state || ''),
      blocking: blockingByRoom.get(String(r.id)) || 0,
      needs_2d: needs2d,
      canvasApproved,
      waiting,
      v2Errors: v2ErrorsByCode.get(code) || [],
    }
  })

  const gates = [
    { label: 'All rooms reviewed', ok: unreviewed.length === 0 && total > 0, detail: `${confirmed} confirmed · ${defaultsAccepted} defaults accepted · ${unreviewed.length} unreviewed` },
    { label: 'Blocking open questions answered', ok: (blockingOpen || 0) === 0, detail: `${blockingOpen || 0} unresolved` },
    { label: 'All images assigned or parked', ok: (unassignedImgs || 0) === 0, detail: `${unassignedImgs || 0} unassigned` },
    // only where the process asks: a process that does not ask shows no gate it would never close
    ...(approval.asked
      ? [{ label: 'Rooms that need 2D approved on the Designer Canvas', ok: approval.ready, detail: `${approval.approved} of ${approval.needed} approved · ${approval.waiting.length} waiting` }]
      : []),
  ]
  const allPass = gates.every((g) => g.ok)

  // Would a press write anything new? A dry run builds what would be emitted now (with the package the page
  // starts from) and compares it with the last emission (flag 52). When they are the same the main button is
  // not offered: there is nothing new to emit. A dry run that fails a gate simply leaves no version to match.
  const nextVersion = (project.emitted_version || 0) + 1
  let current: { version: number; emitted_at: string | null } | null = null
  const preview = await buildAndEmit(id, null, { dryRun: true, client: supabase })
  const intentJsonPreview = preview.ok ? preview.contract : null
  const briefMdPreview = preview.ok ? preview.briefMd : null
  if ((project.emitted_version || 0) > 0) {
    current = preview.ok ? preview.unchanged : null
  }
  const told = (handoff || '').startsWith('portal notified')

  // Which package each version holds rides along as three fields of the stored contract. If the database
  // will not select those, the history is read without them: the package line is a nicety and must never
  // keep the Lock & Emit page from loading.
  const historyWithPackage = await supabase
    .from('intent_emissions')
    .select("id, version, emitted_at, blueprint_status, v2_work_items, v2_errors, intent_json->>process, intent_json->selected_sheet_cards, intent_json->selected_builders, intent_json->selected_rooms, intent_json->rooms")
    .eq('project_id', id)
    .order('version', { ascending: false })
  const history = historyWithPackage.error
    ? await supabase.from('intent_emissions').select('id, version, emitted_at, blueprint_status, v2_work_items, v2_errors').eq('project_id', id).order('version', { ascending: false })
    : historyWithPackage
  const emissions = history.data as unknown as (EmissionHistoryRow[] | null)

  // The pieces of the lock-and-emit section are rendered here and laid out by the package picker
  // (components/contract-package.tsx): the package sits above the gates, and the button posts the ticks.
  // For a Draft 1 core set or Custom contract the picker draws the gate rows itself, from the same
  // counts, so they follow the rooms ticked for the package.
  const quickApprove = unreviewed.length > 0 && (
    <form action={confirmAllRooms} className="card p-4 space-y-2 border-amber-800/60">
      <input type="hidden" name="project_id" value={id} />
      <div className="text-sm text-slate-200">
        Quick-approve rooms — confirm all {unreviewed.length} unreviewed room{unreviewed.length === 1 ? '' : 's'} in one press
      </div>
      <div className="text-xs text-slate-500">
        For cleanup contracts where the rooms are already good and the sheet cards are the work: each room gets the
        suggested 2D answer + sheet group where it has none, exactly as if you marked it confirmed one by one. A room
        you want to actually review: open it first — this never touches 2D-approved rooms.
      </div>
      <button className="btn-secondary-sm">
        Approve {unreviewed.length === 1 ? 'the 1 room' : 'these ' + unreviewed.length + ' rooms'}
      </button>
    </form>
  )
  const serverGates = (
    <section className="space-y-3">
      <h2 className="section-title">Lock Gates</h2>
      {gates.map((g) => (
        <div
          key={g.label}
          className={`card flex items-center justify-between gap-3 p-4 ${
            g.ok ? '' : 'border-red-900/60'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${
                g.ok ? 'bg-emerald-900/60 text-emerald-300' : 'bg-red-900/60 text-red-300'
              }`}
            >
              {g.ok ? '✓' : '✗'}
            </span>
            <span className="text-sm font-medium text-slate-100">{g.label}</span>
          </div>
          <span className="text-xs text-slate-500 text-right shrink-0">{g.detail}</span>
        </div>
      ))}

      {quickApprove}
    </section>
  )
  const warnings = (
    <>
      {gaps.length > 0 && (
        <div className="bg-amber-950/40 border border-amber-800/70 rounded-lg px-4 py-3 text-sm text-amber-200 space-y-1">
          <div className="font-semibold">⚠ Decision gaps (non-blocking): {gaps.length} room{gaps.length === 1 ? '' : 's'} have evidence with no covering decision.</div>
          {gaps.slice(0, 8).map((g) => (
            <div key={g.roomId}>
              <span className="font-mono text-[11px] text-amber-500">{g.sectionCode}</span> {g.name} —{" "}
              {g.noDecisions ? "no decisions (pictures/notes exist)" : "missing: " + g.missingPieces.join(", ")}
            </div>
          ))}
          {gaps.length > 8 && <div className="text-amber-500">+ {gaps.length - 8} more</div>}
          <div className="text-amber-400">Emitting is allowed — these pieces will not be built until lines exist.</div>
        </div>
      )}
      {fresh.totalStale > 0 && (
        <div className="bg-sky-950/40 border border-sky-800/70 rounded-lg px-4 py-3 text-sm text-sky-200 space-y-1">
          <div className="font-semibold">
            ↻ Decision freshness (non-blocking): {fresh.totalStale} active line{fresh.totalStale === 1 ? '' : 's'} predate{fresh.totalStale === 1 ? 's' : ''} your latest meeting ({fresh.latestMeeting}).
          </div>
          {((roomRowsForGaps || []) as { id: string; section_code: string; name: string }[])
            .filter((r) => (fresh.staleByRoom.get(r.id) || 0) > 0)
            .slice(0, 8)
            .map((r) => (
              <div key={r.id}>
                <span className="font-mono text-[11px] text-sky-500">{r.section_code}</span> {r.name} —{' '}
                {fresh.staleByRoom.get(r.id)} older-word line{(fresh.staleByRoom.get(r.id) || 0) === 1 ? '' : 's'}
              </div>
            ))}
          {(fresh.staleByRoom.get('') || 0) > 0 && (
            <div>
              <span className="font-mono text-[11px] text-sky-500">HOUSE</span> house-level —{' '}
              {fresh.staleByRoom.get('')} older-word line{(fresh.staleByRoom.get('') || 0) === 1 ? '' : 's'}
            </div>
          )}
          <div className="text-sky-400">
            They stand only because no newer meeting re-mentioned them — confirm or supersede any that drifted before locking.
          </div>
        </div>
      )}
    </>
  )
  const footer = (
    <>
      <p className="text-xs text-slate-600 leading-relaxed">
        Emits the versioned intent contract, locks the project, and hands it to Blueprint. Blueprint
        compiles the work order from it and the run starts from the locked contract — it goes through
        to the sheets on its own. No &quot;go&quot; and no room approvals are needed after this.
      </p>
      <p className="text-xs text-slate-600 leading-relaxed">
        Before you lock: each room&apos;s design intent is drawn and settled on the project&apos;s Designer
        Canvas. A room you ✓ approved there carries its locked sheet (version + URL + spec) on its
        contract block, so the work order matches the locked sheets — a room whose intent is already
        locked is never asked to draw it again. Looking at drawings after the lock is optional.
      </p>
      {selectionDriven && (
        <p className="text-xs text-slate-600 leading-relaxed">
          For this package Blueprint compiles only the sheet cards, builders and rooms ticked above: the contract
          carries them as selected_sheet_cards, selected_builders and selected_rooms, with the version of every
          standard it pins. The rooms it does not touch are not reviewed for it and hold nothing up.
        </p>
      )}
      {roomMenu && (
        <p className="text-xs text-slate-600 leading-relaxed">
          Blueprint compiles only the rooms ticked above (plus house-level intent): the contract carries them as
          selected_rooms and marks each room&apos;s in_emission flag, while unticked rooms stay on the board for a later
          emission and do not hold this lock up.
        </p>
      )}
    </>
  )

  // Why the server would refuse this contract as the page stands (src/lib/emit-refusals.ts): a process
  // that is not live, or a typed contract that cannot be built. The same words disable the button; the
  // picked sheet cards are checked in the picker as they are ticked. A refused contract is never emitted,
  // so it is no longer possible to lock one that nothing will run from (Conway D1 v1, 2026-12-13).
  const notLive = processNotLiveReason(proc.status, proc.title)
  const noPack = notLive ? null : processWithoutPackReason(proc)
  const processRefusals = [...(notLive ? [notLive] : []), ...(noPack ? [noPack] : [])]
  const liveCanvasGate = roomMenu || (selectionDriven && hasConceptOnBoard)
  const serverRefusals = roomMenu
    ? processRefusals
    : liveCanvasGate
      ? [...processRefusals, ...typedContractReasons(v2.errors)]
      : [...processRefusals, ...typedContractReasons(v2.errors), ...approvalRefusals]

  // The process, as it runs since 17 December 2026: board, canvas review, lock, build. No step after the lock waits
  // for a person. Drawn by src/components/emit-process-steps.tsx from the same check the server refuses on.
  const processSection = (
    <EmitProcessSteps
      projectId={id}
      processTitle={proc.title}
      approval={approval}
      board={{ total, unreviewed: unreviewed.length }}
      lock={{ emittedVersion: project.emitted_version || 0, holdsBoard: (project.emitted_version || 0) > 0 && !!current }}
    />
  )

  return (
    <main>
      <UnsavedGuard />
      {/* the canvas is home: every page reached from it leads straight back to it (20 December 2026) */}
      <PageHeader back={canvasHref(id)} backLabel="Canvas" eyebrow={project.name} title="Lock & Emit" />

      <div className="app-container py-8 max-w-3xl space-y-8">
        {error && (
          <div className="bg-red-950/50 border border-red-900 rounded-xl p-4 text-sm text-red-300">
            <div className="font-semibold mb-1">Emit blocked:</div>
            {error.split(' · ').map((e, i) => (
              <div key={i}>• {e}</div>
            ))}
          </div>
        )}
        {emitted && (
          <div className="bg-emerald-950/50 border border-emerald-900 rounded-xl p-4 text-sm text-emerald-300">
            <div className="font-semibold">✓ Intent contract v{emitted} emitted and persisted.</div>
            <div className="text-emerald-400/80 mt-1">Handoff: {handoff}</div>
            {told ? (
              <div className="text-emerald-400/80 mt-1">Blueprint has been told, once. There is no need to press again.</div>
            ) : (
              <div className="text-amber-300 mt-1">
                The message to Blueprint may not have gone out (see the handoff line). The contract itself is saved. Tell Blueprint
                in Blueprint&apos;s channel, or use &quot;Emit it again anyway&quot; below.
              </div>
            )}
            {v2Param?.startsWith('ok-') && (
              <div className="text-emerald-400/80 mt-1">Typed contract (v2) written too: {v2Param.slice(3)} work items.</div>
            )}
            {v2Param?.startsWith('no-') && (
              <div className="text-amber-300 mt-1">
                Typed contract (v2) was not written: {v2Param.slice(3)} thing{v2Param.slice(3) === '1' ? '' : 's'} missing, listed below. The
                contract above is complete without it.
              </div>
            )}
          </div>
        )}

        {same && (
          <div className="border border-bh-border rounded-xl p-4 text-sm text-slate-300">
            <div className="font-semibold">Nothing new was emitted: contract v{same} already holds exactly this.</div>
            <div className="text-slate-400 mt-1">No new version was written and Blueprint was not messaged a second time.</div>
          </div>
        )}

        {process_saved && (
          <div className="border border-bh-border rounded-xl p-4 text-sm text-slate-300">
            <div className="font-semibold">Process saved: {proc.title}.</div>
            <div className="text-slate-400 mt-1">
              {selectionDriven
                ? processKey === D1_BUILD
                  ? 'The Draft 1 core set is loaded below — tick or untick, then lock.'
                  : 'Tick only the cards, builders and rooms this run should do, then lock.'
                : 'Blueprint sets up the work order from this playbook.'}
            </div>
          </div>
        )}

        {processSection}

        <ContractPackage
          projectId={id}
          processKey={processKey}
          emit={emitContract}
          switchProcess={setProjectProcess.bind(null, id)}
          cards={packageCards}
          builders={packageBuilders}
          defaults={defaults}
          rooms={packageRooms}
          gatesPass={allPass}
          gateCounts={selectionDriven || roomMenu ? { houseBlocking: houseBlockingAll, totalBlocking: blockingOpen || 0, unassignedImages: unassignedImgs || 0 } : null}
          current={current}
          nextVersion={nextVersion}
          gates={serverGates}
          quickApprove={quickApprove}
          warnings={warnings}
          footer={footer}
          refusals={serverRefusals}
          processTitle={proc.title}
          pack={{ pack_version: proc.pack_version, pack_keys: proc.pack_keys }}
          roomMenu={roomMenu}
          board={proc.board}
          canvasApproval={
            liveCanvasGate
              ? {
                  asked: approvalAsks.asked,
                  why: approvalAsks.why,
                  problem: allRoomsApproval.problem,
                  canvasPath: canvasPath(id),
                }
              : null
          }
          houseV2Errors={roomMenu ? houseV2Errors : undefined}
        />

        <ContractInspector
          processKey={processKey}
          processTitle={proc.title}
          processStatus={proc.status}
          pinnedStandards={pinnedStandardsDetail}
          workItemsCount={v2.work_items}
          v2Errors={v2.errors}
          v2Contract={v2.contract as unknown as Record<string, unknown> | null}
          intentJson={intentJsonPreview as unknown as Record<string, unknown> | null}
          briefMd={briefMdPreview}
          version={project.emitted_version || nextVersion}
          emittedAt={current?.emitted_at}
        />

        <section id="typed" className="space-y-3 scroll-mt-24">
          <h2 className="section-title">Typed contract (v2)</h2>
          <div className={`card p-4 text-sm ${v2.ok ? '' : 'border-amber-900/60'}`}>
            {v2.ok ? (
              <div className="text-emerald-300">
                ✓ Nothing missing. Emitting now also writes the typed contract: {v2.work_items} work item{v2.work_items === 1 ? '' : 's'}.
              </div>
            ) : (
              <>
                <div className="text-amber-300 font-medium">
                  {v2.errors.length} thing{v2.errors.length === 1 ? '' : 's'} missing — nothing can be locked until they are fixed.
                </div>
                <ul className="mt-2 space-y-1 text-xs text-slate-400">
                  {v2.errors.slice(0, 12).map((e, i) => {
                    const href = gapHref(e)
                    return (
                      <li key={i} className="break-words">
                        •{' '}
                        {href ? (
                          <Link href={href} className="hover:text-gold-light underline decoration-slate-700">
                            {e}
                          </Link>
                        ) : (
                          e
                        )}
                      </li>
                    )
                  })}
                  {v2.errors.length > 12 && <li className="text-slate-600">…and {v2.errors.length - 12} more</li>}
                </ul>
              </>
            )}
            {v2.ok && v2.contract && (
              <div className="mt-3 border-t border-bh-border pt-3 space-y-1.5 text-xs text-slate-400">
                <div>
                  Worker model: <span className="text-gold-light font-semibold">{v2.contract.worker_model || WORKER_MODEL_DEFAULT}</span> — pinned in the contract; every build worker must run on it.
                </div>
                <div>
                  Context packs: every room carries its standards references —{' '}
                  {new Set(v2.contract.rooms.flatMap((r) => r.context_pack || []).map((p) => p.slug)).size} documents across this contract
                  (room files by role + the project standards; see each room card).
                </div>
              </div>
            )}
            {set2d != null && (
              <div className={'mt-3 text-xs ' + (set2dfailed ? 'text-amber-300' : 'text-emerald-300')}>
                Suggested 2D answer saved on {set2d} room{set2d === '1' ? '' : 's'}.
                {set2dfailed ? ' ' + set2dfailed + ' could not be saved: open them from the list above.' : ''}
              </div>
            )}
            {no2d.length > 0 && (
              <form action={acceptSuggested2d} className="mt-3 border-t border-bh-border pt-3 space-y-2">
                <input type="hidden" name="project_id" value={id} />
                <div className="text-xs text-slate-300">
                  {no2d.length} room{no2d.length === 1 ? ' has' : 's have'} no 2D yes/no saved. The answer each card suggests:
                </div>
                <div className="text-xs text-slate-400 break-words">
                  <span className="text-slate-300">Yes, draw it first ({no2dYes.length}):</span> {no2dYes.join(', ') || 'none'}
                </div>
                <div className="text-xs text-slate-400 break-words">
                  <span className="text-slate-300">No 2D drawings ({no2dNo.length}):</span> {no2dNo.join(', ') || 'none'}
                </div>
                <button className="btn-secondary-sm">
                  Use the suggested answer for {no2d.length === 1 ? 'this room' : 'these ' + no2d.length + ' rooms'}
                </button>
                <div className="text-[11px] text-slate-600">
                  A room that should get the other answer: open it, change the dropdown and press Save. A saved answer is never changed by this button.
                </div>
              </form>
            )}
            {v2.ok && v2.warnings.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-slate-500">
                {v2.warnings.slice(0, 6).map((w, i) => (
                  <li key={i} className="break-words">
                    Note: {w}
                  </li>
                ))}
                {v2.warnings.length > 6 && <li className="text-slate-600">…and {v2.warnings.length - 6} more notes</li>}
              </ul>
            )}
          </div>
          {modelRules !== null && (
            <div className={`card p-4 text-sm ${checksAccepted === 0 ? 'border-amber-900/60' : ''}`}>
              <div className={checksAccepted === 0 ? 'text-amber-400' : 'text-slate-300'}>
                Model checks: {checksAccepted} accepted, {checksProposed} waiting to be accepted.
              </div>
              <div className="text-xs text-slate-500 mt-1 leading-relaxed">
                Only accepted checks are attached to work items and decide whether a build phase passed.{' '}
                {checksAccepted === 0 ? 'None is accepted yet, so a build from this contract would have nothing to pass. ' : ''}
                Mitch or Michael accept them in the{' '}
                <Link href="/rulebook/model-checks" className="text-gold-light hover:underline">
                  Rulebook, Model checks
                </Link>
                .
              </div>
            </div>
          )}
          <p className="text-xs text-slate-600 leading-relaxed">
            A contract is emitted only when the typed contract can be built: every room has a role and a 2D yes/no, and every decision
            and redline note has a kind of work. Nothing is guessed, so a project that is missing one of these is not locked.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="section-title">Emission History</h2>
          <div className="space-y-2">
            {emissions?.map((raw) => {
              // which package or room subset a version holds; old emissions without in_emission and without selected_rooms hold every room
              const e = raw
              const count = (v: unknown) => (Array.isArray(v) ? v.length : 0)
              const cards = count(e.selected_sheet_cards)
              const addedBuilders = count(e.selected_builders)
              const boardNonHouseCount = (rooms || []).filter((r) => !isHouseSection(String(r.section_code || ''))).length
              const rowTotalRooms = Array.isArray(e.rooms)
                ? (e.rooms as { section_code?: unknown }[]).filter(
                    (r) => r && typeof r.section_code === 'string' && !isHouseSection(String(r.section_code)),
                  ).length
                : boardNonHouseCount
              const emittedCodes = emittedRoomCodes({
                process: e.process,
                selected_rooms: e.selected_rooms,
                rooms: e.rooms,
              })
              const emittedCount = emittedCodes ? emittedCodes.length : rowTotalRooms
              const roomsLine =
                !e.process && rowTotalRooms > 0
                  ? emittedCount >= rowTotalRooms
                    ? `all ${rowTotalRooms} ${rowTotalRooms === 1 ? 'room' : 'rooms'}`
                    : `${emittedCount} of ${rowTotalRooms} rooms` +
                      (emittedCodes && emittedCodes.length > 0 && emittedCodes.length <= 4 ? ` (${emittedCodes.join(', ')})` : '')
                  : null
              const builderPart = addedBuilders ? `+ ${addedBuilders} ${addedBuilders === 1 ? 'builder' : 'builders'} added` : null
              const packageLine = e.process
                ? `${processOf(processes, e.process).title} · ${cards} sheet ${cards === 1 ? 'card' : 'cards'} · ${addedBuilders} ${addedBuilders === 1 ? 'builder' : 'builders'}`
                : [roomsLine, builderPart].filter(Boolean).join(' · ') || null
              return (
              <div key={e.id} className="card flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs bg-slate-800 rounded px-2 py-0.5">v{e.version}</span>
                  <span className="text-slate-500">{fmtDateTime(e.emitted_at, tz)}</span>
                  {packageLine && <span className="text-gold-light/80 truncate">{packageLine}</span>}
                </div>
                <div className="flex items-center gap-3 text-xs shrink-0">
                  <span className="text-gold-light">{e.blueprint_status}</span>
                  <a
                    href={`/api/contract/${id}?version=${e.version}&format=brief`}
                    className="text-slate-400 hover:text-white"
                  >
                    BRIEF.md
                  </a>
                  <a href={`/api/contract/${id}?version=${e.version}`} className="text-slate-400 hover:text-white">
                    intent.json
                  </a>
                  {e.v2_work_items != null ? (
                    <a href={`/api/contract/${id}?version=${e.version}&schema=2`} className="text-slate-400 hover:text-white">
                      typed ({e.v2_work_items})
                    </a>
                  ) : (
                    <span className="text-slate-600">no typed contract</span>
                  )}
                </div>
              </div>
            )
            })}
            {!emissions?.length && (
              <div className="text-sm text-slate-600 border border-dashed border-bh-border rounded-xl p-4 text-center">
                No emissions yet.
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
