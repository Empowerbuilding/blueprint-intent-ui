'use client'

/**
 * Design Intent Owned Copy — Release 1 Site & Utility Inspector Dock
 * Translated on 2026-12-22 from static/index.html civil/lot dock controls (sha256: 54af3a0d8edb2d0352a38280c39ded237fd588235c9c20f13c9a25c89dc5d410).
 * Release 1 controls only: house drag/rotate/FFE, front/side/rear setbacks, road edge & name,
 * street water vs private well (100' ring), street sewer vs septic, UG/OH electric + pole/bends/meter,
 * street gas vs propane, and curved driveway.
 * See src/lib/site-editor/ORIGIN.json.
 */

import { useState } from 'react'
import type { StudioStateInstance } from '@/lib/site-editor/studio_state.js'
import type { SiteCivilInstance } from '@/lib/site-editor/site_civil.js'
import type {
  DrivewaySurface,
  ElectricalMode,
  GasMode,
  RoadSurface,
  SepticSystemType,
  SewerMode,
  SiteEditorUiSnapshot,
  WaterMode,
} from '@/lib/site-editor/types'

function SegmentedThree<T extends string>({
  value,
  options,
  onChange,
  testIdPrefix,
}: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (val: T) => void
  testIdPrefix: string
}) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-lg border border-bh-border bg-bh-black p-0.5">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          data-testid={`${testIdPrefix}-${opt.value}`}
          onClick={() => onChange(opt.value)}
          className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors ${
            value === opt.value
              ? 'bg-gold text-slate-950'
              : 'text-slate-300 hover:bg-bh-card hover:text-white'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export function SiteCivilDock({
  studio,
  snapshot,
  civil,
}: {
  studio: StudioStateInstance
  snapshot: SiteEditorUiSnapshot
  civil: SiteCivilInstance | null
}) {
  const [lotWDraft, setLotWDraft] = useState<string | null>(null)
  const [lotDDraft, setLotDDraft] = useState<string | null>(null)
  const lotW = lotWDraft ?? String(snapshot.studyLotWidthFt)
  const lotD = lotDDraft ?? String(snapshot.studyLotDepthFt)

  return (
    <aside
      className="w-full lg:w-[360px] shrink-0 flex flex-col gap-3 overflow-y-auto rounded-xl border border-bh-border bg-bh-card p-3.5 max-h-[82vh]"
      aria-label="Site Plan & Utility Controls"
      data-testid="site-civil-dock"
    >
      {/* Quick Non-Blocking Utility Presets */}
      <div className="rounded-lg border border-bh-border bg-bh-black p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Quick Utility Presets
          </span>
          <span className="text-[10px] text-slate-500">{snapshot.acreage.toFixed(2)} ac lot</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            className="btn-secondary-sm text-[11px]"
            onClick={() => studio.applyQuickPreset('city')}
            data-testid="preset-city"
          >
            City / Subdiv
          </button>
          <button
            type="button"
            className="btn-secondary-sm text-[11px]"
            onClick={() => studio.applyQuickPreset('rural')}
            data-testid="preset-rural"
          >
            Rural Acreage
          </button>
          <button
            type="button"
            className="btn-secondary-sm text-[11px]"
            onClick={() => studio.applyQuickPreset('clear')}
            data-testid="preset-clear"
          >
            Clear All
          </button>
        </div>
      </div>

      {/* Study Lot W x D Stamper (when editing on no-address study grid) */}
      {(!snapshot.hasAddress || snapshot.originSynthetic) && (
        <div className="rounded-lg border border-amber-500/35 bg-bh-black p-2.5 space-y-2" data-testid="study-lot-stamper">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-300">
              Study Lot Size (W × D)
            </span>
            <span className="text-[10px] text-slate-400">{snapshot.acreage.toFixed(2)} ac</span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={40}
              max={2500}
              value={lotW}
              onChange={(e) => setLotWDraft(e.target.value)}
              className="w-20 rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100 tabular-nums"
              aria-label="Study lot width in feet"
            />
            <span className="text-xs text-slate-500">×</span>
            <input
              type="number"
              min={40}
              max={2500}
              value={lotD}
              onChange={(e) => setLotDDraft(e.target.value)}
              className="w-20 rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100 tabular-nums"
              aria-label="Study lot depth in feet"
            />
            <span className="text-[11px] text-slate-500">ft</span>
            <button
              type="button"
              className="btn-secondary-sm ml-auto"
              onClick={() => { studio.stampStudyLotDimensions(Number(lotW), Number(lotD)); setLotWDraft(null); setLotDDraft(null) }}
              data-testid="stamp-study-lot-btn"
            >
              Stamp W×D
            </button>
          </div>
        </div>
      )}

      {/* 1. House Placement, Rotation & F.F.E. */}
      <div className="rounded-lg border border-bh-border bg-bh-black p-2.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            House Placement &amp; Pad
          </span>
          <span className="text-[11px] font-mono text-gold-light">
            {Math.round(snapshot.houseWidthFt)}&apos; × {Math.round(snapshot.houseDepthFt)}&apos;
          </span>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="intent-compass-slider" className="text-slate-300">
              Compass Bearing / Turn
            </label>
            <span className="font-mono text-gold-light tabular-nums" data-testid="compass-bearing-readout">
              {Math.round(snapshot.compassBearingDeg)}° (rot {snapshot.houseRotationCcwDeg}°)
            </span>
          </div>
          <input
            id="intent-compass-slider"
            type="range"
            min={0}
            max={359}
            step={1}
            value={Math.round(snapshot.compassBearingDeg)}
            onChange={(e) => studio.setCompassBearingDeg(Number(e.target.value))}
            className="w-full accent-amber-500"
            data-testid="house-rotation-slider"
          />
          <div className="grid grid-cols-5 gap-1 mt-1.5">
            {[-90, -15, 15, 90].map((step) => (
              <button
                key={step}
                type="button"
                className="btn-secondary-sm px-1.5 py-1 text-[10px]"
                onClick={() => studio.setCompassBearingDeg(snapshot.compassBearingDeg + step)}
              >
                {step > 0 ? `+${step}°` : `${step}°`}
              </button>
            ))}
            <button
              type="button"
              className="btn-secondary-sm px-1.5 py-1 text-[10px]"
              onClick={() => studio.centerHouseOnLot()}
              title="Center house on parcel centroid"
            >
              Center
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="block text-[10px] text-slate-400 mb-0.5">Pad East (ft)</span>
            <input
              type="number"
              step={1}
              value={snapshot.houseEastFt}
              onChange={(e) => studio.setHousePositionFt(Number(e.target.value), snapshot.houseNorthFt)}
              className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100 tabular-nums"
              data-testid="house-east-input"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] text-slate-400 mb-0.5">Pad North (ft)</span>
            <input
              type="number"
              step={1}
              value={snapshot.houseNorthFt}
              onChange={(e) => studio.setHousePositionFt(snapshot.houseEastFt, Number(e.target.value))}
              className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100 tabular-nums"
              data-testid="house-north-input"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-bh-border/60">
          <div className="min-w-0">
            <span className="block text-[11px] text-slate-300">Finished Floor (F.F.E.)</span>
            {snapshot.groundElevationFt !== null && (
              <span className="block text-[10px] text-slate-500">
                Natural grade ~{snapshot.groundElevationFt}&apos;
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <input
              type="number"
              step={0.25}
              value={snapshot.ffeDatumFt}
              onChange={(e) => studio.setFfeDatumFt(Number(e.target.value))}
              className="w-24 rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-right text-slate-100 tabular-nums"
              data-testid="ffe-datum-input"
            />
            <span className="text-[11px] text-slate-500">ft</span>
          </div>
        </div>
      </div>

      {/* 2. Front / Side / Rear Setbacks */}
      <div className="rounded-lg border border-bh-border bg-bh-black p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Setbacks (ft)
          </span>
          {snapshot.clearances.breaches.length > 0 ? (
            <span className="text-[10px] font-semibold text-rose-400">
              ⚠ {snapshot.clearances.breaches[0]}
            </span>
          ) : (
            <span className="text-[10px] font-semibold text-emerald-400">✓ Within envelope</span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="block text-[10px] text-slate-400 mb-0.5">Front</span>
            <input
              type="number"
              min={0}
              max={300}
              step={0.5}
              value={snapshot.setbackFrontFt}
              onChange={(e) => studio.setSetbacks({ frontFt: Number(e.target.value) })}
              className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100 tabular-nums"
              data-testid="setback-front-input"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] text-slate-400 mb-0.5">Side</span>
            <input
              type="number"
              min={0}
              max={300}
              step={0.5}
              value={snapshot.setbackSideFt}
              onChange={(e) => studio.setSetbacks({ sideFt: Number(e.target.value) })}
              className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100 tabular-nums"
              data-testid="setback-side-input"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] text-slate-400 mb-0.5">Rear</span>
            <input
              type="number"
              min={0}
              max={300}
              step={0.5}
              value={snapshot.setbackRearFt}
              onChange={(e) => studio.setSetbacks({ rearFt: Number(e.target.value) })}
              className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100 tabular-nums"
              data-testid="setback-rear-input"
            />
          </label>
        </div>
        <div className="grid grid-cols-4 gap-1 text-center text-[10px] pt-0.5">
          <div className="rounded bg-bh-card px-1.5 py-1 text-slate-300">
            N: <span className="font-mono">{snapshot.clearances.northFt ?? '—'}&apos;</span>
          </div>
          <div className="rounded bg-bh-card px-1.5 py-1 text-slate-300">
            S: <span className="font-mono">{snapshot.clearances.southFt ?? '—'}&apos;</span>
          </div>
          <div className="rounded bg-bh-card px-1.5 py-1 text-slate-300">
            E: <span className="font-mono">{snapshot.clearances.eastFt ?? '—'}&apos;</span>
          </div>
          <div className="rounded bg-bh-card px-1.5 py-1 text-slate-300">
            W: <span className="font-mono">{snapshot.clearances.westFt ?? '—'}&apos;</span>
          </div>
        </div>
      </div>

      {/* 3. Road Edge, Name & Curved Driveway */}
      <div className="rounded-lg border border-bh-border bg-bh-black p-2.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Road &amp; Driveway
          </span>
          <button
            type="button"
            className="text-[11px] font-semibold text-gold-light hover:underline"
            onClick={() => studio.setToolMode(snapshot.toolMode === 'pick_road' ? 'pan' : 'pick_road')}
          >
            {snapshot.toolMode === 'pick_road' ? 'Clicking map…' : 'Pick Road on Map'}
          </button>
        </div>

        <label className="block">
          <span className="block text-[10px] text-slate-400 mb-0.5">Road Lot Line</span>
          <select
            value={snapshot.road.edgeIndex}
            onChange={(e) => studio.setRoad({ edgeIndex: Number(e.target.value) })}
            className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1.5 text-xs text-slate-100"
            data-testid="road-edge-select"
          >
            {snapshot.parcelEdges.map((ed) => (
              <option key={ed.index} value={ed.index}>
                Edge {ed.index + 1} ({ed.cardinal}) — {ed.lengthFt}&apos; · {ed.bearing}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-3 gap-2">
          <label className="block col-span-2">
            <span className="block text-[10px] text-slate-400 mb-0.5">Road Name</span>
            <input
              type="text"
              placeholder="e.g. Ranch Road 1376"
              value={snapshot.road.label}
              onChange={(e) => studio.setRoad({ label: e.target.value })}
              className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100"
              data-testid="road-label-input"
            />
          </label>
          <label className="block">
            <span className="block text-[10px] text-slate-400 mb-0.5">Road Surface</span>
            <select
              value={snapshot.road.surface}
              onChange={(e) => studio.setRoad({ surface: e.target.value as RoadSurface })}
              className="w-full rounded-md border border-bh-border bg-bh-card px-1.5 py-1 text-xs text-slate-100"
              data-testid="road-surface-select"
            >
              <option value="asphalt">Asphalt</option>
              <option value="gravel">Gravel</option>
              <option value="concrete">Concrete</option>
            </select>
          </label>
        </div>

        <div className="pt-2 border-t border-bh-border/60 space-y-2">
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={snapshot.driveway.enabled}
                onChange={(e) => studio.setDriveway({ enabled: e.target.checked })}
                className="accent-amber-500"
                data-testid="driveway-enabled-toggle"
              />
              <span>Driveway ({snapshot.driveway.approachEdge} approach)</span>
            </label>
            <span className="text-[11px] font-mono text-slate-400">
              {snapshot.driveway.enabled ? `${snapshot.driveway.lf} LF` : 'Off'}
            </span>
          </div>

          {snapshot.driveway.enabled && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-[10px] text-slate-400 mb-0.5">Width (ft)</span>
                  <input
                    type="number"
                    min={10}
                    max={40}
                    step={0.5}
                    value={snapshot.driveway.widthFt}
                    onChange={(e) => studio.setDriveway({ widthFt: Number(e.target.value) })}
                    className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100 tabular-nums"
                    data-testid="driveway-width-input"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] text-slate-400 mb-0.5">Surface</span>
                  <select
                    value={snapshot.driveway.surface}
                    onChange={(e) => studio.setDriveway({ surface: e.target.value as DrivewaySurface })}
                    className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100"
                    data-testid="driveway-surface-select"
                  >
                    <option value="gravel">Limestone / Gravel</option>
                    <option value="asphalt">Asphalt</option>
                    <option value="concrete">Concrete</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  className={`btn-secondary-sm text-[11px] ${
                    snapshot.toolMode === 'edit_driveway' ? 'border-gold text-gold-light' : ''
                  }`}
                  onClick={() =>
                    studio.setToolMode(snapshot.toolMode === 'edit_driveway' ? 'pan' : 'edit_driveway')
                  }
                  data-testid="driveway-bend-mode-btn"
                >
                  {snapshot.toolMode === 'edit_driveway' ? 'Done Bending' : 'Bend Driveway'}
                </button>
                <button
                  type="button"
                  className="btn-secondary-sm text-[11px]"
                  onClick={() => civil?.insertDrivewayBendAtSpan(0)}
                  data-testid="driveway-add-bend-btn"
                >
                  + Add Bend
                </button>
                {snapshot.driveway.bendCount > 0 && (
                  <button
                    type="button"
                    className="btn-secondary-sm text-[11px]"
                    onClick={() => civil?.resetDrivewayBends()}
                  >
                    Reset ({snapshot.driveway.bendCount})
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 4. Water Service (Street Water vs Private Well w/ 100' Ring) */}
      <div className="rounded-lg border border-bh-border bg-bh-black p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Water Service
          </span>
          {snapshot.water.mode !== 'off' && (
            <span className="text-[11px] font-mono text-sky-300">{snapshot.water.lf} LF</span>
          )}
        </div>
        <SegmentedThree<WaterMode>
          value={snapshot.water.mode}
          testIdPrefix="water-mode"
          onChange={(m) => studio.setWaterMode(m)}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'street', label: 'Street Water' },
            { value: 'well', label: "Well (100' Ring)" },
          ]}
        />
        {snapshot.water.mode === 'well' && (
          <div className="text-[11px] text-slate-400 flex items-center justify-between">
            <span>100-ft sanitary radius ring active · drag WELL pin</span>
            {snapshot.water.wellSepticDistFt !== null && (
              <span
                className={`font-mono font-semibold ${
                  snapshot.water.wellClearOfSeptic ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {snapshot.water.wellSepticDistFt}&apos; to septic
              </span>
            )}
          </div>
        )}
      </div>

      {/* 5. Sewer / Septic Service */}
      <div className="rounded-lg border border-bh-border bg-bh-black p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Sewer / Septic
          </span>
          {snapshot.sewer.mode !== 'off' && (
            <span className="text-[11px] font-mono text-emerald-300">{snapshot.sewer.lf} LF</span>
          )}
        </div>
        <SegmentedThree<SewerMode>
          value={snapshot.sewer.mode}
          testIdPrefix="sewer-mode"
          onChange={(m) => studio.setSewerMode(m)}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'street', label: 'Street Sewer' },
            { value: 'septic', label: 'Septic System' },
          ]}
        />
        {snapshot.sewer.mode === 'septic' && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <label className="block">
              <span className="block text-[10px] text-slate-400 mb-0.5">System Class</span>
              <select
                value={snapshot.sewer.septicType}
                onChange={(e) => studio.setSepticParams({ septicType: e.target.value as SepticSystemType })}
                className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100"
                data-testid="septic-type-select"
              >
                <option value="aerobic">Aerobic (ATU)</option>
                <option value="conventional">Conventional</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-[10px] text-slate-400 mb-0.5">Septic Area (SF)</span>
              <input
                type="number"
                min={200}
                max={40000}
                step={100}
                value={snapshot.sewer.septicAreaSf}
                onChange={(e) => studio.setSepticParams({ septicAreaSf: Number(e.target.value) })}
                className="w-full rounded-md border border-bh-border bg-bh-card px-2 py-1 text-xs text-slate-100 tabular-nums"
                data-testid="septic-area-input"
              />
            </label>
          </div>
        )}
      </div>

      {/* 6. Electric Service (Underground vs Overhead Pole Run + Bends + Meter) */}
      <div className="rounded-lg border border-bh-border bg-bh-black p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Electric Service
          </span>
          {snapshot.electrical.mode !== 'off' && (
            <span className="text-[11px] font-mono text-amber-300">
              {snapshot.electrical.lf} LF · {snapshot.electrical.bendCount} bends
            </span>
          )}
        </div>
        <SegmentedThree<ElectricalMode>
          value={snapshot.electrical.mode}
          testIdPrefix="electrical-mode"
          onChange={(m) => studio.setElectricalMode(m)}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'underground', label: 'Underground' },
            { value: 'overhead', label: 'Overhead Poles' },
          ]}
        />
        {snapshot.electrical.mode !== 'off' && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <button
              type="button"
              className={`btn-secondary-sm text-[11px] ${
                snapshot.toolMode === 'draw_power' ? 'border-gold text-gold-light' : ''
              }`}
              onClick={() =>
                snapshot.toolMode === 'draw_power'
                  ? civil?.finishPowerDraw()
                  : civil?.startPowerDraw()
              }
              data-testid="power-draw-btn"
            >
              {snapshot.toolMode === 'draw_power' ? 'Finish Run' : 'Draw Pole-to-Meter'}
            </button>
            <button
              type="button"
              className="btn-secondary-sm text-[11px]"
              onClick={() => civil?.insertPowerBendAfter(0)}
              data-testid="power-add-bend-btn"
            >
              + Add Bend
            </button>
            {snapshot.electrical.bendCount > 0 && (
              <button
                type="button"
                className="btn-secondary-sm text-[11px]"
                onClick={() => civil?.resetPowerBends()}
                data-testid="power-reset-bends-btn"
              >
                Reset Run
              </button>
            )}
          </div>
        )}
      </div>

      {/* 7. Gas / Fuel Service (Street Gas vs Propane Tank vs Off) */}
      <div className="rounded-lg border border-bh-border bg-bh-black p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Gas / Fuel
          </span>
          {snapshot.gas.mode !== 'off' && (
            <span className="text-[11px] font-mono text-amber-300">{snapshot.gas.lf} LF</span>
          )}
        </div>
        <SegmentedThree<GasMode>
          value={snapshot.gas.mode}
          testIdPrefix="gas-mode"
          onChange={(m) => studio.setGasMode(m)}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'street', label: 'Street Gas' },
            { value: 'propane', label: 'Propane Tank' },
          ]}
        />
      </div>
    </aside>
  )
}
