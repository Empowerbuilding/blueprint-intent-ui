// What stops a contract from being locked and emitted, besides the lock gates (work order of 14
// December 2026). Four things, each refused with a reason the person can act on:
//   - the project's process is not live: no work order is compiled from it (Conway D1 v1, 2026-12-13);
//   - the process is live but has no pack version recorded: the compiler stops on the missing pack
//     (third part of the work order, change 9; yes from Mitch, 15 December 2026). When the pack version
//     could not be read, the refusal says that instead (second correction of the same day);
//   - the typed contract (v2) cannot be built from the project as it stands;
//   - a picked sheet card pins no page standard, the document that says how its sheet is laid out.
// The server refuses on these (lib/emit-core.ts buildAndEmit) and the Lock & Emit page disables its
// button with the same words, so nothing is pressed that would be refused.
//
// PURE: no database, no clock. Relative imports and erasable types only.

import { cardOf } from './contract-selection.ts'
import type { ProcessRow } from './processes.ts'

export type EmitRefusalInput = {
  /** live | draft, as the process table has it */
  processStatus: string | null | undefined
  processTitle: string
  /** the pack version recorded on the process; null = none is recorded */
  processPackVersion: number | null
  /** false when the pack version could not be read; processPackVersion then says nothing */
  processPackVersionRead: boolean
  /** what the typed contract is missing; empty = it can be built */
  v2Errors: string[]
  /** the sheet cards picked for this contract */
  selectedCards: string[]
}

/** A card's page standard is a document whose slug starts with page- (page-a105, page-a100-2). */
export function hasPageStandard(cardKey: string): boolean {
  return !!cardOf(cardKey)?.standards.some((slug) => slug.startsWith('page-'))
}

/** the title and key of a sheet card, for a message */
const nameOf = (cardKey: string) => {
  const card = cardOf(cardKey)
  return card ? `"${card.title}" (${card.key})` : cardKey
}

export function processNotLiveReason(status: string | null | undefined, title: string): string | null {
  if (status === 'live') return null
  return `The process "${title}" is not live yet, so nothing was emitted. Have it marked live first: no work order is compiled from the contract of a process that is not live.`
}

/** a process as far as the pack version goes: what is recorded, and whether that could be read */
export type ProcessForPack = Pick<ProcessRow, 'title' | 'pack_version' | 'packVersionRead'>

/**
 * null when the process has a pack version recorded (a process that is not live is refused on its own).
 * Two refusals otherwise, each for its own case: none is recorded (Tony or Codie record it), or the pack
 * version could not be read just now (the person tries again).
 */
export function processWithoutPackReason(process: ProcessForPack): string | null {
  if (!process.packVersionRead) {
    return `Nothing was emitted: the pack version could not be read; try again. The process "${process.title}" was being checked, and the app could not read just now whether a pack version is recorded on it.`
  }
  if (process.pack_version != null) return null
  return `The process "${process.title}" has no pack version recorded, so nothing was emitted. Ask Tony or Codie to record the version of its stage pack on the process, then try again.`
}

export function typedContractReasons(v2Errors: string[]): string[] {
  if (!v2Errors.length) return []
  return ['The typed contract (v2) is not complete, so nothing was emitted. Fix these, then lock again:', ...v2Errors]
}

export type CardForPageCheck = { key: string; title: string; standards: (string | { slug: string })[] }

/** one reason per picked sheet card that pins no page standard */
export function cardWithoutPageStandardReasons(cardKeys: string[], catalogue?: CardForPageCheck[]): string[] {
  const byKey = catalogue ? new Map(catalogue.map((c) => [c.key, c])) : null
  const hasPage = (key: string): boolean => {
    const custom = byKey?.get(key)
    if (custom) {
      return custom.standards.some((s) => (typeof s === 'string' ? s : s.slug).startsWith('page-'))
    }
    return hasPageStandard(key)
  }
  const labelOf = (key: string): string => {
    const custom = byKey?.get(key)
    if (custom) return `"${custom.title}" (${custom.key})`
    return nameOf(key)
  }
  return cardKeys
    .filter((key) => !hasPage(key))
    .map((key) => `The sheet card ${labelOf(key)} has no page standard, so nothing was emitted. Untick it until Blueprint binds a page-… standard to it.`)
}

/** every reason a contract is refused, in the order they are checked */
export function emitRefusals(input: EmitRefusalInput): string[] {
  const process = processNotLiveReason(input.processStatus, input.processTitle)
  const pack = process
    ? null
    : processWithoutPackReason({ title: input.processTitle, pack_version: input.processPackVersion, packVersionRead: input.processPackVersionRead })
  return [
    ...(process ? [process] : []),
    ...(pack ? [pack] : []),
    ...typedContractReasons(input.v2Errors || []),
    ...cardWithoutPageStandardReasons(input.selectedCards || []),
  ]
}
