// Contract selection (2026-12-13, Michael via Blueprint; updated 2026-12-21 sheetpick4app, 2026-12-24 sectionsdefer2):
// which sheet cards, builders and rooms one Lock & Emit compiles.
//
// Processes that pick sheet cards:
//   d1_build — 0 to Draft 1 (Core D1 Set). Pre-loads the 5 core Draft 1 sheet cards; the site plan is
//              an optional toggle.
//   custom   — Custom Contract. Any subset of sheet cards, builders and rooms: a surgical or partial run.
//   d1_to_d2 — Draft 1 to Draft 2. Optional sheet-card + room selection: room-only, sheet-only (except
//              room-by-room cards like a107), sheet + rooms, or whole house. The 3 MEP trade cards
//              (a108-1, a109-1, a110) are greyed out / deferred to Draft 2 to Draft 3 or Custom Contract.
//              Building Sections (a106-4) is locked on d1_to_d2 while any room of the project is missing
//              from the contract, and unlocks when every room is in the contract (Mitch, 2026-12-24).
// The 8 builders can also be added to a Draft 1 to Draft 2 / Draft 2 to Draft 3 contract.
//
// The choice rides on the emitted contract (intent.json and intent_v2.json) so the runner never re-derives it:
//   process, selected_sheet_cards[], selected_builders[], selected_rooms[] (room numbers),
//   pinned_standards[{slug, version}] — the standards of everything picked, at the version live at lock.
// Blueprint's work-order compiler reads the lists and compiles only those phases.
//
// Standards assignment is unified with SHEET_CARD_DOC_SLUGS and MEP_TRADE_DOC_SLUGS in context-pack.ts
// (single source of truth), plus card-specific slugs (page-a400-stairs, page-a107-interiors,
// views-first-interior-pipeline, and d1-playbook on D1 core cards). Every slug exists in intent_standards.
//
// PURE: no database, no clock. The caller resolves each pinned slug against the live intent_standards
// rows and refuses the lock when one is missing. Relative imports and erasable types only:
// scripts/test-libs.mjs imports this file directly.

import { MEP_TRADE_DOC_SLUGS, SHEET_CARD_DOC_SLUGS } from './context-pack.ts'
import { isConceptSection, isSiteSection } from './vocab.ts'

export const D1_BUILD = 'd1_build'
export const CUSTOM = 'custom'
export const D1_TO_D2 = 'd1_to_d2'
export const BUILDING_SECTIONS_CARD = 'a106-4'

/** MEP trade sheet cards deferred out of Draft 1 to Draft 2 (Mitch, 2026-12-21: greyed out on d1_to_d2) */
export const D1_TO_D2_DEFERRED_CARDS: string[] = ['a108-1', 'a109-1', 'a110']
export const D1_TO_D2_DEFERRED_NOTE = 'Deferred to Draft 2 to Draft 3 / Custom Contract'

/** the package-only processes (switchable after lock; no full room menu unless room-by-room work is ticked) */
export const SELECTION_PROCESSES: string[] = [D1_BUILD, CUSTOM]
/** the processes a Lock & Emit offers the builders on */
export const BUILDER_PROCESSES: string[] = [...SELECTION_PROCESSES, D1_TO_D2, 'd2_to_d3']
/** structural frame processes that have no room board and no room menu */
export const FRAME_PROCESSES: string[] = ['eng_frame']

export const isHouseCode = (code: unknown): boolean => String(code ?? '').trim().toUpperCase() === 'HOUSE'
export const isConceptCode = (code: unknown): boolean => isConceptSection(String(code ?? ''))

export type SheetCardOption = {
  /** stable key, the value that goes into selected_sheet_cards */
  key: string
  title: string
  /** the sheet numbers this card produces */
  sheets: string[]
  note: string
  /** slugs of the standards this card pins, derived from SHEET_CARD_DOC_SLUGS[boardCard] + card-specific slugs */
  standards: string[]
  /** the card on the project's Sheet cards board this page card belongs to, when it has one */
  boardCard: string | null
  /** the card works room by room: at least one room must be picked with it */
  needsRooms?: boolean
}

export type BuilderOption = {
  key: string
  title: string
  note: string
  standards: string[]
  needsRooms?: boolean
}

/** Derives a sheet card's pinned standards from SHEET_CARD_DOC_SLUGS[boardCard] + card-specific slugs (deduplicated). */
function cardStandards(boardCard: string | null, extra: readonly string[] = []): string[] {
  const fromBoard =
    boardCard && Object.prototype.hasOwnProperty.call(SHEET_CARD_DOC_SLUGS, boardCard)
      ? SHEET_CARD_DOC_SLUGS[boardCard]
      : []
  const out: string[] = []
  for (const slug of [...fromBoard, ...extra]) {
    if (slug && !out.includes(slug)) out.push(slug)
  }
  return out
}

