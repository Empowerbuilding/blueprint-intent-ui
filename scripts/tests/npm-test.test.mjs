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

// Third part of the work order of 14 December 2026, change 6: the file a test writes to stand in for a
// module (scripts/test-support/own.mjs) is removed when the test ends.

test('test support: the stand-in file is removed when the test process ends', async () => {
  const { spawnSync } = await import('node:child_process')
  const { existsSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const path = await import('node:path')
  const script = "import { standInFor } from './scripts/test-support/own.mjs'; standInFor({ react: 'data:text/javascript,export const x = 1' }); console.log(process.pid)"
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: new URL('../../', import.meta.url) })
  const pid = String(child.stdout).trim()
  eq([child.status, pid.length > 0, existsSync(path.join(tmpdir(), 'codie-own-stubs-' + pid + '.json'))], [0, true, false])
})

// Third part of the work order of 14 December 2026, change 7: a test reads what the repository says, not
// what is inside a dependency's own folder, so an upgrade cannot fail `npm test` and stop a deploy.
test("tests: no test reads inside a dependency's own folder", async () => {
  const { readdirSync, readFileSync } = await import('node:fs')
  const here = new URL('../', import.meta.url)
  const inside = ['node' + '_modules', 'next/' + 'dist/']
  const files = ['tests', 'test-support'].flatMap((dir) => readdirSync(new URL(dir + '/', here)).filter((f) => f.endsWith('.mjs')).map((f) => dir + '/' + f))
  eq(files.filter((f) => inside.some((needle) => readFileSync(new URL(f, here), 'utf8').includes(needle))), [])
})

await run()
