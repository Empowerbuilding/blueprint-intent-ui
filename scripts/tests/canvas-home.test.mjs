// The canvas is home (20 December 2026, Mitch: "it should always be the canvas ... whenever you click it to
// another page and look at it and then click back, it goes back to the canvas"):
// - `/` and `/canvas` open the canvas this browser had open last (else the newest project's)
// - every page reached from the canvas carries a "← Canvas" link back to it
// - a project on the project list opens on its canvas
// - the canvas remembers the tab and the room of a browser tab, and a link's room wins over them
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run, redirectOf } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__canvasHomeEl = createElement
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)
// the room card reads the canvas engine; the shared stand-in has no engineState, so this file adds it (engine down)
const engineStub = moduleUrl(
  "export * from '" + new URL('../test-support/stubs/canvas-engine.mjs', import.meta.url).href + "'; export async function engineState() { return { ok: false, code: 'engine_unavailable', error: 'no engine in a test' } }",
)

standInFor({
  '@/lib/canvas/engine': engineStub,
  // the notice banner reads the address bar through the router, which a plain server render does not have
  '@/components/action-notice': moduleUrl('export function ActionNotice() { return null }'),
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__canvasHomeEl('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    [
      "const thrown = (kind, url) => { const e = new Error('NEXT_' + kind); e.redirect = url || null; e.kind = kind; return e }",
      "export function redirect(url) { throw thrown('REDIRECT', url) }",
      "export function permanentRedirect(url) { throw thrown('REDIRECT', url) }",
      "export function notFound() { throw thrown('NOT_FOUND', null) }",
      "export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} } }",
      "export function usePathname() { return '/projects/p1/canvas' }",
    ].join('; '),
  ),
})

const slim = await import('@/lib/canvas/slim')
const { canvasHref, lastCanvasCookie, lastCanvasIdOf, findCanvasRoom, readCanvasPlace, writeCanvasPlace, rememberedRoomId } = slim
const { canvasHomeHref } = await import('@/lib/canvas-home')
const { createClient } = await import('@/lib/supabase/server')
const { default: HomePage } = await import('@/app/(app)/page')
const { default: CanvasPage } = await import('@/app/(app)/canvas/page')
const { default: ProjectsPage } = await import('@/app/(app)/projects/page')
const { default: ProjectPage } = await import('@/app/(app)/projects/[id]/page')
const { default: EmitPage } = await import('@/app/(app)/projects/[id]/emit/page')
const { default: ImagesPage } = await import('@/app/(app)/projects/[id]/images/page')
const { default: RoomPage } = await import('@/app/(app)/projects/[id]/rooms/[roomId]/page')
const { default: SheetCardPage } = await import('@/app/(app)/projects/[id]/sheetcard/[key]/page')
const { RulebookHeader } = await import('@/components/rulebook-header')
const { BlueprintHeader } = await import('@/components/blueprint-header')

const COOKIE = 'intent_last_canvas'
const jar = (values) => {
  globalThis.__codieCookies = new Map(Object.entries(values || {}))
}
/** three projects; the newest is not the one in the middle */
const threeProjects = (extra) => [
  { id: 'proj-older', name: 'Older House', client: null, created_at: '2026-12-10T00:00:00Z', status: 'draft', process: 'd1_build', emitted_version: 0 },
  { id: 'proj-middle', name: 'Middle House', client: null, created_at: '2026-12-15T00:00:00Z', status: 'draft', process: 'd1_build', emitted_version: 0 },
  { id: 'proj-newest', name: 'Newest House', client: null, created_at: '2026-12-19T12:00:00Z', status: 'draft', process: 'd1_build', emitted_version: 0 },
  ...(extra || []),
]
const withProjects = (ids) => {
  const db = createFakeDb(emitSeed())
  db.rows('intent_projects').splice(0, 1, ...threeProjects().filter((p) => ids.includes(p.id)))
  return db
}
/** the in-memory database has no `.not`; these pages ask "is not null" with it */
const withNot = (db) => {
  const origFrom = db.client.from.bind(db.client)
  db.client.from = (table) => {
    const q = origFrom(table)
    q.not = (col, op, val) => (op === 'is' ? q.neq(col, val) : q)
    return q
  }
  return db
}
const catchRedirect = async (fn) => {
  try {
    await fn()
    return null
  } catch (err) {
    return redirectOf(err)
  }
}

