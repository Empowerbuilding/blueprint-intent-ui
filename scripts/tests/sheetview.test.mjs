// Job sheetview1 (20 December 2026, with Part B correction):
// A. A sheet opens fitted to the stage panel, re-fits on room/sheet change, and reset / Full Sheet restore the fitted view while wheel zoom and drag pan keep working.
// B. The bottom-left Whole House Plan mini-map is not rendered when the project has no room matching the whole-house / floor-plan pattern (defaultRoomId fallback only) or when the whole-house room's sheet is an undrawn placeholder; it is rendered when a real whole-house sheet exists.
import { createElement } from 'react'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__sheetviewCreateEl = createElement
const moduleUrl = (src) => 'data:text/javascript,' + encodeURIComponent(src)

standInFor({
  react: moduleUrl(
    [
      "import { createRequire } from 'node:module'",
      "const real = createRequire(process.cwd() + '/package.json')('react')",
      'export default real',
      'export const { Children, Component, Fragment, Profiler, PureComponent, StrictMode, Suspense, act, cache, cloneElement, createContext, createElement, createRef, forwardRef, isValidElement, lazy, memo, startTransition, use, useActionState, useContext, useDebugValue, useDeferredValue, useId, useImperativeHandle, useInsertionEffect, useLayoutEffect, useOptimistic, useReducer, useSyncExternalStore, useTransition, version } = real',
      'export function useState(init) {',
      '  const d = globalThis.__sheetviewDriver',
      '  if (!d) return real.useState(init)',
      '  const idx = d.stateIdx++',
      "  if (!(idx in d.states)) d.states[idx] = typeof init === 'function' ? init() : init",
      '  const set = (next) => {',
      "    d.states[idx] = typeof next === 'function' ? next(d.states[idx]) : next",
      '  }',
      '  return [d.states[idx], set]',
      '}',
      'export function useRef(init) {',
      '  const d = globalThis.__sheetviewDriver',
      '  if (!d) return real.useRef(init)',
      '  const idx = d.refIdx++',
      '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
      '  return d.refs[idx]',
      '}',
      'export function useMemo(fn, deps) {',
      '  const d = globalThis.__sheetviewDriver',
      '  return d ? fn() : real.useMemo(fn, deps)',
      '}',
      'export function useCallback(fn, deps) {',
      '  const d = globalThis.__sheetviewDriver',
      '  return d ? fn : real.useCallback(fn, deps)',
      '}',
      'export function useEffect(fn, deps) {',
      '  const d = globalThis.__sheetviewDriver',
      '  if (!d) return real.useEffect(fn, deps)',
      '  const idx = d.effectIdx++',
      '  const prev = d.effectDeps[idx]',
      '  const changed = !prev || !deps || deps.length !== prev.length || deps.some((v, i) => !Object.is(v, prev[i]))',
      '  if (changed) {',
      '    d.effectDeps[idx] = deps ? [...deps] : null',
      '    d.pendingEffects.push({ idx, fn })',
      '  }',
      '}',
    ].join('\n'),
  ),
  'next/link': moduleUrl(
    'export default function Link({ href, children, ...rest }) { return globalThis.__sheetviewCreateEl("a", { href, ...rest }, children) }',
  ),
  'next/navigation': moduleUrl(
    'export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} } }',
  ),
})

const {
  CanvasStudio,
  computeFittedSheetZoom,
  isWholeHouseRoom,
  hasDrawnRoomPage,
  pickHouseMinimapRoom,
  shouldShowHouseMinimap,
} = await import('@/components/canvas/live/CanvasStudio')

function findElements(node, pred, acc = []) {
  if (!node || typeof node !== 'object') return acc
  if (Array.isArray(node)) {
    for (const item of node) findElements(item, pred, acc)
    return acc
  }
  if (pred(node)) acc.push(node)
  const children = node.props?.children
  if (children !== undefined) findElements(children, pred, acc)
  return acc
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && node.props) return textOf(node.props.children)
  return ''
}

