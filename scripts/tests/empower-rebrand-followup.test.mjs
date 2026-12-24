// Proof for the four follow-up repairs from the independent check of the Empower Building
// rebrand branch (job intentrebrand1d, 24 December 2026, ORDER.md). Each check here is written
// to fail if its paired repair is undone; see REPORT-d.md in the job folder for the
// "undo it, watch it fail" verification notes.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, ok, run } from '../test-support/runner.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

function walk(dir) {
  const out = []
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(rel))
    else out.push(rel)
  }
  return out
}

// ---------------------------------------------------------------------------
// 1. favicon.ico carries three pictures — 16x16, 32x32 and 48x48
// ---------------------------------------------------------------------------
test('followup: favicon.ico has 16, 32 and 48 px images', () => {
  const buf = fs.readFileSync(path.join(root, 'src/app/favicon.ico'))
  ok(buf.length > 6 && buf.readUInt16LE(0) === 0 && buf.readUInt16LE(2) === 1, 'favicon.ico has a valid ICO header')
  const count = buf.readUInt16LE(4)
  const sizes = []
  for (let i = 0; i < count; i++) {
    const off = 6 + i * 16
    let w = buf.readUInt8(off)
    let h = buf.readUInt8(off + 1)
    if (w === 0) w = 256
    if (h === 0) h = 256
    sizes.push(w + 'x' + h)
  }
  for (const want of ['16x16', '32x32', '48x48']) {
    ok(sizes.includes(want), 'favicon.ico includes a ' + want + ' image (found: ' + sizes.join(', ') + ')')
  }
})

// ---------------------------------------------------------------------------
// 2. catalog start picker label drops "Barnhaus"
// ---------------------------------------------------------------------------
test('followup: catalog start picker label reads "Start from a Catalog Plan" with no "Barnhaus"', () => {
  const files = walk('src/components').filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'))
  let foundNew = false
  let foundOldAnywhere = false
  for (const file of files) {
    const text = read(file)
    if (text.includes('Start from a Catalog Plan')) foundNew = true
    if (text.includes('Barnhaus Catalog Plan')) foundOldAnywhere = true
  }
  ok(foundNew, 'src/components/ contains "Start from a Catalog Plan"')
  ok(!foundOldAnywhere, 'src/components/ no longer contains "Barnhaus Catalog Plan"')
})

// ---------------------------------------------------------------------------
// 3 & 4. the two named pill-gold call sites are repaired — neither uses pill-gold anymore
// ---------------------------------------------------------------------------
test('followup: "Process live" pill in contract-inspector.tsx no longer uses pill-gold', () => {
  const text = read('src/components/contract-inspector.tsx')
  const lines = text.split('\n')
  const idx = lines.findIndex((l) => l.includes('Process live'))
  ok(idx !== -1, 'found the "Process live" line')
  // the pill's opening <span className="pill ..."> sits a few lines above the text in this component;
  // search backward from the text line for the nearest line whose className contains "pill", which is
  // the pill span itself (an inner status-dot span with its own className sits in between).
  let classIdx = idx
  while (classIdx >= 0 && !/className="[^"]*\bpill\b/.test(lines[classIdx])) classIdx--
  ok(classIdx >= 0, 'found a className= line above "Process live"')
  const pillLine = lines[classIdx]
  ok(!/pill-gold/.test(pillLine), '"Process live" pill className does not use pill-gold (got: ' + pillLine.trim() + ')')
  ok(/pill-green/.test(pillLine), '"Process live" pill className uses pill-green (got: ' + pillLine.trim() + ')')
})

test('followup: "Page 1" tag in projects/[id]/page.tsx no longer uses pill-gold', () => {
  const text = read('src/app/(app)/projects/[id]/page.tsx')
  const lines = text.split('\n')
  // there are two "Page 1" mentions (a code comment, then the actual tag); the tag line is the
  // one that also carries the span's className=
  const idx = lines.findIndex((l) => l.includes('Page 1') && l.includes('className='))
  ok(idx !== -1, 'found the "Page 1" tag line (with its className)')
  ok(!/pill-gold/.test(lines[idx]), '"Page 1" tag className does not use pill-gold (got: ' + lines[idx].trim() + ')')
  ok(!/pill-amber/.test(lines[idx]), '"Page 1" tag className does not use pill-amber either (got: ' + lines[idx].trim() + ')')
})

await run()
