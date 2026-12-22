'use server'

import { createClient } from '@/lib/supabase/server'
import { isHouseSection, suggestNeeds2d, suggestSheetGroup, type ScanEvidence } from '@/lib/vocab'
import { DEFAULT_PROCESS, loadProcesses } from '@/lib/processes'
import { SELECTION_PROCESSES } from '@/lib/contract-selection'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { reportIfFailed, sayActionFailed } from '@/app/action-failure'
import { NO_OWNER_CHANNEL, channelOfEmail } from '@/lib/owner-channel'

export async function signIn(formData: FormData) {
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get('email') || ''),
    password: String(formData.get('password') || ''),
  })
  if (error) {
    console.error('signIn failed:', error.status, error.code, error.message)
    redirect('/login?error=1')
  }
  redirect('/')
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function createProject(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const name = String(formData.get('name') || '').trim()
  if (!name) return
  // the process is picked by a person before anything starts on the project (Mitch 2026-11-17 08:05Z, 08:27Z): no process
  // from the list = no project. Nothing is assumed, and a value that is not in the list is never stored.
  const picked = String(formData.get('process') || '').trim()
  const processes = await loadProcesses(supabase)
  if (!processes.some((p) => p.key === picked)) {
    redirect('/projects?process_error=' + encodeURIComponent('Pick the process this project follows. Nothing was created.'))
  }
  const process = picked
  // whose project it is (17 December 2026): the Blueprint channel of the person creating it is stored on the project,
  // so the lane of its runs and the channel of its notices no longer hang on a look-up at every use. A project is
  // never created without one: a person the portal names no Blueprint channel for is told so, and nothing is created.
  let ownerChannel: string | null = null
  try {
    ownerChannel = await channelOfEmail(user?.email)
  } catch {
    ownerChannel = null
  }
  if (!ownerChannel) redirect('/projects?process_error=' + encodeURIComponent(NO_OWNER_CHANNEL))
  const row: Record<string, unknown> = { name, client: String(formData.get('client') || '') || null, created_by: user?.id ?? null, owner_channel: ownerChannel }
  if (process !== DEFAULT_PROCESS) row.process = process
  const { data, error } = await supabase
    .from('intent_projects')
    .insert(row)
    .select('id')
    .single()
  if (error || !data) return
  revalidatePath('/')
  revalidatePath('/projects')
  redirect(`/projects/${data.id}/canvas`)
}

// Standard room set from the BRIEF format (B1–B16 + house-level)
const STANDARD_ROOMS: [string, string][] = [
  ['B1', 'Entry / Foyer / Front Porch'],
  ['B2', 'Great Room / Living'],
  ['B3', 'Kitchen'],
  ['B4', 'Butler Pantry / Dining'],
  ['B5', 'Master Suite'],
  ['B6', 'Master Bath / Closet'],
  ['B7', 'Office (4th Bedroom)'],
  ['B8', 'Safe Room'],
  ['B9', 'Bed 2'],
  ['B10', 'Bed 3'],
  ['B11', 'J&J Bath'],
  ['B12', 'Half Bath'],
  ['B13', 'Mud / Laundry'],
  ['B14', 'Gym'],
  ['B15', 'Garage'],
  ['B16', 'ADU'],
  ['B17', 'Outdoor Living / Patio'],
  ['B18', 'Site / Exterior'],
  ['HOUSE', 'House-Level (global)'],
]

export async function createStandardRooms(projectId: string) {
  const supabase = await createClient()
  const rows = STANDARD_ROOMS.map(([code, name], i) => ({
    project_id: projectId,
    section_code: code,
    name,
    sort_order: i,
  }))
  await supabase.from('intent_rooms').upsert(rows, { onConflict: 'project_id,section_code' })
  revalidatePath(`/projects/${projectId}`)
}

