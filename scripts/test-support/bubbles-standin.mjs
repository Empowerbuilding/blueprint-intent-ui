// Stand-in Blueprint Canvas Engine for bubblesbuild1b (SPEC.md §§3, 5.1, 5.3).
// Runs 100% locally in R/work/, makes ZERO paid/LLM/image/Revit calls, never touches live engine.

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import {
  autoFitOutlines,
  bubbleRadiusFt,
  conceptToBubbles,
  detectOutlineConflicts,
  makeBubble,
  polygonBounds,
  rectToPolygon,
  seedMichaelStarter,
  snapHalfFt,
  suggestDefaultGlassNotes,
} from '../../src/lib/concept-bubbles/model.ts'
import { UNCONDITIONED_KINDS } from '../../src/lib/concept-bubbles/types.ts'
import { CATALOG_PLANS_55 } from '../../src/lib/concept-bubbles/catalog-plans.ts'
import os from 'node:os'

const WORK_DIR = process.env.STANDIN_WORK_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'bubbles-standin-'))
const PROJECTS_DIR = path.join(WORK_DIR, 'projects')
const SHEETS_DIR = path.join(WORK_DIR, 'sheets')
const FIXTURES_DIR = path.join(WORK_DIR, 'fixtures')
fs.mkdirSync(PROJECTS_DIR, { recursive: true })
fs.mkdirSync(SHEETS_DIR, { recursive: true })

const CAMPFIRE_FIXTURE = {"schema": "concept-canvas/1", "brief": {"target_living_sf": 1550.0, "bedrooms": 2, "full_baths": 2, "half_baths": 0, "storeys": 1, "frame": "hybrid_steel_wood", "style_words": ["modern_barn", "shed_roof", "two_tone_metal", "timber_porch"]}, "footprint_ft": [[0, 0], [42, 0], [42, 48], [0, 48]], "storeys": [{"id": "L1", "revit_level": "Level 1.0", "elevation_ft": 0.0, "plate_height_ft": 10.5, "envelope_ft": [[0, 0], [42, 0], [42, 48], [0, 48]]}], "rooms": [{"code": "101", "name": "Garage", "storey": "L1", "kind": "garage", "conditioned": false, "rect_ft": [18, 0, 24, 20], "ceiling": "flat"}, {"code": "102", "name": "Foyer", "storey": "L1", "kind": "foyer", "conditioned": true, "rect_ft": [28, 20, 14, 5], "ceiling": "vaulted"}, {"code": "103", "name": "Mud / Laundry", "storey": "L1", "kind": "laundry", "conditioned": true, "rect_ft": [18, 20, 10, 5], "ceiling": "flat"}, {"code": "104", "name": "Bedroom 2", "storey": "L1", "kind": "bed", "conditioned": true, "rect_ft": [0, 0, 14, 14], "ceiling": "flat"}, {"code": "105", "name": "Closet 2", "storey": "L1", "kind": "closet", "conditioned": true, "rect_ft": [14, 0, 4, 14], "ceiling": "flat"}, {"code": "106", "name": "Hall Bath", "storey": "L1", "kind": "bath", "conditioned": true, "rect_ft": [0, 14, 10, 6], "ceiling": "flat"}, {"code": "107", "name": "Pantry", "storey": "L1", "kind": "pantry", "conditioned": true, "rect_ft": [0, 20, 10, 5], "ceiling": "flat"}, {"code": "108", "name": "Hall", "storey": "L1", "kind": "hall", "conditioned": true, "rect_ft": [10, 14, 8, 11], "ceiling": "flat"}, {"code": "109", "name": "Great Room", "storey": "L1", "kind": "great_room", "conditioned": true, "rect_ft": [24, 25, 18, 23], "ceiling": "vaulted"}, {"code": "110", "name": "Kitchen", "storey": "L1", "kind": "kitchen", "conditioned": true, "rect_ft": [14, 25, 10, 13], "ceiling": "vaulted"}, {"code": "111", "name": "Dining", "storey": "L1", "kind": "dining", "conditioned": true, "rect_ft": [14, 38, 10, 10], "ceiling": "vaulted"}, {"code": "112", "name": "Primary Bedroom", "storey": "L1", "kind": "primary_bed", "conditioned": true, "rect_ft": [0, 34, 14, 14], "ceiling": "flat"}, {"code": "113", "name": "Primary Bath", "storey": "L1", "kind": "bath", "conditioned": true, "rect_ft": [0, 25, 9, 9], "ceiling": "flat"}, {"code": "114", "name": "Primary Closet", "storey": "L1", "kind": "closet", "conditioned": true, "rect_ft": [9, 25, 5, 9], "ceiling": "flat"}], "roof": [{"id": "roof_garage_wing", "storey": "L1", "type": "shed", "ridge_axis": "X", "footprint_rect_ft": [0, 0, 42, 25], "pitch_in_12": 3.25, "overhang_ft": 1.5, "heel_offset_ft": 0.5}, {"id": "roof_living_wing", "storey": "L1", "type": "shed", "ridge_axis": "Y", "footprint_rect_ft": [0, 25, 42, 23], "pitch_in_12": 1.0, "overhang_ft": 1.25, "heel_offset_ft": 2.0}], "parking_and_porches": {"parking": {"type": "garage", "bays": 2, "door_face": "E", "door_look": "full_view_glass", "rect_ft": [18, 0, 24, 20]}, "porches": [{"id": "porch_front", "name": "Covered Front Porch", "rect_ft": [42, 25, 8, 23], "roof_type": "shed", "pitch_in_12": 3.0, "plate_height_ft": 9.0}], "porch_drop_in": 5.0}, "lot": null}
const CATALOG_FULL = fs.existsSync(path.join(FIXTURES_DIR, 'catalog_55_full.json'))
  ? JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, 'catalog_55_full.json'), 'utf8'))
  : {
      summary: CATALOG_PLANS_55,
      plans: Object.fromEntries(
        CATALOG_PLANS_55.map((p) => [
          p.slug,
          {
            ...p,
            rooms: [
              { id: '1', name: 'Great Room', level: 'Level 1', zone: 'living', area_sf: 380, center: [24, 32] },
              { id: '2', name: 'Kitchen', level: 'Level 1', zone: 'living', area_sf: 180, center: [36, 22] },
              { id: '3', name: 'Master Suite', level: 'Level 1', zone: 'living', area_sf: 240, center: [10, 32] },
              { id: '4', name: 'Master Bath', level: 'Level 1', zone: 'living', area_sf: 110, center: [10, 20] },
              { id: '5', name: 'Garage', level: 'Level 1', zone: 'garage', area_sf: 480, center: [36, 2] },
            ],
          },
        ]),
      ),
    }
