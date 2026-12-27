export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { snapshotMatrix } from '@/lib/canvas-matrix'
import { engineConceptBubblesMake } from '@/lib/canvas/engine'
import {
  CONCEPT_BUBBLES_PRIVATE_HEADERS,
  authorizeConceptBubblesRequest,
} from '@/lib/concept-bubbles/server-auth'

// POST /api/projects/[id]/concept-bubbles/make — Phase 1 sync compile/pack + optional Phase 2 render job.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const auth = await authorizeConceptBubblesRequest({ request, supabase, projectId: id })
  if (!auth.ok) {
    return Response.json(
      { ok: false, error: auth.error },
      { status: auth.status, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  let body: {
    bubblesDoc?: unknown
    bubbles_doc?: unknown
    renderLive?: boolean
    render_live?: boolean
    supersedeApproved?: boolean
    supersede_approved?: boolean
  }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return Response.json(
      { ok: false, error: 'Invalid JSON body.' },
      { status: 400, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  const bubblesDoc = body?.bubblesDoc ?? body?.bubbles_doc
  if (!bubblesDoc || typeof bubblesDoc !== 'object') {
    return Response.json(
      { ok: false, error: 'bubblesDoc is required.' },
      { status: 400, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  const renderLive = Boolean(body?.renderLive ?? body?.render_live)
  const supersedeApproved = Boolean(body?.supersedeApproved ?? body?.supersede_approved)

  const res = await engineConceptBubblesMake(id, {
    bubblesDoc,
    renderLive,
    supersedeApproved,
  })
  if (!res.ok) {
    return Response.json(
      {
        ok: false,
        error: res.error,
        code: res.code,
        refusals: res.refusals,
      },
      { status: res.status, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  const renderJobId = res.data.renderJobId ?? res.data.render_job_id ?? null
  if (!renderLive || !renderJobId) {
    await snapshotMatrix(id)
  }

  return Response.json(
    { ok: true, ...res.data },
    { headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
  )
}
