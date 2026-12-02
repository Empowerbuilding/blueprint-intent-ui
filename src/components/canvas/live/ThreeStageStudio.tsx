'use client'

import { useCallback, useEffect, useState } from 'react'
import { Pill } from '@/components/pill'

export type StageKey = 'A' | 'B' | 'C' | 'ALL'

export type StageMedia = {
  png: string
  svg: string
  hosted_png: string
  hosted_svg: string
  bytes: number
  sha256_16: string
}

export type CategoryItem = {
  id: string
  slug: string
  title: string
  stages: Record<'A' | 'B' | 'C', StageMedia>
  compare: StageMedia
}

export type FindingItem = {
  id: string
  level: 'hold' | 'confirm'
  text: string
  proposal: string
}

export type OnPageNote = {
  id: string
  note_ids: string[]
  view: string
  text: string
}

export type TranscriptCheck = {
  topic: string
  ref: string
  quote: string
  status: string
}

export type ThreeStageState = {
  schema: string
  version: string
  generated_utc: string
  reference: string
  project: string
  revit_writes: number
  client_pii: number
  stages: Record<
    'A' | 'B' | 'C',
    { label: string; long: string; color: string }
  >
  categories: CategoryItem[]
  interiors: Array<{ title: string; png: string }>
  on_page_notes: OnPageNote[]
  findings: FindingItem[]
  transcript_check: TranscriptCheck[]
  scan: {
    document: string
    text_notes_total: number
    text_collected: number
    leader_count_collected: number
    note: string
  }
}

