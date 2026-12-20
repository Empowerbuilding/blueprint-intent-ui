// Plan row B7, part 2 (17 December 2026): Lock & Emit refuses a ticked sheet card or builder that nothing
// would be built for, with a reason that names it; the button is disabled with the same reason. Which
// keys have work is read from the PACK RECORD Blueprint writes for the process (intent_processes.pack_version,
// pack_keys; POST /api/processes), never from a list in the app's code.
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, ticked, setEnv, postJson, jsonOf } from '../test-support/seeds.mjs'

const { buildAndEmit } = await import('@/lib/emit-core')
const { loadProcesses, processOf } = await import('@/lib/processes')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { ContractPackage } = await import('@/components/contract-package')
const processesRoute = await import('@/app/api/processes/route')
// the new module: a tree without it runs the checks of the server and the page all the same, and fails them
const lib = await import('@/lib/emit-pack-check').catch(() => null)
const need = () => ok(lib, 'src/lib/emit-pack-check.ts is not there')

// ---- the pack record of the Custom Contract as Blueprint's pack stood on 17 December 2026 (stages/custom/pack.json,
// version 2): every card has a phase; one builder has a work item of its own, one works room by room, six have neither ----
const row = (serves, by_room = false, item) => (item === undefined ? { serves, by_room } : { serves, by_room, item })
const CARDS = ['a100', 'a100-1', 'a100-2', 'a101', 'a102', 'a103', 'a105-a106', 'a106-4', 'a106-6-8', 'a107', 'a108-1', 'a109-1', 'a110']
const WITHOUT_WORK = ['builder-model-tightener', 'builder-opening-schedule', 'builder-material-enscape', 'builder-site-grading', 'builder-room-program-frank', 'builder-hybrid-framing-check']
const customRecord = (change = {}) => ({
  format: 1,
  stage: 'custom',
  pack_version: 2,
  selection: true,
  cards: Object.fromEntries(CARDS.map((k) => [k, row(true, k === 'a107')])),
  builders: {
    ...Object.fromEntries(WITHOUT_WORK.map((k) => [k, row(true, false, false)])),
    'builder-interior-room-3d': row(true, true, false),
    'builder-set-qa-packager': row(true, false, true),
  },
  ...change,
})
const playbookRecord = (stage) => ({ format: 1, stage, pack_version: 1, selection: false, cards: {}, builders: {} })
const CUSTOM = { key: 'custom', title: 'Custom Contract' }
const picked = (cards = [], builders = [], rooms = []) => ({ selected_sheet_cards: cards, selected_builders: builders, selected_rooms: rooms })
const state = (record) => lib.readPackRecord(record && record.stage, { pack_version: record && record.pack_version, pack_keys: record })
const refused = (selection, record, process = CUSTOM, named) => lib.nothingBuiltFor(selection, process, lib.readPackRecord(process.key, { pack_keys: record }), named)

// ---- the rule on its own (src/lib/emit-pack-check.ts) ----

test('rule: a builder with no work item in the pack is refused, and the reason names it', () => {
  need()
  const got = refused(picked(['a100'], ['builder-site-grading']), customRecord())
  eq(got.map((x) => [x.key, x.kind]), [['builder-site-grading', 'builder']])
  ok(got[0].reason.includes('"Survey Overlay, Pad Cut & Retaining Setup" (builder-site-grading)'), got[0].reason)
  ok(got[0].reason.includes('has no work item') && got[0].reason.includes('nothing would be built for it and nothing was emitted') && got[0].reason.includes('Untick it'), got[0].reason)
  ok(got[0].reason.includes('"custom" (version 2)'), got[0].reason)
})

test('rule: of the eight builders of 17 December six are refused; the one with its own work item and the room-by-room one are not', () => {
  need()
  const all = [...WITHOUT_WORK, 'builder-interior-room-3d', 'builder-set-qa-packager']
  eq(refused(picked(['a100'], all, ['101']), customRecord()).map((x) => x.key), WITHOUT_WORK)
})

test('rule: the list comes from the record, not from the code: a builder the pack now gives a work item passes, one it takes it from is refused', () => {
  need()
  const moved = customRecord()
  moved.builders['builder-site-grading'] = row(true, false, true)
  moved.builders['builder-set-qa-packager'] = row(true, false, false)
  eq(refused(picked(['a100'], ['builder-site-grading', 'builder-set-qa-packager']), moved).map((x) => x.key), ['builder-set-qa-packager'])
})

