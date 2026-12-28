'use client'

// Right-pane palette (with Hallway drawer tool & draggable room bubbles), Concept Readiness Checklist,
// brief, mandatory roof pitch, Update Plan / Make Concept buttons & change ledger.

import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  PALETTE_ROOM_CHIPS,
  computeLivingAreaSummary,
  evaluateConceptReadiness,
  type PaletteRoomChip,
} from '@/lib/concept-bubbles/model'
import {
  STYLE_WORD_OPTIONS,
  VALID_FRAMES,
  VALID_ROOF_TYPES,
  type BubbleRefusal,
  type BubbleRoomKind,
  type BubbleRoofType,
  type CardinalSide,
  type CompileChangeEntry,
  type ConceptBubblesDocV1,
} from '@/lib/concept-bubbles/types'

export const PALETTE_DRAG_MIME = 'application/x-blueprint-room-bubble'

export interface BubblePaletteAndBriefProps {
  doc: ConceptBubblesDocV1
  activeStorey: 'L1' | 'L2'
  busyAction: 'save' | 'update' | 'make' | 'poll' | null
  renderJobStatus?: string | null
  refusals: readonly BubbleRefusal[]
  changes: readonly CompileChangeEntry[]
  lastVersion?: string | null
  locked?: boolean
  hallwayToolActive?: boolean
  onToggleHallwayTool?: () => void
  onStartPaletteDrag?: (chip: PaletteRoomChip) => void
  onEndPaletteDrag?: () => void
  onUpdateDoc: (next: ConceptBubblesDocV1) => void
  onSetStoreys: (storeys: 1 | 2) => void
  onAddExtraBubble: (item: { label: string; kind: BubbleRoomKind; area_sf: number }) => void
  onAddPatioLabel: (side: CardinalSide) => void
  onSaveDraft: () => void
  onUpdatePlan: () => void
  onMakeConceptAndRenders: () => void
}

