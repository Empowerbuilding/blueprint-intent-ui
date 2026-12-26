// siteedit1b (22 December 2026): Release 1 interactive site editor inside Design Intent.
// Covers:
//  (a) local-feet <-> WGS84 projection round-trip < 0.01 ft across latitudes, rotations and coordinates;
//  (b) ORIGIN.json provenance date (2026-12-22) and all five SHA-256 hashes + existing copied files;
//  (c) Release 1 controls present, Release 2 controls hidden, and ZERO of the 17 public gates in the owned copy;
//  (d) GET and PUT /api/projects/[id]/site-editor against a local HTTP engine stand-in, enforcing
//      authorizeSiteInfoAccess (matching /api/projects/[id]/site-info), 423 room_frozen, and snapshotMatrix;
//  (e) zero static or runtime contact with /api/session/save, port 8795, or site.barnhaussteelbuilders.com;
//  (f) after a save, CanvasStudio asks immediately for the picture of the new version named by the engine
//      and updates the right-pane inspector (keeping all 11 SITE fields) without refreshing the page.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as RealReact from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(here, '../..')

globalThis.__seRealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)
const stubEngineUrl = pathToFileURL(path.resolve(here, '../test-support/stubs/canvas-engine.mjs')).href
const realEnginePath = path.resolve(ROOT, 'src/lib/canvas/engine.ts')

// Route engineSiteEditorGet / engineSiteEditorSave through the real src/lib/canvas/engine.ts -> HTTP stand-in
const realEngineMod = await import(pathToFileURL(realEnginePath).href)
globalThis.__seRealSiteEditorGet = realEngineMod.engineSiteEditorGet
globalThis.__seRealSiteEditorSave = realEngineMod.engineSiteEditorSave

const reactWrapperSource = [
  'const R = globalThis.__seRealReact',
  'export default R',
  'export const createElement = R.createElement',
  'export const Fragment = R.Fragment',
  'export const createContext = R.createContext',
  'export const forwardRef = R.forwardRef',
  'export const memo = R.memo',
  'export const Children = R.Children',
  'export const cloneElement = R.cloneElement',
  'export const isValidElement = R.isValidElement',
  'export function useState(init) {',
  '  const d = globalThis.__seHookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__seHookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn, deps) {',
  '  const d = globalThis.__seHookDriver',
  '  if (!d) return R.useCallback(fn, deps || [])',
  '  const idx = (d.cbIdx = (d.cbIdx || 0) + 1)',
  '  d.cbs = d.cbs || {}',
  '  const prev = d.cbs[idx]',
  '  const same = prev && deps && prev.deps && deps.length === prev.deps.length && deps.every((v, i) => Object.is(v, prev.deps[i]))',
  '  if (same) return prev.fn',
  '  d.cbs[idx] = { fn, deps }',
  '  return fn',
  '}',
  'export function useRef(init) {',
  '  const d = globalThis.__seHookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__seHookDriver',
  '  if (!d) return R.useEffect(fn, deps)',
  '  const idx = d.effectIdx++',
  '  const prev = d.effectDeps[idx]',
  '  const changed = !prev || !deps || deps.length !== prev.length || deps.some((v, i) => !Object.is(v, prev[i]))',
  '  if (changed) { d.effectDeps[idx] = deps; d.pendingEffects.push({ idx, fn }) }',
  '}',
].join('\n')

standInFor({
  react: moduleUrl(reactWrapperSource),
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__seRealReact.createElement('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    [
      "const thrown = (kind, url) => { const e = new Error('NEXT_' + kind); e.redirect = url || null; e.kind = kind; return e }",
      "export function redirect(url) { throw thrown('REDIRECT', url) }",
      "export function permanentRedirect(url) { throw thrown('REDIRECT', url) }",
      "export function notFound() { throw thrown('NOT_FOUND', null) }",
      "export function useRouter() { return { push() {}, replace() {}, refresh() {} } }",
      "export function usePathname() { return '/projects/p1/canvas' }",
    ].join('; '),
  ),
  '@/lib/canvas/engine': moduleUrl(
    [
      `export * from ${JSON.stringify(stubEngineUrl)}`,
      'export function engineSiteEditorGet(projectId, opts) { return globalThis.__seRealSiteEditorGet(projectId, opts) }',
      'export function engineSiteEditorSave(projectId, body, opts) { return globalThis.__seRealSiteEditorSave(projectId, body, opts) }',
    ].join('\n'),
  ),
})

const studioStateMod = await import('@/lib/site-editor/studio_state.js')
const { GET: getSiteEditor, PUT: putSiteEditor } = await import('@/app/api/projects/[id]/site-editor/route')
const { GET: getSiteInfo, PUT: putSiteInfo } = await import('@/app/api/projects/[id]/site-info/route')
const { CanvasStudio, mergeSavedSiteRoom } = await import('@/components/canvas/live/CanvasStudio')
const { SiteCivilDock } = await import('@/components/canvas/site-editor/SiteCivilDock')
const { SiteMapCanvas } = await import('@/components/canvas/site-editor/SiteMapCanvas')
const { SiteEditorModal } = await import('@/components/canvas/site-editor/SiteEditorModal')
const { SiteInfoCard } = await import('@/components/site-info-card')
const { roomSheetSrc } = await import('@/lib/canvas/types')
const { writeCanvasPlace } = await import('@/lib/canvas/slim')

// ---- Shared Fixtures & Stand-in Engine Helper ----

const USER_MITCH = { id: 'u-mitch', email: 'mitchell@barnhaussteelbuilders.com' }
const USER_MICHAEL = { id: 'u-michael', email: 'michael@barnhaussteelbuilders.com' }
const USER_OWNER = { id: 'u-owner-p1', email: 'owner-p1@example.test' }
const USER_STRANGER = { id: 'u-stranger', email: 'stranger@example.test' }

function makeBaseSitePlanV1() {
  return {
    schema: 'site-plan-canvas/1',
    project_id: 'p1',
    source: 'realie',
    survey_on_file: false,
    parcel: {
      acreage: 1.45,
      origin_latlng: [29.8992177, -98.3542232],
      provenance: 'realie',
      road_edge_index: 0,
      source: 'realie',
      vertices_ft: [
        [-125.0, -126.3],
        [125.0, -126.3],
        [125.0, 126.3],
        [-125.0, 126.3],
      ],
    },
    setbacks: {
      front_ft: 25.0,
      side_ft: 15.0,
      rear_ft: 25.0,
      septic_ft: 5.0,
      source: 'assumption',
    },
    easements: [],
    grading: { min_boundary_buffer_ft: 3.5 },
    house: {
      allow_non_orthogonal: false,
      east_ft: 8.5,
      north_ft: -4.0,
      rotation_deg: 0.0,
      ffe_datum_ft: 1008.75,
      footprint_ft: [
        [-25.0, -24.0],
        [17.0, -24.0],
        [17.0, 24.0],
        [-25.0, 24.0],
      ],
      concrete_aprons_ft: [
        [
          [17.0, 1.0],
          [25.0, 1.0],
          [25.0, 24.0],
          [17.0, 24.0],
        ],
      ],
      garage_box_ft: [-7.0, -24.0, 17.0, -4.0],
      garage_face: 'S',
      footprint_source: { chosen_scan: 'concept/concept.json', chosen_room_count: 14, porch_count: 1 },
    },
    driveway: {
      approach_edge: 'S',
      fire_apron_width_ft: 20.0,
      width_ft: 16.0,
    },
    utilities: {
      electrical: { point_ft: [40.3, -120.0] },
      propane: { point_ft: [0.0, 0.0] },
      septic: null,
      well: { point_ft: [0.0, 0.0] },
    },
  }
}

function makeSiteRoomEntry(versionNum = 1, overrides = {}) {
  const vTag = `v${versionNum}`
  return {
    id: 'SITE',
    code: 'SITE',
    name: 'Site Plan (A100.2)',
    category: 'Site & Civil',
    level: 'Site',
    sheetFile: `projects/p1/sheets/SITE_${vTag}/prelock_p1_SITE_sheet_${vTag}.png`,
    baselineFile: 'projects/p1/sheets/SITE_v1/prelock_p1_SITE_sheet_v1.png',
    engine: 'site_canvas_page/2',
    status: 'draft',
    roomVersion: vTag,
    editableSpec: {
      setback_front_ft: { label: 'Front Setback', type: 'number', value: 25, min: 0, max: 300, step: 0.5, unit: 'ft', group: 'Setbacks' },
      setback_side_ft: { label: 'Side Setback', type: 'number', value: 15, min: 0, max: 300, step: 0.5, unit: 'ft', group: 'Setbacks' },
      setback_rear_ft: { label: 'Rear Setback', type: 'number', value: 25, min: 0, max: 300, step: 0.5, unit: 'ft', group: 'Setbacks' },
      house_east_ft: { label: 'House Pad Origin East', type: 'number', value: 8.5, min: -2000, max: 5000, step: 1, unit: 'ft', group: 'House Placement' },
      house_north_ft: { label: 'House Pad Origin North', type: 'number', value: -4, min: -2000, max: 5000, step: 1, unit: 'ft', group: 'House Placement' },
      house_rotation_deg: { label: 'House Rotation', type: 'number', value: 0, min: -180, max: 180, step: 1, unit: 'deg', group: 'House Placement' },
      ffe_datum_ft: { label: 'Finished Floor Elevation (F.F.E.)', type: 'number', value: 1008.75, min: -500, max: 15000, step: 0.25, unit: 'ft', group: 'House Placement' },
      driveway_width_ft: { label: 'Driveway Width', type: 'number', value: 16, min: 10, max: 40, step: 0.5, unit: 'ft', group: 'Access & Utilities' },
      driveway_approach: { label: 'Driveway Approach Edge', type: 'select', value: 'S', options: ['N', 'S', 'E', 'W'], group: 'Access & Utilities' },
      survey_on_file: { label: 'Stamped Survey on File', type: 'select', value: 'no', options: ['yes', 'no'], group: 'Survey & OSSF' },
      septic_area_sf: { label: 'Required Septic Area', type: 'number', value: 2500, min: 0, max: 40000, step: 100, unit: 'sf', group: 'Survey & OSSF' },
    },
    transcripts: [],
    shellAndNotes: { dimensions: "250' x 252.6' (1.45 ac)", revitElements: [], planNotes: [] },
    knowledgeBase: { standardDoc: 'page-a100-2', rules: [] },
    ...overrides,
  }
}

