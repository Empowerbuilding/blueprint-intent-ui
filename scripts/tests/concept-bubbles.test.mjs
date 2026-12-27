// bubblesbuild1b (22 December 2026): Automated verification of Concept Layout Bubbles (Proofs A–H).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { standInFor } from '../test-support/own.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '../..')

const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)
standInFor({
  'next/link': moduleUrl(
    "import { createElement } from 'react'; export default function Link({ href, children, ...rest }) { return createElement('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    "export function useRouter() { return { push() {}, replace() {}, refresh() {} } }; export function usePathname() { return '/projects/p1/canvas' }",
  ),
})

const { createStandinEngineServer, seedStandinProject, getStandinWorkDir } = await import(
  '../test-support/bubbles-standin.mjs'
)
const workDir = getStandinWorkDir()

const standin = createStandinEngineServer({ secret: 'test-bubbles-secret' })
await new Promise((r) => standin.listen(0, '127.0.0.1', r))
const enginePort = standin.address().port
process.env.CANVAS_ENGINE_URL = `http://127.0.0.1:${enginePort}`
process.env.CANVAS_ENGINE_SECRET = 'test-bubbles-secret'

// Force fresh import of real engine.ts bound to standin URL
const realEngineMod = await import(
  pathToUrl(path.join(repoRoot, 'src/lib/canvas/engine.ts')) + `?standin=${enginePort}`
)
standInFor({
  '@/lib/canvas/engine': moduleUrl(
    `const M = globalThis.__bubblesRealEngine; export const engineConceptBubblesGet = M.engineConceptBubblesGet; export const engineConceptBubblesCatalog = M.engineConceptBubblesCatalog; export const engineConceptBubblesSave = M.engineConceptBubblesSave; export const engineConceptBubblesMake = M.engineConceptBubblesMake; export const engineConceptBubblesJob = M.engineConceptBubblesJob; export const engineState = M.engineState; export const engineHealth = M.engineHealth;`,
  ),
})
globalThis.__bubblesRealEngine = realEngineMod

function pathToUrl(p) {
  return 'file://' + p
}

const {
  adjustOutlineEdge,
  applyBasicsTap,
  bubbleRadiusFt,
  detectOutlineConflicts,
  makePatioWrapLShape,
  moveBubble,
  polygonBounds,
  radiusToAreaSf,
  resizeBubble,
  seedMichaelStarter,
  setDirections,
  setStoreysCount,
} = await import('@/lib/concept-bubbles/model')
const { CATALOG_PLANS_55, filterCatalogPlans } = await import('@/lib/concept-bubbles/catalog-plans')
const { GET: getBubbles, POST: saveBubbles } = await import('@/app/api/projects/[id]/concept-bubbles/route')
const { GET: getCatalog } = await import('@/app/api/projects/[id]/concept-bubbles/catalog/[slug]/route')
const { POST: postMake } = await import('@/app/api/projects/[id]/concept-bubbles/make/route')
const { GET: getJob } = await import('@/app/api/projects/[id]/concept-bubbles/job/[jobId]/route')
const {
  ConceptBubblesWorkspace,
  MAX_RENDER_POLL_ATTEMPTS,
  RENDER_POLL_INTERVAL_MS,
  RENDER_POLL_MIN_WAIT_MS,
  formatConceptMakingNotice,
  nextConceptSheetStamp,
  pollConceptRenderJob,
} = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const { BubblePaletteAndBrief } = await import('@/components/canvas/bubbles/BubblePaletteAndBrief')
const { conceptToBubbles } = await import('@/lib/concept-bubbles/model')
const { roomSheetSrc } = await import('@/lib/canvas/types')

