// Phase 1b — per-project canvas persistence (intent_project_matrices).
// Snapshot: after every lock/approve/redraw-save, pull the engine's per-project
// state and upsert it into intent_project_matrices.matrix_data (Tony's schema,
// 2026-11-30). Hydrate: on canvas load, if the engine has no state for the
// project (cold start, engine scoped to another project, or engine down), serve
// the last snapshot so nothing is ever lost. All ops fail-open and never throw.

import { createClient as createServiceClient } from '@supabase/supabase-js'
import { engineState } from '@/lib/canvas/engine'

function matrixClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return null
  return createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** Pull the engine's (optionally project-scoped) state and upsert it as the project's matrix snapshot. */
export async function snapshotMatrix(projectId: string): Promise<boolean> {
  try {
    if (!projectId) return false
    const client = matrixClient()
    if (!client) return false
    const res = await engineState(projectId)
    if (!res.ok || !res.data) return false
    const { error } = await client
      .from('intent_project_matrices')
      .upsert(
        { project_id: projectId, matrix_data: res.data, updated_at: new Date().toISOString() },
        { onConflict: 'project_id' },
      )
    return !error
  } catch {
    return false
  }
}

/** Last saved snapshot for a project, or null. Never throws. */
export async function hydrateMatrix(projectId: string): Promise<Record<string, unknown> | null> {
  try {
    if (!projectId) return null
    const client = matrixClient()
    if (!client) return null
    const { data } = await client
      .from('intent_project_matrices')
      .select('matrix_data')
      .eq('project_id', projectId)
      .maybeSingle()
    const md = (data as { matrix_data?: Record<string, unknown> } | null)?.matrix_data
    return md && typeof md === 'object' ? md : null
  } catch {
    return null
  }
}
