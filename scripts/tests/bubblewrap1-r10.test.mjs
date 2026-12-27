// bubblewrap1 ADDENDUM (26 December 2026, 4:00 PM): R10 — a direction label follows the pointer.
//
// Mitch, 3:59 PM: "The way that you have to switch the driveway, the front door and the view ... doesn't
// just drag. You have to click on it and then move your mouse to the edge and then it places on the side.
// That's way too confusing. ... You need to be able to click on it and drag it to the side that you want."
//
// BubbleCanvasEditor is a client component built of pointer events. It is driven here through a stand-in
// for react that keeps React's rules (state belongs to one instance; a render reads the state the last
// render left) and a stand-in for the jsx runtime that returns the element tree as plain objects, so the
// test can find a node by its data-testid and call its handlers the way a browser does
// (scripts/test-support/own.mjs). Nothing here touches a network or a browser.
//
// Each test fails when the line of the rule it guards is taken out (see ablate_app.mjs).

import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const REACT_STAND_IN = `
const changed = (a, b) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]))
let instance = null
let slot = 0
export function beginInstance() { instance = { hooks: [], memo: [] } }
export function beginRender() { slot = 0 }
export function useState(initial) {
  const i = slot++
  if (!(i in instance.hooks)) instance.hooks[i] = typeof initial === 'function' ? initial() : initial
  return [instance.hooks[i], (v) => { instance.hooks[i] = typeof v === 'function' ? v(instance.hooks[i]) : v }]
}
export function useMemo(fn, deps) {
  const i = slot++
  const prev = instance.memo[i]
  if (!prev || changed(prev.deps, deps)) instance.memo[i] = { deps, value: fn() }
  return instance.memo[i].value
}
export function createElement(type, props, ...children) {
  return { type, props: { ...(props || {}), children: children.length <= 1 ? children[0] : children } }
}
export default { useState, useMemo, createElement }
`

const JSX_STAND_IN = `
export const jsx = (type, props, key) => ({ type, props: props || {}, key })
export const jsxs = jsx
export const Fragment = Symbol.for('react.fragment')
`

standInFor({
  react: moduleUrl(REACT_STAND_IN),
  'react/jsx-runtime': moduleUrl(JSX_STAND_IN),
})

const react = await import(moduleUrl(REACT_STAND_IN))
const { BubbleCanvasEditor } = await import('@/components/canvas/bubbles/BubbleCanvasEditor')
const { seedMichaelStarter, sideForPointFt } = await import('@/lib/concept-bubbles/model')

// ---- walking the element tree the stand-in jsx runtime returns ----

function* walk(node) {
  if (node == null || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) yield* walk(child)
    return
  }
  yield node
  const kids = node.props && node.props.children
  if (kids != null) yield* walk(kids)
}

const findByTestId = (tree, id) => {
  for (const node of walk(tree)) {
    if (node.props && node.props['data-testid'] === id) return node
  }
  return null
}

const findAllTestIds = (tree) => {
  const out = []
  for (const node of walk(tree)) {
    const id = node.props && node.props['data-testid']
    if (typeof id === 'string') out.push(id)
  }
  return out
}

// ---- a stand-in for the browser's svg element: the one thing the editor asks it is its box ----

const RECT = { left: 0, top: 0, width: 900, height: 700 }

function makeSvgEl() {
  const el = {
    captured: [],
    released: [],
    getBoundingClientRect: () => RECT,
    setPointerCapture(id) { el.captured.push(id) },
    releasePointerCapture(id) { el.released.push(id) },
  }
  el.ownerSVGElement = el
  return el
}

/** the viewBox the editor rendered, read back as the editor's own ViewBoxFt */
function viewBoxOf(tree, testId) {
  const svg = findByTestId(tree, testId)
  ok(svg, 'found the svg ' + testId)
  const [minX, negMaxY, w, h] = String(svg.props.viewBox).split(' ').map(Number)
  return { minX, minY: -negMaxY - h, maxX: minX + w, maxY: -negMaxY, w, h }
}

/** feet -> the client point a browser would report, the exact inverse of the editor's clientToWorldFt */
function clientOf(vb, xFt, yFt) {
  const scale = Math.min(RECT.width / vb.w, RECT.height / vb.h)
  const padX = (RECT.width - vb.w * scale) * 0.5
  const padY = (RECT.height - vb.h * scale) * 0.5
  return {
    clientX: RECT.left + padX + (xFt - vb.minX) * scale,
    clientY: RECT.top + padY + (vb.maxY - yFt) * scale,
  }
}