export function BubblePaletteAndBrief({
  doc,
  activeStorey,
  busyAction,
  renderJobStatus,
  refusals,
  changes,
  lastVersion,
  locked = false,
  hallwayToolActive = false,
  onToggleHallwayTool,
  onStartPaletteDrag,
  onEndPaletteDrag,
  onUpdateDoc,
  onSetStoreys,
  onAddExtraBubble,
  onAddPatioLabel,
  onSaveDraft,
  onUpdatePlan,
  onMakeConceptAndRenders,
}: BubblePaletteAndBriefProps) {
  const area = computeLivingAreaSummary(doc)
  const readiness = evaluateConceptReadiness(doc, refusals)
  const mainRoof = doc.roof[0] ?? {
    id: 'roof_main',
    storey: doc.brief.storeys >= 2 ? 'L2' : 'L1',
    type: 'gable',
    ridge_axis: 'X' as const,
    pitch_in_12: 6.0,
    overhang_ft: 1.5,
    heel_offset_ft: 0.5,
  }
  const l1Storey = doc.storeys.find((s) => s.id === 'L1') ?? {
    id: 'L1',
    revit_level: 'Level 1.0',
    elevation_ft: 0,
    plate_height_ft: 11,
  }
  const l2Storey = doc.storeys.find((s) => s.id === 'L2')
  const isBusy = busyAction !== null
  const canCompileConcept = readiness.ready && !locked && !isBusy
  const hasAnyRoom = doc.bubbles.length > 0 || doc.unplaced_baths.length > 0

  const handleChipPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, chip: PaletteRoomChip) => {
    if (locked || isBusy) return
    if (typeof e.button === 'number' && e.button !== 0) return
    onStartPaletteDrag?.(chip)
  }

  return (
    <aside
      className="flex flex-col gap-3 rounded-xl border border-bh-border bg-bh-card p-3 overflow-y-auto text-xs"
      data-testid="bubble-palette-and-brief"
    >
      {/* Primary Actions: Update Plan & Make Concept and Renders + Readiness Checklist */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-[0.18em] text-gold-light font-semibold">
            Concept Compilation
          </span>
          {lastVersion && (
            <span className="rounded bg-emerald-950/70 border border-emerald-700/60 px-2 py-0.5 text-[10px] text-emerald-300 font-mono">
              Packed {lastVersion}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={!canCompileConcept}
          onClick={() => {
            if (!canCompileConcept) return
            onUpdatePlan()
          }}
          data-testid="btn-update-plan"
          className="btn-secondary w-full py-2 text-xs font-semibold flex items-center justify-center gap-1.5 border-gold/60 text-gold-light hover:border-gold disabled:opacity-50"
        >
          {busyAction === 'update' ? 'Updating Plan…' : 'Update Plan'}
          <span className="text-[10px] text-slate-400 font-normal">(Free, ~1s)</span>
        </button>

        <button
          type="button"
          disabled={!canCompileConcept}
          onClick={() => {
            if (!canCompileConcept) return
            onMakeConceptAndRenders()
          }}
          data-testid="btn-make-concept-renders"
          className="btn-primary w-full py-2 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {busyAction === 'make' || busyAction === 'poll'
            ? `Making Concept & Renders (${renderJobStatus || 'running'})…`
            : 'Make Concept and Renders'}
        </button>

        {/* Point 5: Checklist showing tick or cross for every engine requirement */}
        <div
          data-testid="concept-readiness-checklist"
          data-ready={readiness.ready ? 'true' : 'false'}
          className={`rounded-lg border p-2.5 flex flex-col gap-1 ${
            readiness.ready
              ? 'border-emerald-700/60 bg-emerald-950/25'
              : 'border-amber-600/55 bg-slate-950/70'
          }`}
        >
          <div className="text-[10px] uppercase tracking-[0.14em] font-semibold text-slate-300 flex items-center justify-between">
            <span>{readiness.ready ? 'Ready to make concept' : 'Needed to make concept'}</span>
            <span className={readiness.ready ? 'text-emerald-300' : 'text-amber-300'}>
              {readiness.items.filter((i) => i.ok).length}/{readiness.items.length}
            </span>
          </div>
          {readiness.items.map((item) => (
            <div
              key={item.key}
              data-testid={`readiness-item-${item.key}`}
              data-ok={item.ok ? 'true' : 'false'}
              className={`flex items-start gap-1.5 text-[11px] leading-snug ${
                item.ok ? 'text-emerald-200' : 'text-rose-200'
              }`}
            >
              <span className="font-bold shrink-0">{item.ok ? '✓' : '✗'}</span>
              <span>{item.label}</span>
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={locked || isBusy}
          onClick={onSaveDraft}
          data-testid="btn-save-bubbles-draft"
          className="rounded-lg border border-bh-border bg-bh-black py-1.5 text-[11px] text-slate-300 hover:text-white disabled:opacity-50"
        >
          {busyAction === 'save'
            ? 'Saving Draft…'
            : hasAnyRoom
              ? 'Save Bubbles Draft ($0)'
              : 'Keep Outline in Browser (saves from 1st room)'}
        </button>
      </div>

      {/* Refusals list with clear plain-English sentence */}
      {refusals.length > 0 && (
        <div
          className="shrink-0 rounded-lg border border-rose-500/70 bg-rose-950/50 p-2.5 flex flex-col gap-1.5"
          data-testid="bubbles-refusal-card"
        >
          <div className="text-[11px] font-semibold text-rose-300">
            Action Needed Before Squaring ({refusals.length})
          </div>
          {refusals.map((ref, idx) => (
            <div key={`${ref.code}-${idx}`} className="text-[11px] text-rose-100 leading-snug">
              • {ref.message}
            </div>
          ))}
        </div>
      )}

      {/* List of changes after Update Plan / Make Concept */}
      {changes.length > 0 && (
        <div
          className="shrink-0 rounded-lg border border-emerald-700/60 bg-emerald-950/25 p-2.5 flex flex-col gap-1.5 max-h-48 overflow-y-auto"
          data-testid="bubbles-change-ledger"
        >
          <div className="text-[11px] font-semibold text-emerald-300">
            Plan Changes ({changes.length})
          </div>
          {changes.map((ch, idx) => {
            const sign = ch.delta_sf > 0 ? '+' : ''
            return (
              <div
                key={`${ch.room_id || ch.name}-${idx}`}
                className="flex items-center justify-between gap-2 text-[11px] border-b border-emerald-900/40 pb-1 last:border-0 last:pb-0"
              >
                <span className="text-slate-200 truncate" title={ch.summary || ch.name}>
                  {ch.name}
                  <span className="text-[10px] text-slate-400">
                    {' '}
                    ({String(ch.kind ?? ch.change ?? 'updated').replace(/_/g, ' ')})
                  </span>
                </span>
                <span className="font-mono text-[10px] text-emerald-300 shrink-0 tabular-nums">
                  {ch.before_sf != null ? `${ch.before_sf}→${ch.after_sf} SF` : `${ch.after_sf} SF`}
                  {ch.delta_sf !== 0 ? ` (${sign}${ch.delta_sf})` : ''}
                </span>
              </div>
            )
          })}
        </div>
      )}

      {/* Point 3 & 4: Hallway Drawer Tool + Draggable Room Palette + Patio Side Labels */}
      <div className="border-t border-bh-border pt-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] uppercase tracking-[0.18em] text-slate-400">
            Hallway &amp; Rooms ({activeStorey})
          </span>
          <button
            type="button"
            disabled={locked || isBusy}
            aria-pressed={hallwayToolActive}
            onClick={() => {
              if (onToggleHallwayTool) {
                onToggleHallwayTool()
              } else {
                onAddExtraBubble({ label: 'Hallway', kind: 'hall', area_sf: 68 })
              }
            }}
            data-testid="btn-hallway-tool"
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              hallwayToolActive
                ? 'border-amber-400 bg-amber-400 text-slate-950'
                : 'border-amber-500/60 bg-amber-950/40 text-amber-200 hover:border-amber-400'
            }`}
          >
            {hallwayToolActive ? 'Drawing Hallway (4 ft)…' : 'Hallway'}
          </button>
        </div>

        <div className="text-[10px] text-slate-400">
          {hallwayToolActive
            ? 'Drag on the map to draw a 4 ft wide hallway (direction and length follow your drag).'
            : 'Drag any room onto the house outline (or click to add):'}
        </div>

        <div className="flex flex-wrap gap-1.5" data-testid="palette-room-chips">
          {PALETTE_ROOM_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={locked || isBusy}
              onPointerDown={(e) => handleChipPointerDown(e, chip)}
              onClick={() => {
                onEndPaletteDrag?.()
                onAddExtraBubble(chip)
              }}
              data-testid={`palette-add-${chip.kind}`}
              data-room-kind={chip.kind}
              data-area-sf={chip.area_sf}
              style={{ touchAction: 'none' }}
              className="rounded-md border border-bh-border bg-bh-black px-2 py-1 text-[11px] text-slate-200 hover:border-gold/60 hover:text-gold-light cursor-grab active:cursor-grabbing select-none"
            >
              + {chip.label}
            </button>
          ))}
          <button
            type="button"
            disabled={locked || isBusy}
            onPointerDown={(e) => handleChipPointerDown(e, { label: 'Hallway', kind: 'hall', area_sf: 68 })}
            onClick={() => {
              onEndPaletteDrag?.()
              onAddExtraBubble({ label: 'Hallway', kind: 'hall', area_sf: 68 })
            }}
            data-testid="palette-add-hall"
            data-room-kind="hall"
            data-area-sf={68}
            style={{ touchAction: 'none' }}
            className="rounded-md border border-amber-500/40 bg-bh-black px-2 py-1 text-[11px] text-amber-200 hover:border-amber-400 cursor-grab active:cursor-grabbing select-none"
          >
            + Hallway
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap pt-1">
          <span className="text-[11px] text-slate-400">+ Patio Side:</span>
          {(['N', 'S', 'E', 'W'] as const).map((side) => (
            <button
              key={side}
              type="button"
              disabled={locked || isBusy}
              onClick={() => onAddPatioLabel(side)}
              data-testid={`palette-add-patio-${side}`}
              className="rounded border border-bh-border bg-bh-black px-2 py-0.5 text-[11px] text-slate-300 hover:border-gold/60"
            >
              {side} Patio
            </button>
          ))}
        </div>
      </div>

      {/* P6: Living Area Delta Readout */}
      <div
        className={`rounded-lg border p-2.5 flex flex-col gap-1.5 ${
          area.withinFivePct
            ? 'border-emerald-800/70 bg-emerald-950/20'
            : 'border-amber-600/70 bg-amber-950/25'
        }`}
        data-testid="living-area-delta-badge"
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-200">Conditioned Living SF</span>
          <span className="font-mono text-xs font-bold text-gold-light tabular-nums">
            {area.totalLivingSf.toLocaleString()} SF
          </span>
        </div>
        <div className="text-[10px] text-slate-400 flex items-center justify-between">
          <span>
            Bubbles {area.conditionedBubblesSf}
            {area.unplacedBathsSf > 0 ? ` + Tray ${area.unplacedBathsSf}` : ''}
            {area.autoGuestClosetsSf > 0 ? ` + ${area.autoGuestClosetCount} Auto Closets (${area.autoGuestClosetsSf})` : ''}
          </span>
          <span className={area.withinFivePct ? 'text-emerald-300' : 'text-amber-300'}>
            {area.deltaSf >= 0 ? '+' : ''}
            {area.deltaSf} SF ({area.deltaPct >= 0 ? '+' : ''}
            {area.deltaPct.toFixed(1)}%)
          </span>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <label className="text-[11px] text-slate-400 flex-1">Asked Target SF</label>
          <input
            type="number"
            min={300}
            max={20000}
            step={25}
            disabled={locked}
            value={Math.round(doc.brief.target_living_sf)}
            onChange={(e) =>
              onUpdateDoc({
                ...doc,
                brief: {
                  ...doc.brief,
                  target_living_sf: Math.max(300, Number(e.target.value) || 0),
                  target_living_sf_locked: true,
                },
              })
            }
            data-testid="brief-target-sf-input"
            className="w-24 rounded border border-bh-border bg-bh-black px-2 py-1 text-right font-mono text-xs text-slate-200"
          />
          <button
            type="button"
            disabled={locked}
            onClick={() =>
              onUpdateDoc({
                ...doc,
                brief: {
                  ...doc.brief,
                  target_living_sf: area.totalLivingSf || doc.brief.target_living_sf,
                  target_living_sf_locked: !doc.brief.target_living_sf_locked,
                },
              })
            }
            className="rounded border border-bh-border px-1.5 py-1 text-[10px] text-slate-400 hover:text-white"
            title="Lock or sync Asked SF to room bubbles"
          >
            {doc.brief.target_living_sf_locked ? 'Locked' : 'Auto'}
          </button>
        </div>
      </div>

      {/* Brief & Mandatory Roof Pitch Controls */}
      <div className="border-t border-bh-border pt-2.5 flex flex-col gap-2">
        <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400">
          Shell, Frame &amp; Roof (Pitch Never Guessed)
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">Storeys</span>
          <div className="inline-flex rounded-lg border border-bh-border bg-bh-black p-0.5">
            {([1, 2] as const).map((st) => (
              <button
                key={st}
                type="button"
                disabled={locked}
                onClick={() => onSetStoreys(st)}
                data-testid={`brief-storeys-${st}`}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  doc.brief.storeys === st ? 'bg-gold text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {st} {st === 1 ? 'Storey' : 'Storeys'}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">Frame</span>
          <select
            disabled={locked}
            value={doc.brief.frame}
            onChange={(e) => onUpdateDoc({ ...doc, brief: { ...doc.brief, frame: e.target.value } })}
            data-testid="brief-frame-select"
            className="rounded-lg border border-bh-border bg-bh-black px-2 py-1 text-xs text-slate-200"
          >
            {VALID_FRAMES.map((fr) => (
              <option key={fr} value={fr}>
                {fr.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">Plate Height (ft)</span>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-slate-400">L1</span>
            <input
              type="number"
              min={8}
              max={24}
              step={0.5}
              disabled={locked}
              value={l1Storey.plate_height_ft}
              onChange={(e) => {
                const val = Math.max(8, Number(e.target.value) || 10)
                onUpdateDoc({
                  ...doc,
                  storeys: doc.storeys.map((s) => (s.id === 'L1' ? { ...s, plate_height_ft: val } : s)),
                })
              }}
              className="w-16 rounded border border-bh-border bg-bh-black px-1.5 py-1 text-right font-mono text-xs text-slate-200"
            />
            {l2Storey && (
              <>
                <span className="text-[10px] text-slate-400">L2</span>
                <input
                  type="number"
                  min={8}
                  max={20}
                  step={0.5}
                  disabled={locked}
                  value={l2Storey.plate_height_ft}
                  onChange={(e) => {
                    const val = Math.max(8, Number(e.target.value) || 9)
                    onUpdateDoc({
                      ...doc,
                      storeys: doc.storeys.map((s) => (s.id === 'L2' ? { ...s, plate_height_ft: val } : s)),
                    })
                  }}
                  className="w-16 rounded border border-bh-border bg-bh-black px-1.5 py-1 text-right font-mono text-xs text-slate-200"
                />
              </>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">Main Roof</span>
          <div className="flex items-center gap-1.5">
            <select
              disabled={locked}
              value={mainRoof.type}
              onChange={(e) => {
                const nextType = e.target.value as BubbleRoofType
                const nextRoofs = doc.roof.length > 0
                  ? doc.roof.map((r, i) => (i === 0 ? { ...r, type: nextType, pitch_in_12: nextType === 'flat' ? 0 : r.pitch_in_12 } : r))
                  : [{ ...mainRoof, type: nextType }]
                onUpdateDoc({ ...doc, roof: nextRoofs })
              }}
              data-testid="roof-type-select"
              className="rounded border border-bh-border bg-bh-black px-2 py-1 text-xs text-slate-200"
            >
              {VALID_ROOF_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {rt}
                </option>
              ))}
            </select>
            {mainRoof.type !== 'flat' && (
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={0.5}
                  max={18}
                  step={0.5}
                  disabled={locked}
                  placeholder="Pitch"
                  value={mainRoof.pitch_in_12 ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim()
                    const pitch = raw === '' ? null : Number(raw)
                    const nextRoofs = doc.roof.length > 0
                      ? doc.roof.map((r, i) => (i === 0 ? { ...r, pitch_in_12: pitch } : r))
                      : [{ ...mainRoof, pitch_in_12: pitch }]
                    onUpdateDoc({ ...doc, roof: nextRoofs })
                  }}
                  data-testid="roof-pitch-input"
                  className={`w-16 rounded border bg-bh-black px-1.5 py-1 text-right font-mono text-xs text-slate-200 ${
                    mainRoof.pitch_in_12 == null || mainRoof.pitch_in_12 <= 0 ? 'border-rose-500' : 'border-bh-border'
                  }`}
                />
                <span className="text-[10px] text-slate-400">:12</span>
              </div>
            )}
          </div>
        </div>

        {/* Style words & Global Notes */}
        <div className="flex flex-wrap gap-1 pt-1">
          {STYLE_WORD_OPTIONS.map((sw) => {
            const on = doc.brief.style_words.includes(sw)
            return (
              <button
                key={sw}
                type="button"
                disabled={locked}
                onClick={() => {
                  const nextWords = on
                    ? doc.brief.style_words.filter((w) => w !== sw)
                    : [...doc.brief.style_words, sw]
                  onUpdateDoc({ ...doc, brief: { ...doc.brief, style_words: nextWords } })
                }}
                className={`rounded px-1.5 py-0.5 text-[10px] border ${
                  on
                    ? 'border-gold/70 bg-gold/15 text-gold-light'
                    : 'border-bh-border bg-bh-black text-slate-400 hover:text-slate-300'
                }`}
              >
                {sw.replace(/_/g, ' ')}
              </button>
            )
          })}
        </div>

        <textarea
          rows={2}
          disabled={locked}
          value={doc.notes}
          onChange={(e) => onUpdateDoc({ ...doc, notes: e.target.value })}
          placeholder="Global exterior/material notes (no client names)…"
          data-testid="bubbles-global-notes"
          className="field text-xs py-1.5 resize-none"
        />

        <p className="text-[10px] text-slate-400 leading-relaxed">
          Every plan &amp; render comes from the real measured concept file. 2D exterior elevations are a later inspiration-driven step (today CONCEPT holds 2D floor plans, 3D massing / exterior &amp; interior renders, check card, and building section).
        </p>
      </div>
    </aside>
  )
}
