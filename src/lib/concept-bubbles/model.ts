// Concept Layout Bubbles — Pure Michael-process starter, basics taps, bubble edits & seeders.
// Zero network calls, zero randomness, < 1 ms execution (Node 24 direct TS import safe).

export * from './outlines.ts'
export * from './empty-map.ts'

import {
  autoFitOutlines,
  bubbleRadiusFt,
  cardinalUnitVec,
  fitAutoHousePolygon,
  garageAreaForBays,
  garageDimsForBays,
  mergeAdjustedOutlines,
  polygonAreaSf,
  polygonBounds,
  rectToPolygon,
  snapHalfFt,
} from './outlines.ts'
import {
  UNCONDITIONED_KINDS,
  type BubbleBasics,
  type BubbleDirections,
  type BubbleFrame,
  type BubbleGlassNote,
  type BubbleItem,
  type BubbleRoomKind,
  type CardinalSide,
  type ConceptBubblesDocV1,
  type PatioOutlineItem,
  type PointFt,
  type RectFt,
  type UnplacedBathItem,
} from './types.ts'

/** R5: Great Room automatically gets "big slider" on directions.view unless dismissed. */
export function suggestDefaultGlassNotes(doc: ConceptBubblesDocV1): ConceptBubblesDocV1 {
  const viewSide = doc.directions.view
  const bubbles = doc.bubbles.map((b) => {
    if (b.kind !== 'great_room' || b.dismissed_auto_glass) return b
    const manualGlass = b.glass.filter((g) => !g.auto)
    if (manualGlass.some((g) => g.side === viewSide)) {
      return { ...b, glass: manualGlass }
    }
    const autoNote: BubbleGlassNote = {
      side: viewSide,
      kind: 'slider',
      note: 'big slider',
      auto: true,
    }
    return { ...b, glass: [autoNote, ...manualGlass] }
  })
  return { ...doc, bubbles }
}

export const DEFAULT_BUBBLE_DIRECTIONS: BubbleDirections = {
  driveway: 'S',
  view: 'N',
  front_door: 'S',
}

export const DEFAULT_BUBBLE_BASICS: BubbleBasics = {
  bedrooms: 3,
  full_baths: 2,
  half_baths: 1,
  has_great_room: true,
  has_kitchen: true,
  has_dining: true,
  parking_type: 'garage',
  parking_bays: 2,
}

export function makeBubble(
  partial: Partial<BubbleItem> & Pick<BubbleItem, 'id' | 'name' | 'kind' | 'cx_ft' | 'cy_ft' | 'area_sf'>,
): BubbleItem {
  return {
    storey: 'L1',
    ceiling: 'flat',
    notes: [],
    glass: [],
    dismissed_auto_glass: false,
    stair_group_id: null,
    parking: null,
    kind_inferred: false,
    placement_rank: null,
    baseline: null,
    ...partial,
    cx_ft: snapHalfFt(partial.cx_ft),
    cy_ft: snapHalfFt(partial.cy_ft),
  }
}

