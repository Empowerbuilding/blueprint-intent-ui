// The notice the app posts when a contract is locked and emitted. It is a short event — the project,
// the version, the process — and says where the contract is. It is never an instruction and names no
// person (rule 3 of AGENTS.md): the compiler reads the contract itself and works by its own rules.
// The copy that used to be pasted here ran to 210,000 characters in the portal channel (work order of
// 14 December 2026; the last instruction in it was removed on Mitch's go-ahead of 15 December 2026).
//
// PURE: no database, no clock. Relative imports and erasable types only.

/** the notice never reaches this many characters */
export const EMIT_NOTICE_LIMIT = 500

export type EmitNoticeInput = {
  projectId: string
  /** the project's name as the pages show it */
  project: string
  version: number
  /** the process the contract was emitted under */
  process: string | null
  /** work items on the typed contract (v2); null = the typed contract is not on the emission */
  typedWorkItems: number | null
}

export function emitNotice(input: EmitNoticeInput): string {
  const head = '📋 Intent contract v' + input.version + ' for '
  const tail =
    ' locked & emitted.' +
    (input.process ? ' Process: ' + input.process + '.' : '') +
    (input.typedWorkItems == null
      ? ' Typed contract: not on this emission.'
      : ' Typed contract: ' + input.typedWorkItems + ' work item' + (input.typedWorkItems === 1 ? '' : 's') + '.') +
    ' Contract: GET /api/contract/' + input.projectId + '?version=' + input.version + ' (header x-prefill-secret).'
  // a long project name is shortened, never the rest: the contract address must survive
  const room = EMIT_NOTICE_LIMIT - 1 - head.length - tail.length
  const chars = [...String(input.project || '').trim()]
  const name = !chars.length ? 'project' : chars.length <= room ? chars.join('') : chars.slice(0, Math.max(1, room - 1)).join('') + '…'
  return head + name + tail
}
