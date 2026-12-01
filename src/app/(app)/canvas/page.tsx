// DESIGNER CANVAS — /canvas redirects to the most recent project's canvas so the
// standalone route stops being the S-26 default view (Phase 1b, Tony directive).
// No projects yet → the project picker (/projects).

export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function CanvasPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data } = await supabase
    .from('intent_projects')
    .select('id')
    .order('created_at', { ascending: false })
    .limit(1)
  if (data && data[0]?.id) redirect(`/projects/${data[0].id}/canvas`)
  redirect('/projects')
}
