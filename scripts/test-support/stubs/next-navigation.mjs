// redirect() and notFound() throw, as they do in Next; the thrown error carries the address in `.redirect`.
const thrown = (kind, url) => {
  const error = new Error('NEXT_' + kind)
  error.digest = 'NEXT_' + kind + ';replace;' + (url || '') + ';307;'
  error.redirect = url || null
  error.kind = kind
  return error
}
export function redirect(url) { throw thrown('REDIRECT', url) }
export function permanentRedirect(url) { throw thrown('REDIRECT', url) }
export function notFound() { throw thrown('NOT_FOUND', null) }
export const RedirectType = { push: 'push', replace: 'replace' }
