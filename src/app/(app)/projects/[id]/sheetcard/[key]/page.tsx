export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { deriveSheetFacts, orderCards, sheetCards, type SheetCard } from '@/lib/sheet-cards'
import { deriveCardImpact } from '@/lib/change-orders'
import { WORKER_MODEL_DEFAULT, PROJECT_STANDARD_SLUGS } from '@/lib/context-pack'
import { DOMAIN_DOC_SLUGS } from '@/lib/learnings'
import { PageHeader } from '@/components/page-header'
import type { ContractV2 } from '@/lib/emit-v2'
import Link from 'next/link'
import { notFound } from 'next/navigation'

// SHEET CARD — the clickable detail behind every row of the board (Michael 2026-12-02
// 23:03: "where is the exterior elevation card I can click into and see what all is
// assigned to it?"). Same shape as a room card: everything assigned to this card's
// worker on one page — the pack with versions, the model pin, what it runs after,
// what it feeds, its gates with proofs, and what changed since the last emission.

// domain docs per card family, from the shared layer map. Interior-family cards already have
// theirs in the library; the exterior family's taught standards attach the moment Blueprint
// pushes them (existence-gated — the card says what's pending, never silently omits).
const EXTERIOR_FAMILY = ['elevations', 'sections', 'details', 'materials', 'energy', 'roof', 'site', 'plans', 'dimensions']
const domainDocSlugsFor = (key: string): string[] =>
  key === 'interiors' ? DOMAIN_DOC_SLUGS.interiors : EXTERIOR_FAMILY.includes(key) ? DOMAIN_DOC_SLUGS.exterior : []
const EXTERIOR_PENDING = ['exterior-elevations-cuts-details', 'details-standard', 'deubner-master-procedures']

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
    .select('room_id, topic, value, kind')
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
  const myGates = gates.filter((g) => card.sheets.some((s) => gateSheetOf(g.phase_key) === s.split(' ')[0]))

  // ---- drift: what changed for THIS card since the last emission ----
  const roomOfDecision = new Map((rooms || []).map((r) => [String(r.id), r]))
  const linesByRoom = new Map<string, { text: string; kind: string | null }[]>()
  const houseLines: { text: string; kind: string | null }[] = []
  for (const d of decisionRows || []) {
    const room = d.room_id ? roomOfDecision.get(String(d.room_id)) : null
    const line = { text: String(d.topic || '') + ': ' + String(d.value || ''), kind: (d as { kind?: string | null }).kind || null }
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
  if (emitted) {
    const { data: lastEmission } = await supabase
      .from('intent_emissions')
      .select('intent_v2_json')
      .eq('project_id', id)
      .eq('version', emitted)
      .limit(1)
    lastContract = ((lastEmission || [])[0] as { intent_v2_json?: ContractV2 | null } | undefined)?.intent_v2_json || null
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
      <PageHeader back={`/projects/${id}`} backLabel="Project" eyebrow={project.client || undefined} title={card.title}>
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
            <div className="text-[11px] uppercase tracking-wide text-slate-600 pt-2">Domain layer — {card.key === 'interiors' ? 'all interior workers' : EXTERIOR_FAMILY.includes(card.key) ? 'exterior family' : 'this family'}</div>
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
                <p className="text-xs text-slate-500">{card.track === 'terminal' ? 'Terminal — own trigger (renders / content policy), never an ambiguous "last"' : 'Independent — can start any time'}</p>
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