export async function setReviewState(roomId: string, projectId: string, state: 'unreviewed' | 'defaults_accepted' | 'confirmed') {
  const supabase = await createClient()
  // A 2D-approved room is never downgraded by this control — that would discard
  // the approval silently. Reopening is its own explicit action (reopenRoom).
  const { data: room } = await supabase.from('intent_rooms').select('review_state, name, section_code, needs_2d, role, sheet_group, model_state').eq('id', roomId).single()
  if (!room) return
  if (room.review_state === '2d_approved') {
    redirect(`/projects/${projectId}/rooms/${roomId}?err2d=${encodeURIComponent('This room is 2D approved. Use "Reopen room" to change it — that discards the 2D approval.')}`)
  }
  // Mitch 2026-11-14 (Whitaker pilot): a person who marks a room reviewed with the suggested 2D answer on the card has
  // given that answer. Before this, 38 confirmed rooms went into an emission with no 2D yes / no and the typed contract
  // was not written. Only a room with NO saved answer is touched; a saved answer is never changed here.
  //   confirmed          -> the answer the card suggests (suggestNeeds2d, the same one the form preselects)
  //   defaults accepted  -> no: that button says the room is built from the defaults, without 2D drawings
  const patch: Record<string, unknown> = { review_state: state }
  if (state !== 'unreviewed' && room.needs_2d == null && !isHouseSection(String(room.section_code || ''))) {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    patch.needs_2d =
      state === 'defaults_accepted'
        ? false
        : suggestNeeds2d(
            String(room.name || ''),
            String(room.section_code || ''),
            (room as { model_state?: ScanEvidence }).model_state || null
          )
    // same ruling for the sheet group (Tony 2026-11-14, Whitaker pilot): a confirmed 2D room with no group would get no
    // interior sheet later. Only an unset group is touched; the suggestion is the room's role, same as the form preselect.
    if (patch.needs_2d === true && room.sheet_group == null) {
      patch.sheet_group = suggestSheetGroup(room.role)
    }
    patch.typed_by = user ? user.email || user.id : null
    patch.typed_at = new Date().toISOString()
  }
  if (await reportIfFailed('The review of ' + room.name, await supabase.from('intent_rooms').update(patch).eq('id', roomId))) return
  revalidatePath('/projects/' + projectId + '/emit')
  revalidatePath(`/projects/${projectId}/rooms/${roomId}`)
  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/')
}

// Quick-approve (Michael 2026-12-06: "a quick approve rooms button — rooms are good, sheet cards
// are the work" on a cleanup contract): confirm every unreviewed room in one press. Identical
// semantics to marking each room confirmed — the suggested 2D answer + sheet group are saved
// only where the room has none, 2D-approved rooms are never touched (the update only matches
// 'unreviewed'), and the who/when of the press is stamped on the room.
export async function confirmAllRooms(formData: FormData) {
  const supabase = await createClient()
  const projectId = String(formData.get('project_id') || '')
  if (!projectId) return
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data: rooms } = await supabase
    .from('intent_rooms')
    .select('id, name, section_code, needs_2d, role, sheet_group, model_state')
    .eq('project_id', projectId)
    .eq('review_state', 'unreviewed')
  let firstFailure: { message?: string } | null = null
  for (const room of (rooms || []) as { id: string; name: string; section_code: string; needs_2d: boolean | null; role: string | null; sheet_group: string | null; model_state?: ScanEvidence }[]) {
    const patch: Record<string, unknown> = {
      review_state: 'confirmed',
      typed_by: user ? user.email || user.id : null,
      typed_at: new Date().toISOString(),
    }
    if (room.needs_2d == null && !isHouseSection(String(room.section_code || ''))) {
      patch.needs_2d = suggestNeeds2d(String(room.name || ''), String(room.section_code || ''), room.model_state || null)
      if (patch.needs_2d === true && room.sheet_group == null) patch.sheet_group = suggestSheetGroup(room.role)
    }
    // the first failure is reported once after the loop; a room that did save keeps its answer
    const { error } = await supabase.from('intent_rooms').update(patch).eq('id', room.id).eq('review_state', 'unreviewed')
    if (error && !firstFailure) firstFailure = error
  }
  if (firstFailure) await sayActionFailed('The approval of every unreviewed room', firstFailure)
  revalidatePath(`/projects/${projectId}/emit`)
  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/')
}

