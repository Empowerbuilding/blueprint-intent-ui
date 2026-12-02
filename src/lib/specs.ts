// Build specs field list (round 3, item 1). Pure data — shared by the server
// actions and the form, so it lives OUTSIDE the 'use server' module (Next.js
// only allows async function exports there).

export const SPEC_FIELDS = [
  { key: 'state', label: 'State / jurisdiction', placeholder: 'e.g. TX' },
  { key: 'climate-zone', label: 'Climate zone / energy code', placeholder: 'e.g. IECC CZ 2A' },
  { key: 'framing', label: 'Framing', placeholder: 'e.g. 2x6 @ 16" OC walls + steel bar joists' },
  { key: 'envelope', label: 'Wall envelope', placeholder: 'e.g. ZIP sheathing fully taped + closed-cell spray foam' },
  { key: 'roof', label: 'Roof system', placeholder: 'e.g. standing seam over cover board on bar joists' },
  { key: 'slab', label: 'Foundation / slab', placeholder: 'e.g. slab on grade, insulated edge with lip' },
  { key: 'exterior-finish', label: 'Exterior finish system', placeholder: 'e.g. siding + metal + stone per elevations' },
  { key: 'interior-baseline', label: 'Interior baseline', placeholder: 'e.g. white oak casework, painted walls' },
] as const

export type SpecFieldKey = (typeof SPEC_FIELDS)[number]['key']
