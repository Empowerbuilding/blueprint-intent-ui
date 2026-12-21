// Site information per project (job siteinfo1app, 20 December 2026):
//   1. Lot address (street, city, state, ZIP)
//   2. Survey or plat (one private uploaded picture or PDF, with date and uploader)
//   3. Rough sketch (one private uploaded picture, with date and uploader)
//
// PRIVACY:
//   - Files are stored in the private bucket "intent-site-docs" (public = false, no direct client policy).
//   - No public storage URL and no shareable signed URL is ever put in HTML or returned to the browser.
//   - Every browser read/download/upload goes through /api/projects/[id]/site-info/*, which checks the
//     signed-in user and verifies project access (project creator or Barnhaus Project Board member in
//     intent_approvers, matching SQL RLS function public.intent_can_access_project_site_info).
//   - Blueprint reads the same data over GET /api/projects/[id]/site-info and
//     GET /api/projects/[id]/site-info/[slot] with header x-prefill-secret, targeting
//     projects/<p>/site/site_info.json, site/survey.<ext>, and site/rough_sketch.<ext>
//     beside (and never overwriting) projects/<p>/site/site_plan.json.

import { timingSafeEqual, randomBytes } from 'node:crypto'
import { createClient as createServiceClient } from '@supabase/supabase-js'

export const SITE_DOCS_BUCKET = 'intent-site-docs'
export const MAX_SITE_FILE_BYTES = 20 * 1024 * 1024 // 20 MB

export const SURVEY_ALLOWED_MIMES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'] as const
export const SKETCH_ALLOWED_MIMES = ['image/png', 'image/jpeg', 'image/webp'] as const

export type SiteDocSlot = 'survey' | 'sketch'
export type SurveyMime = (typeof SURVEY_ALLOWED_MIMES)[number]
export type SketchMime = (typeof SKETCH_ALLOWED_MIMES)[number]
export type SiteFileMime = SurveyMime

export type SiteAddressFields = {
  street: string
  city: string
  state: string
  zip: string
}

export type SiteAddressView = SiteAddressFields & {
  formatted: string
  updated_at: string | null
  updated_by: string | null
}

export type SiteDocView = {
  slot: SiteDocSlot
  file_name: string
  mime_type: string
  size_bytes: number
  uploaded_at: string | null
  uploaded_by: string | null
  open_url: string
  download_url: string
  workspace_file: string
}

export type ProjectSiteInfoView = {
  project_id: string
  address: SiteAddressView
  survey: SiteDocView | null
  sketch: SiteDocView | null
  updated_at: string | null
}

export type SiteInfoRow = {
  project_id: string
  address_street?: string | null
  address_city?: string | null
  address_state?: string | null
  address_zip?: string | null
  address_updated_at?: string | null
  address_updated_by?: string | null
  survey_storage_path?: string | null
  survey_file_name?: string | null
  survey_mime_type?: string | null
  survey_size_bytes?: number | null
  survey_uploaded_at?: string | null
  survey_uploaded_by?: string | null
  survey_uploaded_by_id?: string | null
  sketch_storage_path?: string | null
  sketch_file_name?: string | null
  sketch_mime_type?: string | null
  sketch_size_bytes?: number | null
  sketch_uploaded_at?: string | null
  sketch_uploaded_by?: string | null
  sketch_uploaded_by_id?: string | null
  updated_at?: string | null
}

const ADDRESS_LIMITS: Record<keyof SiteAddressFields, { label: string; max: number }> = {
  street: { label: 'Street address', max: 200 },
  city: { label: 'City', max: 120 },
  state: { label: 'State', max: 40 },
  zip: { label: 'ZIP code', max: 20 },
}

const cleanText = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : ''

export function isSiteDocSlot(value: unknown): value is SiteDocSlot {
  return value === 'survey' || value === 'sketch'
}

export function normalizeSiteAddress(
  input: unknown,
): { ok: true; value: SiteAddressFields } | { ok: false; status: 400; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, status: 400, error: 'Address body must be a JSON object.' }
  }
  const src = input as Record<string, unknown>
  const out: SiteAddressFields = {
    street: cleanText(src.street),
    city: cleanText(src.city),
    state: cleanText(src.state),
    zip: cleanText(src.zip),
  }
  for (const key of Object.keys(ADDRESS_LIMITS) as (keyof SiteAddressFields)[]) {
    const { label, max } = ADDRESS_LIMITS[key]
    if (out[key].length > max) {
      return { ok: false, status: 400, error: `${label} must be ${max} characters or fewer.` }
    }
  }
  if (out.zip && !/^[A-Za-z0-9 -]{2,20}$/.test(out.zip)) {
    return { ok: false, status: 400, error: 'ZIP code may contain only letters, digits, spaces and hyphens.' }
  }
  return { ok: true, value: out }
}