async function withEngineStandIn(handler, fn) {
  const requests = []
  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', () => {
      let parsedBody = null
      if (raw) {
        try {
          parsedBody = JSON.parse(raw)
        } catch {
          parsedBody = raw
        }
      }
      const record = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: parsedBody,
      }
      requests.push(record)
      const reply = handler(record, requests.length)
      const status = reply.status ?? 200
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(reply.json))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const prevUrl = process.env.CANVAS_ENGINE_URL
  const prevSecret = process.env.CANVAS_ENGINE_SECRET
  process.env.CANVAS_ENGINE_URL = `http://127.0.0.1:${port}`
  process.env.CANVAS_ENGINE_SECRET = 'test-standin-secret'
  try {
    await fn({ requests, port })
  } finally {
    if (prevUrl === undefined) delete process.env.CANVAS_ENGINE_URL
    else process.env.CANVAS_ENGINE_URL = prevUrl
    if (prevSecret === undefined) delete process.env.CANVAS_ENGINE_SECRET
    else process.env.CANVAS_ENGINE_SECRET = prevSecret
    await new Promise((resolve) => server.close(resolve))
  }
}

async function withProjectDb(user, fn) {
  const seed = emitSeed()
  seed.intent_projects = [
    { id: 'p1', name: 'Campfire Ranch', status: 'design', created_by: USER_OWNER.id },
  ]
  seed.intent_approvers = [
    { user_id: USER_MITCH.id, email: USER_MITCH.email, name: 'Mitch' },
    { user_id: USER_MICHAEL.id, email: USER_MICHAEL.email, name: 'Michael' },
  ]
  seed.intent_project_site_info = []
  const db = createFakeDb(seed)
  db.state.user = user
  selectDb(db)
  delete globalThis.__codieMatrixSnapshots
  try {
    await fn(db)
  } finally {
    selectDb(null)
    delete globalThis.__codieMatrixSnapshots
  }
}

// ============================================================================
// (a) Projection math round-trip (< 0.01 ft) & site_plan v1 -> v2 fidelity
// ============================================================================

test('(a) projection math: feet -> lng/lat -> feet round-trips within < 0.01 ft across origins, angles and spans', () => {
  const origins = [
    [29.8992177, -98.3542232], // Hill Country parcel
    [30.28, -98.65],           // Synthetic study lot
    [25.9, -97.5],             // South TX
    [35.2, -101.8],            // Panhandle
  ]
  const pointsFt = [
    [0, 0],
    [14.75, -28.5],
    [-125.0, -174.24],
    [412.63, 289.17],
    [-980.4, 745.85],
    [1450.25, -1320.9],
  ]

  let maxProjectErr = 0
  let maxLocalErr = 0
  for (const origin of origins) {
    for (const pt of pointsFt) {
      const ll = studioStateMod.projectFtToLngLat(pt, origin)
      const back = studioStateMod.lngLatToProjectFt(ll, origin)
      const err = Math.hypot(back[0] - pt[0], back[1] - pt[1])
      if (err > maxProjectErr) maxProjectErr = err
      ok(err < 0.01, `projectFt round-trip error ${err} >= 0.01 ft for ${pt}`)

      for (const rotDeg of [0, 1, 37, 90, 143, 180, 270, 359]) {
        for (const mirrorX of [false, true]) {
          const rotatedLL = studioStateMod.localFtToLngLat(pt[0], pt[1], origin[1], origin[0], rotDeg, mirrorX)
          const localBack = studioStateMod.lngLatToLocalFt(rotatedLL[0], rotatedLL[1], origin[1], origin[0], rotDeg, mirrorX)
          const lErr = Math.hypot(localBack[0] - pt[0], localBack[1] - pt[1])
          if (lErr > maxLocalErr) maxLocalErr = lErr
          ok(lErr < 0.01, `localFt round-trip error ${lErr} >= 0.01 ft at rot=${rotDeg} mirror=${mirrorX}`)
        }
      }
    }
  }
  ok(maxProjectErr < 0.0001, `expected sub-millifoot precision, got ${maxProjectErr}`)
  ok(maxLocalErr < 0.0001, `expected sub-millifoot local precision, got ${maxLocalErr}`)
})

test('(a2) site-plan-canvas/2 state round-trip: hydrates v1 & no-address study lot, preserves footprint byte-identically, and exports v2 Release 1 utilities', () => {
  const studio = studioStateMod.createStudioState()
  const v1 = makeBaseSitePlanV1()
  studio.hydrateFromIntentProject({
    ok: true,
    has_address: true,
    locks_status: 'draft',
    mapbox_token: null,
    topo: { center: { east_ft: 0, north_ft: 0, elevation_ft: 1007.25 }, contours: [] },
    house_detail: { name: 'Campfire Concept' },
    site_plan: v1,
  })

  // Adjust Release 1 features: house drag + 1-deg rotation, setbacks, FFE, road side + label, well, septic, overhead electric, propane, driveway width
  studio.setHousePositionFt(22.5, 14.25)
  studio.setHouseRotationCcwDeg(33)
  studio.setSetbacks({ frontFt: 35, sideFt: 18, rearFt: 30 })
  studio.setFfeDatumFt(1010.5)
  studio.setRoad({ edgeIndex: 1, label: 'Ranch Road 1376', surface: 'asphalt' })
  studio.setDriveway({ enabled: true, widthFt: 18, surface: 'concrete' })
  studio.setWaterMode('well')
  studio.setSewerMode('septic')
  studio.setSepticParams({ septicType: 'aerobic', septicAreaSf: 3200 })
  studio.setElectricalMode('overhead')
  studio.setGasMode('propane')

  const exported = studio.exportToIntentSitePlan()
  eq(exported.schema, 'site-plan-canvas/2')
  eq(exported.house.footprint_ft, v1.house.footprint_ft)
  eq(exported.house.concrete_aprons_ft, v1.house.concrete_aprons_ft)
  eq(exported.house.garage_box_ft, v1.house.garage_box_ft)
  eq([exported.house.east_ft, exported.house.north_ft, exported.house.rotation_deg, exported.house.ffe_datum_ft], [22.5, 14.25, 33, 1010.5])
  eq([exported.setbacks.front_ft, exported.setbacks.side_ft, exported.setbacks.rear_ft], [35, 18, 30])
  eq([exported.road.edge_index, exported.road.label, exported.parcel.road_edge_index], [1, 'Ranch Road 1376', 1])
  eq([exported.driveway.width_ft, exported.driveway.surface], [18, 'concrete'])
  eq([exported.utilities.water.mode, exported.utilities.water.sanitary_radius_ft], ['well', 100])
  eq([exported.utilities.sewer.mode, exported.utilities.septic.enabled, exported.utilities.septic.required_area_sf], ['septic', true, 3200])
  eq(exported.utilities.electrical.mode, 'overhead')
  eq(exported.utilities.gas.mode, 'propane')

  // No-address fallback opens immediately on 2.0-acre study lot without blocking
  const studyStudio = studioStateMod.createStudioState()
  studyStudio.hydrateFromIntentProject({
    ok: true,
    has_address: false,
    locks_status: 'draft',
    mapbox_token: null,
    site_plan: null,
    house_detail: { name: 'Unaddressed Study House', footprint_ft: [[0, 0], [40, 0], [40, 50], [0, 50]] },
  })
  const snap = studyStudio.getUiSnapshot()
  eq([snap.hasAddress, snap.originSynthetic, Math.round(snap.acreage * 100) / 100], [false, true, 2.0])
  studio.destroy()
  studyStudio.destroy()
})

// ============================================================================
// (b) ORIGIN.json has the day (2026-12-22) and the five upstream SHA-256 hashes
// ============================================================================

test('(b) ORIGIN.json: records copied_on_utc 2026-12-22 and all five source SHA-256 hashes with existing destination files', () => {
  const originPath = path.join(ROOT, 'src/lib/site-editor/ORIGIN.json')
  ok(fs.existsSync(originPath), 'ORIGIN.json exists')
  const origin = JSON.parse(fs.readFileSync(originPath, 'utf8'))
  eq(origin.copied_on_utc, '2026-12-22')

  const expectedHashes = {
    'static/app_state.js': '9e49de341a0cf38a71d345fdf25da6211b92ae141f28c25eef147cc295b4e360',
    'static/site_map.js': 'a5b14cca3d2d780176f009431559bb03c0ec747341229f9eaf618f871cab3437',
    'static/site_civil.js': '0f58ce15684e1ce78b5e6268eb344cc8119d3e029f762ca13e4d09ffa1860185',
    'static/styles.css': '4311df46f046441a522fdb12013f66c9d93f5b149f67f52180634f17d48b7ca6',
    'static/index.html': '54af3a0d8edb2d0352a38280c39ded237fd588235c9c20f13c9a25c89dc5d410',
  }

  const keys = Object.keys(origin.source_files || {}).sort()
  eq(keys, Object.keys(expectedHashes).sort())
  for (const [srcFile, sha] of Object.entries(expectedHashes)) {
    const entry = origin.source_files[srcFile]
    ok(entry, `missing entry for ${srcFile}`)
    eq(entry.sha256, sha)
    ok(Number(entry.bytes) > 100000, `expected positive byte count for ${srcFile}`)
    ok(fs.existsSync(path.join(ROOT, entry.copied_into)), `destination file exists: ${entry.copied_into}`)
  }
})

// ============================================================================
// (c) Release 1 controls present & ZERO of the 17 public gates in the copy
// ============================================================================

