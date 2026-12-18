import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { readPackRecord } from '@/lib/emit-pack-check'

// GET /api/processes — the processes a project can follow (key, title, description, status live|draft, sort).
// Blueprint reads this to know which stage pack a project's work order is compiled from.
// Since 17 December 2026 each row also says which pack record the app holds: pack_version, pack_keys, pack_synced_at
// (null before the first push; left out by a database that does not have the columns yet). Blueprint compares
// pack_keys with the record of its own pack to say whether the app is in step (pack_sync.py status).
//
// POST /api/processes — Blueprint writes the PACK RECORD of one process (automation/pack_sync.py push):
//   { "key": "custom", "pack_keys": { "format": 1, "stage": "custom", "pack_version": 2, "selection": true,
//                                     "cards": { "<key>": { "serves": true, "by_room": false } },
//                                     "builders": { "<key>": { "serves": true, "by_room": false, "item": false } } } }
//   200 { ok: true, key, pack_version, pack_synced_at }
//   400 { error }   the record cannot be read (the reason says what is wrong); nothing is stored
//   404 { error }   no such process
// The record says which sheet cards and builders the stage pack has work for. Lock & Emit refuses a ticked
// key nothing would be built for (src/lib/emit-pack-check.ts). The route stores only a record that check
// can read, so a record it accepted is never the reason an emit is refused as "no usable pack record".
// The record is stored as it was sent, so Blueprint finds it unchanged when it compares (pack_sync.py status).
// Auth: x-prefill-secret header (PREFILL_SECRET env) — machine-to-machine.

function service(request: NextRequest) {
  const secret = request.headers.get('x-prefill-secret')
  if (!process.env.PREFILL_SECRET || secret !== process.env.PREFILL_SECRET) {
    return { answer: NextResponse.json({ error: 'unauthorized' }, { status: 401 }), supabase: null }
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return { answer: NextResponse.json({ error: 'server not configured' }, { status: 500 }), supabase: null }
  return { answer: null, supabase: createServiceClient(url, key, { auth: { persistSession: false } }) }
}

export async function GET(request: NextRequest) {
  const { answer, supabase } = service(request)
  if (!supabase) return answer!
  // the pack columns first; a database that does not have them yet answers as before
  const withPack = await supabase.from('intent_processes').select('key, title, description, status, sort, pack_version, pack_keys, pack_synced_at').order('sort')
  const { data, error } = withPack.error ? await supabase.from('intent_processes').select('key, title, description, status, sort').order('sort') : withPack
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ processes: data || [] })
}

export async function POST(request: NextRequest) {
  const { answer, supabase } = service(request)
  if (!supabase) return answer!
  let body: { key?: unknown; pack_keys?: unknown } | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  const key = typeof body?.key === 'string' ? body.key.trim() : ''
  if (!key) return NextResponse.json({ error: 'the body names no process: "key" is missing' }, { status: 400 })
  const state = readPackRecord(key, { pack_keys: body?.pack_keys })
  if (!state.ok) return NextResponse.json({ error: 'the pack record of "' + key + '" was not stored: ' + state.why }, { status: 400 })
  const pack_synced_at = new Date().toISOString()
  const { data, error } = await supabase
    .from('intent_processes')
    .update({ pack_version: state.record.pack_version, pack_keys: body!.pack_keys, pack_synced_at })
    .eq('key', key)
    .select('key')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data || !data.length) return NextResponse.json({ error: 'no process "' + key + '" in the list of processes' }, { status: 404 })
  return NextResponse.json({ ok: true, key, pack_version: state.record.pack_version, pack_synced_at })
}
