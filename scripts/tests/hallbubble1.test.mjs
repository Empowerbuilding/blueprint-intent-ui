// hallbubble1 (27 December 2026): Hallway room kind in the bubble map palette and starter map.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, eq, ok, run } from '../test-support/runner.mjs'

const {
  UNCONDITIONED_KINDS,
  VALID_ROOM_KINDS,
  roomKindLabel,
} = await import('@/lib/concept-bubbles/types')
const {
  applyBasicsTap,
  computeLivingAreaSummary,
  makeBubble,
  moveBubble,
  resizeBubble,
  seedMichaelStarter,
} = await import('@/lib/concept-bubbles/model')
const { BubblePaletteAndBrief } = await import('@/components/canvas/bubbles/BubblePaletteAndBrief')
const { SelectedBubbleInspector } = await import('@/components/canvas/bubbles/SelectedBubbleInspector')
const { BubbleCanvasEditor } = await import('@/components/canvas/bubbles/BubbleCanvasEditor')

test('hallbubble1: hall kind is valid, labeled Hallway, and counted as conditioned living area', () => {
  ok(VALID_ROOM_KINDS.includes('hall'), 'VALID_ROOM_KINDS includes hall')
  eq(UNCONDITIONED_KINDS.has('hall'), false)
  eq(roomKindLabel('hall'), 'Hallway')

  const base = seedMichaelStarter()
  const baseLiving = computeLivingAreaSummary(base).totalLivingSf
  const withExtraHall = {
    ...base,
    bubbles: [
      ...base.bubbles,
      makeBubble({ id: 'b_hall_extra', name: 'Hallway', kind: 'hall', storey: 'L1', cx_ft: 20, cy_ft: 20, area_sf: 65 }),
    ],
  }
  eq(computeLivingAreaSummary(withExtraHall).totalLivingSf, baseLiving + 65)
})

test('hallbubble1: palette renders Hallway add button and inspector/editor render Hallway label, storey move, and color', () => {
  const doc2 = seedMichaelStarter(undefined, undefined, { storeys: 2 })
  const paletteHtml = renderToStaticMarkup(
    createElement(BubblePaletteAndBrief, {
      doc: doc2,
      activeStorey: 'L1',
      busyAction: null,
      refusals: [],
      changes: [],
      onUpdateDoc() {},
      onSetStoreys() {},
      onAddExtraBubble() {},
      onAddPatioLabel() {},
      onSaveDraft() {},
      onUpdatePlan() {},
      onMakeConceptAndRenders() {},
    }),
  )
  ok(paletteHtml.includes('data-testid="palette-add-hall"'), 'palette renders palette-add-hall chip')
  ok(paletteHtml.includes('Hallway'), 'palette chip displays Hallway')

  const hallBubble = doc2.bubbles.find((b) => b.kind === 'hall' && b.storey === 'L1')
  ok(Boolean(hallBubble), '2-storey starter has L1 Hallway bubble')

  const inspectorHtml = renderToStaticMarkup(
    createElement(SelectedBubbleInspector, {
      doc: doc2,
      selectedBubbleId: hallBubble.id,
      selectedPatioId: null,
      onUpdateDoc() {},
      onDeleteBubble() {},
    }),
  )
  ok(inspectorHtml.includes('<option value="hall" selected="">Hallway</option>') || inspectorHtml.includes('<option selected="" value="hall">Hallway</option>') || inspectorHtml.includes('value="hall"') && inspectorHtml.includes('>Hallway</option>'), 'kind dropdown shows Hallway for hall')
  ok(inspectorHtml.includes('data-testid="bubble-move-storey-btn"'), '2-storey inspector lets user move Hallway between L1 and L2')
  ok(inspectorHtml.includes('data-testid="bubble-delete-btn"'), 'inspector renders Remove Bubble button for Hallway')

  const editorHtml = renderToStaticMarkup(
    createElement(BubbleCanvasEditor, {
      doc: doc2,
      activeStorey: 'L1',
      splitStoreys: false,
      conceptPlan: null,
      refusals: [],
      onChangeStorey() {},
      onToggleTwoStoreys() {},
      onUpdateDoc() {},
    }),
  )
  ok(editorHtml.includes('#fbbf24'), 'canvas editor renders circulation stroke color for hall/foyer bubbles')
})

test('hallbubble1: seedMichaelStarter seeds one Hallway on every storey that has a bedroom or bathroom', () => {
  const st1 = seedMichaelStarter()
  const halls1 = st1.bubbles.filter((b) => b.kind === 'hall')
  eq(halls1.length, 1)
  eq([halls1[0].name, halls1[0].storey, halls1[0].area_sf], ['Hallway', 'L1', 96])

  const st2 = seedMichaelStarter(undefined, undefined, { storeys: 2 })
  const halls2 = st2.bubbles.filter((b) => b.kind === 'hall')
  eq(halls2.map((b) => [b.name, b.storey, b.area_sf]), [
    ['Hallway', 'L1', 68],
    ['Hallway', 'L2', 68],
  ])

  // 2-storey with only 1 bedroom and 1 full bath (all on L1; L2 has no bedroom or bath): Hallway only on L1
  const st2OnlyL1 = seedMichaelStarter({ bedrooms: 1, full_baths: 1, half_baths: 0 }, undefined, { storeys: 2 })
  const halls2OnlyL1 = st2OnlyL1.bubbles.filter((b) => b.kind === 'hall')
  eq(halls2OnlyL1.map((b) => b.storey), ['L1'])
})

test('hallbubble1: Hallway can be moved, resized, and deleted, and applyBasicsTap never puts a deleted Hallway back', () => {
  let doc = seedMichaelStarter()
  const hall = doc.bubbles.find((b) => b.kind === 'hall')
  ok(Boolean(hall), 'starter has Hallway')

  doc = moveBubble(doc, hall.id, 18.5, 29.0)
  const moved = doc.bubbles.find((b) => b.id === hall.id)
  eq([moved.cx_ft, moved.cy_ft], [18.5, 29.0])

  doc = resizeBubble(doc, hall.id, 85)
  eq(doc.bubbles.find((b) => b.id === hall.id).area_sf, 85)

  // Delete Hallway (and even Master Suite) -> tapping Basics restores Master Suite/Great Room/Kitchen/Garage, NEVER Hallway
  const withoutHallAndMaster = {
    ...doc,
    bubbles: doc.bubbles.filter((b) => b.kind !== 'hall' && b.kind !== 'primary_bed'),
  }
  const afterTap = applyBasicsTap(withoutHallAndMaster, { bedrooms: 4 })
  ok(afterTap.bubbles.some((b) => b.kind === 'primary_bed'), 'applyBasicsTap restores primary_bed when bedrooms >= 1')
  eq(afterTap.bubbles.filter((b) => b.kind === 'hall').length, 0)
})

await run()
