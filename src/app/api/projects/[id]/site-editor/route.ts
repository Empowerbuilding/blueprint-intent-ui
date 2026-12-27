export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { createClient } from '@/lib/supabase/server'
import { authorizeSiteInfoAccess } from '@/lib/site-info'
import { engineSiteEditorGet, engineSiteEditorSave } from '@/lib/canvas/engine'
import { snapshotMatrix } from '@/lib/canvas-matrix'

const PRIVATE_HEADERS = { 'cache-control': 'private, no-store, max-age=0' }

// GET /api/projects/[id]/site-editor
// Authenticated with the exact project check used by the Site information card (authorizeSiteInfoAccess).
// Proxies GET /api/site-editor?project_id=<id> on the Blueprint canvas engine.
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
    allowMachineSecret: false,
  })
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status, headers: PRIVATE_HEADERS })
  }

  const result = await engineSiteEditorGet(id, { projectName: auth.project.name })
  if (!result.ok) {
    return Response.json(
      { ok: false, error: result.error, ...(result.code ? { code: result.code } : {}) },
      {
        status: result.status >= 400 && result.status < 600 ? result.status : 502,
        headers: PRIVATE_HEADERS,
      },
    )
  }

  return Response.json(
    {
      ok: true,
      ...result.data,
    },
    { headers: PRIVATE_HEADERS },
  )
}

// PUT /api/projects/[id]/site-editor ({ sitePlan })
// Authenticated with authorizeSiteInfoAccess. Writes site/site_plan.json and packs SITE_v<n+1>
// via POST /api/site-editor?project_id=<id>, snapshots the canvas matrix, and returns { ok, version, room, checks }.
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

  const rec = (body ?? {}) as { sitePlan?: unknown; site_plan?: unknown }
  const sitePlan = rec.sitePlan ?? rec.site_plan
  if (!sitePlan || typeof sitePlan !== 'object' || Array.isArray(sitePlan)) {
    return Response.json(
      { ok: false, error: 'sitePlan object is required.' },
      { status: 400, headers: PRIVATE_HEADERS },
    )
  }

  const result = await engineSiteEditorSave(id, {
    sitePlan: sitePlan as Record<string, unknown>,
    requestedBy: auth.actor?.label,
    projectName: auth.project.name,
  })
  if (!result.ok) {
    return Response.json(
      { ok: false, error: result.error, ...(result.code ? { code: result.code } : {}) },
      {
        status: result.status >= 400 && result.status < 600 ? result.status : 502,
        headers: PRIVATE_HEADERS,
      },
    )
  }

  try {
    await snapshotMatrix(id)
  } catch {
    // Non-fatal if snapshot persistence fails; engine sheet is already packed
  }

  const data = result.data ?? {}
  const room = data.room ?? data.updatedRoom
  const version =
    data.version ??
    data.roomVersion ??
    (room && typeof room === 'object' ? (room as { roomVersion?: unknown }).roomVersion : undefined)
  const checks = data.checks ?? data.checks_report

  return Response.json(
    {
      ok: true,
      ...data,
      ...(version !== undefined ? { version } : {}),
      ...(room !== undefined ? { room } : {}),
      ...(checks !== undefined ? { checks } : {}),
    },
    { headers: PRIVATE_HEADERS },
  )
}