test('(c) Release 1 controls & 17-gate audit: dock/editor offer all Release 1 tools, hide Release 2 tools, and contain none of the 17 gates', () => {
  const studio = studioStateMod.createStudioState()
  studio.hydrateFromIntentProject({
    ok: true,
    has_address: false,
    locks_status: 'draft',
    mapbox_token: null,
    site_plan: null,
    house_detail: { name: 'Concept A' },
  })
  studio.setWaterMode('well')
  studio.setSewerMode('septic')
  studio.setElectricalMode('overhead')
  studio.setGasMode('propane')

  const snap = studio.getUiSnapshot()
  const dockHtml = renderToStaticMarkup(
    RealReact.createElement(SiteCivilDock, { studio, snapshot: snap, civil: null }),
  )
  const mapHtml = renderToStaticMarkup(
    RealReact.createElement(SiteMapCanvas, { studio, snapshot: snap, studyBanner: null }),
  )

  // Verify every Release 1 capability is rendered
  const requiredControls = [
    'data-testid="house-rotation-slider"',
    'data-testid="house-east-input"',
    'data-testid="house-north-input"',
    'data-testid="ffe-datum-input"',
    'data-testid="setback-front-input"',
    'data-testid="setback-side-input"',
    'data-testid="setback-rear-input"',
    'data-testid="road-edge-select"',
    'data-testid="road-label-input"',
    'data-testid="driveway-enabled-toggle"',
    'data-testid="driveway-width-input"',
    'data-testid="driveway-bend-mode-btn"',
    'data-testid="water-mode-street"',
    'data-testid="water-mode-well"',
    '100-ft sanitary radius ring',
    'data-testid="sewer-mode-street"',
    'data-testid="sewer-mode-septic"',
    'data-testid="septic-area-input"',
    'data-testid="electrical-mode-underground"',
    'data-testid="electrical-mode-overhead"',
    'data-testid="power-draw-btn"',
    'data-testid="power-add-bend-btn"',
    'data-testid="gas-mode-street"',
    'data-testid="gas-mode-propane"',
    'data-testid="gas-mode-off"',
    'data-testid="stamp-study-lot-btn"',
  ]
  for (const needle of requiredControls) {
    ok(dockHtml.includes(needle), `Release 1 control missing in SiteCivilDock: ${needle}`)
  }
  ok(mapHtml.includes('data-testid="site-study-lot-banner"'), 'No-address study lot sentence renders without blocking form')
  ok(mapHtml.includes('data-testid="site-pick-road-btn"'), 'Pick Road Side on Map button renders')

  // Verify Release 2 controls are NOT shown
  const excludedRelease2Labels = [
    'Hammerhead',
    'Full Circle Loop',
    'Road Ditch Culvert',
    'Ranch Entry Gate',
    'Detached Steel Shop',
    'Pool &amp; Deck',
    'Tree Clearing',
    'Retaining Wall',
    'Perimeter Fencing',
  ]
  for (const r2 of excludedRelease2Labels) {
    eq(dockHtml.includes(r2) || mapHtml.includes(r2), false, `Release 2 control leaked into R1 UI: ${r2}`)
  }

  // Scan every file of the owned copy for all 17 gates of SPEC.md section 1.3
  const copyDirs = [
    path.join(ROOT, 'src/lib/site-editor'),
    path.join(ROOT, 'src/components/canvas/site-editor'),
  ]
  const copyFiles = []
  for (const dir of copyDirs) {
    for (const entry of fs.readdirSync(dir)) {
      const full = path.join(dir, entry)
      if (fs.statSync(full).isFile()) copyFiles.push(full)
    }
  }
  ok(copyFiles.length >= 10, `expected >= 10 files in owned copy, found ${copyFiles.length}`)

  // Every one of the 17 gates from SPEC.md §1.3 (DOM IDs, functions, endpoints & gate copy)
  const FORBIDDEN_GATES = [
    { gate: 1, token: 'updateMobileActivePlanPill' },
    { gate: 1, token: 'openSheet("catalog")' },
    { gate: 2, token: 'resetSession' },
    { gate: 2, token: 'New / Reset' },
    { gate: 3, token: 'session-modal' },
    { gate: 3, token: 'openLoadSessionModal' },
    { gate: 3, token: 'Load ID' },
    { gate: 4, token: 'account-vault-modal' },
    { gate: 4, token: 'openAccountGate' },
    { gate: 4, token: 'bindAccountAndVaultUI' },
    { gate: 4, token: 'Sign In / My Projects' },
    { gate: 5, token: 'Save & Share' },
    { gate: 5, token: '/api/session/save' },
    { gate: 6, token: '2D Floor Plan' },
    { gate: 6, token: 'AI & Budget' },
    { gate: 6, token: 'switchStage' },
    { gate: 7, token: 'Pick Your Lot' },
    { gate: 7, token: 'Choose a Barnhaus Home Plan' },
    { gate: 7, token: 'Budget & Site Plan PDF' },
    { gate: 7, token: 'data-guide-step' },
    { gate: 8, token: 'checkAutoDraft' },
    { gate: 8, token: 'saveAutoDraft' },
    { gate: 8, token: 'Resume your recent unsaved layout' },
    { gate: 9, token: 'Barnhaus Plan Catalog' },
    { gate: 9, token: 'renderCatalogList' },
    { gate: 9, token: '/api/catalog' },
    { gate: 10, token: 'find-property-card' },
    { gate: 10, token: 'floating-geocoder' },
    { gate: 10, token: 'Find Your Property' },
    { gate: 10, token: 'Try a 2 Ac Sample Lot' },
    { gate: 11, token: 'Browse All 55 Plans' },
    { gate: 12, token: 'openPropertyWizard' },
    { gate: 12, token: 'bindPropertyWizardUI' },
    { gate: 12, token: 'Select Your Utilities & Site Setup' },
    { gate: 12, token: 'Generate My Site Plan' },
    { gate: 13, token: 'Review Your Budget' },
    { gate: 13, token: 'Next: Budget & PDF' },
    { gate: 13, token: 'BarnhausArchitect' },
    { gate: 14, token: 'architect-drawer' },
    { gate: 14, token: '/api/architect' },
    { gate: 15, token: 'btn-open-masterplan-render' },
    { gate: 15, token: 'Preliminary Site Plan Sheet' },
    { gate: 16, token: 'Unlock Your Barnhaus Project Vault' },
    { gate: 16, token: 'sms_consent' },
    { gate: 17, token: 'openFeasibilityReview' },
    { gate: 17, token: 'Feasibility & Pricing Review' },
    { gate: 17, token: 'bindPermitRoadmapUI' },
    { gate: 17, token: 'openPermitRoadmapModal' },
  ]

  const hits = []
  for (const file of copyFiles) {
    const content = fs.readFileSync(file, 'utf8')
    const rel = path.relative(ROOT, file)
    for (const item of FORBIDDEN_GATES) {
      if (content.includes(item.token)) {
        hits.push(`Gate #${item.gate} (${item.token}) found in ${rel}`)
      }
    }
  }
  eq(hits, [])
  studio.destroy()
})

// ============================================================================
// (d) Route GET & PUT proxy to engine stand-in + exact Site Info auth parity
// ============================================================================