export const SHEET_CARDS: SheetCardOption[] = [
  {
    key: 'a100',
    title: 'Cover Sheet',
    sheets: ['A100'],
    note: '',
    standards: cardStandards('cover'),
    boardCard: 'cover',
  },
  {
    key: 'a100-1',
    title: 'Enhanced / Ideas',
    sheets: ['A100.1'],
    note: '',
    standards: cardStandards('cover'),
    boardCard: 'cover',
  },
  {
    key: 'a100-2',
    title: 'Site Plan',
    sheets: ['A100.2', 'A100.3'],
    note: 'Optional in the Draft 1 core set — tick it when the survey / topo is part of D1.',
    standards: cardStandards('site'),
    boardCard: 'site',
  },
  {
    key: 'a100-4',
    title: 'General Notes & Code',
    sheets: ['A100.4'],
    note: '',
    standards: cardStandards('generalNotes'),
    boardCard: 'generalNotes',
  },
  {
    key: 'a101',
    title: 'Floor Plan',
    sheets: ['A101'],
    note: '',
    standards: cardStandards('plans', ['d1-playbook']),
    boardCard: 'plans',
  },
  {
    key: 'a102',
    title: 'Dimension Plan',
    sheets: ['A102'],
    note: '',
    standards: cardStandards('dimensions', ['d1-playbook']),
    boardCard: 'dimensions',
  },
  {
    key: 'a103',
    title: 'Roof Layout',
    sheets: ['A103'],
    note: '',
    standards: cardStandards('roof', ['d1-playbook']),
    boardCard: 'roof',
  },
  {
    key: 'a105-a106',
    title: 'Exterior Elevations',
    sheets: ['A105', 'A106'],
    note: 'Sides on A105, front and back on A106.',
    standards: cardStandards('elevations', ['d1-playbook']),
    boardCard: 'elevations',
  },
  {
    key: 'a105-1',
    title: 'Exterior Materials',
    sheets: ['A105.1'],
    note: '',
    standards: cardStandards('materials'),
    boardCard: 'materials',
  },
  {
    key: 'a106-4',
    title: 'Building Sections',
    sheets: ['A106.1', 'A106.4'],
    note: '',
    standards: cardStandards('sections'),
    boardCard: 'sections',
  },
  {
    key: 'a106-5',
    title: 'Energy / Insulated Envelope',
    sheets: ['A106.5'],
    note: '',
    standards: cardStandards('energy'),
    boardCard: 'energy',
  },
  {
    key: 'a106-6-8',
    title: 'Wall Sections & Details',
    sheets: ['A106.3', 'A106.6', 'A106.7', 'A106.8'],
    note: '',
    standards: cardStandards('details'),
    boardCard: 'details',
  },
  {
    key: 'a107',
    title: 'Interior Room Sheets',
    sheets: ['A107.1–A107.7'],
    note: 'One interior sheet per picked room.',
    standards: cardStandards('interiors', ['page-a107-interiors', 'views-first-interior-pipeline']),
    boardCard: 'interiors',
    needsRooms: true,
  },
  {
    key: 'a400',
    title: 'Stair Sheet',
    sheets: ['A400'],
    note: '',
    standards: cardStandards('details', ['page-a400-stairs']),
    boardCard: 'details',
  },
  {
    key: 'a108-1',
    title: 'Electrical',
    sheets: ['A108.1'],
    note: '',
    standards: [...MEP_TRADE_DOC_SLUGS.electrical],
    boardCard: 'electrical',
  },
  {
    key: 'a109-1',
    title: 'Plumbing',
    sheets: ['A109.1'],
    note: '',
    standards: [...MEP_TRADE_DOC_SLUGS.plumbing],
    boardCard: 'plumbing',
  },
  {
    key: 'a110',
    title: 'HVAC',
    sheets: ['A110'],
    note: '',
    standards: [...MEP_TRADE_DOC_SLUGS.hvac],
    boardCard: 'hvac',
  },
]

export const BUILDERS: BuilderOption[] = [
  {
    key: 'builder-model-tightener',
    title: 'Shell, Slab & Opening Tightener',
    note: 'Clean bay/wall integer increments, the Floor sketch + 5in dropped stone brick-ledge alignment, Wall.Attach to roof, exact window/door driving offsets, outward FacingOrientation and HLR glass Graphics Transparency > 0%.',
    standards: ['d1-playbook'],
  },
  {
    key: 'builder-opening-schedule',
    title: 'Opening Retype, Tag & Schedule Normalizer',
    note: 'Normalizes Door/Window Type Marks to true sizes/operations (SL, OH, FX), purges duplicate types, suppresses SL hinged swing triangles, and reconciles schedules.',
    standards: [],
  },
  {
    key: 'builder-material-enscape',
    title: 'RFA Material Audit & Enscape Render Staging',
    note: 'Enforces 100% .rfa (zero DirectShape/painted faces), repaths to shared Enscape Materials with locked UV scales/rotations, and seeds the Barnhaus Custom Preset (FOV 112°, 7578K) + camera gallery.',
    standards: ['enscape-rendering-pipeline'],
  },
  {
    key: 'builder-site-grading',
    title: 'Survey Overlay, Pad Cut & Retaining Setup',
    note: 'Scales/pins the survey plat, models setbacks & septic envelopes, cuts the -8in house Toposolid pad, and sets the Whitaker elevation cut planes inside foreground hillsides/retaining walls.',
    standards: ['site-plan-standard'],
  },
  {
    key: 'builder-room-program-frank',
    title: 'Room Numbering, Area SF & Frank Takeoff Sync',
    note: 'Freezes the 101..2NN numbering and the Conditioned/Porch/Garage SF table, and syncs live quantities to Frank.',
    standards: ['d1-to-d2-runbook'],
  },
  {
    key: 'builder-interior-room-3d',
    title: 'Targeted 3D Room Casework & Fixture Builder',
    note: 'Pick specific rooms (the kitchen + master bath only, for example) without running all rooms.',
    standards: ['views-first-interior-pipeline'],
    needsRooms: true,
  },
  {
    key: 'builder-hybrid-framing-check',
    title: 'Hybrid Steel / Wood Span & Header Check',
    note: 'Sizes/checks bents, purlins, wide-opening headers, and porch beams early so architectural spans/roof depths hold up structurally.',
    standards: [],
  },
  {
    key: 'builder-set-qa-packager',
    title: 'Set QA, Sheet Index Sync & Benchmark Diff Packager',
    note: 'Syncs the A100 Sheet Index 1:1, runs qa-model + side-by-side benchmark checks, and exports a clean PDF/PNG pack.',
    standards: [],
  },
]

