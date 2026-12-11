// Drawing Contract loader for the Designer Canvas tab (client).
// One fetch per mount, shared by the Drawing Contract tab and the per-room bar in the Room Studio.
// The route answers from the live canvas engine, or from Blueprint's hosted copy when the engine is down.

'use client'

import { useCallback, useEffect, useState } from 'react'
import { readDrawingContract, type DrawingContract } from '@/lib/canvas/drawing-contract'

export type DrawingContractState = {
  contract: DrawingContract | null
  /** the request still outstanding (derived — nothing is set just to say "loading") */
  loading: boolean
  error: string | null
  source: 'engine' | 'hosted' | null
}

type Settled = { contract: DrawingContract | null; error: string | null; source: 'engine' | 'hosted' | null; forRequest: number }

const NOTHING: Settled = { contract: null, error: null, source: null, forRequest: -1 }

export function useDrawingContract(enabled: boolean): [DrawingContractState, () => void] {
  const [nonce, setNonce] = useState(0)
  const [settled, setSettled] = useState<Settled>(NOTHING)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    fetch('/api/canvas/drawing-contract', { cache: 'no-store' })
      .then(async (res): Promise<Settled> => {
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean
          contract?: unknown
          source?: string
          error?: string
        }
        if (cancelled) return NOTHING
        const contract = readDrawingContract(json.contract)
        return res.ok && contract
          ? { contract, error: null, source: json.source === 'engine' ? 'engine' : 'hosted', forRequest: nonce }
          : {
              contract: null,
              error: json.error || `drawing contract unavailable (${res.status})`,
              source: null,
              forRequest: nonce,
            }
      })
      .catch((): Settled => (cancelled ? NOTHING : { contract: null, error: 'drawing contract unreachable', source: null, forRequest: nonce }))
      .then((result) => {
        if (!cancelled && result.forRequest === nonce) setSettled(result)
      })
    return () => {
      cancelled = true
    }
  }, [enabled, nonce])

  const retry = useCallback(() => setNonce((n) => n + 1), [])
  const loading = enabled && settled.forRequest !== nonce
  return [{ contract: settled.contract, loading, error: settled.error, source: settled.source }, retry]
}
