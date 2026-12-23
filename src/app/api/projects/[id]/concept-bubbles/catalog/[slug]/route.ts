export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engineConceptBubblesCatalog } from '@/lib/canvas/engine'
import {
  CONCEPT_BUBBLES_PRIVATE_HEADERS,
  authorizeConceptBubblesRequest,
} from '@/lib/concept-bubbles/server-auth'

const SAFE_SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/i

// GET /api/projects/[id]/concept-bubbles/catalog/[slug] — convert one of the 55 catalog plans to bubbles (0 disk writes).
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; slug: string }> },
) {
  const { id, slug } = await params
  const supabase = await createClient()
  const auth = await authorizeConceptBubblesRequest({ request, supabase, projectId: id })
  if (!auth.ok) {
    return Response.json(
      { ok: false, error: auth.error },
      { status: auth.status, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  if (!SAFE_SLUG.test(slug)) {
    return Response.json(
      { ok: false, error: 'Invalid catalog slug.' },
      { status: 400, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  const res = await engineConceptBubblesCatalog(id, slug)
  if (!res.ok) {
    return Response.json(
      { ok: false, error: res.error, code: res.code },
      { status: res.status, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  const raw = res.data
  const bubblesDoc = (raw.bubblesDoc ?? raw.bubbles_doc ?? raw) as Record<string, unknown>
  return Response.json(
    {
      ok: true,
      persisted: false,
      catalogSlug: slug,
      bubblesDoc,
    },
    { headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
  )
}
