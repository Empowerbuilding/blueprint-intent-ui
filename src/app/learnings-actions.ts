'use server'

// Learnings compile (round 4, Tony-corrected): compile the ledger's accepted rows into
// the learnings-<domain> standards doc — a versioned, pin-able projection. The write
// follows the standards-actions pattern (optimistic version bump + history row);
// pushed_by marks the compile path. intent_lessons stays the capture store — this
// never touches it.

import { createClient } from '@/lib/supabase/server'
import { compileDomainDoc, domainOfLesson, learningsSlug, type LedgerLesson, type LessonDomain } from '@/lib/learnings'
import { revalidatePath } from 'next/cache'

const CATEGORY: Record<LessonDomain, string> = {
  interiors: 'modeling',
  exterior: 'construction_docs',
  site: 'construction_docs',
  global: 'process',
}

export async function compileDomain(formData: FormData) {
  const supabase = await createClient()
  const domain = String(formData.get('domain') || '')
  if (!['interiors', 'exterior', 'site', 'global'].includes(domain)) return

  const { data: rows } = await supabase
    .from('intent_lessons')
    .select('id, kind, title, what_happened, accepted_rule, proposed_rule, project_name, source, source_ref, accepted_at, created_at')
    .eq('status', 'accepted')
    .order('created_at')
  const all = (rows || []) as LedgerLesson[]
  const mine = all.filter((l) => domainOfLesson(l) === domain)

  const slug = learningsSlug(domain as LessonDomain)
  const title = 'Learnings — ' + domain + ' (compiled)'
  const content =
    compileDomainDoc(domain as LessonDomain, mine) +
    '\n_Compiled ' + new Date().toISOString().slice(0, 10) + ' · ' + mine.length + ' accepted lesson' + (mine.length === 1 ? '' : 's') + ' · next compile lands as a new version._\n'

  const { data: existing } = await supabase
    .from('intent_standards')
    .select('id, version')
    .eq('slug', slug)
    .maybeSingle()

  if (existing) {
    const nextVersion = (existing.version || 1) + 1
    const { error: updErr } = await supabase
      .from('intent_standards')
      .update({ content, title, category: CATEGORY[domain as LessonDomain], version: nextVersion, updated_at: new Date().toISOString() })
      .eq('id', existing.id)
    if (updErr) return
    await supabase.from('intent_standards_versions').insert({
      standard_id: existing.id,
      version: nextVersion,
      content,
      note: 'learnings compile (' + mine.length + ' lessons, domain ' + domain + ')',
    })
  } else {
    const { data: inserted, error: insErr } = await supabase
      .from('intent_standards')
      .insert({ slug, title, content, category: CATEGORY[domain as LessonDomain], version: 1, active: true })
      .select('id')
      .single()
    if (insErr || !inserted) return
    await supabase.from('intent_standards_versions').insert({
      standard_id: inserted.id,
      version: 1,
      content,
      note: 'learnings compile (' + mine.length + ' lessons, domain ' + domain + ')',
    })
  }

  revalidatePath('/learnings')
  revalidatePath('/library')
}
