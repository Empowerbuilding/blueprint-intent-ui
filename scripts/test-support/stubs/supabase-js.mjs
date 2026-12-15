import { currentDb } from '../current.mjs'
export function createClient() {
  return currentDb().client
}
