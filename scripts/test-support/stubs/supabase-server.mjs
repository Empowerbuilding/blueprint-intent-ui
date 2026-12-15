import { currentDb } from '../current.mjs'
export async function createClient() {
  return currentDb().client
}