/** the 5 core Draft 1 sheet cards, pre-loaded by the Draft 1 core set */
export const D1_CORE_CARDS: string[] = ['a100', 'a101', 'a102', 'a103', 'a105-a106']
/** the one sheet card the Draft 1 core set leaves to a toggle */
export const D1_OPTIONAL_CARDS: string[] = ['a100-2']

export type PinnedStandard = { slug: string; version: number }

/** what a selection-driven contract carries. The lists are in catalogue order and without repeats. */
export type ContractSelection = {
  process: string
  selected_sheet_cards: string[]
  selected_builders: string[]
  /** room numbers (section_code), sorted */
  selected_rooms: string[]
}

export const cardOf = (key: string) => SHEET_CARDS.find((c) => c.key === key) || null
export const builderOf = (key: string) => BUILDERS.find((b) => b.key === key) || null

/** pure package processes (d1_build, custom): driven solely by a card/builder package */
export function offersCards(process: string | null | undefined): boolean {
  return SELECTION_PROCESSES.includes(String(process || ''))
}
/** any process where sheet-card checkboxes are offered on Lock & Emit (d1_build, custom, d1_to_d2) */
export function offersSheetCards(process: string | null | undefined): boolean {
  const key = String(process || '').trim()
  return offersCards(key) || key === D1_TO_D2
}
/** whether a sheet card is disabled/greyed-out on this process (MEP trade cards on d1_to_d2) */
export function isCardDisabled(process: string | null | undefined, cardKey: string): boolean {
  return String(process || '').trim() === D1_TO_D2 && D1_TO_D2_DEFERRED_CARDS.includes(cardKey)
}
/** caption explaining why a disabled sheet card is greyed out on this process, or null when enabled */
export function cardDisabledReason(process: string | null | undefined, cardKey: string): string | null {
  return isCardDisabled(process, cardKey) ? D1_TO_D2_DEFERRED_NOTE : null
}
/** the process offers the builders */
export function offersBuilders(process: string | null | undefined): boolean {
  return BUILDER_PROCESSES.includes(String(process || ''))
}
/** Stage C: a room-board process without pure package-only flow offers the room menu (includes d1_to_d2) */
export function offersRoomMenu(process: string | null | undefined, board?: string | null): boolean {
  const key = String(process || '').trim()
  if (!key || offersCards(key)) return false
  if (board === 'frame' || FRAME_PROCESSES.includes(key)) return false
  return true
}

/**
 * M5: Whether a room is included in a stored emission (intent_json or intent_v2_json).
 *  - HOUSE is always included (true).
 *  - If the room carries an explicit boolean in_emission, that flag decides.
 *  - Else if the emission carries selected_rooms, included iff section_code is in selected_rooms
 *    (except pre-Stage-C d1_build emissions, which carried selected_rooms: [] for whole-house D1).
 *  - Else (an emission from before Stage C, with neither in_emission nor selected_rooms): every room is in.
 */
export function isRoomInEmission(
  emission: unknown,
  room: { section_code: string; in_emission?: boolean | null },
): boolean {
  if (isHouseCode(room.section_code)) return true
  if (typeof room.in_emission === 'boolean') return room.in_emission
  const c = (emission && typeof emission === 'object' ? emission : {}) as Record<string, unknown>
  const anyFlag =
    Array.isArray(c.rooms) &&
    c.rooms.some((r) => !!r && typeof (r as Record<string, unknown>).in_emission === 'boolean')
  if (Array.isArray(c.selected_rooms)) {
    if (typeof c.process === 'string' && offersCards(c.process) && !anyFlag && c.selected_rooms.length === 0) return true
    return c.selected_rooms.some((x) => String(x) === String(room.section_code))
  }
  return true
}

export type ProjectRoomRef = string | { section_code: string; role?: string | null }

