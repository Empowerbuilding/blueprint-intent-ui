// DESIGNER CANVAS — project-scoped route (/projects/<id>/canvas). THE canvas surface.
// Phase 1b: passes projectId (engine scoping + matrix snapshots), the project's
// intent room codes (unmapped-room warnings), and project context for the header.

export const dynamic = 'force-dynamic'

import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { CanvasStudio } from '@/components/canvas/live/CanvasStudio'

export default async function ProjectCanvasPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data } = await supabase
    .from('intent_projects')
    .select('id, name, status')
    .eq('id', id)
    .single()
  if (!data) notFound()

  const { data: allProjects } = await supabase
    .from('intent_projects')
    .select('id, name, client, status')
    .order('created_at', { ascending: false })

  const { data: roomRows } = await supabase
    .from('intent_rooms')
    .select('section_code')
    .eq('project_id', id)
  const knownRoomIds = (roomRows ?? [])
    .map((r) => String(r.section_code ?? '').trim())
    .filter(Boolean)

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
    />
  )
}
