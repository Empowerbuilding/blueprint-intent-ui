'use client'

// Designer Canvas — live studio tab (v1).
// Data: StudioStateV16 from Blueprint's canvas engine via /api/canvas/* proxy.
// Modes: Building Shell | Project Room Studio | 3-Stage Benchmark | Drawing Contract |
// Pattern & Settings Library (see PatternLibrary).
// Freeze-lock: rooms with status "frozen" need an explicit unlock before
// the Redraw button fires (contract ask #2 makes the engine the real guard).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  readRoomParam,
  roomCardHref,
  lastCanvasCookie,
  browserSessionStorage,
  findCanvasRoom,
  readCanvasPlace,
  writeCanvasPlace,
  rememberedRoomId,
  type CanvasPlace,
} from '@/lib/canvas/slim'
import { Pill } from '@/components/pill'
import { isConceptSection, isSiteSection } from '@/lib/vocab'
import { BuildingShellView, type BuildingShellViewProps } from '@/components/canvas/BuildingShellView'
import {
  roomSheetSrc,
  type CanvasPictureInput,
  type ChangeState,
  type EditableSpecField,
  type RedrawResponse,
  type RoomCanvasEntry,
  type RoomStatus,
  type SheetView,
  type StudioStateV16,
  type VectorElement,
  type VectorsResponse,
} from '@/lib/canvas/types'
import { PatternLibrary } from './PatternLibrary'
import { ThreeStageStudio } from './ThreeStageStudio'
import { DrawingContractView, RoomContractBar } from './DrawingContract'
import { useDrawingContract } from './useDrawingContract'
import type { PlanRoom } from '@/lib/canvas/drawing-contract'
import { SiteEditorModal } from '@/components/canvas/site-editor/SiteEditorModal'
import type { SiteEditorBootstrap, SitePlanV2 } from '@/lib/site-editor/types'
import { resolveProjectAddressPresence } from '@/lib/concept-bubbles/site-lot'
// bubblesbuild1b: Concept Layout Bubbles workspace & view switch
import {
  ConceptBubblesWorkspace,
  ConceptStageSwitch,
  SYNTH_DRAFT_CONCEPT_ENTRY,
  MAX_RENDER_POLL_ATTEMPTS,
  RENDER_POLL_INTERVAL_MS,
  RENDER_POLL_MIN_WAIT_MS,
  pollConceptRenderJob,
  formatConceptMakingNotice,
  nextConceptSheetStamp,
  CONCEPT_MAKING_TEXT,
  conceptLoadingStepText,
  type ConceptPackedInfo,
  type ConceptRenderJobStartInfo,
  type ConceptRenderJobState,
  type ConceptRenderJobPollHandle,
} from '@/components/canvas/bubbles/ConceptBubblesWorkspace'

type Mode = 'shell' | 'rooms' | 'library' | '3stage' | 'contract'
type InspectorTab = 'spec' | 'transcripts' | 'shell' | 'standards'

export type ProjectOption = {
  id: string
  name: string
  client?: string
  status?: string
}

// ---- Order 2 (redraw2): Change box helpers (honest notices, pictures, latest outcome) ----

export const MAX_CHANGE_PICTURES = 4
export const MAX_PICTURES_BASE64_BYTES = 13_981_016
export const MAX_PICTURES_DECODED_BYTES = 10 * 1024 * 1024
const ALLOWED_PICTURE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp'])
const ALLOWED_PICTURE_EXT_RE = /\.(png|jpe?g|webp)$/i
const HAS_PICTURE_EXT_RE = /\.[a-z0-9]+$/i

export function inferPictureMimeType(name: string, rawMime: string): string | null {
  const lowerName = name.trim().toLowerCase()
  const mime = rawMime.trim().toLowerCase()
  if (HAS_PICTURE_EXT_RE.test(lowerName) && !ALLOWED_PICTURE_EXT_RE.test(lowerName)) {
    return null
  }
  if (mime) {
    if (!ALLOWED_PICTURE_MIMES.has(mime)) return null
    return mime === 'image/jpg' ? 'image/jpeg' : mime
  }
  if (lowerName.endsWith('.png')) return 'image/png'
  if (lowerName.endsWith('.webp')) return 'image/webp'
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg'
  return null
}

export function parseDataUrlBase64(dataUrl: string): string {
  return dataUrl.replace(/^data:[^,]*;base64,/i, '').replace(/\s+/g, '')
}

export function decodedBase64ByteLength(b64: string): number {
  const clean = b64.replace(/\s+/g, '')
  if (!clean) return 0
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((clean.length * 3) / 4) - pad)
}

export function canSubmitRedraw(opts: {
  isLocked: boolean
  busy: boolean
  dirtyKeyCount: number
  instruction: string
  pictureCount: number
}): boolean {
  return (
    !opts.isLocked &&
    !opts.busy &&
    (opts.dirtyKeyCount > 0 || opts.instruction.trim().length > 0 || opts.pictureCount > 0)
  )
}

export interface RedrawNoticeInput {
  redrawn?: boolean
  changeState?: ChangeState
  reason?: string
  renderMs?: number
  specUpdatesNotApplied?: string[]
}

export function buildRedrawNotice(res: RedrawNoticeInput): {
  tone: 'green' | 'amber' | 'red'
  text: string
} {
  const reason = typeof res.reason === 'string' ? res.reason.trim() : ''
  const msSuffix =
    typeof res.renderMs === 'number' && res.renderMs > 0 ? ` (${Math.round(res.renderMs)}ms)` : ''

  if (res.changeState === 'in_work') {
    const body = reason
      ? /^in\s+work\s*:/i.test(reason)
        ? reason
        : `In work: ${reason}`
      : 'In work: queued for edit session.'
    return { tone: 'amber', text: body }
  }

  if (res.changeState === 'not_done') {
    const body = reason
      ? /^not\s+done\s*:/i.test(reason)
        ? reason
        : `Not done: ${reason}`
      : 'Not done: change was not applied.'
    return { tone: 'red', text: body }
  }

  if (res.changeState === 'done') {
    if (reason) {
      const body = /^done\s*:/i.test(reason) ? reason : `Done: ${reason}`
      return { tone: 'green', text: `${body}${res.redrawn === false ? '' : msSuffix}` }
    }
    if (res.redrawn === true) {
      return {
        tone: 'green',
        text: `Done — Sheet redrawn in ${Math.round(res.renderMs ?? 0)}ms.`,
      }
    }
    return { tone: 'green', text: 'Done.' }
  }

  if (res.redrawn === false) {
    const skipped = Array.isArray(res.specUpdatesNotApplied)
      ? res.specUpdatesNotApplied.filter((k) => typeof k === 'string' && k.trim().length > 0)
      : []
    if (skipped.length > 0) {
      return {
        tone: 'amber',
        text: `No change drawn — sheet unchanged (${skipped.join(', ')} not applied).`,
      }
    }
    return {
      tone: 'amber',
      text: reason || 'No change drawn — sheet unchanged.',
    }
  }

  if (res.redrawn === true) {
    if (reason) {
      return { tone: 'green', text: `Done: ${reason}${msSuffix}` }
    }
    return {
      tone: 'green',
      text: `Sheet redrawn in ${Math.round(res.renderMs ?? 0)}ms.`,
    }
  }

  return {
    tone: 'green',
    text: reason ? `Done: ${reason}${msSuffix}` : `Change applied${msSuffix}.`,
  }
}

export function shouldClearRedrawInputs(res: {
  redrawn?: boolean
  changeState?: ChangeState
}): boolean {
  if (res.changeState === 'done' || res.changeState === 'in_work') return true
  if (res.changeState === 'not_done') return false
  return res.redrawn !== false
}

export function formatChangeStateLabel(state?: ChangeState | string): string {
  if (state === 'done') return 'Done'
  if (state === 'not_done') return 'Not done'
  if (state === 'in_work') return 'In work'
  return String(state || 'Updated')
}

export function changeStateTone(state?: ChangeState | string): 'green' | 'red' | 'amber' {
  if (state === 'done') return 'green'
  if (state === 'not_done') return 'red'
  return 'amber'
}

export function formatOutcomeTimestamp(iso?: string): string {
  if (!iso || typeof iso !== 'string') return ''
  return iso
    .trim()
    .replace('T', ' ')
    .replace(/\.\d+Z$/, ' UTC')
    .replace(/Z$/, ' UTC')
}

