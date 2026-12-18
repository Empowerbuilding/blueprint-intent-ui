// What nothing would be built for (plan row B7, part 2; build report part 5, G8; 17 December 2026).
//
// A sheet card or a builder a person ticked, for which Blueprint's stage pack has no phase or no work,
// is refused when the contract is locked: with a reason that names it, before anything is emitted. Until
// now such a contract was emitted, and the work-order compiler refused it afterwards (or, for a builder
// added to a Draft 1 to Draft 2 / Draft 2 to Draft 3 contract, built nothing for it and said nothing).
//
// WHAT THE APP KNOWS: the PACK RECORD of the project's process. Blueprint's automation/pack_sync.py writes
// it at every pack push (POST /api/processes) into intent_processes.pack_version and
// intent_processes.pack_keys (migration 20261217120000_process_pack_record.sql). Nothing is listed in
// this file: which keys have work comes from the record alone.
//
//   pack_keys = {
//     "format": 1,
//     "stage": "custom",                 the process key (stages/<stage>/pack.json)
//     "pack_version": 2,                 pack.json "pack_version"
//     "selection": true,                 the pack is compiled from the selection (cards, builders, rooms)
//     "cards":    { "<key>": { "serves": true, "by_room": false } },
//     "builders": { "<key>": { "serves": true, "by_room": false, "item": false } }
//   }
//   serves   a phase of the pack does work for the key ("serves" of a phase names it, or says "all")
//   by_room  the key works room by room: its work comes from the work items of the picked rooms
//   item     the pack itself gives the builder a work item (builders.<key>.item in pack.json)
//
// THE RULE is the compiler's (automation/work_order_compile_v2.py: picks_unknown, builder_items,
// keys_without_phase), as far as the pack alone decides it:
//   - a ticked key the pack does not know, or that no phase serves: nothing is built for it;
//   - a ticked builder gets work only from the pack's own item, from a work item of the contract that
//     names it (the app writes none yet), or, when it works room by room, from the picked rooms;
//   - a pack that is not compiled from a selection builds nothing for a builder added to its contract.
// WHAT IS NOT DECIDED HERE: whether the contract holds a work item for a ticked sheet card (the compiler
// files work items by sheet number), and whether a picked room gives a room-by-room key any work. The
// compiler still refuses those; this check does not guess them.
//
// A process with no usable pack record refuses every package that ticks a card or a builder, and the
// reason names the fix. A contract that ticks neither is never held up by the record.
//
// PURE: no database, no clock. Relative imports and erasable types only.

import { builderOf, cardOf } from './contract-selection.ts'

export const PACK_RECORD_FORMAT = 1

export type PackKey = { serves: boolean; by_room: boolean; item: boolean }

export type PackRecord = {
  stage: string
  pack_version: number
  /** the pack is compiled from the selection of its contract */
  selection: boolean
  cards: Record<string, PackKey>
  builders: Record<string, PackKey>
}

/** the pack record of a process as the app holds it: usable, or the reason why it is not */
export type PackState = { ok: true; record: PackRecord } | { ok: false; why: string }

/** what is passed to the page: the two columns of intent_processes, as read */
export type PackColumns = { pack_version?: unknown; pack_keys?: unknown }

export type NothingBuilt = {
  /** the key of the sheet card or builder; for kind "pack" the key of the process */
  key: string
  kind: 'card' | 'builder' | 'pack'
  reason: string
}

export type PackSelection = { selected_sheet_cards: string[]; selected_builders: string[]; selected_rooms: string[] }

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function readKeys(raw: unknown, name: string): Record<string, PackKey> | string {
  if (!isObject(raw)) return 'its list "' + name + '" is missing'
  // no prototype: a key named like a property of every object ("constructor", "__proto__") is a key like any other
  const out: Record<string, PackKey> = Object.create(null)
  for (const [key, row] of Object.entries(raw)) {
    if (!isObject(row) || typeof row.serves !== 'boolean') return 'its entry ' + name + '.' + key + ' does not say whether a phase serves it'
    for (const flag of ['by_room', 'item'] as const) {
      if (row[flag] !== undefined && typeof row[flag] !== 'boolean') return 'its entry ' + name + '.' + key + '.' + flag + ' is not yes or no'
    }
    out[key] = { serves: row.serves, by_room: row.by_room === true, item: row.item === true }
  }
  return out
}

/**
 * The pack record of one process, checked. Nothing is assumed: a record that is missing, is of another
 * process, is in a format this code does not read, or disagrees with the version beside it is not used.
 */
