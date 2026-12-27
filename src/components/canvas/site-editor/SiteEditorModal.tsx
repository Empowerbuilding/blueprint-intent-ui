'use client'

/**
 * Design Intent Owned Copy — Seamless Site Editor Modal Over Designer Canvas Room SITE (A100.2)
 * Opens directly with one button ("Edit Site Plan on Map" or "Site plan"), zero gate,
 * looks up the lot once when a full address is on file and no lot has been pulled yet,
 * saves via PUT /api/projects/[id]/site-editor, and hands the newly packed RoomCanvasEntry
 * back to CanvasStudio for instant sheet & inspector update.
 * See src/lib/site-editor/ORIGIN.json.
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Pill } from '@/components/pill'
import type { RoomCanvasEntry } from '@/lib/canvas/types'
import { createStudioState, type StudioStateInstance } from '@/lib/site-editor/studio_state.js'
import type { SiteCivilInstance } from '@/lib/site-editor/site_civil.js'
import type { SiteMapInstance } from '@/lib/site-editor/site_map.js'
import type {
  SiteEditorBootstrap,
  SiteEditorSaveResponse,
  SiteEditorUiSnapshot,
  SitePlanV2,
} from '@/lib/site-editor/types'
import { SiteMapCanvas } from './SiteMapCanvas'
import { SiteCivilDock } from './SiteCivilDock'

export const SITE_EDITOR_NEXT_STEP_TEXT = 'Place the lot and the house, then press Save.'
export const SITE_EDITOR_SAVED_TEXT = 'Site plan saved.'
export const SITE_EDITOR_ADD_ADDRESS_TEXT =
  'Add the lot address on the Site information card to see your lot'

type RawSiteAddress = {
  street?: unknown
  city?: unknown
  state?: unknown
  zip?: unknown
  formatted?: unknown
}

type CachedLotLookup =
  | { ok: true; bootstrapPatch: Record<string, unknown> }
  | { ok: false; message: string }

const SESSION_LOOKUP_PREFIX = 'intent_site_lookup:'
const lotLookupCache = new Map<string, CachedLotLookup>()

export function clearSiteLotLookupCache(): void {
  lotLookupCache.clear()
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const keysToRemove: string[] = []
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const k = window.sessionStorage.key(i)
        if (k && k.startsWith(SESSION_LOOKUP_PREFIX)) keysToRemove.push(k)
      }
      for (const k of keysToRemove) window.sessionStorage.removeItem(k)
    }
  } catch {
    // ignore storage restriction
  }
}

export function clearProjectLotLookupCache(projectId: string): void {
  const prefix = `${projectId}::`
  for (const k of Array.from(lotLookupCache.keys())) {
    if (k.startsWith(prefix)) lotLookupCache.delete(k)
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const storagePrefix = SESSION_LOOKUP_PREFIX + prefix
      const keysToRemove: string[] = []
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const k = window.sessionStorage.key(i)
        if (k && k.startsWith(storagePrefix)) keysToRemove.push(k)
      }
      for (const k of keysToRemove) window.sessionStorage.removeItem(k)
    }
  } catch {
    // ignore storage restriction
  }
}

function readSessionLookup(cacheKey: string): CachedLotLookup | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null
    const raw = window.sessionStorage.getItem(SESSION_LOOKUP_PREFIX + cacheKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CachedLotLookup
    if (parsed && typeof parsed === 'object' && parsed.ok === true) {
      return parsed
    }
    window.sessionStorage.removeItem(SESSION_LOOKUP_PREFIX + cacheKey)
  } catch {
    // ignore storage restriction
  }
  return null
}

function writeSessionLookup(cacheKey: string, value: CachedLotLookup): void {
  if (!value.ok) return
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return
    window.sessionStorage.setItem(SESSION_LOOKUP_PREFIX + cacheKey, JSON.stringify(value))
  } catch {
    // ignore storage restriction
  }
}

function extractAddressRecord(source: unknown): {
  present: boolean
  street: string
  city: string
  state: string
  zip: string
  formatted: string
} {
  if (!source || typeof source !== 'object') {
    return { present: false, street: '', city: '', state: '', zip: '', formatted: '' }
  }
  const rec = source as { site_info?: unknown; address?: unknown }
  const infoObj =
    rec.site_info && typeof rec.site_info === 'object'
      ? (rec.site_info as { address?: unknown })
      : rec
  if (!infoObj.address || typeof infoObj.address !== 'object' || Array.isArray(infoObj.address)) {
    return { present: false, street: '', city: '', state: '', zip: '', formatted: '' }
  }
  const addr = infoObj.address as RawSiteAddress
  const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const street = clean(addr.street)
  const city = clean(addr.city)
  const state = clean(addr.state)
  const zip = clean(addr.zip)
  const stateZip = [state, zip].filter(Boolean).join(' ')
  const locality = [city, stateZip].filter(Boolean).join(', ')
  const formatted = clean(addr.formatted) || [street, locality].filter(Boolean).join(', ')
  return { present: true, street, city, state, zip, formatted }
}

function buildLookupCacheKey(
  projectId: string,
  addr: { street: string; city: string; state: string; zip: string },
): string {
  return `${projectId}::${addr.street.toLowerCase()}|${addr.city.toLowerCase()}|${addr.state.toLowerCase()}|${addr.zip.toLowerCase()}`
}

function mergeRepullBootstrap(
  base: SiteEditorBootstrap,
  patch: Record<string, unknown>,
): SiteEditorBootstrap {
  const repullPlan =
    patch.site_plan && typeof patch.site_plan === 'object' && !Array.isArray(patch.site_plan)
      ? (patch.site_plan as Record<string, unknown>)
      : null
  const repullParcelPull =
    patch.parcel_pull && typeof patch.parcel_pull === 'object' && !Array.isArray(patch.parcel_pull)
      ? (patch.parcel_pull as Record<string, unknown>)
      : null
  const pulledParcel =
    repullParcelPull &&
    typeof repullParcelPull.parcel === 'object' &&
    repullParcelPull.parcel !== null &&
    !Array.isArray(repullParcelPull.parcel)
      ? (repullParcelPull.parcel as Record<string, unknown>)
      : repullParcelPull && Array.isArray(repullParcelPull.vertices_ft)
        ? repullParcelPull
        : null

  let nextSitePlan: SiteEditorBootstrap['site_plan'] = (repullPlan as SiteEditorBootstrap['site_plan']) ?? base.site_plan
  if (!repullPlan && pulledParcel) {
    const prevPlan =
      base.site_plan && typeof base.site_plan === 'object'
        ? (base.site_plan as Record<string, unknown>)
        : {}
    const prevParcel =
      prevPlan.parcel && typeof prevPlan.parcel === 'object'
        ? (prevPlan.parcel as Record<string, unknown>)
        : {}
    const nextOrigin =
      (Array.isArray(pulledParcel.origin_latlng) ? pulledParcel.origin_latlng : null) ??
      (repullParcelPull && Array.isArray(repullParcelPull.origin_latlng)
        ? repullParcelPull.origin_latlng
        : null) ??
      prevParcel.origin_latlng
    nextSitePlan = {
      ...prevPlan,
      source: String(pulledParcel.source ?? repullParcelPull?.source ?? 'realie'),
      parcel: {
        ...prevParcel,
        ...pulledParcel,
        ...(nextOrigin ? { origin_latlng: nextOrigin } : {}),
        origin_synthetic: false,
      },
    } as unknown as SiteEditorBootstrap['site_plan']
  }

  return {
    ...base,
    ...patch,
    ok: true,
    has_address: true,
    banner: null,
    mapbox_token:
      typeof patch.mapbox_token === 'string' && patch.mapbox_token
        ? patch.mapbox_token
        : (base.mapbox_token ?? null),
    locks_status: patch.locks_status !== undefined ? (patch.locks_status as SiteEditorBootstrap['locks_status']) : base.locks_status,
    site_plan: nextSitePlan,
  }
}

function isLockedStatus(locksStatus: unknown, roomLockedProp?: boolean): boolean {
  if (roomLockedProp) return true
  if (typeof locksStatus === 'string') {
    const s = locksStatus.trim().toLowerCase()
    return s === 'frozen' || s === 'approved' || s === 'locked'
  }
  if (locksStatus && typeof locksStatus === 'object') {
    const rec = locksStatus as { status?: unknown; locked?: unknown; SITE?: unknown }
    if (rec.locked === true) return true
    if (typeof rec.status === 'string') {
      const s = rec.status.trim().toLowerCase()
      if (s === 'frozen' || s === 'approved' || s === 'locked') return true
    }
    if (rec.SITE) return isLockedStatus(rec.SITE, false)
  }
  return false
}

export function SiteEditorModal({
  projectId,
  projectLabel,
  roomLocked,
  hasSavedSitePlan = false,
  onClose,
  onSaved,
}: {
  projectId: string
  projectLabel?: string
  roomLocked?: boolean
  hasSavedSitePlan?: boolean
  onClose: () => void
  onSaved: (result: { version?: string; room?: RoomCanvasEntry; checks?: unknown; sitePlan: SitePlanV2 }) => void
}) {
  const [studio] = useState<StudioStateInstance>(() => createStudioState())
  const [reloadNonce, setReloadNonce] = useState(0)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedNotice, setSavedNotice] = useState(false)
  const [locked, setLocked] = useState(Boolean(roomLocked))
  const [studyBanner, setStudyBanner] = useState<string | null>(null)
  const [missingAddressNotice, setMissingAddressNotice] = useState(false)
  const [lookupFailedNotice, setLookupFailedNotice] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<SiteEditorUiSnapshot>(() => studio.getUiSnapshot())
  const [civilEngine, setCivilEngine] = useState<SiteCivilInstance | null>(null)

  useEffect(() => {
    const unsub = studio.on((evt?: string) => {
      setSnapshot(studio.getUiSnapshot())
      if (
        evt === 'parcel:changed' ||
        evt === 'house:changed' ||
        evt === 'setbacks:changed' ||
        evt === 'road:changed' ||
        evt === 'civil:changed'
      ) {
        setSavedNotice(false)
      }
    })
    return () => {
      unsub()
    }
  }, [studio])

  useEffect(() => {
    return () => {
      studio.destroy()
    }
  }, [studio])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/site-editor`, {
          cache: 'no-store',
        })
        const json = (await res.json()) as SiteEditorBootstrap & { error?: string; site_info?: unknown }
        if (cancelled) return
        if (!res.ok || !json.ok) {
          setLoadError(json?.error || `Could not load site plan (${res.status}).`)
          setLoading(false)
          return
        }
        setLoadError(null)
        setLocked(isLockedStatus(json.locks_status, roomLocked))
        const rawBanner = json.banner ?? json.study_banner
        setStudyBanner(typeof rawBanner === 'string' ? rawBanner : null)

        let effectiveBootstrap: SiteEditorBootstrap = json
        const alreadyHasLot = Boolean(hasSavedSitePlan || json.has_address || json.parcel_pull)

        if (!alreadyHasLot) {
          let addrInfo = extractAddressRecord(json.site_info ? { site_info: json.site_info } : null)
          try {
            const siRes = await fetch(`/api/projects/${encodeURIComponent(projectId)}/site-info`, {
              cache: 'no-store',
            })
            if (siRes.ok) {
              const siJson = await siRes.json()
              const parsed = extractAddressRecord(siJson)
              if (parsed.present) addrInfo = parsed
            }
          } catch {
            // keep fallback addrInfo if site-info endpoint is unavailable
          }
          if (cancelled) return

          if (addrInfo.present) {
            const isComplete = Boolean(
              addrInfo.street && addrInfo.city && addrInfo.state && addrInfo.zip,
            )
            if (!isComplete) {
              setMissingAddressNotice(true)
              setLookupFailedNotice(null)
            } else {
              setMissingAddressNotice(false)
              const cacheKey = buildLookupCacheKey(projectId, addrInfo)
              const cached = lotLookupCache.get(cacheKey) ?? readSessionLookup(cacheKey)
              if (cached) {
                lotLookupCache.set(cacheKey, cached)
                if (cached.ok) {
                  effectiveBootstrap = mergeRepullBootstrap(json, cached.bootstrapPatch)
                  setLookupFailedNotice(null)
                } else {
                  setLookupFailedNotice(cached.message)
                }
              } else {
                try {
                  const repullRes = await fetch(
                    `/api/projects/${encodeURIComponent(projectId)}/site-editor/repull`,
                    {
                      method: 'POST',
                      headers: { 'content-type': 'application/json' },
                      body: JSON.stringify({
                        address: {
                          street: addrInfo.street,
                          city: addrInfo.city,
                          state: addrInfo.state,
                          zip: addrInfo.zip,
                        },
                      }),
                    },
                  )
                  const repullJson = (await repullRes.json().catch(() => null)) as
                    | (Record<string, unknown> & { ok?: boolean; error?: string })
                    | null
                  if (cancelled) return
                  if (repullRes.ok && repullJson?.ok) {
                    const entry: CachedLotLookup = { ok: true, bootstrapPatch: repullJson }
                    lotLookupCache.set(cacheKey, entry)
                    writeSessionLookup(cacheKey, entry)
                    effectiveBootstrap = mergeRepullBootstrap(json, repullJson)
                    setLookupFailedNotice(null)
                  } else {
                    const serverError =
                      typeof repullJson?.error === 'string' && repullJson.error.trim()
                        ? repullJson.error.trim()
                        : null
                    const failMsg =
                      serverError ??
                      `The lot was not found for ${addrInfo.formatted} — you can draw it on the study grid.`
                    const entry: CachedLotLookup = { ok: false, message: failMsg }
                    lotLookupCache.set(cacheKey, entry)
                    setLookupFailedNotice(failMsg)
                  }
                } catch {
                  if (cancelled) return
                  const failMsg = `The lot was not found for ${addrInfo.formatted} — you can draw it on the study grid.`
                  const entry: CachedLotLookup = { ok: false, message: failMsg }
                  lotLookupCache.set(cacheKey, entry)
                  setLookupFailedNotice(failMsg)
                }
              }
            }
          } else {
            setMissingAddressNotice(false)
            setLookupFailedNotice(null)
          }
        } else {
          setMissingAddressNotice(false)
          setLookupFailedNotice(null)
        }

        studio.hydrateFromIntentProject(effectiveBootstrap)
        setSnapshot(studio.getUiSnapshot())
        setLoading(false)
      } catch {
        if (cancelled) return
        setLoadError('Could not reach the site plan service.')
        setLoading(false)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [projectId, roomLocked, hasSavedSitePlan, studio, reloadNonce])

  const retryLoad = useCallback(() => {
    setLoading(true)
    setLoadError(null)
    setReloadNonce((n) => n + 1)
  }, [])

  const retryLookup = useCallback(() => {
    clearProjectLotLookupCache(projectId)
    setLookupFailedNotice(null)
    setLoading(true)
    setLoadError(null)
    setReloadNonce((n) => n + 1)
  }, [projectId])

  const handleEnginesReady = useCallback(
    (engines: { map: SiteMapInstance | null; civil: SiteCivilInstance | null }) => {
      setCivilEngine(engines.civil)
    },
    [],
  )

  const handleRevertAndClose = useCallback(() => {
    studio.revertToBootstrap()
    onClose()
  }, [studio, onClose])

  const handleSave = useCallback(async () => {
    if (saving || locked) return
    setSaving(true)
    setSaveError(null)
    try {
      const sitePlan = studio.exportToIntentSitePlan()
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/site-editor`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sitePlan }),
      })
      const json = (await res.json()) as SiteEditorSaveResponse & {
        updatedRoom?: RoomCanvasEntry
        roomVersion?: string
      }
      if (!res.ok || !json.ok) {
        if (res.status === 423 || json.code === 'room_frozen') {
          setLocked(true)
          setSaveError('A100.2 is freeze-locked. Close the editor and unlock SITE on the canvas before saving.')
        } else {
          setSaveError(json?.error || `Could not save site plan (${res.status}).`)
        }
        setSaving(false)
        return
      }
      const nextRoom = json.room ?? json.updatedRoom
      const nextVersion = json.version ?? json.roomVersion ?? nextRoom?.roomVersion
      setSaving(false)
      setSavedNotice(true)
      onSaved({
        version: nextVersion ? String(nextVersion) : undefined,
        room: nextRoom,
        checks: json.checks,
        sitePlan,
      })
    } catch {
      setSaveError('Save failed — engine unreachable.')
      setSaving(false)
    }
  }, [saving, locked, studio, projectId, onSaved])

  const effectiveStudyBanner = missingAddressNotice || lookupFailedNotice
    ? '2-acre study grid — stamp W×D in the dock anytime.'
    : studyBanner

  return (
    <div
      className="intent-site-editor lg:col-span-2 min-h-[560px] lg:min-h-0 flex flex-col rounded-xl border border-bh-border bg-bh-card p-3 sm:p-4"
      role="region"
      aria-label="Interactive Site Plan Editor (A100.2)"
      data-testid="site-editor-modal"
    >
      {/* Top Modal Header */}
      <header className="flex flex-col gap-2 pb-3 border-b border-bh-border mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="text-sm font-semibold text-white">Site Plan Editor — A100.2</span>
            {projectLabel && <Pill tone="outline">{projectLabel}</Pill>}
            {!loading && !loadError && (
              <Pill tone={snapshot.hasAddress ? 'green' : 'amber'}>
                {snapshot.hasAddress
                  ? `${snapshot.acreage.toFixed(2)} ac parcel`
                  : `${snapshot.acreage.toFixed(2)} ac study lot`}
              </Pill>
            )}
            {locked && <Pill tone="amber">🔒 Freeze-locked</Pill>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-secondary-sm"
              disabled={saving}
              onClick={handleRevertAndClose}
              data-testid="site-editor-revert"
            >
              Revert Unsaved Edits
            </button>
            <button
              type="button"
              className="btn-primary-sm"
              disabled={loading || Boolean(loadError) || saving || locked}
              onClick={() => void handleSave()}
              data-testid="site-editor-save"
            >
              {saving ? 'Saving & Redrawing A100.2…' : 'Save & Redraw A100.2'}
            </button>
            <button
              type="button"
              className="btn-secondary-sm"
              disabled={saving}
              onClick={onClose}
              data-testid="site-editor-close"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex items-center">
          <span
            className={
              'rounded-md border px-2.5 py-1 text-xs font-medium ' +
              (savedNotice
                ? 'border-emerald-600/60 bg-emerald-950/60 text-emerald-200'
                : 'border-bh-border bg-bh-panel text-slate-200')
            }
            data-testid="site-editor-next-step"
          >
            {savedNotice ? SITE_EDITOR_SAVED_TEXT : SITE_EDITOR_NEXT_STEP_TEXT}
          </span>
        </div>
      </header>

      {!loading && !loadError && missingAddressNotice && (
        <div
          className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/60 px-3 py-2 text-xs text-amber-200"
          data-testid="site-editor-missing-address"
        >
          <span>{SITE_EDITOR_ADD_ADDRESS_TEXT}</span>
          <Link
            href={`/projects/${encodeURIComponent(projectId)}#site-info`}
            className="font-semibold text-gold-light underline hover:text-white"
            data-testid="site-editor-site-info-link"
          >
            Site information card →
          </Link>
        </div>
      )}

      {!loading && !loadError && lookupFailedNotice && (
        <div
          className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/60 px-3 py-2 text-xs text-amber-200"
          data-testid="site-editor-lookup-failed"
        >
          <span>{lookupFailedNotice}</span>
          <button
            type="button"
            className="font-semibold text-gold-light underline hover:text-white"
            onClick={retryLookup}
            data-testid="site-editor-retry-lookup"
          >
            Try lookup again
          </button>
        </div>
      )}

      {locked && (
        <div
          className="mb-2.5 rounded-lg border border-amber-500/40 bg-amber-950/60 px-3 py-2 text-xs text-amber-200"
          data-testid="site-editor-locked-banner"
        >
          🔒 Room SITE (A100.2) is currently freeze-locked. Unlock it on the Designer Canvas before saving changes.
        </div>
      )}

      {saveError && (
        <div
          className="mb-2.5 rounded-lg border border-rose-500/50 bg-rose-950/70 px-3 py-2 text-xs text-rose-200"
          data-testid="site-editor-save-error"
        >
          {saveError}
        </div>
      )}

      {/* Main Editor Body */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center rounded-xl border border-bh-border bg-bh-panel text-sm text-slate-400">
          Loading project lot, house footprint &amp; site utilities…
        </div>
      ) : loadError ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 rounded-xl border border-bh-border bg-bh-panel p-6 text-center">
          <p className="text-sm text-rose-300">{loadError}</p>
          <div className="flex items-center gap-2">
            <button type="button" className="btn-secondary-sm" onClick={retryLoad}>
              Retry
            </button>
            <button type="button" className="btn-secondary-sm" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
          <SiteMapCanvas
            studio={studio}
            snapshot={snapshot}
            studyBanner={effectiveStudyBanner}
            onEnginesReady={handleEnginesReady}
          />
          <SiteCivilDock studio={studio} snapshot={snapshot} civil={civilEngine} />
        </div>
      )}
    </div>
  )
}
