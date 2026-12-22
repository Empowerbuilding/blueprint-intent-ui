// Change 2 (work order 14 December 2026): Lock & Emit refuses — with a reason — a process that is not
// live, a contract whose typed contract (v2) cannot be built, and a picked sheet card with no page
// standard. The button is disabled with the same reasons, and the inspector's badge says what it checks.
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { emitSeed, ticked, setEnv, PROCESSES } from '../test-support/seeds.mjs'
import { readFileSync } from 'node:fs'

const { buildAndEmit } = await import('@/lib/emit-core')
const { emitRefusals, cardWithoutPageStandardReasons, hasPageStandard } = await import('@/lib/emit-refusals')
const { SHEET_CARDS, cardOf } = await import('@/lib/contract-selection')

async function withCardStandards(overrides, fn) {
  const saved = Object.entries(overrides).map(([k, next]) => {
    const c = cardOf(k)
    const prev = [...c.standards]
    c.standards = next
    return [c, prev]
  })
  try {
    return await fn()
  } finally {
    for (const [c, prev] of saved) c.standards = prev
  }
}
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { ContractPackage } = await import('@/components/contract-package')
const { ContractInspector } = await import('@/components/contract-inspector')

/** buildAndEmit with nothing sent to the portal; returns only the result */
async function tryEmit(seed, selection) {
  const db = createFakeDb(seed)
  const restore = setEnv({ PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: null })
  try {
    return await buildAndEmit('p1', 'u1', { client: db.client, selection })
  } finally {
    restore()
  }
}

// ---- the server refuses ----

test('refusal: a process that is not live is refused, and the reason names it', async () => {
  const result = await tryEmit(emitSeed({ process: 'new_process' }))
  eq([result.ok, result.written === true], [false, false])
  ok(Array.isArray(result.errors) && result.errors.some((e) => /not live/.test(e) && e.includes('A process not yet live')), JSON.stringify(result.errors))
})

test('refusal: a refused contract writes no emission and leaves the project unlocked', async () => {
  const seed = emitSeed({ process: 'new_process' })
  const db = createFakeDb(seed)
  await buildAndEmit('p1', 'u1', { client: db.client })
  eq([db.rows('intent_emissions').length, db.rows('intent_projects')[0].emitted_version], [0, 0])
})

test('refusal: a typed contract that cannot be built is refused, with what is missing', async () => {
  const result = await tryEmit(emitSeed({ typed: false }))
  eq(result.ok, false)
  ok(result.errors.some((e) => /typed contract/i.test(e)), JSON.stringify(result.errors))
  ok(result.errors.some((e) => e.includes('no role chosen')), 'the room\'s own problem is among the reasons: ' + JSON.stringify(result.errors))
})

test('refusal: a dry run reports the same refusals, so the page can show them before a press', async () => {
  const db = createFakeDb(emitSeed({ typed: false }))
  const dry = await buildAndEmit('p1', null, { dryRun: true, client: db.client })
  const pressed = await buildAndEmit('p1', 'u1', { client: db.client })
  eq([dry.ok, pressed.ok, dry.errors], [false, false, pressed.errors])
})

test('refusal: a picked sheet card with no page standard is refused, and the reason names the card', async () => {
  await withCardStandards({ 'a106-4': [] }, async () => {
    const result = await tryEmit(emitSeed({ process: 'custom' }), ticked(['a106-4']))
    eq(result.ok, false)
    ok(result.errors.some((e) => e.includes('Building Sections') && /page standard/.test(e)), JSON.stringify(result.errors))
  })
})

test('refusal: a trade card that pins its own page-a108-1 page standard passes that ground', async () => {
  const standards = [...(await import('../test-support/seeds.mjs')).STANDARDS,
    { slug: 'electrical-plan-standard', version: 6, active: true }, { slug: 'lighting-standard', version: 7, active: true },
    { slug: 'page-a108-1', version: 8, active: true }, { slug: 'architectural-mep-coordination', version: 2, active: true }]
  const result = await tryEmit(emitSeed({ process: 'custom', standards }), ticked(['a108-1']))
  eq([result.ok, (result.errors || []).some((e) => /page standard/.test(e))], [true, false])
})