export function readPackRecord(processKey: string, columns: PackColumns | null | undefined): PackState {
  const raw = columns?.pack_keys
  if (raw === null || raw === undefined) return { ok: false, why: 'none has been written yet' }
  if (!isObject(raw)) return { ok: false, why: 'it cannot be read' }
  if (raw.format !== PACK_RECORD_FORMAT) return { ok: false, why: 'it is written in a format this version of the app does not read (format ' + JSON.stringify(raw.format ?? null) + ')' }
  if (raw.stage !== processKey) return { ok: false, why: 'it is the record of another process (' + JSON.stringify(raw.stage ?? null) + ')' }
  const version = raw.pack_version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return { ok: false, why: 'it names no pack version' }
  const beside = columns?.pack_version
  if (beside !== null && beside !== undefined && beside !== version) return { ok: false, why: 'it is of pack version ' + version + ', and the process is marked with pack version ' + JSON.stringify(beside) }
  if (typeof raw.selection !== 'boolean') return { ok: false, why: 'it does not say whether the pack is compiled from a selection' }
  const cards = readKeys(raw.cards, 'cards')
  if (typeof cards === 'string') return { ok: false, why: cards }
  const builders = readKeys(raw.builders, 'builders')
  if (typeof builders === 'string') return { ok: false, why: builders }
  return { ok: true, record: { stage: processKey, pack_version: version, selection: raw.selection, cards, builders } }
}

const cardName = (key: string) => {
  const card = cardOf(key)
  return card ? '"' + card.title + '" (' + card.key + ')' : '"' + key + '"'
}
const builderName = (key: string) => {
  const builder = builderOf(key)
  return builder ? '"' + builder.title + '" (' + builder.key + ')' : '"' + key + '"'
}

/** the words every reason ends its first sentence with: what follows from it */
export const NOTHING_BUILT = 'so nothing would be built for it and nothing was emitted'

/**
 * Every ticked sheet card and builder nothing would be built for, each with its reason. [] = nothing to
 * refuse on this ground.
 *  selection  what is ticked (null = the contract carries no package)
 *  process    the project's process: its key and its title
 *  pack       the pack record of that process (readPackRecord)
 *  named      keys a work item of the contract names itself (none today: the app writes no such key yet)
 */
export function nothingBuiltFor(
  selection: PackSelection | null | undefined,
  process: { key: string; title: string },
  pack: PackState,
  named: { cards?: string[]; builders?: string[] } = {},
): NothingBuilt[] {
  const cards = [...new Set(selection?.selected_sheet_cards || [])]
  const builders = [...new Set(selection?.selected_builders || [])]
  if (!cards.length && !builders.length) return []
  if (!pack.ok) {
    return [
      {
        key: process.key,
        kind: 'pack',
        reason:
          'The app holds no usable pack record of the process "' + process.title + '" (' + pack.why + '), so it cannot tell whether anything would be built for the ' +
          'sheet cards and builders ticked, and nothing was emitted. Ask Blueprint to push the pack of this process (pack_sync.py push --stage ' + process.key + '); then lock again.',
      },
    ]
  }
  const record = pack.record
  const packName = 'Blueprint\'s stage pack "' + record.stage + '" (version ' + record.pack_version + ')'
  const out: NothingBuilt[] = []
  for (const key of cards) {
    const row = record.cards[key]
    const why = !row ? 'is not in ' + packName : !row.serves ? 'has no phase in ' + packName : null
    if (why) out.push({ key, kind: 'card', reason: 'The sheet card ' + cardName(key) + ' ' + why + ', ' + NOTHING_BUILT + '. Untick it, or ask Blueprint to give it a phase in the pack.' })
  }
  for (const key of builders) {
    const row = record.builders[key]
    let why: string | null = null
    if (!record.selection && !row) why = 'is added to a "' + process.title + '" contract, and ' + packName + ' builds only what its playbook lists: it has no phase for a builder'
    else if (!row) why = 'is not in ' + packName
    else if (!row.serves) why = 'has no phase in ' + packName
    else if (!row.item && !row.by_room && !(named.builders || []).includes(key)) why = 'has no work item in ' + packName + ', and the contract names none for it'
    if (why) out.push({ key, kind: 'builder', reason: 'The builder ' + builderName(key) + ' ' + why + ', ' + NOTHING_BUILT + '. Untick it, or ask Blueprint to give it a work item in the pack.' })
  }
  return out
}

/** the reasons alone, in the order the keys were checked: what buildAndEmit refuses with and the button shows */
export function nothingBuiltReasons(list: NothingBuilt[]): string[] {
  return list.map((entry) => entry.reason)
}
