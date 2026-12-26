// sitecard1 (26 December 2026):
//  1. A project with only the room CONCEPT and /projects/<id>/canvas?room=SITE&edit=1:
//     the editor opens and the draft card "Site plan — draft" stands in the list (replaced on first save).
//  2. The workspace of the concept shows the button "Site plan", and a press opens the editor.
//  3. Full address + no lot: lookup route called once on 1st opening and not again on 2nd opening (plus auth parity);
//     project whose city is empty: 0 lookup calls, and the message with the link to the Site information card;
//     lookup that fails: the not-found + draw-it message and the study grid.
//  4. The two texts of S4 ("Place the lot and the house, then press Save." -> "Site plan saved.") stand at the top of the editor.
//  5. A project with a saved site plan: no draft card and no lookup.

import http from 'node:http'
import * as RealReact from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__scRealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__scRealReact',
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
  '  const d = globalThis.__scHookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__scHookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn, deps) {',
  '  const d = globalThis.__scHookDriver',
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
  '  const d = globalThis.__scHookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__scHookDriver',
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
    "export default function Link({ href, children, ...rest }) { return globalThis.__scRealReact.createElement('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    [
      "export function useRouter() { return { push() {}, replace() {}, refresh() {} } }",
      "export function usePathname() { return '/projects/p1/canvas' }",
    ].join('; '),
  ),
})

const { POST: postRepull } = await import('@/app/api/projects/[id]/site-editor/repull/route')
const { GET: getSiteInfo } = await import('@/app/api/projects/[id]/site-info/route')
const { CanvasStudio, SYNTH_DRAFT_SITE_ENTRY } = await import('@/components/canvas/live/CanvasStudio')
const { ConceptBubblesWorkspace } = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const {
  SiteEditorModal,
  clearSiteLotLookupCache,
  SITE_EDITOR_NEXT_STEP_TEXT,
  SITE_EDITOR_SAVED_TEXT,
  SITE_EDITOR_ADD_ADDRESS_TEXT,
} = await import('@/components/canvas/site-editor/SiteEditorModal')
const { SiteInfoCard } = await import('@/components/site-info-card')

const USER_MITCH = { id: 'u-mitch', email: 'mitchell@barnhaussteelbuilders.com' }
const USER_STRANGER = { id: 'u-stranger', email: 'stranger@example.test' }

function makeDriver() {
  return {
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
}

function resetIndices(driver) {
  driver.stateIdx = 0
  driver.refIdx = 0
  driver.effectIdx = 0
  driver.cbIdx = 0
}

function flushDriver(driver, cleanups) {
  for (const eff of driver.pendingEffects.splice(0)) {
    const c = eff.fn()
    if (typeof c === 'function' && cleanups) cleanups.push(c)
  }
}

function findNode(node, pred) {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findNode(child, pred)
      if (hit) return hit
    }
    return null
  }
  if (pred(node)) return node
  if (typeof node.type === 'function' && node.type !== SiteEditorModal && node.type !== ConceptBubblesWorkspace) {
    try {
      const sub = node.type(node.props)
      const hit = findNode(sub, pred)
      if (hit) return hit
    } catch {
      // ignore stateful child expansion outside active driver
    }
  }
  return findNode(node.props?.children, pred)
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && node.props) return textOf(node.props.children)
  return ''
}

function makeConceptOnlyRoom(projectId = '1af24a7d-2085-4e88-a664-17a0dca91fc3') {
  return {
    id: 'CONCEPT',
    code: 'CONCEPT',
    name: 'House Concept & Massing',
    category: 'Concept',
    level: 'All Levels',
    sheetFile: `projects/${projectId}/sheets/CONCEPT_v1/prelock_${projectId}_CONCEPT_sheet_v1.png`,
    baselineFile: `projects/${projectId}/sheets/CONCEPT_v1/prelock_${projectId}_CONCEPT_sheet_v1.png`,
    engine: 'concept_canvas_pack/1',
    roomVersion: 'v1',
    status: 'draft',
    editableSpec: {},
    transcripts: [],
    shellAndNotes: { dimensions: "64' x 48'", revitElements: [], planNotes: [] },
    knowledgeBase: { standardDoc: 'CONCEPT_STAGE.md', rules: [] },
  }
}

