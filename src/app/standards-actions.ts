'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { notifyBlueprint } from '@/lib/notify'
import { editorVersionConflictReason, saveStandardVersion } from '@/lib/standards-history'

// Standards actions — humans edit the rules + context Blueprint models and
// builds construction docs by. Every save bumps the version, snapshots the
// full content into intent_standards_versions (traceable like the rulebook),
// and wakes Blueprint so it syncs its local copy. The notice goes to the channel of
// the person who made the change (src/lib/notify-channel.ts); the portal is best effort — the
// version row is the record.

export async function saveStandard(formData: FormData) {
  const supabase = await createClient()
  const id = String(formData.get('id') || '')
  // normalize line endings — browsers/OSes can submit CRLF, which would read as
  // a "change" on byte-identical content and fire a false wake
  const content = String(formData.get('content') || '').replace(/\r\n/g, '\n')
  const note = String(formData.get('note') || '').trim()
  if (!id || !content.trim()) redirect('/rulebook/standards?error=' + encodeURIComponent('The document was empty — nothing was saved.'))

  const { data: { user } } = await supabase.auth.getUser()
  const { data: std } = await supabase
    .from('intent_standards')
    .select('*')
    .eq('id', id)
    .single()
  if (!std) redirect('/rulebook/standards?error=' + encodeURIComponent('That document no longer exists.'))

  // The editor says which version it opened on (work order of 14 December 2026, third part). A document saved
  // by someone else since then is not overwritten: the person is told, and nothing is saved.
  const openedAt = Number(formData.get('expected_version'))
  if (!Number.isInteger(openedAt) || openedAt < 1) {
    // an editor opened before this field existed
    redirect(`/rulebook/standards?doc=${std.slug}&error=${encodeURIComponent('The editor does not say which version of the document it opened on, so nothing was saved. Copy your change, reload the page, and save it again.')}`)
  }
  if (openedAt !== std.version) {
    redirect(`/rulebook/standards?doc=${std.slug}&error=${encodeURIComponent(editorVersionConflictReason(openedAt, std.version))}`)
  }

  // No-op guard: identical content = nothing saved, no version bump, no Blueprint wake.
  if (content === std.content) redirect(`/rulebook/standards?doc=${std.slug}&saved=1&nochange=1`)

  // the document and its history row are written together (src/lib/standards-history.ts): when the history
  // row cannot be written the document is left as it was, and the person is told
  const saved = await saveStandardVersion(supabase, {
    existing: std as unknown as Record<string, unknown>,
    fields: { content, updated_by: user?.id ?? null, updated_at: new Date().toISOString() },
    note: note || null,
    editedBy: user?.id ?? null,
  })
  if (!saved.ok) redirect(`/rulebook/standards?doc=${std.slug}&error=${encodeURIComponent(saved.error)}`)
  const nextVersion = saved.version

  await notifyBlueprint(
    `📐 **Standards updated in the UI: ${std.title} → v${nextVersion}.**` +
    `${note ? ` Note: ${note}` : ''}` +
      ` Pull the new content: GET /api/standards?slug=${std.slug} (x-prefill-secret) and update your local copy (${std.slug}). These standards govern how you model and build construction docs — apply from the next build step onward.`,
    { email: user?.email ?? null },
  )

  revalidatePath('/rulebook/standards')
  revalidatePath('/blueprint')
  redirect(`/rulebook/standards?doc=${std.slug}&saved=1`)
}

export async function restoreVersion(formData: FormData) {
  const supabase = await createClient()
  const id = String(formData.get('id') || '')
  const version = Number(formData.get('version') || 0)
  if (!id || !version) redirect('/rulebook/standards?error=' + encodeURIComponent('Could not tell which version to restore.'))

  const { data: { user } } = await supabase.auth.getUser()
  const { data: std } = await supabase
    .from('intent_standards')
    .select('*')
    .eq('id', id)
    .single()
  if (!std) redirect('/rulebook/standards?error=' + encodeURIComponent('That document no longer exists.'))

  const { data: snap } = await supabase
    .from('intent_standards_versions')
    .select('content')
    .eq('standard_id', id)
    .eq('version', version)
    .single()
  if (!snap) redirect(`/rulebook/standards?doc=${std.slug}&error=${encodeURIComponent('That version is not in the history.')}`)

  const saved = await saveStandardVersion(supabase, {
    existing: std as unknown as Record<string, unknown>,
    fields: { content: snap.content, updated_by: user?.id ?? null, updated_at: new Date().toISOString() },
    note: `restored from v${version}`,
    editedBy: user?.id ?? null,
  })
  if (!saved.ok) redirect(`/rulebook/standards?doc=${std.slug}&error=${encodeURIComponent(saved.error)}`)
  const nextVersion = saved.version

  await notifyBlueprint(
    `📐 **Standards restored in the UI: ${std.title} → v${nextVersion} (content of v${version}).** Pull via GET /api/standards?slug=${std.slug} (x-prefill-secret).`,
    { email: user?.email ?? null },
  )

  revalidatePath('/rulebook/standards')
  revalidatePath('/blueprint')
  redirect(`/rulebook/standards?doc=${std.slug}&saved=1`)
}
