'use client'

/**
 * Design Intent Owned Copy — Interactive Site Map Viewport & Floating HUDs
 * Derived on 2026-12-22 from static/index.html viewport HUDs (sha256: 54af3a0d8edb2d0352a38280c39ded237fd588235c9c20f13c9a25c89dc5d410).
 * Mounts on editor open and tears down on close.
 * See src/lib/site-editor/ORIGIN.json.
 */

import { useEffect, useRef } from 'react'
import { createSiteMap, type SiteMapInstance } from '@/lib/site-editor/site_map.js'
import { createSiteCivil, type SiteCivilInstance } from '@/lib/site-editor/site_civil.js'
import type { StudioStateInstance } from '@/lib/site-editor/studio_state.js'
import type { SiteEditorUiSnapshot } from '@/lib/site-editor/types'

export function SiteMapCanvas({
  studio,
  snapshot,
  studyBanner,
  onEnginesReady,
}: {
  studio: StudioStateInstance
  snapshot: SiteEditorUiSnapshot
  studyBanner?: string | null
  onEnginesReady?: (engines: { map: SiteMapInstance | null; civil: SiteCivilInstance | null }) => void
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const mapboxRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<SiteMapInstance | null>(null)
  const civilInstanceRef = useRef<SiteCivilInstance | null>(null)

  useEffect(() => {
    const mapEng = createSiteMap(studio, {
      viewportEl: viewportRef.current,
      mapboxContainerEl: mapboxRef.current,
      localCanvasEl: canvasRef.current,
      overlayEl: overlayRef.current,
    })
    const civilEng = createSiteCivil(studio, mapEng, {
      viewportEl: viewportRef.current,
      mapboxContainerEl: mapboxRef.current,
      localCanvasEl: canvasRef.current,
      overlayEl: overlayRef.current,
    })
    mapEng.attachCivil(civilEng)
    mapInstanceRef.current = mapEng
    civilInstanceRef.current = civilEng
    mapEng.mount()
    civilEng.mount()
    onEnginesReady?.({ map: mapEng, civil: civilEng })

    return () => {
      onEnginesReady?.({ map: null, civil: null })
      civilEng.destroy()
      mapEng.destroy()
      civilInstanceRef.current = null
      mapInstanceRef.current = null
    }
  }, [studio, onEnginesReady])

  const defaultStudyText =
    'No address on project yet — editing on 2-acre study grid (stamp W×D in the dock anytime; add an address on the Site Info card later to snap satellite & county lines).'

  return (
    <div
      ref={viewportRef}
      className="relative flex-1 min-h-[420px] overflow-hidden rounded-xl border border-bh-border bg-[#0e151f] select-none"
      data-testid="site-editor-viewport"
    >
      {/* Top Viewport Controls */}
      <div className="absolute top-2.5 left-2.5 right-14 z-20 flex flex-wrap items-center gap-2 pointer-events-none">
        <div className="inline-flex rounded-lg border border-bh-border bg-bh-black/90 p-0.5 pointer-events-auto">
          <button
            type="button"
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              snapshot.viewMode === 'cad'
                ? 'bg-gold text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
            onClick={() => studio.setViewMode('cad')}
            data-testid="site-view-cad"
          >
            CAD Grid
          </button>
          <button
            type="button"
            disabled={!snapshot.hasMapboxToken}
            title={
              snapshot.hasMapboxToken
                ? 'Switch to Mapbox satellite & terrain contours'
                : 'Satellite view is not available yet'
            }
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              snapshot.viewMode === 'satellite'
                ? 'bg-gold text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
            onClick={() => studio.setViewMode('satellite')}
            data-testid="site-view-satellite"
          >
            {snapshot.hasMapboxToken ? 'Satellite' : 'Satellite (Unavailable)'}
          </button>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-bh-border bg-bh-black/90 p-0.5 pointer-events-auto">
          <button
            type="button"
            className="rounded px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-bh-card"
            onClick={() => mapInstanceRef.current?.fitToLot()}
            title="Frame the full parcel and house"
            data-testid="site-fit-lot"
          >
            Fit Lot
          </button>
          <button
            type="button"
            className="rounded px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-bh-card"
            onClick={() => mapInstanceRef.current?.zoomBy(0.8)}
            title="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            className="rounded px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-bh-card"
            onClick={() => mapInstanceRef.current?.zoomBy(1.25)}
            title="Zoom out"
          >
            −
          </button>
        </div>

        <button
          type="button"
          className={`pointer-events-auto rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            snapshot.toolMode === 'pick_road'
              ? 'border-yellow-400 bg-yellow-400/20 text-yellow-200'
              : 'border-bh-border bg-bh-black/90 text-slate-200 hover:border-slate-500'
          }`}
          onClick={() => studio.setToolMode(snapshot.toolMode === 'pick_road' ? 'pan' : 'pick_road')}
          data-testid="site-pick-road-btn"
        >
          {snapshot.toolMode === 'pick_road' ? 'Click Road Lot Line…' : 'Pick Road Side on Map'}
        </button>

        {!snapshot.hasAddress && (
          <div
            className="pointer-events-auto rounded-lg border border-amber-500/40 bg-amber-950/85 px-3 py-1 text-[11px] text-amber-200 max-w-2xl"
            data-testid="site-study-lot-banner"
          >
            {studyBanner || defaultStudyText}
          </div>
        )}

        {snapshot.mapFallbackNotice && (
          <div
            className="pointer-events-auto rounded-lg border border-amber-500/40 bg-amber-950/85 px-3 py-1 text-[11px] text-amber-200 max-w-2xl"
            data-testid="site-map-fallback-banner"
          >
            {snapshot.mapFallbackNotice}
          </div>
        )}
      </div>

      {/* Floating Power Line Draw HUD */}
      {snapshot.toolMode === 'draw_power' && (
        <div className="civil-draw-hud" role="toolbar" aria-label="Draw Electric Service Run">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-300">
              {snapshot.electrical.mode === 'overhead' ? 'Overhead Pole Run' : 'Underground Electric Trench'}:{' '}
              {snapshot.electrical.lf} LF ({snapshot.electrical.bendCount} bends)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="btn-secondary-sm"
                onClick={() => civilInstanceRef.current?.undoPowerDrawPoint()}
              >
                ← Undo Pt
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={() => civilInstanceRef.current?.finishPowerDraw()}
              >
                Done
              </button>
              <button
                type="button"
                className="btn-secondary-sm"
                onClick={() => civilInstanceRef.current?.cancelPowerDraw()}
              >
                × Cancel
              </button>
            </div>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Click power pole source first, click intermediate bends or poles, then double-click or press Done at the meter.
          </p>
        </div>
      )}

      {/* Floating Edit Driveway Curves HUD */}
      {snapshot.toolMode === 'edit_driveway' && (
        <div className="civil-draw-hud" role="toolbar" aria-label="Edit Driveway Curves">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-300">
              Bend Driveway: {snapshot.driveway.lf} LF ({snapshot.driveway.bendCount} bends)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="btn-secondary-sm"
                onClick={() => civilInstanceRef.current?.insertDrivewayBendAtSpan(0)}
              >
                + Add Bend
              </button>
              <button
                type="button"
                className="btn-secondary-sm"
                onClick={() => civilInstanceRef.current?.resetDrivewayBends()}
              >
                Reset Curve
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={() => studio.setToolMode('pan')}
              >
                Done
              </button>
            </div>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Drag ROAD ENTRY, APRON, or gold bend handles · click blue + or driveway centerline to add a bend · double-click bend to remove.
          </p>
        </div>
      )}

      {/* Mapbox Satellite Container */}
      <div ref={mapboxRef} className="absolute inset-0 w-full h-full hidden" />

      {/* 2D Engineering CAD Grid Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Unified Draggable Civil & Utility Marker Overlay */}
      <div ref={overlayRef} className="intent-marker-overlay" data-testid="site-marker-overlay" />

      {/* Map Legend */}
      <div className="map-legend">
        <span>
          <i className="swatch" style={{ background: '#e8c468' }} />
          Living
        </span>
        <span>
          <i className="swatch" style={{ background: '#4ade80' }} />
          Porch
        </span>
        <span>
          <i className="swatch" style={{ background: '#5a7d9f' }} />
          Garage
        </span>
        <span>
          <i className="swatch" style={{ background: '#5cc8ff' }} />
          Lot ({snapshot.acreage.toFixed(2)} ac)
        </span>
        <span>
          <i className="swatch" style={{ background: '#facc15' }} />
          Road Edge
        </span>
        <span>
          <i className="swatch" style={{ background: '#fbbf24' }} />
          Setbacks
        </span>
        {snapshot.water.mode === 'well' && (
          <span>
            <i className="swatch" style={{ background: '#38bdf8' }} />
            100&apos; Well Ring
          </span>
        )}
      </div>
    </div>
  )
}
