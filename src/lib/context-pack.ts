// Worker context packs — Phase 1 of the card-by-card build (Michael 2026-12-02):
// which learned standards documents a room's build worker receives, derived from
// the room's role. This answers "which .md files are going to get attached to
// that room" on the room card, and Lock & Emit bakes the references into the
// contract so the worker context comes from the contract — never from a
// runner's summary of it (the 2026-12-02 S-26 overnight failure).
//
// PURE: no database, no clock — the role→slug mapping and defaults only.
// Titles and version numbers live in intent_standards; the pages read them for
// display and the contract carries references (slug, and title+version when the
// caller passes the live standards rows). Relative imports and erasable types
// only: scripts/test-libs.mjs imports emit-v2, which imports this file.

import type { RoomRole } from './vocab.ts'
import { DOMAIN_DOC_SLUGS, type LessonDomain } from './learnings.ts'

/** the model the contract pins for every build worker. Anthropic every time for now (Michael 2026-12-02). */
export const WORKER_MODEL_DEFAULT = 'anthropic/claude-fable-5-2'

// room-specific files that exist in the standards library (slug 'room-*').
// No entry = no room-specific file yet: the card says so plainly; nothing is invented.
export const ROOM_FILE_BY_ROLE: Partial<Record<RoomRole, string>> = {
  kitchen: 'room-kitchens',
  pantry: 'room-pantries',
  bar: 'room-bars',
  'commercial-bar': 'room-commercial-bars',
  'primary-bath': 'room-bathrooms',
  bath: 'room-bathrooms',
  sauna: 'room-bathrooms',
  closet: 'room-closets',
  wic: 'room-closets',
  laundry: 'room-laundry',
  mud: 'room-mudrooms',
  entry: 'room-foyers',
  foyer: 'room-foyers',
  workshop: 'room-workshops',
  great: 'room-great-room-fireplace',
  living: 'room-great-room-fireplace',
  'game-room': 'room-media-bars',
  'media-bar': 'room-media-bars',
}

/** the room-specific file for a role, or null when none exists yet */
export function roomFileForRole(role: string | null | undefined): string | null {
  return ROOM_FILE_BY_ROLE[role as RoomRole] || null
}

/** attached to every room's worker (and the house worker): the always-on project standards */
export const PROJECT_STANDARD_SLUGS = ['design-build-standard', 'd2-graphic-standard', 'detailed-2d-drawings'] as const

/** house-level only: the playbook and the component library */
export const HOUSE_EXTRA_SLUGS = ['d2-playbook', 'component-library', 'library-index'] as const

/** one attached document in a worker's context pack */
export type PackRef = { slug: string; title?: string; version?: number }

/** the context pack a room's worker receives: its room file first, then the project standards */
export function packForRole(role: string | null | undefined): PackRef[] {
  const roomFile = roomFileForRole(role)
  const slugs: string[] = roomFile ? [roomFile, ...PROJECT_STANDARD_SLUGS] : [...PROJECT_STANDARD_SLUGS]
  return slugs.map((slug) => ({ slug }))
}

/** the context pack the house-level worker receives */
export function housePack(): PackRef[] {
  return [...PROJECT_STANDARD_SLUGS, ...HOUSE_EXTRA_SLUGS].map((slug) => ({ slug }))
}

// ---- the domain layer (round 4): between global and card. Interior rooms share the
// interior docs; the compiled learnings-<domain> doc joins the layer once it exists
// (the caller's live standards rows decide existence — a missing doc never 404s a runner). ----

const INTERIOR_ROLE_SET = new Set<string>(['kitchen', 'pantry', 'dining', 'great', 'living', 'game-room', 'media-bar', 'bar', 'commercial-bar', 'office', 'entry', 'foyer', 'hallway', 'stair', 'loft', 'primary-bedroom', 'bedroom', 'primary-bath', 'bath', 'closet', 'wic', 'sauna', 'mud', 'laundry', 'mech', 'storage', 'safe', 'garage', 'workshop', 'gym', 'adu'])

/** which domain a room's worker belongs to. null = no domain documents (site/patio roles ride the global layer) */
export function domainOfRole(role: string | null | undefined): LessonDomain | null {
  if (!role) return null
  if (INTERIOR_ROLE_SET.has(role)) return 'interiors'
  return null
}