/** one mounted editor: render it, press, move and let go, exactly as the browser would */
function mount(docIn) {
  let doc = docIn
  const updates = []
  react.beginInstance()
  let tree = null

  const render = () => {
    react.beginRender()
    tree = BubbleCanvasEditor({
      doc,
      activeStorey: 'L1',
      splitStoreys: false,
      conceptPlan: null,
      refusals: [],
      locked: false,
      onChangeStorey: () => {},
      onToggleTwoStoreys: () => {},
      onUpdateDoc: (next) => { updates.push(next); doc = next },
    })
    return tree
  }

  render()
  const svgEl = makeSvgEl()
  const vb = viewBoxOf(tree, 'bubbles-svg-L1')

  const pillOf = (key) => {
    const pill = findByTestId(tree, 'direction-pill-' + key)
    ok(pill, 'found the label direction-pill-' + key)
    return pill
  }

  const placeOf = (key) => {
    const pill = pillOf(key)
    return [Number(pill.props['data-x-ft']), Number(pill.props['data-y-ft'])]
  }

  const svgProps = () => findByTestId(tree, 'bubbles-svg-L1').props

  return {
    get doc() { return doc },
    get tree() { return tree },
    updates,
    vb,
    render,
    pillOf,
    placeOf,
    svgProps,
    pressOn(key, xFt, yFt) {
      const pt = clientOf(vb, xFt, yFt)
      pillOf(key).props.onPointerDown({
        ...pt,
        pointerId: 7,
        stopPropagation: () => {},
        currentTarget: { ownerSVGElement: svgEl },
      })
      render()
    },
    moveTo(xFt, yFt) {
      const pt = clientOf(vb, xFt, yFt)
      svgProps().onPointerMove({ ...pt, pointerId: 7, currentTarget: svgEl })
      render()
    },
    release() {
      svgProps().onPointerUp({ pointerId: 7, currentTarget: svgEl })
      render()
    },
    pressBackground() {
      svgProps().onPointerDown({ pointerId: 7, currentTarget: svgEl })
      render()
    },
    pressChoice(key, side) {
      const choice = findByTestId(tree, `direction-choice-${key}-${side}`)
      ok(choice, `found the ${side} button of ${key}`)
      choice.props.onPointerDown({ pointerId: 7, stopPropagation: () => {}, currentTarget: svgEl })
      render()
    },
  }
}

/** a point well outside the house on the given side, in feet */
function pointOnSide(doc, side) {
  const poly = doc.outlines.house.polygon_ft
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x, y] of poly) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  const cx = (minX + maxX) * 0.5
  const cy = (minY + maxY) * 0.5
  if (side === 'N') return [cx, maxY + 14]
  if (side === 'S') return [cx, minY - 14]
  if (side === 'E') return [maxX + 14, cy]
  return [minX - 14, cy]
}

// ---------------------------------------------------------------------------
// R10 test 1 — press on a label, move the pointer south of the house, let go:
//              the direction is S and the label sits on the south side.
// ---------------------------------------------------------------------------

test('R10.1: press a label, drag the pointer south of the house and let go — the direction becomes S and the label sits on the south side', () => {
  const start = seedMichaelStarter(undefined, { driveway: 'N' })
  eq(start.directions.driveway, 'N')
  const ed = mount(start)

  const [px, py] = ed.placeOf('driveway')
  ed.pressOn('driveway', px, py)
  const [sx, sy] = pointOnSide(ed.doc, 'S')
  ed.moveTo(sx, sy)
  ed.release()

  eq(ed.doc.directions.driveway, 'S')
  ok(ed.updates.length >= 1, 'the document was updated once the label was let go')

  // the label now sits on the south side: below every corner of the house outline
  const [, labelY] = ed.placeOf('driveway')
  const houseMinY = Math.min(...ed.doc.outlines.house.polygon_ft.map(([, y]) => y))
  ok(labelY < houseMinY, `the label (y=${labelY}) sits south of the house (minY=${houseMinY})`)

  // and the garage bubble came with it (R5 — the direction really was set, not only the pill moved)
  const garage = ed.doc.bubbles.find((b) => b.kind === 'garage' || b.kind === 'carport')
  ok(garage, 'the starter has a garage bubble')
  ok(garage.cy_ft < houseMinY + 2, 'the garage bubble moved to the south side with the label')
})

