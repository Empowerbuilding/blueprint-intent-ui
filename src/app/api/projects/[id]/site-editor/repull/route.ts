export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { isDeveloperText, siteEditorMessage } from '@/lib/site-editor-messages'
import { createClient } from '@/lib/supabase/server'
import {
  authorizeSiteInfoAccess,
  formatSiteAddress,
  loadProjectSiteInfo,
  normalizeSiteAddress,
  type SiteAddressFields,
} from '@/lib/site-info'

const PRIVATE_HEADERS = { 'cache-control': 'private, no-store, max-age=0' }

function getEngineUrl(): string {
  return (process.env.CANVAS_ENGINE_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '')
}

function getEngineSecret(): string {
  return process.env.CANVAS_ENGINE_SECRET || ''
}

export function isCompleteLotAddress(addr: Partial<SiteAddressFields> | null | undefined): addr is SiteAddressFields {
  if (!addr) return false
  return Boolean(
    typeof addr.street === 'string' &&
      addr.street.trim() &&
      typeof addr.city === 'string' &&
      addr.city.trim() &&
      typeof addr.state === 'string' &&
      addr.state.trim() &&
      typeof addr.zip === 'string' &&
      addr.zip.trim(),
  )
}

// POST /api/projects/[id]/site-editor/repull
// Authenticated with authorizeSiteInfoAccess (exact same check as /api/projects/[id]/site-editor).
// Verifies a complete lot address (street, city, state and ZIP) and proxies POST /api/site-editor/repull?project_id=<id>.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const auth = await authorizeSiteInfoAccess({
    request,
    supabase,
    projectId: id,
    allowMachineSecret: false,
  })
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status, headers: PRIVATE_HEADERS })
  }

  let body: Record<string, unknown> = {}
  try {
    const raw = await request.text()
    if (raw.trim()) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>
      }
    }
  } catch {
    return Response.json(
      { ok: false, code: 'bad_request', error: siteEditorMessage('bad_request') },
      { status: 400, headers: PRIVATE_HEADERS },
    )
  }

  let candidateAddress: SiteAddressFields | null = null
  if (body.address && typeof body.address === 'object' && !Array.isArray(body.address)) {
    const norm = normalizeSiteAddress(body.address)
    if (!norm.ok) {
      return Response.json({ ok: false, error: norm.error }, { status: norm.status, headers: PRIVATE_HEADERS })
    }
    candidateAddress = norm.value
  } else {
    const siteInfo = await loadProjectSiteInfo(auth.dbClient, id)
    candidateAddress = {
      street: siteInfo.address.street,
      city: siteInfo.address.city,
      state: siteInfo.address.state,
      zip: siteInfo.address.zip,
    }
  }

  if (!isCompleteLotAddress(candidateAddress)) {
    return Response.json(
      {
        ok: false,
        code: 'incomplete_address',
        error: siteEditorMessage('incomplete_address'),
      },
      { status: 400, headers: PRIVATE_HEADERS },
    )
  }

  const formattedAddress = formatSiteAddress(candidateAddress)
  const projectName = auth.project.name.trim()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45000)
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    const secret = getEngineSecret()
    if (secret) headers['x-canvas-secret'] = secret
    if (projectName) headers['x-project-name'] = encodeURIComponent(projectName)

    const res = await fetch(
      `${getEngineUrl()}/api/site-editor/repull?project_id=${encodeURIComponent(id)}`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          project_id: id,
          address: formattedAddress,
          ...(projectName ? { project_name: projectName } : {}),
        }),
        signal: controller.signal,
        cache: 'no-store',
      },
    )
    const text = await res.text()
    if (!res.ok) {
      let code: string | undefined
      let message = `engine ${res.status}`
      try {
        const parsed = JSON.parse(text) as { error?: string; code?: string; message?: string }
        message = parsed.error || parsed.message || message
        code = parsed.code
      } catch {
        message = `engine ${res.status}`
      }
      if (isDeveloperText(message)) {
        message = siteEditorMessage(code)
      }
      return Response.json(
        { ok: false, error: message, ...(code ? { code } : {}) },
        {
          status: res.status >= 400 && res.status < 600 ? res.status : 502,
          headers: PRIVATE_HEADERS,
        },
      )
    }

    const data = (JSON.parse(text) ?? {}) as Record<string, unknown>
    return Response.json(
      {
        ok: true,
        address: formattedAddress,
        ...data,
      },
      { headers: PRIVATE_HEADERS },
    )
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError'
    return Response.json(
      {
        ok: false,
        code: aborted ? 'engine_timeout' : 'engine_unreachable',
        error: siteEditorMessage(aborted ? 'engine_timeout' : 'engine_unreachable'),
      },
      { status: 504, headers: PRIVATE_HEADERS },
    )
  } finally {
    clearTimeout(timer)
  }
}