function makeRoom(id, code, overrides = {}) {
  return {
    id,
    code,
    name: `${code} — Room ${id}`,
    category: 'Interior',
    level: 'L1',
    sheetFile: `prelock_p1_${id}_sheet_v2.png`,
    baselineFile: `prelock_p1_${id}_sheet_v1.png`,
    engine: 'prelock_pack/1',
    roomVersion: 'v2',
    status: 'draft',
    editableSpec: {},
    transcripts: [],
    shellAndNotes: { dimensions: '', revitElements: [], planNotes: [] },
    knowledgeBase: { standardDoc: '', rules: [] },
    views: [
      { id: 'plan', title: `${id} ENLARGED PLAN`, rect: [100, 100, 1400, 1000] },
    ],
    ...overrides,
  }
}

test('sheetview1 pure: computeFittedSheetZoom scales an overflowing sheet so both width and height fit with breathing margin', () => {
  const z = computeFittedSheetZoom({
    stageWidth: 1248,
    stageHeight: 625,
    sheetWidth: 1113,
    sheetHeight: 742,
  })
  ok(z !== null && z < 1, 'overflowing sheet gets zoom < 1')
  eq(Math.round(z * 100), 81)
  ok(1113 * z <= 1248 && 742 * z <= 625, 'scaled sheet fits strictly inside stage')

  const zWide = computeFittedSheetZoom({
    stageWidth: 700,
    stageHeight: 900,
    sheetWidth: 1113,
    sheetHeight: 742,
  })
  eq(Math.round(zWide * 100), 60)
  ok(1113 * zWide <= 700 && 742 * zWide <= 900, 'horizontally constrained sheet fits inside stage')

  eq(computeFittedSheetZoom({ stageWidth: 1400, stageHeight: 900, sheetWidth: 800, sheetHeight: 500 }), 1)
  eq(computeFittedSheetZoom({ stageWidth: 0, stageHeight: 600, sheetWidth: 1000, sheetHeight: 700 }), null)
})

test('sheetview1 pure: mini-map requires a real whole-house/floor-plan room AND a drawn non-placeholder sheet', () => {
  const drawnInterior = makeRoom('104', 'RM 104')
  const drawnFallbackMud = makeRoom('118', 'RM 118', { name: 'Room 118 — Mud Hall', category: 'Service & Utility Core' })
  const wholeHouseV0Version = makeRoom('A101', 'A101', { name: 'Whole House Floor Plan', roomVersion: 'v0', sheetFile: 'a101_v2.png' })
  const wholeHouseV0File = makeRoom('A101', 'A101', { name: 'Whole House Floor Plan', roomVersion: 'v1', sheetFile: 'prelock_p1_A101_sheet_v0.png' })
  const wholeHouseCovered = makeRoom('A101', 'A101', { category: 'Whole-House', prelock: { covered: { why: 'old page hidden' } } })
  const wholeHouseDrawn = makeRoom('A101', 'A101', { name: 'Whole House Floor Plan', sheetFile: 'a101_v1.png', roomVersion: 'v1' })

  eq(isWholeHouseRoom(drawnFallbackMud), false)
  eq(isWholeHouseRoom(wholeHouseDrawn), true)
  eq(isWholeHouseRoom(wholeHouseCovered), true)

  eq(hasDrawnRoomPage(drawnInterior), true)
  eq(hasDrawnRoomPage(wholeHouseV0Version), false)
  eq(hasDrawnRoomPage(wholeHouseV0File), false)
  eq(hasDrawnRoomPage(wholeHouseCovered), false)

  // No whole-house room -> null even when interior rooms are drawn
  eq(pickHouseMinimapRoom([drawnFallbackMud, drawnInterior]), null)
  // Whole-house room exists, but its sheet is an undrawn placeholder -> null
  eq(pickHouseMinimapRoom([wholeHouseV0File, drawnInterior]), null)
  eq(pickHouseMinimapRoom([wholeHouseCovered, drawnInterior]), null)
  // Real whole-house room with a drawn sheet -> selected
  eq(pickHouseMinimapRoom([wholeHouseDrawn, drawnInterior])?.id, 'A101')

  // Even if handed a non-whole-house fallback room directly, shouldShowHouseMinimap refuses it
  eq(shouldShowHouseMinimap({ shellLanding: false, houseRoom: drawnFallbackMud, activeRoom: drawnInterior }), false)
  eq(shouldShowHouseMinimap({ shellLanding: false, houseRoom: wholeHouseV0File, activeRoom: drawnInterior }), false)
  eq(shouldShowHouseMinimap({ shellLanding: false, houseRoom: wholeHouseDrawn, activeRoom: drawnInterior }), true)
  eq(shouldShowHouseMinimap({ shellLanding: false, houseRoom: wholeHouseDrawn, activeRoom: wholeHouseDrawn }), false)
  eq(shouldShowHouseMinimap({ shellLanding: true, houseRoom: wholeHouseDrawn, activeRoom: drawnInterior }), false)
})