/** R1 + R3: Seed starter bubbles in Michael's exact 5-step directional sequence. */
export function seedMichaelStarter(
  basicsInput?: Partial<BubbleBasics>,
  directionsInput?: Partial<BubbleDirections>,
  opts?: { storeys?: number; frame?: BubbleFrame; seededFrom?: string },
): ConceptBubblesDocV1 {
  const directions: BubbleDirections = {
    driveway: directionsInput?.driveway ?? DEFAULT_BUBBLE_DIRECTIONS.driveway,
    view: directionsInput?.view ?? DEFAULT_BUBBLE_DIRECTIONS.view,
    front_door:
      directionsInput?.front_door === undefined
        ? DEFAULT_BUBBLE_DIRECTIONS.front_door
        : directionsInput.front_door,
  }
  const basics: BubbleBasics = {
    ...DEFAULT_BUBBLE_BASICS,
    ...basicsInput,
  }
  const storeysCount = opts?.storeys === 2 ? 2 : 1
  const frame: BubbleFrame = opts?.frame ?? 'hybrid_steel_wood'

  const v = cardinalUnitVec(directions.view)
  const d = cardinalUnitVec(directions.driveway)
  // Match Blueprint Python seed_michael_starter wing orientation:
  // start with (-vy, vx); if driveway is perpendicular to view, orient +wing toward driveway so Master (-wing) sits opposite driveway.
  let wx = -v[1]
  let wy = v[0]
  if (Math.abs(wx * d[0] + wy * d[1]) > 0.5 && wx * d[0] + wy * d[1] < 0) {
    wx = -wx
    wy = -wy
  }
  const parallel = v[0] * d[0] + v[1] * d[1] !== 0
  const wing: [number, number] = [wx, wy]
  const origin: [number, number] = [24, 22]
  const at = (alongV: number, alongWing: number): [number, number] => [
    origin[0] + alongV * v[0] + alongWing * wing[0],
    origin[1] + alongV * v[1] + alongWing * wing[1],
  ]

  const bubbles: BubbleItem[] = []

  const fdVec: [number, number] = directions.front_door ? cardinalUnitVec(directions.front_door) : [-v[0], -v[1]]
  const fdParallelView = Math.abs(fdVec[0] * v[0] + fdVec[1] * v[1]) > 0.5

  if (basics.has_great_room) {
    const grV = storeysCount === 2 || fdParallelView ? 10 : 14
    const [gx, gy] = at(grV, storeysCount === 1 ? -6 : -2)
    bubbles.push(
      makeBubble({
        id: 'b_great_room',
        name: 'Great Room',
        kind: 'great_room',
        cx_ft: gx,
        cy_ft: gy,
        area_sf: 380,
        ceiling: 'vaulted',
        notes: ['one open space'],
        placement_rank: 1,
      }),
    )
  }
  if (directions.front_door && basics.bedrooms >= 3) {
    const fd = cardinalUnitVec(directions.front_door)
    const fPos: [number, number] = fdParallelView
      ? [origin[0] + 10 * fd[0] - 7 * wing[0], origin[1] + 10 * fd[1] - 7 * wing[1]]
      : [origin[0] + 15 * fd[0] - 2 * v[0], origin[1] + 15 * fd[1] - 2 * v[1]]
    bubbles.push(
      makeBubble({
        id: 'b_foyer',
        name: 'Foyer',
        kind: 'foyer',
        cx_ft: fPos[0],
        cy_ft: fPos[1],
        area_sf: 60,
        placement_rank: 1,
      }),
    )
  }

  if (basics.parking_type !== 'none' && basics.parking_bays > 0) {
    const garD = storeysCount === 1 ? (directions.front_door ? 27 : 24) : 26.5
    const garW = storeysCount === 1 ? 11 : 6.5
    const garPos: [number, number] =
      parallel && basics.parking_bays <= 2 && directions.view !== 'W'
        ? [origin[0] + garD * d[0] + garW * wing[0], origin[1] + garD * d[1] + garW * wing[1]]
        : [origin[0] + 38 * d[0], origin[1] + 38 * d[1]]
    bubbles.push(
      makeBubble({
        id: 'b_garage',
        name: basics.parking_type === 'carport' ? 'Carport' : 'Garage',
        kind: basics.parking_type === 'carport' ? 'carport' : 'garage',
        cx_ft: garPos[0],
        cy_ft: garPos[1],
        area_sf: garageAreaForBays(basics.parking_bays),
        parking: {
          type: basics.parking_type,
          bays: basics.parking_bays,
          door_face: directions.driveway,
          door_look: 'dark_panel_top_lites',
        },
        placement_rank: 2,
      }),
    )
    const [mx, my] = at(-8.5, storeysCount === 1 ? 5 : 8)
    bubbles.push(
      makeBubble({
        id: 'b_mud_laundry',
        name: 'Mud / Laundry',
        kind: 'laundry',
        cx_ft: mx,
        cy_ft: my,
        area_sf: 70,
        placement_rank: 2,
      }),
    )
  }

  if (basics.has_kitchen) {
    const [kx, ky] = at(storeysCount === 1 ? -2 : -1, storeysCount === 1 ? 2 : 6)
    bubbles.push(
      makeBubble({
        id: 'b_kitchen',
        name: 'Kitchen',
        kind: 'kitchen',
        cx_ft: kx,
        cy_ft: ky,
        area_sf: 180,
        notes: ['kitchen island'],
        placement_rank: 3,
      }),
    )
    const [px, py] = at(-8.5, storeysCount === 1 ? 2.5 : 2)
    bubbles.push(
      makeBubble({ id: 'b_pantry', name: 'Pantry', kind: 'pantry', cx_ft: px, cy_ft: py, area_sf: 40, placement_rank: 3 }),
    )
  }
  if (basics.has_dining) {
    const [dx, dy] = at(13.5, storeysCount === 1 ? 2 : 7)
    bubbles.push(
      makeBubble({ id: 'b_dining', name: 'Dining', kind: 'dining', cx_ft: dx, cy_ft: dy, area_sf: 150, placement_rank: 3 }),
    )
  }

  if (basics.bedrooms >= 1) {
    const [msx, msy] = at(-4, -15.5)
    const [mbx, mby] = at(7, -15.5)
    const [mcx, mcy] = at(14.5, -15.5)
    bubbles.push(
      makeBubble({ id: 'b_master_suite', name: 'Master Suite', kind: 'primary_bed', cx_ft: msx, cy_ft: msy, area_sf: 240, placement_rank: 4 }),
      makeBubble({ id: 'b_master_bath', name: 'Master Bath', kind: 'bath', cx_ft: mbx, cy_ft: mby, area_sf: 110, placement_rank: 4 }),
      makeBubble({ id: 'b_master_closet', name: 'Master Closet', kind: 'closet', cx_ft: mcx, cy_ft: mcy, area_sf: 80, placement_rank: 4 }),
    )
  }

  if (storeysCount === 2) {
    const [sx, sy] = at(-3, 12)
    bubbles.push(
      makeBubble({ id: 'b_stair_l1', name: 'Stair', kind: 'stair', storey: 'L1', cx_ft: sx, cy_ft: sy, area_sf: 48, stair_group_id: 'stair_main', placement_rank: 4 }),
      makeBubble({ id: 'b_stair_l2', name: 'Stair', kind: 'stair', storey: 'L2', cx_ft: sx, cy_ft: sy, area_sf: 48, stair_group_id: 'stair_main', placement_rank: 4 }),
    )
  }

  const guestCount = Math.max(0, basics.bedrooms - 1)
  const guestOffsetsV = storeysCount === 1 ? [13.5, -6, 4, 19, -13] : [10, -8, 1, 16, -14]
  for (let i = 0; i < guestCount; i++) {
    const idx = i + 2
    const storey = storeysCount === 2 && basics.bedrooms >= 2 ? 'L2' : 'L1'
    const alongV = guestOffsetsV[i % guestOffsetsV.length]
    const alongWing = storeysCount === 1 ? 15.5 - 3.5 * Math.floor(i / 3) : 4 - 7 * Math.floor(i / 2)
    const [bx, by] = at(alongV, alongWing)
    bubbles.push(
      makeBubble({
        id: `b_bed_${idx}`,
        name: `Bedroom ${idx}`,
        kind: 'bed',
        storey,
        cx_ft: bx,
        cy_ft: by,
        area_sf: 145,
        placement_rank: 5,
      }),
    )
  }

  const unplaced_baths: UnplacedBathItem[] = []
  const guestFullBaths = Math.max(0, basics.full_baths - (basics.bedrooms >= 1 ? 1 : 0))
  const guestBathStorey = storeysCount === 2 && basics.bedrooms >= 2 ? 'L2' : 'L1'
  for (let i = 0; i < guestFullBaths; i++) {
    const num = i + 2
    unplaced_baths.push({
      id: `ub_bath_${num}`,
      name: `Bath ${num}`,
      kind: 'bath',
      storey: guestBathStorey,
      area_sf: 60,
      notes: [],
    })
  }
  for (let i = 0; i < basics.half_baths; i++) {
    unplaced_baths.push({
      id: `ub_half_bath_${i + 1}`,
      name: basics.half_baths === 1 ? 'Powder Bath' : `Powder Bath ${i + 1}`,
      kind: 'half_bath',
      storey: 'L1',
      area_sf: 35,
      notes: [],
    })
  }

  const storeyList: Array<'L1' | 'L2'> = storeysCount === 2 ? ['L1', 'L2'] : ['L1']
  for (const stId of storeyList) {
    const hasBedOrBath =
      bubbles.some((b) => b.storey === stId && (b.kind === 'bed' || b.kind === 'primary_bed' || b.kind === 'bath' || b.kind === 'half_bath')) ||
      unplaced_baths.some((u) => u.storey === stId)
    if (!hasBedOrBath) continue
    const [hx, hy] =
      storeysCount === 1
        ? basics.bedrooms >= 2
          ? at(3.5, 10)
          : at(-4, -9)
        : at(6, 12)
    const hallSf = storeysCount === 1 ? (basics.bedrooms >= 2 ? 96 : 48) : 68
    bubbles.push(
      makeBubble({
        id: `b_hall_${stId.toLowerCase()}`,
        name: 'Hallway',
        kind: 'hall',
        storey: stId,
        cx_ft: hx,
        cy_ft: hy,
        area_sf: hallSf,
        placement_rank: 4,
      }),
    )
  }

  const patios: PatioOutlineItem[] = [
    {
      id: 'patio_view',
      name: 'Covered View Patio',
      side: directions.view,
      label_xy_ft: [24, 48],
      mode: 'auto',
      polygon_ft: null,
      roof_type: 'shed',
      pitch_in_12: 3.0,
      plate_height_ft: 10.0,
    },
  ]
  if (directions.front_door && directions.front_door !== directions.view) {
    patios.push({
      id: 'patio_entry',
      name: 'Front Entry Porch',
      side: directions.front_door,
      label_xy_ft: [22, -4],
      mode: 'auto',
      polygon_ft: null,
      roof_type: 'gable',
      pitch_in_12: 6.0,
      plate_height_ft: 10.0,
    })
  }

  const condSf =
    bubbles.filter((b) => !UNCONDITIONED_KINDS.has(b.kind)).reduce((s, b) => s + b.area_sf, 0) +
    unplaced_baths.reduce((s, u) => s + u.area_sf, 0) +
    guestCount * 15

  const storeys =
    storeysCount === 2
      ? [
          { id: 'L1', revit_level: 'Level 1.0', elevation_ft: 0, plate_height_ft: 11 },
          { id: 'L2', revit_level: 'Level 2.0', elevation_ft: 12, plate_height_ft: 9 },
        ]
      : [{ id: 'L1', revit_level: 'Level 1.0', elevation_ft: 0, plate_height_ft: 11 }]

  const rawDoc: ConceptBubblesDocV1 = {
    schema: 'concept-bubbles/1',
    source: {
      kind: 'starter',
      catalog_slug: null,
      seeded_from: opts?.seededFrom ?? 'none',
      baseline_concept_sha256: null,
    },
    directions,
    basics,
    auto_guest_closets: true,
    unplaced_baths,
    outlines: {
      garage: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      connector: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      house: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      l2: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      patios,
    },
    brief: {
      target_living_sf: Math.round(condSf),
      target_living_sf_locked: false,
      bedrooms: basics.bedrooms,
      full_baths: basics.full_baths,
      half_baths: basics.half_baths,
      storeys: storeysCount,
      frame,
      style_words: ['modern_barn', 'gable', 'limestone', 'timber_porch'],
    },
    storeys,
    roof: [
      {
        id: 'roof_main',
        storey: storeysCount === 2 ? 'L2' : 'L1',
        type: 'gable',
        ridge_axis: 'X',
        pitch_in_12: 6.0,
        overhang_ft: 1.5,
        heel_offset_ft: 0.5,
      },
    ],
    porch_drop_in: 5.0,
    lot: null,
    notes: '',
    bubbles,
  }

  return autoFitOutlines(suggestDefaultGlassNotes(rawDoc))
}

