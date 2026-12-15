// Work order of 14 December 2026, second part, change 6: a development server does not write its own
// block into AGENTS.md. That file is the repository's seven-line rule file (rule-file.test.mjs); Next 16
// writes a managed block into it when `next dev` finds a coding agent. The opt-out is `agentRules: false`
// in next.config.ts. With it off, `next dev` only removes a block Next itself wrote.
import { test, eq, run } from '../test-support/runner.mjs'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const { default: config } = await import('../../next.config.ts')
const { configSchema } = await import('next/dist/server/config-schema.js')
const { AGENT_RULES_START_MARKER, AGENT_RULES_END_MARKER, removeAgentRulesFiles } = await import('next/dist/server/lib/generate-agent-files.js')
const rules = readFileSync(new URL('../../AGENTS.md', import.meta.url), 'utf8')

test('next config: the development server is told not to write agent rules', () => {
  eq(config.agentRules, false)
})

test('next config: that is an option the installed Next knows', () => {
  eq([configSchema.safeParse({ agentRules: false }).success, configSchema.safeParse({ agentRules_turned_off: false }).success], [true, false])
})

test('next config: the development server runs its agent-rules step only while the option is on', async () => {
  const { readFileSync: read } = await import('node:fs')
  const startServer = read(new URL('../../node_modules/next/dist/server/lib/start-server.js', import.meta.url), 'utf8')
  eq(/syncAgentRulesForDev\)\(dir, initResult\.agentRules !== false\)/.test(startServer), true)
})

test('next config: with the option off, what the development server does to AGENTS.md leaves the rule file untouched', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'intent-rules-'))
  writeFileSync(path.join(dir, 'AGENTS.md'), rules)
  eq([removeAgentRulesFiles(dir).agentsMd, readFileSync(path.join(dir, 'AGENTS.md'), 'utf8')], ['unchanged', rules])
})

test('next config: and takes only its own block out of a file that has one', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'intent-rules-'))
  const withBlock = [AGENT_RULES_START_MARKER, 'Managed by Next.js', AGENT_RULES_END_MARKER, '', rules].join('\n')
  writeFileSync(path.join(dir, 'AGENTS.md'), withBlock)
  const after = readFileSync(path.join(dir, 'AGENTS.md'), 'utf8')
  removeAgentRulesFiles(dir)
  const kept = readFileSync(path.join(dir, 'AGENTS.md'), 'utf8')
  eq([after === withBlock, kept.includes(AGENT_RULES_START_MARKER), rules.split('\n').every((line) => kept.includes(line)), existsSync(path.join(dir, 'AGENTS.md'))], [true, false, true, true])
})

await run()
