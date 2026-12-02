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
const ROOM_FILE_BY_ROLE: Partial<Record<RoomRole, string>> = {
  kitchen: 'room-kitchens',
  pantry: 'room-pantries',
  bar: 'room-bars',
  'primary-bath': 'room-bathrooms',
  bath: 'room-bathrooms',
  sauna: 'room-bathrooms',
  closet: 'room-closets',
  wic: 'room-closets',
  laundry: 'room-laundry',
  mud: 'room-mudrooms',
  great: 'room-great-room-fireplace',
  living: 'room-great-room-fireplace',
  'game-room': 'room-great-room-fireplace',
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

const INTERIOR_ROLE_SET = new Set<string>(['kitchen', 'pantry', 'dining', 'great', 'living', 'game-room', 'bar', 'office', 'entry', 'foyer', 'hallway', 'stair', 'loft', 'primary-bedroom', 'bedroom', 'primary-bath', 'bath', 'closet', 'wic', 'sauna', 'mud', 'laundry', 'mech', 'storage', 'safe', 'garage', 'workshop', 'gym', 'adu'])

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