export function computeLivingAreaSummary(doc: ConceptBubblesDocV1): {
  conditionedBubblesSf: number
  autoGuestClosetCount: number
  autoGuestClosetsSf: number
  unplacedBathsSf: number
  totalLivingSf: number
  targetLivingSf: number
  deltaSf: number
  deltaPct: number
  withinFivePct: boolean
} {
  const conditionedBubblesSf = doc.bubbles
    .filter((b) => !UNCONDITIONED_KINDS.has(b.kind))
    .reduce((s, b) => s + b.area_sf, 0)
  const unplacedBathsSf = doc.unplaced_baths.reduce((s, u) => s + u.area_sf, 0)
  const autoGuestClosetCount = doc.auto_guest_closets ? doc.bubbles.filter((b) => b.kind === 'bed').length : 0
  const autoGuestClosetsSf = autoGuestClosetCount * 15
  const totalLivingSf = Math.round(conditionedBubblesSf + unplacedBathsSf + autoGuestClosetsSf)
  const targetLivingSf = Math.round(doc.brief.target_living_sf || totalLivingSf)
  const deltaSf = totalLivingSf - targetLivingSf
  const deltaPct = targetLivingSf > 0 ? (deltaSf / targetLivingSf) * 100 : 0
  return {
    conditionedBubblesSf: Math.round(conditionedBubblesSf),
    autoGuestClosetCount,
    autoGuestClosetsSf,
    unplacedBathsSf: Math.round(unplacedBathsSf),
    totalLivingSf,
    targetLivingSf,
    deltaSf,
    deltaPct,
    withinFivePct: Math.abs(deltaPct) <= 5.05,
  }
}

/** R2: Immediate <16ms tap update without displacing already-dragged bubbles. */
export function applyBasicsTap(doc: ConceptBubblesDocV1, patch: Partial<BubbleBasics>): ConceptBubblesDocV1 {
  const basics: BubbleBasics = {
    ...doc.basics,
    ...patch,
    bedrooms: Math.max(1, Math.min(8, patch.bedrooms ?? doc.basics.bedrooms)),
    full_baths: Math.max(1, Math.min(8, patch.full_baths ?? doc.basics.full_baths)),
    half_baths: Math.max(0, Math.min(4, patch.half_baths ?? doc.basics.half_baths)),
    parking_bays:
      (patch.parking_type ?? doc.basics.parking_type) === 'none'
        ? 0
        : Math.max(1, Math.min(5, patch.parking_bays ?? (doc.basics.parking_bays || 2))),
  }

  let bubbles = [...doc.bubbles]
  const unplaced = [...doc.unplaced_baths]
  const refStarter = seedMichaelStarter(basics, doc.directions, {
    storeys: doc.brief.storeys,
    frame: doc.brief.frame,
  })

  if (!basics.has_great_room) {
    bubbles = bubbles.filter((b) => b.kind !== 'great_room')
  } else if (!bubbles.some((b) => b.kind === 'great_room')) {
    const ref = refStarter.bubbles.find((b) => b.kind === 'great_room')
    if (ref) bubbles.unshift(ref)
  }

  if (!basics.has_kitchen) {
    bubbles = bubbles.filter((b) => b.kind !== 'kitchen' && b.kind !== 'pantry')
  } else if (!bubbles.some((b) => b.kind === 'kitchen')) {
    for (const ref of refStarter.bubbles.filter((b) => b.kind === 'kitchen' || b.kind === 'pantry')) {
      bubbles.push(ref)
    }
  }
  if (!basics.has_dining) {
    bubbles = bubbles.filter((b) => b.kind !== 'dining')
  } else if (!bubbles.some((b) => b.kind === 'dining')) {
    const ref = refStarter.bubbles.find((b) => b.kind === 'dining')
    if (ref) bubbles.push(ref)
  }

  if (basics.parking_type === 'none' || basics.parking_bays <= 0) {
    bubbles = bubbles.filter((b) => b.kind !== 'garage' && b.kind !== 'carport')
  } else {
    const existingGar = bubbles.find((b) => b.kind === 'garage' || b.kind === 'carport')
    const kind: BubbleRoomKind = basics.parking_type === 'carport' ? 'carport' : 'garage'
    const name = kind === 'carport' ? 'Carport' : 'Garage'
    if (existingGar) {
      bubbles = bubbles.map((b) =>
        b.id === existingGar.id
          ? {
              ...b,
              kind,
              name,
              area_sf: garageAreaForBays(basics.parking_bays),
              parking: {
                type: basics.parking_type as 'garage' | 'carport',
                bays: basics.parking_bays,
                door_face: doc.directions.driveway,
                door_look: b.parking?.door_look ?? 'dark_panel_top_lites',
              },
              baseline: null,
            }
          : b,
      )
    } else {
      const ref = refStarter.bubbles.find((b) => b.kind === 'garage' || b.kind === 'carport')
      if (ref) bubbles.push(ref)
    }
  }

  const hasMaster = bubbles.some((b) => b.kind === 'primary_bed')
  if (!hasMaster && basics.bedrooms >= 1) {
    for (const ref of refStarter.bubbles.filter((b) => b.placement_rank === 4 && b.kind !== 'stair' && b.kind !== 'hall')) {
      bubbles.push(ref)
    }
  }
  const guestBeds = bubbles.filter((b) => b.kind === 'bed')
  const wantGuestBeds = Math.max(0, basics.bedrooms - 1)
  if (guestBeds.length < wantGuestBeds) {
    const refGuests = refStarter.bubbles.filter((b) => b.kind === 'bed')
    for (let i = guestBeds.length; i < wantGuestBeds; i++) {
      const candidate =
        refGuests[i] ||
        makeBubble({
          id: `b_bed_${i + 2}_${bubbles.length}`,
          name: `Bedroom ${i + 2}`,
          kind: 'bed',
          storey: doc.brief.storeys >= 2 ? 'L2' : 'L1',
          cx_ft: guestBeds.length > 0 ? guestBeds[guestBeds.length - 1].cx_ft : 8,
          cy_ft: guestBeds.length > 0 ? snapHalfFt(guestBeds[guestBeds.length - 1].cy_ft - 9) : 10 + i * 11,
          area_sf: 145,
          placement_rank: 5,
        })
      bubbles.push(candidate)
    }
  } else if (guestBeds.length > wantGuestBeds) {
    const dropIds = new Set(guestBeds.slice(wantGuestBeds).map((b) => b.id))
    bubbles = bubbles.filter((b) => !dropIds.has(b.id))
  }

  const placedFullBaths = bubbles.filter((b) => b.kind === 'bath')
  const unplacedFull = unplaced.filter((u) => u.kind === 'bath')
  const totalFull = placedFullBaths.length + unplacedFull.length
  if (totalFull < basics.full_baths) {
    for (let i = totalFull; i < basics.full_baths; i++) {
      unplaced.push({
        id: `ub_bath_${i + 1}`,
        name: `Bath ${i + 1}`,
        kind: 'bath',
        storey: doc.brief.storeys >= 2 ? 'L2' : 'L1',
        area_sf: 60,
        notes: [],
      })
    }
  } else if (totalFull > basics.full_baths) {
    let removeCount = totalFull - basics.full_baths
    while (removeCount > 0 && unplaced.some((u) => u.kind === 'bath')) {
      const idx = unplaced.map((u) => u.kind).lastIndexOf('bath')
      unplaced.splice(idx, 1)
      removeCount--
    }
    if (removeCount > 0) {
      const nonMasterPlaced = placedFullBaths.filter((b) => !/master|primary/i.test(b.name))
      const drop = new Set(nonMasterPlaced.slice(-removeCount).map((b) => b.id))
      bubbles = bubbles.filter((b) => !drop.has(b.id))
    }
  }

  const placedHalf = bubbles.filter((b) => b.kind === 'half_bath')
  const unplacedHalf = unplaced.filter((u) => u.kind === 'half_bath')
  const totalHalf = placedHalf.length + unplacedHalf.length
  if (totalHalf < basics.half_baths) {
    for (let i = totalHalf; i < basics.half_baths; i++) {
      unplaced.push({
        id: `ub_half_${i + 1}`,
        name: basics.half_baths === 1 ? 'Powder Bath' : `Powder Bath ${i + 1}`,
        kind: 'half_bath',
        storey: 'L1',
        area_sf: 35,
        notes: [],
      })
    }
  } else if (totalHalf > basics.half_baths) {
    let removeHalf = totalHalf - basics.half_baths
    while (removeHalf > 0 && unplaced.some((u) => u.kind === 'half_bath')) {
      const idx = unplaced.map((u) => u.kind).lastIndexOf('half_bath')
      unplaced.splice(idx, 1)
      removeHalf--
    }
    if (removeHalf > 0) {
      const drop = new Set(placedHalf.slice(-removeHalf).map((b) => b.id))
      bubbles = bubbles.filter((b) => !drop.has(b.id))
    }
  }

  const updated: ConceptBubblesDocV1 = {
    ...doc,
    basics,
    unplaced_baths: unplaced,
    bubbles,
    brief: {
      ...doc.brief,
      bedrooms: basics.bedrooms,
      full_baths: basics.full_baths,
      half_baths: basics.half_baths,
    },
  }
  const summary = computeLivingAreaSummary(updated)
  const withTarget: ConceptBubblesDocV1 = doc.brief.target_living_sf_locked
    ? updated
    : { ...updated, brief: { ...updated.brief, target_living_sf: summary.totalLivingSf } }

  return mergeAdjustedOutlines(suggestDefaultGlassNotes(withTarget))
}