test('(d) site-editor route: refuses identically to Site Info card (400/401/403/404) and proxies GET/PUT + 423 room_frozen + snapshotMatrix', async () => {
  await withEngineStandIn(
    (req) => {
      if (req.method === 'GET' && req.url === '/api/site-editor?project_id=p1') {
        return {
          status: 200,
          json: {
            ok: true,
            has_address: true,
            locks_status: 'draft',
            mapbox_token: 'pk.synthetic_test_only_token_00000000000000',
            parcel_pull: { schema: 'site-parcel-pull/1', source: 'realie' },
            topo: { center: { east_ft: 0, north_ft: 0, elevation_ft: 1007.37 }, contours: [] },
            house_detail: { name: 'Campfire Concept' },
            site_plan: makeBaseSitePlanV1(),
          },
        }
      }
      if (req.method === 'POST' && req.url === '/api/site-editor?project_id=p1') {
        if (req.body?.sitePlan?.__simulateFrozen) {
          return {
            status: 423,
            json: { ok: false, code: 'room_frozen', error: 'SITE sheet is frozen' },
          }
        }
        return {
          status: 200,
          json: {
            ok: true,
            version: 'v2',
            room: makeSiteRoomEntry(2, {
              editableSpec: {
                ...makeSiteRoomEntry(2).editableSpec,
                setback_front_ft: { ...makeSiteRoomEntry(2).editableSpec.setback_front_ft, value: req.body.sitePlan.setbacks.front_ft },
                driveway_width_ft: { ...makeSiteRoomEntry(2).editableSpec.driveway_width_ft, value: req.body.sitePlan.driveway.width_ft },
              },
            }),
            checks: { ok: true, items: [] },
          },
        }
      }
      return { status: 404, json: { ok: false, error: 'unexpected route ' + req.url } }
    },
    async ({ requests }) => {
      // 1. Invalid project id -> 400 matching site-info
      await withProjectDb(USER_MITCH, async () => {
        const badId = 'bad..id'
        const seRes = await getSiteEditor(new Request('http://test.local/api/projects/bad..id/site-editor'), {
          params: Promise.resolve({ id: badId }),
        })
        const siRes = await getSiteInfo(new Request('http://test.local/api/projects/bad..id/site-info'), {
          params: Promise.resolve({ id: badId }),
        })
        eq([seRes.status, siRes.status, requests.length], [400, 400, 0])
      })

      // 2. Unauthenticated -> 401 matching site-info
      await withProjectDb(null, async () => {
        const seGet = await getSiteEditor(new Request('http://test.local/api/projects/p1/site-editor'), {
          params: Promise.resolve({ id: 'p1' }),
        })
        const siPut = await putSiteInfo(
          new Request('http://test.local/api/projects/p1/site-info', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ street: '1 Main', city: 'Boerne', state: 'TX', zip: '78006' }),
          }),
          { params: Promise.resolve({ id: 'p1' }) },
        )
        eq([seGet.status, siPut.status, requests.length], [401, 401, 0])
      })

      // 3. Unknown project -> 404 matching site-info
      await withProjectDb(USER_MITCH, async () => {
        const se404 = await getSiteEditor(new Request('http://test.local/api/projects/p-missing/site-editor'), {
          params: Promise.resolve({ id: 'p-missing' }),
        })
        const si404 = await getSiteInfo(new Request('http://test.local/api/projects/p-missing/site-info'), {
          params: Promise.resolve({ id: 'p-missing' }),
        })
        eq([se404.status, si404.status, requests.length], [404, 404, 0])
      })

      // 4. Signed-in stranger (neither creator nor approver) -> 403 matching site-info
      await withProjectDb(USER_STRANGER, async () => {
        const se403 = await getSiteEditor(new Request('http://test.local/api/projects/p1/site-editor'), {
          params: Promise.resolve({ id: 'p1' }),
        })
        const sePut403 = await putSiteEditor(
          new Request('http://test.local/api/projects/p1/site-editor', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sitePlan: makeBaseSitePlanV1() }),
          }),
          { params: Promise.resolve({ id: 'p1' }) },
        )
        const si403 = await getSiteInfo(new Request('http://test.local/api/projects/p1/site-info'), {
          params: Promise.resolve({ id: 'p1' }),
        })
        eq([se403.status, sePut403.status, si403.status, requests.length], [403, 403, 403, 0])
      })

      // 5. Authorized designer GET + PUT -> proxies project_id + x-canvas-secret to engine stand-in & snapshots matrix
      await withProjectDb(USER_MITCH, async () => {
        const getRes = await getSiteEditor(new Request('http://test.local/api/projects/p1/site-editor'), {
          params: Promise.resolve({ id: 'p1' }),
        })
        const getJson = await getRes.json()
        eq([getRes.status, getJson.ok, getJson.has_address, requests.length], [200, true, true, 1])
        eq([requests[0].method, requests[0].url, requests[0].headers['x-canvas-secret']], [
          'GET',
          '/api/site-editor?project_id=p1',
          'test-standin-secret',
        ])

        const updatedPlan = makeBaseSitePlanV1()
        updatedPlan.schema = 'site-plan-canvas/2'
        updatedPlan.setbacks.front_ft = 35
        updatedPlan.driveway.width_ft = 18

        const putRes = await putSiteEditor(
          new Request('http://test.local/api/projects/p1/site-editor', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sitePlan: updatedPlan }),
          }),
          { params: Promise.resolve({ id: 'p1' }) },
        )
        const putJson = await putRes.json()
        eq([putRes.status, putJson.ok, putJson.version, putJson.room.roomVersion], [200, true, 'v2', 'v2'])
        eq([requests[1].method, requests[1].url, requests[1].body.sitePlan.setbacks.front_ft], [
          'POST',
          '/api/site-editor?project_id=p1',
          35,
        ])
        eq(globalThis.__codieMatrixSnapshots, ['p1'])

        // 6. 423 room_frozen refusal forwards status + code without snapshotting matrix again
        const frozenPlan = { ...updatedPlan, __simulateFrozen: true }
        const lockRes = await putSiteEditor(
          new Request('http://test.local/api/projects/p1/site-editor', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sitePlan: frozenPlan }),
          }),
          { params: Promise.resolve({ id: 'p1' }) },
        )
        const lockJson = await lockRes.json()
        eq([lockRes.status, lockJson.ok, lockJson.code], [423, false, 'room_frozen'])
        eq(globalThis.__codieMatrixSnapshots, ['p1'])
      })
    },
  )
})

// ============================================================================
// (e) Zero static or runtime traffic to /api/session/save, 8795, or website tool
// ============================================================================