function makeBoardDb(user) {
  const db = createFakeDb({
      intent_projects: [
        { id: 'p-campfire', name: 'Campfire Concept', created_by: 'u-mitch' },
        { id: 'p-empty', name: 'Blank Custom Build', created_by: 'u-mitch' },
        { id: 'p-seeded', name: 'Seeded Project', created_by: 'u-michael' },
        { id: 'p-frozen', name: 'Frozen Concept', created_by: 'u-mitch' },
        { id: 'p-approved', name: 'Approved Concept', created_by: 'u-mitch' },
        { id: 'p-cf-inset', name: 'Campfire Inset Porch', created_by: 'u-mitch' },
        { id: 'p-render-refresh', name: 'Render Refresh Test', created_by: 'u-mitch' },
      ],
      intent_approvers: [{ user_id: 'u-mitch' }, { user_id: 'u-michael' }],
      intent_rooms: [
        { id: 'r1', project_id: 'p-seeded', section_code: '101', name: 'Great Room', role: 'great' },
        { id: 'r2', project_id: 'p-seeded', section_code: '102', name: 'Kitchen', role: 'kitchen' },
        { id: 'r3', project_id: 'p-seeded', section_code: '103', name: 'Dining', role: 'dining' },
        { id: 'r4', project_id: 'p-seeded', section_code: '104', name: 'Master Suite', role: 'primary-bedroom' },
        { id: 'r5', project_id: 'p-seeded', section_code: '105', name: 'Bedroom 2', role: 'bedroom' },
        { id: 'r6', project_id: 'p-seeded', section_code: '106', name: 'Bedroom 3', role: 'bedroom' },
        { id: 'r7', project_id: 'p-seeded', section_code: '107', name: 'Bedroom 4', role: 'bedroom' },
        { id: 'r8', project_id: 'p-seeded', section_code: '108', name: 'Master Bath', role: 'primary-bath' },
        { id: 'r9', project_id: 'p-seeded', section_code: '109', name: 'Bath 2', role: 'bath' },
        { id: 'r10', project_id: 'p-seeded', section_code: '110', name: '3-Car Garage', role: 'garage' },
      ],
      intent_decisions: [
        { id: 'd1', project_id: 'p-seeded', field_key: 'framing', value: '2x6 wood walls' },
      ],
      intent_emissions: [],
  })
  db.state.user = user
  selectDb(db)
  return db
}

test('Proof A: project with concept opens its own rooms as bubbles with 0 writes; empty & seeded projects open zero-gate with BasicsStrip', async () => {
  seedStandinProject('p-campfire', { withCampfireConcept: true })
  seedStandinProject('p-empty', { withCampfireConcept: false })
  seedStandinProject('p-seeded', { withCampfireConcept: false })
  makeBoardDb({ id: 'u-mitch', email: 'mitch@barnhaus.test' })

  const rCamp = await getBubbles(new Request('http://localhost/api/projects/p-campfire/concept-bubbles'), {
    params: Promise.resolve({ id: 'p-campfire' }),
  })
  const jCamp = await rCamp.json()
  eq([rCamp.status, jCamp.ok, jCamp.persisted, jCamp.bubblesDoc.bubbles.length], [200, true, false, 14])
  eq(fs.existsSync(path.join(workDir, 'projects', 'p-campfire', 'concept', 'bubbles.json')), false)

  const rSeeded = await getBubbles(new Request('http://localhost/api/projects/p-seeded/concept-bubbles'), {
    params: Promise.resolve({ id: 'p-seeded' }),
  })
  const jSeeded = await rSeeded.json()
  eq(
    [rSeeded.status, jSeeded.seededFrom, jSeeded.bubblesDoc.basics.bedrooms, jSeeded.bubblesDoc.basics.parking_bays, jSeeded.bubblesDoc.brief.frame],
    [200, 'rooms', 4, 3, 'wood'],
  )

  const html = renderToStaticMarkup(createElement(ConceptBubblesWorkspace, { projectId: 'p-empty' }))
  eq(
    [
      html.includes('data-testid="basics-strip"'),
      html.includes('data-testid="bubble-canvas-editor"'),
      html.includes('data-testid="btn-update-plan"'),
      html.includes('data-testid="btn-make-concept-renders"'),
    ],
    [true, true, true, true],
  )
})

test('Proof B: tapping basics places bubbles in Michael directional order without moving already-dragged bubbles', () => {
  const starter = seedMichaelStarter(
    { bedrooms: 4, full_baths: 3, half_baths: 1, has_great_room: true, has_kitchen: true, has_dining: true, parking_type: 'garage', parking_bays: 3 },
    { driveway: 'S', view: 'N', front_door: 'S' },
  )
  const byKind = (k) => starter.bubbles.find((b) => b.kind === k)
  const gr = byKind('great_room')
  const gar = byKind('garage')
  const kit = byKind('kitchen')
  const din = byKind('dining')
  const ms = byKind('primary_bed')
  const guestBeds = starter.bubbles.filter((b) => b.kind === 'bed')
  const guestClosetBubbles = starter.bubbles.filter((b) => b.kind === 'closet' && !/master/i.test(b.name))

  eq([gr.placement_rank, gar.placement_rank, kit.placement_rank, ms.placement_rank, guestBeds[0].placement_rank], [1, 2, 3, 4, 5])
  ok(gr.cy_ft > kit.cy_ft && kit.cy_ft > gar.cy_ft, 'Great Room toward N view, Kitchen between, Garage toward S driveway')
  ok(din.cy_ft >= kit.cy_ft, 'Dining adjacent to Great Room / Kitchen')
  ok(ms.cx_ft > gr.cx_ft && guestBeds[0].cx_ft < gr.cx_ft, 'Master Suite on quiet East wing, Guest Bedrooms on West wing (matching Blueprint engine)')
  eq([guestBeds.length, guestClosetBubbles.length, starter.unplaced_baths.length], [3, 0, 3])

  // Drag Great Room, then tap +1 Bedroom -> Great Room stays at exact dragged position
  const dragged = moveBubble(starter, gr.id, 19.5, 36.5)
  const afterTap = applyBasicsTap(dragged, { bedrooms: 5 })
  const grAfter = afterTap.bubbles.find((b) => b.id === gr.id)
  eq([grAfter.cx_ft, grAfter.cy_ft, afterTap.bubbles.filter((b) => b.kind === 'bed').length], [19.5, 36.5, 4])
})

