// Proxy: 3-Stage Design Intent Studio state (Ref-D1 Benchmark vs Project S-26).
// Session-gated. Tries the canvas engine first (:8787 /intent_3stage_state_v1.json),
// falling back to the public hosted JSON URL if engine is unreachable.

export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engine3StageState } from '@/lib/canvas/engine'

const HOSTED_STATE_URL =
  'https://ejsnbluvkqocuchifdvp.supabase.co/storage/v1/object/public/docs/blueprint/canvas-intent-s26-benchmark-20261202/intent_3stage_state_v1.json'

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })

  const engineRes = await engine3StageState()
  if (engineRes.ok && engineRes.data) {
    return Response.json(engineRes.data)
  }

  try {
    const hostedRes = await fetch(HOSTED_STATE_URL, { cache: 'no-store' })
    if (hostedRes.ok) {
      const data = await hostedRes.json()
      return Response.json({ ...data, hostedFallback: true })
    }
  } catch (e) {
    console.error('Failed to fetch hosted 3-stage state fallback:', e)
  }

  return Response.json(
    { ok: false, error: !engineRes.ok ? engineRes.error : '3-stage state unreachable' },
    { status: 502 },
  )
}
