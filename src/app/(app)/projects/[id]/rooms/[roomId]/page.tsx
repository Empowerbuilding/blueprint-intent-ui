export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import {
  addDecision,
  addOpenQuestion,
  addRedlineNote,
  removeDecision,
  reopenRoom,
  replaceDecision,
  resolveOpen,
  restoreDecision,
  setReviewState,
} from '@/app/actions'
import { UnsavedGuard } from '@/components/unsaved-guard'
import { setDecisionKind, setRedlineKind, setRoomTyping, setTopicKind } from '@/app/typing-actions'
import { confirmSpecs, saveSpecField } from '@/app/specs-actions'
import { SPEC_FIELDS } from '@/lib/specs'
import { analyseImageAgain } from '@/app/emit-actions'
import { tidyLayoutDetails } from '@/lib/inspo-analysis'
import { loadKinds, type KindOption } from '@/lib/model-rules'
import { ROOM_ROLES, isHouseSection, roleLabel, suggestKind, suggestNeeds2d, type ScanEvidence, suggestRedlineKind, suggestRole, suggestSheetGroup } from '@/lib/vocab'
import { WORKER_MODEL_DEFAULT, housePack, packForRole, roomFileForRole, domainPackForRole } from '@/lib/context-pack'
import { engineState } from '@/lib/canvas/engine'
import { sheetProxyUrl, type RoomCanvasEntry } from '@/lib/canvas/types'
import { defaultsForRoom, loadDefaults } from '@/lib/defaults'
import { INSPO_BUCKET, signedUrls } from '@/lib/storage'
import { Pill } from '@/components/pill'
import { PageHeader } from '@/components/page-header'
import { canvasHref, findCanvasRoom } from '@/lib/canvas/slim'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ActionNotice } from '@/components/action-notice'

// ROOM — two views instead of one long scroll:
//   Decide     what gets built: decisions and defaults in ONE list, questions,
//              redline notes, inspo. The job before the contract is locked.
//   2D review  the drawings Blueprint pushed: large image, failures open,
//              passes folded, approve / reject. The job after the lock.
// The page opens on whichever view has work in it.

const SOURCE_LABEL: Record<string, string> = {
  transcript: 'transcript',
  redline: 'redline',
  inspo: 'inspo',
  default: 'default',
  manual: 'manual',
}
const NOTE_TYPES = ['beam', 'cabinet_run', 'delete', 'move', 'keep', 'note']

type Decision = {
  id: string
  topic: string
  value: string
  status: string
  source: string
  source_ref: string | null
  meeting_date: string | null
  superseded_by: string | null
  kind: string | null
  params: Record<string, unknown> | null
}
type OpenQuestion = {
  id: string
  question: string
  answer: string | null
  default_if_unanswered: string | null
  blocking: boolean
}
type Redline = { id: string; note_type: string; text: string; source_ref: string | null; kind: string | null }
type Inspo = { id: string; storage_path: string; notes: string | null; layout_details: unknown; analyzed_at: string | null }
// a room's picture as a drawing card shows it: the signed link for this render and the details read out of it
type Picture = { storage_path: string; notes: string | null; details: string[]; url: string | null }
type Outline = {
  id: string
  outline_type: string
  label: string | null
  status: string
  pushed_at: string
  pushed_by: string | null
  storage_path: string | null
  geometry: { elements?: unknown[]; meta?: unknown } | null
  checks: Record<string, unknown> | null
  feedback: string | null
  replaces: string | null
  approved_by: string | null
  approved_at: string | null
}
type RoomLite = { id: string; section_code: string; name: string; review_state: string }

// The kind of work a line is — what contract v2 is typed by. Grouped by family; '' = not chosen.
function KindSelect({ kinds, value, name = 'kind', empty = 'kind of work: not chosen' }: { kinds: KindOption[]; value?: string | null; name?: string; empty?: string }) {
  const work = kinds.filter((k) => k.executable)
  const context = kinds.filter((k) => !k.executable) // not a kind: the mark for a line that asks for nothing to be built
  const families = [...new Set(work.map((k) => k.family))]
  return (
    <select name={name} defaultValue={value || ''} className="field" aria-label="Kind of work">
      <option value="">{empty}</option>
      {families.map((f) => (
        <optgroup key={f} label={f}>
          {work
            .filter((k) => k.family === f)
            .map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label} ({k.kind})
              </option>
            ))}
        </optgroup>
      ))}
      {context.length > 0 && (
        <optgroup label="not work">
          {context.map((k) => (
            <option key={k.kind} value={k.kind}>
              Nothing to build — context only
            </option>
          ))}
        </optgroup>
      )}
    </select>
  )
}

function DecisionForm({
  projectId,
  roomId,
  topic,
  cta,
  kinds,
}: {
  projectId: string
  roomId: string
  topic?: string
  cta: string
  kinds: KindOption[]
}) {
  return (
    <form action={addDecision} className="grid gap-3 sm:grid-cols-2 text-sm mt-3">
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="room_id" value={roomId} />
      {topic ? (
        <input type="hidden" name="topic" value={topic} />
      ) : (
        <input name="topic" required placeholder="Topic (e.g. ceiling)" className="field" />
      )}
      <input
        name="value"
        required
        placeholder={topic ? 'Decision for “' + topic + '”' : 'Decision (e.g. 12 ft flat)'}
        className={'field ' + (topic ? 'sm:col-span-2' : '')}
      />
      <select name="source" defaultValue="manual" className="field">
        {Object.entries(SOURCE_LABEL)
          .filter(([v]) => v !== 'default')
          .map(([v, l]) => (
            <option key={v} value={v}>
              source: {l}
            </option>
          ))}
      </select>
      <input name="source_ref" placeholder="Where it came from (timestamp / page) — optional" className="field" />
      <input name="meeting_date" type="date" className="field" aria-label="Meeting date" />
      {kinds.length > 0 && <KindSelect kinds={kinds} />}
      <button className="btn-primary-sm justify-self-start self-center">{cta}</button>
    </form>
  )
}