test('Proof C: room notes & outside-rim glass notes (auto-suggestion, rotation, removal, and engine payload + J&J guard)', async () => {
  seedStandinProject('p-notes', { withCampfireConcept: false })
  makeBoardDb({ id: 'u-mitch', email: 'mitch@barnhaus.test' })

  let doc = seedMichaelStarter({ bedrooms: 3, full_baths: 2, half_baths: 0 }, { driveway: 'E', view: 'W', front_door: 'S' })
  const gr0 = doc.bubbles.find((b) => b.kind === 'great_room')
  eq([gr0.glass.length, gr0.glass[0].side, gr0.glass[0].note, gr0.glass[0].auto], [1, 'W', 'big slider', true])

  // Rotate View to North -> auto glass rotates to North
  doc = setDirections(doc, { view: 'N' })
  eq(doc.bubbles.find((b) => b.kind === 'great_room').glass[0].side, 'N')

  // Dismiss auto glass -> stays removed even when View changes again
  doc = {
    ...doc,
    bubbles: doc.bubbles.map((b) =>
      b.kind === 'great_room' ? { ...b, glass: [], dismissed_auto_glass: true, notes: ['fireplace', 'one open space'] } : b,
    ),
  }
  doc = setDirections(doc, { view: 'W' })
  eq(doc.bubbles.find((b) => b.kind === 'great_room').glass.length, 0)

  // Add custom glass note on Master Suite W edge & compile through Next.js route -> conceptPlan carries directions, notes, glass
  doc = {
    ...doc,
    bubbles: doc.bubbles.map((b) =>
      b.kind === 'primary_bed' ? { ...b, notes: ['sitting nook'], glass: [{ side: 'W', kind: 'slider', note: 'patio slider' }] } : b,
    ),
  }
  const db = createFakeDb({
    intent_projects: [{ id: 'p-notes', name: 'Notes Test', created_by: 'u-mitch' }],
    intent_approvers: [{ user_id: 'u-mitch' }],
  })
  db.state.user = { id: 'u-mitch', email: 'mitch@barnhaus.test' }
  selectDb(db)

  const res = await postMake(
    new Request('http://localhost/api/projects/p-notes/concept-bubbles/make', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: doc, renderLive: false }),
    }),
    { params: Promise.resolve({ id: 'p-notes' }) },
  )
  const payload = await res.json()
  eq([res.status, payload.ok, payload.conceptPlan.directions.view], [200, true, 'W'])
  const grRoom = payload.conceptPlan.rooms.find((r) => r.kind === 'great_room')
  const msRoom = payload.conceptPlan.rooms.find((r) => r.kind === 'primary_bed')
  eq([grRoom.notes, msRoom.notes, msRoom.glass[0].note], [['fireplace', 'one open space'], ['sitting nook'], 'patio slider'])

  // Isolated bath with 'two entrances' refuses with HTTP 422
  const badJj = {
    ...doc,
    bubbles: doc.bubbles.map((b) =>
      b.id === 'b_master_bath' ? { ...b, cx_ft: -40, cy_ft: -40, notes: ['two entrances'] } : b,
    ),
  }
  const resJj = await postMake(
    new Request('http://localhost/api/projects/p-notes/concept-bubbles/make', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: badJj, renderLive: false }),
    }),
    { params: Promise.resolve({ id: 'p-notes' }) },
  )
  const jJj = await resJj.json()
  eq([resJj.status, jJj.code], [422, 'jack_and_jill_adjacency'])
})

