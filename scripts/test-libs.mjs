
import { projectProgress } from '../src/lib/progress.ts'
import { flowOf, loadProcesses, processOf, shapeOf } from '../src/lib/processes.ts'
import { lineDiff, foldDiff, diffStats } from '../src/lib/diff.ts'
import { describeRule, describeScope, ruleToFields, fieldsToRule, keyFromDescription } from '../src/lib/rule-text.ts'
import { roomNameMatches, runMathGate } from '../src/lib/rules.ts'
import { sameElements, annotateMath, annotateVision } from '../src/lib/check-exceptions.ts'
import { deterministicDimensionCheck } from '../src/lib/dimension-check.ts'
import { DECISION_SOURCES, ROOM_ROLES, isConceptSection, isSiteSection, normaliseRole, suggestKind, suggestNeeds2d, suggestRole, suggestSheetGroup } from '../src/lib/vocab.ts'
import { approvalAsked, approvalCheck, canvasLook } from '../src/lib/emit-approval-check.ts'
import { SOURCE_MAP, buildContractV2, contractSha, validateContractV2 } from '../src/lib/emit-v2.ts'
import { UNREVIEWED, addedEntrySource, addedFolderSource, adoptRoles, adoptUnreviewed, adoptedRoleSource, changedFolderSource, changedPaletteSource, changedRoleSource, changedTextSource, checkText, colourChannel, folderPath, listEntry, missingNumbers, numberSource, roleName, roleNames, ruleFolders, ruleLists, ruleNumbers, rulePalette, ruleRoles, ruleTexts, sameEntry, sameFolder } from '../src/lib/model-rules.ts'
import { contentOfV1, contentOfV2, sameAsBeingWritten, sameAsEmitted } from '../src/lib/emit-same.ts'
import { ANALYSIS_PROMPT, LAYOUT_DETAILS_MAX, LAYOUT_DETAIL_CHARS, detailState, inspoUse, mergeTags, parseAnalysis, tidyLayoutDetails } from '../src/lib/inspo-analysis.ts'
import { sheetCards, orderCards, deriveSheetFacts, cardsForSheetToken, cardsForSheetWorkText } from '../src/lib/sheet-cards.ts'
import { ROOM_TYPE_PLANS, bindingForRoom, buildDrawPlan, contractEngines, engineInfo, engineList, readDrawingContract, resolvePlan } from '../src/lib/canvas/drawing-contract.ts'
import { deriveCardImpact, cardAcceptsKind, cardsForLine } from '../src/lib/change-orders.ts'
import { domainOfLesson, compileDomainDoc, learningsSlug } from '../src/lib/learnings.ts'
import { ROOM_FILE_BY_ROLE, roomFileForRole, SHEET_CARD_DOC_SLUGS, sheetCardPackFor, domainOfRole, domainPackForRole as domainPackOfRole } from '../src/lib/context-pack.ts'
import { BUILDERS, BUILDING_SECTIONS_CARD, CUSTOM, D1_BUILD, D1_TO_D2, D1_TO_D2_DEFERRED_CARDS, D1_TO_D2_DEFERRED_NOTE, D1_CORE_CARDS, SHEET_CARDS, buildingSectionsLock, cardDisabledReason, cardsAllowed, cardsShown, defaultRoomMenuSelection, defaultSelection, describeSelection, gateRoomIds, isCardDisabled, needsRooms, offersBuilders, offersCards, offersSheetCards, pinnedSlugs, resolveRoomMenuSelection, resolveSelection, selectionFromContract } from '../src/lib/contract-selection.ts'
import { buildBriefMd } from '../src/lib/emit.ts'
import { normalizeLevel, normalizeShell, levelGeometry, intentRoomStatus, formatFtIn, roomNumberMatches, roomSpanLabel, classifyOpening, openingKindLabel, openingWidthFt, openingModelAngle, openingOrientation, isGlassPanelWall, wallThicknessFt } from '../src/lib/canvas/shell-types.ts'
import { fitCamera, makeProjector, pointInPoly, hitRoom, drawShell } from '../src/lib/canvas/shell-render.ts'
import fs from 'node:fs'
let fails = 0
const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v
const eq = (name, got, want) => { const g = JSON.stringify(canon(got)), w = JSON.stringify(canon(want)); if (g !== w) { fails++; console.log('FAIL', name, '\n  got ', g, '\n  want', w) } else console.log('ok  ', name) }

// ---- rule-text against the LIVE rulebook mirror ----
const seed = JSON.parse(fs.readFileSync(new URL('./smoke/rules.json', import.meta.url), 'utf8'))
const rules = Array.isArray(seed) ? seed : seed.rules
for (const r of rules) {
  console.log('    ', r.rule_key.padEnd(22), '|', describeRule(r), '|', describeScope(r))
  const { fits, fields } = ruleToFields(r)
  eq('fits ' + r.rule_key, fits, true)
  const back = fieldsToRule(r.rule_type, (n) => fields[n] ?? '')
  eq('roundtrip params ' + r.rule_key, back.ok && back.params, r.params)
  // applies_to: identical except the form always writes outline_types explicitly and "*" for all rooms
  eq('roundtrip applies_to ' + r.rule_key, back.ok && back.applies_to, r.applies_to)
}
eq('flat between does not fit', ruleToFields({ rule_type: 'min_clearance', params: { between: ['a', 'b'], min_in: 3 }, applies_to: {} }).fits, false)
eq('unknown param key does not fit', ruleToFields({ rule_type: 'forbidden_kind', params: { kind: 'x', max_count: 0, extra: 1 }, applies_to: {} }).fits, false)
eq('no types -> error', fieldsToRule('required_kind', (n) => ({ kind: 'island', min_count: '1', rooms_mode: 'all' }[n] ?? '')).ok, false)
eq('bad number -> error', fieldsToRule('required_kind', (n) => ({ kind: 'island', min_count: 'x', rooms_mode: 'all', type_plan: 'on' }[n] ?? '')).ok, false)
eq('kind normalised', fieldsToRule('required_kind', (n) => ({ kind: ' Tall Cabinet ', min_count: '2', rooms_mode: 'named', room_names: 'Kitchen, Bar', type_plan: 'on' }[n] ?? '')), { ok: true, params: { kind: 'tall_cabinet', min_count: 2 }, applies_to: { room_names: ['Kitchen', 'Bar'], outline_types: ['plan'] } })
eq('key', keyFromDescription('Vanity needs 30" clear of the wall!', 'min_clearance'), 'vanity_needs_30_clear_of_the_wall')

// ---- which rooms a rule covers ----
const M = (rule, room) => roomNameMatches(rule, room)
eq('room: exact', M('Kitchen', 'Kitchen'), true)
eq('room: case and spacing', M('butler  pantry', 'Butler Pantry'), true)
eq('room: numbered copy', [M('Bath', 'Bath 2'), M('Bath', 'Bath 3'), M('Bath', 'Bath #2'), M('Bedroom', 'Bedroom 12')], [true, true, true, true])
eq('room: combined name', [M('Butler Pantry', 'Butler Pantry / Dining'), M('Dining', 'Butler Pantry / Dining'), M('Closet', 'Master Bath / Closet'), M('Living', 'Great Room / Living')], [true, true, true, true])
eq('room: numbered part of a combined name', M('Bath', 'Bath 2 / Laundry'), true)
eq('room: a rule that names the number covers only that room', [M('Bath 2', 'Bath 2'), M('Bath 2', 'Bath 3'), M('Bath 2', 'Bath')], [true, false, false])
eq('room: not a word search', [M('Bath', 'Master Bath'), M('Bath', 'Master Bath / Closet'), M('Bed', 'Bedroom 2'), M('Kitchen', 'Kitchenette'), M('Bath', 'Bed 3 bath')], [false, false, false, false, false])
eq('room: empty rule name matches nothing', M('  ', 'Kitchen'), false)
const bathRule = { rule_key: 'tub', description: '', rule_type: 'required_kind', params: { kind: 'tub', min_count: 1 }, applies_to: { room_names: ['Bath'], outline_types: ['plan'] }, active: true }
const geo = { elements: [{ id: 'v', kind: 'vanity', x: 0, y: 0, w: 60, h: 22 }] }
const ran = (name) => runMathGate([bathRule], { name, section_code: '114' }, 'plan', geo, 3).results.map((r) => r.rule_key + ':' + r.status)
eq('gate: Bath rule runs on Bath 2', ran('Bath 2'), ['tub:fail'])
eq('gate: Bath rule does not run on Master Bath', ran('Master Bath'), [])
eq('gate: all-rooms rule still runs everywhere', runMathGate([{ ...bathRule, applies_to: { room_names: '*', outline_types: ['plan'] } }], { name: 'Garage', section_code: '1' }, 'plan', geo, 3).results.length, 1)

// ---- decided sizes against the drawing: a plan size is only compared as a pair on a plan ----
const dec = [{ topic: 'island', value: '84 x 42 island' }]
const V = (els, type) => deterministicDimensionCheck(dec, els, type).verdicts.map((v) => v.verdict)
eq('size: plan, matching island', V([{ kind: 'island', w: 84, h: 42 }], 'plan'), ['confirmed'])
eq('size: plan, wrong island is a conflict', V([{ kind: 'island', w: 96, h: 48 }], 'plan'), ['conflict'])
eq('size: default drawing type is plan', deterministicDimensionCheck(dec, [{ kind: 'island', w: 96, h: 48 }]).verdicts.map((v) => v.verdict), ['conflict'])
eq('size: section through a correct island (42 wide x 36 high) is NOT a conflict', V([{ kind: 'island', w: 42, h: 36 }], 'section'), ['confirmed'])
eq('size: elevation along a correct island (84 wide x 36 high) is NOT a conflict', V([{ kind: 'island', w: 84, h: 36 }], 'elevation'), ['confirmed'])
eq('size: elevation whose width is neither side is left to the plan, not a conflict', V([{ kind: 'island', w: 60, h: 36 }], 'elevation'), ['missing'])
eq('size: no element of that kind -> left for the visual check', deterministicDimensionCheck(dec, [{ kind: 'counter', w: 84, h: 25 }], 'section').remaining.length, 1)
const note = deterministicDimensionCheck(dec, [{ kind: 'island', w: 60, h: 36 }], 'section').verdicts[0].note
eq('size: the note says where the plan size is checked', [note.includes('checked on the plan drawing'), note.includes('60 wide x 36 high')], [true, true])

// ---- diff ----
const d = lineDiff('a\nb\nc\nd\ne\nf\ng\nh', 'a\nb\nc\nd\nE\nf\ng\nh\ni')
eq('diff stats', diffStats(d), { added: 2, removed: 1 })
eq('diff fold', foldDiff(d, 1).map((r) => r.type === 'skip' ? 'skip' + r.count : r.type[0] + ':' + r.text), ['skip3', 's:d', 'd:e', 'a:E', 's:f', 'skip1', 's:h', 'a:i'])
eq('diff identical', diffStats(lineDiff('x\ny', 'x\r\ny')), { added: 0, removed: 0 })

// ---- progress ----
const R = (id, st) => ({ id, section_code: id, name: 'Room ' + id, review_state: st })
const P = (o) => projectProgress({ project: { id: 'p', status: 'intake', emitted_version: 0 }, rooms: [], openQuestions: [], unassignedImages: 0, outlines: [], changesSinceLock: 0, ...o })
let p = P({})
eq('empty: board/blueprint', [p.current, p.next.who], ['board', 'blueprint'])
p = P({ rooms: [R('101', 'confirmed'), R('102', 'unreviewed')] })
eq('review: next room', [p.current, p.next.label, p.next.href], ['review', 'Review 1 room', '/projects/p/rooms/102?view=decide'])
p = P({ rooms: [R('101', 'confirmed')], openQuestions: [{ room_id: '101', blocking: true }, { room_id: '101', blocking: false }] })
eq('review: blocking q', [p.current, p.next.label, p.next.href], ['review', 'Answer 1 blocking question', '/projects/p/rooms/101?view=decide#questions'])
p = P({ rooms: [R('101', 'confirmed')], openQuestions: [{ room_id: '101', blocking: false }], unassignedImages: 2 })
eq('review: images', [p.current, p.next.label], ['review', 'Assign 2 images'])
p = P({ rooms: [R('101', 'confirmed'), R('102', 'defaults_accepted')] })
eq('lock', [p.current, p.next.label, p.next.href], ['lock', 'Lock & Emit', '/projects/p/emit'])
p = P({ project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [R('101', 'confirmed')], changesSinceLock: 3 })
eq('stale', [p.current, p.stale, p.next.label, p.steps[2].detail], ['lock', true, 'Re-emit the contract (v2)', 'contract v1 · out of date'])
p = P({ project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [R('101', 'confirmed'), R('102', 'confirmed')], outlines: [{ room_id: '102', status: 'pushed' }, { room_id: '102', status: 'approved' }] })
// No stop after the lock (Michael 2026-12-11): a pending or unapproved drawing never holds the build.
p = P({ project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [R('101', 'confirmed'), R('102', 'confirmed')], outlines: [{ room_id: '102', status: 'pushed' }, { room_id: '102', status: 'approved' }] })
eq('locked: build is next and it is on blueprint, pending drawings do not hold it', [p.current, p.next.who, p.next.label], ['build', 'blueprint', 'Build starts from the locked contract'])
eq('drawings: reported, never waited on', [p.drawings.designed, p.drawings.drawn, p.drawings.reviewed, p.drawings.pendingOutlines, p.drawings.reviewHref], [1, 1, 0, 1, '/projects/p/rooms/102?view=2d'])
p = P({ project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [R('101', 'confirmed'), R('102', '2d_approved')], outlines: [{ room_id: '101', status: 'approved' }] })
eq('drawings: reviewed count, and a link to open them when nothing is pending', [p.current, p.drawings.reviewed, p.drawings.reviewHref], ['build', 1, '/projects/p/rooms/101?view=2d'])
p = P({ project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [R('101', 'confirmed'), R('102', '2d_approved')], outlines: [{ room_id: '101', status: 'rejected' }] })
eq('rejected drawing: that room leaves the count, the build is still next', [p.current, p.drawings.designed, p.drawings.drawn], ['build', 1, 1])
p = P({ project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [R('101', '2d_approved'), R('102', 'defaults_accepted')] })
eq('build: starts from the locked contract', [p.current, p.next.who, p.next.label], ['build', 'blueprint', 'Build starts from the locked contract'])
p = P({ project: { id: 'p', status: 'sheets', emitted_version: 1 }, rooms: [R('101', 'confirmed')] })
eq('build: sheets is mid-run (the runner moved past building)', [p.current, p.next.who, p.next.label, p.steps[3].detail], ['build', 'blueprint', 'Build in progress', 'in progress \u2014 sheets'])
p = P({ project: { id: 'p', status: 'building', emitted_version: 1 }, rooms: [R('101', '2d_approved')] })
eq('build: running', [p.current, p.next.who], ['build', 'blueprint'])
p = P({ project: { id: 'p', status: 'done', emitted_version: 1 }, rooms: [R('101', '2d_approved')] })
eq('done', [p.current, p.steps.map((s) => s.state).join()], ['done', 'done,done,done,done'])
p = P({ project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [{ id: '103', section_code: '103', name: 'Kitchen', review_state: 'confirmed', needs_2d: true }] })
eq('drawings: a needs_2d room with no drawing yet counts as to-draw, build still next', [p.current, p.drawings.designed, p.drawings.drawn, p.drawings.reviewHref], ['build', 1, 0, null])
p = P({ shape: { board: 'rooms', has2d: false }, project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [R('101', 'confirmed')] })
eq('no drawings step on a process without drawings', [p.current, p.drawings, p.steps.map((x) => x.key).join()], ['build', null, 'board,review,lock,build'])
p = P({ project: { id: 'p', status: 'done', emitted_version: 0 }, rooms: [R('101', 'unreviewed')] })
eq('manual done ignored when data says review', p.current, 'review')

// ---- progress of a frame process: no rooms, no room scan, no 2D step (Mitch 2026-11-20 07:33Z) ----
const F = (o) => P({ shape: { board: 'frame', has2d: false }, ...o })
p = F({})
eq('frame: empty board', [p.current, p.next.who, p.next.label, p.steps.map((s) => s.key).join(), p.steps[0].detail], ['board', 'blueprint', 'Waiting on the frame board', 'board,review,lock,build', 'no frame lines yet'])
eq('frame: says there is no room scan, offers no room set', [/no room scan/.test(p.next.detail), /standard room set|rooms from the model/.test(p.next.detail)], [true, false])
p = F({ rooms: [{ id: 'h', section_code: 'HOUSE', name: 'House-Level (global)', review_state: 'unreviewed' }] })
eq('frame: review', [p.current, p.next.label, p.next.detail, p.next.href, p.steps[1].detail], ['review', 'Review the frame lines', 'Correct or strike lines, then confirm House-Level (global).', '/projects/p/rooms/h?view=decide', 'frame lines to confirm'])
p = F({ rooms: [R('HOUSE', 'confirmed')] })
eq('frame: lock', [p.current, p.next.label, p.next.detail, p.steps[1].detail], ['lock', 'Lock & Emit', 'The frame lines are confirmed. Locking sends the contract to Blueprint.', 'frame lines confirmed'])
p = F({ project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [R('HOUSE', 'confirmed')] })
eq('frame: build comes straight after the lock', [p.current, p.next.who, p.next.label, p.next.detail], ['build', 'you', 'Give Blueprint the go in chat', 'The contract is locked. Blueprint compiles the work order; your go in chat starts the build.'])
p = F({ project: { id: 'p', status: 'done', emitted_version: 1 }, rooms: [R('HOUSE', 'confirmed')] })
eq('frame: done in four steps', [p.current, p.steps.map((s) => s.state).join()], ['done', 'done,done,done,done'])
// ---- progress of the Draft 1 core set / Custom Contract (2026-12-13): the review before the lock is the house's ----
eq('flow: the two package processes, and nothing else', [flowOf({ key: 'd1_build', board: 'rooms', has_2d: true }), flowOf({ key: 'custom', board: 'rooms', has_2d: true }), flowOf({ key: 'd1_to_d2', board: 'rooms', has_2d: true })], ['package', 'package', 'rooms'])
const G = (o) => P({ flow: 'package', ...o })
p = G({})
eq('package: nothing on the board yet — the lock is the next thing', [p.current, p.next.who, p.next.label, p.next.href, p.steps.map((x) => x.key).join(), p.steps[0].detail], ['lock', 'you', 'Lock & Emit', '/projects/p/emit', 'board,review,lock,build', 'no rooms yet — none needed to lock a package'])
p = G({ rooms: [{ id: 'h', section_code: 'HOUSE', name: 'House', review_state: 'confirmed' }, ...Array.from({ length: 22 }, (_, i) => R(String(101 + i), 'unreviewed'))], openQuestions: [{ room_id: '103', blocking: true }] })
eq('package: 22 unreviewed rooms and a blocking question on one of them do not hold the lock', [p.current, p.next.label, p.steps[0].detail, p.steps[1].detail], ['lock', 'Lock & Emit', '23 rooms · picked per package', 'house reviewed'])
p = G({ rooms: [{ id: 'h', section_code: 'HOUSE', name: 'House', review_state: 'unreviewed' }, R('101', 'confirmed')] })
eq('package: the house row unreviewed is the thing to do', [p.current, p.next.label, p.next.href, p.steps[1].detail], ['review', 'Review the house', '/projects/p/rooms/h?view=decide', 'house to review'])
p = G({ rooms: [R('HOUSE', 'confirmed')], openQuestions: [{ room_id: null, blocking: true }, { room_id: '999', blocking: false }] })
eq('package: a house-level blocking question still holds the lock', [p.current, p.next.label, p.next.href], ['review', 'Answer 1 blocking question', '/projects/p'])
p = G({ rooms: [R('HOUSE', 'confirmed')], unassignedImages: 1 })
eq('package: an unassigned image still holds the lock', [p.current, p.next.label], ['review', 'Assign 1 image'])
p = G({ shape: { board: 'rooms', has2d: true }, project: { id: 'p', status: 'locked', emitted_version: 1 }, rooms: [{ id: 'h', section_code: 'HOUSE', name: 'House', review_state: 'confirmed' }, R('101', 'unreviewed')] })
eq('package: locked — the build is next, on the no-stop flow', [p.current, p.next.who, p.next.label], ['build', 'blueprint', 'Build starts from the locked contract'])
p = G({ project: { id: 'p', status: 'done', emitted_version: 1 }, rooms: [R('HOUSE', 'confirmed')] })
eq('package: done in four steps', [p.current, p.steps.map((s) => s.state).join()], ['done', 'done,done,done,done'])
p = P({ rooms: [{ id: 'h', section_code: 'HOUSE', name: 'House', review_state: 'confirmed' }, R('101', 'unreviewed')], openQuestions: [{ room_id: '101', blocking: true }] })
eq('the room flows are unchanged: every room and every blocking question still counts', [p.current, p.next.label], ['review', 'Review 1 room'])
p = P({ shape: { board: 'rooms', has2d: true } })
eq('rooms shape: four steps, the 2D gate is gone', [p.next.label, p.steps.length], ['Waiting on the room board', 4])

// ---- the shape of a process: from the table, or the known one when the table does not say ----
const procDb = (rows, hasShapeColumns) => ({ from: () => ({ select: (cols) => ({ order: async () => (!hasShapeColumns && cols.includes('board') ? { data: null, error: { message: 'column intent_processes.board does not exist' } } : { data: rows, error: null }) }) }) })
const seedRows = [{ key: 'd1_to_d2', title: 'Draft 1 to Draft 2', description: '', status: 'live', sort: 10 }, { key: 'eng_frame', title: 'Engineer set to 3D frame', description: '', status: 'live', sort: 20 }, { key: 'd2_to_d3', title: 'Draft 2 to Draft 3', description: '', status: 'live', sort: 30 }]
let procs = await loadProcesses(procDb(seedRows, false))
eq('shape before the migration: eng_frame is a frame board, the others room boards', procs.map((x) => x.key + ':' + x.board + ':' + x.has_2d), ['d1_to_d2:rooms:true', 'eng_frame:frame:false', 'd2_to_d3:rooms:true'])
procs = await loadProcesses(procDb([{ ...seedRows[0], board: 'rooms', has_2d: true }, { ...seedRows[1], board: 'frame', has_2d: false }, { key: 'new_frame', title: 'New', description: '', status: 'draft', sort: 40, board: 'frame', has_2d: true }], true))
eq('shape from the table: a new process says its own', procs.map((x) => x.key + ':' + x.board + ':' + x.has_2d), ['d1_to_d2:rooms:true', 'eng_frame:frame:false', 'new_frame:frame:true'])
eq('shape of a project with no process = the default room board', shapeOf(processOf(procs, null)), { board: 'rooms', has2d: true })
eq('shape when the table cannot be read at all', (await loadProcesses({ from: () => { throw new Error('down') } })).map((x) => x.key + ':' + x.board), ['d1_to_d2:rooms'])

