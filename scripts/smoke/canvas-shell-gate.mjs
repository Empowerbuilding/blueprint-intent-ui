// Canvas tab smoke — the Building Shell must never wait on the engine.
//
// Mounts the real <CanvasStudio> (compiled on the fly, the way test-libs.mjs reads
// the libs) in a minimal stand-in DOM, with fetch standing in for /api/canvas/*,
// and checks what the tab actually renders for a project that carries a
// house_shell versus one that does not. Nothing is drawn — the 2D context is a
// stub; this only asks WHAT is mounted and when.
//
// Run from the repo root:  node scripts/smoke/canvas-shell-gate.mjs
import fs from 'node:fs'
import path from 'node:path'
import Module from 'node:module'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(here, '../..')
const SRC = path.join(ROOT, 'src')
const require = createRequire(import.meta.url)

// ---- compile src/*.ts(x) on require -----------------------------------------

const ts = require('typescript')
const compile = (source, file) =>
  ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText
for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (mod, file) => mod._compile(compile(fs.readFileSync(file, 'utf8'), file), file)
}

// 'next/navigation' is the only Next import on this path — a router is not needed here.
const STUBS = { 'next/navigation': { useRouter: () => ({ push: () => {} }) } }
const resolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, ...rest) {
  if (STUBS[request]) {
    const file = path.join(here, `.stub-${request.replace(/[^\w.]+/g, '_')}.cjs`)
    if (!Module._cache[file]) {
      const mod = new Module(file)
      mod.filename = file
      mod.loaded = true
      mod.exports = STUBS[request]
      Module._cache[file] = mod
    }
    return file
  }
  return resolve.call(this, request.startsWith('@/') ? path.join(SRC, request.slice(2)) : request, parent, ...rest)
}

// ---- minimal DOM ------------------------------------------------------------

class FakeNode {
  constructor() {
    this.childNodes = []
    this.parentNode = null
    this.attrs = {}
    this.listeners = new Map()
  }
  get firstChild() { return this.childNodes[0] ?? null }
  get lastChild() { return this.childNodes.at(-1) ?? null }
  get nextSibling() {
    const s = this.parentNode?.childNodes ?? []
    return s[s.indexOf(this) + 1] ?? null
  }
  get textContent() {
    return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((c) => c.textContent).join('')
  }
  set textContent(value) {
    for (const c of this.childNodes) c.parentNode = null
    this.childNodes = []
    if (value !== '') this.appendChild(doc.createTextNode(String(value)))
  }
  appendChild(child) { return this.insertBefore(child, null) }
  insertBefore(child, ref) {
    if (child.parentNode) child.parentNode.removeChild(child)
    const at = ref ? this.childNodes.indexOf(ref) : this.childNodes.length
    child.parentNode = this
    this.childNodes.splice(at, 0, child)
    return child
  }
  removeChild(child) {
    const at = this.childNodes.indexOf(child)
    if (at >= 0) this.childNodes.splice(at, 1)
    child.parentNode = null
    return child
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type).add(fn)
  }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn) }
  getBoundingClientRect() {
    return { x: 0, y: 0, top: 0, left: 0, right: 1000, bottom: 700, width: 1000, height: 700 }
  }
}
class FakeText extends FakeNode {
  constructor(text) { super(); this.nodeType = 3; this.nodeValue = String(text) }
}
class FakeElement extends FakeNode {
  constructor(tag) {
    super()
    this.nodeType = 1
    this.tagName = tag.toUpperCase()
    this.localName = tag
    this.style = {}
  }
  get ownerDocument() { return doc }
  setAttribute(k, v) { this.attrs[k] = String(v) }
  getAttribute(k) { return this.attrs[k] ?? null }
  removeAttribute(k) { delete this.attrs[k] }
  hasAttribute(k) { return k in this.attrs }
  getContext(kind) {
    if (kind !== '2d') return null
    return (this.__ctx ??= recordingContext(this))
  }
  focus() {}
  scrollIntoView() {}
  setPointerCapture() {}
}

