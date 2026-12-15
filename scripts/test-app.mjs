// The app's own tests — the server routes, server actions and components, run on an in-memory database
// (scripts/test-support). Each file in scripts/tests/ runs in its own process, so a setting one test
// makes (an environment value, a stand-in for a model) cannot leak into another. `npm test` runs these
// after the library tests (scripts/test-libs.mjs).
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const files = readdirSync(path.join(here, 'tests')).filter((f) => f.endsWith('.test.mjs')).sort()

let failed = 0
for (const file of files) {
  console.log('\n— ' + file + ' —')
  const run = spawnSync(process.execPath, ['--import', './scripts/test-support/register.mjs', path.join(here, 'tests', file)], { cwd: path.resolve(here, '..'), stdio: 'inherit' })
  if (run.status !== 0) failed++
}
console.log('\n' + (files.length - failed) + '/' + files.length + ' app test files passed')
if (failed) process.exitCode = 1
