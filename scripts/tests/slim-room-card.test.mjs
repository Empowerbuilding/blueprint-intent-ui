// Stage A (A3, A4, A5): buildRoomIdByCode + roomCardHref resolve board rooms and omit unmapped rooms;
// ProjectCanvasPage selects id from intent_rooms and passes roomIdByCode to CanvasStudio.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, houseRow, roomRow } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__slimCreateEl = createElement
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

standInFor({
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__slimCreateEl('a', { href, ...rest }, children) }",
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
})

const { buildRoomIdByCode, roomCardHref } = await import('@/lib/canvas/slim')
const { default: ProjectCanvasPage } = await import('@/app/(app)/projects/[id]/canvas/page')

test('slim room card: buildRoomIdByCode maps trimmed non-empty section_code to trimmed non-empty id', () => {
  const map = buildRoomIdByCode([
    { id: ' r-114 ', section_code: ' 114 ' },
    { id: 'r-bath', section_code: 'RM 115' },
    { id: '', section_code: '116' },
    { id: 'r-empty', section_code: '   ' },
    {},
  ])
  eq(map, { '114': 'r-114', 'RM 115': 'r-bath' })
})

test('slim room card: roomCardHref returns /projects/<projectId>/rooms/<roomId> for mapped rooms and null otherwise', () => {
  const map = { '114': 'uuid-114', 'RM 115': 'uuid-115', B1: 'uuid-b1' }

  // Matches via room.id when canvas code is "RM 114" and board section_code is "114"
  eq(roomCardHref('proj-1', map, { id: '114', code: 'RM 114' }), '/projects/proj-1/rooms/uuid-114')
  // Matches via room.code directly (exact & case-insensitive)
  eq(roomCardHref('proj-1', map, { id: '115', code: 'rm 115' }), '/projects/proj-1/rooms/uuid-115')
  // Matches string code argument
  eq(roomCardHref('proj-1', map, 'b1'), '/projects/proj-1/rooms/uuid-b1')

  // Returns null for unmapped room or missing inputs
  eq(roomCardHref('proj-1', map, { id: '999', code: 'RM 999' }), null)
  eq(roomCardHref('', map, { id: '114', code: '114' }), null)
  eq(roomCardHref('proj-1', null, { id: '114', code: '114' }), null)
  eq(roomCardHref('proj-1', map, null), null)
})

test('slim room card: ProjectCanvasPage selects intent_rooms.id and passes roomIdByCode to CanvasStudio', async () => {
  const seed = emitSeed({
    rooms: [
      houseRow(),
      roomRow(101, { name: 'Kitchen' }),
      { ...roomRow(114, { name: 'Master Bath' }), id: 'board-room-114', section_code: '114' },
    ],
  })
  seed.intent_projects[0].house_shell = { walls: [{ x1: 0, y1: 0, x2: 10, y2: 0 }], rooms: [] }
  const db = createFakeDb(seed)
  selectDb(db)
  try {
    const element = await ProjectCanvasPage({ params: Promise.resolve({ id: 'p1' }) })
    eq(element.props.projectId, 'p1')
    // fake-db projects only columns listed in .select(...), so populated IDs prove intent_rooms.id was selected
    eq(element.props.roomIdByCode, {
      HOUSE: 'house',
      '101': 'room101',
      '114': 'board-room-114',
    })

    const roomsSelect = db.state.calls.find((c) => c.table === 'intent_rooms' && c.op === 'select')
    eq(roomsSelect?.filters, [{ op: 'eq', col: 'project_id', val: 'p1' }])

    // With house_shell present, CanvasStudio renders immediately: verify A3 & A5 header buttons render
    const html = renderToStaticMarkup(element)
    ok(html.includes('data-testid="more-tabs"'), 'renders More tabs button')
    ok(html.includes('data-testid="btn-new-project"') && html.includes('href="/projects"'), 'renders New project link')
    ok(html.includes('data-testid="btn-project-board"') && html.includes('href="/projects/p1"'), 'renders Project board link')
    ok(html.includes('data-testid="btn-pictures"') && html.includes('href="/projects/p1/images"'), 'renders Pictures link')
    ok(html.includes('data-testid="btn-lock-emit"') && html.includes('href="/projects/p1/emit"'), 'renders Lock & Emit link')
  } finally {
    selectDb(null)
  }
})

await run()
