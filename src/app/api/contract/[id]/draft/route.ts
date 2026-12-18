import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { buildDraft } from '@/lib/draft-contract'

// GET /api/contract/[id]/draft — the typed contract of the project's board AS IT IS NOW, before any Lock & Emit.
// For Blueprint's drawing tools, which draw the 2D design intent BEFORE the lock (automation/contract_fetch.py --draft).
// It writes nothing: no emission, no version, no status, no notice. The answer is written down, key by key, in
// DRAFT_CONTRACT_SHAPE.md of the out-pack of 18 December 2026; in short:
//   200 { draft: true, schema, project_id, project, generated_at, last_emitted_version, ok: true, errors: [], warnings,
//         contract, rooms, approval, canvas_state }
//   409 the same body with ok: false, contract: null and the reasons in errors (the board cannot be typed yet)
//   400 ?version= was given (a draft has no version)   401 no valid secret and no session   404 no such project
// There is NO "version" and NO "emitted_at" at the top level, and the contract inside says draft: true, version: 0,
// emitted_at: null: nothing that reads an emitted contract can take a draft for one.
//
// A PATH OF ITS OWN, not a query switch on /api/contract/[id]: an app that does not have this route yet answers 404
// here. With a switch (?draft=1) such an app would ignore the word and hand out the last EMITTED contract as the draft.
//
// Auth: the same as GET /api/contract/[id], never weaker: the x-prefill-secret header (machine access, read with the
// service key) OR a logged-in session (read with that person's own rights).

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const secret = request.headers.get('x-prefill-secret')
  const expected = process.env.PREFILL_SECRET

  let supabase = await createClient()
  if (secret && expected && secret === expected) {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (serviceKey) {
      supabase = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }) as typeof supabase
    }
  } else {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  if (request.nextUrl.searchParams.has('version')) {
    return NextResponse.json(
      { draft: true, error: 'a draft has no version: it is the board as it is now. For an emitted contract ask GET /api/contract/' + id + '?version=N (and &schema=2 for the typed one).' },
      { status: 400 },
    )
  }

  const answer = await buildDraft(supabase, id)
  if (!answer) return NextResponse.json({ draft: true, error: 'project not found' }, { status: 404 })
  return NextResponse.json(answer, { status: answer.ok ? 200 : 409, headers: { 'Cache-Control': 'no-store' } })
}