test('(e) website isolation: zero static references and zero runtime requests to /api/session/save, port 8795, or site.barnhaussteelbuilders.com', async () => {
  const auditedPaths = [
    path.join(ROOT, 'src/lib/site-editor'),
    path.join(ROOT, 'src/components/canvas/site-editor'),
    path.join(ROOT, 'src/app/api/projects/[id]/site-editor'),
    path.join(ROOT, 'src/lib/canvas/engine.ts'),
    path.join(ROOT, 'src/components/canvas/live/CanvasStudio.tsx'),
    path.join(ROOT, 'src/components/site-info-card.tsx'),
  ]
  const forbiddenTargets = ['/api/session/save', '8795', 'site.barnhaussteelbuilders.com']
  const found = []

  const walk = (p) => {
    const stat = fs.statSync(p)
    if (stat.isDirectory()) {
      for (const child of fs.readdirSync(p)) walk(path.join(p, child))
    } else {
      const txt = fs.readFileSync(p, 'utf8')
      for (const bad of forbiddenTargets) {
        if (txt.includes(bad)) found.push(`${bad} in ${path.relative(ROOT, p)}`)
      }
    }
  }
  auditedPaths.forEach(walk)
  eq(found, [])

  // Runtime fetch audit across SiteEditorModal load -> edits -> save
  const seenUrls = []
  const origFetch = globalThis.fetch
  const driver = { states: [], refs: [], effectDeps: [], pendingEffects: [], stateIdx: 0, refIdx: 0, effectIdx: 0 }
  globalThis.__seHookDriver = driver

  let savedCallbackPayload = null
  let closedCount = 0
  try {
    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.url
      seenUrls.push({ url, method: init?.method || 'GET' })
      for (const bad of forbiddenTargets) {
        if (url.includes(bad)) throw new Error(`Forbidden request target: ${url}`)
      }
      if (url === '/api/projects/p1/site-editor' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            ok: true,
            has_address: true,
            locks_status: 'draft',
            mapbox_token: null,
            site_plan: makeBaseSitePlanV1(),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (url === '/api/projects/p1/site-editor' && init?.method === 'PUT') {
        return new Response(
          JSON.stringify({
            ok: true,
            version: 'v2',
            room: makeSiteRoomEntry(2),
            checks: { ok: true },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      throw new Error(`Unexpected fetch URL: ${url}`)
    }

    const renderModal = () => {
      driver.stateIdx = 0
      driver.cbIdx = 0
      driver.refIdx = 0
      driver.effectIdx = 0
      driver.pendingEffects = []
      return SiteEditorModal({
        projectId: 'p1',
        projectLabel: 'Campfire Ranch',
        roomLocked: false,
        onClose: () => { closedCount++ },
        onSaved: (res) => { savedCallbackPayload = res },
      })
    }
    const flush = () => {
      for (const eff of driver.pendingEffects.splice(0)) eff.fn()
    }

    renderModal()
    flush()
    await new Promise((r) => setTimeout(r, 15))
    const loadedTree = renderModal()
    flush()
    const loadedHtml = renderToStaticMarkup(loadedTree)
    ok(loadedHtml.includes('Save &amp; Redraw A100.2'), 'modal renders Save & Redraw A100.2 after bootstrap')
    ok(loadedHtml.includes('Revert Unsaved Edits'), 'modal renders Revert Unsaved Edits')

    // Locate Save & Redraw A100.2 button in element tree and trigger save
    const findByTestId = (node, id) => {
      if (!node || typeof node !== 'object') return null
      if (Array.isArray(node)) {
        for (const c of node) {
          const hit = findByTestId(c, id)
          if (hit) return hit
        }
        return null
      }
      if (node.props?.['data-testid'] === id) return node
      return findByTestId(node.props?.children, id)
    }

    const saveBtn = findByTestId(loadedTree, 'site-editor-save')
    ok(saveBtn && typeof saveBtn.props.onClick === 'function', 'found Save & Redraw A100.2 button handler')
    saveBtn.props.onClick()
    await new Promise((r) => setTimeout(r, 15))

    const savedTree = renderModal()
    const closeBtn = findByTestId(savedTree, 'site-editor-close')
    ok(closeBtn && typeof closeBtn.props.onClick === 'function', 'found Close button handler')
    closeBtn.props.onClick()

    eq(seenUrls, [
      { url: '/api/projects/p1/site-editor', method: 'GET' },
      { url: '/api/projects/p1/site-editor', method: 'PUT' },
    ])
    eq([closedCount, savedCallbackPayload?.version], [1, 'v2'])
  } finally {
    delete globalThis.__seHookDriver
    globalThis.fetch = origFetch
  }
})

// ============================================================================
// (f) After a save, CanvasStudio asks for the new version's picture & updates inspector
// ============================================================================

test('(f) instant version & inspector update: after saving, CanvasStudio requests the new version picture named by the engine and updates SITE inspector fields in place', async () => {
  // 1. Direct unit check on roomSheetSrc for both versioned filenames and unversioned filenames
  eq(
    roomSheetSrc({
      sheetFile: 'projects/p1/sheets/SITE_v2/prelock_p1_SITE_sheet_v2.png',
      roomVersion: 'v2',
    }),
    '/api/canvas/sheets/projects/p1/sheets/SITE_v2/prelock_p1_SITE_sheet_v2.png',
  )
  eq(
    roomSheetSrc({
      sheetFile: 'projects/p1/sheets/CONCEPT/concept_sheet.png',
      roomVersion: 'v4',
    }),
    '/api/canvas/sheets/projects/p1/sheets/CONCEPT/concept_sheet.png?v=v4',
  )

  // 1b. Direct unit check on mergeSavedSiteRoom fallback spec sync
  const fallbackMerged = mergeSavedSiteRoom(makeSiteRoomEntry(1), {
    version: 'v2',
    sitePlan: { ...makeBaseSitePlanV1(), setbacks: { front_ft: 40, side_ft: 16, rear_ft: 28 } },
  })
  eq([fallbackMerged.roomVersion, fallbackMerged.editableSpec.setback_front_ft.value], ['v2', 40])

  // 2. SiteInfoCard deep-link check
  const cardHtml = renderToStaticMarkup(
    RealReact.createElement(SiteInfoCard, {
      projectId: 'p1',
      initial: {
        project_id: 'p1',
        address: { street: '', city: '', state: '', zip: '', formatted: '', updated_at: null, updated_by: null },
        survey: null,
        sketch: null,
      },
    }),
  )
  ok(cardHtml.includes('href="/projects/p1/canvas?room=SITE&amp;edit=1"'), 'SiteInfoCard links directly to SITE editor')

  // 3. Full CanvasStudio mount on SITE (v1) -> open editor -> save -> immediate v2 image src & updated inspector
  const memStore = new Map()
  const fakeSessionStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)) },
    removeItem: (k) => { memStore.delete(k) },
  }
  writeCanvasPlace(fakeSessionStorage, 'p1', { mode: 'rooms', room: 'SITE' })

  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const origFetch = globalThis.fetch

  const driver = { states: [], refs: [], effectDeps: [], pendingEffects: [], stateIdx: 0, refIdx: 0, effectIdx: 0 }
  const cleanups = []
  globalThis.__seHookDriver = driver

  const renderStudio = () => {
    driver.stateIdx = 0
      driver.cbIdx = 0
    driver.refIdx = 0
    driver.effectIdx = 0
    driver.pendingEffects = []
    return CanvasStudio({
      projectId: 'p1',
      projectLabel: 'Campfire Ranch',
      knownRoomIds: ['SITE', '106'],
    })
  }
  const flushEffects = () => {
    for (const eff of driver.pendingEffects.splice(0)) {
      const c = eff.fn()
      if (typeof c === 'function') cleanups.push(c)
    }
  }

  const findByTestId = (node, id) => {
    if (!node || typeof node !== 'object') return null
    if (Array.isArray(node)) {
      for (const c of node) {
        const hit = findByTestId(c, id)
        if (hit) return hit
      }
      return null
    }
    if (node.type && typeof node.type === 'function') {
      return findByTestId(node.type(node.props), id)
    }
    if (node.props?.['data-testid'] === id) return node
    return findByTestId(node.props?.children, id)
  }

  try {
    globalThis.window = {
      location: { search: '?room=SITE', pathname: '/projects/p1/canvas', hash: '', protocol: 'https:' },
      history: { replaceState() {} },
      addEventListener() {},
      removeEventListener() {},
    }
    globalThis.document = { cookie: '', addEventListener() {}, removeEventListener() {}, getElementById() { return null } }
    globalThis.sessionStorage = fakeSessionStorage
    globalThis.fetch = async (url) => {
      const u = String(url)
      if (u.startsWith('/api/canvas/state')) {
        return new Response(
          JSON.stringify({
            project_id: 'p1',
            defaultRoomId: 'SITE',
            rooms: [makeSiteRoomEntry(1)],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (u.startsWith('/api/canvas/drawing-contract')) {
        return new Response(
          JSON.stringify({ ok: true, source: 'engine', contract: { stages: [], engines: [], rooms: {} } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    }

    renderStudio()
    flushEffects()
    await new Promise((r) => setTimeout(r, 20))
    let tree = renderStudio()
    flushEffects()
    tree = renderStudio()
    const htmlBefore = renderToStaticMarkup(tree)

    // Before save: shows v1 sheet URL, "Edit Site Plan on Map" button, and all 11 SITE inspector fields
    ok(
      htmlBefore.includes('src="/api/canvas/sheets/projects/p1/sheets/SITE_v1/prelock_p1_SITE_sheet_v1.png"'),
      'before save: asks for SITE_v1 picture',
    )
    ok(htmlBefore.includes('data-testid="open-site-editor-btn"'), 'stage header shows Edit Site Plan on Map on SITE')
    ok(htmlBefore.includes('data-testid="inspector-open-site-editor-btn"'), 'inspector shows Edit Site Plan on Map on SITE')
    for (const fieldKey of [
      'setback_front_ft',
      'setback_side_ft',
      'setback_rear_ft',
      'house_east_ft',
      'house_north_ft',
      'house_rotation_deg',
      'ffe_datum_ft',
      'driveway_width_ft',
      'driveway_approach',
      'survey_on_file',
      'septic_area_sf',
    ]) {
      ok(htmlBefore.includes(`id="spec-row-${fieldKey}"`), `SITE inspector preserves field ${fieldKey}`)
    }

    // Click "Edit Site Plan on Map" -> opens SiteEditorModal without any gate
    const openBtn = findByTestId(tree, 'open-site-editor-btn')
    ok(openBtn, 'found open-site-editor-btn')
    openBtn.props.onClick()
    const treeWithModal = renderStudio()

    // Find SiteEditorModal element in tree and invoke its onSaved + onClose as PUT /site-editor completes
    const findComponent = (node, fnComp) => {
      if (!node || typeof node !== 'object') return null
      if (Array.isArray(node)) {
        for (const c of node) {
          const hit = findComponent(c, fnComp)
          if (hit) return hit
        }
        return null
      }
      if (node.type === fnComp) return node
      return findComponent(node.props?.children, fnComp)
    }
    const modalNode = findComponent(treeWithModal, SiteEditorModal)
    ok(modalNode, 'SiteEditorModal mounted when Edit Site Plan on Map clicked')

    const newRoomV2 = makeSiteRoomEntry(2, {
      sheetFile: 'projects/p1/sheets/SITE_v2/prelock_p1_SITE_sheet_v2.png',
      roomVersion: 'v2',
      editableSpec: {
        ...makeSiteRoomEntry(2).editableSpec,
        setback_front_ft: { ...makeSiteRoomEntry(2).editableSpec.setback_front_ft, value: 38 },
        driveway_width_ft: { ...makeSiteRoomEntry(2).editableSpec.driveway_width_ft, value: 20 },
        septic_area_sf: { ...makeSiteRoomEntry(2).editableSpec.septic_area_sf, value: 3400 },
      },
    })
    modalNode.props.onSaved({
      version: 'v2',
      room: newRoomV2,
      checks: { ok: true },
      sitePlan: makeBaseSitePlanV1(),
    })
    modalNode.props.onClose()

    // Re-render without refreshing the page: activeRoom & SpecControls draft update immediately
    let treeAfter = renderStudio()
    flushEffects()
    treeAfter = renderStudio()
    const htmlAfter = renderToStaticMarkup(treeAfter)

    ok(
      htmlAfter.includes('src="/api/canvas/sheets/projects/p1/sheets/SITE_v2/prelock_p1_SITE_sheet_v2.png"'),
      'after save: CanvasStudio asks immediately for the new SITE_v2 picture named by the engine',
    )
    eq(
      htmlAfter.includes('src="/api/canvas/sheets/projects/p1/sheets/SITE_v1/prelock_p1_SITE_sheet_v1.png"'),
      false,
      'after save: old SITE_v1 picture is never requested',
    )
    ok(htmlAfter.includes('>v2<'), 'version pill shows v2 immediately')
    ok(htmlAfter.includes('value="38"'), 'inspector setback_front_ft updated immediately to 38 without page refresh')
    ok(htmlAfter.includes('value="20"'), 'inspector driveway_width_ft updated immediately to 20 without page refresh')
    ok(htmlAfter.includes('value="3400"'), 'inspector septic_area_sf updated immediately to 3400 without page refresh')
  } finally {
    for (const c of cleanups) {
      try { c() } catch {}
    }
    delete globalThis.__seHookDriver
    globalThis.window = origWindow
    globalThis.document = origDocument
    globalThis.sessionStorage = origSessionStorage
    globalThis.fetch = origFetch
  }
})

// ============================================================================
// siteedit1fix1 Row 1: exportToIntentSitePlan() sends null (not []) for disabled polygons
// ============================================================================

test('(fix1-row1) exportToIntentSitePlan exports null for septic.polygon_ft when sewer is off/street and null for disabled structures polygons', () => {
  const studio = studioStateMod.createStudioState()
  studio.hydrateFromIntentProject({
    ok: true,
    has_address: true,
    locks_status: 'draft',
    mapbox_token: null,
    site_plan: makeBaseSitePlanV1(),
  })
  studio.setSewerMode('off')
  const expOff = studio.exportToIntentSitePlan()
  eq(expOff.utilities.septic.enabled, false, 'septic disabled when sewer=off')
  eq(expOff.utilities.septic.polygon_ft, null, 'septic.polygon_ft must be null when sewer=off')
  eq(expOff.structures.shop.polygon_ft, null, 'disabled shop.polygon_ft must be null')
  eq(expOff.structures.pool.polygon_ft, null, 'disabled pool.polygon_ft must be null')
  eq(expOff.structures.pool.deck_polygon_ft, null, 'disabled pool.deck_polygon_ft must be null')

  studio.setSewerMode('street')
  const expStreet = studio.exportToIntentSitePlan()
  eq(expStreet.utilities.septic.enabled, false, 'septic disabled when sewer=street')
  eq(expStreet.utilities.septic.polygon_ft, null, 'septic.polygon_ft must be null when sewer=street')

  studio.setSewerMode('septic')
  studio.civil.septic.lngLat = studioStateMod.projectFtToLngLat([45, -45], studio.originLatLng)
  const expSeptic = studio.exportToIntentSitePlan()
  eq(expSeptic.utilities.septic.enabled, true, 'septic enabled when sewer=septic')
  ok(Array.isArray(expSeptic.utilities.septic.polygon_ft) && expSeptic.utilities.septic.polygon_ft.length === 4, 'septic.polygon_ft is 4-pt polygon when active')
})

// ============================================================================
// siteedit1fix1 Row 3: mapbox container fills editor even when mapbox-gl.css sets .mapboxgl-map { position: relative }
// ============================================================================

test("(fix1-row3) SiteMapCanvas and site-editor.css pin .mapboxgl-map to absolute full-viewport dimensions", () => {
  const cssTxt = fs.readFileSync(path.resolve(ROOT, "src/components/canvas/site-editor/site-editor.css"), "utf8")
  const canvasTsx = fs.readFileSync(path.resolve(ROOT, "src/components/canvas/site-editor/SiteMapCanvas.tsx"), "utf8")
  ok(
    /\.intent-site-editor\s+\.mapboxgl-map\s*\{[^}]*position:\s*absolute[^}]*width:\s*100%[^}]*height:\s*100%/s.test(cssTxt),
    "site-editor.css explicitly forces .intent-site-editor .mapboxgl-map to position: absolute; width: 100%; height: 100%",
  )
  ok(
    /ref=\{mapboxRef\}[^>]*className="[^"]*\bw-full\b[^"]*\bh-full\b/.test(canvasTsx),
    "SiteMapCanvas mapboxRef container carries w-full h-full",
  )
})

// ============================================================================
// siteedit1fix1 Row 4: Mapbox HTTP 401/403 or style load failure falls back to CAD Grid with one sentence
// ============================================================================

test("(fix1-row4) site_map falls back to CAD Grid with one-sentence notice when Mapbox refuses token (401/403) or fails to load style", async () => {
  const { createSiteMap } = await import("@/lib/site-editor/site_map.js")
  const { SiteMapCanvas } = await import("@/components/canvas/site-editor/SiteMapCanvas")

  const origWin = globalThis.window
  const origDoc = globalThis.document

  const makeEl = () => {
    const classes = new Set(["hidden"])
    return {
      width: 900,
      height: 620,
      style: {},
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 620 }),
      getContext: () => new Proxy({
        measureText: () => ({ width: 40 }),
      }, {
        get(target, prop) {
          if (prop in target) return target[prop]
          return () => {}
        },
        set(target, prop, val) {
          target[prop] = val
          return true
        },
      }),
      addEventListener() {},
      removeEventListener() {},
    }
  }

  let mapErrorHandlers = []
  class FakeMap {
    constructor() {
      this._handlers = {}
    }
    on(evt, fn) {
      this._handlers[evt] = this._handlers[evt] || []
      this._handlers[evt].push(fn)
      if (evt === "error") mapErrorHandlers.push(fn)
    }
    resize() {}
    remove() {}
  }

  try {
    globalThis.window = {
      devicePixelRatio: 1,
      mapboxgl: { accessToken: "", Map: FakeMap },
      addEventListener() {},
      removeEventListener() {},
    }
    globalThis.document = {
      querySelector: () => ({}),
      createElement: () => ({ style: {}, dataset: {} }),
      head: { appendChild() {} },
    }

    const studio = studioStateMod.createStudioState()
    studio.hydrateFromIntentProject({
      ok: true,
      has_address: true,
      locks_status: "draft",
      mapbox_token: "pk.made_up_mapbox_token_that_gets_403_refused_by_service",
      site_plan: makeBaseSitePlanV1(),
    })
    eq(studio.viewMode, "satellite", "starts in satellite mode when address + pk.* token exist")

    const mapboxEl = makeEl()
    const canvasEl = makeEl()
    canvasEl.classList.remove("hidden")
    const viewportEl = makeEl()

    mapErrorHandlers = []
    const sm = createSiteMap(studio, {
      viewportEl,
      mapboxContainerEl: mapboxEl,
      localCanvasEl: canvasEl,
      overlayEl: makeEl(),
    })
    sm.mount()
    await new Promise((r) => setTimeout(r, 20))

    ok(mapErrorHandlers.length >= 1, "Mapbox error listener attached")
    // Simulate Mapbox HTTP 403 Forbidden on v4/mapbox.satellite.json (message has no "access token" or "unauthorized")
    mapErrorHandlers[0]({ error: { status: 403, message: "Forbidden" } })

    eq(studio.viewMode, "cad", "switches viewMode to cad on HTTP 403")
    eq(sm.isLocalFallback, true, "enables local CAD Grid fallback on HTTP 403")
    eq(mapboxEl.classList.contains("hidden"), true, "hides mapbox container so screen is never black")
    eq(canvasEl.classList.contains("hidden"), false, "shows CAD grid canvas")

    const snap = studio.getUiSnapshot()
    ok(typeof snap.mapFallbackNotice === "string" && snap.mapFallbackNotice.length > 15, "sets one-sentence fallback notice on snapshot")
    const html = renderToStaticMarkup(
      RealReact.createElement(SiteMapCanvas, { studio, snapshot: snap, studyBanner: null }),
    )
    ok(html.includes("site-map-fallback-banner") && html.includes(snap.mapFallbackNotice), "SiteMapCanvas renders the one-sentence fallback banner")

    sm.destroy()
  } finally {
    globalThis.window = origWin
    globalThis.document = origDoc
  }
})

// ============================================================================
// siteedit1fix1 Row 6: single-handle driveway bend (driveway-curve-mid) persists on re-open
// ============================================================================

test("(fix1-row6) bending driveway with its single curve handle exports and re-hydrates identically on re-open", async () => {
  const { createSiteMap } = await import("@/lib/site-editor/site_map.js")
  const { createSiteCivil } = await import("@/lib/site-editor/site_civil.js")

  const makeDom = () => {
    const el = {
      width: 900, height: 620, style: {},
      classList: { add() {}, remove() {}, contains: () => false },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 620 }),
      getContext: () => new Proxy({ measureText: () => ({ width: 40 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true }),
      addEventListener() {}, removeEventListener() {}, appendChild() {},
      set innerHTML(_) {},
    }
    return { viewportEl: el, mapboxContainerEl: el, localCanvasEl: el, overlayEl: el }
  }

  const origWin = globalThis.window
  const origDoc = globalThis.document
  globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} }
  globalThis.document = {
    createElement: () => ({
      style: {}, dataset: {},
      classList: { add() {}, remove() {}, contains: () => false },
      addEventListener() {}, removeEventListener() {}, appendChild() {}, remove() {},
    }),
  }
  try {
  // Session 1: open editor, drag single driveway curve handle to (-32, -85), export
  const s1 = studioStateMod.createStudioState()
  s1.hydrateFromIntentProject({
    ok: true,
    has_address: true,
    locks_status: "draft",
    mapbox_token: null,
    site_plan: makeBaseSitePlanV1(),
  })
  const dom1 = makeDom()
  const m1 = createSiteMap(s1, dom1)
  const c1 = createSiteCivil(s1, m1, dom1)
  m1.attachCivil(c1)
  m1.mount()
  c1.mount()

  const bentMidFt = [-32.0, -85.0]
  const bentMidLL = studioStateMod.projectFtToLngLat(bentMidFt, s1.originLatLng)
  c1.curveMidPt = bentMidLL
  c1._customCurve = true
  if (s1.civil.driveway) {
    s1.civil.driveway.curveMidLngLat = bentMidLL.slice()
    s1.civil.driveway.customCurve = true
  }
  c1.recalculateCivilGeometry()

  const savedPlan = s1.exportToIntentSitePlan()
  eq(savedPlan.driveway.waypoints_ft, [], "single-handle curve keeps waypoints_ft empty")
  ok(Array.isArray(savedPlan.driveway.centerline_ft) && savedPlan.driveway.centerline_ft.length === 19, "exports 19-point Bezier centerline_ft")
  const savedMidFt = savedPlan.driveway.centerline_ft[9]
  ok(Math.hypot(savedMidFt[0] - bentMidFt[0], savedMidFt[1] - bentMidFt[1]) < 0.05, `saved midpoint ${savedMidFt} matches dragged handle ${bentMidFt}`)

  c1.destroy()
  m1.destroy()

  // Session 2: re-open editor from saved site_plan (as returned by GET /api/site-editor)
  const s2 = studioStateMod.createStudioState()
  s2.hydrateFromIntentProject({
    ok: true,
    has_address: true,
    locks_status: "draft",
    mapbox_token: null,
    site_plan: savedPlan,
  })
  const dom2 = makeDom()
  const m2 = createSiteMap(s2, dom2)
  const c2 = createSiteCivil(s2, m2, dom2)
  m2.attachCivil(c2)
  m2.mount()
  c2.mount()

  const reopenedPlan = s2.exportToIntentSitePlan()
  ok(Array.isArray(reopenedPlan.driveway.centerline_ft) && reopenedPlan.driveway.centerline_ft.length === 19, "re-opened plan has 19-point centerline_ft")
  const reopenedMidFt = reopenedPlan.driveway.centerline_ft[9]
  const driftFt = Math.hypot(reopenedMidFt[0] - savedMidFt[0], reopenedMidFt[1] - savedMidFt[1])
  ok(driftFt < 0.05, `re-opened driveway bend midpoint ${reopenedMidFt} drifted ${driftFt} ft from ${savedMidFt}`)

  c2.destroy()
  m2.destroy()
  } finally {
    globalThis.window = origWin
    globalThis.document = origDoc
  }
})

// ============================================================================
// siteedit1fix1 Row 7: METER and wall stubs exclude porch-covered wall segments,
// utility/electric lines detour around porches, and METER avoids APRON label
// ============================================================================

test("(fix1-row7) METER and wall stubs exclude porch-covered walls, lines detour around porches, and METER avoids APRON", async () => {
  const { createSiteMap } = await import("@/lib/site-editor/site_map.js")
  const { createSiteCivil, getEnclosedPerimeterSegments, routeUtilityAroundFootprintLocal } = await import("@/lib/site-editor/site_civil.js")

  const origWin = globalThis.window
  const origDoc = globalThis.document
  globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} }
  globalThis.document = {
    createElement: () => ({
      style: {}, dataset: {},
      classList: { add() {}, remove() {}, contains: () => false },
      addEventListener() {}, removeEventListener() {}, appendChild() {}, remove() {},
    }),
  }

  const ptStrictInRect = (pt, x0, y0, x1, y1, eps = 0.05) =>
    pt[0] > x0 + eps && pt[0] < x1 - eps && pt[1] > y0 + eps && pt[1] < y1 - eps

  const segCrossesRect = (a, b, x0, y0, x1, y1) => {
    for (let k = 1; k < 40; k++) {
      const t = k / 40
      const q = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
      if (ptStrictInRect(q, x0, y0, x1, y1, 0.15)) return true
    }
    return false
  }

  try {
    // Campfire geometry: living [-25..17, -24..24], east porch [17..25, 1..24], SE garage [-7..-24..17..-4], garage_face="E"
    const campfirePlan = {
      schema: "site-plan-canvas/2",
      survey_on_file: false,
      parcel: {
        origin_latlng: [29.8992177, -98.3542232],
        acreage: 0.183,
        road_edge_index: 0,
        vertices_ft: [[56.47, -33.35], [60.11, 34.48], [-59.67, 32.66], [-56.82, -35.17]],
      },
      setbacks: { front_ft: 25, side_ft: 15, rear_ft: 25, septic_ft: 5 },
      house: {
        east_ft: 0,
        north_ft: 0,
        rotation_deg: 0,
        ffe_datum_ft: 1008.87,
        footprint_ft: [[-25, -24], [17, -24], [17, 24], [-25, 24]],
        concrete_aprons_ft: [[[17, 1], [25, 1], [25, 24], [17, 24]]],
        garage_box_ft: [-7, -24, 17, -4],
        garage_face: "E",
      },
      driveway: { enabled: true, approach_edge: "E", width_ft: 16, fire_apron_width_ft: 20, surface: "concrete" },
      utilities: {
        water: { mode: "off", point_ft: null },
        sewer: { mode: "off", point_ft: null },
        septic: { enabled: false, polygon_ft: null },
        electrical: { mode: "overhead", point_ft: [55, 20], meter_ft: null, points_ft: [] },
        gas: { mode: "off", point_ft: null },
      },
    }

    const s = studioStateMod.createStudioState()
    s.hydrateFromIntentProject({
      ok: true,
      has_address: true,
      locks_status: "draft",
      mapbox_token: null,
      site_plan: campfirePlan,
    })

    const mf = s.getEffectiveFootprint()
    const segs = getEnclosedPerimeterSegments(mf)
    // Verify NO perimeter segment contains the porch-covered living wall x=17, y in (1.5 .. 23.5)
    for (const seg of segs) {
      for (const u of [0.2, 0.5, 0.8]) {
        const px = seg.a[0] + (seg.b[0] - seg.a[0]) * u
        const py = seg.a[1] + (seg.b[1] - seg.a[1]) * u
        const onCoveredEastWall = Math.abs(px - 17) < 0.25 && py > 1.25 && py < 23.75
        eq(onCoveredEastWall, false, `perimeter segment sample [${px}, ${py}] must not sit on porch-covered wall x=17, y=1..24`)
      }
    }

    // Verify routeUtilityAroundFootprintLocal detours around the east porch [17..25, 1..24] too
    const detour = routeUtilityAroundFootprintLocal([40, 22], [10, 24], mf, 4.0)
    for (let i = 0; i < detour.length - 1; i++) {
      eq(segCrossesRect(detour[i], detour[i + 1], 17, 1, 25, 24), false, `routed utility segment ${i} must not cross east porch`)
      eq(segCrossesRect(detour[i], detour[i + 1], -25, -24, 17, 24), false, `routed utility segment ${i} must not cross living slab`)
    }

    const el = {
      width: 900, height: 620, style: {},
      classList: { add() {}, remove() {}, contains: () => false },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 620 }),
      getContext: () => new Proxy({ measureText: () => ({ width: 40 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true }),
      addEventListener() {}, removeEventListener() {}, appendChild() {}, remove() {},
      set innerHTML(_) {},
    }
    const dom = { viewportEl: el, mapboxContainerEl: el, localCanvasEl: el, overlayEl: el }
    const sm = createSiteMap(s, dom)
    const cv = createSiteCivil(s, sm, dom)
    sm.attachCivil(cv)
    sm.mount()
    cv.mount()

    const exp = s.exportToIntentSitePlan()
    const meterFt = exp.utilities.electrical.meter_ft
    const elecPts = exp.utilities.electrical.points_ft
    ok(Array.isArray(meterFt) && meterFt.length === 2, "meter_ft exported")
    const meterBehindPorch = Math.abs(meterFt[0] - 17) < 0.3 && meterFt[1] > 1.0 && meterFt[1] < 24.0
    eq(meterBehindPorch, false, `METER ${meterFt} must not be placed behind the east porch`)
    for (let i = 0; i < elecPts.length - 1; i++) {
      eq(segCrossesRect(elecPts[i], elecPts[i + 1], 17, 1, 25, 24), false, `electric segment ${i} (${elecPts[i]} -> ${elecPts[i + 1]}) must not cross east porch`)
      eq(segCrossesRect(elecPts[i], elecPts[i + 1], -25, -24, 17, 24), false, `electric segment ${i} must not cross living slab`)
    }

    // Also verify METER avoids covering APRON label (apronFt on Campfire is [21, -14])
    const apronFt = studioStateMod.lngLatToProjectFt(cv._apronLL, s.originLatLng)
    const meterApronDist = Math.hypot(meterFt[0] - apronFt[0], meterFt[1] - apronFt[1])
    ok(meterApronDist >= 5.0, `METER ${meterFt} keeps clear of APRON ${apronFt} (dist=${meterApronDist.toFixed(2)} ft)`)

    cv.destroy()
    sm.destroy()
  } finally {
    globalThis.window = origWin
    globalThis.document = origDoc
  }
})

