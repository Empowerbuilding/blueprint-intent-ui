// Saving a standard is two writes: the document moves to its next version, and that version's content is
// written to its history. The two cannot be one transaction through the database API, so this does them
// in an order that keeps the rule of the work order of 14 December 2026: a standard at version N always
// has its history row.
//   - an existing standard: the document is updated, then the history row is written; if the history row
//     fails, the document is put back to what it was and the caller is told;
//   - a new standard: the document is inserted, then its version 1 history row; if that fails, the
//     document is removed again and the caller is told.
// Used by the machine route (/api/standards) and by the Rulebook pages' actions.

type DbError = { message?: string } | null
type Row = Record<string, unknown>
// the two supabase clients (a user's session, the service role) have different generics; only the calls
// made here matter, so the builder is typed loosely, as lib/outline-vision.ts and lib/processes.ts do
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Builder = any
type Client = { from: (table: string) => Builder }

/** the columns of the document that a save can change */
const DOCUMENT_COLUMNS = ['slug', 'category', 'title', 'description', 'content', 'format', 'source_path', 'stage', 'version', 'active', 'updated_by', 'updated_at'] as const

const said = (e: DbError) => (e && e.message ? e.message : 'the database gave no reason')

export type StandardSave =
  | { ok: true; version: number; created: boolean }
  | { ok: false; error: string }

/**
 * Writes `fields` as the next version of a standard (or as a new standard when `existing` is null),
 * with its history row.
 *  existing  the document as it is now (any row that has id and version), or null
 *  note      the reason written on the history row
 */
export async function saveStandardVersion(
  client: Client,
  args: {
    existing: Row | null
    fields: Row
    note?: string | null
    editedBy?: string | null
  },
): Promise<StandardSave> {
  const standards = client.from('intent_standards')
  const history = client.from('intent_standards_versions')

  if (!args.existing) {
    const { data: inserted, error: insErr } = (await standards
      .insert({ ...args.fields, version: 1, active: true })
      .select('id')
      .single()) as { data: Row | null; error: DbError }
    if (insErr || !inserted) return { ok: false, error: insErr ? said(insErr) : 'the document was not written' }
    const id = inserted.id
    const { error: histErr } = (await history.insert({ standard_id: id, version: 1, content: args.fields.content, note: args.note || null, edited_by: args.editedBy ?? null })) as { error: DbError }
    if (histErr) {
      // the document must not exist without its version 1 history row
      const { error: backErr } = (await standards.delete().eq('id', id)) as { error: DbError }
      return {
        ok: false,
        error:
          'its history row could not be written (' + said(histErr) + '), so the document was not saved' +
          (backErr ? ' — and could not be removed again (' + said(backErr) + ')' : ''),
      }
    }
    return { ok: true, version: 1, created: true }
  }

  const id = args.existing.id
  const nextVersion = (Number(args.existing.version) || 1) + 1
  // what the document is now, for the put-back
  const before: Row = {}
  for (const col of DOCUMENT_COLUMNS) if (args.existing[col] !== undefined) before[col] = args.existing[col]

  const { error: updErr } = (await standards.update({ ...args.fields, version: nextVersion, ...(args.editedBy !== undefined ? { updated_by: args.editedBy } : {}) }).eq('id', id)) as { error: DbError }
  if (updErr) return { ok: false, error: said(updErr) }

  const { error: histErr } = (await history.insert({ standard_id: id, version: nextVersion, content: args.fields.content, note: args.note || null, edited_by: args.editedBy ?? null })) as { error: DbError }
  if (!histErr) return { ok: true, version: nextVersion, created: false }

  // no history row for the new version: the document goes back to the version that has one
  const { error: backErr } = Object.keys(before).length ? ((await standards.update(before).eq('id', id)) as { error: DbError }) : { error: null }
  return {
    ok: false,
    error:
      'the history row for v' + nextVersion + ' could not be written (' + said(histErr) + '), so the document was left at v' + (Number(args.existing.version) || 1) +
      (backErr ? ' — but could not be put back (' + said(backErr) + ')' : ''),
  }
}
