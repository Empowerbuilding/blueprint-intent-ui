import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { saveStandardVersion } from '@/lib/standards-history'

// /api/standards — machine access to the modeling + construction-docs standards.
// Auth: x-prefill-secret header (PREFILL_SECRET env) — same as the other machine routes.
//
// GET  /api/standards                      → all active standards
// GET  /api/standards?slug=...             → one standard (404 if unknown), current live version
// GET  /api/standards?slug=...&version=N   → that exact version's content, from the version history.
//                                             The contract's context_pack pins versions; the runner fetches
//                                             by slug+version at dispatch and hard-stops on a missing pin
//                                             (never falls back to latest, never summarizes — 2026-12-02).
// POST /api/standards                      → upsert by slug (Blueprint pushes its own doc
//                                             updates back so the UI stays current as it learns)
//   body: { slug, content, expected_version, title?, description?, category?, note?, source_path?, stage? }
//   expected_version: the version this push was made from — the live version, or 0 for a document that
//   does not exist yet. Required (work order 14 December 2026): without it a push could overwrite
//   whatever was live, including an edit made in the app since.
//   stage: the stage pack the document is a part of (d1_to_d2); a push that does not name one keeps what the document has
//   categories: modeling | construction_docs | process | components

const CATEGORIES = ['modeling', 'construction_docs', 'process', 'components']

function authed(request: NextRequest) {
  const secret = request.headers.get('x-prefill-secret')
  return !!process.env.PREFILL_SECRET && secret === process.env.PREFILL_SECRET
}

function service() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createServiceClient(url, key, { auth: { persistSession: false } })
}

export async function GET(request: NextRequest) {
  if (!authed(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const supabase = service()
  if (!supabase) return NextResponse.json({ error: 'server not configured' }, { status: 500 })

  const slug = request.nextUrl.searchParams.get('slug')
  const versionParam = request.nextUrl.searchParams.get('version')

  // a pinned fetch: the exact version from the history, for a worker context pack reference.
  // Missing pin/standard/version = 404 so the runner hard-stops instead of silently reading latest.
  if (slug && versionParam) {
    const version = Number(versionParam)
    if (!Number.isInteger(version) || version < 1) return NextResponse.json({ error: 'version must be a whole number from 1' }, { status: 400 })
    const { data: std } = await supabase.from('intent_standards').select('id, slug, title').eq('slug', slug).maybeSingle()
    if (!std) return NextResponse.json({ error: `unknown slug: ${slug}` }, { status: 404 })
    const { data: ver, error: verErr } = await supabase
      .from('intent_standards_versions')
      .select('version, content, note, created_at')
      .eq('standard_id', std.id)
      .eq('version', version)
      .maybeSingle()
    if (verErr) return NextResponse.json({ error: verErr.message }, { status: 500 })
    if (!ver) return NextResponse.json({ error: `unknown version: ${slug} v${version}` }, { status: 404 })
    return NextResponse.json({ slug: std.slug, title: std.title, version: ver.version, content: ver.content, note: ver.note, created_at: ver.created_at })
  }

  let query = supabase
    .from('intent_standards')
    .select('slug, category, title, description, content, format, source_path, stage, version, updated_at')
    .eq('active', true)
    .order('slug')
  if (slug) query = query.eq('slug', slug)
  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (slug && (!data || data.length === 0)) {
    return NextResponse.json({ error: `unknown slug: ${slug}` }, { status: 404 })
  }
  return NextResponse.json(slug ? data[0] : { standards: data })
}

export async function POST(request: NextRequest) {
  if (!authed(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const supabase = service()
  if (!supabase) return NextResponse.json({ error: 'server not configured' }, { status: 500 })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid JSON' }, { status: 400 })
  }

  const slug = typeof body.slug === 'string' ? body.slug.trim() : ''
  // normalize CRLF — pushes from Windows tooling must not read as changes
  const content = typeof body.content === 'string' ? body.content.replace(/\r\n/g, '\n') : ''
  if (!slug || !content.trim()) {
    return NextResponse.json({ error: 'slug and content are required' }, { status: 400 })
  }
  const category = typeof body.category === 'string' ? body.category : 'process'
  if (!CATEGORIES.includes(category)) {
    return NextResponse.json({ error: `category must be one of ${CATEGORIES.join(', ')}` }, { status: 400 })
  }
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : slug
  const description = typeof body.description === 'string' ? body.description : ''
  const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null
  const sourcePath = typeof body.source_path === 'string' ? body.source_path : null
  const pushedBy = typeof body.pushed_by === 'string' ? body.pushed_by : 'blueprint'
  // undefined = not sent (an update keeps the document's stage); null or '' = no stage
  const stage = typeof body.stage === 'string' ? body.stage.trim() || null : body.stage === null ? null : undefined
  // every push says which version it was made from: 0 for a document that does not exist yet
  const expectedVersion = typeof body.expected_version === 'number' && Number.isInteger(body.expected_version) && body.expected_version >= 0 ? body.expected_version : null
  if (expectedVersion == null) {
    return NextResponse.json(
      { error: 'expected_version is required: the version this push was made from (the live version, or 0 for a new document)' },
      { status: 400 },
    )
  }

  const { data: existing, error: readErr } = await supabase
    .from('intent_standards')
    .select('*')
    .eq('slug', slug)
    .maybeSingle()
  if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 })
  const live = (existing as Record<string, unknown> | null) ?? null

  // optimistic concurrency: a push that was made from another version than what is live means someone
  // changed the document in between — refuse instead of clobbering
  const liveVersion = live ? Number(live.version) || 1 : 0
  if (expectedVersion !== liveVersion) {
    return NextResponse.json(
      { error: `version conflict: expected v${expectedVersion} but v${liveVersion} is live — pull, merge, re-push` },
      { status: 409 },
    )
  }

  // the document and its history row are written together (src/lib/standards-history.ts): a standard at
  // version N always has its history row
  const fields = { slug, content, category, title, description, source_path: sourcePath, ...(stage !== undefined ? { stage } : {}) }
  const saved = await saveStandardVersion(supabase, {
    existing: live,
    fields: live ? { ...fields, updated_at: new Date().toISOString() } : { ...fields, stage: stage ?? null },
    note: note || (live ? `pushed by ${pushedBy}` : `created by ${pushedBy}`),
  })
  // a push that lost the race with another save is the same conflict as above, one moment later
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.conflict ? 409 : 500 })
  return NextResponse.json(live ? { ok: true, slug, version: saved.version, updated: true } : { ok: true, slug, version: saved.version, created: true })
}
