// The canvas that `/` and `/canvas` open (20 December 2026, Mitch: the canvas is the home page):
// the one this browser had open last, while that project still exists; else the newest project's
// canvas; else null, and the caller sends the visitor to the project list.

import { createClient } from '@/lib/supabase/server'
import { canvasHref } from '@/lib/canvas/slim'

type Db = Awaited<ReturnType<typeof createClient>>

function firstId(rows: unknown): string | null {
  if (!Array.isArray(rows) || rows.length === 0) return null
  const id = (rows[0] as { id?: unknown } | null)?.id
  return typeof id === 'string' && id ? id : null
}

/** `lastProjectId` is the id the last-canvas cookie names (already checked to look like an id), or null. */
export async function canvasHomeHref(db: Db, lastProjectId: string | null): Promise<string | null> {
  if (lastProjectId) {
    const { data } = await db.from('intent_projects').select('id').eq('id', lastProjectId).limit(1)
    const last = firstId(data)
    if (last) return canvasHref(last)
  }
  const { data } = await db.from('intent_projects').select('id').order('created_at', { ascending: false }).limit(1)
  const newest = firstId(data)
  return newest ? canvasHref(newest) : null
}
