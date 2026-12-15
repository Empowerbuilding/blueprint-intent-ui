// A test file may stand in for one module itself — for example react, to collect a component's effects.
// `standInFor({ react: 'data:text/javascript,...' })` makes every import of that name, from then on in this
// test file, load the module at the url given. Returns a function that ends it.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const file = () => path.join(os.tmpdir(), 'codie-own-stubs-' + process.pid + '.json')

export function standInFor(modules) {
  fs.writeFileSync(file(), JSON.stringify(modules))
  // the file goes when the test ends, however it ends; the returned function ends it sooner
  const end = () => fs.rmSync(file(), { force: true })
  process.on('exit', end)
  return end
}