export function formatSiteAddress(addr: Partial<SiteAddressFields> | null | undefined): string {
  if (!addr) return ''
  const street = cleanText(addr.street)
  const city = cleanText(addr.city)
  const state = cleanText(addr.state)
  const zip = cleanText(addr.zip)
  const stateZip = [state, zip].filter(Boolean).join(' ')
  const locality = [city, stateZip].filter(Boolean).join(', ')
  return [street, locality].filter(Boolean).join(', ')
}

export function detectSiteFileMime(bytes: Uint8Array): SiteFileMime | null {
  if (bytes.byteLength >= 5) {
    // %PDF-
    if (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    ) {
      return 'application/pdf'
    }
  }
  if (bytes.byteLength >= 8) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    ) {
      return 'image/png'
    }
  }
  if (bytes.byteLength >= 3) {
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg'
    }
  }
  if (bytes.byteLength >= 12) {
    // WEBP: "RIFF" .... "WEBP"
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return 'image/webp'
    }
  }
  return null
}

export function extensionForSiteMime(mime: string): string {
  switch (mime) {
    case 'application/pdf':
      return 'pdf'
    case 'image/png':
      return 'png'
    case 'image/jpeg':
      return 'jpg'
    case 'image/webp':
      return 'webp'
    default:
      return 'bin'
  }
}

function mimeForExtension(ext: string): SiteFileMime | null {
  switch (ext.toLowerCase()) {
    case 'pdf':
      return 'application/pdf'
    case 'png':
      return 'image/png'
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'webp':
      return 'image/webp'
    default:
      return null
  }
}

function normalizeDeclaredMime(raw: string | null | undefined): string {
  const base = String(raw || '').split(';')[0].trim().toLowerCase()
  if (base === 'image/jpg') return 'image/jpeg'
  return base
}

export function workspaceFileForSlot(slot: SiteDocSlot, mime: string): string {
  const ext = extensionForSiteMime(mime)
  return slot === 'survey' ? `site/survey.${ext}` : `site/rough_sketch.${ext}`
}

export function sanitizeSiteFileName(rawName: string, mime: SiteFileMime): string {
  const leaf = String(rawName || '')
    .split(/[\\/]/)
    .pop() || ''
  const dot = leaf.lastIndexOf('.')
  const stemRaw = dot > 0 ? leaf.slice(0, dot) : leaf
  const stem = stemRaw.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'document'
  return `${stem}.${extensionForSiteMime(mime)}`
}

export function isValidProjectIdSegment(projectId: string): boolean {
  const s = String(projectId || '').trim()
  return s.length > 0 && s.length <= 80 && !s.includes('/') && !s.includes('\\') && !s.includes('..')
}

export function isValidScopedSiteStoragePath(
  projectId: string,
  slot: SiteDocSlot,
  storagePath: unknown,
): storagePath is string {
  if (typeof storagePath !== 'string' || !isValidProjectIdSegment(projectId)) return false
  if (storagePath.includes('..') || storagePath.includes('\\')) return false
  const parts = storagePath.split('/')
  return parts.length === 3 && parts[0] === projectId && parts[1] === slot && parts[2].length > 0
}

