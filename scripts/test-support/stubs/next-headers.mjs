// Stand-in for next/headers: a cookie jar a test can read and reset (globalThis.__codieCookies).
const jar = () => globalThis.__codieCookies || (globalThis.__codieCookies = new Map())

export async function cookies() {
  return {
    getAll: () => [...jar().entries()].map(([name, value]) => ({ name, value })),
    get: (name) => (jar().has(name) ? { name, value: jar().get(name) } : undefined),
    set(name, value) {
      if (typeof name === 'string') jar().set(name, String(value))
      else jar().set(name.name, String(name.value))
    },
    delete(name) {
      jar().delete(typeof name === 'string' ? name : name.name)
    },
  }
}

export async function headers() {
  return new Headers()
}
