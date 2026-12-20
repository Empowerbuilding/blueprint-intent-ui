// One loader for "where is every project" — used by the Inbox, the project
// list and the project page so they can never disagree.
// Queries run in parallel; joins happen in memory (same pattern as the pages).

import { createClient } from '@/lib/supabase/server'
import { projectProgress, type Progress } from '@/lib/progress'
import { loadProcesses, processOf, shapeOf, flowOf } from '@/lib/processes'
import { emittedRoomCodes, isHouseCode } from '@/lib/contract-selection'

export type ProjectRow = {
  id: string
  name: string
  client: string | null
  status: string | null
  emitted_version: number | null
  created_at: string
  process?: string | null
}
export type RoomRow = {
  id: string
  project_id: string
  section_code: string
  name: string
  review_state: string
  needs_2d: boolean | null
  area_sf: number | null
  source: string | null
}
export type QuestionRow = {
  id: string
  project_id: string
  room_id: string | null
  question: string
  default_if_unanswered: string | null
  blocking: boolean
}
export type OutlineRow = {
  id: string
  project_id: string
  room_id: string
  outline_type: string
  label: string | null
  status: string
  pushed_at: string
  checks: Record<string, unknown> | null
}

export type RunPhaseRow = {
  project_id: string
  phase_key: string
  label: string
  state: string
  note: string | null
  sort: number
  updated_at: string
}

export type ProjectOverview = {
  project: ProjectRow
  rooms: RoomRow[]
  openQuestions: QuestionRow[] // unanswered
  outlines: OutlineRow[] // superseded excluded
  unassignedImages: number
  emittedAt: string | null
  changesSinceLock: number
  phases: RunPhaseRow[] // live from the runner; empty until a run reports
  progress: Progress
}

type Stamp = { project_id: string; room_id?: string | null; created_at: string; status_changed_at?: string | null }
type EmissionOverviewRow = {
  project_id: string
  version: number
  emitted_at: string
  intent_json?: unknown
  selected_rooms?: unknown
  rooms?: unknown
}