async function withMountedStudio({ rooms, defaultRoomId, search = '?room=104', stageSize = { w: 1248, h: 625 }, imgSizes = {} }, fn) {
  const origWindow = globalThis.window
  const origDocument = globalThis.document
  const origSessionStorage = globalThis.sessionStorage
  const origFetch = globalThis.fetch
  const origRO = globalThis.ResizeObserver

  const wheelListeners = new Set()
  const stageDom = {
    clientWidth: stageSize.w,
    clientHeight: stageSize.h,
    addEventListener(type, cb) { if (type === 'wheel') wheelListeners.add(cb) },
    removeEventListener(type, cb) { if (type === 'wheel') wheelListeners.delete(cb) },
    setPointerCapture() {},
  }
  const imgDom = {
    clientWidth: 1113,
    clientHeight: 742,
    naturalWidth: 6336,
    naturalHeight: 4224,
    complete: true,
  }

  const applyImgDimsForTree = (tree) => {
    const mainImgs = findElements(tree, (el) => el.type === 'img' && el.props?.ref)
    if (mainImgs[0]) {
      const src = String(mainImgs[0].props?.src || '')
      const matchKey = Object.keys(imgSizes).find((k) => src.includes(k))
      const dims = matchKey ? imgSizes[matchKey] : { clientW: 1113, clientH: 742, natW: 6336, natH: 4224 }
      imgDom.clientWidth = dims.clientW
      imgDom.clientHeight = dims.clientH
      imgDom.naturalWidth = dims.natW
      imgDom.naturalHeight = dims.natH
      imgDom.complete = true
      mainImgs[0].props.ref.current = imgDom
    }
    const stageDivs = findElements(tree, (el) => el.type === 'div' && el.props?.ref && el.props?.onPointerDown)
    if (stageDivs[0]) {
      stageDivs[0].props.ref.current = stageDom
    }
  }

  const cleanups = []
  const driver = {
    states: [],
    refs: [],
    effectDeps: [],
    pendingEffects: [],
    stateIdx: 0,
    refIdx: 0,
    effectIdx: 0,
  }
  const mem = new Map()
  globalThis.sessionStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)) },
    removeItem: (k) => { mem.delete(k) },
  }
  globalThis.window = {
    location: { search, protocol: 'https:' },
    addEventListener() {},
    removeEventListener() {},
  }
  globalThis.document = {
    cookie: '',
    addEventListener() {},
    removeEventListener() {},
    getElementById() { return null },
  }
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.startsWith('/api/canvas/state')) {
      return new Response(
        JSON.stringify({
          project: 'Project S-26',
          subtitle: 'Studio',
          defaultRoomId,
          rooms,
          library: { patterns: [], settingsByType: {}, primitives: [] },
          constraints: { revitWrites: 0 },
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

  const render = () => {
    driver.stateIdx = 0
    driver.refIdx = 0
    driver.effectIdx = 0
    driver.pendingEffects = []
    const tree = CanvasStudio({ projectId: 'p-syn', projectLabel: 'Synatschk' })
    applyImgDimsForTree(tree)
    return tree
  }
  const flush = () => {
    const batch = driver.pendingEffects.splice(0)
    for (const eff of batch) {
      const c = eff.fn()
      if (typeof c === 'function') cleanups.push(c)
    }
  }
  const settle = async () => {
    let tree = render()
    flush()
    await new Promise((r) => setTimeout(r, 15))
    tree = render()
    flush()
    tree = render()
    flush()
    return render()
  }

  globalThis.__sheetviewDriver = driver
  try {
    await fn({ render, flush, settle, stageDom, imgDom, wheelListeners })
  } finally {
    for (const c of cleanups) {
      try { c() } catch {}
    }
    delete globalThis.__sheetviewDriver
    globalThis.window = origWindow
    globalThis.document = origDocument
    globalThis.sessionStorage = origSessionStorage
    globalThis.fetch = origFetch
    globalThis.ResizeObserver = origRO
  }
}

test('sheetview1 studio: first view opens fitted (not 100%), sheet change fits again, reset restores fit, and wheel/drag keep working', async () => {
  const rooms = [
    makeRoom('118', 'RM 118', {
      roomVersion: 'v0',
      sheetFile: 'prelock_p1_118_sheet_v0.png',
      prelock: { covered: { why: 'old page hidden' } },
    }),
    makeRoom('104', 'RM 104'),
    makeRoom('106', 'RM 106'),
  ]
  const imgSizes = {
    '104_sheet_v2': { clientW: 1113, clientH: 742, natW: 6336, natH: 4224 },
    '106_sheet_v2': { clientW: 1200, clientH: 900, natW: 6336, natH: 4752 },
  }

  await withMountedStudio({ rooms, defaultRoomId: '118', search: '?room=104', imgSizes }, async ({ render, flush, settle, imgDom, wheelListeners }) => {
    let tree = await settle()

    const getZoomReadout = (t) => {
      const spans = findElements(t, (el) => el.type === 'span' && /^\d+%$/.test(textOf(el).trim()))
      return spans[0] ? textOf(spans[0]).trim() : null
    }
    const getTransform = (t) => {
      const wrappers = findElements(t, (el) => el.type === 'div' && typeof el.props?.style?.transform === 'string')
      return wrappers[0]?.props.style.transform ?? null
    }

    eq(getZoomReadout(tree), '81%')
    ok(getTransform(tree)?.startsWith('translate(0px, 0px) scale(0.808'), `expected fitted scale, got ${getTransform(tree)}`)

    ok(wheelListeners.size > 0, 'wheel listener attached to stage')
    for (const onWheel of wheelListeners) {
      onWheel({ deltaY: -120, preventDefault() {} })
    }
    tree = render()
    eq(getZoomReadout(tree), '93%')

    const stageEl = findElements(tree, (el) => el.type === 'div' && el.props?.onPointerDown)[0]
    stageEl.props.onPointerDown({ button: 0, clientX: 400, clientY: 300, pointerId: 1, target: {}, currentTarget: { setPointerCapture() {} } })
    stageEl.props.onPointerMove({ clientX: 460, clientY: 335 })
    stageEl.props.onPointerUp()
    tree = render()
    ok(getTransform(tree)?.startsWith('translate(60px, 35px)'), `expected panned transform, got ${getTransform(tree)}`)

    const resetBtn = findElements(tree, (el) => el.type === 'button' && textOf(el).trim() === 'reset')[0]
    resetBtn.props.onClick()
    tree = render()
    eq(getZoomReadout(tree), '81%')
    ok(getTransform(tree)?.startsWith('translate(0px, 0px) scale(0.808'), `reset brings back fitted view, got ${getTransform(tree)}`)

    const viewChip = findElements(tree, (el) => el.type === 'button' && textOf(el).includes('104 ENLARGED PLAN'))[0]
    viewChip.props.onClick()
    tree = render()
    ok(getZoomReadout(tree) !== '81%', 'sub-view chip zoomed away from full-sheet fit')
    const fullSheetBtn = findElements(tree, (el) => el.type === 'button' && textOf(el).trim() === 'Full Sheet')[0]
    fullSheetBtn.props.onClick()
    tree = render()
    eq(getZoomReadout(tree), '81%')
    ok(getTransform(tree)?.startsWith('translate(0px, 0px) scale(0.808'), 'Full Sheet brings back fitted view')

    const rm106Btn = findElements(tree, (el) => el.type === 'button' && textOf(el).includes('RM 106'))[0]
    rm106Btn.props.onClick()
    tree = render()
    flush()
    const mainImg = findElements(tree, (el) => el.type === 'img' && el.props?.ref)[0]
    mainImg.props.onLoad({ currentTarget: imgDom })
    tree = render()
    eq(getZoomReadout(tree), '67%')
    ok(getTransform(tree)?.startsWith('translate(0px, 0px) scale(0.666'), `room switch re-fitted to 67%, got ${getTransform(tree)}`)
  })
})

test('sheetview1 studio B1: mini-map is NOT rendered when project has no whole-house/floor-plan room (defaultRoomId fallback only, even if drawn)', async () => {
  const rooms = [
    makeRoom('118', 'RM 118', { name: 'Room 118 — Mud Hall', category: 'Service & Utility Core', roomVersion: 'v2', sheetFile: 'prelock_p1_118_sheet_v2.png' }),
    makeRoom('104', 'RM 104'),
  ]
  await withMountedStudio({ rooms, defaultRoomId: '118', search: '?room=104' }, async ({ settle }) => {
    const tree = await settle()
    const minimaps = findElements(tree, (el) => el.type === 'button' && el.props?.title === 'Back to the whole-house floor plan')
    eq(minimaps.length, 0)
  })
})

test('sheetview1 studio B2: mini-map is NOT rendered when whole-house room has an undrawn placeholder sheet', async () => {
  const rooms = [
    makeRoom('A101', 'A101', {
      name: 'Whole House Floor Plan',
      category: 'Whole-House',
      roomVersion: 'v0',
      sheetFile: 'prelock_p1_A101_sheet_v0.png',
      prelock: { covered: { why: 'old page hidden' } },
    }),
    makeRoom('104', 'RM 104'),
  ]
  await withMountedStudio({ rooms, defaultRoomId: 'A101', search: '?room=104' }, async ({ settle }) => {
    const tree = await settle()
    const minimaps = findElements(tree, (el) => el.type === 'button' && el.props?.title === 'Back to the whole-house floor plan')
    eq(minimaps.length, 0)
  })
})

test('sheetview1 studio B3: mini-map IS rendered when a real whole-house sheet exists (regardless of whether viewed room has a page)', async () => {
  const rooms = [
    makeRoom('A101', 'A101', {
      name: 'Whole House Floor Plan',
      category: 'Whole-House',
      roomVersion: 'v1',
      sheetFile: 's26_whole_house_plan_v1.png',
    }),
    makeRoom('104', 'RM 104'),
    makeRoom('109', 'RM 109', {
      roomVersion: 'v0',
      sheetFile: 'prelock_p1_109_sheet_v0.png',
    }),
  ]
  await withMountedStudio({ rooms, defaultRoomId: 'A101', search: '?room=104' }, async ({ settle }) => {
    const tree = await settle()
    const minimaps = findElements(tree, (el) => el.type === 'button' && el.props?.title === 'Back to the whole-house floor plan')
    eq(minimaps.length, 1)
  })
  await withMountedStudio({ rooms, defaultRoomId: 'A101', search: '?room=109' }, async ({ settle }) => {
    const tree = await settle()
    const minimaps = findElements(tree, (el) => el.type === 'button' && el.props?.title === 'Back to the whole-house floor plan')
    eq(minimaps.length, 1)
  })
})

await run()