// ---- drawing contract: read it, name the engines, plan the drawing work (2026-12-11) ----
// fixture: Blueprint's contract v1.1.0 as issued (no client data in it)
const DC = JSON.parse(fs.readFileSync(new URL('./smoke/drawing-contract-v1.1.0.json', import.meta.url), 'utf8'))
const DCC = readDrawingContract(DC)
eq('contract: read as issued', [DCC.version, DCC.stages.length, DCC.room_bindings.length, DCC.tool_upgrade_backlog.length, DCC.proven_discipline_engines.length], ['1.1.0', 4, 22, 7, 7])
eq('contract: wrapped by the engine, still read', readDrawingContract({ ok: true, contract: DC }).stages.length, 4)
eq('contract: an error body or empty answer is not a contract', [readDrawingContract(null), readDrawingContract({ error: 'down' }), readDrawingContract({ schema: 'something-else/1' })].map((x) => x === null), [true, true, true])
eq('contract: drifted shapes read as empty rows, never throw', (() => {
  const c = readDrawingContract({ ...DC, stages: 'nope', room_bindings: [null, { room_id: 5 }], proven_discipline_engines: 'x' })
  return [c.stages.length, c.room_bindings.length, c.room_bindings[1].room_id, c.proven_discipline_engines.length]
})(), [0, 2, '5', 0])
eq('engines: a combined engine field splits, and each part is named', engineList('wall_detail + matrix_cad_cs').map((f) => engineInfo(f).name), ['Architectural detail engine', 'Plan & cross-section projector'])
eq('engines: folder and ending are ignored; an unknown tool is said to be unknown; the plotter is banned', [engineInfo('automation/wall_detail.py').id, engineInfo('automation/nope_new.py').known, engineInfo('outline_draft.py').group], ['wall_detail', false, 'banned'])
const DCE = contractEngines(DCC)
eq('engines: every tool the contract names appears once, in drawing order', [DCE.map((g) => g.group).join(), DCE.flatMap((g) => g.engines).filter((e) => e.id === 'wall_detail').length, DCE.flatMap((g) => g.engines).some((e) => e.id === 'build_closets_v18'), DCE.flatMap((g) => g.engines).some((e) => e.id === 'canvas_live_server')], ['shell,solve,draw,builder,sheet,detail,canvas,banned', 1, true, true])
const PR = (code, name, role, needs_2d = true) => ({ code, name, role, needs_2d })
const planRooms = [PR('110', 'His Closet', 'closet'), PR('111', 'Hers Closet', 'closet'), PR('115', 'Guest WIC', 'wic'), PR('105', 'Powder Bath', 'bath'), PR('108', 'Master Bath', 'primary-bath'), PR('101', 'Great Room', 'great'), PR('116', 'Office', 'office'), PR('106', 'Master Bedroom', 'bedroom'), PR('120', 'Garage', 'garage'), PR('104B', 'Hall', 'hallway'), PR('HOUSE', 'House-Level (global)', null), PR('116B', 'Not drawn', 'storage', false)]
const plan = buildDrawPlan(planRooms, null)
eq('plan: every closet shares one agent, every bath shares one, the rest get one each', [plan.drawings, plan.workers, plan.batches.filter((b) => b.batched).map((b) => b.label)], [10, 7, ['Closets & wardrobes — all 3 at once, one agent', 'Master & guest baths — all 2 at once, one agent']])
eq('plan: a house row and a room marked "no drawing" stay out', [plan.skipped, plan.batches.flatMap((b) => b.rooms).some((r) => r.code === 'HOUSE' || r.code === '116B')], [1, false])
eq('plan: a room with no pattern of its kind is listed as drawn bespoke', plan.unbound.map((r) => r.code), ['104B'])
eq('plan: without the contract a group is named after the engines its room type uses', plan.batches.find((b) => b.key === 'discipline:closets_wardrobes').engine, 'wall_detail + wall_pattern')
const MCP = DCC.project_id // the project the contract was written for
const withC = buildDrawPlan(planRooms, DCC, MCP)
eq('plan: with the contract a group is named after its own proven builder', withC.batches.find((b) => b.key === 'discipline:closets_wardrobes').engine, 'Closet builder (v18) + Closet builder (v16)')
eq('plan: a room the contract names keeps its own binding', (() => { const p = resolvePlan(DCC, PR('101', 'Great Room', 'great'), MCP); return [p.pattern, p.settings, p.boundToRoom, p.patternStatus] })(), ['fireplace_wall_shelves.pattern.json', 'fireplace.json', true, 'validated'])
eq('plan: "room_110" in the contract binds the board room "110" of that project', bindingForRoom(DCC, '110', MCP).room_label, '110 His Closet')
eq('plan: room 110 of ANOTHER project is not bound to McGee\u2019s closet', [bindingForRoom(DCC, '110', 'some-other-project'), resolvePlan(DCC, PR('110', 'His Closet', 'closet'), 'some-other-project').boundToRoom], [null, false])
eq('plan: without a project id nothing is bound by number (no guess)', bindingForRoom(DCC, '110'), null)
eq('plan: a binding that is still proving is reported as proving', resolvePlan(DCC, PR('116', 'Office', 'office'), MCP).patternStatus, 'proving')
eq('plan: a room marked "no drawing" is not pulled in by a same-numbered binding', buildDrawPlan([PR('105', 'Store', 'storage', false)], DCC, MCP).drawings, 0)
eq('plan: a retired bucket row is not a drawing', (() => { const p = buildDrawPlan([PR('107', '[Retired Bucket — Moved to A108.1]', 'mech')], null); return [p.drawings, p.skipped, p.unbound.length] })(), [0, 1, 0])
eq('plan: an unknown role falls back to the shared engines and no pattern', (() => { const p = resolvePlan(null, PR('999', 'Mystery', 'nope-role', null)); return [p.engine, p.pattern, p.patternStatus] })(), ['wall_detail + matrix_cad_cs', '', 'none'])
eq('room types: every role the board can hold has a plan entry', ['kitchen', 'great', 'bedroom', 'hallway', 'patio', 'site'].every((r) => r in ROOM_TYPE_PLANS), true)

// ---- contract v2: vocabulary suggestions (never saved by themselves) ----
eq('role: suggestions from names', ['Master Bath', 'Bath 2', 'M Closet', 'Great Room / Living', 'Golf Room', 'Bedroom 3', 'Master Suite', 'Covered Patio', 'Outdoor Kitchen', 'Zzz'].map(suggestRole), ['primary-bath', 'bath', 'closet', 'great', 'game-room', 'bedroom', 'primary-bedroom', 'patio', 'outdoor-kitchen', null])
eq('decision sources: the list a push is checked against is the list the contract maps', [...DECISION_SOURCES].sort(), Object.keys(SOURCE_MAP).sort())
eq('role: normalise + alias', [normaliseRole('Game Room'), normaliseRole('golf-room'), normaliseRole('primary_bath'), normaliseRole('other'), normaliseRole('')], ['game-room', 'game-room', 'primary-bath', null, null])
eq('2d: the old heuristic, as a suggestion', [suggestNeeds2d('Kitchen', '103'), suggestNeeds2d('Bedroom 2', '110'), suggestNeeds2d('House-Level (global)', 'HOUSE'), suggestNeeds2d('Site / Exterior', 'S1')], [true, false, false, false])
eq('kind: suggestions from wording', [suggestKind('island', '84 x 42 island'), suggestKind('general', 'Trash pullout at the sink'), suggestKind('sink', 'Undermount, centred on the window'), suggestKind('counter material', 'Marble 05'), suggestKind('windows', 'casements in bedrooms'), suggestKind('fencing', 'only around the pool'), suggestKind('vanity', 'two vanities with legs'), suggestKind('x', 'y')], ['casework.place', 'casework.place', 'plumbing.sink', 'casework.counter', 'opening.modify', 'site.fence', 'plumbing.place', null])

// ---- contract v2: the builder ----
const v2seed = JSON.parse(fs.readFileSync(new URL('./smoke/v2-seed.json', import.meta.url), 'utf8'))
const KINDS = v2seed.kinds
const RULES = v2seed.model_rules.map((r) => ({ ...r, status: r.rule_key === 'casework.no_overlap' ? 'accepted' : 'proposed' }))
eq('seed: every check names kinds that exist', v2seed.model_rules.flatMap((r) => r.kinds).filter((k) => !KINDS.some((x) => x.kind === k)), [])
const vRoom = (id, code, name, extra = {}) => ({ id, section_code: code, name, role: null, needs_2d: null, shell_changed: false, model_state: {}, ...extra })
const vDec = (id, room_id, topic, value, kind, extra = {}) => ({ id, room_id, topic, value, source: 'transcript', source_ref: '11/06 14:22', kind, params: {}, ...extra })
const base = {
  project: { name: 'Scratch v2', client: null, doc_title: 'Scratch v2 D2.rvt' },
  version: 3,
  emittedAt: '2026-11-11T08:00:00.000Z',
  rooms: [
    vRoom('r1', '201', 'Kitchen', { role: 'kitchen', needs_2d: true, model_state: { casework: 4, scanned_at: '2026-11-10T20:00:00Z', bridge_build: 'f98f724' } }),
    vRoom('r2', '202', 'Bath 2', { role: 'bath', needs_2d: true }),
    vRoom('r3', '203', 'Bedroom 2', { role: 'bedroom', needs_2d: false }),
    vRoom('rh', 'HOUSE', 'House-Level (global)'),
  ],
  decisions: [
    vDec('d1', 'r1', 'island', '84 x 42 island', 'casework.place', { params: { width_in: 84, depth_in: 42 } }),
    vDec('d2', 'r1', 'counter', 'Marble slab, no waterfall', 'casework.counter'),
    vDec('d3', 'r1', 'under the stair', 'Leave it open', 'context', { source: 'manual', source_ref: null }),
    vDec('d4', 'r2', 'wall', 'Move the toilet wall 6 in', 'surface.wall'),
    vDec('d5', 'r2', 'mirror lights', 'Side lights at the mirror', 'mep.electrical'),
    vDec('d6', 'rh', 'cabinet material', 'White oak everywhere', 'finish.material'),
    vDec('d7', null, 'fencing', 'Only around the pool', 'site.fence'),
  ],
  opens: [{ room_id: 'r1', question: 'Pot filler?', answer: 'Yes', default_if_unanswered: null, blocking: false }, { room_id: null, question: 'Gutters?', answer: null, default_if_unanswered: 'Black', blocking: false }],
  redlines: [{ id: 'n1', room_id: 'r1', note_type: 'beam', text: 'Beam, not a wall', source_ref: 'A101.1', kind: 'surface.beam' }, { id: 'n2', room_id: 'r3', note_type: 'keep', text: 'Keep the window seat', source_ref: null, kind: 'context' }],
  images: [{ room_id: 'r1', storage_path: 'p/a.jpg', notes: 'hood', tags: null }],
  kinds: KINDS,
  modelRules: RULES,
  defaultTopics: ['ceiling', 'fridge'],
}
let v2 = buildContractV2(base)
eq('v2: builds when nothing is missing', [v2.ok, v2.ok && v2.work_items, v2.ok && v2.contract.schema, v2.ok && v2.contract.version], [true, 7, 'intent-contract/2.1', 3])
const C = v2.contract
const room = (code) => C.rooms.find((r) => r.section_code === code)
eq('v2: project block', C.project, { name: 'Scratch v2', slug: 'scratch-v2', doc: 'Scratch v2 D2.rvt', client: null })
eq('v2: HOUSE is not a room', C.rooms.map((r) => r.section_code), ['201', '202', '203'])
eq('v2: kitchen work items, in order, typed', room('201').work_items.map((w) => [w.kind, w.room, w.summary]), [['casework.place', '201', 'island: 84 x 42 island'], ['casework.counter', '201', 'counter: Marble slab, no waterfall'], ['surface.beam', '201', 'beam: Beam, not a wall']])
eq('v2: params and provenance carried', [room('201').work_items[0].params, room('201').work_items[0].provenance], [{ width_in: 84, depth_in: 42 }, { decision_id: 'd1', source: 'meeting', evidence: '11/06 14:22' }])
eq('v2: a redline keeps its own provenance', room('201').work_items[2].provenance, { decision_id: null, redline_id: 'n1', source: 'redline', evidence: 'A101.1' })
eq('v2: "no work" lines are carried as context, not built and not dropped', [room('201').context, room('203').context, room('203').work_items.length], [[{ text: 'under the stair: Leave it open', provenance: { decision_id: 'd3', source: 'manual', evidence: null } }], [{ text: 'keep: Keep the window seat', provenance: { decision_id: null, redline_id: 'n2', source: 'redline', evidence: null } }], 0])
eq('v2: only an ACCEPTED check is attached', [room('201').work_items[0].acceptance, room('201').work_items[2].acceptance], [['casework.no_overlap'], []])
eq('v2: a line that moves a wall marks the room shell-changed', [room('201').shell_changed, room('202').shell_changed], [false, true])
eq('v2: a later-stage kind is carried as a work item, not refused', room('202').work_items.map((w) => w.kind), ['surface.wall', 'mep.electrical'])
eq('v2: house and site are separate', [C.house.work_items.map((w) => [w.kind, w.room]), C.site.work_items.map((w) => [w.kind, w.room]), C.house.defaults_applied], [[['finish.material', 'HOUSE']], [['site.fence', 'HOUSE']], ['default:ceiling', 'default:fridge']])
eq('v2: opens keep their default and answer', [room('201').opens, C.house.opens], [[{ question: 'Pot filler?', default: null, blocking: false, answer: 'Yes' }], [{ question: 'Gutters?', default: 'Black', blocking: false, answer: null }]])
eq('v2: scan metadata is always present', [room('201').model_state, room('203').model_state], [{ casework: 4, scanned_at: '2026-11-10T20:00:00Z', bridge_build: 'f98f724' }, { scanned_at: null, bridge_build: null }])
eq('v2: vocabulary is marked draft; the context mark is not counted as a kind', C.vocabulary, { status: 'draft', kinds: KINDS.length - 1 })
eq('v2: work item ids are stable and unique', [/^wi-[0-9a-f]{8}$/.test(room('201').work_items[0].id), buildContractV2(base).contract.rooms[0].work_items[0].id === room('201').work_items[0].id, new Set([...C.rooms.flatMap((r) => r.work_items), ...C.house.work_items, ...C.site.work_items].map((w) => w.id)).size], [true, true, 7])
eq('v2: fingerprint matches, and changes with the content', [C.sha256_intent === contractSha(C), C.sha256_intent.length, buildContractV2({ ...base, version: 4 }).contract.sha256_intent === C.sha256_intent], [true, 64, false])
eq('v2: valid against the vocabulary', validateContractV2(C, KINDS), [])
eq('v2: validation catches a tampered contract', validateContractV2({ ...C, rooms: [{ ...C.rooms[0], role: 'other' }, ...C.rooms.slice(1)] }, KINDS).length, 2)
eq('v2: warnings do not stop it (no scan time on two rooms; no level and no sheet group anywhere)', [v2.warnings.length, v2.warnings.filter((w) => /No room carries a level|No room has a sheet group/.test(w)).length], [4, 2])
// level and sheet group (SPEC A71): additive, never required, never guessed
eq('v2: a room without a level or a sheet group is emitted with both empty', [room('201').level, room('201').sheet_group, 'level' in room('203'), 'sheet_group' in room('203')], [null, null, true, true])
{
  const withFields = buildContractV2({ ...base, rooms: [
    vRoom('r1', '201', 'Kitchen', { role: 'kitchen', needs_2d: true, level: ' Level  1.0 ', sheet_group: 'kitchen', model_state: { scanned_at: 's', level: 'Level 9' } }),
    vRoom('r2', '202', 'Bath 2', { role: 'bath', needs_2d: true, sheet_group: '', model_state: { scanned_at: 's', level: 'Level 2.0' } }),
    vRoom('r3', '203', 'Bedroom 2', { role: 'bedroom', needs_2d: false, model_state: { scanned_at: 's' } }),
    vRoom('rh', 'HOUSE', 'House-Level (global)'),
  ] })
  const R = (code) => withFields.contract.rooms.find((x) => x.section_code === code)
  eq('v2: the saved level wins over the scan; without one the scan level is used; neither = empty', [R('201').level, R('202').level, R('203').level], ['Level 1.0', 'Level 2.0', null])
  eq('v2: the sheet group is what a person saved; saved empty and never said are both empty in the contract', [R('201').sheet_group, R('202').sheet_group, R('203').sheet_group], ['kitchen', null, null])
  eq('v2: the rooms without a level or a say on the sheet group are named, one line each', withFields.warnings, ['Room 203 Bedroom 2: no level, so its floors and ceilings are compiled apart from the rooms that have one', 'Room 203 Bedroom 2: nobody has said which interior sheet it goes on, so no interior sheet is compiled for it'])
  eq('v2: valid with the two fields, and the fingerprint covers them', [validateContractV2(withFields.contract, KINDS), withFields.contract.sha256_intent === contractSha(withFields.contract), contractSha({ ...withFields.contract, rooms: withFields.contract.rooms.map((x) => ({ ...x, sheet_group: 'baths' })) }) === withFields.contract.sha256_intent], [[], true, false])
  eq('v2: a contract emitted before the fields existed is still valid', validateContractV2((() => { const old = { ...C, rooms: C.rooms.map((x) => { const y = { ...x }; delete y.level; delete y.sheet_group; return y }) }; old.sha256_intent = contractSha(old); return old })(), KINDS), [])
  eq('v2: a field that is not a name is caught', validateContractV2((() => { const bad = { ...C, rooms: [{ ...C.rooms[0], level: 2 }, ...C.rooms.slice(1)] }; bad.sha256_intent = contractSha(bad); return bad })(), KINDS), ['room 201: level must be a name or empty'])
}

// ---- MEP trade blocks (2026-12-08, Michael via Blueprint): electrical, plumbing and HVAC are
// never blackboxed inside house and never bundled together — one isolated single-trade worker
// per block, its own pinned trade pack. Room-level trade lines stay in their room. ----
{
  const withMep = buildContractV2({ ...base, decisions: [...base.decisions,
    vDec('me1', 'rh', 'MEP-E1 — A108.1 Electrical & lighting plan', 'One concise electrical sheet', 'mep.electrical'),
    vDec('mp1', 'rh', 'MEP-P1 — A109.2 Plumbing & gas rough-in', 'One concise plumbing sheet', 'mep.plumbing'),
    vDec('mm1', 'rh', 'MEP-M1 — A108.2 Mechanical / HVAC plan', 'One concise HVAC sheet', 'mep.hvac'),
  ] })
  const M = withMep.contract
  eq('mep: three trade blocks, one trade per worker, house keeps none', [M.mep.electrical.work_items.map((w) => w.kind), M.mep.plumbing.work_items.map((w) => w.kind), M.mep.hvac.work_items.map((w) => w.kind), M.house.work_items.map((w) => w.kind)], [['mep.electrical'], ['mep.plumbing'], ['mep.hvac'], ['finish.material']])
  eq('mep: room-level trade lines stay in their room (the room worker places it)', M.rooms.find((r) => r.section_code === '202').work_items.map((w) => w.kind), ['surface.wall', 'mep.electrical'])
  eq('mep: work item count includes the trades', withMep.work_items, 10)
  eq('mep: each trade carries its pinned pack, never another trade\'s', [M.mep.electrical.context_pack.map((p) => p.slug), M.mep.plumbing.context_pack.map((p) => p.slug), M.mep.hvac.context_pack.map((p) => p.slug)], [
    ['design-build-standard', 'd2-graphic-standard', 'detailed-2d-drawings', 'electrical-plan-standard', 'lighting-standard', 'page-a108-1', 'architectural-mep-coordination'],
    ['design-build-standard', 'd2-graphic-standard', 'detailed-2d-drawings', 'plumbing-plan-standard', 'page-a109-1', 'architectural-mep-coordination'],
    ['design-build-standard', 'd2-graphic-standard', 'detailed-2d-drawings', 'hvac-plan-standard', 'page-a110-1', 'architectural-mep-coordination'],
  ])
  eq('mep: valid against the vocabulary, and the fingerprint covers the blocks', [validateContractV2(M, KINDS), M.sha256_intent === contractSha(M), contractSha({ ...M, mep: { ...M.mep, hvac: { ...M.mep.hvac, work_items: [] } } }) === M.sha256_intent], [[], true, false])
  eq('mep: a contract emitted before the trade blocks existed is still valid', (() => { const old = { ...C }; delete old.mep; old.sha256_intent = contractSha(old); return validateContractV2(old, KINDS) })(), [])
  eq('mep: a trade block holding another trade\'s kind is caught', (() => { const bad = { ...M, mep: { ...M.mep, hvac: { ...M.mep.hvac, work_items: M.mep.electrical.work_items } } }; bad.sha256_intent = contractSha(bad); return validateContractV2(bad, KINDS).filter((e) => e.includes('does not belong')) })(), ['mep.hvac ' + M.mep.electrical.work_items[0].id + ': kind mep.electrical does not belong to this trade'])
  eq('mep: sheet tokens route to the trade cards', [cardsForSheetToken('A108.1'), cardsForSheetToken('A108.2'), cardsForSheetToken('A109.1'), cardsForSheetToken('A109.2'), cardsForSheetToken('A110'), cardsForSheetToken('A110.1'), cardsForSheetToken('A107.1')], [['electrical'], ['hvac'], ['plumbing'], ['plumbing'], ['hvac'], ['hvac'], ['interiors']])
  eq('mep: a trade line dirties only its own card; fixture plumbing stays with the room', [cardsForLine('mep.electrical', 'anything'), cardsForLine('mep.plumbing', 'x'), cardsForLine('mep.hvac', 'x'), cardsForLine('plumbing.sink', 'x')], [['electrical'], ['plumbing'], ['hvac'], ['interiors']])
  eq('mep: the board is 16 cards, trades between interiors and terminal', (() => { const b = orderCards(sheetCards({ twoStory: false, glassWall: false, balcony: false })); return [b.length, b.map((c) => c.key).slice(-6)] })(), [16, ['interiors', 'electrical', 'plumbing', 'hvac', 'generalNotes', 'cover']])
  eq('mep: mep keyword routing for sheet.* work text', [cardsForSheetWorkText('Electrical plan with switched lighting'), cardsForSheetWorkText('Plumbing and gas rough-in plan'), cardsForSheetWorkText('Mechanical HVAC plan with ducts')], [['electrical'], ['plumbing'], ['hvac']])
}
eq('sheet group: the proposal is the room role, in words; no role = no proposal', [suggestSheetGroup('primary-bath'), suggestSheetGroup('golf-room'), suggestSheetGroup('kitchen'), suggestSheetGroup(null), suggestSheetGroup('spa')], ['primary bath', 'game room', 'kitchen', null, null])

// anything missing is listed — never guessed, never dropped
v2 = buildContractV2({ ...base, rooms: [vRoom('r1', '201', 'Kitchen'), vRoom('r2', '202', 'Bath 2', { role: 'spa', needs_2d: true }), base.rooms[2], base.rooms[3]], decisions: [vDec('d1', 'r1', 'island', '84 x 42 island', null), vDec('d2', 'r1', 'counter', 'Marble', 'counter.slab'), vDec('d7', null, 'fencing', 'Only around the pool', null)], redlines: [{ id: 'n1', room_id: 'r1', note_type: 'beam', text: 'Beam, not a wall', source_ref: null, kind: null }] })
eq('v2: not built when anything is missing', v2.ok, false)
eq('v2: every gap is named', v2.errors, [
  'Room 201 Kitchen — decision "island: 84 x 42 island": no kind of work chosen',
  'Room 201 Kitchen — decision "counter: Marble": "counter.slab" is not in the list of kinds of work',
  'House-level — decision "fencing: Only around the pool": no kind of work chosen',
  'Room 201 Kitchen — redline note "Beam, not a wall": no kind of work chosen',
  'Room 201 Kitchen: no role chosen',
  'Room 201 Kitchen: nobody has said whether it gets 2D drawings',
  'Room 202 Bath 2: "spa" is not in the list of room roles',
])
eq('v2: no vocabulary -> refused outright', buildContractV2({ ...base, kinds: [] }).ok, false)
eq('v2: a kind that was turned off is not accepted', buildContractV2({ ...base, kinds: KINDS.map((k) => (k.kind === 'site.fence' ? { ...k, active: false } : k)) }).errors, ['House-level — decision "fencing: Only around the pool": "site.fence" is not in the list of kinds of work'])