// A canvas 2D context that draws nothing but records every call, and refuses what a real canvas
// refuses (a negative radius, a negative dash) so a drawing that dies in the browser dies here too.
function recordingContext(canvas) {
  const props = {}
  const ops = []
  const bad = [] // path coordinates that are not finite numbers: a real canvas drops these silently
  const path = ['moveTo', 'lineTo', 'quadraticCurveTo', 'fillRect', 'strokeRect', 'translate']
  const special = {
    arc: (a) => { if (!(a[2] >= 0)) throw new Error(`IndexSizeError: arc radius ${a[2]}`) },
    ellipse: (a) => { if (!(a[2] >= 0) || !(a[3] >= 0)) throw new Error(`IndexSizeError: ellipse radius ${a[2]}, ${a[3]}`) },
    setLineDash: (a) => { for (const v of a[0]) if (!(v >= 0)) throw new Error(`IndexSizeError: setLineDash ${v}`) },
    measureText: (a) => ({ width: String(a[0]).length * (parseFloat(String(props.font)) || 10) * 0.55 }),
    fillText: (a) => { a.slice(1).forEach((v, i) => { if (!Number.isFinite(v)) bad.push(`fillText coordinate ${i} = ${v}`) }) },
  }
  return new Proxy({}, {
    get(_t, name) {
      if (name === '__ops') return ops
      if (name === '__bad') return bad
      if (typeof name !== 'string') return undefined
      if (name in props) return props[name] // a style read back by the renderer
      return (...args) => {
        if (path.includes(name)) args.forEach((v, i) => { if (!Number.isFinite(v)) bad.push(`${name} arg ${i} = ${v}`) }) // fillText: arg 0 is the text
        const out = special[name] ? special[name](args) : undefined
        ops.push([name, args])
        return out
      }
    },
    set(_t, name, value) { props[name] = value; return true },
  })
}

const doc = new FakeElement('#document')
doc.nodeType = 9
doc.createElement = (tag) => new FakeElement(tag)
doc.createElementNS = (_ns, tag) => new FakeElement(tag)
doc.createTextNode = (text) => new FakeText(text)
doc.activeElement = null
doc.defaultView = null

const frames = new Map()
let frameId = 0
Object.assign(globalThis, {
  window: globalThis,
  document: doc,
  IS_REACT_ACT_ENVIRONMENT: true,
  HTMLIFrameElement: class {},
  addEventListener: () => {},
  removeEventListener: () => {},
  // animation frames are kept, not run: the test decides when the canvas gets its frame
  requestAnimationFrame: (cb) => { frames.set(++frameId, cb); return frameId },
  cancelAnimationFrame: (id) => frames.delete(id),
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
})
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node' }, configurable: true })

// React's own warnings are part of what this smoke watches for.
const reactWarnings = new Set()
console.error = (...args) => {
  const text = args.map(String).join(' ').replace(/\s+/g, ' ').slice(0, 300)
  if (/not wrapped in act|validateDOMNesting|unknown prop|Each child in a list|Maximum update depth/i.test(text)) reactWarnings.add(text)
}

// ---- engine stand-in ----------------------------------------------------------

const stateUrl = '/api/canvas/state?project_id=project-1'
const healthUrl = '/api/canvas/health'
let answer = () => ({ ok: false, status: 502 })
const asked = []
globalThis.fetch = async (url) => {
  asked.push(String(url))
  return answer(String(url))
}

const engineRoom = {
  id: 'room-101',
  code: '101',
  name: '101 — Foyer',
  category: 'Interior',
  status: 'draft',
  editableSpec: {},
  views: [],
  hotspots: [],
  sheetFile: 'sheets/101.png',
}
const engineState = {
  project: 'Test House',
  subtitle: 'test',
  defaultRoomId: 'room-101',
  rooms: [engineRoom],
  library: { patterns: [], settingsByType: {}, primitives: [] },
  constraints: { revitWrites: 0 },
}

// ---- fixtures ----------------------------------------------------------------

