// Loader hooks for the app's own tests (scripts/test-app.mjs). They let plain `node` import the
// server code the way Next builds it: the `@/` alias resolves to src/, relative imports without an
// extension resolve to their .ts/.tsx file, and the Next-only modules are swapped for small stand-ins
// (nothing here talks to a network). Only scripts/test-support/register.mjs turns them on.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const here = path.dirname(fileURLToPath(import.meta.url))
export const root = path.resolve(here, '../..')
const srcDir = path.join(root, 'src')
const srcUrl = pathToFileURL(srcDir).href + '/'

const STUBS = {
  'next/server': 'stubs/next-server.mjs',
  'next/cache': 'stubs/next-cache.mjs',
  'next/navigation': 'stubs/next-navigation.mjs',
  'next/headers': 'stubs/next-headers.mjs',
  '@/lib/supabase/server': 'stubs/supabase-server.mjs',
  '@supabase/supabase-js': 'stubs/supabase-js.mjs',
  '@/lib/canvas/engine': 'stubs/canvas-engine.mjs',
  '@/lib/canvas-matrix': 'stubs/canvas-matrix.mjs',
  '@/lib/vision-gate': 'stubs/vision-gate.mjs',
  '@/lib/storage': 'stubs/storage.mjs',
}

const withExtension = /\/[^/]*\.[a-z]+$/

function resolveFile(base) {
  for (const candidate of [base + '.ts', base + '.tsx', path.join(base, 'index.ts'), base]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return { url: pathToFileURL(candidate).href, format: 'module', shortCircuit: true }
    }
  }
  throw new Error('test loader: cannot resolve ' + base)
}

let ownStubsFile = null
export async function initialize(data) {
  ownStubsFile = data.ownStubsFile
}

/** the modules the test file stands in for itself: what is imported → a module url (scripts/test-support/own.mjs) */
function ownStubs() {
  try {
    return ownStubsFile && fs.existsSync(ownStubsFile) ? JSON.parse(fs.readFileSync(ownStubsFile, 'utf8')) : null
  } catch {
    return null
  }
}

export async function resolve(specifier, context, next) {
  const own = ownStubs()
  if (own && Object.hasOwn(own, specifier)) return { url: own[specifier], format: 'module', shortCircuit: true }
  if (STUBS[specifier]) {
    return { url: pathToFileURL(path.join(here, STUBS[specifier])).href, format: 'module', shortCircuit: true }
  }
  if (specifier.startsWith('@/')) return resolveFile(path.join(srcDir, specifier.slice(2)))
  // a relative import written Next-style (no extension) inside src/
  if (specifier.startsWith('.') && context.parentURL && context.parentURL.startsWith(srcUrl) && !withExtension.test(specifier)) {
    return resolveFile(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier.split('?')[0]))
  }
  return next(specifier, context)
}

const compiled = new Map()

export async function load(url, context, next) {
  if (url.startsWith(srcUrl) && /\.tsx?$/.test(url)) {
    let out = compiled.get(url)
    if (!out) {
      const file = fileURLToPath(url)
      const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        fileName: file,
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, isolatedModules: true },
      })
      out = { format: 'module', source: outputText, shortCircuit: true }
      compiled.set(url, out)
    }
    return out
  }
  return next(url, context)
}
