// Helpers for the A100.2 Site Plan ("SITE") and House Concept & Massing ("CONCEPT") board rows
// when backed by the Designer Canvas.
// Existing Revit-scanned projects start with interior rooms + HOUSE in intent_rooms and no SITE/CONCEPT row.
// When the Designer Canvas holds entry "SITE" or "CONCEPT" (or locks/approves it), these helpers ensure the
// project has its board row without clobbering an existing row's fields or approval, and without waiting
// past 600 ms on a slow or offline canvas engine.

import { hydrateMatrix } from '@/lib/canvas-matrix'
import { engineState } from '@/lib/canvas/engine'
import { stateProject } from '@/lib/emit-approval-check'
import type { createClient } from '@/lib/supabase/server'

export const SITE_SECTION_CODE = 'SITE'
export const SITE_DEFAULT_NAME = 'Site Plan (A100.2)'
export const SITE_SORT_ORDER = -1

export const CONCEPT_SECTION_CODE = 'CONCEPT'
export const CONCEPT_DEFAULT_NAME = 'House Concept & Massing'
export const CONCEPT_SORT_ORDER = SITE_SORT_ORDER - 1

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
  sort_order?: number | null
}

export const isExplicitSiteCode = (code: unknown): boolean =>
  String(code ?? '').trim().toUpperCase() === SITE_SECTION_CODE

export const isExplicitConceptCode = (code: unknown): boolean =>
  String(code ?? '').trim().toUpperCase() === CONCEPT_SECTION_CODE

function canvasHasExactRoom(
  state: unknown,
  sectionCode: string,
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
      (entry as { id?: unknown }).id === sectionCode,
  )
}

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
  return canvasHasExactRoom(state, SITE_SECTION_CODE, projectId, opts)
}

/**
 * True when a canvas state / matrix contains an entry whose id is exact "CONCEPT".
 * Same project-id scoping rules as canvasHasSiteRoom.
 */
export function canvasHasConceptRoom(
  state: unknown,
  projectId?: string,
  opts?: { requireProjectMatch?: boolean },
): boolean {
  return canvasHasExactRoom(state, CONCEPT_SECTION_CODE, projectId, opts)
}

/**
 * Synchronize SITE on POST /api/canvas/rooms/[id]/lock:
 * - Never writes or overwrites if reading intent_rooms fails.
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
  if (readErr || !Array.isArray(existingRows)) {
    return { error: readErr || { message: 'failed to read intent_rooms' } }
  }

  const existing = existingRows.find((r) => isExplicitSiteCode(r?.section_code))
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
 * Synchronize CONCEPT on POST /api/canvas/rooms/[id]/lock:
 * - Never writes or overwrites if reading intent_rooms fails.
 * - If the project already has a CONCEPT row, update only review_state (preserving existing name and needs_2d).
 * - If missing, upsert the default CONCEPT row with sort_order just before SITE.
 */
export async function syncConceptRoomOnLock(
  supabase: SupabaseClient,
  projectId: string,
  reviewState: '2d_approved' | 'confirmed',
): Promise<{ error: { message: string } | null }> {
  const { data: existingRows, error: readErr } = await supabase
    .from('intent_rooms')
    .select('id, section_code, sort_order')
    .eq('project_id', projectId)
  if (readErr || !Array.isArray(existingRows)) {
    return { error: readErr || { message: 'failed to read intent_rooms' } }
  }

  const existing = existingRows.find((r) => isExplicitConceptCode(r?.section_code))
  if (existing) {
    const { error } = await supabase
      .from('intent_rooms')
      .update({ review_state: reviewState })
      .eq('project_id', projectId)
      .eq('section_code', String(existing.section_code))
    return { error }
  }

  const siteRow = existingRows.find((r) => isExplicitSiteCode(r?.section_code))
  const sortOrder =
    siteRow && typeof (siteRow as { sort_order?: unknown }).sort_order === 'number'
      ? (siteRow as { sort_order: number }).sort_order - 1
      : CONCEPT_SORT_ORDER

  const { error } = await supabase
    .from('intent_rooms')
    .upsert(
      {
        project_id: projectId,
        section_code: CONCEPT_SECTION_CODE,
        name: CONCEPT_DEFAULT_NAME,
        role: 'concept',
        needs_2d: true,
        review_state: reviewState,
        sort_order: sortOrder,
      },
      { onConflict: 'project_id,section_code' },
    )
  return { error }
}

