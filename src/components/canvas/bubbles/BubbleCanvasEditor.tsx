'use client'

// Interactive Pointer-Event SVG Bubble & Outline Canvas Editor (SPEC.md §5.2 item 10, P1, P10, R1, R4, R5, R6).

import { useMemo, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  addDrawnHallwayToDoc,
  adjustOutlineEdge,
  bubbleRadiusFt,
  canRemoveOutlineCorner,
  cardinalUnitVec,
  computeHallwayFromDrag,
  dragOutlineCorner,
  dragOutlineSide,
  dropPaletteRoomOnMap,
  moveBubble,
  polygonBounds,
  radiusToAreaSf,
  removeOutlineCorner,
  resetOutlineToAuto,
  resizeBubble,
  setDirections,
  sideForPointFt,
  splitOutlineSideByDrag,
  type PaletteRoomChip,
} from '@/lib/concept-bubbles/model'
import {
  WET_ROOM_KINDS,
  type BubbleItem,
  type BubbleRefusal,
  type CardinalSide,
  type ConceptBubblesDocV1,
  type ConceptPlanPreview,
  type PointFt,
} from '@/lib/concept-bubbles/types'
import {
  buildBubbleLotUnderlay,
  computeBubbleDocHouseCenterFt,
  type BubbleLotUnderlay,
} from '@/lib/concept-bubbles/site-lot'
import type { SiteEditorBootstrap } from '@/lib/site-editor/types'
import { SelectedBubbleInspector } from './SelectedBubbleInspector'

type ViewBoxFt = { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number }

type DragState =
  | { kind: 'bubble-move'; bubbleId: string; storey: 'L1' | 'L2'; offsetX: number; offsetY: number; vb: ViewBoxFt; svgEl: SVGSVGElement }
  | { kind: 'bubble-rim'; bubbleId: string; cx: number; cy: number; vb: ViewBoxFt; svgEl: SVGSVGElement }
  | {
      kind: 'direction-pill'
      dirKey: 'driveway' | 'view' | 'front_door'
      center: [number, number]
      /** R10: where the pointer went down, in feet — used to tell a click from a drag. */
      startFt: [number, number]
      /** R10: where the label's own slot sits, in feet — the label is drawn here until a drag starts. */
      slotFt: [number, number]
      /** R10: the pointer's current place in feet, once the drag has begun. The label is drawn here. */
      ptrFt: [number, number] | null
      /** R10: true once the pointer has moved past the slop radius; only then does the label travel. */
      moved: boolean
      /** R10: the side the label would land on at the pointer's current place. */
      side: CardinalSide
      /** R10: the side the label had when the drag began, so a release at the start changes nothing. */
      startSide: CardinalSide
      vb: ViewBoxFt
      svgEl: SVGSVGElement
    }
  | {
      kind: 'outline-edge'
      target: 'house' | 'garage' | 'l2' | { patioId: string }
      edgeIndex: number
      isVertical: boolean
      vb: ViewBoxFt
      svgEl: SVGSVGElement
    }
  | {
      kind: 'outline-corner'
      target: 'house' | 'l2'
      cornerIndex: number
      vb: ViewBoxFt
      svgEl: SVGSVGElement
    }
  | {
      kind: 'outline-add-corner'
      target: 'house' | 'l2'
      edgeIndex: number
      baseDoc: ConceptBubblesDocV1
      vb: ViewBoxFt
      svgEl: SVGSVGElement
    }
  | {
      kind: 'hallway-draw'
      storey: 'L1' | 'L2'
      startFt: [number, number]
      endFt: [number, number]
      vb: ViewBoxFt
      svgEl: SVGSVGElement
    }
  | { kind: 'glass-rim'; bubbleId: string; glassIdx: number; cx: number; cy: number; vb: ViewBoxFt; svgEl: SVGSVGElement }

function bubbleColors(kind: string): { fill: string; stroke: string; text: string } {
  if (kind === 'great_room' || kind === 'living') return { fill: 'rgba(212, 175, 55, 0.20)', stroke: '#eab308', text: '#fef08a' }
  if (kind === 'kitchen' || kind === 'dining' || kind === 'pantry') return { fill: 'rgba(16, 185, 129, 0.20)', stroke: '#34d399', text: '#a7f3d0' }
  if (kind === 'primary_bed') return { fill: 'rgba(139, 92, 246, 0.22)', stroke: '#a78bfa', text: '#ddd6fe' }
  if (kind === 'bed') return { fill: 'rgba(99, 102, 241, 0.20)', stroke: '#818cf8', text: '#e0e7ff' }
  if (kind === 'bath' || kind === 'half_bath') return { fill: 'rgba(14, 165, 233, 0.22)', stroke: '#38bdf8', text: '#bae6fd' }
  if (kind === 'garage' || kind === 'carport' || kind === 'shop') return { fill: 'rgba(100, 116, 139, 0.25)', stroke: '#94a3b8', text: '#e2e8f0' }
  if (kind === 'stair') return { fill: 'rgba(244, 114, 182, 0.22)', stroke: '#f472b6', text: '#fbcfe8' }
  if (kind === 'hall' || kind === 'foyer') return { fill: 'rgba(245, 158, 11, 0.20)', stroke: '#fbbf24', text: '#fde68a' }
  return { fill: 'rgba(71, 85, 105, 0.22)', stroke: '#cbd5e1', text: '#f1f5f9' }
}

function polyToSvgPoints(poly: readonly PointFt[]): string {
  return poly.map(([x, y]) => `${x},${-y}`).join(' ')
}

function clientToWorldFt(clientX: number, clientY: number, svgEl: SVGSVGElement, vb: ViewBoxFt): [number, number] {
  const rect = svgEl.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return [0, 0]
  const scale = Math.min(rect.width / vb.w, rect.height / vb.h)
  const padX = (rect.width - vb.w * scale) * 0.5
  const padY = (rect.height - vb.h * scale) * 0.5
  const sx = vb.minX + (clientX - rect.left - padX) / scale
  const sy = -vb.maxY + (clientY - rect.top - padY) / scale
  return [sx, -sy]
}

function angleToCardinal(dx: number, dy: number): CardinalSide {
  if (Math.abs(dy) >= Math.abs(dx)) return dy >= 0 ? 'N' : 'S'
  return dx >= 0 ? 'E' : 'W'
}

/** R10: how far the pointer must travel (feet) before a press on a label counts as a drag and not a click. */
const DIRECTION_PILL_DRAG_SLOP_FT = 1.2

/** R10: the four buttons of the chooser that a click (press and let go, no drag) opens on a label. */
const DIRECTION_CHOICES: ReadonlyArray<{ side: CardinalSide; label: string }> = [
  { side: 'N', label: 'North' },
  { side: 'E', label: 'East' },
  { side: 'S', label: 'South' },
  { side: 'W', label: 'West' },
]

