// Work order of 14 December 2026, second part, change 6: a development server does not write its own
// block into AGENTS.md. That file is the repository's seven-line rule file (rule-file.test.mjs); Next 16
// writes a managed block into it when `next dev` finds a coding agent. The opt-out is `agentRules: false`
// in next.config.ts.
// Third part, change 7: this test reads what the configuration file says and nothing inside Next's own
// folder, so an upgrade of Next cannot fail it.
import { test, eq, run } from '../test-support/runner.mjs'

const { default: config } = await import('../../next.config.ts')

test('next config: the development server is told not to write agent rules', () => {
  eq(config.agentRules, false)
})

await run()
