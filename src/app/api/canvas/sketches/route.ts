// Proxy: sketch persistence (contract v2.1 — GET/POST /api/sketches).
// Sketches are the drawing-layer artifact: elements + note per room, feeding
// the engine's sketch→redraw pass. POST honors x-canvas-secret engine-side.

export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engineSketchesGet, engineSketchesPost } from '@/lib/canvas/engine'

export async function GET(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })

  const room = new URL(req.url).searchParams.get('room')
  if (!room) return Response.json({ ok: false, error: 'room query param required' }, { status: 400 })

  const result = await engineSketchesGet(room)
  if (!result.ok) {
    return Response.json(
      { ok: false, error: result.error, code: result.code },
      { status: result.status >= 400 && result.status < 600 ? result.status : 502 },
    )
  }
  return Response.json(result.data)
}

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ ok: false, error: 'invalid json' }, { status: 400 })
  }
  const { roomId, mode, scale, elements, note } = (body ?? {}) as {
    roomId?: unknown
    mode?: unknown
    scale?: unknown
    elements?: unknown
    note?: unknown
  }
  if (typeof roomId !== 'string' || !roomId) {
    return Response.json({ ok: false, error: 'roomId required' }, { status: 400 })
  }
  if (!Array.isArray(elements)) {
    return Response.json({ ok: false, error: 'elements must be an array' }, { status: 400 })
  }

  const result = await engineSketchesPost({
    roomId,
    mode: mode === 'append' ? 'append' : 'replace',
    scale: typeof scale === 'string' ? scale : undefined,
    elements,
    note: typeof note === 'string' ? note : undefined,
  })
  if (!result.ok) {
    return Response.json(
      { ok: false, error: result.error, code: result.code },
      { status: result.status >= 400 && result.status < 600 ? result.status : 502 },
    )
  }
  return Response.json(result.data)
}
