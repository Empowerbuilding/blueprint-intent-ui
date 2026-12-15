// Saving a standard is two writes: the document moves to its next version, and that version's content is
// written to its history. The two cannot be one transaction through the database API, so this does them
// in an order that keeps the rule of the work order of 14 December 2026: a standard at version N always
// has its history row.
//   - an existing standard: the document is updated — only from the version this save read, so two saves
//     made from the same version cannot both write — then the history row is written; if the history row
//     fails, the document is put back to what it was and the caller is told;
//   - a new standard: the document is inserted, then its version 1 history row; if that fails, the
//     document is removed again and the caller is told. Two pushes that create the same document cannot
//     both write: the slug is unique in the table, so the database refuses the second, and that push is
//     told it lost the race (work order of 14 December 2026, third part, change 5).
// Used by the machine route (/api/standards) and by the Rulebook pages' actions.

type DbError = { message?: string; code?: string } | null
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
  | { ok: false; error: string; /** true when another save reached the document first: nothing was written */ conflict?: boolean }

/** what the Rulebook editor says when the document moved on since it was opened (work order of 14 December 2026, third part) */
export function editorVersionConflictReason(openedAt: number, live: number): string {
  return (
    'version conflict: the document was saved by someone else since your editor opened it (it is at v' + live + ' now; your editor opened it at v' + openedAt +
    '), so nothing was saved. Copy your change, reload the page, and save it again from the newer version.'
  )
}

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
  // Every query starts a new builder: a builder keeps what it is given (a filter, a select), so two queries
  // made through one builder would carry each other's filters.
  const standards = () => client.from('intent_standards')
  const history = () => client.from('intent_standards_versions')

  if (!args.existing) {
    const { data: inserted, error: insErr } = (await standards()
      .insert({ ...args.fields, version: 1, active: true })
      .select('id')
      .single()) as { data: Row | null; error: DbError }
    if (insErr || !inserted) {
      // 23505 is the database's own code for a value that must be unique
      if (insErr && insErr.code === '23505') {
        return { ok: false, conflict: true, error: 'version conflict: another push created the document "' + String(args.fields.slug) + '" while this one was being made, so nothing was saved. Read the document again, and make your change from its current version.' }
      }
      return { ok: false, error: insErr ? said(insErr) : 'the document was not written' }
    }
    const id = inserted.id
    const { error: histErr } = (await history().insert({ standard_id: id, version: 1, content: args.fields.content, note: args.note || null, edited_by: args.editedBy ?? null })) as { error: DbError }
    if (histErr) {
      // the document must not exist without its version 1 history row
      const { error: backErr } = (await standards().delete().eq('id', id)) as { error: DbError }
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
  const currentVersion = Number(args.existing.version) || 1
  const nextVersion = currentVersion + 1
  // what the document is now, for the put-back
  const before: Row = {}
  for (const col of DOCUMENT_COLUMNS) if (args.existing[col] !== undefined) before[col] = args.existing[col]

  // The document is moved only from the version this save read (work order of 14 December 2026, second
  // part): two saves made from the same version cannot both write. When another save got there first, no row
  // is at that version any more, so nothing is written, nothing is put back, and the person is told.
  const { data: moved, error: updErr } = (await standards()
    .update({ ...args.fields, version: nextVersion, ...(args.editedBy !== undefined ? { updated_by: args.editedBy } : {}) })
    .eq('id', id)
    .eq('version', currentVersion)
    .select('id')
    .maybeSingle()) as { data: Row | null; error: DbError }
  if (updErr) return { ok: false, error: said(updErr) }
  if (!moved) {
    // which version is live now, for the message; the conflict is told even when that cannot be read
    const { data: live } = (await standards().select('version').eq('id', id).maybeSingle()) as { data: Row | null }
    return {
      ok: false,
      conflict: true,
      error:
        'version conflict: ' +
        (live ? 'the document is at v' + (Number(live.version) || 1) + ' now, not v' + currentVersion : 'the document is no longer at v' + currentVersion) +
        ' — it was saved by someone else while this change was being made, so nothing was saved. Read it again and make the change from there.',
    }
  }

  const { error: histErr } = (await history().insert({ standard_id: id, version: nextVersion, content: args.fields.content, note: args.note || null, edited_by: args.editedBy ?? null })) as { error: DbError }
  if (!histErr) return { ok: true, version: nextVersion, created: false }

  // no history row for the new version: the document goes back to the version that has one — unless
  // another save has replaced it meanwhile, in which case it is left to that save
  const { data: back, error: backErr } = (Object.keys(before).length
    ? await standards().update(before).eq('id', id).eq('version', nextVersion).select('id').maybeSingle()
    : { data: {}, error: null }) as { data: Row | null; error: DbError }
  const left = backErr
    ? 'so the document was left at v' + currentVersion + ' — but could not be put back (' + said(backErr) + ')'
    : back
      ? 'so the document was left at v' + currentVersion
      : 'and the document was not put back to v' + currentVersion + ', because another save replaced it meanwhile'
  return { ok: false, error: 'the history row for v' + nextVersion + ' could not be written (' + said(histErr) + '), ' + left }
}
