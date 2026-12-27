// Designer Canvas — server-side engine client.
// Talks to Blueprint's canvas_live_server.py (default 127.0.0.1:8787).
// Engine is NOT reachable from the app host until Tony routes it
// (INTENT-CANVAS-TAB-SCOPE.md §1) — every caller must handle the
// offline case gracefully. Never import from client components.

import { isDeveloperText, siteEditorMessage } from '@/lib/site-editor-messages'

import type { CanvasPictureInput } from './types'

const getEngineUrl = (): string => (process.env.CANVAS_ENGINE_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '')
const getEngineSecret = (): string => process.env.CANVAS_ENGINE_SECRET || ''

function engineHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra }
  const secret = getEngineSecret()
  if (secret) headers['x-canvas-secret'] = secret
  return headers
}

/** Phase 1b: append ?project_id=<id> for per-project engine scoping (fail-open — engine ignores it until Blueprint ships scoping). */
const withProject = (path: string, projectId?: string): string =>
  projectId ? `${path}${path.includes('?') ? '&' : '?'}project_id=${encodeURIComponent(projectId)}` : path

export type EngineResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; code?: string }

async function engineFetch<T>(
  path: string,
  init: { method?: string; body?: unknown; timeoutMs?: number; extraHeaders?: Record<string, string> },
): Promise<EngineResult<T>> {
  const { method = 'GET', body, timeoutMs = 8000, extraHeaders } = init
  const siteTimeoutKey = path.startsWith('/api/site-editor/repull')
    ? 'engine_timeout'
    : method === 'GET'
      ? 'open_timeout'
      : 'save_timeout'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${getEngineUrl()}${path}`, {
      method,
      headers: engineHeaders({
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(extraHeaders ?? {}),
      }),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: 'no-store',
    })
    const text = await res.text()
    if (!res.ok) {
      let code: string | undefined
      let message = `engine ${res.status}`
      try {
        const parsed = JSON.parse(text) as { error?: string; code?: string; message?: string }
        message = parsed.error || parsed.message || message
        code = parsed.code
      } catch {
        if (text) message = text.slice(0, 200)
      }
      if (path.startsWith('/api/site-editor') && isDeveloperText(message)) {
        message = siteEditorMessage(code === 'engine_timeout' ? siteTimeoutKey : code)
      }
      return { ok: false, status: res.status, error: message, code }
    }
    return { ok: true, data: JSON.parse(text) as T }
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError'
    const code = aborted ? 'engine_timeout' : 'engine_unreachable'
    return {
      ok: false,
      status: 504,
      error: path.startsWith('/api/site-editor')
        ? siteEditorMessage(aborted ? siteTimeoutKey : code)
        : aborted
          ? 'engine timeout'
          : 'engine unreachable',
      ...(path.startsWith('/api/site-editor') ? { code } : {}),
    }
  } finally {
    clearTimeout(timer)
  }
}

/** GET /api/health — cheap liveness probe for the "engine live/offline" badge. */
export function engineHealth(): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>('/api/health', { timeoutMs: 3000 })
}

/** GET /api/state — full StudioStateV16. Phase 1b: optional per-project scoping. */
export function engineState(
  projectId?: string,
  opts?: { timeoutMs?: number },
): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>(withProject('/api/state', projectId), {
    timeoutMs: opts?.timeoutMs ?? 10000,
  })
}

/** GET /intent_3stage_state_v1.json — 3-Stage Design Intent Studio state contract. */
export function engine3StageState(): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>('/intent_3stage_state_v1.json', { timeoutMs: 6000 })
}

/**
 * POST /api/redraw — re-render one room from spec updates.
 * Contract ask #2: frozen rooms must answer { ok:false, code:"room_frozen" }.
 */
export function engineRedraw(body: {
  roomId: string
  specUpdates: Record<string, number | string>
  /** v2.2 alias — sent alongside specUpdates until the canonical name is confirmed. */
  spec?: Record<string, number | string>
  /** Free-text "tell it what to change" note — engine should honor if present. */
  instruction?: string
  updateComposite?: boolean
  pictures?: CanvasPictureInput[]
  requestedBy?: string
},
projectId?: string,
): Promise<EngineResult<Record<string, unknown>>> {
  const payload: Record<string, unknown> = {
    roomId: body.roomId,
    specUpdates: body.specUpdates,
    ...(body.spec !== undefined ? { spec: body.spec } : {}),
    ...(body.instruction !== undefined ? { instruction: body.instruction } : {}),
    ...(body.updateComposite !== undefined ? { updateComposite: body.updateComposite } : {}),
    ...(body.pictures !== undefined ? { pictures: body.pictures } : {}),
    ...(body.requestedBy !== undefined ? { requestedBy: body.requestedBy } : {}),
  }
  return engineFetch<Record<string, unknown>>(withProject('/api/redraw', projectId), { method: 'POST', body: payload, timeoutMs: 55000 })
}

/** GET /api/drawing-contract — the drawing contract: stages, room bindings, engines, gates. */
export function engineDrawingContract(): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>('/api/drawing-contract', { timeoutMs: 6000 })
}

/** POST /api/redraw-pattern — sub-second pattern re-render. */
export function engineRedrawPattern(body: {
  patternId: string
  overrides: { wallWidthIn?: number; ceilingIn?: number; settings?: Record<string, number | string> }
},
projectId?: string,
): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>(withProject('/api/redraw-pattern', projectId), {
    method: 'POST',
    body,
    timeoutMs: 15000,
  })
}

/** Contract v2: POST /api/rooms/:id/lock — engine-authoritative freeze/unlock. */
export function engineRoomLock(
  roomId: string,
  status: 'frozen' | 'updated' | 'approved' | 'draft',
  by?: string,
  reason?: string,
  projectId?: string,
): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>(withProject(`/api/rooms/${encodeURIComponent(roomId)}/lock`, projectId), {
    method: 'POST',
    body: { status, by, reason },
    timeoutMs: 8000,
  })
}

/** Contract v2: GET /api/vectors/:roomId — CAD overlay geometry. */
export function engineVectors(roomId: string): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>(`/api/vectors/${encodeURIComponent(roomId)}`, {
    timeoutMs: 10000,
  })
}

/** Contract v2.1: GET /api/datums/:roomId — bay grids + AFF datum lines for snapping. */
export function engineDatums(roomId: string): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>(`/api/datums/${encodeURIComponent(roomId)}`, {
    timeoutMs: 8000,
  })
}

/** Contract v2.1: GET /api/sketches?room=<id> — persisted sketch per room. */
export function engineSketchesGet(roomId: string): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>(`/api/sketches?room=${encodeURIComponent(roomId)}`, {
    timeoutMs: 8000,
  })
}

/** Contract v2.1: POST /api/sketches — persist sketch elements + note (secret honored). */
export function engineSketchesPost(body: {
  roomId: string
  mode?: 'replace' | 'append'
  scale?: string
  elements: unknown[]
  note?: string
}): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>('/api/sketches', {
    method: 'POST',
    body,
    timeoutMs: 10000,
  })
}

/** Contract v2.2: GET /api/scan-view/:roomId — raw scanned shell + grids + datums. */
export function engineScanView(roomId: string): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>(`/api/scan-view/${encodeURIComponent(roomId)}`, {
    timeoutMs: 10000,
  })
}

/** Contract v2.2: GET /api/views/:roomId/:viewId.png — per-view cropped PNG. */
export async function engineViewCrop(
  roomId: string,
  viewId: string,
): Promise<
  { ok: true; body: ArrayBuffer; contentType: string; cacheControl?: string }
  | { ok: false; status: number; error: string }
> {
  const path = `${encodeURIComponent(roomId)}/${encodeURIComponent(viewId.replace(/\.png$/i, ''))}.png`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20000)
  try {
    const res = await fetch(`${getEngineUrl()}/api/views/${path}`, {
      headers: engineHeaders(),
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!res.ok) return { ok: false, status: res.status, error: `view crop failed (${res.status})` }
    const contentType = res.headers.get('content-type') || 'image/png'
    const rawCache = res.headers.get('cache-control') || ''
    const cacheControl = /immutable/i.test(rawCache)
      ? 'private, max-age=31536000, immutable'
      : rawCache || undefined
    const body = await res.arrayBuffer()
    return { ok: true, body, contentType, cacheControl }
  } catch {
    return { ok: false, status: 504, error: 'engine unreachable' }
  } finally {
    clearTimeout(timer)
  }
}

/** Contract v2.2: POST /api/sketches/ops — offset (OF) / trim (TR) geometry helpers. */
export function engineSketchOps(body: {
  op: string
  [key: string]: unknown
}): Promise<EngineResult<Record<string, unknown>>> {
  return engineFetch<Record<string, unknown>>('/api/sketches/ops', {
    method: 'POST',
    body,
    timeoutMs: 10000,
  })
}

/** GET /sheets/<file> — room PNGs + library_patterns/*.png (binary passthrough). */
export async function engineSheet(
  file: string,
): Promise<
  | { ok: true; body: ArrayBuffer; contentType: string; cacheControl?: string }
  | { ok: false; status: number; error: string }
> {
  const guarded = file.replace(/^\/+/, '')
  if (!guarded || guarded.includes('..') || guarded.includes('\\')) {
    return { ok: false, status: 400, error: 'bad sheet path' }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20000)
  try {
    const res = await fetch(`${getEngineUrl()}/sheets/${guarded}`, {
      headers: engineHeaders(),
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!res.ok) return { ok: false, status: res.status, error: `sheet fetch failed (${res.status})` }
    const contentType = res.headers.get('content-type') || 'image/png'
    // Contract v2: engine sends immutable on versioned filenames (_v<N>/_r<N>);
    // forward it so redraws at a NEW filename cache forever and old ones never go stale.
    const rawCache = res.headers.get('cache-control') || ''
    const cacheControl = /immutable/i.test(rawCache)
      ? 'private, max-age=31536000, immutable'
      : rawCache || undefined
    const body = await res.arrayBuffer()
    return { ok: true, body, contentType, cacheControl }
  } catch {
    return { ok: false, status: 504, error: 'engine unreachable' }
  } finally {
    clearTimeout(timer)
  }
}


/** GET /api/site-editor?project_id=<id> — bootstrap project lot, topo, house footprint & site_plan.json. */
export function engineSiteEditorGet(
  projectId: string,
  opts?: { timeoutMs?: number; projectName?: string },
): Promise<EngineResult<Record<string, unknown>>> {
  const pname = opts?.projectName?.trim()
  return engineFetch<Record<string, unknown>>(withProject('/api/site-editor', projectId), {
    timeoutMs: opts?.timeoutMs ?? 15000,
    ...(pname ? { extraHeaders: { 'x-project-name': encodeURIComponent(pname) } } : {}),
  })
}

/** POST /api/site-editor?project_id=<id> — atomically write site/site_plan.json and pack SITE_v<n+1>. */
export function engineSiteEditorSave(
  projectId: string,
  body: {
    sitePlan: Record<string, unknown>
    requestedBy?: string
    projectName?: string
  },
  opts?: { timeoutMs?: number },
): Promise<EngineResult<Record<string, unknown>>> {
  const pname = body.projectName?.trim()
  return engineFetch<Record<string, unknown>>(withProject('/api/site-editor', projectId), {
    method: 'POST',
    ...(pname ? { extraHeaders: { 'x-project-name': encodeURIComponent(pname) } } : {}),
    body: {
      project_id: projectId,
      sitePlan: body.sitePlan,
      site_plan: body.sitePlan,
      ...(body.requestedBy ? { requestedBy: body.requestedBy } : {}),
      ...(pname ? { project_name: pname } : {}),
    },
    timeoutMs: opts?.timeoutMs ?? 55000,
  })
}
// ---- BEGIN bubblesbuild1b (Concept Layout Bubbles engine client, SPEC.md §§5.1-5.3) ----

export type ConceptBubblesEngineError = {
  ok: false
  status: number
  error: string
  code?: string
  refusals?: Array<{
    code: string
    message: string
    bubble_ids?: string[]
    outline_target?: string
    pinned_edge?: number | null
  }>
}

export type ConceptBubblesEngineResult<T> = { ok: true; data: T } | ConceptBubblesEngineError

async function engineConceptFetch<T>(
  path: string,
  init: { method?: string; body?: unknown; timeoutMs?: number; extraHeaders?: Record<string, string> },
): Promise<ConceptBubblesEngineResult<T>> {
  const { method = 'GET', body, timeoutMs = 12000, extraHeaders } = init
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers = engineHeaders({
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(extraHeaders ?? {}),
    })
    const res = await fetch(`${getEngineUrl()}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: 'no-store',
    })
    const text = await res.text()
    if (!res.ok) {
      let code: string | undefined
      let message = `engine ${res.status}`
      let refusals: ConceptBubblesEngineError['refusals']
      try {
        const parsed = JSON.parse(text) as {
          error?: string
          message?: string
          code?: string
          refusals?: ConceptBubblesEngineError['refusals']
        }
        message = parsed.error || parsed.message || message
        code = parsed.code
        if (Array.isArray(parsed.refusals)) refusals = parsed.refusals
      } catch {
        if (text) message = text.slice(0, 200)
      }
      return { ok: false, status: res.status, error: message, code, refusals }
    }
    return { ok: true, data: JSON.parse(text) as T }
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError'
    return {
      ok: false,
      status: 504,
      error: aborted ? 'engine timeout' : 'engine unreachable',
    }
  } finally {
    clearTimeout(timer)
  }
}

