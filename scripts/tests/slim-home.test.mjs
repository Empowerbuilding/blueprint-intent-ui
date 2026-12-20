// Stage A (A2): / redirects to the newest project's canvas (/projects/<newest-id>/canvas),
// /projects when none exist, or /login when signed out; /decisions renders the Decisions inbox page.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run, redirectOf } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__slimCreateEl = createElement
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

standInFor({
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__slimCreateEl('a', { href, ...rest }, children) }",
  ),
})

const { default: HomePage } = await import('@/app/(app)/page')
const { default: DecisionsPage } = await import('@/app/(app)/decisions/page')

const catchRedirect = async (fn) => {
  try {
    await fn()
    return null
  } catch (err) {
    return redirectOf(err)
  }
}

test('slim home: / redirects a signed-out visitor to /login', async () => {
  const db = createFakeDb(emitSeed())
  db.state.user = null
  selectDb(db)
  try {
    const to = await catchRedirect(() => HomePage())
    eq(to, '/login')
  } finally {
    selectDb(null)
  }
})

test('slim home: / redirects a signed-in visitor to /projects/<newest-id>/canvas', async () => {
  const db = createFakeDb(emitSeed())
  db.rows('intent_projects').splice(
    0,
    1,
    { id: 'proj-older', name: 'Older House', created_at: '2026-12-10T00:00:00Z', status: 'draft', process: 'd1_build', emitted_version: 0 },
    { id: 'proj-newest', name: 'Newest House', created_at: '2026-12-19T12:00:00Z', status: 'draft', process: 'd1_build', emitted_version: 0 },
    { id: 'proj-middle', name: 'Middle House', created_at: '2026-12-15T00:00:00Z', status: 'draft', process: 'd1_build', emitted_version: 0 },
  )
  selectDb(db)
  try {
    const to = await catchRedirect(() => HomePage())
    eq(to, '/projects/proj-newest/canvas')
  } finally {
    selectDb(null)
  }
})

test('slim home: / redirects to /projects when there are no projects yet', async () => {
  const db = createFakeDb({ ...emitSeed(), intent_projects: [] })
  selectDb(db)
  try {
    const to = await catchRedirect(() => HomePage())
    eq(to, '/projects')
  } finally {
    selectDb(null)
  }
})

test('slim home: /decisions renders the Decisions page', async () => {
  const db = createFakeDb({
    ...emitSeed(),
    intent_lesson_approvers: [],
    intent_lessons: [],
  })
  selectDb(db)
  try {
    const tree = await DecisionsPage()
    const html = renderToStaticMarkup(tree)
    ok(html.includes('Decisions'), 'renders Decisions heading')
    ok(html.includes('What needs a human decision'), 'renders Decisions eyebrow')
    ok(html.includes('Waiting on you'), 'renders Waiting on you section')
  } finally {
    selectDb(null)
  }
})

await run()