// ============================================================================
// siteedit1fix1 Row 8: SiteEditorModal reads json.banner (from engine) for the study lot sentence
// ============================================================================

test("(fix1-row8) SiteEditorModal reads json.banner from GET /api/projects/[id]/site-editor and displays it on the study lot", async () => {
  const { SiteEditorModal } = await import("@/components/canvas/site-editor/SiteEditorModal")

  const origFetch = globalThis.fetch
  const engineBannerSentence = "Engine study-lot banner sentence from site_editor_state.py (json.banner)."

  const driver = {
    states: {},
    refs: {},
    effectDeps: {},
    cbs: {},
    pendingEffects: [],
    stateIdx: 0,
    refIdx: 0,
    effectIdx: 0,
    cbIdx: 0,
  }
  const renderModal = () => {
    driver.stateIdx = 0
    driver.refIdx = 0
    driver.effectIdx = 0
    driver.cbIdx = 0
    return SiteEditorModal({
      projectId: "study-p1",
      roomLocked: false,
      onClose() {},
      onSaved() {},
    })
  }

  try {
    globalThis.__seHookDriver = driver
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        has_address: false,
        locks_status: "draft",
        banner: engineBannerSentence,
        mapbox_token: null,
        house_detail: { footprint_ft: [[-20, -30], [20, -30], [20, 30], [-20, 30]] },
        site_plan: null,
      }),
    })

    renderModal()
    const effects = driver.pendingEffects.splice(0)
    for (const ef of effects) {
      ef.fn()
    }
    await new Promise((r) => setTimeout(r, 30))

    const treeAfter = renderModal()
    const html = renderToStaticMarkup(treeAfter)
    ok(html.includes(engineBannerSentence), "SiteEditorModal renders json.banner from engine in site-study-lot-banner")
  } finally {
    delete globalThis.__seHookDriver
    globalThis.fetch = origFetch
  }
})

