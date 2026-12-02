// Learnings — the compiled projection of the lessons ledger (round 4, Tony-corrected
// 2026-12-02: BUILD ON the ledger, never beside it). intent_lessons (870 rows, live
// auto-learn endpoint, Mitch's veto-after rulings) stays the single capture store;
// these are the CURATED DOMAIN projections: learnings-<domain> standards docs compiled
// from the ledger's accepted rows — verbatim, never summarized — versioned, pin-able,
// and fed to the cards' domain layer.
//
// Scope is CURATION, not schema (the intent_lessons.kind CHECK stays untouched):
// a lesson is "interior-scoped" because the compile includes it. Membership defaults
// from provenance heuristics; Michael confirms in the Learnings card.
//
// PURE: no database, no clock — the server action stamps the compile date.

export type LessonDomain = 'interiors' | 'exterior' | 'site' | 'global'

export const DOMAINS: LessonDomain[] = ['interiors', 'exterior', 'site', 'global']

/** the compiled doc slug for a domain */
export const learningsSlug = (domain: LessonDomain) => 'learnings-' + (domain === 'exterior' ? 'exterior' : domain)

/** the domain docs that attach to a worker's pack: the layer between global and card */
export const DOMAIN_DOC_SLUGS: Record<LessonDomain, string[]> = {
  interiors: ['interior-design-preplan', 'procedure-revit-bridge-live-casework-wall-build', 'procedure-revit-bridge-live-kitchen-build', 'procedure-revit-bridge-room-interior-sheet', learningsSlug('interiors')],
  // the taught Deubner exterior standards — existence-gated: they attach the moment Blueprint
  // pushes them into the library (they live HERE, never only in his workspace — Michael 23:16)
  exterior: ['exterior-elevations-cuts-details', 'details-standard', 'deubner-master-procedures', learningsSlug('exterior')],
  site: ['learnings-site'],
  global: [learningsSlug('global')],
}

// provenance heuristics: which domain a lesson compiles into by default
const INTERIOR_RE = /kitchen|bath|closet|bar\b|pantry|mud|laundry|interior|casework|millwork|vanity|island|fireplace|media wall|room[- ]file|wardrobe|niche|sauna|mirror|niche|shelf|shelv|drawer/i
const EXTERIOR_RE = /elev|section|detail|roof|eave|fascia|soffit|window|door|opening|envelope|insulat|energy|material|exterior|siding|gutter|standing seam|slab|framing|trim|deck\b|patio|porch|glass wall/i
const SITE_RE = /\bsite\b|driveway|grading|septic|retaining|topo|survey|pad\b|utilities|turnaround/i

/** default domain from the lesson's own words. 'app'/'process' kinds compile global. */
export function domainOfLesson(l: { kind?: string | null; title?: string | null; what_happened?: string | null; accepted_rule?: string | null; proposed_rule?: string | null; source_ref?: string | null }): LessonDomain {
  if (l.kind === 'app' || l.kind === 'process') return 'global'
  const blob = [l.title, l.what_happened, l.accepted_rule, l.proposed_rule, l.source_ref].map((x) => String(x || '')).join(' ')
  if (SITE_RE.test(blob)) return 'site'
  if (INTERIOR_RE.test(blob)) return 'interiors'
  if (EXTERIOR_RE.test(blob)) return 'exterior'
  return 'global'
}

export type LedgerLesson = {
  id: string
  kind: string | null
  title: string | null
  what_happened: string | null
  accepted_rule: string | null
  proposed_rule: string | null
  project_name: string | null
  source: string | null
  source_ref: string | null
  accepted_at: string | null
  created_at: string | null
}

/** the compiled doc content: verbatim lessons, numbered, with provenance. Never summarized. */
export function compileDomainDoc(domain: LessonDomain, lessons: LedgerLesson[]): string {
  const lines: string[] = []
  lines.push('# Learnings — ' + domain + ' (compiled from the lessons ledger)')
  lines.push('_Verbatim, never summarized. Compiled from accepted intent_lessons rows; the ledger stays the capture store._')
  lines.push('')
  lessons.forEach((l, i) => {
    lines.push('## ' + (i + 1) + '. ' + (l.title || 'Untitled lesson'))
    if (l.what_happened) lines.push('- What happened: ' + l.what_happened)
    const rule = l.accepted_rule || l.proposed_rule
    if (rule) lines.push('- Rule: ' + rule)
    const prov = [l.source, l.source_ref, l.project_name].filter(Boolean).map((x) => String(x)).join(' · ')
    if (prov) lines.push('- Provenance: ' + prov)
    if (l.kind) lines.push('- Kind: ' + l.kind)
    lines.push('')
  })
  if (!lessons.length) lines.push('_No accepted lessons in this domain yet._')
  return lines.join('\n')
}

/** compile-time size alarm (Tony flag b): over this, the card flags "graduation needed". ~10k tokens. */
export const DOMAIN_DOC_SIZE_ALARM = 40000