test('refusal: a card with a page standard is not refused on that ground', async () => {
  const result = await tryEmit(emitSeed({ process: 'custom' }), ticked(['a105-a106']))
  eq([result.ok, result.written], [true, true])
})

test('refusal: one card without a page standard in a package is enough to refuse the whole contract', async () => {
  await withCardStandards({ 'a106-6-8': ['details-standard'] }, async () => {
    const result = await tryEmit(emitSeed({ process: 'custom' }), ticked(['a100', 'a106-6-8']))
    eq([result.ok, result.errors.length], [false, 1])
  })
})

// ---- the rule on its own (src/lib/emit-refusals.ts) ----

test('page standard: a card has one when it pins a page-… document', async () => {
  eq(SHEET_CARDS.every((c) => hasPageStandard(c.key)), true)
  await withCardStandards({ 'a100-1': [], 'a106-4': ['exterior-elevations-cuts-details'], 'a107': [] }, () => {
    eq(['a100', 'a100-1', 'a105-a106', 'a106-4', 'a107', 'a108-1', 'no-such-card'].map(hasPageStandard), [true, false, true, false, false, true, false])
  })
})

test('page standard: each card without one gets its own reason', async () => {
  await withCardStandards({ 'a106-4': [], 'a106-6-8': [] }, () => {
    eq(cardWithoutPageStandardReasons(['a100', 'a106-4', 'a106-6-8']).length, 2)
    ok(cardWithoutPageStandardReasons(['a106-4'])[0].includes('a106-4'), 'the reason carries the card key')
  })
})

test('refusals: the rule lists a not-live process first, then the typed contract, then the cards', async () => {
  await withCardStandards({ 'a106-4': [] }, () => {
    const all = emitRefusals({ processStatus: 'draft', processTitle: 'A process not yet live', v2Errors: ['Room 101: no role chosen'], selectedCards: ['a106-4'] })
    eq([all.length, /not live/.test(all[0]), /typed contract/i.test(all[1]), all[2].includes('no role chosen'), /page standard/.test(all[3])], [4, true, true, true, true])
  })
})

test('refusals: a live process, a complete typed contract and cards with page standards give no reason', () => {
  eq(emitRefusals({ processStatus: 'live', processTitle: 'Custom Contract', processPackVersion: 1, processPackVersionRead: true, v2Errors: [], selectedCards: ['a100', 'a105-a106'] }), [])
})

// ---- the page: the button says the same before anything is sent ----

const card = (key, title, standards) => ({ key, title, sheets: [], note: '', standards: standards.map((slug) => ({ slug, version: 1 })) })
const HOUSE = { section_code: 'HOUSE', name: 'House', review_state: 'confirmed', blocking: 0 }

