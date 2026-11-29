// Proxy: per-view cropped PNG (contract v2.2 — GET /api/views/:roomId/:viewId.png).

export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engineViewCrop } from '@/lib/canvas/engine'

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ roomId: string; viewId: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return new Response('unauthorized', { status: 401 })

  const { roomId, viewId } = await ctx.params
  if (!roomId || !viewId) return new Response('bad params', { status: 400 })

  const result = await engineViewCrop(roomId, viewId)
  if (!result.ok) return new Response(result.error, { status: result.status })

  return new Response(result.body, {
    headers: {
      'content-type': result.contentType,
      'cache-control': result.cacheControl ?? 'public, max-age=60',
    },
  })
}