async function insertBoardRoomOnce<T extends CanvasBoardRoomRow>(
  supabase: SupabaseClient,
  pid: string,
  spec: {
    section_code: string
    name: string
    role: 'site' | 'concept'
    sort_order: number
    matchCode: (code: unknown) => boolean
  },
): Promise<T | null> {
  try {
    const { data: inserted, error } = await supabase
      .from('intent_rooms')
      .upsert(
        {
          project_id: pid,
          section_code: spec.section_code,
          name: spec.name,
          role: spec.role,
          needs_2d: true,
          review_state: 'confirmed',
          sort_order: spec.sort_order,
        },
        { onConflict: 'project_id,section_code', ignoreDuplicates: true },
      )
      .select('id, section_code, name, review_state, needs_2d, shell_changed, role')
      .maybeSingle()
    if (!error && inserted) {
      return inserted as T
    }
    if (!error) {
      const { data: existingRows, error: existingErr } = await supabase
        .from('intent_rooms')
        .select('id, section_code, name, review_state, needs_2d, shell_changed, role')
        .eq('project_id', pid)
      const existing = !existingErr
        ? (existingRows ?? []).find((r) => spec.matchCode(r?.section_code))
        : null
      if (existing) {
        return existing as T
      }
    }
  } catch {
    // Fail-open on page render so a transient DB error never breaks the canvas view.
  }
  return null
}

async function ensureSpecialCanvasRooms<T extends CanvasBoardRoomRow>(
  supabase: SupabaseClient,
  projectId: string,
  roomRows: T[],
  targets: { site: boolean; concept: boolean },
  matrixOverride?: unknown,
): Promise<T[]> {
  const pid = String(projectId ?? '').trim()
  const needSite = targets.site && !roomRows.some((r) => isExplicitSiteCode(r?.section_code))
  const needConcept = targets.concept && !roomRows.some((r) => isExplicitConceptCode(r?.section_code))
  if (!pid || (!needSite && !needConcept)) return roomRows

  let hasSite = false
  let hasConcept = false
  try {
    const matrix = matrixOverride !== undefined ? matrixOverride : await hydrateMatrix(pid)
    if (needSite) hasSite = canvasHasSiteRoom(matrix, pid)
    if (needConcept) hasConcept = canvasHasConceptRoom(matrix, pid)
  } catch {
    hasSite = false
    hasConcept = false
  }

  const stillLooking = (needSite && !hasSite) || (needConcept && !hasConcept)
  if (stillLooking && Date.now() >= engineUnreachableUntil) {
    try {
      const live = await engineState(pid, { timeoutMs: SITE_ENGINE_SEED_TIMEOUT_MS })
      if (live.ok) {
        engineUnreachableUntil = 0
        if (needSite && !hasSite && canvasHasSiteRoom(live.data, pid, { requireProjectMatch: true })) {
          hasSite = true
        }
        if (needConcept && !hasConcept && canvasHasConceptRoom(live.data, pid, { requireProjectMatch: true })) {
          hasConcept = true
        }
      } else {
        engineUnreachableUntil = Date.now() + SITE_ENGINE_OFFLINE_COOLDOWN_MS
      }
    } catch {
      engineUnreachableUntil = Date.now() + SITE_ENGINE_OFFLINE_COOLDOWN_MS
    }
  }

  let out = roomRows
  if (needSite && hasSite) {
    const siteRow = await insertBoardRoomOnce<T>(supabase, pid, {
      section_code: SITE_SECTION_CODE,
      name: SITE_DEFAULT_NAME,
      role: 'site',
      sort_order: SITE_SORT_ORDER,
      matchCode: isExplicitSiteCode,
    })
    if (siteRow) out = [siteRow, ...out]
  }
  if (needConcept && hasConcept) {
    const siteInOut = out.find((r) => isExplicitSiteCode(r?.section_code))
    const sortOrder =
      siteInOut && typeof siteInOut.sort_order === 'number'
        ? siteInOut.sort_order - 1
        : CONCEPT_SORT_ORDER
    const conceptRow = await insertBoardRoomOnce<T>(supabase, pid, {
      section_code: CONCEPT_SECTION_CODE,
      name: CONCEPT_DEFAULT_NAME,
      role: 'concept',
      sort_order: sortOrder,
      matchCode: isExplicitConceptCode,
    })
    if (conceptRow) out = [conceptRow, ...out]
  }
  return out
}

export async function ensureSiteRoomIfPresent<T extends CanvasBoardRoomRow>(
  supabase: SupabaseClient,
  projectId: string,
  roomRows: T[],
  matrixOverride?: unknown,
): Promise<T[]> {
  return ensureSpecialCanvasRooms(supabase, projectId, roomRows, { site: true, concept: false }, matrixOverride)
}

export async function ensureConceptRoomIfPresent<T extends CanvasBoardRoomRow>(
  supabase: SupabaseClient,
  projectId: string,
  roomRows: T[],
  matrixOverride?: unknown,
): Promise<T[]> {
  return ensureSpecialCanvasRooms(supabase, projectId, roomRows, { site: false, concept: true }, matrixOverride)
}

export async function ensureCanvasBoardRoomsIfPresent<T extends CanvasBoardRoomRow>(
  supabase: SupabaseClient,
  projectId: string,
  roomRows: T[],
  matrixOverride?: unknown,
): Promise<T[]> {
  return ensureSpecialCanvasRooms(supabase, projectId, roomRows, { site: true, concept: true }, matrixOverride)
}
