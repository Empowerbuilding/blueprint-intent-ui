// Proxy: engine-side room lock/unfreeze (contract v2 — POST /api/rooms/:id/lock).
// The ENGINE is the freeze authority (HTTP 423 room_frozen on locked redraws);
// this UI action lifts or restores it and gets the updated room back.

export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { engineRoomLock } from '@/lib/canvas/engine'
import { snapshotMatrix } from '@/lib/canvas-matrix'
import { isExplicitConceptCode, isExplicitSiteCode, syncConceptRoomOnLock, syncSiteRoomOnLock } from '@/lib/site-room'

const STATUSES = ['frozen', 'updated', 'approved', 'draft'] as const
type Status = (typeof STATUSES)[number]

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })

  const { id } = await ctx.params
  if (!id) return Response.json({ ok: false, error: 'room id required' }, { status: 400 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ ok: false, error: 'invalid json' }, { status: 400 })
  }
  const { status, by, reason, projectId } = (body ?? {}) as { status?: unknown; by?: unknown; reason?: unknown; projectId?: unknown }
  if (typeof status !== 'string' || !STATUSES.includes(status as Status)) {
    return Response.json(
      { ok: false, error: `status must be one of ${STATUSES.join(', ')}` },
      { status: 400 },
    )
  }
  // The project is required (work order 14 December 2026). The room's review state below is kept by room
  // number, and the same number is on every project's board: without the project, one lock changed that
  // room in every project.
  const project = typeof projectId === 'string' ? projectId.trim() : ''
  if (!project) {
    return Response.json(
      { ok: false, error: 'projectId is required: a room can only be locked for the project it belongs to. Open the project\'s canvas first.' },
      { status: 400 },
    )
  }

  const result = await engineRoomLock(
    id,
    status as Status,
    typeof by === 'string' ? by : undefined,
    typeof reason === 'string' ? reason : undefined,
    project,
  )
  if (!result.ok) {
    return Response.json(
      { ok: false, error: result.error, code: result.code },
      { status: result.status >= 400 && result.status < 600 ? result.status : 502 },
    )
  }

  // Synchronize canvas room approval with intent_rooms.review_state — this room in this project only
  if (status === 'approved' || status === 'frozen' || status === 'draft') {
    const reviewState = status === 'approved' ? '2d_approved' : 'confirmed'
    // The client answers with an error instead of throwing, so the error is read (work order of 14 December
    // 2026, second part): before, a lock the engine took but the board did not record was answered 200.
    // An update that matches no board row is not an error: the engine holds rooms that are not board rooms
    // (A400, the four-bath composite sheet), and their locks are answered 200 as before (second correction).
    const { error: boardErr } = isExplicitSiteCode(id)
      ? await syncSiteRoomOnLock(supabase, project, reviewState)
      : isExplicitConceptCode(id)
        ? await syncConceptRoomOnLock(supabase, project, reviewState)
        : await supabase
          .from('intent_rooms')
          .update({ review_state: reviewState })
          .eq('project_id', project)
          .eq('section_code', id)
    if (boardErr) {
      // The engine has taken the lock, so the canvas state is kept as after every lock.
      void snapshotMatrix(project)
      const did = status === 'draft' ? 'unlocked' : 'locked'
      const why = boardErr.message
      return Response.json(
        { ok: false, error: `The engine ${did} room ${id}, but the board could not record it: ${why}. Press it again; reload the canvas if the room looks unchanged.`, code: 'board_not_updated' },
        { status: 500 },
      )
    }
  }

  // Phase 1b: persist the project's canvas state after every lock/approve.
  void snapshotMatrix(project)

  return Response.json(result.data)
}
