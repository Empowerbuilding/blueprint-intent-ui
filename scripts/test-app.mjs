// The app's own tests — the server routes, server actions and components, run on the in-memory database
// (scripts/test-support). `npm test` runs them after the library tests (scripts/test-libs.mjs).
import { run } from './test-support/runner.mjs'

await import('./tests/emit-message.test.mjs')
await import('./tests/emit-refusal.test.mjs')
await import('./tests/notify-channel.test.mjs')
await import('./tests/defects.test.mjs')

await run()
