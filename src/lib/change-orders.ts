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

export type ChangeNote = { entity: string; detail: string }

/** the shape we need from the last emission's v2 contract — loose on purpose */
type LastRoom = {
  section_code: string
  name?: string
  role?: string
  needs_2d?: boolean
  level?: string | null
  sheet_group?: string | null
  shell_changed?: boolean
  work_items?: { kind?: string; summary?: string }[]
  context?: { text?: string }[]
}
type LastContract = {
  rooms?: LastRoom[]
  house?: { work_items?: { kind?: string; summary?: string }[]; context?: { text?: string }[]; build_specs?: { fields?: Record<string, string>; confirmed?: boolean } }
}

// kind-of-work routing: which cards a change of that kind dirties
const KIND_CARDS: [RegExp, string[]][] = [
  [/^structure\.|^surface\.wall/, ['plans', 'dimensions', 'elevations', 'sections', 'details']],
  [/^roof\./, ['roof', 'elevations', 'sections']],
  [/^opening\./, ['plans', 'dimensions', 'elevations']],
  [/^finish\./, ['materials', 'interiors']],
  [/^site\./, ['site']],
  [/^(casework|plumbing|appliance|mep)\./, ['interiors']],
]
const cardsForKind = (kind: string): string[] => {
  for (const [re, cards] of KIND_CARDS) if (re.test(kind)) return cards
  return ['interiors']
}

/** the inverse routing: does a line of this kind of work reach this card's worker? Exported for
 *  the card pages — the SAME map drives drift amber and the fed-lines display, one truth. */
export const cardAcceptsKind = (cardKey: string, kind: string): boolean =>
  !!kind && cardsForKind(kind).includes(cardKey)

export type CurrentRoom = {
  section_code: string
  name: string
  role: string | null
  needs_2d: boolean | null
  level: string | null
  sheet_group: string | null
  shell_changed: boolean
  /** active decision/redline lines: 'topic: value' with their kind of work */
  lines: { text: string; kind: string | null }[]
}
export type CurrentSpecs = { fields: Record<string, string>; confirmed: boolean }

const norm = (s: string | null | undefined) => String(s || '').trim()
const lineSet = (lines: { text: string; kind: string | null }[]) =>
  lines.filter((l) => l.text).map((l) => l.text.replace(/\s+/g, ' ').trim()).sort().join('|')
const lastLineSet = (items: { summary?: string }[] | undefined, ctx: { text?: string }[] | undefined) =>
  [...(items || []).map((w) => norm(w.summary)), ...(ctx || []).map((c) => norm(c.text))].filter(Boolean).sort().join('|')

/** the per-card impact of what changed since the last emission. Empty = nothing stale. */
export function deriveCardImpact(input: {
  last: LastContract | null
  rooms: CurrentRoom[]
  houseLines: { text: string; kind: string | null }[]
  specs: CurrentSpecs
}): Map<string, ChangeNote[]> {
  const impact = new Map<string, ChangeNote[]>()
  const hit = (card: string, note: ChangeNote) => impact.set(card, [...(impact.get(card) || []), note])
  if (!input.last) return impact

  const lastRooms = new Map((input.last.rooms || []).map((r) => [r.section_code, r]))

  // ---- rooms: card fields + line-level diff, routed by the kinds that changed ----
  for (const r of input.rooms) {
    const was = lastRooms.get(r.section_code)
    if (!was) continue // rooms added after the emission do not exist downstream yet
    const fieldDrift =
      norm(was.role) !== norm(r.role) ||
      (was.needs_2d === true) !== (r.needs_2d === true) ||
      norm(was.level) !== norm(r.level) ||
      norm(was.sheet_group) !== norm(r.sheet_group) ||
      (was.shell_changed === true) !== (r.shell_changed === true)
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
    hit('interiors', { entity: 'Room ' + r.section_code + ' ' + r.name, detail })
    // route by the kinds present in this room's lines (a changed shell-ish room dirties the chain)
    const kinds = new Set(r.lines.map((l) => l.kind || '').filter(Boolean))
    if (r.shell_changed || [...kinds].some((k) => /^structure\.|^surface\.wall/.test(k))) {
      for (const card of ['plans', 'dimensions', 'elevations', 'sections', 'details'])
        hit(card, { entity: 'Room ' + r.section_code + ' ' + r.name, detail: 'shell change — ' + detail })
    }
  }

  // ---- house-level lines: routed by kind ----
  const nowHouse = lineSet(input.houseLines)
  const thenHouse = lastLineSet(input.last.house?.work_items, input.last.house?.context)
  if (nowHouse !== thenHouse) {
    const changedKinds = new Set(input.houseLines.map((l) => l.kind || '').filter(Boolean))
    const cards = new Set<string>()
    for (const k of changedKinds) for (const c of cardsForKind(k)) cards.add(c)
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