// Explicitly give up a room's 2D approval (back to confirmed) so it can be changed.
export async function reopenRoom(roomId: string, projectId: string) {
  const supabase = await createClient()
  if (await reportIfFailed('Reopening the room', await supabase.from('intent_rooms').update({ review_state: 'confirmed' }).eq('id', roomId).eq('review_state', '2d_approved'))) return
  revalidatePath(`/projects/${projectId}/rooms/${roomId}`)
  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/')
}

// ---- decisions ----
// A topic can hold many active lines (a board push adds one per transcript line), so every
// change is addressed to ONE line by id:
//   addDecision      adds a line. It never replaces anything.
//   replaceDecision  replaces one line; the old one stays on record, crossed out under its replacement.
//   removeDecision   takes one line out of the build; it stays listed, crossed out, and can be put back.
//   restoreDecision  puts a removed line back.
// "Removed" is status 'superseded' with no superseded_by. status_changed_at records a hand
// removal / put-back so a locked contract shows as out of date (see lib/overview.ts).

function decideUrl(projectId: string, roomId: string, opts: { err?: string; anchor?: string } = {}) {
  return (
    `/projects/${projectId}/rooms/${roomId}?view=decide` +
    (opts.err ? '&err=' + encodeURIComponent(opts.err) : '') +
    (opts.anchor ? '#' + opts.anchor : '')
  )
}

function revalidateDecisions(projectId: string, roomId: string | null) {
  if (roomId) revalidatePath(`/projects/${projectId}/rooms/${roomId}`)
  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/')
}

type DecisionLine = { id: string; project_id: string; room_id: string | null; topic: string; status: string; superseded_by: string | null; kind?: string | null }

// the line a form points at — only if it really belongs to that project and room
async function findLine(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
): Promise<{ projectId: string; roomId: string; line: DecisionLine | null }> {
  const projectId = String(formData.get('project_id') || '')
  const roomId = String(formData.get('room_id') || '')
  const decisionId = String(formData.get('decision_id') || '')
  if (!projectId || !roomId || !decisionId) return { projectId, roomId, line: null }
  const { data } = await supabase
    .from('intent_decisions')
    .select('id, project_id, room_id, topic, status, superseded_by, kind')
    .eq('id', decisionId)
    .single()
  const line = data as DecisionLine | null
  return { projectId, roomId, line: line && line.project_id === projectId && line.room_id === roomId ? line : null }
}

export async function addDecision(formData: FormData) {
  const supabase = await createClient()
  const projectId = String(formData.get('project_id'))
  const roomId = String(formData.get('room_id') || '') || null
  const topic = String(formData.get('topic') || '').trim()
  const value = String(formData.get('value') || '').trim()
  const source = String(formData.get('source') || 'manual')
  const sourceRef = String(formData.get('source_ref') || '') || null
  const meetingDate = String(formData.get('meeting_date') || '') || null
  if (!topic || !value) return
  // the kind of work is optional here; it can be set on the line afterwards
  const kind = String(formData.get('kind') || '') || null
  // sheet notes (Michael 2026-12-06 — "any changes i ask for" land on the sheet card that owns
  // the sheet): the sheet a line is about, A104 / A100.2 … Uppercased and token-checked at entry
  // (schema: Mitch's 20261206031500_sheet_notes migration). Display AND drift read it for routing.
  const sheetCodeRaw = String(formData.get('sheet_code') || '').trim().toUpperCase()
  const sheetCode = /^A\d{2,3}(\.\d\w*)?$/.test(sheetCodeRaw) ? sheetCodeRaw : null
  const cardKey = String(formData.get('card_key') || '') || null

  if (await reportIfFailed('The decision line', await supabase.from('intent_decisions').insert({ project_id: projectId, room_id: roomId, topic, value, status: 'active', source, source_ref: sourceRef, meeting_date: meetingDate, ...(kind ? { kind } : {}), ...(sheetCode ? { sheet_code: sheetCode } : {}), ...(cardKey ? { params: { board_card: cardKey } } : {}) }))) return

  revalidateDecisions(projectId, roomId)
  if (cardKey) revalidatePath(`/projects/${projectId}/sheetcard/${cardKey}`)
}