// Change or remove ONE line. Opened from the line's "Change" link (?edit=<line id>), so a topic
// holding a couple of hundred lines does not carry a couple of hundred forms.
function LineEditor({ d, projectId, roomId, cancelHref, kinds }: { d: Decision; projectId: string; roomId: string; cancelHref: string; kinds: KindOption[] }) {
  const suggested = d.kind ? null : suggestKind(d.topic, d.value)
  const hasParams = !!d.params && Object.keys(d.params).length > 0
  return (
    <div className="mt-2 rounded-lg border border-bh-border bg-bh-black/40 p-3 space-y-3">
      {kinds.length > 0 && (
        <form action={setDecisionKind} className="grid gap-3 sm:grid-cols-2 text-sm border-b border-bh-border pb-3">
          <input type="hidden" name="project_id" value={projectId} />
          <input type="hidden" name="room_id" value={roomId} />
          <input type="hidden" name="decision_id" value={d.id} />
          <label className="text-[11px] text-slate-400">
            Kind of work for this line{suggested ? ' — suggested, not saved until you save' : ''}
            <span className="block mt-1">
              <KindSelect kinds={kinds} value={d.kind || suggested} />
            </span>
          </label>
          <label className="text-[11px] text-slate-400">
            Numbers, as name: value pairs — optional
            <input
              name="params"
              defaultValue={hasParams ? JSON.stringify(d.params) : ''}
              placeholder='{"width_in": 84, "depth_in": 42}'
              className="field mt-1 font-mono text-xs"
            />
          </label>
          <button className="btn-secondary-sm justify-self-start">Save kind — the wording stays as it is</button>
        </form>
      )}
      <form action={replaceDecision} className="grid gap-3 sm:grid-cols-2 text-sm">
        <input type="hidden" name="project_id" value={projectId} />
        <input type="hidden" name="room_id" value={roomId} />
        <input type="hidden" name="decision_id" value={d.id} />
        <label className="sm:col-span-2 text-[11px] text-slate-400">
          New wording for this line
          <textarea name="value" required rows={2} defaultValue={d.value} className="field mt-1" />
        </label>
        <select name="source" defaultValue="manual" className="field" aria-label="Source of the change">
          {Object.entries(SOURCE_LABEL)
            .filter(([v]) => v !== 'default')
            .map(([v, l]) => (
              <option key={v} value={v}>
                source: {l}
              </option>
            ))}
        </select>
        <input name="source_ref" placeholder="Where it came from (timestamp / page) — optional" className="field" />
        <input name="meeting_date" type="date" className="field" aria-label="Meeting date" />
        <div className="flex flex-wrap items-center gap-3 self-center">
          <button className="btn-primary-sm">Save — replaces this line only</button>
          {d.kind && <span className="text-[11px] text-slate-400">The kind of work is kept; its numbers are cleared.</span>}
          <Link href={cancelHref} className="text-[11px] text-slate-400 hover:text-gold-light">
            Cancel
          </Link>
        </div>
      </form>
      <form action={removeDecision} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-bh-border pt-3">
        <input type="hidden" name="project_id" value={projectId} />
        <input type="hidden" name="room_id" value={roomId} />
        <input type="hidden" name="decision_id" value={d.id} />
        <button className="btn-secondary-sm">Remove this line</button>
        <span className="text-[11px] text-slate-400">It stays listed, crossed out, and can be put back.</span>
      </form>
    </div>
  )
}

