'use client'

// Inline zero-modal inspector below the bubble canvas for the selected room bubble or patio outline
// (rename, SF, room kind, vaulted toggle, 1–2 room notes, outside-rim glass notes, outline reset/wrap).

import { useState } from 'react'
import {
  makePatioWrapLShape,
  mergeAdjustedOutlines,
  resetOutlineToAuto,
  resizeBubble,
} from '@/lib/concept-bubbles/model'
import {
  VALID_CARDINALS,
  VALID_ROOM_KINDS,
  VALID_ROOF_TYPES,
  roomKindLabel,
  type BubbleGlassKind,
  type BubbleItem,
  type BubbleRoomKind,
  type BubbleRoofType,
  type CardinalSide,
  type ConceptBubblesDocV1,
} from '@/lib/concept-bubbles/types'

const QUICK_NOTE_PRESETS = [
  'fireplace',
  'one open space',
  'kitchen island',
  'two entrances',
  'vaulted',
] as const

export interface SelectedBubbleInspectorProps {
  doc: ConceptBubblesDocV1
  selectedBubbleId: string | null
  selectedPatioId: string | null
  locked?: boolean
  onUpdateDoc: (next: ConceptBubblesDocV1) => void
  onDeleteBubble: (bubbleId: string) => void
}

export function SelectedBubbleInspector({
  doc,
  selectedBubbleId,
  selectedPatioId,
  locked = false,
  onUpdateDoc,
  onDeleteBubble,
}: SelectedBubbleInspectorProps) {
  const [noteDraft, setNoteDraft] = useState('')
  const [glassNoteDraft, setGlassNoteDraft] = useState('big slider')
  const [glassSideDraft, setGlassSideDraft] = useState<CardinalSide>(doc.directions.view)
  const [glassKindDraft, setGlassKindDraft] = useState<BubbleGlassKind>('slider')

  const bubble: BubbleItem | null =
    selectedBubbleId != null ? doc.bubbles.find((b) => b.id === selectedBubbleId) ?? null : null
  const patio =
    selectedPatioId != null ? doc.outlines.patios.find((p) => p.id === selectedPatioId) ?? null : null

  if (!bubble && !patio) {
    return (
      <div
        className="rounded-lg border border-bh-border bg-bh-card/80 px-3 py-2 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2"
        data-testid="bubble-inspector-idle"
      >
        <span>
          Click any room bubble to rename, add 1–2 room notes, or tag glass · Drag any circle rim to resize SF · The dotted outline follows the rooms, and a dragged room takes its outline with it · Drag any wall outline edge to pin & adjust
        </span>
        {(doc.outlines.house.mode === 'adjusted' ||
          doc.outlines.garage.mode === 'adjusted' ||
          doc.outlines.patios.some((p) => p.mode === 'adjusted')) && (
          <button
            type="button"
            disabled={locked}
            onClick={() => {
              let next = resetOutlineToAuto(doc, 'house')
              next = resetOutlineToAuto(next, 'garage')
              for (const p of next.outlines.patios) {
                next = resetOutlineToAuto(next, { patioId: p.id })
              }
              onUpdateDoc(next)
            }}
            data-testid="btn-reset-all-outlines"
            className="rounded border border-amber-500/50 bg-amber-950/40 px-2 py-0.5 text-[10px] text-amber-200 hover:border-amber-400"
          >
            Reset all outlines to auto
          </button>
        )}
      </div>
    )
  }

  if (patio && !bubble) {
    return (
      <div
        className="rounded-xl border border-gold/40 bg-bh-card p-2.5 flex flex-wrap items-center gap-2 text-xs"
        data-testid="selected-patio-inspector"
      >
        <span className="text-[10px] uppercase tracking-wider text-gold-light font-semibold">Patio</span>
        <input
          type="text"
          disabled={locked}
          value={patio.name}
          onChange={(e) =>
            onUpdateDoc({
              ...doc,
              outlines: {
                ...doc.outlines,
                patios: doc.outlines.patios.map((p) => (p.id === patio.id ? { ...p, name: e.target.value } : p)),
              },
            })
          }
          className="field text-xs py-1 w-44"
        />
        <select
          disabled={locked}
          value={patio.roof_type ?? 'open'}
          onChange={(e) => {
            const val = e.target.value
            const rt: BubbleRoofType | null = val === 'open' ? null : (val as BubbleRoofType)
            onUpdateDoc({
              ...doc,
              outlines: {
                ...doc.outlines,
                patios: doc.outlines.patios.map((p) =>
                  p.id === patio.id
                    ? { ...p, roof_type: rt, pitch_in_12: rt && rt !== 'flat' ? p.pitch_in_12 ?? 3.0 : null }
                    : p,
                ),
              },
            })
          }}
          className="rounded border border-bh-border bg-bh-black px-2 py-1 text-xs text-slate-200"
        >
          <option value="open">Uncovered Patio</option>
          {VALID_ROOF_TYPES.map((rt) => (
            <option key={rt} value={rt}>
              Covered ({rt})
            </option>
          ))}
        </select>
        {patio.roof_type && patio.roof_type !== 'flat' && (
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-400">
            <span>Pitch</span>
            <input
              type="number"
              min={0.5}
              max={12}
              step={0.5}
              disabled={locked}
              value={patio.pitch_in_12 ?? 3}
              onChange={(e) =>
                onUpdateDoc({
                  ...doc,
                  outlines: {
                    ...doc.outlines,
                    patios: doc.outlines.patios.map((p) =>
                      p.id === patio.id ? { ...p, pitch_in_12: Number(e.target.value) || null } : p,
                    ),
                  },
                })
              }
              className="w-14 rounded border border-bh-border bg-bh-black px-1.5 py-1 text-right font-mono text-xs text-slate-200"
            />
            <span>:12</span>
          </label>
        )}
        <button
          type="button"
          disabled={locked}
          onClick={() => onUpdateDoc(makePatioWrapLShape(doc, patio.id))}
          data-testid="btn-patio-wrap-l"
          className="rounded border border-gold/50 bg-gold/10 px-2 py-1 text-[11px] text-gold-light hover:border-gold"
        >
          Wrap as L-Patio
        </button>
        {patio.mode === 'adjusted' && (
          <button
            type="button"
            disabled={locked}
            onClick={() => onUpdateDoc(resetOutlineToAuto(doc, { patioId: patio.id }))}
            className="rounded border border-bh-border bg-bh-black px-2 py-1 text-[11px] text-slate-300"
          >
            Reset Auto
          </button>
        )}
        <button
          type="button"
          disabled={locked}
          onClick={() =>
            onUpdateDoc({
              ...doc,
              outlines: {
                ...doc.outlines,
                patios: doc.outlines.patios.filter((p) => p.id !== patio.id),
              },
            })
          }
          className="ml-auto rounded border border-rose-700/60 bg-rose-950/40 px-2 py-1 text-[11px] text-rose-300"
        >
          Remove Patio
        </button>
      </div>
    )
  }

  const activeBubble = bubble!
  const patchBubble = (patch: Partial<BubbleItem>) => {
    const nextBubbles = doc.bubbles.map((b) => (b.id === activeBubble.id ? { ...b, ...patch } : b))
    onUpdateDoc(mergeAdjustedOutlines({ ...doc, bubbles: nextBubbles }))
  }

  const addRoomNote = (raw: string) => {
    const trimmed = raw.trim().slice(0, 80)
    if (!trimmed) return
    if (activeBubble.notes.includes(trimmed)) return
    const nextNotes = [...activeBubble.notes, trimmed].slice(-2)
    const ceiling = /vaulted/i.test(trimmed) ? 'vaulted' : activeBubble.ceiling
    patchBubble({ notes: nextNotes, ceiling })
    setNoteDraft('')
  }

  const removeRoomNote = (idx: number) => {
    patchBubble({ notes: activeBubble.notes.filter((_, i) => i !== idx) })
  }

  const addGlassNote = () => {
    const trimmed = glassNoteDraft.trim().slice(0, 80) || 'big slider'
    const filtered = activeBubble.glass.filter((g) => !(g.side === glassSideDraft && g.note === trimmed))
    patchBubble({
      glass: [...filtered, { side: glassSideDraft, kind: glassKindDraft, note: trimmed, auto: false }],
    })
  }

  const removeGlassNote = (idx: number) => {
    const target = activeBubble.glass[idx]
    const dismissed = target?.auto ? true : activeBubble.dismissed_auto_glass
    patchBubble({
      glass: activeBubble.glass.filter((_, i) => i !== idx),
      dismissed_auto_glass: dismissed,
    })
  }

  return (
    <div
      className="rounded-xl border border-gold/45 bg-bh-card p-2.5 flex flex-col gap-2 text-xs"
      data-testid="selected-bubble-inspector"
    >
      {/* Row 1: Name, Kind, Area SF, Vaulted, Storey, Delete */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] uppercase tracking-wider text-gold-light font-semibold">
          Selected Bubble
        </span>
        <input
          type="text"
          disabled={locked}
          value={activeBubble.name}
          onChange={(e) => patchBubble({ name: e.target.value })}
          data-testid="bubble-rename-input"
          className="field text-xs py-1 w-40 font-semibold"
        />
        <select
          disabled={locked}
          value={activeBubble.kind}
          onChange={(e) => patchBubble({ kind: e.target.value as BubbleRoomKind, kind_inferred: false })}
          data-testid="bubble-kind-select"
          className="rounded border border-bh-border bg-bh-black px-2 py-1 text-xs text-slate-200"
        >
          {VALID_ROOM_KINDS.map((k) => (
            <option key={k} value={k}>
              {roomKindLabel(k)}
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-1 text-[11px] text-slate-400">
          <span>Area</span>
          <input
            type="number"
            min={activeBubble.kind === 'hall' ? 16 : 15}
            max={2500}
            step={5}
            disabled={locked}
            value={Math.round(activeBubble.area_sf)}
            onChange={(e) => onUpdateDoc(resizeBubble(doc, activeBubble.id, Number(e.target.value) || (activeBubble.kind === 'hall' ? 16 : 20)))}
            data-testid="bubble-area-input"
            className="w-20 rounded border border-bh-border bg-bh-black px-1.5 py-1 text-right font-mono text-xs text-slate-200"
          />
          <span>SF</span>
        </label>

        <button
          type="button"
          disabled={locked}
          onClick={() => patchBubble({ ceiling: activeBubble.ceiling === 'vaulted' ? 'flat' : 'vaulted' })}
          data-testid="bubble-vaulted-toggle"
          className={`rounded border px-2 py-1 text-[11px] ${
            activeBubble.ceiling === 'vaulted'
              ? 'border-gold bg-gold/15 text-gold-light font-semibold'
              : 'border-bh-border bg-bh-black text-slate-400'
          }`}
        >
          {activeBubble.ceiling === 'vaulted' ? 'Vaulted ✓' : 'Flat Ceiling'}
        </button>

        {doc.brief.storeys >= 2 &&
          activeBubble.kind !== 'garage' &&
          activeBubble.kind !== 'carport' &&
          activeBubble.kind !== 'shop' &&
          !activeBubble.stair_group_id && (
            <button
              type="button"
              disabled={locked}
              onClick={() => patchBubble({ storey: activeBubble.storey === 'L1' ? 'L2' : 'L1', baseline: null })}
              data-testid="bubble-move-storey-btn"
              className="rounded border border-bh-border bg-bh-black px-2 py-1 text-[11px] text-slate-300 hover:border-gold/60"
            >
              Move to {activeBubble.storey === 'L1' ? 'L2' : 'L1'}
            </button>
          )}

        <button
          type="button"
          disabled={locked}
          onClick={() => onDeleteBubble(activeBubble.id)}
          data-testid="bubble-delete-btn"
          className="ml-auto rounded border border-rose-700/60 bg-rose-950/40 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-900/50"
        >
          Remove Bubble
        </button>
      </div>

      {/* Row 2: Room Notes (0..2 inside circle) */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-bh-border/70 pt-2">
        <span className="text-[11px] text-slate-400 font-medium">Room Notes (max 2):</span>
        {activeBubble.notes.map((n, idx) => (
          <span
            key={`${n}-${idx}`}
            data-testid={`bubble-note-chip-${idx}`}
            className="inline-flex items-center gap-1 rounded-md border border-amber-500/50 bg-amber-950/40 px-2 py-0.5 text-[11px] text-amber-200"
          >
            <input
              type="text"
              disabled={locked}
              value={n}
              aria-label={`Edit room note ${idx + 1}`}
              onChange={(e) => {
                const next = [...activeBubble.notes]
                next[idx] = e.target.value.slice(0, 80)
                patchBubble({ notes: next })
              }}
              data-testid={`bubble-note-edit-${idx}`}
              className="bg-transparent w-28 focus:outline-none text-[11px] text-amber-100"
            />
            <button
              type="button"
              disabled={locked}
              onClick={() => removeRoomNote(idx)}
              data-testid={`bubble-note-remove-${idx}`}
              className="text-amber-300 hover:text-rose-400 font-bold"
              title="Remove note"
            >
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          disabled={locked}
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addRoomNote(noteDraft)
            }
          }}
          placeholder="Add note (e.g. fireplace, two entrances)…"
          data-testid="bubble-note-input"
          className="field text-[11px] py-0.5 w-48"
        />
        <button
          type="button"
          disabled={locked || !noteDraft.trim()}
          onClick={() => addRoomNote(noteDraft)}
          data-testid="bubble-note-add-btn"
          className="rounded border border-gold/50 bg-gold/10 px-2 py-0.5 text-[11px] text-gold-light disabled:opacity-40"
        >
          + Note
        </button>
        <div className="flex items-center gap-1 ml-1">
          {QUICK_NOTE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={locked}
              onClick={() => addRoomNote(preset)}
              data-testid={`preset-note-${preset.replace(/\s+/g, '-')}`}
              className="rounded border border-bh-border bg-bh-black px-1.5 py-0.5 text-[10px] text-slate-400 hover:text-slate-200"
            >
              +{preset}
            </button>
          ))}
        </div>
      </div>

      {/* Row 3: Glass Notes on outside room edges */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-bh-border/70 pt-2">
        <span className="text-[11px] text-cyan-300 font-medium">Glass Notes:</span>
        {activeBubble.glass.map((g, idx) => (
          <span
            key={`${g.side}-${g.note}-${idx}`}
            data-testid={`bubble-glass-chip-${idx}`}
            className="inline-flex items-center gap-1 rounded-md border border-cyan-500/50 bg-cyan-950/40 px-2 py-0.5 text-[11px] text-cyan-100"
          >
            <select
              disabled={locked}
              value={g.side}
              aria-label="Glass side"
              onChange={(e) => {
                const nextGlass = activeBubble.glass.map((item, i) =>
                  i === idx ? { ...item, side: e.target.value as CardinalSide, auto: false } : item,
                )
                patchBubble({ glass: nextGlass })
              }}
              data-testid={`bubble-glass-side-${idx}`}
              className="bg-slate-900 rounded px-1 text-[10px] text-cyan-300 font-semibold"
            >
              {VALID_CARDINALS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              disabled={locked}
              value={g.note}
              aria-label={`Edit glass note ${idx + 1}`}
              onChange={(e) => {
                const nextGlass = activeBubble.glass.map((item, i) =>
                  i === idx ? { ...item, note: e.target.value.slice(0, 80), auto: false } : item,
                )
                patchBubble({ glass: nextGlass })
              }}
              data-testid={`bubble-glass-edit-${idx}`}
              className="bg-transparent w-24 focus:outline-none text-[11px] text-cyan-100"
            />
            {g.auto && <span className="text-[9px] text-cyan-400 uppercase">auto</span>}
            <button
              type="button"
              disabled={locked}
              onClick={() => removeGlassNote(idx)}
              data-testid={`bubble-glass-remove-${idx}`}
              className="text-cyan-300 hover:text-rose-400 font-bold"
              title="Remove glass note"
            >
              ×
            </button>
          </span>
        ))}

        <select
          disabled={locked}
          value={glassSideDraft}
          onChange={(e) => setGlassSideDraft(e.target.value as CardinalSide)}
          data-testid="glass-draft-side"
          className="rounded border border-bh-border bg-bh-black px-1.5 py-0.5 text-[11px] text-slate-200"
        >
          {VALID_CARDINALS.map((c) => (
            <option key={c} value={c}>
              {c} Edge
            </option>
          ))}
        </select>
        <select
          disabled={locked}
          value={glassKindDraft}
          onChange={(e) => setGlassKindDraft(e.target.value as BubbleGlassKind)}
          data-testid="glass-draft-kind"
          className="rounded border border-bh-border bg-bh-black px-1.5 py-0.5 text-[11px] text-slate-200"
        >
          <option value="slider">Slider</option>
          <option value="window_wall">Window Wall</option>
          <option value="picture_window">Picture Window</option>
        </select>
        <input
          type="text"
          disabled={locked}
          value={glassNoteDraft}
          onChange={(e) => setGlassNoteDraft(e.target.value)}
          placeholder="big slider…"
          data-testid="glass-draft-note"
          className="field text-[11px] py-0.5 w-32"
        />
        <button
          type="button"
          disabled={locked}
          onClick={addGlassNote}
          data-testid="glass-add-btn"
          className="rounded border border-cyan-500/50 bg-cyan-950/30 px-2 py-0.5 text-[11px] text-cyan-200 hover:border-cyan-400"
        >
          + Glass
        </button>
      </div>
    </div>
  )
}