const roomCodeOf = (entry: ProjectRoomRef): string =>
  String(typeof entry === 'string' ? entry : entry?.section_code ?? '').trim()

export type BuildingSectionsLock = {
  locked: boolean
  totalRooms: number
  missingRooms: string[]
  missingCount: number
  reason: string | null
}

/**
 * Readiness lock for Building Sections (a106-4) on Draft 1 to Draft 2 (Mitch, 2026-12-24):
 * locked while one or more rooms of the project are missing from this contract; unlocked when every room is in it.
 */
export function buildingSectionsLock(
  process: string | null | undefined,
  pickedRooms: readonly string[],
  projectRooms: readonly ProjectRoomRef[],
  _alreadyBuiltRooms?: readonly string[] | null,
): BuildingSectionsLock {
  if (String(process || '').trim() !== D1_TO_D2) {
    return { locked: false, totalRooms: 0, missingRooms: [], missingCount: 0, reason: null }
  }
  // Second way to unlock (not active yet): rooms that an earlier run has already built in the model
  // (_alreadyBuiltRooms, supplied once the model readiness check lands) will count as built here too.
  void _alreadyBuiltRooms

  const seen = new Set<string>()
  const houseRooms: string[] = []
  for (const entry of projectRooms) {
    const code = roomCodeOf(entry)
    if (!code || seen.has(code)) continue
    seen.add(code)
    const role = typeof entry === 'string' ? null : entry?.role
    if (isHouseCode(code) || isSiteSection(code, role) || isConceptSection(code, role)) continue
    houseRooms.push(code)
  }
  if (houseRooms.length === 0) {
    return {
      locked: true,
      totalRooms: 0,
      missingRooms: [],
      missingCount: 0,
      reason: 'Needs every room built out first (0 rooms on the board yet). Push the room scan and tick all the rooms in this contract.',
    }
  }
  const contract = {
    process: D1_TO_D2,
    selected_rooms: pickedRooms.map((code) => String(code).trim()).filter(Boolean),
  }
  const missingRooms = houseRooms.filter((code) => !isRoomInEmission(contract, { section_code: code }))
  if (missingRooms.length === 0) {
    return { locked: false, totalRooms: houseRooms.length, missingRooms: [], missingCount: 0, reason: null }
  }
  const countWord = `${missingRooms.length} ${missingRooms.length === 1 ? 'room' : 'rooms'} missing`
  return {
    locked: true,
    totalRooms: houseRooms.length,
    missingRooms,
    missingCount: missingRooms.length,
    reason: `Needs every room built out first (${countWord}). Tick all the rooms in this contract, or build the rooms first.`,
  }
}

/** M5: Sorted non-HOUSE room codes included in a stored emission (legacy emissions include every room). */
export function emittedRoomCodes(emission: unknown): string[] | null {
  if (!emission || typeof emission !== 'object' || Array.isArray(emission)) return null
  const c = emission as Record<string, unknown>
  if (Array.isArray(c.rooms)) {
    const rooms = c.rooms as { section_code?: unknown; in_emission?: boolean | null }[]
    return roomOrder(
      [
        ...new Set(
          rooms
            .filter((r) => r && typeof r.section_code === 'string' && !isHouseCode(r.section_code))
            .filter((r) => isRoomInEmission(c, { section_code: String(r.section_code), in_emission: r.in_emission }))
            .map((r) => String(r.section_code)),
        ),
      ],
    )
  }
  if (Array.isArray(c.selected_rooms)) {
    return roomOrder(
      [...new Set(c.selected_rooms.filter((x): x is string => typeof x === 'string' && !isHouseCode(x)))],
    )
  }
  return null
}

/** the sheet cards rendered on the Lock & Emit screen (including greyed-out MEP cards on d1_to_d2) */
export function cardsShown(process: string | null | undefined): SheetCardOption[] {
  const key = String(process || '').trim()
  if (key === D1_BUILD) return SHEET_CARDS.filter((c) => D1_CORE_CARDS.includes(c.key) || D1_OPTIONAL_CARDS.includes(c.key))
  return offersSheetCards(key) ? SHEET_CARDS : []
}

/** the sheet cards a process actually allows to be ticked and emitted (excludes greyed-out MEP cards on d1_to_d2) */
export function cardsAllowed(process: string | null | undefined): SheetCardOption[] {
  const key = String(process || '').trim()
  if (key === D1_BUILD) return SHEET_CARDS.filter((c) => D1_CORE_CARDS.includes(c.key) || D1_OPTIONAL_CARDS.includes(c.key))
  if (key === D1_TO_D2) return SHEET_CARDS.filter((c) => !isCardDisabled(D1_TO_D2, c.key))
  return offersCards(key) ? SHEET_CARDS : []
}

/**
 * The least a package has to hold, in one sentence: said on the Lock & Emit page where the package is
 * picked, and the reason the lock is refused with when the package holds less (resolveSelection). One
 * source for both, so the page and the refusal cannot drift apart. null = the process has no package.
 */
export function packageMinimum(process: string | null | undefined): string | null {
  if (!offersCards(process)) return null
  return process === D1_BUILD ? 'The Draft 1 core set needs at least one sheet card ticked' : 'A Custom Contract needs at least one sheet card or builder ticked'
}

