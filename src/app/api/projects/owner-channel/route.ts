import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { isBlueprintChannel, lookUpCreatorChannel } from '@/lib/owner-channel'

// POST /api/projects/owner-channel — fills intent_projects.owner_channel (17 December 2026).
// The owner's Blueprint channel is stored on each project (migration 20261217120100_project_owner_channel.sql).
// The projects made before that have none. This route fills them ONCE, with the same look-up the app did
// at every use until now (who created the project -> the portal's list of users -> the Blueprint channel
// named for that person; src/lib/owner-channel.ts). The portal is another database, so SQL alone cannot.
//
//   {}                                            every project that stores no channel is looked up and filled
//   { "dry": true }                               the same, and nothing is written: the answer says what would be
//   { "project_id": "<uuid>", "channel": "blueprint-mitch" }
//                                                 one project is set by hand: for a project the look-up finds no
//                                                 owner for (nobody created it; the portal does not know the person),
//                                                 or to hand a project to the other person
// 200 { ok, dry, filled: [{ id, name, channel }], not_found: [{ id, name, why }], left: <projects still without a channel> }
// 400 { error }   a channel that is no Blueprint channel id, or a body that cannot be read; nothing is written
// 404 { error }   no such project
// A project that already stores a channel is never changed by the fill; only the by-hand form changes one.
// Auth: x-prefill-secret header (PREFILL_SECRET env) — machine-to-machine.

type Row = { id: string; name: string | null; created_by: string | null; owner_channel: string | null }

export async function POST(request: NextRequest) {
  const secret = request.headers.get('x-prefill-secret')
  if (!process.env.PREFILL_SECRET || secret !== process.env.PREFILL_SECRET) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return NextResponse.json({ error: 'server not configured' }, { status: 500 })
  const supabase = createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

  let body: { dry?: unknown; project_id?: unknown; channel?: unknown } = {}
  try {
    const text = await request.text()
    body = text.trim() ? JSON.parse(text) : {}
  } catch {
    return NextResponse.json({ error: 'the body is not JSON; nothing was written' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'the body is not a JSON object; nothing was written' }, { status: 400 })

  // "dry" is true or false and nothing else: {"dry": "true"} must never fill for real
  if (body.dry !== undefined && typeof body.dry !== 'boolean') return NextResponse.json({ error: '"dry" is neither true nor false; nothing was written' }, { status: 400 })

  // ---- one project, by hand ----
  if (body.project_id !== undefined || body.channel !== undefined) {
    if (body.dry !== undefined) return NextResponse.json({ error: '"dry" does not go with "project_id": one project by hand is always written; nothing was written' }, { status: 400 })
    const projectId = typeof body.project_id === 'string' ? body.project_id.trim() : ''
    if (!projectId) return NextResponse.json({ error: '"project_id" is missing; nothing was written' }, { status: 400 })
    if (!isBlueprintChannel(body.channel)) return NextResponse.json({ error: '"channel" is no Blueprint channel id (as blueprint-michael); nothing was written' }, { status: 400 })
    const { data, error } = await supabase.from('intent_projects').update({ owner_channel: body.channel }).eq('id', projectId).select('id, name')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data || !data.length) return NextResponse.json({ error: 'no project ' + projectId }, { status: 404 })
    return NextResponse.json({ ok: true, dry: false, filled: [{ id: data[0].id, name: data[0].name, channel: body.channel }], not_found: [], left: null })
  }

  // ---- every project that stores none ----
  const dry = body.dry === true
  const { data: rows, error } = await supabase.from('intent_projects').select('id, name, created_by, owner_channel').is('owner_channel', null).order('name')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const filled: { id: string; name: string | null; channel: string }[] = []
  const notFound: { id: string; name: string | null; why: string }[] = []
  for (const row of (rows || []) as Row[]) {
    let channel: string | null = null
    let why = row.created_by ? 'the portal names no Blueprint channel for who created it' : 'the project does not say who created it'
    try {
      channel = await lookUpCreatorChannel(row.created_by, supabase)
    } catch (e) {
      why = 'the look-up failed: ' + (e instanceof Error ? e.message : String(e))
    }
    if (!channel || !isBlueprintChannel(channel)) {
      notFound.push({ id: row.id, name: row.name, why })
      continue
    }
    if (!dry) {
      // only a project that still stores none: a channel set in the meantime is left as it is
      const { error: writeError } = await supabase.from('intent_projects').update({ owner_channel: channel }).eq('id', row.id).is('owner_channel', null)
      if (writeError) {
        notFound.push({ id: row.id, name: row.name, why: 'found ' + channel + ', and it could not be stored: ' + writeError.message })
        continue
      }
    }
    filled.push({ id: row.id, name: row.name, channel })
  }
  return NextResponse.json({ ok: true, dry, filled, not_found: notFound, left: dry ? (rows || []).length : notFound.length })
}
