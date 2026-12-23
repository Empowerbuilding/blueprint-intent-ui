'use client'

// Non-blocking single-row Basics Strip + Unplaced Guest Baths tray (SPEC.md §5.2 item 9, R2 & R3).

import { CATALOG_PLANS_55 } from '@/lib/concept-bubbles/catalog-plans'
import type { BubbleBasics, ParkingType, UnplacedBathItem } from '@/lib/concept-bubbles/types'

export interface BasicsStripProps {
  basics: BubbleBasics
  unplacedBaths: readonly UnplacedBathItem[]
  seededFrom?: string | null
  catalogOpen: boolean
  disabled?: boolean
  onTapBasics: (patch: Partial<BubbleBasics>) => void
  onResetMichaelStarter: () => void
  onToggleCatalog: () => void
  onPlaceBath: (bathId: string) => void
  onPlaceAllBaths: () => void
}

export function BasicsStrip({
  basics,
  unplacedBaths,
  seededFrom,
  catalogOpen,
  disabled = false,
  onTapBasics,
  onResetMichaelStarter,
  onToggleCatalog,
  onPlaceBath,
  onPlaceAllBaths,
}: BasicsStripProps) {
  const seededLabel =
    seededFrom === 'concept'
      ? 'Loaded from Concept'
      : seededFrom === 'bubbles'
        ? 'Saved Draft'
        : seededFrom === 'contract'
          ? 'Auto-seeded from Contract'
          : seededFrom === 'rooms'
            ? 'Auto-seeded from Project Rooms'
            : seededFrom === 'catalog'
              ? 'Catalog Plan'
              : null

  return (
    <div className="flex flex-col gap-1.5" data-testid="basics-strip">
      <div className="rounded-xl border border-bh-border bg-bh-card px-2.5 py-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-[10px] uppercase tracking-[0.15em] text-gold-light font-semibold">
          Basics
        </span>

        {/* Bedrooms stepper */}
        <div className="inline-flex items-center gap-1 rounded-lg border border-bh-border bg-bh-black px-2 py-1">
          <span className="text-[11px] text-slate-400">Beds</span>
          <button
            type="button"
            disabled={disabled || basics.bedrooms <= 1}
            onClick={() => onTapBasics({ bedrooms: Math.max(1, basics.bedrooms - 1) })}
            data-testid="basics-beds-dec"
            className="px-1.5 text-slate-300 hover:text-white disabled:opacity-40"
          >
            −
          </button>
          <span className="font-semibold text-slate-100 tabular-nums min-w-[14px] text-center" data-testid="basics-beds-val">
            {basics.bedrooms}
          </span>
          <button
            type="button"
            disabled={disabled || basics.bedrooms >= 8}
            onClick={() => onTapBasics({ bedrooms: Math.min(8, basics.bedrooms + 1) })}
            data-testid="basics-beds-inc"
            className="px-1.5 text-slate-300 hover:text-white disabled:opacity-40"
          >
            +
          </button>
        </div>

        {/* Full Baths stepper */}
        <div className="inline-flex items-center gap-1 rounded-lg border border-bh-border bg-bh-black px-2 py-1">
          <span className="text-[11px] text-slate-400">Baths</span>
          <button
            type="button"
            disabled={disabled || basics.full_baths <= 1}
            onClick={() => onTapBasics({ full_baths: Math.max(1, basics.full_baths - 1) })}
            data-testid="basics-baths-dec"
            className="px-1.5 text-slate-300 hover:text-white disabled:opacity-40"
          >
            −
          </button>
          <span className="font-semibold text-slate-100 tabular-nums min-w-[14px] text-center" data-testid="basics-baths-val">
            {basics.full_baths}
          </span>
          <button
            type="button"
            disabled={disabled || basics.full_baths >= 8}
            onClick={() => onTapBasics({ full_baths: Math.min(8, basics.full_baths + 1) })}
            data-testid="basics-baths-inc"
            className="px-1.5 text-slate-300 hover:text-white disabled:opacity-40"
          >
            +
          </button>
        </div>

        {/* Half Baths stepper */}
        <div className="inline-flex items-center gap-1 rounded-lg border border-bh-border bg-bh-black px-2 py-1">
          <span className="text-[11px] text-slate-400">Half</span>
          <button
            type="button"
            disabled={disabled || basics.half_baths <= 0}
            onClick={() => onTapBasics({ half_baths: Math.max(0, basics.half_baths - 1) })}
            data-testid="basics-half-dec"
            className="px-1.5 text-slate-300 hover:text-white disabled:opacity-40"
          >
            −
          </button>
          <span className="font-semibold text-slate-100 tabular-nums min-w-[12px] text-center" data-testid="basics-half-val">
            {basics.half_baths}
          </span>
          <button
            type="button"
            disabled={disabled || basics.half_baths >= 4}
            onClick={() => onTapBasics({ half_baths: Math.min(4, basics.half_baths + 1) })}
            data-testid="basics-half-inc"
            className="px-1.5 text-slate-300 hover:text-white disabled:opacity-40"
          >
            +
          </button>
        </div>

        {/* Great Room, Kitchen, Dining tap toggles */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onTapBasics({ has_great_room: !basics.has_great_room })}
          data-testid="basics-great-room"
          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            basics.has_great_room
              ? 'border-gold/70 bg-gold/15 text-gold-light'
              : 'border-bh-border bg-bh-black text-slate-400'
          }`}
        >
          Great Room {basics.has_great_room ? '✓' : '+'}
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onTapBasics({ has_kitchen: !basics.has_kitchen })}
          data-testid="basics-kitchen"
          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            basics.has_kitchen
              ? 'border-gold/70 bg-gold/15 text-gold-light'
              : 'border-bh-border bg-bh-black text-slate-400'
          }`}
        >
          Kitchen {basics.has_kitchen ? '✓' : '+'}
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onTapBasics({ has_dining: !basics.has_dining })}
          data-testid="basics-dining"
          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            basics.has_dining
              ? 'border-gold/70 bg-gold/15 text-gold-light'
              : 'border-bh-border bg-bh-black text-slate-400'
          }`}
        >
          Dining {basics.has_dining ? '✓' : '+'}
        </button>

        {/* Garage / Carport + Car Count */}
        <div className="inline-flex items-center gap-1 rounded-lg border border-bh-border bg-bh-black px-2 py-1">
          <select
            aria-label="Parking type"
            disabled={disabled}
            value={basics.parking_type}
            onChange={(e) => {
              const nextType = e.target.value as ParkingType
              onTapBasics({
                parking_type: nextType,
                parking_bays: nextType === 'none' ? 0 : basics.parking_bays || 2,
              })
            }}
            data-testid="basics-parking-type"
            className="bg-transparent text-[11px] text-slate-200 focus:outline-none"
          >
            <option value="garage">Garage</option>
            <option value="carport">Carport</option>
            <option value="none">No Garage</option>
          </select>
          {basics.parking_type !== 'none' && (
            <div className="inline-flex items-center gap-0.5 ml-1">
              {[1, 2, 3, 4].map((cars) => (
                <button
                  key={cars}
                  type="button"
                  disabled={disabled}
                  onClick={() => onTapBasics({ parking_bays: cars })}
                  data-testid={`basics-cars-${cars}`}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    basics.parking_bays === cars
                      ? 'bg-gold text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cars}c
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={onResetMichaelStarter}
          data-testid="btn-reseed-michael-order"
          title="Re-arrange bubbles in Michael's 5-step directional order"
          className="rounded-lg border border-bh-border bg-bh-black px-2.5 py-1 text-[11px] text-slate-300 hover:border-gold/60 hover:text-white"
        >
          Re-order
        </button>

        <div className="ml-auto flex items-center gap-2">
          {seededLabel && (
            <span
              className="rounded-md border border-emerald-700/60 bg-emerald-950/50 px-2 py-0.5 text-[10px] text-emerald-300"
              data-testid="basics-seeded-badge"
            >
              {seededLabel}
            </span>
          )}
          <button
            type="button"
            onClick={onToggleCatalog}
            data-testid="open-catalog-picker"
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              catalogOpen
                ? 'border-gold bg-gold text-slate-950'
                : 'border-gold/50 bg-gold/10 text-gold-light hover:border-gold'
            }`}
          >
            Catalog Plans ({CATALOG_PLANS_55.length})
          </button>
        </div>
      </div>

      {/* R3: Unplaced Guest Bathrooms Tray */}
      {unplacedBaths.length > 0 && (
        <div
          className="rounded-lg border border-sky-800/60 bg-sky-950/30 px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 text-[11px]"
          data-testid="unplaced-baths-tray"
        >
          <span className="text-sky-300 font-medium">
            Unplaced Baths — Place Guest Bedrooms first, then drop baths between them:
          </span>
          {unplacedBaths.map((ub) => (
            <button
              key={ub.id}
              type="button"
              disabled={disabled}
              onClick={() => onPlaceBath(ub.id)}
              data-testid={`place-unplaced-bath-${ub.id}`}
              className="inline-flex items-center gap-1 rounded-md border border-sky-500/50 bg-slate-900/90 px-2 py-0.5 text-sky-200 hover:border-sky-400"
            >
              <span>+ {ub.name}</span>
              <span className="text-[10px] text-slate-400">({ub.area_sf} SF)</span>
            </button>
          ))}
          <button
            type="button"
            disabled={disabled}
            onClick={onPlaceAllBaths}
            data-testid="auto-place-all-baths"
            className="ml-auto rounded border border-sky-700/60 px-2 py-0.5 text-[10px] text-sky-300 hover:text-white"
          >
            Auto-place all
          </button>
        </div>
      )}
    </div>
  )
}
