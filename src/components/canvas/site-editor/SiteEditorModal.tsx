'use client'

/**
 * Design Intent Owned Copy — Seamless Site Editor Modal Over Designer Canvas Room SITE (A100.2)
 * Opens directly with one button ("Edit Site Plan on Map"), zero gate, saves via PUT /api/projects/[id]/site-editor,
 * and hands the newly packed RoomCanvasEntry back to CanvasStudio for instant sheet & inspector update.
 * See src/lib/site-editor/ORIGIN.json.
 */

import { useCallback, useEffect, useState } from 'react'
import { Pill } from '@/components/pill'
import type { RoomCanvasEntry } from '@/lib/canvas/types'
import { createStudioState, type StudioStateInstance } from '@/lib/site-editor/studio_state.js'
import type { SiteCivilInstance } from '@/lib/site-editor/site_civil.js'
import type { SiteMapInstance } from '@/lib/site-editor/site_map.js'
import type { SiteEditorBootstrap, SiteEditorSaveResponse, SiteEditorUiSnapshot, SitePlanV2 } from '@/lib/site-editor/types'
import { SiteMapCanvas } from './SiteMapCanvas'
import { SiteCivilDock } from './SiteCivilDock'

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
  onClose,
  onSaved,
}: {
  projectId: string
  projectLabel?: string
  roomLocked?: boolean
  onClose: () => void
  onSaved: (result: { version?: string; room?: RoomCanvasEntry; checks?: unknown; sitePlan: SitePlanV2 }) => void
}) {
  const [studio] = useState<StudioStateInstance>(() => createStudioState())
  const [reloadNonce, setReloadNonce] = useState(0)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [locked, setLocked] = useState(Boolean(roomLocked))
  const [studyBanner, setStudyBanner] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<SiteEditorUiSnapshot>(() => studio.getUiSnapshot())
  const [civilEngine, setCivilEngine] = useState<SiteCivilInstance | null>(null)

  useEffect(() => {
    const unsub = studio.on(() => {
      setSnapshot(studio.getUiSnapshot())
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
        const json = (await res.json()) as SiteEditorBootstrap & { error?: string }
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
        studio.hydrateFromIntentProject(json)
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
  }, [projectId, roomLocked, studio, reloadNonce])

  const retryLoad = useCallback(() => {
    setLoading(true)
    setLoadError(null)
    setReloadNonce((n) => n + 1)
  }, [])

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
      const json = (await res.json()) as SiteEditorSaveResponse & { updatedRoom?: RoomCanvasEntry; roomVersion?: string }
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
      onSaved({
        version: nextVersion ? String(nextVersion) : undefined,
        room: nextRoom,
        checks: json.checks,
        sitePlan,
      })
      onClose()
    } catch {
      setSaveError('Save failed — engine unreachable.')
      setSaving(false)
    }
  }, [saving, locked, studio, projectId, onSaved, onClose])

  return (
    <div
      className="intent-site-editor fixed inset-0 z-50 flex flex-col bg-bh-black/95 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Site Plan Editor (A100.2)"
      data-testid="site-editor-modal"
    >
      {/* Top Modal Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-bh-border mb-3">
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
        </div>
      </header>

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
            studyBanner={studyBanner}
            onEnginesReady={handleEnginesReady}
          />
          <SiteCivilDock studio={studio} snapshot={snapshot} civil={civilEngine} />
        </div>
      )}
    </div>
  )
}
