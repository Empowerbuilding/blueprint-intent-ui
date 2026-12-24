'use client'

import { useState } from 'react'
import { isRoomInEmission } from '@/lib/contract-selection'

export type PinnedStandardDetail = {
  slug: string
  version: number
  title?: string
  active?: boolean
}

type Props = {
  processKey: string
  processTitle: string
  processStatus: string
  pinnedStandards: PinnedStandardDetail[]
  workItemsCount: number
  v2Errors: string[]
  v2Contract: Record<string, unknown> | null
  intentJson: Record<string, unknown> | null
  briefMd: string | null
  version: number
  emittedAt?: string | null
}

export function ContractInspector({
  processKey,
  processTitle,
  processStatus,
  pinnedStandards,
  workItemsCount,
  v2Errors,
  v2Contract,
  intentJson,
  briefMd,
  version,
  emittedAt,
}: Props) {
  const [tab, setTab] = useState<'standards' | 'work_items' | 'intent_json' | 'v2_json' | 'brief'>('standards')
  const [copied, setCopied] = useState<string | null>(null)

  const isLive = processStatus === 'live'
  const allStandardsActive = pinnedStandards.every((s) => s.active !== false && s.version > 0)
  const v2Ready = v2Errors.length === 0
  // what this badge checks: the process is live and every pinned standard is in the library. The
  // compiler is Blueprint's and runs elsewhere, so nothing here can say it is ready (work order 14 Dec 2026).
  const isPreflightVerified = isLive && allStandardsActive

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text)
    setCopied(label)
    setTimeout(() => setCopied(null), 2000)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const workItems = (() => {
    if (!v2Contract) return []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (Array.isArray((v2Contract as any).work_items)) return (v2Contract as any).work_items
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const out: any[] = []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const w of ((v2Contract as any).house?.work_items as any[]) || []) out.push({ ...w, role: w.role || 'house' })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const w of ((v2Contract as any).site?.work_items as any[]) || []) out.push({ ...w, role: w.role || 'site' })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mep = (v2Contract as any).mep
    if (mep && typeof mep === 'object') {
      for (const [trade, blk] of Object.entries(mep)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        for (const w of ((blk as any)?.work_items as any[]) || []) out.push({ ...w, role: w.role || trade })
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const r of ((v2Contract as any).rooms as any[]) || []) {
      if (!r || !isRoomInEmission(v2Contract, r)) continue
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const w of (r.work_items as any[]) || []) out.push({ ...w, role: w.role || r.role || r.section_code })
    }
    return out
  })()
  // Group work items by role/phase
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const itemsByRole: Record<string, any[]> = workItems.reduce((acc: Record<string, any[]>, item: any) => {
    const role = item.role || 'house'
    if (!acc[role]) acc[role] = []
    acc[role].push(item)
    return acc
  }, {} as Record<string, any[]>)

  return (
    <section className="card p-5 space-y-4 border-bh-border/80 bg-bh-card/40">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-bh-border/60">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-wide text-slate-400 font-mono">Contract Inspector</span>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-gold-light">
              v{version}
            </span>
            {emittedAt && (
              <span className="text-[11px] font-mono text-slate-400">
                Emitted: {emittedAt}
              </span>
            )}
          </div>
          <h3 className="text-base font-semibold text-white mt-0.5">
            Compiler Pre-Flight &amp; Work Order Verification — {processTitle}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {isPreflightVerified ? (
            <span className="pill pill-green flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
              ✓ Process live · pinned standards in the library
            </span>
          ) : (
            <span className="pill pill-red flex items-center gap-1.5 font-medium">
              ⚠ Process not live, or a pinned standard is missing
            </span>
          )}
        </div>
      </div>

      {/* Verification Checklist Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs">
        <div className={`p-2.5 rounded-lg border ${isLive ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-amber-900/50 bg-amber-950/20 text-amber-300'}`}>
          <div className="font-semibold flex items-center gap-1">
            <span>{isLive ? '✓' : '⚠'}</span> Process Status
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 font-mono">{processKey} ({processStatus})</div>
        </div>

        <div className={`p-2.5 rounded-lg border ${allStandardsActive ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-red-900/50 bg-red-950/20 text-red-300'}`}>
          <div className="font-semibold flex items-center gap-1">
            <span>{allStandardsActive ? '✓' : '✗'}</span> Pinned Standards
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 font-mono">{pinnedStandards.length} standards active</div>
        </div>

        <div className={`p-2.5 rounded-lg border ${v2Ready ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-300' : 'border-amber-900/50 bg-amber-950/20 text-amber-300'}`}>
          <div className="font-semibold flex items-center gap-1">
            <span>{v2Ready ? '✓' : '⚠'}</span> Typed Work Items (v2)
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 font-mono">{workItemsCount} work items ready</div>
        </div>

        <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/40 text-slate-300">
          <div className="font-semibold flex items-center gap-1">
            <span>ℹ</span> Worker Model
          </div>
          <div className="text-[11px] text-gold-light mt-0.5 font-mono truncate">claude-fable-5-2</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-bh-border/40 pb-2">
        <button
          type="button"
          onClick={() => setTab('standards')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
            tab === 'standards' ? 'bg-gold/20 text-gold-light border border-gold/40' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          Pinned Standards ({pinnedStandards.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('work_items')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
            tab === 'work_items' ? 'bg-gold/20 text-gold-light border border-gold/40' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          Work Items ({workItemsCount})
        </button>

        <button
          type="button"
          onClick={() => setTab('intent_json')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
            tab === 'intent_json' ? 'bg-gold/20 text-gold-light border border-gold/40' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          Contract JSON (v1)
        </button>

        <button
          type="button"
          onClick={() => setTab('v2_json')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
            tab === 'v2_json' ? 'bg-gold/20 text-gold-light border border-gold/40' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          Typed Contract (v2)
        </button>

        {briefMd && (
          <button
            type="button"
            onClick={() => setTab('brief')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              tab === 'brief' ? 'bg-gold/20 text-gold-light border border-gold/40' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            BRIEF.md Preview
          </button>
        )}
      </div>

      {/* Tab Panels */}
      {tab === 'standards' && (
        <div className="space-y-2">
          <div className="text-xs text-slate-400">
            Standards pinned for this package at lock time:
          </div>
          {pinnedStandards.length === 0 ? (
            <div className="text-xs text-slate-400 italic p-3 rounded bg-slate-900/50">No pinned standards for this selection.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {pinnedStandards.map((std) => (
                <div key={std.slug} className="p-2.5 rounded-md border border-bh-border/60 bg-slate-900/40 text-xs flex items-center justify-between">
                  <div className="min-w-0 pr-2">
                    <div className="font-mono font-medium text-white truncate">{std.slug}</div>
                    {std.title && <div className="text-[11px] text-slate-400 truncate">{std.title}</div>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-gold-light">
                      v{std.version}
                    </span>
                    <span className={`h-2 w-2 rounded-full ${std.active !== false ? 'bg-emerald-400' : 'bg-red-400'}`} title={std.active !== false ? 'Active in library' : 'Inactive'}></span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'work_items' && (
        <div className="space-y-3">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>{workItemsCount} executable work items generated for Revit workers:</span>
            {v2Errors.length > 0 && <span className="text-amber-400 font-medium">⚠ {v2Errors.length} schema warnings</span>}
          </div>

          {Object.keys(itemsByRole).length === 0 ? (
            <div className="text-xs text-slate-400 italic p-3 rounded bg-slate-900/50">No work items generated yet.</div>
          ) : (
            Object.entries(itemsByRole).map(([role, items]) => (
              <div key={role} className="space-y-1.5">
                <div className="text-xs font-mono font-semibold text-gold-light uppercase tracking-wider">
                  Role / Scope: {role} ({items.length} items)
                </div>
                <div className="space-y-1">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {items.map((item: any, idx: number) => (
                    <div key={idx} className="p-2 rounded bg-slate-900/60 border border-bh-border/40 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono text-slate-200">
                        <span className="text-slate-400 font-sans mr-2">[{item.kind}]</span>
                        {item.family || item.label || 'Work Item'}
                      </div>
                      {item.target_view && (
                        <div className="text-[11px] font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                          View: {item.target_view}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'intent_json' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Raw `intent.json` payload (v1 Contract):</span>
            {intentJson && (
              <button
                type="button"
                onClick={() => copyToClipboard(JSON.stringify(intentJson, null, 2), 'v1')}
                className="text-xs text-gold-light hover:underline"
              >
                {copied === 'v1' ? 'Copied ✓' : 'Copy JSON'}
              </button>
            )}
          </div>
          <pre className="p-3 rounded-md bg-slate-950 border border-bh-border text-[11px] font-mono text-emerald-400/90 overflow-x-auto max-h-80">
            {intentJson ? JSON.stringify(intentJson, null, 2) : '// No intent.json available yet'}
          </pre>
        </div>
      )}

      {tab === 'v2_json' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Typed Contract (`schema=2`) JSON payload:</span>
            {v2Contract && (
              <button
                type="button"
                onClick={() => copyToClipboard(JSON.stringify(v2Contract, null, 2), 'v2')}
                className="text-xs text-gold-light hover:underline"
              >
                {copied === 'v2' ? 'Copied ✓' : 'Copy JSON'}
              </button>
            )}
          </div>
          <pre className="p-3 rounded-md bg-slate-950 border border-bh-border text-[11px] font-mono text-gold-light/90 overflow-x-auto max-h-80">
            {v2Contract ? JSON.stringify(v2Contract, null, 2) : '// No contract v2 payload available yet'}
          </pre>
        </div>
      )}

      {tab === 'brief' && briefMd && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">`BRIEF.md` Markdown authorization document:</span>
            <button
              type="button"
              onClick={() => copyToClipboard(briefMd, 'brief')}
              className="text-xs text-gold-light hover:underline"
            >
              {copied === 'brief' ? 'Copied ✓' : 'Copy Markdown'}
            </button>
          </div>
          <pre className="p-3 rounded-md bg-slate-950 border border-bh-border text-[11px] font-mono text-slate-300 overflow-x-auto max-h-80 whitespace-pre-wrap">
            {briefMd}
          </pre>
        </div>
      )}
    </section>
  )
}
