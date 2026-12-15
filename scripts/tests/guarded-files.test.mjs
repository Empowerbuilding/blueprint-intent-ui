// Work order of 14 December 2026, third part, change 8: the repository says which files are guarded.
// AGENTS.md, line 6: a change to a guarded file ships with a test and a note to Blueprint. The list is kept
// in one place, src/lib/guarded-files.ts, and the README names it and lists the files.
import { test, eq, run } from '../test-support/runner.mjs'
import { existsSync, readFileSync } from 'node:fs'

const { GUARDED_FILES } = await import('@/lib/guarded-files')
const root = new URL('../../', import.meta.url)

test('guarded files: every file on the list exists', () => {
  eq(GUARDED_FILES.filter((file) => !existsSync(new URL(file, root))), [])
})

test('guarded files: src/lib/emit-core.ts is on the list', () => {
  eq(GUARDED_FILES.includes('src/lib/emit-core.ts'), true)
})

test('guarded files: the README lists every guarded file and says what a change to one ships with', () => {
  const readme = readFileSync(new URL('README.md', root), 'utf8')
  eq([GUARDED_FILES.filter((file) => !readme.includes('`' + file + '`')), /a test and a note to Blueprint/.test(readme), readme.includes('src/lib/guarded-files.ts')], [[], true, true])
})

await run()
