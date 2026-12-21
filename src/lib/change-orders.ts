// Change orders / contract drift (round 3, item 2 — Tony-approved 2026-12-02).
// Which cards a new emission would dirty: an ITEMIZED per-entity derivation
// (changesSinceLock is only a count, and it lives in guarded progress.ts — this
// module is the unguarded derivation Tony flagged). The impact map is
// (rooms UNION house entities UNION specs) -> cards, routed by kind of work:
// room-only mapping misses exactly the dimensions that caused the S-26 redo.
//
// Gate carry-forward is RENDER-LEVEL ONLY: untouched cards keep showing their
// old-emission green gates ("unchanged since v3"). No row is ever written here —
// gate rows are runner-written, and that invariant stays hard.
//
// PURE: no database, no clock. Relative imports and erasable types only.
import { cardsForSheetToken } from './sheet-cards.ts'
import { isRoomInEmission } from './contract-selection.ts'

export type ChangeNote = { entity: string; detail: string }

/** the shape we need from the last emission's v2 contract — loose on purpose */
type LastRoom = {
  section_code: string
  name?: string
  role?: string
  needs_2d?: boolean | null
  in_emission?: boolean
  level?: string | null
  sheet_group?: string | null
  shell_changed?: boolean
  work_items?: { kind?: string; summary?: string }[]
  context?: { text?: string }[]
}
type LastContract = {
  rooms?: LastRoom[]
  house?: { work_items?: { kind?: string; summary?: string }[]; context?: { text?: string }[]; build_specs?: { fields?: Record<string, string>; confirmed?: boolean } }
  site?: { work_items?: { kind?: string; summary?: string }[] }
  /** additive (2026-12-08): the MEP trade blocks. Old contracts do not carry them. */
  mep?: { electrical?: { work_items?: { kind?: string; summary?: string }[] }; plumbing?: { work_items?: { kind?: string; summary?: string }[] }; hvac?: { work_items?: { kind?: string; summary?: string }[] } }
}

// kind-of-work routing: which cards a change of that kind dirties. Openings split by what the
// line names: an exterior-facing opening (window/slider/glass/entry door) rides the elevations;
// an interior door swing, pocket/barn/mirror door feeds the plans + the room's own sheet, never
// the exterior (Michael 2026-12-03 00:15: "why is exterior elevation getting these [bath door
// swings]?"). Stairs feed the building SECTIONS, not the elevations. The MEP trade kinds are
// their OWN cards (Michael via Blueprint 2026-12-08: never blackboxed together or inside
// HOUSE) — one trade per line; fixture-level plumbing.* stays with the room's interior sheet.
const EXTERIOR_OPENING_RE = /window|slider|\bglass\b|garage|\bohd\b|exterior door|patio door|front door|back door|entry door|casement/i
export const cardsForLine = (kind: string, text: string): string[] => {
  if (/^structure\.stairs/.test(kind)) return ['plans', 'dimensions', 'sections']
  if (/^structure\.|^surface\.wall/.test(kind)) return ['plans', 'dimensions', 'elevations', 'sections', 'details']
  if (/^roof\./.test(kind)) return ['roof', 'elevations', 'sections']
  if (/^opening\./.test(kind)) return EXTERIOR_OPENING_RE.test(text) ? ['plans', 'dimensions', 'elevations'] : ['plans', 'dimensions', 'interiors']
  if (/^finish\./.test(kind)) return ['materials', 'interiors']
  if (/^site\./.test(kind)) return ['site']
  if (/^mep\.electrical/.test(kind)) return ['electrical']
  if (/^mep\.plumbing/.test(kind)) return ['plumbing']
  if (/^mep\.hvac/.test(kind)) return ['hvac']
  if (/^(casework|plumbing|appliance)\./.test(kind)) return ['interiors']
  return ['interiors']
}

/** does a line of this kind (and wording, for openings) reach this card's worker? The SAME map
 *  drives drift amber and the fed-lines display — one truth. */
export const cardAcceptsKind = (cardKey: string, kind: string, text = ''): boolean =>
  !!kind && cardsForLine(kind, text).includes(cardKey)

export type CurrentRoom = {
  section_code: string
  name: string
  role: string | null
  needs_2d: boolean | null
  level: string | null
  sheet_group: string | null
  shell_changed: boolean
  /** active decision/redline lines: 'topic: value' with their kind of work — and the sheet a
   *  line is tagged against, when it is a sheet note (sheet_code column, 2026-12-06) */
  lines: { text: string; kind: string | null; sheet_code?: string | null }[]
}
export type CurrentSpecs = { fields: Record<string, string>; confirmed: boolean }

const norm = (s: string | null | undefined) => String(s || '').replace(/\s+/g, ' ').trim()
const lineSet = (lines: { text: string; kind: string | null }[]) =>
  lines.filter((l) => l.text).map((l) => norm(l.text)).sort().join('|')
const lastLineSet = (items: { summary?: string }[] | undefined, ctx: { text?: string }[] | undefined) =>
  [
    ...(items || []).map((w) => norm(w.summary)),
    ...(ctx || []).filter((c) => !String(c.text || '').startsWith('note:')).map((c) => norm(c.text)),
  ]
    .filter(Boolean)
    .sort()
    .join('|')

