// Work order of 14 December 2026, second part, change 1: the red failure notice clears the cookie it came
// from as soon as it is shown. Before, only "Dismiss" cleared it, so the notice came back on a refresh for
// up to 60 seconds (ACTION_ERROR_SECONDS), also after a later save that worked.
// Third part, changes 2 and 3: the clearing runs for each failure in a row, and "Dismiss" hides the box
// through the component's state, so a failure that follows directly is shown.
// The banner is a client component. Its hooks run here through a stand-in for react that keeps React's two
// rules (an effect runs when what it depends on has changed; state belongs to one instance of the
// component), and the effects are then run the way the browser runs them. A test file may swap one module
// for its own stand-in (scripts/test-support/own.mjs).
import { test, eq, run } from '../test-support/runner.mjs'
import { cookieJar } from '../test-support/seeds.mjs'
import { standInFor } from '../test-support/own.mjs'

const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)
const REACT_STAND_IN = `
const changed = (a, b) => !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
let instance = null
let slot = 0
/** a new instance of the component: it starts with no state */
export function beginInstance() { instance = { hooks: [], effects: [], toRun: [] } }
/** the component is rendered once more */
export function beginRender() { slot = 0; instance.toRun = [] }
export function useState(initial) {
  const i = slot++
  if (!(i in instance.hooks)) instance.hooks[i] = typeof initial === 'function' ? initial() : initial
  return [instance.hooks[i], (value) => { instance.hooks[i] = typeof value === 'function' ? value(instance.hooks[i]) : value }]
}
export function useEffect(effect, deps) {
  const i = slot++
  if (changed(instance.effects[i], deps)) { instance.effects[i] = deps; instance.toRun.push(effect) }
}
/** the effects this render has to run */
export function takeEffects() { return instance.toRun }
`
const endStandIn = standInFor({
  react: moduleUrl(REACT_STAND_IN),
  'react/jsx-runtime': moduleUrl('export const jsx = (type, props, key) => ({ type, props, key }); export const jsxs = jsx'),
})
const react = await import(moduleUrl(REACT_STAND_IN))

const { ActionNoticeBanner } = await import('@/components/action-notice-banner')
const { ActionNotice } = await import('@/components/action-notice')
const COOKIE = 'intent_action_error'
const FIRST = { cookie: COOKIE, what: 'The decision line', reason: 'connection lost' }
const SECOND = { cookie: COOKIE, what: 'The open question', reason: 'connection lost again' }

/** the browser's cookie jar and the notice's box: what the banner writes is kept or dropped as a browser does */
function browser() {
  const jar = new Map([[COOKIE, 'first failure'], ['next_session', 'keep-me']])
  const dom = {
    /** how often the page was asked for the notice's box (the banner no longer takes the box down itself) */
    askedForTheBox: 0,
  }
  globalThis.document = {
    set cookie(text) {
      const [pair, ...attributes] = text.split(';').map((part) => part.trim())
      const name = pair.slice(0, pair.indexOf('='))
      if (attributes.includes('max-age=0')) jar.delete(name)
      else jar.set(name, pair.slice(name.length + 1))
    },
    get cookie() {
      return [...jar].map(([name, value]) => name + '=' + value).join('; ')
    },
    querySelector: () => {
      dom.askedForTheBox++
      return null
    },
  }
  return { jar, dom }
}
/** a new instance of the banner on the page for the first time, with its effects run */
function mount(props) {
  react.beginInstance()
  return renderAgain(props)
}
/** the same instance rendered again, with the effects this render has to run */
function renderAgain(props) {
  react.beginRender()
  const tree = ActionNoticeBanner(props)
  for (const effect of react.takeEffects()) effect()
  return tree
}
const buttonOf = (tree) => tree.props.children.find((child) => child && child.type === 'button')
const textOf = (node) =>
  typeof node === 'string' ? node : Array.isArray(node && node.props && node.props.children) ? node.props.children.map(textOf).join('') : node && node.props && node.props.children ? textOf(node.props.children) : ''

// ---- change 1: the cookie is cleared when the notice is shown ----

test('failure notice: as soon as it is shown, the cookie it came from is cleared', () => {
  const { jar } = browser()
  mount(FIRST)
  eq(jar.has(COOKIE), false)
})

test('failure notice: clearing it leaves the other cookies alone', () => {
  const { jar } = browser()
  jar.delete(COOKIE)
  mount(FIRST)
  eq([...jar.keys()], ['next_session'])
})

// ---- change 2: the clearing runs for each failure in a row ----

test('failure notice: a second failure that follows directly clears its cookie too', () => {
  const { jar } = browser()
  mount(FIRST)
  // the second save fails while the first notice is still on the page
  jar.set(COOKIE, 'second failure')
  renderAgain(SECOND)
  eq(jar.has(COOKIE), false)
})

// ---- change 3: Dismiss hides the box through state, and a later failure is shown ----

test('failure notice: Dismiss hides the box through the component, not by taking it off the page', () => {
  const { dom } = browser()
  const tree = mount(FIRST)
  buttonOf(tree).props.onClick()
  eq([renderAgain(FIRST), dom.askedForTheBox], [null, 0])
})

test('failure notice: the box is still on the page until Dismiss is pressed', () => {
  browser()
  const tree = mount(FIRST)
  eq([tree === null, textOf(tree).includes('The decision line was not saved.'), textOf(tree).includes('connection lost')], [false, true, true])
})

test('failure notice: a failure that follows directly gets a banner of its own, so it is shown', async () => {
  browser()
  const jar = cookieJar()
  jar.set(COOKIE, JSON.stringify({ what: FIRST.what, reason: FIRST.reason }))
  const first = await ActionNotice()
  jar.set(COOKIE, JSON.stringify({ what: SECOND.what, reason: SECOND.reason }))
  const second = await ActionNotice()
  eq([typeof first.key, first.key !== second.key, second.props.what], ['string', true, SECOND.what])
  cookieJar()
})

await run()
endStandIn()