test('R10.1b: the side under the pointer is read from the walls of the house, not from its middle — a pointer south but far to one side still gives S', () => {
  const doc = seedMichaelStarter()
  const poly = doc.outlines.house.polygon_ft
  const minX = Math.min(...poly.map(([x]) => x))
  const minY = Math.min(...poly.map(([, y]) => y))
  const maxX = Math.max(...poly.map(([x]) => x))

  // a point below the house but past its east corner: the old angleToCardinal(pointer - centre) called
  // this 'E', because the pointer was further east of the middle than it was south of it.
  eq(sideForPointFt(poly, maxX + 2, minY - 10), 'S')
  eq(sideForPointFt(poly, minX - 2, minY - 10), 'S')
  // and a point out to the east is still E
  eq(sideForPointFt(poly, maxX + 20, (minY + minY) * 0.5 + 10), 'E')
})

// ---------------------------------------------------------------------------
// R10 test 2 — between press and let go the label follows the pointer.
// ---------------------------------------------------------------------------

test('R10.2: between press and let go the label travels with the pointer and the side it would land on is marked', () => {
  const ed = mount(seedMichaelStarter(undefined, { driveway: 'N' }))
  const startPlace = ed.placeOf('driveway')

  ed.pressOn('driveway', startPlace[0], startPlace[1])
  // still in its slot before any movement
  eq(ed.placeOf('driveway'), startPlace)
  ok(!findByTestId(ed.tree, 'direction-pill-driveway').props['data-dragging'], 'not dragging before a move')

  const [sx, sy] = pointOnSide(ed.doc, 'S')
  ed.moveTo(sx, sy)

  const midPlace = ed.placeOf('driveway')
  ok(
    Math.hypot(midPlace[0] - startPlace[0], midPlace[1] - startPlace[1]) > 1,
    `the label left its slot while the pointer moved (${startPlace} -> ${midPlace})`,
  )
  eq(midPlace, [Number(sx.toFixed(2)), Number(sy.toFixed(2))])
  eq(findByTestId(ed.tree, 'direction-pill-driveway').props['data-dragging'], 'true')

  // the side it would land on is lit along that outside wall
  const glow = findByTestId(ed.tree, 'direction-side-glow-S')
  ok(glow, 'the south wall is marked while the label travels toward it')
  eq(glow.props['data-for'], 'driveway')

  // nothing is set until the pointer is let go
  eq(ed.doc.directions.driveway, 'N')
  eq(ed.updates.length, 0)

  // the pointer carries on to the west: the label follows and the mark moves with it
  const [wx, wy] = pointOnSide(ed.doc, 'W')
  ed.moveTo(wx, wy)
  eq(ed.placeOf('driveway'), [Number(wx.toFixed(2)), Number(wy.toFixed(2))])
  ok(findByTestId(ed.tree, 'direction-side-glow-W'), 'the west wall is marked now')
  ok(!findByTestId(ed.tree, 'direction-side-glow-S'), 'the south wall is no longer marked')

  ed.release()
  eq(ed.doc.directions.driveway, 'W')
  // let go, the label is back in a slot, not at the pointer
  ok(!findByTestId(ed.tree, 'direction-pill-driveway').props['data-dragging'], 'the label settles on release')
})

// ---------------------------------------------------------------------------
// R10 test 3 — a click without a drag opens the four buttons; East sets E.
// ---------------------------------------------------------------------------

test('R10.3: a click without a drag opens the four buttons North/East/South/West, and a press on East sets E', () => {
  const ed = mount(seedMichaelStarter(undefined, { driveway: 'N' }))
  const [px, py] = ed.placeOf('driveway')

  ok(!findByTestId(ed.tree, 'direction-chooser-driveway'), 'the buttons are closed to begin with')

  ed.pressOn('driveway', px, py)
  ed.release()

  const chooser = findByTestId(ed.tree, 'direction-chooser-driveway')
  ok(chooser, 'a click opens the four buttons at the label')
  const ids = findAllTestIds(ed.tree)
  for (const side of ['N', 'E', 'S', 'W']) {
    ok(ids.includes(`direction-choice-driveway-${side}`), `the ${side} button is there`)
  }
  const labels = []
  for (const node of walk(chooser)) {
    if (node.type === 'text' && typeof node.props.children === 'string') labels.push(node.props.children)
  }
  eq(labels, ['North', 'East', 'South', 'West'])
  eq(ed.doc.directions.driveway, 'N')

  ed.pressChoice('driveway', 'E')
  eq(ed.doc.directions.driveway, 'E')
  ok(!findByTestId(ed.tree, 'direction-chooser-driveway'), 'one press sets the direction and closes the buttons')
})

