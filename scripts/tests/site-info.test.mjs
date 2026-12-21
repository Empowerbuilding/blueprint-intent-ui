// siteinfo1app (20 December 2026): Project Board "Site information" card,
// lot address save/display, survey/plat + rough sketch upload validation,
// strict project-scoped privacy enforcement, and Blueprint read-only hand-over.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { createFakeDb } from '../test-support/fake-db.mjs'
import { selectDb } from '../test-support/current.mjs'
import { emitSeed, setEnv } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__siteInfoCreateEl = createElement
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

standInFor({
  '@/components/action-notice': moduleUrl('export function ActionNotice() { return null }'),
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__siteInfoCreateEl('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    [
      "const thrown = (kind, url) => { const e = new Error('NEXT_' + kind); e.redirect = url || null; e.kind = kind; return e }",
      "export function redirect(url) { throw thrown('REDIRECT', url) }",
      "export function permanentRedirect(url) { throw thrown('REDIRECT', url) }",
      "export function notFound() { throw thrown('NOT_FOUND', null) }",
      "export function useRouter() { return { push() {}, replace() {}, refresh() {} } }",
      "export function usePathname() { return '/projects/p1' }",
    ].join('; '),
  ),
})

const { GET: getSiteInfo, PUT: putSiteInfo } = await import('@/app/api/projects/[id]/site-info/route')
const { GET: getSiteFile, POST: postSiteFile } = await import('@/app/api/projects/[id]/site-info/[slot]/route')
const { SiteInfoCard } = await import('@/components/site-info-card')
const { default: ProjectPage } = await import('@/app/(app)/projects/[id]/page')
const { MAX_SITE_FILE_BYTES, validateSiteUpload } = await import('@/lib/site-info')

// Valid magic-byte fixtures
const SAMPLE_PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'utf8')
const SAMPLE_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
])
const SAMPLE_JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9])
const SAMPLE_WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x14, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ', 'ascii'),
  Buffer.from([0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
])

const USER_MITCH = { id: 'u-mitch', email: 'mitchell@barnhaussteelbuilders.com' }
const USER_MICHAEL = { id: 'u-michael', email: 'michael@barnhaussteelbuilders.com' }
const USER_P1_OWNER = { id: 'u-owner-p1', email: 'client-p1@example.test' }
const USER_P2_OTHER = { id: 'u-owner-p2', email: 'client-p2@example.test' }

function baseSeed() {
  const s = emitSeed()
  s.intent_projects = [
    {
      id: 'p1',
      name: 'Synatschk',
      client: 'Synatschk',
      emitted_version: 0,
      process: 'd1_to_d2',
      status: 'intake',
      created_by: USER_P1_OWNER.id,
      created_at: '2026-12-20T00:00:00Z',
    },
    {
      id: 'p2',
      name: 'Other Ranch',
      client: 'Other',
      emitted_version: 0,
      process: 'd1_to_d2',
      status: 'intake',
      created_by: USER_P2_OTHER.id,
      created_at: '2026-12-20T01:00:00Z',
    },
  ]
  s.intent_approvers = [
    { user_id: USER_MITCH.id, email: USER_MITCH.email, name: 'Mitch' },
    { user_id: USER_MICHAEL.id, email: USER_MICHAEL.email, name: 'Michael' },
  ]
  s.intent_project_site_info = []
  s.intent_run_phases = []
  return s
}

async function withSiteDb(user, fn) {
  const db = createFakeDb(baseSeed())
  const origFrom = db.client.from.bind(db.client)
  db.client.from = (table) => {
    const q = origFrom(table)
    q.not = (col, op, val) => (op === 'is' ? q.neq(col, val) : q)
    return q
  }
  db.state.user = user
  selectDb(db)
  const restore = setEnv({
    PREFILL_SECRET: 'prefill-secret-test',
    NEXT_PUBLIC_SUPABASE_URL: 'https://db.test',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-test',
  })
  try {
    await fn(db)
  } finally {
    restore()
    selectDb(null)
  }
}