export function validateSiteUpload(params: {
  projectId: string
  slot: SiteDocSlot
  fileName: string
  declaredMime?: string | null
  bytes: Uint8Array
  maxBytes?: number
  nowMs?: number
}):
  | {
      ok: true
      mimeType: SiteFileMime
      fileName: string
      sizeBytes: number
      storagePath: string
      workspaceFile: string
    }
  | { ok: false; status: 400 | 413 | 415; error: string } {
  const { projectId, slot, fileName, declaredMime, bytes } = params
  const maxBytes = params.maxBytes ?? MAX_SITE_FILE_BYTES
  if (!isValidProjectIdSegment(projectId)) {
    return { ok: false, status: 400, error: 'Invalid project identifier.' }
  }
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, status: 400, error: 'The uploaded file is empty.' }
  }
  if (bytes.byteLength > maxBytes) {
    const limitMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10
    return { ok: false, status: 413, error: `File is too large (maximum ${limitMb} MB).` }
  }

  const allowed: readonly string[] = slot === 'survey' ? SURVEY_ALLOWED_MIMES : SKETCH_ALLOWED_MIMES
  const allowedLabel =
    slot === 'survey'
      ? 'Survey or plat must be a PDF or a picture (PNG, JPG, WEBP).'
      : 'Rough sketch must be a picture (PNG, JPG, WEBP).'

  const leaf = String(fileName || '').split(/[\\/]/).pop() || ''
  const dot = leaf.lastIndexOf('.')
  const ext = dot > -1 && dot < leaf.length - 1 ? leaf.slice(dot + 1).toLowerCase() : ''
  if (ext) {
    const extMime = mimeForExtension(ext)
    if (!extMime || !allowed.includes(extMime)) {
      return { ok: false, status: 415, error: allowedLabel }
    }
  }

  const normDeclared = normalizeDeclaredMime(declaredMime)
  if (normDeclared && normDeclared !== 'application/octet-stream') {
    if (!allowed.includes(normDeclared)) {
      return { ok: false, status: 415, error: allowedLabel }
    }
  }

  const detected = detectSiteFileMime(bytes)
  if (!detected || !allowed.includes(detected)) {
    return { ok: false, status: 415, error: allowedLabel }
  }
  if (normDeclared && normDeclared !== 'application/octet-stream' && normDeclared !== detected) {
    return { ok: false, status: 415, error: 'File content does not match its declared file type.' }
  }
  if (ext) {
    const extMime = mimeForExtension(ext)
    if (extMime && extMime !== detected) {
      return { ok: false, status: 415, error: 'File content does not match its file extension.' }
    }
  }

  const safeName = sanitizeSiteFileName(fileName, detected)
  const ts = params.nowMs ?? Date.now()
  const rand = randomBytes(4).toString('hex')
  const storagePath = `${projectId}/${slot}/${ts}-${rand}-${safeName}`

  return {
    ok: true,
    mimeType: detected,
    fileName: safeName,
    sizeBytes: bytes.byteLength,
    storagePath,
    workspaceFile: workspaceFileForSlot(slot, detected),
  }
}

export function toProjectSiteInfoView(projectId: string, row?: SiteInfoRow | null): ProjectSiteInfoView {
  const street = cleanText(row?.address_street)
  const city = cleanText(row?.address_city)
  const state = cleanText(row?.address_state)
  const zip = cleanText(row?.address_zip)
  const baseUrl = `/api/projects/${encodeURIComponent(projectId)}/site-info`

  const buildDoc = (slot: SiteDocSlot): SiteDocView | null => {
    const path = slot === 'survey' ? row?.survey_storage_path : row?.sketch_storage_path
    if (!path || !isValidScopedSiteStoragePath(projectId, slot, path)) return null
    const mime =
      (slot === 'survey' ? row?.survey_mime_type : row?.sketch_mime_type) ||
      (slot === 'survey' ? 'application/pdf' : 'image/png')
    const fileName =
      (slot === 'survey' ? row?.survey_file_name : row?.sketch_file_name) ||
      `${slot}.${extensionForSiteMime(mime)}`
    const sizeBytes = Number((slot === 'survey' ? row?.survey_size_bytes : row?.sketch_size_bytes) || 0)
    const uploadedAt = (slot === 'survey' ? row?.survey_uploaded_at : row?.sketch_uploaded_at) || null
    const uploadedBy = (slot === 'survey' ? row?.survey_uploaded_by : row?.sketch_uploaded_by) || null
    return {
      slot,
      file_name: fileName,
      mime_type: mime,
      size_bytes: sizeBytes,
      uploaded_at: uploadedAt,
      uploaded_by: uploadedBy,
      open_url: `${baseUrl}/${slot}`,
      download_url: `${baseUrl}/${slot}?download=1`,
      workspace_file: workspaceFileForSlot(slot, mime),
    }
  }

  return {
    project_id: projectId,
    address: {
      street,
      city,
      state,
      zip,
      formatted: formatSiteAddress({ street, city, state, zip }),
      updated_at: row?.address_updated_at || null,
      updated_by: row?.address_updated_by || null,
    },
    survey: buildDoc('survey'),
    sketch: buildDoc('sketch'),
    updated_at: row?.updated_at || null,
  }
}

