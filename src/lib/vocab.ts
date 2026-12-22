// Vocabulary for contract v2 (Intent Pipeline v2, milestone M1).
// - ROOM_ROLES: the controlled list of what a room IS. Rules attach by role, so there is no "other".
// - suggest*: the old name-matching heuristics, kept ONLY as suggestions shown next to an empty field.
//   Nothing here ever writes a role, a 2D yes/no or a kind: a person (or a typed push) does.
// Relative imports and erasable types only: scripts/test-libs.mjs imports this file directly.

export const ROOM_ROLES = [
  'kitchen', 'pantry', 'dining', 'great', 'living', 'game-room', 'media-bar', 'bar', 'commercial-bar', 'office',
  'entry', 'foyer', 'hallway', 'stair', 'loft',
  'primary-bedroom', 'bedroom', 'primary-bath', 'bath', 'closet', 'wic', 'sauna',
  'mud', 'laundry', 'mech', 'storage', 'safe',
  'garage', 'workshop', 'gym', 'adu',
  'patio', 'porch', 'outdoor-kitchen', 'pool', 'site', 'concept',
] as const
export type RoomRole = (typeof ROOM_ROLES)[number]
/** other spellings that mean a role in the list */
export const ROLE_ALIASES: Record<string, RoomRole> = { 'golf-room': 'game-room' }

export function normaliseRole(raw: string | null | undefined): RoomRole | null {
  const r = String(raw || '').trim().toLowerCase().replace(/[\s_]+/g, '-')
  if (!r) return null
  if ((ROOM_ROLES as readonly string[]).includes(r)) return r as RoomRole
  return ROLE_ALIASES[r] || null
}
export const roleLabel = (r: string) => r.replace(/-/g, ' ')

/** the board's house-level section: it is not a room and carries no role */
export const isHouseSection = (sectionCode: string) => sectionCode.trim().toUpperCase() === 'HOUSE'

/** the board's site-plan section (A100.2 Site Plan): not an interior room */
export const isSiteSection = (sectionCode: string, role?: string | null): boolean =>
  sectionCode.trim().toUpperCase() === 'SITE' || normaliseRole(role) === 'site'

/** the board's house-concept section (House Concept & Massing): not an interior room */
export const isConceptSection = (sectionCode: string, role?: string | null): boolean =>
  sectionCode.trim().toUpperCase() === 'CONCEPT' || normaliseRole(role) === 'concept'

const ROLE_HINTS: [RegExp, RoomRole][] = [
  [/outdoor\s*kitchen|summer\s*kitchen/, 'outdoor-kitchen'],
  [/(master|primary|^m\.?)\s*(bath|ensuite)|wet\s*room/, 'primary-bath'],
  [/bath|powder|\bwc\b|steam/, 'bath'],
  [/pantry/, 'pantry'],
  [/mud/, 'mud'],
  [/laundry/, 'laundry'],
  [/\bwic\b|walk.?in/, 'wic'],
  [/closet/, 'closet'],
  [/(master|primary)\s*(bed|suite)|^master$|^primary$/, 'primary-bedroom'],
  [/\bbed/, 'bedroom'],
  [/kitchen/, 'kitchen'],
  [/commercial\s*bar|tasting\s*(room|bar|pavilion)/, 'commercial-bar'],
  [/media\s*bar/, 'media-bar'],
  [/\bbar\b/, 'bar'],
  [/office|study/, 'office'],
  [/game|golf|media|theat/, 'game-room'],
  [/great/, 'great'],
  [/living|family/, 'living'],
  [/dining/, 'dining'],
  [/foyer/, 'foyer'],
  [/entry/, 'entry'],
  [/workshop|\bshop\b/, 'workshop'],
  [/garage|carport/, 'garage'],
  [/patio/, 'patio'],
  [/porch|deck/, 'porch'],
  [/\badu\b|guest\s*house|casita/, 'adu'],
  [/gym|exercise/, 'gym'],
  [/safe/, 'safe'],
  [/sauna/, 'sauna'],
  [/pool/, 'pool'],
  [/hall/, 'hallway'],
  [/loft|mezz/, 'loft'],
  [/stair/, 'stair'],
  [/mech|utility/, 'mech'],
  [/storage|attic/, 'storage'],
  [/site|exterior/, 'site'],
]
/** a guess at the role from the room's name. A suggestion only. */
export function suggestRole(roomName: string): RoomRole | null {
  const n = roomName.toLowerCase()
  for (const [re, role] of ROLE_HINTS) if (re.test(n)) return role
  return null
}

// the compiler's old needs_2d() heuristic (automation/work_order_compile.py), kept as a suggestion
const DESIGNED_NAME = /kitchen|pantry|bath|laundry|mud|closet|wic|bar\b|office|living|great|master|suite|safe|entry|foyer|adu|gym|garage/i
const NO_2D = /^(house|site)|site \/|exterior/i
/** a guess at whether the room gets 2D drawings. A suggestion only: a person says yes or no. */
/**
 * Scan evidence from intent_rooms.model_state. When the model already shows
 * casework, plumbing fixtures or specialty equipment in a room, that room gets
 * drawings — the name heuristics only cover rooms with no model presence yet.
 * (Mitch 2026-11-15: "default to what it thinks is best based on the rule and
 * i can manually change it if i want to" — the dropdown stays authoritative.)
 */