/** does anything picked work room by room? */
export function needsRooms(selection: Pick<ContractSelection, 'selected_sheet_cards' | 'selected_builders'>): boolean {
  return (
    selection.selected_sheet_cards.some((k) => cardOf(k)?.needsRooms === true) ||
    selection.selected_builders.some((k) => builderOf(k)?.needsRooms === true)
  )
}

/** every standard the picked cards and builders pin: no repeats, in the order they were picked */
export function pinnedSlugs(selection: Pick<ContractSelection, 'selected_sheet_cards' | 'selected_builders'>): string[] {
  const out: string[] = []
  for (const c of selection.selected_sheet_cards) for (const s of cardOf(c)?.standards || []) if (!out.includes(s)) out.push(s)
  for (const b of selection.selected_builders) for (const s of builderOf(b)?.standards || []) if (!out.includes(s)) out.push(s)
  return out
}

const roomOrder = (codes: string[]) => [...codes].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
const inOrder = (picked: string[], catalogue: string[]): string[] => catalogue.filter((k) => picked.includes(k))

/** the selection a stored contract carries, or null when it was emitted without one */
export function selectionFromContract(intentJson: unknown): ContractSelection | null {
  const c = (intentJson || {}) as Record<string, unknown>
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  const cards = list(c.selected_sheet_cards)
  const builders = list(c.selected_builders)
  const hasSelectedRooms = Array.isArray(c.selected_rooms)
  const roomsWithFlag =
    Array.isArray(c.rooms) &&
    c.rooms.some((r) => !!r && typeof (r as Record<string, unknown>).in_emission === 'boolean')
  if (!cards.length && !builders.length && !hasSelectedRooms && !roomsWithFlag) return null
  const proc = typeof c.process === 'string' ? c.process : ''
  let rooms: string[]
  if (hasSelectedRooms) {
    rooms = list(c.selected_rooms)
  } else if (roomsWithFlag) {
    rooms = (c.rooms as Record<string, unknown>[])
      .filter((r) => !!r && r.in_emission === true && typeof r.section_code === 'string')
      .map((r) => String(r.section_code))
  } else {
    rooms = []
  }
  return {
    process: proc,
    selected_sheet_cards: cards,
    selected_builders: builders,
    selected_rooms: roomOrder([...new Set(rooms.filter((r) => !isHouseCode(r)))]),
  }
}

export type SelectionInput = { cards?: unknown; builders?: unknown; rooms?: unknown }
export type SelectionResult = { ok: true; selection: ContractSelection | null } | { ok: false; errors: string[] }

/** what a person ticked on the Lock & Emit page */
export const formSelection = (form: { getAll: (name: string) => FormDataEntryValue[] }): SelectionInput => ({
  cards: form.getAll('card').map(String),
  builders: form.getAll('builder').map(String),
  rooms: form.getAll('room').map(String),
})

/** the title of a sheet card or a builder, for a message */
export function titleOf(kind: 'card' | 'builder', key: string): string {
  return kind === 'card' ? (cardOf(key)?.title || key) : builderOf(key)?.title || key
}

/**
 * The package a process starts from when nothing was ticked:
 *  - d1_build: what the last Draft 1 core set contract carried (the site-plan toggle included), else the
 *    pre-loaded five core sheet cards;
 *  - custom: what the last Draft 1 core set or Custom contract carried, else nothing;
 *  - a Draft 1 to Draft 2 / Draft 2 to Draft 3 contract: the sheet cards (on d1_to_d2) and builders the last contract added, else none.
 */
export function defaultSelection(process: string | null | undefined, last: ContractSelection | null): ContractSelection | null {
  const key = String(process || '').trim()
  const cardsOffered = offersCards(key)
  const buildersOffered = offersBuilders(key)
  if (!cardsOffered && !buildersOffered) return null
  let keep: ContractSelection | null = null
  if (last) {
    if (key === D1_BUILD) keep = last.process === D1_BUILD ? last : null
    else if (cardsOffered) keep = SELECTION_PROCESSES.includes(last.process) ? last : null
    else keep = !offersCards(last.process) ? last : null
  }
  const allowedKeys = cardsAllowed(key).map((c) => c.key)
  return {
    process: String(process),
    selected_sheet_cards:
      cardsOffered
        ? keep
          ? inOrder(keep.selected_sheet_cards, SHEET_CARDS.map((c) => c.key))
          : key === D1_BUILD
            ? [...D1_CORE_CARDS]
            : []
        : key === D1_TO_D2 && keep
          ? inOrder(keep.selected_sheet_cards, allowedKeys)
          : [],
    selected_builders: buildersOffered && keep ? inOrder(keep.selected_builders, BUILDERS.map((b) => b.key)) : [],
    selected_rooms:
      (cardsOffered || key === D1_TO_D2) && keep
        ? key === D1_BUILD
          ? keep.selected_rooms.filter((r) => isConceptCode(r))
          : [...keep.selected_rooms]
        : [],
  }
}