const text = (s) => s.replace(/<[^>]+>/g, '').replace(/<!--.*?-->/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
/** the addresses of every anchor whose words are "← Canvas" */
const canvasLinks = (html) =>
  [...html.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].filter((m) => text(m[2]) === '← Canvas').map((m) => m[1])

// ---- addresses -------------------------------------------------------------------------------

test('canvas home: canvasHref is the address of a project\'s canvas, and ?room= names the room it opens on', () => {
  eq(canvasHref('p1'), '/projects/p1/canvas')
  eq(canvasHref(' p1 '), '/projects/p1/canvas')
  eq(canvasHref('p1', '106'), '/projects/p1/canvas?room=106')
  eq(canvasHref('p1', 'RM 114'), '/projects/p1/canvas?room=RM%20114')
  eq(canvasHref('p1', '  '), '/projects/p1/canvas')
  eq(canvasHref('p1', null), '/projects/p1/canvas')
})

test('canvas home: the last-canvas cookie names its cookie and its project, and a value that is not an id is ignored', () => {
  eq(lastCanvasCookie('proj-middle'), COOKIE + '=proj-middle; path=/; max-age=31536000; samesite=lax; secure')
  eq(lastCanvasCookie('proj-middle', false), COOKIE + '=proj-middle; path=/; max-age=31536000; samesite=lax')
  eq(lastCanvasIdOf('proj-middle'), 'proj-middle')
  eq(lastCanvasIdOf(' proj-middle '), 'proj-middle')
  eq(lastCanvasIdOf('6F1C2D3E-4a5b-6c7d-8e9f-0a1b2c3d4e5f'), '6F1C2D3E-4a5b-6c7d-8e9f-0a1b2c3d4e5f')
  for (const bad of [undefined, null, '', '   ', "x' OR 1=1", 'a;b', 'a b', 'x'.repeat(65), '%E0%A4%A']) {
    eq(lastCanvasIdOf(bad), null)
  }
})

// ---- which canvas `/` opens --------------------------------------------------------------------

test('canvas home: with no last-canvas cookie the home is the newest project\'s canvas', async () => {
  const db = withProjects(['proj-older', 'proj-newest', 'proj-middle'])
  selectDb(db)
  try {
    eq(await canvasHomeHref(await createClient(), null), '/projects/proj-newest/canvas')
  } finally {
    selectDb(null)
  }
})

test('canvas home: the last-canvas cookie opens that project\'s canvas, also when it is not the newest', async () => {
  const db = withProjects(['proj-older', 'proj-newest', 'proj-middle'])
  selectDb(db)
  try {
    eq(await canvasHomeHref(await createClient(), 'proj-middle'), '/projects/proj-middle/canvas')
  } finally {
    selectDb(null)
  }
})

test('canvas home: a last-canvas cookie for a project that no longer exists opens the newest project\'s canvas', async () => {
  const db = withProjects(['proj-older', 'proj-newest'])
  selectDb(db)
  try {
    eq(await canvasHomeHref(await createClient(), 'proj-gone'), '/projects/proj-newest/canvas')
  } finally {
    selectDb(null)
  }
})

test('canvas home: with no project there is no canvas to open', async () => {
  const db = createFakeDb({ ...emitSeed(), intent_projects: [] })
  selectDb(db)
  try {
    eq([await canvasHomeHref(await createClient(), null), await canvasHomeHref(await createClient(), 'proj-gone')], [null, null])
  } finally {
    selectDb(null)
  }
})

test('canvas home: / sends a signed-out visitor to /login', async () => {
  const db = withProjects(['proj-newest'])
  db.state.user = null
  selectDb(db)
  try {
    jar({})
    eq(await catchRedirect(() => HomePage()), '/login')
  } finally {
    selectDb(null)
  }
})

test('canvas home: / opens the canvas of the project in the cookie', async () => {
  const db = withProjects(['proj-older', 'proj-newest', 'proj-middle'])
  selectDb(db)
  try {
    jar({ [COOKIE]: 'proj-middle' })
    eq(await catchRedirect(() => HomePage()), '/projects/proj-middle/canvas')
    eq(await catchRedirect(() => CanvasPage()), '/projects/proj-middle/canvas')
  } finally {
    selectDb(null)
  }
})

test('canvas home: / and /canvas open the newest project\'s canvas when the browser has no cookie or a stale one', async () => {
  const db = withProjects(['proj-older', 'proj-newest', 'proj-middle'])
  selectDb(db)
  try {
    jar({})
    eq([await catchRedirect(() => HomePage()), await catchRedirect(() => CanvasPage())], ['/projects/proj-newest/canvas', '/projects/proj-newest/canvas'])
    jar({ [COOKIE]: 'proj-gone', other: 'x' })
    eq([await catchRedirect(() => HomePage()), await catchRedirect(() => CanvasPage())], ['/projects/proj-newest/canvas', '/projects/proj-newest/canvas'])
  } finally {
    selectDb(null)
  }
})

test('canvas home: / sends a visitor to /projects when there are no projects yet', async () => {
  const db = createFakeDb({ ...emitSeed(), intent_projects: [] })
  selectDb(db)
  try {
    jar({})
    eq(await catchRedirect(() => HomePage()), '/projects')
  } finally {
    selectDb(null)
  }
})

// ---- every page leads back to the canvas --------------------------------------------------------

const render = async (Component, props) => renderToStaticMarkup(await Component(props))
const idParams = (extra) => ({ params: Promise.resolve({ id: 'p1', ...(extra || {}) }), searchParams: Promise.resolve({}) })

test('canvas home: Lock & Emit, Pictures and the project board each carry one link "← Canvas" to this project\'s canvas', async () => {
  const db = withNot(createFakeDb(emitSeed({ rooms: [
    { id: 'house', project_id: 'p1', section_code: 'HOUSE', name: 'House-Level (global)', review_state: 'confirmed', sort_order: 0, model_state: {} },
    { id: 'room101', project_id: 'p1', section_code: '101', name: 'Kitchen 101', role: 'kitchen', needs_2d: true, review_state: '2d_approved', sort_order: 1, model_state: {}, level: 'Level 1', sheet_group: 'A107' },
  ] })))
  selectDb(db)
  try {
    const emitHtml = await render(EmitPage, idParams())
    const imgHtml = await render(ImagesPage, idParams())
    const boardHtml = await render(ProjectPage, idParams())
    eq(canvasLinks(emitHtml), ['/projects/p1/canvas'])
    eq(canvasLinks(imgHtml), ['/projects/p1/canvas'])
    eq(canvasLinks(boardHtml), ['/projects/p1/canvas'])
    ok(text(emitHtml).includes('Example'), 'Lock & Emit still names its project in the header')
    ok(text(imgHtml).includes('Example'), 'Pictures still names its project in the header')
  } finally {
    selectDb(null)
  }
})

test('canvas home: a room card leads back to the canvas opened on that room; the house row leads to the canvas', async () => {
  selectDb(withNot(createFakeDb(emitSeed())))
  try {
    const roomHtml = await render(RoomPage, idParams({ roomId: 'room101' }))
    eq(canvasLinks(roomHtml), ['/projects/p1/canvas?room=101'])
    ok(text(roomHtml).includes('Example · 101'), 'a room card names its project and section code')
    eq(canvasLinks(await render(RoomPage, idParams({ roomId: 'house' }))), ['/projects/p1/canvas'])
  } finally {
    selectDb(null)
  }
})

test('canvas home: a sheet card carries one link "← Canvas" to this project\'s canvas', async () => {
  selectDb(withNot(createFakeDb(emitSeed())))
  try {
    const cardHtml = await render(SheetCardPage, idParams({ key: 'cover' }))
    eq(canvasLinks(cardHtml), ['/projects/p1/canvas'])
    ok(text(cardHtml).includes('Example'), 'a sheet card names its project')
  } finally {
    selectDb(null)
  }
})

test('canvas home: on the project list a project opens on its canvas and the way back is "← Canvas"', async () => {
  const db = withProjects(['proj-older', 'proj-newest'])
  selectDb(db)
  try {
    const html = await render(ProjectsPage, { searchParams: Promise.resolve({}) })
    eq(canvasLinks(html), ['/canvas'])
    const cards = [...html.matchAll(/<a href="(\/projects\/[^"]+)" class="group card/g)].map((m) => m[1]).sort()
    eq(cards, ['/projects/proj-newest/canvas', '/projects/proj-older/canvas'])
    ok(!html.includes('href="/projects/proj-newest"'), 'no card still opens the project board')
  } finally {
    selectDb(null)
  }
})

