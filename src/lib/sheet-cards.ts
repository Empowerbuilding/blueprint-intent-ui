// Sheet cards — one card per sheet family, one worker, one gate set (round 2,
// Tony-approved 2026-12-02; structure adjusted with Michael from the Deubner
// Draft 2 PDF). The non-interior half of the contract gets the same card
// treatment the rooms already have.
//
// Dependencies are REAL dependencies (Tony FLAG A), not positional order:
//   - materials is fact-driven off the elevation surfaces  -> after elevations
//   - energy is fact-driven off the wall assemblies        -> after details
//   - cover waits on renders/model-complete; general notes wait on content
//     policy: both are parallel-TERMINAL, never an ambiguous "last"
//   - interiors is a parallel track beside the D2 chain, never behind it
//   - the MEP trades (electrical / plumbing / hvac) are each their own card and their own
//     isolated single-trade worker — never bundled together, never blackboxed inside HOUSE
//     (Michael via Blueprint 2026-12-08: the 3 trade pages are on every Draft 3 permanently)
//
// PURE: no database, no clock. Derivations from project facts are display
// suggestions — the runner's Deubner manifest stays authoritative.

export type SheetProfile = 'additive' | 'scratch'

export type SheetCard = {
  /** stable key, e.g. 'elevations' */
  key: string
  title: string
  /** sheet numbers this card produces (A106.2 / A101.2 etc. added by derivation) */
  sheets: string[]
  /** 'additive' = D1 already produced it (rescan + cleanup); 'scratch' = D2 builds it */
  profile: SheetProfile
  /** card keys whose output this card needs. [] = independent */
  deps: string[]
  /** main chain order; interiors = parallel track; mep = one isolated trade worker; terminal = parallel-terminal */
  track: 'main' | 'interiors' | 'mep' | 'terminal'
  /** what its gate compares against */
  benchmark: string
  note: string
}

