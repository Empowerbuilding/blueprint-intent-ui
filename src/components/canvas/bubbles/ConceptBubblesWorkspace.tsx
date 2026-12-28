'use client'

// Full Layout Bubbles workspace (center canvas + BasicsStrip + CatalogStartPicker + right BubblePaletteAndBrief)
// Mounted inside CanvasStudio on the House Concept & Massing ("CONCEPT") stage (bubblesbuild1b).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_EMPTY_OUTLINE_CENTER_FT,
  applyBasicsTap,
  detectOutlineConflicts,
  dropPaletteRoomOnMap,
  evaluateConceptReadiness,
  fitUntouchedEmptyDocToLot,
  isUnsavedEngineStarterDoc,
  mergeAdjustedOutlines,
  placeUnplacedBath,
  polygonBounds,
  seedEmptyOutlineMap,
  seedMichaelStarter,
  setStoreysCount,
  snapHalfFt,
  type PaletteRoomChip,
} from '@/lib/concept-bubbles/model'
import type {
  BubbleBasics,
  BubbleRefusal,
  BubbleRoomKind,
  CardinalSide,
  CompileChangeEntry,
  ConceptBubblesDocV1,
  ConceptPlanPreview,
  PatioOutlineItem,
} from '@/lib/concept-bubbles/types'
import { siteEditorMessage } from '@/lib/site-editor-messages'
import {
  UNREADABLE_SAVED_MAP_NOTICE,
  cacheLotLookupInSession,
  computeBubbleDocHouseCenterFt,
  fillMissingConceptBubblesFields,
  isReadableConceptBubblesDoc,
  mergeRepullIntoBootstrap,
  resolveProjectAddressPresence,
  validateLotAddressForLookup,
  type LotAddressFields,
} from '@/lib/concept-bubbles/site-lot'
import type { SiteEditorBootstrap } from '@/lib/site-editor/types'
import { BasicsStrip } from './BasicsStrip'
import { BubbleCanvasEditor } from './BubbleCanvasEditor'
import { BubblePaletteAndBrief } from './BubblePaletteAndBrief'
import { CatalogStartPicker } from './CatalogStartPicker'
import { ConceptAddressStep } from './ConceptAddressStep'

export const RENDER_POLL_INTERVAL_MS = 1500
export const RENDER_POLL_MIN_WAIT_MS = 30 * 60 * 1000 // 1,800,000 ms (30 minutes)
export const MAX_RENDER_POLL_ATTEMPTS = Math.ceil(RENDER_POLL_MIN_WAIT_MS / RENDER_POLL_INTERVAL_MS)

export interface RenderJobPollPayload {
  ok?: boolean
  status?: string
  version?: string
  sheetFile?: string
  sheet_file?: string
  sheetUpdatedAt?: number
  sheet_updated_at?: number
  renders?: string[]
  error?: string
}

export interface ConceptPackedInfo {
  version: string
  sheetFile: string
  sheetUpdatedAt?: number
  phase2Done?: boolean
  phase2Failed?: boolean
  error?: string
}

export function nextConceptSheetStamp(
  reportedStamp?: number | null,
  prevStamp?: number | null,
  nowMs: number = Date.now(),
): number {
  const raw =
    typeof reportedStamp === 'number' && Number.isFinite(reportedStamp) && reportedStamp > 0
      ? Math.trunc(reportedStamp)
      : Math.max(1, Math.trunc(nowMs))
  const prev =
    typeof prevStamp === 'number' && Number.isFinite(prevStamp) && prevStamp > 0
      ? Math.trunc(prevStamp)
      : 0
  return raw > prev ? raw : prev + 1
}

export function formatConceptMakingNotice(
  version: string,
  status?: string | null,
  readyCount = 0,
): string {
  const progress = readyCount > 0 ? `${readyCount}/4 views ready` : status || 'running'
  return `Concept ${version} is still being made (${progress}) — waiting for renders & section…`
}

/* ---- BEGIN hallway1 D1': the concept render job state the sheet place listens to ---- */
/**
 * D1' of the addendum (Tony, 26 Dec 5:00 PM): while the job that makes the concept and the
 * renders runs, the app shows NO sheet of that version in the place of the result — it shows a
 * loading state there. When the job ends well the finished sheet takes its place (D3). When it
 * ends with an error that place says in one line that it did not finish and why, with a way to
 * start it again.
 */
export type ConceptRenderJobState =
  | { phase: 'idle' }
  | { phase: 'running'; version: string; status?: string | null; readyCount?: number }
  | { phase: 'failed'; version: string; error: string }

export const CONCEPT_MAKING_TEXT = 'Making your concept and the renders…'

/** The one line under the moving symbol: the step of the job when the status names one. */
export function conceptLoadingStepText(state: ConceptRenderJobState): string | null {
  if (state.phase !== 'running') return null
  const ready = typeof state.readyCount === 'number' && state.readyCount > 0
    ? `${state.readyCount}/4 views ready`
    : ''
  const step = (state.status || '').trim()
  const parts = [state.version ? `Concept ${state.version}` : '', step, ready].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}
/* ---- END hallway1 D1' ---- */

export interface PollConceptRenderJobOptions {
  projectId: string
  jobId: string
  fallbackSheet?: { version: string; sheetFile: string }
  initialSheetUpdatedAt?: number
  maxAttempts?: number
  minWaitMs?: number
  intervalMs?: number
  isCancelled?: () => boolean
  fetchJob?: (url: string) => Promise<RenderJobPollPayload>
  now?: () => number
  scheduleNext?: (fn: () => void, ms: number) => void
  onProgress?: (info: { status: string; readyCount: number; version: string }) => void
  onDone?: (info: { version: string; sheetFile: string; sheetUpdatedAt: number; rendersCount: number }) => void
  onFailed?: (errorText: string, info: { version: string; sheetFile: string; sheetUpdatedAt: number }) => void
  onTimeout?: () => void
}

export interface ConceptRenderJobStartInfo {
  jobId: string
  version: string
  draftSheetFile: string
  initialSheetUpdatedAt: number
  changesCount: number
  initialStatus?: string
  initialReadyCount?: number
  resumedFromReload?: boolean
}