/** the per-card impact of what changed since the last emission. Empty = nothing stale. */
export function deriveCardImpact(input: {
  last: LastContract | null
  rooms: CurrentRoom[]
  houseLines: { text: string; kind: string | null; sheet_code?: string | null }[]
  specs: CurrentSpecs
}): Map<string, ChangeNote[]> {
  const impact = new Map<string, ChangeNote[]>()
  const hit = (card: string, note: ChangeNote) => impact.set(card, [...(impact.get(card) || []), note])
  if (!input.last) return impact

  const lastRooms = new Map(
    (input.last.rooms || [])
      .filter((r) => isRoomInEmission(input.last, r))
      .map((r) => [r.section_code, r]),
  )

  // ---- rooms: card fields + line-level diff, routed by the kinds that changed ----
  for (const r of input.rooms) {
    const was = lastRooms.get(r.section_code)
    if (!was) continue // rooms added after the emission do not exist downstream yet
    const fieldDrift =
      norm(was.role) !== norm(r.role) ||
      (was.needs_2d === true) !== (r.needs_2d === true) ||
      norm(was.level) !== norm(r.level) ||
      norm(was.sheet_group) !== norm(r.sheet_group) ||
      (!was.shell_changed && r.shell_changed)
    const nowLines = lineSet(r.lines)
    const thenLines = lastLineSet(was.work_items, was.context)
    const linesDrift = nowLines !== thenLines
    if (!fieldDrift && !linesDrift) continue

    const detail = [
      fieldDrift ? 'card fields changed' : '',
      linesDrift ? 'decision lines changed' : '',
    ]
      .filter(Boolean)
      .join(' + ')
    const primaryCard = String(r.section_code || '').trim().toUpperCase() === 'SITE' ? 'site' : 'interiors'
    hit(primaryCard, { entity: 'Room ' + r.section_code + ' ' + r.name, detail })
    // route by the kinds present in this room's lines (a changed shell-ish room dirties the chain)
    const kinds = new Set(r.lines.map((l) => l.kind || '').filter(Boolean))
    if (r.shell_changed || [...kinds].some((k) => /^structure\.|^surface\.wall/.test(k))) {
      for (const card of ['plans', 'dimensions', 'elevations', 'sections', 'details'])
        hit(card, { entity: 'Room ' + r.section_code + ' ' + r.name, detail: 'shell change — ' + detail })
    }
    // sheet-tagged lines dirty the cards that own their sheets (Michael 2026-12-06: changes he
    // asks for land on the sheet card, not just the room)
    const sheetCards = new Set<string>()
    for (const l of r.lines) if (l.sheet_code) for (const c of cardsForSheetToken(l.sheet_code)) sheetCards.add(c)
    for (const card of sheetCards) hit(card, { entity: 'Room ' + r.section_code + ' ' + r.name, detail: 'sheet note — ' + detail })
  }

  // ---- house-level lines: routed by kind + wording ----
  const houseRoom = input.last.rooms?.find((r) => String(r.section_code || '').toUpperCase() === 'HOUSE')
  const lastHouseSet = new Set(
    [
      ...(input.last.house?.work_items || []).map((w) => norm(w.summary)),
      ...(input.last.site?.work_items || []).map((w) => norm(w.summary)),
      ...(input.last.mep?.electrical?.work_items || []).map((w) => norm(w.summary)),
      ...(input.last.mep?.plumbing?.work_items || []).map((w) => norm(w.summary)),
      ...(input.last.mep?.hvac?.work_items || []).map((w) => norm(w.summary)),
      ...(houseRoom?.work_items || []).map((w) => norm(w.summary)),
      ...(input.last.house?.context || []).filter((c) => !String(c.text || '').startsWith('note:')).map((c) => norm(c.text)),
      ...(houseRoom?.context || []).filter((c) => !String(c.text || '').startsWith('note:')).map((c) => norm(c.text)),
    ].filter(Boolean)
  )
  const changedHouseLines = input.houseLines.filter((l) => l.text && !lastHouseSet.has(norm(l.text)))
  if (changedHouseLines.length > 0) {
    const cards = new Set<string>()
    for (const l of changedHouseLines) {
      // a sheet note routes to the card that owns its sheet; everything else by kind + wording
      const routes = l.sheet_code ? cardsForSheetToken(l.sheet_code) : cardsForLine(l.kind || '', l.text)
      for (const c of routes) cards.add(c)
    }
    for (const card of cards) hit(card, { entity: 'House-level lines', detail: 'house intent changed since the last emission' })
  }

  // ---- specs: the anchor — any edit dirties the anchor + every downstream card ----
  const was = input.last.house?.build_specs
  const specsChanged =
    !!was !== !!input.specs.fields ||
    Object.keys(input.specs.fields).length !== Object.keys(was?.fields || {}).length ||
    Object.entries(input.specs.fields).some(([k, v]) => (was?.fields || {})[k] !== v) ||
    (was?.confirmed || false) !== input.specs.confirmed
  if (specsChanged) {
    hit('buildSpecs', { entity: 'Build specs', detail: input.specs.confirmed ? 'spec block changed since the last emission' : 'spec block changed and is unconfirmed' })
    for (const card of ['elevations', 'sections', 'details', 'materials', 'energy'])
      hit(card, { entity: 'Build specs', detail: 'the anchor changed — re-gate against the new specs' })
  }

  return impact
}
