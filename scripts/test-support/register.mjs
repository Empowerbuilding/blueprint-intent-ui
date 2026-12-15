// `node --import ./scripts/test-support/register.mjs <script>` turns the test loader hooks on.
import { register } from 'node:module'
import os from 'node:os'
import path from 'node:path'

// The hooks run on a thread of their own, so a test file cannot hand them anything through globalThis. The
// one thing a test file may give them — a module it stands in for itself — goes through a small file, named here.
register('./hooks.mjs', import.meta.url, { data: { ownStubsFile: path.join(os.tmpdir(), 'codie-own-stubs-' + process.pid + '.json') } })
