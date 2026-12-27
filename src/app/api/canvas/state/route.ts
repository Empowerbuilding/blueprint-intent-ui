// Proxy: full StudioStateV16. Session-gated.
// Phase 1b: optional ?project_id= scopes the engine call; if the engine has no
// state for the project (or is down), serve the last DB snapshot (hydratedFromDb)
// so a cold start never loses the project's canvas.

export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engineState, type EngineResult } from '@/lib/canvas/engine'
import { hydrateMatrix } from '@/lib/canvas-matrix'

export async function GET(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })

  const projectId = new URL(req.url).searchParams.get('project_id') || undefined

  let result: EngineResult<Record<string, unknown>> = await engineState(projectId)
  const engineData = result.ok ? result.data : null
  const activeConceptRenderJob =
    engineData && typeof engineData === 'object'
      ? (engineData as { activeConceptRenderJob?: unknown }).activeConceptRenderJob
      : undefined
  const rooms = engineData && typeof engineData === 'object' ? (engineData as { rooms?: unknown }).rooms : undefined
  const engineEmpty =
    !result.ok || !engineData || !Array.isArray(rooms) || (rooms as unknown[]).length === 0
  let hydratedFromDb = false

  if (engineEmpty && projectId && !activeConceptRenderJob) {
    const snap = await hydrateMatrix(projectId)
    if (snap) {
      result = { ok: true, data: snap }
      hydratedFromDb = true
    }
  }

  if (!result.ok) {
    return Response.json({ ok: false, error: result.error, code: result.code }, { status: 502 })
  }
  return Response.json(
    hydratedFromDb ? { ...result.data, hydratedFromDb: true } : result.data,
  )
}