test('rule: a sheet card the pack does not know, and one no phase serves, are refused by name', () => {
  need()
  const record = customRecord()
  delete record.cards['a110']
  record.cards['a103'] = row(false)
  const got = refused(picked(['a100', 'a103', 'a110']), record)
  eq(got.map((x) => [x.key, x.kind]), [['a103', 'card'], ['a110', 'card']])
  ok(got[0].reason.includes('"Roof Layout" (a103)') && got[0].reason.includes('has no phase'), got[0].reason)
  ok(got[1].reason.includes('"HVAC" (a110)') && got[1].reason.includes('is not in'), got[1].reason)
})

test('rule: a builder the pack does not know or no phase serves is refused', () => {
  need()
  const record = customRecord()
  delete record.builders['builder-set-qa-packager']
  record.builders['builder-interior-room-3d'] = row(false, true, false)
  eq(refused(picked([], ['builder-interior-room-3d', 'builder-set-qa-packager'], ['101']), record).map((x) => x.key), ['builder-interior-room-3d', 'builder-set-qa-packager'])
})

test('rule: a builder added to a playbook contract is refused: that pack builds nothing for a builder', () => {
  need()
  const got = refused(picked([], ['builder-set-qa-packager']), playbookRecord('d2_to_d3'), { key: 'd2_to_d3', title: 'Draft 2 to Draft 3' })
  eq(got.map((x) => [x.key, x.kind]), [['builder-set-qa-packager', 'builder']])
  ok(got[0].reason.includes('is added to a "Draft 2 to Draft 3" contract') && got[0].reason.includes('no phase for a builder'), got[0].reason)
})

test('rule: a builder a work item of the contract names itself passes', () => {
  need()
  eq(refused(picked(['a100'], ['builder-site-grading']), customRecord(), CUSTOM, { builders: ['builder-site-grading'] }), [])
})

test('rule: no pack record: a package that ticks anything is refused once, and the reason names the fix', () => {
  need()
  const got = refused(picked(['a100'], ['builder-set-qa-packager']), null)
  eq(got.map((x) => [x.key, x.kind]), [['custom', 'pack']])
  ok(got[0].reason.includes('no usable pack record of the process "Custom Contract"') && got[0].reason.includes('none has been written yet'), got[0].reason)
  ok(got[0].reason.includes('pack_sync.py push --stage custom') && got[0].reason.includes('nothing was emitted'), got[0].reason)
})

test('rule: a contract that ticks no card and no builder is never held up, with or without a record', () => {
  need()
  eq([refused(picked(), null), refused(null, null), refused(picked([], [], ['101']), customRecord())], [[], [], []])
})

test('record: one that is missing, of another process, in another format, or at odds with the version beside it is not used', () => {
  need()
  const why = (key, columns) => { const s = lib.readPackRecord(key, columns); return s.ok ? 'used' : s.why }
  eq(
    [
      why('custom', null),
      why('custom', { pack_keys: null }),
      why('custom', { pack_keys: 'x' }),
      why('custom', { pack_keys: customRecord({ format: 2 }) }),
      why('d1_build', { pack_keys: customRecord() }),
      why('custom', { pack_version: 3, pack_keys: customRecord() }),
      why('custom', { pack_keys: customRecord({ pack_version: '2' }) }),
      why('custom', { pack_keys: customRecord({ selection: 'required' }) }),
      why('custom', { pack_keys: customRecord({ builders: { 'builder-x': { by_room: false } } }) }),
      why('custom', { pack_keys: customRecord({ cards: ['a100'] }) }),
      why('custom', { pack_version: 2, pack_keys: customRecord() }),
    ],
    [
      'none has been written yet',
      'none has been written yet',
      'it cannot be read',
      'it is written in a format this version of the app does not read (format 2)',
      'it is the record of another process ("custom")',
      'it is of pack version 2, and the process is marked with pack version 3',
      'it names no pack version',
      'it does not say whether the pack is compiled from a selection',
      'its entry builders.builder-x does not say whether a phase serves it',
      'its list "cards" is missing',
      'used',
    ],
  )
  ok(state(customRecord()).ok)
})

// ---- the server refuses (src/lib/emit-core.ts buildAndEmit) ----

/** a project ready to lock, in a database where NO process has a pack record: each check says which record is there */
function bareDb(process = 'custom') {
  const db = createFakeDb(emitSeed({ process }))
  for (const proc of db.rows('intent_processes')) {
    delete proc.pack_version
    delete proc.pack_keys
  }
  return db
}

