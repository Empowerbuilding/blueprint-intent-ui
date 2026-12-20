// Stage A (A7): createProject redirects a newly created project straight to /projects/<newId>/canvas
// while preserving existing validation error redirects.
import { test, eq, ok, run, redirectOf } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, setEnv, portalFor, MICHAEL, MITCH } from '../test-support/seeds.mjs'

const { createProject } = await import('@/app/actions')

const form = (fields) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, String(v))
  return data
}

const withPortalEnv = (fn) => async () => {
  const restore = setEnv({
    PREFILL_SECRET: 'prefill-secret',
    PORTAL_URL: 'https://portal.test',
    PORTAL_SUPABASE_SERVICE_KEY: 'portal-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    NEXT_PUBLIC_SUPABASE_URL: 'https://db.test',
    INTENT_NOTIFY_CHANNEL: null,
  })
  try {
    await fn()
  } finally {
    restore()
    delete globalThis.fetch
    selectDb(null)
  }
}

test('slim create project: redirects to /projects/<newId>/canvas on creation', withPortalEnv(async () => {
  const db = createFakeDb(emitSeed())
  db.state.user = { id: 'u-' + MITCH.id, email: MITCH.email }
  selectDb(db)
  portalFor({ MICHAEL, MITCH })

  let redirectedTo = null
  try {
    await createProject(form({ name: 'Slim Ranch', client: 'Barnhaus Client', process: 'd1_to_d2' }))
  } catch (err) {
    redirectedTo = redirectOf(err)
  }

  const created = db.rows('intent_projects').find((p) => p.name === 'Slim Ranch')
  ok(created && created.id, 'new project row was inserted')
  eq(redirectedTo, `/projects/${created.id}/canvas`)
}))

test('slim create project: keeps process validation error redirect to /projects?process_error=...', withPortalEnv(async () => {
  const db = createFakeDb(emitSeed())
  db.state.user = { id: 'u-' + MICHAEL.id, email: MICHAEL.email }
  selectDb(db)
  portalFor({ MICHAEL, MITCH })

  let redirectedTo = null
  try {
    await createProject(form({ name: 'Bad Process House', client: 'Client', process: '' }))
  } catch (err) {
    redirectedTo = redirectOf(err)
  }

  ok(String(redirectedTo).startsWith('/projects?process_error='), 'redirects to /projects?process_error=...')
  eq(db.rows('intent_projects').filter((p) => p.name === 'Bad Process House').length, 0)
}))

test('slim create project: keeps missing owner channel error redirect unchanged', withPortalEnv(async () => {
  const db = createFakeDb(emitSeed())
  db.state.user = { id: 'u-' + MICHAEL.id, email: MICHAEL.email }
  selectDb(db)
  portalFor({})

  let redirectedTo = null
  try {
    await createProject(form({ name: 'Unmapped Owner House', client: 'Client', process: 'd1_to_d2' }))
  } catch (err) {
    redirectedTo = redirectOf(err)
  }

  ok(String(redirectedTo).startsWith('/projects?process_error='), 'redirects to /projects?process_error=...')
  eq(db.rows('intent_projects').filter((p) => p.name === 'Unmapped Owner House').length, 0)
}))

await run()
