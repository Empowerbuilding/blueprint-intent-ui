// Proof for the Empower Building rebrand (job intentrebrand1, 24 December 2026, ORDER.md stage 6).
// Reads the built source files directly — this is a style/content/asset proof, not a page render.
// Each check here is written to fail if its paired change is undone; see BUILD_NOTE.md / REPORT.md
// in the job folder for the "undo it, watch it fail" verification notes.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, run } from '../test-support/runner.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const exists = (p) => fs.existsSync(path.join(root, p))

// ---------------------------------------------------------------------------
// 1. the tokens in globals.css have the Empower values
// ---------------------------------------------------------------------------
test('rebrand: globals.css brand + surface tokens carry the Empower Building values', () => {
  const css = read('src/app/globals.css')
  ok(css.includes('--color-gold: #29aeff;'), 'brand blue token is #29aeff')
  ok(css.includes('--color-gold-light: #5cc4ff;'), 'brand light token is #5cc4ff')
  ok(css.includes('--color-gold-dark: #0284c7;'), 'brand dark token is #0284c7')
  ok(css.includes('--color-bh-black: #020817;'), 'near-black navy surface is #020817')
  ok(css.includes('--color-bh-panel: #060e23;'), 'panel surface is #060e23')
  ok(css.includes('--color-bh-card: #0f172e;'), 'card surface is #0f172e')
  ok(css.includes('--color-bh-border: #1e293b;'), 'border is #1e293b')
  ok(!css.includes('#b8860b'), 'old Barnhaus gold value is gone from the token block')
  ok(!css.includes('#daa520'), 'old Barnhaus gold-light value is gone from the token block')
})

// ---------------------------------------------------------------------------
// 2. "Barnhaus" is gone from the places named in stage 3, with the named exceptions kept
// ---------------------------------------------------------------------------
test('rebrand: Barnhaus is gone from sign-in, header, library label and canvas error copy', () => {
  const login = read('src/app/login/page.tsx')
  ok(!/Barnhaus/.test(login), 'login page carries no Barnhaus text')
  ok(login.includes('Empower Building'), 'login page names Empower Building')
  ok(login.includes('you@yourcompany.com'), 'login email placeholder is company-neutral')
  ok(!login.includes('barnhaussteelbuilders.com'), 'login email placeholder drops the Barnhaus domain')
  ok(!/Accounts are provisioned by Mitch/.test(login), 'old provisioning line is gone')

  const appLayout = read('src/app/(app)/layout.tsx')
  ok(!/Barnhaus/.test(appLayout), 'persistent app header carries no Barnhaus text')
  ok(appLayout.includes('Empower Building'), 'persistent app header names Empower Building')

  const library = read('src/app/(app)/library/page.tsx')
  ok(!/Barnhaus library/.test(library), '"Barnhaus library" label is gone')

  const canvasError = read('src/app/(app)/canvas/error.tsx')
  const projectCanvasError = read('src/app/(app)/projects/[id]/canvas/error.tsx')
  ok(!canvasError.includes('barnhaus-codie-intent-app'), 'canvas error page drops the Codie channel name')
  ok(!projectCanvasError.includes('barnhaus-codie-intent-app'), 'project canvas error page drops the Codie channel name')

  const hotspotTitle = read('src/components/canvas/live/CanvasStudio.tsx')
  ok(!/Gold hotspot regions/.test(hotspotTitle), '"Gold hotspot regions" wording is gone')

  // named exceptions (stage 3): standards/technical descriptions, left for Mitch, must still be present
  ok(read('src/lib/canvas/drawing-contract.ts').includes('Barnhaus lineweights'), 'drawing-contract.ts keeps its Barnhaus lineweights note (left for Mitch)')
  ok(read('src/lib/contract-selection.ts').includes('Barnhaus Custom Preset'), 'contract-selection.ts keeps its Barnhaus Custom Preset note (left for Mitch)')
})

