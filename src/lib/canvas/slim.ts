// Pure helpers for Stage A slim canvas navigation (room card hrefs + ?room=<code> deep link),
// and for "the canvas is home" (20 December 2026): the address of a canvas, the project whose
// canvas a browser had open last, and where a tab left a canvas.

export function buildRoomIdByCode(
  rows: ReadonlyArray<{ id?: unknown; section_code?: unknown }>,
): Record<string, string> {
  const out: Record<string, string> = {}
  if (!Array.isArray(rows)) return out
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const id = row.id == null ? '' : String(row.id).trim()
    const code = row.section_code == null ? '' : String(row.section_code).trim()
    if (id && code) out[code] = id
  }
  return out
}

export function roomCardHref(
  projectId: string | null | undefined,
  roomIdByCode: Record<string, string> | null | undefined,
  roomOrCode: { id?: string | null; code?: string | null } | string | null | undefined,
): string | null {
  const pid = typeof projectId === 'string' ? projectId.trim() : ''
  if (!pid || !roomIdByCode || typeof roomIdByCode !== 'object' || !roomOrCode) return null

  const candidates: string[] = []
  if (typeof roomOrCode === 'string') {
    const trimmed = roomOrCode.trim()
    if (trimmed) candidates.push(trimmed)
  } else if (typeof roomOrCode === 'object') {
    const code = typeof roomOrCode.code === 'string' ? roomOrCode.code.trim() : ''
    const id = typeof roomOrCode.id === 'string' ? roomOrCode.id.trim() : ''
    if (code) candidates.push(code)
    if (id && id !== code) candidates.push(id)
  }
  if (candidates.length === 0) return null

  const entries = Object.entries(roomIdByCode)
    .map(([k, v]) => [k.trim(), typeof v === 'string' ? v.trim() : ''] as const)
    .filter(([k, v]) => Boolean(k && v))

  for (const key of candidates) {
    if (Object.hasOwn(roomIdByCode, key)) {
      const direct = typeof roomIdByCode[key] === 'string' ? roomIdByCode[key].trim() : ''
      if (direct) return `/projects/${pid}/rooms/${direct}`
    }
    const exact = entries.find(([k]) => k === key)
    if (exact) return `/projects/${pid}/rooms/${exact[1]}`
  }

  for (const key of candidates) {
    const lower = key.toLowerCase()
    const ci = entries.find(([k]) => k.toLowerCase() === lower)
    if (ci) return `/projects/${pid}/rooms/${ci[1]}`
  }

  return null
}

export function readRoomParam(search: string | null | undefined): string | null {
  if (typeof search !== 'string' || !search.trim()) return null
  const raw = new URLSearchParams(search).get('room')
  if (raw == null) return null
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

/** The address of a project's canvas. `room` (a room code) opens the canvas on that room. */
export function canvasHref(
  projectId: string | null | undefined,
  room?: string | null,
): string {
  const pid = typeof projectId === 'string' ? projectId.trim() : ''
  const code = typeof room === 'string' ? room.trim() : ''
  return `/projects/${encodeURIComponent(pid)}/canvas${code ? `?room=${encodeURIComponent(code)}` : ''}`
}

// ---- the canvas a browser opens at `/` and `/canvas` -----------------------------------------------

/** The cookie that holds the id of the project whose canvas this browser opened last. */
export const LAST_CANVAS_COOKIE = 'intent_last_canvas'

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/

/** What the browser stores when a canvas opens (`document.cookie = this`): one year, this site only. */
export function lastCanvasCookie(projectId: string, secure = true): string {
  return `${LAST_CANVAS_COOKIE}=${encodeURIComponent(projectId)}; path=/; max-age=31536000; samesite=lax${secure ? '; secure' : ''}`
}

/** The project id the cookie names, or null when it is missing or is not an id. */
export function lastCanvasIdOf(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  let id = value.trim()
  try {
    id = decodeURIComponent(id)
  } catch {
    return null
  }
  return SAFE_ID.test(id) ? id : null
}

// ---- where a tab left a canvas ---------------------------------------------------------------------

export const CANVAS_MODES = ['shell', 'rooms', '3stage', 'contract', 'library'] as const
export type CanvasMode = (typeof CANVAS_MODES)[number]

/** The tab that was open and the room that was in the middle, for one project and one browser tab. */
export interface CanvasPlace {
  mode: CanvasMode
  /** The canvas id of the open room; null when the canvas showed no room. */
  room: string | null
}

const PLACE_PREFIX = 'intent_canvas_place:'

/** Reads `window.sessionStorage` safely (strict privacy settings can throw on the getter itself). */
export function browserSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

/** Matches a `?room=` parameter against canvas rooms by id first, then room code (including `RM 114` vs `114`). */
export function findCanvasRoom<T extends { id: string; code?: string | null }>(
  rooms: ReadonlyArray<T>,
  wanted: string | null | undefined,
): T | null {
  const key = typeof wanted === 'string' ? wanted.trim() : ''
  if (!key) return null
  const byId = rooms.find((r) => r.id === key)
  if (byId) return byId
  const lower = key.toLowerCase()
  const byCode = rooms.find((r) => String(r.code ?? '').trim().toLowerCase() === lower)
  if (byCode) return byCode
  const bare = lower.replace(/^rm\s+/, '')
  return (
    rooms.find((r) => {
      const rc = String(r.code ?? '').trim().toLowerCase().replace(/^rm\s+/, '')
      return Boolean(rc && rc === bare)
    }) ?? null
  )
}

export function readCanvasPlace(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  projectId: string | null | undefined,
): CanvasPlace | null {
  if (!storage || !projectId) return null
  let raw: string | null = null
  try {
    raw = storage.getItem(PLACE_PREFIX + projectId)
  } catch {
    return null
  }
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 500) return null
  try {
    const parsed = JSON.parse(raw) as { mode?: unknown; room?: unknown } | null
    if (!parsed || typeof parsed !== 'object') return null
    if (!(CANVAS_MODES as readonly unknown[]).includes(parsed.mode)) return null
    return { mode: parsed.mode as CanvasMode, room: typeof parsed.room === 'string' && parsed.room ? parsed.room : null }
  } catch {
    return null
  }
}

export function writeCanvasPlace(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  projectId: string | null | undefined,
  place: CanvasPlace,
): void {
  if (!storage || !projectId) return
  try {
    storage.setItem(PLACE_PREFIX + projectId, JSON.stringify({ mode: place.mode, room: place.room }))
  } catch {
    // A store that is full or refused: the canvas then opens where it opens without a remembered place.
  }
}

/**
 * The room a canvas opens on when no link names one: the remembered room while the project still has it.
 * `roomIds` are the ids of the rooms the canvas holds now.
 */
export function rememberedRoomId(
  place: CanvasPlace | null | undefined,
  roomIds: ReadonlyArray<string>,
): string | null {
  const id = place?.room
  if (!id) return null
  return roomIds.includes(id) ? id : null
}
