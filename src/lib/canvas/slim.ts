// Pure helpers for Stage A slim canvas navigation (room card hrefs + ?room=<code> deep link).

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