test('Proof D: automatic linear 3-car garage & house outlines, persistent hand adjustment, L-patio, and non-destructive conflict guard', async () => {
  let doc = seedMichaelStarter(
    { bedrooms: 4, full_baths: 3, half_baths: 0, parking_type: 'garage', parking_bays: 3 },
    { driveway: 'S', view: 'N', front_door: 'S' },
  )
  const gb = polygonBounds(doc.outlines.garage.polygon_ft)
  eq([doc.outlines.house.mode, doc.outlines.garage.mode, gb.w, gb.d], ['auto', 'auto', 36, 22])

  // Hand-adjust house East edge (edge 1) to x = 58.0 and wrap patio_view into 6-corner L-patio
  doc = adjustOutlineEdge(doc, 'house', 1, 58.0)
  doc = makePatioWrapLShape(doc, 'patio_view')
  eq([doc.outlines.house.mode, doc.outlines.house.pinned_edges, polygonBounds(doc.outlines.house.polygon_ft).maxX], ['adjusted', [1], 58])
  eq(doc.outlines.patios.find((p) => p.id === 'patio_view').polygon_ft.length, 6)

  // Move unrelated West bubble (Master Suite) -> East edge stays at exact x = 58.0 (0.000 ft drift)
  doc = moveBubble(doc, 'b_master_suite', 5.0, 34.0)
  eq(polygonBounds(doc.outlines.house.polygon_ft).maxX, 58)
  eq(detectOutlineConflicts(doc).length, 0)

  // Push Bedroom 2 across hand-adjusted East edge (x = 58.0 -> cx = 66.0) -> outline NOT redrawn, conflict names Bedroom 2
  const conflictDoc = moveBubble(doc, 'b_bed_2', 66.0, 26.0)
  eq(polygonBounds(conflictDoc.outlines.house.polygon_ft).maxX, 58)
  const conflicts = detectOutlineConflicts(conflictDoc)
  eq([conflicts.length > 0, conflicts[0].message.includes('Bedroom 2')], [true, true])
})

test('Proof E: rim resize math and 2-storey linked Stair + L2 clamping', () => {
  let doc = seedMichaelStarter({ bedrooms: 3, full_baths: 2 })
  const r200 = bubbleRadiusFt(200)
  eq(radiusToAreaSf(r200), 200)
  doc = resizeBubble(doc, 'b_great_room', 445)
  eq(doc.bubbles.find((b) => b.id === 'b_great_room').area_sf, 445)

  doc = setStoreysCount(doc, 2)
  const stairs0 = doc.bubbles.filter((b) => b.kind === 'stair')
  eq([doc.brief.storeys, stairs0.length, Boolean(doc.outlines.l2.polygon_ft)], [2, 2, true])

  // Move L1 Stair -> L2 Stair moves in lockstep (100% XY overlap)
  doc = moveBubble(doc, stairs0[0].id, 27.5, 19.5)
  const stairs1 = doc.bubbles.filter((b) => b.kind === 'stair')
  eq([stairs1[0].cx_ft, stairs1[0].cy_ft, stairs1[1].cx_ft, stairs1[1].cy_ft], [27.5, 19.5, 27.5, 19.5])
})

test('Proof F & Catalog 55: Update Plan, Make Concept and Renders + job polling, roof-pitch refusal, freeze 423, and 55 catalog plans', async () => {
  eq(CATALOG_PLANS_55.length, 55)
  ok(filterCatalogPlans('apex').some((p) => p.slug === 'apex'), 'Apex in 55 catalog plans')

  seedStandinProject('p-empty', { withCampfireConcept: false })
  seedStandinProject('p-frozen', { withCampfireConcept: true, lockStatus: 'frozen' })
  makeBoardDb({ id: 'u-mitch', email: 'mitch@barnhaus.test' })

  const rCat = await getCatalog(new Request('http://localhost/api/projects/p-empty/concept-bubbles/catalog/apex'), {
    params: Promise.resolve({ id: 'p-empty', slug: 'apex' }),
  })
  const jCat = await rCat.json()
  eq([rCat.status, jCat.ok, jCat.catalogSlug, jCat.bubblesDoc.source.catalog_slug], [200, true, 'apex', 'apex'])

  // Missing roof pitch refuses with HTTP 422
  const doc = seedMichaelStarter({ bedrooms: 3, full_baths: 2, half_baths: 0 })
  const noPitchDoc = { ...doc, roof: [{ ...doc.roof[0], pitch_in_12: null }] }
  const rNoPitch = await postMake(
    new Request('http://localhost/api/projects/p-empty/concept-bubbles/make', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: noPitchDoc, renderLive: false }),
    }),
    { params: Promise.resolve({ id: 'p-empty' }) },
  )
  const jNoPitch = await rNoPitch.json()
  eq([rNoPitch.status, jNoPitch.code], [422, 'missing_roof_pitch'])

  // Update Plan (renderLive: false) packs v1 with auto guest closets & calls snapshotMatrix
  globalThis.__codieMatrixSnapshots = []
  const rUpd = await postMake(
    new Request('http://localhost/api/projects/p-empty/concept-bubbles/make', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: doc, renderLive: false }),
    }),
    { params: Promise.resolve({ id: 'p-empty' }) },
  )
  const jUpd = await rUpd.json()
  eq(
    [
      rUpd.status,
      jUpd.version,
      jUpd.renderJobId,
      jUpd.changes.some((c) => c.kind === 'auto_closet_added'),
      globalThis.__codieMatrixSnapshots.includes('p-empty'),
    ],
    [200, 'v1', null, true, true],
  )

  // Make Concept and Renders (renderLive: true) spawns job, defers state.json & snapshotMatrix until Phase 2 finishes
  globalThis.__codieMatrixSnapshots = []
  const rMake = await postMake(
    new Request('http://localhost/api/projects/p-empty/concept-bubbles/make', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: doc, renderLive: true }),
    }),
    { params: Promise.resolve({ id: 'p-empty' }) },
  )
  const jMake = await rMake.json()
  eq([rMake.status, jMake.version, Boolean(jMake.renderJobId)], [200, 'v2', true])
  eq(
    globalThis.__codieMatrixSnapshots.includes('p-empty'),
    false,
    'Phase 1 of renderLive:true must not call snapshotMatrix before Phase 2 finishes',
  )
  const stDuring = await realEngineMod.engineState('p-empty')
  eq(
    [
      stDuring.ok,
      (stDuring.data.rooms || []).find((r) => r.id === 'CONCEPT')?.roomVersion,
      stDuring.data.activeConceptRenderJob?.jobId,
    ],
    [true, 'v1', jMake.renderJobId],
  )
  await new Promise((r) => setTimeout(r, 550))
  const rJob = await getJob(
    new Request(`http://localhost/api/projects/p-empty/concept-bubbles/job/${jMake.renderJobId}`),
    { params: Promise.resolve({ id: 'p-empty', jobId: jMake.renderJobId }) },
  )
  const jJob = await rJob.json()
  eq([rJob.status, jJob.status, jJob.renders.length], [200, 'done', 5])
  eq(
    globalThis.__codieMatrixSnapshots.includes('p-empty'),
    true,
    'Phase 2 completion calls snapshotMatrix',
  )
  const stAfter = await realEngineMod.engineState('p-empty')
  eq(
    (stAfter.data.rooms || []).find((r) => r.id === 'CONCEPT')?.roomVersion,
    'v2',
    'Phase 2 completion commits v2 into state.json',
  )

  // Frozen CONCEPT returns HTTP 423
  const rFrozen = await saveBubbles(
    new Request('http://localhost/api/projects/p-frozen/concept-bubbles', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: doc }),
    }),
    { params: Promise.resolve({ id: 'p-frozen' }) },
  )
  eq(rFrozen.status, 423)
})