const CORE: SheetCard[] = [
  {
    key: 'plans',
    title: 'Floor plans',
    sheets: ['A101.1'],
    profile: 'additive',
    deps: [],
    track: 'main',
    benchmark: 'Deubner A101.1',
    note: 'D1 produced it — room coloring, change notes, accurate tags. Additive work, not from scratch.',
  },
  {
    key: 'dimensions',
    title: 'Dimension plans + schedules',
    sheets: ['A102.1'],
    profile: 'additive',
    deps: ['plans'],
    track: 'main',
    benchmark: 'Deubner A102.1',
    note: 'D1 produced it — dimension-line cleanup, accurate door/window schedules.',
  },
  {
    key: 'roof',
    title: 'Roof layout',
    sheets: ['A103'],
    profile: 'additive',
    deps: [],
    track: 'main',
    benchmark: 'Deubner A103',
    note: 'D1 produced it — soffits, roof adjustments, drainage/slope notes.',
  },
  {
    key: 'site',
    title: 'Site + grading',
    sheets: ['A100.2', 'A100.2A'],
    profile: 'additive',
    deps: [],
    track: 'main',
    benchmark: 'Deubner A100.2 / A100.2A',
    note: 'Survey, pad grading, excavation, retaining wall.',
  },
  {
    key: 'buildSpecs',
    title: 'Build specs (anchor)',
    sheets: [],
    profile: 'scratch',
    deps: ['plans', 'dimensions'],
    track: 'main',
    benchmark: 'the confirmed spec block',
    note: 'Round-3 anchor: framing / envelope / insulation / roof / finish specs confirmed ONCE — compiled from D1 roof + dimension notes, house transcript lines and the standards. Climate zone stated here, inherited downstream. Confirm flow (house.build_specs on the contract) lands next; dependent cards hard-stop without it.',
  },
  {
    key: 'elevations',
    title: 'Exterior elevations',
    sheets: ['A104', 'A105'],
    profile: 'scratch',
    deps: ['buildSpecs'],
    track: 'main',
    benchmark: 'Deubner A104 / A105',
    note: 'One card, all four sides (front/back on one sheet, sides on the other). Glass-wall sheet joins this card when the house has one.',
  },
  {
    key: 'sections',
    title: 'Building sections + cuts',
    sheets: ['A106.1', 'A106.4'],
    profile: 'scratch',
    deps: ['elevations'],
    track: 'main',
    benchmark: 'Deubner A106.1 / A106.4',
    note: 'Needs the elevations output: same eave heights, same information shown on exterior.',
  },
  {
    key: 'details',
    title: 'Wall sections + details',
    sheets: ['A106.3', 'A106.6', 'A106.7', 'A106.8'],
    profile: 'scratch',
    deps: ['sections'],
    track: 'main',
    benchmark: 'Deubner A106.3 / A106.6 / A106.7 / A106.8',
    note: 'Same beast as the sections (Details.rvt-driven). Runs after them; callout bubbles loop BACK from the details to the sections.',
  },
  {
    key: 'materials',
    title: 'Exterior materials / code',
    sheets: ['A105.1'],
    profile: 'scratch',
    deps: ['elevations'],
    track: 'main',
    benchmark: 'Deubner A105.1',
    note: 'Every project. CA = WUI compliance; TX = exterior materials table + code. Fact-driven off the elevation surfaces.',
  },
  {
    key: 'energy',
    title: 'Energy + insulation',
    sheets: ['A106.5'],
    profile: 'scratch',
    deps: ['details'],
    track: 'main',
    benchmark: 'Deubner A106.5',
    note: 'Every project. Envelope loop + table; code pack by state (Title-24 vs TX IECC). Values live in the wall assemblies, so it follows the details card.',
  },
  {
    key: 'generalNotes',
    title: 'General notes',
    sheets: ['A100.4'],
    profile: 'scratch',
    deps: [],
    track: 'terminal',
    benchmark: 'Deubner A100.4',
    note: 'Parallel-terminal (content policy, not sheet order). Prescriptive + CYA + actually useful — not a wall of raw code quotes.',
  },
  {
    key: 'cover',
    title: 'Cover + renders',
    sheets: ['A100', 'A100.1', 'A107.8', 'A107.9', 'A107.10'],
    profile: 'additive',
    deps: [],
    track: 'terminal',
    benchmark: 'Deubner A100',
    note: 'Parallel-terminal (renders / model-complete). The sheet index only syncs when this card runs after everything is known.',
  },
  {
    key: 'interiors',
    title: 'Interiors (room cards)',
    sheets: ['A107.1–A107.7'],
    profile: 'scratch',
    deps: ['plans', 'dimensions'],
    track: 'interiors',
    benchmark: 'Deubner A107.1–A107.7',
    note: 'Parallel track — never waits behind the D2 chain. One card per room with modeled content; plain rooms stay open space.',
  },
  // ---- the MEP trades (2026-12-08, Michael via Blueprint): one isolated single-trade worker
  // per card — electrical, plumbing and HVAC are NEVER merged into one worker and NEVER
  // blackboxed inside HOUSE. Permanent on every project board: 13 -> 16 cards. ----
  {
    key: 'electrical',
    title: 'Electrical & lighting plan',
    sheets: ['A108.1'],
    profile: 'scratch',
    deps: ['plans', 'interiors'],
    track: 'mep',
    benchmark: 'Deubner A108.1',
    note: 'One isolated electrical worker — never bundled with plumbing or HVAC. Rides the plans + interiors output: fixtures and zones exist before the plan is drawn.',
  },
  {
    key: 'plumbing',
    title: 'Plumbing & gas rough-in plan',
    sheets: ['A109.1', 'A109.2'],
    profile: 'scratch',
    deps: ['plans', 'interiors'],
    track: 'mep',
    benchmark: 'Deubner A109.1 / A109.2',
    note: 'One isolated plumbing worker — never bundled with electrical or HVAC. Fixtures land first (plans + interiors), then the rough-in plan dimensions off them.',
  },
  {
    key: 'hvac',
    title: 'Mechanical / HVAC plan',
    sheets: ['A110', 'A108.2'],
    profile: 'scratch',
    deps: ['plans', 'interiors'],
    track: 'mep',
    benchmark: 'Deubner A110 / A108.2',
    note: 'One isolated mechanical worker — never bundled with electrical or plumbing. Air terminals and thermostats place after the rooms they serve are known.',
  },
]

