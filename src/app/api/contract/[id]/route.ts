import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { ownerChannelOfProject } from '@/lib/owner-channel'

// GET /api/contract/[id]?version=N — returns the emitted intent contract
// (intent.json + BRIEF.md). Auth: x-prefill-secret header (for Blueprint /
// design-brain machine access) OR a logged-in Supabase session.
// &schema=2 returns contract v2 (typed work items) from the same emission instead:
//   200 { version, schema, contract, emitted_at }   or   409 { error, v2_errors } when that emission has no v2.
//
// The JSON answer without &schema=2 also says whose project it is, in one more top-level field:
//   channel       the Blueprint channel of the project's owner
// Since 17 December 2026 the channel is the one STORED ON THE PROJECT (intent_projects.owner_channel); the
// answer then also carries
//   channel_from  "project"
// A project that stores none is looked up as before (who created it -> the portal's list of users ->
// blueprintChannelNamed): the answer then carries "channel" WITHOUT "channel_from", and the server log
// names the project (src/lib/owner-channel.ts). A reader tells the two apart by that field.
// When the owner is not known, or has no such channel, neither field is sent. The channel the server is
// set to (the fallback of notifyChannelFor) is never sent here: a project nobody is known to own is
// given to no one's lane. automation/run_from_emission.py reads the field (CHANNEL_AT, lane_of).
//
// "owner" IS NOT SENT (job 2, 16 December 2026). The app knows the owner's name only as the portal has
// it, and lane_of takes an owner only when its first word is exactly "Michael" or "Mitch": a portal name
// "Mitchell" would be refused, and the channel is not asked once an owner is named. The channel alone
// gives the right lane. To send the name too once lane_of takes it: return { owner, channel } below.

type OwnerFields = { channel?: string; channel_from?: 'project' }

/**
 * Whose project this is: the channel stored on the project; when none is stored, the one looked up from
 * who created it (src/lib/owner-channel.ts, which reports that look-up). The look-up needs the service
 * key; without it only the stored channel is read. Any step that finds nothing, or fails, answers {}:
 * no channel, and the contract still goes out.
 */
async function ownerFieldsOf(projectId: string, client: unknown): Promise<OwnerFields> {
  try {
    const dbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    const admin = dbUrl && serviceKey ? createServiceClient(dbUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null
    const found = await ownerChannelOfProject(projectId, client, admin)
    if (!found.channel) return {}
    return found.from === 'project' ? { channel: found.channel, channel_from: 'project' } : { channel: found.channel }
  } catch {
    return {}
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const secret = request.headers.get('x-prefill-secret')
  const expected = process.env.PREFILL_SECRET

  let supabase = await createClient()
  if (secret && secret === expected) {
    // machine access with valid secret: service client
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (serviceKey) {
      supabase = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }) as typeof supabase
    }
  } else {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    }
  }

  const version = request.nextUrl.searchParams.get('version')

  if (request.nextUrl.searchParams.get('schema') === '2') {
    let q2 = supabase
      .from('intent_emissions')
      .select('version, intent_v2_json, v2_errors, emitted_at')
      .eq('project_id', id)
      .order('version', { ascending: false })
      .limit(1)
    if (version) q2 = q2.eq('version', Number(version))
    const { data: row, error: err2 } = await q2.single()
    if (err2 || !row) return NextResponse.json({ error: 'no emission found for project' }, { status: 404 })
    if (!row.intent_v2_json) {
      return NextResponse.json(
        { error: 'this emission has no contract v2 — v1 is available without &schema=2', version: row.version, v2_errors: row.v2_errors || [] },
        { status: 409 },
      )
    }
    return NextResponse.json({ version: row.version, schema: 'intent-contract/2.0', contract: row.intent_v2_json, emitted_at: row.emitted_at })
  }

  let q = supabase
    .from('intent_emissions')
    .select('version, intent_json, brief_md, emitted_at, blueprint_status')
    .eq('project_id', id)
    .order('version', { ascending: false })
    .limit(1)
  if (version) q = q.eq('version', Number(version))

  const { data, error } = await q.single()
  if (error || !data) {
    return NextResponse.json({ error: 'no emission found for project' }, { status: 404 })
  }

  const fmt = request.nextUrl.searchParams.get('format')
  if (fmt === 'brief') {
    return new NextResponse(data.brief_md, {
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    })
  }
  return NextResponse.json({ ...data, ...(await ownerFieldsOf(id, supabase)) })
}