function makeSavedSiteRoom(projectId = 'p-saved', versionNum = 1) {
  const vTag = `v${versionNum}`
  return {
    id: 'SITE',
    code: 'SITE',
    name: 'Site Plan (A100.2)',
    category: 'Site & Civil',
    level: 'Site',
    sheetFile: `projects/${projectId}/sheets/SITE_${vTag}/prelock_${projectId}_SITE_sheet_${vTag}.png`,
    baselineFile: `projects/${projectId}/sheets/SITE_v1/prelock_${projectId}_SITE_sheet_v1.png`,
    engine: 'site_canvas_page/2',
    roomVersion: vTag,
    status: 'draft',
    editableSpec: {},
    transcripts: [],
    shellAndNotes: { dimensions: "250' x 252.6' (1.45 ac)", revitElements: [], planNotes: [] },
    knowledgeBase: { standardDoc: 'page-a100-2', rules: [] },
  }
}

function makePulledSitePlan(projectId = 'p-full') {
  return {
    schema: 'site-plan-canvas/2',
    project_id: projectId,
    source: 'realie',
    survey_on_file: false,
    parcel: {
      acreage: 1.45,
      origin_latlng: [30.2752, -98.872],
      origin_synthetic: false,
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
    setbacks: { front_ft: 25, side_ft: 15, rear_ft: 25, septic_ft: 5, source: 'assumption' },
    easements: [],
    grading: { min_boundary_buffer_ft: 3.5 },
    house: {
      east_ft: 0,
      north_ft: 0,
      rotation_deg: 0,
      ffe_datum_ft: 1010,
      footprint_ft: [
        [-20, -25],
        [20, -25],
        [20, 25],
        [-20, 25],
      ],
      concrete_aprons_ft: [],
      garage_face: 'S',
    },
    driveway: { enabled: true, approach_edge: 'S', width_ft: 16, fire_apron_width_ft: 20, surface: 'concrete' },
    utilities: {
      water: { mode: 'off', point_ft: null },
      sewer: { mode: 'off', point_ft: null },
      septic: { enabled: false, polygon_ft: null },
      electrical: { mode: 'off', point_ft: null },
      gas: { mode: 'off', point_ft: null },
    },
  }
}

function makeStudyBootstrap(projectId = 'p1') {
  return {
    ok: true,
    project_id: projectId,
    has_address: false,
    locks_status: 'draft',
    mapbox_token: null,
    parcel_pull: null,
    topo: null,
    house_detail: {
      footprint_ft: [
        [-20, -25],
        [20, -25],
        [20, 25],
        [-20, 25],
      ],
    },
    site_plan: null,
  }
}

function withFakeBrowser(urlSearch, pathname, fn) {
  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const mem = new Map()
  const fakeStorage = {
    get length() {
      return mem.size
    },
    key: (i) => Array.from(mem.keys())[i] ?? null,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      mem.set(k, String(v))
    },
    removeItem: (k) => {
      mem.delete(k)
    },
  }
  globalThis.sessionStorage = fakeStorage
  globalThis.window = {
    location: { search: urlSearch, pathname, hash: '', protocol: 'https:' },
    history: { replaceState() {} },
    sessionStorage: fakeStorage,
    addEventListener() {},
    removeEventListener() {},
  }
  globalThis.document = {
    cookie: '',
    addEventListener() {},
    removeEventListener() {},
    getElementById() {
      return null
    },
  }
  return Promise.resolve()
    .then(() => fn())
    .finally(() => {
      globalThis.window = origWindow
      globalThis.document = origDocument
      globalThis.sessionStorage = origSessionStorage
    })
}

// ============================================================================
// 1. S1: Project with only CONCEPT + /projects/<id>/canvas?room=SITE&edit=1
// ============================================================================