/**
 * Stage C + sheetpick4app: starting selection for a room-menu playbook process (or falls back to defaultSelection for card/frame processes).
 *  - No previous emission, or an old emission without selected_rooms / in_emission / selected_sheet_cards: every non-HOUSE board room is ticked.
 *  - Newest emission carries selected_rooms / in_emission / selected_sheet_cards: those cards, builders, and rooms are ticked
 *    (preserving selected_rooms: [] when the last d1_to_d2 emission was sheet-only!).
 */
export function defaultRoomMenuSelection(
  process: string | null | undefined,
  last: ContractSelection | null,
  boardRooms: readonly ProjectRoomRef[],
  board?: string | null,
): ContractSelection | null {
  if (!offersRoomMenu(process, board)) return defaultSelection(process, last)
  const key = String(process || '').trim()
  const buildersOffered = offersBuilders(key)
  const keep = last && !offersCards(last.process) ? last : null
  const allBoard = roomOrder([...new Set(boardRooms.map(roomCodeOf).filter((r) => r && !isHouseCode(r)))])
  const allowedCards = key === D1_TO_D2 ? cardsAllowed(D1_TO_D2).map((c) => c.key) : []
  const keptCards = key === D1_TO_D2 && keep ? inOrder(keep.selected_sheet_cards, allowedCards) : []
  const keptBuilders = buildersOffered && keep ? inOrder(keep.selected_builders, BUILDERS.map((b) => b.key)) : []
  const selectedRooms =
    keep && keep.selected_rooms.length > 0
      ? roomOrder(keep.selected_rooms.filter((r) => !isHouseCode(r)))
      : keptCards.length > 0 || keptBuilders.length > 0
        ? []
        : allBoard
  return {
    process: String(process),
    selected_sheet_cards: keptCards,
    selected_builders: keptBuilders,
    selected_rooms: selectedRooms,
  }
}

function resolveD1ToD2Selection(
  input: SelectionInput | undefined,
  known: { rooms: readonly ProjectRoomRef[]; last: ContractSelection | null; board?: string | null },
): SelectionResult {
  const errors: string[] = []
  let pickedCards: string[]
  let pickedBuilders: string[]
  let pickedRooms: string[]

  if (input && (input.cards !== undefined || input.builders !== undefined || input.rooms !== undefined)) {
    const read = (value: unknown, label: string): string[] => {
      if (value === undefined) return []
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
        errors.push(`The picked ${label} could not be read. Reload the page and pick them again.`)
        return []
      }
      return [...new Set(value.map((v) => String(v).trim()).filter(Boolean))]
    }
    pickedCards = read(input.cards, 'sheet cards')
    pickedBuilders = read(input.builders, 'builders')
    pickedRooms = read(input.rooms, 'rooms')
    if (errors.length) return { ok: false, errors }
  } else {
    const start = defaultRoomMenuSelection(D1_TO_D2, known.last, known.rooms, known.board ?? 'rooms')!
    pickedCards = [...start.selected_sheet_cards]
    pickedBuilders = [...start.selected_builders]
    pickedRooms = [...start.selected_rooms]
  }

  const allowed = cardsAllowed(D1_TO_D2).map((c) => c.key)
  const cleanBoardRoomCodes = known.rooms.map(roomCodeOf).filter(Boolean)
  const validPickedRooms = pickedRooms.filter((r) => !isHouseCode(r) && cleanBoardRoomCodes.includes(r))
  for (const k of pickedCards) {
    if (isCardDisabled(D1_TO_D2, k)) {
      errors.push(`"${titleOf('card', k)}" (${k}) is deferred on Draft 1 to Draft 2 (${D1_TO_D2_DEFERRED_NOTE}): untick it, or switch to Draft 2 to Draft 3 or Custom Contract`)
    } else if (k === BUILDING_SECTIONS_CARD) {
      const sections = buildingSectionsLock(D1_TO_D2, validPickedRooms, known.rooms)
      if (sections.locked) {
        const missingDetail =
          sections.totalRooms === 0
            ? '0 rooms on the board yet'
            : `${sections.missingCount} ${sections.missingCount === 1 ? 'room' : 'rooms'} missing from this contract`
        const actionDetail =
          sections.totalRooms === 0
            ? `push the room scan and tick all the rooms in this contract, or untick "${titleOf('card', k)}"`
            : `tick all ${sections.totalRooms} ${sections.totalRooms === 1 ? 'room' : 'rooms'} in this contract, build the missing ${sections.missingCount === 1 ? 'room' : 'rooms'} first, or untick "${titleOf('card', k)}"`
        errors.push(`"${titleOf('card', k)}" (${k}) is locked on Draft 1 to Draft 2 (${missingDetail}): ${actionDetail}`)
      }
    } else if (!allowed.includes(k)) {
      errors.push(`"${titleOf('card', k)}" is not a sheet card Draft 1 to Draft 2 offers`)
    }
  }
  for (const k of pickedBuilders) {
    if (!builderOf(k)) errors.push(`"${k}" is not in the list of builders`)
  }
  for (const r of pickedRooms) {
    if (!isHouseCode(r) && !cleanBoardRoomCodes.includes(r)) errors.push(`Room ${r} is not on this project's board`)
  }
  pickedRooms = pickedRooms.filter((r) => !isHouseCode(r))
  if (errors.length) return { ok: false, errors }

  if (!pickedCards.length && !pickedBuilders.length && !pickedRooms.length) {
    return { ok: false, errors: ['At least one room must be ticked to lock and emit (or tick a sheet card)'] }
  }

  const nonConceptRooms = pickedRooms.filter((r) => !isConceptCode(r))
  const byRooms = needsRooms({ selected_sheet_cards: pickedCards, selected_builders: pickedBuilders })
  if (byRooms && !nonConceptRooms.length) {
    const what = [
      ...pickedCards.filter((k) => cardOf(k)?.needsRooms),
      ...pickedBuilders.filter((k) => builderOf(k)?.needsRooms),
    ].map((k) => titleOf(cardOf(k) ? 'card' : 'builder', k))
    return { ok: false, errors: [`${what.join(' and ')} work${what.length === 1 ? 's' : ''} room by room: pick at least one room`] }
  }

  return {
    ok: true,
    selection: {
      process: D1_TO_D2,
      selected_sheet_cards: inOrder(pickedCards, SHEET_CARDS.map((c) => c.key)),
      selected_builders: inOrder(pickedBuilders, BUILDERS.map((b) => b.key)),
      selected_rooms: roomOrder(pickedRooms),
    },
  }
}

