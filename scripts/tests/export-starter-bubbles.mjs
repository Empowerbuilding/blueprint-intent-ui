// Export app starter bubble maps as JSON (the exact ConceptBubblesDocV1 payload the app sends):
//   --mode=1st (default): seedMichaelStarter() 1-storey default
//   --mode=2st: seedMichaelStarter(undefined, undefined, { storeys: 2 }) 2-storey default
//   --mode=second-hall: 1-storey starter where a person added a second Hallway bubble (kind='hall')
import { makeBubble, mergeAdjustedOutlines, moveBubble, seedMichaelStarter } from '../../src/lib/concept-bubbles/model.ts'

const modeArg = process.argv.find((a) => a.startsWith('--mode='))
const mode = modeArg ? modeArg.slice('--mode='.length) : '1st'

let doc
if (mode === '2st') {
  doc = seedMichaelStarter(undefined, undefined, { storeys: 2 })
} else if (mode === 'second-hall') {
  const base = seedMichaelStarter()
  const added = makeBubble({
    id: 'b_hall_2',
    name: 'Hallway',
    kind: 'hall',
    storey: 'L1',
    cx_ft: 36,
    cy_ft: 24,
    area_sf: 68,
  })
  const withHall = mergeAdjustedOutlines({ ...base, bubbles: [...base.bubbles, added] })
  const gar = withHall.bubbles.find((b) => b.id === 'b_garage')
  doc = moveBubble(withHall, gar.id, gar.cx_ft, gar.cy_ft + 3.5)
} else {
  doc = seedMichaelStarter()
}

process.stdout.write(JSON.stringify(doc, null, 2) + '\n')