// ---- numbers on a model check: a number with no value (null) is listed as waiting; flags, text and absent keys are not numbers ----
eq('check numbers: values and waiting ones are listed, by name; flags and text are not', ruleNumbers({ tolerance_in: 1, initial: true, clear_depth_in: null, note: 'x', bad: NaN }), [{ key: 'clear_depth_in', value: null, label: 'Clear depth', unit: 'in' }, { key: 'tolerance_in', value: 1, label: 'Tolerance', unit: 'in' }])
eq('check numbers: only the ones with no value are waiting', missingNumbers({ tolerance_in: 1, clear_depth_in: null }).map((n) => n.key), ['clear_depth_in'])
eq('check numbers: no params = nothing, nothing waiting', [ruleNumbers(null), missingNumbers(undefined), missingNumbers({})], [[], [], []])
// ---- a number on a model check may carry a note (params.<name>_source): where its value comes from, marked when nobody reviewed it ----
const NUM = { touch_tol_in: 0.5, touch_tol_in_source: UNREVIEWED + ': how close the top of one box is to the bottom of the other to count as standing on it.', footprint_overlap_min_pct: 50, tolerance_in: 1 }
eq('check numbers: the note of a number is not a number itself, and a share is shown in percent', ruleNumbers(NUM).map((n) => [n.key, n.value, n.label, n.unit]), [['footprint_overlap_min_pct', 50, 'Footprint overlap min', '%'], ['tolerance_in', 1, 'Tolerance', 'in'], ['touch_tol_in', 0.5, 'Touch tol', 'in']])
eq('check numbers: a number gives its note; a number without one, a blank note, a note that is not text and no params give null', [numberSource(NUM, 'touch_tol_in').startsWith(UNREVIEWED), numberSource(NUM, 'tolerance_in'), numberSource({ a_in: 1, a_in_source: '  ' }, 'a_in'), numberSource({ a_in: 1, a_in_source: { x: 'y' } }, 'a_in'), numberSource(null, 'a_in')], [true, null, null, null, null])
eq('check numbers: accepting the check says who adopted a number still marked as not reviewed, and keeps the marking', (() => { const a = adoptUnreviewed(NUM, 'mitch@x', '2026-11-12'); return [a.touch_tol_in, a.touch_tol_in_source.startsWith(UNREVIEWED), a.touch_tol_in_source.endsWith('mitch@x on 2026-11-12, without a change to this row.')] })(), [0.5, true, true])
eq('check numbers: a changed number says who changed it and from what, and still where its first value came from', changedTextSource(numberSource(NUM, 'touch_tol_in'), 'mitch@x', '2026-11-12', '0.5 in', '0.25 in'), 'Changed on this page by mitch@x on 2026-11-12, from "0.5 in" to "0.25 in". Source of the first value: ' + NUM.touch_tol_in_source)

// ---- the palette on a model check: one row per Department, each with its source; a number is never read as a colour ----
const PAL = { palette: { Kitchen: [252, 246, 214], Bedroom: [230, 217, 200] }, palette_source: { Kitchen: 'Graphic standard: doc, 2026-11-08.' }, initial: true }
eq('check palette: rows by Department, with the source of each; a row without one says so with null', rulePalette(PAL), [{ department: 'Bedroom', rgb: [230, 217, 200], source: null }, { department: 'Kitchen', rgb: [252, 246, 214], source: 'Graphic standard: doc, 2026-11-08.' }])
eq('check palette: no palette on the check = null, not an empty list', [rulePalette(null), rulePalette({}), rulePalette({ tolerance_in: 1 }), rulePalette({ palette: null }), rulePalette({ palette: [1, 2, 3] })], [null, null, null, null, null])
eq('check palette: a row that is not three whole numbers from 0 to 255 is not shown as a colour', rulePalette({ palette: { A: [1, 2], B: [1, 2, 256], C: [1.5, 2, 3], D: ['1', 2, 3], E: [0, 0, 0], F: [-1, 0, 0] } }).map((p) => p.department), ['E'])
eq('check palette: the palette and its notes are not numbers, so nothing waits for a value', [ruleNumbers(PAL), missingNumbers(PAL)], [[], []])
eq('check palette: a colour value is a whole number from 0 to 255', ['0', '255', ' 12 ', '256', '-1', '1.5', '', 'abc', '0012', '1e2'].map(colourChannel), [0, 255, 12, null, null, null, null, null, null, null])
const ch1 = changedPaletteSource('Graphic standard: doc, 2026-11-08.', 'mitch@x', '2026-11-12', [252, 246, 214], [250, 240, 200])
eq('check palette: a changed row says who, when, from what, and still names its first source', ch1, 'Changed on this page by mitch@x on 2026-11-12, from 252/246/214 to 250/240/200. Source of the first value: Graphic standard: doc, 2026-11-08.')
eq('check palette: a second change keeps the first source, not the chain', changedPaletteSource(ch1, 'michael@x', '2026-11-13', [250, 240, 200], [1, 2, 3]), 'Changed on this page by michael@x on 2026-11-13, from 250/240/200 to 1/2/3. Source of the first value: Graphic standard: doc, 2026-11-08.')
eq('check palette: a row that had no source says so', changedPaletteSource(null, 'm', '2026-11-12', [1, 1, 1], [2, 2, 2]), 'Changed on this page by m on 2026-11-12, from 1/1/1 to 2/2/2. Source of the first value: no source was recorded')
// ---- the texture folders on a model check: one row per folder, in the order of the check, each with its source ----
const FA = 'H:\\Shared drives\\Barnhaus\\Revit\\Revit\\Blueprint Families\\09_Patterns & Images'
const FB = 'H:\\Shared drives\\Barnhaus\\Revit\\Revit\\Library\\Patterns & Images'
const FOL = { texture_folders: [FB, FA], texture_folders_source: { [FA]: 'Runbook: doc, section 8 (b), 2026-11-08.' }, initial: true }
eq('check folders: rows in the order the check lists them, with the source of each; a row without one says so with null', ruleFolders(FOL), [{ folder: FB, source: null }, { folder: FA, source: 'Runbook: doc, section 8 (b), 2026-11-08.' }])
eq('check folders: no list on the check = null, not an empty list', [ruleFolders(null), ruleFolders({}), ruleFolders({ tolerance_in: 1 }), ruleFolders({ texture_folders: null }), ruleFolders({ texture_folders: { a: 1 } }), ruleFolders({ texture_folders: 'H:\\x' })], [null, null, null, null, null, null])
eq('check folders: an entry that is not text is not shown as a folder', ruleFolders({ texture_folders: [FA, 3, '', '  ', null, ['x']] }).map((f) => f.folder), [FA])
eq('check folders: the list and its notes are not numbers, so nothing waits for a value; they are not a palette either', [ruleNumbers(FOL), missingNumbers(FOL), rulePalette(FOL)], [[], [], null])
eq('check folders: a typed folder is a full Windows path, tidied', ['H:\\Shared drives\\Lib\\', ' h:/Shared drives/Lib ', 'H:\\\\a\\\\\\b', '\\\\server\\share\\Textures\\', 'C:\\Program Files (x86)\\Common Files\\Autodesk Shared\\Materials\\Textures'].map(folderPath), ['H:\\Shared drives\\Lib', 'h:\\Shared drives\\Lib', 'H:\\a\\b', '\\\\server\\share\\Textures', 'C:\\Program Files (x86)\\Common Files\\Autodesk Shared\\Materials\\Textures'])
eq('check folders: a relative path, a bare drive, a bare server, forbidden characters, blank and an over-long path are refused', ['Library\\Patterns', 'H:', 'H:\\', '\\\\server', 'H:\\a*b', 'H:\\a|b', 'H:\\a\\b:c', '', '   ', '..\\x', 'H:\\' + 'a'.repeat(300)].map(folderPath), [null, null, null, null, null, null, null, null, null, null, null])
eq('check folders: the same folder in another case or with other slashes is the same folder', [sameFolder(FA, FA.toUpperCase()), sameFolder(FA, FA.replace(/\\/g, '/') + '/'), sameFolder(FA, FB)], [true, true, false])
const fc1 = changedFolderSource('Runbook: doc, section 8 (b), 2026-11-08.', 'mitch@x', '2026-11-12', FA, 'H:\\New')
eq('check folders: a changed folder says who, when, from what, and still names its first source', fc1, 'Changed on this page by mitch@x on 2026-11-12, from ' + FA + ' to H:\\New. Source of the first value: Runbook: doc, section 8 (b), 2026-11-08.')
eq('check folders: a second change keeps the first source, not the chain', changedFolderSource(fc1, 'michael@x', '2026-11-13', 'H:\\New', 'H:\\Newer'), 'Changed on this page by michael@x on 2026-11-13, from H:\\New to H:\\Newer. Source of the first value: Runbook: doc, section 8 (b), 2026-11-08.')
eq('check folders: a folder added on the page says a person added it and that no standard names it', addedFolderSource('mitch@x', '2026-11-12'), 'Added on this page by mitch@x on 2026-11-12. No standard document names this folder: it is on the check on their word.')
// ---- the words on a model check (a text the checker looks for), with their source ----
const TXT = { note_text: 'CONCEPTUAL SITE PLAN ONLY', note_text_source: 'Graphic standard: doc, section A100.2, 2026-11-07.', initial: true }
eq('check words: the text a check carries, with its label and its source', ruleTexts(TXT), [{ key: 'note_text', value: 'CONCEPTUAL SITE PLAN ONLY', label: 'Note text', source: 'Graphic standard: doc, section A100.2, 2026-11-07.' }])
eq('check words: nothing that is not a text under a name ending in _text; a text without a source says so with null', [ruleTexts(null), ruleTexts({ tolerance_in: 1, note: 'x', note_text: '  ', other_text: 3 }), ruleTexts({ note_text: 'A' })], [[], [], [{ key: 'note_text', value: 'A', label: 'Note text', source: null }]])
eq('check words: the words and their note are not numbers, so nothing waits for a value; not a palette, folders or roles either', [ruleNumbers(TXT), missingNumbers(TXT), rulePalette(TXT), ruleFolders(TXT), ruleRoles(TXT)], [[], [], null, null, null])
eq('check words: typed words are tidied to single spaces; blank, over-long and control characters are refused', ['  CONCEPTUAL   SITE PLAN\n ONLY ', 'x', '', '   ', 'a'.repeat(201), 'a\u0007b'].map(checkText), ['CONCEPTUAL SITE PLAN ONLY', 'x', null, null, null, null])
const tc1 = changedTextSource(TXT.note_text_source, 'mitch@x', '2026-11-12', 'CONCEPTUAL SITE PLAN ONLY', 'CONCEPTUAL SITE PLAN')
eq('check words: changed words say who, when, from what, and still name their first source', tc1, 'Changed on this page by mitch@x on 2026-11-12, from "CONCEPTUAL SITE PLAN ONLY" to "CONCEPTUAL SITE PLAN". Source of the first value: Graphic standard: doc, section A100.2, 2026-11-07.')
eq('check words: a second change keeps the first source, not the chain', changedTextSource(tc1, 'michael@x', '2026-11-13', 'CONCEPTUAL SITE PLAN', 'CONCEPT'), 'Changed on this page by michael@x on 2026-11-13, from "CONCEPTUAL SITE PLAN" to "CONCEPT". Source of the first value: Graphic standard: doc, section A100.2, 2026-11-07.')
// ---- the material roles on a model check: one row per role, each with a note that keeps its marking ----
const RN = UNREVIEWED + '. From the standard, section 2, line 27.'
const ROL = { roles: { Hardware: { parameters: ['Handle Material'], material: 'Metal - Black Matte', accents: [] }, 'Casework wood': { parameters: ['Cabinet Material', 'Door/Drawer Material'], material: 'Cabinets', accents: ['Cabinets - Navy'] } }, roles_source: { 'Casework wood': RN }, initial: true }
eq('check roles: one row per role in name order, with the source of each; a row without one says so with null', ruleRoles(ROL), [{ role: 'Casework wood', parameters: ['Cabinet Material', 'Door/Drawer Material'], material: 'Cabinets', accents: ['Cabinets - Navy'], source: RN }, { role: 'Hardware', parameters: ['Handle Material'], material: 'Metal - Black Matte', accents: [], source: null }])
eq('check roles: no roles on the check = null, not an empty list', [ruleRoles(null), ruleRoles({}), ruleRoles({ roles: null }), ruleRoles({ roles: ['a'] }), ruleRoles({ roles: 'x' })], [null, null, null, null, null])
eq('check roles: a role the checker could not read is not shown as a row', ruleRoles({ roles: { A: { parameters: [], material: 'M' }, B: { parameters: ['P'], material: '' }, C: { parameters: ['P'], material: 'M', accents: [3] }, D: 'x', E: { parameters: ['P'], material: 'M' } } }).map((x) => x.role), ['E'])
eq('check roles: the roles and their notes are not numbers, so nothing waits for a value; not a palette, folders or words either', [ruleNumbers(ROL), missingNumbers(ROL), rulePalette(ROL), ruleFolders(ROL), ruleTexts(ROL)], [[], [], null, null, []])
eq('check roles: a typed name is tidied; blank, a comma, over-long and control characters are refused', ['  Metal -  Black Matte ', 'Door/Drawer Material', '', '  ', 'a, b', 'a'.repeat(121), 'a\nb'].map(roleName), ['Metal - Black Matte', 'Door/Drawer Material', null, null, null, null, null])
eq('check roles: typed names separated by commas, each once, in order; blank = none; an unreadable name refuses the list', [roleNames('Cabinet Material,  Door/Drawer Material , Cabinet Material,'), roleNames(''), roleNames(' , '), roleNames('a, ' + 'b'.repeat(121)), roleNames('a\tb')], [['Cabinet Material', 'Door/Drawer Material'], [], [], null, null])
const rc1 = changedRoleSource(RN, 'mitch@x', '2026-11-12', ['material from "Cabinets" to "Cabinets - White Oak"', 'accents from Cabinets - Navy to none'])
eq('check roles: a changed role says who, when and what, and its first source keeps its marking', rc1, 'Changed on this page by mitch@x on 2026-11-12: material from "Cabinets" to "Cabinets - White Oak"; accents from Cabinets - Navy to none. Source of the first value: ' + RN)
eq('check roles: a second change keeps the first source, not the chain', changedRoleSource(rc1, 'michael@x', '2026-11-13', ['material from "Cabinets - White Oak" to "Oak"']), 'Changed on this page by michael@x on 2026-11-13: material from "Cabinets - White Oak" to "Oak". Source of the first value: ' + RN)
eq('check roles: a row nobody reviewed, accepted as shown, keeps its marking and says who adopted it; once only', [adoptedRoleSource(RN, 'mitch@x', '2026-11-12'), adoptedRoleSource(adoptedRoleSource(RN, 'mitch@x', '2026-11-12'), 'michael@x', '2026-11-13')], [RN + ' Accepted as shown by mitch@x on 2026-11-12, without a change to this row.', RN + ' Accepted as shown by mitch@x on 2026-11-12, without a change to this row.'])
eq('check roles: a row a person changed, or one that comes from a standard, is not rewritten by an acceptance', [adoptedRoleSource(rc1, 'mitch@x', '2026-11-12'), adoptedRoleSource('Standard: section 2, line 29.', 'mitch@x', '2026-11-12')], [rc1, 'Standard: section 2, line 29.'])
eq('check roles: an acceptance writes the adoption onto the marked rows only, and nothing when there is none', [adoptRoles({ ...ROL, roles_source: { 'Casework wood': RN, Hardware: rc1 } }, 'mitch@x', '2026-11-12').roles_source, adoptRoles({ ...ROL, roles_source: { Hardware: rc1 } }, 'mitch@x', '2026-11-12'), adoptRoles(TXT, 'm', 'd'), adoptRoles(null, 'm', 'd')], [{ 'Casework wood': RN + ' Accepted as shown by mitch@x on 2026-11-12, without a change to this row.', Hardware: rc1 }, null, null, null])
// ---- a list of texts on a model check (the sheet list, the tag families): one row per entry, in the order of the check ----
const LN = UNREVIEWED + '. From the graphic standard, section Sheet index. The * is my reading.'
const LST = { sheet_list: ['A100', 'A107.*', 'A100.3?'], sheet_list_source: { A100: 'Graphic standard: doc, section Sheet index, 2026-11-07.', 'A107.*': LN }, initial: true }
eq('check lists: the rows of a list in the order the check lists them, with the source of each; a row without one says so with null', ruleLists(LST).map((l) => [l.key, l.spec.one, l.rows]), [['sheet_list', 'sheet', [{ value: 'A100', source: 'Graphic standard: doc, section Sheet index, 2026-11-07.' }, { value: 'A107.*', source: LN }, { value: 'A100.3?', source: null }]]])
eq('check lists: only a list under a name the app knows is shown; the texture folders keep their own rows', [ruleLists(null), ruleLists({}), ruleLists({ sheet_list: null }), ruleLists({ sheet_list: 'A100' }), ruleLists({ other_list: ['a'] }), ruleLists(FOL), ruleLists({ tag_families: ['Door Tag - Text Only', 3, '', null] }).map((l) => [l.key, l.rows.map((x) => x.value)])], [[], [], [], [], [], [], [['tag_families', ['Door Tag - Text Only']]]])
eq('check lists: the list and its notes are not numbers, so nothing waits for a value; not a palette, folders, words or roles either', [ruleNumbers(LST), missingNumbers(LST), rulePalette(LST), ruleFolders(LST), ruleTexts(LST), ruleRoles(LST)], [[], [], null, null, [], null])
eq('check lists: a typed sheet entry is a sheet number, with * and then ? at the end at most', ['A100', '  a107.*  ', 'A100.3?', 'A106.3*?', 'A107.5   B', 'A107.* ?'].map((x) => listEntry('sheet_list', x)), ['A100', 'a107.*', 'A100.3?', 'A106.3*?', 'A107.5 B', 'A107.* ?'])
eq('check lists: blank, a bare * or ?, a * or ? inside, ? before *, over-long and control characters are refused; so is a list the app does not know', [...['', '   ', '*', '?', '*?', 'A1*7', 'A10?.1', 'A100?*', 'A'.repeat(41), 'A\u0007100'].map((x) => listEntry('sheet_list', x)), listEntry('other_list', 'A100'), listEntry('texture_folders', 'H:\\x')], [null, null, null, null, null, null, null, null, null, null, null, null])
eq('check lists: a typed tag family is its name, tidied; a * or a ? is part of a name there; blank and over-long are refused', ['  Door Tag -  Text Only ', 'Tag (new)?', '', 'a'.repeat(121)].map((x) => listEntry('tag_families', x)), ['Door Tag - Text Only', 'Tag (new)?', null, null])
const CN = { counter_names: ['counter top', 'countertop'], counter_names_source: { 'counter top': LN }, touch_tol_in: 0.5 }
eq('check lists: the countertop names of a check are a list the app knows, with the source of each word', ruleLists(CN).map((l) => [l.key, l.spec.one, l.rows]), [['counter_names', 'name', [{ value: 'counter top', source: LN }, { value: 'countertop', source: null }]]])
eq('check lists: a typed countertop name is a word or a few, tidied; one letter, blank and over-long are refused', ['  Vanity   Top ', 'slab 1 1/2"', 'x', '', 'a'.repeat(61)].map((x) => listEntry('counter_names', x)), ['Vanity Top', 'slab 1 1/2"', null, null, null])
const WL = { exterior_finish_words: ['pbr', 'siding'], exterior_finish_words_source: { pbr: LN }, outside_departments: ['Outdoor', 'Carport'], outside_departments_source: { Carport: LN }, probe_offset_in: 6 }
eq('check lists: the exterior finish words and the outside Departments of a check are lists the app knows, each row with its source', ruleLists(WL).map((l) => [l.key, l.spec.one, l.rows]), [['exterior_finish_words', 'word', [{ value: 'pbr', source: LN }, { value: 'siding', source: null }]], ['outside_departments', 'Department', [{ value: 'Outdoor', source: null }, { value: 'Carport', source: LN }]]])
eq('check lists: a typed exterior finish word is a word or a few, tidied, at least two characters; a Department may be one character; blank and over-long are refused', [...['  Metal   Siding ', 'x', '', 'a'.repeat(61)].map((x) => listEntry('exterior_finish_words', x)), ...['  Outdoor ', 'A', '', 'a'.repeat(61)].map((x) => listEntry('outside_departments', x))], ['Metal Siding', null, null, null, 'Outdoor', 'A', null, null])
const HL = { eave_words: ['EAVE', 'EAVES'], eave_words_source: { EAVE: LN }, grade_words: ['GRADE'], grade_words_source: { GRADE: LN } }
eq('check lists: the eave words and the grade words of a check are lists the app knows, each row with its source', ruleLists(HL).map((l) => [l.key, l.spec.one, l.rows]), [['eave_words', 'word', [{ value: 'EAVE', source: LN }, { value: 'EAVES', source: null }]], ['grade_words', 'word', [{ value: 'GRADE', source: LN }]]])
eq('check lists: a typed eave or grade word is a word or a few, tidied, at least two characters; blank and over-long are refused', [...['  Eave ', 'E', '', 'a'.repeat(41)].map((x) => listEntry('eave_words', x)), ...[' fin.   grade ', 'G', '', 'a'.repeat(41)].map((x) => listEntry('grade_words', x))], ['Eave', null, null, null, 'fin. grade', null, null, null])
const SL = { riser_words: ['RISERS', 'RISER'], riser_words_source: { RISERS: LN }, tread_words: ['TREADS', 'TREAD'], tread_words_source: { TREAD: LN } }
eq('check lists: the riser words and the tread words of a check are lists the app knows, each row with its source', ruleLists(SL).map((l) => [l.key, l.spec.one, l.rows]), [['riser_words', 'word', [{ value: 'RISERS', source: LN }, { value: 'RISER', source: null }]], ['tread_words', 'word', [{ value: 'TREADS', source: null }, { value: 'TREAD', source: LN }]]])
eq('check lists: a typed riser or tread word is a word or a few, tidied, at least two characters; blank and over-long are refused', [...['  Risers ', 'R', '', 'a'.repeat(41)].map((x) => listEntry('riser_words', x)), ...[' going   up ', 'T', '', 'a'.repeat(41)].map((x) => listEntry('tread_words', x))], ['Risers', null, null, null, 'going up', null, null, null])
eq('check lists: the same entry in another case or with other spacing is the same entry, as the checker reads it', [sameEntry('A107.5 B', ' a107.5   b '), sameEntry('Door Tag - Text Only', 'DOOR TAG - TEXT ONLY'), sameEntry('A100.3', 'A100.3?'), sameEntry('A100', 'A100.1')], [true, true, false, false])
eq('check lists: an entry added on the page says a person added it and that no standard names it', addedEntrySource('mitch@x', '2026-11-12', 'sheet'), 'Added on this page by mitch@x on 2026-11-12. No standard document names this sheet: it is on the check on their word.')
const lc1 = changedTextSource(LN, 'mitch@x', '2026-11-12', 'A107.*', 'A107.1*')
eq('check lists: a changed entry says who, when and from what, and its first source keeps its marking', lc1, 'Changed on this page by mitch@x on 2026-11-12, from "A107.*" to "A107.1*". Source of the first value: ' + LN)
// ---- an acceptance, for every kind of note: the marking of a row nobody changed is kept and says who adopted it ----
const AD = ' Accepted as shown by mitch@x on 2026-11-12, without a change to this row.'
eq('adoption: an acceptance writes onto the marked rows of a list only; a stated row and a changed row are left as they were', adoptUnreviewed({ ...LST, sheet_list_source: { A100: LST.sheet_list_source.A100, 'A107.*': LN, 'A100.3?': lc1 } }, 'mitch@x', '2026-11-12'), { ...LST, sheet_list_source: { A100: LST.sheet_list_source.A100, 'A107.*': LN + AD, 'A100.3?': lc1 } })
eq('adoption: the roles are adopted as before, and marked words too; every other value of the check is untouched', [adoptUnreviewed({ ...ROL, roles_source: { 'Casework wood': RN, Hardware: rc1 } }, 'mitch@x', '2026-11-12'), adoptUnreviewed({ note_text: 'X', note_text_source: UNREVIEWED + '. Mine.', tolerance_in: 1 }, 'mitch@x', '2026-11-12')], [{ ...ROL, roles_source: { 'Casework wood': RN + AD, Hardware: rc1 } }, { note_text: 'X', note_text_source: UNREVIEWED + '. Mine.' + AD, tolerance_in: 1 }])
eq('adoption: nothing marked, nothing to write; a second acceptance does not adopt twice', [adoptUnreviewed(TXT, 'm', 'd'), adoptUnreviewed(FOL, 'm', 'd'), adoptUnreviewed(PAL, 'm', 'd'), adoptUnreviewed(null, 'm', 'd'), adoptUnreviewed({}, 'm', 'd'), adoptUnreviewed(adoptUnreviewed(LST, 'mitch@x', '2026-11-12'), 'michael@x', '2026-11-13')], [null, null, null, null, null, null])
// ---- emit-same: would a press of Lock & Emit write anything new? (flag 52) ----
const E1 = { project: { name: 'S', client: null, emitted_version: 3, emitted_at: '2026-11-12T01:00:00Z' }, rooms: [{ section_code: '101', name: 'Kitchen', review_state: 'confirmed', area_sf: null, model_state: { doors: 2 }, decisions: [{ topic: 'island', value: '84 x 42', source: 'transcript', source_ref: null, meeting_date: null, superseded_by: [] }], open_questions: [], redline_notes: [], images: [] }], unassigned_images: 0, parked_images: 1 }
const E1next = { ...E1, project: { ...E1.project, emitted_version: 4, emitted_at: '2026-11-12T02:00:00Z' } }
const E2 = { schema: 'intent-contract/2.1', project: { name: 'S', slug: 's', doc: null, client: null }, version: 3, emitted_at: '2026-11-12T01:00:00Z', sha256_intent: 'aaa', vocabulary: { status: 'draft', kinds: 35 }, rooms: [{ section_code: '101', role: 'kitchen', work_items: [{ id: 'wi-1', kind: 'casework.place' }] }], house: { work_items: [], context: [], opens: [], defaults_applied: [] }, site: { work_items: [] } }
const E2next = { ...E2, version: 4, emitted_at: '2026-11-12T02:00:00Z', sha256_intent: 'bbb' }
const EROW = { version: 3, emitted_at: '2026-11-12T01:00:00Z', intent_json: E1, intent_v2_json: E2, v2_errors: null }
const flip = (v) => Array.isArray(v) ? v.map(flip) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, flip(v[k])])) : v
const withRoom = (c, patch) => ({ ...c, rooms: [{ ...c.rooms[0], ...patch }] })
eq('emit-same: the same content built again is the same, whatever its version, time and fingerprint', sameAsEmitted(EROW, E1next, E2next, null), true)
eq('emit-same: the order of the keys in the stored row does not matter, nor a value that is undefined', sameAsEmitted({ ...EROW, intent_json: flip(E1), intent_v2_json: flip(E2) }, { ...E1next, extra: undefined }, E2next, null), true)
eq('emit-same: a changed decision, a new room, a parked picture, another project name: each is a change', [sameAsEmitted(EROW, withRoom(E1next, { decisions: [{ ...E1.rooms[0].decisions[0], value: '96 x 42' }] }), E2next, null), sameAsEmitted(EROW, { ...E1next, rooms: [...E1.rooms, { ...E1.rooms[0], section_code: '102' }] }, E2next, null), sameAsEmitted(EROW, { ...E1next, parked_images: 2 }, E2next, null), sameAsEmitted(EROW, { ...E1next, project: { ...E1next.project, name: 'T' } }, E2next, null)], [false, false, false, false])
eq('emit-same: the order of the rooms and of a list counts (a list is not sorted)', sameAsEmitted({ ...EROW, intent_json: { ...E1, rooms: [E1.rooms[0], { ...E1.rooms[0], section_code: '102' }] } }, { ...E1next, rooms: [{ ...E1.rooms[0], section_code: '102' }, E1.rooms[0]] }, E2next, null), false)
eq('emit-same: a change in the typed half alone is a change (a role, a kind of work)', [sameAsEmitted(EROW, E1next, withRoom(E2next, { role: 'pantry' }), null), sameAsEmitted(EROW, E1next, withRoom(E2next, { work_items: [{ id: 'wi-1', kind: 'casework.counter' }] }), null)], [false, false])
eq('emit-same: no typed contract both times: the same gaps are the same, other gaps are a change, a typed contract now is a change', [sameAsEmitted({ ...EROW, intent_v2_json: null, v2_errors: ['Room 101 Kitchen: no role chosen'] }, E1next, null, ['Room 101 Kitchen: no role chosen']), sameAsEmitted({ ...EROW, intent_v2_json: null, v2_errors: ['Room 101 Kitchen: no role chosen'] }, E1next, null, ['Room 102 Bath: no role chosen']), sameAsEmitted({ ...EROW, intent_v2_json: null, v2_errors: ['Room 101 Kitchen: no role chosen'] }, E1next, E2next, null), sameAsEmitted(EROW, E1next, null, ['x'])], [true, false, false, false])
eq('emit-same: no emission, an empty one, or one that holds no contract is never the same', [sameAsEmitted(null, E1next, E2next, null), sameAsEmitted(undefined, E1next, E2next, null), sameAsEmitted({ version: 1, intent_json: {} }, {}, null, null), sameAsEmitted({ version: 1, intent_json: null }, null, null, null)], [false, false, false, false])
eq('emit-same: only the version and the time are left out of the contract, only version, time and fingerprint out of the typed one', [contentOfV1(E1) === contentOfV1(E1next), contentOfV1(E1).includes('emitted_'), contentOfV1(E1).includes('"name":"S"'), contentOfV2(E2, null) === contentOfV2(E2next, null), /version|emitted_at|sha256_intent/.test(contentOfV2(E2, null)), contentOfV2(E2, null).includes('intent-contract/2.1')], [true, false, true, true, false, true])
eq('emit-same: the inputs are not changed by the comparison', [E1next.project.emitted_version, E2next.sha256_intent, EROW.intent_json.project.emitted_at], [4, 'bbb', '2026-11-12T01:00:00Z'])
eq('emit-same, two presses at once: the other press wrote the contract and not yet the typed half = the same; other content = not', [sameAsBeingWritten({ version: 4, intent_json: E1next, intent_v2_json: null, v2_errors: null }, E1next, E2next, null), sameAsBeingWritten({ version: 4, intent_json: E1next, intent_v2_json: E2next, v2_errors: null }, E1next, E2next, null), sameAsBeingWritten({ version: 4, intent_json: { ...E1next, parked_images: 5 }, intent_v2_json: null, v2_errors: null }, E1next, E2next, null), sameAsBeingWritten({ version: 4, intent_json: E1next, intent_v2_json: withRoom(E2next, { role: 'pantry' }), v2_errors: null }, E1next, E2next, null), sameAsBeingWritten(null, E1next, E2next, null)], [true, true, false, false, false])