export function nearestHouseSideForBubble(
  doc: ConceptBubblesDocV1,
  role: 'garage' | 'foyer',
  cxFt: number,
  cyFt: number,
): CardinalSide {
  const refBubbles = doc.bubbles.filter(
    (b) =>
      b.storey === 'L1' &&
      !UNCONDITIONED_KINDS.has(b.kind) &&
      (b.kind as string) !== 'porch' &&
      (role !== 'foyer' || b.kind !== 'foyer'),
  )
  if (refBubbles.length === 0) {
    const dx = cxFt - 24
    const dy = cyFt - 22
    if (Math.abs(dy) >= Math.abs(dx)) return dy >= 0 ? 'N' : 'S'
    return dx >= 0 ? 'E' : 'W'
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const b of refBubbles) {
    const r = bubbleRadiusFt(b.area_sf)
    if (b.cx_ft - r < minX) minX = b.cx_ft - r
    if (b.cy_ft - r < minY) minY = b.cy_ft - r
    if (b.cx_ft + r > maxX) maxX = b.cx_ft + r
    if (b.cy_ft + r > maxY) maxY = b.cy_ft + r
  }
  const scores: Array<[CardinalSide, number]> = [
    ['S', minY - cyFt],
    ['N', cyFt - maxY],
    ['E', cxFt - maxX],
    ['W', minX - cxFt],
  ]
  let bestSide: CardinalSide = scores[0][0]
  let bestScore = scores[0][1]
  for (let i = 1; i < scores.length; i++) {
    if (scores[i][1] > bestScore) {
      bestScore = scores[i][1]
      bestSide = scores[i][0]
    }
  }
  return bestSide
}

/**
 * R10: which side of the house a pointer at (xFt, yFt) would drop a direction label on.
 *
 * Used while a Driveway / Front Door / View label is dragged: the label travels with the pointer and
 * THIS decides the side that is lit up and, on release, set. It scores the signed outward distance to
 * each wall of the house outline and takes the largest, so a pointer anywhere south of the house gives
 * 'S' even when the house centre is far off to one side. A pointer inside the house falls back to the
 * nearest wall (all four scores negative, the largest is the closest wall).
 *
 * This replaces `angleToCardinal(pointer - houseCentre)`, which only changed the side when the pointer
 * crossed the middle of the house — the behaviour Mitch called out at 3:59 PM on 26 December.
 */
export function sideForPointFt(
  poly: readonly PointFt[] | null | undefined,
  xFt: number,
  yFt: number,
): CardinalSide {
  const b = polygonBounds(poly)
  const minX = b ? b.minX : 0
  const minY = b ? b.minY : 0
  const maxX = b ? b.maxX : 48
  const maxY = b ? b.maxY : 44
  const scores: Array<[CardinalSide, number]> = [
    ['S', minY - yFt],
    ['N', yFt - maxY],
    ['E', xFt - maxX],
    ['W', minX - xFt],
  ]
  let bestSide: CardinalSide = scores[0][0]
  let bestScore = scores[0][1]
  for (let i = 1; i < scores.length; i++) {
    if (scores[i][1] > bestScore) {
      bestScore = scores[i][1]
      bestSide = scores[i][0]
    }
  }
  return bestSide
}

function placeGarageForDrivewaySide(
  doc: ConceptBubblesDocV1,
  directions: BubbleDirections,
  gar: BubbleItem,
): [number, number] {
  const housePoly = fitAutoHousePolygon(doc, 'L1')
  const hb = polygonBounds(housePoly) || { minX: 0, minY: 0, maxX: 44, maxY: 36, w: 44, d: 36 }
  const refStarter = seedMichaelStarter(doc.basics, directions, {
    storeys: doc.brief.storeys,
    frame: doc.brief.frame,
  })
  const refGar = refStarter.bubbles.find((b) => b.kind === 'garage' || b.kind === 'carport')
  const refHb = polygonBounds(refStarter.outlines.house.polygon_ft) || hb
  const bays = gar.parking?.bays ?? (doc.basics.parking_bays || 2)
  const dims = garageDimsForBays(bays, directions.driveway)
  const side = directions.driveway

  if (side === 'S' || side === 'N') {
    const fracX = refHb.w > 1 && refGar ? (refGar.cx_ft - refHb.minX) / refHb.w : 0.35
    const rawCx = hb.minX + fracX * hb.w
    const loX = Math.min(hb.minX + dims.w * 0.5, (hb.minX + hb.maxX) * 0.5)
    const hiX = Math.max(hb.maxX - dims.w * 0.5, (hb.minX + hb.maxX) * 0.5)
    const gx = snapHalfFt(Math.max(loX, Math.min(hiX, rawCx)))
    let touchY = side === 'S' ? hb.minY : hb.maxY
    const bandLo = gx - dims.w * 0.5 + 0.5
    const bandHi = gx + dims.w * 0.5 - 0.5
    const segYs: number[] = []
    for (let i = 0; i < housePoly.length; i++) {
      const p1 = housePoly[i]
      const p2 = housePoly[(i + 1) % housePoly.length]
      if (Math.abs(p1[1] - p2[1]) < 0.05) {
        const sLo = Math.min(p1[0], p2[0])
        const sHi = Math.max(p1[0], p2[0])
        if (Math.min(sHi, bandHi) - Math.max(sLo, bandLo) >= 2.0) {
          segYs.push(p1[1])
        }
      }
    }
    if (segYs.length > 0) {
      touchY = side === 'S' ? Math.min(...segYs) : Math.max(...segYs)
    }
    const gy = snapHalfFt(side === 'S' ? touchY - dims.d * 0.5 : touchY + dims.d * 0.5)
    return [gx, gy]
  }

  const fracY = refHb.d > 1 && refGar ? (refGar.cy_ft - refHb.minY) / refHb.d : 0.35
  const rawCy = hb.minY + fracY * hb.d
  const loY = Math.min(hb.minY + dims.d * 0.5, (hb.minY + hb.maxY) * 0.5)
  const hiY = Math.max(hb.maxY - dims.d * 0.5, (hb.minY + hb.maxY) * 0.5)
  const gy = snapHalfFt(Math.max(loY, Math.min(hiY, rawCy)))
  let touchX = side === 'W' ? hb.minX : hb.maxX
  const bandLo = gy - dims.d * 0.5 + 0.5
  const bandHi = gy + dims.d * 0.5 - 0.5
  const segXs: number[] = []
  for (let i = 0; i < housePoly.length; i++) {
    const p1 = housePoly[i]
    const p2 = housePoly[(i + 1) % housePoly.length]
    if (Math.abs(p1[0] - p2[0]) < 0.05) {
      const sLo = Math.min(p1[1], p2[1])
      const sHi = Math.max(p1[1], p2[1])
      if (Math.min(sHi, bandHi) - Math.max(sLo, bandLo) >= 2.0) {
        segXs.push(p1[0])
      }
    }
  }
  if (segXs.length > 0) {
    touchX = side === 'W' ? Math.min(...segXs) : Math.max(...segXs)
  }
  const gx = snapHalfFt(side === 'W' ? touchX - dims.w * 0.5 : touchX + dims.w * 0.5)
  return [gx, gy]
}

