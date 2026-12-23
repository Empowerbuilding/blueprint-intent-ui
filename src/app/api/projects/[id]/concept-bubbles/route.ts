export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engineConceptBubblesGet, engineConceptBubblesSave } from '@/lib/canvas/engine'
import { seedMichaelStarter } from '@/lib/concept-bubbles/model'
import {
  CONCEPT_BUBBLES_PRIVATE_HEADERS,
  authorizeConceptBubblesRequest,
  loadProjectExistingBasics,
} from '@/lib/concept-bubbles/server-auth'

// GET /api/projects/[id]/concept-bubbles — read project bubbles / concept / R2 auto-seeded basics (0 disk writes).
export async function GET(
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

  const seeded = await loadProjectExistingBasics(auth.dbClient, id)
  const res = await engineConceptBubblesGet(id, seeded.hasData ? seeded : undefined)
  if (!res.ok) {
    if (res.status === 504 || res.status === 404) {
      const fallbackDoc = seedMichaelStarter(seeded.basics, undefined, {
        storeys: seeded.storeys,
        frame: seeded.frame,
        seededFrom: seeded.seeded_from,
      })
      return Response.json(
        {
          ok: true,
          persisted: false,
          bubblesDoc: fallbackDoc,
          conceptPlan: null,
          seededFrom: seeded.seeded_from,
          engineOfflineFallback: true,
        },
        { headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
      )
    }
    return Response.json(
      { ok: false, error: res.error, code: res.code, refusals: res.refusals },
      { status: res.status, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  const raw = res.data
  const bubblesDoc = (raw.bubblesDoc ?? raw.bubbles_doc ?? raw) as Record<string, unknown>
  return Response.json(
    {
      ok: true,
      persisted: Boolean(raw.persisted),
      bubblesDoc,
      conceptPlan: raw.conceptPlan ?? raw.concept_plan ?? null,
      seededFrom: raw.seededFrom ?? raw.seeded_from ?? seeded.seeded_from,
    },
    { headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
  )
}

// POST /api/projects/[id]/concept-bubbles — save draft bubbles.json via engine (423 if CONCEPT frozen).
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

  let body: { bubblesDoc?: unknown; bubbles_doc?: unknown }
  try {
    body = (await request.json()) as { bubblesDoc?: unknown; bubbles_doc?: unknown }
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

  const res = await engineConceptBubblesSave(id, bubblesDoc)
  if (!res.ok) {
    return Response.json(
      { ok: false, error: res.error, code: res.code, refusals: res.refusals },
      { status: res.status, headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
    )
  }

  return Response.json(
    { ok: true, persisted: true, ...res.data },
    { headers: CONCEPT_BUBBLES_PRIVATE_HEADERS },
  )
}

export const PUT = POST
