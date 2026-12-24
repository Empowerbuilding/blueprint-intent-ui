// Drawing Contract — the "how a room gets drawn" page of the Designer Canvas tab (2026-12-11).
// One place to see: the stages a drawing goes through, which CAD engine draws which room and why, the
// templates it draws from, the checks a sheet must pass, and the plan for drawing every intent at once.
// Read-only: the contract itself is Blueprint's (see lib/canvas/drawing-contract.ts).

'use client'

import { useMemo } from 'react'
import { Pill } from '@/components/pill'
import {
  DISCIPLINE_LABEL,
  PATTERN_STATUS_LABEL,
  ROOM_TYPE_PLANS,
  SHEET_PANELS,
  STAGE_PLAIN,
  STAGE_PLAIN_ORDER,
  buildDrawPlan,
  contractEngines,
  engineList,
  resolvePlan,
  type DisciplineEngine,
  type DrawingContract,
  type PatternStatus,
  type PlanRoom,
  type RoomBinding,
} from '@/lib/canvas/drawing-contract'
import { roleLabel } from '@/lib/vocab'

const TONE: Record<PatternStatus, 'green' | 'violet' | 'amber' | 'neutral'> = {
  validated: 'green',
  proving: 'violet',
  queued: 'amber',
  none: 'neutral',
}

const STAGE_TONE: Record<string, 'green' | 'amber' | 'blue'> = {
  verified_green: 'green',
  enforced: 'green',
  active: 'amber',
  running_v2: 'blue',
}

const human = (s: string) => s.replace(/_/g, ' ')

function Section({ id, title, lead, children }: { id: string; title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-3">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      {lead && <p className="text-sm text-slate-400 max-w-4xl leading-relaxed">{lead}</p>}
      {children}
    </section>
  )
}

/** pattern · settings · engine for one room — the mini-contract bar shown wherever a room is open */
export function RoomContractBar({ contract, room, projectId }: { contract: DrawingContract | null; room: PlanRoom; projectId?: string }) {
  const plan = resolvePlan(contract, room, projectId)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" title="From the drawing contract: the templates and the engine this room is drawn with">
      <span className="text-slate-400">Drawn with</span>
      {plan.pattern ? (
        <span className="text-slate-300">
          <span className="text-slate-400">pattern </span>
          {plan.pattern}
        </span>
      ) : (
        <span className="text-amber-300">no pattern of its kind yet — drawn bespoke</span>
      )}
      {plan.settings && (
        <span className="text-slate-300">
          <span className="text-slate-400">settings </span>
          {plan.settings}
        </span>
      )}
      <Pill tone={TONE[plan.patternStatus]}>{PATTERN_STATUS_LABEL[plan.patternStatus]}</Pill>
    </div>
  )
}

