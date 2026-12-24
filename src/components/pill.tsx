// Status pill — one shape, tone by state (see globals.css .pill-*)

const TONES = [
  'neutral',
  'gold',
  'amber',
  'green',
  'blue',
  'violet',
  'red',
  'outline',
] as const

export function Pill({
  tone,
  children,
  title,
}: {
  tone: (typeof TONES)[number]
  children: React.ReactNode
  title?: string
}) {
  return (
    <span className={`pill pill-${tone}`} title={title}>
      {children}
    </span>
  )
}

// canonical status → tone maps (keep these consistent app-wide)
// 'amber' = waiting/unreviewed/pending status. 'gold' is now the BRAND color
// (see globals.css) and must not be used for status meaning any more.
export const PROJECT_STATUS_TONE: Record<string, (typeof TONES)[number]> = {
  intake: 'neutral',
  review: 'amber',
  locked: 'green',
  building: 'blue',
  done: 'green',
}

export const REVIEW_STATE_TONE: Record<string, (typeof TONES)[number]> = {
  unreviewed: 'amber',
  defaults_accepted: 'blue',
  confirmed: 'green',
  '2d_approved': 'violet',
}
