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
  /** main chain order; interiors = parallel track; terminal = parallel-terminal */
  track: 'main' | 'interiors' | 'terminal'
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

/** display order: the main chain, then the parallel interiors track, then the terminal pair */
export function orderCards(cards: SheetCard[]): SheetCard[] {
  const rank = (t: SheetCard['track']) => (t === 'main' ? 0 : t === 'interiors' ? 1 : 2)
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