test('1 (S1): project with only CONCEPT at /projects/<id>/canvas?room=SITE&edit=1 opens the map editor and shows "Site plan — draft" until first save', async () => {
  const pid = '1af24a7d-2085-4e88-a664-17a0dca91fc3'
  const origFetch = globalThis.fetch
  const driver = makeDriver()
  const cleanups = []
  globalThis.__scHookDriver = driver
  clearSiteLotLookupCache()

  const renderStudio = () => {
    resetIndices(driver)
    return CanvasStudio({
      projectId: pid,
      projectLabel: 'Mitch Concept Test',
      knownRoomIds: ['CONCEPT'],
    })
  }

  try {
    await withFakeBrowser('?room=SITE&edit=1', `/projects/${pid}/canvas`, async () => {
      globalThis.fetch = async (input) => {
        const u = String(typeof input === 'string' ? input : input.url)
        if (u.startsWith('/api/canvas/state')) {
          return new Response(
            JSON.stringify({
              project_id: pid,
              defaultRoomId: 'CONCEPT',
              rooms: [makeConceptOnlyRoom(pid)],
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
      flushDriver(driver, cleanups)
      await new Promise((r) => setTimeout(r, 20))
      let tree = renderStudio()
      flushDriver(driver, cleanups)
      tree = renderStudio()

      // 1a. Map editor modal is mounted immediately
      const modalNode = findNode(tree, (n) => n.type === SiteEditorModal)
      ok(modalNode, 'SiteEditorModal opens on ?room=SITE&edit=1 even when state.rooms holds only CONCEPT')
      eq(modalNode.props.projectId, pid)
      eq(modalNode.props.hasSavedSitePlan, false)

      // 1b. Left room navigator shows "Site plan — draft" in full (not chopped at "—") and highlighted active
      const navNode = findNode(tree, (n) => n.type === 'nav')
      ok(navNode, 'left room navigator rendered')
      const draftBtn = findNode(navNode, (n) => n.props?.['data-testid'] === 'site-plan-draft-card')
      ok(draftBtn, 'draft site plan card stands in the left room list')
      ok(textOf(draftBtn).includes('Site plan — draft'), `expected full "Site plan — draft", got: ${textOf(draftBtn)}`)
      ok(String(draftBtn.props.className).includes('border-gold'), 'draft site plan card is selected/active')

      // 1c. After the first save, the saved site plan room takes its place and the draft card disappears
      const savedRoom = makeSavedSiteRoom(pid, 1)
      modalNode.props.onSaved({
        version: 'v1',
        room: savedRoom,
        checks: { ok: true },
        sitePlan: makePulledSitePlan(pid),
      })
      modalNode.props.onClose()

      let treeAfterSave = renderStudio()
      flushDriver(driver, cleanups)
      treeAfterSave = renderStudio()

      const navAfter = findNode(treeAfterSave, (n) => n.type === 'nav')
      eq(findNode(navAfter, (n) => n.props?.['data-testid'] === 'site-plan-draft-card'), null, 'draft card removed after first save')
      eq(textOf(navAfter).includes(SYNTH_DRAFT_SITE_ENTRY.name), false, '"Site plan — draft" gone after save')
      ok(textOf(navAfter).includes('Site Plan (A100.2)'), 'saved Site Plan (A100.2) room takes its place in the list')
    })
  } finally {
    for (const c of cleanups) {
      try {
        c()
      } catch {}
    }
    delete globalThis.__scHookDriver
    globalThis.fetch = origFetch
  }
})

// ============================================================================
// 2. S2: Concept workspace shows button "Site plan", and pressing it opens editor
// ============================================================================

test('2 (S2): ConceptBubblesWorkspace shows the "Site plan" button and pressing it opens SiteEditorModal', async () => {
  // Direct static check on ConceptBubblesWorkspace markup
  const wsHtml = renderToStaticMarkup(
    RealReact.createElement(ConceptBubblesWorkspace, { projectId: 'p-concept' }),
  )
  ok(wsHtml.includes('data-testid="btn-concept-site-plan"'), 'ConceptBubblesWorkspace renders btn-concept-site-plan')
  ok(wsHtml.includes('>Site plan</button>'), 'button label is "Site plan"')
  ok(wsHtml.includes('data-testid="btn-make-concept-renders"'), 'stands alongside Make Concept and Renders')

  // Interactive check inside CanvasStudio on a new project in Layout Bubbles mode
  const pid = 'p-concept-open'
  const origFetch = globalThis.fetch
  const driver = makeDriver()
  const cleanups = []
  globalThis.__scHookDriver = driver

  const renderStudio = () => {
    resetIndices(driver)
    return CanvasStudio({
      projectId: pid,
      projectLabel: 'Concept Entry Test',
      knownRoomIds: ['CONCEPT'],
    })
  }

  try {
    await withFakeBrowser('', `/projects/${pid}/canvas`, async () => {
      globalThis.fetch = async (input) => {
        const u = String(typeof input === 'string' ? input : input.url)
        if (u.startsWith('/api/canvas/state')) {
          return new Response(
            JSON.stringify({ project_id: pid, rooms: [] }),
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
      flushDriver(driver, cleanups)
      await new Promise((r) => setTimeout(r, 20))
      let tree = renderStudio()
      flushDriver(driver, cleanups)
      tree = renderStudio()

      const wsNode = findNode(tree, (n) => n.type === ConceptBubblesWorkspace)
      ok(wsNode && typeof wsNode.props.onOpenSitePlan === 'function', 'CanvasStudio passes onOpenSitePlan into ConceptBubblesWorkspace')
      eq(findNode(tree, (n) => n.type === SiteEditorModal), null, 'SiteEditorModal closed before press')

      // Expand ConceptBubblesWorkspace with its own sub-driver to click the actual button DOM node
      const subDriver = makeDriver()
      globalThis.__scHookDriver = subDriver
      const wsTree = ConceptBubblesWorkspace(wsNode.props)
      const sitePlanBtn = findNode(wsTree, (n) => n.props?.['data-testid'] === 'btn-concept-site-plan')
      ok(sitePlanBtn && textOf(sitePlanBtn).trim() === 'Site plan', 'found "Site plan" button inside ConceptBubblesWorkspace')

      globalThis.__scHookDriver = driver
      sitePlanBtn.props.onClick()

      const treeAfterPress = renderStudio()
      const modalNode = findNode(treeAfterPress, (n) => n.type === SiteEditorModal)
      ok(modalNode, 'pressing "Site plan" in ConceptBubblesWorkspace opens SiteEditorModal')
    })
  } finally {
    for (const c of cleanups) {
      try {
        c()
      } catch {}
    }
    delete globalThis.__scHookDriver
    globalThis.fetch = origFetch
  }
})

// ============================================================================
// 3. S3: Lot lookup route & editor open behavior (full address once, empty city, failed lookup)
// ============================================================================

async function withStandInEngine(handler, fn) {
  const requests = []
  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', () => {
      let body = null
      if (raw) {
        try {
          body = JSON.parse(raw)
        } catch {
          body = raw
        }
      }
      const rec = { method: req.method, url: req.url, headers: req.headers, body }
      requests.push(rec)
      const reply = handler(rec)
      res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(reply.json))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const prevUrl = process.env.CANVAS_ENGINE_URL
  const prevSecret = process.env.CANVAS_ENGINE_SECRET
  process.env.CANVAS_ENGINE_URL = `http://127.0.0.1:${port}`
  process.env.CANVAS_ENGINE_SECRET = 'test-repull-secret'
  try {
    await fn({ requests })
  } finally {
    if (prevUrl === undefined) delete process.env.CANVAS_ENGINE_URL
    else process.env.CANVAS_ENGINE_URL = prevUrl
    if (prevSecret === undefined) delete process.env.CANVAS_ENGINE_SECRET
    else process.env.CANVAS_ENGINE_SECRET = prevSecret
    await new Promise((resolve) => server.close(resolve))
  }
}

async function withDb(user, siteInfoRow, fn) {
  const seed = emitSeed()
  seed.intent_projects = [{ id: 'p-lot', name: 'Hill Country Lot', status: 'design', created_by: 'u-owner' }]
  seed.intent_approvers = [{ user_id: USER_MITCH.id, email: USER_MITCH.email, name: 'Mitch' }]
  seed.intent_project_site_info = siteInfoRow ? [siteInfoRow] : []
  const db = createFakeDb(seed)
  db.state.user = user
  selectDb(db)
  try {
    await fn(db)
  } finally {
    selectDb(null)
  }
}

test('3a (S3 route): POST /api/projects/[id]/site-editor/repull enforces authorizeSiteInfoAccess, refuses incomplete address with 0 engine calls, and proxies full address to fake engine', async () => {
  await withStandInEngine(
    (req) => {
      if (req.method === 'POST' && req.url === '/api/site-editor/repull?project_id=p-lot') {
        return {
          status: 200,
          json: {
            ok: true,
            project_id: 'p-lot',
            has_address: true,
            parcel_pull: { schema: 'site-parcel-pull/1', source: 'realie', origin_latlng: [30.2752, -98.872] },
            site_plan: makePulledSitePlan('p-lot'),
          },
        }
      }
      return { status: 404, json: { ok: false, error: 'unexpected ' + req.url } }
    },
    async ({ requests }) => {
      // 400 invalid project id
      await withDb(USER_MITCH, null, async () => {
        const r400 = await postRepull(new Request('http://test.local/api/projects/bad..id/site-editor/repull', { method: 'POST' }), {
          params: Promise.resolve({ id: 'bad..id' }),
        })
        const si400 = await getSiteInfo(new Request('http://test.local/api/projects/bad..id/site-info'), {
          params: Promise.resolve({ id: 'bad..id' }),
        })
        eq([r400.status, si400.status, requests.length], [400, 400, 0])
      })

      // 401 unauthenticated
      await withDb(null, null, async () => {
        const r401 = await postRepull(new Request('http://test.local/api/projects/p-lot/site-editor/repull', { method: 'POST' }), {
          params: Promise.resolve({ id: 'p-lot' }),
        })
        eq([r401.status, requests.length], [401, 0])
      })

      // 403 stranger
      await withDb(USER_STRANGER, null, async () => {
        const r403 = await postRepull(new Request('http://test.local/api/projects/p-lot/site-editor/repull', { method: 'POST' }), {
          params: Promise.resolve({ id: 'p-lot' }),
        })
        eq([r403.status, requests.length], [403, 0])
      })

      // 404 unknown project
      await withDb(USER_MITCH, null, async () => {
        const r404 = await postRepull(new Request('http://test.local/api/projects/p-missing/site-editor/repull', { method: 'POST' }), {
          params: Promise.resolve({ id: 'p-missing' }),
        })
        eq([r404.status, requests.length], [404, 0])
      })

      // Incomplete address (empty city) -> 400 incomplete_address and ZERO engine calls
      await withDb(
        USER_MITCH,
        {
          project_id: 'p-lot',
          address_street: '1420 Ranch Road 1376',
          address_city: '',
          address_state: 'TX',
          address_zip: '78624',
        },
        async () => {
          const rInc = await postRepull(new Request('http://test.local/api/projects/p-lot/site-editor/repull', { method: 'POST' }), {
            params: Promise.resolve({ id: 'p-lot' }),
          })
          const jInc = await rInc.json()
          eq([rInc.status, jInc.ok, jInc.code, requests.length], [400, false, 'incomplete_address', 0])
        },
      )

      // Complete address -> proxies POST /api/site-editor/repull?project_id=p-lot with x-canvas-secret
      await withDb(
        USER_MITCH,
        {
          project_id: 'p-lot',
          address_street: '1420 Ranch Road 1376',
          address_city: 'Fredericksburg',
          address_state: 'TX',
          address_zip: '78624',
        },
        async () => {
          const rOk = await postRepull(new Request('http://test.local/api/projects/p-lot/site-editor/repull', { method: 'POST' }), {
            params: Promise.resolve({ id: 'p-lot' }),
          })
          const jOk = await rOk.json()
          eq([rOk.status, jOk.ok, jOk.has_address, requests.length], [200, true, true, 1])
          eq(
            [requests[0].method, requests[0].url, requests[0].headers['x-canvas-secret'], requests[0].body.address],
            ['POST', '/api/site-editor/repull?project_id=p-lot', 'test-repull-secret', '1420 Ranch Road 1376, Fredericksburg, TX 78624'],
          )
        },
      )
    },
  )
})

test('3b (S3 modal): full address calls lookup once on 1st opening and not again on 2nd opening; empty city makes 0 calls and shows message + link; failed lookup shows message and study grid', async () => {
  const origFetch = globalThis.fetch

  async function mountEditorOnce(projectId, hasSavedSitePlan = false) {
    const driver = makeDriver()
    const cleanups = []
    globalThis.__scHookDriver = driver
    const renderModal = () => {
      resetIndices(driver)
      return SiteEditorModal({
        projectId,
        projectLabel: 'Lot Lookup Test',
        roomLocked: false,
        hasSavedSitePlan,
        onClose() {},
        onSaved() {},
      })
    }
    try {
      renderModal()
      flushDriver(driver, cleanups)
      await new Promise((r) => setTimeout(r, 25))
      const tree = renderModal()
      flushDriver(driver, cleanups)
      const html = renderToStaticMarkup(tree)
      return { tree, html }
    } finally {
      for (const c of cleanups) {
        try {
          c()
        } catch {}
      }
      delete globalThis.__scHookDriver
    }
  }

  try {
    await withFakeBrowser('', '/projects/p-full/canvas', async () => {
      clearSiteLotLookupCache()

      // Case 1: Full address & no lot -> lookup route called ONCE on 1st open, 0 times on 2nd open, map opens on lot
      let repullCallsFull = 0
      globalThis.fetch = async (input, init) => {
        const u = String(typeof input === 'string' ? input : input.url)
        if (u === '/api/projects/p-full/site-editor' && (!init?.method || init.method === 'GET')) {
          return new Response(JSON.stringify(makeStudyBootstrap('p-full')), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        if (u === '/api/projects/p-full/site-info') {
          return new Response(
            JSON.stringify({
              ok: true,
              site_info: {
                project_id: 'p-full',
                address: {
                  street: '1420 Ranch Road 1376',
                  city: 'Fredericksburg',
                  state: 'TX',
                  zip: '78624',
                  formatted: '1420 Ranch Road 1376, Fredericksburg, TX 78624',
                },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        }
        if (u === '/api/projects/p-full/site-editor/repull' && init?.method === 'POST') {
          repullCallsFull += 1
          return new Response(
            JSON.stringify({
              ok: true,
              has_address: true,
              parcel_pull: { schema: 'site-parcel-pull/1', source: 'realie', origin_latlng: [30.2752, -98.872] },
              site_plan: makePulledSitePlan('p-full'),
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        }
        throw new Error('Unexpected URL: ' + u)
      }

      const open1 = await mountEditorOnce('p-full')
      eq(repullCallsFull, 1, 'lookup route called once on first opening')
      ok(open1.html.includes('1.45 ac parcel'), 'map opens on the 1.45 ac looked-up parcel')
      eq(open1.html.includes('data-testid="site-editor-missing-address"'), false)
      eq(open1.html.includes('data-testid="site-editor-lookup-failed"'), false)

      const open2 = await mountEditorOnce('p-full')
      eq(repullCallsFull, 1, 'lookup route NOT called again on second opening for the same address')
      ok(open2.html.includes('1.45 ac parcel'), 'second opening still opens on the 1.45 ac parcel')

      // Case 2: Project whose city is empty -> 0 lookup calls, study grid, and message + link to Site information card
      let repullCallsNoCity = 0
      globalThis.fetch = async (input, init) => {
        const u = String(typeof input === 'string' ? input : input.url)
        if (u === '/api/projects/p-nocity/site-editor') {
          return new Response(JSON.stringify(makeStudyBootstrap('p-nocity')), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        if (u === '/api/projects/p-nocity/site-info') {
          return new Response(
            JSON.stringify({
              ok: true,
              site_info: {
                project_id: 'p-nocity',
                address: {
                  street: '1420 Ranch Road 1376',
                  city: '',
                  state: 'TX',
                  zip: '78624',
                  formatted: '1420 Ranch Road 1376, TX 78624',
                },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        }
        if (u.includes('/repull')) {
          repullCallsNoCity += 1
          return new Response(JSON.stringify({ ok: false }), { status: 500 })
        }
        throw new Error('Unexpected URL: ' + u)
      }

      const openNoCity = await mountEditorOnce('p-nocity')
      eq(repullCallsNoCity, 0, 'empty city makes ZERO calls to lookup route')
      ok(openNoCity.html.includes(SITE_EDITOR_ADD_ADDRESS_TEXT), 'shows exact S3 missing-address message')
      ok(
        openNoCity.html.includes('href="/projects/p-nocity#site-info"'),
        'links directly to the Site information card (#site-info)',
      )
      ok(openNoCity.html.includes('2.00 ac study lot'), 'opens on the 2-acre study grid')

      // Verify SiteInfoCard carries matching id="site-info" anchor target
      const siteCardHtml = renderToStaticMarkup(
        RealReact.createElement(SiteInfoCard, {
          projectId: 'p-nocity',
          initial: {
            project_id: 'p-nocity',
            address: { street: '220', city: '', state: '', zip: '', formatted: '220', updated_at: null, updated_by: null },
            survey: null,
            sketch: null,
            updated_at: null,
          },
        }),
      )
      ok(siteCardHtml.includes('id="site-info"'), 'SiteInfoCard carries id="site-info" anchor target')

      // Case 3: Lookup fails -> message saying lot was not found & person can draw it, and study grid (no retry on 2nd open)
      let repullCallsFail = 0
      globalThis.fetch = async (input, init) => {
        const u = String(typeof input === 'string' ? input : input.url)
        if (u === '/api/projects/p-fail/site-editor') {
          return new Response(JSON.stringify(makeStudyBootstrap('p-fail')), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        if (u === '/api/projects/p-fail/site-info') {
          return new Response(
            JSON.stringify({
              ok: true,
              site_info: {
                project_id: 'p-fail',
                address: {
                  street: '9999 Nowhere Ln',
                  city: 'Boerne',
                  state: 'TX',
                  zip: '78006',
                  formatted: '9999 Nowhere Ln, Boerne, TX 78006',
                },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        }
        if (u === '/api/projects/p-fail/site-editor/repull' && init?.method === 'POST') {
          repullCallsFail += 1
          return new Response(
            JSON.stringify({ ok: false, code: 'pull_failed', error: 'No recorded lot boundary found.' }),
            { status: 502, headers: { 'content-type': 'application/json' } },
          )
        }
        throw new Error('Unexpected URL: ' + u)
      }

      const openFail1 = await mountEditorOnce('p-fail')
      eq(repullCallsFail, 1, 'failed lookup called once')
      ok(
        openFail1.html.includes('lot was not found') &&
          openFail1.html.includes('9999 Nowhere Ln, Boerne, TX 78006') &&
          openFail1.html.includes('draw it'),
        'failed lookup states lot was not found for that address and person can draw it',
      )
      ok(openFail1.html.includes('2.00 ac study lot'), 'failed lookup opens on the 2-acre study grid')

      const openFail2 = await mountEditorOnce('p-fail')
      eq(repullCallsFail, 1, 'failed lookup does NOT run twice for the same address')
      ok(openFail2.html.includes('lot was not found'), 'cached failed lookup still shows not-found message')
    })
  } finally {
    clearSiteLotLookupCache()
    globalThis.fetch = origFetch
  }
})

// ============================================================================
// 4. S4: The two texts of S4 stand at the top of the editor
// ============================================================================

test('4 (S4): "Place the lot and the house, then press Save." stands at the top of the editor before save, and "Site plan saved." after save', async () => {
  const origFetch = globalThis.fetch
  const driver = makeDriver()
  const cleanups = []
  globalThis.__scHookDriver = driver

  const renderModal = () => {
    resetIndices(driver)
    return SiteEditorModal({
      projectId: 'p-s4',
      projectLabel: 'Step Text Test',
      roomLocked: false,
      hasSavedSitePlan: true,
      onClose() {},
      onSaved() {},
    })
  }

  try {
    globalThis.fetch = async (input, init) => {
      const u = String(typeof input === 'string' ? input : input.url)
      if (u === '/api/projects/p-s4/site-editor' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            ok: true,
            has_address: true,
            locks_status: 'draft',
            mapbox_token: null,
            site_plan: makePulledSitePlan('p-s4'),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      if (u === '/api/projects/p-s4/site-editor' && init?.method === 'PUT') {
        return new Response(
          JSON.stringify({
            ok: true,
            version: 'v2',
            room: makeSavedSiteRoom('p-s4', 2),
            checks: { ok: true },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      throw new Error('Unexpected URL: ' + u)
    }

    renderModal()
    flushDriver(driver, cleanups)
    await new Promise((r) => setTimeout(r, 20))
    const beforeSaveTree = renderModal()
    flushDriver(driver, cleanups)

    const headerBefore = findNode(beforeSaveTree, (n) => n.type === 'header')
    ok(headerBefore, 'editor top <header> exists')
    const stepBefore = findNode(headerBefore, (n) => n.props?.['data-testid'] === 'site-editor-next-step')
    ok(stepBefore, 'step status stands inside top <header> of editor')
    eq(textOf(stepBefore), SITE_EDITOR_NEXT_STEP_TEXT)

    const saveBtn = findNode(beforeSaveTree, (n) => n.props?.['data-testid'] === 'site-editor-save')
    ok(saveBtn && typeof saveBtn.props.onClick === 'function', 'found Save button')
    saveBtn.props.onClick()
    await new Promise((r) => setTimeout(r, 20))

    const afterSaveTree = renderModal()
    const headerAfter = findNode(afterSaveTree, (n) => n.type === 'header')
    const stepAfter = findNode(headerAfter, (n) => n.props?.['data-testid'] === 'site-editor-next-step')
    eq(textOf(stepAfter), SITE_EDITOR_SAVED_TEXT)
  } finally {
    for (const c of cleanups) {
      try {
        c()
      } catch {}
    }
    delete globalThis.__scHookDriver
    globalThis.fetch = origFetch
  }
})

// ============================================================================
// 5. S5: A project with a saved site plan has no draft card and no lookup
// ============================================================================

test('5 (S5): project with a saved site plan shows no draft card and runs no lot lookup even when a full address is on file', async () => {
  const pid = 'p-saved-site'
  const origFetch = globalThis.fetch
  const driver = makeDriver()
  const cleanups = []
  globalThis.__scHookDriver = driver
  clearSiteLotLookupCache()

  let repullCalls = 0
  let siteInfoCalls = 0

  const renderStudio = () => {
    resetIndices(driver)
    return CanvasStudio({
      projectId: pid,
      projectLabel: 'Saved Site Project',
      knownRoomIds: ['CONCEPT', 'SITE'],
    })
  }

  try {
    await withFakeBrowser('?room=SITE&edit=1', `/projects/${pid}/canvas`, async () => {
      globalThis.fetch = async (input, init) => {
        const u = String(typeof input === 'string' ? input : input.url)
        if (u.startsWith('/api/canvas/state')) {
          return new Response(
            JSON.stringify({
              project_id: pid,
              defaultRoomId: 'SITE',
              rooms: [makeConceptOnlyRoom(pid), makeSavedSiteRoom(pid, 2)],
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
        if (u === `/api/projects/${pid}/site-editor` && (!init?.method || init.method === 'GET')) {
          // Even if the saved site plan was saved on the study grid (has_address: false), S5 requires 0 lookup!
          return new Response(JSON.stringify(makeStudyBootstrap(pid)), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }
        if (u === `/api/projects/${pid}/site-info`) {
          siteInfoCalls += 1
          return new Response(
            JSON.stringify({
              ok: true,
              site_info: {
                project_id: pid,
                address: { street: '100 Main St', city: 'Boerne', state: 'TX', zip: '78006', formatted: '100 Main St, Boerne, TX 78006' },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        }
        if (u.includes('/repull')) {
          repullCalls += 1
          return new Response(JSON.stringify({ ok: true }), { status: 200 })
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
      }

      renderStudio()
      flushDriver(driver, cleanups)
      await new Promise((r) => setTimeout(r, 20))
      let tree = renderStudio()
      flushDriver(driver, cleanups)
      tree = renderStudio()

      // No draft card in left room list
      const navNode = findNode(tree, (n) => n.type === 'nav')
      ok(navNode, 'left room navigator rendered')
      eq(findNode(navNode, (n) => n.props?.['data-testid'] === 'site-plan-draft-card'), null, 'no draft card when saved site plan exists')
      eq(textOf(navNode).includes(SYNTH_DRAFT_SITE_ENTRY.name), false, 'no "Site plan — draft" text anywhere in nav')
      ok(textOf(navNode).includes('Site Plan (A100.2)'), 'saved Site Plan (A100.2) card shown')

      // Modal opened with hasSavedSitePlan === true -> mount modal and verify 0 lookup calls
      const modalNode = findNode(tree, (n) => n.type === SiteEditorModal)
      ok(modalNode, 'SiteEditorModal opened')
      eq(modalNode.props.hasSavedSitePlan, true, 'CanvasStudio passes hasSavedSitePlan=true')

      const modalDriver = makeDriver()
      const modalCleanups = []
      globalThis.__scHookDriver = modalDriver
      try {
        resetIndices(modalDriver)
        SiteEditorModal(modalNode.props)
        flushDriver(modalDriver, modalCleanups)
        await new Promise((r) => setTimeout(r, 25))
        resetIndices(modalDriver)
        SiteEditorModal(modalNode.props)
      } finally {
        for (const c of modalCleanups) {
          try {
            c()
          } catch {}
        }
        globalThis.__scHookDriver = driver
      }

      eq([repullCalls, siteInfoCalls], [0, 0], 'zero lookup or site-info requests on a project with a saved site plan')
    })
  } finally {
    for (const c of cleanups) {
      try {
        c()
      } catch {}
    }
    delete globalThis.__scHookDriver
    globalThis.fetch = origFetch
  }
})

await run()
