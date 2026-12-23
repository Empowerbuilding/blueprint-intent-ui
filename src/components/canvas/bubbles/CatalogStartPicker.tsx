'use client'

// Searchable 55-plan Barnhaus Catalog drawer for Layout Bubbles (SPEC.md §5.2 item 12).

import { useMemo, useState } from 'react'
import { CATALOG_PLANS_55, filterCatalogPlans } from '@/lib/concept-bubbles/catalog-plans'
import type { CatalogPlanSummary } from '@/lib/concept-bubbles/types'

export interface CatalogStartPickerProps {
  open: boolean
  loadingSlug: string | null
  activeSlug: string | null
  onClose: () => void
  onSelectPlan: (slug: string) => void
}

export function CatalogStartPicker({
  open,
  loadingSlug,
  activeSlug,
  onClose,
  onSelectPlan,
}: CatalogStartPickerProps) {
  const [query, setQuery] = useState('')
  const [storeysFilter, setStoreysFilter] = useState<number | null>(null)
  const [bedsFilter, setBedsFilter] = useState<number | null>(null)

  const filtered = useMemo<CatalogPlanSummary[]>(
    () => filterCatalogPlans(query, { storeys: storeysFilter, bedrooms: bedsFilter }),
    [query, storeysFilter, bedsFilter],
  )

  if (!open) return null

  return (
    <div
      className="rounded-xl border border-gold/40 bg-slate-950/95 p-3 flex flex-col gap-2.5 shadow-xl"
      data-testid="catalog-start-picker"
    >
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div>
          <div className="text-xs font-semibold text-gold-light">
            Start from a Barnhaus Catalog Plan ({CATALOG_PLANS_55.length} Plans)
          </div>
          <div className="text-[11px] text-slate-400">
            Opens any catalog floor plan directly as editable room bubbles and outlines ($0).
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          data-testid="close-catalog-picker"
          className="rounded-md border border-bh-border bg-bh-card px-2.5 py-1 text-xs text-slate-300 hover:text-white"
        >
          Close ×
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search 55 plans by name or SF (e.g. Apex, Campfire, Silverton, 2800)…"
          data-testid="catalog-search-input"
          className="field flex-1 min-w-[200px] text-xs py-1.5"
        />
        <div className="flex items-center gap-1 text-[11px]">
          <span className="text-slate-500">Storeys:</span>
          {([null, 1, 2] as const).map((st) => (
            <button
              key={String(st)}
              type="button"
              onClick={() => setStoreysFilter(st)}
              className={`rounded px-2 py-1 border text-[11px] ${
                storeysFilter === st
                  ? 'border-gold bg-gold/15 text-gold-light font-semibold'
                  : 'border-bh-border text-slate-400 hover:text-slate-200'
              }`}
            >
              {st === null ? 'All' : `${st}F`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 text-[11px]">
          <span className="text-slate-500">Beds:</span>
          {([null, 2, 3, 4] as const).map((bd) => (
            <button
              key={String(bd)}
              type="button"
              onClick={() => setBedsFilter(bd)}
              className={`rounded px-2 py-1 border text-[11px] ${
                bedsFilter === bd
                  ? 'border-gold bg-gold/15 text-gold-light font-semibold'
                  : 'border-bh-border text-slate-400 hover:text-slate-200'
              }`}
            >
              {bd === null ? 'All' : bd === 4 ? '4+' : String(bd)}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-1.5 pr-1">
        {filtered.map((plan) => {
          const isSelected = activeSlug === plan.slug
          const isLoading = loadingSlug === plan.slug
          return (
            <button
              key={plan.slug}
              type="button"
              disabled={loadingSlug !== null}
              onClick={() => onSelectPlan(plan.slug)}
              data-testid={`catalog-plan-${plan.slug}`}
              className={`text-left rounded-lg border px-2.5 py-2 transition-colors flex flex-col gap-0.5 ${
                isSelected
                  ? 'border-gold bg-gold/15'
                  : 'border-bh-border bg-bh-card hover:border-gold/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100 truncate">{plan.name}</span>
                <span className="text-[10px] font-mono text-gold-light shrink-0">
                  {isLoading ? 'Loading…' : `${plan.living_sf.toLocaleString()} SF`}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 flex items-center gap-2">
                <span>{plan.bedrooms} bd</span>
                <span>·</span>
                <span>{plan.baths} ba</span>
                <span>·</span>
                <span>{plan.storeys === 2 ? '2 storeys' : '1 storey'}</span>
                <span className="ml-auto text-slate-500">
                  {Math.round(plan.width_ft)}×{Math.round(plan.depth_ft)} ft
                </span>
              </div>
            </button>
          )
        })}
        {filtered.length === 0 && (
          <div className="col-span-full py-4 text-center text-xs text-slate-500">
            No catalog plans matched your search.
          </div>
        )}
      </div>
    </div>
  )
}
