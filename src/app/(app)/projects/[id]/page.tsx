export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { createStandardRooms, setProjectStatus, deleteProject, setProjectProcess } from '@/app/actions'
import { loadProcesses, processOf, flowOf } from '@/lib/processes'
import { SELECTION_PROCESSES, isHouseCode, isRoomInEmission, offersCards } from '@/lib/contract-selection'
import { decisionGaps, decisionFreshness } from '@/lib/decision-gaps'
import { loadOverview } from '@/lib/overview'
import { deriveSheetFacts, deriveSheetClaims, orderCards, sheetCards, cardsForSheet, type SheetCard } from '@/lib/sheet-cards'
import { deriveCardImpact, type ChangeNote } from '@/lib/change-orders'
import type { ContractV2 } from '@/lib/emit-v2'
import { Pill, REVIEW_STATE_TONE } from '@/components/pill'
import { PageHeader } from '@/components/page-header'
import { canvasHref } from '@/lib/canvas/slim'
import { isExplicitSiteCode } from '@/lib/site-room'
import { VisionPoller } from '@/components/vision-poller'
import { ProgressTracker, NextStep } from '@/components/progress-tracker'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionNotice } from '@/components/action-notice'
import { loadProjectSiteInfo } from '@/lib/site-info'
import { SiteInfoCard } from '@/components/site-info-card'

