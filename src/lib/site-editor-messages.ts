/**
 * Plain sentences for the Site editor — ORDER sitedir1 (2026-12-26), rule 4.
 *
 * The engine answers its own homeowner sentence for everything it can see
 * (`site_editor_state.HOMEOWNER_MESSAGES`). This file covers only what the engine
 * cannot answer, because it was never reached: the engine is down, it timed out,
 * or the request never left the app.
 */
export const SITE_EDITOR_MESSAGES: Record<string, string> = {
  engine_unreachable: 'The site plan service is not answering right now. Try again in a minute.',
  engine_timeout: 'The lot lookup took too long. Try again in a minute.',
  open_timeout: 'Opening your site plan took too long. Try again in a minute.',
  save_timeout: 'Saving your site plan took too long. Try again in a minute.',
  incomplete_address: 'Add the lot address \u2014 street, city, state and ZIP \u2014 then try again.',
  bad_request: 'We could not open this project. Reload the page and try again.',
}

export const SITE_EDITOR_FALLBACK = 'Something went wrong on our side. Try again in a minute.'

/** The one sentence the page shows for `code`. */
export function siteEditorMessage(code?: string): string {
  return (code && SITE_EDITOR_MESSAGES[code]) || SITE_EDITOR_FALLBACK
}

/** True when `text` looks like developer text (no engine sentence came back). */
export function isDeveloperText(text?: string): boolean {
  const t = (text || '').trim()
  if (!t) return true
  return /^engine \d{3}$/.test(t) || t === 'engine timeout' || t === 'engine unreachable'
}
