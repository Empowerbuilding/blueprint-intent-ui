// Concept Layout Bubbles — TypeScript schema & API contracts (Release 1, bubblesbuild1b).
// Matches SPEC.md §3 ("concept-bubbles/1" & "concept-canvas/1" extensions) and §5.1–5.3.
// Pure erasable types + runtime validation sets only (Node 24 direct TS import safe).

export const VALID_CARDINALS = ['N', 'S', 'E', 'W'] as const
export type CardinalSide = (typeof VALID_CARDINALS)[number]

export type StoreyId = 'L1' | 'L2' | string

export const VALID_FRAMES = ['hybrid_steel_wood', 'wood', 'light_gauge_steel'] as const
export type BubbleFrame = (typeof VALID_FRAMES)[number] | string

export const VALID_ROOF_TYPES = ['gable', 'shed', 'hip', 'flat'] as const
export type BubbleRoofType = (typeof VALID_ROOF_TYPES)[number]

export const VALID_CEILINGS = ['flat', 'vaulted'] as const
export type BubbleCeiling = (typeof VALID_CEILINGS)[number] | string

export const VALID_DOOR_LOOKS = ['dark_panel_top_lites', 'full_view_glass', 'carriage_wood'] as const
export type DoorLook = (typeof VALID_DOOR_LOOKS)[number] | string

export const VALID_ROOM_KINDS = [
  'great_room',
  'kitchen',
  'dining',
  'primary_bed',
  'bed',
  'bath',
  'half_bath',
  'closet',
  'laundry',
  'pantry',
  'foyer',
  'hall',
  'stair',
  'garage',
  'carport',
  'shop',
  'office',
  'mudroom',
  'utility',
  'bonus',
  'living',
  'mechanical',
  'storage',
] as const
export type BubbleRoomKind = (typeof VALID_ROOM_KINDS)[number]

export const UNCONDITIONED_KINDS: ReadonlySet<string> = new Set(['garage', 'carport', 'shop'])
export const WET_ROOM_KINDS: ReadonlySet<string> = new Set(['bath', 'half_bath', 'kitchen', 'laundry'])

export function roomKindLabel(kind: string): string {
  if (kind === 'hall') return 'Hallway'
  if (kind === 'half_bath') return 'Powder Bath'
  if (kind === 'primary_bed') return 'Primary Bed'
  return kind.replace(/_/g, ' ')
}

export const STYLE_WORD_OPTIONS = [
  'modern_barn',
  'board_and_batten',
  'limestone',
  'two_tone_metal',
  'timber_porch',
  'standing_seam',
  'stucco',
  'cedar',
  'gable',
  'shed_roof',
] as const

export type BubbleGlassKind = 'slider' | 'window_wall' | 'picture_window'
export type ParkingType = 'garage' | 'carport' | 'none'
export type PointFt = [number, number]
export type RectFt = [number, number, number, number]
export type OutlineMode = 'auto' | 'adjusted'

export interface BubbleLotRoadAppliedMark {
  address: string
  road_side: CardinalSide
  driveway: CardinalSide
  front_door: CardinalSide
  view: CardinalSide
}

export interface BubbleBaselineDirections {
  driveway?: CardinalSide | null
  view?: CardinalSide | null
  front_door?: CardinalSide | null
  user_set?: boolean
  lot_road_applied?: BubbleLotRoadAppliedMark | null
}

export interface BubbleSource {
  kind: 'starter' | 'concept' | 'catalog' | 'custom' | string
  catalog_slug: string | null
  seeded_from: 'none' | 'concept' | 'contract' | 'rooms' | 'catalog' | 'bubbles' | string
  baseline_concept_sha256: string | null
  baseline_directions?: BubbleBaselineDirections | null
  had_explicit_directions?: boolean
}

export interface BubbleDirections {
  driveway: CardinalSide
  view: CardinalSide
  front_door: CardinalSide | null
}

export interface BubbleBasics {
  bedrooms: number
  full_baths: number
  half_baths: number
  has_great_room: boolean
  has_kitchen: boolean
  has_dining: boolean
  parking_type: ParkingType
  parking_bays: number
}

export interface UnplacedBathItem {
  id: string
  name: string
  kind: 'bath' | 'half_bath'
  storey: StoreyId
  area_sf: number
  notes: string[]
}

export interface OutlineComponent {
  mode: OutlineMode
  pinned_edges: number[]
  polygon_ft: PointFt[] | null
}

export interface PatioOutlineItem {
  id: string
  name: string
  side: CardinalSide
  label_xy_ft: PointFt
  mode: OutlineMode
  pinned_edges?: number[]
  polygon_ft: PointFt[] | null
  roof_type: BubbleRoofType | null
  pitch_in_12: number | null
  plate_height_ft: number
  baseline?: Record<string, unknown> | null
}

export interface BubbleOutlines {
  garage: OutlineComponent
  connector: OutlineComponent
  house: OutlineComponent
  l2: OutlineComponent
  patios: PatioOutlineItem[]
  baseline?: Record<string, unknown> | null
}

export interface BubbleBrief {
  target_living_sf: number
  target_living_sf_locked: boolean
  bedrooms: number
  full_baths: number
  half_baths: number
  storeys: number
  frame: BubbleFrame
  style_words: string[]
}

