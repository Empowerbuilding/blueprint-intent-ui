// Pure client-safe address validation and site-editor bootstrap helpers for Layout Bubbles (ORDER sitelot1).
// Matches the exact address rules of src/lib/site-info.ts and src/app/api/projects/[id]/site-editor/repull/route.ts
// without importing server-only Node modules into client components.

import { siteEditorMessage } from '@/lib/site-editor-messages'
import type { SiteEditorBootstrap } from '@/lib/site-editor/types'

export interface LotAddressFields {
  street: string
  city: string
  state: string
  zip: string
}

const ADDRESS_LIMITS: Record<keyof LotAddressFields, { label: string; max: number }> = {
  street: { label: 'Street address', max: 200 },
  city: { label: 'City', max: 120 },
  state: { label: 'State', max: 40 },
  zip: { label: 'ZIP code', max: 20 },
}

const SESSION_LOOKUP_PREFIX = 'intent_site_lookup:'

function cleanText(v: unknown): string {
  return typeof v === 'string'
    ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
    : ''
}

export function normalizeLotAddressFields(
  input: unknown,
): { ok: true; value: LotAddressFields } | { ok: false; error: string; code?: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, code: 'bad_request', error: 'Address body must be a JSON object.' }
  }
  const src = input as Record<string, unknown>
  const out: LotAddressFields = {
    street: cleanText(src.street),
    city: cleanText(src.city),
    state: cleanText(src.state),
    zip: cleanText(src.zip),
  }
  for (const key of Object.keys(ADDRESS_LIMITS) as (keyof LotAddressFields)[]) {
    const { label, max } = ADDRESS_LIMITS[key]
    if (out[key].length > max) {
      return { ok: false, error: `${label} must be ${max} characters or fewer.` }
    }
  }
  if (out.zip && !/^[A-Za-z0-9 -]{2,20}$/.test(out.zip)) {
    return {
      ok: false,
      error: 'ZIP code may contain only letters, digits, spaces and hyphens.',
    }
  }
  return { ok: true, value: out }
}

export function isCompleteLotAddressFields(
  addr: Partial<LotAddressFields> | null | undefined,
): addr is LotAddressFields {
  if (!addr) return false
  return Boolean(
    cleanText(addr.street) &&
      cleanText(addr.city) &&
      cleanText(addr.state) &&
      cleanText(addr.zip),
  )
}

export function validateLotAddressForLookup(
  input: unknown,
): { ok: true; value: LotAddressFields } | { ok: false; error: string; code?: string } {
  const norm = normalizeLotAddressFields(input)
  if (!norm.ok) return norm
  if (!isCompleteLotAddressFields(norm.value)) {
    return {
      ok: false,
      code: 'incomplete_address',
      error: siteEditorMessage('incomplete_address'),
    }
  }
  return norm
}

export function formatLotAddressFields(addr: Partial<LotAddressFields> | null | undefined): string {
  if (!addr) return ''
  const street = cleanText(addr.street)
  const city = cleanText(addr.city)
  const state = cleanText(addr.state)
  const zip = cleanText(addr.zip)
  const stateZip = [state, zip].filter(Boolean).join(' ')
  const locality = [city, stateZip].filter(Boolean).join(', ')
  return [street, locality].filter(Boolean).join(', ')
}

export function extractSiteAddressRecord(source: unknown): {
  present: boolean
  address: LotAddressFields
  formatted: string
  complete: boolean
} {
  const empty: LotAddressFields = { street: '', city: '', state: '', zip: '' }
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return { present: false, address: empty, formatted: '', complete: false }
  }
  const rec = source as { site_info?: unknown; address?: unknown }
  const infoObj =
    rec.site_info && typeof rec.site_info === 'object' && !Array.isArray(rec.site_info)
      ? (rec.site_info as { address?: unknown })
      : rec
  if (!infoObj.address || typeof infoObj.address !== 'object' || Array.isArray(infoObj.address)) {
    return { present: false, address: empty, formatted: '', complete: false }
  }
  const raw = infoObj.address as Record<string, unknown>
  const address: LotAddressFields = {
    street: cleanText(raw.street),
    city: cleanText(raw.city),
    state: cleanText(raw.state),
    zip: cleanText(raw.zip),
  }
  const formatted = cleanText(raw.formatted) || formatLotAddressFields(address)
  return {
    present: true,
    address,
    formatted,
    complete: isCompleteLotAddressFields(address),
  }
}