// ---------------------------------------------------------------------------
// 3. the three Barnhaus logos + template pictures are gone; the Empower mark + robots.txt are there
// ---------------------------------------------------------------------------
test('rebrand: old Barnhaus/template assets are removed and the Empower mark + robots.txt exist', () => {
  for (const gone of [
    'public/logo-full.png',
    'public/logo-mark.png',
    'public/logo-word.png',
    'public/file.svg',
    'public/globe.svg',
    'public/next.svg',
    'public/vercel.svg',
    'public/window.svg',
    'src/app/(app)/projects/[id]/rooms/[roomId]/page.tsx.bak-lightbox',
    'src/components/outline-lightbox.tsx',
  ]) {
    ok(!exists(gone), gone + ' no longer exists')
  }
  ok(exists('public/empower-mark.png'), 'public/empower-mark.png exists')
  ok(exists('public/robots.txt'), 'public/robots.txt exists')
  ok(read('public/robots.txt').includes('Disallow: /'), 'robots.txt disallows every path')
  ok(exists('src/app/favicon.ico'), 'favicon.ico exists')
  ok(exists('src/app/apple-icon.png'), 'apple-icon.png exists')
  ok(exists('src/app/opengraph-image.png'), 'opengraph-image.png exists')

  const mw = read('src/middleware.ts')
  ok(mw.includes("pathname !== '/robots.txt'"), 'middleware lets /robots.txt through without redirecting to /login')
  ok(mw.includes('robots.txt'), 'middleware matcher excludes robots.txt')
})

// ---------------------------------------------------------------------------
// 4. status pills for "waiting on you" / "unreviewed" use amber, not the brand color;
//    "waiting on Blueprint" does not use the brand color
// ---------------------------------------------------------------------------
test('rebrand: status pills split brand from amber/indigo status meaning', () => {
  const css = read('src/app/globals.css')
  ok(/\.pill-amber\s*\{[^}]*amber/.test(css), '.pill-amber exists and uses an amber utility')
  ok(/\.pill-gold\s*\{[^}]*amber/.test(css), '.pill-gold (legacy name) now renders amber, not brand blue')
  ok(/\.pill-blue\s*\{[^}]*indigo/.test(css), '.pill-blue is indigo so it is visually distinct from brand-blue buttons/tabs')

  const pill = read('src/components/pill.tsx')
  ok(/unreviewed:\s*'amber'/.test(pill), 'REVIEW_STATE_TONE.unreviewed is amber')
  ok(/review:\s*'amber'/.test(pill), 'PROJECT_STATUS_TONE.review is amber')

  const tracker = read('src/components/progress-tracker.tsx')
  ok(/who === 'you'\)\s*return\s*<Pill tone="amber">Waiting on you<\/Pill>/.test(tracker), '"Waiting on you" pill tone is amber')
  ok(/who === 'blueprint'\)\s*return\s*<Pill tone="blue">Waiting on Blueprint<\/Pill>/.test(tracker), '"Waiting on Blueprint" pill tone is "blue" (now rendered indigo, not brand)')
})

// ---------------------------------------------------------------------------
// 5. the cache header of project drawings says private
// ---------------------------------------------------------------------------
test('rebrand: project drawing cache header is private, not public', () => {
  const engine = read('src/lib/canvas/engine.ts')
  const matches = engine.match(/'private, max-age=31536000, immutable'/g) || []
  eq(matches.length, 2)
  ok(!engine.includes("'public, max-age=31536000, immutable'"), 'no remaining public+immutable cache literal for engine drawings')
})