function makeUploadRequest(projectId, slot, fileName, mimeType, bytes, headers = {}) {
  const form = new FormData()
  form.append('file', new File([bytes], fileName, { type: mimeType }))
  return new Request(`http://test.local/api/projects/${projectId}/site-info/${slot}`, {
    method: 'POST',
    headers,
    body: form,
  })
}

// ---- 1. Saving and showing the lot address on the Project Board ----

test('site info address: saves street, city, state and ZIP and renders on SiteInfoCard + ProjectPage with no public storage URL', () =>
  withSiteDb(USER_MITCH, async (db) => {
    const putRes = await putSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          street: '  1420 Ranch Road 1376 ',
          city: ' Fredericksburg ',
          state: ' TX ',
          zip: ' 78624 ',
        }),
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    eq(putRes.status, 200)
    const putBody = await putRes.json()
    eq(putBody.ok, true)
    eq(
      [
        putBody.site_info.address.street,
        putBody.site_info.address.city,
        putBody.site_info.address.state,
        putBody.site_info.address.zip,
        putBody.site_info.address.formatted,
        putBody.site_info.address.updated_by,
      ],
      [
        '1420 Ranch Road 1376',
        'Fredericksburg',
        'TX',
        '78624',
        '1420 Ranch Road 1376, Fredericksburg, TX 78624',
        USER_MITCH.email,
      ],
    )
    eq(db.rows('intent_project_site_info').length, 1)

    // Render SiteInfoCard markup directly
    const cardHtml = renderToStaticMarkup(createElement(SiteInfoCard, { projectId: 'p1', initial: putBody.site_info }))
    ok(cardHtml.includes('Site information'), 'renders card heading')
    ok(cardHtml.includes('1/3 on file'), 'shows 1/3 progress pill')
    ok(cardHtml.includes('1420 Ranch Road 1376, Fredericksburg, TX 78624'), 'shows formatted lot address')
    ok(cardHtml.includes('value="1420 Ranch Road 1376"'), 'populates street input')
    ok(cardHtml.includes('value="Fredericksburg"'), 'populates city input')
    ok(cardHtml.includes('value="TX"'), 'populates state input')
    ok(cardHtml.includes('value="78624"'), 'populates zip input')
    eq(cardHtml.includes('/storage/v1/object/public/'), false)

    // Render full ProjectPage server component and verify SiteInfoCard is mounted with saved data
    const pageTree = await ProjectPage({
      params: Promise.resolve({ id: 'p1' }),
      searchParams: Promise.resolve({}),
    })
    const pageHtml = renderToStaticMarkup(pageTree)
    ok(pageHtml.includes('data-testid="site-info-card"'), 'ProjectPage renders SiteInfoCard')
    ok(pageHtml.includes('1420 Ranch Road 1376, Fredericksburg, TX 78624'), 'ProjectPage shows saved address')
    eq(pageHtml.includes('/storage/v1/object/public/'), false)
  }))

test('site info address: rejects malformed ZIP or oversized street without writing', () =>
  withSiteDb(USER_MICHAEL, async (db) => {
    const badZip = await putSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ street: '100 Main', city: 'Austin', state: 'TX', zip: '<script>' }),
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    eq(badZip.status, 400)

    const longStreet = await putSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ street: 'A'.repeat(205), city: 'Austin', state: 'TX', zip: '78701' }),
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    eq(longStreet.status, 400)
    eq(db.rows('intent_project_site_info').length, 0)
  }))

// ---- 2. Upload rules: picture and PDF accepted where allowed; wrong types & oversized files refused ----

