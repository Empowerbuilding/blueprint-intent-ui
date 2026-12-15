import { cookies } from 'next/headers'

// A server action that could not save what the person pressed for says so here (work order of 14
// December 2026). Before this several actions ended with nothing saved and nothing shown.
// The reason is kept for the next page the person sees: components/action-notice.tsx reads it and
// shows it once, on whatever page they are on.

export const ACTION_ERROR_COOKIE = 'intent_action_error'
/** the notice is not shown again after this long, even if the page never read it */
export const ACTION_ERROR_SECONDS = 60

type DbError = { message?: string } | null | undefined
type SaveResult = { error?: DbError }

/**
 * true when the save failed. The person is then told: "<what> was not saved" with the database's reason.
 *  what  the thing in plain words, as the person would name it ("The decision line", "The build status")
 */
export async function reportIfFailed(what: string, result: SaveResult): Promise<boolean> {
  if (!result.error) return false
  await sayActionFailed(what, result.error)
  return true
}

/** Says that a save failed. Never throws: reporting a failure must not hide it. */
export async function sayActionFailed(what: string, error: DbError): Promise<void> {
  try {
    const jar = await cookies()
    jar.set(ACTION_ERROR_COOKIE, JSON.stringify({ what, reason: (error && error.message) || 'the database gave no reason' }), {
      path: '/',
      maxAge: ACTION_ERROR_SECONDS,
      sameSite: 'lax',
    })
  } catch {
    // the notice could not be kept for the page; the server log still has it
    console.error('action failed and the notice was not kept:', what, error)
  }
}