/** a Custom Contract project whose process carries this pack record (null = none); returns the database and the result of one press */
async function press(record, selection, opts = {}) {
  const db = bareDb(opts.process || 'custom')
  const proc = db.rows('intent_processes').find((p) => p.key === (opts.process || 'custom'))
  if (record) Object.assign(proc, { pack_version: record.pack_version, pack_keys: record })
  // (merge onto 907afbb) no pack RECORD is not no pack VERSION: the deployed app records a pack version on every live process
  // (migration 20261215054500) and refuses an emit without one before this check is reached, so the process keeps it here
  else proc.pack_version = emitSeed().intent_processes.find((p) => p.key === proc.key).pack_version
  const restore = setEnv({ PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: null, SUPABASE_SERVICE_ROLE_KEY: null })
  try {
    return { db, result: await buildAndEmit('p1', 'u1', { client: db.client, selection, dryRun: opts.dryRun }) }
  } finally {
    restore()
  }
}

test('server: a ticked builder with no work item is refused; the reason names it; nothing is written and the project stays unlocked', async () => {
  const { db, result } = await press(customRecord(), ticked(['a100'], ['builder-site-grading']))
  eq(result.ok, false)
  ok(result.errors.length === 1 && result.errors[0].includes('(builder-site-grading)') && result.errors[0].includes('nothing was emitted'), JSON.stringify(result.errors))
  eq((result.nothingBuilt || []).map((x) => [x.key, x.kind]), [['builder-site-grading', 'builder']])
  eq([db.rows('intent_emissions').length, db.rows('intent_projects')[0].emitted_version, db.rows('intent_projects')[0].status], [0, 0, 'draft'])
  eq(db.state.calls.filter((c) => c.op !== 'select').length, 0)
})

test('server: a dry run reports the same refusal, so the page can show it before a press', async () => {
  const { result } = await press(customRecord(), ticked(['a100'], ['builder-site-grading', 'builder-opening-schedule']), { dryRun: true })
  eq([result.ok, (result.nothingBuilt || []).map((x) => x.key)], [false, ['builder-opening-schedule', 'builder-site-grading']])
})

test('server: a package of a card and the builder the pack has work for is emitted', async () => {
  const { db, result } = await press(customRecord(), ticked(['a100'], ['builder-set-qa-packager']))
  eq([result.ok, result.ok && result.written, db.rows('intent_emissions').length], [true, true, 1])
  eq(db.rows('intent_emissions')[0].intent_json.selected_builders, ['builder-set-qa-packager'])
})

test('server: with no pack record a package is refused and the reason names the push; with the record it is emitted', async () => {
  const without = await press(null, ticked(['a100']))
  eq([without.result.ok, (without.result.nothingBuilt || []).map((x) => x.kind), without.db.rows('intent_emissions').length], [false, ['pack'], 0])
  ok((without.result.errors || [])[0].includes('pack_sync.py push --stage custom'), JSON.stringify(without.result.errors))
  const withRecord = await press(customRecord(), ticked(['a100']))
  eq([withRecord.result.ok, withRecord.db.rows('intent_emissions').length], [true, 1])
})

test('server: a builder added to a Draft 2 to Draft 3 contract is refused; the same contract without it is emitted with no record at all', async () => {
  const added = await press(playbookRecord('d2_to_d3'), ticked([], ['builder-hybrid-framing-check'], ['101']), { process: 'd2_to_d3' })
  eq([added.result.ok, (added.result.nothingBuilt || []).map((x) => x.key), added.db.rows('intent_emissions').length], [false, ['builder-hybrid-framing-check'], 0])
  const plain = await press(null, ticked([], [], ['101']), { process: 'd2_to_d3' })
  eq([plain.result.ok, plain.db.rows('intent_emissions').length], [true, 1])
})

// ---- the page: the button says the same before anything is sent (src/components/contract-package.tsx) ----