export function ThreeStageStudio({
  onSwitchToRooms,
}: {
  onSwitchToRooms?: () => void
}) {
  const [data, setData] = useState<ThreeStageState | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [catIndex, setCatIndex] = useState<number>(0)
  const [mode, setMode] = useState<StageKey>('ALL')
  const [drawerTab, setDrawerTab] = useState<'findings' | 'notes' | 'transcript'>('findings')

  const fetchState = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/canvas/3stage_state', { cache: 'no-store' })
      if (!res.ok) {
        throw new Error(`State returned HTTP ${res.status}`)
      }
      const json = (await res.json()) as ThreeStageState
      setData(json)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchState()
  }, [fetchState])

  if (loading) {
    return (
      <div className="w-full py-12 text-center text-slate-400 text-sm">
        Loading 3-Stage Design Intent Studio data…
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="w-full py-8 px-4">
        <div className="card p-6 border-red-900/60 bg-red-950/20 max-w-lg space-y-3">
          <div className="text-red-300 font-semibold text-sm">Failed to load 3-Stage Studio</div>
          <p className="text-xs text-slate-400">{error || 'No data returned'}</p>
          <button className="btn-secondary text-xs" onClick={() => void fetchState()}>
            Retry
          </button>
        </div>
      </div>
    )
  }

  const activeCategory = data.categories[catIndex] || data.categories[0]

  const mediaToDisplay =
    mode === 'ALL'
      ? activeCategory.compare
      : activeCategory.stages[mode] || activeCategory.stages.A

  const displayUrl = mediaToDisplay.hosted_png || mediaToDisplay.png

  return (
    <div className="w-full space-y-4">
      {/* Header bar: Reference Benchmark vs Active Project */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 border-bh-border">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-bold text-white tracking-wide">3-Stage Intent Studio</span>
          <span className="px-2 py-0.5 rounded bg-blue-950/80 border border-blue-800 text-blue-300 text-xs font-mono">
            {data.reference}
          </span>
          <span className="text-slate-500 text-xs">vs</span>
          <span className="px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-800 text-emerald-300 text-xs font-mono">
            {data.project}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Pill tone="outline">Schema {data.schema}</Pill>
          <Pill tone="outline">revit writes: {data.revit_writes}</Pill>
        </div>
      </div>

      {/* Sheet Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-bh-border pb-3">
        {data.categories.map((cat, idx) => (
          <button
            key={cat.id}
            onClick={() => setCatIndex(idx)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors border ${
              idx === catIndex
                ? 'bg-gold text-slate-950 border-gold'
                : 'bg-bh-card text-slate-300 border-bh-border hover:border-gold/50'
            }`}
          >
            {cat.title}
          </button>
        ))}
        {onSwitchToRooms && (
          <button
            onClick={onSwitchToRooms}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-bh-card text-gold-light border border-gold/40 hover:bg-gold/10 transition-colors ml-auto"
          >
            06 Interior Suites (Room Boards →)
          </button>
        )}
      </div>

      {/* Mode Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-bh-card/80 p-3 rounded-xl border border-bh-border">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs uppercase tracking-wider text-slate-500 mr-1">Stage View:</span>
          <button
            onClick={() => setMode('A')}
            className={`px-3 py-1 text-xs font-medium rounded-md border transition-all ${
              mode === 'A'
                ? 'bg-[rgb(59,70,84)] text-white border-slate-400 font-bold'
                : 'bg-slate-900/60 text-slate-400 border-bh-border hover:text-white'
            }`}
          >
            A: Ref-D1 As-Produced
          </button>
          <button
            onClick={() => setMode('B')}
            className={`px-3 py-1 text-xs font-medium rounded-md border transition-all ${
              mode === 'B'
                ? 'bg-[rgb(11,92,171)] text-white border-blue-400 font-bold'
                : 'bg-slate-900/60 text-slate-400 border-bh-border hover:text-white'
            }`}
          >
            B: Ref-D1 Upstream Intent
          </button>
          <button
            onClick={() => setMode('C')}
            className={`px-3 py-1 text-xs font-medium rounded-md border transition-all ${
              mode === 'C'
                ? 'bg-[rgb(18,104,58)] text-white border-emerald-400 font-bold'
                : 'bg-slate-900/60 text-slate-400 border-bh-border hover:text-white'
            }`}
          >
            C: Project S-26 Proposed Intent
          </button>
          <button
            onClick={() => setMode('ALL')}
            className={`px-3 py-1 text-xs font-medium rounded-md border transition-all ${
              mode === 'ALL'
                ? 'bg-gold text-slate-950 border-gold font-bold'
                : 'bg-slate-900/60 text-slate-400 border-bh-border hover:text-white'
            }`}
          >
            Compare All Three (3-Up)
          </button>
        </div>

        {mediaToDisplay.hosted_svg && (
          <a
            href={mediaToDisplay.hosted_svg}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-gold hover:underline flex items-center gap-1"
          >
            Open Vector SVG ↗
          </a>
        )}
      </div>

      {/* Main Studio Workspace Grid */}
      <div className="grid gap-4 lg:grid-cols-[1fr_360px] items-start">
        {/* Left: View Surface */}
        <div className="card p-3 bg-slate-950/80 border-bh-border min-h-[500px] flex flex-col justify-center items-center relative overflow-hidden group">
          <div className="w-full text-xs text-slate-400 mb-2 flex justify-between items-center px-2">
            <span className="font-semibold text-white">
              {mode === 'ALL'
                ? `3-Stage Board — ${activeCategory.title}`
                : `${data.stages[mode as 'A' | 'B' | 'C']?.label || mode} — ${activeCategory.title}`}
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              {(mediaToDisplay.bytes / 1024).toFixed(0)} KB
            </span>
          </div>

          <a
            href={displayUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Click to view full resolution image"
            className="block w-full text-center"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={displayUrl}
              alt={activeCategory.title}
              className="max-h-[75vh] w-auto mx-auto object-contain rounded border border-bh-border/40 shadow-2xl transition-transform duration-200 group-hover:scale-[1.005]"
            />
          </a>
        </div>

        {/* Right Drawer / Inspector Panel */}
        <div className="card p-4 space-y-4 border-bh-border bg-bh-card/90">
          {/* Drawer Tabs */}
          <div className="flex border-b border-bh-border pb-2 gap-2">
            <button
              onClick={() => setDrawerTab('findings')}
              className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                drawerTab === 'findings'
                  ? 'bg-red-950/70 text-red-300 border border-red-800'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Findings ({data.findings.length})
            </button>
            <button
              onClick={() => setDrawerTab('notes')}
              className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                drawerTab === 'notes'
                  ? 'bg-blue-950/70 text-blue-300 border border-blue-800'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Model Notes ({data.on_page_notes.length})
            </button>
            <button
              onClick={() => setDrawerTab('transcript')}
              className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                drawerTab === 'transcript'
                  ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Transcript ({data.transcript_check.length})
            </button>
          </div>

          {/* Drawer Content */}
          <div className="max-h-[60vh] overflow-y-auto space-y-3 pr-1 text-xs">
            {drawerTab === 'findings' && (
              <div className="space-y-3">
                <div className="text-[11px] text-slate-400 leading-relaxed">
                  Gate findings flagged on proposed intent (HOLD = unreviewed / blocked from build):
                </div>
                {data.findings.map((f) => (
                  <div
                    key={f.id}
                    className={`p-3 rounded-lg border ${
                      f.level === 'hold'
                        ? 'bg-red-950/30 border-red-900/80 text-red-200'
                        : 'bg-amber-950/30 border-amber-900/80 text-amber-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-black/40">
                        {f.level}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">{f.id}</span>
                    </div>
                    <p className="font-medium leading-normal mb-1">{f.text}</p>
                    <p className="text-[11px] opacity-80 italic">Proposal: {f.proposal}</p>
                  </div>
                ))}
              </div>
            )}

            {drawerTab === 'notes' && (
              <div className="space-y-3">
                <div className="text-[11px] text-slate-400 leading-relaxed">
                  Verbatim notes collected from model views (Doc: {data.scan.document}):
                </div>
                {data.on_page_notes.map((n) => (
                  <div key={n.id} className="p-3 rounded-lg bg-slate-900/80 border border-bh-border">
                    <div className="flex items-center justify-between gap-2 mb-1 text-slate-400 font-mono text-[10px]">
                      <span>{n.view}</span>
                      <span>{n.note_ids.join(', ')}</span>
                    </div>
                    <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">{n.text}</p>
                  </div>
                ))}
              </div>
            )}

            {drawerTab === 'transcript' && (
              <div className="space-y-3">
                <div className="text-[11px] text-slate-400 leading-relaxed">
                  Dated transcript evidence cross-checks:
                </div>
                {data.transcript_check.map((t, i) => (
                  <div key={i} className="p-3 rounded-lg bg-slate-900/80 border border-bh-border space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{t.topic}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono">
                        {t.status}
                      </span>
                    </div>
                    <div className="text-[10px] text-gold font-mono">{t.ref}</div>
                    <blockquote className="text-slate-300 italic border-l-2 border-slate-700 pl-2 py-0.5">
                      “{t.quote}”
                    </blockquote>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer / Known Limits Note */}
      <div className="card p-4 bg-slate-900/40 border-bh-border text-xs text-slate-400 space-y-1">
        <div className="font-semibold text-slate-300">Runbook &amp; Gate Scan Notes:</div>
        <p className="leading-relaxed">{data.scan.note}</p>
        <div className="text-[11px] text-slate-500 pt-1">
          Collected {data.scan.text_collected} text notes ({data.scan.text_notes_total} total in model view set). Generated {data.generated_utc}.
        </div>
      </div>
    </div>
  )
}
