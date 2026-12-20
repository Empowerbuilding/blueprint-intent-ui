// Proxy: room redraw. Session-gated — this one MUTATES engine state,
// so the engine-side freeze guard (contract ask #2) matters here.

export const dynamic = 'force-dynamic'
export const maxDuration = 60

import { createClient } from '@/lib/supabase/server'
import { engineRedraw } from '@/lib/canvas/engine'
import type { CanvasPictureInput } from '@/lib/canvas/types'
import { snapshotMatrix } from '@/lib/canvas-matrix'

const MAX_PICTURES = 4
const MAX_PICTURES_BASE64_BYTES = 13_981_016
const MAX_PICTURES_DECODED_BYTES = 10 * 1024 * 1024
const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp'])
const ALLOWED_EXT_RE = /\.(png|jpe?g|webp)$/i
const HAS_EXT_RE = /\.[a-z0-9]+$/i
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/

function validatePictures(
  raw: unknown,
): { ok: true; pictures: CanvasPictureInput[] } | { ok: false; status: number; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, pictures: [] }
  }
  if (!Array.isArray(raw)) {
    return { ok: false, status: 400, error: 'pictures must be an array' }
  }
  if (raw.length > MAX_PICTURES) {
    return { ok: false, status: 400, error: `at most ${MAX_PICTURES} pictures allowed` }
  }

  let totalBase64Bytes = 0
  let totalDecodedBytes = 0
  const validated: CanvasPictureInput[] = []

  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i]
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, status: 400, error: `pictures[${i}] must be an object` }
    }
    const rec = item as { name?: unknown; mimeType?: unknown; dataBase64?: unknown }
    if (typeof rec.name !== 'string' || !rec.name.trim()) {
      return { ok: false, status: 400, error: `pictures[${i}].name required` }
    }
    if (rec.mimeType !== undefined && typeof rec.mimeType !== 'string') {
      return { ok: false, status: 400, error: `pictures[${i}].mimeType must be a string` }
    }
    if (typeof rec.dataBase64 !== 'string') {
      return { ok: false, status: 400, error: `pictures[${i}].dataBase64 required` }
    }

    const name = rec.name.trim()
    const lowerName = name.toLowerCase()
    const rawMime = (rec.mimeType ?? '').trim().toLowerCase()

    if (HAS_EXT_RE.test(lowerName) && !ALLOWED_EXT_RE.test(lowerName)) {
      return { ok: false, status: 400, error: `pictures[${i}] extension must be png, jpg, jpeg, or webp` }
    }
    if (rawMime && !ALLOWED_MIMES.has(rawMime)) {
      return { ok: false, status: 400, error: `pictures[${i}] mimeType must be png, jpg, jpeg, or webp` }
    }

    let mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime
    if (!mimeType) {
      if (lowerName.endsWith('.png')) mimeType = 'image/png'
      else if (lowerName.endsWith('.webp')) mimeType = 'image/webp'
      else if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) mimeType = 'image/jpeg'
      else {
        return { ok: false, status: 400, error: `pictures[${i}] must specify png, jpg, jpeg, or webp` }
      }
    }

    let rawData = rec.dataBase64.trim()
    if (rawData.length > MAX_PICTURES_BASE64_BYTES + 524_288) {
      return { ok: false, status: 413, error: 'pictures exceed 10MB decoded limit' }
    }
    if (/^data:/i.test(rawData.slice(0, 10))) {
      const sepIdx = rawData.indexOf(';base64,')
      if (sepIdx < 5 || sepIdx > 64) {
        return { ok: false, status: 400, error: `pictures[${i}] invalid data URL prefix` }
      }
      const prefixMime = rawData.slice(5, sepIdx).trim().toLowerCase()
      if (!ALLOWED_MIMES.has(prefixMime)) {
        return { ok: false, status: 400, error: `pictures[${i}] data URL mime must be png, jpg, jpeg, or webp` }
      }
      rawData = rawData.slice(sepIdx + 8)
    }
    const dataBase64 = rawData.replace(/\s+/g, '')
    totalBase64Bytes += dataBase64.length
    if (totalBase64Bytes > MAX_PICTURES_BASE64_BYTES) {
      return { ok: false, status: 413, error: 'pictures exceed 10MB decoded limit' }
    }
    if (
      !dataBase64 ||
      dataBase64.length % 4 !== 0 ||
      !BASE64_RE.test(dataBase64)
    ) {
      return { ok: false, status: 400, error: `pictures[${i}].dataBase64 must be non-empty valid base64` }
    }
    const padBytes = dataBase64.endsWith('==') ? 2 : dataBase64.endsWith('=') ? 1 : 0
    totalDecodedBytes += (dataBase64.length / 4) * 3 - padBytes
    if (totalDecodedBytes > MAX_PICTURES_DECODED_BYTES) {
      return { ok: false, status: 413, error: 'pictures exceed 10MB decoded limit' }
    }

    validated.push({ name, mimeType, dataBase64 })
  }

  return { ok: true, pictures: validated }
}

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ ok: false, error: 'invalid json' }, { status: 400 })
  }
  const { roomId, specUpdates, spec, updateComposite, instruction, pictures, projectId } = (body ?? {}) as {
    roomId?: unknown
    specUpdates?: unknown
    spec?: unknown
    updateComposite?: unknown
    instruction?: unknown
    pictures?: unknown
    projectId?: unknown
  }
  if (typeof roomId !== 'string' || !roomId) {
    return Response.json({ ok: false, error: 'roomId required' }, { status: 400 })
  }
  if (specUpdates !== undefined && (typeof specUpdates !== 'object' || specUpdates === null || Array.isArray(specUpdates))) {
    return Response.json({ ok: false, error: 'specUpdates must be an object' }, { status: 400 })
  }

  const picCheck = validatePictures(pictures)
  if (!picCheck.ok) {
    return Response.json({ ok: false, error: picCheck.error }, { status: picCheck.status })
  }

  const requestedBy = user.email ?? user.id

  const result = await engineRedraw(
    {
      roomId,
      specUpdates: (specUpdates ?? {}) as Record<string, number | string>,
      ...(spec !== undefined && typeof spec === 'object' && spec !== null
        ? { spec: spec as Record<string, number | string> }
        : {}),
      updateComposite: updateComposite === true,
      ...(typeof instruction === 'string' && instruction.trim() ? { instruction: instruction.trim() } : {}),
      ...(picCheck.pictures.length > 0 ? { pictures: picCheck.pictures } : {}),
      requestedBy,
    },
    typeof projectId === 'string' && projectId ? projectId : undefined,
  )
  if (!result.ok) {
    // Pass the engine's status + code through so the UI can react to
    // e.g. { ok:false, code:"room_frozen" } without guessing.
    return Response.json(
      { ok: false, error: result.error, code: result.code },
      { status: result.status >= 400 && result.status < 600 ? result.status : 502 },
    )
  }

  // Phase 1b: persist the project's canvas state after a successful redraw-save.
  if (typeof projectId === 'string' && projectId) {
    void snapshotMatrix(projectId)
  }

  const responseData: Record<string, unknown> = {
    ...result.data,
    ...(result.data.changeState !== undefined ? { changeState: result.data.changeState } : {}),
    ...(result.data.reason !== undefined ? { reason: result.data.reason } : {}),
    ...(result.data.requestId !== undefined ? { requestId: result.data.requestId } : {}),
    ...(result.data.checksBefore !== undefined ? { checksBefore: result.data.checksBefore } : {}),
    ...(result.data.checksAfter !== undefined ? { checksAfter: result.data.checksAfter } : {}),
  }
  return Response.json(responseData)
}