// ---------------------------------------------------------------------------
// 6. the print style exists
// ---------------------------------------------------------------------------
test('rebrand: a @media print block exists with white paper and dark ink', () => {
  const css = read('src/app/globals.css')
  const m = css.match(/@media print \{[\s\S]*?\n\}/)
  ok(m, '@media print block is present')
  const block = m[0]
  ok(/#ffffff/.test(block), 'print background is white')
  ok(/#0f172a/.test(block), 'print text is dark ink')
  ok(/display:\s*none\s*!important/.test(block), 'print hides interactive chrome')
})

// ---------------------------------------------------------------------------
// 7. contrast: body text on page ground and on a card, button text on a main button,
//    link color on a card, and the darker blue on white — each >= 4.5:1
// ---------------------------------------------------------------------------
function hexToRgb(hex) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function relLum([r, g, b]) {
  const f = (c) => {
    c /= 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  const [R, G, B] = [r, g, b].map(f)
  return 0.2126 * R + 0.7152 * G + 0.0722 * B
}
function contrastRatio(hex1, hex2) {
  const L1 = relLum(hexToRgb(hex1))
  const L2 = relLum(hexToRgb(hex2))
  const [light, dark] = L1 > L2 ? [L1, L2] : [L2, L1]
  return (light + 0.05) / (dark + 0.05)
}

test('rebrand: WCAG AA contrast (>= 4.5:1) on the five required pairs', () => {
  const pairs = [
    ['body text (#f8fafc) on page ground (#020817)', '#f8fafc', '#020817'],
    ['body text (#e2e8f0, slate-200) on a card (#0f172e)', '#e2e8f0', '#0f172e'],
    ['button text (#020817, slate-950) on a main button (#29aeff brand)', '#020817', '#29aeff'],
    ['link color (#5cc4ff, brand-light) on a card (#0f172e)', '#5cc4ff', '#0f172e'],
    // #0284c7 (--color-gold-dark) is 4.10:1 on pure white — fine as a border/fill tint but not as
    // small text. Readable labels placed over white CAD sheets (CanvasStudio.tsx hotspot text) use
    // #1d4ed8 instead, which the brand audit names as the >=4.5:1 alternative for this exact case.
    ['the darker blue used for on-white hotspot label text (#1d4ed8) on white (print / CAD sheets)', '#1d4ed8', '#ffffff'],
  ]
  for (const [label, fg, bg] of pairs) {
    const ratio = contrastRatio(fg, bg)
    ok(ratio >= 4.5, label + ': ' + ratio.toFixed(2) + ':1 (want >= 4.5:1)')
  }
  ok(read('src/components/canvas/live/CanvasStudio.tsx').includes('text-[#1d4ed8]'), 'the hotspot label over white sheets actually uses the #1d4ed8 on-white blue, not the raw #0284c7 token')
})

// ---------------------------------------------------------------------------
// 8. no text utility uses slate-500/600/700 in src/, apart from a named allow-list
//    (job intentrebrand1c, 24 December 2026: gray text matches the Empower Building
//    website's one muted gray, slate-400 / #94a3b8)
// ---------------------------------------------------------------------------
// Allow-list: file -> reason. Empty today — every text-color slate-500/600/700 use in
// src/ was moved to slate-400. If a future change needs an exception (e.g. dark text that
// must stay on a bright surface darker than slate-400 can reach), add it here by file and
// reason instead of silently leaving a slate-500/600/700 text color in source.
const SLATE_TEXT_ALLOW_LIST = {
  // 'src/components/example.tsx': 'reason it must stay darker than slate-400',
}

function walk(dir) {
  const out = []
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(rel))
    else if (/\.(tsx?|css)$/.test(entry.name)) out.push(rel)
  }
  return out
}

test('rebrand: no text-color slate-500/600/700 remains in src/, apart from the named allow-list', () => {
  // matches text-slate-N, placeholder:text-slate-N, hover:text-slate-N, group-hover:text-slate-N,
  // focus:text-slate-N, dark:text-slate-N — but not bg-/border-/divide-/ring-/shadow-/accent-/decoration-
  const textSlatePattern = /(^|[^-a-zA-Z])(text|placeholder:text|hover:text|group-hover:text|focus:text|dark:text)-slate-(500|600|700)\b/
  const offenders = []
  for (const file of walk('src')) {
    if (SLATE_TEXT_ALLOW_LIST[file]) continue
    const lines = read(file).split('\n')
    lines.forEach((line, i) => {
      if (textSlatePattern.test(line)) offenders.push(file + ':' + (i + 1) + ': ' + line.trim())
    })
  }
  ok(offenders.length === 0, 'no text-slate-500/600/700 (or placeholder:/hover:/group-hover:/focus:/dark: variants) outside the allow-list, found:\n' + offenders.join('\n'))
})

// ---------------------------------------------------------------------------
// 9. contrast: #94a3b8 (slate-400, the Empower Building website's muted-text gray) is
//    >= 4.5:1 on the card (#0f172e), the panel (#060e23) and the page ground (#020817)
//    (job intentrebrand1c, 24 December 2026)
// ---------------------------------------------------------------------------
test('rebrand: slate-400 (#94a3b8) muted text clears 4.5:1 on card, panel and page ground', () => {
  const pairs = [
    ['slate-400 on the card (#0f172e)', '#94a3b8', '#0f172e'],
    ['slate-400 on the panel (#060e23)', '#94a3b8', '#060e23'],
    ['slate-400 on the page ground (#020817)', '#94a3b8', '#020817'],
  ]
  for (const [label, fg, bg] of pairs) {
    const ratio = contrastRatio(fg, bg)
    ok(ratio >= 4.5, label + ': ' + ratio.toFixed(2) + ':1 (want >= 4.5:1)')
  }
})

await run()
