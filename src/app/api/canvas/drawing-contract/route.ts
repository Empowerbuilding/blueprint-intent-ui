// Proxy: the drawing contract — how each room's design-intent drawing gets made (stages, per-room
// bindings, CAD engines, QA gates, tool upgrades). Session-gated.
// Tries the canvas engine first (:8787 /api/drawing-contract), then the public hosted copy when the
// engine is unreachable. Always answers one shape: { ok, contract, source }.

export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engineDrawingContract } from '@/lib/canvas/engine'
import { readDrawingContract } from '@/lib/canvas/drawing-contract'

// Blueprint keeps the newest contract at this fixed address (updated in place; cache-control: no-cache)
const HOSTED_CONTRACT_URL =
  'https://ejsnbluvkqocuchifdvp.supabase.co/storage/v1/object/public/docs/blueprint/intent-drawing-contract-20261210/drawing_tool_contract_v1-fcb9c76f.json'

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })

  const engineRes = await engineDrawingContract()
  if (engineRes.ok) {
    const contract = readDrawingContract(engineRes.data)
    if (contract) return Response.json({ ok: true, contract, source: 'engine' })
  }

  try {
    const hostedRes = await fetch(HOSTED_CONTRACT_URL, { cache: 'no-store' })
    if (hostedRes.ok) {
      const contract = readDrawingContract(await hostedRes.json())
      if (contract) return Response.json({ ok: true, contract, source: 'hosted' })
    }
  } catch (e) {
    console.error('drawing contract: hosted copy unreachable', e)
  }

  return Response.json(
    {
      ok: false,
      error: engineRes.ok ? 'drawing contract unreadable' : 'drawing contract unreachable (' + engineRes.error + ')',
    },
    { status: 502 },
  )
}
