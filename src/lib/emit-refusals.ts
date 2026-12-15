// What stops a contract from being locked and emitted, besides the lock gates (work order of 14
// December 2026). Three things, each refused with a reason the person can act on:
//   - the project's process is not live: no work order is compiled from it (Conway D1 v1, 2026-12-13);
//   - the typed contract (v2) cannot be built from the project as it stands;
//   - a picked sheet card pins no page standard, the document that says how its sheet is laid out.
// The server refuses on these (lib/emit-core.ts buildAndEmit) and the Lock & Emit page disables its
// button with the same words, so nothing is pressed that would be refused.
//
// PURE: no database, no clock. Relative imports and erasable types only.

import { cardOf } from './contract-selection.ts'

export type EmitRefusalInput = {
  /** live | draft, as the process table has it */
  processStatus: string | null | undefined
  processTitle: string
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

export function typedContractReasons(v2Errors: string[]): string[] {
  if (!v2Errors.length) return []
  return ['The typed contract (v2) is not complete, so nothing was emitted. Fix these, then lock again:', ...v2Errors]
}

/** one reason per picked sheet card that pins no page standard */
export function cardWithoutPageStandardReasons(cardKeys: string[]): string[] {
  return cardKeys
    .filter((key) => !hasPageStandard(key))
    .map((key) => `The sheet card ${nameOf(key)} has no page standard, so nothing was emitted. Untick it until Blueprint binds a page-… standard to it.`)
}

/** every reason a contract is refused, in the order they are checked */
export function emitRefusals(input: EmitRefusalInput): string[] {
  const process = processNotLiveReason(input.processStatus, input.processTitle)
  return [
    ...(process ? [process] : []),
    ...typedContractReasons(input.v2Errors || []),
    ...cardWithoutPageStandardReasons(input.selectedCards || []),
  ]
}