test('Proof H: unsigned-in refused 401, non-member refused 403, and both Mitch & Michael see identical bubbles data & UI', async () => {
  seedStandinProject('p-campfire', { withCampfireConcept: true })

  // 1. Not signed in -> 401 across all 4 routes
  makeBoardDb(null)
  const u1 = await getBubbles(new Request('http://localhost/api/projects/p-campfire/concept-bubbles'), {
    params: Promise.resolve({ id: 'p-campfire' }),
  })
  const u2 = await getCatalog(new Request('http://localhost/api/projects/p-campfire/concept-bubbles/catalog/apex'), {
    params: Promise.resolve({ id: 'p-campfire', slug: 'apex' }),
  })
  const u3 = await postMake(
    new Request('http://localhost/api/projects/p-campfire/concept-bubbles/make', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: seedMichaelStarter(), renderLive: false }),
    }),
    { params: Promise.resolve({ id: 'p-campfire' }) },
  )
  const u4 = await getJob(new Request('http://localhost/api/projects/p-campfire/concept-bubbles/job/job_1'), {
    params: Promise.resolve({ id: 'p-campfire', jobId: 'job_1' }),
  })
  eq([u1.status, u2.status, u3.status, u4.status], [401, 401, 401, 401])

  // 2. Signed-in stranger (not owner, not in intent_approvers) -> 403
  makeBoardDb({ id: 'u-stranger', email: 'stranger@example.com' })
  const r403 = await getBubbles(new Request('http://localhost/api/projects/p-campfire/concept-bubbles'), {
    params: Promise.resolve({ id: 'p-campfire' }),
  })
  eq(r403.status, 403)

  // 3. Both Mitch and Michael receive identical 200 payload & identical rendered workspace markup
  makeBoardDb({ id: 'u-mitch', email: 'mitch@barnhaus.test' })
  const rMitch = await (
    await getBubbles(new Request('http://localhost/api/projects/p-campfire/concept-bubbles'), {
      params: Promise.resolve({ id: 'p-campfire' }),
    })
  ).json()
  const htmlMitch = renderToStaticMarkup(createElement(ConceptBubblesWorkspace, { projectId: 'p-campfire' }))

  makeBoardDb({ id: 'u-michael', email: 'michael@barnhaus.test' })
  const rMichael = await (
    await getBubbles(new Request('http://localhost/api/projects/p-campfire/concept-bubbles'), {
      params: Promise.resolve({ id: 'p-campfire' }),
    })
  ).json()
  const htmlMichael = renderToStaticMarkup(createElement(ConceptBubblesWorkspace, { projectId: 'p-campfire' }))

  eq([rMitch.ok, rMichael.ok, JSON.stringify(rMitch.bubblesDoc) === JSON.stringify(rMichael.bubblesDoc), htmlMitch === htmlMichael], [true, true, true, true])
})

