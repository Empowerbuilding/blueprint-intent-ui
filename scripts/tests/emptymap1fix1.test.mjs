// ORDER emptymap1fix1 (28 December 2026):
// Regression & negative-proof suite for the two causes found by emptymap1review:
//  1. Row 7: isUnsavedEngineStarterDoc across all 9 real Python cb.seed_michael_starter / cb.seed_basics_from_project
//     variants + ConceptBubblesWorkspace empty-start replacement (0 rooms, S/N/S default directions, 2 storeys preserved)
//     + negative invariants (saved starter, edited JS starter sitelot1fix3 (c), catalog plan, concept_to_bubbles plan).
//  2. Row 4: Continuous monotonic drag clamping + winding preservation (polygonSignedAreaSf > 0, no wall crossing,
//     no inside-out mirror inversion, no room teleportation, diagonal axis decoupling) across 4-corner rectangles,
//     6-corner L shapes, and 8-corner T / U shapes, with and without rooms.

import * as RealReact from 'react'
import { test, eq, ok, run } from '../test-support/runner.mjs'
import { standInFor } from '../test-support/own.mjs'

globalThis.__emf1RealReact = RealReact
const moduleUrl = (source) => 'data:text/javascript,' + encodeURIComponent(source)

const reactWrapperSource = [
  'const R = globalThis.__emf1RealReact',
  'export default R',
  'export const createElement = R.createElement',
  'export const Fragment = R.Fragment',
  'export const createContext = R.createContext',
  'export const forwardRef = R.forwardRef',
  'export const memo = R.memo',
  'export const Children = R.Children',
  'export const cloneElement = R.cloneElement',
  'export const isValidElement = R.isValidElement',
  'export function useState(init) {',
  '  const d = globalThis.__emf1HookDriver',
  '  if (!d) return R.useState(init)',
  '  const idx = d.stateIdx++',
  '  if (!(idx in d.states)) d.states[idx] = typeof init === "function" ? init() : init',
  '  const set = (next) => { d.states[idx] = typeof next === "function" ? next(d.states[idx]) : next }',
  '  return [d.states[idx], set]',
  '}',
  'export function useMemo(fn) { return globalThis.__emf1HookDriver ? fn() : R.useMemo(fn, []) }',
  'export function useCallback(fn) { return fn }',
  'export function useRef(init) {',
  '  const d = globalThis.__emf1HookDriver',
  '  if (!d) return R.useRef(init)',
  '  const idx = d.refIdx++',
  '  if (!(idx in d.refs)) d.refs[idx] = { current: init }',
  '  return d.refs[idx]',
  '}',
  'export function useEffect(fn, deps) {',
  '  const d = globalThis.__emf1HookDriver',
  '  if (!d) return R.useEffect(fn, deps)',
  '  const idx = d.effectIdx++',
  '  const prev = d.effectDeps[idx]',
  '  const changed = !prev || !deps || prev.length !== deps.length || deps.some((v, i) => !Object.is(v, prev[i]))',
  '  d.effectDeps[idx] = deps',
  '  if (changed) d.pendingEffects.push({ idx, fn })',
  '}',
].join('\n')

standInFor({
  react: moduleUrl(reactWrapperSource),
  'next/link': moduleUrl(
    'const R = globalThis.__emf1RealReact; export default function Link({ href, children, ...rest }) { return R.createElement("a", { href, ...rest }, children); }',
  ),
  'next/navigation': moduleUrl(
    'export const useRouter = () => ({ push() {}, replace() {}, refresh() {} }); export const usePathname = () => "/canvas"; export const useSearchParams = () => new URLSearchParams();',
  ),
})

const model = await import('@/lib/concept-bubbles/model')
const { ConceptBubblesWorkspace } = await import('@/components/canvas/bubbles/ConceptBubblesWorkspace')
const { BubbleCanvasEditor } = await import('@/components/canvas/bubbles/BubbleCanvasEditor')

const {
  MIN_OUTLINE_SIDE_FT,
  PALETTE_ROOM_CHIPS,
  seedEmptyOutlineMap,
  isValidOrthogonalOutline,
  isCircleFullyInsidePolygon,
  dragOutlineSide,
  dragOutlineCorner,
  splitOutlineSideByDrag,
  dropPaletteRoomOnMap,
  isUnsavedEngineStarterDoc,
  bubbleRadiusFt,
  polygonBounds,
  polygonSignedAreaSf,
  makeBubble,
  mergeAdjustedOutlines,
  moveBubble,
  resizeBubble,
  setDirections,
  seedMichaelStarter,
} = model