function placeFoyerForFrontDoorSide(
  doc: ConceptBubblesDocV1,
  directions: BubbleDirections,
  foy: BubbleItem,
): [number, number] {
  const side = directions.front_door
  if (!side) return [foy.cx_ft, foy.cy_ft]
  const otherCond = doc.bubbles.filter(
    (b) => b.storey === 'L1' && !UNCONDITIONED_KINDS.has(b.kind) && (b.kind as string) !== 'porch' && b.id !== foy.id,
  )
  const refStarter = seedMichaelStarter(
    { ...doc.basics, bedrooms: Math.max(3, doc.basics.bedrooms) },
    directions,
    { storeys: doc.brief.storeys, frame: doc.brief.frame },
  )
  const refFoy = refStarter.bubbles.find((b) => b.kind === 'foyer')
  if (otherCond.length === 0) {
    return refFoy ? [refFoy.cx_ft, refFoy.cy_ft] : [foy.cx_ft, foy.cy_ft]
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const b of otherCond) {
    const r = bubbleRadiusFt(b.area_sf)
    if (b.cx_ft - r < minX) minX = b.cx_ft - r
    if (b.cy_ft - r < minY) minY = b.cy_ft - r
    if (b.cx_ft + r > maxX) maxX = b.cx_ft + r
    if (b.cy_ft + r > maxY) maxY = b.cy_ft + r
  }
  const refOther = refStarter.bubbles.filter(
    (b) => b.storey === 'L1' && !UNCONDITIONED_KINDS.has(b.kind) && b.kind !== 'foyer',
  )
  let rMinX = minX
  let rMinY = minY
  let rMaxX = maxX
  let rMaxY = maxY
  if (refOther.length > 0) {
    rMinX = Infinity
    rMinY = Infinity
    rMaxX = -Infinity
    rMaxY = -Infinity
    for (const b of refOther) {
      const r = bubbleRadiusFt(b.area_sf)
      if (b.cx_ft - r < rMinX) rMinX = b.cx_ft - r
      if (b.cy_ft - r < rMinY) rMinY = b.cy_ft - r
      if (b.cx_ft + r > rMaxX) rMaxX = b.cx_ft + r
      if (b.cy_ft + r > rMaxY) rMaxY = b.cy_ft + r
    }
  }
  const rFoy = bubbleRadiusFt(foy.area_sf)
  let fx: number
  let fy: number
  if (side === 'S' || side === 'N') {
    const frac = rMaxX > rMinX + 1 && refFoy ? (refFoy.cx_ft - rMinX) / (rMaxX - rMinX) : 0.5
    const lo = Math.min(minX + rFoy, (minX + maxX) * 0.5)
    const hi = Math.max(maxX - rFoy, (minX + maxX) * 0.5)
    fx = snapHalfFt(Math.max(lo, Math.min(hi, minX + frac * (maxX - minX))))
    fy = snapHalfFt(side === 'S' ? minY + rFoy * 0.5 : maxY - rFoy * 0.5)
  } else {
    const frac = rMaxY > rMinY + 1 && refFoy ? (refFoy.cy_ft - rMinY) / (rMaxY - rMinY) : 0.5
    const lo = Math.min(minY + rFoy, (minY + maxY) * 0.5)
    const hi = Math.max(maxY - rFoy, (minY + maxY) * 0.5)
    fy = snapHalfFt(Math.max(lo, Math.min(hi, minY + frac * (maxY - minY))))
    fx = snapHalfFt(side === 'W' ? minX + rFoy * 0.5 : maxX - rFoy * 0.5)
  }

  const [ux, uy] = cardinalUnitVec(side)
  for (let step = 0; step < 30; step++) {
    const cx = snapHalfFt(fx + ux * step * 0.5)
    const cy = snapHalfFt(fy + uy * step * 0.5)
    const clear = otherCond.every(
      (o) => Math.hypot(cx - o.cx_ft, cy - o.cy_ft) >= 0.6 * (rFoy + bubbleRadiusFt(o.area_sf)),
    )
    const nearSide = nearestHouseSideForBubble(doc, 'foyer', cx, cy)
    if (clear && nearSide === side) {
      return [cx, cy]
    }
  }
  return [snapHalfFt(fx + ux * 6), snapHalfFt(fy + uy * 6)]
}

export function moveBubble(
  doc: ConceptBubblesDocV1,
  bubbleId: string,
  cxFt: number,
  cyFt: number,
): ConceptBubblesDocV1 {
  const target = doc.bubbles.find((b) => b.id === bubbleId)
  if (!target) return doc
  const nx = snapHalfFt(cxFt)
  const ny = snapHalfFt(cyFt)
  const stairGroup = target.stair_group_id
  let directions = doc.directions
  let patios = doc.outlines.patios

  if (target.kind === 'garage' || target.kind === 'carport') {
    const nearSide = nearestHouseSideForBubble(doc, 'garage', nx, ny)
    if (directions.driveway !== nearSide) {
      directions = { ...directions, driveway: nearSide }
    }
  } else if (target.kind === 'foyer' && target.storey === 'L1') {
    const nearSide = nearestHouseSideForBubble(doc, 'foyer', nx, ny)
    if (directions.front_door !== null && directions.front_door !== nearSide) {
      directions = { ...directions, front_door: nearSide }
      patios = patios.map((p) =>
        p.id === 'patio_entry' && p.mode === 'auto' ? { ...p, side: nearSide, polygon_ft: null } : p,
      )
    }
  }

  const bubbles = doc.bubbles.map((b) => {
    if (b.id === bubbleId || (stairGroup && b.stair_group_id === stairGroup)) {
      if ((b.kind === 'garage' || b.kind === 'carport') && b.parking) {
        return { ...b, cx_ft: nx, cy_ft: ny, parking: { ...b.parking, door_face: directions.driveway } }
      }
      return { ...b, cx_ft: nx, cy_ft: ny }
    }
    return b
  })
  return mergeAdjustedOutlines({
    ...doc,
    directions,
    bubbles,
    outlines: { ...doc.outlines, patios },
  })
}

