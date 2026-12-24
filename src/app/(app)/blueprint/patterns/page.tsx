export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engineState } from '@/lib/canvas/engine'
import { BlueprintHeader } from '@/components/blueprint-header'
import { Pill } from '@/components/pill'
import { loadLessons } from '@/lib/lessons'
import { redirect } from 'next/navigation'

// BLUEPRINT · PATTERNS — the drawing stencils behind every 2D intent PNG, live from the
// canvas engine's own registry (GET /api/state → library). Every card here is the actual
// deterministic render the engine produces from that stencil: settings keys → pattern rules
// (wall_pattern/1) → vector geometry → matplotlib PNG. Zero AI image generation in this chain.
// The engine owns the truth; this page never guesses. If the engine is offline, say so.

type TunableSetting = {
  key: string
  value: number | string
  min?: number
  max?: number
  step?: number
  unit?: string
}

type PatternEntry = {
  id: string
  name: string
  type: string
  settingsType: string
  title: string
  description: string
  status: string
  mode: string
  imageFile: string
  wallWidthIn: number
  ceilingIn: number
  referencedKeysCount: number
  tunableSettings: TunableSetting[]
}

type Library = {
  patternCount: number
  roomSettingsFileCount: number
  totalSettingsKeys: number
  primitiveCount: number
  patterns: PatternEntry[]
}

const STATUS_TONE: Record<string, 'green' | 'amber' | 'neutral' | 'blue'> = {
  CONVERTED: 'green',
  DRAFT: 'amber',
  PENDING: 'neutral',
}

const statusTone = (s: string) => STATUS_TONE[String(s || '').toUpperCase()] || 'blue'

const fmtIn = (n: number | undefined) => {
  const v = Number(n || 0)
  return Math.round(v) + '"'
}

export default async function PatternsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const lessons = await loadLessons(supabase)
  const toAccept = lessons.filter((l) => l.status === 'proposed').length

  const state = await engineState()
  const lib = (state.ok ? (state.data as { library?: Library }).library : null) || null

  return (
    <main>
      <BlueprintHeader active="patterns" toAccept={toAccept} />
      <div className="app-container py-8 space-y-6">
        {!state.ok ? (
          <section className="card p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-white">Canvas engine offline — pattern registry unavailable.</p>
            <p className="text-sm text-slate-400">
              This page reads the registry live from Blueprint&apos;s engine (:8787) and renders nothing from a stale
              copy. {state.error}
            </p>
          </section>
        ) : !lib || !Array.isArray(lib.patterns) ? (
          <section className="card p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-white">Engine is up but its state carries no pattern library.</p>
            <p className="text-sm text-slate-400">
              The engine contract says state → library → patterns; if that changes shape, this page says so instead of
              drawing blanks.
            </p>
          </section>
        ) : (
          <>
            {/* the whole drawing vocabulary at a glance */}
            <section className="card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs uppercase tracking-wide text-slate-400">Drawing vocabulary · live from the engine</span>
                <span className="text-xs text-slate-400">
                  {lib.patternCount} patterns · {lib.totalSettingsKeys} settings keys · {lib.primitiveCount} primitives ·{' '}
                  {lib.roomSettingsFileCount} settings files
                </span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">
                Every 2D intent PNG is one of these stencils evaluated against the room&apos;s intent keys — deterministic
                Python geometry, no AI image-gen anywhere in the chain. Library cards below are the engine&apos;s own
                renders. <span className="text-slate-400">CONVERTED</span> = proven on a real room;{' '}
                <span className="text-slate-400">DRAFT</span> = drawn but not yet proven;{' '}
                <span className="text-slate-400">PENDING</span> = awaiting review.
              </p>
            </section>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {lib.patterns.map((p) => (
                <article key={p.id} className="card p-4 space-y-3 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{p.title || p.name || p.id}</span>
                    <Pill tone={statusTone(p.status)}>{String(p.status || '?').toLowerCase()}</Pill>
                  </div>
                  <div className="flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-slate-400">
                    <span className="font-mono">{p.id}</span>
                    <span>· {p.type}</span>
                    <span>· {p.mode}</span>
                    <span>
                      · wall {fmtIn(p.wallWidthIn)} × {fmtIn(p.ceilingIn)}
                    </span>
                    <span>· {p.referencedKeysCount} keys</span>
                  </div>
                  {p.imageFile ? (
                    // the engine's own render of this stencil — session-gated binary passthrough
                    <img
                      src={'/api/canvas/sheets/' + p.imageFile}
                      alt={'Library card for ' + (p.title || p.id)}
                      className="w-full rounded-lg border border-bh-border bg-bh-card"
                    />
                  ) : null}
                  {p.description ? <p className="text-xs text-slate-400 leading-relaxed">{p.description}</p> : null}
                  {Array.isArray(p.tunableSettings) && p.tunableSettings.length > 0 ? (
                    <details className="text-xs">
                      <summary className="cursor-pointer text-slate-400 hover:text-slate-300">
                        {p.tunableSettings.length} tunable settings (settings file: {p.settingsType})
                      </summary>
                      <ul className="mt-2 space-y-1 max-h-56 overflow-y-auto pr-1">
                        {p.tunableSettings.map((s) => (
                          <li key={s.key} className="flex justify-between gap-2 border-b border-bh-border/40 pb-1">
                            <span className="font-mono text-slate-400 truncate">{s.key}</span>
                            <span className="text-slate-300 whitespace-nowrap">
                              {String(s.value)}
                              {s.unit ? <span className="text-slate-400">{s.unit}</span> : null}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