// ---- inspiration pictures feed the 2D drawings (spec A97) ----
eq('inspo: layout details are short texts, one line each, no doubles, no closing full stop, at most ' + LAYOUT_DETAILS_MAX,
  [tidyLayoutDetails([' Island with  seating on one side. ', 'island with seating on one side', 7, null, '', 'Range on the back wall;', ...Array.from({ length: 10 }, (_, i) => 'detail ' + i)]).slice(0, 3), tidyLayoutDetails(Array.from({ length: 12 }, (_, i) => 'd' + i)).length, tidyLayoutDetails('island'), tidyLayoutDetails(null), tidyLayoutDetails(['x'.repeat(200)])[0].length],
  [['Island with seating on one side', 'Range on the back wall', 'detail 0'], LAYOUT_DETAILS_MAX, [], [], LAYOUT_DETAIL_CHARS])
const ANS = 'thinking...\n{"description": "Walnut island under a black hood", "tags": ["walnut", "black"], "palette": ["#222222"], "suggested_room": "Kitchen", "layout_details": ["island with seating on one side", "range on the back wall", 3]}'
eq('inspo: the model answer is read with its layout details; an answer written before they existed gives an empty list; no JSON gives nothing',
  [parseAnalysis(ANS), parseAnalysis('{"description": "d", "tags": [], "palette": [], "suggested_room": "Bath"}').layout_details, parseAnalysis('no json here'), parseAnalysis('{bad'), parseAnalysis('[1]')],
  [{ description: 'Walnut island under a black hood', tags: ['walnut', 'black'], palette: ['#222222'], suggested_room: 'Kitchen', layout_details: ['island with seating on one side', 'range on the back wall'] }, [], null, null, null])
eq('inspo: the prompt asks for layout details a plan can show, and rules out colours and materials', [ANALYSIS_PROMPT.includes('"layout_details"'), ANALYSIS_PROMPT.includes('FLOOR PLAN'), ANALYSIS_PROMPT.includes('No colours, no materials')], [true, true, true])
eq('inspo: reading a picture again keeps the tags that were there and adds the new ones once', mergeTags(['mine', 'walnut', 'color:#222222'], { tags: ['walnut', 'oak'], palette: ['#222222', '#ffffff'] }), ['mine', 'walnut', 'color:#222222', 'oak', 'color:#ffffff'])
const GEO = { elements: [], meta: { inspo: { pictures: [{ storage_path: 'p/a.jpg', details: 2 }], used: [{ picture: 'p/a.jpg', detail: 'island with seating on one side', element: 'isl', source: 'app' }, { picture: 'p/b.jpg', detail: 'pantry beside the fridge', source: 'blueprint' }, { detail: '' }, 'x'], not_used: [{ picture: 'p/a.jpg', detail: 'range on the back wall', reason: 'the typed decision puts the range on the island' }, { picture: null, detail: 'tub under the window' }] } } }
const USE = inspoUse(GEO)
eq('inspo: what a drawing says it did with the pictures is read from its meta; entries without a detail are dropped; a missing reason is said',
  [USE.said, USE.used, USE.not_used],
  [true, [{ picture: 'p/a.jpg', detail: 'island with seating on one side', element: 'isl', source: 'app' }, { picture: 'p/b.jpg', detail: 'pantry beside the fridge', element: null, source: 'blueprint' }],
    [{ picture: 'p/a.jpg', detail: 'range on the back wall', reason: 'the typed decision puts the range on the island' }, { picture: null, detail: 'tub under the window', reason: 'no reason given' }]])
eq('inspo: a drawing made before pictures fed the drawings says nothing, and that is not an empty list', [inspoUse({ elements: [] }), inspoUse(null), inspoUse({ meta: { inspo: null } }), inspoUse({ meta: { inspo: [] } }).said], [{ said: false, used: [], not_used: [] }, { said: false, used: [], not_used: [] }, { said: false, used: [], not_used: [] }, false])
eq('inspo: one detail of one picture as the drawing treated it: used, not used with the reason, or not mentioned; an entry that names no picture covers any; another picture does not',
  [detailState(USE, 'p/a.jpg', 'Island with seating  on one side'), detailState(USE, 'p/a.jpg', 'range on the back wall'), detailState(USE, 'p/a.jpg', 'double vanity'), detailState(USE, 'p/z.jpg', 'tub under the window').state, detailState(USE, 'p/z.jpg', 'island with seating on one side').state],
  [{ state: 'used', reason: null }, { state: 'not_used', reason: 'the typed decision puts the range on the island' }, { state: 'unsaid', reason: null }, 'not_used', 'unsaid'])
{
  const withDetails = buildContractV2({ ...base, images: [{ room_id: 'r1', storage_path: 'p/a.jpg', notes: 'hood', tags: ['walnut'], layout_details: [' island with seating on one side. ', 3, 'island with seating on one side'] }, { room_id: 'r1', storage_path: 'p/b.jpg', notes: null, tags: null }, { room_id: null, storage_path: 'p/parked.jpg', notes: null, tags: [] }] })
  const plain = buildContractV2(base)
  eq('v2 inspo: a room\'s pictures carry notes, tags and layout details; a picture never read has an empty list; a picture on no room is not in the contract',
    [withDetails.ok && withDetails.contract.rooms.find((r) => r.section_code === '201').inspo, plain.ok && plain.contract.rooms.find((r) => r.section_code === '201').inspo],
    [[{ storage_path: 'p/a.jpg', notes: 'hood', tags: ['walnut'], layout_details: ['island with seating on one side'] }, { storage_path: 'p/b.jpg', notes: null, tags: [], layout_details: [] }], [{ storage_path: 'p/a.jpg', notes: 'hood', tags: [], layout_details: [] }]])
  eq('v2 inspo: the details are part of the fingerprint, and a typed contract with them is valid', [withDetails.contract.sha256_intent !== plain.contract.sha256_intent, validateContractV2(withDetails.contract, KINDS), validateContractV2(plain.contract, KINDS)], [true, [], []])
  const old = JSON.parse(JSON.stringify(plain.contract)); for (const r of old.rooms) for (const p of r.inspo) delete p.layout_details
  const bad = JSON.parse(JSON.stringify(withDetails.contract)); bad.rooms.find((r) => r.section_code === '201').inspo[0].layout_details = ['ok', 4]
  eq('v2 inspo: a contract emitted before the details existed is still valid; details that are not texts are not', [validateContractV2({ ...old, sha256_intent: contractSha(old) }, KINDS), validateContractV2({ ...bad, sha256_intent: contractSha(bad) }, KINDS)], [[], ['room 201: layout_details of a picture must be a list of texts']])
}

// ---- worker context packs + model pin (2026-12-02, Phase 1 of the card-by-card build) ----
{
  const built = buildContractV2(base)
  const kitchen = built.ok && built.contract.rooms.find((r) => r.section_code === '201')
  const bedroom = built.ok && built.contract.rooms.find((r) => r.section_code === '203')
  eq('pack: a kitchen carries its room file plus the project standards; a bedroom carries the project standards only',
    [kitchen.context_pack?.map((p) => p.slug), bedroom.context_pack?.map((p) => p.slug)],
    [['room-kitchens', 'design-build-standard', 'd2-graphic-standard', 'detailed-2d-drawings'], ['design-build-standard', 'd2-graphic-standard', 'detailed-2d-drawings']])
  eq('pack: the house worker carries the project standards, the playbook and the library; the model is pinned on the contract',
    [built.contract.house.context_pack?.map((p) => p.slug), built.contract.worker_model],
    [['design-build-standard', 'd2-graphic-standard', 'detailed-2d-drawings', 'd2-playbook', 'component-library', 'library-index'], 'anthropic/claude-opus-5-6'])
  const pinned = buildContractV2({ ...base, standards: [{ slug: 'room-kitchens', title: 'Room file: Kitchens', version: 6 }] })
  eq('pack: version pins and titles attach when the live standards rows are passed',
    pinned.contract.rooms.find((r) => r.section_code === '201').context_pack.find((p) => p.slug === 'room-kitchens'),
    { slug: 'room-kitchens', title: 'Room file: Kitchens', version: 6 })
  const old = JSON.parse(JSON.stringify(built.contract))
  for (const r of old.rooms) delete r.context_pack
  delete old.worker_model
  delete old.house.context_pack
  const bad = JSON.parse(JSON.stringify(built.contract))
  bad.rooms[0].context_pack = [{ title: 'no slug' }]
  eq('pack: a contract from before packs existed is still valid; an entry without a slug is not',
    [validateContractV2({ ...old, sha256_intent: contractSha(old) }, KINDS), validateContractV2({ ...bad, sha256_intent: contractSha(bad) }, KINDS)],
    [[], ['room 201: every context_pack entry must carry a slug']])
}

// ---- sheet cards (2026-12-02, round 2): the non-interior half as cards, real deps ----
{
  const base = sheetCards({ twoStory: false, glassWall: false, balcony: false })
  eq('cards: the board has the sixteen families (specs anchor + 3 MEP trades), core sheets only',
    [base.length, base.find((c) => c.key === 'plans').sheets, base.find((c) => c.key === 'buildSpecs').deps, base.find((c) => c.key === 'cover').track, base.find((c) => c.key === 'generalNotes').track, base.find((c) => c.key === 'interiors').track, base.find((c) => c.key === 'electrical').track, base.find((c) => c.key === 'plumbing').sheets, base.find((c) => c.key === 'hvac').sheets],
    [16, ['A101.1'], ['plans', 'dimensions'], 'terminal', 'terminal', 'interiors', 'mep', ['A109.1', 'A109.2'], ['A110', 'A108.2']])
  eq('cards: dependencies are real, not positional (Tony FLAG A)',
    [base.find((c) => c.key === 'materials').deps, base.find((c) => c.key === 'energy').deps, base.find((c) => c.key === 'sections').deps, base.find((c) => c.key === 'elevations').deps, base.find((c) => c.key === 'interiors').deps],
    [['elevations'], ['details'], ['elevations'], ['buildSpecs'], ['plans', 'dimensions']])
  const two = sheetCards({ twoStory: true, glassWall: true, balcony: true })
  eq('cards: conditional sheets attach to their cards (2-story, glass wall, balcony)',
    [two.find((c) => c.key === 'plans').sheets, two.find((c) => c.key === 'dimensions').sheets, two.find((c) => c.key === 'elevations').sheets, two.find((c) => c.key === 'details').sheets],
    [['A101.1', 'A101.2'], ['A102.1', 'A102.2'], ['A104', 'A105', 'A106.2'], ['A106.3', 'A106.6', 'A106.7', 'A106.8', 'A106.7 (balcony)']])
  const ordered = orderCards(base)
  eq('cards: main chain first, interiors parallel, MEP trades, terminal pair last',
    [ordered[0].key, ordered[4].key, ordered[9].key, ordered[10].key, ordered[11].key, ordered[12].key, ordered[13].key, ordered[14].key, ordered[15].key],
    ['plans', 'buildSpecs', 'energy', 'interiors', 'electrical', 'plumbing', 'hvac', 'generalNotes', 'cover'])
  eq('cards: facts derive from levels and intent lines',
    deriveSheetFacts({ roomLevels: ['Level 1.0', 'Level 2.0', null], intentLines: ['window wall at the great room', '2nd floor balcony off the master'] }),
    { twoStory: true, glassWall: true, balcony: true })
}

// ---- build specs (round 3): the anchor block compiles from structured rows only ----
{
  const withSpecs = buildContractV2({ ...base, decisions: [...base.decisions,
    vDec('d8', 'rh', 'specs.state', 'TX', 'context', { source: 'manual', source_ref: null }),
    vDec('d9', 'rh', 'specs.climate-zone', 'IECC CZ 2A', 'context', { source: 'manual', source_ref: null }),
    vDec('d10', 'rh', 'specs.confirmed', 'Confirmed - the compiled spec block is the build basis.', 'context', { source: 'manual', source_ref: null })] })
  eq('specs: the anchor block compiles from structured rows with provenance, and stays valid',
    [withSpecs.ok && withSpecs.contract.house.build_specs.fields, withSpecs.contract.house.build_specs.confirmed, withSpecs.contract.house.build_specs.standards, validateContractV2(withSpecs.contract, KINDS).length],
    [{ state: 'TX', 'climate-zone': 'IECC CZ 2A' }, true, ['design-build-standard', 'd2-graphic-standard', 'detailed-2d-drawings'], 0])
  const plain = buildContractV2(base)
  eq('specs: a contract with no specs rows carries an empty unconfirmed block (the runner hard-stops on it)',
    [plain.contract.house.build_specs.fields, plain.contract.house.build_specs.confirmed, validateContractV2(plain.contract, KINDS).length],
    [{}, false, 0])
  const old = JSON.parse(JSON.stringify(plain.contract))
  delete old.house.build_specs
  const bad = JSON.parse(JSON.stringify(withSpecs.contract)); bad.house.build_specs.fields = { '': 'empty key' }
  eq('specs: a contract from before the block existed is still valid; an empty field key is not',
    [validateContractV2({ ...old, sha256_intent: contractSha(old) }, KINDS).length, validateContractV2({ ...bad, sha256_intent: contractSha(bad) }, KINDS).length],
    [0, ['house.build_specs.fields entries must be non-empty texts']].length === 2 ? [0, 1] : [0, 1])
}

// ---- change orders (round 3, item 2): itemized per-entity card impact ----
{
  const last = { rooms: [{ section_code: '201', role: 'kitchen', needs_2d: true, level: 'Level 1', sheet_group: 'Kitchen', work_items: [{ kind: 'casework.place', summary: 'island: 84 x 42 island' }], context: [] }], house: { work_items: [], context: [], build_specs: { fields: { state: 'TX' }, confirmed: true } } }
  const mkRooms = (over = {}) => [{ section_code: '201', name: 'Kitchen', role: 'kitchen', needs_2d: true, level: 'Level 1', sheet_group: 'Kitchen', shell_changed: false, lines: [{ text: 'island: 84 x 42 island', kind: 'casework.place' }], ...over }]
  const specs = { fields: { state: 'TX' }, confirmed: true }
  eq('drift: an unchanged project marks nothing stale',
    [...deriveCardImpact({ last, rooms: mkRooms(), houseLines: [], specs }).keys()], [])
  eq('drift: a changed room line dirties interiors only (casework change)',
    [...deriveCardImpact({ last, rooms: mkRooms({ lines: [{ text: 'island: 96 x 42 island', kind: 'casework.place' }] }), houseLines: [], specs }).keys()],
    ['interiors'])
  eq('drift: a shell change dirties the whole D2 chain (plans, dims, elevations, sections, details + interiors)',
    [...deriveCardImpact({ last, rooms: mkRooms({ shell_changed: true }), houseLines: [], specs }).keys()].sort(),
    ['details', 'dimensions', 'elevations', 'interiors', 'plans', 'sections'])
  eq('drift: a specs edit dirties the anchor + every downstream card, never the plans',
    [...deriveCardImpact({ last, rooms: mkRooms(), houseLines: [], specs: { fields: { state: 'CA' }, confirmed: false } }).keys()].sort(),
    ['buildSpecs', 'details', 'elevations', 'energy', 'materials', 'sections'])
  eq('drift: no last emission = nothing stale (first emit)',
    [...deriveCardImpact({ last: null, rooms: mkRooms(), houseLines: [], specs }).keys()], [])
}