export type ScanEvidence = {
  casework?: number
  plumbing_fixtures?: number
  specialty_equipment?: number
} | null | undefined

export function suggestNeeds2d(roomName: string, sectionCode: string, scan?: ScanEvidence): boolean {
  const code = sectionCode.trim().toUpperCase()
  if (code === 'SITE' || code === 'CONCEPT') return true
  if (scan && ((scan.casework || 0) > 0 || (scan.plumbing_fixtures || 0) > 0 || (scan.specialty_equipment || 0) > 0))
    return true
  if (NO_2D.test(roomName) || NO_2D.test(sectionCode)) return false
  return DESIGNED_NAME.test(roomName)
}

/** a sheet group or a level as stored: trimmed, single spaces. '' stays '' */
export const tidyName = (raw: string | null | undefined) => String(raw || '').replace(/\s+/g, ' ').trim()
/** the interior sheet group proposed for a room: its role (Tony 2026-11-11, SPEC A71). A suggestion only: a person saves it,
 *  renames it to share a sheet with another room (Schwan: "mud pantry laundry"), or clears it for a room with no interior sheet. */
export function suggestSheetGroup(role: string | null | undefined): string | null {
  const r = normaliseRole(role)
  if (!r || r === 'site' || r === 'concept') return null
  return roleLabel(r)
}

/** Where a decision line comes from, as the app stores it (intent_decisions.source). These five are what the app itself
 *  writes, shows on the room page and maps into the contract. A pushed line with another source is not stored: on
 *  2026-11-12 the table refused "model_note" and "review" (114 of 200 lines of one push). GET /api/vocabulary lists them
 *  so a push can check beforehand; POST /api/prefill reports a row it could not store. The table's own constraint was
 *  not read for this list. Adding a source is a person's call (SPEC A123). */
export const DECISION_SOURCES = ['transcript', 'redline', 'inspo', 'default', 'manual'] as const

export const CONTEXT_KIND = 'context'
/** kinds that change the room shell (spec amendment A12) */
export const SHELL_KINDS = ['structure.resize', 'structure.modify', 'structure.stairs', 'surface.wall']

const KIND_HINTS: [RegExp, string][] = [
  [/counter\s*top|countertop|\bcounter\b/, 'casework.counter'],
  [/niche/, 'plumbing.niche'],
  [/vanit|toilet|\btub\b|shower|steam|glass wall/, 'plumbing.place'],
  // named pieces of casework come before the sink: "trash pullout at the sink" is a pullout
  [/pullout|cabinet|drawer|shel[fv]|locker|bench|\bhood\b|console|mantle|hearth/, 'casework.place'],
  [/\bsink|faucet/, 'plumbing.sink'],
  [/fenc/, 'site.fence'],
  [/\bpool\b|\bspa\b|hot tub/, 'site.pool'],
  [/driveway|turnaround|topo|\bsite\b|\bpad\b/, 'site.modify'],
  [/stair/, 'structure.stairs'],
  [/column/, 'structure.modify'],
  [/window|door|slider|\bohd\b|casement|transom|skylight|opening/, 'opening.modify'],
  [/outlet|light|switch|\bpanel\b|\bfan\b|pendant|sconce|electric|\b220v?\b/, 'mep.electrical'],
  [/drain|hose bib|\bgas\b|water heater|pex|filtration/, 'mep.plumbing'],
  [/\bhvac\b|mechanical|\bducts?\b|air terminal|thermostat|heat pump|mini-?split|grease hood|\bmua\b|\brtu\b/i, 'mep.hvac'],
  [/fridge|refrigerator|microwave|washer|dryer|\brange\b|oven|dishwasher|appliance/, 'appliance.place'],
  [/ceiling|vault/, 'surface.ceiling'],
  [/beam/, 'surface.beam'],
  [/soffit/, 'surface.soffit'],
  [/roof|fascia|gutter|overhang|chimney/, 'roof.modify'],
  [/material|finish|colou?r|stain|paint|tile|hardware|veneer|flooring|siding|wainscot/, 'finish.material'],
  [/\bfloor\b|sunken/, 'surface.floor'],
  [/\bwall\b/, 'surface.wall'],
  [/island|closet|pantry|built.?in|media/, 'casework.place'],
  [/sheet|title\s*block|schedule|dimension/, 'sheet.annotate'],
  [/room name|rename|room number|department/, 'room.config'],
]
/** a guess at the kind of work from the wording. A suggestion only: it is never saved by itself. */
export function suggestKind(topic: string, value: string): string | null {
  const t = (topic + ' ' + value).toLowerCase()
  for (const [re, kind] of KIND_HINTS) if (re.test(t)) return kind
  return null
}

const REDLINE_HINTS: Record<string, string> = { beam: 'surface.beam', cabinet_run: 'casework.place', keep: CONTEXT_KIND, note: CONTEXT_KIND }
export const suggestRedlineKind = (noteType: string): string | null => REDLINE_HINTS[noteType] || null