export function resizeBubble(
  doc: ConceptBubblesDocV1,
  bubbleId: string,
  nextAreaSf: number,
): ConceptBubblesDocV1 {
  const target = doc.bubbles.find((b) => b.id === bubbleId)
  if (!target) return doc
  const minSf = target.kind === 'hall' ? 16 : 15
  const rounded = Math.round(nextAreaSf / 5) * 5
  const clamped = Math.max(minSf, Math.min(2500, target.kind === 'hall' && nextAreaSf <= 16 ? 16 : rounded))
  const stairGroup = target.stair_group_id
  const bubbles = doc.bubbles.map((b) => {
    if (b.id === bubbleId || (stairGroup && b.stair_group_id === stairGroup)) {
      return { ...b, area_sf: clamped }
    }
    return b
  })
  const nextDoc: ConceptBubblesDocV1 = { ...doc, bubbles }
  const summary = computeLivingAreaSummary(nextDoc)
  const synced = doc.brief.target_living_sf_locked
    ? nextDoc
    : { ...nextDoc, brief: { ...nextDoc.brief, target_living_sf: summary.totalLivingSf } }
  return mergeAdjustedOutlines(synced)
}

export function setDirections(
  doc: ConceptBubblesDocV1,
  patch: Partial<BubbleDirections>,
): ConceptBubblesDocV1 {
  const directions: BubbleDirections = {
    driveway: patch.driveway ?? doc.directions.driveway,
    view: patch.view ?? doc.directions.view,
    front_door: patch.front_door === undefined ? doc.directions.front_door : patch.front_door,
  }
  const drivewayChanged = patch.driveway !== undefined && patch.driveway !== doc.directions.driveway
  const frontDoorChanged =
    patch.front_door !== undefined &&
    patch.front_door !== null &&
    patch.front_door !== doc.directions.front_door

  let workingBubbles = doc.bubbles
  if (frontDoorChanged) {
    const foy = workingBubbles.find((b) => b.kind === 'foyer' && b.storey === 'L1')
    if (foy) {
      const [fx, fy] = placeFoyerForFrontDoorSide({ ...doc, bubbles: workingBubbles }, directions, foy)
      workingBubbles = workingBubbles.map((b) => (b.id === foy.id ? { ...b, cx_ft: fx, cy_ft: fy } : b))
    }
  }
  if (drivewayChanged) {
    const gar = workingBubbles.find((b) => b.kind === 'garage' || b.kind === 'carport')
    if (gar) {
      const [gx, gy] = placeGarageForDrivewaySide({ ...doc, bubbles: workingBubbles }, directions, gar)
      workingBubbles = workingBubbles.map((b) => (b.id === gar.id ? { ...b, cx_ft: gx, cy_ft: gy } : b))
    }
  }

  const bubbles = workingBubbles.map((b) => {
    if ((b.kind === 'garage' || b.kind === 'carport') && b.parking) {
      return { ...b, parking: { ...b.parking, door_face: directions.driveway } }
    }
    return b
  })
  const patios = doc.outlines.patios.map((p) => {
    if (p.id === 'patio_view' && p.mode === 'auto') {
      return { ...p, side: directions.view, polygon_ft: null }
    }
    if (p.id === 'patio_entry' && p.mode === 'auto' && directions.front_door) {
      return { ...p, side: directions.front_door, polygon_ft: null }
    }
    return p
  })
  return mergeAdjustedOutlines(
    suggestDefaultGlassNotes({
      ...doc,
      directions,
      bubbles,
      outlines: { ...doc.outlines, patios },
    }),
  )
}

export function setStoreysCount(doc: ConceptBubblesDocV1, storeysCount: 1 | 2): ConceptBubblesDocV1 {
  if (doc.brief.storeys === storeysCount) return doc
  let bubbles = [...doc.bubbles]
  const isEmptyMap = bubbles.length === 0 && doc.unplaced_baths.length === 0
  if (storeysCount === 2) {
    const hasStair = bubbles.some((b) => b.kind === 'stair')
    if (!hasStair && !isEmptyMap) {
      const hb = polygonBounds(doc.outlines.house.polygon_ft) || { minX: 0, minY: 0, maxX: 44, maxY: 36 }
      const sx = snapHalfFt((hb.minX + hb.maxX) * 0.5)
      const sy = snapHalfFt((hb.minY + hb.maxY) * 0.5)
      bubbles.push(
        makeBubble({ id: 'b_stair_l1', name: 'Stair', kind: 'stair', storey: 'L1', cx_ft: sx, cy_ft: sy, area_sf: 45, stair_group_id: 'stair_main' }),
        makeBubble({ id: 'b_stair_l2', name: 'Stair', kind: 'stair', storey: 'L2', cx_ft: sx, cy_ft: sy, area_sf: 45, stair_group_id: 'stair_main' }),
      )
    }
  } else {
    bubbles = bubbles
      .filter((b) => !(b.kind === 'stair' && b.storey === 'L2'))
      .map((b) => (b.storey === 'L2' ? { ...b, storey: 'L1', baseline: null } : b))
  }
  const storeys =
    storeysCount === 2
      ? [
          doc.storeys.find((s) => s.id === 'L1') || { id: 'L1', revit_level: 'Level 1.0', elevation_ft: 0, plate_height_ft: 11 },
          doc.storeys.find((s) => s.id === 'L2') || { id: 'L2', revit_level: 'Level 2.0', elevation_ft: 12, plate_height_ft: 9 },
        ]
      : [doc.storeys.find((s) => s.id === 'L1') || { id: 'L1', revit_level: 'Level 1.0', elevation_ft: 0, plate_height_ft: 11 }]
  const roof = doc.roof.map((r, idx) => (idx === 0 ? { ...r, storey: storeysCount === 2 ? 'L2' : 'L1' } : r))
  const nextOutlines =
    storeysCount === 2 && isEmptyMap && doc.outlines.house.polygon_ft && doc.outlines.house.polygon_ft.length >= 4
      ? {
          ...doc.outlines,
          l2: {
            mode: 'adjusted' as const,
            pinned_edges: doc.outlines.house.polygon_ft.map((_, idx) => idx),
            polygon_ft: doc.outlines.house.polygon_ft.map(([x, y]) => [x, y] as PointFt),
          },
        }
      : storeysCount === 1
        ? { ...doc.outlines, l2: { mode: 'auto' as const, pinned_edges: [], polygon_ft: null } }
        : doc.outlines
  return mergeAdjustedOutlines({
    ...doc,
    bubbles,
    outlines: nextOutlines,
    storeys,
    roof,
    brief: { ...doc.brief, storeys: storeysCount },
  })
}

export function placeUnplacedBath(
  doc: ConceptBubblesDocV1,
  bathId: string,
  pos?: { cx_ft: number; cy_ft: number; storey?: string },
): ConceptBubblesDocV1 {
  const item = doc.unplaced_baths.find((u) => u.id === bathId)
  if (!item) return doc
  const guestBeds = doc.bubbles.filter((b) => b.kind === 'bed')
  let cx = pos?.cx_ft ?? 36
  let cy = pos?.cy_ft ?? 20
  if (!pos && guestBeds.length >= 2) {
    cx = (guestBeds[0].cx_ft + guestBeds[1].cx_ft) * 0.5
    cy = (guestBeds[0].cy_ft + guestBeds[1].cy_ft) * 0.5
  } else if (!pos && guestBeds.length === 1) {
    cx = guestBeds[0].cx_ft - 9
    cy = guestBeds[0].cy_ft
  }
  const placed = makeBubble({
    id: item.id.replace(/^ub_/, 'b_'),
    name: item.name,
    kind: item.kind,
    storey: pos?.storey ?? item.storey,
    cx_ft: cx,
    cy_ft: cy,
    area_sf: item.area_sf,
    notes: [...item.notes],
  })
  return mergeAdjustedOutlines({
    ...doc,
    unplaced_baths: doc.unplaced_baths.filter((u) => u.id !== bathId),
    bubbles: [...doc.bubbles, placed],
  })
}

