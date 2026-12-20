// Stage A (A1): the top navigation bar becomes one "More" button whose menu lists all 14 addresses
// (the seven primary areas plus the four Rulebook sub-pages and three Blueprint sub-pages).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__slimCreateEl = createElement
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

standInFor({
  'next/link': moduleUrl(
    "export default function Link({ href, children, ...rest }) { return globalThis.__slimCreateEl('a', { href, ...rest }, children) }",
  ),
  'next/navigation': moduleUrl(
    "export function usePathname() { return globalThis.__slimPathname || '/decisions' }",
  ),
})

const { MainNav, MORE_MENU_ITEMS, MORE_MENU_HREFS } = await import('@/components/main-nav')

const EXPECTED_PATHS = [
  '/decisions',
  '/projects',
  '/canvas',
  '/rulebook/checks',
  '/rulebook/defaults',
  '/rulebook/kinds',
  '/rulebook/model-checks',
  '/rulebook/standards',
  '/library',
  '/learnings',
  '/blueprint',
  '/blueprint/capabilities',
  '/blueprint/lessons',
  '/blueprint/patterns',
]

test('slim menu: MORE_MENU_ITEMS lists all 14 required addresses including Rulebook and Blueprint sub-pages', () => {
  eq(MORE_MENU_HREFS, EXPECTED_PATHS)
  const rulebook = MORE_MENU_ITEMS.find((item) => item.href === '/rulebook/checks')
  const blueprint = MORE_MENU_ITEMS.find((item) => item.href === '/blueprint')
  eq(
    rulebook?.children?.map((c) => c.href),
    ['/rulebook/defaults', '/rulebook/kinds', '/rulebook/model-checks', '/rulebook/standards'],
  )
  eq(
    blueprint?.children?.map((c) => c.href),
    ['/blueprint/capabilities', '/blueprint/lessons', '/blueprint/patterns'],
  )
})

test('slim menu: closed MainNav renders only the More button with aria attributes', () => {
  const html = renderToStaticMarkup(createElement(MainNav))
  ok(html.includes('data-testid="more-button"'), 'renders more-button')
  ok(html.includes('type="button"'), 'button has type=button')
  ok(html.includes('aria-expanded="false"'), 'closed aria-expanded is false')
  ok(html.includes('aria-haspopup="menu"'), 'aria-haspopup is menu')
  ok(html.includes('>More</button>'), 'button label is More')
  eq(html.includes('data-testid="more-menu"'), false)
})

test('slim menu: open MainNav renders more-menu containing links to every required address', () => {
  const html = renderToStaticMarkup(createElement(MainNav, { initialOpen: true }))
  ok(html.includes('aria-expanded="true"'), 'open aria-expanded is true')
  ok(html.includes('data-testid="more-menu"'), 'renders more-menu container')
  for (const href of EXPECTED_PATHS) {
    ok(html.includes(`href="${href}"`), `menu includes link to ${href}`)
  }
})

await run()
