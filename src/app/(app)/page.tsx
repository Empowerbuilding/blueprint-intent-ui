// HOME — / sends a signed-in visitor straight to a canvas (matching /canvas): the project whose
// canvas this browser opened last, else the most recently created project's (20 December 2026).
// The former inbox now lives unchanged at /decisions. No projects yet → the project picker (/projects).

export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { canvasHomeHref } from '@/lib/canvas-home'
import { LAST_CANVAS_COOKIE, lastCanvasIdOf } from '@/lib/canvas/slim'

export default async function HomePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const lastId = lastCanvasIdOf((await cookies()).get(LAST_CANVAS_COOKIE)?.value)
  const home = await canvasHomeHref(supabase, lastId)
  if (home) redirect(home)
  redirect('/projects')
}
