export async function cookies() {
  return { getAll: () => [], set() {}, get: () => undefined }
}
export async function headers() {
  return new Headers()
}
