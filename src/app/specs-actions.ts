'use server'

// Build specs (round 3, item 1 — Tony-approved 2026-12-02): the anchor card's data.
// Framing / envelope / insulation / roof / finish specs are per-project INSTANCE data,
// so they persist as house-level decision rows (topic prefix 'specs.') — the same
// confirm-as-data pattern as every other intent line. The contract compiles them
// into house.build_specs with provenance; dependent work orders (sections, details,
// materials, energy) hard-stop when the anchor is absent.

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

/** the spec fields the anchor card compiles. topic = 'specs.' + key */
export const SPEC_FIELDS = [
  { key: 'state', label: 'State / jurisdiction', placeholder: 'e.g. TX' },
  { key: 'climate-zone', label: 'Climate zone / energy code', placeholder: 'e.g. IECC CZ 2A' },
  { key: 'framing', label: 'Framing', placeholder: 'e.g. 2x6 @ 16" OC walls + steel bar joists' },
  { key: 'envelope', label: 'Wall envelope', placeholder: 'e.g. ZIP sheathing fully taped + closed-cell spray foam' },
  { key: 'roof', label: 'Roof system', placeholder: 'e.g. standing seam over cover board on bar joists' },
  { key: 'slab', label: 'Foundation / slab', placeholder: 'e.g. slab on grade, insulated edge with lip' },
  { key: 'exterior-finish', label: 'Exterior finish system', placeholder: 'e.g. siding + metal + stone per elevations' },
  { key: 'interior-baseline', label: 'Interior baseline', placeholder: 'e.g. white oak casework, painted walls' },
] as const

export type SpecFieldKey = (typeof SPEC_FIELDS)[number]['key']

/** upsert one spec field as a house-level decision row (kind 'context': constrains work, never routed as a work item) */
export async function saveSpecField(formData: FormData) {
  const supabase = await createClient()
  const projectId = String(formData.get('project_id'))
  const roomId = String(formData.get('room_id') || '') || null
  const key = String(formData.get('key') || '').trim()
  const value = String(formData.get('value') || '').trim()
  if (!projectId || !SPEC_FIELDS.some((f) => f.key === key)) return

  const topic = 'specs.' + key
  // upsert semantics: a prior line for this field is superseded by the new wording
  const { data: existing } = await supabase
    .from('intent_decisions')
    .select('id, status, kind')
    .eq('project_id', projectId)
    .eq('topic', topic)
    .eq('status', 'active')
    .limit(1)

  if (existing && existing.length > 0) {
    if (!value) {
      // cleared = remove the line
      await supabase.from('intent_decisions').update({ status: 'removed', superseded_by: null }).eq('id', existing[0].id)
    } else {
      const { data: inserted } = await supabase
        .from('intent_decisions')
        .insert({ project_id: projectId, room_id: roomId, topic, value, source: 'manual', kind: existing[0].kind || 'context' })
        .select('id')
        .single()
      if (inserted) {
        await supabase.from('intent_decisions').update({ status: 'superseded', superseded_by: inserted.id }).eq('id', existing[0].id)
      }
    }
  } else if (value) {
    await supabase
      .from('intent_decisions')
      .insert({ project_id: projectId, room_id: roomId, topic, value, source: 'manual', kind: 'context' })
  }

  // a changed spec un-confirms the block (the confirm row is data, and it must never outlive what it confirmed)
  await supabase
    .from('intent_decisions')
    .update({ status: 'removed', superseded_by: null })
    .eq('project_id', projectId)
    .eq('topic', 'specs.confirmed')
    .eq('status', 'active')

  revalidatePath(`/projects/${projectId}`)
  if (roomId) revalidatePath(`/projects/${projectId}/rooms/${roomId}`)
}

/** confirm the whole block: one decision row, the Phase-2 pattern (data, not UI state) */
export async function confirmSpecs(formData: FormData) {
  const supabase = await createClient()
  const projectId = String(formData.get('project_id'))
  const roomId = String(formData.get('room_id') || '') || null
  if (!projectId) return

  const { data: existing } = await supabase
    .from('intent_decisions')
    .select('id, status')
    .eq('project_id', projectId)
    .eq('topic', 'specs.confirmed')
    .eq('status', 'active')
    .limit(1)
  if (existing && existing.length > 0) return

  await supabase
    .from('intent_decisions')
    .insert({ project_id: projectId, room_id: roomId, topic: 'specs.confirmed', value: 'Confirmed — the compiled spec block is the build basis for sections, details, materials and energy.', source: 'manual', kind: 'context' })

  revalidatePath(`/projects/${projectId}`)
  if (roomId) revalidatePath(`/projects/${projectId}/rooms/${roomId}`)
}