export async function replaceDecision(formData: FormData) {
  const supabase = await createClient()
  const { projectId, roomId, line } = await findLine(supabase, formData)
  if (!projectId || !roomId) return
  const value = String(formData.get('value') || '').trim()
  const source = String(formData.get('source') || 'manual')
  const sourceRef = String(formData.get('source_ref') || '') || null
  const meetingDate = String(formData.get('meeting_date') || '') || null
  if (!line || line.status !== 'active') {
    redirect(decideUrl(projectId, roomId, { err: 'That line was already changed or removed. Nothing was changed.' }))
  }
  if (!value) {
    redirect(decideUrl(projectId, roomId, { err: 'The new wording was empty. Nothing was changed.', anchor: 'd-' + line.id }))
  }

  const { data: inserted, error } = await supabase
    .from('intent_decisions')
    // new wording, same kind of work (its numbers are not carried: they may no longer match the wording)
    .insert({ project_id: projectId, room_id: roomId, topic: line.topic, value, source, source_ref: sourceRef, meeting_date: meetingDate, ...(line.kind ? { kind: line.kind } : {}) })
    .select('id')
    .single()
  if (error || !inserted) {
    redirect(decideUrl(projectId, roomId, { err: 'The change could not be saved' + (error ? ': ' + error.message : '.'), anchor: 'd-' + line.id }))
  }

  // only this line, and only if it is still active
  const { error: updateError } = await supabase
    .from('intent_decisions')
    .update({ status: 'superseded', superseded_by: inserted.id })
    .eq('id', line.id)
    .eq('status', 'active')
  revalidateDecisions(projectId, roomId)
  if (updateError) {
    redirect(
      decideUrl(projectId, roomId, {
        err: 'The new line was added, but the old one could not be crossed out (' + updateError.message + '). Remove the old line by hand.',
        anchor: 'd-' + line.id,
      }),
    )
  }
  redirect(decideUrl(projectId, roomId, { anchor: 'd-' + inserted.id }))
}

export async function removeDecision(formData: FormData) {
  const supabase = await createClient()
  const { projectId, roomId, line } = await findLine(supabase, formData)
  if (!projectId || !roomId) return
  if (!line || line.status !== 'active') {
    redirect(decideUrl(projectId, roomId, { err: 'That line was already changed or removed. Nothing was changed.' }))
  }
  const { error } = await supabase
    .from('intent_decisions')
    .update({ status: 'superseded', superseded_by: null, status_changed_at: new Date().toISOString() })
    .eq('id', line.id)
    .eq('status', 'active')
  revalidateDecisions(projectId, roomId)
  if (error) redirect(decideUrl(projectId, roomId, { err: 'The line could not be removed: ' + error.message, anchor: 'd-' + line.id }))
  redirect(decideUrl(projectId, roomId, { anchor: 'd-' + line.id }))
}

export async function restoreDecision(formData: FormData) {
  const supabase = await createClient()
  const { projectId, roomId, line } = await findLine(supabase, formData)
  if (!projectId || !roomId) return
  // only a line that was removed outright; one that was replaced has a newer wording in its place
  if (!line || line.status !== 'superseded' || line.superseded_by) {
    redirect(decideUrl(projectId, roomId, { err: 'That line cannot be put back: it is already active, or it was replaced by a newer line.' }))
  }
  const { error } = await supabase
    .from('intent_decisions')
    .update({ status: 'active', status_changed_at: new Date().toISOString() })
    .eq('id', line.id)
    .eq('status', 'superseded')
  revalidateDecisions(projectId, roomId)
  if (error) redirect(decideUrl(projectId, roomId, { err: 'The line could not be put back: ' + error.message, anchor: 'd-' + line.id }))
  redirect(decideUrl(projectId, roomId, { anchor: 'd-' + line.id }))
}