export type SheetCardFacts = {
  /** any room sits on a second level */
  twoStory: boolean
  /** a stacked/window glass wall is mentioned in the intent lines */
  glassWall: boolean
  /** a 2nd-floor balcony is mentioned in the intent lines */
  balcony: boolean
}

/** the board: core cards with the project's conditional sheets added */
export function sheetCards(facts: SheetCardFacts): SheetCard[] {
  const cards = CORE.map((c) => ({ ...c, sheets: [...c.sheets] }))
  const byKey = new Map(cards.map((c) => [c.key, c]))
  const addSheet = (key: string, sheet: string) => {
    const c = byKey.get(key)
    if (c && !c.sheets.includes(sheet)) c.sheets.push(sheet)
  }
  if (facts.twoStory) {
    addSheet('plans', 'A101.2')
    addSheet('dimensions', 'A102.2')
  }
  if (facts.glassWall) addSheet('elevations', 'A106.2')
  if (facts.balcony) addSheet('details', 'A106.7 (balcony)')
  return cards
}

/** display order: the main chain, then the parallel interiors track, then the MEP trades, then the terminal pair */
export function orderCards(cards: SheetCard[]): SheetCard[] {
  const rank = (t: SheetCard['track']) => (t === 'main' ? 0 : t === 'interiors' ? 1 : t === 'mep' ? 2 : 3)
  return [...cards].sort((a, b) => rank(a.track) - rank(b.track) || CORE.findIndex((c) => c.key === a.key) - CORE.findIndex((c) => c.key === b.key))
}

/** facts derived from what the project actually says — display suggestions; the runner's manifest is authoritative */
export function deriveSheetFacts(input: {
  roomLevels: (string | null | undefined)[]
  intentLines: string[]
}): SheetCardFacts {
  const twoStory = input.roomLevels.some((l) => !!l && /level\s*(2|2\.0|ii\b)/i.test(String(l)))
  const blob = input.intentLines.join(' ').toLowerCase()
  const glassWall = /glass\s*wall|window\s*wall|stacked\s*window|panoramic\s*(window|glass)/.test(blob)
  const balcony = /\bbalcony\b/.test(blob)
  return { twoStory, glassWall, balcony }
}

// ---- contract work-item routing (2026-12-06, Michael: "i wanna see the actual things that
// are gonna be done and the attached files into each of the sheet cards"). DISPLAY-ONLY routing
// of the emitted contract's work items to the card board: sheet tokens first (house lines
// often name their sheet outright — "A104: Exterior Elevations Polish: …"), then keyword
// hints for sheet.* kinds. It never touches drift — change-orders.ts keeps that truth. The
// runner's Deubner manifest remains authoritative for what actually runs.

export const SHEET_TOKEN_RE = /\bA(\d{2,3})(\.\d\w*)?\b/g

/** sheet-number tokens in a line ("A100.2A", "A107.8", "A408") → the cards whose sheets they are */
export function cardsForSheetToken(text: string): string[] {
  const out = new Set<string>()
  for (const m of String(text || '').matchAll(SHEET_TOKEN_RE)) {
    const major = Number(m[1])
    const sub = m[2] || ''
    if (major === 100) {
      if (sub === '' || sub === '.1') out.add('cover')
      else if (sub.startsWith('.2') || sub.startsWith('.3')) out.add('site') // .3 = utilities/drainage (Whitaker A100.3)
      else if (sub.startsWith('.4')) out.add('generalNotes')
    } else if (major === 101) out.add('plans')
    else if (major === 102) out.add('dimensions')
    else if (major === 103) out.add('roof')
    else if (major === 104 || major === 105) {
      out.add(sub.startsWith('.1') ? 'materials' : 'elevations')
    } else if (major === 106) {
      if (sub.startsWith('.1') || sub.startsWith('.4')) out.add('sections')
      else if (sub.startsWith('.5')) out.add('energy')
      else if (sub !== '') out.add('details')
    } else if (major === 107) {
      out.add(Number(sub.slice(1) || 1) >= 8 ? 'cover' : 'interiors')
    } else if (major === 108) {
      // the MEP trades (2026-12-08): A108.1 electrical, A108.2 mechanical/HVAC
      if (sub.startsWith('.2')) out.add('hvac')
      else out.add('electrical')
    } else if (major === 109) {
      out.add('plumbing')
    } else if (major === 110) {
      out.add('hvac')
    } else if (major === 400 && sub === '') {
      out.add('details') // A400 stair sheet
    } else if (major >= 400 && major < 500) {
      out.add('interiors') // A401+ room sheets (S-26 convention)
    }
  }
  return [...out]
}

