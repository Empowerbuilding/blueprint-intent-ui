import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'

// GET /api/projects/[id]/shell — returns project's house_shell JSON
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const secret = request.headers.get('x-prefill-secret')
  const isMachine = !!(process.env.PREFILL_SECRET && secret === process.env.PREFILL_SECRET)

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const supabase = (isMachine && serviceKey)
    ? createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : await createClient()

  const { data, error } = await supabase
    .from('intent_projects')
    .select('id, name, house_shell')
    .eq('id', id)
    .maybeSingle()

  if (error || !data) {
    return NextResponse.json({ error: 'project_not_found' }, { status: 404 })
  }

  return NextResponse.json({
    ok: true,
    project_id: data.id,
    project_name: data.name,
    house_shell: data.house_shell || null,
  })
}

// POST /api/projects/[id]/shell — Blueprint or app pushes Revit-extracted whole-house building shell JSON
// Payload key: `house_shell` object OR raw shell JSON object.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const secret = request.headers.get('x-prefill-secret')
  const isMachine = !!(process.env.PREFILL_SECRET && secret === process.env.PREFILL_SECRET)

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const supabase = (isMachine && serviceKey)
    ? createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : await createClient()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  // Accept: { house_shell: {...} } OR a raw shell object (walls/rooms/footprint present).
  // Never store an unrelated payload that merely looks like JSON.
  const looksLikeShell = (v: unknown) =>
    Boolean(v && typeof v === 'object' &&
      ('walls' in (v as object) || 'rooms' in (v as object) || 'map_footprint' in (v as object) || 'overall_bbox_ft' in (v as object)))
  const shellData = body?.house_shell && looksLikeShell(body.house_shell)
    ? body.house_shell
    : looksLikeShell(body)
      ? body
      : null
  if (!shellData) {
    return NextResponse.json({ error: 'house_shell_required' }, { status: 400 })
  }

  const { data: project, error: pErr } = await supabase
    .from('intent_projects')
    .select('id, name')
    .eq('id', id)
    .maybeSingle()

  if (pErr || !project) {
    return NextResponse.json({ error: `project_not_found: ${id}` }, { status: 404 })
  }

  const { error: updateErr } = await supabase
    .from('intent_projects')
    .update({ house_shell: shellData })
    .eq('id', project.id)

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 })
  }

  return NextResponse.json({
    ok: true,
    project_id: project.id,
    project_name: project.name,
    house_shell: shellData,
    updated_at: new Date().toISOString(),
  })
}