export async function addOpenQuestion(formData: FormData) {
  const supabase = await createClient()
  const projectId = String(formData.get('project_id'))
  const roomId = String(formData.get('room_id') || '') || null
  const question = String(formData.get('question') || '').trim()
  if (!question) return
  if (
    await reportIfFailed(
      'The open question',
      await supabase.from('intent_open_questions').insert({
        project_id: projectId,
        room_id: roomId,
        question,
        default_if_unanswered: String(formData.get('default_if_unanswered') || '') || null,
        blocking: formData.get('blocking') === 'on',
      }),
    )
  )
    return
  if (roomId) revalidatePath(`/projects/${projectId}/rooms/${roomId}`)
  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/')
}

export async function resolveOpen(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const projectId = String(formData.get('project_id'))
  const roomId = String(formData.get('room_id') || '') || null
  const id = String(formData.get('id'))
  const answer = String(formData.get('answer') || '').trim()
  if (!answer) return
  if (await reportIfFailed('The answer', await supabase.from('intent_open_questions').update({ answer, answered_by: user?.id ?? null }).eq('id', id))) return
  if (roomId) revalidatePath(`/projects/${projectId}/rooms/${roomId}`)
  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/')
}

export async function addRedlineNote(formData: FormData) {
  const supabase = await createClient()
  const projectId = String(formData.get('project_id'))
  const roomId = String(formData.get('room_id') || '') || null
  const text = String(formData.get('text') || '').trim()
  const noteType = String(formData.get('note_type') || 'note')
  if (!text) return
  if (
    await reportIfFailed(
      'The redline note',
      await supabase.from('intent_redline_notes').insert({
        project_id: projectId,
        room_id: roomId,
        note_type: noteType,
        text,
        source_ref: String(formData.get('source_ref') || '') || null,
      }),
    )
  )
    return
  if (roomId) revalidatePath(`/projects/${projectId}/rooms/${roomId}`)
  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/')
}

// The stage shown in the UI is derived from the data (src/lib/progress.ts). The
// only statuses a person sets are the two the app cannot see for itself: the
// Revit build has started, and it has finished.
export async function setProjectStatus(projectId: string, status: string) {
  if (status !== 'building' && status !== 'done') return
  const supabase = await createClient()
  if (await reportIfFailed(status === 'done' ? 'Marking the build complete' : 'Marking the build started', await supabase.from('intent_projects').update({ status }).eq('id', projectId))) return
  revalidatePath(`/projects/${projectId}`)
  revalidatePath('/projects')
  revalidatePath('/')
}

// Change the process a project follows. Only before the first Lock & Emit: after that the contract and any
// work order were made under the old process, so the change is refused and the page says why.
export async function setProjectProcess(projectId: string, formData: FormData) {
  const supabase = await createClient()
  const picked = String(formData.get('process') || '').trim()
  const processes = await loadProcesses(supabase)
  // the Lock & Emit page switches between the two packages in place; any other "back" is ignored
  const back = String(formData.get('back') || '') === '/projects/' + projectId + '/emit' ? '/projects/' + projectId + '/emit' : '/projects/' + projectId
  if (!processes.some((p) => p.key === picked)) redirect(back + '?process_error=' + encodeURIComponent('That process is not in the list. Nothing was changed.'))
  const { data: project } = await supabase.from('intent_projects').select('id, emitted_version, process').eq('id', projectId).maybeSingle()
  if (!project) redirect('/projects')
  if (((project as { emitted_version: number | null }).emitted_version || 0) > 0) {
    // The one exception (2026-12-13): the Draft 1 core set and the Custom Contract. Each of their contracts
    // names its own package, so a project can go from one to the other at any time — a cherry-picked
    // Custom run after a Draft 1 core set, or the other way round.
    const from = String((project as { process?: string | null }).process || DEFAULT_PROCESS)
    if (!SELECTION_PROCESSES.includes(from) || !SELECTION_PROCESSES.includes(picked)) {
      redirect(back + '?process_error=' + encodeURIComponent('This project is already locked and emitted under its process. Nothing was changed.'))
    }
  }
  const { error } = await supabase.from('intent_projects').update({ process: picked }).eq('id', projectId)
  if (error) redirect(back + '?process_error=' + encodeURIComponent('The process could not be saved: ' + error.message))
  revalidatePath(back)
  revalidatePath('/projects/' + projectId)
  revalidatePath('/projects')
  revalidatePath('/')
  redirect(back + '?process_saved=1')
}

