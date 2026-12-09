'use client'

// Building Shell — Page 1 (main landing) of the Design Intent Canvas tab.
// Live interactive 2D whole-house floorplan rendered from the project's
// house_shell JSON (Revit Matrix / Shell Scan pushed by Blueprint).
//
// Directive (2026-12-09): replace the static whole-house PNG preview with this
// vector view — room polygons tinted by intent review status, click a room to
// drill into its Intent / 4-Wall Matrix, Level chips, Fixtures + Dims toggles,
// Fit / zoom. Pure HTML5 canvas, zero heavy dependencies (renderer in lib).
//
// State model: normalized shell / level / status map are DERIVED (useMemo);
// user state is only toggles + the selected level. The camera lives in a ref
// (mutated by pan/zoom for 60fps without re-renders); the zoom % readout is a
// DOM ref updated inside the draw frame (external-system sync).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  drawShell,
  fitCamera,
  hitRoom,
  makeProjector,
  type ShellCamera,
} from '@/lib/canvas/shell-render'
import {
  levelGeometry,
  normalizeShell,
  type IntentRoomStatus,
} from '@/lib/canvas/shell-types'

export interface BuildingShellViewProps {
  /** raw house_shell JSON from intent_projects.house_shell (unknown shape — normalized here) */
  shell: unknown
  /** intent room review status, matched by room number ↔ intent_rooms.section_code */
  intentRooms?: Array<{ code: string; name?: string; status: IntentRoomStatus['status'] }>
  /** fired when a room polygon is clicked (room number, e.g. "101") */
  onRoomClick?: (roomNumber: string) => void
  projectLabel?: string
}

const ZOOM_MIN = 0.6
const ZOOM_MAX = 60