const FAMILY_RE: [RegExp, string][] = [
  [/exterior elevation|\belevations?\b/i, 'elevations'],
  [/building section|\bsections?\b/i, 'sections'],
  [/wall section|typical detail|\bdetails?\b/i, 'details'],
  [/\benergy\b|wsec/i, 'energy'],
  [/\bsite\b|grading|retaining|utilities|drainage/i, 'site'],
  [/\broof\b/i, 'roof'],
  [/floor plan/i, 'plans'],
  [/dimension/i, 'dimensions'],
  [/general notes/i, 'generalNotes'],
  [/\bcover\b|\brenders?\b/i, 'cover'],
]

/** per-project sheet claims (Michael 2026-12-07 02:54: Whitaker numbers its exterior elevations
 *  A105/A106, not the standard A104/A105 — the standard card list can't see A106's pass). Lines
 *  that name sheet tokens AND exactly one family claim those tokens for that card. A claim only
 *  applies where the standard map routes the token to NO card — a project never overrides the
 *  standard numbering, it only fills holes. TOPIC lines only — values are prose and mis-claim. PURE, same shape as deriveSheetFacts. */
export function deriveSheetClaims(intentLines: string[]): Map<string, string> {
  const claims = new Map<string, string>()
  for (const line of intentLines) {
    const fams = [...new Set(FAMILY_RE.filter(([re]) => re.test(line)).map(([, k]) => k))]
    if (fams.length !== 1) continue // ambiguous or none — no claim
    for (const m of String(line || '').matchAll(SHEET_TOKEN_RE)) {
      const tok = m[0]
      if (claims.has(tok) || cardsForSheetToken(tok).length) continue
      claims.set(tok, fams[0])
    }
  }
  return claims
}

/** which cards a sheet token belongs to — standard routing, plus the project's own claims. */
export function cardsForSheet(token: string, claims?: Map<string, string>): string[] {
  const via = cardsForSheetToken(token)
  const claimed = claims?.get(token)
  return claimed ? [...new Set([...via, claimed])] : via
}

/** keyword routing for sheet.* work kinds with no sheet token in the text */
export function cardsForSheetWorkText(text: string): string[] {
  const t = String(text || '')
  if (/electric|lighting|\bswitch\b|\boutlet\b|receptacle|panel sched/i.test(t)) return ['electrical']
  if (/plumbing|\bgas\b|rough-?in|water heater|drain|vent-thru-roof|\bvtr\b/i.test(t)) return ['plumbing']
  if (/\bhvac\b|mechanical|\bducts?\b|air terminal|thermostat|heat pump|exhaust|grease hood|\bmua\b/i.test(t)) return ['hvac']
  if (/dimension/i.test(t)) return ['plans', 'dimensions']
  if (/elevation/i.test(t)) return ['elevations']
  if (/\bsection/i.test(t)) return ['sections']
  if (/detail/i.test(t)) return ['details']
  if (/insulation|\benergy\b|r-?value/i.test(t)) return ['energy']
  if (/\bsite\b|grading|retaining|trench|property line/i.test(t)) return ['site']
  if (/\bcover\b|\brenders?\b/i.test(t)) return ['cover']
  if (/\bnotes?\b/i.test(t)) return ['generalNotes', 'plans']
  if (/\broof\b/i.test(t)) return ['roof']
  return ['plans', 'dimensions', 'interiors']
}
