export const dynamic = 'force-dynamic'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  authorizeSiteInfoAccess,
  loadProjectSiteInfo,
  normalizeSiteAddress,
  toProjectSiteInfoView,
  type SiteInfoRow,
} from '@/lib/site-info'

const PRIVATE_HEADERS = { 'cache-control': 'private, no-store, max-age=0' }

// GET /api/projects/[id]/site-info
//   - Browser: signed-in user who may see the project
//   - Blueprint hand-over: x-prefill-secret header (writes projects/<p>/site/site_info.json +
//     downloads survey/sketch beside projects/<p>/site/site_plan.json without touching site_plan.json)
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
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

  const siteInfo = await loadProjectSiteInfo(auth.dbClient, id)
  return Response.json(
    {
      ok: true,
      project: { id: auth.project.id, name: auth.project.name },
      workspace_target: {
        dir: 'site',
        metadata_file: 'site/site_info.json',
        never_overwrite: 'site/site_plan.json',
      },
      site_info: siteInfo,
    },
    { headers: PRIVATE_HEADERS },
  )
}

// PUT /api/projects/[id]/site-info — save the lot address (street, city, state, ZIP).
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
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

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400, headers: PRIVATE_HEADERS })
  }

  const checked = normalizeSiteAddress(body)
  if (!checked.ok) {
    return Response.json({ ok: false, error: checked.error }, { status: checked.status, headers: PRIVATE_HEADERS })
  }

  const now = new Date().toISOString()
  const { data: saved, error } = await auth.dbClient
    .from('intent_project_site_info')
    .upsert(
      {
        project_id: id,
        address_street: checked.value.street,
        address_city: checked.value.city,
        address_state: checked.value.state,
        address_zip: checked.value.zip,
        address_updated_at: now,
        address_updated_by: auth.actor!.label,
        updated_at: now,
      },
      { onConflict: 'project_id' },
    )
    .select('*')
    .single()

  if (error || !saved) {
    return Response.json(
      { ok: false, error: error?.message || 'Could not save site address.' },
      { status: 500, headers: PRIVATE_HEADERS },
    )
  }

  try {
    revalidatePath(`/projects/${id}`)
  } catch {
    // Non-fatal in unit-test environments without a full Next request context
  }

  return Response.json(
    { ok: true, site_info: toProjectSiteInfoView(id, saved as unknown as SiteInfoRow) },
    { headers: PRIVATE_HEADERS },
  )
}