function readFileAsPictureInput(file: File): Promise<CanvasPictureInput> {
  return new Promise((resolve, reject) => {
    const mimeType = inferPictureMimeType(file.name, file.type || '')
    if (!mimeType) {
      reject(new Error(`Unsupported image "${file.name}" (use PNG, JPG, or WEBP).`))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : ''
      const dataBase64 = parseDataUrlBase64(raw)
      if (!dataBase64) {
        reject(new Error(`Picture "${file.name}" was empty.`))
        return
      }
      resolve({ name: file.name, mimeType, dataBase64 })
    }
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`))
    reader.readAsDataURL(file)
  })
}
// ---- End Order 2 change box helpers ----

// ---- Sheet fit & mini-map helpers (job sheetview1) ----

export function computeFittedSheetZoom(opts: {
  stageWidth: number
  stageHeight: number
  sheetWidth: number
  sheetHeight: number
  margin?: number
}): number | null {
  const { stageWidth, stageHeight, sheetWidth, sheetHeight, margin = 0.96 } = opts
  if (
    !Number.isFinite(stageWidth) ||
    !Number.isFinite(stageHeight) ||
    !Number.isFinite(sheetWidth) ||
    !Number.isFinite(sheetHeight) ||
    stageWidth <= 0 ||
    stageHeight <= 0 ||
    sheetWidth <= 0 ||
    sheetHeight <= 0
  ) {
    return null
  }
  const raw = Math.min(stageWidth / sheetWidth, stageHeight / sheetHeight) * margin
  return Math.min(1, Math.max(0.25, raw))
}

export function isWholeHouseRoom(room: RoomCanvasEntry | null | undefined): boolean {
  if (!room) return false
  return /floor\s*plan|whole[-\s]?house/i.test(`${room.name ?? ''} ${room.category ?? ''}`)
}

export function hasDrawnRoomPage(room: RoomCanvasEntry | null | undefined): boolean {
  if (!room) return false
  const file = typeof room.sheetFile === 'string' ? room.sheetFile.trim() : ''
  if (!file) return false
  if (/^v0$/i.test(String(room.roomVersion ?? '').trim())) return false
  if (/_sheet_v0\.png(?:[?#]|$)/i.test(file)) return false
  const raw = room as RoomCanvasEntry & { covered?: unknown; prelock?: { covered?: unknown } }
  if (raw.covered || raw.prelock?.covered) return false
  return true
}

export function pickHouseMinimapRoom(
  rooms: readonly RoomCanvasEntry[] | null | undefined,
): RoomCanvasEntry | null {
  if (!Array.isArray(rooms)) return null
  return rooms.find((r) => isWholeHouseRoom(r) && hasDrawnRoomPage(r)) ?? null
}

export function shouldShowHouseMinimap(opts: {
  shellLanding: boolean
  houseRoom: RoomCanvasEntry | null | undefined
  activeRoom: RoomCanvasEntry | null | undefined
}): boolean {
  const { shellLanding, houseRoom, activeRoom } = opts
  if (shellLanding || !houseRoom || !activeRoom) return false
  if (houseRoom.id === activeRoom.id) return false
  return isWholeHouseRoom(houseRoom) && hasDrawnRoomPage(houseRoom)
}
// ---- End sheetview1 helpers ----

const INSPECTOR_TABS: Array<{ key: InspectorTab; label: string }> = [
  { key: 'spec', label: 'Spec Controls' },
  { key: 'transcripts', label: 'Transcripts' },
  { key: 'shell', label: 'Shell & Notes' },
  { key: 'standards', label: 'Standards & Revit' },
]

function fmtStamp(iso?: string): string {
  if (!iso) return ''
  try {
    return `${new Date(iso).toISOString().slice(0, 16).replace('T', ' ')} UTC`
  } catch {
    return iso
  }
}

function formatLwd(lwd: { l?: number; w?: number; d?: number; h?: number; unit?: string }): string {
  const u = lwd.unit && lwd.unit !== 'in' ? ` ${lwd.unit}` : '″'
  const parts: string[] = []
  if (lwd.l != null) parts.push(`L ${lwd.l}${u}`)
  if (lwd.w != null) parts.push(`W ${lwd.w}${u}`)
  if (lwd.d != null) parts.push(`D ${lwd.d}${u}`)
  if (lwd.h != null) parts.push(`H ${lwd.h}${u}`)
  return parts.join(' × ')
}

export const SYNTH_DRAFT_SITE_ENTRY: RoomCanvasEntry = {
  id: 'SITE',
  code: 'SITE',
  name: 'Site plan — draft',
  category: 'Site & Civil',
  level: 'Site',
  sheetFile: '',
  baselineFile: '',
  engine: 'site_canvas_page/2',
  status: 'draft',
  editableSpec: {},
  transcripts: [],
  shellAndNotes: { dimensions: 'Draft Site Plan', revitElements: [], planNotes: [] },
  knowledgeBase: { standardDoc: 'page-a100-2', rules: [] },
}

export function roomNavigatorSubtitle(room: RoomCanvasEntry): string {
  const name = room.name ?? ''
  if (name === SYNTH_DRAFT_SITE_ENTRY.name) return name
  return name.split('—')[1] ?? name
}

export function isSiteCanvasRoom(room: RoomCanvasEntry | null | undefined): boolean {
  if (!room) return false
  return room.id === 'SITE' || isSiteSection(room.code || room.id)
}

export function mergeSavedSiteRoom(
  prevRoom: RoomCanvasEntry | null | undefined,
  saved: { version?: string; room?: RoomCanvasEntry; sitePlan?: SitePlanV2 },
): RoomCanvasEntry | null {
  const base = saved.room ?? prevRoom ?? null
  if (!base) return null
  const nextVersion = saved.room?.roomVersion ?? saved.version ?? prevRoom?.roomVersion
  const prevSpec = base.editableSpec ?? prevRoom?.editableSpec ?? {}
  const nextSpec: Record<string, EditableSpecField> = { ...prevSpec }
  const sp = saved.sitePlan
  const patchSpec = (key: string, val: number | string | undefined, extra?: Partial<EditableSpecField>) => {
    if (val === undefined || !(key in nextSpec)) return
    nextSpec[key] = { ...nextSpec[key], ...extra, value: val }
  }
  if (!saved.room && sp) {
    patchSpec('setback_front_ft', sp.setbacks?.front_ft)
    patchSpec('setback_side_ft', sp.setbacks?.side_ft)
    patchSpec('setback_rear_ft', sp.setbacks?.rear_ft)
    patchSpec('house_east_ft', sp.house?.east_ft)
    patchSpec('house_north_ft', sp.house?.north_ft)
    patchSpec('house_rotation_deg', sp.house?.rotation_deg, { step: 1 })
    patchSpec('ffe_datum_ft', sp.house?.ffe_datum_ft)
    patchSpec('driveway_width_ft', sp.driveway?.width_ft)
    patchSpec('driveway_approach', sp.driveway?.approach_edge)
    patchSpec('survey_on_file', sp.survey_on_file ? 'yes' : 'no')
    if (sp.utilities?.septic?.required_area_sf !== undefined) {
      patchSpec('septic_area_sf', sp.utilities.septic.required_area_sf)
    }
  } else if (nextSpec.house_rotation_deg && nextSpec.house_rotation_deg.step === 90) {
    nextSpec.house_rotation_deg = { ...nextSpec.house_rotation_deg, step: 1 }
  }

  return {
    ...base,
    ...(nextVersion ? { roomVersion: String(nextVersion) } : {}),
    editableSpec: nextSpec,
  }
}

export function applyConceptPackedToState(
  prev: StudioStateV16 | null,
  info: ConceptPackedInfo,
  nowMs: number = Date.now(),
): StudioStateV16 | null {
  if (!prev || !info.sheetFile || info.phase2Failed) return prev
  const idx = prev.rooms.findIndex((r) => isConceptSection(r.id))
  const base: RoomCanvasEntry =
    idx >= 0 ? prev.rooms[idx] : ({ ...SYNTH_DRAFT_CONCEPT_ENTRY } as RoomCanvasEntry)
  const nextStamp = nextConceptSheetStamp(info.sheetUpdatedAt, base.sheetUpdatedAt, nowMs)
  const updated: RoomCanvasEntry = {
    ...base,
    roomVersion: info.version || base.roomVersion,
    sheetFile: info.sheetFile,
    sheetUpdatedAt: nextStamp,
  }
  const nextRooms =
    idx >= 0
      ? prev.rooms.map((r, i) => (i === idx ? updated : r))
      : [updated, ...prev.rooms]
  return { ...prev, rooms: nextRooms }
}

interface ActiveConceptRenderJobWire {
  jobId?: string
  job_id?: string
  version?: string
  status?: string
  renders?: unknown[]
  sheetFile?: string | null
  sheet_file?: string | null
  sheetUpdatedAt?: number | null
  sheet_updated_at?: number | null
}

export function mergeRefreshedConceptStamp(
  prev: StudioStateV16 | null,
  next: StudioStateV16,
  sameProject: boolean,
): StudioStateV16 {
  if (!sameProject || !prev) return next
  const prevConcept = prev.rooms.find((r) => isConceptSection(r.id))
  if (!prevConcept || typeof prevConcept.sheetUpdatedAt !== 'number' || prevConcept.sheetUpdatedAt <= 0) {
    return next
  }
  const idx = next.rooms.findIndex((r) => isConceptSection(r.id))
  if (idx < 0) return next
  const cur = next.rooms[idx]
  if (cur.sheetFile !== prevConcept.sheetFile) return next
  const curStamp = typeof cur.sheetUpdatedAt === 'number' ? cur.sheetUpdatedAt : 0
  if (curStamp >= prevConcept.sheetUpdatedAt) return next
  const rooms = next.rooms.map((r, i) =>
    i === idx ? { ...r, sheetUpdatedAt: prevConcept.sheetUpdatedAt } : r,
  )
  return { ...next, rooms }
}

export function CanvasStudio({
  projectLabel,
  projectId,
  projectStatus,
  allProjects,
  knownRoomIds,
  roomIdByCode,
  houseShell,
  intentRoomStatuses,
  drawRooms,
}: {
  projectLabel?: string
  /** Phase 1b: scopes all engine calls to this project (?project_id=). */
  projectId?: string
  projectStatus?: string
  allProjects?: ProjectOption[]
  /** intent_rooms.section_code list — engine rooms not in it are flagged ⚠ unmapped (never guessed). */
  knownRoomIds?: string[]
  /** section_code -> intent_rooms.id map for the open room's Room card link. */
  roomIdByCode?: Record<string, string>
  /** Raw house_shell JSON (Revit Matrix / Shell Scan) — Page 1 building shell floorplan. */
  houseShell?: unknown
  /** Intent room review status (section_code, review_state, needs_2d, shell_changed). */
  intentRoomStatuses?: BuildingShellViewProps['intentRooms']
  /** This project's board rooms with their role and 2D yes/no — what the draw plan is built from. */
  drawRooms?: PlanRoom[]
}) {
  const router = useRouter()
  const [phase, setPhase] = useState<'loading' | 'ready' | 'offline'>('loading')
  const [state, setState] = useState<StudioStateV16 | null>(null)
  const [engineLive, setEngineLive] = useState<boolean | null>(null)
  // Building Shell is Page 1: land on it when the project carries a usable
  // house_shell; user tab clicks override (null until the first pick).
  const [modeOverride, setMode] = useState<Mode | null>(null)
  const shellLanding = useMemo(
    () => {
      try {
        const s = houseShell as { walls?: unknown[]; rooms?: unknown[] } | null | undefined
        return Boolean(s && typeof s === 'object' && ((Array.isArray(s.walls) && s.walls.length > 0) || (Array.isArray(s.rooms) && s.rooms.length > 0)))
      } catch { return false }
    },
    [houseShell],
  )
  const mode: Mode = modeOverride ?? (shellLanding ? 'shell' : 'rooms')
  // Drawing contract (stages, engines, room bindings): read by its own tab and by the per-room bar in the
  // Room Studio. Served from the engine, or from Blueprint's hosted copy when the engine is down.
  const [drawingContract] = useDrawingContract(mode === 'contract' || phase === 'ready')
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null)
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('spec')
  const [focusSpecKey, setFocusSpecKey] = useState<string | null>(null)
  const [moreTabsOpen, setMoreTabsOpen] = useState(false)
  const moreTabsRef = useRef<HTMLDivElement | null>(null)
  const moreTabsButtonRef = useRef<HTMLButtonElement | null>(null)
  const openedRoomForProjectRef = useRef<string | null>(null)
  // Where this browser tab left this project's canvas (read once per project when the canvas opens).
  const placeRef = useRef<CanvasPlace | null>(null)
  // Which project `state` belongs to, so a project switch never writes the previous project's room into the new project's place.
  const loadedProjectRef = useRef<string | null>(null)

  // Stage (pan/zoom)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  // Element hover/selection (CAD vectors) + free-text redraw instruction
  const [hoveredEl, setHoveredEl] = useState<string | null>(null)
  const [selectedEl, setSelectedEl] = useState<VectorElement | null>(null)
  const [instruction, setInstruction] = useState('')
  const [pictures, setPictures] = useState<CanvasPictureInput[]>([])

  // Spec editing
  const [specDraft, setSpecDraft] = useState<Record<string, number | string>>({})
  const [lockBusy, setLockBusy] = useState(false)
  const [redrawing, setRedrawing] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'green' | 'red' | 'amber'; text: string } | null>(null)
  /* hallway1 D1' & hallway1fix1 D3: the state and poller of the job that makes the concept and the renders,
     kept at the CanvasStudio workspace level so stage/room switches and the site editor never stop polling. */
  const [conceptJobState, setConceptJobState] = useState<ConceptRenderJobState>({ phase: 'idle' })
  const conceptJobPhaseRef = useRef<ConceptRenderJobState['phase']>('idle')
  const conceptPollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const conceptPollRunIdRef = useRef(0)
  const studioUnmountedRef = useRef(false)
  const lastConceptSheetStampRef = useRef(0)
  const activeConceptPollRef = useRef<ConceptRenderJobPollHandle | null>(null)
  const activeConceptJobIdRef = useRef<string | null>(null)
  const startConceptRenderJobPollRef = useRef<((info: ConceptRenderJobStartInfo) => void) | null>(null)

  // CAD vector overlay (contract v2), cached per room — null = fetch failed.
  // OFF by default: the sheet is the primary view; vectors are an opt-in tool
  // (most rooms only carry coarse outline geometry so far — Room 109 has the full set).
  const [vectorsCache, setVectorsCache] = useState<Record<string, VectorsResponse | null>>({})
  const [showVectors, setShowVectors] = useState(false)
  // Per-view panel navigation (contract v2.1 — v30 sheets A441+): null = full sheet
  const [viewId, setViewId] = useState<string | null>(null)
  // Natural size of the displayed sheet — vectors map 1:1 on ANY resolution
  // (v31 sheets are 3840×2560, not the old 3200×2240).
  const [sheetNat, setSheetNat] = useState<{ w: number; h: number } | null>(null)
  // Overlays are opt-in — the sheet itself is the primary view (Michael
  // 2026-11-29: "weird lines on pages" = overlays drawn over the sheets).
  const [showHotspots, setShowHotspots] = useState(false)
  const [siteEditorOpen, setSiteEditorOpen] = useState(false)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number; armed: boolean } | null>(null)
  const pictureInputRef = useRef<HTMLInputElement | null>(null)
  const lastRoomIdRef = useRef<string | null>(null)
  const fittedViewRef = useRef(true)

  // ---- data loading -------------------------------------------------------

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(
        projectId ? `/api/canvas/state?project_id=${encodeURIComponent(projectId)}` : '/api/canvas/state',
        { cache: 'no-store' },
      )
      if (!res.ok) {
        setPhase('offline')
        return
      }
      const raw = (await res.json()) as Partial<StudioStateV16> | null
      const hydratedFromDb = (raw as Record<string, unknown> | null)?.hydratedFromDb === true
      // Normalize hard: never trust the wire shape enough to crash render on a
      // missing array/object (engine contract drift → friendly UI, not a crash page).
      const lib = raw?.library
      const safe = {
        ...(raw ?? {}),
        constraints: raw?.constraints ?? { revitWrites: 0, frozenRoomsProtected: false },
        rooms: Array.isArray(raw?.rooms) ? raw.rooms : [],
        library: {
          patternCount: Array.isArray(lib?.patterns) ? lib.patterns.length : lib?.patternCount ?? 0,
          roomSettingsFileCount: lib?.roomSettingsFileCount ?? 0,
          totalSettingsKeys: lib?.totalSettingsKeys ?? 0,
          primitiveCount: lib?.primitiveCount ?? 0,
          patterns: Array.isArray(lib?.patterns) ? lib.patterns : [],
          settingsByType: lib?.settingsByType ?? {},
          primitives: Array.isArray(lib?.primitives) ? lib.primitives : [],
        },
      } as StudioStateV16
      const scopeProject = projectId ?? null
      const sameProject = loadedProjectRef.current === scopeProject
      loadedProjectRef.current = scopeProject
      setState((prev) => mergeRefreshedConceptStamp(prev, safe, sameProject))
      setPhase('ready')
      const rawJob = (raw as { activeConceptRenderJob?: ActiveConceptRenderJobWire | null } | null)
        ?.activeConceptRenderJob
      const rawJobId =
        typeof (rawJob?.jobId ?? rawJob?.job_id) === 'string'
          ? String(rawJob?.jobId ?? rawJob?.job_id).trim()
          : ''
      const rawJobStatus = typeof rawJob?.status === 'string' ? rawJob.status : ''
      const hasActiveConceptJob =
        Boolean(projectId) &&
        Boolean(rawJobId) &&
        (rawJobStatus === 'queued' || rawJobStatus === 'running')
      const roomIds = safe.rooms.map((r) => r.id)
      if (
        hasActiveConceptJob &&
        !shellLanding &&
        !roomIds.some((rid) => isConceptSection(rid))
      ) {
        roomIds.unshift(SYNTH_DRAFT_CONCEPT_ENTRY.id)
      }
      if (projectId && !safe.rooms.some((r) => isSiteCanvasRoom(r))) {
        roomIds.push(SYNTH_DRAFT_SITE_ENTRY.id)
      }
      setActiveRoomId((cur) => {
        if (sameProject && cur && roomIds.includes(cur)) return cur
        // This tab had this canvas open before: the room it had open comes back
        const remembered = rememberedRoomId(placeRef.current, roomIds)
        if (remembered) return remembered
        // Another project's room was open (the drop-down was used): the first room, as before
        if (cur) return safe.rooms[0]?.id ?? null
        return safe.defaultRoomId ?? safe.rooms[0]?.id ?? null
      })
      if (hasActiveConceptJob && activeConceptJobIdRef.current !== rawJobId) {
        startConceptRenderJobPollRef.current?.({
          jobId: rawJobId,
          version: typeof rawJob?.version === 'string' && rawJob.version ? rawJob.version : 'v1',
          draftSheetFile: String(rawJob?.sheetFile ?? rawJob?.sheet_file ?? ''),
          initialSheetUpdatedAt:
            Number(rawJob?.sheetUpdatedAt ?? rawJob?.sheet_updated_at ?? 0) || 0,
          changesCount: 0,
          initialStatus: rawJobStatus,
          initialReadyCount: Array.isArray(rawJob?.renders) ? rawJob.renders.length : 0,
          resumedFromReload: true,
        })
      }
      if (hydratedFromDb) {
        setNotice({
          tone: 'amber',
          text: 'Engine had no live state for this project — showing the last saved canvas snapshot. Read-only until the engine returns.',
        })
      }
    } catch {
      setPhase('offline')
    }
  }, [projectId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Engine liveness badge (30s poll)
  useEffect(() => {
    let cancelled = false
    const probe = async () => {
      try {
        const res = await fetch('/api/canvas/health', { cache: 'no-store' })
        if (!cancelled) setEngineLive(res.ok)
      } catch {
        if (!cancelled) setEngineLive(false)
      }
    }
    void probe()
    const t = setInterval(probe, 30_000)
    return () => {
      cancelled = true
      clearInterval(t)
    }
  }, [])

  useEffect(() => {
    if (!moreTabsOpen) return
    const onMouseDown = (event: MouseEvent) => {
      if (moreTabsRef.current && !moreTabsRef.current.contains(event.target as Node)) {
        setMoreTabsOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMoreTabsOpen(false)
        moreTabsButtonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [moreTabsOpen])

  // ---- BEGIN bubblesbuild1b & sitecard1 (draft CONCEPT + draft SITE entries) ----
  const [conceptViewOverride, setConceptViewOverride] = useState<'bubbles' | 'sheet' | null>(null)
  const [projectHasAddress, setProjectHasAddress] = useState<boolean | null>(() =>
    projectId ? null : true,
  )
  const [projectSiteBootstrap, setProjectSiteBootstrap] = useState<SiteEditorBootstrap | null>(null)
  const [projectSiteInfo, setProjectSiteInfo] = useState<unknown>(undefined)
  const [siteRefreshTick, setSiteRefreshTick] = useState(0)
  const savedSiteRoom = useMemo<RoomCanvasEntry | null>(
    () => state?.rooms.find((r) => isSiteCanvasRoom(r)) ?? null,
    [state],
  )
  const hasSavedSiteRoom = Boolean(savedSiteRoom)
  const siteRoomLocked = savedSiteRoom?.status === 'frozen' || savedSiteRoom?.status === 'approved'
  const effectiveRooms = useMemo<RoomCanvasEntry[]>(() => {
    if (!state) return []
    const base =
      !state.rooms.some((r) => isConceptSection(r.id)) &&
      !shellLanding &&
      (state.rooms.length === 0 || conceptJobState.phase !== 'idle')
        ? [SYNTH_DRAFT_CONCEPT_ENTRY as RoomCanvasEntry, ...state.rooms]
        : state.rooms
    if (projectId && !base.some((r) => isSiteCanvasRoom(r))) {
      return [...base, SYNTH_DRAFT_SITE_ENTRY]
    }
    return base
  }, [state, shellLanding, projectId, conceptJobState.phase])

  useEffect(() => {
    if (!state) return
    const scopeKey = projectId ?? '__default__'
    if (openedRoomForProjectRef.current === scopeKey) return
    openedRoomForProjectRef.current = scopeKey
    if (typeof window === 'undefined') return
    const wanted = readRoomParam(window.location.search)
    if (!wanted) return
    const match = findCanvasRoom(effectiveRooms, wanted)
    if (match) {
      setActiveRoomId(match.id)
      setMode('rooms')
      if (projectId && isSiteCanvasRoom(match)) {
        const params = new URLSearchParams(window.location.search)
        if (params.get('edit') === '1') {
          setSiteEditorOpen(true)
          params.delete('edit')
          const qs = params.toString()
          const cleanUrl = window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash
          try {
            window.history?.replaceState?.(null, '', cleanUrl)
          } catch {
            // ignore history replace failure
          }
        }
      }
    } else if (placeRef.current) {
      setMode(placeRef.current.mode)
    }
  }, [state, projectId, effectiveRooms])

  // The canvas is home (20 December 2026, Mitch): coming back from another page opens the canvas
  // where this tab left it. A link that names a room (?room=, set above) wins over the remembered place.
  useEffect(() => {
    placeRef.current = readCanvasPlace(browserSessionStorage(), projectId)
    const linked = readRoomParam(window.location.search)
    if (!linked && placeRef.current) setMode(placeRef.current.mode)
  }, [projectId])

  // `/` and "Canvas" then open this project, in this browser
  useEffect(() => {
    if (!projectId) return
    try {
      document.cookie = lastCanvasCookie(projectId, window.location.protocol === 'https:')
    } catch {
      // The browser refuses cookies: `/` opens the newest project instead
    }
  }, [projectId])

  const activeRoom = useMemo<RoomCanvasEntry | null>(
    () => effectiveRooms.find((r) => r.id === activeRoomId) ?? effectiveRooms[0] ?? null,
    [effectiveRooms, activeRoomId],
  )
  const isConceptStage = Boolean(activeRoom && isConceptSection(activeRoom.id))

  useEffect(() => {
    if (!projectId) {
      setProjectHasAddress(true)
      setProjectSiteBootstrap(null)
      setProjectSiteInfo(undefined)
      return
    }
    if (siteEditorOpen) return
    if (!state) {
      const wanted = typeof window !== 'undefined' ? readRoomParam(window.location.search) : null
      if (wanted && !isConceptSection(wanted)) return
    } else if (!isConceptStage) {
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const [seRes, siRes] = await Promise.all([
          fetch(`/api/projects/${encodeURIComponent(projectId)}/site-editor`, { cache: 'no-store' }).catch(
            () => null,
          ),
          fetch(`/api/projects/${encodeURIComponent(projectId)}/site-info`, { cache: 'no-store' }).catch(
            () => null,
          ),
        ])
        if (cancelled) return
        const seJson = seRes && seRes.ok ? await seRes.json().catch(() => null) : null
        const siJson = siRes && siRes.ok ? await siRes.json().catch(() => null) : null
        if (cancelled) return
        if (seJson && typeof seJson === 'object' && (seJson as SiteEditorBootstrap).ok) {
          setProjectSiteBootstrap(seJson as SiteEditorBootstrap)
        }
        if (siJson && typeof siJson === 'object') {
          setProjectSiteInfo(siJson)
        }
        const resolved = resolveProjectAddressPresence(seJson, siJson)
        setProjectHasAddress(resolved.hasAddress)
      } catch {
        if (!cancelled) setProjectHasAddress(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [projectId, state, isConceptStage, siteEditorOpen, siteRefreshTick])
  const conceptHasSheet = Boolean(isConceptStage && hasDrawnRoomPage(activeRoom))
  const conceptJobShowsInSheetPlace =
    isConceptStage && (conceptJobState.phase === 'running' || conceptJobState.phase === 'failed')
  const conceptCanShowSheetPlace = conceptHasSheet || conceptJobShowsInSheetPlace
  const conceptView: 'bubbles' | 'sheet' =
    conceptViewOverride === 'sheet' && conceptCanShowSheetPlace
      ? 'sheet'
      : conceptViewOverride === 'bubbles' || !conceptCanShowSheetPlace
        ? 'bubbles'
        : 'sheet'

  const applyConceptJobState = useCallback((next: ConceptRenderJobState) => {
    const prevPhase = conceptJobPhaseRef.current
    conceptJobPhaseRef.current = next.phase
    setConceptJobState(next)
    if (next.phase === 'running' && prevPhase !== 'running') {
      setConceptViewOverride('sheet')
    } else if (next.phase === 'failed') {
      setConceptViewOverride('sheet')
    }
  }, [])

  const handleConceptPacked = useCallback(
    (info: ConceptPackedInfo) => {
      if (info?.phase2Failed) {
        setConceptViewOverride('sheet')
        return
      }
      setState((prev) => applyConceptPackedToState(prev, info))
      if (info?.phase2Done) {
        setConceptViewOverride('sheet')
      } else {
        setConceptViewOverride('bubbles')
      }
      void refresh()
    },
    [refresh],
  )

  useEffect(() => {
    studioUnmountedRef.current = false
    conceptJobPhaseRef.current = 'idle'
    activeConceptJobIdRef.current = null
    setConceptJobState({ phase: 'idle' })
    return () => {
      studioUnmountedRef.current = true
      conceptPollRunIdRef.current += 1
      activeConceptPollRef.current = null
      activeConceptJobIdRef.current = null
      if (conceptPollTimerRef.current) {
        clearTimeout(conceptPollTimerRef.current)
        conceptPollTimerRef.current = null
      }
    }
  }, [projectId])

  const startConceptRenderJobPoll = useCallback(
    (startInfo: ConceptRenderJobStartInfo) => {
      if (!projectId) return
      if (conceptPollTimerRef.current) {
        clearTimeout(conceptPollTimerRef.current)
        conceptPollTimerRef.current = null
      }
      activeConceptJobIdRef.current = startInfo.jobId
      const myRunId = ++conceptPollRunIdRef.current
      const p1Stamp = nextConceptSheetStamp(
        startInfo.initialSheetUpdatedAt,
        lastConceptSheetStampRef.current,
      )
      lastConceptSheetStampRef.current = p1Stamp
      const initStatus = startInfo.initialStatus || 'running'
      const initReady = startInfo.initialReadyCount ?? 0
      const startNotice = {
        tone: 'amber' as const,
        text: startInfo.resumedFromReload
          ? formatConceptMakingNotice(startInfo.version, initStatus, initReady)
          : `Squared plan ${startInfo.version} packed (${startInfo.changesCount} room updates). ${formatConceptMakingNotice(startInfo.version, initStatus, initReady)}`,
      }
      setNotice(startNotice)
      conceptJobPhaseRef.current = 'running'
      setConceptJobState({
        phase: 'running',
        version: startInfo.version,
        status: initStatus,
        readyCount: initReady,
      })
      setConceptViewOverride('sheet')
      activeConceptPollRef.current = pollConceptRenderJob({
        projectId,
        jobId: startInfo.jobId,
        fallbackSheet: { version: startInfo.version, sheetFile: startInfo.draftSheetFile },
        initialSheetUpdatedAt: p1Stamp,
        maxAttempts: MAX_RENDER_POLL_ATTEMPTS,
        minWaitMs: RENDER_POLL_MIN_WAIT_MS,
        intervalMs: RENDER_POLL_INTERVAL_MS,
        isCancelled: () => studioUnmountedRef.current || conceptPollRunIdRef.current !== myRunId,
        scheduleNext: (fn, ms) => {
          conceptPollTimerRef.current = setTimeout(fn, ms)
        },
        onProgress: ({ status, readyCount, version }) => {
          setNotice({
            tone: 'amber',
            text: formatConceptMakingNotice(version, status, readyCount),
          })
          applyConceptJobState({ phase: 'running', version, status, readyCount })
        },
        onDone: ({ version: doneVersion, sheetFile: doneSheetFile, sheetUpdatedAt: doneStamp, rendersCount }) => {
          activeConceptPollRef.current = null
          activeConceptJobIdRef.current = null
          const nextStamp = nextConceptSheetStamp(doneStamp, lastConceptSheetStampRef.current)
          lastConceptSheetStampRef.current = nextStamp
          setNotice({
            tone: 'green',
            text: `Photorealistic renders & section finished (${rendersCount} views live on Concept Sheet).`,
          })
          applyConceptJobState({ phase: 'idle' })
          handleConceptPacked({
            version: doneVersion,
            sheetFile: doneSheetFile,
            sheetUpdatedAt: nextStamp,
            phase2Done: true,
          })
        },
        onFailed: (errorText, failInfo) => {
          activeConceptPollRef.current = null
          activeConceptJobIdRef.current = null
          setNotice({ tone: 'red', text: errorText })
          applyConceptJobState({ phase: 'failed', version: failInfo.version, error: errorText })
        },
        onTimeout: () => {
          activeConceptPollRef.current = null
          activeConceptJobIdRef.current = null
          setNotice({
            tone: 'amber',
            text: 'Concept is still being made after 30 minutes — check Concept Sheet shortly.',
          })
          applyConceptJobState({ phase: 'idle' })
        },
      })
    },
    [projectId, applyConceptJobState, handleConceptPacked],
  )
  startConceptRenderJobPollRef.current = startConceptRenderJobPoll

  const conceptStageVisible = mode === 'rooms' && isConceptStage && !(siteEditorOpen && projectId)
  const prevConceptStageVisibleRef = useRef(conceptStageVisible)
  useEffect(() => {
    const becameVisible = !prevConceptStageVisibleRef.current && conceptStageVisible
    prevConceptStageVisibleRef.current = conceptStageVisible
    if (becameVisible && activeConceptPollRef.current) {
      if (conceptPollTimerRef.current) {
        clearTimeout(conceptPollTimerRef.current)
        conceptPollTimerRef.current = null
      }
      activeConceptPollRef.current.poke()
    }
  }, [conceptStageVisible])
  // ---- END bubblesbuild1b & sitecard1 ----
  // and this tab remembers the open tab and room for its next visit
  const openRoomId = activeRoom?.id ?? null
  useEffect(() => {
    if (!state || loadedProjectRef.current !== (projectId ?? null)) return
    writeCanvasPlace(browserSessionStorage(), projectId, { mode, room: openRoomId })
  }, [state, projectId, mode, openRoomId])
  const activeRoomCardHref = roomCardHref(projectId, roomIdByCode, activeRoom)

  // Building Shell drill-down: room number -> engine room (code match) -> studio
  const onShellRoomClick = useCallback(
    (roomNumber: string) => {
      const key = roomNumber.trim().toLowerCase()
      const room = state?.rooms.find((r) => String(r.code ?? '').trim().toLowerCase() === key)
      if (room) setActiveRoomId(room.id)
      setMode('rooms')
    },
    [state],
  )

  // Drawing Contract -> Room Studio: open the room with this number when the engine has it
  const onOpenRoom = useCallback(
    (code: string) => {
      const room = findCanvasRoom(effectiveRooms, code)
      if (room) setActiveRoomId(room.id)
      setMode('rooms')
    },
    [effectiveRooms],
  )

  const fitFullSheet = useCallback(() => {
    fittedViewRef.current = true
    setViewId(null)
    setPan({ x: 0, y: 0 })
    const img = imgRef.current
    const stage = stageRef.current
    if (!img || !stage) return
    const loaded = img.complete === undefined ? true : img.complete && img.naturalWidth > 0
    if (!loaded) {
      setZoom((z) => (z > 1 ? 1 : z))
      return
    }
    const z = computeFittedSheetZoom({
      stageWidth: stage.clientWidth,
      stageHeight: stage.clientHeight,
      sheetWidth: img.clientWidth,
      sheetHeight: img.clientHeight,
    })
    if (z != null) setZoom(z)
  }, [])

  // Reset the editing surface whenever the working room (or its committed spec) changes
  useEffect(() => {
    setSpecDraft(
      Object.fromEntries(
        Object.entries(activeRoom?.editableSpec ?? {}).map(([k, f]) => [k, f.value]),
      ),
    )
    setSelectedEl(null)
    setSheetNat(null)
    setFocusSpecKey(null)
    fitFullSheet()
    const nextRoomId = activeRoom?.id ?? null
    if (lastRoomIdRef.current !== nextRoomId) {
      lastRoomIdRef.current = nextRoomId
      setNotice(null)
      setInstruction('')
      setPictures([])
      if (pictureInputRef.current) pictureInputRef.current.value = ''
    }
  }, [activeRoom, fitFullSheet])

  // ---- freeze lock --------------------------------------------------------
  // Contract v2/v2.1: the ENGINE is the lock authority — status "frozen" or "approved" = locked,
  // redraw gets HTTP 423 room_frozen until POST /api/rooms/:id/lock lifts it.
  const roomLocked = activeRoom?.status === 'frozen' || activeRoom?.status === 'approved'

  // ---- spec draft / dirty keys --------------------------------------------

  const dirtyKeys = useMemo(() => {
    if (!activeRoom) return []
    return Object.keys(specDraft).filter((k) => {
      const orig = activeRoom.editableSpec[k]?.value
      return orig !== undefined && String(orig) !== String(specDraft[k])
    })
  }, [specDraft, activeRoom])

  const canRedraw = canSubmitRedraw({
    isLocked: roomLocked,
    busy: redrawing || lockBusy,
    dirtyKeyCount: dirtyKeys.length,
    instruction,
    pictureCount: pictures.length,
  })

  const handlePictureFiles = useCallback(
    async (fileList: FileList | null) => {
      const files = fileList ? Array.from(fileList) : []
      if (pictureInputRef.current) pictureInputRef.current.value = ''
      if (files.length === 0 || roomLocked || redrawing || lockBusy) return

      const remaining = MAX_CHANGE_PICTURES - pictures.length
      if (remaining <= 0) {
        setNotice({ tone: 'red', text: `At most ${MAX_CHANGE_PICTURES} pictures can be attached to a change.` })
        return
      }
      const selected = files.slice(0, remaining)
      const truncated = files.length > remaining

      try {
        const loaded = await Promise.all(selected.map(readFileAsPictureInput))
        const allPics = [...pictures, ...loaded]
        const totalBase64 = allPics.reduce((sum, p) => sum + p.dataBase64.length, 0)
        const totalDecoded = allPics.reduce((sum, p) => sum + decodedBase64ByteLength(p.dataBase64), 0)
        if (totalBase64 > MAX_PICTURES_BASE64_BYTES || totalDecoded > MAX_PICTURES_DECODED_BYTES) {
          setNotice({ tone: 'red', text: 'Attached pictures exceed the 10 MB limit — choose smaller images.' })
          return
        }
        setPictures((prev) => [...prev, ...loaded].slice(0, MAX_CHANGE_PICTURES))
        if (truncated) {
          setNotice({
            tone: 'amber',
            text: `At most ${MAX_CHANGE_PICTURES} pictures allowed — kept the first ${MAX_CHANGE_PICTURES}.`,
          })
        }
      } catch (err) {
        setNotice({
          tone: 'red',
          text: err instanceof Error ? err.message : 'Could not read picture.',
        })
      }
    },
    [pictures, roomLocked, redrawing, lockBusy],
  )

  const redraw = useCallback(async () => {
    if (!activeRoom || !canRedraw) return
    const targetRoomId = activeRoom.id
    setRedrawing(true)
    setNotice(null)
    try {
      const dirtySpec = Object.fromEntries(dirtyKeys.map((k) => [k, specDraft[k]]))
      const trimmedInstruction = instruction.trim()
      const sentPicturesCount = pictures.length
      const res = await fetch('/api/canvas/redraw', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          roomId: targetRoomId,
          specUpdates: dirtySpec,
          // v2.2 alias — send both until the canonical field name is confirmed.
          spec: dirtySpec,
          ...(trimmedInstruction ? { instruction: trimmedInstruction } : {}),
          ...(sentPicturesCount > 0 ? { pictures } : {}),
          ...(projectId ? { projectId } : {}),
        }),
      })
      const json = (await res.json()) as Partial<RedrawResponse> & {
        error?: string
        code?: string
      }
      if (res.ok && json.ok) {
        if (json.updatedRoom) {
          const updated: RoomCanvasEntry =
            json.updatedRoom.change || !json.changeState
              ? json.updatedRoom
              : {
                  ...json.updatedRoom,
                  change: {
                    requestId: json.requestId,
                    state: json.changeState,
                    redrawn: json.redrawn,
                    instruction: trimmedInstruction || undefined,
                    reason: json.reason,
                    pictureCount: sentPicturesCount,
                    checksBefore: json.checksBefore,
                    checksAfter: json.checksAfter,
                    updatedAt: new Date().toISOString(),
                  },
                }
          setState((s) =>
            s ? { ...s, rooms: s.rooms.map((r) => (r.id === updated.id ? updated : r)) } : s,
          )
        }
        if (lastRoomIdRef.current === targetRoomId) {
          setNotice(buildRedrawNotice(json))
          if (shouldClearRedrawInputs(json)) {
            setInstruction('')
            setPictures([])
            if (pictureInputRef.current) pictureInputRef.current.value = ''
          }
        }
      } else if (json.code === 'room_frozen') {
        if (lastRoomIdRef.current === targetRoomId) {
          setNotice({ tone: 'amber', text: 'Room is freeze-locked — unlock it below the spec controls first.' })
        }
      } else {
        if (lastRoomIdRef.current === targetRoomId) {
          setNotice({ tone: 'red', text: json.error || `Redraw failed (${res.status})` })
        }
      }
    } catch {
      if (lastRoomIdRef.current === targetRoomId) {
        setNotice({ tone: 'red', text: 'Redraw request failed — engine unreachable?' })
      }
    } finally {
      setRedrawing(false)
    }
  }, [activeRoom, canRedraw, dirtyKeys, specDraft, instruction, pictures, projectId])

  const activeIsSiteRoom = isSiteCanvasRoom(activeRoom)

  const handleSiteEditorSaved = useCallback(
    (saved: { version?: string; room?: RoomCanvasEntry; checks?: unknown; sitePlan: SitePlanV2 }) => {
      let appliedVersion = saved.version
      setState((cur) => {
        if (!cur) return cur
        const existingSite = cur.rooms.find((r) => isSiteCanvasRoom(r)) ?? null
        const merged = mergeSavedSiteRoom(existingSite, saved)
        if (!merged) return cur
        appliedVersion = merged.roomVersion ?? appliedVersion
        const hasExisting = cur.rooms.some((r) => r.id === merged.id)
        const nextRooms = hasExisting
          ? cur.rooms.map((r) => (r.id === merged.id ? merged : r))
          : [merged, ...cur.rooms]
        return { ...cur, rooms: nextRooms }
      })
      if (saved.room?.id) {
        setActiveRoomId(saved.room.id)
      }
      setVectorsCache((prev) => {
        const next = { ...prev }
        delete next.SITE
        return next
      })
      setProjectSiteBootstrap((prev) => ({
        ...(prev ?? { ok: true, has_address: true }),
        ok: true,
        has_address: true,
        site_plan: saved.sitePlan,
      }))
      setNotice({
        tone: 'green',
        text: `Saved site plan — A100.2 redrawn (${appliedVersion || 'new version'}).`,
      })
    },
    [],
  )

  // ---- engine-side room lock (contract v2) --------------------------------

  const setRoomStatus = useCallback(async (status: RoomStatus) => {
    if (!activeRoom) return
    if (status === 'draft') {
      const okToUnlock = window.confirm(
        `Unlock ${activeRoom.code || activeRoom.id} for editing? This lifts the freeze-lock on the approved sheet.`,
      )
      if (!okToUnlock) return
    }
    setLockBusy(true)
    setNotice(null)
    try {
      const res = await fetch(`/api/canvas/rooms/${encodeURIComponent(activeRoom.id)}/lock`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status, by: 'design-intent-ui', ...(projectId ? { projectId } : {}) }),
      })
      const json = (await res.json()) as {
        ok?: boolean
        error?: string
        code?: string
        room?: RoomCanvasEntry
      }
      if (res.ok && json.ok && json.room) {
        const updated = json.room
        setState((s) => (s ? { ...s, rooms: s.rooms.map((r) => (r.id === updated.id ? updated : r)) } : s))
        setNotice({
          tone: 'green',
          text:
            status === 'approved'
              ? `${updated.code || updated.id} design approved (✓ locked).`
              : status === 'frozen'
                ? `${updated.code || updated.id} re-locked (frozen).`
                : `${updated.code || updated.id} unlocked — edits enabled.`,
        })
      } else {
        setNotice({ tone: 'red', text: json.error || `Lock change failed (${res.status})` })
      }
    } catch {
      setNotice({ tone: 'red', text: 'Lock request failed — engine unreachable?' })
    } finally {
      setLockBusy(false)
    }
  }, [activeRoom, projectId])

  // ---- CAD vector overlay (contract v2) ------------------------------------

  const roomVectors = activeRoom ? vectorsCache[activeRoom.id] : undefined

  // Engine reports zero writes as 0 OR a "ZERO (...)" string — accept both.
  const revitWritesZero =
    state != null &&
    (state.constraints?.revitWrites === 0 ||
      /zero/i.test(String(state.constraints?.revitWrites ?? '')))

  // The whole-house floor plan sheet — pinned as a persistent mini-map so it's
  // "always there" (Michael 2026-11-29), one click away from any room.
  const houseRoom = useMemo(
    () => pickHouseMinimapRoom(state?.rooms),
    [state],
  )

  useEffect(() => {
    if (!showVectors || !activeRoom) return
    const cached = vectorsCache[activeRoom.id]
    if (cached !== undefined) {
      if (cached === null) return
      if (cached.roomVersion === (activeRoom.roomVersion ?? cached.roomVersion)) return
    }
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch(`/api/canvas/vectors/${encodeURIComponent(activeRoom.id)}`, {
          cache: 'no-store',
        })
        if (!res.ok) {
          if (!cancelled) setVectorsCache((c) => ({ ...c, [activeRoom.id]: null }))
          return
        }
        const raw = (await res.json()) as Partial<VectorsResponse> | null
        const json = {
          ...(raw ?? {}),
          elements: Array.isArray(raw?.elements) ? raw.elements : [],
          views: Array.isArray(raw?.views) ? raw.views : [],
        } as VectorsResponse
        if (!cancelled) setVectorsCache((c) => ({ ...c, [activeRoom.id]: json }))
      } catch {
        if (!cancelled) setVectorsCache((c) => ({ ...c, [activeRoom.id]: null }))
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [showVectors, activeRoom, vectorsCache])

  // ---- stage interaction --------------------------------------------------

  useEffect(() => {
    if (phase !== 'ready' || mode !== 'rooms') return
    fittedViewRef.current = true
    fitFullSheet()
  }, [phase, mode, activeRoom?.id, activeRoom?.sheetFile, fitFullSheet])

  useEffect(() => {
    const stage = stageRef.current
    if (phase !== 'ready' || mode !== 'rooms' || !stage || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      if (fittedViewRef.current) fitFullSheet()
    })
    ro.observe(stage)
    if (imgRef.current) ro.observe(imgRef.current)
    return () => ro.disconnect()
  }, [phase, mode, activeRoom?.id, activeRoom?.sheetFile, fitFullSheet])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      fittedViewRef.current = false
      setZoom((z) => Math.min(6, Math.max(0.25, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15))))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [phase, mode])
  // NOTE: deps matter — the stage element only exists once phase==='ready' and
  // mode==='rooms'; with [] the listener attached to nothing and wheel-zoom never worked.

  // A press that starts on an interactive child (gold hotspot, CAD vector
  // shape, the minimap) must NOT arm a pan-drag: setPointerCapture() retargets
  // the release to the stage, which steals the child's click outright. That
  // was the "nothing clicks / canvas locks up" bug — every press armed a drag,
  // child clicks never landed, and a native drag ghost (the 🚫 cursor) could
  // swallow the pointerup entirely, leaving the pan glued to the pointer.
  const INTERACTIVE_SELECTOR = 'button, a, input, svg'

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    if ((e.target as HTMLElement | null)?.closest?.(INTERACTIVE_SELECTOR)) return
    dragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y, armed: false }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // capture is best-effort — the window listeners below are the safety net
    }
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current
    if (!d) return
    if (!d.armed) {
      // threshold: a click's micro-jitter must never pan the sheet
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 4) return
      d.armed = true
    }
    fittedViewRef.current = false
    setPan({ x: d.panX + (e.clientX - d.x), y: d.panY + (e.clientY - d.y) })
  }
  function onPointerUp() {
    dragRef.current = null
  }

  // Safety net: if the pointerup is lost (native drag ghost, alt-tab, window
  // blur), clear the drag so the sheet never sticks to the pointer.
  useEffect(() => {
    const clear = () => {
      dragRef.current = null
    }
    window.addEventListener('pointerup', clear)
    window.addEventListener('pointercancel', clear)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('pointerup', clear)
      window.removeEventListener('pointercancel', clear)
      window.removeEventListener('blur', clear)
    }
  }, [])

  // ---- view panels (contract v2.1) -----------------------------------------

  // Zoom/pan the stage so a sheet's sub-view bbox fills the canvas.
  const fitView = useCallback((view: SheetView) => {
    const img = imgRef.current
    const stage = stageRef.current
    if (!img || !stage) return
    const raw = view.rect ?? view.bbox
    const box = Array.isArray(raw)
      ? { x: raw[0] ?? 0, y: raw[1] ?? 0, w: raw[2] ?? 0, h: raw[3] ?? 0 }
      : { x: raw?.x ?? 0, y: raw?.y ?? 0, w: raw?.w ?? 0, h: raw?.h ?? 0 }
    if (!box.w || !box.h) return
    const natW = img.naturalWidth || 3200
    const natH = img.naturalHeight || 2240
    const dispW = img.clientWidth || natW
    const dispH = img.clientHeight || natH
    const sx = dispW / natW
    const sy = dispH / natH
    const boxW = box.w * sx
    const boxH = box.h * sy
    const stageW = stage.clientWidth
    const stageH = stage.clientHeight
    if (!stageW || !stageH) return
    // 0.96 margin so the view breathes inside the stage.
    const z = Math.min(stageW / boxW, stageH / boxH) * 0.96
    const dx = (box.x + box.w / 2) * sx - dispW / 2
    const dy = (box.y + box.h / 2) * sy - dispH / 2
    fittedViewRef.current = false
    setZoom(Math.min(6, Math.max(0.25, z)))
    setPan({ x: -dx * z, y: -dy * z })
    setViewId(view.id)
  }, [])

  function focusSpec(specKey?: string) {
    setInspectorTab('spec')
    setFocusSpecKey(specKey ?? null)
  }

  useEffect(() => {
    if (!focusSpecKey) return
    const el = document.getElementById(`spec-row-${focusSpecKey}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [focusSpecKey, inspectorTab])

  // ---- navigator grouping -------------------------------------------------

  const categories = useMemo(() => {
    const map = new Map<string, RoomCanvasEntry[]>()
    // bubblesbuild1b: include synthesized draft CONCEPT on empty non-shell projects
    for (const r of effectiveRooms) {
      const cat = r.category || (isConceptSection(r.id) ? 'Concept' : 'Rooms')
      const list = map.get(cat)
      if (list) list.push(r)
      else map.set(cat, [r])
    }
    return [...map.entries()]
  }, [effectiveRooms])

  const drawRoomByCode = useMemo(() => {
    const m = new Map<string, PlanRoom>()
    for (const r of drawRooms ?? []) {
      const k = String(r.code || '').trim().toLowerCase()
      if (k) m.set(k, r)
    }
    return m
  }, [drawRooms])
  const activeRoomPlan = activeRoom
    ? (drawRoomByCode.get(String(activeRoom.id ?? '').trim().toLowerCase()) ?? drawRoomByCode.get(String(activeRoom.code ?? '').trim().toLowerCase()) ?? null)
    : null

  // ---- render -------------------------------------------------------------

  // The Building Shell is drawn entirely in the browser from houseShell — it
  // needs nothing from the engine. So a project WITH a usable shell never waits
  // on the engine: the tab renders straight away (header + mode switcher too)
  // and only the engine-backed panels (room sheets, pattern library) show the
  // loading / offline states. A brand-new project normally starts here, because
  // the engine has no state for it yet. Without a shell there is nothing else
  // to show, so the whole tab stays on the full-page loading / offline card.
  const engineDown = phase === 'ready' ? null : phase

  if (engineDown && !shellLanding) {
    return (
      <div className="app-container py-10">
        <EnginePending
          phase={engineDown}
          hasShell={false}
          onRetry={() => { setPhase('loading'); void refresh() }}
        />
      </div>
    )
  }

  return (
    <div className="w-full px-4 pb-10 lg:px-6 flex flex-col gap-4">
      {/* header: mode switcher + engine badge */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-lg border border-bh-border bg-bh-card p-1">
          <button
            className={`px-3 py-1.5 text-xs font-semibold rounded-md ${mode === 'shell' ? 'bg-gold text-slate-950' : 'text-slate-300 hover:text-white'}`}
            onClick={() => setMode('shell')}
          >
            Building Shell
          </button>
          <button
            className={`px-3 py-1.5 text-xs font-semibold rounded-md ${mode === 'rooms' ? 'bg-gold text-slate-950' : 'text-slate-300 hover:text-white'}`}
            onClick={() => setMode('rooms')}
          >
            Project Room Studio
          </button>
          <div ref={moreTabsRef} className="relative">
            <button
              ref={moreTabsButtonRef}
              type="button"
              data-testid="more-tabs"
              aria-expanded={moreTabsOpen}
              aria-haspopup="menu"
              onClick={() => setMoreTabsOpen((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setMoreTabsOpen((prev) => !prev)
                } else if (e.key === 'Escape' && moreTabsOpen) {
                  e.preventDefault()
                  setMoreTabsOpen(false)
                }
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                mode === '3stage' || mode === 'contract' || mode === 'library'
                  ? 'bg-gold text-slate-950'
                  : moreTabsOpen
                    ? 'bg-bh-panel text-white'
                    : 'text-slate-300 hover:text-white'
              }`}
            >
              More tabs
            </button>
            {moreTabsOpen && (
              <div
                role="menu"
                data-testid="more-tabs-menu"
                className="absolute left-0 top-full z-50 mt-2 w-64 rounded-xl border border-bh-border bg-bh-panel p-1.5 shadow-xl flex flex-col gap-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid="more-tabs-3stage"
                  className={`w-full text-left px-3 py-1.5 text-xs font-semibold rounded-md ${
                    mode === '3stage' ? 'bg-gold text-slate-950' : 'text-slate-300 hover:bg-bh-card hover:text-white'
                  }`}
                  onClick={() => {
                    setMode('3stage')
                    setMoreTabsOpen(false)
                  }}
                >
                  3-Stage Benchmark &amp; S-26 Studio
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="more-tabs-contract"
                  title="How a room gets drawn: the stages, which CAD engine draws which room, the templates, and the plan to draw every intent at once"
                  className={`w-full text-left px-3 py-1.5 text-xs font-semibold rounded-md ${
                    mode === 'contract' ? 'bg-gold text-slate-950' : 'text-slate-300 hover:bg-bh-card hover:text-white'
                  }`}
                  onClick={() => {
                    setMode('contract')
                    setMoreTabsOpen(false)
                  }}
                >
                  Drawing Contract
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="more-tabs-library"
                  className={`w-full text-left px-3 py-1.5 text-xs font-semibold rounded-md ${
                    mode === 'library' ? 'bg-gold text-slate-950' : 'text-slate-300 hover:bg-bh-card hover:text-white'
                  }`}
                  onClick={() => {
                    setMode('library')
                    setMoreTabsOpen(false)
                  }}
                >
                  Pattern &amp; Settings Library
                </button>
              </div>
            )}
          </div>
        </div>
        {((allProjects && allProjects.length > 0) || Boolean(projectId)) && (
          <div className="flex flex-wrap items-center gap-2">
            {allProjects && allProjects.length > 0 ? (
              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="canvas-project-select" className="text-[11px] font-medium text-slate-400">
                  Project:
                </label>
                <select
                  id="canvas-project-select"
                  value={projectId || ''}
                  onChange={(e) => {
                    const targetId = e.target.value
                    if (targetId && targetId !== projectId) {
                      router.push(`/projects/${targetId}/canvas`)
                    }
                  }}
                  className="bg-bh-card border border-gold/40 hover:border-gold text-gold-light text-xs font-semibold rounded-md px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-gold cursor-pointer"
                >
                  {allProjects.map((p) => (
                    <option key={p.id} value={p.id} className="bg-slate-900 text-white font-normal">
                      {p.name}{p.client ? ` (${p.client})` : ''}
                    </option>
                  ))}
                </select>
                {projectStatus ? (
                  <span className="px-2 py-0.5 rounded-md border border-bh-border text-slate-400 text-[11px]">{projectStatus}</span>
                ) : null}
              </div>
            ) : projectId && projectLabel ? (
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-gold/15 border border-gold/30 text-gold-light text-[11px] font-semibold truncate max-w-[220px]" title={`Project: ${projectLabel}`}>
                  {projectLabel}
                </span>
                {projectStatus ? (
                  <span className="px-2 py-0.5 rounded-md border border-bh-border text-slate-400 text-[11px]">{projectStatus}</span>
                ) : null}
              </div>
            ) : null}
            <Link href="/projects" className="btn-secondary-sm" data-testid="btn-new-project">
              New project
            </Link>
            {projectId && (
              <>
                <Link href={`/projects/${projectId}`} className="btn-secondary-sm" data-testid="btn-project-board">
                  Project board
                </Link>
                <Link href={`/projects/${projectId}/images`} className="btn-secondary-sm" data-testid="btn-pictures">
                  Pictures
                </Link>
                <Link href={`/projects/${projectId}/emit`} className="btn-secondary-sm" data-testid="btn-lock-emit">
                  Lock &amp; Emit
                </Link>
              </>
            )}
          </div>
        )}

        {state && (
          <div className="text-xs text-slate-400 min-w-0 flex items-center gap-2">
            <span className="text-slate-300 font-medium truncate">
              {state.project}
            </span>{' '}
            · {state.subtitle} · {state.rooms.length} rooms · {state.library.patternCount} patterns ·{' '}
            {state.library.totalSettingsKeys} keys
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {engineLive != null && (
            <Pill tone={engineLive ? 'green' : 'red'}>{engineLive ? 'engine live' : 'engine offline'}</Pill>
          )}
          {revitWritesZero && (
            <Pill tone="outline" title="The canvas never writes to Revit — pre-commanded calls are queued, display only.">
              revit writes: 0
            </Pill>
          )}
        </div>
      </div>

      {mode === 'shell' ? (
        <div className="flex min-h-[520px] flex-col lg:h-[calc(100vh-9rem)]">
          <BuildingShellView
            shell={houseShell}
            intentRooms={intentRoomStatuses}
            onRoomClick={onShellRoomClick}
            projectLabel={projectLabel}
          />
        </div>
      ) : mode === '3stage' ? (
        <ThreeStageStudio onSwitchToRooms={() => setMode('rooms')} />
      ) : mode === 'contract' ? (
        <div className="min-h-[520px]">
          <DrawingContractView
            projectLabel={projectLabel}
            projectId={projectId}
            rooms={drawRooms ?? []}
            contract={drawingContract.contract}
            loading={drawingContract.loading}
            error={drawingContract.error}
            onOpenLibrary={() => setMode('library')}
            onOpenRoom={onOpenRoom}
          />
        </div>
      ) : engineDown ? (
        <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-bh-border bg-bh-black p-8 lg:h-[calc(100vh-9rem)]">
          <EnginePending
            phase={engineDown}
            hasShell={shellLanding}
            onRetry={() => { setPhase('loading'); void refresh() }}
          />
        </div>
      ) : mode === 'library' && state ? (
        <PatternLibrary library={state.library} />
      ) : state ? (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[230px_minmax(0,1fr)_340px] lg:h-[calc(100vh-9rem)]">
          {/* left: room navigator */}
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-y-auto lg:max-h-none rounded-xl border border-bh-border bg-bh-card p-2">
            {categories.map(([category, rooms]) => (
              <div key={category} className="flex lg:flex-col gap-1.5 shrink-0">
                <div className="hidden lg:block text-[10px] uppercase tracking-[0.18em] text-slate-400 px-1 pt-1 pb-0.5">
                  {category}
                </div>
                {rooms.map((r) => {
                  const unmapped =
                    knownRoomIds != null &&
                    knownRoomIds.length > 0 &&
                    !knownRoomIds.includes(r.id) &&
                    !isSiteSection(r.id) &&
                    !isConceptSection(r.id)
                  return (
                    <button
                      key={r.id}
                      onClick={() => {
                        setActiveRoomId(r.id)
                        if (!isSiteCanvasRoom(r)) setSiteEditorOpen(false)
                      }}
                      data-testid={r === SYNTH_DRAFT_SITE_ENTRY ? 'site-plan-draft-card' : undefined}
                      className={`text-left rounded-lg border px-2.5 py-1.5 min-w-[130px] transition-colors ${
                        r.id === activeRoom?.id
                          ? 'border-gold bg-gold/10'
                          : 'border-transparent hover:border-bh-border'
                      }`}
                    >
                      <span className="block text-xs font-semibold text-slate-200">
                        {r.code || r.id}
                        {r.status === 'frozen' && <span title="Freeze-locked — unlock to edit"> 🔒</span>}
                        {r.status === 'updated' && <span title="Updated since baseline"> ⟳</span>}
                        {r.status === 'approved' && <span title="Approved"> ✓</span>}
                        {r.status === 'draft' && <span title="Draft — unlocked for editing"> ✎</span>}
                        {unmapped && (
                          <span
                            className="text-amber-400"
                            title="No intent room with this code — canvas-only room (sheet/set level). Never auto-mapped."
                          >
                            {' '}⚠
                          </span>
                        )}
                      </span>
                      <span className="block text-[10px] text-slate-400 truncate">
                        {roomNavigatorSubtitle(r)}
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>

          {/* ---- BEGIN bubblesbuild1b & sitecard1 & hallway1: Site Editor | Layout Bubbles | Sheet stage branch ---- */}
          {siteEditorOpen && projectId ? (
            <SiteEditorModal
              projectId={projectId}
              projectLabel={projectLabel}
              roomLocked={siteRoomLocked}
              hasSavedSitePlan={hasSavedSiteRoom}
              onClose={() => {
                setSiteEditorOpen(false)
                setSiteRefreshTick((t) => t + 1)
              }}
              onSaved={handleSiteEditorSaved}
            />
          ) : isConceptStage ? (
            <ConceptBubblesWorkspace
              projectId={projectId}
              locked={roomLocked}
              hidden={conceptView !== 'bubbles'}
              hasProjectAddress={projectId ? projectHasAddress : true}
              initialSiteBootstrap={projectSiteBootstrap}
              initialSiteInfo={projectSiteInfo}
              hasSavedSitePlan={hasSavedSiteRoom}
              onProjectAddressResolved={({ siteBootstrap: nextBoot }) => {
                setProjectHasAddress(true)
                if (nextBoot) setProjectSiteBootstrap(nextBoot)
              }}
              renderJobState={conceptJobState}
              onStartRenderJobPoll={startConceptRenderJobPoll}
              onRenderJobNotice={(n) => setNotice(n)}
              onRenderJobState={applyConceptJobState}
              onOpenSitePlan={
                projectId
                  ? () => {
                      setActiveRoomId(savedSiteRoom?.id ?? SYNTH_DRAFT_SITE_ENTRY.id)
                      setSiteEditorOpen(true)
                    }
                  : undefined
              }
              onConceptPacked={handleConceptPacked}
              headerToolbar={
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-200">{activeRoom?.code || activeRoom?.id}</span>
                  <span className="text-slate-400 truncate flex-1 min-w-0">{activeRoom?.name}</span>
                  <ConceptStageSwitch
                    activeView="bubbles"
                    hasSheet={conceptCanShowSheetPlace}
                    onSelectView={(v) => setConceptViewOverride(v)}
                  />
                  {activeRoom?.roomVersion && <Pill tone="outline">{activeRoom.roomVersion}</Pill>}
                  {activeRoomCardHref && (
                    <Link href={activeRoomCardHref} className="btn-secondary-sm" data-testid="btn-room-card">
                      Room card
                    </Link>
                  )}
                </div>
              }
            />
          ) : null}
          {/* hallway1 D1'/D3: the bubbles workspace stays mounted for the whole concept stage so its
              render-job poller keeps running while the sheet view shows the loading state. */}
          {!(siteEditorOpen && projectId) && (!isConceptStage || conceptView !== 'bubbles') && (
          <>
          {/* ---- END bubblesbuild1b (sheet branch below) ---- */}
          {/* center: stage — full-bleed, sheet dominates */}
          <section className="flex flex-col gap-2 min-w-0 lg:min-h-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-200">{activeRoom?.code || activeRoom?.id}</span>
              <span className="text-slate-400 truncate flex-1 min-w-0">{activeRoom?.name}</span>
              {isConceptStage && (
                <ConceptStageSwitch
                  activeView="sheet"
                  hasSheet={conceptCanShowSheetPlace}
                  onSelectView={(v) => setConceptViewOverride(v)}
                />
              )}
              {activeRoomPlan && (
                <RoomContractBar contract={drawingContract.contract} room={activeRoomPlan} projectId={projectId} />
              )}
              {activeRoom?.roomVersion && <Pill tone="outline">{activeRoom.roomVersion}</Pill>}
              {projectId && activeIsSiteRoom && (
                <button
                  type="button"
                  className="btn-primary-sm"
                  onClick={() => setSiteEditorOpen(true)}
                  data-testid="open-site-editor-btn"
                >
                  Edit Site Plan on Map
                </button>
              )}
              {activeRoom?.lastRedrawMs != null && (
                <Pill tone="blue" title="Last sheet redraw">{`${Math.round(activeRoom.lastRedrawMs)}ms`}</Pill>
              )}
              {roomVectors !== undefined && (
                <button
                  className={`btn-secondary-sm ${showVectors ? 'border-gold text-gold-light' : ''}`}
                  onClick={() => setShowVectors((v) => !v)}
                  title="CAD vector overlay — hover highlights, click selects"
                >
                  CAD vectors{roomVectors ? ` (${roomVectors.elementCount})` : ' n/a'}
                </button>
              )}
              {showVectors && roomVectors === null && <Pill tone="outline">vectors unavailable</Pill>}
              {(activeRoom?.hotspots?.length ?? 0) > 0 && (
                <button
                  className={`btn-secondary-sm ${showHotspots ? 'border-gold text-gold-light' : ''}`}
                  onClick={() => setShowHotspots((v) => !v)}
                  title="Hotspot regions — click one to jump to its spec control"
                >
                  Hotspots ({activeRoom?.hotspots?.length})
                </button>
              )}
              <div className="flex items-center gap-1">
                <button
                  className="btn-secondary-sm"
                  onClick={() => {
                    fittedViewRef.current = false
                    setZoom((z) => Math.max(0.25, z / 1.25))
                  }}
                >
                  −
                </button>
                <span className="text-slate-400 tabular-nums w-10 text-center">{Math.round(zoom * 100)}%</span>
                <button
                  className="btn-secondary-sm"
                  onClick={() => {
                    fittedViewRef.current = false
                    setZoom((z) => Math.min(6, z * 1.25))
                  }}
                >
                  +
                </button>
                <button
                  className="btn-secondary-sm"
                  onClick={fitFullSheet}
                >
                  reset
                </button>
              </div>
              {activeRoomCardHref && (
                <Link
                  href={activeRoomCardHref}
                  className="btn-secondary-sm"
                  data-testid="btn-room-card"
                >
                  Room card
                </Link>
              )}
            </div>

            {(activeRoom?.views ?? []).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  className={`btn-secondary-sm ${viewId == null ? 'border-gold text-gold-light' : ''}`}
                  onClick={fitFullSheet}
                >
                  Full Sheet
                </button>
                {(activeRoom?.views ?? []).map((v) => (
                  <button
                    key={v.id}
                    className={`btn-secondary-sm ${viewId === v.id ? 'border-gold text-gold-light' : ''}`}
                    title={
                      v.kind || v.scale
                        ? `${v.title ?? v.label} (${v.kind ?? v.scale})`
                        : (v.title ?? v.label)
                    }
                    onClick={() => fitView(v)}
                  >
                    {v.title ?? v.label ?? v.id}
                  </button>
                ))}
              </div>
            )}

            <div
              ref={stageRef}
              className="relative flex-1 min-h-[420px] lg:min-h-0 overflow-hidden rounded-xl border border-bh-border bg-bh-panel cursor-grab active:cursor-grabbing flex items-center justify-center select-none"
              style={{ touchAction: 'none' }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onLostPointerCapture={onPointerUp}
              onDragStart={(e) => e.preventDefault()}
            >
              {/* ---- BEGIN hallway1 D1': loading state in the place of the result ---- */}
              {isConceptStage && conceptJobState.phase === 'running' ? (
                <div
                  className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center"
                  data-testid="concept-making-loading"
                  role="status"
                  aria-live="polite"
                >
                  <span
                    className="h-10 w-10 animate-spin rounded-full border-2 border-slate-600 border-t-gold"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-semibold text-slate-200">{CONCEPT_MAKING_TEXT}</p>
                  {conceptLoadingStepText(conceptJobState) && (
                    <p className="text-xs text-slate-400" data-testid="concept-making-step">
                      {conceptLoadingStepText(conceptJobState)}
                    </p>
                  )}
                </div>
              ) : isConceptStage && conceptJobState.phase === 'failed' ? (
                <div
                  className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center"
                  data-testid="concept-making-failed"
                  role="status"
                  aria-live="polite"
                >
                  <p className="text-sm text-red-300" data-testid="concept-making-failed-line">
                    {`Your concept did not finish — ${conceptJobState.error}`}
                  </p>
                  <button
                    type="button"
                    className="btn-primary-sm"
                    data-testid="concept-making-retry"
                    onClick={() => {
                      applyConceptJobState({ phase: 'idle' })
                      setConceptViewOverride('bubbles')
                    }}
                  >
                    Start it again
                  </button>
                </div>
              ) : activeRoom && activeRoom.sheetFile ? (
                <div
                  className="relative"
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transition: dragRef.current ? 'none' : 'transform 120ms ease-out',
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    key={`${activeRoom.id}:${activeRoom.sheetFile}:${activeRoom.roomVersion ?? ''}:${activeRoom.sheetUpdatedAt ?? ''}`}
                    ref={imgRef}
                    src={roomSheetSrc(activeRoom)}
                    alt={activeRoom.name}
                    className="block max-h-[calc(100vh-13rem)] max-w-full w-auto select-none rounded-lg"
                    draggable={false}
                    onLoad={(e) => {
                      const img = e.currentTarget
                      setSheetNat(
                        img.naturalWidth && img.naturalHeight
                          ? { w: img.naturalWidth, h: img.naturalHeight }
                          : null,
                      )
                      if (fittedViewRef.current) fitFullSheet()
                    }}
                  />
                  {showHotspots && (!showVectors || !roomVectors) && (
                    <div className="absolute inset-0">
                      {(activeRoom.hotspots ?? []).map((h) => (
                        <button
                          key={h.id}
                          title={h.specKey ? `${h.label} → ${h.specKey}` : h.label}
                          onClick={(e) => {
                            e.stopPropagation()
                            focusSpec(h.specKey)
                          }}
                          className="absolute rounded border border-[#0284c7]/50 bg-[#0284c7]/10 hover:bg-[#0284c7]/40 text-[9px] leading-tight text-[#1d4ed8] hover:text-[#1d4ed8] px-1 truncate"
                          style={{
                            left: `${h.xPct}%`,
                            top: `${h.yPct}%`,
                            width: `${h.wPct}%`,
                            height: `${h.hPct}%`,
                          }}
                        >
                          {h.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {showVectors && roomVectors && (
                    <svg
                      viewBox={
                        roomVectors.viewBox ??
                        (sheetNat ? `0 0 ${sheetNat.w} ${sheetNat.h}` : '0 0 3200 2240')
                      }
                      className="absolute inset-0 h-full w-full"
                      style={{ pointerEvents: 'none' }}
                    >
                      {roomVectors.elements.map((el) => {
                        const lit = hoveredEl === el.id || selectedEl?.id === el.id
                        const shapeProps = {
                          fill: el.fill ?? '#0284c7',
                          fillOpacity: lit ? 0.32 : el.fill ? 0.18 : 0.05,
                          stroke: lit ? '#38bdf8' : (el.stroke ?? '#0284c7'),
                          strokeWidth: lit ? 6 : 4,
                          vectorEffect: 'non-scaling-stroke' as const,
                          style: { pointerEvents: 'auto' as const, cursor: 'pointer' },
                          onMouseEnter: () => setHoveredEl(el.id),
                          onMouseLeave: () => setHoveredEl((h) => (h === el.id ? null : h)),
                          onClick: () => {
                            setSelectedEl(el)
                            focusSpec(el.specKey)
                          },
                        }
                        const label =
                          el.dimensions
                            ? `${el.label} — ${el.dimensions}`
                            : el.lwd
                              ? `${el.label} — ${formatLwd(el.lwd)}`
                              : el.label
                        return el.svgPath ? (
                          <path key={el.id} d={el.svgPath} {...shapeProps}>
                            <title>{label}</title>
                          </path>
                        ) : el.rect ? (
                          <rect
                            key={el.id}
                            x={el.rect.x}
                            y={el.rect.y}
                            width={el.rect.w}
                            height={el.rect.h}
                            {...shapeProps}
                          >
                            <title>{label}</title>
                          </rect>
                        ) : null
                      })}
                    </svg>
                  )}
                </div>
              ) : activeRoom && activeIsSiteRoom ? (
                <div
                  className="flex flex-col items-center justify-center gap-3 p-8 text-center max-w-md"
                  data-testid="site-draft-empty-stage"
                >
                  <span className="text-sm font-semibold text-slate-200">{SYNTH_DRAFT_SITE_ENTRY.name}</span>
                  <p className="text-xs text-slate-400">
                    No A100.2 site plan has been saved yet. Open the map editor to place the lot and the house.
                  </p>
                  {projectId && (
                    <button
                      type="button"
                      className="btn-primary-sm"
                      onClick={() => setSiteEditorOpen(true)}
                      data-testid="stage-open-site-editor-btn"
                    >
                      Edit Site Plan on Map
                    </button>
                  )}
                </div>
              ) : null}
              {shellLanding && mode === 'rooms' && (
                <button
                  onClick={() => setMode('shell')}
                  onPointerDown={(e) => e.stopPropagation()}
                  title="Back to the interactive whole-house building shell"
                  className="absolute bottom-2 left-2 rounded-lg border border-gold/40 bg-bh-black/90 px-3 py-1.5 text-xs font-semibold text-gold-light transition-colors hover:border-gold"
                >
                  ← Building Shell
                </button>
              )}
              {shouldShowHouseMinimap({ shellLanding, houseRoom, activeRoom }) && houseRoom && (
                <button
                  onClick={() => setActiveRoomId(houseRoom.id)}
                  onPointerDown={(e) => e.stopPropagation()}
                  title="Back to the whole-house floor plan"
                  className="group absolute bottom-2 left-2 rounded-lg border border-bh-border bg-bh-black/90 p-1 transition-colors hover:border-gold"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={roomSheetSrc(houseRoom)}
                    alt="Whole house floor plan"
                    className="block w-52 rounded"
                    draggable={false}
                  />
                  <span className="absolute bottom-2.5 left-2.5 rounded bg-bh-black/85 px-1.5 py-0.5 text-[9px] font-semibold text-gold-light opacity-0 transition-opacity group-hover:opacity-100">
                    Whole House Plan
                  </span>
                </button>
              )}
            </div>
            <p className="text-[10px] text-slate-400">
              drag to pan · wheel to zoom · overlays (Hotspots / CAD vectors) are opt-in toggles above
            </p>
            {notice && <Pill tone={notice.tone}>{notice.text}</Pill>}
            <div className="flex gap-2">
              <input
                className="field min-w-0 flex-1 text-xs"
                placeholder="Tell the canvas what to change…"
                maxLength={500}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canRedraw) void redraw()
                }}
              />
              <input
                ref={pictureInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                disabled={roomLocked || redrawing || lockBusy || pictures.length >= MAX_CHANGE_PICTURES}
                onChange={(e) => void handlePictureFiles(e.target.files)}
              />
              <button
                type="button"
                className="btn-secondary text-xs shrink-0"
                disabled={roomLocked || redrawing || lockBusy || pictures.length >= MAX_CHANGE_PICTURES}
                onClick={() => pictureInputRef.current?.click()}
                title={
                  roomLocked
                    ? 'Unlock this room to attach pictures'
                    : pictures.length >= MAX_CHANGE_PICTURES
                      ? `Maximum ${MAX_CHANGE_PICTURES} pictures attached`
                      : `Attach up to ${MAX_CHANGE_PICTURES} pictures (PNG, JPG, WEBP)`
                }
              >
                {pictures.length > 0 ? `+ Pic (${pictures.length}/${MAX_CHANGE_PICTURES})` : '+ Picture'}
              </button>
              {activeRoom?.status === 'approved' ? (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold text-emerald-400 bg-emerald-950/60 border border-emerald-800/80 px-2.5 py-1 rounded-md">
                    ✓ Approved
                  </span>
                  <button
                    className="btn-secondary text-xs shrink-0"
                    disabled={lockBusy}
                    onClick={() => void setRoomStatus('draft')}
                    title="Unlock this approved room to edit specs"
                  >
                    Unlock to edit
                  </button>
                </div>
              ) : roomLocked ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    className="btn-primary shrink-0"
                    disabled={lockBusy}
                    onClick={() => void setRoomStatus('approved')}
                    title="Mark room design as approved (v2.1 contract input)"
                  >
                    ✓ Approve Room
                  </button>
                  <button
                    className="btn-secondary text-xs shrink-0"
                    disabled={lockBusy}
                    onClick={() => void setRoomStatus('draft')}
                    title="Lift the freeze-lock so this room can be edited"
                  >
                    🔒 Unlock
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    className="btn-primary shrink-0"
                    disabled={!canRedraw}
                    onClick={() => void redraw()}
                    title="Re-render the sheet (spec changes + your note)"
                  >
                    {redrawing ? 'Redrawing…' : dirtyKeys.length > 0 ? `Redraw (${dirtyKeys.length})` : 'Redraw'}
                  </button>
                  <button
                    className="btn-secondary text-xs shrink-0"
                    disabled={lockBusy}
                    onClick={() => void setRoomStatus('approved')}
                    title="Mark room design as approved"
                  >
                    ✓ Approve
                  </button>
                </div>
              )}
            </div>
            {pictures.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5" data-testid="change-picture-chips">
                {pictures.map((pic, idx) => (
                  <span
                    key={`${pic.name}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-md border border-bh-border bg-slate-900/70 px-2 py-0.5 text-[11px] text-slate-200"
                  >
                    <span className="max-w-[180px] truncate" title={pic.name}>
                      {pic.name}
                    </span>
                    <button
                      type="button"
                      className="ml-0.5 text-slate-400 hover:text-rose-400 font-semibold leading-none"
                      disabled={roomLocked || redrawing || lockBusy}
                      onClick={() => setPictures((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${pic.name}`}
                      title={`Remove ${pic.name}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            {activeRoom?.change && (
              <div
                className="rounded-lg border border-bh-border bg-slate-950/60 px-3 py-2 text-xs flex flex-col gap-1"
                data-testid="room-latest-outcome"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-400">Latest outcome</span>
                  <Pill tone={changeStateTone(activeRoom.change.state)}>
                    {formatChangeStateLabel(activeRoom.change.state)}
                  </Pill>
                  {(activeRoom.change.pictureCount ?? 0) > 0 && (
                    <span className="text-[11px] text-slate-400">
                      {activeRoom.change.pictureCount === 1
                        ? '1 picture'
                        : `${activeRoom.change.pictureCount} pictures`}
                    </span>
                  )}
                  {activeRoom.change.updatedAt && (
                    <time
                      dateTime={activeRoom.change.updatedAt}
                      className="ml-auto text-[11px] text-slate-400"
                    >
                      {formatOutcomeTimestamp(activeRoom.change.updatedAt)}
                    </time>
                  )}
                </div>
                {activeRoom.change.instruction && (
                  <div className="text-slate-200 break-words">
                    “{activeRoom.change.instruction}”
                  </div>
                )}
                {activeRoom.change.reason && (
                  <div className="text-slate-400 break-words">
                    {activeRoom.change.reason}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* right: inspector */}
          <section className="flex flex-col rounded-xl border border-bh-border bg-bh-card min-w-0 lg:min-h-0">
            <div className="flex flex-wrap border-b border-bh-border">
              {INSPECTOR_TABS.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setInspectorTab(t.key)}
                  className={`px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                    inspectorTab === t.key
                      ? 'text-gold-light border-b-2 border-gold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3 max-h-[70vh] lg:max-h-none">
              {inspectorTab === 'spec' && <SpecControls
                room={activeRoom}
                draft={specDraft}
                setDraft={setSpecDraft}
                locked={roomLocked}
                lockBusy={lockBusy}
                selectedEl={selectedEl}
                onClearSelected={() => setSelectedEl(null)}
                onLockedEdit={() => setNotice({ tone: 'amber', text: 'Room is freeze-locked — dropdowns are view-only. Unlock in the bar below the canvas.' })}
                onUnlock={() => void setRoomStatus('draft')}
                onRelock={() => void setRoomStatus('frozen')}
                focusKey={focusSpecKey}
                onOpenSiteEditor={projectId && activeIsSiteRoom ? () => setSiteEditorOpen(true) : undefined}
              />}

              {inspectorTab === 'transcripts' && (
                <div className="flex flex-col gap-2">
                  {(activeRoom?.transcripts ?? []).length === 0 && (
                    <p className="text-xs text-slate-400">No transcript decisions on this room yet.</p>
                  )}
                  {(activeRoom?.transcripts ?? []).map((t, i) => (
                    <div key={i} className="rounded-lg border border-bh-border bg-bh-black p-2.5">
                      <div className="flex items-center gap-2 mb-1">
                        <Pill tone={t.status === 'CONFIRMED' ? 'green' : 'amber'}>{t.status}</Pill>
                        <span className="text-[10px] text-slate-400">{t.meeting}</span>
                      </div>
                      <div className="text-[11px] font-semibold text-slate-300">{t.topic}</div>
                      <p className="text-xs text-slate-400 italic mt-1">“{t.quote}”</p>
                    </div>
                  ))}
                </div>
              )}

              {inspectorTab === 'shell' && activeRoom && (
                <div className="flex flex-col gap-3 text-xs">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400 mb-1">Shell dimensions</div>
                    <div className="font-mono text-slate-300 bg-bh-black rounded-lg border border-bh-border p-2.5">
                      {activeRoom.shellAndNotes?.dimensions ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400 mb-1">Revit elements</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(activeRoom.shellAndNotes?.revitElements ?? []).map((el) => (
                        <span key={el} className="pill pill-outline font-mono text-[10px]">{el}</span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400 mb-1">Redline notes → resolutions</div>
                    {(activeRoom.shellAndNotes?.planNotes ?? []).map((n, i) => (
                      <div key={i} className="rounded-lg border border-bh-border bg-bh-black p-2.5 mb-1.5">
                        <div className="text-slate-400">{n.note}</div>
                        <div className="text-emerald-300/80 mt-0.5">→ {n.resolution}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {inspectorTab === 'standards' && activeRoom && (
                <div className="flex flex-col gap-3 text-xs">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400 mb-1">Standard doc</div>
                    <div className="font-mono text-gold-light bg-bh-black rounded-lg border border-bh-border p-2.5">
                      {activeRoom.knowledgeBase?.standardDoc ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400 mb-1">Rules in force</div>
                    <ul className="list-disc pl-4 text-slate-400 space-y-1">
                      {(activeRoom.knowledgeBase?.rules ?? []).map((r, i) => <li key={i}>{r}</li>)}
                    </ul>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400 mb-1">
                      Pre-commanded Revit calls (queued — hold in place)
                    </div>
                    <table className="w-full text-[11px]">
                      <tbody className="text-slate-400">
                        {(activeRoom.knowledgeBase?.preCommandedRevitCalls ?? []).map((c) => (
                          <tr key={c.call} className="border-b border-bh-border/60">
                            <td className="py-1 pr-2 text-slate-400 tabular-nums">#{c.call}</td>
                            <td className="py-1 pr-2 text-slate-300">{c.op}</td>
                            <td className="py-1 font-mono text-[10px]">{c.target}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    revitWrites stays 0 until the Revit hold lifts — these calls are display-only.
                  </p>
                </div>
              )}
            </div>
          </section>
          </>
          )}
          {/* ---- END bubblesbuild1b ---- */}
        </div>
      ) : null}

      {state && (
        <p className="text-[10px] text-slate-400">
          {state.version} · generated {fmtStamp(state.generatedAt)}
          {state.constraints?.frozenRoomsProtected ? ' · frozen rooms protected' : ''}
        </p>
      )}
    </div>
  )
}

// What the engine-backed panels show while the engine state is loading or down.
// Used full-page (project without a Building Shell) and inside the tab body
// (project with a shell — the Building Shell tab stays one click away).
function EnginePending({
  phase,
  hasShell,
  onRetry,
}: {
  phase: 'loading' | 'offline'
  hasShell: boolean
  onRetry: () => void
}) {
  if (phase === 'loading') {
    return <p className="text-sm text-slate-400">Loading Designer Canvas…</p>
  }
  return (
    <div className="max-w-xl rounded-xl border border-bh-border bg-bh-card p-8">
      <h2 className="mb-2 text-lg font-semibold text-white">Canvas engine offline</h2>
      <p className="text-sm leading-relaxed text-slate-400">
        The room sheets and the pattern library come from the live canvas engine, which is not
        answering right now.
        {hasShell
          ? ' The Building Shell floorplan does not need it — switch back to the Building Shell tab to keep working.'
          : ''}
        {' '}Nothing is broken — the room sheets return as soon as the engine answers.
      </p>
      <button className="btn-secondary mt-5" onClick={onRetry}>
        Retry connection
      </button>
    </div>
  )
}

// ---- Spec Controls (inspector tab 1) ----------------------------------------

function SpecControls({
  room,
  draft,
  setDraft,
  locked,
  lockBusy,
  selectedEl,
  onClearSelected,
  onLockedEdit,
  onUnlock,
  onRelock,
  focusKey,
  onOpenSiteEditor,
}: {
  room: RoomCanvasEntry | null
  draft: Record<string, number | string>
  setDraft: (d: Record<string, number | string>) => void
  locked: boolean
  lockBusy: boolean
  selectedEl: VectorElement | null
  onClearSelected: () => void
  onLockedEdit?: () => void
  onUnlock: () => void
  onRelock: () => void
  focusKey: string | null
  onOpenSiteEditor?: () => void
}) {
  const groups = useMemo(() => {
    const map = new Map<string, Array<[string, EditableSpecField]>>()
    for (const [key, field] of Object.entries(room?.editableSpec ?? {})) {
      const g = field.group ?? 'Spec'
      const list = map.get(g)
      if (list) list.push([key, field])
      else map.set(g, [[key, field]])
    }
    return [...map.entries()]
  }, [room])

  if (!room) return <p className="text-xs text-slate-400">No room selected.</p>

  return (
    <div className="flex flex-col gap-3">
      {onOpenSiteEditor && (
        <div className="rounded-lg border border-gold/40 bg-bh-black p-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            className="btn-primary-sm w-full"
            onClick={onOpenSiteEditor}
            data-testid="inspector-open-site-editor-btn"
          >
            Edit Site Plan on Map
          </button>
          <p className="text-[10px] text-slate-400 leading-snug">
            Interactive lot map: drag house &amp; 1° turn, road side &amp; name, well/water, septic/sewer, electric pole-to-meter &amp; gas.
          </p>
        </div>
      )}
      {selectedEl && (
        <div className="rounded-lg border border-gold/50 bg-gold/10 p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gold-light flex-1 truncate" title={selectedEl.label}>
              {selectedEl.label}
            </span>
            <button
              className="text-[10px] text-slate-400 hover:text-slate-300"
              onClick={onClearSelected}
              title="Clear selection"
            >
              ✕
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="pill pill-outline text-[10px]">{selectedEl.type}</span>
            {selectedEl.view && <span className="pill pill-outline text-[10px]">{selectedEl.view}</span>}
            {(selectedEl.lwd || selectedEl.dimensions) && (
              <span className="pill pill-blue text-[10px] font-mono">
                {selectedEl.lwd ? formatLwd(selectedEl.lwd) : selectedEl.dimensions}
              </span>
            )}
          </div>
          {selectedEl.specKey && (
            <p className="text-[10px] text-slate-400">
              drives spec: <span className="font-mono text-slate-300">{selectedEl.specKey}</span>
            </p>
          )}
        </div>
      )}
      {locked && (
        <div className="rounded-lg border border-gold/40 bg-gold/10 p-2.5 flex items-center gap-2">
          <span className="text-xs text-gold-light flex-1">🔒 Freeze-locked room — edits held.</span>
          <button className="btn-secondary-sm" disabled={lockBusy} onClick={onUnlock}>
            {lockBusy ? '…' : 'Unlock'}
          </button>
        </div>
      )}
      {!locked && room.status && room.status !== 'approved' && (
        <div className="flex items-center gap-2 text-[10px] text-slate-400">
          <Pill tone={room.status === 'draft' ? 'amber' : 'blue'}>{room.status}</Pill>
          <button className="btn-secondary-sm" disabled={lockBusy} onClick={onRelock}>
            Re-freeze
          </button>
        </div>
      )}

      {groups.map(([group, fields]) => (
        <div key={group}>
          <div className="text-[10px] uppercase tracking-[0.18em] text-slate-400 mb-1.5">{group}</div>
          <div className="flex flex-col gap-2">
            {fields.map(([key, field]) => (
              <label
                key={key}
                id={`spec-row-${key}`}
                className={`flex items-center gap-2 rounded-lg border bg-bh-black px-2.5 py-2 ${
                  focusKey === key ? 'border-gold ring-1 ring-gold/60' : 'border-bh-border'
                }`}
              >
                <span className="text-[11px] text-slate-400 flex-1 min-w-0 truncate" title={field.label}>
                  {field.label}
                  {field.unit ? <span className="text-slate-400"> ({field.unit})</span> : null}
                </span>
                {field.type === 'select' ? (
                  <select
                    className="w-auto rounded-lg border border-bh-border bg-bh-black px-2 py-1 text-xs text-slate-200 focus:border-gold focus:outline-none"
                    title={locked ? 'Locked room — options are view-only until you unlock' : undefined}
                    value={String(draft[key] ?? field.value)}
                    onChange={(e) => {
                      if (locked) {
                        // View-only while locked: snap back to the committed value.
                        setDraft({ ...draft, [key]: field.value })
                        onLockedEdit?.()
                        return
                      }
                      setDraft({ ...draft, [key]: e.target.value })
                    }}
                  >
                    {(field.options ?? []).map((o) => {
                      const opt = typeof o === 'string' ? { value: o, label: o } : o
                      return (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      )
                    })}
                  </select>
                ) : (
                  <input
                    className="w-28 rounded-lg border border-bh-border bg-bh-black px-2 py-1 text-xs text-right text-slate-200 tabular-nums focus:border-gold focus:outline-none"
                    type={field.type === 'number' ? 'number' : 'text'}
                    inputMode={field.type === 'number' ? 'decimal' : undefined}
                    min={field.min}
                    max={field.max}
                    step={key === 'house_rotation_deg' ? 1 : field.step}
                    disabled={locked}
                    value={String(draft[key] ?? field.value)}
                    onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                  />
                )}
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