/** P2: Convert an existing concept-canvas/1 plan into ConceptBubblesDocV1 with baseline preserved. */
export function conceptToBubbles(
  rawPlan: Record<string, unknown>,
  baselineSha256: string | null = null,
): ConceptBubblesDocV1 {
  const briefRaw = (rawPlan.brief ?? {}) as Record<string, unknown>
  const dirsRaw = (rawPlan.directions ?? {}) as Record<string, unknown>
  const pp = (rawPlan.parking_and_porches ?? {}) as Record<string, unknown>
  const parkingRaw = (pp.parking ?? null) as Record<string, unknown> | null
  const porchesRaw = (Array.isArray(pp.porches) ? pp.porches : []) as Array<Record<string, unknown>>
  const roomsRaw = (Array.isArray(rawPlan.rooms) ? rawPlan.rooms : []) as Array<Record<string, unknown>>

  const drivewaySide = (dirsRaw.driveway || parkingRaw?.door_face || 'S') as CardinalSide
  const viewSide = (dirsRaw.view || (drivewaySide === 'N' ? 'S' : 'N')) as CardinalSide
  const frontDoorSide = dirsRaw.front_door === null ? null : ((dirsRaw.front_door || drivewaySide) as CardinalSide)

  const bubbles: BubbleItem[] = roomsRaw.map((r, idx) => {
    const rect = Array.isArray(r.rect_ft) ? (r.rect_ft as RectFt) : null
    const poly = Array.isArray(r.polygon_ft) ? (r.polygon_ft as PointFt[]) : null
    let cx = 20
    let cy = 20
    let area = 120
    if (rect && rect.length === 4) {
      cx = rect[0] + rect[2] * 0.5
      cy = rect[1] + rect[3] * 0.5
      area = rect[2] * rect[3]
    } else if (poly && poly.length >= 3) {
      const b = polygonBounds(poly)!
      cx = (b.minX + b.maxX) * 0.5
      cy = (b.minY + b.maxY) * 0.5
      area = polygonAreaSf(poly)
    }
    const kind = String(r.kind || 'living') as BubbleRoomKind
    const isGarage = kind === 'garage' || kind === 'carport'
    const isStair = kind === 'stair'
    return makeBubble({
      id: String(r.code || `r_${idx + 1}`),
      name: String(r.name || `Room ${idx + 1}`),
      kind,
      storey: String(r.storey || 'L1'),
      cx_ft: cx,
      cy_ft: cy,
      area_sf: Math.max(15, Math.round(area)),
      ceiling: String(r.ceiling || 'flat'),
      notes: Array.isArray(r.notes) ? r.notes.map(String) : [],
      glass: Array.isArray(r.glass)
        ? (r.glass as BubbleGlassNote[]).map((g) => ({ side: g.side, kind: g.kind, note: g.note }))
        : [],
      dismissed_auto_glass: !Array.isArray(r.glass),
      stair_group_id: isStair ? 'stair_main' : null,
      parking:
        isGarage && parkingRaw
          ? {
              type: parkingRaw.type === 'carport' ? 'carport' : 'garage',
              bays: Number(parkingRaw.bays || 2),
              door_face: (parkingRaw.door_face as CardinalSide) || drivewaySide,
              door_look: String(parkingRaw.door_look || 'dark_panel_top_lites'),
            }
          : null,
      baseline: { cx_ft: snapHalfFt(cx), cy_ft: snapHalfFt(cy), area_sf: Math.max(15, Math.round(area)), cell: rect ? { rect_ft: rect } : { polygon_ft: poly } },
    })
  })

  const footprint = Array.isArray(rawPlan.footprint_ft) ? (rawPlan.footprint_ft as PointFt[]) : null
  const fb = polygonBounds(footprint) || { minX: 0, minY: 0, maxX: 42, maxY: 48 }
  const garRect = Array.isArray(parkingRaw?.rect_ft) ? (parkingRaw!.rect_ft as RectFt) : null
  const patios: PatioOutlineItem[] = porchesRaw.map((p, idx) => {
    const pr = Array.isArray(p.rect_ft) ? (p.rect_ft as RectFt) : null
    const ppPoly = Array.isArray(p.polygon_ft)
      ? (p.polygon_ft as PointFt[])
      : pr
        ? rectToPolygon(pr[0], pr[1], pr[2], pr[3])
        : null
    const pb = polygonBounds(ppPoly) || { minX: fb.maxX, minY: fb.minY, maxX: fb.maxX + 8, maxY: fb.minY + 16 }
    let side: CardinalSide = viewSide
    if (pb.minX >= fb.maxX - 0.5) side = 'E'
    else if (pb.maxX <= fb.minX + 0.5) side = 'W'
    else if (pb.minY >= fb.maxY - 0.5) side = 'N'
    else if (pb.maxY <= fb.minY + 0.5) side = 'S'
    return {
      id: String(p.id || `patio_${idx + 1}`),
      name: String(p.name || 'Covered Patio'),
      side,
      label_xy_ft: [snapHalfFt((pb.minX + pb.maxX) * 0.5), snapHalfFt((pb.minY + pb.maxY) * 0.5)],
      mode: 'adjusted',
      pinned_edges: [0, 1, 2, 3],
      polygon_ft: ppPoly,
      roof_type: (p.roof_type as PatioOutlineItem['roof_type']) ?? 'shed',
      pitch_in_12: p.pitch_in_12 == null ? null : Number(p.pitch_in_12),
      plate_height_ft: Number(p.plate_height_ft ?? 9),
      baseline: { polygon_ft: ppPoly },
    }
  })

  const storeysRaw = (Array.isArray(rawPlan.storeys) ? rawPlan.storeys : []) as Array<Record<string, unknown>>
  const roofRaw = (Array.isArray(rawPlan.roof) ? rawPlan.roof : []) as Array<Record<string, unknown>>

  return {
    schema: 'concept-bubbles/1',
    source: {
      kind: 'concept',
      catalog_slug: null,
      seeded_from: 'concept',
      baseline_concept_sha256: baselineSha256,
    },
    directions: { driveway: drivewaySide, view: viewSide, front_door: frontDoorSide },
    basics: {
      bedrooms: Number(briefRaw.bedrooms ?? Math.max(1, bubbles.filter((b) => b.kind === 'primary_bed' || b.kind === 'bed').length)),
      full_baths: Number(briefRaw.full_baths ?? Math.max(1, bubbles.filter((b) => b.kind === 'bath').length)),
      half_baths: Number(briefRaw.half_baths ?? bubbles.filter((b) => b.kind === 'half_bath').length),
      has_great_room: bubbles.some((b) => b.kind === 'great_room' || b.kind === 'living'),
      has_kitchen: bubbles.some((b) => b.kind === 'kitchen'),
      has_dining: bubbles.some((b) => b.kind === 'dining'),
      parking_type: parkingRaw ? (parkingRaw.type === 'carport' ? 'carport' : 'garage') : 'none',
      parking_bays: parkingRaw ? Number(parkingRaw.bays || 2) : 0,
    },
    auto_guest_closets: false,
    unplaced_baths: [],
    outlines: {
      garage: {
        mode: 'auto',
        pinned_edges: [],
        polygon_ft: garRect ? rectToPolygon(garRect[0], garRect[1], garRect[2], garRect[3]) : null,
      },
      connector: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      house: {
        mode: 'auto',
        pinned_edges: [],
        polygon_ft: footprint,
      },
      l2: { mode: 'auto', pinned_edges: [], polygon_ft: null },
      patios,
      baseline: {
        garage: { polygon_ft: garRect ? rectToPolygon(garRect[0], garRect[1], garRect[2], garRect[3]) : null },
        connector: { polygon_ft: null },
        house: { polygon_ft: footprint },
        l2: { polygon_ft: null },
        patios: patios.map((pt) => ({ ...pt })),
      },
    },
    brief: {
      target_living_sf: Number(briefRaw.target_living_sf ?? 1800),
      target_living_sf_locked: true,
      bedrooms: Number(briefRaw.bedrooms ?? 2),
      full_baths: Number(briefRaw.full_baths ?? 2),
      half_baths: Number(briefRaw.half_baths ?? 0),
      storeys: Number(briefRaw.storeys ?? 1),
      frame: String(briefRaw.frame || 'hybrid_steel_wood'),
      style_words: Array.isArray(briefRaw.style_words) ? briefRaw.style_words.map(String) : ['modern_barn'],
    },
    storeys:
      storeysRaw.length > 0
        ? storeysRaw.map((s) => ({
            id: String(s.id || 'L1'),
            revit_level: String(s.revit_level || 'Level 1.0'),
            elevation_ft: Number(s.elevation_ft ?? 0),
            plate_height_ft: Number(s.plate_height_ft ?? 10.5),
          }))
        : [{ id: 'L1', revit_level: 'Level 1.0', elevation_ft: 0, plate_height_ft: 10.5 }],
    roof:
      roofRaw.length > 0
        ? roofRaw.map((rf, i) => ({
            id: String(rf.id || `roof_${i + 1}`),
            storey: String(rf.storey || 'L1'),
            type: String(rf.type || 'gable'),
            ridge_axis: (rf.ridge_axis as 'X' | 'Y' | null) ?? 'X',
            pitch_in_12: rf.pitch_in_12 == null ? null : Number(rf.pitch_in_12),
            overhang_ft: Number(rf.overhang_ft ?? 1.5),
            heel_offset_ft: Number(rf.heel_offset_ft ?? 0.5),
            footprint_rect_ft: Array.isArray(rf.footprint_rect_ft) ? (rf.footprint_rect_ft as RectFt) : null,
          }))
        : [{ id: 'roof_main', storey: 'L1', type: 'gable', ridge_axis: 'X', pitch_in_12: 6.0, overhang_ft: 1.5, heel_offset_ft: 0.5 }],
    porch_drop_in: Number(pp.porch_drop_in ?? 5.0),
    lot: (rawPlan.lot as ConceptBubblesDocV1['lot']) ?? null,
    notes: '',
    bubbles,
  }
}