export default async function RoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; roomId: string }>
  searchParams: Promise<{ view?: string; err2d?: string; err?: string; edit?: string; pic?: string }>
}) {
  const { id, roomId } = await params
  const { view: viewParam, err2d: err2dParam, err: errParam, edit: editId, pic: picParam } = await searchParams
  const err2d = err2dParam || errParam
  const supabase = await createClient()

  const { data: room } = await supabase
    .from('intent_rooms')
    .select('id, project_id, section_code, name, review_state, area_sf, model_state, source, role, needs_2d, shell_changed, level, sheet_group')
    .eq('id', roomId)
    .single()
  if (!room || room.project_id !== id) notFound()

  // #28: the project's latest meeting date, for the older-word markers on decision lines
  const { data: latestMeetingRow } = await supabase
    .from('intent_decisions')
    .select('meeting_date')
    .eq('project_id', id)
    .eq('status', 'active')
    .not('meeting_date', 'is', null)
    .eq('source', 'transcript')
    .order('meeting_date', { ascending: false })
    .limit(1)
  const latestMeeting = (latestMeetingRow?.[0] as { meeting_date?: string } | undefined)?.meeting_date || null

  const [projectRes, decisionsRes, opensRes, redlinesRes, imagesRes, roomsRes] =
    await Promise.all([
      supabase.from('intent_projects').select('name, emitted_version').eq('id', id).single(),
      supabase
        .from('intent_decisions')
        .select('id, topic, value, status, source, source_ref, meeting_date, superseded_by, kind, params, sheet_code')
        .eq('room_id', roomId)
        .order('topic')
        .order('created_at', { ascending: false }),
      supabase
        .from('intent_open_questions')
        .select('id, question, answer, default_if_unanswered, blocking')
        .eq('room_id', roomId)
        .order('created_at'),
      supabase.from('intent_redline_notes').select('id, note_type, text, source_ref, kind').eq('room_id', roomId).order('created_at'),
      supabase.from('intent_inspo_images').select('id, storage_path, notes, layout_details, analyzed_at').eq('room_id', roomId).order('created_at'),
      supabase.from('intent_rooms').select('id, section_code, name, review_state, sheet_group').eq('project_id', id).order('sort_order'),
    ])

  const project = projectRes.data as { name: string; emitted_version: number | null } | null
  const decisions = (decisionsRes.data || []) as Decision[]
  const opens = (opensRes.data || []) as OpenQuestion[]
  const redlines = (redlinesRes.data || []) as Redline[]
  const images = (imagesRes.data || []) as Inspo[]
  const rooms = (roomsRes.data || []) as RoomLite[]
  // typing for contract v2: the kinds of work, and what is still untyped in this room
  const kinds = ((await loadKinds(supabase)) || []).filter((k) => k.active)
  const kindLabel = (k: string) => kinds.find((x) => x.kind === k)?.label || k
  // how a typed line reads: a kind of work, or context (not a kind)
  const typedAs = (k: string) => (kinds.find((x) => x.kind === k)?.executable === false ? 'context only — nothing is built from this line' : 'kind: ' + kindLabel(k))
  const isHouse = isHouseSection(room.section_code)
  const roleGuess = room.role ? null : suggestRole(room.name)
  const needs2dGuess = suggestNeeds2d(room.name, room.section_code, (room as { model_state?: ScanEvidence }).model_state || null)
  // level: what a person saved, else what the model scan recorded. Sheet group: proposed from the role until a person saves one
  const scanLevel = typeof (room.model_state as Record<string, unknown> | null)?.level === 'string' ? String((room.model_state as Record<string, unknown>).level) : ''
  const sheetGroupGuess = room.sheet_group == null ? suggestSheetGroup(room.role || roleGuess) : null
  const sheetGroups = [...new Set(((roomsRes.data || []) as { sheet_group?: string | null }[]).map((x) => x.sheet_group || '').filter(Boolean))].sort()
  const untypedLines = decisions.filter((d) => d.status === 'active' && !d.kind).length
  const untypedNotes = redlines.filter((n) => !n.kind).length
  const roomTyped = isHouse || (!!room.role && (room.needs_2d === true || room.needs_2d === false))
  // signed links for this render only; nothing here is a public URL
  const inspoUrls = await signedUrls(supabase, INSPO_BUCKET, images.map((i) => i.storage_path))
  const pictures: Picture[] = images.map((i) => ({ storage_path: i.storage_path, notes: i.notes, details: tidyLayoutDetails(i.layout_details), url: inspoUrls.get(i.storage_path) || null }))

  // worker context pack (2026-12-02): what this room's build agent reads. Derived from the role —
  // the room file plus the project standards — resolved against the live standards library.
  const packRefs = isHouse ? housePack() : packForRole(room.role || roleGuess)
  const domainPack = domainPackForRole(room.role || roleGuess)
  const domainSlugs = [...domainPack.refs.map((r) => r.slug), ...domainPack.optional]
  const { data: packRows } = await supabase
    .from('intent_standards')
    .select('slug, title, category, version, updated_at')
    .in('slug', [...packRefs.map((p) => p.slug), ...domainSlugs])
    .eq('active', true)
  const packBySlug = new Map(((packRows || []) as { slug: string; title: string | null; category: string | null; version: number | null }[]).map((p) => [p.slug, p]))
  const packDocs = packRefs.map((p) => ({ ...p, ...(packBySlug.get(p.slug) || { title: null, category: null, version: null }) }))
  const packMissing = packRefs.filter((p) => !packBySlug.has(p.slug)).length
  const roomFile = isHouse ? null : roomFileForRole(room.role || roleGuess)
  // build specs (round 3): house-level structured rows, topic prefix 'specs.' — the anchor card's data
  const specValues = new Map<string, string>()
  let specsConfirmed = false
  for (const d of decisions) {
    if (d.status !== 'active' || !d.topic.startsWith('specs.')) continue
    if (d.topic === 'specs.confirmed') specsConfirmed = true
    else specValues.set(d.topic.slice('specs.'.length), d.value)
  }
  const specFieldsSet = SPEC_FIELDS.filter((f) => specValues.has(f.key)).length // the package row rides beside the fields, never counted
  const specPackage = specValues.get('package') || '' // verbatim package (Juanito Nov-11): full text rides the contract — render it, no blackbox (Michael 2026-12-02)
  // FLAG C (Tony round 2): an open-space room must read as a decision, never as a miss.
  // Content = scan evidence, active decision lines, or attached pictures.
  const scan = (((room as { model_state?: ScanEvidence }).model_state || {}) as ScanEvidence) || ({} as ScanEvidence)
  const hasModeledContent =
    (scan?.casework || 0) > 0 || (scan?.plumbing_fixtures || 0) > 0 || (scan?.specialty_equipment || 0) > 0 || decisions.filter((d) => d.status === 'active').length > 0 || images.length > 0

  // current 2D intent, straight from the canvas engine (Michael 2026-12-02): the card shows the
  // LATEST sheet — engine sheet files are versioned and immutable, so past intents can never mix
  // in. Re-render or re-approve in the canvas and this card shows the new sheet. Engine down = the
  // card says so; the page never breaks.
  let canvasSheet: RoomCanvasEntry | null = null
  let engineDown = false
  try {
    const engineRes = await engineState(id)
    if (engineRes.ok) {
      const data = engineRes.data as { rooms?: RoomCanvasEntry[]; defaultRoomId?: string }
      const roomsArr = data.rooms || []
      canvasSheet = isHouse
        ? roomsArr.find((r) => /floor\s*plan|whole[-\s]?house/i.test(`${r.name} ${r.category}`)) ??
          roomsArr.find((r) => r.id === data.defaultRoomId) ??
          null
        : findCanvasRoom(roomsArr, room.section_code)
    } else {
      engineDown = true
    }
  } catch {
    engineDown = true
  }

  // ---- decisions + defaults, one list ----
  const byTopic = new Map<string, Decision[]>()
  for (const d of decisions) byTopic.set(d.topic, [...(byTopic.get(d.topic) || []), d])
  const activeCount = decisions.filter((d) => d.status === 'active').length
  // Lines that are no longer active, sorted by what happened to them:
  //   replaced -> listed under the active line that took their place (following the chain)
  //   removed  -> no replacement (superseded_by empty): listed under the topic, can be put back
  //   the rest -> their replacement was itself removed: listed under the topic, read-only
  const decisionById = new Map(decisions.map((d) => [d.id, d]))
  const replacedBy = new Map<string, Decision[]>()
  const removedLines = new Map<string, Decision[]>()
  const strandedLines = new Map<string, Decision[]>()
  const push = (m: Map<string, Decision[]>, k: string, d: Decision) => m.set(k, [...(m.get(k) || []), d])
  for (const d of decisions) {
    if (d.status === 'active') continue
    if (!d.superseded_by) {
      push(removedLines, d.topic, d)
      continue
    }
    let cur: Decision | undefined = d
    const seen = new Set<string>()
    while (cur && cur.status !== 'active' && cur.superseded_by && !seen.has(cur.id)) {
      seen.add(cur.id)
      cur = decisionById.get(cur.superseded_by)
    }
    if (cur && cur.status === 'active') push(replacedBy, cur.id, d)
    else push(strandedLines, d.topic, d)
  }
  const decidedTopics = new Set(decisions.filter((d) => d.status === 'active').map((d) => d.topic))
  // defaults are data now (Rulebook → Defaults), not a list in the code
  const openDefaults = defaultsForRoom(room.section_code, room.name, await loadDefaults(supabase)).filter((d) => !decidedTopics.has(d.topic))

  const unresolved = opens.filter((q) => !q.answer)
  const blockingOpen = unresolved.filter((q) => q.blocking).length

  // ---- 2D state (the Designer Canvas owns drawing + approval now) ----
  const is2dApproved = room.review_state === '2d_approved'

  // ---- which view ----
  const view = viewParam === 'decide' || viewParam === '2d' ? viewParam : 'decide'
  const here = '/projects/' + id + '/rooms/' + roomId

  // ---- neighbours ----
  const idx = rooms.findIndex((r) => r.id === roomId)
  const prev = idx > 0 ? rooms[idx - 1] : null
  const next = idx >= 0 && idx < rooms.length - 1 ? rooms[idx + 1] : null
  const after = idx >= 0 ? [...rooms.slice(idx + 1), ...rooms.slice(0, idx)] : []
  const nextUnreviewed = after.find((r) => r.review_state === 'unreviewed') || null

  const modelBits: string[] = []
  if (room.area_sf) modelBits.push(Math.round(room.area_sf) + ' SF')
  for (const [k, v] of Object.entries((room.model_state || {}) as Record<string, unknown>)) {
    modelBits.push(k.replace(/_/g, ' ') + ': ' + String(v))
  }

  return (
    <div>
      <UnsavedGuard />
      <main>
        <ActionNotice />
        {/* back to the canvas, opened on this room; the house row has no room on the canvas */}
        <PageHeader
          back={canvasHref(id, room.section_code === 'HOUSE' ? null : room.section_code)}
          backLabel="Canvas"
          eyebrow={project?.name ? `${project.name} · ${room.section_code}` : room.section_code}
          title={room.name}
        >
          {is2dApproved ? (
            <>
              <Pill tone="violet">✓ 2D approved</Pill>
              <details className="relative">
                <summary className="btn-secondary-sm cursor-pointer list-none">Reopen…</summary>
                <form
                  action={reopenRoom.bind(null, roomId, id)}
                  className="absolute right-0 top-9 z-30 card p-4 w-72 space-y-3 shadow-2xl shadow-black/60"
                >
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Reopening discards this room&apos;s 2D approval. It goes back to “confirmed” and must be approved
                    again before the build.
                  </p>
                  <button className="btn-danger-sm w-full">Reopen room</button>
                </form>
              </details>
            </>
          ) : (
            <div className="flex items-center rounded-lg border border-bh-border overflow-hidden">
              {(['unreviewed', 'defaults_accepted', 'confirmed'] as const).map((s) => (
                <form key={s} action={setReviewState.bind(null, roomId, id, s)}>
                  <button
                    title={
                      s === 'defaults_accepted'
                        ? 'Build this room from the defaults as listed — no 2D drawings'
                        : s === 'confirmed'
                          ? 'Every decision here is reviewed and right'
                          : 'Not reviewed yet'
                    }
                    className={
                      'px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors ' +
                      (room.review_state === s ? 'bg-gold text-slate-950' : 'bg-bh-card text-slate-400 hover:text-white')
                    }
                  >
                    {s.replace('_', ' ')}
                  </button>
                </form>
              ))}
            </div>
          )}
        </PageHeader>

        {/* view switch */}
        <nav className="sticky top-16 z-30 border-b border-bh-border bg-bh-black/90 backdrop-blur">
          <div className="app-container py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div className="flex items-center gap-1">
              {(
                [
                  { key: 'decide', label: 'Decide', note: blockingOpen ? blockingOpen + ' blocking' : activeCount + ' decided' },
                ] as const
              ).map((t) => (
                <Link
                  key={t.key}
                  href={here + '?view=' + t.key}
                  aria-current={view === t.key ? 'page' : undefined}
                  className={
                    'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ' +
                    (view === t.key ? 'bg-gold text-slate-950' : 'text-slate-400 hover:text-white hover:bg-bh-card')
                  }
                >
                  {t.label}
                  <span className={'ml-1.5 font-normal ' + (view === t.key ? 'text-slate-800' : 'text-slate-400')}>
                    {t.note}
                  </span>
                </Link>
              ))}
              <Link
                href={'/projects/' + id + '/canvas'}
                title="2D design, drawing and approval live in the Designer Canvas"
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-slate-400 hover:text-white hover:bg-bh-card transition-colors"
              >
                2D — Canvas →
              </Link>
            </div>
            {modelBits.length > 0 && (
              <div className="text-[11px] text-slate-400 truncate" title="What exists in the model now (from the intake scan)">
                <span className="text-slate-400">In the model now: </span>
                {modelBits.join(' · ')}
              </div>
            )}
          </div>
        </nav>

        <div className="app-container py-8 space-y-10 max-w-6xl">
          {err2d && (
            <div className="bg-red-950/50 border border-red-900 rounded-xl p-4 text-sm text-red-300">{err2d}</div>
          )}

          {view === 'decide' && (
            <>
              {/* TYPING — what contract v2 is built from. Suggestions are shown, never saved by themselves. */}
              {kinds.length > 0 && (
                <section id="typing" className="scroll-mt-32 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h2 className="section-title">For the typed contract</h2>
                    <span className="text-[11px] text-slate-400">
                      {roomTyped && untypedLines + untypedNotes === 0
                        ? 'Nothing missing in this room'
                        : [
                            roomTyped ? '' : isHouse ? '' : 'room not set',
                            untypedLines ? untypedLines + ' line' + (untypedLines === 1 ? '' : 's') + ' without a kind' : '',
                            untypedNotes ? untypedNotes + ' redline note' + (untypedNotes === 1 ? '' : 's') + ' without a kind' : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                    </span>
                  </div>
                  {isHouse ? (
                    <p className="text-xs text-slate-400">House-level lines only need a kind of work each. This section is not a room, so it has no role.</p>
                  ) : (
                    <form action={setRoomTyping} className="card p-4 grid gap-4 sm:grid-cols-3 text-sm">
                      <input type="hidden" name="project_id" value={id} />
                      <input type="hidden" name="room_id" value={roomId} />
                      <label className="text-[11px] text-slate-400">
                        What this room is{roleGuess ? ' — suggested from its name, not saved yet' : ''}
                        <select name="role" defaultValue={room.role || roleGuess || ''} className="field mt-1">
                          <option value="">not chosen</option>
                          {ROOM_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {roleLabel(r)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-[11px] text-slate-400">
                        Gets 2D drawings before it is built{room.needs_2d == null ? ' — suggested, not saved yet' : ''}
                        <select name="needs_2d" defaultValue={room.needs_2d == null ? (needs2dGuess ? 'yes' : 'no') : room.needs_2d ? 'yes' : 'no'} className="field mt-1">
                          <option value="yes">Yes — draw it first</option>
                          <option value="no">No — build from the decisions and defaults</option>
                        </select>
                      </label>
                      <label className="flex items-start gap-2 text-[11px] text-slate-400 self-end">
                        <input type="checkbox" name="shell_changed" defaultChecked={!!room.shell_changed} className="mt-0.5" />
                        <span>A decision moves this room&apos;s walls or changes its size (its drawings are made on the new shape)</span>
                      </label>
                      <label className="text-[11px] text-slate-400">
                        Level{room.level ? '' : scanLevel ? ' — from the model scan' : ' — not known yet'}
                        <input name="level" defaultValue={room.level || scanLevel} placeholder="e.g. Level 1.0" className="field mt-1" />
                      </label>
                      <label className="text-[11px] text-slate-400 sm:col-span-2">
                        Interior sheet group{sheetGroupGuess ? ' — suggested from what the room is, not saved yet' : ''}
                        <input name="sheet_group" list="sheet-groups" defaultValue={room.sheet_group ?? sheetGroupGuess ?? ''} placeholder="empty = no interior sheet for this room" className="field mt-1" />
                        <datalist id="sheet-groups">
                          {sheetGroups.map((g) => (
                            <option key={g} value={g} />
                          ))}
                        </datalist>
                        <span className="mt-1 block">Rooms with the same group share one interior sheet (enlarged plan, elevations, 3D views). Leave it empty for a room that gets none.</span>
                      </label>
                      <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
                        <button className="btn-secondary-sm">{roomTyped ? 'Save' : 'Save for this room'}</button>
                        <span className="text-[11px] text-slate-400">
                          {roomTyped
                            ? 'Saved: ' + roleLabel(room.role || '') + ' · ' + (room.needs_2d ? '2D drawings first' : 'no 2D drawings') + (room.shell_changed ? ' · shape changes' : '') + (room.level ? ' · ' + room.level : '') + (room.sheet_group ? ' · sheet group ' + room.sheet_group : room.sheet_group === '' ? ' · no interior sheet' : '')
                            : 'Nothing is saved until you press Save. Marking the room confirmed saves the 2D answer suggested here; a changed dropdown needs Save.'}
                        </span>
                      </div>
                    </form>
                  )}
                </section>
              )}

              {/* BUILD SPECS — the anchor card's data (round 3): framing / envelope / insulation /
                  roof / finish, one confirmed block every downstream card references. House-level only. */}
              {isHouse && (
                <section id="specs" className="scroll-mt-32 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h2 className="section-title">Build specs</h2>
                    <span className="text-[11px] text-slate-400">
                      {specsConfirmed ? 'confirmed — the build basis for sections, details, materials and energy' : specFieldsSet + ' of ' + SPEC_FIELDS.length + ' fields set · unconfirmed'}
                    </span>
                  </div>
                  <div className="card p-4 space-y-3 text-sm">
                    <div className="grid gap-3 sm:grid-cols-2">
                      {SPEC_FIELDS.map((f) => (
                        <form key={f.key} action={saveSpecField} className="flex items-end gap-2">
                          <input type="hidden" name="project_id" value={id} />
                          <input type="hidden" name="room_id" value={roomId} />
                          <input type="hidden" name="key" value={f.key} />
                          <label className="text-[11px] text-slate-400 flex-1">
                            {f.label}
                            <input name="value" defaultValue={specValues.get(f.key) || ''} placeholder={f.placeholder} className="field mt-1" />
                          </label>
                          <button className="btn-secondary-sm">Save</button>
                        </form>
                      ))}
                    </div>
                    {specPackage ? (
                      <details className="border-t border-bh-border pt-3">
                        <summary className="cursor-pointer select-none text-[11px] text-slate-400">
                          Full construction package — verbatim ({(specPackage.length / 1024).toFixed(1)} KB) · rides the contract as house.build_specs.fields.package · sections, details, materials and energy workers get this whole text
                        </summary>
                        <pre className="mt-2 max-h-[32rem] overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-bh-border bg-bh-black/40 p-3 text-[11px] leading-relaxed text-slate-300">{specPackage}</pre>
                      </details>
                    ) : null}
                    <form action={confirmSpecs} className="flex flex-wrap items-center gap-3 border-t border-bh-border pt-3">
                      <input type="hidden" name="project_id" value={id} />
                      <input type="hidden" name="room_id" value={roomId} />
                      <button className="btn-primary-sm" disabled={specFieldsSet === 0}>
                        {specsConfirmed ? 'Re-confirm after changes' : 'Confirm the spec block'}
                      </button>
                      <span className="text-[11px] text-slate-400">
                        {specsConfirmed
                          ? 'Confirmed. Any field change un-confirms it — the confirm never outlives what it confirmed.'
                          : 'Saving a field un-confirms. Confirm once — sections, details, materials and energy build from this block.'}
                      </span>
                    </form>
                  </div>
                </section>
              )}

              {/* CURRENT 2D INTENT — the latest canvas sheet on the card itself (Michael 2026-12-02 22:48):
                  no digging through the Canvas tab for the PNG. Versioned immutable files mean past
                  intents never mix in; this updates automatically when the canvas changes. */}
              <section id="intent-image" className="scroll-mt-32 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="section-title">Current 2D intent</h2>
                  <span className="text-[11px] text-slate-400">
                    {canvasSheet
                      ? [
                          canvasSheet.roomVersion || '',
                          canvasSheet.status === 'approved' ? 'approved ✓ locked' : canvasSheet.status === 'frozen' ? 'locked' : canvasSheet.status || 'draft',
                        ]
                            .filter(Boolean)
                            .join(' · ')
                      : engineDown
                        ? 'canvas engine unreachable — open the Canvas tab'
                        : 'not drawn yet'}
                  </span>
                </div>
                {canvasSheet?.sheetFile ? (
                  <a href={'/projects/' + id + '/canvas'} className="block card p-2 hover:border-gold/40 transition-colors">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={sheetProxyUrl(canvasSheet.sheetFile)} alt={'Latest canvas sheet for ' + room.name} className="w-full rounded-md" draggable={false} />
                    <span className="block text-[11px] text-slate-400 pt-1.5 px-1">
                      The latest sheet — always current on this card; past versions never mix in. Click to open the studio.
                    </span>
                  </a>
                ) : (
                  <p className="card p-4 text-xs text-slate-400">
                    {engineDown
                      ? 'The canvas engine could not be reached — this card shows the sheet again as soon as it is back.'
                      : 'No canvas sheet for this room yet — draw it in the Canvas tab and it appears here automatically.'}
                  </p>
                )}
              </section>

              {/* WORKER CONTEXT PACK — what this room's build agent receives (2026-12-02). Derived from the role; baked into the contract at Lock & Emit. */}
              <section id="pack" className="scroll-mt-32 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="section-title">Worker context pack</h2>
                  <span className="text-[11px] text-slate-400">what this {isHouse ? 'house build' : 'room\u2019s'} worker reads · attached at Lock &amp; Emit</span>
                </div>
                <div className="card p-4 space-y-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400">Builds on</span>
                    <span className="px-2 py-0.5 rounded-md bg-gold/15 border border-gold/30 text-gold-light text-[11px] font-semibold">{WORKER_MODEL_DEFAULT}</span>
                    <span className="text-[11px] text-slate-400">pinned in the contract — the runner must use this model (anthropic every time for now)</span>
                  </div>
                  {!isHouse && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-400">This room:</span>
                      {room.needs_2d === false ? (
                        <span className="px-2 py-0.5 rounded-md bg-bh-card border border-bh-border text-slate-300">open space — dimensioned on the plan, no interior sheet</span>
                      ) : room.sheet_group ? (
                        <span className="px-2 py-0.5 rounded-md bg-gold/10 border border-gold/25 text-gold-light/90">interior sheet · {room.sheet_group}</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-bh-card border border-bh-border text-slate-300">{room.needs_2d === true ? 'interior sheet — group not set yet' : '2D answer not saved yet'}</span>
                      )}
                      {room.needs_2d === false && (
                        <span className="text-[11px] text-slate-400">
                          {hasModeledContent ? 'your call — this room has content, re-enable 2D if you want it modeled' : 'no modeled content (no casework, fixtures, decisions or inspo found) — not a miss' }
                        </span>
                      )}
                    </div>
                  )}
                  <div className="divide-y divide-bh-border">
                    {domainSlugs.length > 0 && (
                      <div className="pt-1.5 pb-1.5">
                        <div className="text-[10px] uppercase tracking-wide text-slate-400 mb-1">Domain layer — shared by every interior worker</div>
                        <div className="divide-y divide-bh-border">
                          {domainSlugs.map((s) => {
                            const d = packBySlug.get(s)
                            return (
                              <div key={s} className="py-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                                <span className="text-slate-200 text-xs font-medium flex-1 min-w-[180px] break-words">{d?.title || s}</span>
                                {s.startsWith('learnings-') ? (
                                  d ? (
                                    <span className="text-[11px] text-gold-light/80">learnings v{d.version}</span>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">not compiled yet — Learnings tab</span>
                                  )
                                ) : d?.version != null ? (
                                  <span className="text-[11px] text-gold-light/80">v{d.version}</span>
                                ) : (
                                  <span className="text-[11px] text-amber-500/80">not in library</span>
                                )}
                                <span className="text-[11px] text-slate-400 font-mono">{s}</span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                    <div className="text-[10px] uppercase tracking-wide text-slate-400 pt-1">Global layer — every worker</div>
                    {packDocs.map((d) => (
                      <div key={d.slug} className="py-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <span className="text-slate-200 text-xs font-medium flex-1 min-w-[180px] break-words">{d.title || d.slug}</span>
                        <span className="text-[11px] text-slate-400">{d.category || 'standard'}</span>
                        {d.version != null ? <span className="text-[11px] text-gold-light/80">v{d.version}</span> : <span className="text-[11px] text-slate-400">not in library</span>}
                        <span className="text-[11px] text-slate-400 font-mono">{d.slug}</span>
                      </div>
                    ))}
                  </div>
                  {!isHouse && !roomFile && room.role ? (
                    <p className="text-[11px] text-slate-400">
                      No room-specific file for {roleLabel(room.role)} yet — the pack carries the project standards only. When a room file for
                      this role is added to the standards library, it attaches here automatically.
                    </p>
                  ) : null}
                  {packMissing > 0 && (
                    <p className="text-[11px] text-amber-500/80">{packMissing} attached document{packMissing === 1 ? '' : 's'} could not be read from the standards library — fix the slug before emitting.</p>
                  )}
                </div>
              </section>

              {/* DECISIONS + DEFAULTS */}
              <section id="decisions" className="scroll-mt-32 space-y-4">
                <div>
                  <h2 className="section-title">What gets built here</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {activeCount} decided · {openDefaults.length} built from defaults. Each line is changed or removed on
                    its own.
                  </p>
                </div>

                <div className="card divide-y divide-slate-800/60">
                  {[...byTopic.entries()].map(([topic, list]) => {
                    const active = list.filter((d) => d.status === 'active')
                    const removed = removedLines.get(topic) || []
                    const stranded = strandedLines.get(topic) || []
                    if (!active.length && !removed.length) return null
                    return (
                      <div key={topic} className="px-4 py-3">
                        {/* a topic can hold several active lines (board pushes add one per transcript line):
                            one row per line, and the source — often a long transcript quote — wraps under it.
                            Every line is changed or removed on its own. */}
                        <div className="flex items-start justify-between gap-x-4">
                          <span className="font-mono text-xs text-gold-light/80 min-w-0 break-words">{topic}</span>
                          <span className="flex items-center gap-2 shrink-0 text-[11px] text-slate-400">
                            {active.length > 1 ? active.length + ' lines' : null}
                            {active.length ? <Pill tone="green">decided</Pill> : <Pill tone="outline">all removed</Pill>}
                          </span>
                        </div>
                        <ul className="mt-1 space-y-2">
                          {active.map((d) => (
                            <li key={d.id} id={'d-' + d.id} className="min-w-0 scroll-mt-36">
                              <div className="flex items-start justify-between gap-x-3">
                                <div className="min-w-0">
                                  <div className="text-sm text-slate-100 break-words">{d.value}</div>
                                  <div className="text-[11px] text-slate-400 break-words">
                                    {SOURCE_LABEL[d.source] || d.source}
                                    {d.source_ref ? ' · ' + d.source_ref : ''}
                                    {d.meeting_date ? ' · ' + d.meeting_date : ''}
                                    {(d as { sheet_code?: string | null }).sheet_code ? (
                                      <span className="text-gold-light/80">{' · sheet ' + (d as { sheet_code?: string | null }).sheet_code}</span>
                                    ) : null}
                                    {latestMeeting && d.source === 'transcript' && d.meeting_date && d.meeting_date < latestMeeting ? (
                                      <span className="text-amber-400/80"> · older word (not re-confirmed since {latestMeeting})</span>
                                    ) : null}
                                  </div>
                                  {kinds.length > 0 && (
                                    <div className={'text-[11px] break-words ' + (d.kind ? 'text-slate-400' : 'text-amber-400/80')}>
                                      {d.kind ? typedAs(d.kind) : 'no kind of work yet'}
                                    </div>
                                  )}
                                </div>
                                {editId !== d.id && (
                                  <Link
                                    href={here + '?view=decide&edit=' + d.id + '#d-' + d.id}
                                    className="shrink-0 text-[11px] text-slate-400 hover:text-gold-light"
                                  >
                                    Change
                                  </Link>
                                )}
                              </div>
                              {(replacedBy.get(d.id) || []).map((old) => (
                                <div key={old.id} className="text-xs text-slate-400 mt-1 break-words">
                                  <span className="line-through">{old.value}</span>
                                  <span className="ml-2">
                                    (replaced · {old.meeting_date || 'earlier'} · {SOURCE_LABEL[old.source] || old.source})
                                  </span>
                                </div>
                              ))}
                              {editId === d.id && (
                                <LineEditor d={d} projectId={id} roomId={roomId} cancelHref={here + '?view=decide#d-' + d.id} kinds={kinds} />
                              )}
                            </li>
                          ))}
                        </ul>
                        {removed.map((d) => (
                          <div
                            key={d.id}
                            id={'d-' + d.id}
                            className="mt-2 flex items-start justify-between gap-x-3 text-xs text-slate-400 scroll-mt-36"
                          >
                            <div className="min-w-0 break-words">
                              <span className="line-through">{d.value}</span>
                              <span className="ml-2">(removed · not built)</span>
                            </div>
                            <form action={restoreDecision} className="shrink-0">
                              <input type="hidden" name="project_id" value={id} />
                              <input type="hidden" name="room_id" value={roomId} />
                              <input type="hidden" name="decision_id" value={d.id} />
                              <button className="text-[11px] text-slate-400 underline hover:text-gold-light">Put back</button>
                            </form>
                          </div>
                        ))}
                        {stranded.map((d) => (
                          <div key={d.id} className="text-xs text-slate-400 mt-1 break-words">
                            <span className="line-through">{d.value}</span>
                            <span className="ml-2">
                              (earlier wording · {d.meeting_date || 'earlier'} · {SOURCE_LABEL[d.source] || d.source})
                            </span>
                          </div>
                        ))}
                        {kinds.length > 0 && active.some((d) => !d.kind) && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-[11px] text-amber-400/80 hover:text-gold-light">
                              Set the kind of work for {active.filter((d) => !d.kind).length === 1 ? 'the 1 line' : 'the ' + active.filter((d) => !d.kind).length + ' lines'} without one
                            </summary>
                            <form action={setTopicKind} className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                              <input type="hidden" name="project_id" value={id} />
                              <input type="hidden" name="room_id" value={roomId} />
                              <input type="hidden" name="topic" value={topic} />
                              <span className="min-w-0 sm:w-72">
                                <KindSelect kinds={kinds} value={suggestKind(topic, active.find((d) => !d.kind)?.value || '')} />
                              </span>
                              <button className="btn-secondary-sm">Save for these lines</button>
                              <span className="text-[11px] text-slate-400">Suggested from the wording. Lines that already have a kind are left alone.</span>
                            </form>
                          </details>
                        )}
                        <details className="mt-2">
                          <summary className="cursor-pointer text-[11px] text-slate-400 hover:text-gold-light">
                            Add a line to this topic
                          </summary>
                          <DecisionForm projectId={id} roomId={roomId} topic={topic} cta="Add line — nothing is replaced" kinds={kinds} />
                        </details>
                      </div>
                    )
                  })}

                  {openDefaults.map((d) => (
                    <div key={d.topic} className="px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                        <div className="min-w-0">
                          <span className="font-mono text-xs text-slate-400 mr-2">{d.topic}</span>
                          <span className="text-sm text-slate-400">{d.value}</span>
                        </div>
                        <Pill tone="outline">default</Pill>
                      </div>
                      <details className="mt-1">
                        <summary className="cursor-pointer text-[11px] text-slate-400 hover:text-gold-light">Override</summary>
                        <DecisionForm projectId={id} roomId={roomId} topic={d.topic} cta="Save decision — overrides the default" kinds={kinds} />
                      </details>
                    </div>
                  ))}

                  {activeCount === 0 && openDefaults.length === 0 && (
                    <div className="px-4 py-6 text-sm text-slate-400 text-center">Nothing recorded for this room yet.</div>
                  )}
                </div>

                <details>
                  <summary className="btn-secondary-sm cursor-pointer">+ Decision on a new topic</summary>
                  <div className="card p-4 mt-2">
                    <DecisionForm projectId={id} roomId={roomId} cta="Add decision" kinds={kinds} />
                  </div>
                </details>
              </section>

              {/* QUESTIONS */}
              <section id="questions" className="scroll-mt-32 space-y-4">
                <h2 className="section-title">
                  Open questions{' '}
                  <span className="text-slate-400 normal-case tracking-normal font-normal">({unresolved.length} unanswered)</span>
                </h2>
                <div className="space-y-3">
                  {opens.map((q) => (
                    <div
                      key={q.id}
                      className={
                        'rounded-xl border p-4 ' +
                        (q.answer ? 'border-bh-border bg-bh-panel/50' : 'border-amber-900/50 bg-bh-card')
                      }
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="text-sm text-slate-100">{q.question}</div>
                        {q.blocking && !q.answer && <Pill tone="red">blocking</Pill>}
                      </div>
                      {q.answer ? (
                        <div className="text-sm text-emerald-400 mt-2">→ {q.answer}</div>
                      ) : (
                        <div className="mt-3 space-y-2">
                          <form action={resolveOpen} className="flex gap-2">
                            <input type="hidden" name="project_id" value={id} />
                            <input type="hidden" name="room_id" value={roomId} />
                            <input type="hidden" name="id" value={q.id} />
                            <input name="answer" required placeholder="Answer" className="field flex-1" />
                            <button className="btn-secondary">Answer</button>
                          </form>
                          {q.default_if_unanswered && (
                            <form action={resolveOpen} className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                              <input type="hidden" name="project_id" value={id} />
                              <input type="hidden" name="room_id" value={roomId} />
                              <input type="hidden" name="id" value={q.id} />
                              <input type="hidden" name="answer" value={q.default_if_unanswered} />
                              <span>Default if unanswered: {q.default_if_unanswered}</span>
                              <button className="btn-secondary-sm">Use the default</button>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {!opens.length && (
                    <div className="text-sm text-slate-400 border border-dashed border-bh-border rounded-xl p-4 text-center">
                      No open questions for this room.
                    </div>
                  )}
                </div>
                <details>
                  <summary className="btn-secondary-sm cursor-pointer">+ Open question</summary>
                  <form action={addOpenQuestion} className="card p-4 grid grid-cols-2 gap-3 text-sm mt-2">
                    <input type="hidden" name="project_id" value={id} />
                    <input type="hidden" name="room_id" value={roomId} />
                    <input name="question" required placeholder="Question (e.g. floating vanities?)" className="field col-span-2" />
                    <input name="default_if_unanswered" placeholder="Default if unanswered" className="field" />
                    <label className="flex items-center gap-2 text-slate-400 text-xs">
                      <input type="checkbox" name="blocking" defaultChecked className="accent-gold" />
                      Blocking (must be answered before the contract locks)
                    </label>
                    <button className="btn-secondary col-span-2 justify-self-start">Add question</button>
                  </form>
                </details>
              </section>

              {/* REDLINES */}
              <section id="redlines" className="scroll-mt-32 space-y-4">
                <h2 className="section-title">Redline notes from the Draft 1 markup</h2>
                <div className="space-y-2">
                  {redlines.map((r) => (
                    <div key={r.id} className="card px-4 py-2 text-sm">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Pill tone="amber">{r.note_type.replace('_', ' ')}</Pill>
                        <span className="text-slate-200 min-w-0 break-words">{r.text}</span>
                        {r.source_ref && <span className="text-xs text-slate-400 ml-auto shrink-0">{r.source_ref}</span>}
                      </div>
                      {kinds.length > 0 && (
                        <details className="mt-1">
                          <summary className={'cursor-pointer text-[11px] hover:text-gold-light ' + (r.kind ? 'text-slate-400' : 'text-amber-400/80')}>
                            {r.kind ? typedAs(r.kind) : 'no kind of work yet'}
                          </summary>
                          <form action={setRedlineKind} className="mt-2 flex flex-wrap items-center gap-3">
                            <input type="hidden" name="project_id" value={id} />
                            <input type="hidden" name="room_id" value={roomId} />
                            <input type="hidden" name="note_id" value={r.id} />
                            <span className="min-w-0 sm:w-72">
                              <KindSelect kinds={kinds} value={r.kind || suggestRedlineKind(r.note_type)} />
                            </span>
                            <button className="btn-secondary-sm">Save kind</button>
                          </form>
                        </details>
                      )}
                    </div>
                  ))}
                  {!redlines.length && (
                    <div className="text-sm text-slate-400 border border-dashed border-bh-border rounded-xl p-4 text-center">
                      No redline notes for this room.
                    </div>
                  )}
                </div>
                <details>
                  <summary className="btn-secondary-sm cursor-pointer">+ Redline note</summary>
                  <form action={addRedlineNote} className="card p-4 grid grid-cols-4 gap-3 text-sm mt-2">
                    <input type="hidden" name="project_id" value={id} />
                    <input type="hidden" name="room_id" value={roomId} />
                    <select name="note_type" className="field">
                      {NOTE_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                    <input name="text" required placeholder="What the markup means (e.g. beam, not wall)" className="field col-span-2" />
                    <input name="source_ref" placeholder="Sheet ref" className="field" />
                    <button className="btn-secondary col-span-4 justify-self-start">Add redline note</button>
                  </form>
                </details>
              </section>

              {/* INSPO */}
              <section id="inspo" className="scroll-mt-32 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="section-title">
                    Inspo <span className="text-slate-400">({images.length})</span>
                  </h2>
                  <Link href={'/projects/' + id + '/images'} className="text-xs text-gold-light hover:text-gold">
                    Manage images →
                  </Link>
                </div>
                {picParam === 'read' && (
                  <div className="rounded-lg border border-emerald-900/50 bg-emerald-950/20 px-3 py-2 text-xs text-emerald-200/90">
                    The picture was read again. What it shows for the 2D drawing is listed under it.
                  </div>
                )}
                {picParam === 'failed' && (
                  <div className="rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-300">
                    The picture could not be read: the vision model gave no usable answer. What was listed before is unchanged.
                  </div>
                )}
                {images.length > 0 && (
                  <p className="text-xs text-slate-400">
                    Blueprint looks at these pictures when it draws this room in 2D, and uses the details listed under each one where the
                    decisions above leave the layout open. A decision always wins over a picture.
                  </p>
                )}
                {images.length ? (
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                    {images.map((img) => (
                      <div key={img.id} className="card overflow-hidden">
                        {inspoUrls.get(img.storage_path) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={inspoUrls.get(img.storage_path)} alt={img.notes || 'inspo'} className="w-full h-28 object-cover" />
                        ) : (
                          <div className="h-28 flex items-center justify-center text-[11px] text-slate-400">image unavailable</div>
                        )}
                        {img.notes && <div className="text-[11px] text-slate-400 px-2 py-1.5">{img.notes}</div>}
                        <div className="px-2 pb-2 space-y-1.5">
                          {tidyLayoutDetails(img.layout_details).length ? (
                            <>
                              <div className="text-[10px] uppercase tracking-wider text-slate-400">For the 2D drawing</div>
                              <ul className="list-disc pl-4 text-[11px] text-slate-300 space-y-0.5">
                                {tidyLayoutDetails(img.layout_details).map((d) => (
                                  <li key={d}>{d}</li>
                                ))}
                              </ul>
                            </>
                          ) : (
                            <div className="text-[11px] text-slate-400">
                              {img.analyzed_at ? 'Nothing a floor plan can show was read from this picture.' : 'Not read for layout details yet.'}
                            </div>
                          )}
                          <form action={analyseImageAgain}>
                            <input type="hidden" name="image_id" value={img.id} />
                            <input type="hidden" name="project_id" value={id} />
                            <input type="hidden" name="room_id" value={roomId} />
                            <button className="text-[11px] text-slate-400 hover:text-white transition-colors">
                              ↻ {img.analyzed_at ? 'Read the picture again' : 'Read the picture'}
                            </button>
                          </form>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-sm text-slate-400 border border-dashed border-bh-border rounded-xl p-4 text-center">
                    No inspo assigned to this room.
                  </div>
                )}
              </section>
            </>
          )}

          {view === '2d' && (
            <section className="space-y-5">
              <div className="card border-gold/30 p-6 space-y-3">
                <div className="text-base font-semibold text-white">2D design has moved to the Designer Canvas</div>
                <p className="text-sm text-slate-400 leading-relaxed">
                  This room is drawn, redlined and approved in the project&apos;s Designer Canvas — not here anymore.
                  The canvas sheet is the room&apos;s 2D: approve it there with{' '}
                  <span className="text-gold-light font-medium">✓ Approve</span> and the emitted contract builds to
                  match that locked sheet (version + URL + spec ride on the room&apos;s contract block).
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Link href={'/projects/' + id + '/canvas'} className="btn-primary">
                    Open this project&apos;s canvas →
                  </Link>
                  {is2dApproved ? (
                    <span className="text-xs text-violet-300">✓ This room is 2D approved (set from the canvas).</span>
                  ) : (
                    <span className="text-xs text-slate-400">
                      Approval status appears here once the room is ✓ approved in the canvas.
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Earlier pushed drawings remain stored in the project&apos;s history; the old review cards are retired.
                </p>
              </div>
            </section>
          )}

          {/* where next */}
          <nav className="border-t border-bh-border pt-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              {prev && (
                <Link href={'/projects/' + id + '/rooms/' + prev.id + '?view=' + view} className="text-slate-400 hover:text-white">
                  ← {prev.section_code} {prev.name}
                </Link>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {view === 'decide' && nextUnreviewed && (
                <Link href={'/projects/' + id + '/rooms/' + nextUnreviewed.id + '?view=decide'} className="btn-secondary-sm">
                  Next unreviewed: {nextUnreviewed.section_code} {nextUnreviewed.name} →
                </Link>
              )}
              {next && (
                <Link href={'/projects/' + id + '/rooms/' + next.id + '?view=' + view} className="text-slate-400 hover:text-white">
                  {next.section_code} {next.name} →
                </Link>
              )}
            </div>
          </nav>
        </div>
      </main>
    </div>
  )
}