test('site info uploads: survey accepts PDF and picture (PNG/JPG/WEBP), records date & uploader, replaces cleanly, and preserves address', () =>
  withSiteDb(USER_MITCH, async (db) => {
    // Save address first
    await putSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ street: '500 Oak Ridge', city: 'Boerne', state: 'TX', zip: '78006' }),
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )

    // Upload PDF survey
    const pdfRes = await postSiteFile(
      makeUploadRequest('p1', 'survey', 'synatschk-plat.pdf', 'application/pdf', SAMPLE_PDF),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    eq(pdfRes.status, 200)
    const pdfJson = await pdfRes.json()
    eq(
      [
        pdfJson.ok,
        pdfJson.site_info.survey.file_name,
        pdfJson.site_info.survey.mime_type,
        pdfJson.site_info.survey.size_bytes,
        pdfJson.site_info.survey.uploaded_by,
        Boolean(pdfJson.site_info.survey.uploaded_at),
        pdfJson.site_info.address.street,
      ],
      [true, 'synatschk-plat.pdf', 'application/pdf', SAMPLE_PDF.length, USER_MITCH.email, true, '500 Oak Ridge'],
    )
    const firstPath = db.rows('intent_project_site_info')[0].survey_storage_path
    ok(firstPath.startsWith('p1/survey/'), 'stored under project-scoped survey prefix')
    eq(db.state.files.has(firstPath), true)

    // Replace PDF survey with a PNG survey image (added by Michael); old file is cleaned up
    db.state.user = USER_MICHAEL
    const pngRes = await postSiteFile(
      makeUploadRequest('p1', 'survey', 'updated survey photo.png', 'image/png', SAMPLE_PNG),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    eq(pngRes.status, 200)
    const pngJson = await pngRes.json()
    const secondPath = db.rows('intent_project_site_info')[0].survey_storage_path
    eq(
      [
        pngJson.site_info.survey.file_name,
        pngJson.site_info.survey.mime_type,
        pngJson.site_info.survey.uploaded_by,
        pngJson.site_info.address.city,
        db.state.files.has(firstPath),
        db.state.files.has(secondPath),
      ],
      ['updated_survey_photo.png', 'image/png', USER_MICHAEL.email, 'Boerne', false, true],
    )

    // Upload rough sketch (JPEG) and verify all 3 items stand together
    const sketchRes = await postSiteFile(
      makeUploadRequest('p1', 'sketch', 'hand-sketch.jpg', 'image/jpeg', SAMPLE_JPG),
      { params: Promise.resolve({ id: 'p1', slot: 'sketch' }) },
    )
    eq(sketchRes.status, 200)
    const sketchJson = await sketchRes.json()
    eq(
      [
        sketchJson.site_info.sketch.file_name,
        sketchJson.site_info.sketch.mime_type,
        sketchJson.site_info.survey.file_name,
        sketchJson.site_info.address.zip,
      ],
      ['hand-sketch.jpg', 'image/jpeg', 'updated_survey_photo.png', '78006'],
    )

    const cardHtml = renderToStaticMarkup(createElement(SiteInfoCard, { projectId: 'p1', initial: sketchJson.site_info }))
    ok(cardHtml.includes('3/3 on file'), 'card shows 3/3 on file')
    ok(cardHtml.includes('updated_survey_photo.png'), 'card shows survey filename')
    ok(cardHtml.includes('hand-sketch.jpg'), 'card shows sketch filename')
    ok(cardHtml.includes(`by ${USER_MICHAEL.email}`), 'card shows who added the file')
    ok(cardHtml.includes('href="/api/projects/p1/site-info/survey"'), 'survey open link uses private route')
    ok(cardHtml.includes('href="/api/projects/p1/site-info/survey?download=1"'), 'survey download link uses private route')
    ok(cardHtml.includes('href="/api/projects/p1/site-info/sketch"'), 'sketch open link uses private route')
    eq(cardHtml.includes('/storage/v1/object/'), false)
  }))

