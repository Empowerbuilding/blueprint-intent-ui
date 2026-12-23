export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { snapshotMatrix } from '@/lib/canvas-matrix'
import { engineConceptBubblesJob } from '@/lib/canvas/engine'
import {
  CONCEPT_BUBBLES_PRIVATE_HEADERS,
  authorizeConceptBubblesRequest,
} from '@/lib/concept-bubbles/server-auth'

const SAFE_JOB_ID = /^[A-Za-z0-9._-]{1,80}$/

// GET /api/projects/[id]/concept-bubbles/job/[jobId] — poll Phase 2 detached render job status.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; jobId: string }> },
) {
  const { id, jobId } = await params
  const supabase = await createClient()
  const auth = await authorizeConceptBubblesRequest({ request, supabase, projectId: id })
  if (!auth.ok) {
    return Response.json(
      { ok: false, error: auth.error },
      { status: auth.status, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  if (!SAFE_JOB_ID.test(jobId)) {
    return Response.json(
      { ok: false, error: 'Invalid job id.' },
      { status: 400, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  const res = await engineConceptBubblesJob(id, jobId)
  if (!res.ok) {
    return Response.json(
      { ok: false, error: res.error, code: res.code },
      { status: res.status, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  if (res.data.status === 'done') {
    await snapshotMatrix(id)
  }

  return Response.json(
    { ok: true, ...res.data },
    { headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
  )
}