test('canvas home: the project list has no way back to a canvas while there is no project', async () => {
  selectDb(createFakeDb({ ...emitSeed(), intent_projects: [] }))
  try {
    eq(canvasLinks(await render(ProjectsPage, { searchParams: Promise.resolve({}) })), [])
  } finally {
    selectDb(null)
  }
})

test('canvas home: the Rulebook and Blueprint pages carry a link "← Canvas"', () => {
  eq(canvasLinks(renderToStaticMarkup(createElement(RulebookHeader, { active: 'checks' }))), ['/canvas'])
  eq(canvasLinks(renderToStaticMarkup(createElement(BlueprintHeader, { active: 'changes', toAccept: 0 }))), ['/canvas'])
})

// ---- where a tab left the canvas ---------------------------------------------------------------

const memoryStore = () => {
  const map = new Map()
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, v) } }
}

test('canvas home: a place is remembered per project and read back; what is not a place reads as nothing', () => {
  const store = memoryStore()
  eq(readCanvasPlace(store, 'p1'), null)
  writeCanvasPlace(store, 'p1', { mode: 'rooms', room: '106' })
  writeCanvasPlace(store, 'p2', { mode: 'shell', room: null })
  eq(readCanvasPlace(store, 'p1'), { mode: 'rooms', room: '106' })
  eq(readCanvasPlace(store, 'p2'), { mode: 'shell', room: null })
  eq(readCanvasPlace(store, 'p3'), null)

  for (const bad of ['', '{', 'null', '[]', '{"mode":"nope","room":"106"}', '{"room":"106"}', 'x'.repeat(501)]) {
    store.setItem('intent_canvas_place:bad', bad)
    eq(readCanvasPlace(store, 'bad'), null)
  }
  // a tab with no room that is a word: the tab comes back, no room does
  store.setItem('intent_canvas_place:noroom', '{"mode":"rooms","room":5}')
  eq(readCanvasPlace(store, 'noroom'), { mode: 'rooms', room: null })
  eq(readCanvasPlace(null, 'p1'), null)
  eq(readCanvasPlace(undefined, 'p1'), null)
  eq(readCanvasPlace(store, ''), null)
})