export interface ConceptRenderJobPollHandle {
  poke: () => void
}

export function pollConceptRenderJob(opts: PollConceptRenderJobOptions): ConceptRenderJobPollHandle {
  const maxAttempts = opts.maxAttempts ?? MAX_RENDER_POLL_ATTEMPTS
  const minWaitMs = opts.minWaitMs ?? RENDER_POLL_MIN_WAIT_MS
  const intervalMs = opts.intervalMs ?? RENDER_POLL_INTERVAL_MS
  const now = opts.now ?? (() => Date.now())
  const deadline = now() + minWaitMs
  const url = `/api/projects/${encodeURIComponent(opts.projectId)}/concept-bubbles/job/${encodeURIComponent(opts.jobId)}`
  const fetchJob =
    opts.fetchJob ??
    (async (u: string) => {
      const res = await fetch(u, { cache: 'no-store' })
      return (await res.json()) as RenderJobPollPayload
    })
  const scheduleNext =
    opts.scheduleNext ??
    ((fn: () => void, ms: number) => {
      setTimeout(fn, ms)
    })

  let latestAttempts = 0
  let inFlight = false
  let settled = false

  async function tick(attemptsUsed: number) {
    latestAttempts = attemptsUsed
    if (settled || opts.isCancelled?.()) return
    if (!opts.projectId) {
      settled = true
      opts.onTimeout?.()
      return
    }
    if (attemptsUsed >= maxAttempts && now() >= deadline) {
      settled = true
      opts.onTimeout?.()
      return
    }
    inFlight = true
    try {
      const data = await fetchJob(url)
      if (settled || opts.isCancelled?.()) return
      const curStatus = data.status || 'running'
      const curVer = data.version || opts.fallbackSheet?.version || 'v1'
      const readyCount = Array.isArray(data.renders) ? data.renders.length : 0
      const rawStamp = data.sheetUpdatedAt ?? data.sheet_updated_at
      if (curStatus === 'done') {
        settled = true
        const doneSheetFile =
          data.sheetFile ||
          data.sheet_file ||
          opts.fallbackSheet?.sheetFile ||
          `prelock_${opts.projectId}_CONCEPT_sheet_${curVer}.png`
        const doneStamp = nextConceptSheetStamp(rawStamp, opts.initialSheetUpdatedAt, now())
        opts.onDone?.({
          version: curVer,
          sheetFile: doneSheetFile,
          sheetUpdatedAt: doneStamp,
          rendersCount: readyCount,
        })
        return
      }
      if (curStatus === 'failed') {
        settled = true
        const failedSheetFile =
          data.sheetFile ||
          data.sheet_file ||
          opts.fallbackSheet?.sheetFile ||
          `prelock_${opts.projectId}_CONCEPT_sheet_${curVer}.png`
        const failedStamp = nextConceptSheetStamp(rawStamp, opts.initialSheetUpdatedAt, now())
        opts.onFailed?.(data.error || 'Render job failed.', {
          version: curVer,
          sheetFile: failedSheetFile,
          sheetUpdatedAt: failedStamp,
        })
        return
      }
      opts.onProgress?.({ status: curStatus, readyCount, version: curVer })
    } catch {
      if (settled || opts.isCancelled?.()) return
      opts.onProgress?.({
        status: 'running',
        readyCount: 0,
        version: opts.fallbackSheet?.version || 'v1',
      })
    } finally {
      inFlight = false
    }
    if (settled || opts.isCancelled?.()) return
    scheduleNext(() => {
      void tick(attemptsUsed + 1)
    }, intervalMs)
  }

  void tick(0)
  return {
    poke: () => {
      if (settled || inFlight || opts.isCancelled?.()) return
      void tick(latestAttempts + 1)
    },
  }
}

export interface ConceptBubblesWorkspaceProps {
  projectId?: string
  locked?: boolean
  hidden?: boolean
  headerToolbar?: React.ReactNode
  hasProjectAddress?: boolean | null
  initialSiteBootstrap?: SiteEditorBootstrap | null
  initialSiteInfo?: unknown
  initialLookupFailedMessage?: string | null
  hasSavedSitePlan?: boolean
  defaultShowLot?: boolean
  onProjectAddressResolved?: (info: {
    address: LotAddressFields
    siteBootstrap: SiteEditorBootstrap | null
  }) => void
  onConceptPacked?: (info: ConceptPackedInfo) => void
  onOpenSitePlan?: () => void
  onRenderJobNotice?: (notice: { tone: 'green' | 'amber' | 'red'; text: string } | null) => void
  /* hallway1 D1': the sheet place subscribes to the job state to show its loading state. */
  onRenderJobState?: (state: ConceptRenderJobState) => void
  /* hallway1fix1 D3: workspace-level poller owned by CanvasStudio so stage/site-editor switches never stop polling. */
  renderJobState?: ConceptRenderJobState
  onStartRenderJobPoll?: (info: ConceptRenderJobStartInfo) => void
}

const SESSION_EMPTY_OUTLINE_PREFIX = 'intent_empty_outline_draft:'

function cacheEmptyOutlineInBrowser(projectId: string | undefined, doc: ConceptBubblesDocV1): void {
  if (!projectId) return
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return
    window.sessionStorage.setItem(`${SESSION_EMPTY_OUTLINE_PREFIX}${projectId}`, JSON.stringify(doc))
  } catch {
    // ignore storage errors
  }
}