// ============================================================================
// siteedit1fix1 Row 9: When mapbox_token is null/missing, editor opens on CAD Grid
// immediately with one short sentence, makes zero Mapbox requests, and disables Satellite
// ============================================================================

test("(fix1-row9) when mapbox_token is null, editor opens on CAD Grid with one short sentence, disables Satellite, and sends zero Mapbox requests", async () => {
  const { createSiteMap } = await import("@/lib/site-editor/site_map.js")
  const { SiteMapCanvas } = await import("@/components/canvas/site-editor/SiteMapCanvas")

  const origWin = globalThis.window
  const origDoc = globalThis.document
  const origFetch = globalThis.fetch

  const appendedElements = []
  const fetchCalls = []

  try {
    globalThis.fetch = async (url) => {
      fetchCalls.push(String(url))
      throw new Error("unexpected fetch in CAD mode: " + url)
    }
    globalThis.window = {
      devicePixelRatio: 1,
      addEventListener() {},
      removeEventListener() {},
    }
    globalThis.document = {
      querySelector: () => null,
      createElement: (tag) => ({ tag, style: {}, dataset: {} }),
      head: {
        appendChild: (el) => appendedElements.push(el),
      },
    }

    const studio = studioStateMod.createStudioState()
    studio.hydrateFromIntentProject({
      ok: true,
      has_address: true,
      locks_status: "draft",
      mapbox_token: null,
      site_plan: makeBaseSitePlanV1(),
    })

    const snap = studio.getUiSnapshot()
    eq(snap.viewMode, "cad", "opens directly on CAD Grid when mapbox_token is null")
    eq(snap.hasMapboxToken, false, "hasMapboxToken is false")
    ok(
      typeof snap.mapFallbackNotice === "string" &&
      snap.mapFallbackNotice.toLowerCase().includes("satellite") &&
      snap.mapFallbackNotice.toLowerCase().includes("not available"),
      `expected short sentence saying satellite view is not available yet, got: ${snap.mapFallbackNotice}`,
    )

    // Attempt to switch to satellite when no key exists must be a no-op
    studio.setViewMode("satellite")
    eq(studio.viewMode, "cad", "cannot switch to satellite when mapbox_token is null")

    const makeEl = () => {
      const classes = new Set(["hidden"])
      return {
        width: 900, height: 620, style: {},
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 620 }),
        getContext: () => new Proxy({ measureText: () => ({ width: 40 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true }),
        addEventListener() {}, removeEventListener() {},
      }
    }
    const sm = createSiteMap(studio, {
      viewportEl: makeEl(),
      mapboxContainerEl: makeEl(),
      localCanvasEl: makeEl(),
      overlayEl: makeEl(),
    })
    sm.mount()
    await new Promise((r) => setTimeout(r, 20))

    eq(sm.isLocalFallback, true, "runs in local CAD grid mode")
    eq(appendedElements.length, 0, "appends zero Mapbox script/stylesheet tags to document.head")
    eq(fetchCalls.length, 0, "makes zero network requests to Mapbox")

    const html = renderToStaticMarkup(
      RealReact.createElement(SiteMapCanvas, { studio, snapshot: snap, studyBanner: null }),
    )
    ok(html.includes("site-map-fallback-banner") && html.includes(snap.mapFallbackNotice), "renders one-sentence satellite-unavailable notice on CAD Grid")
    ok(/data-testid="site-view-satellite"/.test(html) && /disabled=""[^>]*data-testid="site-view-satellite"|data-testid="site-view-satellite"[^>]*disabled/.test(html), "Satellite switch is disabled")
    ok(html.includes("Satellite (Unavailable)"), "Satellite switch explicitly shows unavailable state")

    sm.destroy()
  } finally {
    globalThis.window = origWin
    globalThis.document = origDoc
    globalThis.fetch = origFetch
  }
})