test('site info uploads: WEBP picture is accepted for sketch, while PDF, SVG, HTML, text and disguised files are refused', () =>
  withSiteDb(USER_MITCH, async (db) => {
    const webpOk = await postSiteFile(
      makeUploadRequest('p1', 'sketch', 'utilities.webp', 'image/webp', SAMPLE_WEBP),
      { params: Promise.resolve({ id: 'p1', slot: 'sketch' }) },
    )
    eq(webpOk.status, 200)
    const storedCountBefore = db.state.files.size

    // Sketch refuses PDF (sketch is picture-only)
    const pdfOnSketch = await postSiteFile(
      makeUploadRequest('p1', 'sketch', 'plat.pdf', 'application/pdf', SAMPLE_PDF),
      { params: Promise.resolve({ id: 'p1', slot: 'sketch' }) },
    )
    eq(pdfOnSketch.status, 415)

    // Survey refuses SVG, text, HTML, DWG, and an EXE/text disguised with .pdf extension
    const svgOnSurvey = await postSiteFile(
      makeUploadRequest('p1', 'survey', 'lot.svg', 'image/svg+xml', Buffer.from('<svg></svg>', 'utf8')),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    eq(svgOnSurvey.status, 415)

    const txtOnSurvey = await postSiteFile(
      makeUploadRequest('p1', 'survey', 'notes.txt', 'text/plain', Buffer.from('hello', 'utf8')),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    eq(txtOnSurvey.status, 415)

    const fakePdf = await postSiteFile(
      makeUploadRequest('p1', 'survey', 'spoof.pdf', 'application/pdf', Buffer.from('<html>script</html>', 'utf8')),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    eq(fakePdf.status, 415)

    // Empty file refused with 400
    const emptyRes = await postSiteFile(
      makeUploadRequest('p1', 'survey', 'empty.pdf', 'application/pdf', Buffer.alloc(0)),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    eq(emptyRes.status, 400)

    // Unknown slot refused with 404
    const badSlot = await postSiteFile(
      makeUploadRequest('p1', 'topography', 'plat.pdf', 'application/pdf', SAMPLE_PDF),
      { params: Promise.resolve({ id: 'p1', slot: 'topography' }) },
    )
    eq(badSlot.status, 404)

    // Nothing extra was stored
    eq(db.state.files.size, storedCountBefore)
  }))

test('site info uploads: oversized files (> 20 MB) are refused with 413 and write nothing', () =>
  withSiteDb(USER_MITCH, async (db) => {
    const oversized = Buffer.alloc(MAX_SITE_FILE_BYTES + 1, 0x20)
    SAMPLE_PDF.copy(oversized, 0)

    const unitCheck = validateSiteUpload({
      projectId: 'p1',
      slot: 'survey',
      fileName: 'huge-survey.pdf',
      declaredMime: 'application/pdf',
      bytes: oversized,
    })
    eq([unitCheck.ok, unitCheck.status], [false, 413])

    const res = await postSiteFile(
      makeUploadRequest('p1', 'survey', 'huge-survey.pdf', 'application/pdf', oversized),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    eq(res.status, 413)
    eq(db.state.files.size, 0)
    eq(db.rows('intent_project_site_info').length, 0)
  }))

// ---- 3. Privacy rule (Decision 1): no sign-in refused, user of another project refused, user of the project gets the file ----

test('site info privacy: unauthenticated requests (no sign-in) are refused with 401 across read, write, upload and file open', () =>
  withSiteDb(USER_P1_OWNER, async (db) => {
    // Seed p1 with survey + sketch as p1's owner
    eq(
      (
        await postSiteFile(makeUploadRequest('p1', 'survey', 'private-plat.pdf', 'application/pdf', SAMPLE_PDF), {
          params: Promise.resolve({ id: 'p1', slot: 'survey' }),
        })
      ).status,
      200,
    )
    eq(
      (
        await postSiteFile(makeUploadRequest('p1', 'sketch', 'private-sketch.png', 'image/png', SAMPLE_PNG), {
          params: Promise.resolve({ id: 'p1', slot: 'sketch' }),
        })
      ).status,
      200,
    )

    // Drop sign-in
    db.state.user = null

    const getMeta = await getSiteInfo(new Request('http://test.local/api/projects/p1/site-info'), {
      params: Promise.resolve({ id: 'p1' }),
    })
    const putAddr = await putSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ street: 'X', city: 'Y', state: 'TX', zip: '78624' }),
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    const upSurvey = await postSiteFile(
      makeUploadRequest('p1', 'survey', 'intruder.pdf', 'application/pdf', SAMPLE_PDF),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    const openSurvey = await getSiteFile(new Request('http://test.local/api/projects/p1/site-info/survey'), {
      params: Promise.resolve({ id: 'p1', slot: 'survey' }),
    })
    const openSketch = await getSiteFile(new Request('http://test.local/api/projects/p1/site-info/sketch'), {
      params: Promise.resolve({ id: 'p1', slot: 'sketch' }),
    })

    eq(
      [getMeta.status, putAddr.status, upSurvey.status, openSurvey.status, openSketch.status],
      [401, 401, 401, 401, 401],
    )
  }))

test('site info privacy: a signed-in user of another project is refused with 403, while a user of the project (creator or Board member) gets the file with private headers', () =>
  withSiteDb(USER_P1_OWNER, async (db) => {
    // p1 owner uploads private survey & sketch on p1
    await putSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ street: '901 CreekView', city: 'Kerrville', state: 'TX', zip: '78028' }),
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    await postSiteFile(makeUploadRequest('p1', 'survey', 'creek-survey.pdf', 'application/pdf', SAMPLE_PDF), {
      params: Promise.resolve({ id: 'p1', slot: 'survey' }),
    })
    await postSiteFile(makeUploadRequest('p1', 'sketch', 'creek-sketch.png', 'image/png', SAMPLE_PNG), {
      params: Promise.resolve({ id: 'p1', slot: 'sketch' }),
    })

    // Switch to signed-in user of project p2 (USER_P2_OTHER)
    db.state.user = USER_P2_OTHER

    const otherMeta = await getSiteInfo(new Request('http://test.local/api/projects/p1/site-info'), {
      params: Promise.resolve({ id: 'p1' }),
    })
    const otherPut = await putSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ street: 'Tamper', city: 'Austin', state: 'TX', zip: '78701' }),
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    const otherUpload = await postSiteFile(
      makeUploadRequest('p1', 'survey', 'tamper.pdf', 'application/pdf', SAMPLE_PDF),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    const otherSurvey = await getSiteFile(new Request('http://test.local/api/projects/p1/site-info/survey'), {
      params: Promise.resolve({ id: 'p1', slot: 'survey' }),
    })
    const otherSketch = await getSiteFile(new Request('http://test.local/api/projects/p1/site-info/sketch'), {
      params: Promise.resolve({ id: 'p1', slot: 'sketch' }),
    })

    eq(
      [otherMeta.status, otherPut.status, otherUpload.status, otherSurvey.status, otherSketch.status],
      [403, 403, 403, 403, 403],
    )
    // Verify p1 address was NOT modified
    eq(db.rows('intent_project_site_info')[0].address_street, '901 CreekView')

    // Meanwhile USER_P2_OTHER CAN access their own project p2
    const ownP2 = await getSiteInfo(new Request('http://test.local/api/projects/p2/site-info'), {
      params: Promise.resolve({ id: 'p2' }),
    })
    eq(ownP2.status, 200)

    // Switch back to p1's user (USER_P1_OWNER) -> gets survey inline & download, and sketch inline
    db.state.user = USER_P1_OWNER
    const ownerSurvey = await getSiteFile(new Request('http://test.local/api/projects/p1/site-info/survey'), {
      params: Promise.resolve({ id: 'p1', slot: 'survey' }),
    })
    eq(ownerSurvey.status, 200)
    eq(ownerSurvey.headers.get('content-type'), 'application/pdf')
    eq(ownerSurvey.headers.get('cache-control'), 'private, no-store, max-age=0')
    eq(ownerSurvey.headers.get('x-content-type-options'), 'nosniff')
    ok(ownerSurvey.headers.get('content-disposition')?.startsWith('inline;'), 'open serves inline')
    eq(Buffer.from(await ownerSurvey.arrayBuffer()).equals(SAMPLE_PDF), true)

    const ownerDownload = await getSiteFile(
      new Request('http://test.local/api/projects/p1/site-info/survey?download=1'),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    eq(ownerDownload.status, 200)
    ok(ownerDownload.headers.get('content-disposition')?.startsWith('attachment;'), 'download=1 serves attachment')

    // Barnhaus Project Board member (Michael, in intent_approvers) also gets the file (Decision 5)
    db.state.user = USER_MICHAEL
    const boardSketch = await getSiteFile(new Request('http://test.local/api/projects/p1/site-info/sketch'), {
      params: Promise.resolve({ id: 'p1', slot: 'sketch' }),
    })
    eq(boardSketch.status, 200)
    eq(boardSketch.headers.get('content-type'), 'image/png')
    eq(Buffer.from(await boardSketch.arrayBuffer()).equals(SAMPLE_PNG), true)

    // Cross-project storage path tamper check: if a row ever pointed to p2's prefix, p1 route refuses
    db.rows('intent_project_site_info')[0].survey_storage_path = 'p2/survey/123-foreign.pdf'
    const tampered = await getSiteFile(new Request('http://test.local/api/projects/p1/site-info/survey'), {
      params: Promise.resolve({ id: 'p1', slot: 'survey' }),
    })
    eq(tampered.status, 403)
  }))

// ---- 4. Blueprint hand-over route (Decision 3: x-prefill-secret read-only pull) ----

test('site info Blueprint hand-over: x-prefill-secret reads site_info + downloads files targeting site/ beside site_plan.json, and cannot mutate', () =>
  withSiteDb(USER_MITCH, async (db) => {
    await putSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ street: '1420 Ranch Rd', city: 'Fredericksburg', state: 'TX', zip: '78624' }),
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    await postSiteFile(makeUploadRequest('p1', 'survey', 'lot-plat.pdf', 'application/pdf', SAMPLE_PDF), {
      params: Promise.resolve({ id: 'p1', slot: 'survey' }),
    })
    await postSiteFile(makeUploadRequest('p1', 'sketch', 'site-sketch.png', 'image/png', SAMPLE_PNG), {
      params: Promise.resolve({ id: 'p1', slot: 'sketch' }),
    })

    // No browser session — machine caller Blueprint
    db.state.user = null

    // Wrong secret is refused with 401
    const badSecret = await getSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        headers: { 'x-prefill-secret': 'wrong-secret' },
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    eq(badSecret.status, 401)

    // Valid secret reads metadata and workspace targets beside site/site_plan.json
    const metaRes = await getSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        headers: { 'x-prefill-secret': 'prefill-secret-test' },
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    eq(metaRes.status, 200)
    const meta = await metaRes.json()
    eq(
      [
        meta.ok,
        meta.project.name,
        meta.workspace_target.dir,
        meta.workspace_target.metadata_file,
        meta.workspace_target.never_overwrite,
        meta.site_info.survey.workspace_file,
        meta.site_info.sketch.workspace_file,
      ],
      [
        true,
        'Synatschk',
        'site',
        'site/site_info.json',
        'site/site_plan.json',
        'site/survey.pdf',
        'site/rough_sketch.png',
      ],
    )

    // Valid secret downloads survey & sketch bytes
    const dlSurvey = await getSiteFile(
      new Request('http://test.local/api/projects/p1/site-info/survey', {
        headers: { 'x-prefill-secret': 'prefill-secret-test' },
      }),
      { params: Promise.resolve({ id: 'p1', slot: 'survey' }) },
    )
    eq([dlSurvey.status, Buffer.from(await dlSurvey.arrayBuffer()).equals(SAMPLE_PDF)], [200, true])

    // Machine secret cannot write or overwrite the card (read-only hand-over)
    const machineWrite = await putSiteInfo(
      new Request('http://test.local/api/projects/p1/site-info', {
        method: 'PUT',
        headers: { 'x-prefill-secret': 'prefill-secret-test', 'content-type': 'application/json' },
        body: JSON.stringify({ street: 'Machine Write', city: 'X', state: 'TX', zip: '78624' }),
      }),
      { params: Promise.resolve({ id: 'p1' }) },
    )
    eq(machineWrite.status, 401)
  }))

await run()