// Delete a project and everything under it. Guarded by a typed project name.
//
// Order: (1) try the project row alone — if the database cascades, that is one
// atomic statement. (2) If a foreign key blocks it, remove the children first,
// then the project. (3) Only after the rows are gone, remove the stored image
// files; anything left behind is reported, never hidden.
export async function deleteProject(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const projectId = String(formData.get('project_id') || '')
  const typed = String(formData.get('confirm_name') || '').trim()
  const { data: project } = await supabase.from('intent_projects').select('id, name').eq('id', projectId).single()
  if (!project) redirect('/projects')

  const fail: (message: string) => never = (message) =>
    redirect(`/projects/${projectId}?delete_error=${encodeURIComponent(message)}#delete`)

  if (typed !== project.name) fail('The name you typed does not match the project name. Nothing was deleted.')

  // collect stored files before the rows that point at them disappear
  const [{ data: imageRows }, { data: outlineRows }] = await Promise.all([
    supabase.from('intent_inspo_images').select('storage_path').eq('project_id', projectId),
    supabase.from('intent_outlines').select('storage_path').eq('project_id', projectId),
  ])
  const paths = (rows: { storage_path: string | null }[] | null) =>
    [...new Set((rows || []).map((r) => r.storage_path).filter((p): p is string => !!p))]
  const inspoPaths = paths(imageRows)
  const outlinePaths = paths(outlineRows)

  let { error: projectError, count } = await supabase
    .from('intent_projects')
    .delete({ count: 'exact' })
    .eq('id', projectId)

  // anything other than a foreign-key block (23503) is a real failure: stop with nothing deleted
  if (projectError && projectError.code !== '23503') {
    fail(`The project could not be deleted: ${projectError.message}. Nothing was deleted.`)
  }

  if (projectError) {
    // blocked by a child table without cascade — remove children explicitly, child-first
    const children = [
      'intent_outlines',
      'intent_emissions',
      'intent_inspo_images',
      'intent_redline_notes',
      'intent_open_questions',
      'intent_decisions',
      'intent_rooms',
    ]
    for (const table of children) {
      const { error } = await supabase.from(table).delete().eq('project_id', projectId)
      if (error) {
        fail(
          `Delete stopped at ${table}: ${error.message}. Tables before it in the list were already emptied for this project; the project itself still exists.`
        )
      }
    }
    const second = await supabase.from('intent_projects').delete({ count: 'exact' }).eq('id', projectId)
    projectError = second.error
    count = second.count
    if (projectError) {
      fail(`The project's contents were removed but the project row could not be: ${projectError.message}`)
    }
  }
  if (!count) fail('The database did not remove the project (no permission to delete). Nothing was deleted.')

  // stored files — best effort, reported
  let filesLeft = 0
  const removeFiles = async (bucket: string, list: string[]) => {
    for (let i = 0; i < list.length; i += 100) {
      const chunk = list.slice(i, i + 100)
      const { data, error } = await supabase.storage.from(bucket).remove(chunk)
      filesLeft += error ? chunk.length : chunk.length - (data?.length || 0)
    }
  }
  await removeFiles('intent-inspo', inspoPaths)
  await removeFiles('intent-outlines', outlinePaths)

  revalidatePath('/')
  revalidatePath('/projects')
  redirect(
    `/projects?deleted=${encodeURIComponent(project.name)}` + (filesLeft ? `&files_left=${filesLeft}` : '')
  )
}