function readCachedEmptyOutlineFromBrowser(projectId: string | undefined): ConceptBubblesDocV1 | null {
  if (!projectId) return null
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null
    const raw = window.sessionStorage.getItem(`${SESSION_EMPTY_OUTLINE_PREFIX}${projectId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (isReadableConceptBubblesDoc(parsed)) {
      return fillMissingConceptBubblesFields(parsed)
    }
  } catch {
    // ignore storage errors
  }
  return null
}

function clearCachedEmptyOutlineInBrowser(projectId: string | undefined): void {
  if (!projectId) return
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return
    window.sessionStorage.removeItem(`${SESSION_EMPTY_OUTLINE_PREFIX}${projectId}`)
  } catch {
    // ignore storage errors
  }
}

export function ConceptBubblesWorkspace({
  projectId,
  locked = false,
  hidden = false,
  headerToolbar,
  hasProjectAddress,
  initialSiteBootstrap,
  initialSiteInfo,
  initialLookupFailedMessage = null,
  hasSavedSitePlan = false,
  defaultShowLot = true,
  onProjectAddressResolved,
  onConceptPacked,
  onOpenSitePlan,
  onRenderJobNotice,
  onRenderJobState,
  renderJobState,
  onStartRenderJobPoll,
}: ConceptBubblesWorkspaceProps) {
  const initialAddressState = useMemo(
    () =>
      initialSiteBootstrap !== undefined || initialSiteInfo !== undefined
        ? resolveProjectAddressPresence(initialSiteBootstrap, initialSiteInfo)
        : null,
    [initialSiteBootstrap, initialSiteInfo],
  )
  const [localHasAddress, setLocalHasAddress] = useState<boolean | undefined>(() =>
    initialAddressState ? initialAddressState.hasAddress : undefined,
  )
  const [addressCompletedInSession, setAddressCompletedInSession] = useState(false)
  const [siteBootstrap, setSiteBootstrap] = useState<SiteEditorBootstrap | null>(
    () => initialSiteBootstrap ?? null,
  )
  const [partialAddress, setPartialAddress] = useState<Partial<LotAddressFields> | null>(() =>
    initialAddressState ? initialAddressState.address : null,
  )
  const [savedAddress, setSavedAddress] = useState<LotAddressFields | null>(() =>
    initialAddressState && initialAddressState.address.street ? initialAddressState.address : null,
  )
  const [lookupBusy, setLookupBusy] = useState(false)
  const [lookupFailedMessage, setLookupFailedMessage] = useState<string | null>(
    initialLookupFailedMessage,
  )
  const [doc, setDoc] = useState<ConceptBubblesDocV1>(() =>
    seedEmptyOutlineMap({
      siteBootstrap: initialSiteBootstrap ?? null,
      hasSavedSitePlan,
      houseAnchorFt: DEFAULT_EMPTY_OUTLINE_CENTER_FT,
    }),
  )
  const [houseAnchorFt, setHouseAnchorFt] = useState<[number, number]>(() => DEFAULT_EMPTY_OUTLINE_CENTER_FT)
  const [hallwayToolActive, setHallwayToolActive] = useState(false)
  const [draggingPaletteChip, setDraggingPaletteChip] = useState<PaletteRoomChip | null>(null)
  const [seededFrom, setSeededFrom] = useState<string | null>(null)
  const [conceptPlan, setConceptPlan] = useState<ConceptPlanPreview | null>(null)
  const [activeStorey, setActiveStorey] = useState<'L1' | 'L2'>('L1')
  const [splitStoreys, setSplitStoreys] = useState(false)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [loadingCatalogSlug, setLoadingCatalogSlug] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<'save' | 'update' | 'make' | 'poll' | null>(null)
  const [renderJobStatus, setRenderJobStatus] = useState<string | null>(null)
  const [serverRefusals, setServerRefusals] = useState<BubbleRefusal[]>([])
  const [changes, setChanges] = useState<CompileChangeEntry[]>([])
  const [lastVersion, setLastVersion] = useState<string | null>(null)
  const [pendingSupersedeAction, setPendingSupersedeAction] = useState<{ renderLive: boolean } | null>(null)
  const [statusNotice, setStatusNotice] = useState<{ tone: 'green' | 'amber' | 'red'; text: string } | null>(null)

  const userEditedRef = useRef(false)
  const nextSeqRef = useRef(1)
  const pollTimerRef = useRef(null as ReturnType<typeof setTimeout> | null)
  const unmountedRef = useRef(false)
  const pollRunIdRef = useRef(0)
  const lastSheetStampRef = useRef(0)

  const hasSavedFirstRoomRef = useRef(false)
  const siteBootstrapRef = useRef<SiteEditorBootstrap | null>(initialSiteBootstrap ?? null)
  siteBootstrapRef.current = siteBootstrap

  const persistDraftSilently = useCallback(
    async (draftDoc: ConceptBubblesDocV1) => {
      if (!projectId) return
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/concept-bubbles`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ bubblesDoc: draftDoc }),
        })
        if (res.ok) {
          clearCachedEmptyOutlineInBrowser(projectId)
          setSeededFrom('bubbles')
        }
      } catch {
        // silent background draft save — explicit Save button remains available
      }
    },
    [projectId],
  )

  const updateDocFromUser = useCallback(
    (next: ConceptBubblesDocV1) => {
      userEditedRef.current = true
      setServerRefusals([])
      setDoc((prev) => {
        const prevHadRooms = prev.bubbles.length > 0 || prev.unplaced_baths.length > 0
        const nextHasRooms = next.bubbles.length > 0 || next.unplaced_baths.length > 0
        if (!nextHasRooms) {
          cacheEmptyOutlineInBrowser(projectId, next)
        } else if (!prevHadRooms && !hasSavedFirstRoomRef.current && projectId) {
          // Point 6: Keep empty outline in browser until the first room is added, then save from the first room on
          hasSavedFirstRoomRef.current = true
          void persistDraftSilently(next)
        }
        return next
      })
    },
    [projectId, persistDraftSilently],
  )

  // Load existing concept/bubbles or empty starting map on mount (0 disk writes on GET).
  useEffect(() => {
    unmountedRef.current = false
    if (!projectId) return
    let cancelled = false
    userEditedRef.current = false
    hasSavedFirstRoomRef.current = false
    const makeFreshEmptyStarter = (opts?: { storeys?: number; frame?: string }) =>
      seedEmptyOutlineMap({
        siteBootstrap: siteBootstrapRef.current,
        hasSavedSitePlan,
        houseAnchorFt: DEFAULT_EMPTY_OUTLINE_CENTER_FT,
        storeys: opts?.storeys,
        frame: opts?.frame,
      })
    const showUnreadableSavedMap = () => {
      if (userEditedRef.current || cancelled) return
      const starter = makeFreshEmptyStarter()
      setDoc(starter)
      setHouseAnchorFt(DEFAULT_EMPTY_OUTLINE_CENTER_FT)
      setConceptPlan(null)
      setSeededFrom(null)
      setStatusNotice({ tone: 'amber', text: UNREADABLE_SAVED_MAP_NOTICE })
    }
    ;(async () => {
      let res: Response
      try {
        res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/concept-bubbles`, {
          cache: 'no-store',
        })
      } catch {
        // Offline fallback keeps the live local empty starter canvas open with 0 gate.
        return
      }
      if (cancelled) return
      if (!res.ok) {
        if (res.status === 422) showUnreadableSavedMap()
        return
      }
      let data: unknown
      try {
        data = await res.json()
      } catch {
        showUnreadableSavedMap()
        return
      }
      if (cancelled || userEditedRef.current) return
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        showUnreadableSavedMap()
        return
      }
      const rec = data as Record<string, unknown>
      const hasDocPayload = 'bubblesDoc' in rec || 'bubbles_doc' in rec || 'schema' in rec
      if (!hasDocPayload) {
        if (!('ok' in rec)) showUnreadableSavedMap()
        return
      }
      const loaded = 'bubblesDoc' in rec ? rec.bubblesDoc : 'bubbles_doc' in rec ? rec.bubbles_doc : rec
      if (!isReadableConceptBubblesDoc(loaded)) {
        showUnreadableSavedMap()
        return
      }
      const readyDoc = fillMissingConceptBubblesFields(loaded)
      const sf = rec.seededFrom ?? rec.seeded_from ?? readyDoc.source.seeded_from ?? null
      const sfStr = typeof sf === 'string' ? sf : null
      const persisted = Boolean(rec.persisted)

      // Point 7: Never show the engine's unsaved default house as a starting map.
      // Replace it with the empty outline map of the app (or any browser-cached empty outline for this project).
      if (isUnsavedEngineStarterDoc(readyDoc, { persisted, seededFrom: sfStr })) {
        const cachedEmpty = readCachedEmptyOutlineFromBrowser(projectId)
        const emptyStart =
          cachedEmpty ??
          makeFreshEmptyStarter({
            storeys: readyDoc.brief?.storeys,
            frame: readyDoc.brief?.frame,
          })
        setDoc(emptyStart)
        setHouseAnchorFt(DEFAULT_EMPTY_OUTLINE_CENTER_FT)
        setConceptPlan(null)
        setSeededFrom(null)
        return
      }

      if (readyDoc.bubbles.length > 0 || readyDoc.unplaced_baths.length > 0) {
        hasSavedFirstRoomRef.current = true
      }
      setDoc(readyDoc)
      setHouseAnchorFt(readyDoc.bubbles.length === 0 ? DEFAULT_EMPTY_OUTLINE_CENTER_FT : computeBubbleDocHouseCenterFt(readyDoc))
      setConceptPlan((rec.conceptPlan ?? rec.concept_plan ?? null) as ConceptPlanPreview | null)
      setSeededFrom(sfStr)
    })()
    return () => {
      cancelled = true
      unmountedRef.current = true
      pollRunIdRef.current += 1
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current)
    }
  }, [projectId, hasSavedSitePlan])

  // Cancel an unfinished palette drag if the pointer is released outside the SVG canvas
  useEffect(() => {
    if (!draggingPaletteChip || locked) return
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    const handleWindowPointerUp = () => {
      setDraggingPaletteChip(null)
    }
    window.addEventListener('pointerup', handleWindowPointerUp)
    return () => {
      window.removeEventListener('pointerup', handleWindowPointerUp)
    }
  }, [draggingPaletteChip, locked])

  // When a lot arrives on an untouched empty outline (0 rooms, 0 user edits), fit the 60x40 outline inside the lot setbacks (0 saves).
  useEffect(() => {
    if (!siteBootstrap || userEditedRef.current) return
    setDoc((prev) => fitUntouchedEmptyDocToLot(prev, siteBootstrap, houseAnchorFt, hasSavedSitePlan))
  }, [siteBootstrap, houseAnchorFt, hasSavedSitePlan])

  useEffect(() => {
    if (initialSiteBootstrap !== undefined) {
      setSiteBootstrap(initialSiteBootstrap)
    }
  }, [initialSiteBootstrap])

  useEffect(() => {
    if (initialSiteInfo === undefined && initialSiteBootstrap === undefined) return
    const resolved = resolveProjectAddressPresence(initialSiteBootstrap, initialSiteInfo)
    if (!resolved.unmockedStub) {
      setLocalHasAddress(resolved.hasAddress)
      if (resolved.address.street || resolved.address.city || resolved.address.state || resolved.address.zip) {
        setPartialAddress(resolved.address)
      }
    }
  }, [initialSiteBootstrap, initialSiteInfo])

  useEffect(() => {
    if (!projectId) return
    if (hasProjectAddress !== undefined || initialSiteBootstrap !== undefined || initialSiteInfo !== undefined) {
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
          setSiteBootstrap(seJson as SiteEditorBootstrap)
        }
        const resolved = resolveProjectAddressPresence(seJson, siJson)
        setLocalHasAddress(resolved.hasAddress)
        if (
          resolved.address.street ||
          resolved.address.city ||
          resolved.address.state ||
          resolved.address.zip
        ) {
          setPartialAddress(resolved.address)
        }
      } catch {
        if (!cancelled) setLocalHasAddress(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [projectId, hasProjectAddress, initialSiteBootstrap, initialSiteInfo])

  const effectiveHasAddress: boolean | null = addressCompletedInSession
    ? true
    : hasProjectAddress !== undefined
      ? hasProjectAddress
      : localHasAddress !== undefined
        ? localHasAddress
        : true

  const performLotLookup = useCallback(
    async (addr: LotAddressFields, saveAddressFirst: boolean) => {
      const checked = validateLotAddressForLookup(addr)
      if (!checked.ok) {
        setLookupFailedMessage(null)
        return
      }
      const cleanAddr = checked.value
      setLookupBusy(true)
      try {
        if (saveAddressFirst && projectId) {
          try {
            const putRes = await fetch(
              `/api/projects/${encodeURIComponent(projectId)}/site-info`,
              {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(cleanAddr),
              },
            )
            if (putRes.status === 400) {
              const putJson = (await putRes.json().catch(() => null)) as { error?: string } | null
              if (putJson?.error) {
                setLookupFailedMessage(putJson.error)
                return
              }
            }
          } catch {
            // proceed to repull route even when site-info persistence is offline in isolated tests
          }
        }
        setSavedAddress(cleanAddr)

        if (!projectId) {
          setLookupFailedMessage(null)
          setAddressCompletedInSession(true)
          return
        }

        const repullRes = await fetch(
          `/api/projects/${encodeURIComponent(projectId)}/site-editor/repull`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              address: {
                street: cleanAddr.street,
                city: cleanAddr.city,
                state: cleanAddr.state,
                zip: cleanAddr.zip,
              },
            }),
          },
        )
        const repullJson = (await repullRes.json().catch(() => null)) as
          | (Record<string, unknown> & { ok?: boolean; error?: string; code?: string })
          | null

        if (repullRes.ok && repullJson?.ok) {
          const merged = mergeRepullIntoBootstrap(siteBootstrap, repullJson)
          cacheLotLookupInSession(projectId, cleanAddr, repullJson)
          setSiteBootstrap(merged)
          if (!userEditedRef.current) {
            setDoc((prev) => fitUntouchedEmptyDocToLot(prev, merged, houseAnchorFt, hasSavedSitePlan))
          }
          setLookupFailedMessage(null)
          setAddressCompletedInSession(true)
          onProjectAddressResolved?.({ address: cleanAddr, siteBootstrap: merged })
        } else {
          const serverError =
            typeof repullJson?.error === 'string' && repullJson.error.trim()
              ? repullJson.error.trim()
              : null
          const code = typeof repullJson?.code === 'string' ? repullJson.code : undefined
          setLookupFailedMessage(serverError ?? siteEditorMessage(code))
        }
      } catch {
        setLookupFailedMessage(siteEditorMessage('engine_unreachable'))
      } finally {
        setLookupBusy(false)
      }
    },
    [projectId, siteBootstrap, onProjectAddressResolved],
  )

  const handleContinueWithoutLotLines = useCallback(() => {
    setLookupFailedMessage(null)
    setAddressCompletedInSession(true)
    if (savedAddress) {
      onProjectAddressResolved?.({ address: savedAddress, siteBootstrap })
    }
  }, [savedAddress, siteBootstrap, onProjectAddressResolved])

  const liveConflicts = useMemo(() => detectOutlineConflicts(doc), [doc])
  const combinedRefusals = useMemo<BubbleRefusal[]>(() => {
    if (serverRefusals.length === 0) return liveConflicts
    const seen = new Set(serverRefusals.map((r) => r.message))
    return [...serverRefusals, ...liveConflicts.filter((c) => !seen.has(c.message))]
  }, [serverRefusals, liveConflicts])

  const handleSelectCatalog = async (slug: string) => {
    if (!projectId || effectiveHasAddress !== true || lookupFailedMessage) return
    setLoadingCatalogSlug(slug)
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/concept-bubbles/catalog/${encodeURIComponent(slug)}`,
        { cache: 'no-store' },
      )
      const data = (await res.json()) as {
        ok?: boolean
        bubblesDoc?: ConceptBubblesDocV1
        bubbles_doc?: ConceptBubblesDocV1
        error?: string
      }
      const next = data.bubblesDoc ?? data.bubbles_doc
      if (res.ok && isReadableConceptBubblesDoc(next)) {
        const readyDoc = fillMissingConceptBubblesFields(next)
        userEditedRef.current = true
        hasSavedFirstRoomRef.current = true
        clearCachedEmptyOutlineInBrowser(projectId)
        setDoc(readyDoc)
        setHouseAnchorFt(computeBubbleDocHouseCenterFt(readyDoc))
        setSeededFrom('catalog')
        setConceptPlan(null)
        setServerRefusals([])
        setChanges([])
        setCatalogOpen(false)
        setStatusNotice({ tone: 'green', text: `Loaded catalog plan "${slug}" as editable layout bubbles.` })
      } else {
        setStatusNotice({ tone: 'red', text: data.error || `Could not load catalog plan ${slug}.` })
      }
    } catch {
      setStatusNotice({ tone: 'red', text: `Network error loading catalog plan ${slug}.` })
    } finally {
      setLoadingCatalogSlug(null)
    }
  }

  const handleSaveDraft = async () => {
    if (!projectId) return
    const hasAnyRoom = doc.bubbles.length > 0 || doc.unplaced_baths.length > 0
    if (!hasAnyRoom) {
      // Point 6: Keep empty outline in browser until the first room is added
      cacheEmptyOutlineInBrowser(projectId, doc)
      setStatusNotice({
        tone: 'amber',
        text: 'Empty outline kept in browser — draft saves to the server once your first room is added.',
      })
      return
    }
    setBusyAction('save')
    setStatusNotice(null)
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/concept-bubbles`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bubblesDoc: doc }),
      })
      const data = (await res.json()) as { ok?: boolean; error?: string; code?: string; refusals?: BubbleRefusal[] }
      if (!res.ok || !data.ok) {
        const refs = Array.isArray(data.refusals) && data.refusals.length > 0
          ? data.refusals
          : [{ code: data.code || 'save_failed', message: data.error || 'Failed to save bubbles draft.' }]
        setServerRefusals(refs)
        setStatusNotice({ tone: 'red', text: refs[0].message })
      } else {
        hasSavedFirstRoomRef.current = true
        clearCachedEmptyOutlineInBrowser(projectId)
        setSeededFrom('bubbles')
        setStatusNotice({ tone: 'green', text: 'Bubbles draft saved.' })
      }
    } catch {
      setStatusNotice({ tone: 'red', text: 'Could not reach server to save draft.' })
    } finally {
      setBusyAction(null)
    }
  }

  const pollJob = useCallback(
    (
      jobId: string,
      initialAttempts: number,
      fallbackSheet?: { version: string; sheetFile: string },
      initialSheetUpdatedAt?: number,
    ) => {
      if (!projectId) {
        setBusyAction(null)
        setRenderJobStatus(null)
        return
      }
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current)
      const myRunId = ++pollRunIdRef.current
      pollConceptRenderJob({
        projectId,
        jobId,
        fallbackSheet,
        initialSheetUpdatedAt: initialSheetUpdatedAt ?? lastSheetStampRef.current,
        maxAttempts: initialAttempts,
        minWaitMs: RENDER_POLL_MIN_WAIT_MS,
        intervalMs: RENDER_POLL_INTERVAL_MS,
        isCancelled: () => unmountedRef.current || pollRunIdRef.current !== myRunId,
        scheduleNext: (fn, ms) => {
          pollTimerRef.current = setTimeout(fn, ms)
        },
        onProgress: ({ status, readyCount, version }) => {
          setRenderJobStatus(status)
          const notice = {
            tone: 'amber' as const,
            text: formatConceptMakingNotice(version, status, readyCount),
          }
          setStatusNotice(notice)
          onRenderJobNotice?.(notice)
          onRenderJobState?.({ phase: 'running', version, status, readyCount })
        },
        onDone: ({ version: doneVersion, sheetFile: doneSheetFile, sheetUpdatedAt: doneStamp, rendersCount }) => {
          const nextStamp = nextConceptSheetStamp(doneStamp, lastSheetStampRef.current)
          lastSheetStampRef.current = nextStamp
          setBusyAction(null)
          setRenderJobStatus(null)
          const notice = {
            tone: 'green' as const,
            text: `Photorealistic renders & section finished (${rendersCount} views live on Concept Sheet).`,
          }
          setStatusNotice(notice)
          onRenderJobNotice?.(notice)
          onRenderJobState?.({ phase: 'idle' })
          onConceptPacked?.({
            version: doneVersion,
            sheetFile: doneSheetFile,
            sheetUpdatedAt: nextStamp,
            phase2Done: true,
          })
        },
        onFailed: (errorText, failInfo) => {
          setBusyAction(null)
          setRenderJobStatus(null)
          const notice = { tone: 'red' as const, text: errorText }
          setStatusNotice(notice)
          onRenderJobNotice?.(notice)
          onRenderJobState?.({ phase: 'failed', version: failInfo.version, error: errorText })
        },
        onTimeout: () => {
          setBusyAction(null)
          setRenderJobStatus(null)
          const notice = {
            tone: 'amber' as const,
            text: 'Concept is still being made after 30 minutes — check Concept Sheet shortly.',
          }
          setStatusNotice(notice)
          onRenderJobNotice?.(notice)
          onRenderJobState?.({ phase: 'idle' })
        },
      })
    },
    [projectId, onConceptPacked, onRenderJobNotice, onRenderJobState],
  )

  const runMake = async (renderLive: boolean, supersedeApproved = false) => {
    if (!projectId) return
    const readiness = evaluateConceptReadiness(doc, combinedRefusals)
    if (!readiness.ready) {
      const firstMissing = readiness.items.find((it) => !it.ok)
      if (firstMissing) {
        setStatusNotice({ tone: 'amber', text: firstMissing.label })
      }
      return
    }
    setBusyAction(renderLive ? 'make' : 'update')
    setPendingSupersedeAction(null)
    setStatusNotice(null)
    setServerRefusals([])
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/concept-bubbles/make`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bubblesDoc: doc, renderLive, supersedeApproved }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        status?: string
        version?: string
        sheetFile?: string
        sheet_file?: string
        sheetUpdatedAt?: number
        sheet_updated_at?: number
        updatedRoom?: { sheetUpdatedAt?: number }
        changes?: CompileChangeEntry[]
        renderJobId?: string | null
        render_job_id?: string | null
        conceptPlan?: ConceptPlanPreview | null
        concept_plan?: ConceptPlanPreview | null
        bubblesDoc?: ConceptBubblesDocV1 | null
        bubbles_doc?: ConceptBubblesDocV1 | null
        error?: string
        code?: string
        refusals?: BubbleRefusal[]
      }
      if (!res.ok || !data.ok) {
        const msg = data.error || 'Plan update refused.'
        const isApprovedRefusal =
          res.status === 423 &&
          !supersedeApproved &&
          (data.status === 'approved' || data.code === 'room_approved' || /approved/i.test(msg))
        if (isApprovedRefusal) {
          setPendingSupersedeAction({ renderLive })
        }
        const refs =
          Array.isArray(data.refusals) && data.refusals.length > 0
            ? data.refusals
            : [{ code: data.code || 'make_refused', message: msg }]
        setServerRefusals(refs)
        setStatusNotice({ tone: 'red', text: refs[0].message })
        setBusyAction(null)
        return
      }
      const ver = data.version || 'v1'
      const sFile = data.sheetFile || data.sheet_file || ''
      const nextChanges = Array.isArray(data.changes) ? data.changes : []
      const nextPlan = data.conceptPlan ?? data.concept_plan ?? null
      const refreshedDoc = data.bubblesDoc ?? data.bubbles_doc
      if (isReadableConceptBubblesDoc(refreshedDoc)) setDoc(fillMissingConceptBubblesFields(refreshedDoc))
      if (nextPlan) setConceptPlan(nextPlan)
      setChanges(nextChanges)
      setLastVersion(ver)
      const p1Stamp = nextConceptSheetStamp(
        data.updatedRoom?.sheetUpdatedAt ?? data.sheetUpdatedAt ?? data.sheet_updated_at,
        lastSheetStampRef.current,
      )
      lastSheetStampRef.current = p1Stamp
      const jobId = data.renderJobId ?? data.render_job_id ?? null
      /* hallway1 D1': when the render job runs, the phase-1 sheet is NEVER handed to the sheet
         place — the loading state stands there until the job ends. "Update Plan" (no renders)
         keeps its sheet as its result, as today. */
      const willRunRenderJob = Boolean(renderLive && jobId)
      if (sFile && !willRunRenderJob) {
        onConceptPacked?.({ version: ver, sheetFile: sFile, sheetUpdatedAt: p1Stamp })
      }

      if (willRunRenderJob) {
        const notice = {
          tone: 'amber' as const,
          text: `Squared plan ${ver} packed (${nextChanges.length} room updates). ${formatConceptMakingNotice(ver, 'running', 0)}`,
        }
        setStatusNotice(notice)
        if (onStartRenderJobPoll) {
          setBusyAction(null)
          setRenderJobStatus(null)
          onStartRenderJobPoll({
            jobId: jobId as string,
            version: ver,
            draftSheetFile: sFile,
            initialSheetUpdatedAt: p1Stamp,
            changesCount: nextChanges.length,
          })
        } else {
          setBusyAction('poll')
          setRenderJobStatus('running')
          onRenderJobState?.({ phase: 'running', version: ver, status: 'running', readyCount: 0 })
          onRenderJobNotice?.(notice)
          pollJob(jobId as string, MAX_RENDER_POLL_ATTEMPTS, { version: ver, sheetFile: sFile }, p1Stamp)
        }
      } else {
        setBusyAction(null)
        onRenderJobNotice?.(null)
        setStatusNotice({
          tone: 'green',
          text: `Plan ${ver} updated (${nextChanges.length} room updates, 7/7 checks passed).`,
        })
      }
    } catch {
      setBusyAction(null)
      setStatusNotice({ tone: 'red', text: 'Could not reach server to compile concept plan.' })
    }
  }

  const handleAddExtraBubble = (item: PaletteRoomChip) => {
    const seq = nextSeqRef.current++
    const hb = polygonBounds(doc.outlines.house.polygon_ft) || { minX: 0, minY: 0, maxX: 60, maxY: 40 }
    const cx = snapHalfFt((hb.minX + hb.maxX) * 0.5 + ((seq % 3) - 1) * 6)
    const cy = snapHalfFt((hb.minY + hb.maxY) * 0.5 + ((seq % 2) * 5))
    const dropped = dropPaletteRoomOnMap(doc, item, [cx, cy], activeStorey, seq)
    if (!dropped.ok) {
      setStatusNotice({ tone: 'red', text: dropped.message })
      return
    }
    setStatusNotice(null)
    updateDocFromUser(dropped.doc)
  }

  const handleAddPatioLabel = (side: CardinalSide) => {
    const seq = nextSeqRef.current++
    const newPatio: PatioOutlineItem = {
      id: `patio_${side.toLowerCase()}_${seq}`,
      name: `${side} Covered Patio`,
      side,
      label_xy_ft: [24, 24],
      mode: 'auto',
      polygon_ft: null,
      roof_type: 'shed',
      pitch_in_12: 3.0,
      plate_height_ft: 10.0,
    }
    updateDocFromUser(
      mergeAdjustedOutlines({
        ...doc,
        outlines: { ...doc.outlines, patios: [...doc.outlines.patios, newPatio] },
      }),
    )
  }

  const showAddressGate = effectiveHasAddress !== true || Boolean(lookupFailedMessage)

  const content = showAddressGate ? (
    <section
      className="lg:col-span-2 flex flex-col gap-2 min-w-0 lg:min-h-0"
      data-testid="concept-bubbles-center-stage"
    >
      {headerToolbar}
      {effectiveHasAddress === null && !lookupFailedMessage ? (
        <div
          className="flex-1 min-h-[420px] flex items-center justify-center rounded-xl border border-bh-border bg-bh-card p-6 text-xs text-slate-400"
          data-testid="concept-address-checking"
        >
          Checking lot address…
        </div>
      ) : (
        <ConceptAddressStep
          projectId={projectId}
          initialAddress={partialAddress}
          savedAddress={savedAddress}
          lookupFailedMessage={lookupFailedMessage}
          busy={lookupBusy}
          onLookupLot={(addr) => performLotLookup(addr, true)}
          onTryLookupAgain={() => {
            const target = savedAddress ?? (partialAddress as LotAddressFields | null)
            if (target) return performLotLookup(target, false)
          }}
          onContinueWithoutLotLines={handleContinueWithoutLotLines}
        />
      )}
    </section>
  ) : (
    <>
      <section className="flex flex-col gap-2 min-w-0 lg:min-h-0" data-testid="concept-bubbles-center-stage">
        {headerToolbar}

        <BasicsStrip
          basics={doc.basics}
          unplacedBaths={doc.unplaced_baths}
          seededFrom={seededFrom}
          catalogOpen={catalogOpen}
          disabled={locked}
          onTapBasics={(patch: Partial<BubbleBasics>) => updateDocFromUser(applyBasicsTap(doc, patch))}
          onResetMichaelStarter={() => {
            const resetDoc = seedMichaelStarter(doc.basics, doc.directions, {
              storeys: doc.brief.storeys,
              frame: doc.brief.frame,
              seededFrom: 'starter',
            })
            setHouseAnchorFt(computeBubbleDocHouseCenterFt(resetDoc))
            updateDocFromUser(resetDoc)
          }}
          onToggleCatalog={() => setCatalogOpen((o) => !o)}
          onPlaceBath={(bathId) => updateDocFromUser(placeUnplacedBath(doc, bathId))}
          onPlaceAllBaths={() => {
            let cur = doc
            for (const ub of doc.unplaced_baths) cur = placeUnplacedBath(cur, ub.id)
            updateDocFromUser(cur)
          }}
        />

        <CatalogStartPicker
          open={catalogOpen}
          loadingSlug={loadingCatalogSlug}
          activeSlug={doc.source.catalog_slug}
          onClose={() => setCatalogOpen(false)}
          onSelectPlan={(slug) => void handleSelectCatalog(slug)}
        />

        {statusNotice && (
          <div
            data-testid="bubbles-status-notice"
            className={`rounded-lg border px-3 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
              statusNotice.tone === 'green'
                ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-200'
                : statusNotice.tone === 'amber'
                  ? 'border-amber-600/60 bg-amber-950/40 text-amber-200'
                  : 'border-rose-600/70 bg-rose-950/50 text-rose-200'
            }`}
          >
            <span>{statusNotice.text}</span>
            {pendingSupersedeAction && !locked && (
              <button
                type="button"
                data-testid="btn-confirm-supersede-approved"
                onClick={() => void runMake(pendingSupersedeAction.renderLive, true)}
                className="rounded border border-amber-400/70 bg-amber-950/80 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-900"
              >
                Replace Approved Page
              </button>
            )}
          </div>
        )}

        <BubbleCanvasEditor
          doc={doc}
          activeStorey={activeStorey}
          splitStoreys={splitStoreys}
          conceptPlan={conceptPlan}
          siteBootstrap={siteBootstrap}
          hasSavedSitePlan={hasSavedSitePlan}
          houseAnchorFt={houseAnchorFt}
          defaultShowLot={defaultShowLot}
          refusals={combinedRefusals}
          locked={locked}
          hallwayToolActive={hallwayToolActive}
          draggingPaletteChip={draggingPaletteChip}
          onHallwayDrawn={(res) => {
            setHallwayToolActive(false)
            if (!res.ok && res.message) {
              setStatusNotice({ tone: 'red', text: res.message })
            } else {
              setStatusNotice(null)
            }
          }}
          onPaletteRoomDropped={(res) => {
            setDraggingPaletteChip(null)
            if (!res.ok && res.message) {
              setStatusNotice({ tone: 'red', text: res.message })
            } else {
              setStatusNotice(null)
            }
          }}
          onChangeStorey={(st, split = false) => {
            setActiveStorey(st)
            setSplitStoreys(split)
          }}
          onToggleTwoStoreys={(st) => {
            updateDocFromUser(setStoreysCount(doc, st))
            if (st === 2) setActiveStorey('L2')
          }}
          onUpdateDoc={updateDocFromUser}
        />
      </section>

      <div className="flex flex-col gap-2 min-h-0">
        <div className="rounded-xl border border-bh-border bg-bh-card p-2.5 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[10px] uppercase tracking-[0.18em] text-slate-400 font-semibold">
            Lot &amp; Site (A100.2)
          </span>
          <button
            type="button"
            onClick={() => onOpenSitePlan?.()}
            data-testid="btn-concept-site-plan"
            className="btn-secondary-sm border-gold/60 text-gold-light hover:border-gold font-semibold"
          >
            Site plan
          </button>
        </div>
        <BubblePaletteAndBrief
          doc={doc}
          activeStorey={activeStorey}
          busyAction={busyAction ?? (renderJobState?.phase === 'running' ? 'poll' : null)}
          renderJobStatus={
            renderJobStatus ?? (renderJobState?.phase === 'running' ? (renderJobState.status ?? 'running') : null)
          }
          refusals={combinedRefusals}
          changes={changes}
          lastVersion={lastVersion}
          locked={locked}
          hallwayToolActive={hallwayToolActive}
          onToggleHallwayTool={() => setHallwayToolActive((v) => !v)}
          onStartPaletteDrag={(chip) => {
            setHallwayToolActive(false)
            setDraggingPaletteChip(chip)
          }}
          onEndPaletteDrag={() => setDraggingPaletteChip(null)}
          onUpdateDoc={updateDocFromUser}
          onSetStoreys={(st) => {
            updateDocFromUser(setStoreysCount(doc, st))
            if (st === 1) {
              setActiveStorey('L1')
              setSplitStoreys(false)
            }
          }}
          onAddExtraBubble={handleAddExtraBubble}
          onAddPatioLabel={handleAddPatioLabel}
          onSaveDraft={() => void handleSaveDraft()}
          onUpdatePlan={() => void runMake(false)}
          onMakeConceptAndRenders={() => void runMake(true)}
        />
      </div>
    </>
  )

  if (hidden) {
    return (
      <div className="hidden" aria-hidden="true" data-testid="concept-bubbles-hidden-poller">
        {content}
      </div>
    )
  }
  return content
}

