'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { buildAndEmit } from '@/lib/emit-core'
import { formSelection } from '@/lib/contract-selection'
import { analyseStoredImage } from '@/lib/inspo-analyse-run'
import { reportIfFailed } from '@/app/action-failure'

export async function assignImage(imageId: string, roomId: string | null, projectId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (
    await reportIfFailed(
      'The picture assignment',
      await supabase.from('intent_inspo_images').update({ room_id: roomId, parked: roomId === null ? true : false, assigned_by: user?.id ?? null, assigned_at: new Date().toISOString() }).eq('id', imageId),
    )
  )
    return
  revalidatePath(`/projects/${projectId}/images`)
  revalidatePath(`/projects/${projectId}`)
}

export async function unassignImage(imageId: string, projectId: string) {
  const supabase = await createClient()
  if (await reportIfFailed('Unassigning the picture', await supabase.from('intent_inspo_images').update({ room_id: null, parked: false }).eq('id', imageId))) return
  revalidatePath(`/projects/${projectId}/images`)
}

export async function assignImageForm(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const imageId = String(formData.get('image_id'))
  const projectId = String(formData.get('project_id'))
  const sel = String(formData.get('room_id') || '')
  // '' = unassigned, 'PARK' = explicitly parked, otherwise a room uuid
  const roomId = sel === '' || sel === 'PARK' ? null : sel
  const parked = sel === 'PARK'
  if (
    await reportIfFailed(
      'The picture assignment',
      await supabase.from('intent_inspo_images').update({ room_id: roomId, parked, assigned_by: user?.id ?? null, assigned_at: new Date().toISOString() }).eq('id', imageId),
    )
  )
    return
  revalidatePath(`/projects/${projectId}/images`)
  revalidatePath(`/projects/${projectId}`)
}

// "Read the picture again" on a room page: the vision analysis runs again and replaces the picture's layout details.
// Any signed-in person may press it; it changes nothing but the picture's own description, tags and details.
export async function analyseImageAgain(formData: FormData) {
  const supabase = await createClient()
  const imageId = String(formData.get('image_id') || '')
  const projectId = String(formData.get('project_id') || '')
  const roomId = String(formData.get('room_id') || '')
  const back = '/projects/' + projectId + '/rooms/' + roomId
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || !imageId) redirect(back + '?pic=failed#inspo')
  const r = await analyseStoredImage(supabase, imageId)
  revalidatePath(back)
  revalidatePath('/projects/' + projectId + '/images')
  redirect(back + (r.ok ? '?pic=read' : '?pic=failed') + '#inspo')
}

export async function emitContract(formData: FormData) {
  const supabase = await createClient()
  const projectId = String(formData.get('project_id'))
  const { data: { user } } = await supabase.auth.getUser()

  // "again" comes only from the second button of the page ("Emit the same contract again"), never from the main one
  const again = String(formData.get('again') || '') === '1'

  // the package ticked on the page rides along (2026-12-13); buildAndEmit checks every key against the
  // project's own process — the page cannot make a contract that process does not offer
  const result = await buildAndEmit(projectId, user?.id ?? null, { again, selection: formSelection(formData) })

  if (!result.ok) {
    redirect(`/projects/${projectId}/emit?error=${encodeURIComponent(result.errors.join(' · '))}`)
  }
  // nothing changed since the last emission: nothing was written and nobody was messaged (flag 52)
  if (!result.written) {
    redirect(`/projects/${projectId}/emit?same=${result.version}`)
  }

  revalidatePath(`/projects/${projectId}`)
  const v2 = result.v2.ok && result.v2.stored ? 'ok-' + result.v2.work_items : 'no-' + result.v2.errors.length
  redirect(`/projects/${projectId}/emit?emitted=${result.version}&handoff=${encodeURIComponent(result.handoff)}&v2=${v2}`)
}
