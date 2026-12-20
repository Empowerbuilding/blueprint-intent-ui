// Stage A (A6): readRoomParam parses ?room=<code> from a URL query string without useSearchParams.
import { test, eq, run } from '../test-support/runner.mjs'

const { readRoomParam } = await import('@/lib/canvas/slim')

test('slim open room: returns the room value for ?room=114', () => {
  eq(readRoomParam('?room=114'), '114')
  eq(readRoomParam('room=114'), '114')
  eq(readRoomParam('?room=%20114%20'), '114')
})

test('slim open room: returns the room value when mixed with other query parameters', () => {
  eq(readRoomParam('?foo=1&room=114&bar=2'), '114')
  eq(readRoomParam('?a=alpha&b=beta&room=B12'), 'B12')
})

test('slim open room: returns null when room is absent, empty, or whitespace', () => {
  eq(readRoomParam(''), null)
  eq(readRoomParam('?'), null)
  eq(readRoomParam('?foo=1&bar=2'), null)
  eq(readRoomParam('?room='), null)
  eq(readRoomParam('?room=   '), null)
  eq(readRoomParam('?foo=1&room=%20%20&bar=2'), null)
  eq(readRoomParam(null), null)
  eq(readRoomParam(undefined), null)
})

await run()