/**
 * The selection a contract is emitted with — checked, or refused with the reasons.
 *  - `input` is what the page posted (formSelection). Without it the process's starting package is used.
 *  - Nothing is guessed and nothing is silently dropped: a key that is not in the list this process offers,
 *    a deferred MEP card on d1_to_d2, a room that is not on the board, or a package with nothing in it comes
 *    back as an error.
 */
export function resolveSelection(
  process: string | null | undefined,
  input: SelectionInput | undefined,
  known: { rooms: readonly ProjectRoomRef[]; last: ContractSelection | null }
): SelectionResult {
  if (String(process || '').trim() === D1_TO_D2) {
    return resolveD1ToD2Selection(input, known)
  }
  const cardsOffered = offersCards(process)
  const buildersOffered = offersBuilders(process)
  if (!cardsOffered && !buildersOffered) return { ok: true, selection: null }

  const errors: string[] = []
  let pickedCards: string[]
  let pickedBuilders: string[]
  let pickedRooms: string[]
  if (input) {
    const read = (value: unknown, label: string): string[] => {
      if (value === undefined) return []
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
        errors.push(`The picked ${label} could not be read. Reload the page and pick them again.`)
        return []
      }
      return [...new Set(value.map((v) => String(v).trim()).filter(Boolean))]
    }
    pickedCards = read(input.cards, 'sheet cards')
    pickedBuilders = read(input.builders, 'builders')
    pickedRooms = read(input.rooms, 'rooms')
    if (errors.length) return { ok: false, errors }
  } else {
    const start = defaultSelection(process, known.last)!
    pickedCards = [...start.selected_sheet_cards]
    pickedBuilders = [...start.selected_builders]
    pickedRooms = [...start.selected_rooms]
  }
  const packageTitle = process === D1_BUILD ? 'Draft 1 core set' : 'Custom Contract'

  // ---- every key is checked against the lists this process offers ----
  if (cardsOffered) {
    const allowed = cardsAllowed(process).map((c) => c.key)
    for (const k of pickedCards) if (!allowed.includes(k)) errors.push(`"${titleOf('card', k)}" is not a sheet card the ${packageTitle} offers`)
  } else if (pickedCards.length) {
    errors.push('This process takes its sheets from its playbook: sheet cards cannot be picked for it')
  }
  if (buildersOffered) {
    for (const k of pickedBuilders) if (!builderOf(k)) errors.push(`"${k}" is not in the list of builders`)
  } else if (pickedBuilders.length) {
    errors.push('This process does not take builders: untick the builders')
  }
  const cleanBoardRoomCodes = known.rooms.map(roomCodeOf).filter(Boolean)
  for (const r of pickedRooms) {
    if (isHouseCode(r) || !cleanBoardRoomCodes.includes(r)) errors.push(`Room ${r} is not on this project's board`)
  }
  if (errors.length) return { ok: false, errors }

  // ---- a package has to hold something, and room-by-room work needs rooms (CONCEPT can be ticked on its own or beside cards) ----
  const hasConcept = pickedRooms.some((r) => isConceptCode(r))
  const nonConceptRooms = pickedRooms.filter((r) => !isConceptCode(r))
  if (cardsOffered && !pickedCards.length && !pickedBuilders.length && !hasConcept) {
    errors.push(packageMinimum(process)!)
  }
  const byRooms = needsRooms({ selected_sheet_cards: pickedCards, selected_builders: pickedBuilders })
  if (byRooms && !nonConceptRooms.length) {
    const what = [...pickedCards.filter((k) => cardOf(k)?.needsRooms), ...pickedBuilders.filter((k) => builderOf(k)?.needsRooms)].map((k) => titleOf(cardOf(k) ? 'card' : 'builder', k))
    errors.push(`${what.join(' and ')} work${what.length === 1 ? 's' : ''} room by room: pick at least one room`)
  }
  if (!byRooms && nonConceptRooms.length) {
    errors.push(process === D1_BUILD ? 'The Draft 1 core set takes no rooms: untick the rooms' : 'Rooms go with the Interior Room Sheets card or the Targeted 3D Room Builder: pick one of them or untick the rooms')
  }
  if (errors.length) return { ok: false, errors }

  return {
    ok: true,
    selection: {
      process: String(process),
      selected_sheet_cards: cardsOffered ? inOrder(pickedCards, SHEET_CARDS.map((c) => c.key)) : [],
      selected_builders: buildersOffered ? inOrder(pickedBuilders, BUILDERS.map((b) => b.key)) : [],
      selected_rooms: roomOrder(pickedRooms),
    },
  }
}