const HOUSE = { section_code: 'HOUSE', name: 'House', review_state: 'confirmed', blocking: 0 }
function renderPackage({ builders = [], record = customRecord() } = {}) {
  return renderToStaticMarkup(
    createElement(ContractPackage, {
      projectId: 'p1',
      processKey: 'custom',
      processTitle: 'Custom Contract',
      pack: record ? { pack_version: record.pack_version, pack_keys: record } : { pack_version: null, pack_keys: null },
      emit: () => {},
      switchProcess: () => {},
      cards: [{ key: 'a100', title: 'Cover Sheet', sheets: ['A100'], note: '', standards: [{ slug: 'page-a100', version: 1 }] }],
      builders: ['builder-site-grading', 'builder-set-qa-packager'].map((key) => ({ key, title: key, note: '', standards: [] })),
      defaults: { process: 'custom', selected_sheet_cards: ['a100'], selected_builders: builders, selected_rooms: [] },
      rooms: [HOUSE],
      gatesPass: true,
      gateCounts: { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
      current: null,
      nextVersion: 1,
      gates: null,
      quickApprove: null,
      warnings: null,
      footer: null,
      refusals: [],
    }),
  )
}
function emitButton(html) {
  const tags = [...html.matchAll(/<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0])
  const found = tags.find((t) => /Lock &amp; Emit|Cannot lock/.test(t))
  ok(found, 'no Lock & Emit button in the page:\n' + tags.join('\n'))
  return { disabled: /\sdisabled(=| |>)/.test(found), text: found.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }
}

test('button: a ticked builder with no work item disables the button, and the reason on the page is the server\'s', async () => {
  const html = renderPackage({ builders: ['builder-site-grading'] })
  const { result } = await press(customRecord(), ticked(['a100'], ['builder-site-grading']))
  const reason = (result.errors || [''])[0].replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')
  eq([emitButton(html).disabled, reason.length > 40 && html.includes(reason)], [true, true])
})

test('button: with only the builder the pack has work for, the button can be pressed', () => {
  eq(emitButton(renderPackage({ builders: ['builder-set-qa-packager'] })).disabled, false)
})

test('button: with no pack record the button is disabled and the page names the push', () => {
  const html = renderPackage({ record: null })
  eq([emitButton(html).disabled, html.includes('pack_sync.py push --stage custom')], [true, true])
})

// ---- the record reaches the app (src/app/api/processes/route.ts, src/lib/processes.ts) ----

const routeEnv = (fn) => async () => {
  const restore = setEnv({ PREFILL_SECRET: 'prefill-secret', SUPABASE_SERVICE_ROLE_KEY: 'service-key', NEXT_PUBLIC_SUPABASE_URL: 'https://db.test' })
  try {
    await fn()
  } finally {
    restore()
    selectDb(null)
  }
}
const post = async (body, headers) => {
  ok(typeof processesRoute.POST === 'function', 'POST /api/processes is not there')
  const res = await processesRoute.POST(postJson('/api/processes', body, headers))
  return [res.status, await jsonOf(res)]
}

test('route: Blueprint\'s push stores the record on the process, and Lock & Emit reads it from there', routeEnv(async () => {
  const db = bareDb()
  selectDb(db)
  const [status, answer] = await post({ key: 'custom', pack_keys: customRecord() })
  eq([status, answer.ok, answer.key, answer.pack_version, typeof answer.pack_synced_at], [200, true, 'custom', 2, 'string'])
  const stored = db.rows('intent_processes').find((p) => p.key === 'custom')
  eq([stored.pack_version, stored.pack_keys.builders['builder-set-qa-packager'].item], [2, true])
  // stored as sent: Blueprint compares what the app holds with the record of its own pack
  eq(stored.pack_keys, customRecord())
  const proc = processOf(await loadProcesses(db.client), 'custom')
  eq([proc.pack_version, proc.pack_keys && proc.pack_keys.stage], [2, 'custom'])
  const result = await buildAndEmit('p1', 'u1', { client: db.client, selection: ticked(['a100'], ['builder-site-grading']), dryRun: true })
  eq([result.ok, (result.nothingBuilt || []).map((x) => x.key)], [false, ['builder-site-grading']])
}))

test('route: a record that cannot be read, a record of another process and an unknown process are refused, and nothing is stored', routeEnv(async () => {
  const db = bareDb()
  selectDb(db)
  const bad = await post({ key: 'custom', pack_keys: customRecord({ format: 9 }) })
  const other = await post({ key: 'd1_build', pack_keys: customRecord() })
  const unknown = await post({ key: 'no_such', pack_keys: customRecord({ stage: 'no_such' }) })
  const nameless = await post({ pack_keys: customRecord() })
  eq([bad[0], other[0], unknown[0], nameless[0]], [400, 400, 404, 400])
  ok(bad[1].error.includes('was not stored') && other[1].error.includes('another process'), JSON.stringify([bad[1], other[1]]))
  eq(db.rows('intent_processes').filter((p) => p.pack_keys != null || p.pack_version != null).length, 0)
}))

test('route: without the shared secret nothing is stored', routeEnv(async () => {
  const db = bareDb()
  selectDb(db)
  const [status] = await post({ key: 'custom', pack_keys: customRecord() }, { 'x-prefill-secret': 'wrong' })
  eq([status, db.rows('intent_processes').filter((p) => p.pack_keys != null).length], [401, 0])
}))

test('route: the process list says which pack version the app holds', routeEnv(async () => {
  const db = bareDb()
  selectDb(db)
  await post({ key: 'custom', pack_keys: customRecord() })
  const res = await processesRoute.GET(new Request('http://test.local/api/processes', { headers: { 'x-prefill-secret': 'prefill-secret' } }))
  const list = (await jsonOf(res)).processes
  eq([res.status, list.find((p) => p.key === 'custom').pack_version, list.find((p) => p.key === 'd1_build').pack_version ?? null, list.length > 5], [200, 2, null, true])
}))

await run()