export function BuildingShellView({ shell, intentRooms, onRoomClick, projectLabel }: BuildingShellViewProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null)
  const sizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 })
  const camRef = useRef<ShellCamera>({ scale: 8, cx: 0, cy: 0 })
  const fitScaleRef = useRef(1)
  const dragRef = useRef<{ sx: number; sy: number; cx: number; cy: number; moved: boolean } | null>(null)
  const rafRef = useRef<number | null>(null)
  const fittedForRef = useRef<string | null>(null)

  // user toggles
  const [levelSel, setLevelSel] = useState<string | null>(null)
  const [showFixtures, setShowFixtures] = useState(true)
  const [showDims, setShowDims] = useState(false)
  const [hoverRoom, setHoverRoom] = useState<string | null>(null)

  // ---- derived data (no effects, no cascading setState) ----------------------

  const normalized = useMemo(() => normalizeShell(shell), [shell])

  const levelKey = useMemo(() => {
    if (!normalized) return null
    if (levelSel && normalized.levels.some((l) => l.key === levelSel)) return levelSel
    return normalized.levels[0]?.key ?? null
  }, [normalized, levelSel])

  const statusMap = useMemo(() => {
    const m = new Map<string, IntentRoomStatus['status']>()
    for (const r of intentRooms ?? []) {
      const code = String(r.code ?? '').trim()
      if (code) m.set(code.toLowerCase(), r.status)
    }
    return m
  }, [intentRooms])

  const geom = useMemo(
    () => (normalized && levelKey ? levelGeometry(normalized, levelKey) : null),
    [normalized, levelKey],
  )

  // ---- draw (rAF-batched; camera + zoom label updated as external systems) ---

  const scheduleDraw = useCallback(() => {
    if (rafRef.current != null) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      const cvs = canvasRef.current
      const ctx = cvs?.getContext('2d')
      if (!cvs || !ctx || !geom) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const view = { w: cvs.width / dpr, h: cvs.height / dpr }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawShell(ctx, geom, camRef.current, view, { showFixtures, showDims, statusMap, hoverRoom })
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.max(1, Math.round((camRef.current.scale / (fitScaleRef.current || 1)) * 100))}%`
      }
    })
  }, [geom, showFixtures, showDims, statusMap, hoverRoom])

  // ---- sizing ----------------------------------------------------------------

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const apply = () => {
      const rect = wrap.getBoundingClientRect()
      sizeRef.current = { w: Math.max(50, Math.round(rect.width)), h: Math.max(50, Math.round(rect.height)) }
      const cvs = canvasRef.current
      if (cvs) {
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        cvs.width = Math.round(sizeRef.current.w * dpr)
        cvs.height = Math.round(sizeRef.current.h * dpr)
        cvs.style.width = `${sizeRef.current.w}px`
        cvs.style.height = `${sizeRef.current.h}px`
      }
      scheduleDraw()
    }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(wrap)
    return () => {
      ro.disconnect()
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [scheduleDraw])

  // refit camera when the shell (or its bbox/level) changes — refs only
  useEffect(() => {
    if (!normalized || !levelKey) return
    const sig = `${normalized.bbox?.min_x ?? 'x'}:${normalized.bbox?.width_ft ?? 'w'}:${levelKey}`
    if (fittedForRef.current === sig) return
    fittedForRef.current = sig
    const cam = fitCamera(normalized.bbox, sizeRef.current)
    camRef.current = cam
    fitScaleRef.current = cam.scale || 1
    scheduleDraw()
  }, [normalized, levelKey, scheduleDraw])

  // redraw whenever anything visual changes
  useEffect(() => {
    scheduleDraw()
  }, [scheduleDraw])

  // ---- camera actions ---------------------------------------------------------

  const fit = useCallback(() => {
    if (!normalized) return
    const cam = fitCamera(normalized.bbox, sizeRef.current)
    camRef.current = cam
    fitScaleRef.current = cam.scale || 1
    scheduleDraw()
  }, [normalized, scheduleDraw])

  const zoomAt = useCallback(
    (factor: number, anchor?: { x: number; y: number }) => {
      const { w, h } = sizeRef.current
      const cam = camRef.current
      const ax = anchor?.x ?? w / 2
      const ay = anchor?.y ?? h / 2
      const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, cam.scale * factor))
      if (next === cam.scale) return
      // keep the model point under the anchor pixel fixed
      const [mx, my] = makeProjector(cam, { w, h }).toModel(ax, ay)
      camRef.current = {
        scale: next,
        cx: mx - (ax - w / 2) / next,
        cy: my + (ay - h / 2) / next,
      }
      scheduleDraw()
    },
    [scheduleDraw],
  )

  // ---- pointer: pan / hover / click -------------------------------------------

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cam = camRef.current
    dragRef.current = { sx: e.clientX, sy: e.clientY, cx: cam.cx, cy: cam.cy, moved: false }
    ;(e.target as HTMLCanvasElement).setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cvs = canvasRef.current
    if (!cvs) return
    const rect = cvs.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const drag = dragRef.current
    if (drag) {
      const dx = e.clientX - drag.sx
      const dy = e.clientY - drag.sy
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true
      const cam = camRef.current
      camRef.current = {
        ...cam,
        cx: drag.cx - dx / cam.scale,
        cy: drag.cy + dy / cam.scale,
      }
      scheduleDraw()
      return
    }
    if (!geom) return
    const hit = hitRoom(geom, statusMap, px, py, camRef.current, sizeRef.current)
    const key = hit ? hit.number.toLowerCase() : null
    setHoverRoom((cur) => (cur === key ? cur : key))
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || drag.moved || !geom) return
    const cvs = canvasRef.current
    if (!cvs) return
    const rect = cvs.getBoundingClientRect()
    const hit = hitRoom(geom, statusMap, e.clientX - rect.left, e.clientY - rect.top, camRef.current, sizeRef.current)
    if (hit && onRoomClick) onRoomClick(hit.number)
  }

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const cvs = canvasRef.current
    if (!cvs) return
    const rect = cvs.getBoundingClientRect()
    zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, { x: e.clientX - rect.left, y: e.clientY - rect.top })
  }

  // ---- render -----------------------------------------------------------------

  if (!normalized || !geom) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-bh-border bg-bh-black p-10 text-center">
        <div className="max-w-md">
          <p className="text-sm font-semibold text-slate-300">No building shell on this project yet</p>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            The interactive whole-house floorplan appears once Blueprint runs a Revit Matrix / Shell
            Scan for this project. The Room Studio stays fully usable in the meantime.
          </p>
        </div>
      </div>
    )
  }

  const mappedCount = geom.rooms.filter((r) => statusMap.has(String(r.number ?? '').trim().toLowerCase())).length

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      {/* toolbar chips */}
      <div className="flex flex-wrap items-center gap-2">
        {normalized.levels.length > 1 && (
          <div className="flex rounded-lg border border-bh-border bg-bh-card p-1">
            {normalized.levels.map((l) => (
              <button
                key={l.key}
                onClick={() => setLevelSel(l.key)}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  levelKey === l.key ? 'bg-gold text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        )}
        <button
          onClick={() => setShowFixtures((v) => !v)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
            showFixtures
              ? 'border-gold/50 bg-gold/15 text-gold-light'
              : 'border-bh-border bg-bh-card text-slate-400 hover:text-slate-200'
          }`}
        >
          Fixtures
        </button>
        <button
          onClick={() => setShowDims((v) => !v)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
            showDims
              ? 'border-gold/50 bg-gold/15 text-gold-light'
              : 'border-bh-border bg-bh-card text-slate-400 hover:text-slate-200'
          }`}
        >
          Dims
        </button>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => zoomAt(1 / 1.25)}
            className="rounded-lg border border-bh-border bg-bh-card px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
            title="Zoom out"
          >
            −
          </button>
          <span ref={zoomLabelRef} className="w-12 text-center text-[11px] tabular-nums text-slate-500">
            100%
          </span>
          <button
            onClick={() => zoomAt(1.25)}
            className="rounded-lg border border-bh-border bg-bh-card px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
            title="Zoom in"
          >
            +
          </button>
          <button
            onClick={fit}
            className="rounded-lg border border-bh-border bg-bh-card px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
          >
            Fit
          </button>
        </div>
        <div className="ml-auto hidden items-center gap-3 text-[10px] text-slate-500 sm:flex">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500/40 ring-1 ring-emerald-500/60" />
            confirmed / 2D ✓
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-500/30 ring-1 ring-amber-500/60" />
            needs review / drift
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#f3d59b]/20 ring-1 ring-[#f3d59b]/30" />
            unreviewed
          </span>
          <span>
            {mappedCount}/{geom.rooms.length} rooms mapped
          </span>
        </div>
      </div>

      {/* canvas */}
      <div ref={wrapRef} className="relative min-h-[420px] flex-1 overflow-hidden rounded-xl border border-bh-border bg-bh-black">
        <canvas
          ref={canvasRef}
          className={`block h-full w-full ${hoverRoom ? 'cursor-pointer' : 'cursor-grab'}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => setHoverRoom(null)}
          onWheel={onWheel}
        />
        {hoverRoom && (
          <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-md border border-gold/40 bg-bh-black/90 px-2.5 py-1 text-[11px] font-semibold text-gold-light">
            Click room {hoverRoom.toUpperCase()} to open its intent
          </div>
        )}
        {projectLabel && (
          <div className="pointer-events-none absolute bottom-2 right-2 rounded-md border border-bh-border bg-bh-black/85 px-2 py-1 text-[10px] text-slate-500">
            {projectLabel} · {geom.levelLabel} · house shell v1
          </div>
        )}
      </div>
    </div>
  )
}