export interface BubbleStorey {
  id: StoreyId
  revit_level: string
  elevation_ft: number
  plate_height_ft: number
}

export interface BubbleRoofItem {
  id: string
  storey: StoreyId
  type: BubbleRoofType | string
  ridge_axis?: 'X' | 'Y' | null
  pitch_in_12: number | null
  overhang_ft: number
  heel_offset_ft: number
  footprint_rect_ft?: RectFt | null
}

export interface BubbleLot {
  width_ft?: number | null
  depth_ft?: number | null
  setbacks_ft?: {
    front?: number
    rear?: number
    left?: number
    right?: number
    N?: number
    S?: number
    E?: number
    W?: number
  } | null
}

export interface BubbleGlassNote {
  side: CardinalSide
  kind: BubbleGlassKind
  note: string
  auto?: boolean
}

export interface BubbleParkingInfo {
  type: 'garage' | 'carport'
  bays: number
  door_face?: CardinalSide | null
  door_look?: DoorLook | null
}

export interface BubbleItem {
  id: string
  name: string
  kind: BubbleRoomKind
  storey: StoreyId
  cx_ft: number
  cy_ft: number
  area_sf: number
  ceiling: BubbleCeiling
  notes: string[]
  glass: BubbleGlassNote[]
  dismissed_auto_glass: boolean
  stair_group_id: string | null
  parking: BubbleParkingInfo | null
  kind_inferred: boolean
  placement_rank: number | null
  baseline: Record<string, unknown> | null
}

export interface ConceptBubblesDocV1 {
  schema: 'concept-bubbles/1'
  source: BubbleSource
  directions: BubbleDirections
  basics: BubbleBasics
  auto_guest_closets: boolean
  unplaced_baths: UnplacedBathItem[]
  outlines: BubbleOutlines
  brief: BubbleBrief
  storeys: BubbleStorey[]
  roof: BubbleRoofItem[]
  porch_drop_in: number
  lot: BubbleLot | null
  notes: string
  bubbles: BubbleItem[]
}

export type CompileChangeKind =
  | 'edited'
  | 'neighbor_adjusted'
  | 'auto_closet_added'
  | 'auto_hall_added'
  | 'widened_to_4ft'
  | 'auto_bath_placed'
  | 'porch_updated'
  | 'outline_updated'
  | string

export interface CompileChangeEntry {
  kind?: CompileChangeKind
  change?: CompileChangeKind
  room_id?: string
  name: string
  storey?: StoreyId
  before_sf: number | null
  after_sf: number
  delta_sf: number
  wall_shift_ft?: number | null
  summary?: string
}

export interface BubbleRefusal {
  code: string
  message: string
  bubble_ids?: string[]
  outline_target?: 'house' | 'garage' | 'connector' | 'l2' | string
  pinned_edge?: number | null
}

export interface SquaredRoomPreview {
  code: string
  name: string
  storey: StoreyId
  kind: BubbleRoomKind | string
  conditioned: boolean
  rect_ft?: RectFt
  polygon_ft?: PointFt[]
  ceiling?: string
  notes?: string[]
  glass?: Array<{ side: CardinalSide; kind: BubbleGlassKind; note: string }>
}

export interface SquaredPorchPreview {
  id: string
  name: string
  rect_ft?: RectFt
  polygon_ft?: PointFt[]
  roof_type: BubbleRoofType | null
  pitch_in_12: number | null
  plate_height_ft: number
}

export interface ConceptPlanPreview {
  schema: 'concept-canvas/1' | string
  directions?: Partial<BubbleDirections> | null
  footprint_ft?: PointFt[]
  rooms: SquaredRoomPreview[]
  parking_and_porches?: {
    parking?: {
      type: 'garage' | 'carport'
      bays: number
      door_face?: CardinalSide
      door_look?: string
      rect_ft?: RectFt
    } | null
    porches?: SquaredPorchPreview[]
  }
}

export interface ConceptEvalReport {
  overall?: 'pass' | 'fail' | string
  checks?: Record<string, { status: string; detail?: string }> | Array<{ id: string; status: string; detail?: string }>
}

export interface CatalogPlanSummary {
  slug: string
  name: string
  storeys: number
  bedrooms: number
  baths: number
  living_sf: number
  width_ft: number
  depth_ft: number
}

export interface SeededProjectBasics {
  seeded_from: 'contract' | 'rooms' | 'none'
  basics?: Partial<BubbleBasics>
  frame?: BubbleFrame
  storeys?: number
}

export interface ConceptBubblesLoadResponse {
  ok: true
  persisted: boolean
  bubblesDoc: ConceptBubblesDocV1
  conceptPlan?: ConceptPlanPreview | null
  seededFrom?: string
}

export interface ConceptBubblesMakeResponse {
  ok: true
  action?: 'packed' | 'unchanged' | string
  version: string
  sheetFile: string
  changes: CompileChangeEntry[]
  report?: ConceptEvalReport | null
  renderJobId: string | null
  conceptPlan?: ConceptPlanPreview | null
  bubblesDoc?: ConceptBubblesDocV1 | null
}

export interface ConceptBubblesJobStatus {
  ok: true
  jobId: string
  status: 'queued' | 'running' | 'done' | 'failed' | string
  version?: string
  sheetFile?: string
  renders?: string[]
  error?: string | null
}