function computeDocViewBox(
  doc: ConceptBubblesDocV1,
  zoomScale: number,
  lotPointsFt?: readonly PointFt[],
): ViewBoxFt {
  let minX = -6
  let minY = -10
  let maxX = 56
  let maxY = 50
  for (const b of doc.bubbles) {
    const r = bubbleRadiusFt(b.area_sf) + 4
    if (b.cx_ft - r < minX) minX = b.cx_ft - r
    if (b.cy_ft - r < minY) minY = b.cy_ft - r
    if (b.cx_ft + r > maxX) maxX = b.cx_ft + r
    if (b.cy_ft + r > maxY) maxY = b.cy_ft + r
  }
  const allPolys = [
    doc.outlines.house.polygon_ft,
    doc.outlines.garage.polygon_ft,
    doc.outlines.connector.polygon_ft,
    doc.outlines.l2.polygon_ft,
    ...doc.outlines.patios.map((p) => p.polygon_ft),
  ]
  for (const poly of allPolys) {
    const pb = polygonBounds(poly)
    if (!pb) continue
    if (pb.minX - 4 < minX) minX = pb.minX - 4
    if (pb.minY - 4 < minY) minY = pb.minY - 4
    if (pb.maxX + 4 > maxX) maxX = pb.maxX + 4
    if (pb.maxY + 4 > maxY) maxY = pb.maxY + 4
  }
  const hasLotPoints = Boolean(lotPointsFt && lotPointsFt.length > 0)
  if (lotPointsFt) {
    for (const [lx, ly] of lotPointsFt) {
      if (lx < minX) minX = lx
      if (ly < minY) minY = ly
      if (lx > maxX) maxX = lx
      if (ly > maxY) maxY = ly
    }
  }
  const pad = hasLotPoints ? 22 : 12
  minX -= pad
  minY -= pad
  maxX += pad
  maxY += pad
  const cx = (minX + maxX) * 0.5
  const cy = (minY + maxY) * 0.5
  const w = Math.max(40, (maxX - minX) / zoomScale)
  const h = Math.max(34, (maxY - minY) / zoomScale)
  return {
    minX: cx - w * 0.5,
    minY: cy - h * 0.5,
    maxX: cx + w * 0.5,
    maxY: cy + h * 0.5,
    w,
    h,
  }
}

export interface BubbleCanvasEditorProps {
  doc: ConceptBubblesDocV1
  activeStorey: 'L1' | 'L2'
  splitStoreys: boolean
  conceptPlan?: ConceptPlanPreview | null
  siteBootstrap?: SiteEditorBootstrap | null
  hasSavedSitePlan?: boolean
  houseAnchorFt?: PointFt
  defaultShowLot?: boolean
  refusals: readonly BubbleRefusal[]
  locked?: boolean
  hallwayToolActive?: boolean
  draggingPaletteChip?: PaletteRoomChip | null
  onHallwayDrawn?: (result: { ok: boolean; message?: string }) => void
  onPaletteRoomDropped?: (result: { ok: boolean; message?: string }) => void
  onChangeStorey: (storey: 'L1' | 'L2', split?: boolean) => void
  onToggleTwoStoreys: (storeys: 1 | 2) => void
  onUpdateDoc: (next: ConceptBubblesDocV1) => void
}

