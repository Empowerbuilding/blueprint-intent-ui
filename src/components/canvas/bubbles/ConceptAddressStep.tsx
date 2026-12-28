'use client'

import { useEffect, useState, type FormEvent } from 'react'
import {
  formatLotAddressFields,
  validateLotAddressForLookup,
  type LotAddressFields,
} from '@/lib/concept-bubbles/site-lot'

export interface ConceptAddressStepProps {
  projectId?: string
  initialAddress?: Partial<LotAddressFields> | null
  savedAddress?: LotAddressFields | null
  lookupFailedMessage?: string | null
  busy?: boolean
  onLookupLot: (address: LotAddressFields) => void | Promise<void>
  onTryLookupAgain: () => void | Promise<void>
  onContinueWithoutLotLines: () => void
}

export function ConceptAddressStep({
  projectId,
  initialAddress,
  savedAddress,
  lookupFailedMessage = null,
  busy = false,
  onLookupLot,
  onTryLookupAgain,
  onContinueWithoutLotLines,
}: ConceptAddressStepProps) {
  const [street, setStreet] = useState(initialAddress?.street ?? '')
  const [city, setCity] = useState(initialAddress?.city ?? '')
  const [stateVal, setStateVal] = useState(initialAddress?.state ?? '')
  const [zip, setZip] = useState(initialAddress?.zip ?? '')
  const [dirty, setDirty] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  useEffect(() => {
    if (dirty || !initialAddress) return
    setStreet(initialAddress.street ?? '')
    setCity(initialAddress.city ?? '')
    setStateVal(initialAddress.state ?? '')
    setZip(initialAddress.zip ?? '')
  }, [initialAddress, dirty])

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault()
    const checked = validateLotAddressForLookup({
      street,
      city,
      state: stateVal,
      zip,
    })
    if (!checked.ok) {
      setValidationError(checked.error)
      return
    }
    setValidationError(null)
    void onLookupLot(checked.value)
  }

  if (lookupFailedMessage) {
    const formatted = formatLotAddressFields(
      savedAddress ?? { street, city, state: stateVal, zip },
    )
    return (
      <div
        className="flex-1 min-h-[420px] flex items-center justify-center rounded-xl border border-bh-border bg-bh-card p-5 sm:p-8"
        data-testid="concept-address-lot-not-found"
      >
        <div className="w-full max-w-xl rounded-xl border border-amber-500/40 bg-slate-950/90 p-6 space-y-4 shadow-xl">
          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300">
              Lot Not Found
            </span>
            <h2 className="text-lg font-semibold text-white">
              We could not pull the lot lines yet
            </h2>
          </div>

          {formatted && (
            <div
              className="rounded-lg border border-bh-border bg-bh-panel px-3.5 py-2.5 text-xs text-slate-200 flex flex-wrap items-center justify-between gap-2"
              data-testid="concept-saved-address-summary"
            >
              <span>
                <span className="text-slate-400">Saved project address: </span>
                <strong className="font-semibold text-white">{formatted}</strong>
              </span>
              {projectId && (
                <a
                  href={`/projects/${encodeURIComponent(projectId)}#site-info`}
                  className="text-[11px] font-semibold text-gold-light underline hover:text-white"
                  data-testid="concept-site-info-link"
                >
                  Edit on Site information card →
                </a>
              )}
            </div>
          )}

          <div
            className="rounded-lg border border-amber-500/45 bg-amber-950/60 px-3.5 py-3 text-sm text-amber-100"
            data-testid="concept-lot-not-found-message"
          >
            {lookupFailedMessage}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onTryLookupAgain()}
              data-testid="btn-try-lookup-again"
              className="btn-primary disabled:opacity-50"
            >
              {busy ? 'Looking up…' : 'Try lookup again'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onContinueWithoutLotLines}
              data-testid="btn-continue-without-lot-lines"
              className="btn-secondary disabled:opacity-50"
            >
              Continue without the lot lines
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="flex-1 min-h-[420px] flex items-center justify-center rounded-xl border border-bh-border bg-bh-card p-5 sm:p-8"
      data-testid="concept-address-step"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-xl border border-gold/35 bg-slate-950/90 p-6 space-y-5 shadow-xl"
        data-testid="concept-address-form"
      >
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-light">
            Step 1 · Lot Address
          </span>
          <h2 className="text-lg font-semibold text-white">
            Enter the lot address before laying out the house
          </h2>
          <p className="text-xs text-slate-400">
            We look up your lot lines, setbacks, and road side so the lot sits underneath your room bubbles.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
          <label className="block sm:col-span-12 min-w-0">
            <span className="block text-[11px] font-medium text-slate-300 mb-1">Street</span>
            <input
              name="street"
              value={street}
              disabled={busy}
              onChange={(e) => {
                setStreet(e.target.value)
                setDirty(true)
              }}
              placeholder="1420 Ranch Road 1376"
              maxLength={200}
              className="field"
              data-testid="concept-address-street"
            />
          </label>
          <label className="block sm:col-span-6 min-w-0">
            <span className="block text-[11px] font-medium text-slate-300 mb-1">City</span>
            <input
              name="city"
              value={city}
              disabled={busy}
              onChange={(e) => {
                setCity(e.target.value)
                setDirty(true)
              }}
              placeholder="Fredericksburg"
              maxLength={120}
              className="field"
              data-testid="concept-address-city"
            />
          </label>
          <label className="block sm:col-span-3 min-w-0">
            <span className="block text-[11px] font-medium text-slate-300 mb-1">State</span>
            <input
              name="state"
              value={stateVal}
              disabled={busy}
              onChange={(e) => {
                setStateVal(e.target.value)
                setDirty(true)
              }}
              placeholder="TX"
              maxLength={40}
              className="field"
              data-testid="concept-address-state"
            />
          </label>
          <label className="block sm:col-span-3 min-w-0">
            <span className="block text-[11px] font-medium text-slate-300 mb-1">ZIP</span>
            <input
              name="zip"
              value={zip}
              disabled={busy}
              onChange={(e) => {
                setZip(e.target.value)
                setDirty(true)
              }}
              placeholder="78624"
              maxLength={20}
              className="field"
              data-testid="concept-address-zip"
            />
          </label>
        </div>

        {validationError && (
          <div
            className="rounded-lg border border-rose-500/50 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-200"
            data-testid="concept-address-error"
          >
            {validationError}
          </div>
        )}

        <div className="flex items-center justify-end pt-1">
          <button
            type="submit"
            disabled={busy}
            data-testid="btn-lookup-lot"
            className="btn-primary disabled:opacity-50"
          >
            {busy ? 'Looking up the lot…' : 'Look up the lot'}
          </button>
        </div>
      </form>
    </div>
  )
}