test('canvas home: a store that cannot be read or written does not stop the canvas', () => {
  const broken = { getItem() { throw new Error('refused') }, setItem() { throw new Error('full') } }
  eq(readCanvasPlace(broken, 'p1'), null)
  writeCanvasPlace(broken, 'p1', { mode: 'rooms', room: '106' })
})

test('canvas home: the remembered room opens again while the project still has it', () => {
  eq(rememberedRoomId({ mode: 'rooms', room: '106' }, ['104', '106', '114']), '106')
  eq(rememberedRoomId({ mode: 'rooms', room: '999' }, ['104', '106']), null)
  eq(rememberedRoomId({ mode: 'shell', room: null }, ['104']), null)
  eq(rememberedRoomId(null, ['104']), null)
  const rooms = [
    { id: 'r-wb3', code: 'B3' },
    { id: '114', code: 'RM 114' },
  ]
  eq(findCanvasRoom(rooms, 'r-wb3')?.id, 'r-wb3')
  eq(findCanvasRoom(rooms, 'b3')?.id, 'r-wb3')
  eq(findCanvasRoom(rooms, '114')?.id, '114')
  eq(findCanvasRoom(rooms, 'rm 114')?.id, '114')
  eq(findCanvasRoom(rooms, '999'), null)
})

test('canvas home: CanvasStudio reads the browser storage only after it opened (a server render names neither)', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../../src/components/canvas/live/CanvasStudio.tsx', import.meta.url), 'utf8')
  const outside = source
    .replace(/useEffect\(\(\) => \{[\s\S]*?\n  \}, \[[^\]]*\]\)/g, '')
    .replace(/const refresh = useCallback\(async \(\) => \{[\s\S]*?\n  \}, \[projectId\]\)/g, '')
  for (const word of ['sessionStorage', 'document.cookie', 'placeRef.current =']) {
    eq(outside.includes(word), false)
  }
  ok(source.includes('lastCanvasCookie(projectId'), 'the canvas tells the browser which project it opened')
  ok(source.includes('if (!linked && placeRef.current) setMode(placeRef.current.mode)'), 'a link with a room wins over the remembered tab')
})

await run()
