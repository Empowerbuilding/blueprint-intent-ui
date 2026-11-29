// Proxy: sketch geometry ops (contract v2.2 — POST /api/sketches/ops).
// Offset (OF) / trim-extend (TR) math for the drawing layer.

export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engineSketchOps } from '@/lib/canvas/engine'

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
  const { op } = (body ?? {}) as { op?: unknown }
  if (typeof op !== 'string' || !op) {
    return Response.json({ ok: false, error: 'op required' }, { status: 400 })
  }

  const result = await engineSketchOps(body as { op: string })
  if (!result.ok) {
    return Response.json(
      { ok: false, error: result.error, code: result.code },
      { status: result.status >= 400 && result.status < 600 ? result.status : 502 },
    )
  }
  return Response.json(result.data)
}