export const SYNTH_DRAFT_CONCEPT_ENTRY = {
  id: 'CONCEPT',
  code: 'CONCEPT',
  name: 'House Concept & Massing',
  category: 'Concept',
  level: 'All Levels',
  sheetFile: '',
  baselineFile: '',
  engine: 'concept_bubbles/1',
  status: 'draft' as const,
  editableSpec: {},
  transcripts: [],
  shellAndNotes: { dimensions: 'Draft Layout Bubbles', revitElements: [], planNotes: [] },
  knowledgeBase: { standardDoc: 'CONCEPT_STAGE.md', rules: [] },
}

export function ConceptStageSwitch({
  activeView,
  hasSheet,
  onSelectView,
}: {
  activeView: 'bubbles' | 'sheet'
  hasSheet: boolean
  onSelectView: (view: 'bubbles' | 'sheet') => void
}) {
  return (
    <div
      className="inline-flex items-center rounded-lg border border-gold/45 bg-bh-black p-0.5"
      data-testid="concept-stage-switch"
    >
      <button
        type="button"
        onClick={() => onSelectView('bubbles')}
        data-testid="switch-layout-bubbles"
        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
          activeView === 'bubbles'
            ? 'bg-gold text-slate-950'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        Layout Bubbles
      </button>
      <button
        type="button"
        disabled={!hasSheet}
        onClick={() => onSelectView('sheet')}
        data-testid="switch-concept-sheet"
        title={hasSheet ? 'View packed Concept Sheet' : 'Click Update Plan first to pack the Concept Sheet'}
        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
          activeView === 'sheet'
            ? 'bg-gold text-slate-950'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        Concept Sheet
      </button>
    </div>
  )
}
