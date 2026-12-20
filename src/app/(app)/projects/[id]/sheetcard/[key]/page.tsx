export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { addDecision } from '@/app/actions'
import { loadKinds, type KindOption } from '@/lib/model-rules'
import { deriveSheetFacts, deriveSheetClaims, orderCards, sheetCards, cardsForSheet, cardsForSheetToken, cardsForSheetWorkText, SHEET_TOKEN_RE, type SheetCard } from '@/lib/sheet-cards'
import { deriveCardImpact, cardAcceptsKind, cardsForLine } from '@/lib/change-orders'
import { isRoomInEmission } from '@/lib/contract-selection'
import { signedUrls, INSPO_BUCKET } from '@/lib/storage'
import { WORKER_MODEL_DEFAULT, PROJECT_STANDARD_SLUGS, MEP_TRADE_DOC_SLUGS, MEP_TRADES, type MepTrade } from '@/lib/context-pack'
import { DOMAIN_DOC_SLUGS } from '@/lib/learnings'
import { PageHeader } from '@/components/page-header'
import { canvasHref } from '@/lib/canvas/slim'
import type { ContractV2 } from '@/lib/emit-v2'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionNotice } from '@/components/action-notice'

// SHEET CARD — the clickable detail behind every row of the board (Michael 2026-12-02
// 23:03: "where is the exterior elevation card I can click into and see what all is
// assigned to it?"). Same shape as a room card: everything assigned to this card's
// worker on one page — the pack with versions, the model pin, what it runs after,
// what it feeds, its gates with proofs, and what changed since the last emission.

// domain docs per card family, from the shared layer map. Interior-family cards already have
// theirs in the library; the exterior family's taught standards attach the moment Blueprint
// pushes them (existence-gated — the card says what's pending, never silently omits). The MEP
// trade cards carry their pinned trade docs (2026-12-08) — ONLY their own trade's, never another's.
const EXTERIOR_FAMILY = ['elevations', 'sections', 'details', 'materials', 'energy', 'roof', 'site', 'plans', 'dimensions']
const isMepTrade = (key: string): key is MepTrade => MEP_TRADES.includes(key as MepTrade)
const domainDocSlugsFor = (key: string): string[] =>
  key === 'interiors'
    ? DOMAIN_DOC_SLUGS.interiors
    : EXTERIOR_FAMILY.includes(key)
      ? DOMAIN_DOC_SLUGS.exterior
      : isMepTrade(key)
        ? MEP_TRADE_DOC_SLUGS[key]
        : []
const EXTERIOR_PENDING = ['exterior-elevations-cuts-details', 'details-standard', 'deubner-master-procedures']

// 'A107.1–A107.7' (the range form cards list their sheets in) → the individual sheet numbers
// the sheet-note picker offers.
const expandSheets = (sheets: string[]): string[] => {
  const out: string[] = []
  for (const s of sheets) {
    const first = String(s || '').split(' ')[0]
    const m = first.match(/^([A-Za-z]+\d+\.)(\d+)[\u2013-]([A-Za-z]+\d+\.)(\d+)$/)
    if (m && m[1] === m[3]) {
      for (let n = Number(m[2]); n <= Number(m[4]); n++) out.push(m[1] + n)
    } else out.push(first)
  }
  return [...new Set(out.filter(Boolean))]
}

const PROFILE_LABEL: Record<SheetCard['profile'], string> = {
  additive: 'D1 produced it — additive work (rescan + cleanup)',
  scratch: 'D2 builds it from scratch',
}

