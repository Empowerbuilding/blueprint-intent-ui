// A small test runner for the app's own tests (scripts/tests/*.test.mjs): a test is a name and an
// async function that throws when something is wrong. `npm test` runs them after the library tests.
const tests = []

export function test(name, fn) {
  tests.push({ name, fn })
}

const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v))

/** throws when got and want are not the same value */
export function eq(got, want) {
  const g = show(got)
  const w = show(want)
  if (g !== w) throw new Error('got  ' + g + '\n      want ' + w)
}

export function ok(value, message) {
  if (!value) throw new Error(message || 'expected a truthy value')
}

/** what the search params of a redirect thrown by the next/navigation stand-in say, or null */
export function redirectOf(error, key) {
  const url = error && error.redirect
  if (!url) throw error
  return key == null ? url : new URL(url, 'http://test.local').searchParams.get(key)
}

export async function run() {
  let failed = 0
  for (const t of tests) {
    try {
      await t.fn()
      console.log('ok  ', t.name)
    } catch (e) {
      failed++
      console.log('FAIL', t.name)
      for (const line of String((e && e.message) || e).split('\n')) console.log('      ' + line)
    }
  }
  console.log('\n' + (tests.length - failed) + '/' + tests.length + ' app checks passed')
  if (failed) process.exitCode = 1
}