export function getStandinWorkDir() { return WORK_DIR }

/** Minimal pure-Node PNG generator (RGBA solid/grid architectural sheet preview, 0 external deps). */
function makeSheetPngBuffer(width = 960, height = 672, versionNum = 1) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  const accentR = (40 + versionNum * 37) % 180 + 50
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1)
    raw[rowStart] = 0
    for (let x = 0; x < width; x++) {
      const p = rowStart + 1 + x * 4
      const border = x < 16 || x >= width - 16 || y < 16 || y >= height - 16
      const planBox = x >= 60 && x <= 520 && y >= 80 && y <= 560
      const boxEdge =
        planBox && (x === 60 || x === 520 || y === 80 || y === 560 || x === 290 || y === 320)
      const massBox = x >= 560 && x <= 900 && (y >= 80 && y <= 300 || y >= 340 && y <= 560)
      const grid = x % 40 === 0 || y % 40 === 0
      if (border) {
        raw[p] = 212; raw[p + 1] = 175; raw[p + 2] = 55; raw[p + 3] = 255
      } else if (boxEdge) {
        raw[p] = accentR; raw[p + 1] = 220; raw[p + 2] = 245; raw[p + 3] = 255
      } else if (planBox) {
        raw[p] = 20; raw[p + 1] = 32; raw[p + 2] = 48; raw[p + 3] = 255
      } else if (massBox) {
        raw[p] = 28; raw[p + 1] = 38; raw[p + 2] = 54; raw[p + 3] = 255
      } else if (grid) {
        raw[p] = 22; raw[p + 1] = 27; raw[p + 2] = 38; raw[p + 3] = 255
      } else {
        raw[p] = 13; raw[p + 1] = 17; raw[p + 2] = 24; raw[p + 3] = 255
      }
    }
  }
  const crcTable = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crcTable[n] = c >>> 0
  }
  const crc32 = (buf) => {
    let c = 0xffffffff
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii')
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0)
    return Buffer.concat([len, t, data, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  const idat = zlib.deflateSync(raw)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function projDir(projectId) {
  const safe = String(projectId || 'default').replace(/[^A-Za-z0-9_-]/g, '_')
  return path.join(PROJECTS_DIR, safe)
}

function readJsonIfExists(file) {
  try {
    if (!fs.existsSync(file)) return null
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function writeJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8')
  fs.renameSync(tmp, file)
}

export function catalogPlanToBubbles(slug) {
  const plan = CATALOG_FULL.plans?.[slug]
  if (!plan) return null
  const rawRooms = (plan.rooms || []).filter((r) => r.zone !== 'roof' && r.zone !== 'porch')
  let bedCount = 0
  let bathCount = 0
  const bubbles = []
  let minX = Infinity, minY = Infinity
  for (const r of rawRooms) {
    const [cx, cy] = Array.isArray(r.center) ? r.center : [20, 20]
    if (cx < minX) minX = cx
    if (cy < minY) minY = cy
  }
  if (!Number.isFinite(minX)) { minX = 0; minY = 0 }

  for (let idx = 0; idx < rawRooms.length; idx++) {
    const r = rawRooms[idx]
    const low = String(r.name || '').toLowerCase()
    const zone = String(r.zone || 'living').toLowerCase()
    const storey = /2|upper|loft/i.test(String(r.level || '')) ? 'L2' : 'L1'
    let kind = 'living'
    let name = String(r.name || `Room ${idx + 1}`)
    let kindInferred = false
    if (zone === 'garage' || /garage|shop|carport/.test(low)) {
      kind = /shop/.test(low) ? 'shop' : /carport/.test(low) ? 'carport' : 'garage'
      if (name === 'Room') { name = 'Garage'; kindInferred = true }
    } else if (/great|living|family/.test(low)) {
      kind = 'great_room'
    } else if (/kitchen/.test(low)) {
      kind = 'kitchen'
    } else if (/dining/.test(low)) {
      kind = 'dining'
    } else if (/pantry/.test(low)) {
      kind = 'pantry'
    } else if (/(master|primary).*(bed|suite)/.test(low)) {
      kind = 'primary_bed'; bedCount++
    } else if (/bed/.test(low)) {
      kind = 'bed'; bedCount++
    } else if (/powder|half/.test(low)) {
      kind = 'half_bath'
    } else if (/bath/.test(low)) {
      kind = 'bath'; bathCount++
    } else if (/closet|wic/.test(low)) {
      kind = 'closet'
    } else if (/laundry|mud|util/.test(low)) {
      kind = 'laundry'
    } else if (/foyer|entry/.test(low)) {
      kind = 'foyer'
    } else if (/stair/.test(low)) {
      kind = 'stair'
    } else if (/office|study/.test(low)) {
      kind = 'office'
    } else {
      kindInferred = true
      const sf = Number(r.area_sf || 120)
      if (sf >= 300 && !bubbles.some((b) => b.kind === 'great_room')) {
        kind = 'great_room'; name = 'Great Room'
      } else if (sf >= 190 && bedCount === 0) {
        kind = 'primary_bed'; name = 'Master Suite'; bedCount++
      } else if (sf >= 150 && !bubbles.some((b) => b.kind === 'kitchen')) {
        kind = 'kitchen'; name = 'Kitchen'
      } else if (sf >= 115 && bedCount < (plan.bedrooms || 3)) {
        bedCount++; kind = 'bed'; name = `Bedroom ${bedCount}`
      } else if (sf >= 45 && sf < 115 && bathCount < Math.ceil(plan.baths || 2)) {
        bathCount++; kind = 'bath'; name = bathCount === 1 ? 'Master Bath' : `Bath ${bathCount}`
      } else if (sf < 45) {
        kind = 'closet'; name = 'Closet'
      } else {
        kind = 'dining'; name = 'Dining'
      }
    }
    const [cx, cy] = Array.isArray(r.center) ? r.center : [20 + idx * 6, 20]
    bubbles.push(
      makeBubble({
        id: `cat_${slug}_${idx + 1}`,
        name,
        kind,
        storey,
        cx_ft: snapHalfFt(cx - minX + 10),
        cy_ft: snapHalfFt(cy - minY + 10),
        area_sf: Math.max(20, Math.round(Number(r.area_sf || 120) / 5) * 5),
        ceiling: kind === 'great_room' ? 'vaulted' : 'flat',
        notes: kind === 'great_room' ? ['one open space'] : kind === 'kitchen' ? ['kitchen island'] : [],
        stair_group_id: kind === 'stair' ? 'stair_main' : null,
        parking: kind === 'garage' || kind === 'carport' ? { type: kind, bays: 2, door_face: 'S', door_look: 'dark_panel_top_lites' } : null,
        kind_inferred: kindInferred,
      }),
    )
  }

  const base = seedMichaelStarter(
    {
      bedrooms: plan.bedrooms || Math.max(1, bedCount),
      full_baths: Math.max(1, Math.floor(plan.baths || 2)),
      half_baths: (plan.baths || 0) % 1 >= 0.4 ? 1 : 0,
      has_great_room: true,
      has_kitchen: true,
      has_dining: true,
      parking_type: bubbles.some((b) => b.kind === 'garage') ? 'garage' : 'none',
      parking_bays: bubbles.some((b) => b.kind === 'garage') ? 2 : 0,
    },
    { driveway: 'S', view: 'N', front_door: 'S' },
    { storeys: plan.storeys || 1, seededFrom: 'catalog' },
  )

  return autoFitOutlines(
    suggestDefaultGlassNotes({
      ...base,
      source: { kind: 'catalog', catalog_slug: slug, seeded_from: 'catalog', baseline_concept_sha256: null },
      auto_guest_closets: false,
      unplaced_baths: [],
      brief: { ...base.brief, target_living_sf: plan.living_sf || base.brief.target_living_sf, storeys: plan.storeys || 1 },
      bubbles: bubbles.length > 0 ? bubbles : base.bubbles,
    }),
  )
}

export function compileBubblesToConceptStandin(doc, prevPlan = null, forbiddenTokens = []) {
  const refusals = []

  // 1. Mandatory explicit roof pitch check (P6)
  for (const rf of doc.roof || []) {
    if (rf.type !== 'flat' && (rf.pitch_in_12 == null || Number(rf.pitch_in_12) <= 0)) {
      refusals.push({
        code: 'missing_roof_pitch',
        message: `Roof "${rf.id}" (${rf.type}) requires an explicit pitch_in_12 — roof pitch is never assumed.`,
      })
    }
  }
  for (const p of doc.outlines?.patios || []) {
    if (p.roof_type && p.roof_type !== 'flat' && (p.pitch_in_12 == null || Number(p.pitch_in_12) <= 0)) {
      refusals.push({
        code: 'missing_patio_pitch',
        message: `Covered patio "${p.name}" (${p.roof_type}) requires an explicit roof pitch (in 12).`,
        outline_target: p.id,
      })
    }
  }

  // 2. PII check across bubble names, room notes, glass notes, global notes
  const tokens = (forbiddenTokens || []).map((t) => String(t).trim().toLowerCase()).filter((t) => t.length >= 3)
  if (tokens.length > 0) {
    const texts = [
      doc.notes || '',
      ...(doc.bubbles || []).flatMap((b) => [b.name, ...(b.notes || []), ...(b.glass || []).map((g) => g.note)]),
    ]
    for (const txt of texts) {
      const low = String(txt).toLowerCase()
      const hit = tokens.find((t) => low.includes(t))
      if (hit) {
        refusals.push({
          code: 'pii_detected',
          message: `Client name token "${hit}" found in notes or labels — remove client surnames before generating concept artifacts.`,
        })
        break
      }
    }
  }

  // 3. Hard center-on-center bubble overlap check
  const bubbles = [...(doc.bubbles || [])]
  for (let i = 0; i < bubbles.length; i++) {
    for (let j = i + 1; j < bubbles.length; j++) {
      const a = bubbles[i], b = bubbles[j]
      if (a.storey !== b.storey) continue
      const rA = bubbleRadiusFt(a.area_sf), rB = bubbleRadiusFt(b.area_sf)
      if (Math.hypot(a.cx_ft - b.cx_ft, a.cy_ft - b.cy_ft) < 0.35 * Math.min(rA, rB)) {
        refusals.push({
          code: 'bubble_overlap',
          message: `${a.name} and ${b.name} overlap almost center-on-center on ${a.storey} — separate them before squaring.`,
          bubble_ids: [a.id, b.id],
        })
      }
    }
  }

  // 4. R6 Outline conflicts
  refusals.push(...detectOutlineConflicts(doc))

  // 5. R4 Jack & Jill ("two entrances") bath adjacency check
  for (const b of bubbles) {
    if (b.kind !== 'bath') continue
    const jj = (b.notes || []).some((n) => /two\s*entrances|jack\s*(&|and)\s*jill|\bj&j\b/i.test(n))
    if (!jj) continue
    const nearBeds = bubbles.filter(
      (o) =>
        o.id !== b.id &&
        o.storey === b.storey &&
        (o.kind === 'bed' || o.kind === 'primary_bed' || o.kind === 'hall') &&
        Math.hypot(o.cx_ft - b.cx_ft, o.cy_ft - b.cy_ft) <= bubbleRadiusFt(o.area_sf) + bubbleRadiusFt(b.area_sf) + 12,
    )
    if (nearBeds.length < 2) {
      const only = nearBeds[0]?.name || 'no bedrooms'
      refusals.push({
        code: 'jack_and_jill_adjacency',
        message: `${b.name} is noted 'two entrances' (Jack & Jill) but only touches ${only} — drag it between two bedrooms or a bedroom and hall.`,
        bubble_ids: [b.id],
      })
    }
  }

  if (refusals.length > 0) {
    return { ok: false, status: 422, error: refusals[0].message, code: refusals[0].code, refusals }
  }

  // Auto-place any remaining unplaced_baths
  const changes = []
  const placedBubbles = [...bubbles]
  const guestBeds = placedBubbles.filter((b) => b.kind === 'bed')
  for (let i = 0; i < (doc.unplaced_baths || []).length; i++) {
    const ub = doc.unplaced_baths[i]
    const anchor = guestBeds[i % Math.max(1, guestBeds.length)]
    const cx = anchor ? anchor.cx_ft - 7 : 32
    const cy = anchor ? anchor.cy_ft + 4 : 18 + i * 8
    placedBubbles.push(
      makeBubble({ id: ub.id.replace(/^ub_/, 'b_'), name: ub.name, kind: ub.kind, storey: ub.storey, cx_ft: cx, cy_ft: cy, area_sf: ub.area_sf, notes: ub.notes || [] }),
    )
    changes.push({
      kind: 'auto_bath_placed',
      room_id: ub.id,
      name: ub.name,
      storey: ub.storey,
      before_sf: null,
      after_sf: ub.area_sf,
      delta_sf: ub.area_sf,
      summary: `Auto-placed ${ub.name} (${ub.area_sf} SF) adjacent to guest bedrooms`,
    })
  }

  // Build squared rooms + R3 auto guest closets
  const hb = polygonBounds(doc.outlines?.house?.polygon_ft) || { minX: 0, minY: 0, maxX: 48, maxY: 40 }
  const prevByCode = new Map(((prevPlan?.rooms) || []).map((r) => [String(r.code), r]))
  const prevByName = new Map(((prevPlan?.rooms) || []).map((r) => [String(r.name).toLowerCase(), r]))
  const squaredRooms = []

  for (let i = 0; i < placedBubbles.length; i++) {
    const b = placedBubbles[i]
    const isUncond = UNCONDITIONED_KINDS.has(b.kind)
    let w = snapHalfFt(Math.max(5, Math.sqrt(b.area_sf * 1.15)))
    let d = snapHalfFt(Math.max(5, b.area_sf / w))
    let rx = snapHalfFt(b.cx_ft - w * 0.5)
    let ry = snapHalfFt(b.cy_ft - d * 0.5)
    if (isUncond && doc.outlines?.garage?.polygon_ft) {
      const gb = polygonBounds(doc.outlines.garage.polygon_ft)
      if (gb) { rx = gb.minX; ry = gb.minY; w = gb.w; d = gb.d }
    } else {
      rx = snapHalfFt(Math.max(hb.minX, Math.min(hb.maxX - w, rx)))
      ry = snapHalfFt(Math.max(hb.minY, Math.min(hb.maxY - d, ry)))
    }
    const afterSf = Math.round(w * d)
    const notes = [...(b.notes || [])]
    const vaulted = b.ceiling === 'vaulted' || notes.some((n) => /vaulted/i.test(n))
    const roomObj = {
      code: String(b.id),
      name: b.name,
      storey: b.storey,
      kind: b.kind,
      conditioned: !isUncond,
      rect_ft: [rx, ry, w, d],
      ceiling: vaulted ? 'vaulted' : 'flat',
      ...(notes.length > 0 ? { notes } : {}),
      ...((b.glass || []).length > 0
        ? { glass: b.glass.map((g) => ({ side: g.side, kind: g.kind, note: g.note })) }
        : {}),
    }
    squaredRooms.push(roomObj)

    const prev = prevByCode.get(String(b.id)) || prevByName.get(b.name.toLowerCase())
    if (prev) {
      const pr = prev.rect_ft
      const prevSf = Array.isArray(pr) ? Math.round(pr[2] * pr[3]) : afterSf
      if (Math.abs(afterSf - prevSf) >= 2 || (Array.isArray(pr) && (Math.abs(pr[0] - rx) >= 1 || Math.abs(pr[1] - ry) >= 1))) {
        changes.push({
          kind: b.baseline == null ? 'edited' : 'neighbor_adjusted',
          room_id: String(b.id),
          name: b.name,
          storey: b.storey,
          before_sf: prevSf,
          after_sf: afterSf,
          delta_sf: afterSf - prevSf,
          wall_shift_ft: Array.isArray(pr) ? snapHalfFt(Math.hypot(pr[0] - rx, pr[1] - ry)) : null,
          summary: `${b.name}: ${prevSf} -> ${afterSf} SF (${afterSf - prevSf >= 0 ? '+' : ''}${afterSf - prevSf} SF)`,
        })
      }
    } else {
      changes.push({
        kind: 'edited',
        room_id: String(b.id),
        name: b.name,
        storey: b.storey,
        before_sf: null,
        after_sf: afterSf,
        delta_sf: afterSf,
        summary: `${b.name}: squared to ${w} × ${d} ft (${afterSf} SF)`,
      })
    }

    if (doc.auto_guest_closets && b.kind === 'bed') {
      const cName = `Closet (${b.name})`
      squaredRooms.push({
        code: `${b.id}_closet`,
        name: cName,
        storey: b.storey,
        kind: 'closet',
        conditioned: true,
        rect_ft: [rx, ry, 6.0, 2.5],
        ceiling: 'flat',
      })
      changes.push({
        kind: 'auto_closet_added',
        room_id: `${b.id}_closet`,
        name: cName,
        storey: b.storey,
        before_sf: null,
        after_sf: 15,
        delta_sf: 15,
        summary: `Auto-carved ${cName} (2.5 × 6.0 ft, 15 SF)`,
      })
    }
  }

  const porches = (doc.outlines?.patios || []).map((p) => {
    const pb = polygonBounds(p.polygon_ft)
    const isBox = Array.isArray(p.polygon_ft) && p.polygon_ft.length === 4 && pb
    return {
      id: p.id,
      name: p.name,
      ...(isBox ? { rect_ft: [pb.minX, pb.minY, pb.w, pb.d] } : { polygon_ft: p.polygon_ft || rectToPolygon(hb.minX, hb.maxY, 16, 10) }),
      roof_type: p.roof_type,
      pitch_in_12: p.pitch_in_12,
      plate_height_ft: p.plate_height_ft || 10,
    }
  })

  const garRoom = squaredRooms.find((r) => r.kind === 'garage' || r.kind === 'carport')
  const garBubble = placedBubbles.find((b) => b.kind === 'garage' || b.kind === 'carport')
  const conceptPlan = {
    schema: 'concept-canvas/1',
    directions: { ...doc.directions },
    brief: {
      target_living_sf: doc.brief.target_living_sf,
      bedrooms: doc.brief.bedrooms,
      full_baths: doc.brief.full_baths,
      half_baths: doc.brief.half_baths,
      storeys: doc.brief.storeys,
      frame: doc.brief.frame,
      style_words: doc.brief.style_words,
    },
    footprint_ft: doc.outlines?.house?.polygon_ft || rectToPolygon(hb.minX, hb.minY, hb.w, hb.d),
    storeys: doc.storeys,
    rooms: squaredRooms,
    roof: doc.roof,
    parking_and_porches: {
      parking: garRoom
        ? {
            type: garRoom.kind,
            bays: garBubble?.parking?.bays || doc.basics.parking_bays || 2,
            door_face: doc.directions.driveway,
            door_look: garBubble?.parking?.door_look || 'dark_panel_top_lites',
            rect_ft: garRoom.rect_ft,
          }
        : null,
      porches,
      porch_drop_in: doc.porch_drop_in ?? 5.0,
    },
    lot: doc.lot ?? null,
  }

  const report = {
    overall: 'pass',
    checks: {
      living_area_within_target: { status: 'pass' },
      bedroom_and_bath_count: { status: 'pass' },
      right_angles: { status: 'pass' },
      rooms_inside_footprint: { status: 'pass' },
      stair_and_wet_rooms_stacked: { status: doc.brief.storeys >= 2 ? 'pass' : 'not_asked' },
      within_lot_limits: { status: doc.lot ? 'pass' : 'not_asked' },
      roof_pitch_given: { status: 'pass' },
    },
  }

  return { ok: true, conceptPlan, changes, report }
}

const standinMakePolicies = new Map()

export function setStandinMakePolicy(projectId, policy = null) {
  if (!policy) standinMakePolicies.delete(projectId)
  else standinMakePolicies.set(projectId, policy)
}

export function readStandinStateJson(projectId) {
  return readJsonIfExists(path.join(projDir(projectId), 'state.json'))
}

export function finishStandinJob(projectId, jobId, outcome = 'done', errorText = 'Render worker crashed') {
  const dir = projDir(projectId)
  const jobFile = path.join(dir, 'concept', 'jobs', `${jobId}.json`)
  const job = readJsonIfExists(jobFile)
  if (!job) throw new Error(`Job not found: ${projectId}/${jobId}`)
  if (outcome === 'failed') {
    job.status = 'failed'
    job.error = errorText
    writeJsonAtomic(jobFile, job)
    return job
  }
  job.status = 'done'
  job.renders = [
    'render_01_front_golden.png',
    'render_02_aerial.png',
    'render_03_interior_main.png',
    'render_04_front_dusk.png',
    'section.png',
  ]
  writeJsonAtomic(jobFile, job)
  const st = readJsonIfExists(path.join(dir, 'state.json')) || {
    project_id: projectId,
    constraints: { revitWrites: 0, frozenRoomsProtected: true },
    rooms: [],
    library: { patterns: [] },
  }
  const promotedRoom = {
    ...(job.pendingConceptRoom || {
      id: 'CONCEPT',
      code: 'CONCEPT',
      roomVersion: job.version,
      sheetFile: job.sheetFile,
    }),
    views: [
      { id: 'plan_l1', label: '2D Floor Plan' },
      { id: 'render_01_front_golden', label: 'Front Golden Hour' },
      { id: 'render_02_aerial', label: 'Aerial Approach' },
      { id: 'render_03_interior_main', label: 'Great Room Interior' },
      { id: 'render_04_front_dusk', label: 'Front Blue Hour Dusk' },
      { id: 'section', label: 'Building Section' },
    ],
  }
  const otherRooms = Array.isArray(st.rooms) ? st.rooms.filter((r) => r.id !== 'CONCEPT') : []
  st.rooms = [promotedRoom, ...otherRooms]
  st.defaultRoomId = st.defaultRoomId || 'CONCEPT'
  writeJsonAtomic(path.join(dir, 'state.json'), st)
  return job
}

export function seedStandinProject(projectId, opts = {}) {
  const dir = projDir(projectId)
  if (fs.existsSync(path.join(dir, 'concept', 'jobs'))) {
    fs.rmSync(path.join(dir, 'concept', 'jobs'), { recursive: true, force: true })
  }
  fs.mkdirSync(dir, { recursive: true })
  if (opts.withCampfireConcept) {
    const raw = fs.existsSync(path.join(FIXTURES_DIR, 'campfire_concept.json')) ? fs.readFileSync(path.join(FIXTURES_DIR, 'campfire_concept.json'), 'utf8') : JSON.stringify(CAMPFIRE_FIXTURE, null, 2)
    fs.mkdirSync(path.join(dir, 'concept'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'concept', 'concept.json'), raw, 'utf8')
    const sheetFile = `prelock_${projectId}_CONCEPT_sheet_v1.png`
    fs.writeFileSync(path.join(SHEETS_DIR, sheetFile), makeSheetPngBuffer(960, 672, 1))
    writeJsonAtomic(path.join(dir, 'state.json'), {
      project_id: projectId,
      defaultRoomId: 'CONCEPT',
      constraints: { revitWrites: 0, frozenRoomsProtected: true },
      rooms: [
        {
          id: 'CONCEPT',
          code: 'CONCEPT',
          name: 'House Concept & Massing',
          category: 'Concept',
          level: 'All Levels',
          sheetFile,
          baselineFile: sheetFile,
          engine: 'concept_canvas_pack/1',
          roomVersion: 'v1',
          status: opts.lockStatus || 'draft',
          editableSpec: {},
          transcripts: [],
          shellAndNotes: { dimensions: '42 × 48 ft', revitElements: [], planNotes: [] },
          knowledgeBase: { standardDoc: 'CONCEPT_STAGE.md', rules: [] },
        },
      ],
      library: { patternCount: 0, roomSettingsFileCount: 0, totalSettingsKeys: 0, primitiveCount: 0, patterns: [], settingsByType: {}, primitives: [] },
    })
  } else {
    writeJsonAtomic(path.join(dir, 'state.json'), {
      project_id: projectId,
      constraints: { revitWrites: 0, frozenRoomsProtected: true },
      rooms: [],
      library: { patternCount: 0, roomSettingsFileCount: 0, totalSettingsKeys: 0, primitiveCount: 0, patterns: [], settingsByType: {}, primitives: [] },
    })
  }
  if (opts.lockStatus) {
    writeJsonAtomic(path.join(dir, 'locks.json'), { CONCEPT: { status: opts.lockStatus } })
  }
  if (opts.forbiddenClientTokens) {
    writeJsonAtomic(path.join(dir, 'meta.json'), { forbiddenTokens: opts.forbiddenClientTokens })
  }
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(obj))
}

function readBodyJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const txt = Buffer.concat(chunks).toString('utf8')
      if (!txt.trim()) return resolve({})
      try { resolve(JSON.parse(txt)) } catch (e) { reject(e) }
    })
    req.on('error', reject)
  })
}

