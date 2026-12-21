// DESIGNER CANVAS — project-scoped route (/projects/<id>/canvas). THE canvas surface.
// Phase 1b: passes projectId (engine scoping + matrix snapshots), the project's
// intent room codes (unmapped-room warnings), and project context for the header.
// 2026-12-09: also serves the house_shell (Revit Matrix / Shell Scan pushed by
// Blueprint) + intent room review status — Building Shell is Page 1 of the tab.

export const dynamic = 'force-dynamic'

import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { CanvasStudio } from '@/components/canvas/live/CanvasStudio'
import { intentRoomStatus } from '@/lib/canvas/shell-types'
import { buildRoomIdByCode } from '@/lib/canvas/slim'
import { ensureCanvasBoardRoomsIfPresent } from '@/lib/site-room'

export default async function ProjectCanvasPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data } = await supabase
    .from('intent_projects')
    .select('id, name, status, house_shell')
    .eq('id', id)
    .single()
  if (!data) notFound()

  const { data: allProjects } = await supabase
    .from('intent_projects')
    .select('id, name, client, status')
    .order('created_at', { ascending: false })

  const { data: initialRoomRows, error: roomsError } = await supabase
    .from('intent_rooms')
    .select('id, section_code, name, review_state, needs_2d, shell_changed, role')
    .eq('project_id', id)
  const roomRows = roomsError
    ? initialRoomRows
    : await ensureCanvasBoardRoomsIfPresent(supabase, id, initialRoomRows ?? [])
  const roomIdByCode = buildRoomIdByCode(roomRows ?? [])
  const knownRoomIds = (roomRows ?? [])
    .map((r) => String(r.section_code ?? '').trim())
    .filter(Boolean)
  const intentRoomStatuses = (roomRows ?? [])
    .map((r) => ({
      code: String(r.section_code ?? '').trim(),
      name: r.name ? String(r.name) : undefined,
      status: intentRoomStatus({
        review_state: r.review_state ? String(r.review_state) : null,
        needs_2d: r.needs_2d ?? null,
        shell_changed: r.shell_changed ?? null,
      }),
    }))
    .filter((r) => r.code)

  return (
    <CanvasStudio
      projectId={String(data.id)}
      projectLabel={String(data.name)}
      projectStatus={data.status ? String(data.status) : undefined}
      allProjects={(allProjects ?? []).map((p) => ({
        id: String(p.id),
        name: String(p.name),
        client: p.client ? String(p.client) : undefined,
        status: p.status ? String(p.status) : undefined,
      }))}
      knownRoomIds={knownRoomIds}
      roomIdByCode={roomIdByCode}
      houseShell={data.house_shell ?? undefined}
      intentRoomStatuses={intentRoomStatuses}
      drawRooms={(roomRows ?? []).map((r) => ({
        code: String(r.section_code ?? '').trim(),
        name: r.name ? String(r.name) : '',
        role: r.role ? String(r.role) : null,
        needs_2d: r.needs_2d ?? null,
      }))}
    />
  )
}