function renderPackage({ refusals = [], cards = [card('a100', 'Cover Sheet', ['page-a100'])], picked = ['a100'], processKey = 'custom' } = {}) {
  return renderToStaticMarkup(
    createElement(ContractPackage, {
      projectId: 'p1',
      processKey,
      emit: () => {},
      switchProcess: () => {},
      cards,
      builders: [],
      defaults: { process: processKey, selected_sheet_cards: picked, selected_builders: [], selected_rooms: [] },
      rooms: [HOUSE],
      gatesPass: true,
      gateCounts: { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
      current: null,
      nextVersion: 1,
      gates: null,
      quickApprove: null,
      warnings: null,
      footer: null,
      refusals,
    }),
  )
}

/** the Lock & Emit button of the rendered page: its opening tag and its text */
function emitButton(html) {
  const tags = [...html.matchAll(/<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0])
  const found = tags.find((t) => /Lock &amp; Emit|Cannot lock/.test(t))
  ok(found, 'no Lock & Emit button in the page:\n' + tags.join('\n'))
  return { disabled: /\sdisabled(=| |>)/.test(found), text: found.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }
}

test('button: with a refusal the button is disabled and the reason is written out', () => {
  const html = renderPackage({ refusals: ['The process "Custom Contract" is not live yet, so nothing was emitted.'] })
  eq([emitButton(html).disabled, html.includes('is not live yet, so nothing was emitted')], [true, true])
})

test('button: with nothing to refuse the button can be pressed', () => {
  eq(emitButton(renderPackage()).disabled, false)
})

test('button: ticking a card with no page standard disables the button without a round trip', () => {
  const html = renderPackage({ cards: [card('a100', 'Cover Sheet', ['page-a100']), card('a106-4', 'Building Sections', [])], picked: ['a100', 'a106-4'] })
  eq([emitButton(html).disabled, html.includes('Building Sections') && html.includes('page standard')], [true, true])
})

test('button: unticking that card lets the button be pressed again (the reason follows the ticks)', () => {
  const html = renderPackage({ cards: [card('a100', 'Cover Sheet', ['page-a100']), card('a106-4', 'Building Sections', [])], picked: ['a100'] })
  eq([emitButton(html).disabled, html.includes('has no page standard')], [false, false])
})

// ---- the inspector's badge ----

function renderInspector(processStatus, pinned) {
  return renderToStaticMarkup(
    createElement(ContractInspector, {
      processKey: 'custom',
      processTitle: 'Custom Contract',
      processStatus,
      pinnedStandards: pinned,
      workItemsCount: 3,
      v2Errors: [],
      v2Contract: null,
      intentJson: null,
      briefMd: null,
      version: 1,
    }),
  )
}

test('badge: it no longer says the compiler is ready', () => {
  const html = renderInspector('live', [{ slug: 'page-a100', version: 5 }])
  eq([html.includes('Compiler Ready'), html.includes('Pre-Flight Verified')], [false, false])
})

test('badge: it names the two things it checks', () => {
  eq(
    [renderInspector('live', [{ slug: 'page-a100', version: 5 }]).includes('Process live · pinned standards in the library'), renderInspector('draft', [{ slug: 'page-a100', version: 0 }]).includes('Process not live, or a pinned standard is missing')],
    [true, true],
  )
})

test('badge: it no longer claims the compiler injects the standards into every phase', () => {
  eq(renderInspector('live', [{ slug: 'page-a100', version: 5 }]).includes('injects these verbatim'), false)
})

// ---- the pack version (work order of 14 December 2026, third part, change 9; yes from Mitch, 15 December) ----

// (Second correction, 15 December 2026: the refusal says who can act, and does not send anyone to the repository's
// copy of the pack. When the pack version could not be read, it says that, and only that.)
const NO_PACK = 'The process "Draft 1 core set" has no pack version recorded, so nothing was emitted. Ask Tony or Codie to record the version of its stage pack on the process, then try again.'
const NOT_READ = 'Nothing was emitted: the pack version could not be read; try again. The process "Draft 1 core set" was being checked, and the app could not read just now whether a pack version is recorded on it.'
/** the usual project, on a live process whose pack version is not recorded */
const withoutPack = () => {
  const seed = emitSeed()
  // a copy of the row: the fixture itself (PROCESSES) stays as it is
  seed.intent_processes = seed.intent_processes.map((p) => (p.key === 'd1_build' ? { ...p, pack_version: null } : p))
  return seed
}

test('pack version: a live process with no pack version recorded is refused, and the reason says what to do', async () => {
  const result = await tryEmit(withoutPack())
  eq([result.ok, result.errors], [false, [NO_PACK]])
})

test('pack version: when the pack version could not be read, the refusal says that and only that', async () => {
  const db = createFakeDb(emitSeed())
  // the first read of the processes fails, as after a lost connection or before the migration has run; the next
  // one, without the column, succeeds
  db.state.fail['intent_processes:select'] = 'connection lost'
  const restore = setEnv({ PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: 'test' })
  let result
  try {
    result = await buildAndEmit('p1', 'u1', { client: db.client })
  } finally {
    restore()
  }
  eq([result.ok, result.errors, /no pack version recorded/.test(result.errors.join(' ')), db.rows('intent_emissions').length], [false, [NOT_READ], false, 0])
})

test('pack version: a dry run is refused the same way when the pack version could not be read', async () => {
  const db = createFakeDb(emitSeed())
  db.state.fail['intent_processes:select'] = 'connection lost'
  const restore = setEnv({ PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: 'test' })
  let result
  try {
    result = await buildAndEmit('p1', 'u1', { client: db.client, dryRun: true })
  } finally {
    restore()
  }
  eq([result.ok, result.errors], [false, [NOT_READ]])
})

test('pack version: that refusal writes no emission and leaves the project unlocked', async () => {
  const db = createFakeDb(withoutPack())
  const restore = setEnv({ PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: null })
  try {
    await buildAndEmit('p1', 'u1', { client: db.client })
  } finally {
    restore()
  }
  eq([db.rows('intent_projects')[0].emitted_version, db.rows('intent_projects')[0].status, db.rows('intent_emissions').length], [0, 'draft', 0])
})

test('pack version: a process that is not live is refused for that alone', async () => {
  const result = await tryEmit(emitSeed({ process: 'new_process' }))
  eq(result.errors.length, 1)
})

test('pack version: the rule lists the pack after the live check and before the typed contract', () => {
  const input = { processStatus: 'live', processTitle: 'Draft 1 core set', v2Errors: ['the house has no name'], selectedCards: [] }
  const typed = ['The typed contract (v2) is not complete, so nothing was emitted. Fix these, then lock again:', 'the house has no name']
  eq([
    emitRefusals({ ...input, processPackVersion: null, processPackVersionRead: true }),
    emitRefusals({ ...input, processPackVersion: null, processPackVersionRead: false }),
    emitRefusals({ ...input, processPackVersion: 3, processPackVersionRead: false }),
    emitRefusals({ ...input, processPackVersion: 3, processPackVersionRead: true }),
  ], [[NO_PACK, ...typed], [NOT_READ, ...typed], [NOT_READ, ...typed], typed])
})

test('pack version: each refusal says only its own case', () => {
  const input = { processStatus: 'live', processTitle: 'Draft 1 core set', v2Errors: [], selectedCards: [] }
  const noneRecorded = emitRefusals({ ...input, processPackVersion: null, processPackVersionRead: true }).join(' ')
  const notRead = emitRefusals({ ...input, processPackVersion: null, processPackVersionRead: false }).join(' ')
  eq([/could not be read/.test(noneRecorded), /no pack version recorded/.test(notRead), /Tony or Codie/.test(notRead), /stages\//.test(noneRecorded)], [false, false, false, false])
})

test('pack version: the Lock & Emit page names the pack refusal next to the not-live one', () => {
  const page = readFileSync(new URL('../../src/app/(app)/projects/[id]/emit/page.tsx', import.meta.url), 'utf8')
  eq((page.match(/processWithoutPackReason\(/g) || []).length, 1)
})

// (Correction of 15 December 2026, ref exec-step1c-fix1: every process that is live records a pack version, with
// the versions of the packs Blueprint compiles from, and the repository holds a copy of each.)
test('pack version: the migration adds the column and records, for every live process, the version of the pack in this repository', () => {
  const root = new URL('../../', import.meta.url)
  const sql = readFileSync(new URL('supabase/migrations/20261215054500_process_pack_version.sql', root), 'utf8')
  const recorded = Object.fromEntries([...sql.matchAll(/set pack_version = (\d+) where key = '([a-z_0-9]+)'/g)].map((m) => [m[2], Number(m[1])]))
  const versionOf = (key) => JSON.parse(readFileSync(new URL('stages/' + key + '/pack.json', root), 'utf8')).pack_version
  const live = PROCESSES.filter((p) => p.status === 'live')
  eq([/add column if not exists pack_version integer/.test(sql), Object.keys(recorded).sort(), (sql.match(/and status = 'live' and pack_version is null/g) || []).length], [true, live.map((p) => p.key).sort(), live.length])
  // (Second correction: the migration ends with a check, so a live process that still has no pack version stops
  // the deploy there.)
  const afterTheUpdates = sql.slice(sql.lastIndexOf('update public.intent_processes'))
  eq([/raise exception/.test(afterTheUpdates), /status = 'live' and pack_version is null/.test(afterTheUpdates), /LEAVES OPEN/.test(sql)], [true, true, false])
  eq(live.map((p) => [p.key, recorded[p.key], versionOf(p.key), p.pack_version]), [
    ['d1_to_d2', 1, 1, 1],
    ['d2_to_d3', 1, 1, 1],
    ['eng_frame', 3, 3, 3],
    ['eng_frame_lite', 3, 3, 3],
    ['study_set', 4, 4, 4],
    ['d1_build', 2, 2, 2],
    ['custom', 2, 2, 2],
  ])
})

await run()