export function BubbleCanvasEditor({
  doc,
  activeStorey,
  splitStoreys,
  conceptPlan,
  siteBootstrap,
  hasSavedSitePlan = false,
  houseAnchorFt,
  defaultShowLot = true,
  refusals,
  locked = false,
  hallwayToolActive = false,
  draggingPaletteChip = null,
  onHallwayDrawn,
  onPaletteRoomDropped,
  onChangeStorey,
  onToggleTwoStoreys,
  onUpdateDoc,
}: BubbleCanvasEditorProps) {
  const [selectedBubbleId, setSelectedBubbleId] = useState<string | null>(null)
  const [selectedPatioId, setSelectedPatioId] = useState<string | null>(null)
  const [zoomScale, setZoomScale] = useState(1)
  const [showSquaredWireframe, setShowSquaredWireframe] = useState(true)
  const [showLot, setShowLot] = useState(defaultShowLot)
  const [initialAnchorFt] = useState<PointFt>(() => computeBubbleDocHouseCenterFt(doc))
  const [frozenVb, setFrozenVb] = useState<ViewBoxFt | null>(null)
  const [dragState, setDragState] = useState<DragState | null>(null)
  /** R10: which label has its four North/East/South/West buttons open, if any. */
  const [directionChooser, setDirectionChooser] = useState<'driveway' | 'view' | 'front_door' | null>(null)

  const effectiveAnchorFt = houseAnchorFt ?? initialAnchorFt
  const lotUnderlay = useMemo<BubbleLotUnderlay | null>(
    () => buildBubbleLotUnderlay(siteBootstrap, effectiveAnchorFt, { hasSavedSitePlan }),
    [siteBootstrap, effectiveAnchorFt, hasSavedSitePlan],
  )

  const liveVb = useMemo(
    () =>
      computeDocViewBox(
        doc,
        zoomScale,
        showLot && lotUnderlay ? lotUnderlay.viewBoundsPointsFt : undefined,
      ),
    [doc, zoomScale, showLot, lotUnderlay],
  )
  const vb = frozenVb ?? liveVb

  const conflictBubbleIds = useMemo(() => {
    const s = new Set<string>()
    for (const r of refusals) {
      for (const id of r.bubble_ids ?? []) s.add(id)
    }
    return s
  }, [refusals])

  const houseCenter = useMemo<[number, number]>(() => {
    const hb = polygonBounds(doc.outlines.house.polygon_ft)
    if (hb) return [(hb.minX + hb.maxX) * 0.5, (hb.minY + hb.maxY) * 0.5]
    return [24, 22]
  }, [doc.outlines.house.polygon_ft])

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragState
    if (!drag || locked) return
    const [wx, wy] = clientToWorldFt(e.clientX, e.clientY, drag.svgEl, drag.vb)

    if (drag.kind === 'bubble-move') {
      let nx = wx - drag.offsetX
      let ny = wy - drag.offsetY
      if (drag.storey === 'L2') {
        const hb = polygonBounds(doc.outlines.house.polygon_ft)
        if (hb) {
          nx = Math.max(hb.minX + 3, Math.min(hb.maxX - 3, nx))
          ny = Math.max(hb.minY + 3, Math.min(hb.maxY - 3, ny))
        }
      }
      onUpdateDoc(moveBubble(doc, drag.bubbleId, nx, ny))
    } else if (drag.kind === 'bubble-rim') {
      const dist = Math.hypot(wx - drag.cx, wy - drag.cy)
      onUpdateDoc(resizeBubble(doc, drag.bubbleId, radiusToAreaSf(dist)))
    } else if (drag.kind === 'direction-pill') {
      // R10: the label travels with the pointer from the first movement. The direction is NOT set here —
      // it is set once, on release (handlePointerUp). While travelling we only mark the side it would
      // land on. The old code set the direction on every move through angleToCardinal(pointer - centre),
      // which left the label standing still until the pointer crossed the middle of the house.
      const moved =
        drag.moved || Math.hypot(wx - drag.startFt[0], wy - drag.startFt[1]) > DIRECTION_PILL_DRAG_SLOP_FT
      if (!moved) return
      const side = sideForPointFt(doc.outlines.house.polygon_ft, wx, wy)
      setDragState({ ...drag, moved: true, ptrFt: [wx, wy], side })
    } else if (drag.kind === 'outline-edge') {
      const coord = drag.isVertical ? wx : wy
      if (drag.target === 'house' || drag.target === 'l2') {
        onUpdateDoc(dragOutlineSide(doc, drag.target, drag.edgeIndex, coord))
      } else {
        onUpdateDoc(adjustOutlineEdge(doc, drag.target, drag.edgeIndex, coord))
      }
    } else if (drag.kind === 'outline-corner') {
      onUpdateDoc(dragOutlineCorner(doc, drag.target, drag.cornerIndex, wx, wy))
    } else if (drag.kind === 'outline-add-corner') {
      const next = splitOutlineSideByDrag(drag.baseDoc, drag.target, drag.edgeIndex, [wx, wy])
      onUpdateDoc(next)
    } else if (drag.kind === 'hallway-draw') {
      setDragState({ ...drag, endFt: [wx, wy] })
    } else if (drag.kind === 'glass-rim') {
      const side = angleToCardinal(wx - drag.cx, wy - drag.cy)
      const nextBubbles = doc.bubbles.map((b) => {
        if (b.id !== drag.bubbleId) return b
        const nextGlass = b.glass.map((g, idx) => (idx === drag.glassIdx ? { ...g, side, auto: false } : g))
        return { ...b, glass: nextGlass }
      })
      onUpdateDoc({ ...doc, bubbles: nextBubbles })
    }
  }

  const handlePointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragState) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        // ignore if pointer was not captured
      }
      // R10: a direction label settles here, not during the drag.
      //  - dragged and let go: it snaps to the marked side and the direction is set.
      //  - let go where it started (no movement past the slop): nothing changes, and the four
      //    small buttons North/East/South/West open at the label instead.
      if (dragState.kind === 'direction-pill') {
        const drag = dragState
        if (drag.moved) {
          if (drag.side !== drag.startSide) {
            onUpdateDoc(setDirections(doc, { [drag.dirKey]: drag.side }))
          }
          setDirectionChooser(null)
        } else {
          setDirectionChooser(drag.dirKey)
        }
      } else if (dragState.kind === 'hallway-draw') {
        const res = addDrawnHallwayToDoc(doc, dragState.startFt, dragState.endFt, dragState.storey)
        if (res.ok) {
          onUpdateDoc(res.doc)
          setSelectedBubbleId(res.bubble.id)
          onHallwayDrawn?.({ ok: true })
        } else {
          onHallwayDrawn?.({ ok: false, message: res.message })
        }
      }
      setDragState(null)
      setFrozenVb(null)
    }
  }

  const deleteBubble = (bubbleId: string) => {
    const target = doc.bubbles.find((b) => b.id === bubbleId)
    const stairGroup = target?.stair_group_id
    const remaining = doc.bubbles.filter(
      (b) => b.id !== bubbleId && (!stairGroup || b.stair_group_id !== stairGroup),
    )
    if (selectedBubbleId === bubbleId) setSelectedBubbleId(null)
    onUpdateDoc({ ...doc, bubbles: remaining })
  }

  const renderOutlineEdges = (
    poly: readonly PointFt[] | null | undefined,
    target: 'house' | 'garage' | 'l2' | { patioId: string },
    mode: 'auto' | 'adjusted',
    pinnedEdges: readonly number[],
    baseColor: string,
    testPrefix: string,
  ) => {
    if (!poly || poly.length < 4) return null
    const allPinned = mode === 'adjusted' && pinnedEdges.length === 0
    return poly.map((p1, idx) => {
      const p2 = poly[(idx + 1) % poly.length]
      const isVertical = Math.abs(p1[0] - p2[0]) < 0.05
      const isHorizontal = Math.abs(p1[1] - p2[1]) < 0.05
      const lenFt = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
      const isPinned = allPinned || (mode === 'adjusted' && pinnedEdges.includes(idx))
      const hasConflict = refusals.some(
        (r) =>
          (typeof target === 'string' ? r.outline_target === target : r.outline_target === target.patioId) &&
          (r.pinned_edge == null || r.pinned_edge === idx),
      )
      const stroke = hasConflict ? '#f43f5e' : isPinned ? '#facc15' : baseColor
      const midX = (p1[0] + p2[0]) * 0.5
      const midY = -(p1[1] + p2[1]) * 0.5
      return (
        <g key={`${testPrefix}-edge-${idx}`}>
          <line
            x1={p1[0]}
            y1={-p1[1]}
            x2={p2[0]}
            y2={-p2[1]}
            stroke={stroke}
            strokeWidth={isPinned ? 0.75 : 0.5}
            strokeDasharray={isPinned ? undefined : '1.4 1.0'}
          />
          {(isVertical || isHorizontal) && lenFt >= 4 && (
            <g
              data-testid={`outline-edge-${testPrefix}-${idx}`}
              style={{ cursor: locked ? 'default' : isVertical ? 'ew-resize' : 'ns-resize' }}
              onPointerDown={(e) => {
                if (locked) return
                e.stopPropagation()
                const svgEl = e.currentTarget.ownerSVGElement
                if (!svgEl) return
                svgEl.setPointerCapture(e.pointerId)
                setFrozenVb(vb)
                if (typeof target === 'object') {
                  setSelectedPatioId(target.patioId)
                  setSelectedBubbleId(null)
                }
                setDragState({
                  kind: 'outline-edge',
                  target,
                  edgeIndex: idx,
                  isVertical,
                  vb,
                  svgEl,
                })
              }}
            >
              <line
                x1={p1[0]}
                y1={-p1[1]}
                x2={p2[0]}
                y2={-p2[1]}
                stroke="transparent"
                strokeWidth={1.6}
              />
              <rect
                x={midX - 2.3}
                y={midY - 1.1}
                width={4.6}
                height={2.2}
                rx={0.7}
                fill={hasConflict ? '#881337' : isPinned ? '#422006' : '#0f172a'}
                stroke={stroke}
                strokeWidth={0.3}
              />
              <text
                x={midX}
                y={midY + 0.45}
                textAnchor="middle"
                fontSize={1.25}
                fontWeight={600}
                fill={hasConflict ? '#fecdd3' : isPinned ? '#fef08a' : '#cbd5e1'}
              >
                {isPinned ? `📌${Math.round(lenFt)}'` : `${Math.round(lenFt)}'`}
              </text>
            </g>
          )}
          {/* Piece 2 (Point 9): '+' handle in the middle of each house/L2 side >= 24 ft to split into L/T/U */}
          {!locked &&
            (target === 'house' || target === 'l2') &&
            (isVertical || isHorizontal) &&
            lenFt >= 24 && (
              <g
                data-testid={`outline-add-corner-${testPrefix}-${idx}`}
                style={{ cursor: isVertical ? 'ew-resize' : 'ns-resize' }}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  const svgEl = e.currentTarget.ownerSVGElement
                  if (!svgEl) return
                  svgEl.setPointerCapture(e.pointerId)
                  setFrozenVb(vb)
                  setDragState({
                    kind: 'outline-add-corner',
                    target,
                    edgeIndex: idx,
                    baseDoc: doc,
                    vb,
                    svgEl,
                  })
                }}
              >
                <circle
                  cx={isHorizontal ? midX + 3.8 : midX}
                  cy={isVertical ? midY + 2.6 : midY}
                  r={1.15}
                  fill="#0f172a"
                  stroke="#facc15"
                  strokeWidth={0.32}
                />
                <text
                  x={isHorizontal ? midX + 3.8 : midX}
                  y={(isVertical ? midY + 2.6 : midY) + 0.48}
                  textAnchor="middle"
                  fontSize={1.45}
                  fontWeight={800}
                  fill="#fef08a"
                >
                  +
                </text>
              </g>
            )}
        </g>
      )
    })
  }

  const renderOutlineCorners = (
    poly: readonly PointFt[] | null | undefined,
    target: 'house' | 'l2',
    testPrefix: string,
  ) => {
    if (!poly || poly.length < 4 || locked) return null
    const hasExtraCorners = poly.length > 4
    return poly.map(([cx, cy], idx) => {
      const removable = hasExtraCorners && canRemoveOutlineCorner(doc, target, idx)
      return (
        <g key={`${testPrefix}-corner-${idx}`}>
          <g
            data-testid={`outline-corner-${testPrefix}-${idx}`}
            style={{ cursor: 'move' }}
            onPointerDown={(e) => {
              if (locked) return
              e.stopPropagation()
              const svgEl = e.currentTarget.ownerSVGElement
              if (!svgEl) return
              svgEl.setPointerCapture(e.pointerId)
              setFrozenVb(vb)
              setDragState({
                kind: 'outline-corner',
                target,
                cornerIndex: idx,
                vb,
                svgEl,
              })
            }}
          >
            <circle cx={cx} cy={-cy} r={2.0} fill="transparent" />
            <rect
              x={cx - 1.0}
              y={-cy - 1.0}
              width={2.0}
              height={2.0}
              rx={0.4}
              fill="#0f172a"
              stroke="#facc15"
              strokeWidth={0.38}
            />
          </g>
          {removable && (
            <g
              data-testid={`outline-remove-corner-${testPrefix}-${idx}`}
              style={{ cursor: 'pointer' }}
              onPointerDown={(e) => {
                e.stopPropagation()
                onUpdateDoc(removeOutlineCorner(doc, target, idx))
              }}
            >
              <circle cx={cx + 1.85} cy={-cy - 1.85} r={1.05} fill="#4c0519" stroke="#fb7185" strokeWidth={0.28} />
              <text
                x={cx + 1.85}
                y={-cy - 1.42}
                textAnchor="middle"
                fontSize={1.3}
                fontWeight={800}
                fill="#fecdd3"
              >
                ×
              </text>
            </g>
          )}
        </g>
      )
    })
  }

  const renderDirectionBadges = () => {
    const items: Array<{
      key: 'driveway' | 'view' | 'front_door'
      label: string
      side: CardinalSide
      bg: string
      border: string
      text: string
      slotOffset: number
    }> = [
      {
        key: 'driveway',
        label: `DRIVEWAY (${doc.directions.driveway})`,
        side: doc.directions.driveway,
        bg: '#422006',
        border: '#f59e0b',
        text: '#fde68a',
        slotOffset: -10,
      },
      {
        key: 'view',
        label: `VIEW (${doc.directions.view})`,
        side: doc.directions.view,
        bg: '#083344',
        border: '#22d3ee',
        text: '#a5f3fc',
        slotOffset: 0,
      },
    ]
    if (doc.directions.front_door) {
      items.push({
        key: 'front_door',
        label: `FRONT DOOR (${doc.directions.front_door})`,
        side: doc.directions.front_door,
        bg: '#1e1b4b',
        border: '#818cf8',
        text: '#e0e7ff',
        slotOffset: 10,
      })
    }

    const margin = 5.5
    // R10: the soft light runs along the house wall on the given side (SVG y is the negative of feet y).
    const glowBounds = polygonBounds(doc.outlines.house.polygon_ft) ?? {
      minX: vb.minX + margin,
      minY: vb.minY + margin,
      maxX: vb.maxX - margin,
      maxY: vb.maxY - margin,
    }
    const sideGlow = (side: CardinalSide): { x1: number; y1: number; x2: number; y2: number } => {
      const { minX, minY, maxX, maxY } = glowBounds
      if (side === 'N') return { x1: minX, y1: -maxY, x2: maxX, y2: -maxY }
      if (side === 'S') return { x1: minX, y1: -minY, x2: maxX, y2: -minY }
      if (side === 'E') return { x1: maxX, y1: -minY, x2: maxX, y2: -maxY }
      return { x1: minX, y1: -minY, x2: minX, y2: -maxY }
    }
    return items.map((it) => {
      const sameSideCount = items.filter((o) => o.side === it.side).length
      const shift = sameSideCount > 1 ? it.slotOffset : 0
      let bx = houseCenter[0]
      let by = houseCenter[1]
      if (it.side === 'N') {
        bx = houseCenter[0] + shift
        by = vb.maxY - margin
      } else if (it.side === 'S') {
        bx = houseCenter[0] + shift
        by = vb.minY + margin
      } else if (it.side === 'E') {
        bx = vb.maxX - margin - 3
        by = houseCenter[1] + shift * 0.6
      } else {
        bx = vb.minX + margin + 3
        by = houseCenter[1] + shift * 0.6
      }
      // R10: while this label is being dragged it is drawn at the pointer, not in its slot.
      const liveDrag =
        dragState && dragState.kind === 'direction-pill' && dragState.dirKey === it.key ? dragState : null
      const travelling = Boolean(liveDrag && liveDrag.moved && liveDrag.ptrFt)
      const sx = travelling && liveDrag?.ptrFt ? liveDrag.ptrFt[0] : bx
      const sy = travelling && liveDrag?.ptrFt ? -liveDrag.ptrFt[1] : -by
      const w = it.key === 'front_door' ? 16 : 13.5
      const chooserOpen = directionChooser === it.key && !locked
      return (
        <g
          key={it.key}
          data-testid={`direction-pill-${it.key}`}
          data-dragging={travelling ? 'true' : undefined}
          data-x-ft={sx.toFixed(2)}
          data-y-ft={(-sy).toFixed(2)}
          style={{ cursor: locked ? 'default' : travelling ? 'grabbing' : 'grab' }}
          onPointerDown={(e) => {
            if (locked) return
            e.stopPropagation()
            const svgEl = e.currentTarget.ownerSVGElement
            if (!svgEl) return
            svgEl.setPointerCapture(e.pointerId)
            setFrozenVb(vb)
            const [dx, dy] = clientToWorldFt(e.clientX, e.clientY, svgEl, vb)
            setDragState({
              kind: 'direction-pill',
              dirKey: it.key,
              center: houseCenter,
              startFt: [dx, dy],
              slotFt: [bx, by],
              ptrFt: null,
              moved: false,
              side: it.side,
              startSide: it.side,
              vb,
              svgEl,
            })
          }}
        >
          {/* R10: a soft light along the outside wall the label would land on while it travels. */}
          {travelling && liveDrag && (
            <line
              data-testid={`direction-side-glow-${liveDrag.side}`}
              data-for={it.key}
              x1={sideGlow(liveDrag.side).x1}
              y1={sideGlow(liveDrag.side).y1}
              x2={sideGlow(liveDrag.side).x2}
              y2={sideGlow(liveDrag.side).y2}
              stroke={it.border}
              strokeWidth={1.6}
              strokeLinecap="round"
              opacity={0.55}
              pointerEvents="none"
            />
          )}
          <rect
            x={sx - w * 0.5}
            y={sy - 1.8}
            width={w}
            height={3.6}
            rx={1.8}
            fill={it.bg}
            stroke={it.border}
            strokeWidth={0.45}
          />
          <text
            x={sx - (it.key === 'front_door' ? 1.1 : 0)}
            y={sy + 0.55}
            textAnchor="middle"
            fontSize={1.45}
            fontWeight={700}
            fill={it.text}
          >
            {it.label}
          </text>
          {it.key === 'front_door' && !locked && (
            <g
              data-testid="omit-front-door"
              style={{ cursor: 'pointer' }}
              onPointerDown={(e) => {
                e.stopPropagation()
                onUpdateDoc(setDirections(doc, { front_door: null }))
              }}
            >
              <circle cx={sx + w * 0.5 - 1.8} cy={sy} r={1.1} fill="#312e81" />
              <text x={sx + w * 0.5 - 1.8} y={sy + 0.5} textAnchor="middle" fontSize={1.4} fill="#fda4af">
                ×
              </text>
            </g>
          )}

          {/* R10: a click (press and let go without a drag) opens these four buttons at the label.
              One press sets the direction and closes them; a press anywhere else closes them. */}
          {chooserOpen && (
            <g data-testid={`direction-chooser-${it.key}`}>
              {DIRECTION_CHOICES.map((choice, ci) => {
                const bw = 7.4
                const bh = 3.2
                const cx = sx - bw * 1.5 - 0.6 + ci * (bw + 0.4)
                const cy = sy + 2.6
                return (
                  <g
                    key={choice.side}
                    data-testid={`direction-choice-${it.key}-${choice.side}`}
                    style={{ cursor: 'pointer' }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      setDirectionChooser(null)
                      if (doc.directions[it.key] !== choice.side) {
                        onUpdateDoc(setDirections(doc, { [it.key]: choice.side }))
                      }
                    }}
                  >
                    <rect
                      x={cx}
                      y={cy}
                      width={bw}
                      height={bh}
                      rx={1.1}
                      fill="#0f172a"
                      stroke={it.border}
                      strokeWidth={0.35}
                    />
                    <text
                      x={cx + bw * 0.5}
                      y={cy + bh * 0.5 + 0.5}
                      textAnchor="middle"
                      fontSize={1.3}
                      fontWeight={700}
                      fill={it.text}
                    >
                      {choice.label}
                    </text>
                  </g>
                )
              })}
            </g>
          )}
        </g>
      )
    })
  }

  const renderLotUnderlay = (lot: BubbleLotUnderlay) => {
    const s = Math.max(1, Math.min(2.8, Math.hypot(vb.w, vb.h) / 145))
    const roadTagW = Math.max(18 * s, (lot.road.label.length * 0.88 + 4) * s)
    const roadTagH = 3.2 * s
    const nx = vb.maxX - 7.8 * s
    const ny = -vb.maxY + 8.6 * s
    return (
      <g
        data-testid="bubble-lot-underlay"
        data-lot-origin-ft={`${lot.lotOriginBubbleFt[0]},${lot.lotOriginBubbleFt[1]}`}
        data-house-anchor-ft={`${lot.houseAnchorFt[0]},${lot.houseAnchorFt[1]}`}
        data-house-east-ft={lot.housePlacement.eastFt}
        data-house-north-ft={lot.housePlacement.northFt}
        data-house-rotation-deg={lot.housePlacement.rotationDeg}
        pointerEvents="none"
      >
        {/* Road side band, road edge highlight, centerline & road label */}
        <g data-testid="lot-road-side">
          {lot.road.bandPolygonFt.length >= 3 && (
            <polygon
              data-testid="lot-road-band"
              points={polyToSvgPoints(lot.road.bandPolygonFt)}
              fill="#1e293b"
              fillOpacity={0.62}
              stroke="#475569"
              strokeWidth={0.32 * s}
              strokeLinejoin="miter"
            />
          )}
          {lot.road.centerlineFt.length >= 2 && (
            <polyline
              points={polyToSvgPoints(lot.road.centerlineFt)}
              fill="none"
              stroke="#eab308"
              strokeOpacity={0.55}
              strokeWidth={0.32 * s}
              strokeDasharray={`${2.2 * s},${1.6 * s}`}
            />
          )}
          <line
            data-testid="lot-road-edge"
            x1={lot.road.edgeFt[0][0]}
            y1={-lot.road.edgeFt[0][1]}
            x2={lot.road.edgeFt[1][0]}
            y2={-lot.road.edgeFt[1][1]}
            stroke="#f59e0b"
            strokeWidth={0.95 * s}
            strokeLinecap="butt"
          />
          <g
            transform={`translate(${lot.road.labelPosFt[0]}, ${-lot.road.labelPosFt[1]}) rotate(${lot.road.labelAngleDeg})`}
          >
            <rect
              x={-roadTagW * 0.5}
              y={-roadTagH * 0.5}
              width={roadTagW}
              height={roadTagH}
              rx={0.9 * s}
              fill="#0f172a"
              fillOpacity={0.92}
              stroke="#f59e0b"
              strokeWidth={0.32 * s}
            />
            <text
              data-testid="lot-road-label"
              x={0}
              y={0.48 * s}
              textAnchor="middle"
              fontSize={1.38 * s}
              fontWeight={700}
              fill="#fde68a"
            >
              {lot.road.label}
            </text>
          </g>
        </g>

        {/* Lot boundary lines, corner pins & edge lengths in feet */}
        <g data-testid="lot-lines">
          <polygon
            data-testid="lot-parcel-polygon"
            points={polyToSvgPoints(lot.parcelVerticesFt)}
            fill="#10b981"
            fillOpacity={0.04}
            stroke="#facc15"
            strokeWidth={0.72 * s}
            strokeDasharray={`${3.4 * s},${1.2 * s},${0.8 * s},${1.2 * s}`}
          />
          {lot.parcelVerticesFt.map(([vx, vy], idx) => (
            <circle
              key={`lot-pin-${idx}`}
              cx={vx}
              cy={-vy}
              r={0.82 * s}
              fill="#0f172a"
              stroke="#facc15"
              strokeWidth={0.38 * s}
            />
          ))}
          {lot.parcelEdges.map((edge) => {
            const label = `${edge.lengthFt}'`
            const tagW = Math.max(6.4 * s, (label.length * 0.85 + 2.4) * s)
            const tagH = 2.4 * s
            return (
              <g key={`lot-edge-len-${edge.index}`} data-testid={`lot-edge-length-${edge.index}`}>
                <rect
                  x={edge.labelPosFt[0] - tagW * 0.5}
                  y={-edge.labelPosFt[1] - tagH * 0.5}
                  width={tagW}
                  height={tagH}
                  rx={0.65 * s}
                  fill="#0f172a"
                  fillOpacity={0.88}
                  stroke="#a16207"
                  strokeWidth={0.28 * s}
                />
                <text
                  x={edge.labelPosFt[0]}
                  y={-edge.labelPosFt[1] + 0.44 * s}
                  textAnchor="middle"
                  fontSize={1.2 * s}
                  fontWeight={600}
                  fill="#fef08a"
                >
                  {label}
                </text>
              </g>
            )
          })}
        </g>

        {/* Setback lines & distances when the lot has setbacks */}
        {lot.hasSetbacks && lot.setbackPolygonFt.length >= 3 && (
          <g data-testid="lot-setback-lines">
            <polygon
              data-testid="lot-setback-polygon"
              points={polyToSvgPoints(lot.setbackPolygonFt)}
              fill="none"
              stroke="#ef6461"
              strokeWidth={0.55 * s}
              strokeDasharray={`${1.9 * s},${1.2 * s}`}
            />
            {lot.setbackEdges.map((sb) => {
              const label = `${sb.distFt}' ${sb.kind}`
              const tagW = Math.max(9.6 * s, (label.length * 0.8 + 2.4) * s)
              const tagH = 2.45 * s
              return (
                <g key={`lot-sb-${sb.index}`} data-testid={`lot-setback-distance-${sb.index}`}>
                  <rect
                    x={sb.midFt[0] - tagW * 0.5}
                    y={-sb.midFt[1] - tagH * 0.5}
                    width={tagW}
                    height={tagH}
                    rx={0.65 * s}
                    fill="#1f1016"
                    fillOpacity={0.92}
                    stroke="#ef6461"
                    strokeWidth={0.28 * s}
                  />
                  <text
                    x={sb.midFt[0]}
                    y={-sb.midFt[1] + 0.44 * s}
                    textAnchor="middle"
                    fontSize={1.18 * s}
                    fontWeight={600}
                    fill="#fecaca"
                  >
                    {label}
                  </text>
                </g>
              )
            })}
          </g>
        )}

        {/* True North arrow */}
        <g
          data-testid="lot-north-arrow"
          data-angle-deg={lot.northArrowAngleDeg}
          transform={`translate(${nx}, ${ny}) rotate(${lot.northArrowAngleDeg})`}
        >
          <circle r={4.5 * s} fill="#0f172a" fillOpacity={0.92} stroke="#facc15" strokeWidth={0.38 * s} />
          <polygon
            points={`0,${-3.3 * s} ${1.25 * s},${0.9 * s} 0,${0.15 * s}`}
            fill="#facc15"
          />
          <polygon
            points={`0,${-3.3 * s} ${-1.25 * s},${0.9 * s} 0,${0.15 * s}`}
            fill="#fef08a"
          />
          <text
            x={0}
            y={2.95 * s}
            textAnchor="middle"
            fontSize={1.55 * s}
            fontWeight={800}
            fill="#fef08a"
          >
            N
          </text>
        </g>
      </g>
    )
  }

  const renderStoreySvg = (storey: 'L1' | 'L2', testId: string) => {
    const storeyBubbles = doc.bubbles.filter((b) => b.storey === storey)
    const l1Bubbles = doc.bubbles.filter((b) => b.storey === 'L1')
    const squaredRooms = (conceptPlan?.rooms ?? []).filter((r) => r.storey === storey)

    const hallwayPreview =
      dragState && dragState.kind === 'hallway-draw' && dragState.storey === storey
        ? computeHallwayFromDrag(dragState.startFt, dragState.endFt)
        : null

    return (
      <svg
        data-testid={testId}
        viewBox={`${vb.minX} ${-vb.maxY} ${vb.w} ${vb.h}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full block select-none bg-[#0b0f17] rounded-xl"
        style={{ touchAction: 'none', cursor: hallwayToolActive && !locked ? 'crosshair' : undefined }}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => {
          if (draggingPaletteChip && !locked) {
            const [wx, wy] = clientToWorldFt(e.clientX, e.clientY, e.currentTarget, vb)
            const res = dropPaletteRoomOnMap(doc, draggingPaletteChip, [wx, wy], storey)
            if (res.ok) {
              onUpdateDoc(res.doc)
              setSelectedBubbleId(res.bubble.id)
              onPaletteRoomDropped?.({ ok: true })
            } else {
              onPaletteRoomDropped?.({ ok: false, message: res.message })
            }
            return
          }
          handlePointerUp(e)
        }}
        onPointerCancel={handlePointerUp}
        onPointerDown={(e) => {
          setSelectedBubbleId(null)
          setSelectedPatioId(null)
          // R10: a press anywhere but on a choice closes the four buttons without a change.
          setDirectionChooser(null)
          if (hallwayToolActive && !locked) {
            const svgEl = e.currentTarget
            try {
              svgEl.setPointerCapture(e.pointerId)
            } catch {
              // synthetic pointer events without DOM capture
            }
            setFrozenVb(vb)
            const [wx, wy] = clientToWorldFt(e.clientX, e.clientY, svgEl, vb)
            setDragState({
              kind: 'hallway-draw',
              storey,
              startFt: [wx, wy],
              endFt: [wx, wy],
              vb,
              svgEl,
            })
          }
        }}
      >
        <defs>
          <pattern id={`grid10-${storey}`} width={10} height={10} patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#1e293b" strokeWidth={0.22} />
          </pattern>
        </defs>
        <rect x={vb.minX - 50} y={-vb.maxY - 50} width={vb.w + 100} height={vb.h + 100} fill={`url(#grid10-${storey})`} />

        {/* Lot underlay: lot lines, setbacks with distances, road side, north arrow (no topography lines) */}
        {showLot && lotUnderlay && renderLotUnderlay(lotUnderlay)}

        {/* Squared plan + auto guest closets wireframe overlay */}
        {showSquaredWireframe &&
          squaredRooms.map((sr) => {
            if (sr.rect_ft) {
              const [rx, ry, rw, rd] = sr.rect_ft
              return (
                <g key={`sq-${sr.code}`} opacity={0.45}>
                  <rect
                    x={rx}
                    y={-(ry + rd)}
                    width={rw}
                    height={rd}
                    fill={sr.kind === 'closet' ? 'rgba(56, 189, 248, 0.14)' : 'none'}
                    stroke={sr.kind === 'closet' ? '#38bdf8' : '#64748b'}
                    strokeWidth={0.28}
                  />
                  {sr.kind === 'closet' && (
                    <text x={rx + rw * 0.5} y={-(ry + rd * 0.5) + 0.4} textAnchor="middle" fontSize={1.1} fill="#7dd3fc">
                      CL
                    </text>
                  )}
                </g>
              )
            }
            if (sr.polygon_ft && sr.polygon_ft.length >= 3) {
              return (
                <polygon
                  key={`sq-${sr.code}`}
                  points={polyToSvgPoints(sr.polygon_ft)}
                  fill="none"
                  stroke="#64748b"
                  strokeWidth={0.28}
                  opacity={0.45}
                />
              )
            }
            return null
          })}

        {/* Choice 6: On Level 2, show L1 ghost + locked L1 outer boundary + 8.0 ft blue wet-room plumbing halos */}
        {storey === 'L2' && (
          <g data-testid="l2-underlay-ghost">
            {doc.outlines.house.polygon_ft && (
              <polygon
                points={polyToSvgPoints(doc.outlines.house.polygon_ft)}
                fill="rgba(15, 23, 42, 0.35)"
                stroke="#475569"
                strokeWidth={0.45}
                strokeDasharray="1.6 1.2"
              />
            )}
            {l1Bubbles.map((lb) => {
              const r = bubbleRadiusFt(lb.area_sf)
              const isWet = WET_ROOM_KINDS.has(lb.kind)
              return (
                <g key={`ghost-${lb.id}`}>
                  <circle cx={lb.cx_ft} cy={-lb.cy_ft} r={r} fill="#334155" opacity={0.18} stroke="#64748b" strokeWidth={0.25} />
                  <text x={lb.cx_ft} y={-lb.cy_ft + 0.4} textAnchor="middle" fontSize={1.3} fill="#64748b" opacity={0.6}>
                    L1 {lb.name}
                  </text>
                  {isWet && (
                    <g data-testid={`wet-stack-halo-${lb.id}`}>
                      <circle
                        cx={lb.cx_ft}
                        cy={-lb.cy_ft}
                        r={r + 8}
                        fill="rgba(56, 189, 248, 0.05)"
                        stroke="#38bdf8"
                        strokeWidth={0.35}
                        strokeDasharray="1.4 1.0"
                      />
                      <text x={lb.cx_ft} y={-(lb.cy_ft + r + 6.3)} textAnchor="middle" fontSize={1.15} fill="#38bdf8">
                        8ft Plumbing Stack
                      </text>
                    </g>
                  )}
                </g>
              )
            })}
          </g>
        )}

        {/* Room Bubbles + Rim Resize + Notes + Outside-Rim Glass Notes */}
        {[...storeyBubbles].sort((a, b) => (a.id === selectedBubbleId ? 1 : b.id === selectedBubbleId ? -1 : 0)).map((b: BubbleItem) => {
          const r = bubbleRadiusFt(b.area_sf)
          const colors = bubbleColors(b.kind)
          const isSelected = selectedBubbleId === b.id
          const hasConflict = conflictBubbleIds.has(b.id)
          const stroke = hasConflict ? '#f43f5e' : isSelected ? '#facc15' : colors.stroke
          const rimAngle = -Math.PI / 6
          const rimX = b.cx_ft + r * Math.cos(rimAngle)
          const rimY = -(b.cy_ft + r * Math.sin(rimAngle))

          return (
            <g key={b.id} data-testid={`bubble-group-${b.id}`}>
              <g
                data-testid={`bubble-node-${b.id}`}
                style={{ cursor: locked ? 'default' : 'grab' }}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  setSelectedBubbleId(b.id)
                  setSelectedPatioId(null)
                  if (locked) return
                  const svgEl = e.currentTarget.ownerSVGElement
                  if (!svgEl) return
                  svgEl.setPointerCapture(e.pointerId)
                  setFrozenVb(vb)
                  const [wx, wy] = clientToWorldFt(e.clientX, e.clientY, svgEl, vb)
                  setDragState({
                    kind: 'bubble-move',
                    bubbleId: b.id,
                    storey,
                    offsetX: wx - b.cx_ft,
                    offsetY: wy - b.cy_ft,
                    vb,
                    svgEl,
                  })
                }}
              >
                <circle
                  cx={b.cx_ft}
                  cy={-b.cy_ft}
                  r={r}
                  fill={hasConflict ? 'rgba(244, 63, 94, 0.28)' : colors.fill}
                  stroke={stroke}
                  strokeWidth={isSelected || hasConflict ? 0.65 : 0.4}
                />
                <text
                  x={b.cx_ft}
                  y={-b.cy_ft - (b.notes.length > 0 ? 1.2 : 0.2)}
                  textAnchor="middle"
                  fontSize={Math.min(1.85, Math.max(1.2, r * 0.24))}
                  fontWeight={700}
                  fill={hasConflict ? '#fecdd3' : colors.text}
                >
                  {b.name}
                </text>
                <text
                  x={b.cx_ft}
                  y={-b.cy_ft + (b.notes.length > 0 ? 0.35 : 1.35)}
                  textAnchor="middle"
                  fontSize={1.15}
                  fill="#cbd5e1"
                >
                  {Math.round(b.area_sf)} SF
                  {b.ceiling === 'vaulted' ? ' · Vaulted' : ''}
                  {b.stair_group_id ? ' · ⇅ L1+L2' : ''}
                </text>
                {b.notes.slice(0, 2).map((note, nIdx) => (
                  <text
                    key={`${b.id}-n-${nIdx}`}
                    x={b.cx_ft}
                    y={-b.cy_ft + 1.75 + nIdx * 1.35}
                    textAnchor="middle"
                    fontSize={1.08}
                    fontStyle="italic"
                    fill="#fde68a"
                  >
                    “{note}”
                  </text>
                ))}
              </g>

              {/* 360° Rim Resize Ring + Visible Rim Handle */}
              {!locked && (
                <>
                  <circle
                    data-testid={`bubble-rim-ring-${b.id}`}
                    cx={b.cx_ft}
                    cy={-b.cy_ft}
                    r={r}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={1.7}
                    style={{ cursor: 'ew-resize' }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      setSelectedBubbleId(b.id)
                      setSelectedPatioId(null)
                      const svgEl = e.currentTarget.ownerSVGElement
                      if (!svgEl) return
                      svgEl.setPointerCapture(e.pointerId)
                      setFrozenVb(vb)
                      setDragState({
                        kind: 'bubble-rim',
                        bubbleId: b.id,
                        cx: b.cx_ft,
                        cy: b.cy_ft,
                        vb,
                        svgEl,
                      })
                    }}
                  />
                  <g
                    data-testid={`bubble-rim-${b.id}`}
                    style={{ cursor: 'nwse-resize' }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      setSelectedBubbleId(b.id)
                      setSelectedPatioId(null)
                      const svgEl = e.currentTarget.ownerSVGElement
                      if (!svgEl) return
                      svgEl.setPointerCapture(e.pointerId)
                      setFrozenVb(vb)
                      setDragState({
                        kind: 'bubble-rim',
                        bubbleId: b.id,
                        cx: b.cx_ft,
                        cy: b.cy_ft,
                        vb,
                        svgEl,
                      })
                    }}
                  >
                    <circle cx={rimX} cy={rimY} r={1.8} fill="transparent" />
                    <circle cx={rimX} cy={rimY} r={1.15} fill="#0f172a" stroke={stroke} strokeWidth={0.35} />
                    <circle cx={rimX} cy={rimY} r={0.45} fill={stroke} />
                  </g>
                </>
              )}

              {/* R5: Outside-Rim Glass Notes */}
              {b.glass.map((g, gIdx) => {
                const [ux, uy] = cardinalUnitVec(g.side)
                const gx = b.cx_ft + ux * (r + 1.3)
                const gy = -(b.cy_ft + uy * (r + 1.3))
                const tagW = Math.max(7.5, Math.min(13, g.note.length * 0.75 + 3))
                return (
                  <g
                    key={`${b.id}-glass-${gIdx}`}
                    data-testid={`bubble-glass-${b.id}-${gIdx}`}
                    style={{ cursor: locked ? 'default' : 'grab' }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      setSelectedBubbleId(b.id)
                      setSelectedPatioId(null)
                      if (locked) return
                      const svgEl = e.currentTarget.ownerSVGElement
                      if (!svgEl) return
                      svgEl.setPointerCapture(e.pointerId)
                      setFrozenVb(vb)
                      setDragState({
                        kind: 'glass-rim',
                        bubbleId: b.id,
                        glassIdx: gIdx,
                        cx: b.cx_ft,
                        cy: b.cy_ft,
                        vb,
                        svgEl,
                      })
                    }}
                  >
                    <rect
                      x={gx - tagW * 0.5}
                      y={gy - 1.05}
                      width={tagW}
                      height={2.1}
                      rx={1.0}
                      fill="#083344"
                      stroke="#22d3ee"
                      strokeWidth={0.32}
                    />
                    <text x={gx} y={gy + 0.4} textAnchor="middle" fontSize={1.05} fontWeight={600} fill="#a5f3fc">
                      🪟 {g.note} ({g.side})
                    </text>
                  </g>
                )
              })}
            </g>
          )
        })}

        {/* R6: Automatic & Hand-Adjustable Outlines */}
        {storey === 'L1' && (
          <g data-testid="outlines-layer-l1">
            {doc.outlines.patios.map((p) => (
              <g key={p.id}>
                {p.polygon_ft && (
                  <polygon
                    points={polyToSvgPoints(p.polygon_ft)}
                    fill="rgba(20, 184, 166, 0.08)"
                    stroke="none"
                    pointerEvents="none"
                  />
                )}
                {renderOutlineEdges(p.polygon_ft, { patioId: p.id }, p.mode, p.pinned_edges ?? [], '#2dd4bf', p.id)}
                <g
                  data-testid={`patio-label-${p.id}`}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    setSelectedPatioId(p.id)
                    setSelectedBubbleId(null)
                  }}
                >
                  <rect
                    x={p.label_xy_ft[0] - 5.5}
                    y={-p.label_xy_ft[1] - 1.3}
                    width={11}
                    height={2.6}
                    rx={0.8}
                    fill="#042f2e"
                    stroke={selectedPatioId === p.id ? '#facc15' : '#2dd4bf'}
                    strokeWidth={0.35}
                  />
                  <text x={p.label_xy_ft[0]} y={-p.label_xy_ft[1] + 0.45} textAnchor="middle" fontSize={1.25} fill="#99f6e4">
                    {p.name}
                  </text>
                </g>
              </g>
            ))}

            {doc.outlines.connector.polygon_ft && (
              <polygon
                points={polyToSvgPoints(doc.outlines.connector.polygon_ft)}
                fill="rgba(148, 163, 184, 0.08)"
                stroke="#94a3b8"
                strokeWidth={0.4}
                strokeDasharray="1.2 1.0"
              />
            )}

            {doc.outlines.garage.polygon_ft && (
              <polygon
                points={polyToSvgPoints(doc.outlines.garage.polygon_ft)}
                fill="rgba(100, 116, 139, 0.09)"
                stroke="none"
                pointerEvents="none"
              />
            )}
            {renderOutlineEdges(
              doc.outlines.garage.polygon_ft,
              'garage',
              doc.outlines.garage.mode,
              doc.outlines.garage.pinned_edges,
              '#94a3b8',
              'garage',
            )}

            {doc.outlines.house.polygon_ft && (
              <polygon
                points={polyToSvgPoints(doc.outlines.house.polygon_ft)}
                fill="rgba(234, 179, 8, 0.05)"
                stroke="none"
                pointerEvents="none"
              />
            )}
            {renderOutlineEdges(
              doc.outlines.house.polygon_ft,
              'house',
              doc.outlines.house.mode,
              doc.outlines.house.pinned_edges,
              '#cbd5e1',
              'house',
            )}
            {renderOutlineCorners(doc.outlines.house.polygon_ft, 'house', 'house')}
          </g>
        )}

        {storey === 'L2' && doc.outlines.l2.polygon_ft && (
          <g data-testid="outlines-layer-l2">
            <polygon points={polyToSvgPoints(doc.outlines.l2.polygon_ft)} fill="rgba(234, 179, 8, 0.05)" stroke="none" pointerEvents="none" />
            {renderOutlineEdges(doc.outlines.l2.polygon_ft, 'l2', doc.outlines.l2.mode, doc.outlines.l2.pinned_edges, '#cbd5e1', 'l2')}
            {renderOutlineCorners(doc.outlines.l2.polygon_ft, 'l2', 'l2')}
          </g>
        )}

        {hallwayPreview && (
          <g data-testid="hallway-draw-preview" pointerEvents="none">
            <rect
              x={hallwayPreview.rect_ft[0]}
              y={-(hallwayPreview.rect_ft[1] + hallwayPreview.rect_ft[3])}
              width={hallwayPreview.rect_ft[2]}
              height={hallwayPreview.rect_ft[3]}
              fill="rgba(245, 158, 11, 0.26)"
              stroke="#fbbf24"
              strokeWidth={0.55}
              strokeDasharray="1.2 0.8"
            />
            <text
              x={hallwayPreview.cx_ft}
              y={-hallwayPreview.cy_ft + 0.45}
              textAnchor="middle"
              fontSize={1.3}
              fontWeight={700}
              fill="#fde68a"
            >
              Hallway {hallwayPreview.length_ft}&apos; × 4&apos; ({hallwayPreview.area_sf} SF)
            </text>
          </g>
        )}

        {renderDirectionBadges()}
      </svg>
    )
  }

  const outlineConflict = refusals.find((r) => r.code.startsWith('outline_'))

  return (
    <div className="flex flex-col gap-2 flex-1 min-h-[460px] lg:min-h-0" data-testid="bubble-canvas-editor">
      {/* Stage controls: Level 1 / Level 2 / Side-by-Side + Directions quick bar + Wireframe + Zoom */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className="inline-flex items-center rounded-lg border border-bh-border bg-bh-card p-0.5">
          <button
            type="button"
            onClick={() => onChangeStorey('L1', false)}
            data-testid="level-btn-L1"
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
              !splitStoreys && activeStorey === 'L1' ? 'bg-gold text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Level 1
          </button>
          {doc.brief.storeys >= 2 ? (
            <>
              <button
                type="button"
                onClick={() => onChangeStorey('L2', false)}
                data-testid="level-btn-L2"
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  !splitStoreys && activeStorey === 'L2' ? 'bg-gold text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Level 2
              </button>
              <button
                type="button"
                onClick={() => onChangeStorey(activeStorey, true)}
                data-testid="level-btn-split"
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  splitStoreys ? 'bg-gold text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Side-by-Side (L1 | L2)
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={locked}
              onClick={() => onToggleTwoStoreys(2)}
              data-testid="btn-enable-l2"
              className="rounded-md px-2 py-1 text-[11px] text-slate-400 hover:text-gold-light"
            >
              + 2nd Storey
            </button>
          )}
        </div>

        {!doc.directions.front_door && !locked && (
          <button
            type="button"
            onClick={() => onUpdateDoc(setDirections(doc, { front_door: doc.directions.driveway }))}
            data-testid="restore-front-door"
            className="rounded-lg border border-indigo-500/50 bg-indigo-950/40 px-2.5 py-1 text-[11px] text-indigo-200 hover:border-indigo-400"
          >
            + Add Front Door Label
          </button>
        )}

        {(conceptPlan?.rooms?.length ?? 0) > 0 && (
          <button
            type="button"
            onClick={() => setShowSquaredWireframe((v) => !v)}
            data-testid="toggle-squared-wireframe"
            className={`rounded-lg border px-2.5 py-1 text-[11px] ${
              showSquaredWireframe
                ? 'border-sky-500/60 bg-sky-950/40 text-sky-200'
                : 'border-bh-border bg-bh-card text-slate-400'
            }`}
          >
            Squared Rooms Overlay {showSquaredWireframe ? 'ON' : 'OFF'}
          </button>
        )}

        {lotUnderlay && (
          <button
            type="button"
            role="switch"
            aria-checked={showLot}
            onClick={() => setShowLot((v) => !v)}
            data-testid="toggle-lot-underlay"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              showLot
                ? 'border-amber-400/70 bg-amber-950/50 text-amber-200'
                : 'border-bh-border bg-bh-card text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>Lot</span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                showLot ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {showLot ? 'ON' : 'OFF'}
            </span>
          </button>
        )}

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.max(0.65, Number((z / 1.2).toFixed(2))))}
            className="btn-secondary-sm"
          >
            −
          </button>
          <span className="text-[11px] text-slate-400 tabular-nums w-11 text-center">
            {Math.round(zoomScale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.min(2.5, Number((z * 1.2).toFixed(2))))}
            className="btn-secondary-sm"
          >
            +
          </button>
          <button type="button" onClick={() => setZoomScale(1)} className="btn-secondary-sm">
            Fit
          </button>
        </div>
      </div>

      {/* R6 Non-destructive Outline Conflict Banner */}
      {outlineConflict && (
        <div
          className="rounded-lg border border-rose-500/70 bg-rose-950/60 px-3 py-1.5 text-xs text-rose-100 flex flex-wrap items-center justify-between gap-2"
          data-testid="outline-conflict-banner"
        >
          <span>⚠ {outlineConflict.message}</span>
          {outlineConflict.outline_target && !locked && (
            <button
              type="button"
              onClick={() => {
                const t = outlineConflict.outline_target!
                const target =
                  t === 'house' || t === 'garage' || t === 'l2' ? t : { patioId: t }
                onUpdateDoc(resetOutlineToAuto(doc, target, outlineConflict.pinned_edge ?? undefined))
              }}
              data-testid="btn-refit-conflicting-edge"
              className="rounded border border-rose-300/60 bg-rose-900/70 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-800"
            >
              Re-fit edge
            </button>
          )}
        </div>
      )}

      {/* Interactive SVG Canvas (Single Storey or Side-by-Side L1 | L2) */}
      <div className="flex-1 min-h-[380px] lg:min-h-0 rounded-xl border border-bh-border overflow-hidden">
        {splitStoreys && doc.brief.storeys >= 2 ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2 h-full bg-bh-black p-1.5">
            <div className="flex flex-col h-full min-h-[320px] rounded-lg border border-bh-border overflow-hidden">
              <div className="bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                Level 1 — Ground Floor & Outlines
              </div>
              <div className="flex-1 min-h-0">{renderStoreySvg('L1', 'bubbles-svg-L1')}</div>
            </div>
            <div className="flex flex-col h-full min-h-[320px] rounded-lg border border-bh-border overflow-hidden">
              <div className="bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-sky-300">
                Level 2 — Upper Floor (L1 Ghost + 8ft Wet Stack Rings)
              </div>
              <div className="flex-1 min-h-0">{renderStoreySvg('L2', 'bubbles-svg-L2')}</div>
            </div>
          </div>
        ) : (
          renderStoreySvg(activeStorey, `bubbles-svg-${activeStorey}`)
        )}
      </div>

      {/* Inline zero-modal Selected Bubble / Patio Inspector */}
      <SelectedBubbleInspector
        doc={doc}
        selectedBubbleId={selectedBubbleId}
        selectedPatioId={selectedPatioId}
        locked={locked}
        onUpdateDoc={onUpdateDoc}
        onDeleteBubble={deleteBubble}
      />
    </div>
  )
}