// ---- learnings (round 4, Tony-corrected): ledger -> compiled domain projections ----
{
  eq('learnings: domain heuristics from the lesson own words',
    [domainOfLesson({ kind: 'construction_docs', title: 'eave dims must be top-of-framing', what_happened: null, accepted_rule: null, proposed_rule: null, source_ref: null }),
     domainOfLesson({ kind: 'modeling', title: 'kitchen island clearances', what_happened: 'island drawer hit the sink', accepted_rule: null, proposed_rule: null, source_ref: 'kitchen' }),
     domainOfLesson({ kind: 'process', title: 'worker brief flow', what_happened: null, accepted_rule: null, proposed_rule: null, source_ref: null }),
     domainOfLesson({ kind: 'modeling', title: 'site grading', what_happened: null, accepted_rule: null, proposed_rule: null, source_ref: 'driveway' })],
    ['exterior', 'interiors', 'global', 'site'])
  eq('learnings: interior roles get the interior domain; site roles get none',
    [domainOfRole('kitchen'), domainOfRole('bath'), domainOfRole('site'), domainOfRole(null)],
    ['interiors', 'interiors', null, null])
  eq('learnings: the domain pack carries the static docs; the compiled learnings doc is optional (existence-gated)',
    [domainPackOfRole('kitchen').refs.map((r) => r.slug), domainPackOfRole('kitchen').optional, domainPackOfRole('patio')],
    [['interior-design-preplan', 'procedure-revit-bridge-live-casework-wall-build', 'procedure-revit-bridge-live-kitchen-build', 'procedure-revit-bridge-room-interior-sheet'], [learningsSlug('interiors')], { refs: [], optional: [] }])
  eq('learnings: the compiled doc is verbatim with provenance, never summarized',
    compileDomainDoc('interiors', [{ id: 'x', kind: 'modeling', title: 'Island drawers', what_happened: 'Drawer hit the sink', accepted_rule: 'Check drawer swing before placing', proposed_rule: null, project_name: 'S-26', source: 'michael', source_ref: 'meeting 11/14', accepted_at: null, created_at: null }]).split('\n').filter(Boolean).slice(0, 6),
    ['# Learnings — interiors (compiled from the lessons ledger)', '_Verbatim, never summarized. Compiled from accepted intent_lessons rows; the ledger stays the capture store._', '## 1. Island drawers', '- What happened: Drawer hit the sink', '- Rule: Check drawer swing before placing', '- Provenance: michael · meeting 11/14 · S-26'])
}

// ---- opening routing (Michael 2026-12-03 00:15): interior doors never feed exterior elevations ----
{
  eq('routing: an interior door swing feeds plans + interiors, NEVER the exterior elevations',
    [cardAcceptsKind('elevations', 'opening.modify', 'bath door swing: swings out into the bedroom'),
     cardAcceptsKind('interiors', 'opening.modify', 'bath door swing: swings out into the bedroom'),
     cardAcceptsKind('plans', 'opening.modify', 'bath door swing: swings out into the bedroom')],
    [false, true, true])
  eq('routing: an exterior-facing opening (casement windows, west wall) feeds the elevations',
    [cardAcceptsKind('elevations', 'opening.replace', 'casement windows on the west wall of this room'),
     cardAcceptsKind('elevations', 'opening.replace', 'balcony door to be single glass door, full glass'),
     cardAcceptsKind('elevations', 'opening.replace', 'pantry door: barn door with a track, not a pocket door')],
    [true, true, false])
  eq('routing: stairs feed the building sections, never the exterior elevations',
    [cardAcceptsKind('sections', 'structure.stairs', 'floating stairs with thick treads'),
     cardAcceptsKind('elevations', 'structure.stairs', 'floating stairs with thick treads'),
     cardAcceptsKind('details', 'structure.stairs', 'floating stairs with thick treads')],
    [true, false, false])
  eq('routing: roof lines (fascia, chimney, gutters) still feed the elevations',
    [cardAcceptsKind('elevations', 'roof.modify', 'fascia: black fascia'),
     cardAcceptsKind('roof', 'roof.modify', 'fascia: black fascia')],
    [true, true])
}
console.log(fails ? 'FAILED ' + fails : 'ALL PASS')

// ---- accepted exceptions + door-front clearance + carry-over identity (2026-11-14 Whitaker pilot) ----
const doorRule = { rule_key: 'door_clearance_36', rule_type: 'min_clearance', active: true, description: 'door clearance', params: { min_in: 36, between: [['door'], ['vanity', 'toilet']], measure: 'door_front' }, applies_to: { room_names: '*', outline_types: ['plan'] } }
const bathPlan = { elements: [
  { id: 'd1', kind: 'door', label: '36 door', x: 0, y: 0, w: 36, h: 6, face: 'N' },
  { id: 'v1', kind: 'vanity', label: 'vanity', x: 48, y: 0, w: 72, h: 22 },   // BESIDE the door, same wall
] }
const bathPlanBlocked = { elements: [
  { id: 'd1', kind: 'door', label: '36 door', x: 0, y: 0, w: 36, h: 6, face: 'N' },
  { id: 'v1', kind: 'vanity', label: 'vanity', x: 6, y: 20, w: 72, h: 22 },   // IN FRONT: 20 in clear < 36
] }
const oldMeasure = { ...doorRule, params: { ...doorRule.params } }
delete oldMeasure.params.measure
eq('door-front: a vanity beside the door on the same wall passes (the old any-direction measure failed it)',
  runMathGate([doorRule], { name: 'Bath', section_code: '115' }, 'plan', bathPlan, 1).results[0].status, 'pass')
eq('door-front: a vanity in the clear path fails with the measured clear depth',
  [runMathGate([doorRule], { name: 'Bath', section_code: '115' }, 'plan', bathPlanBlocked, 1).results[0].status, runMathGate([doorRule], { name: 'Bath', section_code: '115' }, 'plan', bathPlanBlocked, 1).results[0].measured],
  ['fail', '14"'])
eq('door-front: without the param the old nearest-distance measure is untouched (a 48 in diagonal to the beside-vanity still fails)',
  runMathGate([oldMeasure], { name: 'Bath', section_code: '115' }, 'plan', bathPlan, 1).results[0].status, 'fail')
const facelessDoor = { elements: [
  { id: 'd1', kind: 'door', label: '36 door', x: 0, y: 0, w: 36, h: 6 },
  { id: 'v1', kind: 'vanity', label: 'vanity', x: 48, y: 0, w: 72, h: 22 },
] }
eq('door-front: a door with no face falls back to the old nearest-distance measure (conservative, never a silent pass)',
  runMathGate([doorRule], { name: 'Bath', section_code: '115' }, 'plan', facelessDoor, 1).results[0].status, 'fail')
const bathPlanAbove = { elements: [
  { id: 'd1', kind: 'door', label: '36 door', x: 0, y: 0, w: 36, h: 6, face: 'N' },
  { id: 'v1', kind: 'vanity', label: 'vanity', x: 6, y: 50, w: 72, h: 22 },
] }
eq('door-front: a pass carries the measured in-front depth',
  runMathGate([doorRule], { name: 'Bath', section_code: '115' }, 'plan', bathPlanAbove, 1).results[0].measured, '44"')
eq('carry-over identity: jsonb-reordered keys are the same drawing (Postgres sorts keys by length then bytewise — value compare, not text)',
  sameElements({ elements: [{ x: 0, y: 0, id: 'd1', kind: 'door', face: 'N' }] }, { elements: [{ kind: 'door', id: 'd1', face: 'N', x: 0, y: 0 }] }), true)
eq('carry-over identity: identical elements in a different order with changed meta are the same drawing; a moved element is not',
  [sameElements({ elements: [{ id: 'a', x: 1 }, { id: 'b', x: 2 }], meta: { contract_version: 2 } }, { elements: [{ id: 'b', x: 2 }, { id: 'a', x: 1 }], meta: { contract_version: 3, view: { orientation: 'N' } } }),
   sameElements({ elements: [{ id: 'a', x: 1 }] }, { elements: [{ id: 'a', x: 5 }] })],
  [true, false])
const exc = new Map([['math:door_clearance_36', { check: 'math:door_clearance_36', ruled_by: 'mitchell@barnhaussteelbuilders.com', ruled_at: '2026-11-14T22:52:00Z', quote: 'fine as is' }], ['vision', { check: 'vision', ruled_by: 'mitchell@barnhaussteelbuilders.com', ruled_at: '2026-11-14T22:52:00Z', quote: 'approved as drawn' }]])
const mathRes = [{ rule_key: 'door_clearance_36', status: 'fail' }, { rule_key: 'other', status: 'fail' }, { rule_key: 'ok', status: 'pass' }]
const visRes = [{ verdict: 'conflict' }, { verdict: 'confirmed' }]
eq('exceptions: a ruled math fail and a ruled vision conflict carry the ruling; unruled fails and passes do not',
  [annotateMath(mathRes, exc), annotateVision(visRes, exc), mathRes[0].exception.ruled_by, mathRes[1].exception, visRes[0].exception.quote],
  [1, 1, 'mitchell@barnhaussteelbuilders.com', undefined, 'approved as drawn'])


// ---- building shell (Page 1 of the canvas tab) — 2026-12-09 directive -----

eq('shell: normalizeLevel maps Revit level spellings to stable keys',
  ['Level 1.0', 'Level 1', 'level 2', 'L 2.0', 'Level 3.00', 'Level 0', 'garbage', ''].map((v) => normalizeLevel(v).key),
  ['1', '1', '2', '2', '3', '0', null, null])
eq('shell: normalizeLevel gives display labels without decimals',
  [normalizeLevel('Level 1.0').label, normalizeLevel('Level 2').label], ['Level 1', 'Level 2'])

eq('shell: normalizeShell rejects garbage', normalizeShell(null), null)
eq('shell: normalizeShell rejects objects with no drawable content', normalizeShell({ walls: [], rooms: [], map_footprint: {} }), null)

const shellFix = {
  overall_bbox_ft: { min: [0, 0], max: [40, 20] },
  map_footprint: { zones: { living: [{ polygon: [[0, 0], [40, 0], [40, 20], [0, 20]] }] } },
  walls: [
    { id: 1, level: 'Level 1.0', is_exterior: true, thickness_ft: 0.5, p1: [0, 0], p2: [40, 0] },
    { id: 2, level: 'Level 1.0', is_exterior: true, thickness_ft: 0.5, p1: [40, 0], p2: [40, 20] },
    { id: 3, level: 'Level 2.0', is_exterior: true, thickness_ft: 0.5, p1: [0, 0], p2: [40, 0] },
  ],
  openings: [
    { id: 10, category: 'door', level: 'Level 1.0', loc: [20, 0], width_ft: 3, host_wall_id: 1, family_name: 'Door' },
    { id: 11, category: 'window', level: '', loc: [40, 10], width_ft: 4, host_wall_id: 2, family_name: 'Window' },
    { id: 12, category: 'door', level: 'Level 2.0', loc: [10, 0], width_ft: 12, family_name: 'Overhead_Garage' },
  ],
  rooms: [
    { id: 20, number: '101', name: 'Great Room', level: 'Level 1.0', area_sf: 400, center: [10, 10], polygon: [[0, 0], [20, 0], [20, 20], [0, 20]] },
    { id: 21, number: '102', name: 'Kitchen', level: '', area_sf: 400, center: [30, 10], polygon: [[20, 0], [40, 0], [40, 20], [20, 20]] },
    { id: 22, number: '201', name: 'Loft', level: 'Level 2.0', area_sf: 300, center: [20, 10], polygon: [[0, 0], [40, 0], [40, 20], [0, 20]] },
  ],
  components: [
    { id: 30, subtype: 'island', level: 'Level 1.0', loc: [30, 10], width_ft: 6, depth_ft: 3 },
  ],
}
const norm = normalizeShell(shellFix)
eq('shell: normalization keeps walls/rooms/openings/components and derives levels',
  [norm.walls.length, norm.rooms.length, norm.openings.length, norm.components.length, norm.zones.length, norm.levels.map((l) => l.key)],
  [3, 3, 3, 1, 1, ['1', '2']])
eq('shell: bbox honors the scan-provided min/max', [norm.bbox.min_x, norm.bbox.min_y, norm.bbox.max_x, norm.bbox.max_y, norm.bbox.width_ft, norm.bbox.depth_ft],
  [0, 0, 40, 20, 40, 20])
eq('shell: zones dict shape (live scan) becomes a flat zone list', norm.zones[0].kind, 'living')
eq('shell: zones list shape (directive) is also accepted',
  normalizeShell({ ...shellFix, map_footprint: { zones: [{ kind: 'garage', polygon: [[0, 0], [10, 0], [10, 10], [0, 10]] }] } }).zones[0].kind, 'garage')
eq('shell: bbox derived from geometry when overall_bbox_ft is missing',
  (() => { const n = normalizeShell({ walls: shellFix.walls, rooms: shellFix.rooms }); return [n.bbox.min_x, n.bbox.max_y] })(), [0, 20])

const g1 = levelGeometry(norm, '1')
eq('shell: levelGeometry filters by level AND rides empty level strings on the lowest level',
  [g1.walls.length, g1.rooms.length, g1.openings.length, g1.components.length], [2, 2, 2, 1])
const g2 = levelGeometry(norm, '2')
eq('shell: upper level gets its own walls/rooms and a dashed underlay from the level below',
  [g2.walls.length, g2.rooms.length, g2.openings.length, g2.underlayWalls.length], [1, 1, 1, 2])
eq('shell: levelGeometry returns null for an unknown level', levelGeometry(norm, '9'), null)
eq('shell: levelGeometry indexes every wall by id for opening host lookup (host ids are unique across levels)',
  [g1.wallById.size, g1.wallById.get('3')?.level, g2.wallById.get('1')?.is_exterior], [3, 'Level 2.0', true])

eq('shell: formatFtIn formats architectural feet-inches',
  [formatFtIn(12.5), formatFtIn(12), formatFtIn(0.25), formatFtIn(-1.5), formatFtIn(undefined)],
  ["12'-6\"", "12'-0\"", "0'-3\"", "-1'-6\"", "0'-0\""])
eq('shell: roomNumberMatches is trimmed + case-insensitive and never matches empty',
  [roomNumberMatches(' 101 ', '101'), roomNumberMatches('a101', 'A101'), roomNumberMatches('', '101'), roomNumberMatches(null, '101')],
  [true, true, false, false])
eq('shell: roomSpanLabel prefers span_ft, falls back to polygon extents',
  [roomSpanLabel({ polygon: [[0, 0], [10, 0], [10, 6], [0, 6]] }), roomSpanLabel({ span_ft: [24.5, 18], polygon: [[0, 0], [1, 0], [1, 1], [0, 1]] })],
  ["10'-0\" × 6'-0\"", "24'-6\" × 18'-0\""])
eq('shell: intentRoomStatus maps review_state + drift flags to tint tiers',
  [intentRoomStatus({ review_state: '2d_approved' }), intentRoomStatus({ review_state: 'Confirmed' }), intentRoomStatus({ needs_2d: true }), intentRoomStatus({ shell_changed: true }), intentRoomStatus({}), intentRoomStatus({ review_state: 'needs_review' })],
  ['2d_approved', 'confirmed', 'needs_review', 'needs_review', 'unreviewed', 'needs_review'])
// classification — first match wins: window, garage, cased_opening, pocket, shower_door, slider, double_door, door
const kindOf = (o) => classifyOpening(o).subKind
eq('shell: a window is always a window first, whatever its family says',
  [kindOf({ category: 'window', family_name: 'Instance-Window-Fixed', type_name: '4020' }), kindOf({ kind: 'window', family_name: 'Fixed' }), kindOf({ category: 'window', family_name: 'Garage', type_name: 'sliding pocket door' })],
  ['window', 'window', 'window'])
eq('shell: a sliding window keeps winStyle sliding (and is never a sliding door)',
  [classifyOpening({ category: 'window', family_name: 'Window-Slider', type_name: '6060' }), classifyOpening({ category: 'window', family_name: 'Fixed', type_name: '6060' })],
  [{ subKind: 'window', winStyle: 'sliding' }, { subKind: 'window', winStyle: '' }])
eq('shell: overhead / roll-up / sectional bays are garage doors',
  ['Glass_Panel_Overhead_2705 18x10\'', 'Overhead_Door_-_Sectional_with_Glass', 'roll-up door', 'Garage Door'].map((fam) => kindOf({ category: 'door', family_name: fam })),
  ['garage', 'garage', 'garage', 'garage'])
eq('shell: cased openings are recognised by strong tokens and by casing/opening wording that names no door',
  ['Int-Opening-Craftsman_Casing_1726 36" x 96"', 'archway', 'Cased Opening', 'ext-opening', 'pass-through', 'Casing_Only'].map((fam) => kindOf({ category: 'door', family_name: fam })),
  ['cased_opening', 'cased_opening', 'cased_opening', 'cased_opening', 'cased_opening', 'cased_opening'])
eq('shell: casing/opening wording that names a door, window, garage, slider, pocket or bifold is NOT a cased opening',
  ['Opening_With_Pocket', 'Cased_Sliding', 'Garage Opening', 'casing window'].map((fam) => kindOf({ category: 'door', family_name: fam })),
  ['pocket', 'slider', 'garage', 'door'])
eq('shell: a 12 ft cased opening no longer draws as a 12 ft hinged door',
  kindOf({ category: 'door', family_name: 'Int-Opening-Craftsman_Casing_1726', type_name: '144" x 96"', width_ft: 12 }), 'cased_opening')
eq('shell: pocket doors are pocket doors (the word door does not make them swing)',
  kindOf({ category: 'door', family_name: 'Door-Interior-Single-Pocket-2_Panel-Wood', type_name: '28"' }), 'pocket')
eq('shell: shower glass doors are shower doors, not room doors',
  ['shower_door', 'Shower Door', 'shower_glass', 'frameless_glass_shower', 'Frameless_Glass_shower_door_19168 2\'-6" x 7\'-0"'].map((fam) => kindOf({ category: 'door', family_name: fam })),
  ['shower_door', 'shower_door', 'shower_door', 'shower_door', 'shower_door'])
// Mirrors the reference 1:1, gaps included: its regex knows shower_glass (underscore) and shower door,
// so a family typed with spaces as "Shower Glass Door" is still a plain door. Flagged to Blueprint 2026-12-10.
eq('shell: reference gap kept 1:1 — "Shower Glass Door" typed with spaces is not matched by the shower rule',
  kindOf({ category: 'door', family_name: 'Shower Glass Door' }), 'door')
eq('shell: sliding, multi-slide, barn and bifold doors are sliders — and beat the double rule ("Double-Sliding")',
  ['Door-Interior-Double-Sliding-2_Panel-Wood 6080', 'Barn Door 3080', 'multi-slide', 'bi-fold', 'slider'].map((fam) => kindOf({ category: 'door', family_name: fam })),
  ['slider', 'slider', 'slider', 'slider', 'slider'])
eq('shell: double / french / pair / twin doors are double doors',
  ['Door-Exterior-Double-Full Glass-Wood_Clad 72" x 96"', 'french door', 'pair', 'twin'].map((fam) => kindOf({ category: 'door', family_name: fam })),
  ['double_door', 'double_door', 'double_door', 'double_door'])
eq('shell: everything else with a leaf is a plain single door',
  ['Door-Interior-Single-1_Panel-Wood 36" x 96"', 'Door-Exterior-Single-Entry-Half Flat Glass-Wood_Clad 36" x 96"'].map((fam) => kindOf({ category: 'door', family_name: fam })),
  ['door', 'door'])
eq('shell: only door and double_door are hinged kinds (the only ones that draw a 90° arc)',
  ['window', 'garage', 'cased_opening', 'pocket', 'shower_door', 'slider', 'double_door', 'door'].filter((k) => k === 'door' || k === 'double_door'),
  ['double_door', 'door'])
eq('shell: openingKindLabel names every kind and upper-cases anything unknown',
  [openingKindLabel('cased_opening'), openingKindLabel('double_door'), openingKindLabel('door'), openingKindLabel('weird')],
  ['CASED OPENING', 'DOUBLE DOOR', 'DOOR', 'WEIRD'])
eq('shell: openingWidthFt is the scan width, else 3 ft; a narrow garage bay takes its type-name width or 12 ft',
  [openingWidthFt({ width_ft: 2.5 }, 'door'), openingWidthFt({}, 'door'), openingWidthFt({ width_ft: 3, type_name: "Sectional 16'W x 14'H" }, 'garage'), openingWidthFt({ width_ft: 3, type_name: 'Sectional' }, 'garage'), openingWidthFt({ width_ft: 16 }, 'garage')],
  [2.5, 3, 16, 12, 16])

// orientation — wall along +X: local +X = (1,0), local +Y = (0,-1)
const oriX = (o, mSign = 1) => { const r = openingOrientation(o, 0, mSign); return [r.swing, r.hinge, r.pocket, r.fromRevit] }
eq('shell: with no scan orientation a door keeps the old look (hinge at -halfPx, swing to local +Y)',
  oriX({}), [1, -1, 1, false])
eq('shell: swing_vec is the truth for the swing side and marks the door as model-oriented',
  [oriX({ swing_vec: [0, -1] }), oriX({ swing_vec: [0, 1] })], [[1, -1, 1, true], [-1, -1, 1, true]])
eq('shell: Revit facing swings the leaf to +facing when there is no swing_vec',
  [oriX({ facing: [0, -1] }), oriX({ facing: [0, 1] }), oriX({ facing: [0, 1], swing_vec: [0, -1] })],
  [[1, -1, 1, true], [-1, -1, 1, true], [1, -1, 1, true]])
eq('shell: hinge_vec points from the opening centre to the hinge jamb and wins over hand',
  [oriX({ hinge_vec: [1, 0] }), oriX({ hinge_vec: [-1, 0] }), oriX({ hinge_vec: [-1, 0], hand: [1, 0] })],
  [[1, 1, 1, true], [1, -1, 1, true], [1, -1, 1, true]])
eq('shell: Revit hand alone puts the hinge on the -hand end and the pocket on the +hand end',
  [oriX({ hand: [1, 0] }), oriX({ hand: [-1, 0] })], [[1, -1, 1, true], [1, 1, -1, true]])
eq('shell: pocket_vec sets the pocket side directly',
  [oriX({ pocket_vec: [-1, 0], hand: [1, 0] }), oriX({ pocket_vec: [1, 0] })[2]], [[1, -1, -1, true], 1])
eq('shell: vectors run along the wall (or are missing/zero) leave that value at its default',
  [oriX({ facing: [1, 0] }), oriX({ facing: [0, 0] }), oriX({ facing: 'nope', hand: [0, 0] })],
  [[1, -1, 1, false], [1, -1, 1, false], [1, -1, 1, false]])