// PROJECT — where it stands (derived, never set by hand), the one next step,
// then the room board. Delete lives at the bottom behind a typed confirmation.

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ delete_error?: string; process_error?: string; process_saved?: string }>
}) {
  const { id } = await params
  const { delete_error, process_error, process_saved } = await searchParams

  const [overview] = await loadOverview(id)
  if (!overview) notFound()
  const { project, rooms, progress, openQuestions, outlines, unassignedImages, changesSinceLock } = overview
  const phases = overview.phases || []

  const supabase = await createClient()
  const { data: decisionRows } = await supabase
    .from('intent_decisions')
    .select('room_id, topic, value, kind, sheet_code')
    .eq('project_id', id)
    .eq('status', 'active')

  const decisionsByRoom = new Map<string, number>()
  for (const d of (decisionRows || []) as { room_id: string | null }[]) {
    if (d.room_id) decisionsByRoom.set(d.room_id, (decisionsByRoom.get(d.room_id) || 0) + 1)
  }
  const questionsByRoom = new Map<string, { open: number; blocking: number }>()
  for (const q of openQuestions) {
    if (!q.room_id) continue
    const cur = questionsByRoom.get(q.room_id) || { open: 0, blocking: 0 }
    cur.open++
    if (q.blocking) cur.blocking++
    questionsByRoom.set(q.room_id, cur)
  }
  const gaps = await decisionGaps(supabase, id, rooms.map((r) => ({ id: r.id, section_code: r.section_code, name: r.name })))
  const gapsByRoom = new Map(gaps.map((g) => [g.roomId, g]))
  const fresh = await decisionFreshness(supabase, id)

  const outlinesByRoom = new Map<string, { pending: number; approved: number; rejected: number }>()
  for (const o of outlines) {
    const cur = outlinesByRoom.get(o.room_id) || { pending: 0, approved: 0, rejected: 0 }
    if (o.status === 'pushed') cur.pending++
    if (o.status === 'approved') cur.approved++
    if (o.status === 'rejected') cur.rejected++
    outlinesByRoom.set(o.room_id, cur)
  }

  const emitted = project.emitted_version || 0

  // sheet-gate rows (2026-12-02): the runner posts per-sheet results as '<sheet>@v<emission>' —
  // pass -> state 'done', fail -> state 'failed' (the table's own CHECK). Baking the emission version
  // into the key means a re-emit never overwrites gate history. They render in their own board below,
  // not in the run-phase list; this board shows the latest emission's gates.
  const GATE_KEY = /^(.+)@v(\d+)$/
  const runPhases = phases.filter((p) => !GATE_KEY.test(p.phase_key))

  // live board (2026-12-04): this page re-renders itself every 15 s (VisionPoller below), so the
  // age of the runner's newest post is the honest "how current is this board" signal. Phases and
  // gates only move when the runner POSTs /api/run-status — the board never guesses for it.
  const runnerPost = (() => {
    const iso = phases.reduce<string | null>((acc, p) => {
      const t = p.updated_at || ''
      return t && (!acc || t > acc) ? t : acc
    }, null)
    if (!iso) return null
    const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
    return {
      label: mins < 1 ? 'just now' : mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`,
      stale: mins > 360, // nothing from the runner in 6 h reads as a stale board, not a current one
    }
  })()

  // ---- sheet cards (round 2, Tony-approved): the card-per-family board for the
  // non-interior half. Facts derived from the project itself are display suggestions —
  // the runner's Deubner manifest stays authoritative.
  const sheetFacts = deriveSheetFacts({
    roomLevels: rooms.map((r) => (r as { level?: string | null }).level),
    intentLines: (decisionRows || []).map((d) => String(d.topic || '') + ' ' + String(d.value || '')),
  })
  const board = orderCards(sheetCards(sheetFacts))
  const cardTitle = new Map(board.map((c) => [c.key, c.title]))

  // ---- change orders (round 3, item 2): which cards a re-emit would dirty. Itemized,
  // per-entity, in the unguarded module — never an extension of guarded progress.ts.
  // Gate carry-forward stays render-level: no row is ever written here. ----
  const roomOfDecision = new Map(rooms.map((r) => [r.id, r]))
  const lineOf = (d: { room_id?: string | null; topic?: string | null; value?: string | null; kind?: string | null; sheet_code?: string | null }) => ({ text: String(d.topic || '') + ': ' + String(d.value || ''), kind: d.kind || null, sheet_code: d.sheet_code || null })
  const linesByRoom = new Map<string, { text: string; kind: string | null }[]>()
  const houseLines: { text: string; kind: string | null }[] = []
  for (const d of decisionRows || []) {
    const room = d.room_id ? roomOfDecision.get(String(d.room_id)) : null
    const line = lineOf(d)
    if (!room || String(room.section_code || '').toUpperCase() === 'HOUSE') houseLines.push(line)
    else linesByRoom.set(room.id, [...(linesByRoom.get(room.id) || []), line])
  }
  const specFields: Record<string, string> = {}
  let specConfirmedRow = false
  for (const d of decisionRows || []) {
    if (!String(d.topic || '').startsWith('specs.')) continue
    if (d.topic === 'specs.confirmed') specConfirmedRow = true
    else specFields[String(d.topic).slice('specs.'.length)] = String(d.value || '')
  }
  let lastContract: ContractV2 | null = null
  if (emitted) {
    const { data: lastEmission } = await supabase
      .from('intent_emissions')
      .select('intent_v2_json')
      .eq('project_id', id)
      .eq('version', emitted)
      .limit(1)
    lastContract = ((lastEmission || [])[0] as { intent_v2_json?: ContractV2 | null } | undefined)?.intent_v2_json || null
  }
  const { data: detailRoomRows } = await supabase
    .from('intent_rooms')
    .select('id, section_code, name, role, needs_2d, level, sheet_group, shell_changed')
    .eq('project_id', id)
  // Building Shell = Page 1 of the Designer Canvas. This page only needs to know
  // whether the project carries a shell — the floorplan itself is drawn by the
  // canvas route, so the shell JSON is never pulled in here.
  const { data: shellRow } = await supabase
    .from('intent_projects')
    .select('id')
    .eq('id', id)
    .not('house_shell', 'is', null)
    .maybeSingle()
  const hasBuildingShell = !!shellRow
  const siteInfo = await loadProjectSiteInfo(supabase, id)
  const cardImpact = deriveCardImpact({
    last: lastContract,
    rooms: (detailRoomRows || []).map((r) => ({
      section_code: String(r.section_code),
      name: String(r.name || ''),
      role: (r as { role?: string | null }).role || null,
      needs_2d: (r as { needs_2d?: boolean | null }).needs_2d ?? null,
      level: (r as { level?: string | null }).level || null,
      sheet_group: (r as { sheet_group?: string | null }).sheet_group || null,
      shell_changed: (r as { shell_changed?: boolean }).shell_changed === true,
      lines: linesByRoom.get(String(r.id)) || [],
    })),
    houseLines,
    specs: { fields: specFields, confirmed: specConfirmedRow },
  })
  const staleCards = new Set(cardImpact.keys())
  const impactList = (key: string): ChangeNote[] => cardImpact.get(key) || []

  const gateSheetOf = (phase_key: string) => String(phase_key || '').split('@')[0]
  // per-project sheet claims (2026-12-07): lines that name a sheet AND one family claim that
  // sheet for its card where the standard numbering has no home for it — Whitaker's elevations
  // are A105/A106, so A106's pass counts on the elevations card.
  const claims = deriveSheetClaims((decisionRows || []).map((d) => String(d.topic || '')))
  const cardOfGateSheet = (sheet: string, cards: SheetCard[]) =>
    cards.find((c) => cardsForSheet(sheet, claims).includes(c.key) || c.sheets.some((s) => s.split(' ')[0] === sheet))

  const gates = emitted
    ? phases
        .filter((p) => GATE_KEY.test(p.phase_key))
        .filter((p) => Number((p.phase_key.match(GATE_KEY) || [])[2]) === emitted)
    : []
  // gate carry-forward (round 3, item 2b): untouched cards keep showing their newest
  // old-emission gates — "green @vN (unchanged)". RENDER-LEVEL ONLY: no row is ever written.
  const carriedGates = emitted
    ? phases
        .filter((p) => GATE_KEY.test(p.phase_key))
        .filter((p) => Number((p.phase_key.match(GATE_KEY) || [])[2]) !== emitted)
        .filter((p) => {
          const card = cardOfGateSheet(gateSheetOf(p.phase_key), board)
          return card && !staleCards.has(card.key) && !gates.some((g) => gateSheetOf(g.phase_key) === gateSheetOf(p.phase_key))
        })
        .sort((a, b) => {
          const d = String(b.updated_at || '').localeCompare(String(a.updated_at || ''))
          if (d) return d
          // equal write times: newer emission wins, so the carried pill says @v3 not @v2
          const va = Number((a.phase_key.match(GATE_KEY) || [])[2] || 0)
          const vb = Number((b.phase_key.match(GATE_KEY) || [])[2] || 0)
          return vb - va
        })
    : []
  const carriedSheets = new Set<string>()
  const carriedNewest = carriedGates.filter((p) => {
    const sheet = gateSheetOf(p.phase_key)
    if (carriedSheets.has(sheet)) return false
    carriedSheets.add(sheet)
    return true
  })
  const cardGates = (c: SheetCard) => gates.filter((g) => {
    const t = gateSheetOf(g.phase_key)
    return cardsForSheet(t, claims).includes(c.key) || c.sheets.some((s) => s.split(' ')[0] === t)
  })
  // gateState — coverage + settle (2026-12-06/07): a card is 'pass' when every gate posted for it
  // this emission is done AND every sheet it can demand is gated done. Demand = the standard
  // sheet list plus the project's own claims; interiors demand one gate per 2D room (the room
  // wave), sized by the rooms flagged needs_2d. Once the runner has been quiet ≥ 6 h, a card
  // whose posted gates are all done settles — sheets it never produced read as not in scope
  // (S-26 v4: A100.2A; Whitaker's A106.3). RENDER-LEVEL ONLY: no row is ever written here.
  const isInLastEmission = (code: string): boolean => {
    if (!lastContract) return true
    const cr = (lastContract.rooms || []).find((x) => String(x.section_code) === code)
    return cr ? isRoomInEmission(lastContract, cr) : isRoomInEmission(lastContract, { section_code: code })
  }
  const nonHouseBoardRooms = (rooms || []).filter((r) => !isHouseCode(r.section_code))
  const emittedNonHouseCount = lastContract
    ? nonHouseBoardRooms.filter((r) => isInLastEmission(String(r.section_code))).length
    : nonHouseBoardRooms.length
  const partialLastEmission = !!lastContract && emittedNonHouseCount < nonHouseBoardRooms.length
  const needs2d = (rooms || []).filter(
    (r) =>
      !isExplicitSiteCode(r.section_code) &&
      (r as { needs_2d?: boolean | null }).needs_2d === true &&
      isInLastEmission(String(r.section_code)),
  ).length
  const expectedOf = (c: SheetCard) => {
    const own = c.sheets.map((s) => s.split(' ')[0]).filter(Boolean)
    const claimed = [...claims.entries()].filter(([, k]) => k === c.key).map(([t]) => t)
    return [...new Set([...own, ...claimed])]
  }
  const gateState = (c: SheetCard): 'fail' | 'pass' | 'partial' | 'none' => {
    const mine = cardGates(c)
    if (!mine.length) return 'none'
    if (mine.some((g) => g.state === 'failed')) return 'fail'
    if (!mine.every((g) => g.state === 'done')) return 'partial'
    if (c.key === 'interiors') {
      return mine.length >= Math.max(1, needs2d) || runnerPost?.stale ? 'pass' : 'partial'
    }
    const covered = expectedOf(c).every((t) => mine.some((g) => gateSheetOf(g.phase_key) === t))
    return covered || runnerPost?.stale ? 'pass' : 'partial'
  }

  // build specs status for the anchor card (round 3): fields set + confirmed, link to the house card's form
  const houseRoom = rooms.find((r) => String(r.section_code || '').toUpperCase() === 'HOUSE') || null
  const specFieldCount = (decisionRows || []).filter((d) => String(d.topic || '').startsWith('specs.') && d.topic !== 'specs.confirmed' && d.topic !== 'specs.package').length
  const specConfirmed = (decisionRows || []).some((d) => d.topic === 'specs.confirmed')
  const specHasPackage = (decisionRows || []).some((d) => d.topic === 'specs.package')

  const processes = await loadProcesses(supabase)
  const proc = processOf(processes, project.process)
  const flow = flowOf(proc)
  const status = project.status || ''
  const total = rooms.length
  // a Draft 1 core set or Custom contract is driven by the package picked at Lock & Emit: it can be locked
  // with no room on the board, and the project can switch between those two packages at any time
  const selectionDriven = offersCards(proc.key)
  const switchable = emitted === 0 ? processes : processes.filter((p) => SELECTION_PROCESSES.includes(p.key))

  return (
    <main>
      <ActionNotice />
      {/* live board (2026-12-04): server data re-renders every 15 s while the tab is visible —
          run phases, sheet gates and drift stay current without a manual reload. Skips refresh
          while typing; pauses when the tab is hidden. */}
      <VisionPoller everyMs={15000} />
      <PageHeader back={canvasHref(id)} backLabel="Canvas" eyebrow={project.client || undefined} title={project.name}>
        <Link href={'/projects/' + id + '/canvas'} className="btn-primary">
          Designer Canvas
        </Link>
        {total > 0 && (
          <Link href={'/projects/' + id + '/images'} className="btn-secondary">
            Inspo images{unassignedImages ? ' (' + unassignedImages + ' unassigned)' : ''}
          </Link>
        )}
        {(total > 0 || selectionDriven) && (
          <Link href={'/projects/' + id + '/emit'} className="btn-secondary">
            {emitted ? 'Contract v' + emitted : 'Lock & Emit'}
          </Link>
        )}
      </PageHeader>

      <div className="app-container py-8 space-y-8">
        {delete_error && (
          <div className="bg-red-950/50 border border-red-900 rounded-xl p-4 text-sm text-red-300">{delete_error}</div>
        )}

        {/* Building Shell — Page 1 of the Designer Canvas. Appears the moment the project
            carries a shell scan, so the whole-house floorplan is one click from here. */}
        {hasBuildingShell && (
          <Link
            href={'/projects/' + id + '/canvas'}
            className="card flex flex-wrap items-center gap-x-3 gap-y-1 p-4 transition-colors hover:border-gold/50 group"
          >
            <span className="pill border-gold/50 text-gold-light text-[11px]">Page 1</span>
            <span className="text-sm font-semibold text-white transition-colors group-hover:text-gold-light">
              Building shell — whole-house floorplan
            </span>
            <span className="text-xs text-slate-400">Live 2D plan from the shell scan — click a room to open its intent.</span>
            <span className="ml-auto text-sm text-gold-light">Open floorplan →</span>
          </Link>
        )}

        {/* which process this project follows (picks the playbook its work order is set up from) */}
        <section className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs uppercase tracking-wide text-slate-400">Process</span>
              <span className="text-sm font-semibold text-white">{proc.title}</span>
              {proc.status === 'draft' && <Pill tone="outline">draft playbook</Pill>}
            </div>
            {switchable.length > 1 ? (
              <form action={setProjectProcess.bind(null, id)} className="flex items-center gap-2">
                <select name="process" defaultValue={proc.key} className="field py-1.5 text-sm w-auto" aria-label="Process">
                  {switchable.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.title + (p.status === 'draft' ? ' (draft)' : '')}
                    </option>
                  ))}
                </select>
                <button className="btn-secondary">Change process</button>
              </form>
            ) : emitted > 0 ? (
              <span className="text-xs text-slate-400">Set at Lock &amp; Emit; it cannot be changed now.</span>
            ) : null}
          </div>
          {proc.description && <p className="text-sm text-slate-400">{proc.description}</p>}
          {process_saved && (
            <p className="text-sm text-emerald-300">
              {selectionDriven ? 'Process saved. Lock & Emit shows the package for it.' : 'Process saved. Blueprint sets up the work order from this playbook.'}
            </p>
          )}
          {process_error && <p className="text-sm text-red-300">{process_error}</p>}
          {selectionDriven && emitted > 0 && (
            <p className="text-xs text-slate-400">
              The Draft 1 core set and the Custom Contract can be switched between at any time: each contract says which package it is.
              The other processes are set at the first Lock &amp; Emit.
            </p>
          )}
          {proc.status === 'draft' && (
            <p className="text-sm text-amber-300">
              {selectionDriven
                ? 'Not marked live yet. Lock & Emit works and the contract carries the picked sheet cards, builders and rooms; until it is marked live, check with Blueprint that its work order is ready for this package.'
                : 'This playbook is a draft: Blueprint cannot compile a work order for it yet.'}
              {!selectionDriven && flow === 'rooms' && proc.key !== 'd1_to_d2' && proc.key !== 'd2_to_d3'
                ? ' The steps below (room board, Lock & Emit, 2D, build) belong to Draft 1 to Draft 2 and do not describe this process.'
                : ''}
            </p>
          )}
        </section>

        {/* where it stands + what is next */}
        <section className="card p-5 space-y-5">
          <ProgressTracker progress={progress} />
          <div className="border-t border-bh-border pt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex-1 min-w-[260px]">
              <NextStep progress={progress} compact />
            </div>
            {/* a frame process has no rooms: no standard room set to generate */}
            {total === 0 && proc.board !== 'frame' && flow !== 'study' && (
              <form action={createStandardRooms.bind(null, id)}>
                <button className="btn-secondary" title="For a project with no model yet">
                  Generate standard room set (B1–B18 + HOUSE)
                </button>
              </form>
            )}
            {/* "sheets" is the runner's own mid-run status: the model is done, sheets are finishing. */}
            {progress.current === 'build' && status !== 'building' && status !== 'sheets' && (
              <form action={setProjectStatus.bind(null, id, 'building')}>
                <button className="btn-secondary">Mark build started</button>
              </form>
            )}
            {progress.current === 'build' && (status === 'building' || status === 'sheets') && (
              <form action={setProjectStatus.bind(null, id, 'done')}>
                <button className="btn-secondary">Mark build complete</button>
              </form>
            )}
          </div>
          {progress.stale && (
            <div className="bg-red-950/40 border border-red-900/70 rounded-lg px-4 py-3 text-sm text-red-300">
              <span className="font-semibold">Contract v{emitted} is out of date.</span> {changesSinceLock}{' '}
              {changesSinceLock === 1 ? 'item was' : 'items were'} added after it was locked. Blueprint is still working
              from v{emitted} until you re-emit.
            </div>
          )}
        </section>

        <SiteInfoCard projectId={id} initial={siteInfo} />

        {/* run phases — live from the runner (POST /api/run-status): what the run is actually doing */}
        {runPhases.length > 0 && (
          <section className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-wide text-slate-400">Run phases</span>
              <span className="text-xs text-slate-400">
                {runPhases.filter((p) => p.state === 'done').length}/{runPhases.length} done
                {runnerPost && (
                  <>
                    {' · '}
                    <span className={runnerPost.stale ? 'text-amber-400/80' : undefined}>runner posted {runnerPost.label}</span>
                  </>
                )}
              </span>
            </div>
            <ol className="space-y-1.5">
              {runPhases.map((p) => (
                <li key={p.phase_key} className="flex flex-wrap items-center gap-3 text-sm">
                  <span
                    className={
                      'text-[10px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded ' +
                      (p.state === 'done'
                        ? 'bg-emerald-900/60 text-emerald-300'
                        : p.state === 'doing'
                          ? 'bg-gold text-slate-950'
                          : p.state === 'failed'
                            ? 'bg-red-950 text-red-300'
                            : 'bg-bh-border/40 text-slate-400')
                    }
                  >
                    {p.state}
                  </span>
                  <span className={p.state === 'done' ? 'text-slate-400' : 'text-white font-medium'}>{p.label}</span>
                  {p.note && <span className="text-xs text-slate-400">{p.note}</span>}
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* sheet gates — per-sheet pass/fail with proof, posted by the runner for the latest emission.
            A failed gate blocks the wave: the worker cannot mark its own sheet closed.
            (2026-12-04) Also renders with zero current-emission rows when earlier passes carried
            forward — after a re-emit the old passes must stay visible, not vanish behind 0/13. */}
        {(gates.length > 0 || carriedNewest.length > 0) && (
          <section className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-wide text-slate-400">Sheet gates · emission v{emitted}</span>
              <span className="text-xs text-slate-400">
                {gates.length
                  ? `${gates.filter((g) => g.state === 'done').length}/${gates.length} passed · ${gates.filter((g) => g.state === 'failed').length} failed`
                  : `0 posted for v${emitted} yet`}
              </span>
            </div>
            <ul className="space-y-1.5">
              {gates.map((g) => {
                const note = String(g.note || '')
                const proof = note.startsWith('http')
                return (
                  <li key={g.phase_key} className="flex flex-wrap items-center gap-3 text-sm">
                    <span
                      className={
                        'text-[10px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded ' +
                        (g.state === 'done'
                          ? 'bg-emerald-900/60 text-emerald-300'
                          : g.state === 'failed'
                            ? 'bg-red-950 text-red-300'
                            : g.state === 'doing'
                              ? 'bg-gold text-slate-950'
                              : 'bg-bh-border/40 text-slate-400')
                      }
                    >
                      {g.state === 'done' ? 'pass' : g.state === 'failed' ? 'fail' : g.state}
                    </span>
                    <span className={g.state === 'done' ? 'text-slate-400' : 'text-white font-medium'}>{g.label || g.phase_key.replace(/@v\d+$/, '')}</span>
                    {note &&
                      (proof ? (
                        <a href={note} target="_blank" rel="noreferrer" className="text-xs text-gold-light/90 underline decoration-slate-700 hover:text-gold">
                          proof
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">{note}</span>
                      ))}
                  </li>
                )
              })}
            </ul>
            {gates.length === 0 && (
              <p className="text-[11px] text-amber-300/70">
                No gates have been posted against v{emitted} yet — the passes below carried forward from earlier emissions
                (untouched cards only). Each sheet flips to v{emitted} when the runner re-runs it.
              </p>
            )}
            <p className="text-[11px] text-slate-400">
              Failed gates block the wave from advancing — the worker cannot mark its own sheet closed. Gate rows survive re-emits
              (keyed to the emission they judged).
            </p>
            {carriedNewest.length > 0 && (
              <div className="border-t border-bh-border pt-2 space-y-1">
                <span className="text-[11px] text-slate-400">Carried forward — untouched by the changes since v{emitted}</span>
                <ul className="space-y-1">
                  {carriedNewest.map((g) => {
                    const v = (g.phase_key.match(GATE_KEY) || [])[2]
                    return (
                      <li key={g.phase_key} className="flex flex-wrap items-center gap-3 text-sm">
                        <span className={'text-[10px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded ' + (g.state === 'done' ? 'bg-emerald-900/40 text-emerald-400/80' : 'bg-red-950/60 text-red-400/80')}>
                          {g.state === 'done' ? 'pass' : 'fail'} @v{v}
                        </span>
                        <span className="text-slate-400">{g.label || gateSheetOf(g.phase_key)}</span>
                        <span className="text-[11px] text-slate-400">unchanged — not re-run, not re-written</span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* sheet cards — one card per sheet family, deps encoded (round 2). The non-interior
            half of the contract gets the same card treatment the rooms have. */}
        <section className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs uppercase tracking-wide text-slate-400">Sheet cards</span>
            <span className="text-xs text-slate-400">
              {board.filter((c) => gateState(c) === 'pass').length}/{board.length} gated · {sheetFacts.twoStory ? '2-story · ' : ''}
              {sheetFacts.glassWall ? 'glass wall · ' : ''}
              {sheetFacts.balcony ? 'balcony · ' : ''}
              auto-detected
            </span>
          </div>
          <ol className="space-y-1.5">
            {board.map((c) => {
              const gs = gateState(c)
              const isSpecs = c.key === 'buildSpecs'
              const stale = staleCards.has(c.key)
              const impact = impactList(c.key)
              return (
                <li key={c.key} className="flex flex-wrap items-center gap-2.5 text-sm py-1 border-b border-bh-border/50 last:border-0">
                  <Link href={'/projects/' + id + '/sheetcard/' + c.key} className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0 hover:opacity-90">
                  <span
                    className={'text-[10px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded shrink-0 ' +
                      (stale
                        ? 'bg-gold text-slate-950'
                        : gs === 'fail'
                          ? 'bg-red-950 text-red-300'
                          : isSpecs && specConfirmed
                            ? 'bg-gold text-slate-950'
                            : isSpecs
                              ? 'bg-gold/20 text-gold-light'
                              : gs === 'pass'
                                ? 'bg-emerald-900/60 text-emerald-300'
                                : gs === 'partial'
                                  ? 'bg-gold/20 text-gold-light'
                                  : 'bg-bh-border/40 text-slate-400')}
                  >
                    {stale ? 'stale' : gs === 'fail' ? 'fail' : isSpecs ? (specConfirmed ? 'confirmed' : 'awaiting') : gs === 'pass' ? 'pass' : gs === 'partial' ? 'in gate' : c.track === 'terminal' ? 'last' : c.track === 'interiors' ? 'parallel' : c.track === 'mep' ? 'trade' : c.profile}
                  </span>
                  <span className="text-white font-medium min-w-[140px]">{c.title}</span>
                  <span className="flex flex-wrap gap-1">
                    {c.sheets.map((s) => (
                      <span key={s} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-bh-card text-slate-400">{s}</span>
                    ))}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {c.deps.length ? 'after ' + c.deps.map((d) => cardTitle.get(d) || d).join(' + ') : c.track === 'terminal' ? 'terminal — own trigger' : c.track === 'mep' ? 'trade worker — own gate set' : 'independent'}
                  </span>
                  <span className="ml-auto text-[11px] text-slate-400 truncate max-w-[220px]" title={c.note + ' — gate: ' + c.benchmark}>
                    {c.note}
                  </span>
                  </Link>
                  {stale && impact.length > 0 && (
                    <span className="text-[11px] text-gold-light/80 basis-full sm:basis-auto" title={impact.map((n) => n.entity + ' — ' + n.detail).join('\n')}>
                      {impact.length} change{impact.length === 1 ? '' : 's'} since v{emitted} — re-emit to re-run this card
                    </span>
                  )}
                  {isSpecs && (
                    <span className="text-[11px] text-gold-light/80 basis-full sm:basis-auto">
                      {specFieldCount}/{8} fields{specConfirmed ? ' · confirmed' : ''}{specHasPackage ? ' · package ✓' : ''}
                      {houseRoom ? (
                        <>
                          {' · '}
                          <Link href={'/projects/' + id + '/rooms/' + houseRoom.id + '?view=decide#specs'} className="underline decoration-slate-700 hover:text-gold">
                            open the specs form
                          </Link>
                        </>
                      ) : null}
                    </span>
                  )}
                </li>
              )
            })}
          </ol>
          <p className="text-[11px] text-slate-400">
            Each card = one worker + one gate set ({`D1 additive`} cards are rescan/cleanup; D2 cards build from scratch). Deps are real
            dependencies, not just order. Gate results arrive here as the runner posts them (sheet@v{emitted || 'N'}). Cards settle
            green once the runner has been quiet 6+ h with every posted gate done — sheets it never produced read as not in scope;
            terminal cards (renders / notes) stay in gate until all their sheets land.
          </p>
        </section>

        {gaps.length > 0 && (
          <div className="bg-amber-950/40 border border-amber-800/70 rounded-lg px-4 py-3 text-sm text-amber-200">
            <span className="font-semibold">Decision gaps: {gaps.length} room{gaps.length === 1 ? '' : 's'} with evidence but no covering decision.</span>{' '}
            {gaps.filter((g) => g.noDecisions).length} have no decisions at all. These are the rooms the 3D build will
            skip pieces in — open the room and add the lines, or leave them out on purpose.{' '}
            <span className="text-amber-400">(2026-11-14 pilot lesson: Bath 3's vanity shipped exactly this way.)</span>
          </div>
        )}
        {fresh.totalStale > 0 && (
          <div className="bg-sky-950/40 border border-sky-800/70 rounded-lg px-4 py-3 text-sm text-sky-200">
            <span className="font-semibold">Decision freshness: {fresh.totalStale} line{fresh.totalStale === 1 ? '' : 's'} from before your latest meeting ({fresh.latestMeeting}) still stand.</span>{' '}
            They carry only because no newer meeting re-mentioned them — confirm or supersede before locking.{' '}
            <span className="text-sky-400">(2026-11-15 pilot lesson: the Master Bath 12×12 windows stood exactly this way.)</span>
          </div>
        )}
        {/* room board */}
        <section className="space-y-4">
          <h2 className="section-title">
            {flow === 'study'
              ? 'Plan'
              : proc.board === 'frame'
                ? 'Frame board'
                : 'Rooms (' + total + (partialLastEmission ? ' · ' + emittedNonHouseCount + ' in v' + emitted : '') + ')'}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {rooms.map((r) => {
              const o = outlinesByRoom.get(r.id)
              const q = questionsByRoom.get(r.id)
              return (
                <Link
                  key={r.id}
                  href={'/projects/' + id + '/rooms/' + r.id}
                  className="group card p-4 hover:border-gold/50 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-[11px] font-mono text-slate-400">{r.section_code}</span>
                    <Pill tone={REVIEW_STATE_TONE[r.review_state] || 'neutral'}>{r.review_state.replace('_', ' ')}</Pill>
                  </div>
                  <div className="text-sm font-medium text-white group-hover:text-gold-light transition-colors mb-3">
                    {r.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                    <span>{decisionsByRoom.get(r.id) || 0} decisions</span>
                    {gapsByRoom.get(r.id) ? (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="text-amber-400 font-medium" title={gapsByRoom.get(r.id)!.missingPieces.join(", ")}>
                          ⚠ {gapsByRoom.get(r.id)!.noDecisions ? "no decisions, evidence exists" : "gap: " + gapsByRoom.get(r.id)!.missingPieces.join(", ")}
                        </span>
                      </>
                    ) : null}
                    {(fresh.staleByRoom.get(r.id) || 0) > 0 ? (
                      <>
                        <span className="text-slate-400">·</span>
                        <span
                          className="text-sky-400 font-medium"
                          title={'active lines from before the latest meeting (' + fresh.latestMeeting + ') — standing unconfirmed'}
                        >
                          ↻ {fresh.staleByRoom.get(r.id)} older-word line{(fresh.staleByRoom.get(r.id) || 0) === 1 ? '' : 's'}
                        </span>
                      </>
                    ) : null}
                    {r.area_sf ? (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-400">{Math.round(r.area_sf)} SF</span>
                      </>
                    ) : null}
                    {q ? (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className={q.blocking ? 'text-red-400' : 'text-slate-400'}>
                          {q.blocking ? q.blocking + ' blocking' : q.open + ' open'} {q.open === 1 ? 'question' : 'questions'}
                        </span>
                      </>
                    ) : null}
                    {o && o.pending + o.approved > 0 ? (
                      <>
                        <span className="text-slate-400">·</span>
                        <span
                          className={o.pending ? 'text-amber-400' : 'text-violet-300'}
                          title="2D outlines approved / total"
                        >
                          2D {o.approved}/{o.approved + o.pending}
                          {o.pending ? ' — ' + o.pending + ' to review' : ''}
                        </span>
                      </>
                    ) : null}
                  </div>
                </Link>
              )
            })}
          </div>
          {total === 0 && (
            <div className="text-sm text-slate-400 border border-dashed border-bh-border rounded-xl p-8 text-center">
              {proc.board === 'frame'
                ? flow === 'lite'
                  ? 'No frame lines yet. Blueprint reads the catalog plan model, sizes the members by calculation, then pushes the frame board.'
                  : "No frame lines yet. Blueprint pushes them from the engineer's set and the open model. This process has no room scan."
                : flow === 'study'
                  ? 'No plan row yet. Blueprint pushes the plan and the study-set format version to confirm.'
                  : 'No rooms yet. Blueprint pushes them from the model scan.'}
            </div>
          )}
        </section>

        {/* delete */}
        <section id="delete" className="pt-4">
          <details className="text-sm" open={!!delete_error}>
            <summary className="cursor-pointer text-xs text-slate-400 hover:text-red-300 transition-colors">
              Delete this project…
            </summary>
            <form action={deleteProject} className="mt-3 card border-red-900/50 p-4 space-y-3 max-w-xl">
              <input type="hidden" name="project_id" value={id} />
              <p className="text-slate-400 leading-relaxed">
                This permanently removes the project from this app: its {total} {total === 1 ? 'room' : 'rooms'}, every
                decision, question, redline note, inspo image, 2D outline and emitted contract. It cannot be undone. The
                Revit model and Blueprint&apos;s own project files are not touched.
              </p>
              <label className="block text-xs text-slate-400">
                Type the project name <span className="font-mono text-slate-300">{project.name}</span> to confirm
                <input name="confirm_name" required autoComplete="off" className="field mt-1.5" />
              </label>
              <button className="btn-danger-sm">Delete project permanently</button>
            </form>
          </details>
        </section>
      </div>
    </main>
  )
}