test('bubblesfix1 Defect 1: BubblePaletteAndBrief renders engine change entries carrying change (without kind) with no crash', () => {
  const doc = seedMichaelStarter()
  const html = renderToStaticMarkup(
    createElement(BubblePaletteAndBrief, {
      doc,
      activeStorey: 'L1',
      busyAction: null,
      refusals: [],
      changes: [
        { room_id: '109', name: 'Great Room', change: 'edited', before_sf: 414, after_sf: 460, delta_sf: 46 },
        { room_id: '110', name: 'Kitchen', change: 'neighbor_adjusted', before_sf: 130, after_sf: 110, delta_sf: -20 },
      ],
      onUpdateDoc: () => {},
      onSetStoreys: () => {},
      onAddExtraBubble: () => {},
      onAddPatioLabel: () => {},
      onSaveDraft: () => {},
      onUpdatePlan: () => {},
      onMakeConceptAndRenders: () => {},
    }),
  )
  ok(html.includes('Plan Changes (2)'), 'renders Plan Changes header')
  ok(html.includes('(edited)') && html.includes('(neighbor adjusted)'), 'formats change field cleanly without TypeError')
})

test('bubblesfix1 Defect 2: approved page refuses 423 unless supersedeApproved is explicitly requested; workspace defaults to false', async () => {
  seedStandinProject('p-approved', { withCampfireConcept: true, lockStatus: 'approved' })
  makeBoardDb({ id: 'u-mitch', email: 'mitch@barnhaus.test' })
  const doc = seedMichaelStarter()

  // Default request without supersedeApproved -> 423 refused
  const rRefused = await postMake(
    new Request('http://localhost/api/projects/p-approved/concept-bubbles/make', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: doc, renderLive: false }),
    }),
    { params: Promise.resolve({ id: 'p-approved' }) },
  )
  eq(rRefused.status, 423)

  // Explicit supersedeApproved: true -> 200 superseded
  const rAllowed = await postMake(
    new Request('http://localhost/api/projects/p-approved/concept-bubbles/make', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: doc, renderLive: false, supersedeApproved: true }),
    }),
    { params: Promise.resolve({ id: 'p-approved' }) },
  )
  eq(rAllowed.status, 200)
})

test('bubblesfix1 Defect 3: tapping Beds+ on a starter layout places Bedroom 4 on the West guest wing away from Master Suite', () => {
  const st = seedMichaelStarter(
    { bedrooms: 3, full_baths: 2, half_baths: 0, parking_type: 'garage', parking_bays: 2 },
    { driveway: 'S', view: 'N', front_door: 'S' },
  )
  const tapped = applyBasicsTap(st, { bedrooms: 4 })
  const master = tapped.bubbles.find((b) => b.kind === 'primary_bed')
  const guest2 = tapped.bubbles.find((b) => b.name === 'Bedroom 2')
  const guest4 = tapped.bubbles.find((b) => b.name === 'Bedroom 4')
  ok(master.cx_ft > 24 && guest2.cx_ft < 24 && guest4.cx_ft < 24, 'Bedroom 4 stands on West wing with Bedroom 2 & 3, opposite East Master Suite')
})

test('bubblesfix1 Defect 4: inset barndominium porch raises no false conflict on bubble move and preserves baseline for local edit', async () => {
  seedStandinProject('p-cf-inset', { withCampfireConcept: true })
  makeBoardDb({ id: 'u-mitch', email: 'mitch@barnhaus.test' })
  const rGet = await getBubbles(new Request('http://localhost/api/projects/p-cf-inset/concept-bubbles'), {
    params: Promise.resolve({ id: 'p-cf-inset' }),
  })
  const jGet = await rGet.json()
  // Also simulate an inset porch inside the [0,0,42,48] house envelope
  const insetDoc = {
    ...jGet.bubblesDoc,
    outlines: {
      ...jGet.bubblesDoc.outlines,
      patios: [
        {
          id: 'porch_inset',
          name: 'Covered Front Porch',
          side: 'E',
          label_xy_ft: [38, 24],
          mode: 'adjusted',
          pinned_edges: [0, 1, 2, 3],
          polygon_ft: [[34, 20], [42, 20], [42, 28], [34, 28]],
          roof_type: 'shed',
          pitch_in_12: 3,
          plate_height_ft: 9,
          baseline: { polygon_ft: [[34, 20], [42, 20], [42, 28], [34, 28]] },
        },
      ],
    },
  }
  const moved = moveBubble(insetDoc, '109', 30.0, 36.5)
  const conflicts = detectOutlineConflicts(moved)
  eq(conflicts.filter((c) => c.code === 'outline_patio_conflict').length, 0)
  const gr = moved.bubbles.find((b) => b.id === '109')
  ok(Boolean(gr.baseline), 'bubble baseline preserved across moveBubble')
  eq(insetDoc.outlines.house.polygon_ft, jGet.bubblesDoc.outlines.house.polygon_ft)
  ok(
    JSON.stringify(moved.outlines.house.polygon_ft) !== JSON.stringify(jGet.bubblesDoc.outlines.house.polygon_ft) &&
      moved.outlines.house.polygon_ft.length >= 6,
    'after a bubble moves, outlines.baseline no longer freezes the automatic house outline',
  )
})