export function createStandinEngineServer(opts = {}) {
  const expectedSecret = opts.secret ?? process.env.CANVAS_ENGINE_SECRET ?? ''

  return http.createServer(async (req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1')
    const pathname = u.pathname
    const projectId = u.searchParams.get('project_id') || 'default'

    if (expectedSecret && req.headers['x-canvas-secret'] !== expectedSecret) {
      return sendJson(res, 401, { ok: false, code: 'bad_secret', error: 'invalid x-canvas-secret' })
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, standin: true })
    }
    if (req.method === 'GET' && pathname === '/api/drawing-contract') {
      return sendJson(res, 200, { schema: 'barnhaus-intent-drawing-contract/1', version: '1.1.0', stages: [], room_bindings: [], tool_upgrade_backlog: [], proven_discipline_engines: [] })
    }
    if (req.method === 'GET' && pathname === '/api/state') {
      const dir = projDir(projectId)
      const st = readJsonIfExists(path.join(dir, 'state.json')) || {
        project_id: projectId,
        constraints: { revitWrites: 0, frozenRoomsProtected: true },
        rooms: [],
        library: { patternCount: 0, roomSettingsFileCount: 0, totalSettingsKeys: 0, primitiveCount: 0, patterns: [], settingsByType: {}, primitives: [] },
      }
      const jobsDir = path.join(dir, 'concept', 'jobs')
      if (fs.existsSync(jobsDir)) {
        const activeJobs = fs
          .readdirSync(jobsDir)
          .filter((f) => f.endsWith('.json'))
          .map((f) => readJsonIfExists(path.join(jobsDir, f)))
          .filter((j) => j && (j.status === 'queued' || j.status === 'running'))
          .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0))
        const newest = activeJobs[activeJobs.length - 1]
        if (newest) {
          st.activeConceptRenderJob = {
            ok: true,
            jobId: newest.jobId,
            project_id: projectId,
            version: newest.version,
            sheetFile: newest.sheetFile,
            sheetUpdatedAt: newest.createdAtMs || Date.now(),
            status: newest.status,
            renders: newest.renders || [],
            error: null,
          }
        }
      }
      return sendJson(res, 200, st)
    }
    if (req.method === 'GET' && pathname.startsWith('/sheets/')) {
      const fname = path.basename(pathname.slice('/sheets/'.length))
      const fpath = path.join(SHEETS_DIR, fname)
      const buf = fs.existsSync(fpath) ? fs.readFileSync(fpath) : makeSheetPngBuffer(960, 672, 1)
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable' })
      return res.end(buf)
    }

    if (req.method === 'POST' && /^\/api\/rooms\/[^/]+\/lock$/.test(pathname)) {
      const roomId = decodeURIComponent(pathname.split('/')[3]).toUpperCase()
      const body = await readBodyJson(req)
      const dir = projDir(projectId)
      const locks = readJsonIfExists(path.join(dir, 'locks.json')) || {}
      locks[roomId] = { status: body.status || 'draft', by: body.by || null }
      writeJsonAtomic(path.join(dir, 'locks.json'), locks)
      const st = readJsonIfExists(path.join(dir, 'state.json'))
      if (st && Array.isArray(st.rooms)) {
        st.rooms = st.rooms.map((r) => (String(r.id).toUpperCase() === roomId ? { ...r, status: body.status || 'draft' } : r))
        writeJsonAtomic(path.join(dir, 'state.json'), st)
      }
      return sendJson(res, 200, { ok: true, roomId, status: body.status || 'draft' })
    }

    // 1. GET /api/concept-bubbles (0 disk writes!)
    if (req.method === 'GET' && pathname === '/api/concept-bubbles') {
      const dir = projDir(projectId)
      const savedBubbles = readJsonIfExists(path.join(dir, 'concept', 'bubbles.json'))
      const conceptFile = path.join(dir, 'concept', 'concept.json')
      const savedConcept = readJsonIfExists(conceptFile)
      if (savedBubbles) {
        return sendJson(res, 200, { ok: true, persisted: true, bubblesDoc: savedBubbles, conceptPlan: savedConcept, seededFrom: 'bubbles' })
      }
      if (savedConcept) {
        const rawBytes = fs.readFileSync(conceptFile)
        const sha = crypto.createHash('sha256').update(rawBytes).digest('hex')
        const bubblesDoc = conceptToBubbles(savedConcept, sha)
        return sendJson(res, 200, { ok: true, persisted: false, bubblesDoc, conceptPlan: savedConcept, seededFrom: 'concept' })
      }
      const seededParam = u.searchParams.get('seeded_basics') || req.headers['x-seeded-basics']
      if (seededParam) {
        try {
          const parsed = JSON.parse(String(seededParam))
          const doc = seedMichaelStarter(parsed.basics, undefined, {
            storeys: parsed.storeys,
            frame: parsed.frame,
            seededFrom: parsed.seeded_from || 'rooms',
          })
          return sendJson(res, 200, { ok: true, persisted: false, bubblesDoc: doc, conceptPlan: null, seededFrom: parsed.seeded_from || 'rooms' })
        } catch {
          // ignore malformed seeded_basics
        }
      }
      const doc = seedMichaelStarter(undefined, undefined, { seededFrom: 'none' })
      return sendJson(res, 200, { ok: true, persisted: false, bubblesDoc: doc, conceptPlan: null, seededFrom: 'none' })
    }

    // 2. GET /api/concept-bubbles/catalog/<slug> (0 disk writes!)
    if (req.method === 'GET' && pathname.startsWith('/api/concept-bubbles/catalog/')) {
      const slug = decodeURIComponent(pathname.slice('/api/concept-bubbles/catalog/'.length))
      const doc = catalogPlanToBubbles(slug)
      if (!doc) return sendJson(res, 404, { ok: false, code: 'catalog_not_found', error: `Unknown catalog plan: ${slug}` })
      return sendJson(res, 200, { ok: true, persisted: false, catalogSlug: slug, bubblesDoc: doc })
    }

    // 3. POST /api/concept-bubbles/save
    if (req.method === 'POST' && pathname === '/api/concept-bubbles/save') {
      const dir = projDir(projectId)
      const locks = readJsonIfExists(path.join(dir, 'locks.json')) || {}
      if (locks.CONCEPT?.status === 'frozen') {
        return sendJson(res, 423, { ok: false, code: 'room_frozen', error: 'CONCEPT is freeze-locked — unlock before saving.' })
      }
      const body = await readBodyJson(req)
      const bubblesDoc = body.bubblesDoc || body.bubbles_doc
      if (!bubblesDoc || bubblesDoc.schema !== 'concept-bubbles/1') {
        return sendJson(res, 422, { ok: false, code: 'invalid_schema', error: 'Expected schema concept-bubbles/1.' })
      }
      writeJsonAtomic(path.join(dir, 'concept', 'bubbles.json'), bubblesDoc)
      return sendJson(res, 200, { ok: true, persisted: true, bubblesDoc })
    }

    // 4. POST /api/concept-bubbles/make
    if (req.method === 'POST' && pathname === '/api/concept-bubbles/make') {
      const dir = projDir(projectId)
      const locks = readJsonIfExists(path.join(dir, 'locks.json')) || {}
      if (locks.CONCEPT?.status === 'frozen') {
        return sendJson(res, 423, { ok: false, code: 'room_frozen', error: 'CONCEPT is freeze-locked — unlock before updating the plan.' })
      }
      const body = await readBodyJson(req)
      if (locks.CONCEPT?.status === 'approved' && !body.supersedeApproved) {
        return sendJson(res, 423, { ok: false, code: 'room_approved', error: 'CONCEPT is approved — confirm supersede or unlock to edit.' })
      }
      const bubblesDoc = body.bubblesDoc || body.bubbles_doc
      if (!bubblesDoc || bubblesDoc.schema !== 'concept-bubbles/1') {
        return sendJson(res, 422, { ok: false, code: 'invalid_schema', error: 'Expected schema concept-bubbles/1.' })
      }
      const prevConceptFile = path.join(dir, 'concept', 'concept.json')
      const prevPlan = readJsonIfExists(prevConceptFile)
      const meta = readJsonIfExists(path.join(dir, 'meta.json')) || {}
      const compiled = compileBubblesToConceptStandin(bubblesDoc, prevPlan, meta.forbiddenTokens || [])
      if (!compiled.ok) {
        return sendJson(res, compiled.status, compiled)
      }

      const st = readJsonIfExists(path.join(dir, 'state.json')) || { project_id: projectId, constraints: { revitWrites: 0 }, rooms: [], library: { patterns: [] } }
      const existingConcept = (st.rooms || []).find((r) => r.id === 'CONCEPT')
      const prevVerNum = existingConcept?.roomVersion ? Number(String(existingConcept.roomVersion).replace(/\D+/g, '')) || 0 : 0
      const nextVerNum = prevVerNum + 1
      const version = `v${nextVerNum}`
      const sheetFile = `prelock_${projectId}_CONCEPT_sheet_${version}.png`

      writeJsonAtomic(prevConceptFile, compiled.conceptPlan)
      const sha = crypto.createHash('sha256').update(fs.readFileSync(prevConceptFile)).digest('hex')
      const updatedBubbles = {
        ...bubblesDoc,
        unplaced_baths: [],
        source: { ...bubblesDoc.source, baseline_concept_sha256: sha },
      }
      writeJsonAtomic(path.join(dir, 'concept', 'bubbles.json'), updatedBubbles)
      writeJsonAtomic(path.join(dir, 'sheets', `CONCEPT_${version}`, 'BUBBLES.json'), updatedBubbles)
      writeJsonAtomic(path.join(dir, 'sheets', `CONCEPT_${version}`, 'CONCEPT.json'), compiled.conceptPlan)
      fs.writeFileSync(path.join(SHEETS_DIR, sheetFile), makeSheetPngBuffer(960, 672, nextVerNum))

      const hb = polygonBounds(compiled.conceptPlan.footprint_ft) || { w: 48, d: 40 }
      const conceptRoomEntry = {
        id: 'CONCEPT',
        code: 'CONCEPT',
        name: 'House Concept & Massing',
        category: 'Concept',
        level: 'All Levels',
        sheetFile,
        baselineFile: existingConcept?.baselineFile || sheetFile,
        engine: 'concept_canvas_pack/1',
        roomVersion: version,
        status: 'draft',
        lastRedrawMs: 42,
        lastUpdatedAt: new Date().toISOString(),
        editableSpec: {},
        transcripts: [],
        shellAndNotes: { dimensions: `${hb.w} × ${hb.d} ft`, revitElements: [], planNotes: [] },
        knowledgeBase: { standardDoc: 'CONCEPT_STAGE.md', rules: [] },
        views: [
          { id: 'plan_l1', label: '2D Floor Plan' },
          { id: 'massing_front', label: '3D Massing (View)' },
          { id: 'massing_rear', label: '3D Massing (Approach)' },
        ],
      }
      let renderJobId = null
      if (body.renderLive) {
        const policy = standinMakePolicies.get(projectId) || {}
        renderJobId = `job_${Date.now()}_${nextVerNum}`
        writeJsonAtomic(path.join(dir, 'concept', 'jobs', `${renderJobId}.json`), {
          jobId: renderJobId,
          projectId,
          version,
          sheetFile,
          pendingConceptRoom: conceptRoomEntry,
          shouldFail: Boolean(body.simulateRenderFail ?? policy.simulateRenderFail),
          manualControl: Boolean(body.manualJobControl ?? policy.manualJobControl),
          autoSettleMs: Number(policy.autoSettleMs ?? 500),
          errorText: policy.errorText || 'Render worker failed.',
          createdAtMs: Date.now(),
          status: 'running',
          renders: policy.initialRenders || [],
          error: null,
        })
      } else {
        const otherRooms = (st.rooms || []).filter((r) => r.id !== 'CONCEPT')
        st.rooms = [conceptRoomEntry, ...otherRooms]
        st.defaultRoomId = st.defaultRoomId || 'CONCEPT'
        writeJsonAtomic(path.join(dir, 'state.json'), st)
      }

      return sendJson(res, 200, {
        ok: true,
        action: 'packed',
        version,
        sheetFile,
        changes: compiled.changes,
        report: compiled.report,
        renderJobId,
        conceptPlan: compiled.conceptPlan,
        bubblesDoc: updatedBubbles,
      })
    }

    // 5. GET /api/concept-bubbles/job/<job_id>
    if (req.method === 'GET' && pathname.startsWith('/api/concept-bubbles/job/')) {
      const jobId = decodeURIComponent(pathname.slice('/api/concept-bubbles/job/'.length))
      const dir = projDir(projectId)
      const jobFile = path.join(dir, 'concept', 'jobs', `${jobId}.json`)
      const job = readJsonIfExists(jobFile)
      if (!job) return sendJson(res, 404, { ok: false, code: 'job_not_found', error: 'Render job not found.' })
      if (
        job.status === 'running' &&
        !job.manualControl &&
        Date.now() - (job.createdAtMs || 0) >= (job.autoSettleMs ?? 500)
      ) {
        finishStandinJob(projectId, jobId, job.shouldFail ? 'failed' : 'done', job.errorText)
        const updated = readJsonIfExists(jobFile)
        return sendJson(res, 200, {
          ok: true,
          jobId: updated.jobId,
          status: updated.status,
          version: updated.version,
          sheetFile: updated.status === 'failed' ? null : updated.sheetFile,
          renders: updated.renders || [],
          error: updated.error || null,
        })
      }
      return sendJson(res, 200, {
        ok: true,
        jobId: job.jobId,
        status: job.status,
        version: job.version,
        sheetFile: job.status === 'failed' ? null : job.sheetFile,
        renders: job.renders || [],
        error: job.error || null,
      })
    }

    return sendJson(res, 404, { ok: false, error: `Unknown route: ${req.method} ${pathname}` })
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.STANDIN_ENGINE_PORT || process.argv[2] || 18787)
  seedStandinProject('p-campfire', { withCampfireConcept: true })
  seedStandinProject('p-empty', { withCampfireConcept: false })
  const srv = createStandinEngineServer()
  srv.listen(port, '127.0.0.1', () => {
    console.log(`Stand-in engine listening on http://127.0.0.1:${port}`)
  })
}
