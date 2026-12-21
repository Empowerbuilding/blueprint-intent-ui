export const dynamic = 'force-dynamic'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  MAX_SITE_FILE_BYTES,
  SITE_DOCS_BUCKET,
  SKETCH_ALLOWED_MIMES,
  SURVEY_ALLOWED_MIMES,
  authorizeSiteInfoAccess,
  isSiteDocSlot,
  isValidScopedSiteStoragePath,
  toProjectSiteInfoView,
  validateSiteUpload,
  type SiteInfoRow,
} from '@/lib/site-info'

const PRIVATE_HEADERS = { 'cache-control': 'private, no-store, max-age=0' }

// GET /api/projects/[id]/site-info/[slot][?download=1]
// Streams the private survey/plat or rough sketch only after verifying sign-in and project access
// (or x-prefill-secret for Blueprint's site-plan fetch). Never exposes a public storage URL.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; slot: string }> },
) {
  const { id, slot } = await params
  if (!isSiteDocSlot(slot)) {
    return Response.json({ ok: false, error: 'not found' }, { status: 404, headers: PRIVATE_HEADERS })
  }

  const supabase = await createClient()
  const auth = await authorizeSiteInfoAccess({
    request,
    supabase,
    projectId: id,
    allowMachineSecret: true,
  })
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status, headers: PRIVATE_HEADERS })
  }

  const { data: rowData, error: rowErr } = await auth.dbClient
    .from('intent_project_site_info')
    .select('*')
    .eq('project_id', id)
    .maybeSingle()
  if (rowErr || !rowData) {
    return Response.json({ ok: false, error: 'file not found' }, { status: 404, headers: PRIVATE_HEADERS })
  }
  const row = rowData as unknown as SiteInfoRow
  const storagePath = slot === 'survey' ? row.survey_storage_path : row.sketch_storage_path
  if (!storagePath) {
    return Response.json({ ok: false, error: 'file not found' }, { status: 404, headers: PRIVATE_HEADERS })
  }
  if (!isValidScopedSiteStoragePath(id, slot, storagePath)) {
    return Response.json({ ok: false, error: 'invalid storage path' }, { status: 403, headers: PRIVATE_HEADERS })
  }

  const { data: blob, error: dlErr } = await auth.storageClient.storage
    .from(SITE_DOCS_BUCKET)
    .download(storagePath)
  if (dlErr || !blob) {
    return Response.json({ ok: false, error: 'stored file unavailable' }, { status: 404, headers: PRIVATE_HEADERS })
  }

  const rawMime = (slot === 'survey' ? row.survey_mime_type : row.sketch_mime_type) || ''
  const allowed: readonly string[] = slot === 'survey' ? SURVEY_ALLOWED_MIMES : SKETCH_ALLOWED_MIMES
  const safeMime = allowed.includes(rawMime)
    ? rawMime
    : slot === 'survey'
      ? 'application/pdf'
      : 'image/png'
  const rawName = (slot === 'survey' ? row.survey_file_name : row.sketch_file_name) || `${slot}.bin`
  const safeHeaderName = rawName.replace(/["\\\r\n]/g, '_')
  const wantDownload = new URL(request.url).searchParams.get('download') === '1'
  const body = await blob.arrayBuffer()

  return new Response(body, {
    status: 200,
    headers: {
      'content-type': safeMime,
      'content-length': String(body.byteLength),
      'content-disposition': `${wantDownload ? 'attachment' : 'inline'}; filename="${safeHeaderName}"`,
      'cache-control': 'private, no-store, max-age=0',
      'x-content-type-options': 'nosniff',
    },
  })
}

// POST /api/projects/[id]/site-info/[slot] — upload or replace survey/plat (PDF or image) or rough sketch (image).
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; slot: string }> },
) {
  const { id, slot } = await params
  if (!isSiteDocSlot(slot)) {
    return Response.json({ ok: false, error: 'not found' }, { status: 404, headers: PRIVATE_HEADERS })
  }

  const supabase = await createClient()
  const auth = await authorizeSiteInfoAccess({
    request,
    supabase,
    projectId: id,
    allowMachineSecret: false,
  })
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status, headers: PRIVATE_HEADERS })
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return Response.json({ ok: false, error: 'Expected multipart form upload.' }, { status: 400, headers: PRIVATE_HEADERS })
  }

  const entry = formData.get('file')
  if (!entry || typeof entry !== 'object' || !('arrayBuffer' in entry)) {
    return Response.json({ ok: false, error: 'Choose a file to upload.' }, { status: 400, headers: PRIVATE_HEADERS })
  }
  const uploaded = entry as File
  if (typeof uploaded.size === 'number' && uploaded.size > MAX_SITE_FILE_BYTES) {
    return Response.json(
      { ok: false, error: 'File is too large (maximum 20 MB).' },
      { status: 413, headers: PRIVATE_HEADERS },
    )
  }

  const bytes = new Uint8Array(await uploaded.arrayBuffer())
  const checked = validateSiteUpload({
    projectId: id,
    slot,
    fileName: uploaded.name || slot,
    declaredMime: uploaded.type || '',
    bytes,
  })
  if (!checked.ok) {
    return Response.json({ ok: false, error: checked.error }, { status: checked.status, headers: PRIVATE_HEADERS })
  }

  const { data: existingData } = await auth.dbClient
    .from('intent_project_site_info')
    .select('*')
    .eq('project_id', id)
    .maybeSingle()
  const existing = (existingData as unknown as SiteInfoRow | null) || null
  const previousPath = slot === 'survey' ? existing?.survey_storage_path : existing?.sketch_storage_path

  const { error: upErr } = await auth.storageClient.storage
    .from(SITE_DOCS_BUCKET)
    .upload(checked.storagePath, Buffer.from(bytes), {
      contentType: checked.mimeType,
      upsert: false,
    })
  if (upErr) {
    return Response.json(
      { ok: false, error: `Upload failed: ${upErr.message || 'storage error'}` },
      { status: 500, headers: PRIVATE_HEADERS },
    )
  }

  const now = new Date().toISOString()
  const patch: Record<string, unknown> =
    slot === 'survey'
      ? {
          project_id: id,
          survey_storage_path: checked.storagePath,
          survey_file_name: checked.fileName,
          survey_mime_type: checked.mimeType,
          survey_size_bytes: checked.sizeBytes,
          survey_uploaded_at: now,
          survey_uploaded_by: auth.actor!.label,
          survey_uploaded_by_id: auth.actor!.id,
          updated_at: now,
        }
      : {
          project_id: id,
          sketch_storage_path: checked.storagePath,
          sketch_file_name: checked.fileName,
          sketch_mime_type: checked.mimeType,
          sketch_size_bytes: checked.sizeBytes,
          sketch_uploaded_at: now,
          sketch_uploaded_by: auth.actor!.label,
          sketch_uploaded_by_id: auth.actor!.id,
          updated_at: now,
        }

  const { data: saved, error: dbErr } = await auth.dbClient
    .from('intent_project_site_info')
    .upsert(patch, { onConflict: 'project_id' })
    .select('*')
    .single()

  if (dbErr || !saved) {
    try {
      await auth.storageClient.storage.from(SITE_DOCS_BUCKET).remove([checked.storagePath])
    } catch {
      // Best-effort rollback of orphaned upload
    }
    return Response.json(
      { ok: false, error: dbErr?.message || 'Could not record uploaded file.' },
      { status: 500, headers: PRIVATE_HEADERS },
    )
  }

  if (previousPath && previousPath !== checked.storagePath && isValidScopedSiteStoragePath(id, slot, previousPath)) {
    try {
      await auth.storageClient.storage.from(SITE_DOCS_BUCKET).remove([previousPath])
    } catch {
      // Best-effort removal of superseded private file
    }
  }

  try {
    revalidatePath(`/projects/${id}`)
  } catch {
    // Best-effort revalidation
  }

  return Response.json(
    { ok: true, site_info: toProjectSiteInfoView(id, saved as unknown as SiteInfoRow) },
    { headers: PRIVATE_HEADERS },
  )
}