test('bubblesfix1 Defect 5: job completion returns sheetFile and roomSheetSrc appends ?t= cache-buster when sheetUpdatedAt updates in place', async () => {
  seedStandinProject('p-render-refresh', { withCampfireConcept: false })
  makeBoardDb({ id: 'u-mitch', email: 'mitch@barnhaus.test' })
  const doc = seedMichaelStarter()
  const rMake = await postMake(
    new Request('http://localhost/api/projects/p-render-refresh/concept-bubbles/make', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bubblesDoc: doc, renderLive: true }),
    }),
    { params: Promise.resolve({ id: 'p-render-refresh' }) },
  )
  const jMake = await rMake.json()
  await new Promise((r) => setTimeout(r, 550))
  const rJob = await getJob(
    new Request(`http://localhost/api/projects/p-render-refresh/concept-bubbles/job/${jMake.renderJobId}`),
    { params: Promise.resolve({ id: 'p-render-refresh', jobId: jMake.renderJobId }) },
  )
  const jJob = await rJob.json()
  eq([jJob.status, Boolean(jJob.sheetFile)], ['done', true])
  eq(
    roomSheetSrc({ sheetFile: 'prelock_p1_CONCEPT_sheet_v4.png', roomVersion: 'v4', sheetUpdatedAt: 1766450000123 }),
    '/api/canvas/sheets/prelock_p1_CONCEPT_sheet_v4.png?t=1766450000123',
  )
})

test('conceptwait1 Point 3: ConceptBubblesWorkspace polls render job until done or failed for at least 30 minutes and shows still-being-made notice', async () => {
  ok(RENDER_POLL_MIN_WAIT_MS >= 30 * 60 * 1000, 'min wait is at least 30 minutes (1,800,000 ms)')
  ok(MAX_RENDER_POLL_ATTEMPTS * RENDER_POLL_INTERVAL_MS >= 30 * 60 * 1000, 'poll attempts cover at least 30 minutes')
  ok(
    formatConceptMakingNotice('v3', 'running', 2).includes('still being made') &&
      formatConceptMakingNotice('v3', 'running', 2).includes('2/4 views ready'),
    'progress notice tells the user the concept is still being made',
  )

  // 1. Job running for 400 polls (~10 minutes, past old 160-poll / 4-minute cutoff) finishes with done
  let clock1 = 1_000_000
  let calls1 = 0
  let done1 = null
  const notices1 = []
  const queue1 = []
  pollConceptRenderJob({
    projectId: 'p-empty',
    jobId: 'job_10min',
    fallbackSheet: { version: 'v3', sheetFile: 'prelock_p_CONCEPT_sheet_v3.png' },
    now: () => clock1,
    scheduleNext: (fn, ms) => {
      queue1.push(() => {
        clock1 += ms
        fn()
      })
    },
    fetchJob: async () => {
      calls1 += 1
      if (calls1 < 400) return { ok: true, status: 'running', version: 'v3', renders: ['r1.png'] }
      return { ok: true, status: 'done', version: 'v3', sheetFile: 'prelock_p_CONCEPT_sheet_v3.png', renders: ['r1', 'r2', 'r3', 'r4'] }
    },
    onProgress: ({ status, readyCount, version }) => {
      notices1.push(formatConceptMakingNotice(version, status, readyCount))
    },
    onDone: (info) => {
      done1 = info
    },
  })
  while (queue1.length > 0 || done1 === null) {
    await new Promise((r) => setImmediate(r))
    const next = queue1.shift()
    if (next) next()
    else if (done1 !== null) break
  }
  eq([calls1, done1.version, done1.rendersCount, notices1[0].includes('still being made')], [400, 'v3', 4, true])

  // 2. Failed job stops polling immediately
  let calls2 = 0
  let failed2 = null
  const queue2 = []
  pollConceptRenderJob({
    projectId: 'p-empty',
    jobId: 'job_fail',
    scheduleNext: (fn) => queue2.push(fn),
    fetchJob: async () => {
      calls2 += 1
      return { ok: true, status: 'failed', error: 'Worker stopped' }
    },
    onFailed: (err) => {
      failed2 = err
    },
  })
  await new Promise((r) => setImmediate(r))
  eq([calls2, failed2, queue2.length], [1, 'Worker stopped', 0])

  // 3. Indefinitely running job keeps polling for the full >= 30 minutes (1,800,000 ms) before timing out
  let clock3 = 5_000_000
  const start3 = clock3
  let calls3 = 0
  let timedOut3 = false
  const queue3 = []
  pollConceptRenderJob({
    projectId: 'p-empty',
    jobId: 'job_30m',
    now: () => clock3,
    scheduleNext: (fn, ms) => {
      queue3.push(() => {
        clock3 += ms
        fn()
      })
    },
    fetchJob: async () => {
      calls3 += 1
      return { ok: true, status: 'running', version: 'v4', renders: [] }
    },
    onTimeout: () => {
      timedOut3 = true
    },
  })
  while (!timedOut3) {
    await new Promise((r) => setImmediate(r))
    const next = queue3.shift()
    if (next) next()
  }
  ok(clock3 - start3 >= 30 * 60 * 1000, `elapsed before timeout was ${clock3 - start3} ms (< 30 min)`)
  ok(calls3 >= 1200, `polled ${calls3} times before 30-minute timeout`)
})

