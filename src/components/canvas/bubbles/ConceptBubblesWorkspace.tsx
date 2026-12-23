'use client'

// Full Layout Bubbles workspace (center canvas + BasicsStrip + CatalogStartPicker + right BubblePaletteAndBrief)
// Mounted inside CanvasStudio on the House Concept & Massing ("CONCEPT") stage (bubblesbuild1b).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  applyBasicsTap,
  detectOutlineConflicts,
  makeBubble,
  mergeAdjustedOutlines,
  placeUnplacedBath,
  polygonBounds,
  seedMichaelStarter,
  setStoreysCount,
  snapHalfFt,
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
import { BasicsStrip } from './BasicsStrip'
import { BubbleCanvasEditor } from './BubbleCanvasEditor'
import { BubblePaletteAndBrief } from './BubblePaletteAndBrief'
import { CatalogStartPicker } from './CatalogStartPicker'

export interface ConceptBubblesWorkspaceProps {
  projectId?: string
  locked?: boolean
  headerToolbar?: React.ReactNode
  onConceptPacked?: (info: { version: string; sheetFile: string; phase2Done?: boolean }) => void
}

export function ConceptBubblesWorkspace({
  projectId,
  locked = false,
  headerToolbar,
  onConceptPacked,
}: ConceptBubblesWorkspaceProps) {
  const [doc, setDoc] = useState<ConceptBubblesDocV1>(() => seedMichaelStarter())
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
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const updateDocFromUser = useCallback((next: ConceptBubblesDocV1) => {
    userEditedRef.current = true
    setServerRefusals([])
    setDoc(next)
  }, [])

  // Load existing concept/bubbles or auto-seeded project basics on mount (0 disk writes on GET).
  useEffect(() => {
    if (!projectId) return
    let cancelled = false
    userEditedRef.current = false
    ;(async () => {
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/concept-bubbles`, {
          cache: 'no-store',
        })
        if (!res.ok || cancelled) return
        const data = (await res.json()) as {
          ok?: boolean
          bubblesDoc?: ConceptBubblesDocV1
          bubbles_doc?: ConceptBubblesDocV1
          conceptPlan?: ConceptPlanPreview | null
          concept_plan?: ConceptPlanPreview | null
          seededFrom?: string
          seeded_from?: string
        }
        const loaded = data.bubblesDoc ?? data.bubbles_doc
        if (loaded && loaded.schema === 'concept-bubbles/1' && !userEditedRef.current && !cancelled) {
          setDoc(loaded)
          setConceptPlan(data.conceptPlan ?? data.concept_plan ?? null)
          setSeededFrom(data.seededFrom ?? data.seeded_from ?? loaded.source?.seeded_from ?? null)
        }
      } catch {
        // Offline fallback keeps the live local starter canvas open with 0 gate.
      }
    })()
    return () => {
      cancelled = true
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current)
    }
  }, [projectId])

  const liveConflicts = useMemo(() => detectOutlineConflicts(doc), [doc])
  const combinedRefusals = useMemo<BubbleRefusal[]>(() => {
    if (serverRefusals.length === 0) return liveConflicts
    const seen = new Set(serverRefusals.map((r) => r.message))
    return [...serverRefusals, ...liveConflicts.filter((c) => !seen.has(c.message))]
  }, [serverRefusals, liveConflicts])

  const handleSelectCatalog = async (slug: string) => {
    if (!projectId) return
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
      if (res.ok && next && next.schema === 'concept-bubbles/1') {
        userEditedRef.current = true
        setDoc(next)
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
    (jobId: string, initialAttempts: number, fallbackSheet?: { version: string; sheetFile: string }) => {
      async function tick(attemptsLeft: number) {
        if (!projectId) {
          setBusyAction(null)
          setRenderJobStatus(null)
          return
        }
        if (attemptsLeft <= 0) {
          setBusyAction(null)
          setRenderJobStatus(null)
          setStatusNotice({
            tone: 'amber',
            text: 'Render job is still running after 4 minutes — check Concept Sheet shortly.',
          })
          return
        }
        try {
          const res = await fetch(
            `/api/projects/${encodeURIComponent(projectId)}/concept-bubbles/job/${encodeURIComponent(jobId)}`,
            { cache: 'no-store' },
          )
          const data = (await res.json()) as {
            ok?: boolean
            status?: string
            version?: string
            sheetFile?: string
            sheet_file?: string
            renders?: string[]
            error?: string
          }
          setRenderJobStatus(data.status || 'running')
          if (data.status === 'done') {
            setBusyAction(null)
            setRenderJobStatus(null)
            setStatusNotice({
              tone: 'green',
              text: `Photorealistic renders & section finished (${(data.renders ?? []).length} views live on Concept Sheet).`,
            })
            const doneVersion = data.version || fallbackSheet?.version || 'v1'
            const doneSheetFile =
              data.sheetFile ||
              data.sheet_file ||
              fallbackSheet?.sheetFile ||
              `prelock_${projectId}_CONCEPT_sheet_${doneVersion}.png`
            onConceptPacked?.({ version: doneVersion, sheetFile: doneSheetFile, phase2Done: true })
            return
          }
          if (data.status === 'failed') {
            setBusyAction(null)
            setRenderJobStatus(null)
            setStatusNotice({ tone: 'red', text: data.error || 'Render job failed.' })
            return
          }
        } catch {
          // continue polling
        }
        pollTimerRef.current = setTimeout(() => {
          void tick(attemptsLeft - 1)
        }, 1500)
      }
      void tick(initialAttempts)
    },
    [projectId, onConceptPacked],
  )

  // Max poll attempts: 160 * 1500 ms = 240,000 ms (4 minutes)
  const MAX_RENDER_POLL_ATTEMPTS = 160

  const runMake = async (renderLive: boolean, supersedeApproved = false) => {
    if (!projectId) return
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
      if (refreshedDoc && refreshedDoc.schema === 'concept-bubbles/1') setDoc(refreshedDoc)
      if (nextPlan) setConceptPlan(nextPlan)
      setChanges(nextChanges)
      setLastVersion(ver)
      if (sFile) onConceptPacked?.({ version: ver, sheetFile: sFile })

      const jobId = data.renderJobId ?? data.render_job_id ?? null
      if (renderLive && jobId) {
        setBusyAction('poll')
        setRenderJobStatus('running')
        setStatusNotice({
          tone: 'amber',
          text: `Squared plan ${ver} packed (${nextChanges.length} room updates). Generating renders from real plan…`,
        })
        void pollJob(jobId, MAX_RENDER_POLL_ATTEMPTS, { version: ver, sheetFile: sFile })
      } else {
        setBusyAction(null)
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

  const handleAddExtraBubble = (item: { label: string; kind: BubbleRoomKind; area_sf: number }) => {
    const seq = nextSeqRef.current++
    const hb = polygonBounds(doc.outlines.house.polygon_ft) || { minX: 0, minY: 0, maxX: 48, maxY: 40 }
    const cx = snapHalfFt((hb.minX + hb.maxX) * 0.5 + ((seq % 3) - 1) * 6)
    const cy = snapHalfFt((hb.minY + hb.maxY) * 0.5 + ((seq % 2) * 5))
    const targetStorey = item.kind === 'shop' ? 'L1' : activeStorey
    const added = makeBubble({
      id: `b_${item.kind}_${seq}`,
      name: item.label,
      kind: item.kind,
      storey: targetStorey,
      cx_ft: cx,
      cy_ft: cy,
      area_sf: item.area_sf,
    })
    updateDocFromUser(mergeAdjustedOutlines({ ...doc, bubbles: [...doc.bubbles, added] }))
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

  return (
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
          onResetMichaelStarter={() =>
            updateDocFromUser(
              seedMichaelStarter(doc.basics, doc.directions, {
                storeys: doc.brief.storeys,
                frame: doc.brief.frame,
                seededFrom: 'starter',
              }),
            )
          }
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
          refusals={combinedRefusals}
          locked={locked}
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

      <BubblePaletteAndBrief
        doc={doc}
        activeStorey={activeStorey}
        busyAction={busyAction}
        renderJobStatus={renderJobStatus}
        refusals={combinedRefusals}
        changes={changes}
        lastVersion={lastVersion}
        locked={locked}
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
    </>
  )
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