/** GET /api/concept-bubbles?project_id=<id> — 0 disk writes on open (P2, R2). */
export function engineConceptBubblesGet(
  projectId: string,
  seededBasics?: unknown,
): Promise<ConceptBubblesEngineResult<Record<string, unknown>>> {
  const encodedSeed = seededBasics ? JSON.stringify(seededBasics) : null
  const base = withProject('/api/concept-bubbles', projectId)
  const path = encodedSeed ? `${base}&seeded_basics=${encodeURIComponent(encodedSeed)}` : base
  return engineConceptFetch<Record<string, unknown>>(path, {
    timeoutMs: 10000,
    extraHeaders: encodedSeed ? { 'x-seeded-basics': encodedSeed } : undefined,
  })
}

/** GET /api/concept-bubbles/catalog/<slug>?project_id=<id> — 0 disk writes (P9). */
export function engineConceptBubblesCatalog(
  projectId: string,
  slug: string,
): Promise<ConceptBubblesEngineResult<Record<string, unknown>>> {
  return engineConceptFetch<Record<string, unknown>>(
    withProject(`/api/concept-bubbles/catalog/${encodeURIComponent(slug)}`, projectId),
    { timeoutMs: 10000 },
  )
}

/** POST /api/concept-bubbles/save?project_id=<id> — persist draft bubbles.json (423 if frozen). */
export function engineConceptBubblesSave(
  projectId: string,
  bubblesDoc: unknown,
): Promise<ConceptBubblesEngineResult<Record<string, unknown>>> {
  return engineConceptFetch<Record<string, unknown>>(withProject('/api/concept-bubbles/save', projectId), {
    method: 'POST',
    body: { bubblesDoc },
    timeoutMs: 12000,
  })
}

/** POST /api/concept-bubbles/make?project_id=<id> — Phase 1 sync pack + optional Phase 2 render job. */
export function engineConceptBubblesMake(
  projectId: string,
  body: { bubblesDoc: unknown; renderLive: boolean; supersedeApproved?: boolean },
): Promise<ConceptBubblesEngineResult<Record<string, unknown>>> {
  return engineConceptFetch<Record<string, unknown>>(withProject('/api/concept-bubbles/make', projectId), {
    method: 'POST',
    body: {
      bubblesDoc: body.bubblesDoc,
      renderLive: body.renderLive,
      supersedeApproved: Boolean(body.supersedeApproved),
    },
    timeoutMs: 45000,
  })
}

/** GET /api/concept-bubbles/job/<jobId>?project_id=<id> — Phase 2 detached render job status. */
export function engineConceptBubblesJob(
  projectId: string,
  jobId: string,
): Promise<ConceptBubblesEngineResult<Record<string, unknown>>> {
  return engineConceptFetch<Record<string, unknown>>(
    withProject(`/api/concept-bubbles/job/${encodeURIComponent(jobId)}`, projectId),
    { timeoutMs: 10000 },
  )
}

// ---- END bubblesbuild1b ----
