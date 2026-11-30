import { engineState, type EngineResult } from '@/lib/canvas/engine'

export type CanvasRoomState = {
  approved: boolean
  roomVersion: string
  sheet_url: string
  spec: Record<string, unknown>
}

export type CanvasIntentState = {
  ok: boolean
  rooms: Map<string, CanvasRoomState>
  warning?: string
}

export async function fetchCanvasIntentState(roomIds?: string[]): Promise<CanvasIntentState> {
  const roomsMap = new Map<string, CanvasRoomState>()
  try {
    const res = await engineState()
    if (!res.ok || !res.data) {
      return {
        ok: false,
        rooms: roomsMap,
        warning: `Canvas engine state fetch failed: ${!res.ok ? res.error : 'no data'}`,
      }
    }

    const engineRooms = Array.isArray(res.data.rooms) ? (res.data.rooms as Array<Record<string, unknown>>) : []
    const engineBase = (process.env.CANVAS_ENGINE_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '')

    for (const r of engineRooms) {
      if (!r || typeof r !== 'object') continue
      const id = String(r.id || '').trim()
      if (!id) continue

      if (roomIds && roomIds.length > 0 && !roomIds.includes(id)) {
        continue
      }

      const status = String(r.status || 'draft').toLowerCase()
      const approved = status === 'approved'
      const roomVersion = String(r.roomVersion || 'v1')
      const rawSheet = String(r.sheetFile || r.sheetImage || '')
      const sheet_url = rawSheet
        ? rawSheet.startsWith('http')
          ? rawSheet
          : `${engineBase}/sheets/${rawSheet}`
        : ''
      const spec = (r.editableSpec && typeof r.editableSpec === 'object' ? r.editableSpec : {}) as Record<string, unknown>

      roomsMap.set(id, {
        approved,
        roomVersion,
        sheet_url,
        spec,
      })
    }

    return { ok: true, rooms: roomsMap }
  } catch (e) {
    return {
      ok: false,
      rooms: roomsMap,
      warning: `Canvas engine unreachable: ${e instanceof Error ? e.message : String(e)}`,
    }
  }
}