export default async function SheetCardPage({
  params,
}: {
  params: Promise<{ id: string; key: string }>
}) {
  const { id, key } = await params
  const supabase = await createClient()

  const { data: project } = await supabase
    .from('intent_projects')
    .select('id, name, client, emitted_version')
    .eq('id', id)
    .single()
  if (!project) notFound()

  const { data: rooms } = await supabase
    .from('intent_rooms')
    .select('id, section_code, name, role, needs_2d, level, sheet_group, shell_changed')
    .eq('project_id', id)
    .order('sort_order')
  const { data: decisionRows } = await supabase
    .from('intent_decisions')
    .select('id, room_id, topic, value, kind, source, source_ref, sheet_code')
    .eq('project_id', id)
    .eq('status', 'active')
  const { data: phaseRows } = await supabase
    .from('intent_run_phases')
    .select('phase_key, label, state, note, updated_at')
    .eq('project_id', id)

  const emitted = project.emitted_version || 0
  const board = orderCards(sheetCards(deriveSheetFacts({
    roomLevels: (rooms || []).map((r) => (r as { level?: string | null }).level),
    intentLines: (decisionRows || []).map((d) => String(d.topic || '') + ' ' + String(d.value || '')),
  })))
  const card = board.find((c) => c.key === key)
  if (!card) notFound()
  const cardTitle = new Map(board.map((c) => [c.key, c.title]))

  // ---- gates: current emission + carried forward (render-level only) ----
  const GATE_KEY = new RegExp('^(.+)' + '@v(\\d+)$')
  const gateSheetOf = (phase_key: string) => String(phase_key || '').split('@')[0]
  const allGates = (phaseRows || []).filter((p) => GATE_KEY.test(String(p.phase_key || '')))
  const gates = emitted ? allGates.filter((p) => Number((String(p.phase_key).match(GATE_KEY) || [])[2]) === emitted) : []
  // claims: the project's own sheet numbering (Whitaker elevations A105/A106) — gates and work
  // items route to this card through the standard map OR the project's claim on the token
  const claims = deriveSheetClaims((decisionRows || []).map((d) => String(d.topic || '')))
  const myGates = gates.filter((g) => {
    const t = gateSheetOf(g.phase_key)
    return cardsForSheet(t, claims).includes(card.key) || card.sheets.some((s) => s.split(' ')[0] === t)
  })

  // ---- drift: what changed for THIS card since the last emission ----
  const roomOfDecision = new Map((rooms || []).map((r) => [String(r.id), r]))
  const linesByRoom = new Map<string, { text: string; kind: string | null }[]>()
  const houseLines: { text: string; kind: string | null }[] = []
  for (const d of decisionRows || []) {
    const room = d.room_id ? roomOfDecision.get(String(d.room_id)) : null
    const line = { text: String(d.topic || '') + ': ' + String(d.value || ''), kind: (d as { kind?: string | null }).kind || null, sheet_code: (d as { sheet_code?: string | null }).sheet_code || null }
    if (!room || String(room.section_code || '').toUpperCase() === 'HOUSE') houseLines.push(line)
    else linesByRoom.set(String(room.id), [...(linesByRoom.get(String(room.id)) || []), line])
  }
  const specFields: Record<string, string> = {}
  let specConfirmed = false
  for (const d of decisionRows || []) {
    if (!String(d.topic || '').startsWith('specs.')) continue
    if (d.topic === 'specs.confirmed') specConfirmed = true
    else specFields[String(d.topic).slice('specs.'.length)] = String(d.value || '')
  }
  let lastContract: ContractV2 | null = null
  let v2errors: string[] = []
  if (emitted) {
    const { data: lastEmission } = await supabase
      .from('intent_emissions')
      .select('intent_v2_json, v2_errors')
      .eq('project_id', id)
      .eq('version', emitted)
      .limit(1)
    const row = ((lastEmission || [])[0] as { intent_v2_json?: ContractV2 | null; v2_errors?: string[] | null } | undefined)
    lastContract = row?.intent_v2_json || null
    v2errors = Array.isArray(row?.v2_errors) ? (row.v2_errors as string[]) : []
  }
  const impact = deriveCardImpact({
    last: lastContract,
    rooms: (rooms || []).map((r) => ({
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
    specs: { fields: specFields, confirmed: specConfirmed },
  })
  const myImpact = impact.get(card.key) || []

  // ---- the actual work (Michael 2026-12-06: "i wanna see the actual things that are gonna be
  // done and the attached files into each of the sheet cards"): the emitted contract's work
  // items routed to THIS card. Display-only routing — sheet tokens in the line first (house
  // lines often name their sheet outright), keyword hints for sheet.* kinds, then the same
  // kind-of-work map that drives drift. The runner's Deubner manifest stays authoritative. ----
  const routesFor = (kind: string, text: string): string[] => {
    const tokens = [...new Set(Array.from(String(text || '').matchAll(SHEET_TOKEN_RE), (m) => m[0]))]
    const via = [...new Set(tokens.flatMap((t) => cardsForSheet(t, claims)))]
    if (via.length) return via
    if (/^sheet\./.test(kind)) return cardsForSheetWorkText(text)
    return kind ? cardsForLine(kind, text) : []
  }
  type RoutedItem = { id: string; kind: string; summary: string; room: string | null; acceptance: string[]; depends_on: string[] }
  type WorkItemLike = { id?: string; kind?: string; summary?: string; acceptance?: string[]; depends_on?: string[] }
  const cardItems: RoutedItem[] = []
  const collect = (items: WorkItemLike[] | undefined, room: string | null) => {
    for (const w of items || []) {
      if (routesFor(String(w.kind || ''), String(w.summary || '')).includes(card.key)) {
        cardItems.push({
          id: String(w.id || ''),
          kind: String(w.kind || ''),
          summary: String(w.summary || ''),
          room,
          acceptance: (w.acceptance || []) as string[],
          depends_on: (w.depends_on || []) as string[],
        })
      }
    }
  }
  type RoomFiles = { name: string; section_code: string; sheet_group: string | null; level: string | null; canvasUrl: string | null; canvasVersion: string | null; inspo: { path: string; notes: string | null }[] }
  const roomsWithFiles: RoomFiles[] = []
  if (lastContract) {
    collect(lastContract.house?.work_items, null)
    collect(lastContract.site?.work_items, null)
    for (const t of MEP_TRADES) collect(lastContract.mep?.[t]?.work_items, null)
    for (const r of (lastContract.rooms || []).filter((rm) => isRoomInEmission(lastContract, rm))) {
      const label = r.name + ' (' + r.section_code + ')'
      const mine = (r.work_items || []).some((w) => routesFor(String(w.kind || ''), String(w.summary || '')).includes(card.key))
      collect(r.work_items, label)
      if (mine || card.key === 'interiors') {
        const canvasUrl = r.canvas?.sheet_url || null
        const inspo = (r.inspo || []).map((i) => ({ path: String(i.storage_path || ''), notes: i.notes || null })).filter((i) => i.path)
        if (canvasUrl || inspo.length) {
          roomsWithFiles.push({ name: label, section_code: r.section_code, sheet_group: r.sheet_group ?? null, level: r.level ?? null, canvasUrl, canvasVersion: r.canvas?.roomVersion || null, inspo })
        }
      }
    }
  }
  const inspoPaths = roomsWithFiles.flatMap((r) => r.inspo.map((i) => i.path)).slice(0, 80)
  const inspoUrls = inspoPaths.length ? await signedUrls(supabase, INSPO_BUCKET, inspoPaths) : new Map<string, string>()
  const untypedCount = v2errors.filter((e) => e.includes('no kind of work chosen')).length
  const noRoleCount = v2errors.filter((e) => e.includes('no role chosen')).length

  // ---- sheet notes (Michael 2026-12-06: "we have any changes i ask for" land on the sheet
  // card that owns the sheet — schema from Mitch's 20261206031500_sheet_notes migration).
  // Routed by the sheet token: a note tagged A104 shows on the elevations card, and drift
  // dirties that card on the next emit (change-orders reads sheet_code the same way). ----
  const houseRoom = (rooms || []).find((r) => String(r.section_code || '').toUpperCase() === 'HOUSE') || null
  const kinds = (((await loadKinds(supabase)) || []) as KindOption[]).filter((k) => k.active)
  const sheetNotes = (decisionRows || []).filter((d) => {
    const sc = (d as { sheet_code?: string | null }).sheet_code || ''
    return !!sc && cardsForSheetToken(sc).includes(card.key)
  })
  const sheetOptions = expandSheets(card.sheets)

  // ---- the pack: global standards + domain docs, resolved live ----
  const domainRefs = domainDocSlugsFor(card.key)
  const packSlugs: string[] = [...PROJECT_STANDARD_SLUGS, ...domainRefs]
  const { data: packRows } = await supabase
    .from('intent_standards')
    .select('slug, title, version, updated_at')
    .in('slug', packSlugs)
    .eq('active', true)
  const packBySlug = new Map(((packRows || []) as { slug: string }[]).map((p) => [p.slug, p]))

  const dependents = board.filter((c) => c.deps.includes(card.key))

  return (
    <main>
      <ActionNotice />
      <PageHeader
        back={canvasHref(id)}
        backLabel="Canvas"
        eyebrow={project.client ? `${project.name} · ${project.client}` : project.name}
        title={card.title}
      >
        <span className="text-xs text-slate-500">{PROFILE_LABEL[card.profile]}</span>
      </PageHeader>

      <div className="space-y-6">
        {/* the sheets + status */}
        <section className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {card.sheets.map((s) => (
              <span key={s} className="text-xs font-mono px-2 py-0.5 rounded bg-bh-card text-slate-300 border border-bh-border">{s}</span>
            ))}
            <span className="text-[11px] text-slate-600">gate benchmark: {card.benchmark}</span>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <span className={'text-[10px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded ' + (myImpact.length ? 'bg-gold text-slate-950' : myGates.length ? (myGates.some((g) => g.state === 'failed') ? 'bg-red-950 text-red-300' : 'bg-emerald-900/60 text-emerald-300') : 'bg-bh-border/40 text-slate-600')}>
              {myImpact.length ? 'stale' : myGates.length ? (myGates.some((g) => g.state === 'failed') ? 'fail' : 'gated') : 'not gated yet'}
            </span>
            <span className="text-xs text-slate-500">{card.note}</span>
          </div>
          {myImpact.length > 0 && (
            <ul className="text-xs text-amber-300/90 space-y-1 border-t border-bh-border pt-2">
              {myImpact.slice(0, 6).map((n, i) => (
                <li key={i}>• {n.entity} — {n.detail}</li>
              ))}
              <li className="text-slate-600">Re-emit to re-run and re-gate this card.</li>
            </ul>
          )}
        </section>

        {/* the actual things that will be done — the emitted contract's work items routed to
            this card, item by item (2026-12-06). When the v2 contract failed its type-check the
            card says so plainly: nothing routes anywhere until the lines get kinds. */}
        <section className="card p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="section-title">The actual work</h2>
            <span className="text-[11px] text-slate-500">
              {lastContract
                ? `contract v${emitted} · ${cardItems.length} item${cardItems.length === 1 ? '' : 's'} routed to this card`
                : v2errors.length
                  ? `emission v${emitted} failed its type-check`
                  : `no contract emitted yet`}
            </span>
          </div>
          {lastContract ? (
            cardItems.length ? (
              <ul className="divide-y divide-bh-border max-h-96 overflow-y-auto">
                {cardItems.map((it) => (
                  <li key={it.id + '|' + it.summary} className="py-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className="text-[10px] font-mono px-1 rounded bg-bh-card text-slate-400">{it.kind}</span>
                    <span className="text-slate-200 text-xs flex-1 min-w-[200px]">{it.summary}</span>
                    {it.room && <span className="text-[10px] font-mono px-1 rounded bg-gold/10 text-gold-light/80">{it.room}</span>}
                    {it.acceptance.length ? (
                      <span className="text-[10px] font-mono text-slate-600" title={it.acceptance.join(', ')}>{it.acceptance.length} check{it.acceptance.length === 1 ? '' : 's'}</span>
                    ) : null}
                    {it.depends_on.length ? <span className="text-[10px] text-slate-600">after {it.depends_on.length} other{it.depends_on.length === 1 ? '' : 's'}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">No contract work items route to this card — the emitted contract has nothing for this family. Its sheets still run if the runner&apos;s manifest includes them.</p>
            )
          ) : v2errors.length ? (
            <div className="text-xs space-y-1">
              <p className="text-amber-400/90">
                The last emission has no typed work items — the v2 contract failed its type-check:{' '}
                <span className="text-white">{untypedCount} line{untypedCount === 1 ? '' : 's'} without a kind of work</span>,{' '}
                <span className="text-white">{noRoleCount} room{noRoleCount === 1 ? '' : 's'} without a role</span>.
                Nothing routes to any card until the lines are typed and the rooms have roles.
              </p>
              <p className="text-slate-600">Fix: type the lines (existing kinds only) + set the room roles, then re-emit. Codie can run that typing pass on request.</p>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No contract has been emitted for this project yet — emit one and the work items land here, card by card.</p>
          )}
          <p className="text-[11px] text-slate-600">Routing: sheet tokens in the line first, then kind of work. Display only — the runner&apos;s manifest stays authoritative.</p>
        </section>

        {/* the files attached to this card's work — canvas sheets + inspo photos per room in
            this card&apos;s scope (gate proofs post in the Gates section as the runner works) */}
        <section className="card p-5 space-y-3">
          <h2 className="section-title">Attached files</h2>
          {roomsWithFiles.length ? (
            <ul className="divide-y divide-bh-border">
              {roomsWithFiles.slice(0, 14).map((r) => (
                <li key={r.section_code} className="py-2 space-y-1.5">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className="text-slate-200 text-xs font-medium">{r.name}</span>
                    {r.sheet_group && <span className="text-[10px] font-mono text-slate-500">sheet group: {r.sheet_group}</span>}
                    {r.level && <span className="text-[10px] font-mono text-slate-500">{r.level}</span>}
                    {r.canvasUrl && (
                      <a href={r.canvasUrl} target="_blank" rel="noreferrer" className="text-xs text-gold-light/90 underline decoration-slate-700 hover:text-gold">
                        canvas sheet{r.canvasVersion ? ` · ${r.canvasVersion}` : ''}
                      </a>
                    )}
                  </div>
                  {r.inspo.length ? (
                    <div className="flex gap-2 flex-wrap">
                      {r.inspo.slice(0, 4).map((i) =>
                        inspoUrls.get(i.path) ? (
                          <a key={i.path} href={inspoUrls.get(i.path)} target="_blank" rel="noreferrer" title={i.notes || 'inspo'}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={inspoUrls.get(i.path)} alt={i.notes || 'inspo'} className="h-16 w-24 object-cover rounded border border-bh-border" />
                          </a>
                        ) : (
                          <span key={i.path} className="text-[10px] text-slate-600 border border-bh-border rounded px-2 py-1 self-center">image unavailable</span>
                        ),
                      )}
                      {r.inspo.length > 4 && <span className="text-[10px] text-slate-600 self-center">+{r.inspo.length - 4} more</span>}
                    </div>
                  ) : null}
                </li>
              ))}
              {roomsWithFiles.length > 14 && <li className="pt-1 text-[11px] text-slate-600">+ {roomsWithFiles.length - 14} more rooms with files</li>}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No files attached yet — inspo photos and canvas sheets attach to rooms and appear here per room as they enter this card&apos;s work; gate proofs post below as the runner works.</p>
          )}
        </section>

        {/* changes & notes on this card's sheets — sheet-tagged lines route here; they dirty
            the card on the next emit. The form writes a house-level line with sheet_code set. */}
        <section className="card p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="section-title">Changes &amp; notes on these sheets</h2>
            <span className="text-[11px] text-slate-500">{sheetNotes.length ? sheetNotes.length + ' sheet-tagged line' + (sheetNotes.length === 1 ? '' : 's') : 'none yet'}</span>
          </div>
          {sheetNotes.length ? (
            <ul className="divide-y divide-bh-border max-h-64 overflow-y-auto">
              {sheetNotes.map((d, i) => (
                <li key={String((d as { id?: string }).id || i)} className="py-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-[10px] font-mono px-1 rounded bg-gold/15 border border-gold/30 text-gold-light">{(d as { sheet_code?: string | null }).sheet_code}</span>
                  <span className="text-slate-200 text-xs flex-1 min-w-[200px]">{String(d.topic || '')}: {String(d.value || '')}</span>
                  {(d as { kind?: string | null }).kind ? (
                    <span className="text-[10px] font-mono text-slate-500">{(d as { kind?: string | null }).kind}</span>
                  ) : (
                    <span className="text-[10px] font-mono text-amber-400/80">untyped</span>
                  )}
                  {(d as { source_ref?: string | null }).source_ref ? <span className="text-[11px] text-slate-600">{(d as { source_ref?: string | null }).source_ref}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No sheet notes yet — changes you ask for on these sheets land here and dirty the card on the next emit.</p>
          )}
          {houseRoom && sheetOptions.length ? (
            <details className="mt-1">
              <summary className="cursor-pointer text-[11px] text-slate-600 hover:text-gold-light">Add a sheet note</summary>
              <form action={addDecision} className="mt-2 space-y-2 text-sm">
                <input type="hidden" name="project_id" value={id} />
                <input type="hidden" name="room_id" value={houseRoom.id} />
                <input type="hidden" name="card_key" value={card.key} />
                <div className="flex flex-wrap gap-2 items-center">
                  <select name="sheet_code" defaultValue="" className="field w-auto" required aria-label="Sheet">
                    <option value="">sheet: choose</option>
                    {sheetOptions.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <select name="kind" defaultValue="" className="field w-auto" aria-label="Kind of work">
                    <option value="">kind of work: not chosen</option>
                    {[...new Set(kinds.filter((k) => k.executable).map((k) => k.family))].map((f) => (
                      <optgroup key={f} label={f}>
                        {kinds.filter((k) => k.executable && k.family === f).map((k) => (
                          <option key={k.kind} value={k.kind}>{k.label} ({k.kind})</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <input name="topic" placeholder="topic — what this note is about" className="field" required />
                <input name="value" placeholder="the change or note, exactly as asked" className="field" required />
                <input name="source_ref" placeholder="reference (optional) — audio time, mark-up, email" className="field" />
                <button className="btn-secondary-sm">Add sheet note</button>
              </form>
            </details>
          ) : null}
        </section>

        {/* what feeds this card — the intent data, not just the standards (Michael 23:16:
            'what all is going to be fed to the worker? I thought it was more than this'). Same
            kind-routing that drives drift amber: one truth. */}
        <section className="card p-5 space-y-3">
          <h2 className="section-title">What feeds this card</h2>

          {/* the specs anchor it depends on */}
          {['elevations', 'sections', 'details', 'materials', 'energy'].includes(card.key) && (
            <div className="space-y-1 text-sm">
              <div className="text-[11px] uppercase tracking-wide text-slate-600">The build-specs anchor (this card hard-stops without it)</div>
              {specConfirmed && Object.keys(specFields).length ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-1.5 py-0.5 rounded bg-gold text-slate-950 text-[10px] font-mono uppercase">confirmed</span>
                  {['state', 'climate-zone', 'framing', 'envelope', 'roof'].filter((f) => specFields[f]).map((f) => (
                    <span key={f} className="text-slate-300">{f.replace('-', ' ')}: <span className="text-slate-400">{specFields[f]}</span></span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-amber-400/90">The anchor is not confirmed yet — fill and confirm it on the House-Level card before this card can run.</p>
              )}
            </div>
          )}

          {/* the intent lines routed to this card by kind of work */}
          {(() => {
            const roomCode = new Map((rooms || []).map((r) => [String(r.id), String(r.section_code)]))
            const fed = (decisionRows || []).filter((d) => cardAcceptsKind(card.key, (d as { kind?: string | null }).kind || '', String(d.topic || '') + ' ' + String(d.value || '')))
            return (
              <div className="space-y-1 text-sm">
                <div className="text-[11px] uppercase tracking-wide text-slate-600">
                  The intent lines that drive this work{fed.length ? ' — ' + fed.length + ' line' + (fed.length === 1 ? '' : 's') : ''}
                </div>
                {fed.length ? (
                  <ul className="divide-y divide-bh-border max-h-64 overflow-y-auto">
                    {fed.map((d, i) => {
                      const code = d.room_id ? roomCode.get(String(d.room_id)) || '' : 'HOUSE'
                      const kind = (d as { kind?: string | null }).kind || 'untyped'
                      return (
                        <li key={i} className="py-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                          <span className="text-slate-200 text-xs">{String(d.topic || '')}: {String(d.value || '')}</span>
                          <span className="text-[10px] font-mono px-1 rounded bg-bh-card text-slate-500">{code}</span>
                          <span className="text-[10px] font-mono text-slate-600">{kind}</span>
                          {(d as { source_ref?: string | null }).source_ref && <span className="text-[11px] text-slate-600">{(d as { source_ref?: string | null }).source_ref}</span>}
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-500">No intent lines route to this card yet — house-level lines and kind-matched lines appear here as they land.</p>
                )}
              </div>
            )
          })()}

          {/* cross-cutting references: the plans every worker reads */}
          <div className="space-y-1 text-sm">
            <div className="text-[11px] uppercase tracking-wide text-slate-600">Cross-cutting references — every worker reads these</div>
            <p className="text-xs text-slate-500">
              The floor plan + dimension plan (where the notes and detail lines live), the model itself, and the worker&apos;s own working views for
              sections. The runner references them at dispatch; the worker builds its own section views as standard practice.
            </p>
          </div>
        </section>

        {/* what the worker gets */}
        <section className="card p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="section-title">What this card&apos;s worker gets</h2>
            <span className="text-[11px] text-slate-500">the context pack — from the contract, never a summary</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Builds on</span>
            <span className="px-2 py-0.5 rounded-md bg-gold/15 border border-gold/30 text-gold-light text-[11px] font-semibold">{WORKER_MODEL_DEFAULT}</span>
            <span className="text-[11px] text-slate-600">pinned in the contract — anthropic every time for now</span>
          </div>
          <div className="space-y-2">
            <div className="text-[11px] uppercase tracking-wide text-slate-600">Global layer — every worker</div>
            <ul className="divide-y divide-bh-border">
              {[...PROJECT_STANDARD_SLUGS].map((slug) => {
                const doc = packBySlug.get(slug) as { title?: string | null; version?: number | null } | undefined
                return (
                  <li key={slug} className="py-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                    <span className="text-slate-200 text-xs font-medium flex-1 min-w-[180px]">{(doc as { title?: string })?.title || slug}</span>
                    {doc?.version != null ? <span className="text-[11px] text-gold-light/80">v{doc.version}</span> : <span className="text-[11px] text-amber-500/80">not in library</span>}
                    <span className="text-[11px] text-slate-700 font-mono">{slug}</span>
                  </li>
                )
              })}
            </ul>
            <div className="text-[11px] uppercase tracking-wide text-slate-600 pt-2">Domain layer — {card.key === 'interiors' ? 'all interior workers' : EXTERIOR_FAMILY.includes(card.key) ? 'exterior family' : isMepTrade(card.key) ? 'this trade only — never another trade\'s docs' : 'this family'}</div>
            {domainRefs.length ? (
              <>
                <ul className="divide-y divide-bh-border">
                  {domainRefs.map((slug) => {
                    const doc = packBySlug.get(slug) as { title?: string | null; version?: number | null } | undefined
                    return (
                      <li key={slug} className="py-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                        <span className="text-slate-200 text-xs font-medium flex-1 min-w-[180px]">{doc?.title || slug}</span>
                        {slug.startsWith('learnings-') ? (
                          doc?.version != null ? <span className="text-[11px] text-gold-light/80">learnings v{doc.version}</span> : <span className="text-[11px] text-slate-600">not compiled yet — Learnings tab</span>
                        ) : doc?.version != null ? (
                          <span className="text-[11px] text-gold-light/80">v{doc.version}</span>
                        ) : (
                          <span className="text-[11px] text-amber-500/80">pending push</span>
                        )}
                        <span className="text-[11px] text-slate-700 font-mono">{slug}</span>
                      </li>
                    )
                  })}
                </ul>
                {EXTERIOR_FAMILY.includes(card.key) && EXTERIOR_PENDING.some((s) => !packBySlug.get(s)) && (
                  <p className="text-xs text-slate-500">
                    The taught Deubner exterior standards flagged <span className="text-amber-500/80">pending push</span> live in Blueprint&apos;s workspace
                    until he pushes them here (POST /api/standards). Standing rule from tonight: standards LIVE in the app — his workspace is a source,
                    never the home. They attach automatically the moment they land.
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">No domain documents for this family yet — the global layer plus the runner&apos;s per-page manifest apply.</p>
            )}
            <p className="text-[11px] text-slate-600 pt-2">
              Card layer: the runner attaches this sheet&apos;s own .md work order (pages/&lt;SHEET&gt;.md from the Deubner manifest) at dispatch —
              fetched verbatim by slug, never summarized.
            </p>
          </div>
        </section>

        {/* runs after / feeds into */}
        <section className="card p-5 space-y-3">
          <h2 className="section-title">Order in the build</h2>
          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-[11px] uppercase tracking-wide text-slate-600 mb-1">Runs after</div>
              {card.deps.length ? (
                <ul className="space-y-1">
                  {card.deps.map((d) => (
                    <li key={d}>
                      <Link href={`/projects/${id}/sheetcard/${d}`} className="text-gold-light/90 underline decoration-slate-700 hover:text-gold">
                        {cardTitle.get(d) || d}
                      </Link>
                      <span className="text-[11px] text-slate-600"> — its output feeds this card</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">{card.track === 'terminal' ? 'Terminal — own trigger (renders / content policy), never an ambiguous "last"' : card.track === 'mep' ? 'MEP trade — its own isolated single-trade worker, never bundled with the other trades' : 'Independent — can start any time'}</p>
              )}
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wide text-slate-600 mb-1">Feeds into</div>
              {dependents.length ? (
                <ul className="space-y-1">
                  {dependents.map((d) => (
                    <li key={d.key}>
                      <Link href={`/projects/${id}/sheetcard/${d.key}`} className="text-gold-light/90 underline decoration-slate-700 hover:text-gold">
                        {d.title}
                      </Link>
                      <span className="text-[11px] text-slate-600"> — needs this card&apos;s output</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">Nothing depends on this card.</p>
              )}
            </div>
          </div>
        </section>

        {/* gates */}
        <section className="card p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="section-title">Gates</h2>
            <span className="text-[11px] text-slate-500">{myGates.length ? myGates.length + ' sheet gate' + (myGates.length === 1 ? '' : 's') + ' at emission v' + emitted : 'no gate results at v' + (emitted || '—') + ' yet'}</span>
          </div>
          {myGates.length ? (
            <ul className="space-y-1.5">
              {myGates.map((g) => {
                const note = String(g.note || '')
                return (
                  <li key={g.phase_key} className="flex flex-wrap items-center gap-3 text-sm">
                    <span className={'text-[10px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded ' + (g.state === 'done' ? 'bg-emerald-900/60 text-emerald-300' : g.state === 'failed' ? 'bg-red-950 text-red-300' : 'bg-bh-border/40 text-slate-600')}>
                      {g.state === 'done' ? 'pass' : g.state === 'failed' ? 'fail' : g.state}
                    </span>
                    <span className={g.state === 'done' ? 'text-slate-400' : 'text-white font-medium'}>{g.label || gateSheetOf(g.phase_key)}</span>
                    {note && (note.startsWith('http') ? (
                      <a href={note} target="_blank" rel="noreferrer" className="text-xs text-gold-light/90 underline decoration-slate-700 hover:text-gold">proof</a>
                    ) : (
                      <span className="text-xs text-slate-500">{note}</span>
                    ))}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">The runner posts pass/fail per sheet (with the side-by-side proof) as it works. A failed gate blocks the wave.</p>
          )}
        </section>

        <p className="text-[11px] text-slate-600">
          Board: <Link href={`/projects/${id}`} className="underline decoration-slate-700 hover:text-gold-light">back to all sheet cards</Link>
        </p>
      </div>
    </main>
  )
}