// Smallest shell the tab treats as a landing page: walls + one room polygon.
// SHELL_FIXTURE=<path to a real house_shell JSON> swaps in a real scan instead.
const shell = process.env.SHELL_FIXTURE
  ? JSON.parse(fs.readFileSync(process.env.SHELL_FIXTURE, 'utf8'))
  : {
      overall_bbox_ft: { min: [0, 0], max: [30, 20] },
      walls: [
        { p1: [0, 0], p2: [30, 0] },
        { p1: [30, 0], p2: [30, 20] },
        { p1: [30, 20], p2: [0, 20] },
        { p1: [0, 20], p2: [0, 0] },
      ],
      rooms: [{ number: '101', name: 'Foyer', polygon: [[0, 0], [15, 0], [15, 20], [0, 20]] }],
      openings: [],
    }

// ---- mount helpers ------------------------------------------------------------

// React's development build is the one that has act() and prints its own warnings.
process.env.NODE_ENV = 'development'
const React = require('react')
const { createRoot } = require('react-dom/client')
const { renderToString } = require('react-dom/server')
const { act } = React
const { CanvasStudio } = require(path.join(SRC, 'components/canvas/live/CanvasStudio.tsx'))

const settle = () => new Promise((done) => setTimeout(done, 0))
const findAll = (node, match, out = []) => {
  if (match(node)) out.push(node)
  for (const c of node.childNodes) findAll(c, match, out)
  return out
}

async function mount(props) {
  const container = doc.createElement('div')
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(CanvasStudio, props))
    await settle()
  })
  const buttons = () => findAll(container, (e) => e.tagName === 'BUTTON')
  return {
    container,
    text: () => container.textContent,
    canvases: () => findAll(container, (e) => e.tagName === 'CANVAS').length,
    button: (label) => buttons().find((b) => b.textContent.includes(label)),
    click: async (label) => {
      const button = buttons().find((b) => b.textContent.includes(label))
      if (!button) throw new Error(`no button "${label}"`)
      const propsKey = Object.keys(button).find((k) => k.startsWith('__reactProps'))
      await act(async () => {
        button[propsKey].onClick({ preventDefault() {}, stopPropagation() {} })
        await settle()
      })
    },
    // lets the engine answer a request that was being held back
    flush: async (run) => act(async () => { run(); await settle() }),
    // runs the animation frames the component asked for — i.e. lets the real renderer draw
    frame: async () => {
      const out = { error: null, ops: 0, bad: [] }
      await act(async () => {
        for (const cb of [...frames.values()]) {
          try { cb() } catch (e) { out.error = String((e && e.message) || e) }
        }
        frames.clear()
        await settle()
      })
      const ctx = findAll(container, (e) => e.tagName === 'CANVAS')[0]?.__ctx
      if (ctx) { out.ops = ctx.__ops.length; out.bad = [...new Set(ctx.__bad)] }
      return out
    },
    unmount: () => act(() => root.unmount()),
  }
}

// ---- checks -------------------------------------------------------------------

let fails = 0
const check = (name, got, want) => {
  const pass = JSON.stringify(got) === JSON.stringify(want)
  if (!pass) fails++
  console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : `\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`)
}
const withShell = {
  projectId: 'project-1',
  projectLabel: 'Test House',
  houseShell: shell,
  intentRoomStatuses: [{ code: '101', status: 'unreviewed' }],
}
const noShell = { projectId: 'project-1', projectLabel: 'Test House' }

// The engine is DOWN: /api/canvas/state answers 502 and so does the health probe.
// A brand-new project starts here whenever the engine has no state for it yet.

// 1. First paint, before any request has answered: a project with a shell shows the floorplan.
const firstPaint = renderToString(React.createElement(CanvasStudio, withShell))
check('engine down + shell: first paint shows the mode switcher', /Project Room Studio/.test(firstPaint), true)
check('engine down + shell: first paint mounts the floorplan', /<canvas/.test(firstPaint) && />Fit</.test(firstPaint), true)
check('engine down + shell: first paint is not the loading line', /Loading Designer Canvas|Canvas engine offline/.test(firstPaint), false)

