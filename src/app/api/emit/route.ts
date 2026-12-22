import { NextResponse, type NextRequest } from 'next/server'
import { buildAndEmit, serviceClient } from '@/lib/emit-core'
import { canvasPath } from '@/lib/emit-approval-check'
import type { SelectionInput } from '@/lib/contract-selection'

// POST /api/emit — programmatic emission (for tests + automation).
// Body: { "project_id": "...", "dry_run": true|false, "again": true|false, "selection"?: { cards?, builders?, rooms? } }
// (also accepts top-level selected_sheet_cards / selected_builders / selected_rooms when selection is not provided).
// A call that would write exactly what the last emission holds writes nothing and answers written:false with that
// emission's version; "again": true writes a new version anyway. A dry run reports the same under unchanged_since.
//
// A refusal answers 422 { ok: false, errors } and has written nothing. Since 18 December 2026 a room that needs 2D
// and is not approved on the Designer Canvas is such a refusal (src/lib/emit-approval-check.ts): the answer then also
// carries "waiting_approval": [{ section_code, name, review_state }], and one line of "errors" names the rooms. No
// field of the body lifts it: the approval is given on the canvas, by a person.
// (C4, Mitch's ruling of 18 December 2026) Approved means: 2d_approved on the board AND the room's own sheet approved in the
// saved canvas state. Each entry of "waiting_approval" now also says why the room waits and where to cure it:
//   "reason": "board" | "no_sheet" | "sheet_not_approved" | "named_twice" | "not_looked", "says": the same in plain words,
//   "canvas_path": the project's Designer Canvas opened for the room (a path of the app, as the Lock & Emit page links it).
// When the saved canvas state could not be looked at (none saved, a foreign copy, not readable) the answer also carries
// "approval_problem": one sentence; that is a refusal like the others (422, nothing written), never a pass.
//
// Auth: x-emit-secret header (EMIT_SECRET env) — SEPARATE from the prefill
// secret on purpose: the push secret is shared with automation that must never
// be able to lock/emit. Emission is human-driven (UI) unless this secret is
// explicitly granted.
export async function POST(request: NextRequest) {
  const secret = request.headers.get('x-emit-secret')
  if (!process.env.EMIT_SECRET) {
    return NextResponse.json({ error: 'emit secret not configured — emission is UI-only' }, { status: 503 })
  }
  if (secret !== process.env.EMIT_SECRET) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  let body: {
    project_id?: string
    dry_run?: boolean
    again?: boolean
    selection?: SelectionInput
    selected_sheet_cards?: unknown
    selected_builders?: unknown
    selected_rooms?: unknown
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 })
  }
  if (!body.project_id) {
    return NextResponse.json({ error: 'project_id required' }, { status: 400 })
  }

  const client = await serviceClient()
  if (!client) {
    return NextResponse.json({ error: 'service key not configured' }, { status: 500 })
  }

  const selection: SelectionInput | undefined =
    body.selection !== undefined
      ? body.selection
      : body.selected_sheet_cards !== undefined || body.selected_builders !== undefined || body.selected_rooms !== undefined
        ? { cards: body.selected_sheet_cards, builders: body.selected_builders, rooms: body.selected_rooms }
        : undefined

  const result = await buildAndEmit(body.project_id, null, {
    dryRun: !!body.dry_run,
    again: body.again === true,
    client,
    ...(selection !== undefined ? { selection } : {}),
  })
  if (!result.ok) {
    const projectId = String(body.project_id)
    return NextResponse.json(
      {
        ok: false,
        errors: result.errors,
        ...(result.nothingBuilt ? { nothing_built: result.nothingBuilt } : {}),
        ...(result.waitingApproval ? { waiting_approval: result.waitingApproval.map((w) => ({ ...w, canvas_path: canvasPath(projectId, w.section_code) })) } : {}),
        ...(result.approvalProblem ? { approval_problem: result.approvalProblem } : {}),
      },
      { status: 422 },
    )
  }
  return NextResponse.json({
    ok: true,
    version: result.version,
    written: result.written,
    unchanged_since: result.unchanged,
    handoff: result.handoff,
    brief_md: result.briefMd,
    // the typed contract of the emission; its warnings name a room approved on the board whose canvas sheet could not be put on the contract
    v2: { ok: result.v2.ok, stored: result.v2.stored, work_items: result.v2.work_items, errors: result.v2.errors, warnings: result.v2.warnings },
  })
}
