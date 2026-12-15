// The database and fetch stand-ins a test has switched on. The Next / supabase stand-ins read from here,
// so one `selectDb(db)` swaps the database for every module a test imports.
let current = { db: null, fetch: null }

export function selectDb(db) {
  current = { ...current, db }
}

export function useFetch(fetchImpl) {
  current = { ...current, fetch: fetchImpl }
}

export const currentDb = () => current.db
export const currentFetch = () => current.fetch