/** R2: Extract existing room counts & frame from emitted contract or intent_rooms + intent_decisions. */
export function extractBasicsFromProjectRecords(input: {
  emissionIntentJson?: unknown
  rooms?: ReadonlyArray<{ section_code?: string | null; name?: string | null; role?: string | null }>
  decisions?: ReadonlyArray<{
    field_key?: string | null
    key?: string | null
    topic?: string | null
    value?: string | null
    decision?: string | null
  }>
}): {
  hasData: boolean
  seeded_from: 'contract' | 'rooms' | 'none'
  basics?: Partial<BubbleBasics>
  frame?: BubbleFrame
  storeys?: number
} {
  let roomsList: Array<{ section_code?: string | null; name?: string | null; role?: string | null }> = []
  let seededFrom: 'contract' | 'rooms' | 'none' = 'none'
  let frameText = ''

  if (input.emissionIntentJson && typeof input.emissionIntentJson === 'object') {
    const em = input.emissionIntentJson as Record<string, unknown>
    const emRooms = Array.isArray(em.rooms)
      ? (em.rooms as Array<Record<string, unknown>>)
      : Array.isArray(em.sections)
        ? (em.sections as Array<Record<string, unknown>>)
        : []
    if (emRooms.length > 0) {
      roomsList = emRooms.map((r) => ({
        section_code: String(r.section_code ?? r.code ?? ''),
        name: String(r.name ?? r.title ?? ''),
        role: r.role ? String(r.role) : null,
      }))
      seededFrom = 'contract'
    }
    const specs = (em.specs ?? em.house_specs ?? {}) as Record<string, unknown>
    if (typeof specs.framing === 'string') frameText = specs.framing
  }

  if (roomsList.length === 0 && Array.isArray(input.rooms)) {
    const interior = input.rooms.filter((r) => {
      const code = String(r.section_code ?? '').trim().toUpperCase()
      return code && code !== 'HOUSE' && code !== 'SITE' && code !== 'CONCEPT'
    })
    if (interior.length > 0) {
      roomsList = interior.map((r) => ({ ...r }))
      seededFrom = 'rooms'
    }
  }

  for (const d of input.decisions ?? []) {
    const k = String(d.field_key ?? d.key ?? d.topic ?? '').toLowerCase()
    const val = String(d.value ?? d.decision ?? '')
    if (k.includes('framing') && val) frameText = val
  }

  if (roomsList.length === 0 && !frameText) {
    return { hasData: false, seeded_from: 'none' }
  }

  let bedrooms = 0
  let fullBaths = 0
  let halfBaths = 0
  let hasGreat = false
  let hasKitchen = false
  let hasDining = false
  let parkingType: 'garage' | 'carport' | 'none' = 'none'
  let parkingBays = 0
  let hasUpper = false

  for (const r of roomsList) {
    const role = String(r.role ?? '').trim().toLowerCase()
    const name = String(r.name ?? '').trim().toLowerCase()
    const code = String(r.section_code ?? '').trim()
    if (/^2\d\d|level\s*2|upper|upstairs|loft/i.test(`${code} ${name}`)) hasUpper = true

    if (role === 'primary-bedroom' || role === 'bedroom' || /\b(bed|master\s*suite|primary\s*suite)\b/.test(name)) {
      if (!/bath|closet|wic/.test(name)) bedrooms++
    } else if (role === 'primary-bath' || role === 'bath' || /\bbath|powder|half\s*bath\b/.test(name)) {
      if (/powder|half/.test(name)) halfBaths++
      else fullBaths++
    } else if (role === 'great' || role === 'living' || /great|living|family/.test(name)) {
      hasGreat = true
    } else if (role === 'kitchen' || /kitchen/.test(name)) {
      if (!/outdoor/.test(name)) hasKitchen = true
    } else if (role === 'dining' || /dining/.test(name)) {
      hasDining = true
    } else if (role === 'garage' || /garage|carport/.test(name)) {
      parkingType = /carport/.test(name) ? 'carport' : 'garage'
      const m = name.match(/(\d)\s*[-]?\s*car/)
      parkingBays = m ? Number(m[1]) : Math.max(parkingBays, 2)
    } else if (role === 'stair' || /stair/.test(name)) {
      hasUpper = true
    }
  }

  let frame: BubbleFrame | undefined
  if (frameText) {
    const low = frameText.toLowerCase()
    if (low.includes('light') && low.includes('steel')) frame = 'light_gauge_steel'
    else if (low.includes('hybrid') || (low.includes('steel') && low.includes('wood')) || low.includes('bar joist')) frame = 'hybrid_steel_wood'
    else if (low.includes('wood') || low.includes('2x6') || low.includes('2x4')) frame = 'wood'
  }

  const basics: Partial<BubbleBasics> = {}
  if (roomsList.length > 0) {
    basics.bedrooms = Math.max(1, bedrooms || 3)
    basics.full_baths = Math.max(1, fullBaths || 2)
    basics.half_baths = halfBaths
    basics.has_great_room = hasGreat || roomsList.length < 3
    basics.has_kitchen = hasKitchen || roomsList.length < 3
    basics.has_dining = hasDining
    basics.parking_type = parkingType
    basics.parking_bays = parkingType === 'none' ? 0 : parkingBays || 2
  }

  return {
    hasData: true,
    seeded_from: seededFrom,
    basics: Object.keys(basics).length > 0 ? basics : undefined,
    frame,
    storeys: hasUpper ? 2 : 1,
  }
}