// ============================================================================
// siteedit1fix3: electrical run remembers whether meter and run points were placed by hand
// ============================================================================

test("(fix3) electrical run preserves meter_custom and points_custom across save and hydrate so auto-routed runs keep detouring and moving with house", async () => {
  const { createSiteMap } = await import("@/lib/site-editor/site_map.js")
  const { createSiteCivil } = await import("@/lib/site-editor/site_civil.js")

  const origWin = globalThis.window
  const origDoc = globalThis.document
  globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} }
  globalThis.document = {
    createElement: () => ({
      style: {}, dataset: {},
      classList: { add() {}, remove() {}, contains: () => false },
      addEventListener() {}, removeEventListener() {}, appendChild() {}, remove() {},
    }),
  }

  const ptStrictInRect = (pt, x0, y0, x1, y1, eps = 0.15) =>
    pt[0] > x0 + eps && pt[0] < x1 - eps && pt[1] > y0 + eps && pt[1] < y1 - eps

  const segCrossesRect = (a, b, x0, y0, x1, y1) => {
    for (let k = 1; k < 40; k++) {
      const t = k / 40
      const q = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
      if (ptStrictInRect(q, x0, y0, x1, y1)) return true
    }
    return false
  }

  const mountRig = (plan) => {
    const s = studioStateMod.createStudioState()
    s.hydrateFromIntentProject({
      ok: true,
      has_address: true,
      locks_status: "draft",
      mapbox_token: null,
      site_plan: plan,
    })
    const el = {
      width: 900, height: 620, style: {},
      classList: { add() {}, remove() {}, contains: () => false },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 620 }),
      getContext: () => new Proxy({ measureText: () => ({ width: 40 }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true }),
      addEventListener() {}, removeEventListener() {}, appendChild() {}, remove() {},
      set innerHTML(_) {},
    }
    const dom = { viewportEl: el, mapboxContainerEl: el, localCanvasEl: el, overlayEl: el }
    const sm = createSiteMap(s, dom)
    const cv = createSiteCivil(s, sm, dom)
    sm.attachCivil(cv)
    sm.mount()
    cv.mount()
    return { s, sm, cv, destroy: () => { cv.destroy(); sm.destroy(); s.destroy() } }
  }

  const rigs = []
  const openRig = (plan) => { const r = mountRig(plan); rigs.push(r); return r }

  try {
    const basePlan = {
      schema: "site-plan-canvas/2",
      survey_on_file: false,
      parcel: {
        origin_latlng: [29.8992177, -98.3542232],
        acreage: 0.183,
        road_edge_index: 0,
        vertices_ft: [[56.47, -33.35], [60.11, 34.48], [-59.67, 32.66], [-56.82, -35.17]],
      },
      setbacks: { front_ft: 25, side_ft: 8, rear_ft: 25, septic_ft: 5 },
      house: {
        east_ft: 0,
        north_ft: 0,
        rotation_deg: 0,
        ffe_datum_ft: 1008.87,
        footprint_ft: [[-25, -24], [17, -24], [17, 24], [-25, 24]],
        concrete_aprons_ft: [[[17, 1], [25, 1], [25, 24], [17, 24]]],
        garage_box_ft: [-7, -24, 17, -4],
        garage_face: "E",
      },
      driveway: { enabled: true, approach_edge: "E", width_ft: 16, fire_apron_width_ft: 20, surface: "concrete" },
      utilities: {
        water: { mode: "off", point_ft: null },
        sewer: { mode: "off", point_ft: null },
        septic: { enabled: false, polygon_ft: null },
        electrical: { mode: "underground", point_ft: [40.3, 1.5], meter_ft: null, points_ft: [] },
        gas: { mode: "off", point_ft: null },
      },
    }

    // 1. Auto-routed run saved and reopened stays auto-routed (both 2-pt straight and 3-pt detoured)
    const r1 = openRig(basePlan)
    const exp1 = r1.s.exportToIntentSitePlan()
    eq(exp1.utilities.electrical.meter_custom, false, "initial auto-routed meter_custom is false")
    eq(exp1.utilities.electrical.points_custom, false, "initial auto-routed points_custom is false")

    const r2 = openRig(exp1)
    eq(r2.s.civil.power.meterCustom, false, "reopened auto-routed run keeps meterCustom === false")
    eq(r2.s.civil.power.customPoints, null, "reopened auto-routed run keeps customPoints === null")

    // Switch to overhead and drag OH POLE to NE yard [55.24, 22.61]: must detour around east porch [17..25, 1..24]
    r2.s.setElectricalMode("overhead")
    r2.s.civil.power.poleLngLat = studioStateMod.projectFtToLngLat([55.24, 22.61], r2.s.originLatLng)
    r2.sm.refreshAllLayers()
    const expDetour = r2.s.exportToIntentSitePlan()
    eq(expDetour.utilities.electrical.meter_custom, false, "detoured auto run exports meter_custom: false")
    eq(expDetour.utilities.electrical.points_custom, false, "detoured auto run exports points_custom: false")
    const detPts = expDetour.utilities.electrical.points_ft
    ok(detPts.length >= 3, `expected auto-detoured 3+ point run around east porch, got ${JSON.stringify(detPts)}`)
    for (let i = 0; i < detPts.length - 1; i++) {
      eq(segCrossesRect(detPts[i], detPts[i + 1], 17, 1, 25, 24), false, `reopened auto electric segment ${i} must not cross east porch`)
    }

    // Reopen 3-pt auto-detoured run and move house: meter stays on wall (not detached) and run stays auto-routed
    const r2b = openRig(expDetour)
    eq(r2b.s.civil.power.customPoints, null, "reopened 3-pt auto-detoured run keeps customPoints === null")
    eq(r2b.s.civil.power.meterCustom, false, "reopened 3-pt auto-detoured run keeps meterCustom === false")
    const meterBeforeMove = r2b.s.exportToIntentSitePlan().utilities.electrical.meter_ft
    r2b.s.setHousePositionFt(0, -6)
    r2b.sm.refreshAllLayers()
    const meterAfterMove = r2b.s.exportToIntentSitePlan().utilities.electrical.meter_ft
    ok(
      Math.abs(meterAfterMove[1] - (meterBeforeMove[1] - 6)) < 0.25,
      `auto meter moves with house wall when house shifts -6 ft N (before=${meterBeforeMove}, after=${meterAfterMove})`,
    )

    // 2. Run whose points were placed by hand keeps its points (and removing last bend returns to auto-routed)
    r2.cv.insertPowerBendAfter(0)
    r2.s.civil.power.customPoints[1] = studioStateMod.projectFtToLngLat([42, 31], r2.s.originLatLng)
    r2.sm.refreshAllLayers()
    const expHandPts = r2.s.exportToIntentSitePlan()
    eq(expHandPts.utilities.electrical.points_custom, true, "hand-bent run exports points_custom: true")
    eq(expHandPts.utilities.electrical.meter_custom, false, "hand-bent run without meter drag keeps meter_custom: false")

    const r3 = openRig(expHandPts)
    ok(Array.isArray(r3.s.civil.power.customPoints) && r3.s.civil.power.customPoints.length >= 3, "reopened hand-bent run restores customPoints")
    eq(r3.s.civil.power.meterCustom, false, "reopened hand-bent run preserves meterCustom === false")
    const exp3 = r3.s.exportToIntentSitePlan()
    eq(exp3.utilities.electrical.points_custom, true, "re-exported hand-bent run keeps points_custom: true")
    ok(
      Math.hypot(exp3.utilities.electrical.points_ft[1][0] - 42, exp3.utilities.electrical.points_ft[1][1] - 31) < 0.05,
      `hand-placed bend [42, 31] preserved across save/hydrate, got ${JSON.stringify(exp3.utilities.electrical.points_ft[1])}`,
    )

    // Remove custom bends down to <= 2 points -> returns to auto-routed (customPoints === null, points_custom === false)
    while (Array.isArray(r3.s.civil.power.customPoints) && r3.s.civil.power.customPoints.length > 2) {
      r3.cv.removePowerBendAt(1)
    }
    eq(r3.s.civil.power.customPoints, null, "removing last bend clears customPoints to null")
    eq(r3.s.exportToIntentSitePlan().utilities.electrical.points_custom, false, "removing last bend exports points_custom: false")

    // 3. Meter placed by hand keeps its position while run still auto-routes
    r3.s.civil.power.meterLngLat = studioStateMod.projectFtToLngLat([-25, 6], r3.s.originLatLng)
    r3.s.civil.power.meterCustom = true
    r3.sm.refreshAllLayers()
    const expHandMeter = r3.s.exportToIntentSitePlan()
    eq(expHandMeter.utilities.electrical.meter_custom, true, "hand-placed meter exports meter_custom: true")
    eq(expHandMeter.utilities.electrical.points_custom, false, "hand-placed meter alone keeps points_custom: false")

    const r4 = openRig(expHandMeter)
    eq(r4.s.civil.power.meterCustom, true, "reopened hand-placed meter restores meterCustom === true")
    eq(r4.s.civil.power.customPoints, null, "reopened hand-placed meter keeps customPoints === null")
    r4.s.civil.power.poleLngLat = studioStateMod.projectFtToLngLat([-50, -15], r4.s.originLatLng)
    r4.sm.refreshAllLayers()
    const exp4 = r4.s.exportToIntentSitePlan()
    eq(exp4.utilities.electrical.meter_custom, true, "re-exported hand-placed meter keeps meter_custom: true")
    eq(exp4.utilities.electrical.points_custom, false, "re-exported hand-placed meter keeps points_custom: false")
    ok(
      Math.hypot(exp4.utilities.electrical.meter_ft[0] - (-25), exp4.utilities.electrical.meter_ft[1] - 6) < 0.05,
      `hand-placed meter [-25, 6] preserved when pole moves, got ${JSON.stringify(exp4.utilities.electrical.meter_ft)}`,
    )
  } finally {
    for (const r of rigs) {
      try { r.destroy() } catch {}
    }
    globalThis.window = origWin
    globalThis.document = origDoc
  }
})

await run()