export function DrawingContractView({
  projectLabel,
  projectId,
  rooms,
  contract,
  loading,
  error,
  onOpenLibrary,
  onOpenRoom,
}: {
  projectLabel?: string
  projectId?: string
  /** this project's board rooms — the draw plan is built from them */
  rooms: PlanRoom[]
  contract: DrawingContract | null
  loading: boolean
  error: string | null
  onOpenLibrary: () => void
  onOpenRoom: (code: string) => void
}) {
  const plan = useMemo(() => buildDrawPlan(rooms, contract, projectId), [rooms, contract, projectId])
  const engines = useMemo(() => contractEngines(contract), [contract])
  const stage2 = contract?.stages.find((s) => s.stage === '2_pattern_settings_binding')
  const gates = contract?.stages.find((s) => s.stage === '4_qa_gate_and_tool_loop')?.gates ?? []
  const passed = gates.filter((g) => g.pass).length
  // the contract's bindings were written for one project; say so when this is another one
  const sameProject = !!contract && !!projectId && contract.project_id === projectId

  return (
    <div className="space-y-8">
      {/* where this contract comes from */}
      <div className="rounded-xl border border-bh-border bg-bh-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-sm font-semibold text-white">Drawing Contract</span>
          {contract && <Pill tone="gold">v{contract.version}</Pill>}
          {loading && <span className="text-slate-400">loading…</span>}
          {contract && <span className="text-slate-400">written for {contract.project_code || contract.project_id.slice(0, 8)} · updated {contract.updated_utc.slice(0, 16).replace('T', ' ')} UTC</span>}
          {error && <span className="text-amber-300">{error} — showing the parts that do not need it.</span>}
        </div>
        {contract?.design_principle && <p className="text-sm text-slate-300 leading-relaxed">{contract.design_principle}</p>}
        {contract && !sameProject && (
          <p className="text-xs text-slate-400">
            {projectLabel ? `${projectLabel} has no room bindings in this contract yet. ` : ''}
            The plan below matches this project&apos;s rooms to their room type; a room named in the contract keeps its own binding.
          </p>
        )}
      </div>

      <nav className="flex flex-wrap gap-2 text-xs">
        {[
          ['dc-stages', '1 · Stages'],
          ['dc-plan', '2 · Draw all at once'],
          ['dc-engines', '3 · CAD engines'],
          ['dc-templates', '4 · Templates'],
          ['dc-gates', '5 · Checks & upgrades'],
          ['dc-bindings', '6 · Room bindings'],
        ].map(([id, label]) => (
          <a key={id} href={'#' + id} className="rounded-md border border-bh-border px-2.5 py-1 text-slate-300 hover:border-gold hover:text-gold-light">
            {label}
          </a>
        ))}
        <button type="button" onClick={onOpenLibrary} className="rounded-md border border-bh-border px-2.5 py-1 text-slate-300 hover:border-gold hover:text-gold-light">
          Open Pattern &amp; Settings Library →
        </button>
      </nav>

      {/* 1 — stages */}
      <Section
        id="dc-stages"
        title="How a room gets drawn — the stages"
        lead="Every room goes through the same four stages. The drawing is always plotted onto the scanned walls of the real model."
      >
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {STAGE_PLAIN_ORDER.map((key, i) => {
            const s = contract?.stages.find((x) => x.stage === key)
            return (
              <li key={key} className="rounded-xl border border-bh-border bg-bh-card p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-gold text-slate-950 text-xs font-bold flex items-center justify-center">{i + 1}</span>
                  <span className="text-sm font-semibold text-white leading-tight">
                    {s?.title ? s.title.replace(/^Stage \d+\s*[—-]\s*/, '') : key.replace(/^\d+_/, '').replace(/_/g, ' ')}
                  </span>
                </div>
                {s?.status && <Pill tone={STAGE_TONE[s.status] ?? 'amber'}>{human(s.status)}</Pill>}
                <p className="text-xs text-slate-400 leading-relaxed">{STAGE_PLAIN[key]}</p>
                {s && Object.keys(s.metrics).length > 0 && (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                    {Object.entries(s.metrics).map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-slate-400">{human(k)}</dt>
                        <dd className="text-slate-200 font-semibold tabular-nums">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {s && Object.keys(s.library).length > 0 && (
                  <dl className="grid grid-cols-3 gap-x-3 text-[11px]">
                    {Object.entries(s.library).map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-slate-400">{human(k)}</dt>
                        <dd className="text-slate-200 font-semibold tabular-nums">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {s && s.deliverables_per_room.length > 0 && (
                  <ul className="text-[11px] text-slate-300 space-y-0.5 list-disc pl-4">
                    {s.deliverables_per_room.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                )}
                {s && s.tools.length > 0 && <p className="text-[11px] text-slate-400">{s.tools.length} tools — see CAD engines below</p>}
              </li>
            )
          })}
        </ol>
        <div className="rounded-xl border border-bh-border bg-bh-black p-4">
          <h3 className="text-sm font-semibold text-slate-200 mb-2">What every room&apos;s sheet contains</h3>
          <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {SHEET_PANELS.map((p) => (
              <li key={p.n} className="flex gap-2">
                <span className="w-5 h-5 shrink-0 rounded border border-gold/50 text-gold-light text-[11px] flex items-center justify-center">{p.n}</span>
                <div>
                  <div className="text-xs font-semibold text-slate-200">{p.title}</div>
                  <div className="text-[11px] text-slate-400 leading-relaxed">{p.text}</div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      {/* 2 — draw plan */}
      <Section
        id="dc-plan"
        title="Draw every intent at once — the plan for this project"
        lead="Each drawing is made by one agent at a time with the best tool for that kind of room. Rooms that share a proven builder are drawn together by a single agent — all the closets at once, all the baths at once."
      >
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-white font-semibold text-lg tabular-nums">{plan.drawings}</span>
          <span className="text-slate-400">drawings</span>
          <span className="text-slate-400">·</span>
          <span className="text-white font-semibold text-lg tabular-nums">{plan.workers}</span>
          <span className="text-slate-400">agents, one drawing or one group each</span>
          {plan.skipped > 0 && <span className="text-slate-400">· {plan.skipped} rooms on the board are not drawn</span>}
          <Pill tone="outline" title="Nothing starts from this page. The plan is the small drawing contract; Blueprint's engine runs it.">
            plan only — nothing starts from here
          </Pill>
        </div>
        <ul className="grid gap-3 lg:grid-cols-2">
          {plan.batches.map((b) => (
            <li key={b.key} className="rounded-xl border border-bh-border bg-bh-card p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-white">{b.label}</span>
                {b.batched && <Pill tone="blue">grouped</Pill>}
              </div>
              <div className="text-[11px] text-slate-400">
                Engine: <span className="text-slate-300">{b.engine}</span>
              </div>
              <ul className="divide-y divide-bh-border/60">
                {b.rooms.map((r) => (
                  <li key={r.code} className="py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <button type="button" onClick={() => onOpenRoom(r.code)} className="font-semibold text-slate-200 hover:text-gold text-left" title="Open this room in the Room Studio">
                      {r.code} {r.name}
                    </button>
                    <span className="text-slate-400">
                      {r.plan.pattern ? (
                        <>
                          <span className="text-slate-400">pattern </span>
                          {r.plan.pattern}
                        </>
                      ) : (
                        <span className="text-amber-300">no pattern yet</span>
                      )}
                      {r.plan.settings && (
                        <>
                          <span className="text-slate-400"> · settings </span>
                          {r.plan.settings}
                        </>
                      )}
                    </span>
                    <Pill tone={TONE[r.plan.patternStatus]}>{PATTERN_STATUS_LABEL[r.plan.patternStatus]}</Pill>
                    {r.plan.upgrade && <Pill tone="violet">{r.plan.upgrade}</Pill>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        {plan.unbound.length > 0 && (
          <div className="rounded-xl border border-amber-900/70 bg-amber-950/25 p-4 text-xs text-amber-100/90 space-y-1">
            <div className="font-semibold">{plan.unbound.length} room{plan.unbound.length === 1 ? '' : 's'} with no pattern of their kind yet</div>
            <div>
              {plan.unbound.map((r) => `${r.code} ${r.name}`).join(' · ')}. Each gets its own agent and a one-off drawing; once one is drawn well it can become a shared pattern.
            </div>
          </div>
        )}
        {plan.drawings === 0 && <p className="text-sm text-slate-400">No rooms on this board are marked for drawings yet.</p>}
      </Section>

      {/* 3 — engines */}
      <Section id="dc-engines" title="The CAD engines — what each one is" lead="Blueprint's Python drawing tools, in the order a drawing meets them. A blocked tool never draws intent.">
        <div className="space-y-4">
          {engines.map((g) => (
            <div key={g.group} className="space-y-1.5">
              <h3 className={'text-xs font-semibold uppercase tracking-wider ' + (g.group === 'banned' ? 'text-red-300' : 'text-gold-light')}>{g.label}</h3>
              <ul className="grid gap-2 md:grid-cols-2">
                {g.engines.map((e) => (
                  <li key={e.id + e.file} className={'rounded-lg border p-3 ' + (e.group === 'banned' ? 'border-red-900/70 bg-red-950/20' : 'border-bh-border bg-bh-black')}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={'text-xs font-semibold ' + (e.group === 'banned' ? 'text-red-200' : 'text-slate-100')}>{e.name}</span>
                      {e.group === 'banned' && <Pill tone="red">blocked</Pill>}
                      <span className="font-mono text-[10px] text-slate-400 break-all">{e.file}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed mt-1">{e.role}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      {/* 4 — templates */}
      <Section
        id="dc-templates"
        title="The templates it draws from"
        lead="The canvas does not invent each room from scratch. It draws from saved templates: a wall pattern is a saved drawing recipe (shelving heights, cabinet stiles, stone coursing), and a settings file holds the numbers that vary per room. That is the “pictures it saves” — and every new pattern a room proves is added back to the library."
      >
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {stage2 && (
            <>
              <span>
                <span className="text-white font-semibold tabular-nums">{stage2.library.validated_patterns ?? '—'}</span>
                <span className="text-slate-400"> validated patterns</span>
              </span>
              <span>
                <span className="text-white font-semibold tabular-nums">{stage2.library.room_settings_count ?? '—'}</span>
                <span className="text-slate-400"> settings files</span>
              </span>
              <span>
                <span className="text-white font-semibold tabular-nums">{stage2.library.new_patterns_proving ?? '—'}</span>
                <span className="text-slate-400"> new patterns being proven</span>
              </span>
            </>
          )}
          <button type="button" onClick={onOpenLibrary} className="btn-secondary-sm">
            Browse the Pattern &amp; Settings Library →
          </button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-bh-border">
          <table className="w-full text-xs">
            <thead className="bg-bh-card text-slate-400 text-left">
              <tr>
                <th className="px-3 py-2 font-semibold">Room type</th>
                <th className="px-3 py-2 font-semibold">Pattern it draws from</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Engine</th>
                <th className="px-3 py-2 font-semibold">Drawn</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-bh-border/60">
              {Object.entries(ROOM_TYPE_PLANS).map(([role, p]) => (
                <tr key={role} className={p.patternStatus === 'none' ? 'text-slate-400' : undefined}>
                  <td className="px-3 py-1.5 text-slate-200">{roleLabel(role)}</td>
                  <td className="px-3 py-1.5 text-slate-300">{p.pattern || '—'}</td>
                  <td className="px-3 py-1.5">
                    <Pill tone={TONE[p.patternStatus]}>{PATTERN_STATUS_LABEL[p.patternStatus]}</Pill>
                  </td>
                  <td className="px-3 py-1.5 text-slate-400">{engineList(p.engine).length ? engineList(p.engine).join(' + ') : p.engine}</td>
                  <td className="px-3 py-1.5 text-slate-400">{p.discipline ? (DISCIPLINE_LABEL[p.discipline] ?? p.discipline) : 'one room at a time'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* 5 — gates and upgrades */}
      <Section id="dc-gates" title="Checks a sheet must pass, and the tools being improved" lead="A sheet only counts once it passes every check. When a room needs a detail no tool can draw yet, it is added here as a tool upgrade and proven on a real room.">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-bh-border bg-bh-card p-4 space-y-2">
            <div className="text-sm font-semibold text-slate-200">
              Checks <span className="text-slate-400 font-normal">{gates.length ? `${passed}/${gates.length} passing` : 'not loaded'}</span>
            </div>
            <ul className="space-y-1.5 text-xs">
              {gates.map((g) => (
                <li key={g.id} className="flex items-start gap-2">
                  <span className={g.pass ? 'text-emerald-400' : 'text-red-400'}>{g.pass ? '✓' : '✗'}</span>
                  <span className="text-slate-300">{g.label}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-bh-border bg-bh-card p-4 space-y-2">
            <div className="text-sm font-semibold text-slate-200">Tool upgrades</div>
            <ul className="space-y-2 text-xs">
              {contract?.tool_upgrade_backlog.map((u) => (
                <li key={u.id} className="flex items-start gap-2">
                  <Pill tone={u.status === 'queued_next' ? 'amber' : 'violet'}>{u.id}</Pill>
                  <div className="min-w-0">
                    <div className="text-slate-300 leading-relaxed">{u.feature}</div>
                    <div className="text-slate-400">
                      {human(u.status)} · <span className="font-mono text-[10px]">{u.target.replace(/^standards\/rooms\/patterns\/|^automation\//, '')}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {/* 6 — bindings */}
      <Section
        id="dc-bindings"
        title="Room bindings in the contract"
        lead={contract ? `The contract names ${contract.room_bindings.length} rooms of ${contract.project_code || 'its project'} individually: the exact pattern, settings and engine each is drawn with.` : 'The contract could not be loaded, so its room bindings are not shown.'}
      >
        {contract && contract.room_bindings.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-bh-border">
            <table className="w-full text-xs">
              <thead className="bg-bh-card text-slate-400 text-left">
                <tr>
                  <th className="px-3 py-2 font-semibold">Room</th>
                  <th className="px-3 py-2 font-semibold">Pattern</th>
                  <th className="px-3 py-2 font-semibold">Settings</th>
                  <th className="px-3 py-2 font-semibold">Engine</th>
                  <th className="px-3 py-2 font-semibold">Detail / upgrade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-bh-border/60">
                {contract.room_bindings.map((b: RoomBinding) => (
                  <tr key={b.room_id}>
                    <td className="px-3 py-1.5 text-slate-200 whitespace-nowrap">{b.room_label}</td>
                    <td className="px-3 py-1.5 text-slate-300">{b.pattern}</td>
                    <td className="px-3 py-1.5 text-slate-400">{b.settings}</td>
                    <td className="px-3 py-1.5 text-slate-400">{b.engine}</td>
                    <td className="px-3 py-1.5 text-slate-400">
                      {b.upgrade}
                      {/^NEW:/i.test(b.upgrade) && (
                        <span className="ml-2">
                          <Pill tone="violet">proving new pattern</Pill>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {contract && contract.proven_discipline_engines.length > 0 && (
          <div className="rounded-xl border border-bh-border bg-bh-black p-4 space-y-1.5 text-xs">
            <div className="text-sm font-semibold text-slate-200">Proven room-type builders</div>
            {contract.proven_discipline_engines.map((d: DisciplineEngine) => (
              <div key={d.discipline} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="text-slate-200 font-semibold">{DISCIPLINE_LABEL[d.discipline] ?? human(d.discipline)}</span>
                <span className="text-slate-400">proven on {d.proven_on}</span>
                <span className="font-mono text-[10px] text-slate-400 break-all">{d.engine_files.join(' · ')}</span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  )
}