type DbLike = {
  from: (table: string) => {
    select: (cols?: string) => {
      eq: (col: string, val: unknown) => {
        maybeSingle: () => PromiseLike<{ data: Record<string, unknown> | null; error: { message?: string } | null }>
      }
    }
    upsert: (
      payload: Record<string, unknown>,
      opts?: { onConflict?: string },
    ) => {
      select: (cols?: string) => {
        single: () => PromiseLike<{ data: Record<string, unknown> | null; error: { message?: string } | null }>
      }
    }
  }
  auth: {
    getUser: () => PromiseLike<{ data: { user: { id?: string; email?: string | null } | null } }>
  }
  storage: {
    from: (bucket: string) => {
      upload: (
        path: string,
        body: Buffer | Uint8Array,
        opts?: { contentType?: string; upsert?: boolean },
      ) => PromiseLike<{ data: { path: string } | null; error: { message?: string } | null }>
      download: (path: string) => PromiseLike<{ data: Blob | null; error: { message?: string } | null }>
      remove: (paths: string[]) => PromiseLike<{ data: unknown; error: { message?: string } | null }>
    }
  }
}

export function createSiteServiceClient(): DbLike | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createServiceClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as unknown as DbLike
}

function matchesPrefillSecret(provided: string | null): boolean {
  const expected = process.env.PREFILL_SECRET
  if (!provided || !expected) return false
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export type AuthorizedSiteAccess =
  | {
      ok: true
      mode: 'user' | 'machine'
      project: { id: string; name: string; created_by: string | null }
      dbClient: DbLike
      storageClient: DbLike
      actor: { id: string; label: string } | null
    }
  | { ok: false; status: 400 | 401 | 403 | 404 | 500; error: string }

/**
 * Authorizes a request to read or edit a project's Site Information:
 *   1. Machine GET with valid x-prefill-secret -> allowed (Blueprint hand-over route).
 *   2. No signed-in user -> 401 unauthorized.
 *   3. Project does not exist (or hidden by RLS) -> 404 project not found.
 *   4. Signed-in user who neither created the project nor belongs to Barnhaus Project Board
 *      approvers (intent_approvers: Mitch, Michael) -> 403 forbidden.
 */
export async function authorizeSiteInfoAccess(params: {
  request: Request
  supabase: unknown
  projectId: string
  allowMachineSecret?: boolean
}): Promise<AuthorizedSiteAccess> {
  const { request, projectId, allowMachineSecret = false } = params
  const userClient = params.supabase as DbLike

  if (!isValidProjectIdSegment(projectId)) {
    return { ok: false, status: 400, error: 'invalid project id' }
  }

  const secretHeader = request.headers.get('x-prefill-secret')
  if (allowMachineSecret && matchesPrefillSecret(secretHeader)) {
    const service = createSiteServiceClient() || userClient
    const { data: proj } = await service
      .from('intent_projects')
      .select('id, name, created_by')
      .eq('id', projectId)
      .maybeSingle()
    if (!proj) return { ok: false, status: 404, error: 'project not found' }
    return {
      ok: true,
      mode: 'machine',
      project: {
        id: String(proj.id),
        name: String(proj.name || ''),
        created_by: proj.created_by ? String(proj.created_by) : null,
      },
      dbClient: service,
      storageClient: service,
      actor: null,
    }
  }

  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user?.id) {
    return { ok: false, status: 401, error: 'unauthorized' }
  }

  const { data: proj } = await userClient
    .from('intent_projects')
    .select('id, name, created_by')
    .eq('id', projectId)
    .maybeSingle()
  if (!proj) {
    return { ok: false, status: 404, error: 'project not found' }
  }

  const createdBy = proj.created_by ? String(proj.created_by) : null
  let permitted = !!createdBy && createdBy === String(user.id)
  if (!permitted) {
    const { data: approver } = await userClient
      .from('intent_approvers')
      .select('user_id')
      .eq('user_id', String(user.id))
      .maybeSingle()
    permitted = !!approver?.user_id
  }
  if (!permitted) {
    return { ok: false, status: 403, error: 'forbidden' }
  }

  const storageClient = createSiteServiceClient() || userClient
  return {
    ok: true,
    mode: 'user',
    project: {
      id: String(proj.id),
      name: String(proj.name || ''),
      created_by: createdBy,
    },
    dbClient: userClient,
    storageClient,
    actor: {
      id: String(user.id),
      label: String(user.email || user.id),
    },
  }
}

export async function loadProjectSiteInfo(supabase: unknown, projectId: string): Promise<ProjectSiteInfoView> {
  if (!isValidProjectIdSegment(projectId)) return toProjectSiteInfoView(projectId, null)
  try {
    const client = supabase as DbLike
    const { data, error } = await client
      .from('intent_project_site_info')
      .select('*')
      .eq('project_id', projectId)
      .maybeSingle()
    if (error || !data) return toProjectSiteInfoView(projectId, null)
    return toProjectSiteInfoView(projectId, data as unknown as SiteInfoRow)
  } catch {
    return toProjectSiteInfoView(projectId, null)
  }
}