eq('shell: orientation follows the wall angle — wall along +Y: local +X = (0,1), local +Y = (1,0)',
  (() => {
    const a = Math.PI / 2
    const f = (o, mSign = 1) => { const r = openingOrientation(o, a, mSign); return [r.swing, r.hinge] }
    return [f({ facing: [1, 0] }), f({ facing: [-1, 0] }), f({ facing: [0, 1] }), f({ hand: [0, 1] }), f({ hand: [0, -1] }), f({ facing: [-1, 0] }, -1)]
  })(),
  [[1, -1], [-1, -1], [1, -1], [1, -1], [1, 1], [1, -1]])
eq('shell: wall thickness falls back to the reference defaults',
  [wallThicknessFt({ thickness_ft: 0.5, is_exterior: true }), wallThicknessFt({ is_exterior: true }), wallThicknessFt({ is_exterior: false }), wallThicknessFt({ thickness_ft: 0, is_exterior: false })],
  [0.5, 0.55, 0.38, 0.38])
eq('shell: glass panel walls are the scan glass class, or glass in a non-structural type name',
  [isGlassPanelWall({ wall_class: 'glass', type_name: 'Storefront' }), isGlassPanelWall({ type_name: 'Glass Panel' }), isGlassPanelWall({ type_name: 'Glass' }),
   isGlassPanelWall({ type_name: 'Wall 2x6 Ext Wood Stud' }), isGlassPanelWall({ type_name: 'Curtain Wall Glass Frame' }), isGlassPanelWall(null)],
  [true, true, true, false, false, false])
eq('shell: opening angle follows the host wall direction and falls back to rotation',
  [openingModelAngle({ host_wall_id: 1, rotation: 9 }, new Map([['1', shellFix.walls[0]]])),
   openingModelAngle({ rotation: Math.PI / 2 }, new Map())],
  [0, Math.PI / 2])

// camera + hit-testing math
const cam = fitCamera(norm.bbox, { w: 800, h: 500 })
eq('shell: fitCamera scales to fit with padding and centers the bbox',
  [cam.scale < 800 / 40, Math.abs(cam.cx - 20) < 1e-9, Math.abs(cam.cy - 10) < 1e-9], [true, true, true])
eq('shell: fitCamera guards degenerate boxes',
  (() => { const c = fitCamera(null, { w: 800, h: 500 }); return c.scale > 0 })(), true)
const proj = makeProjector({ scale: 10, cx: 0, cy: 0 }, { w: 100, h: 100 })
eq('shell: projector flips Y (model Y-up → screen Y-down) and centers',
  [proj.toScreen(0, 0), proj.toModel(50, 50)], [[50, 50], [0, 0]])
eq('shell: projector round-trips',
  proj.toModel(...proj.toScreen(7, -3)), [7, -3])
eq('shell: pointInPoly handles inside/outside/boundary-ish points',
  [pointInPoly(5, 5, [[0, 0], [10, 0], [10, 10], [0, 10]]), pointInPoly(15, 5, [[0, 0], [10, 0], [10, 10], [0, 10]])],
  [true, false])
const hitCam = { scale: 10, cx: 20, cy: 10 }
const hitView = { w: 500, h: 300 }
const statusMap = new Map([['101', 'confirmed'], ['102', 'needs_review']])
const hitGeom = { rooms: g1.rooms, walls: g1.walls, openings: [], components: [], floors: [], zones: [], underlayWalls: [], levelKey: '1', levelLabel: 'Level 1' }
eq('shell: hitRoom returns the room polygon under a screen point (room 101 center)',
  hitRoom(hitGeom, statusMap, 150, 150, hitCam, hitView).number, '101')
eq('shell: hitRoom maps through the projector to the right room off-center',
  hitRoom(hitGeom, statusMap, 350, 150, hitCam, hitView).number, '102')
eq('shell: hitRoom misses outside mapped rooms',
  hitRoom(hitGeom, statusMap, 2, 2, hitCam, hitView), null)
eq('shell: hitRoom ignores rooms with no intent mapping',
  hitRoom({ ...hitGeom, rooms: [{ id: 99, number: '999', polygon: [[0, 0], [40, 0], [40, 20], [0, 20]] }] }, statusMap, 250, 150, hitCam, hitView), null)


