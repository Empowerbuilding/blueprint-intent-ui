// Change 5 (work order 14 December 2026): one command, `npm test`, runs the project's tests — the library
// tests first, then the app's own tests. The deploy script is to run this command (Tony).
import { test, eq, run } from '../test-support/runner.mjs'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))

test('npm test: the project has a test command', () => {
  eq(typeof pkg.scripts.test, 'string')
})

test('npm test: it runs the library tests', () => {
  eq(pkg.scripts.test.includes('scripts/test-libs.mjs'), true)
})

test('npm test: it runs the app tests after them, and stops at the first suite that fails', () => {
  eq([pkg.scripts.test.includes('scripts/test-app.mjs'), /test-libs\.mjs"?\s*&&\s*"?node scripts\/test-app\.mjs/.test(pkg.scripts.test)], [true, true])
})

test('npm test: the library tests pass on their own', async () => {
  const { spawnSync } = await import('node:child_process')
  const run = spawnSync(process.execPath, ['scripts/test-libs.mjs'], { cwd: new URL('../../', import.meta.url) })
  eq([run.status, /passed/.test(String(run.stdout))], [0, true])
})

await run()