// 2. The state call fails (502): the floorplan stays, the tab is not replaced by the offline card.
answer = () => ({ ok: false, status: 502 })
const offline = await mount(withShell)
check('engine down + shell: state request was made with the project id', asked.includes(stateUrl), true)
check('engine down + shell: floorplan stays mounted after the 502', offline.canvases(), 1)
check('engine down + shell: the offline card is not the whole tab', /Canvas engine offline/.test(offline.text()), false)
const drawn = await offline.frame()
console.log(`     (floorplan frame: ${drawn.ops} canvas calls)`)
check('engine down + shell: the floorplan draws — the real renderer runs its frame without a refused call', drawn.error, null)
check('engine down + shell: the frame painted something', drawn.ops > 50, true)
check('engine down + shell: no NaN / Infinity coordinate reached the canvas', drawn.bad, [])
check('engine down + shell: the floorplan read its rooms (legend counts them)', /\d+\/\d+ rooms mapped/.test(offline.text()), true)

// 3. Room Studio / Library need the engine: the offline card lives inside the tab body only.
await offline.click('Project Room Studio')
check('engine down + shell: Room Studio body shows the offline card', /Canvas engine offline/.test(offline.text()), true)
check('engine down + shell: the card points back to the floorplan', /switch back to the Building Shell tab/.test(offline.text()), true)
check('engine down + shell: mode switcher stays reachable', Boolean(offline.button('Building Shell')), true)
check('engine down + shell: floorplan is unmounted on the rooms tab', offline.canvases(), 0)
await offline.click('Pattern & Settings Library')
check('engine down + shell: Library body shows the same offline card', /Canvas engine offline/.test(offline.text()), true)
await offline.click('Building Shell')
check('engine down + shell: back on the floorplan, no offline card', [offline.canvases(), /Canvas engine offline/.test(offline.text())], [1, false])

// 4. Retry: the loading state is also inside the tab body, then the card again while the engine is down.
await offline.click('Project Room Studio')
const callsBefore = asked.length
// hold the new state request open so the in-between state can be seen
let release
answer = (url) => (url === stateUrl ? new Promise((done) => { release = done }) : { ok: false, status: 502 })
await offline.click('Retry connection')
const whileAsking = offline.text()
check('engine down + shell: retry re-asks the engine', asked.slice(callsBefore).includes(stateUrl), true)
check('engine down + shell: while the engine is being asked, the loading line sits inside the tab', [/Loading Designer Canvas/.test(whileAsking), /Canvas engine offline/.test(whileAsking), Boolean(offline.button('Building Shell'))], [true, false, true])
await offline.flush(() => release({ ok: false, status: 502 }))
check('engine down + shell: still offline after the retry', /Canvas engine offline/.test(offline.text()), true)
await offline.unmount()
answer = () => ({ ok: false, status: 502 })

// 5. No shell on the project: nothing else to show, so the tab stays on the full-page card.
check('engine down + no shell: first paint is the loading line', renderToString(React.createElement(CanvasStudio, noShell)).includes('Loading Designer Canvas'), true)
const bare = await mount(noShell)
check('engine down + no shell: full-page offline card, no mode switcher', [/Canvas engine offline/.test(bare.text()), Boolean(bare.button('Project Room Studio'))], [true, false])
await bare.unmount()

// 6. Engine UP (control): the normal path is unchanged.
const okState = () => ({ ok: true, json: async () => engineState })
answer = (url) => (url === healthUrl ? { ok: true, json: async () => ({ ok: true }) } : okState())
const live = await mount(withShell)
check('engine up + shell: lands on the floorplan', live.canvases(), 1)
await live.click('Project Room Studio')
check('engine up + shell: Room Studio shows the engine rooms', [/Foyer/.test(live.text()), /Canvas engine offline|Loading Designer Canvas/.test(live.text())], [true, false])
check('engine up + shell: sheet stage takes the wheel zoom once it exists', findAll(live.container, (e) => e.listeners.has('wheel')).length > 0, true)
await live.unmount()

const liveBare = await mount(noShell)
check('engine up + no shell: lands straight on the Room Studio', [/Foyer/.test(liveBare.text()), liveBare.canvases()], [true, 0])
await liveBare.unmount()

// React must not have complained about anything on the way.
check('no React warnings (act, nesting, props, keys)', [...reactWarnings], [])

console.log(fails ? `\n${fails} FAILED` : '\ncanvas shell gate: all ok')
process.exit(fails ? 1 : 0)