// ---- opening drawing contract (reference section 5) — recorded canvas calls -------------
// One host wall along +X (so local +X = model +X and local +Y = model -Y), one 3 ft opening at
// its centre, scale 10 px/ft → halfPx 15. Every canvas call is recorded with the style in force.
function recCtx() {
  const ops = []
  let dash = []
  const st = () => ({ style: ctx.strokeStyle, lw: ctx.lineWidth, dash: dash.slice(), alpha: ctx.globalAlpha })
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic',
    setLineDash(d) { dash = d.slice() }, save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo(x, y) { ops.push({ op: 'moveTo', x, y, ...st() }) }, lineTo(x, y) { ops.push({ op: 'lineTo', x, y, ...st() }) },
    quadraticCurveTo() {}, arc(x, y, r, a0, a1, ccw) { ops.push({ op: 'arc', x, y, r, a0, a1, ccw, ...st() }) }, ellipse() {}, rect() {},
    fill() { ops.push({ op: 'fill', ...st() }) }, stroke() { ops.push({ op: 'stroke', ...st() }) },
    fillRect(x, y, w, h) { ops.push({ op: 'fillRect', x, y, w, h, fill: ctx.fillStyle, ...st() }) },
    strokeRect(x, y, w, h) { ops.push({ op: 'strokeRect', x, y, w, h, ...st() }) },
    fillText() {}, measureText(t) { return { width: String(t).length * 6 } }, translate() {}, rotate() {}, scale() {},
  }
  return { ctx, ops }
}
// opening colours only (walls / grid / sheet use other styles)
const isOp = (o) => ['#020817', '#29aeff', '#7cc8f8'].includes(o.style) || /^rgba\(165, 225, 250/.test(o.style)
const drawOne = (opening, host = { thickness_ft: 0.5 }) => {
  const hostWall = { id: 77, is_exterior: false, p1: [0, 0], p2: [20, 0], ...host }
  const geom = { levelKey: '1', levelLabel: 'Level 1', walls: [hostWall], openings: [{ id: 1, loc: [10, 0], width_ft: 3, host_wall_id: 77, ...opening }],
    rooms: [], components: [], floors: [], zones: [], underlayWalls: [], wallById: new Map([['77', hostWall]]) }
  const { ctx, ops } = recCtx()
  drawShell(ctx, geom, { scale: 10, cx: 10, cy: 0 }, { w: 400, h: 300 }, { showFixtures: false, showDims: false, statusMap: new Map(), hoverRoom: null })
  return ops.filter(isOp)
}
const near = (a, b) => Math.abs(a - b) < 1e-6
const arcsOf = (ops) => ops.filter((o) => o.op === 'arc')
const cuts = (ops) => ops.filter((o) => o.style === '#020817')

const plain = (extra) => ({ category: 'door', family_name: 'Door-Interior-Single-1_Panel-Wood', ...extra })
eq('draw: a plain single door draws exactly one 90° swing arc, the old 0.82-width leaf with no scan orientation',
  (() => { const a = arcsOf(drawOne(plain())); return [a.length, near(a[0].r, 30 * 0.82), near(a[0].a1, Math.PI / 2)] })(), [1, true, true])
eq('draw: no scan orientation keeps the hinge at the -halfPx jamb and the swing toward local +Y (model -Y)',
  (() => { const o = drawOne(plain()); const leaf = o.filter((x) => x.style === '#29aeff' && (x.op === 'moveTo' || x.op === 'lineTo')).slice(0, 2); return [leaf[0].x, leaf[0].y, leaf[1].x, near(leaf[1].y, 30 * 0.82)] })(),
  [-15, 0, -15, true])
eq('draw: a cased opening draws jambs and never a leaf or an arc (the 12 ft swing bug)',
  [arcsOf(drawOne({ category: 'door', family_name: 'Int-Opening-Craftsman_Casing_1726', width_ft: 12 })).length,
   drawOne({ category: 'door', family_name: 'Int-Opening-Craftsman_Casing_1726', width_ft: 12 }).filter((x) => x.style === '#29aeff' && x.op === 'lineTo').length >= 2],
  [0, true])
eq('draw: a wide cased opening (>= 5 ft) adds the faint dashed header lines; a narrow one does not',
  [drawOne({ category: 'door', family_name: 'archway', width_ft: 6 }).some((x) => x.op === 'stroke' && x.dash.length === 2 && x.alpha === 0.5),
   drawOne({ category: 'door', family_name: 'archway', width_ft: 4 }).some((x) => x.op === 'stroke' && x.dash.length === 2 && x.alpha === 0.5)],
  [true, false])
eq('draw: a pocket door draws a leaf slab and a dashed pocket, never an arc',
  (() => { const o = drawOne({ category: 'door', family_name: 'Door-Interior-Single-Pocket-2_Panel_Wood' }); return [arcsOf(o).length, o.filter((x) => x.op === 'fillRect' && x.fill === '#29aeff').length, o.some((x) => x.op === 'strokeRect' && x.dash.length === 2)] })(),
  [0, 1, true])
eq('draw: the pocket side follows pocket_vec — leaf from the centre into the wall on the pocket side',
  (() => { const leaf = (v) => drawOne({ category: 'door', family_name: 'Pocket_Door', pocket_vec: v }).find((x) => x.op === 'fillRect' && x.fill === '#29aeff'); return [leaf([1, 0]).x, leaf([-1, 0]).x, leaf(undefined).x] })(),
  [0, -30, 0])
eq('draw: a shower glass door draws a glass line with an ajar tick and never an arc',
  [arcsOf(drawOne({ category: 'door', family_name: 'Frameless_Glass_shower_door_19168' })).length,
   drawOne({ category: 'door', family_name: 'Frameless_Glass_shower_door_19168' }).some((x) => x.style === 'rgba(165, 225, 250, 0.95)')],
  [0, true])
eq('draw: a sliding door draws jambs + the two offset panel lines and never an arc',
  [arcsOf(drawOne({ category: 'door', family_name: 'Door-Interior-Double-Sliding-2_Panel_Wood' })).length,
   drawOne({ category: 'door', family_name: 'Door-Interior-Double-Sliding-2_Panel_Wood' }).filter((x) => x.style === '#29aeff' && (x.y === -2 || x.y === 2)).length],
  [0, 4])
eq('draw: a double door draws two leaves and two arcs that meet at the centre',
  (() => { const o = drawOne({ category: 'door', family_name: 'Door-Exterior-Double-Full Glass-Wood_Clad' }); const a = arcsOf(o); return [a.length, a[0].x, a[1].x, a[0].r, a[1].r] })(),
  [2, -15, 15, 15, 15])
eq('draw: a garage bay draws its dashed bay and never an arc',
  [arcsOf(drawOne({ category: 'door', family_name: 'Glass_Panel_Overhead_2705', width_ft: 18 })).length, drawOne({ category: 'door', family_name: 'Glass_Panel_Overhead_2705', width_ft: 18 }).some((x) => x.op === 'strokeRect' && x.dash.length === 2)],
  [0, true])
eq('draw: a window draws a frame across the host wall thickness with one centre line; a sliding window gets two lapping sashes',
  (() => {
    const frame = (fam) => drawOne({ category: 'window', family_name: fam }).find((x) => x.op === 'strokeRect')
    const sashes = (fam) => drawOne({ category: 'window', family_name: fam }).filter((x) => (x.op === 'moveTo' || x.op === 'lineTo') && (x.y === 1 || x.y === -1))
    return [frame('Fixed 4020').y, frame('Fixed 4020').h, sashes('Fixed 4020').length, sashes('Window-Slider 6060').length]
  })(),
  [-2.5, 5, 0, 4])
eq('draw: with scan orientation the single-door leaf is the full door width and jambs close the cut',
  (() => { const o = drawOne(plain({ swing_vec: [0, -1] })); return [near(arcsOf(o)[0].r, 30), o.filter((x) => x.style === '#29aeff' && x.op === 'moveTo' && (x.x === -15 || x.x === 15) && x.y === -2.5).length] })(),
  [true, 2])
eq('draw: swing_vec picks the swing side (local +Y = model -Y)',
  (() => { const tip = (v) => drawOne(plain({ swing_vec: v })).find((x) => x.op === 'lineTo' && x.style === '#29aeff' && x.lw === 1.5); return [tip([0, -1]).y, tip([0, 1]).y] })(),
  [30, -30])
eq('draw: facing is used for the swing side when there is no swing_vec',
  (() => { const tip = (v) => drawOne(plain({ facing: v })).find((x) => x.op === 'lineTo' && x.style === '#29aeff' && x.lw === 1.5); return [tip([0, -1]).y, tip([0, 1]).y] })(),
  [30, -30])
eq('draw: hinge_vec picks the hinge jamb (leaf starts there, arc sweeps back to the centre)',
  (() => { const start = (v) => drawOne(plain({ hinge_vec: v })).find((x) => x.op === 'moveTo' && x.style === '#29aeff' && x.y === 0); return [start([1, 0]).x, start([-1, 0]).x] })(),
  [15, -15])
eq('draw: Revit hand alone puts the hinge on the -hand end',
  (() => { const start = (v) => drawOne(plain({ hand: v })).find((x) => x.op === 'moveTo' && x.style === '#29aeff' && x.y === 0); return [start([1, 0]).x, start([-1, 0]).x] })(),
  [-15, 15])
eq('draw: hinge_vec beats hand when the scan writes both',
  (() => { const start = drawOne(plain({ hand: [1, 0], hinge_vec: [1, 0] })).find((x) => x.op === 'moveTo' && x.style === '#29aeff' && x.y === 0); return start.x })(),
  15)
eq('draw: the wall cut is sized to the host wall thickness (not a fixed width)',
  [cuts(drawOne(plain()))[0].lw, cuts(drawOne(plain(), { thickness_ft: 1.0 }))[0].lw, cuts(drawOne(plain(), { thickness_ft: 0.2 }))[0].lw],
  [6.6, 11.6, 6])
eq('draw: a shower glass screen gets the narrow cut',
  (() => { const shower = (t) => cuts(drawOne({ category: 'door', family_name: 'Frameless_Glass_shower_door_19168' }, { thickness_ft: t }))[0].lw; return [shower(1.0), shower(0.2), cuts(drawOne(plain(), { thickness_ft: 0.2 }))[0].lw] })(),
  [5, 4, 6])


// ---- contract selection (2026-12-13): the Draft 1 core set and the Custom Contract ----
const pkgCardKeys = SHEET_CARDS.map((c) => c.key)
const pkgBuilderKeys = BUILDERS.map((b) => b.key)
eq('select: 17 sheet cards and 8 builders, every key used once', [pkgCardKeys.length, new Set(pkgCardKeys).size, pkgBuilderKeys.length, new Set(pkgBuilderKeys).size], [17, 17, 8, 8])
eq('select: the sheet cards cover every sheet in the set', pkgCardKeys, ['a100', 'a100-1', 'a100-2', 'a100-4', 'a101', 'a102', 'a103', 'a105-a106', 'a105-1', 'a106-4', 'a106-5', 'a106-6-8', 'a107', 'a400', 'a108-1', 'a109-1', 'a110'])
eq('select: the builders carry the ids Blueprint named', pkgBuilderKeys, ['builder-model-tightener', 'builder-opening-schedule', 'builder-material-enscape', 'builder-site-grading', 'builder-room-program-frank', 'builder-interior-room-3d', 'builder-hybrid-framing-check', 'builder-set-qa-packager'])
eq('select: the Draft 1 core set is the five core cards, the site plan its one optional card', [D1_CORE_CARDS, cardsAllowed(D1_BUILD).map((c) => c.key).filter((k) => !D1_CORE_CARDS.includes(k))], [['a100', 'a101', 'a102', 'a103', 'a105-a106'], ['a100-2']])
eq('select: the standards pinned for the five core cards, unified with SHEET_CARD_DOC_SLUGS (each once)', pinnedSlugs({ selected_sheet_cards: D1_CORE_CARDS, selected_builders: [] }),
  ['enscape-rendering-pipeline', 'render-tool-prompt-library', 'page-a100', 'page-a100-1', 'page-a107-exterior-3d', 'page-a101', 'modeling-discipline', 'd1-playbook', 'dimension-plan-standard', 'page-a102', 'deubner-master-procedures', 'page-a103', 'exterior-elevations-cuts-details', 'page-a104', 'page-a105', 'page-a106', 'page-a106-2'])
eq('select: the standards the site plan and the eight builders pin', [
  pinnedSlugs({ selected_sheet_cards: ['a100-2'], selected_builders: [] }),
  ...pkgBuilderKeys.map((b) => pinnedSlugs({ selected_sheet_cards: [], selected_builders: [b] }).join(',')),
], [['site-plan-standard', 'pool-design-standard', 'page-a100-2', 'page-a100-3', 'page-a100-5', 'procedure-revit-bridge-sloped-site-grading-and-schwan-plan'], 'd1-playbook', '', 'enscape-rendering-pipeline', 'site-plan-standard', 'd1-to-d2-runbook', 'views-first-interior-pipeline', '', ''])
eq('select: one pin per standard however many cards name it', pinnedSlugs({ selected_sheet_cards: D1_CORE_CARDS, selected_builders: ['builder-model-tightener'] }).filter((s) => s === 'd1-playbook').length, 1)
eq('select: the three trade cards pin the trade standards the app already pins for them', ['a108-1', 'a109-1', 'a110'].map((k) => pinnedSlugs({ selected_sheet_cards: [k], selected_builders: [] }).length), [4, 3, 3])
eq('select: which processes pick sheet cards, which offer builders', [offersCards(D1_BUILD), offersCards(CUSTOM), offersCards('d1_to_d2'), offersCards('eng_frame'), offersBuilders('d1_to_d2'), offersBuilders('d2_to_d3'), offersBuilders('study_set'), offersBuilders('eng_frame'), cardsAllowed('eng_frame').length], [true, true, false, false, true, true, false, false, 0])
eq('select: the starting package of a Draft 1 core set is the five core cards', defaultSelection(D1_BUILD, null), { process: 'd1_build', selected_sheet_cards: D1_CORE_CARDS, selected_builders: [], selected_rooms: [] })
eq('select: a Draft 1 core set starts again from what its last contract carried (site plan and builders included)',
  defaultSelection(D1_BUILD, { process: 'd1_build', selected_sheet_cards: ['a103', 'a100-2'], selected_builders: ['builder-set-qa-packager'], selected_rooms: [] }),
  { process: 'd1_build', selected_sheet_cards: ['a100-2', 'a103'], selected_builders: ['builder-set-qa-packager'], selected_rooms: [] })
eq('select: a Draft 1 core set whose last contract was a Custom one starts from the five core cards again',
  defaultSelection(D1_BUILD, { process: 'custom', selected_sheet_cards: ['a105-a106'], selected_builders: [], selected_rooms: [] })?.selected_sheet_cards, D1_CORE_CARDS)
eq('select: a Custom Contract starts from the last package, whichever of the two it was; with none, from nothing',
  [defaultSelection(CUSTOM, { process: 'd1_build', selected_sheet_cards: D1_CORE_CARDS, selected_builders: [], selected_rooms: [] })?.selected_sheet_cards,
    defaultSelection(CUSTOM, null),
    defaultSelection('eng_frame', null)],
  [D1_CORE_CARDS, { process: 'custom', selected_sheet_cards: [], selected_builders: [], selected_rooms: [] }, null])
eq('select: a Draft 2 to Draft 3 contract starts from the builders its last contract added (that contract names no process)',
  defaultSelection('d2_to_d3', { process: '', selected_sheet_cards: [], selected_builders: ['builder-material-enscape'], selected_rooms: [] }),
  { process: 'd2_to_d3', selected_sheet_cards: [], selected_builders: ['builder-material-enscape'], selected_rooms: [] })
const pkgKnown = { rooms: ['101', '103', '105', 'HOUSE'], last: null }
const pkgResolve = (process, input, known = pkgKnown) => resolveSelection(process, input, known)
const pkgOk = (r) => (r.ok ? r.selection : 'REFUSED: ' + r.errors.join(' | '))
const pkgWhy = (r) => (r.ok ? 'pkgOk' : r.errors)
eq('select: a process with nothing to pick emits no package at all', pkgOk(pkgResolve('eng_frame', undefined)), null)
eq('select: the Custom Contract takes any cards, builders and rooms; lists are ordered and without repeats',
  pkgOk(pkgResolve(CUSTOM, { cards: ['a103', 'a110', 'a107', 'a103'], builders: ['builder-set-qa-packager', 'builder-model-tightener'], rooms: ['105', '101', '105'] })),
  { process: 'custom', selected_sheet_cards: ['a103', 'a107', 'a110'], selected_builders: ['builder-model-tightener', 'builder-set-qa-packager'], selected_rooms: ['101', '105'] })
eq('select: the elevations-only run on its own', pkgOk(pkgResolve(CUSTOM, { cards: ['a105-a106'] })), { process: 'custom', selected_sheet_cards: ['a105-a106'], selected_builders: [], selected_rooms: [] })
eq('select: the kitchen and master bath 3D run on its own', pkgOk(pkgResolve(CUSTOM, { builders: ['builder-interior-room-3d'], rooms: ['101', '105'] })), { process: 'custom', selected_sheet_cards: [], selected_builders: ['builder-interior-room-3d'], selected_rooms: ['101', '105'] })
eq('select: a key that is not in the list, a card the Draft 1 core set does not offer, a room not on the board: each is refused by name',
  [pkgWhy(pkgResolve(CUSTOM, { cards: ['a999'] })), pkgWhy(pkgResolve(CUSTOM, { builders: ['builder-made-up'] })), pkgWhy(pkgResolve(CUSTOM, { cards: ['a100'], rooms: ['999'] })), pkgWhy(pkgResolve(D1_BUILD, { cards: ['a107'] }))],
  [['"a999" is not a sheet card the Custom Contract offers'], ['"builder-made-up" is not in the list of builders'], ['Room 999 is not on this project\'s board'], ['"Interior Room Sheets" is not a sheet card the Draft 1 core set offers']])
eq('select: a package with nothing in it is refused, not emitted empty', [pkgWhy(pkgResolve(CUSTOM, { cards: [], builders: [], rooms: [] })), pkgWhy(pkgResolve(D1_BUILD, { cards: [] }))],
  [['A Custom Contract needs at least one sheet card or builder ticked'], ['The Draft 1 core set needs at least one sheet card ticked']])
eq('select: room-by-room work needs a room picked; rooms need room-by-room work',
  [pkgWhy(pkgResolve(CUSTOM, { cards: ['a107'] })), pkgWhy(pkgResolve(CUSTOM, { builders: ['builder-interior-room-3d'] })), pkgWhy(pkgResolve(CUSTOM, { cards: ['a100'], rooms: ['101'] })), pkgWhy(pkgResolve(D1_BUILD, { cards: ['a100'], rooms: ['101'] }))],
  [['Interior Room Sheets works room by room: pick at least one room'], ['Targeted 3D Room Casework & Fixture Builder works room by room: pick at least one room'],
    ['Rooms go with the Interior Room Sheets card or the Targeted 3D Room Builder: pick one of them or untick the rooms'], ['The Draft 1 core set takes no rooms: untick the rooms']])
eq('select: builders can be added to a Draft 2 to Draft 3 contract; sheet cards cannot, and rooms only with the room builder',
  [pkgOk(pkgResolve('d2_to_d3', { builders: ['builder-hybrid-framing-check'] })), pkgWhy(pkgResolve('d2_to_d3', { cards: ['a100'] })), pkgWhy(pkgResolve('d2_to_d3', { rooms: ['101'] })), pkgOk(pkgResolve('d1_to_d2', { builders: ['builder-interior-room-3d'], rooms: ['101'] }))?.selected_rooms],
  [{ process: 'd2_to_d3', selected_sheet_cards: [], selected_builders: ['builder-hybrid-framing-check'], selected_rooms: [] }, ['This process takes its sheets from its playbook: sheet cards cannot be picked for it'], ['Rooms go with the Interior Room Sheets card or the Targeted 3D Room Builder: pick one of them or untick the rooms'], ['101']])
eq('select: something posted that is not a list is refused rather than guessed', pkgWhy(pkgResolve(CUSTOM, { cards: 'a100' })), ['The picked sheet cards could not be read. Reload the page and pick them again.'])
eq('select: nothing posted = the starting package, checked the same way', [pkgOk(pkgResolve(D1_BUILD, undefined)), pkgWhy(pkgResolve(CUSTOM, undefined)), pkgWhy(pkgResolve(CUSTOM, undefined, { rooms: [], last: { process: 'custom', selected_sheet_cards: ['a100'], selected_builders: [], selected_rooms: ['101'] } }))],
  [{ process: 'd1_build', selected_sheet_cards: D1_CORE_CARDS, selected_builders: [], selected_rooms: [] }, ['A Custom Contract needs at least one sheet card or builder ticked'], ['Room 101 is not on this project\'s board']])
eq('select: what a stored contract carries, read back', [selectionFromContract({ process: 'custom', selected_sheet_cards: ['a100', 5], selected_builders: [], selected_rooms: ['105'] }), selectionFromContract({ rooms: [] }), selectionFromContract(null)],
  [{ process: 'custom', selected_sheet_cards: ['a100'], selected_builders: [], selected_rooms: ['105'] }, null, null])
eq('select: the gates of a selection-driven contract look at its rooms and the house; every other contract at every room',
  [gateRoomIds(null, []), gateRoomIds({ process: 'custom', selected_sheet_cards: [], selected_builders: [], selected_rooms: ['103'] }, [{ id: 'a', section_code: '101' }, { id: 'b', section_code: '103' }, { id: 'h', section_code: 'HOUSE' }, { id: 'z', section_code: 'house' }]),
    gateRoomIds({ process: 'd2_to_d3', selected_sheet_cards: [], selected_builders: ['builder-model-tightener'], selected_rooms: [] }, [{ id: 'a', section_code: '101' }])],
  [null, new Set(['b', 'h', 'z']), null])
eq('select: the one-line summary and the room-by-room test', [describeSelection({ selected_sheet_cards: ['a100'], selected_builders: [], selected_rooms: ['101', '103'] }), needsRooms({ selected_sheet_cards: ['a107'], selected_builders: [] }), needsRooms({ selected_sheet_cards: [], selected_builders: ['builder-opening-schedule'] })], ['1 sheet card · 0 builders · 2 rooms', true, false])

// ---- what the lock writes and says ----
const pkgRoomRow = (section_code) => ({ section_code, name: section_code, review_state: 'confirmed', decisions: [], open_questions: [], redline_notes: [], images: [] })
const pkgBase = { project: { name: 'Example', client: null, emitted_version: 1, emitted_at: '2026-12-13T08:00:00.000Z' }, rooms: [pkgRoomRow('HOUSE'), pkgRoomRow('101')], unassigned_images: 0, parked_images: 0 }
const pkgBrief = (c) => buildBriefMd(c).split('\n')
const pkgPlainBrief = pkgBrief(pkgBase)
const pkgD1 = { ...pkgBase, process: 'd1_build', selected_sheet_cards: ['a100', 'a105-a106'], selected_builders: ['builder-material-enscape'], selected_rooms: [], pinned_standards: [{ slug: 'page-a100', version: 5 }, { slug: 'enscape-rendering-pipeline', version: 4 }] }
const pkgD1Brief = pkgBrief(pkgD1)
const pkgBriefAdded = pkgBrief({ ...pkgBase, selected_builders: ['builder-hybrid-framing-check'], pinned_standards: [] })
eq('brief: a contract without a package reads exactly as before', [pkgPlainBrief[0], pkgPlainBrief.some((l) => l.includes('Package'))], ['# Example — D2 Intent Contract (BRIEF)', false])
eq('brief: a Draft 1 core set or Custom contract is titled for it and lists its package', [
  pkgD1Brief[0], pkgD1Brief.find((l) => l.startsWith('## Package')), pkgD1Brief.find((l) => l.startsWith('Process:')),
  pkgD1Brief.some((l) => l === '- Cover Sheet — A100  (`a100`)'), pkgD1Brief.some((l) => l === '- Exterior Elevations — A105, A106  (`a105-a106`)'),
    pkgD1Brief.some((l) => l === '- `page-a100` v5'), pkgD1Brief.some((l) => l === '- `enscape-rendering-pipeline` v4'), pkgD1Brief.some((l) => l.includes('builder-material-enscape')), pkgD1Brief.some((l) => l.startsWith('Only the phases below are compiled'))],
  ['# Example — Draft 1 core set Contract (BRIEF)', '## Package — Draft 1 core set', 'Process: `d1_build` · 2 sheet cards · 1 builder · 0 rooms', true, true, true, true, true, true])
eq('brief: a Custom contract with a room names it', (() => { const b = pkgBrief({ ...pkgBase, process: 'custom', selected_sheet_cards: [], selected_builders: ['builder-interior-room-3d'], selected_rooms: ['101'], pinned_standards: [] }); return [b[0], b.some((l) => l === '- 101 101'), b.some((l) => l.includes('builder-interior-room-3d'))] })(), ['# Example — Custom Contract (BRIEF)', true, true])
eq('brief: builders added to a playbook contract are listed under their own heading', [pkgBriefAdded[0], pkgBriefAdded.some((l) => l.startsWith('## Builders added to this contract')), pkgBriefAdded.some((l) => l.includes('builder-hybrid-framing-check')), pkgBriefAdded.some((l) => l.startsWith('## Package'))], ['# Example — D2 Intent Contract (BRIEF)', true, true, false])
eq('emit-same: another package is another contract; the same package is the same', [sameAsEmitted({ ...EROW, intent_json: pkgBase }, { ...pkgBase, process: 'custom', selected_sheet_cards: ['a100'], selected_builders: [], selected_rooms: [], pinned_standards: [] }, E2next, null), sameAsEmitted({ ...EROW, intent_json: pkgD1 }, { ...pkgD1, project: { ...pkgD1.project, emitted_version: 9, emitted_at: 'later' } }, E2next, null), sameAsEmitted({ ...EROW, intent_json: pkgD1 }, { ...pkgD1, selected_builders: [] }, E2next, null)], [false, true, false])


// ---- SITE (A100.2 Site Plan) vocabulary, emission & C4 approval gate (sitecanvas1-app) ----
eq('site: isSiteSection detects SITE section code or site role', [
  isSiteSection('SITE'),
  isSiteSection(' site '),
  isSiteSection('S1', 'site'),
  isSiteSection('S1', ' SITE '),
  isSiteSection('103', 'kitchen'),
  isSiteSection('HOUSE', null),
], [true, true, true, true, false, false])

eq('site: suggestNeeds2d returns true for explicit SITE section code while preserving HOUSE and generic Site / Exterior', [
  suggestNeeds2d('Site Plan (A100.2)', 'SITE'),
  suggestNeeds2d('A100.2 — Site Plan', ' site '),
  suggestNeeds2d('House-Level (global)', 'HOUSE'),
  suggestNeeds2d('Site / Exterior', 'S1'),
  suggestNeeds2d('Site / Exterior', 'B18'),
], [true, true, false, false, false])

{
  const siteCanvasApproved = {
    approved: true,
    roomVersion: 'v4',
    sheet_url: '/api/canvas/sheets/site_a100_2_v4.png',
    spec: { driveway_width_ft: 16 },
  }
  const siteRoom = vRoom('rsite', 'SITE', 'Site Plan (A100.2)', {
    role: 'site',
    needs_2d: true,
    level: null,
    sheet_group: null,
    model_state: null,
    canvas: siteCanvasApproved,
  })
  const room114 = vRoom('r114', '114', 'Master Bath', {
    role: 'primary-bath',
    needs_2d: true,
    level: 'Level 1',
    sheet_group: 'primary bath',
    model_state: { scanned_at: '2026-12-20T20:00:00Z' },
    canvas: { approved: true, roomVersion: 'v2', sheet_url: '/api/canvas/sheets/114_v2.png', spec: {} },
  })
  const houseR = vRoom('rh', 'HOUSE', 'House-Level (global)')
  const siteDecs = [
    vDec('dsite', 'rsite', 'driveway', '16ft crushed granite loop', 'site.modify'),
    vDec('dhouse_site', 'rh', 'fencing', 'Perimeter ranch fence', 'site.fence'),
    vDec('d114', 'r114', 'vanity', '72in double vanity', 'plumbing.place'),
  ]

  // 1) SITE ticked alone & canvas-approved -> ok: true, valid, zero bogus noLevel/noGroup/scanned_at warnings
  const siteOnly = buildContractV2({
    ...base,
    rooms: [siteRoom, room114, houseR],
    decisions: siteDecs,
    redlines: [],
    opens: [],
    images: [],
    selectedRooms: ['SITE'],
  })
  eq('site v2: standalone SITE ticked & canvas-approved emits cleanly with zero interior warnings', [
    siteOnly.ok,
    validateContractV2(siteOnly.contract, KINDS),
    siteOnly.warnings,
    siteOnly.contract.selected_rooms,
  ], [true, [], [], ['SITE']])

  const emittedSite = siteOnly.contract.rooms.find((r) => r.section_code === 'SITE')
  const unticked114 = siteOnly.contract.rooms.find((r) => r.section_code === '114')
  eq('site v2: SITE room carries in_emission true, canvas.approved true, and keeps SITE work items while HOUSE site.* stays in contract.site', [
    emittedSite.in_emission,
    emittedSite.canvas?.approved,
    emittedSite.work_items.map((w) => [w.kind, w.room, w.acceptance.includes('match locked sheet v4')]),
    siteOnly.contract.site.work_items.map((w) => [w.kind, w.room]),
    unticked114.in_emission,
    unticked114.work_items.length,
  ], [
    true,
    true,
    [['site.modify', 'SITE', true]],
    [['site.fence', 'HOUSE']],
    false,
    0,
  ])

  // 2) SITE + interior rooms all ticked -> still zero bogus SITE warnings; if interior rooms lack level/group, summary warning count is not skewed by SITE
  const allWithLevels = buildContractV2({
    ...base,
    rooms: [siteRoom, room114, houseR],
    decisions: siteDecs,
    redlines: [],
    opens: [],
    images: [],
    selectedRooms: ['114', 'SITE'],
  })
  eq('site v2: SITE + interior room with level/group emits with zero warnings', [
    allWithLevels.ok,
    allWithLevels.warnings,
    allWithLevels.contract.selected_rooms,
  ], [true, [], ['114', 'SITE']])

  const ungroupedInterior = vRoom('r115', '115', 'Pantry', {
    role: 'pantry',
    needs_2d: true,
    level: null,
    sheet_group: null,
    model_state: { scanned_at: '2026-12-20T20:00:00Z' },
  })
  const allWithoutInteriorLevels = buildContractV2({
    ...base,
    rooms: [siteRoom, ungroupedInterior, houseR],
    decisions: [],
    redlines: [],
    opens: [],
    images: [],
  })
  eq('site v2: SITE does not skew emittedRoomsCount for all-interior noLevel/noGroup summary warnings', allWithoutInteriorLevels.warnings, [
    'No room carries a level, so floors and ceilings are compiled as one phase for the whole house.',
    'No room has a sheet group yet, so the sheets are compiled as one phase and the interior sheets are not split by room group.',
  ])

  // 3) SITE unticked (selectedRooms: ['114']) -> SITE has in_emission: false, and unapproved SITE does NOT block approvalCheck when in_package: false
  const siteUnticked = buildContractV2({
    ...base,
    rooms: [{ ...siteRoom, canvas: null }, room114, houseR],
    decisions: siteDecs,
    redlines: [],
    opens: [],
    images: [],
    selectedRooms: ['114'],
  })
  eq('site v2: unticked SITE has in_emission false and selected_rooms excludes SITE', [
    siteUnticked.ok,
    validateContractV2(siteUnticked.contract, KINDS),
    siteUnticked.contract.selected_rooms,
    siteUnticked.contract.rooms.find((r) => r.section_code === 'SITE')?.in_emission,
    siteUnticked.contract.rooms.find((r) => r.section_code === 'SITE')?.work_items.length,
  ], [true, [], ['114'], false, 0])

  const asked = approvalAsked({ key: 'd1_to_d2', title: 'Draft 1 to Draft 2' })
  const look114Only = canvasLook({
    project_id: 'p1',
    rooms: [
      { id: 'SITE', code: 'A100.2', name: 'A100.2 — Site Plan', status: 'draft' },
      { id: '114', code: 'RM 114', name: 'Master Bath', status: 'approved' },
    ],
  }, 'p1')
  const checkSiteUnticked = approvalCheck([
    { section_code: 'SITE', name: 'Site Plan (A100.2)', needs_2d: true, review_state: 'confirmed', in_package: false },
    { section_code: '114', name: 'Master Bath', needs_2d: true, review_state: '2d_approved', in_package: true },
  ], asked, look114Only)
  eq('site approval: unapproved SITE does NOT block approvalCheck when unticked (in_package: false)', [
    checkSiteUnticked.ready,
    checkSiteUnticked.waiting,
  ], [true, []])

  // 4) SITE ticked (selectedRooms: ['SITE']) without canvas approval -> approvalCheck refuses naming SITE
  const checkSiteUnapprovedBoard = approvalCheck([
    { section_code: 'SITE', name: 'Site Plan (A100.2)', needs_2d: true, review_state: 'confirmed', in_package: true },
  ], asked, look114Only)
  eq('site approval: ticked SITE without board+canvas approval refuses naming SITE', [
    checkSiteUnapprovedBoard.ready,
    checkSiteUnapprovedBoard.waiting.map((w) => [w.section_code, w.reason]),
  ], [false, [['SITE', 'board']]])

  const checkSiteUnapprovedCanvas = approvalCheck([
    { section_code: 'SITE', name: 'Site Plan (A100.2)', needs_2d: true, review_state: '2d_approved', in_package: true },
  ], asked, look114Only)
  eq('site approval: ticked SITE agreed on board but draft on canvas refuses naming SITE', [
    checkSiteUnapprovedCanvas.ready,
    checkSiteUnapprovedCanvas.waiting.map((w) => [w.section_code, w.reason]),
  ], [false, [['SITE', 'sheet_not_approved']]])
}

// ---- per-card standards table (2026-12-20, cardpack1-app) ----
{
  const coreKeys = new Set(sheetCards({ twoStory: false, glassWall: false, balcony: false }).map((c) => c.key))
  const tableKeys = Object.keys(SHEET_CARD_DOC_SLUGS)
  eq('cardpack: every key of SHEET_CARD_DOC_SLUGS is a key of CORE',
    [tableKeys.length, tableKeys.filter((k) => !coreKeys.has(k))],
    [11, []])
  const learningsSlugs = Object.values(SHEET_CARD_DOC_SLUGS).flat().filter((s) => s.startsWith('learnings-'))
  eq('cardpack: no learnings- slug appears in SHEET_CARD_DOC_SLUGS',
    learningsSlugs,
    [])
  eq('cardpack: sheetCardPackFor(site) returns the six site documents in table order',
    sheetCardPackFor('site'),
    [
      { slug: 'site-plan-standard' },
      { slug: 'pool-design-standard' },
      { slug: 'page-a100-2' },
      { slug: 'page-a100-3' },
      { slug: 'page-a100-5' },
      { slug: 'procedure-revit-bridge-sloped-site-grading-and-schwan-plan' },
    ])
  eq('cardpack: sheetCardPackFor returns an empty list for interiors and unknown keys',
    [sheetCardPackFor('interiors'), sheetCardPackFor('buildSpecs'), sheetCardPackFor('electrical'), sheetCardPackFor('unknown-card'), sheetCardPackFor('__proto__')],
    [[], [], [], [], []])
  // Stage 3: cards block on ContractV2 + validator
  {
    const unpinned = buildContractV2(base)
    const tableKeys = Object.keys(SHEET_CARD_DOC_SLUGS)
    eq('cardpack v2: without standards rows every cards entry carries slug references only',
      [
        unpinned.ok && Object.keys(unpinned.contract.cards || {}).sort(),
        unpinned.ok && Object.values(unpinned.contract.cards || {}).flatMap((b) => b.context_pack).every((ref) => Object.keys(ref).length === 1 && typeof ref.slug === 'string'),
        unpinned.ok && unpinned.contract.cards.site.context_pack,
      ],
      [
        [...tableKeys].sort(),
        true,
        [
          { slug: 'site-plan-standard' },
          { slug: 'pool-design-standard' },
          { slug: 'page-a100-2' },
          { slug: 'page-a100-3' },
          { slug: 'page-a100-5' },
          { slug: 'procedure-revit-bridge-sloped-site-grading-and-schwan-plan' },
        ],
      ])

    const allCardSlugs = [...new Set(Object.values(SHEET_CARD_DOC_SLUGS).flat())]
    const stdRows = allCardSlugs.map((slug, idx) => ({ slug, title: 'Title ' + slug, version: idx + 2 }))
    const pinned = buildContractV2({ ...base, standards: stdRows })
    const allCardRefs = pinned.ok ? Object.values(pinned.contract.cards || {}).flatMap((b) => b.context_pack) : []
    eq('cardpack v2: with standards rows every cards entry carries title and version, and passes validator after JSON round-trip',
      [
        allCardRefs.length > 0 && allCardRefs.every((ref) => typeof ref.version === 'number' && ref.version >= 2 && ref.title === 'Title ' + ref.slug),
        validateContractV2(JSON.parse(JSON.stringify(pinned.contract)), KINDS),
      ],
      [true, []])

    const withoutCards = JSON.parse(JSON.stringify(unpinned.contract))
    delete withoutCards.cards
    const badNotObj = JSON.parse(JSON.stringify(unpinned.contract))
    badNotObj.cards = []
    const badEntry = JSON.parse(JSON.stringify(unpinned.contract))
    badEntry.cards.site = 'wrong'
    const badList = JSON.parse(JSON.stringify(unpinned.contract))
    badList.cards.site = { context_pack: 'not-a-list' }
    const badRef = JSON.parse(JSON.stringify(unpinned.contract))
    badRef.cards.site.context_pack = [{ title: 'missing-slug' }]
    eq('cardpack v2: validator accepts a contract without cards and rejects malformed cards entries',
      [
        validateContractV2({ ...withoutCards, sha256_intent: contractSha(withoutCards) }, KINDS),
        validateContractV2({ ...badNotObj, sha256_intent: contractSha(badNotObj) }, KINDS),
        validateContractV2({ ...badEntry, sha256_intent: contractSha(badEntry) }, KINDS),
        validateContractV2({ ...badList, sha256_intent: contractSha(badList) }, KINDS),
        validateContractV2({ ...badRef, sha256_intent: contractSha(badRef) }, KINDS),
      ],
      [
        [],
        ['cards must be an object'],
        ['cards.site must be an object'],
        ['cards.site.context_pack must be a list'],
        ['cards.site.context_pack entries must carry a slug'],
      ])
  }
}

// ---- CONCEPT (House Concept & Massing) vocabulary (conceptwire1-app) ----
eq('concept: concept is in ROOM_ROLES and normalises cleanly with null sheet-group suggestion', [
  ROOM_ROLES.includes('concept'),
  normaliseRole('concept'),
  normaliseRole(' CONCEPT '),
  suggestSheetGroup('concept'),
  suggestSheetGroup(' CONCEPT '),
], [true, 'concept', 'concept', null, null])

eq('concept: isConceptSection detects CONCEPT section code or concept role', [
  isConceptSection('CONCEPT'),
  isConceptSection(' concept '),
  isConceptSection('C1', 'concept'),
  isConceptSection('C1', ' CONCEPT '),
  isConceptSection('103', 'kitchen'),
  isConceptSection('SITE', 'site'),
  isConceptSection('HOUSE', null),
], [true, true, true, true, false, false, false])

eq('concept: suggestNeeds2d returns true for CONCEPT even when name starts with House', [
  suggestNeeds2d('House Concept & Massing', 'CONCEPT'),
  suggestNeeds2d('Concept Sheet', ' concept '),
  suggestNeeds2d('House-Level (global)', 'HOUSE'),
  suggestNeeds2d('Site / Exterior', 'S1'),
], [true, true, false, false])

// ---- CONCEPT (House Concept & Massing) emission & approval gate (conceptwire1-app) ----
{
  const conceptCanvasApproved = {
    approved: true,
    roomVersion: 'v2',
    sheet_url: '/api/canvas/sheets/prelock_p1_CONCEPT_sheet_v2.png',
    spec: { roof_pitch: '8:12' },
  }
  const conceptRoom = vRoom('rconcept', 'CONCEPT', 'House Concept & Massing', {
    role: 'concept',
    needs_2d: true,
    level: null,
    sheet_group: null,
    model_state: null,
    canvas: conceptCanvasApproved,
  })
  const room114 = vRoom('r114', '114', 'Master Bath', {
    role: 'primary-bath',
    needs_2d: true,
    level: 'Level 1',
    sheet_group: 'primary bath',
    model_state: { scanned_at: '2026-12-20T20:00:00Z' },
    canvas: { approved: true, roomVersion: 'v2', sheet_url: '/api/canvas/sheets/114_v2.png', spec: {} },
  })
  const houseR = vRoom('rh', 'HOUSE', 'House-Level (global)')
  const conceptDecs = [
    vDec('dconcept', 'rconcept', 'massing', 'Two-storey gable main volume with lower garage wing', 'structure.modify'),
    vDec('d114', 'r114', 'vanity', '72in double vanity', 'plumbing.place'),
  ]

  // 1) CONCEPT ticked and approved on the canvas: valid, zero interior warnings, in_emission true, canvas.approved true, selected_rooms holds CONCEPT, work items keep room: "CONCEPT"
  const conceptOnly = buildContractV2({
    ...base,
    rooms: [conceptRoom, room114, houseR],
    decisions: conceptDecs,
    redlines: [],
    opens: [],
    images: [],
    selectedRooms: ['CONCEPT'],
  })
  eq('concept v2: standalone CONCEPT ticked & canvas-approved emits cleanly with zero interior warnings', [
    conceptOnly.ok,
    validateContractV2(conceptOnly.contract, KINDS),
    conceptOnly.warnings,
    conceptOnly.contract.selected_rooms,
  ], [true, [], [], ['CONCEPT']])

  const emittedConcept = conceptOnly.contract.rooms.find((r) => r.section_code === 'CONCEPT')
  const unticked114 = conceptOnly.contract.rooms.find((r) => r.section_code === '114')
  eq('concept v2: CONCEPT room carries in_emission true, canvas.approved true, and work items keep room CONCEPT', [
    emittedConcept.in_emission,
    emittedConcept.canvas?.approved,
    emittedConcept.work_items.map((w) => [w.kind, w.room, w.acceptance.includes('match locked sheet v2')]),
    unticked114.in_emission,
    unticked114.work_items.length,
  ], [
    true,
    true,
    [['structure.modify', 'CONCEPT', true]],
    false,
    0,
  ])

  // Warning counts stay right for the other rooms (CONCEPT does not skew emittedRoomsCount)
  const ungroupedInterior = vRoom('r115', '115', 'Pantry', {
    role: 'pantry',
    needs_2d: true,
    level: null,
    sheet_group: null,
    model_state: { scanned_at: '2026-12-20T20:00:00Z' },
  })
  const conceptPlusUngrouped = buildContractV2({
    ...base,
    rooms: [conceptRoom, ungroupedInterior, houseR],
    decisions: [],
    redlines: [],
    opens: [],
    images: [],
  })
  eq('concept v2: CONCEPT does not skew emittedRoomsCount for interior noLevel/noGroup summary warnings', conceptPlusUngrouped.warnings, [
    'No room carries a level, so floors and ceilings are compiled as one phase for the whole house.',
    'No room has a sheet group yet, so the sheets are compiled as one phase and the interior sheets are not split by room group.',
  ])

  // 2) CONCEPT present and not ticked: in_emission false, selected_rooms without it, unapproved page does not block
  const conceptUnticked = buildContractV2({
    ...base,
    rooms: [{ ...conceptRoom, canvas: null }, room114, houseR],
    decisions: conceptDecs,
    redlines: [],
    opens: [],
    images: [],
    selectedRooms: ['114'],
  })
  eq('concept v2: unticked CONCEPT has in_emission false and selected_rooms excludes CONCEPT', [
    conceptUnticked.ok,
    validateContractV2(conceptUnticked.contract, KINDS),
    conceptUnticked.contract.selected_rooms,
    conceptUnticked.contract.rooms.find((r) => r.section_code === 'CONCEPT')?.in_emission,
    conceptUnticked.contract.rooms.find((r) => r.section_code === 'CONCEPT')?.work_items.length,
  ], [true, [], ['114'], false, 0])

  const lookDraftConcept = canvasLook({
    project_id: 'p1',
    rooms: [
      { id: 'CONCEPT', room: 'CONCEPT', name: 'House Concept & Massing', status: 'draft' },
      { id: '114', code: 'RM 114', name: 'Master Bath', status: 'approved' },
    ],
  }, 'p1')
  const checkConceptUntickedD1D2 = approvalCheck([
    { section_code: 'CONCEPT', name: 'House Concept & Massing', needs_2d: true, review_state: 'confirmed', in_package: false },
    { section_code: '114', name: 'Master Bath', needs_2d: true, review_state: '2d_approved', in_package: true },
  ], approvalAsked({ key: 'd1_to_d2', title: 'Draft 1 to Draft 2' }), lookDraftConcept)
  const checkConceptUntickedD1 = approvalCheck([
    { section_code: 'CONCEPT', name: 'House Concept & Massing', needs_2d: true, review_state: 'confirmed', in_package: false },
  ], approvalAsked({ key: 'd1_build', title: '0 to Draft 1' }), lookDraftConcept)
  eq('concept approval: unapproved CONCEPT does NOT block emit when unticked (in_package: false)', [
    checkConceptUntickedD1D2.ready,
    checkConceptUntickedD1D2.waiting,
    checkConceptUntickedD1.ready,
    checkConceptUntickedD1.waiting,
  ], [true, [], true, []])

  // 3) CONCEPT ticked without an approved page: approval check refuses and names CONCEPT (both d1_to_d2 and d1_build)
  const checkConceptUnapprovedBoard = approvalCheck([
    { section_code: 'CONCEPT', name: 'House Concept & Massing', needs_2d: true, review_state: 'confirmed', in_package: true },
  ], approvalAsked({ key: 'd1_build', title: '0 to Draft 1' }), lookDraftConcept)
  const checkConceptUnapprovedCanvas = approvalCheck([
    { section_code: 'CONCEPT', name: 'House Concept & Massing', needs_2d: true, review_state: '2d_approved', in_package: true },
  ], approvalAsked({ key: 'd1_build', title: '0 to Draft 1' }), lookDraftConcept)
  eq('concept approval: ticked CONCEPT without board or canvas approval refuses naming CONCEPT even on d1_build', [
    checkConceptUnapprovedBoard.ready,
    checkConceptUnapprovedBoard.waiting.map((w) => [w.section_code, w.reason]),
    checkConceptUnapprovedCanvas.ready,
    checkConceptUnapprovedCanvas.waiting.map((w) => [w.section_code, w.reason]),
  ], [false, [['CONCEPT', 'board']], false, [['CONCEPT', 'sheet_not_approved']]])

  // 4) Selection with d1_build and CONCEPT ticked is valid (with core cards or standalone B0), while interior rooms still rejected
  const knownWithConcept = { rooms: ['CONCEPT', '101', 'HOUSE'], last: null }
  eq('concept select: d1_build accepts CONCEPT ticked alongside core cards or standalone, while still refusing interior rooms', [
    resolveSelection(D1_BUILD, { cards: D1_CORE_CARDS, builders: [], rooms: ['CONCEPT'] }, knownWithConcept),
    resolveSelection(D1_BUILD, { cards: [], builders: [], rooms: ['CONCEPT'] }, knownWithConcept),
    resolveSelection(D1_BUILD, { cards: ['a100'], builders: [], rooms: ['CONCEPT', '101'] }, knownWithConcept),
  ], [
    { ok: true, selection: { process: 'd1_build', selected_sheet_cards: D1_CORE_CARDS, selected_builders: [], selected_rooms: ['CONCEPT'] } },
    { ok: true, selection: { process: 'd1_build', selected_sheet_cards: [], selected_builders: [], selected_rooms: ['CONCEPT'] } },
    { ok: false, errors: ['The Draft 1 core set takes no rooms: untick the rooms'] },
  ])
}


// ---- sheetpick4app (2026-12-21): d1_to_d2 sheet-card selection, MEP grey-out, unified standards, ROOM_FILE_BY_ROLE, board_card ----
{
  // Every card in SHEET_CARDS has non-empty unified standards including at least one page-* slug
  eq('sheetpick4: every one of the 17 sheet cards has non-empty standards and a page-* standard', [
    SHEET_CARDS.every((c) => Array.isArray(c.standards) && c.standards.length > 0),
    SHEET_CARDS.every((c) => c.standards.some((s) => s.startsWith('page-'))),
    SHEET_CARDS.filter((c) => ['a100-1', 'a106-4', 'a106-6-8', 'a107', 'a100-4', 'a105-1', 'a106-5', 'a400'].includes(c.key)).every((c) => c.standards.length > 0),
  ], [true, true, true])

  // New sheet cards a100-4, a105-1, a106-5, a400 carry exact sheets, boardCard, and standards
  const byKey = new Map(SHEET_CARDS.map((c) => [c.key, c]))
  eq('sheetpick4: 4 new sheet checkboxes (a100-4, a105-1, a106-5, a400) match board cards and page standards', [
    [byKey.get('a100-4')?.sheets, byKey.get('a100-4')?.boardCard, byKey.get('a100-4')?.standards],
    [byKey.get('a105-1')?.sheets, byKey.get('a105-1')?.boardCard, byKey.get('a105-1')?.standards],
    [byKey.get('a106-5')?.sheets, byKey.get('a106-5')?.boardCard, byKey.get('a106-5')?.standards],
    [byKey.get('a400')?.sheets, byKey.get('a400')?.boardCard, byKey.get('a400')?.standards.includes('page-a400-stairs')],
  ], [
    [['A100.4'], 'generalNotes', ['page-a100-4']],
    [['A105.1'], 'materials', ['page-a105-1', 'exterior-elevations-cuts-details']],
    [['A106.5'], 'energy', ['page-a106-5', 'details-standard']],
    [['A400'], 'details', true],
  ])

  // deubner-master-procedures and site standards in SHEET_CARD_DOC_SLUGS
  eq('sheetpick4: deubner-master-procedures on elevations/sections/details/roof and pool-design-standard + page-a100-5 on site', [
    ['elevations', 'sections', 'details', 'roof'].every((k) => SHEET_CARD_DOC_SLUGS[k].includes('deubner-master-procedures')),
    SHEET_CARD_DOC_SLUGS.site.includes('pool-design-standard'),
    SHEET_CARD_DOC_SLUGS.site.includes('page-a100-5'),
  ], [true, true, true])

  // ROOM_FILE_BY_ROLE new mappings
  eq('sheetpick4: ROOM_FILE_BY_ROLE maps foyer, entry, workshop, game-room/media-bar, and commercial-bar', [
    roomFileForRole('foyer'),
    roomFileForRole('entry'),
    roomFileForRole('workshop'),
    roomFileForRole('game-room'),
    roomFileForRole('media-bar'),
    roomFileForRole('commercial-bar'),
    roomFileForRole('bar'),
    ROOM_FILE_BY_ROLE.foyer,
  ], [
    'room-foyers',
    'room-foyers',
    'room-workshops',
    'room-media-bars',
    'room-media-bars',
    'room-commercial-bars',
    'room-bars',
    'room-foyers',
  ])

  // d1_to_d2 sheet cards & MEP grey-out
  const knownD2 = { rooms: ['106', '113', 'SITE', 'HOUSE'], last: null, board: 'rooms' }
  eq('sheetpick4: d1_to_d2 shows all 17 cards, disables the 3 MEP cards, and allows 14 non-MEP cards', [
    offersSheetCards(D1_TO_D2),
    cardsShown(D1_TO_D2).length,
    cardsAllowed(D1_TO_D2).length,
    D1_TO_D2_DEFERRED_CARDS.map((k) => [isCardDisabled(D1_TO_D2, k), cardDisabledReason(D1_TO_D2, k), isCardDisabled(CUSTOM, k)]),
  ], [
    true,
    17,
    14,
    D1_TO_D2_DEFERRED_CARDS.map(() => [true, D1_TO_D2_DEFERRED_NOTE, false]),
  ])

  eq('sheetpick4: d1_to_d2 resolveSelection allows sheet-only, room-only, sheet+room, and whole-house', [
    resolveSelection(D1_TO_D2, { cards: ['a105-a106'], rooms: [] }, knownD2),
    resolveSelection(D1_TO_D2, { cards: [], rooms: ['113'] }, knownD2),
    resolveSelection(D1_TO_D2, { cards: ['a105-a106', 'a400'], rooms: ['113'] }, knownD2),
    resolveSelection(D1_TO_D2, { cards: [], rooms: ['106', '113', 'SITE'] }, knownD2),
  ], [
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a105-a106'], selected_builders: [], selected_rooms: [] } },
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: [], selected_builders: [], selected_rooms: ['113'] } },
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a105-a106', 'a400'], selected_builders: [], selected_rooms: ['113'] } },
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: [], selected_builders: [], selected_rooms: ['106', '113', 'SITE'] } },
  ])

  eq('sheetpick4: d1_to_d2 refuses 0-picked, refuses a107 without a room, and refuses all 3 MEP cards while custom allows them', [
    resolveSelection(D1_TO_D2, { cards: [], builders: [], rooms: [] }, knownD2).ok,
    resolveRoomMenuSelection(D1_TO_D2, { cards: ['a107'], builders: [], rooms: [] }, knownD2),
    ...D1_TO_D2_DEFERRED_CARDS.map((k) => [resolveSelection(D1_TO_D2, { cards: [k] }, knownD2).ok, resolveSelection(CUSTOM, { cards: [k] }, knownD2).ok]),
  ], [
    false,
    { ok: false, errors: ['Interior Room Sheets works room by room: pick at least one room'] },
    [false, true],
    [false, true],
    [false, true],
  ])

  // defaultRoomMenuSelection preserves sheet-only selection (selected_rooms: []) across reloads
  eq('sheetpick4: defaultRoomMenuSelection preserves sheet-only d1_to_d2 selection without re-ticking all rooms',
    defaultRoomMenuSelection(D1_TO_D2, { process: 'd1_to_d2', selected_sheet_cards: ['a105-a106'], selected_builders: [], selected_rooms: [] }, ['106', '113'], 'rooms'),
    { process: 'd1_to_d2', selected_sheet_cards: ['a105-a106'], selected_builders: [], selected_rooms: [] })

  // sectionsdefer2: Building Sections (a106-4) readiness lock on d1_to_d2
  const secRooms = ['HOUSE', 'SITE', 'CONCEPT', '101', '106', '113']
  const lockAllMissing = buildingSectionsLock(D1_TO_D2, [], secRooms)
  const lockOneMissing = buildingSectionsLock(D1_TO_D2, ['101', '113'], secRooms)
  const lockAllPicked = buildingSectionsLock(D1_TO_D2, ['101', '106', '113'], secRooms)
  const lockUnusedBuiltArg = buildingSectionsLock(D1_TO_D2, ['101'], secRooms, ['106', '113'])
  const lockNoBoardRooms = buildingSectionsLock(D1_TO_D2, [], ['HOUSE', 'SITE'])
  const lockCustom = buildingSectionsLock(CUSTOM, [], secRooms)
  eq('sectionsdefer2: buildingSectionsLock locks when 1 or all rooms are missing (naming count), unlocks when every room is picked, and never locks custom', [
    BUILDING_SECTIONS_CARD,
    [lockAllMissing.locked, lockAllMissing.totalRooms, lockAllMissing.missingCount, lockAllMissing.missingRooms, Boolean(lockAllMissing.reason && lockAllMissing.reason.includes('3 rooms missing'))],
    [lockOneMissing.locked, lockOneMissing.totalRooms, lockOneMissing.missingCount, lockOneMissing.missingRooms, Boolean(lockOneMissing.reason && lockOneMissing.reason.includes('1 room missing'))],
    lockAllPicked,
    [lockUnusedBuiltArg.locked, lockUnusedBuiltArg.missingCount],
    [lockNoBoardRooms.locked, lockNoBoardRooms.totalRooms, Boolean(lockNoBoardRooms.reason && lockNoBoardRooms.reason.includes('0 rooms on the board'))],
    lockCustom,
    isCardDisabled(D1_TO_D2, 'a106-4'),
    isCardDisabled(D1_TO_D2, 'a105-a106'),
    D1_TO_D2_DEFERRED_CARDS.map((k) => isCardDisabled(D1_TO_D2, k)),
  ], [
    'a106-4',
    [true, 3, 3, ['101', '106', '113'], true],
    [true, 3, 1, ['106'], true],
    { locked: false, totalRooms: 3, missingRooms: [], missingCount: 0, reason: null },
    [true, 2],
    [true, 0, true],
    { locked: false, totalRooms: 0, missingRooms: [], missingCount: 0, reason: null },
    false,
    false,
    [true, true, true],
  ])

  const secKnown3 = { rooms: ['101', '106', '113', 'SITE', 'HOUSE'], last: null, board: 'rooms' }
  const refAllMissing = resolveSelection(D1_TO_D2, { cards: ['a106-4'], rooms: [] }, secKnown3)
  const refOneMissing = resolveRoomMenuSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '113'] }, secKnown3)
  const okAllPicked = resolveSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '106', '113'] }, secKnown3)
  const okCustomZeroRooms = resolveSelection(CUSTOM, { cards: ['a106-4'], rooms: [] }, secKnown3)
  eq('sectionsdefer2: resolveSelection refuses a106-4 on d1_to_d2 when rooms are missing (naming page, count, and fix) and accepts when all rooms are picked or on custom', [
    refAllMissing.ok,
    !refAllMissing.ok && refAllMissing.errors[0].includes('Building Sections') && refAllMissing.errors[0].includes('a106-4') && refAllMissing.errors[0].includes('3 rooms missing'),
    refOneMissing.ok,
    !refOneMissing.ok && refOneMissing.errors[0].includes('Building Sections') && refOneMissing.errors[0].includes('a106-4') && refOneMissing.errors[0].includes('1 room missing'),
    okAllPicked,
    okCustomZeroRooms,
  ], [
    false,
    true,
    false,
    true,
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: ['101', '106', '113'] } },
    { ok: true, selection: { process: 'custom', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: [] } },
  ])

  // sectionsdefer3: non-canonical room codes carrying role 'site' (B18) or 'concept' (C01)
  const realThree = [
    { section_code: 'HOUSE', role: null },
    { section_code: '101', role: 'foyer' },
    { section_code: '106', role: 'kitchen' },
    { section_code: '113', role: 'primary-bath' },
  ]
  const boardWithB18Site = [...realThree, { section_code: 'B18', role: 'site' }]
  const boardWithC01Concept = [...realThree, { section_code: 'C01', role: 'concept' }]
  const boardWithBothNonRooms = [...realThree, { section_code: 'B18', role: 'site' }, { section_code: 'C01', role: 'concept' }]
  const lockB18Unticked = buildingSectionsLock(D1_TO_D2, ['101', '106', '113'], boardWithB18Site)
  const lockC01Unticked = buildingSectionsLock(D1_TO_D2, ['101', '106', '113'], boardWithC01Concept)
  const lockBothTicked = buildingSectionsLock(D1_TO_D2, ['101', '106', '113', 'B18', 'C01'], boardWithBothNonRooms)
  const lockRealMissingBesideNonRooms = buildingSectionsLock(D1_TO_D2, ['101', '113'], boardWithBothNonRooms)
  const selB18Unticked = resolveSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '106', '113'] }, { rooms: boardWithB18Site, last: null })
  const menuB18Unticked = resolveRoomMenuSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '106', '113'] }, { rooms: boardWithB18Site, last: null, board: 'rooms' })
  const selC01Unticked = resolveSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '106', '113'] }, { rooms: boardWithC01Concept, last: null })
  const menuC01Unticked = resolveRoomMenuSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '106', '113'] }, { rooms: boardWithC01Concept, last: null, board: 'rooms' })
  const selBothTicked = resolveSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '106', '113', 'B18', 'C01'] }, { rooms: boardWithBothNonRooms, last: null })
  const menuBothTicked = resolveRoomMenuSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '106', '113', 'B18', 'C01'] }, { rooms: boardWithBothNonRooms, last: null, board: 'rooms' })
  const selRealMissingBesideNonRooms = resolveSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '113'] }, { rooms: boardWithBothNonRooms, last: null })
  const menuRealMissingBesideNonRooms = resolveRoomMenuSelection(D1_TO_D2, { cards: ['a106-4'], rooms: ['101', '113'] }, { rooms: boardWithBothNonRooms, last: null, board: 'rooms' })
  const selCustomWithRoleRefs = resolveSelection(CUSTOM, { cards: ['a107'], rooms: ['101'] }, { rooms: boardWithBothNonRooms, last: null })
  const menuD2D3WithRoleRefs = resolveRoomMenuSelection('d2_to_d3', { rooms: ['101'] }, { rooms: boardWithBothNonRooms, last: null, board: 'rooms' })
  const defMenuWithRoleRefs = defaultRoomMenuSelection(D1_TO_D2, null, boardWithB18Site, 'rooms')
  eq('sectionsdefer3: non-room rows with role site (B18) or concept (C01) are never counted as missing house rooms in buildingSectionsLock, resolveSelection, or resolveRoomMenuSelection', [
    lockB18Unticked,
    lockC01Unticked,
    lockBothTicked,
    [lockRealMissingBesideNonRooms.locked, lockRealMissingBesideNonRooms.totalRooms, lockRealMissingBesideNonRooms.missingCount, lockRealMissingBesideNonRooms.missingRooms],
    selB18Unticked,
    menuB18Unticked,
    selC01Unticked,
    menuC01Unticked,
    selBothTicked,
    menuBothTicked,
    [!selRealMissingBesideNonRooms.ok && selRealMissingBesideNonRooms.errors[0].includes('1 room missing') && selRealMissingBesideNonRooms.errors[0].includes('tick all 3 rooms'), !menuRealMissingBesideNonRooms.ok && menuRealMissingBesideNonRooms.errors[0].includes('1 room missing') && menuRealMissingBesideNonRooms.errors[0].includes('tick all 3 rooms')],
    [selCustomWithRoleRefs.ok, menuD2D3WithRoleRefs.ok, defMenuWithRoleRefs?.selected_rooms],
  ], [
    { locked: false, totalRooms: 3, missingRooms: [], missingCount: 0, reason: null },
    { locked: false, totalRooms: 3, missingRooms: [], missingCount: 0, reason: null },
    { locked: false, totalRooms: 3, missingRooms: [], missingCount: 0, reason: null },
    [true, 3, 1, ['106']],
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: ['101', '106', '113'] } },
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: ['101', '106', '113'] } },
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: ['101', '106', '113'] } },
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: ['101', '106', '113'] } },
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: ['101', '106', '113', 'B18', 'C01'] } },
    { ok: true, selection: { process: 'd1_to_d2', selected_sheet_cards: ['a106-4'], selected_builders: [], selected_rooms: ['101', '106', '113', 'B18', 'C01'] } },
    [true, true],
    [true, true, ['101', '106', '113', 'B18']],
  ])

  // WorkItem.board_card stamping + ContractV2 selection fields
  const bcBuilt = buildContractV2({
    ...base,
    decisions: [
      vDec('bc1', 'rh', 'west stone', 'Darker gray stone', 'sheet.annotate', { sheet_code: 'A105' }),
      vDec('bc2', 'rh', 'front elevation', 'Hide soffits', 'sheet.annotate', { params: { board_card: 'elevations' } }),
      vDec('bc3', 'rh', 'A400 stair detail', 'Show riser count', 'sheet.annotate'),
      vDec('bc4', 'rh', 'cabinet wood', 'White oak house-wide', 'finish.material'),
      vDec('bc5', 'r1', 'island', '84x42', 'casework.place'),
      vDec('bc6', 'rh', 'driveway', '16ft loop', 'site.modify'),
    ],
    redlines: [],
    selection: {
      process: 'd1_to_d2',
      selected_sheet_cards: ['a105-a106', 'a400'],
      selected_builders: [],
      pinned_standards: [{ slug: 'page-a105', version: 15 }, { slug: 'page-a400-stairs', version: 2 }],
    },
  })
  eq('sheetpick4: emit-v2 stamps board_card when known without guessing ambiguous house prose, and validates selection fields', [
    bcBuilt.ok,
    validateContractV2(bcBuilt.contract, KINDS),
    bcBuilt.contract.process,
    bcBuilt.contract.selected_sheet_cards,
    bcBuilt.contract.pinned_standards,
    bcBuilt.contract.house.work_items.map((w) => [w.summary.split(':')[0], w.board_card ?? null]),
    bcBuilt.contract.rooms.find((r) => r.section_code === '201')?.work_items[0]?.board_card,
    bcBuilt.contract.site.work_items[0]?.board_card,
  ], [
    true,
    [],
    'd1_to_d2',
    ['a105-a106', 'a400'],
    [{ slug: 'page-a105', version: 15 }, { slug: 'page-a400-stairs', version: 2 }],
    [
      ['west stone', 'elevations'],
      ['front elevation', 'elevations'],
      ['A400 stair detail', 'details'],
      ['cabinet wood', null],
    ],
    'interiors',
    'site',
  ])
}

process.exit(fails ? 1 : 0)