test('R10.3c: a hair of movement under the hand is still a click — the label stays in its slot, the buttons open and nothing is set', () => {
  const ed = mount(seedMichaelStarter(undefined, { driveway: 'N' }))
  const [px, py] = ed.placeOf('driveway')
  ed.pressOn('driveway', px, py)

  // the jitter a hand leaves on a mouse or a finger: well under the slop
  ed.moveTo(px + 0.4, py - 0.3)

  eq(ed.placeOf('driveway'), [px, py])
  ok(!findByTestId(ed.tree, 'direction-pill-driveway').props['data-dragging'], 'a hair of movement is not a drag')
  ok(!findByTestId(ed.tree, 'direction-side-glow-N'), 'no side is marked for a click')

  ed.release()
  eq(ed.doc.directions.driveway, 'N')
  eq(ed.updates.length, 0)
  ok(findByTestId(ed.tree, 'direction-chooser-driveway'), 'it ended as a click: the four buttons opened')
})

test('R10.3b: a press anywhere else closes the four buttons without a change', () => {
  const ed = mount(seedMichaelStarter(undefined, { driveway: 'N' }))
  const [px, py] = ed.placeOf('driveway')
  ed.pressOn('driveway', px, py)
  ed.release()
  ok(findByTestId(ed.tree, 'direction-chooser-driveway'), 'the buttons are open')

  ed.pressBackground()
  ok(!findByTestId(ed.tree, 'direction-chooser-driveway'), 'a press on the canvas closes them')
  eq(ed.doc.directions.driveway, 'N')
  eq(ed.updates.length, 0)
})

// ---------------------------------------------------------------------------
// R10 test 4 — let go at the starting point changes nothing.
// ---------------------------------------------------------------------------

test('R10.4: let go where it started changes nothing — no direction change and no document update', () => {
  const before = seedMichaelStarter(undefined, { driveway: 'N' })
  const beforeJson = JSON.stringify(before)
  const ed = mount(before)
  const [px, py] = ed.placeOf('driveway')

  ed.pressOn('driveway', px, py)
  ed.release()

  eq(ed.doc.directions.driveway, 'N')
  eq(ed.updates.length, 0)
  eq(JSON.stringify(ed.doc), beforeJson)
})

test('R10.4b: a drag out and back to the side it started on changes nothing', () => {
  const ed = mount(seedMichaelStarter(undefined, { driveway: 'N' }))
  const [px, py] = ed.placeOf('driveway')
  ed.pressOn('driveway', px, py)

  const [sx, sy] = pointOnSide(ed.doc, 'S')
  ed.moveTo(sx, sy)
  const [nx, ny] = pointOnSide(ed.doc, 'N')
  ed.moveTo(nx, ny)
  ed.release()

  eq(ed.doc.directions.driveway, 'N')
  eq(ed.updates.length, 0)
})

// ---------------------------------------------------------------------------
// R10 — it holds for all three labels, and it is pointer events only.
// ---------------------------------------------------------------------------

test('R10.5: Driveway, Front Door and View all follow the pointer, and the canvas is driven by pointer events only', () => {
  for (const [key, field] of [['driveway', 'driveway'], ['front_door', 'front_door'], ['view', 'view']]) {
    const ed = mount(seedMichaelStarter(undefined, { driveway: 'N', view: 'N', front_door: 'N' }))
    const [px, py] = ed.placeOf(key)
    ed.pressOn(key, px, py)
    const [sx, sy] = pointOnSide(ed.doc, 'S')
    ed.moveTo(sx, sy)
    eq(ed.placeOf(key), [Number(sx.toFixed(2)), Number(sy.toFixed(2))])
    ok(findByTestId(ed.tree, 'direction-side-glow-S'), `${key}: the south wall is marked`)
    ed.release()
    eq(ed.doc.directions[field], 'S')
  }

  // pointer events only: a finger works like a mouse because no mouse- or touch- handler is used
  const ed = mount(seedMichaelStarter())
  const handlers = []
  for (const node of walk(ed.tree)) {
    for (const name of Object.keys(node.props || {})) {
      if (/^on(Mouse|Touch|Drag)/.test(name)) handlers.push(name)
    }
  }
  eq(handlers, [])
  eq(ed.svgProps().style.touchAction, 'none')
})

await run()