export function hasRealPulledParcel(bootstrap: SiteEditorBootstrap | null | undefined): boolean {
  if (!bootstrap || typeof bootstrap !== 'object') return false
  const pp = bootstrap.parcel_pull
  if (pp && typeof pp === 'object' && !Array.isArray(pp)) {
    const rec = pp as Record<string, unknown>
    const inner =
      rec.parcel && typeof rec.parcel === 'object' && !Array.isArray(rec.parcel)
        ? (rec.parcel as Record<string, unknown>)
        : rec
    if (Array.isArray(inner.vertices_ft) && inner.vertices_ft.length >= 3) return true
  }
  return false
}

export function resolveProjectAddressPresence(
  siteEditorPayload: unknown,
  siteInfoPayload: unknown,
): {
  hasAddress: boolean
  unmockedStub: boolean
  address: LotAddressFields
} {
  const fromInfo = extractSiteAddressRecord(siteInfoPayload)
  const fromEditor = extractSiteAddressRecord(siteEditorPayload)
  const pickedAddress = fromInfo.present ? fromInfo.address : fromEditor.address

  const editorObj =
    siteEditorPayload && typeof siteEditorPayload === 'object' && !Array.isArray(siteEditorPayload)
      ? (siteEditorPayload as SiteEditorBootstrap & Record<string, unknown>)
      : null

  const editorHasBool = Boolean(editorObj && typeof editorObj.has_address === 'boolean')
  const editorHasLot = Boolean(
    editorObj && (editorObj.has_address === true || hasRealPulledParcel(editorObj)),
  )

  if (editorHasLot || fromInfo.complete || fromEditor.complete) {
    return { hasAddress: true, unmockedStub: false, address: pickedAddress }
  }
  if (editorHasBool || fromInfo.present || fromEditor.present) {
    return { hasAddress: false, unmockedStub: false, address: pickedAddress }
  }
  return { hasAddress: true, unmockedStub: true, address: pickedAddress }
}

export function cacheLotLookupInSession(
  projectId: string,
  addr: LotAddressFields,
  patch: Record<string, unknown>,
): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return
    const key = `${SESSION_LOOKUP_PREFIX}${projectId}::${addr.street.toLowerCase()}|${addr.city.toLowerCase()}|${addr.state.toLowerCase()}|${addr.zip.toLowerCase()}`
    window.sessionStorage.setItem(key, JSON.stringify({ ok: true, bootstrapPatch: patch }))
  } catch {
    // ignore sessionStorage restrictions
  }
}

export function mergeRepullIntoBootstrap(
  base: SiteEditorBootstrap | null | undefined,
  patch: Record<string, unknown>,
): SiteEditorBootstrap {
  const safeBase: SiteEditorBootstrap = base ?? { ok: true, has_address: false }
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

  let nextSitePlan: SiteEditorBootstrap['site_plan'] =
    (repullPlan as SiteEditorBootstrap['site_plan']) ?? safeBase.site_plan ?? null
  if (!repullPlan && pulledParcel) {
    const prevPlan =
      safeBase.site_plan && typeof safeBase.site_plan === 'object'
        ? (safeBase.site_plan as Record<string, unknown>)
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
    ...safeBase,
    ...patch,
    ok: true,
    has_address: true,
    banner: null,
    mapbox_token:
      typeof patch.mapbox_token === 'string' && patch.mapbox_token
        ? patch.mapbox_token
        : (safeBase.mapbox_token ?? null),
    locks_status:
      patch.locks_status !== undefined
        ? (patch.locks_status as SiteEditorBootstrap['locks_status'])
        : safeBase.locks_status,
    site_plan: nextSitePlan,
  }
}