/** the domain layer for a role: static domain docs + the compiled learnings doc (marked optional — attached only when it exists) */
export function domainPackForRole(role: string | null | undefined): { refs: PackRef[]; optional: string[] } {
  const domain = domainOfRole(role)
  if (!domain) return { refs: [], optional: [] }
  const slugs = DOMAIN_DOC_SLUGS[domain]
  return { refs: slugs.filter((s) => !s.startsWith('learnings-')).map((slug) => ({ slug })), optional: slugs.filter((s) => s.startsWith('learnings-')) }
}

// ---- the MEP trade layer (2026-12-08, Michael via Blueprint): Electrical, Plumbing and HVAC
// are NEVER blackboxed together or inside HOUSE. Each trade is its own card with its own
// isolated single-trade worker and its own PINNED trade standards — a trade worker never
// receives another trade's docs. All slugs below exist in intent_standards. ----

export type MepTrade = 'electrical' | 'plumbing' | 'hvac'
export const MEP_TRADES: MepTrade[] = ['electrical', 'plumbing', 'hvac']

/** the pinned trade standards per card — ONLY these, per the 2026-12-08 directive */
export const MEP_TRADE_DOC_SLUGS: Record<MepTrade, string[]> = {
  electrical: ['electrical-plan-standard', 'lighting-standard', 'page-a108-1', 'architectural-mep-coordination'],
  plumbing: ['plumbing-plan-standard', 'page-a109-1', 'architectural-mep-coordination'],
  hvac: ['hvac-plan-standard', 'page-a110-1', 'architectural-mep-coordination'],
}

/** a line of this kind belongs to that trade's worker: mep.electrical / mep.plumbing / mep.hvac */
export const MEP_KIND_OF: Record<string, MepTrade> = {
  'mep.electrical': 'electrical',
  'mep.plumbing': 'plumbing',
  'mep.hvac': 'hvac',
}

/** which trade a kind of work belongs to, when it is a MEP trade kind. null = not a trade kind */
export function mepTradeOfKind(kind: string | null | undefined): MepTrade | null {
  if (!kind) return null
  for (const t of MEP_TRADES) if (kind === 'mep.' + t || kind.startsWith('mep.' + t + '.')) return t
  return null
}

/** the context pack a trade worker receives: the always-on project standards + its pinned trade docs, never another trade's */
export function mepPackFor(trade: MepTrade): PackRef[] {
  return [...PROJECT_STANDARD_SLUGS, ...MEP_TRADE_DOC_SLUGS[trade]].map((slug) => ({ slug }))
}

// ---- per-card standards table (2026-12-20, cardpack1-app): every non-interior,
// non-trade, non-buildSpecs sheet card carries its own standards, procedures and
// page files explicitly rather than sharing one exterior family list. No learnings-*
// slug belongs here (lessons travel via the lessons ledger). ----

export const SHEET_CARD_DOC_SLUGS: Record<string, string[]> = {
  site: [
    'site-plan-standard',
    'pool-design-standard',
    'page-a100-2',
    'page-a100-3',
    'page-a100-5',
    'procedure-revit-bridge-sloped-site-grading-and-schwan-plan',
  ],
  plans: ['page-a101', 'modeling-discipline'],
  dimensions: ['dimension-plan-standard', 'page-a102'],
  roof: ['deubner-master-procedures', 'page-a103'],
  elevations: ['deubner-master-procedures', 'exterior-elevations-cuts-details', 'page-a104', 'page-a105', 'page-a106', 'page-a106-2'],
  sections: ['deubner-master-procedures', 'exterior-elevations-cuts-details', 'page-a106-1', 'page-a106-4'],
  details: ['deubner-master-procedures', 'details-standard', 'exterior-elevations-cuts-details', 'page-a106-3', 'page-a106-6', 'page-a106-7', 'page-a106-8'],
  materials: ['page-a105-1', 'exterior-elevations-cuts-details'],
  energy: ['page-a106-5', 'details-standard'],
  cover: ['enscape-rendering-pipeline', 'render-tool-prompt-library', 'page-a100', 'page-a100-1', 'page-a107-exterior-3d'],
  generalNotes: ['page-a100-4'],
}

/** the context pack of card-specific documents for a sheet card in SHEET_CARD_DOC_SLUGS; [] for cards not in the table */
export function sheetCardPackFor(key: string): PackRef[] {
  if (!Object.prototype.hasOwnProperty.call(SHEET_CARD_DOC_SLUGS, key)) return []
  return SHEET_CARD_DOC_SLUGS[key].map((slug) => ({ slug }))
}