/**
 * Stage C + sheetpick4app: resolves the room menu (and d1_to_d2 sheet card + room) selection for a room-board
 * playbook process, or delegates to resolveSelection for card and frame processes.
 */
export function resolveRoomMenuSelection(
  process: string | null | undefined,
  input: SelectionInput | undefined,
  known: { rooms: readonly ProjectRoomRef[]; last: ContractSelection | null; board?: string | null },
): SelectionResult {
  if (!offersRoomMenu(process, known.board)) return resolveSelection(process, input, known)
  if (String(process || '').trim() === D1_TO_D2) {
    return resolveD1ToD2Selection(input, known)
  }

  const buildersOffered = offersBuilders(process)
  const errors: string[] = []
  let pickedCards: string[]
  let pickedBuilders: string[]
  let pickedRooms: string[]
  if (input) {
    const read = (value: unknown, label: string): string[] | null => {
      if (value === undefined) return null
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
        errors.push(`The picked ${label} could not be read. Reload the page and pick them again.`)
        return []
      }
      return [...new Set(value.map((v) => String(v).trim()).filter(Boolean))]
    }
    pickedCards = read(input.cards, 'sheet cards') || []
    pickedBuilders = read(input.builders, 'builders') || []
    const explicitRooms = read(input.rooms, 'rooms')
    if (errors.length) return { ok: false, errors }
    if (explicitRooms === null) {
      const start = defaultRoomMenuSelection(process, known.last, known.rooms, known.board)!
      pickedRooms = [...start.selected_rooms]
    } else {
      pickedRooms = explicitRooms
    }
  } else {
    const start = defaultRoomMenuSelection(process, known.last, known.rooms, known.board)!
    pickedCards = [...start.selected_sheet_cards]
    pickedBuilders = [...start.selected_builders]
    pickedRooms = [...start.selected_rooms]
  }

  if (pickedCards.length) {
    errors.push('This process takes its sheets from its playbook: sheet cards cannot be picked for it')
  }
  if (buildersOffered) {
    for (const k of pickedBuilders) if (!builderOf(k)) errors.push(`"${k}" is not in the list of builders`)
  } else if (pickedBuilders.length) {
    errors.push('This process does not take builders: untick the builders')
  }
  const cleanBoardRoomCodes = known.rooms.map(roomCodeOf).filter(Boolean)
  for (const r of pickedRooms) {
    if (!isHouseCode(r) && !cleanBoardRoomCodes.includes(r)) errors.push(`Room ${r} is not on this project's board`)
  }
  pickedRooms = pickedRooms.filter((r) => !isHouseCode(r))
  if (errors.length) return { ok: false, errors }

  if (!pickedRooms.length) {
    return { ok: false, errors: ['At least one room must be ticked to lock and emit'] }
  }

  return {
    ok: true,
    selection: {
      process: String(process),
      selected_sheet_cards: [],
      selected_builders: buildersOffered ? inOrder(pickedBuilders, BUILDERS.map((b) => b.key)) : [],
      selected_rooms: roomOrder(pickedRooms),
    },
  }
}

/** "5 sheet cards · 0 builders · 0 rooms" */
export function describeSelection(selection: Pick<ContractSelection, 'selected_sheet_cards' | 'selected_builders' | 'selected_rooms'>): string {
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
  return [
    n(selection.selected_sheet_cards.length, 'sheet card', 'sheet cards'),
    n(selection.selected_builders.length, 'builder', 'builders'),
    n(selection.selected_rooms.length, 'room', 'rooms'),
  ].join(' · ')
}

/**
 * Which rooms the lock gates look at.
 *  - null: every room — a contract that is not selection-driven, as before.
 *  - a set of room ids: the picked rooms plus the house rows. A surgical package does not wait for the
 *    rooms it does not touch.
 */
export function gateRoomIds(
  selection: ContractSelection | null,
  rooms: { id: string; section_code: string }[],
  opts?: { roomMenu?: boolean },
): Set<string> | null {
  if (!selection || (!offersSheetCards(selection.process) && !opts?.roomMenu)) return null
  return new Set(
    rooms.filter((r) => isHouseCode(r.section_code) || selection.selected_rooms.includes(String(r.section_code))).map((r) => r.id)
  )
}
