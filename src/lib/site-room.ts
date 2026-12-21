// Helpers for the A100.2 Site Plan ("SITE") board row when backed by the Designer Canvas.
// Existing Revit-scanned projects start with interior rooms + HOUSE in intent_rooms and no SITE row.
// When the Designer Canvas holds entry "SITE" (or locks/approves it), these helpers ensure the
// project has its SITE row ({ section_code: 'SITE', name: 'Site Plan (A100.2)', role: 'site',
// needs_2d: true, sort_order: -1 }) without clobbering an existing SITE row's fields or approval.

import { hydrateMatrix } from '@/lib/canvas-matrix'
import { engineState } from '@/lib/canvas/engine'
import { stateProject } from '@/lib/emit-approval-check'
import type { createClient } from '@/lib/supabase/server'

export const SITE_SECTION_CODE = 'SITE'
export const SITE_DEFAULT_NAME = 'Site Plan (A100.2)'
export const SITE_SORT_ORDER = -1

const SITE_ENGINE_SEED_TIMEOUT_MS = 600
const SITE_ENGINE_OFFLINE_COOLDOWN_MS = 20_000
let engineUnreachableUntil = 0

export function resetSiteEngineReachability(): void {
  engineUnreachableUntil = 0
}

type SupabaseClient = Awaited<ReturnType<typeof createClient>>

export type CanvasBoardRoomRow = {
  id: string
  section_code: string | null
  name: string | null
  review_state: string | null
  needs_2d: boolean | null
  shell_changed: boolean | null
  role: string | null
}

export const isExplicitSiteCode = (code: unknown): boolean =>
  String(code ?? '').trim().toUpperCase() === SITE_SECTION_CODE

/**
 * True when a canvas state / matrix contains an entry whose id is exact "SITE".
 * Project id comparison is case-insensitive. When requireProjectMatch is true (live engine reads),
 * the state must carry a non-empty project_id matching projectId; unscoped or foreign states return false.
 */
export function canvasHasSiteRoom(
  state: unknown,
  projectId?: string,
  opts?: { requireProjectMatch?: boolean },
): boolean {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false
  const mine = String(projectId ?? '').trim()
  const owner = stateProject(state)
  if (opts?.requireProjectMatch) {
    if (!mine || !owner || owner.toLowerCase() !== mine.toLowerCase()) return false
  } else if (mine && owner && owner.toLowerCase() !== mine.toLowerCase()) {
    return false
  }
  const rooms = (state as { rooms?: unknown }).rooms
  if (!Array.isArray(rooms)) return false
  return rooms.some(
    (entry) =>
      !!entry &&
      typeof entry === 'object' &&
      !Array.isArray(entry) &&
      (entry as { id?: unknown }).id === SITE_SECTION_CODE,
  )
}

/**
 * Synchronize SITE on POST /api/canvas/rooms/[id]/lock:
 * - If the project already has a SITE row, update only review_state (preserving existing name and needs_2d).
 * - If missing, upsert the default SITE row with onConflict: 'project_id,section_code'.
 */
export async function syncSiteRoomOnLock(
  supabase: SupabaseClient,
  projectId: string,
  reviewState: '2d_approved' | 'confirmed',
): Promise<{ error: { message: string } | null }> {
  const { data: existingRows, error: readErr } = await supabase
    .from('intent_rooms')
    .select('id, section_code')
    .eq('project_id', projectId)
  if (readErr) return { error: readErr }

  const existing = (existingRows ?? []).find((r) => isExplicitSiteCode(r?.section_code))
  if (existing) {
    const { error } = await supabase
      .from('intent_rooms')
      .update({ review_state: reviewState })
      .eq('project_id', projectId)
      .eq('section_code', String(existing.section_code))
    return { error }
  }

  const { error } = await supabase
    .from('intent_rooms')
    .upsert(
      {
        project_id: projectId,
        section_code: SITE_SECTION_CODE,
        name: SITE_DEFAULT_NAME,
        role: 'site',
        needs_2d: true,
        review_state: reviewState,
        sort_order: SITE_SORT_ORDER,
      },
      { onConflict: 'project_id,section_code' },
    )
  return { error }
}

/**
 * On /projects/[id]/canvas load (when the initial intent_rooms read succeeded):
 * If intent_rooms has no SITE row yet, look at the saved canvas copy first, and if it has no entry
 * with id "SITE", ask the live canvas engine (requiring exact non-empty project_id match, case-insensitive).
 * Uses an insert-only write (ignoreDuplicates: true) so an existing SITE row is never overwritten;
 * if a row appeared concurrently between read and write, re-reads and returns that existing row.
 */
export async function ensureSiteRoomIfPresent<T extends CanvasBoardRoomRow>(
  supabase: SupabaseClient,
  projectId: string,
  roomRows: T[],
  matrixOverride?: unknown,
): Promise<T[]> {
  const pid = String(projectId ?? '').trim()
  if (!pid || roomRows.some((r) => isExplicitSiteCode(r?.section_code))) return roomRows

  let hasSite = false
  try {
    const matrix = matrixOverride !== undefined ? matrixOverride : await hydrateMatrix(pid)
    hasSite = canvasHasSiteRoom(matrix, pid)
  } catch {
    hasSite = false
  }

  if (!hasSite && Date.now() >= engineUnreachableUntil) {
    try {
      const live = await engineState(pid, { timeoutMs: SITE_ENGINE_SEED_TIMEOUT_MS })
      if (live.ok) {
        engineUnreachableUntil = 0
        if (canvasHasSiteRoom(live.data, pid, { requireProjectMatch: true })) {
          hasSite = true
        }
      } else {
        engineUnreachableUntil = Date.now() + SITE_ENGINE_OFFLINE_COOLDOWN_MS
      }
    } catch {
      engineUnreachableUntil = Date.now() + SITE_ENGINE_OFFLINE_COOLDOWN_MS
      hasSite = false
    }
  }

  if (!hasSite) return roomRows

  try {
    const { data: inserted, error } = await supabase
      .from('intent_rooms')
      .upsert(
        {
          project_id: pid,
          section_code: SITE_SECTION_CODE,
          name: SITE_DEFAULT_NAME,
          role: 'site',
          needs_2d: true,
          review_state: 'confirmed',
          sort_order: SITE_SORT_ORDER,
        },
        { onConflict: 'project_id,section_code', ignoreDuplicates: true },
      )
      .select('id, section_code, name, review_state, needs_2d, shell_changed, role')
      .maybeSingle()
    if (!error && inserted) {
      return [inserted as T, ...roomRows]
    }
    if (!error) {
      const { data: existingRows, error: existingErr } = await supabase
        .from('intent_rooms')
        .select('id, section_code, name, review_state, needs_2d, shell_changed, role')
        .eq('project_id', pid)
      const existing = !existingErr
        ? (existingRows ?? []).find((r) => isExplicitSiteCode(r?.section_code))
        : null
      if (existing) {
        return [existing as T, ...roomRows]
      }
    }
  } catch {
    // Fail-open on page render so a transient DB error never breaks the canvas view.
  }
  return roomRows
}