const PYTHON_ENGINE_STARTER_VARIANTS = {
  "default_1storey": {"bubblesDoc":{"schema":"concept-bubbles/1","source":{"kind":"starter","catalog_slug":null,"seeded_from":"starter","baseline_concept_sha256":null},"directions":{"driveway":"S","view":"N","front_door":"S"},"basics":{"bedrooms":3,"full_baths":2,"half_baths":0,"has_great_room":true,"has_kitchen":true,"has_dining":true,"parking_type":"garage","parking_bays":2},"auto_guest_closets":true,"unplaced_baths":[{"id":"bath_guest_1","name":"Bath 2","kind":"bath","storey":"L1","area_sf":60,"notes":[]}],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":[[1,-15],[25,-15],[25,5],[1,5]]},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[-1,5],[50.5,5],[50.5,45.5],[-1,45.5]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"patios":[{"id":"patio_view","name":"Covered View Patio","side":"N","label_xy_ft":[24.75,50.5],"mode":"auto","pinned_edges":[],"polygon_ft":[[10.5,45.5],[39,45.5],[39,55.5],[10.5,55.5]],"roof_type":"shed","pitch_in_12":3,"plate_height_ft":10}]},"brief":{"target_living_sf":1786,"target_living_sf_locked":false,"bedrooms":3,"full_baths":2,"half_baths":0,"storeys":1,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable","timber_porch"]},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":11}],"roof":[{"id":"roof_main","storey":"L1","type":"gable","ridge_axis":"X","pitch_in_12":null,"overhang_ft":1.5,"heel_offset_ft":0.5}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Great Room","kind":"great_room","storey":"L1","cx_ft":30,"cy_ft":32,"area_sf":380,"ceiling":"vaulted","notes":["one open space"],"glass":[{"side":"N","kind":"slider","note":"big slider","auto":true}],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"102","name":"Foyer","kind":"foyer","storey":"L1","cx_ft":31,"cy_ft":12,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"103","name":"Garage","kind":"garage","storey":"L1","cx_ft":13,"cy_ft":-5,"area_sf":480,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":{"bays":2,"door_face":"S","door_look":"dark_panel_top_lites"},"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"104","name":"Mud / Laundry","kind":"laundry","storey":"L1","cx_ft":19,"cy_ft":13.5,"area_sf":70,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"105","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":22,"cy_ft":20,"area_sf":180,"ceiling":"vaulted","notes":["kitchen island"],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"106","name":"Pantry","kind":"pantry","storey":"L1","cx_ft":21.5,"cy_ft":13.5,"area_sf":40,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"107","name":"Dining","kind":"dining","storey":"L1","cx_ft":22,"cy_ft":35.5,"area_sf":150,"ceiling":"vaulted","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"108","name":"Master Suite","kind":"primary_bed","storey":"L1","cx_ft":39.5,"cy_ft":18,"area_sf":240,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"109","name":"Master Bath","kind":"bath","storey":"L1","cx_ft":39.5,"cy_ft":29,"area_sf":110,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"110","name":"Master Closet","kind":"closet","storey":"L1","cx_ft":39.5,"cy_ft":36.5,"area_sf":80,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"111","name":"Bedroom 2","kind":"bed","storey":"L1","cx_ft":8.5,"cy_ft":35.5,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"112","name":"Bedroom 3","kind":"bed","storey":"L1","cx_ft":8.5,"cy_ft":16,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"113","name":"Hallway","kind":"hall","storey":"L1","cx_ft":14,"cy_ft":25.5,"area_sf":96,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null}]},"persisted":false,"seededFrom":"none"},
  "two_storey": {"bubblesDoc":{"schema":"concept-bubbles/1","source":{"kind":"starter","catalog_slug":null,"seeded_from":"starter","baseline_concept_sha256":null},"directions":{"driveway":"S","view":"N","front_door":"S"},"basics":{"bedrooms":3,"full_baths":2,"half_baths":0,"has_great_room":true,"has_kitchen":true,"has_dining":true,"parking_type":"garage","parking_bays":2},"auto_guest_closets":true,"unplaced_baths":[{"id":"bath_guest_1","name":"Bath 2","kind":"bath","storey":"L2","area_sf":60,"notes":[]}],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":[[5.5,-14.5],[29.5,-14.5],[29.5,5.5],[5.5,5.5]]},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[5.5,5.5],[50,5.5],[50,45],[5.5,45]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":[[5.5,5.5],[29,5.5],[29,41],[5.5,41]]},"patios":[{"id":"patio_view","name":"Covered View Patio","side":"N","label_xy_ft":[27.75,50],"mode":"auto","pinned_edges":[],"polygon_ft":[[15.5,45],[40,45],[40,55],[15.5,55]],"roof_type":"shed","pitch_in_12":3,"plate_height_ft":10}]},"brief":{"target_living_sf":1922,"target_living_sf_locked":false,"bedrooms":3,"full_baths":2,"half_baths":0,"storeys":2,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable","timber_porch"]},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":11},{"id":"L2","revit_level":"Level 2.0","elevation_ft":11,"plate_height_ft":10}],"roof":[{"id":"roof_main","storey":"L2","type":"gable","ridge_axis":"X","pitch_in_12":null,"overhang_ft":1.5,"heel_offset_ft":0.5}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Great Room","kind":"great_room","storey":"L1","cx_ft":26,"cy_ft":32,"area_sf":380,"ceiling":"vaulted","notes":["one open space"],"glass":[{"side":"N","kind":"slider","note":"big slider","auto":true}],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"102","name":"Foyer","kind":"foyer","storey":"L1","cx_ft":31,"cy_ft":12,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"103","name":"Garage","kind":"garage","storey":"L1","cx_ft":17.5,"cy_ft":-4.5,"area_sf":480,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":{"bays":2,"door_face":"S","door_look":"dark_panel_top_lites"},"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"104","name":"Mud / Laundry","kind":"laundry","storey":"L1","cx_ft":16,"cy_ft":13.5,"area_sf":70,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"105","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":18,"cy_ft":21,"area_sf":180,"ceiling":"vaulted","notes":["kitchen island"],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"106","name":"Pantry","kind":"pantry","storey":"L1","cx_ft":22,"cy_ft":13.5,"area_sf":40,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"107","name":"Dining","kind":"dining","storey":"L1","cx_ft":17,"cy_ft":35.5,"area_sf":150,"ceiling":"vaulted","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"108","name":"Master Suite","kind":"primary_bed","storey":"L1","cx_ft":39.5,"cy_ft":18,"area_sf":240,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"109","name":"Master Bath","kind":"bath","storey":"L1","cx_ft":39.5,"cy_ft":29,"area_sf":110,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"110","name":"Master Closet","kind":"closet","storey":"L1","cx_ft":39.5,"cy_ft":36.5,"area_sf":80,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"111","name":"Stair L1","kind":"stair","storey":"L1","cx_ft":12,"cy_ft":19,"area_sf":48,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":"stair_main","parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"112","name":"Stair L2","kind":"stair","storey":"L2","cx_ft":12,"cy_ft":19,"area_sf":48,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":"stair_main","parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"113","name":"Bedroom 2","kind":"bed","storey":"L2","cx_ft":20,"cy_ft":32,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"114","name":"Bedroom 3","kind":"bed","storey":"L2","cx_ft":20,"cy_ft":14,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"115","name":"Hallway","kind":"hall","storey":"L1","cx_ft":12,"cy_ft":28,"area_sf":68,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"116","name":"Hallway","kind":"hall","storey":"L2","cx_ft":12,"cy_ft":28,"area_sf":68,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null}]},"persisted":false,"seededFrom":"starter"},
  "seeded_from_project_2storey": {"bubblesDoc":{"schema":"concept-bubbles/1","source":{"kind":"starter","catalog_slug":null,"seeded_from":"contract","baseline_concept_sha256":null},"directions":{"driveway":"S","view":"N","front_door":"S"},"basics":{"bedrooms":3,"full_baths":2,"half_baths":0,"has_great_room":true,"has_kitchen":true,"has_dining":false,"parking_type":"none","parking_bays":0},"auto_guest_closets":true,"unplaced_baths":[{"id":"bath_guest_1","name":"Bath 2","kind":"bath","storey":"L2","area_sf":60,"notes":[]}],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[12.5,5.5],[50,5.5],[50,45],[13,45],[13,34.5],[5.5,34.5],[5.5,11.5],[12.5,11.5]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":[[13,5.5],[29,5.5],[29,41],[13,41]]},"patios":[{"id":"patio_view","name":"Covered View Patio","side":"N","label_xy_ft":[31.75,50],"mode":"auto","pinned_edges":[],"polygon_ft":[[19.5,45],[44,45],[44,55],[19.5,55]],"roof_type":"shed","pitch_in_12":3,"plate_height_ft":10}]},"brief":{"target_living_sf":1762,"target_living_sf_locked":false,"bedrooms":3,"full_baths":2,"half_baths":0,"storeys":2,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable","timber_porch"]},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":11},{"id":"L2","revit_level":"Level 2.0","elevation_ft":11,"plate_height_ft":10}],"roof":[{"id":"roof_main","storey":"L2","type":"gable","ridge_axis":"X","pitch_in_12":6,"overhang_ft":1.5,"heel_offset_ft":0.5}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Great Room","kind":"great_room","storey":"L1","cx_ft":26,"cy_ft":32,"area_sf":380,"ceiling":"vaulted","notes":["one open space"],"glass":[{"side":"N","kind":"slider","note":"big slider","auto":true}],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"102","name":"Foyer","kind":"foyer","storey":"L1","cx_ft":31,"cy_ft":12,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"103","name":"Laundry","kind":"laundry","storey":"L1","cx_ft":19,"cy_ft":13.5,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"104","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":18,"cy_ft":21,"area_sf":180,"ceiling":"vaulted","notes":["kitchen island"],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"105","name":"Pantry","kind":"pantry","storey":"L1","cx_ft":22,"cy_ft":13.5,"area_sf":40,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"106","name":"Master Suite","kind":"primary_bed","storey":"L1","cx_ft":39.5,"cy_ft":18,"area_sf":240,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"107","name":"Master Bath","kind":"bath","storey":"L1","cx_ft":39.5,"cy_ft":29,"area_sf":110,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"108","name":"Master Closet","kind":"closet","storey":"L1","cx_ft":39.5,"cy_ft":36.5,"area_sf":80,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"109","name":"Stair L1","kind":"stair","storey":"L1","cx_ft":12,"cy_ft":19,"area_sf":48,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":"stair_main","parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"110","name":"Stair L2","kind":"stair","storey":"L2","cx_ft":12,"cy_ft":19,"area_sf":48,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":"stair_main","parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"111","name":"Bedroom 2","kind":"bed","storey":"L2","cx_ft":20,"cy_ft":32,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"112","name":"Bedroom 3","kind":"bed","storey":"L2","cx_ft":20,"cy_ft":14,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"113","name":"Hallway","kind":"hall","storey":"L1","cx_ft":12,"cy_ft":28,"area_sf":68,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"114","name":"Hallway","kind":"hall","storey":"L2","cx_ft":12,"cy_ft":28,"area_sf":68,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null}]},"persisted":false,"seededFrom":"contract"},
  "custom_2bed": {"bubblesDoc":{"schema":"concept-bubbles/1","source":{"kind":"starter","catalog_slug":null,"seeded_from":"starter","baseline_concept_sha256":null},"directions":{"driveway":"S","view":"N","front_door":"S"},"basics":{"bedrooms":2,"full_baths":2,"half_baths":0,"has_great_room":true,"has_kitchen":true,"has_dining":true,"parking_type":"garage","parking_bays":2},"auto_guest_closets":true,"unplaced_baths":[{"id":"bath_guest_1","name":"Bath 2","kind":"bath","storey":"L1","area_sf":60,"notes":[]}],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":[[1,-15],[25,-15],[25,5],[1,5]]},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":[[12,5],[22,5],[22,6.5],[12,6.5]]},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[12,6.5],[50.5,6.5],[50.5,45.5],[-1,45.5],[-1,26],[6,26],[6,17.5],[12,17.5]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"patios":[{"id":"patio_view","name":"Covered View Patio","side":"N","label_xy_ft":[24.75,50.5],"mode":"auto","pinned_edges":[],"polygon_ft":[[10.5,45.5],[39,45.5],[39,55.5],[10.5,55.5]],"roof_type":"shed","pitch_in_12":3,"plate_height_ft":10}]},"brief":{"target_living_sf":1566,"target_living_sf_locked":false,"bedrooms":2,"full_baths":2,"half_baths":0,"storeys":1,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable","timber_porch"]},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":11}],"roof":[{"id":"roof_main","storey":"L1","type":"gable","ridge_axis":"X","pitch_in_12":6,"overhang_ft":1.5,"heel_offset_ft":0.5}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Great Room","kind":"great_room","storey":"L1","cx_ft":30,"cy_ft":32,"area_sf":380,"ceiling":"vaulted","notes":["one open space"],"glass":[{"side":"N","kind":"slider","note":"big slider","auto":true}],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"102","name":"Garage","kind":"garage","storey":"L1","cx_ft":13,"cy_ft":-5,"area_sf":480,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":{"bays":2,"door_face":"S","door_look":"dark_panel_top_lites"},"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"103","name":"Mud / Laundry","kind":"laundry","storey":"L1","cx_ft":19,"cy_ft":13.5,"area_sf":70,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"104","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":22,"cy_ft":20,"area_sf":180,"ceiling":"vaulted","notes":["kitchen island"],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"105","name":"Pantry","kind":"pantry","storey":"L1","cx_ft":21.5,"cy_ft":13.5,"area_sf":40,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"106","name":"Dining","kind":"dining","storey":"L1","cx_ft":22,"cy_ft":35.5,"area_sf":150,"ceiling":"vaulted","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"107","name":"Master Suite","kind":"primary_bed","storey":"L1","cx_ft":39.5,"cy_ft":18,"area_sf":240,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"108","name":"Master Bath","kind":"bath","storey":"L1","cx_ft":39.5,"cy_ft":29,"area_sf":110,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"109","name":"Master Closet","kind":"closet","storey":"L1","cx_ft":39.5,"cy_ft":36.5,"area_sf":80,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"110","name":"Bedroom 2","kind":"bed","storey":"L1","cx_ft":8.5,"cy_ft":35.5,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"111","name":"Hallway","kind":"hall","storey":"L1","cx_ft":14,"cy_ft":25.5,"area_sf":96,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null}]},"persisted":false,"seededFrom":"starter"},
  "seeded_from_project_2bed": {"bubblesDoc":{"schema":"concept-bubbles/1","source":{"kind":"starter","catalog_slug":null,"seeded_from":"contract","baseline_concept_sha256":null},"directions":{"driveway":"S","view":"N","front_door":"S"},"basics":{"bedrooms":2,"full_baths":2,"half_baths":0,"has_great_room":true,"has_kitchen":true,"has_dining":false,"parking_type":"none","parking_bays":0},"auto_guest_closets":true,"unplaced_baths":[{"id":"bath_guest_1","name":"Bath 2","kind":"bath","storey":"L1","area_sf":60,"notes":[]}],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[12.5,7],[50,7],[50,45],[-0.5,45],[-0.5,26.5],[6.5,26.5],[6.5,18],[12.5,18]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"patios":[{"id":"patio_view","name":"Covered View Patio","side":"N","label_xy_ft":[25,50],"mode":"auto","pinned_edges":[],"polygon_ft":[[11,45],[39,45],[39,55],[11,55]],"roof_type":"shed","pitch_in_12":3,"plate_height_ft":10}]},"brief":{"target_living_sf":1406,"target_living_sf_locked":false,"bedrooms":2,"full_baths":2,"half_baths":0,"storeys":1,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable","timber_porch"]},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":11}],"roof":[{"id":"roof_main","storey":"L1","type":"gable","ridge_axis":"X","pitch_in_12":6,"overhang_ft":1.5,"heel_offset_ft":0.5}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Great Room","kind":"great_room","storey":"L1","cx_ft":30,"cy_ft":32,"area_sf":380,"ceiling":"vaulted","notes":["one open space"],"glass":[{"side":"N","kind":"slider","note":"big slider","auto":true}],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"102","name":"Laundry","kind":"laundry","storey":"L1","cx_ft":19,"cy_ft":13.5,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"103","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":22,"cy_ft":20,"area_sf":180,"ceiling":"vaulted","notes":["kitchen island"],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"104","name":"Pantry","kind":"pantry","storey":"L1","cx_ft":21.5,"cy_ft":13.5,"area_sf":40,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"105","name":"Master Suite","kind":"primary_bed","storey":"L1","cx_ft":39.5,"cy_ft":18,"area_sf":240,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"106","name":"Master Bath","kind":"bath","storey":"L1","cx_ft":39.5,"cy_ft":29,"area_sf":110,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"107","name":"Master Closet","kind":"closet","storey":"L1","cx_ft":39.5,"cy_ft":36.5,"area_sf":80,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"108","name":"Bedroom 2","kind":"bed","storey":"L1","cx_ft":8.5,"cy_ft":35.5,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"109","name":"Hallway","kind":"hall","storey":"L1","cx_ft":14,"cy_ft":25.5,"area_sf":96,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null}]},"persisted":false,"seededFrom":"contract"},
  "custom_no_garage": {"bubblesDoc":{"schema":"concept-bubbles/1","source":{"kind":"starter","catalog_slug":null,"seeded_from":"starter","baseline_concept_sha256":null},"directions":{"driveway":"S","view":"N","front_door":"S"},"basics":{"bedrooms":3,"full_baths":2,"half_baths":1,"has_great_room":true,"has_kitchen":true,"has_dining":true,"parking_type":"none","parking_bays":0},"auto_guest_closets":true,"unplaced_baths":[{"id":"bath_guest_1","name":"Bath 2","kind":"bath","storey":"L1","area_sf":60,"notes":[]},{"id":"half_bath_1","name":"Powder Bath","kind":"half_bath","storey":"L1","area_sf":35,"notes":[]}],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[-1,5],[50.5,5],[50.5,45.5],[-1,45.5]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"patios":[{"id":"patio_view","name":"Covered View Patio","side":"N","label_xy_ft":[24.75,50.5],"mode":"auto","pinned_edges":[],"polygon_ft":[[10.5,45.5],[39,45.5],[39,55.5],[10.5,55.5]],"roof_type":"shed","pitch_in_12":3,"plate_height_ft":10}]},"brief":{"target_living_sf":1811,"target_living_sf_locked":false,"bedrooms":3,"full_baths":2,"half_baths":1,"storeys":1,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable","timber_porch"]},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":11}],"roof":[{"id":"roof_main","storey":"L1","type":"gable","ridge_axis":"X","pitch_in_12":6,"overhang_ft":1.5,"heel_offset_ft":0.5}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Great Room","kind":"great_room","storey":"L1","cx_ft":30,"cy_ft":32,"area_sf":380,"ceiling":"vaulted","notes":["one open space"],"glass":[{"side":"N","kind":"slider","note":"big slider","auto":true}],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"102","name":"Foyer","kind":"foyer","storey":"L1","cx_ft":31,"cy_ft":12,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"103","name":"Laundry","kind":"laundry","storey":"L1","cx_ft":19,"cy_ft":13.5,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"104","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":22,"cy_ft":20,"area_sf":180,"ceiling":"vaulted","notes":["kitchen island"],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"105","name":"Pantry","kind":"pantry","storey":"L1","cx_ft":21.5,"cy_ft":13.5,"area_sf":40,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"106","name":"Dining","kind":"dining","storey":"L1","cx_ft":22,"cy_ft":35.5,"area_sf":150,"ceiling":"vaulted","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"107","name":"Master Suite","kind":"primary_bed","storey":"L1","cx_ft":39.5,"cy_ft":18,"area_sf":240,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"108","name":"Master Bath","kind":"bath","storey":"L1","cx_ft":39.5,"cy_ft":29,"area_sf":110,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"109","name":"Master Closet","kind":"closet","storey":"L1","cx_ft":39.5,"cy_ft":36.5,"area_sf":80,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"110","name":"Bedroom 2","kind":"bed","storey":"L1","cx_ft":8.5,"cy_ft":35.5,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"111","name":"Bedroom 3","kind":"bed","storey":"L1","cx_ft":8.5,"cy_ft":16,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"112","name":"Hallway","kind":"hall","storey":"L1","cx_ft":14,"cy_ft":25.5,"area_sf":96,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null}]},"persisted":false,"seededFrom":"starter"},
  "custom_no_gr": {"bubblesDoc":{"schema":"concept-bubbles/1","source":{"kind":"starter","catalog_slug":null,"seeded_from":"starter","baseline_concept_sha256":null},"directions":{"driveway":"S","view":"N","front_door":"S"},"basics":{"bedrooms":3,"full_baths":2,"half_baths":0,"has_great_room":false,"has_kitchen":true,"has_dining":true,"parking_type":"garage","parking_bays":2},"auto_guest_closets":true,"unplaced_baths":[{"id":"bath_guest_1","name":"Bath 2","kind":"bath","storey":"L1","area_sf":60,"notes":[]}],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":[[1,-15],[25,-15],[25,5],[1,5]]},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":[[8,5],[18,5],[18,5.5],[8,5.5]]},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[-0.5,5.5],[50,5.5],[50,44.5],[-0.5,44.5]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"patios":[{"id":"patio_view","name":"Covered View Patio","side":"N","label_xy_ft":[25,49.5],"mode":"auto","pinned_edges":[],"polygon_ft":[[11,44.5],[39,44.5],[39,54.5],[11,54.5]],"roof_type":"shed","pitch_in_12":3,"plate_height_ft":10}]},"brief":{"target_living_sf":1406,"target_living_sf_locked":false,"bedrooms":3,"full_baths":2,"half_baths":0,"storeys":1,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable","timber_porch"]},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":11}],"roof":[{"id":"roof_main","storey":"L1","type":"gable","ridge_axis":"X","pitch_in_12":6,"overhang_ft":1.5,"heel_offset_ft":0.5}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Foyer","kind":"foyer","storey":"L1","cx_ft":31,"cy_ft":12,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"102","name":"Garage","kind":"garage","storey":"L1","cx_ft":13,"cy_ft":-5,"area_sf":480,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":{"bays":2,"door_face":"S","door_look":"dark_panel_top_lites"},"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"103","name":"Mud / Laundry","kind":"laundry","storey":"L1","cx_ft":19,"cy_ft":13.5,"area_sf":70,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"104","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":22,"cy_ft":20,"area_sf":180,"ceiling":"flat","notes":["kitchen island"],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"105","name":"Pantry","kind":"pantry","storey":"L1","cx_ft":21.5,"cy_ft":13.5,"area_sf":40,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"106","name":"Dining","kind":"dining","storey":"L1","cx_ft":22,"cy_ft":35.5,"area_sf":150,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"107","name":"Master Suite","kind":"primary_bed","storey":"L1","cx_ft":39.5,"cy_ft":18,"area_sf":240,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"108","name":"Master Bath","kind":"bath","storey":"L1","cx_ft":39.5,"cy_ft":29,"area_sf":110,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"109","name":"Master Closet","kind":"closet","storey":"L1","cx_ft":39.5,"cy_ft":36.5,"area_sf":80,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"110","name":"Bedroom 2","kind":"bed","storey":"L1","cx_ft":8.5,"cy_ft":35.5,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"111","name":"Bedroom 3","kind":"bed","storey":"L1","cx_ft":8.5,"cy_ft":16,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"112","name":"Hallway","kind":"hall","storey":"L1","cx_ft":14,"cy_ft":25.5,"area_sf":96,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null}]},"persisted":false,"seededFrom":"starter"},
  "custom_dirs_EW": {"bubblesDoc":{"schema":"concept-bubbles/1","source":{"kind":"starter","catalog_slug":null,"seeded_from":"starter","baseline_concept_sha256":null},"directions":{"driveway":"E","view":"W","front_door":"E"},"basics":{"bedrooms":3,"full_baths":2,"half_baths":0,"has_great_room":true,"has_kitchen":true,"has_dining":true,"parking_type":"garage","parking_bays":2},"auto_guest_closets":true,"unplaced_baths":[{"id":"bath_guest_1","name":"Bath 2","kind":"bath","storey":"L1","area_sf":60,"notes":[]}],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":[[52,10],[72,10],[72,34],[52,34]]},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":[[41,17],[52,17],[52,27],[41,27]]},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[0.5,-3],[41,-3],[41,48.5],[0.5,48.5]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"patios":[{"id":"patio_view","name":"Covered View Patio","side":"W","label_xy_ft":[-4.5,22.75],"mode":"auto","pinned_edges":[],"polygon_ft":[[-9.5,8.5],[0.5,8.5],[0.5,37],[-9.5,37]],"roof_type":"shed","pitch_in_12":3,"plate_height_ft":10}]},"brief":{"target_living_sf":1786,"target_living_sf_locked":false,"bedrooms":3,"full_baths":2,"half_baths":0,"storeys":1,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable","timber_porch"]},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":11}],"roof":[{"id":"roof_main","storey":"L1","type":"gable","ridge_axis":"X","pitch_in_12":6,"overhang_ft":1.5,"heel_offset_ft":0.5}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Great Room","kind":"great_room","storey":"L1","cx_ft":14,"cy_ft":28,"area_sf":380,"ceiling":"vaulted","notes":["one open space"],"glass":[{"side":"W","kind":"slider","note":"big slider","auto":true}],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"102","name":"Foyer","kind":"foyer","storey":"L1","cx_ft":34,"cy_ft":29,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":1,"baseline":null},{"id":"103","name":"Garage","kind":"garage","storey":"L1","cx_ft":62,"cy_ft":22,"area_sf":480,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":{"bays":2,"door_face":"E","door_look":"dark_panel_top_lites"},"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"104","name":"Mud / Laundry","kind":"laundry","storey":"L1","cx_ft":32.5,"cy_ft":17,"area_sf":70,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"105","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":26,"cy_ft":20,"area_sf":180,"ceiling":"vaulted","notes":["kitchen island"],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"106","name":"Pantry","kind":"pantry","storey":"L1","cx_ft":32.5,"cy_ft":19.5,"area_sf":40,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"107","name":"Dining","kind":"dining","storey":"L1","cx_ft":10.5,"cy_ft":20,"area_sf":150,"ceiling":"vaulted","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"108","name":"Master Suite","kind":"primary_bed","storey":"L1","cx_ft":28,"cy_ft":37.5,"area_sf":240,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"109","name":"Master Bath","kind":"bath","storey":"L1","cx_ft":17,"cy_ft":37.5,"area_sf":110,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"110","name":"Master Closet","kind":"closet","storey":"L1","cx_ft":9.5,"cy_ft":37.5,"area_sf":80,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"111","name":"Bedroom 2","kind":"bed","storey":"L1","cx_ft":10.5,"cy_ft":6.5,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"112","name":"Bedroom 3","kind":"bed","storey":"L1","cx_ft":30,"cy_ft":6.5,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"113","name":"Hallway","kind":"hall","storey":"L1","cx_ft":20.5,"cy_ft":12,"area_sf":96,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null}]},"persisted":false,"seededFrom":"starter"},
  "persisted_false_intent_rooms": {"bubblesDoc":{"schema":"concept-bubbles/1","source":{"kind":"starter","catalog_slug":null,"seeded_from":"rooms","baseline_concept_sha256":null},"directions":{"driveway":"S","view":"N","front_door":"S"},"basics":{"bedrooms":2,"full_baths":1,"half_baths":0,"has_great_room":false,"has_kitchen":true,"has_dining":false,"parking_type":"none","parking_bays":0},"auto_guest_closets":true,"unplaced_baths":[],"outlines":{"garage":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"connector":{"mode":"auto","pinned_edges":[],"polygon_ft":null},"house":{"mode":"auto","pinned_edges":[],"polygon_ft":[[5.5,7],[50,7],[50,43.5],[5.5,43.5]]},"l2":{"mode":"auto","pinned_edges":[],"polygon_ft":[[5.5,13],[29,13],[29,41],[5.5,41]]},"patios":[{"id":"patio_view","name":"Covered View Patio","side":"N","label_xy_ft":[27.75,48.5],"mode":"auto","pinned_edges":[],"polygon_ft":[[15.5,43.5],[40,43.5],[40,53.5],[15.5,53.5]],"roof_type":"shed","pitch_in_12":3,"plate_height_ft":10}]},"brief":{"target_living_sf":1102,"target_living_sf_locked":false,"bedrooms":2,"full_baths":1,"half_baths":0,"storeys":2,"frame":"hybrid_steel_wood","style_words":["modern_barn","gable","timber_porch"]},"storeys":[{"id":"L1","revit_level":"Level 1.0","elevation_ft":0,"plate_height_ft":11},{"id":"L2","revit_level":"Level 2.0","elevation_ft":11,"plate_height_ft":10}],"roof":[{"id":"roof_main","storey":"L2","type":"gable","ridge_axis":"X","pitch_in_12":6,"overhang_ft":1.5,"heel_offset_ft":0.5}],"porch_drop_in":5,"lot":null,"notes":"","bubbles":[{"id":"101","name":"Laundry","kind":"laundry","storey":"L1","cx_ft":19,"cy_ft":13.5,"area_sf":60,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":2,"baseline":null},{"id":"102","name":"Kitchen","kind":"kitchen","storey":"L1","cx_ft":18,"cy_ft":21,"area_sf":180,"ceiling":"flat","notes":["kitchen island"],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"103","name":"Pantry","kind":"pantry","storey":"L1","cx_ft":22,"cy_ft":13.5,"area_sf":40,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":3,"baseline":null},{"id":"104","name":"Master Suite","kind":"primary_bed","storey":"L1","cx_ft":39.5,"cy_ft":18,"area_sf":240,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"105","name":"Master Bath","kind":"bath","storey":"L1","cx_ft":39.5,"cy_ft":29,"area_sf":110,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"106","name":"Master Closet","kind":"closet","storey":"L1","cx_ft":39.5,"cy_ft":36.5,"area_sf":80,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"107","name":"Stair L1","kind":"stair","storey":"L1","cx_ft":12,"cy_ft":19,"area_sf":48,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":"stair_main","parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"108","name":"Stair L2","kind":"stair","storey":"L2","cx_ft":12,"cy_ft":19,"area_sf":48,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":"stair_main","parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"109","name":"Bedroom 2","kind":"bed","storey":"L2","cx_ft":20,"cy_ft":32,"area_sf":145,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":5,"baseline":null},{"id":"110","name":"Hallway","kind":"hall","storey":"L1","cx_ft":12,"cy_ft":28,"area_sf":68,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null},{"id":"111","name":"Hallway","kind":"hall","storey":"L2","cx_ft":12,"cy_ft":28,"area_sf":68,"ceiling":"flat","notes":[],"glass":[],"dismissed_auto_glass":false,"stair_group_id":null,"parking":null,"kind_inferred":false,"placement_rank":4,"baseline":null}]},"persisted":false,"seededFrom":"rooms"},
}

const CAMPFIRE_PARCEL_VERTS = [
  [56.47, -33.35],
  [60.11, 34.48],
  [-59.67, 32.66],
  [-56.82, -35.17],
]

function makeCampfireLotBootstrap() {
  return {
    ok: true,
    project_id: 'ad0660ef-969e-4128-8dc6-40a54db3101a',
    has_address: true,
    locks_status: 'draft',
    parcel_pull: {
      schema: 'site-parcel-pull/1',
      source: 'realie',
      acreage: 0.183,
      origin_latlng: [29.8992177, -98.3542232],
      parcel: {
        acreage: 0.183,
        origin_latlng: [29.8992177, -98.3542232],
        provenance: 'realie',
        road_edge_index: 0,
        source: 'realie',
        vertices_ft: structuredClone(CAMPFIRE_PARCEL_VERTS),
      },
    },
    site_plan: {
      schema: 'site-plan-canvas/2',
      project_id: 'ad0660ef-969e-4128-8dc6-40a54db3101a',
      source: 'realie',
      parcel: {
        acreage: 0.183,
        origin_latlng: [29.8992177, -98.3542232],
        provenance: 'realie',
        road_edge_index: 0,
        source: 'realie',
        vertices_ft: structuredClone(CAMPFIRE_PARCEL_VERTS),
      },
      road: {
        mode: 'parcel_edge',
        edge_index: 0,
        surface: 'asphalt',
        width_ft: 24,
        label: 'PUBLIC ROAD / R.O.W.',
        centerline_ft: [structuredClone(CAMPFIRE_PARCEL_VERTS[0]), structuredClone(CAMPFIRE_PARCEL_VERTS[1])],
      },
      setbacks: { front_ft: 25, side_ft: 15, rear_ft: 25, septic_ft: 5, source: 'assumption' },
      house: { east_ft: 0, north_ft: 0, rotation_deg: 0 },
    },
  }
}

function createSlotRunner() {
  const slots = new Map()
  return {
    runSlot(key, fn) {
      if (!slots.has(key)) {
        slots.set(key, { states: [], refs: [], effectDeps: [], cleanups: {}, pendingEffects: [] })
      }
      const slot = slots.get(key)
      slot.stateIdx = 0
      slot.refIdx = 0
      slot.effectIdx = 0
      slot.pendingEffects = []
      const prev = globalThis.__emf1HookDriver
      globalThis.__emf1HookDriver = slot
      let tree
      try {
        tree = fn()
      } finally {
        globalThis.__emf1HookDriver = prev
      }
      for (const eff of slot.pendingEffects.splice(0)) {
        if (typeof slot.cleanups[eff.idx] === 'function') {
          try { slot.cleanups[eff.idx]() } catch {}
        }
        const cl = eff.fn()
        slot.cleanups[eff.idx] = typeof cl === 'function' ? cl : undefined
      }
      return tree
    },
    cleanup() {
      for (const slot of slots.values()) {
        for (const k of Object.keys(slot.cleanups)) {
          if (typeof slot.cleanups[k] === 'function') {
            try { slot.cleanups[k]() } catch {}
          }
        }
      }
      slots.clear()
    },
  }
}

function expandTree(node, runner, pathKey = 'root', onElement = null) {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return node
  }
  if (Array.isArray(node)) {
    return node.map((child, idx) => expandTree(child, runner, `${pathKey}.${idx}`, onElement))
  }
  if (typeof node === 'object' && node.type) {
    if (onElement) onElement(node)
    if (typeof node.type === 'function') {
      const slotKey = `${pathKey}:${node.type.name || 'anon'}`
      const rendered = runner.runSlot(slotKey, () => node.type(node.props || {}))
      return expandTree(rendered, runner, slotKey, onElement)
    }
    if (node.type === RealReact.Fragment) {
      return expandTree(node.props?.children, runner, `${pathKey}:frag`, onElement)
    }
    const nextChildren =
      node.props?.children !== undefined
        ? expandTree(node.props.children, runner, `${pathKey}>${String(node.type)}`, onElement)
        : undefined
    return {
      type: node.type,
      props: nextChildren !== undefined ? { ...node.props, children: nextChildren } : { ...node.props },
    }
  }
  return node
}

async function flushAsync(rounds = 5) {
  for (let i = 0; i < rounds; i++) {
    await new Promise((r) => setTimeout(r, 0))
  }
}

function assertOutlineHealthyAndRoomsInside(doc, label, expectedMaxBox = null) {
  const poly = doc.outlines.house.polygon_ft
  ok(Array.isArray(poly) && poly.length >= 4, `${label}: house polygon exists`)
  eq(isValidOrthogonalOutline(poly, MIN_OUTLINE_SIDE_FT), true, `${label}: valid orthogonal outline >= 12 ft`)
  const signed = polygonSignedAreaSf(poly)
  ok(signed >= MIN_OUTLINE_SIDE_FT * MIN_OUTLINE_SIDE_FT - 1e-3, `${label}: positive winding signedArea=${signed} (>= 144)`)
  const b = polygonBounds(poly)
  if (expectedMaxBox) {
    ok(b.minX >= expectedMaxBox.minX - 1e-4, `${label}: minX ${b.minX} >= ${expectedMaxBox.minX}`)
    ok(b.maxX <= expectedMaxBox.maxX + 1e-4, `${label}: maxX ${b.maxX} <= ${expectedMaxBox.maxX}`)
    ok(b.minY >= expectedMaxBox.minY - 1e-4, `${label}: minY ${b.minY} >= ${expectedMaxBox.minY}`)
    ok(b.maxY <= expectedMaxBox.maxY + 1e-4, `${label}: maxY ${b.maxY} <= ${expectedMaxBox.maxY}`)
  }
  for (const room of doc.bubbles) {
    const r = bubbleRadiusFt(room.area_sf)
    ok(
      isCircleFullyInsidePolygon(room.cx_ft, room.cy_ft, r, poly),
      `${label}: room ${room.name} [${room.cx_ft}, ${room.cy_ft}] r=${r.toFixed(2)} stays fully inside outline`,
    )
    if (expectedMaxBox) {
      ok(
        room.cx_ft >= expectedMaxBox.minX && room.cx_ft <= expectedMaxBox.maxX &&
        room.cy_ft >= expectedMaxBox.minY && room.cy_ft <= expectedMaxBox.maxY,
        `${label}: room ${room.name} never teleports outside original box [${room.cx_ft}, ${room.cy_ft}]`,
      )
    }
  }
}

// ============================================================================
// Row 7a: All 9 real Python cb.seed_michael_starter / cb.seed_basics_from_project variants return true
// ============================================================================
test('emptymap1fix1 (Row 7a): isUnsavedEngineStarterDoc returns true on all 9/9 real Python seed_michael_starter / seed_basics_from_project variants', () => {
  const expectedNames = [
    'default_1storey',
    'two_storey',
    'seeded_from_project_2storey',
    'custom_2bed',
    'seeded_from_project_2bed',
    'custom_no_garage',
    'custom_no_gr',
    'custom_dirs_EW',
    'persisted_false_intent_rooms',
  ]
  eq(Object.keys(PYTHON_ENGINE_STARTER_VARIANTS), expectedNames, 'all 9 Python starter variants present')

  for (const name of expectedNames) {
    const payload = PYTHON_ENGINE_STARTER_VARIANTS[name]
    const doc = payload.bubblesDoc
    eq(
      isUnsavedEngineStarterDoc(doc, { persisted: payload.persisted, seededFrom: payload.seededFrom }),
      true,
      `Row 7a (${name}): detected as unsaved engine starter`,
    )
  }
})

// ============================================================================
// Row 7b: ConceptBubblesWorkspace opens all 9/9 Python starter variants as an empty outline (0 rooms, S/N/S, storeys preserved)
// ============================================================================
test('emptymap1fix1 (Row 7b): ConceptBubblesWorkspace opens all 9/9 Python starter variants as empty outline (0 rooms, S/N/S, 2 storeys preserved)', async () => {
  const origFetch = globalThis.fetch
  const origWindow = globalThis.window
  const storage = new Map()
  globalThis.window = {
    ...(origWindow || {}),
    sessionStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => { storage.set(k, String(v)) },
      removeItem: (k) => { storage.delete(k) },
    },
    addEventListener() {},
    removeEventListener() {},
  }

  const lot = makeCampfireLotBootstrap()
  let activePayload = null
  const postSaves = []

  globalThis.fetch = async (input, init = {}) => {
    const u = String(typeof input === 'string' ? input : input.url)
    const method = (init.method || 'GET').toUpperCase()
    if (u.endsWith('/concept-bubbles') && method === 'GET') {
      return new Response(JSON.stringify(activePayload), { status: 200 })
    }
    if (u.endsWith('/concept-bubbles') && method === 'POST') {
      postSaves.push(JSON.parse(String(init.body || '{}')))
      return new Response(JSON.stringify({ ok: true, persisted: true }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }

  try {
    for (const [name, payload] of Object.entries(PYTHON_ENGINE_STARTER_VARIANTS)) {
      activePayload = structuredClone(payload)
      const wantStoreys = payload.bubblesDoc.brief.storeys >= 2 ? 2 : 1
      const runner = createSlotRunner()
      let editorProps = null
      const render = () =>
        expandTree(
          RealReact.createElement(ConceptBubblesWorkspace, {
            projectId: `p-emf1-${name}`,
            hasProjectAddress: true,
            initialSiteBootstrap: lot,
          }),
          runner,
          'root',
          (n) => {
            if (n.type === BubbleCanvasEditor) editorProps = n.props
          },
        )
      render()
      await flushAsync()
      render()

      eq(editorProps.doc.bubbles.length, 0, `Workspace (${name}): opens with 0 rooms`)
      eq(
        editorProps.doc.directions,
        { driveway: 'S', view: 'N', front_door: 'S' },
        `Workspace (${name}): default S/N/S directions per Point 8`,
      )
      eq(editorProps.doc.brief.storeys, wantStoreys, `Workspace (${name}): preserves storeys=${wantStoreys}`)
      if (wantStoreys === 2) {
        eq(
          editorProps.doc.outlines.l2.polygon_ft,
          editorProps.doc.outlines.house.polygon_ft,
          `Workspace (${name}): 2-storey empty outline matches on L1 and L2`,
        )
      }
      runner.cleanup()
    }
    eq(postSaves.length, 0, '0 server POST saves while opening all 9 unsaved starter variants')
  } finally {
    globalThis.fetch = origFetch
    globalThis.window = origWindow
  }
})

// ============================================================================
// Row 7c: Saved starter, edited JS starter (sitelot1fix3 (c)), catalog plan, and concept_to_bubbles plan return false
// ============================================================================
test('emptymap1fix1 (Row 7c): saved starter, edited JS starter, catalog plan, and concept_to_bubbles plan return isUnsavedEngineStarterDoc === false', () => {
  // Untouched legacy JS starter returns true when unsaved, false when persisted or baseline_directions stamped
  const jsStarter = seedMichaelStarter()
  eq(isUnsavedEngineStarterDoc(jsStarter, { persisted: false, seededFrom: 'none' }), true, 'untouched legacy JS starter is unsaved starter')
  eq(isUnsavedEngineStarterDoc(jsStarter, { persisted: true, seededFrom: 'bubbles' }), false, 'persisted: true starter is saved')

  const pyTwoStorey = structuredClone(PYTHON_ENGINE_STARTER_VARIANTS.two_storey.bubblesDoc)
  eq(isUnsavedEngineStarterDoc(pyTwoStorey, { persisted: true }), false, 'persisted Python 2-storey starter is saved')
  eq(
    isUnsavedEngineStarterDoc(
      { ...pyTwoStorey, source: { ...pyTwoStorey.source, baseline_directions: { driveway: 'S', view: 'N', front_door: 'S' } } },
      { persisted: false },
    ),
    false,
    'Python starter with baseline_directions (save_bubbles_draft) is saved',
  )

  // Edited JS starter from sitelot1fix3 (c) (in-memory layout-edited & direction-edited with persisted: false during lookup)
  let editedLayout = moveBubble(jsStarter, 'b_kitchen', 28, 24)
  editedLayout = resizeBubble(editedLayout, 'b_great_room', 460)
  const office = makeBubble({
    id: 'b_office_1',
    name: 'Office',
    kind: 'office',
    storey: 'L1',
    cx_ft: 10,
    cy_ft: 24,
    area_sf: 130,
  })
  editedLayout = mergeAdjustedOutlines({ ...editedLayout, bubbles: [...editedLayout.bubbles, office] })
  const editedDirs = setDirections(jsStarter, { driveway: 'W', view: 'E', front_door: 'S' })

  eq(isUnsavedEngineStarterDoc(editedLayout, { persisted: false }), false, 'edited JS layout starter returns false even when persisted: false')
  eq(isUnsavedEngineStarterDoc(editedDirs, { persisted: false }), false, 'edited JS directions starter returns false even when persisted: false')

  // Catalog plan
  const catalogDoc = {
    ...structuredClone(pyTwoStorey),
    source: { kind: 'catalog', catalog_slug: 'modern-barn-2400', seeded_from: 'catalog', baseline_concept_sha256: null },
  }
  eq(isUnsavedEngineStarterDoc(catalogDoc, { persisted: false, seededFrom: 'catalog' }), false, 'catalog plan returns false')

  // concept_to_bubbles plan
  const conceptDoc = {
    ...structuredClone(pyTwoStorey),
    source: {
      kind: 'concept',
      catalog_slug: null,
      seeded_from: 'concept',
      baseline_concept_sha256: 'a'.repeat(64),
    },
  }
  eq(isUnsavedEngineStarterDoc(conceptDoc, { persisted: false, seededFrom: 'concept' }), false, 'concept_to_bubbles plan returns false')
})

// ============================================================================
// Row 4a: Adversarial fast side drags (-30, +120, -100/+100 on all 4 sides) on [0..60]x[0..40], empty and with Great Room
// ============================================================================
test('emptymap1fix1 (Row 4a): fast dragOutlineSide past opposite walls clamps at 12 ft (or room diameter), preserves signedArea > 0, and never teleports rooms', () => {
  const box = { minX: 0, maxX: 60, minY: 0, maxY: 40 }
  const emptyBase = seedEmptyOutlineMap() // [[0,0],[60,0],[60,40],[0,40]]

  // Exact review reproduction: drag East side (edge 1, x=60) to -30, and West side (edge 3, x=0) to +120
  const eastPastWest = dragOutlineSide(emptyBase, 'house', 1, -30)
  assertOutlineHealthyAndRoomsInside(eastPastWest, 'empty East->-30', box)
  eq(polygonBounds(eastPastWest.outlines.house.polygon_ft), { minX: 0, minY: 0, maxX: 12, maxY: 40, w: 12, d: 40 }, 'East side clamps cleanly at x = 12')

  const westPastEast = dragOutlineSide(emptyBase, 'house', 3, 120)
  assertOutlineHealthyAndRoomsInside(westPastEast, 'empty West->120', box)
  eq(polygonBounds(westPastEast.outlines.house.polygon_ft), { minX: 48, minY: 0, maxX: 60, maxY: 40, w: 12, d: 40 }, 'West side clamps cleanly at x = 48')

  const northPastSouth = dragOutlineSide(emptyBase, 'house', 2, -100)
  assertOutlineHealthyAndRoomsInside(northPastSouth, 'empty North->-100', box)
  eq(polygonBounds(northPastSouth.outlines.house.polygon_ft), { minX: 0, minY: 0, maxX: 60, maxY: 12, w: 60, d: 12 }, 'North side clamps cleanly at y = 12')

  const southPastNorth = dragOutlineSide(emptyBase, 'house', 0, 100)
  assertOutlineHealthyAndRoomsInside(southPastNorth, 'empty South->100', box)
  eq(polygonBounds(southPastNorth.outlines.house.polygon_ft), { minX: 0, minY: 28, maxX: 60, maxY: 40, w: 60, d: 12 }, 'South side clamps cleanly at y = 28')

  // With Great Room (380 SF, r ≈ 11.00 ft, diameter ≈ 22.0 ft > 12 ft) at [30, 20]
  const grChip = PALETTE_ROOM_CHIPS.find((c) => c.kind === 'great_room')
  const withGr = dropPaletteRoomOnMap(emptyBase, grChip, [30, 20], 'L1').doc
  eq(withGr.bubbles.length, 1, 'Great Room placed at [30, 20]')

  for (const [edgeIdx, farTarget, label] of [
    [1, -30, 'withGR East->-30'],
    [1, -100, 'withGR East->-100'],
    [3, 120, 'withGR West->120'],
    [3, 100, 'withGR West->100'],
    [2, -100, 'withGR North->-100'],
    [0, 100, 'withGR South->100'],
  ]) {
    const dragged = dragOutlineSide(withGr, 'house', edgeIdx, farTarget)
    assertOutlineHealthyAndRoomsInside(dragged, label, box)
    const gr = dragged.bubbles[0]
    ok(gr.cx_ft >= 10 && gr.cx_ft <= 50 && gr.cy_ft >= 10 && gr.cy_ft <= 30, `${label}: Great Room stays inside [0..60]x[0..40] at [${gr.cx_ft}, ${gr.cy_ft}]`)
    const pb = polygonBounds(dragged.outlines.house.polygon_ft)
    ok(pb.w >= 21.5 && pb.d >= 21.5, `${label}: outline stops at Great Room diameter (${pb.w}x${pb.d})`)
  }
})

// ============================================================================
// Row 4b: Adversarial fast corner drags (all 4 corners past opposite walls + diagonal slide decoupling)
// ============================================================================
test('emptymap1fix1 (Row 4b): fast dragOutlineCorner past opposite walls clamps with signedArea > 0, rooms inside, and smooth diagonal axis decoupling', () => {
  const box = { minX: 0, maxX: 60, minY: 0, maxY: 40 }
  const emptyBase = seedEmptyOutlineMap() // corners: 0:[0,0], 1:[60,0], 2:[60,40], 3:[0,40]

  // Exact review reproduction: corner 2 ([60,40]) dragged to (-30, -30)
  const c2Empty = dragOutlineCorner(emptyBase, 'house', 2, -30, -30)
  assertOutlineHealthyAndRoomsInside(c2Empty, 'empty Corner2->(-30,-30)', box)
  eq(polygonBounds(c2Empty.outlines.house.polygon_ft), { minX: 0, minY: 0, maxX: 12, maxY: 12, w: 12, d: 12 }, 'Corner 2 clamps cleanly at [12, 12]')

  // All 4 corners dragged far past their opposite walls
  const c0Empty = dragOutlineCorner(emptyBase, 'house', 0, 120, 120)
  assertOutlineHealthyAndRoomsInside(c0Empty, 'empty Corner0->(120,120)', box)
  eq(polygonBounds(c0Empty.outlines.house.polygon_ft), { minX: 48, minY: 28, maxX: 60, maxY: 40, w: 12, d: 12 }, 'Corner 0 clamps cleanly at [48, 28]')

  const c1Empty = dragOutlineCorner(emptyBase, 'house', 1, -80, 110)
  assertOutlineHealthyAndRoomsInside(c1Empty, 'empty Corner1->(-80,110)', box)
  eq(polygonBounds(c1Empty.outlines.house.polygon_ft), { minX: 0, minY: 28, maxX: 12, maxY: 40, w: 12, d: 12 }, 'Corner 1 clamps cleanly at [12, 28]')

  const c3Empty = dragOutlineCorner(emptyBase, 'house', 3, 130, -90)
  assertOutlineHealthyAndRoomsInside(c3Empty, 'empty Corner3->(130,-90)', box)
  eq(polygonBounds(c3Empty.outlines.house.polygon_ft), { minX: 48, minY: 0, maxX: 60, maxY: 12, w: 12, d: 12 }, 'Corner 3 clamps cleanly at [48, 12]')

  // Diagonal drag where X hits clamp quickly (from 20 -> -40, clamps at 12 after 8 ft) while Y still has plenty of room to expand (from 40 -> 70)
  const narrow = dragOutlineSide(emptyBase, 'house', 1, 20) // [0..20]x[0..40]
  const diagSlide = dragOutlineCorner(narrow, 'house', 2, -40, 70)
  assertOutlineHealthyAndRoomsInside(diagSlide, 'diagonal X-clamped Y-free slide')
  eq(
    polygonBounds(diagSlide.outlines.house.polygon_ft),
    { minX: 0, minY: 0, maxX: 12, maxY: 70, w: 12, d: 70 },
    'X clamps at 12 ft while Y slides all the way to 70 ft',
  )

  // Corner drags with Great Room inside
  const grChip = PALETTE_ROOM_CHIPS.find((c) => c.kind === 'great_room')
  const withGr = dropPaletteRoomOnMap(emptyBase, grChip, [30, 20], 'L1').doc
  for (const [cIdx, tx, ty] of [
    [2, -30, -30],
    [0, 120, 120],
    [1, -60, 100],
    [3, 100, -60],
  ]) {
    const res = dragOutlineCorner(withGr, 'house', cIdx, tx, ty)
    assertOutlineHealthyAndRoomsInside(res, `withGR Corner${cIdx}->(${tx},${ty})`, box)
  }
})

// ============================================================================
// Row 4c: Fast side and corner drags across concave/inner walls of 6-corner L and 8-corner T / U outlines
// ============================================================================
test('emptymap1fix1 (Row 4c): fast side and corner drags across concave/inner walls of 6-corner L and 8-corner T/U outlines never self-intersect, invert winding, or teleport rooms', () => {
  const base = seedEmptyOutlineMap() // [0..60]x[0..40]
  const kitChip = PALETTE_ROOM_CHIPS.find((c) => c.kind === 'kitchen')
  const bedChip = PALETTE_ROOM_CHIPS.find((c) => c.kind === 'bed')

  // 1. 6-corner L shape (split North edge 2 inward by -16 ft on right half -> 6 corners)
  let lDoc = splitOutlineSideByDrag(base, 'house', 2, [48, 24], { shape: 'L' })
  eq(lDoc.outlines.house.polygon_ft.length, 6, '6-corner L shape created')
  lDoc = dropPaletteRoomOnMap(lDoc, kitChip, [15, 20], 'L1').doc
  lDoc = dropPaletteRoomOnMap(lDoc, bedChip, [45, 12], 'L1').doc
  eq(lDoc.bubbles.length, 2, '2 rooms placed inside L shape')

  for (let e = 0; e < 6; e++) {
    for (const target of [-80, 140]) {
      const moved = dragOutlineSide(lDoc, 'house', e, target)
      assertOutlineHealthyAndRoomsInside(moved, `L-shape side ${e} -> ${target}`)
      eq(moved.outlines.house.polygon_ft.length, 6, `L-shape side ${e} -> ${target} preserves 6-corner topology without collapsing`)
    }
  }
  for (let c = 0; c < 6; c++) {
    for (const [tx, ty] of [[-60, -60], [140, 140], [-60, 140], [140, -60]]) {
      const moved = dragOutlineCorner(lDoc, 'house', c, tx, ty)
      assertOutlineHealthyAndRoomsInside(moved, `L-shape corner ${c} -> (${tx},${ty})`)
      eq(moved.outlines.house.polygon_ft.length, 6, `L-shape corner ${c} preserves 6-corner topology`)
    }
  }

  // 2. 8-corner U shape (split North edge 2 inward at center [30, 24] -> 8 corners)
  let uDoc = splitOutlineSideByDrag(base, 'house', 2, [30, 24], { shape: 'TU' })
  eq(uDoc.outlines.house.polygon_ft.length, 8, '8-corner U shape created')
  uDoc = dropPaletteRoomOnMap(uDoc, kitChip, [10, 28], 'L1').doc
  uDoc = dropPaletteRoomOnMap(uDoc, bedChip, [50, 28], 'L1').doc
  eq(uDoc.bubbles.length, 2, '2 rooms placed in U wings')

  for (let e = 0; e < 8; e++) {
    for (const target of [-80, 140]) {
      const moved = dragOutlineSide(uDoc, 'house', e, target)
      assertOutlineHealthyAndRoomsInside(moved, `U-shape side ${e} -> ${target}`)
      eq(moved.outlines.house.polygon_ft.length, 8, `U-shape side ${e} -> ${target} preserves 8-corner topology`)
    }
  }
  for (let c = 0; c < 8; c++) {
    for (const [tx, ty] of [[-60, -60], [140, 140]]) {
      const moved = dragOutlineCorner(uDoc, 'house', c, tx, ty)
      assertOutlineHealthyAndRoomsInside(moved, `U-shape corner ${c} -> (${tx},${ty})`)
      eq(moved.outlines.house.polygon_ft.length, 8, `U-shape corner ${c} preserves 8-corner topology`)
    }
  }

  // 3. 8-corner T shape (split North edge 2 outward at center [30, 56] -> 8 corners)
  let tDoc = splitOutlineSideByDrag(base, 'house', 2, [30, 56], { shape: 'TU' })
  eq(tDoc.outlines.house.polygon_ft.length, 8, '8-corner T shape created')
  tDoc = dropPaletteRoomOnMap(tDoc, kitChip, [30, 46], 'L1').doc
  for (let e = 0; e < 8; e++) {
    for (const target of [-80, 140]) {
      const moved = dragOutlineSide(tDoc, 'house', e, target)
      assertOutlineHealthyAndRoomsInside(moved, `T-shape side ${e} -> ${target}`)
      eq(moved.outlines.house.polygon_ft.length, 8, `T-shape side ${e} -> ${target} preserves 8-corner topology`)
    }
  }
})

await run()