test('hallway1 D3: pollConceptRenderJob advances sheetUpdatedAt stamp on done and failed, and hidden mode keeps workspace mounted', async () => {
  // 1. Stamp strictly increases even when reported stamp is missing or equal to Phase 1 stamp
  const p1Stamp = 1798320450000
  eq(nextConceptSheetStamp(undefined, p1Stamp, p1Stamp), p1Stamp + 1)
  eq(nextConceptSheetStamp(p1Stamp, p1Stamp, p1Stamp), p1Stamp + 1)
  eq(nextConceptSheetStamp(p1Stamp + 9500, p1Stamp, p1Stamp), p1Stamp + 9500)

  // 2. Job finishing with same filename and missing/equal mtime still emits a changed stamp > initialSheetUpdatedAt
  let doneInfo = null
  pollConceptRenderJob({
    projectId: 'p1',
    jobId: 'job_stamp_done',
    fallbackSheet: { version: 'v1', sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png' },
    initialSheetUpdatedAt: p1Stamp,
    now: () => p1Stamp,
    fetchJob: async () => ({
      ok: true,
      status: 'done',
      version: 'v1',
      sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png',
      sheetUpdatedAt: p1Stamp,
      renders: ['r1', 'r2', 'r3', 'r4'],
    }),
    onDone: (info) => {
      doneInfo = info
    },
  })
  await new Promise((r) => setImmediate(r))
  ok(Boolean(doneInfo) && doneInfo.sheetUpdatedAt > p1Stamp, 'done stamp strictly increased past Phase 1 stamp')
  const urlBefore = roomSheetSrc({
    sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png',
    roomVersion: 'v1',
    sheetUpdatedAt: p1Stamp,
  })
  const urlAfter = roomSheetSrc({
    sheetFile: doneInfo.sheetFile,
    roomVersion: doneInfo.version,
    sheetUpdatedAt: doneInfo.sheetUpdatedAt,
  })
  ok(urlBefore !== urlAfter && urlAfter.includes(`?t=${doneInfo.sheetUpdatedAt}`), `URL stamp changed: ${urlBefore} -> ${urlAfter}`)

  // 3. Failed job also emits a changed stamp so the error-banded sheet is re-fetched
  let failedInfo = null
  let failedErr = null
  pollConceptRenderJob({
    projectId: 'p1',
    jobId: 'job_stamp_fail',
    fallbackSheet: { version: 'v1', sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png' },
    initialSheetUpdatedAt: p1Stamp,
    now: () => p1Stamp,
    fetchJob: async () => ({
      ok: true,
      status: 'failed',
      version: 'v1',
      sheetFile: 'prelock_p1_CONCEPT_sheet_v1.png',
      error: 'Painter failed',
    }),
    onFailed: (err, info) => {
      failedErr = err
      failedInfo = info
    },
  })
  await new Promise((r) => setImmediate(r))
  eq(failedErr, 'Painter failed')
  ok(Boolean(failedInfo) && failedInfo.sheetUpdatedAt > p1Stamp, 'failed stamp strictly increased past Phase 1 stamp')

  // 4. Hidden workspace renders inside hidden container rather than unmounting
  const htmlHidden = renderToStaticMarkup(
    createElement(ConceptBubblesWorkspace, { projectId: 'p-empty', hidden: true }),
  )
  ok(
    htmlHidden.includes('data-testid="concept-bubbles-hidden-poller"') &&
      htmlHidden.includes('class="hidden"'),
    'hidden workspace stays mounted inside display:none wrapper',
  )
})

try {
  await run()
} finally {
  standin.close()
}