export async function loadOverview(projectId?: string): Promise<ProjectOverview[]> {
  const supabase = await createClient()
  // each query is narrowed to one project when projectId is given
  let projectsQ = supabase.from('intent_projects').select('id, name, client, status, emitted_version, created_at')
  // which process each project follows: read on its own, so a database that does not have the column yet still lists every project
  let processQ = supabase.from('intent_projects').select('id, process')
  let roomsQ = supabase
    .from('intent_rooms')
    .select('id, project_id, section_code, name, review_state, needs_2d, area_sf, source')
  let questionsQ = supabase
    .from('intent_open_questions')
    .select('id, project_id, room_id, question, default_if_unanswered, blocking')
    .is('answer', null)
  let imagesQ = supabase.from('intent_inspo_images').select('project_id, room_id, parked, assigned_at')
  let outlinesQ = supabase
    .from('intent_outlines')
    .select('id, project_id, room_id, outline_type, label, status, pushed_at, checks')
    .neq('status', 'superseded')
  let emissionsQ = supabase
    .from('intent_emissions')
    .select('project_id, version, emitted_at, intent_json')
  // run phases (2026-11-21): what the runner is actually doing, phase by phase — empty until a run reports
  let phasesQ = supabase.from('intent_run_phases').select('project_id, phase_key, label, state, note, sort, updated_at')
  if (projectId) {
    projectsQ = projectsQ.eq('id', projectId)
    processQ = processQ.eq('id', projectId)
    roomsQ = roomsQ.eq('project_id', projectId)
    questionsQ = questionsQ.eq('project_id', projectId)
    imagesQ = imagesQ.eq('project_id', projectId)
    outlinesQ = outlinesQ.eq('project_id', projectId)
    emissionsQ = emissionsQ.eq('project_id', projectId)
    phasesQ = phasesQ.eq('project_id', projectId)
  }

  const [projectsRes, roomsRes, questionsRes, imagesRes, outlinesRes, emissionsRes, processRes, phasesRes] = await Promise.all([
    projectsQ.order('created_at', { ascending: false }),
    roomsQ.order('sort_order'),
    questionsQ.order('created_at'),
    imagesQ,
    outlinesQ.order('pushed_at'),
    emissionsQ.order('version', { ascending: false }),
    processQ,
    phasesQ.order('sort'),
  ])

  const projects = (projectsRes.data || []) as ProjectRow[]
  const processById = new Map(((processRes.data || []) as { id: string; process?: string | null }[]).map((r) => [r.id, r.process ?? null]))
  for (const p of projects) p.process = processById.get(p.id) ?? null
  // what each project's process is made of (rooms or frame lines, 2D step or none): the progress wording follows it
  const processes = await loadProcesses(supabase)
  const rooms = (roomsRes.data || []) as RoomRow[]
  const questions = (questionsRes.data || []) as QuestionRow[]
  const images = (imagesRes.data || []) as {
    project_id: string
    room_id: string | null
    parked: boolean
    assigned_at: string | null
  }[]
  const outlines = (outlinesRes.data || []) as OutlineRow[]
  let emissionRows = emissionsRes.data as EmissionOverviewRow[] | null
  if (emissionsRes.error) {
    let fallbackQ = supabase.from('intent_emissions').select('project_id, version, emitted_at')
    if (projectId) fallbackQ = fallbackQ.eq('project_id', projectId)
    const fallbackRes = await fallbackQ.order('version', { ascending: false })
    emissionRows = (fallbackRes.data || []) as EmissionOverviewRow[]
  }
  const emissions = (emissionRows || []) as EmissionOverviewRow[]

  // latest emission per project (rows arrive newest version first); M5: old emissions without selected_rooms/in_emission cover every room
  const emittedAt = new Map<string, string>()
  const latestByProject = new Map<string, EmissionOverviewRow>()
  for (const e of emissions) {
    if (!emittedAt.has(e.project_id)) {
      emittedAt.set(e.project_id, e.emitted_at)
      latestByProject.set(e.project_id, e)
    }
  }
  const emittedCodesByProject = new Map<string, string[] | null>()
  const emittedRoomIdsByProject = new Map<string, Set<string> | null>()
  for (const [pid, latest] of latestByProject.entries()) {
    const codes = emittedRoomCodes(latest.intent_json ?? { selected_rooms: latest.selected_rooms, rooms: latest.rooms })
    const pRooms = rooms.filter((r) => r.project_id === pid)
    const nonHouse = pRooms.filter((r) => !isHouseCode(r.section_code))
    const isPartial = !!codes && nonHouse.some((r) => !codes.includes(r.section_code))
    emittedCodesByProject.set(pid, codes)
    if (isPartial && codes) {
      const codeSet = new Set(codes)
      emittedRoomIdsByProject.set(
        pid,
        new Set(pRooms.filter((r) => isHouseCode(r.section_code) || codeSet.has(r.section_code)).map((r) => r.id)),
      )
    } else {
      emittedRoomIdsByProject.set(pid, null)
    }
  }
  const inLatestScope = (pid: string, roomId: string | null | undefined): boolean => {
    const allowed = emittedRoomIdsByProject.get(pid)
    return !allowed || !roomId || allowed.has(roomId)
  }

  // "changed since lock": anything added to the emitted scope after the last emit.
  // Only fetched for projects that have been emitted.
  const emittedIds = [...emittedAt.keys()]
  const changes = new Map<string, number>()
  if (emittedIds.length) {
    const [dec, ques, red] = await Promise.all([
      supabase.from('intent_decisions').select('project_id, room_id, created_at, status_changed_at').in('project_id', emittedIds),
      supabase.from('intent_open_questions').select('project_id, room_id, created_at').in('project_id', emittedIds),
      supabase.from('intent_redline_notes').select('project_id, room_id, created_at').in('project_id', emittedIds),
    ])
    const stamps = [...((dec.data || []) as Stamp[]), ...((ques.data || []) as Stamp[]), ...((red.data || []) as Stamp[])]
    for (const s of stamps) {
      const at = emittedAt.get(s.project_id)
      if (!inLatestScope(s.project_id, s.room_id)) continue
      // a decision line removed or put back by hand after the lock counts too (status_changed_at)
      if (at && (s.created_at > at || (s.status_changed_at && s.status_changed_at > at)))
        changes.set(s.project_id, (changes.get(s.project_id) || 0) + 1)
    }
    for (const i of images) {
      const at = emittedAt.get(i.project_id)
      if (!inLatestScope(i.project_id, i.room_id)) continue
      if (at && i.assigned_at && i.assigned_at > at) changes.set(i.project_id, (changes.get(i.project_id) || 0) + 1)
    }
  }

  const phasesByProject = new Map<string, RunPhaseRow[]>()
  for (const ph of (phasesRes.data || []) as RunPhaseRow[]) {
    const cur = phasesByProject.get(ph.project_id) || []
    cur.push(ph)
    phasesByProject.set(ph.project_id, cur)
  }

  return projects.map((project) => {
    const pRooms = rooms.filter((r) => r.project_id === project.id)
    const pQuestions = questions.filter((q) => q.project_id === project.id)
    const pOutlines = outlines.filter((o) => o.project_id === project.id)
    const unassignedImages = images.filter((i) => i.project_id === project.id && !i.room_id && !i.parked).length
    const changesSinceLock = changes.get(project.id) || 0
    return {
      project,
      rooms: pRooms,
      openQuestions: pQuestions,
      outlines: pOutlines,
      unassignedImages,
      emittedAt: emittedAt.get(project.id) || null,
      changesSinceLock,
      phases: phasesByProject.get(project.id) || [],
      progress: projectProgress({
        shape: shapeOf(processOf(processes, project.process)),
        flow: flowOf(processOf(processes, project.process)),
        phases: (phasesByProject.get(project.id) || []).map((p) => ({ phase_key: p.phase_key, state: p.state })),
        project,
        rooms: pRooms,
        openQuestions: pQuestions,
        unassignedImages,
        outlines: pOutlines,
        changesSinceLock,
        emittedRoomCodes: emittedCodesByProject.get(project.id) ?? null,
      }),
    }
  })
}
