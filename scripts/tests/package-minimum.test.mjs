// 17 December 2026: the Lock & Emit page says what a package has to hold at the least, in one sentence
// at the place where the package is picked; the lock is refused with the same words when it holds less.
// One source for both (packageMinimum in src/lib/contract-selection.ts).
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { emitSeed, ticked, setEnv } from '../test-support/seeds.mjs'

const selection = await import('@/lib/contract-selection')
const { buildAndEmit } = await import('@/lib/emit-core')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { ContractPackage } = await import('@/components/contract-package')

const D1 = 'The Draft 1 core set needs at least one sheet card ticked'
const CUSTOM = 'A Custom Contract needs at least one sheet card or builder ticked'
const minimum = (process) => {
  ok(typeof selection.packageMinimum === 'function', 'packageMinimum is not there')
  return selection.packageMinimum(process)
}

function renderPackage(processKey, cards) {
  return renderToStaticMarkup(
    createElement(ContractPackage, {
      projectId: 'p1',
      processKey,
      emit: () => {},
      switchProcess: () => {},
      cards: processKey === 'd1_to_d2' ? [] : [{ key: 'a100', title: 'Cover Sheet', sheets: ['A100'], note: '', standards: [{ slug: 'page-a100', version: 1 }] }],
      builders: [{ key: 'builder-set-qa-packager', title: 'Set QA', note: '', standards: [] }],
      defaults: { process: processKey, selected_sheet_cards: cards, selected_builders: [], selected_rooms: [] },
      rooms: [{ section_code: 'HOUSE', name: 'House', review_state: 'confirmed', blocking: 0 }],
      gatesPass: true,
      gateCounts: processKey === 'd1_to_d2' ? null : { houseBlocking: 0, totalBlocking: 0, unassignedImages: 0 },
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
/** the text of the paragraph under the heading of the picker: where the package is picked */
const pickerParagraph = (html) => ((html.match(/<p class="text-sm text-slate-400 leading-relaxed">([\s\S]*?)<\/p>/) || [])[1] || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')
const count = (text, part) => text.split(part).length - 1

test('sentence: each package has one, and a process without a package has none', () => {
  eq([minimum('d1_build'), minimum('custom'), minimum('d1_to_d2'), minimum('eng_frame'), minimum(null)], [D1, CUSTOM, null, null, null])
})

test('refusal: an empty package is refused with exactly the sentence of its package', () => {
  const why = (process) => { const r = selection.resolveSelection(process, { cards: [], builders: [], rooms: [] }, { rooms: ['HOUSE'], last: null }); return r.ok ? 'ok' : r.errors }
  eq([why('d1_build'), why('custom')], [[minimum('d1_build')], [minimum('custom')]])
})

test('page: the sentence stands where the package is picked, before anything is unticked', () => {
  const d1 = pickerParagraph(renderPackage('d1_build', ['a100']))
  const custom = pickerParagraph(renderPackage('custom', ['a100']))
  eq([count(d1, D1 + '.'), count(custom, CUSTOM + '.'), d1.includes(CUSTOM), custom.includes(D1)], [1, 1, false, false])
})

test('page: a contract with no package to pick gets no such sentence', () => {
  const html = renderPackage('d1_to_d2', [])
  eq([html.includes('needs at least one sheet card'), html.includes('data-package-minimum')], [false, false])
})

test('page and server: with nothing ticked the page shows the reason the server refuses with, and the button cannot be pressed', async () => {
  const html = renderPackage('custom', [])
  const db = createFakeDb(emitSeed({ process: 'custom' }))
  const restore = setEnv({ PORTAL_URL: null, PORTAL_SUPABASE_SERVICE_KEY: null })
  let result
  try {
    result = await buildAndEmit('p1', 'u1', { client: db.client, selection: ticked([], [], []) })
  } finally {
    restore()
  }
  eq([result.ok, result.errors, db.rows('intent_emissions').length], [false, [minimum('custom')], 0])
  const button = [...html.matchAll(/<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]).find((t) => /Lock &amp; Emit|Pick what this package should run/.test(t))
  eq([/\sdisabled(=| |>)/.test(button || ''), html.includes('⚠ ' + CUSTOM), count(pickerParagraph(html), CUSTOM + '.')], [true, true, 1])
})

await run()
