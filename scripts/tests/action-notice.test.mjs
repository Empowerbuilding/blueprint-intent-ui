// Work order of 14 December 2026, second part, change 1: the red failure notice clears the cookie it came
// from as soon as it is shown. Before, only "Dismiss" cleared it, so the notice came back on a refresh for
// up to 60 seconds (ACTION_ERROR_SECONDS), also after a later save that worked.
// The banner is a client component. Its effect is collected here through a stand-in for react
// (scripts/test-support/own.mjs), then run the way the browser runs it when the banner is first on the page.
import { test, eq, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)
globalThis.__codieEffects = []
standInFor({
  react: moduleUrl('export function useEffect(effect, deps) { globalThis.__codieEffects.push({ effect, deps }) }'),
  'react/jsx-runtime': moduleUrl('export const jsx = (type, props) => ({ type, props }); export const jsxs = jsx'),
})

const { ActionNoticeBanner } = await import('@/components/action-notice-banner')
const COOKIE = 'intent_action_error'
const FAILURE = '{"what":"The decision line","reason":"connection lost"}'

/** the browser's cookie jar and the notice's box: what the banner writes is kept or dropped as a browser does */
function browser() {
  const jar = new Map([[COOKIE, FAILURE], ['next_session', 'keep-me']])
  const box = {
    removed: false,
    remove() {
      this.removed = true
    },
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
    querySelector: (selector) => (selector === '[data-action-error]' ? box : null),
  }
  return { jar, box }
}
/** the banner on the page for the first time, with its effect run */
function show(props) {
  const tree = ActionNoticeBanner(props)
  const effects = globalThis.__codieEffects.splice(0)
  for (const { effect } of effects) effect()
  return { tree, effects }
}
const textOf = (node) => (typeof node === 'string' ? node : (node && node.props && node.props.children) instanceof Array ? node.props.children.map(textOf).join('') : node && node.props && node.props.children ? textOf(node.props.children) : '')

test('failure notice: as soon as it is shown, the cookie it came from is cleared', () => {
  const { jar } = browser()
  show({ cookie: COOKIE, what: 'The decision line', reason: 'connection lost' })
  eq(jar.has(COOKIE), false)
})

test('failure notice: clearing it leaves the other cookies alone', () => {
  const { jar } = browser()
  show({ cookie: COOKIE, what: 'The decision line', reason: 'connection lost' })
  eq([...jar.keys()], ['next_session'])
})

test('failure notice: nothing else in the jar is cleared when there was no notice', () => {
  const { jar } = browser()
  jar.delete(COOKIE)
  show({ cookie: COOKIE, what: 'The decision line', reason: 'connection lost' })
  eq([...jar.keys()], ['next_session'])
})

test('failure notice: it is cleared when shown, before Dismiss is pressed', () => {
  const { jar, box } = browser()
  const { tree } = show({ cookie: COOKIE, what: 'The decision line', reason: 'connection lost' })
  eq([jar.has(COOKIE), box.removed], [false, false])
  const button = tree.props.children.find((child) => child && child.type === 'button')
  button.props.onClick()
  eq([jar.has(COOKIE), box.removed], [false, true])
})

test('failure notice: the box still says what was not saved and why', () => {
  browser()
  const { tree } = show({ cookie: COOKIE, what: 'The decision line', reason: 'connection lost' })
  eq([tree.props.role, textOf(tree).includes('The decision line was not saved.'), textOf(tree).includes('connection lost')], ['alert', true, true])
})

await run()
