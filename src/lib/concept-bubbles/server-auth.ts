// Server-side project access guard & R2 existing-basics loader for /api/projects/[id]/concept-bubbles/*
// Signed-in designers only (401 unsigned, 404 missing project, 403 non-owner/non-approver).

import { authorizeSiteInfoAccess } from '@/lib/site-info'
import { extractBasicsFromProjectRecords } from '@/lib/concept-bubbles/model'
import { suggestRole } from '@/lib/vocab'
import type { SeededProjectBasics } from '@/lib/concept-bubbles/types'

export const CONCEPT_BUBBLES_PRIVATE_HEADERS = {
  'cache-control': 'private, no-store, max-age=0',
} as const

export async function authorizeConceptBubblesRequest(params: {
  request: Request
  supabase: unknown
  projectId: string
}) {
  return authorizeSiteInfoAccess({
    request: params.request,
    supabase: params.supabase,
    projectId: params.projectId,
    allowMachineSecret: false,
  })
}

type DbReader = {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        order?: (col: string, opts?: { ascending?: boolean }) => { limit?: (n: number) => PromiseLike<{ data?: unknown[] | null }> }
        then?: PromiseLike<{ data?: unknown[] | null }>['then']
      }
    }
  }
}

/** R2: Load existing project room counts & framing from Supabase intent_emissions / intent_rooms + intent_decisions. */
export async function loadProjectExistingBasics(
  dbClient: unknown,
  projectId: string,
): Promise<SeededProjectBasics & { hasData: boolean }> {
  try {
    const db = dbClient as DbReader
    let emissionIntentJson: unknown = null

    try {
      const emQuery = db.from('intent_emissions').select('version, intent_json').eq('project_id', projectId)
      let emRows: unknown[] | null | undefined
      if (typeof emQuery.order === 'function') {
        const ordered = emQuery.order('version', { ascending: false })
        if (ordered && typeof ordered.limit === 'function') {
          emRows = (await ordered.limit(1)).data
        }
      } else {
        emRows = (await (emQuery as unknown as PromiseLike<{ data?: unknown[] | null }>)).data
      }
      if (Array.isArray(emRows) && emRows.length > 0) {
        const latest = [...(emRows as Array<{ version?: number; intent_json?: unknown }>)].sort(
          (a, b) => Number(b.version ?? 0) - Number(a.version ?? 0),
        )[0]
        emissionIntentJson = latest?.intent_json ?? null
      }
    } catch {
      // ignore if intent_emissions unavailable
    }

    let rooms: Array<{ section_code?: string | null; name?: string | null; role?: string | null }> = []
    try {
      const rRes = await (db
        .from('intent_rooms')
        .select('section_code, name, role')
        .eq('project_id', projectId) as unknown as PromiseLike<{
        data?: Array<{ section_code?: string | null; name?: string | null; role?: string | null }> | null
      }>)
      rooms = (rRes.data ?? []).map((r) => ({
        section_code: r.section_code ?? null,
        name: r.name ?? null,
        role: r.role ?? (r.name ? suggestRole(String(r.name)) : null),
      }))
    } catch {
      // ignore
    }

    let decisions: Array<{
      field_key?: string | null
      key?: string | null
      topic?: string | null
      value?: string | null
      decision?: string | null
    }> = []
    try {
      const dRes = await (db
        .from('intent_decisions')
        .select('*')
        .eq('project_id', projectId) as unknown as PromiseLike<{
        data?: typeof decisions | null
      }>)
      decisions = dRes.data ?? []
    } catch {
      // ignore
    }

    return extractBasicsFromProjectRecords({ emissionIntentJson, rooms, decisions })
  } catch {
    return { hasData: false, seeded_from: 'none' }
  }
}
