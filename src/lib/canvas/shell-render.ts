// Building Shell — pure 2D renderer (no React, no DOM).
// Ported from the site customizer_2d.js render() pipeline (same visual contract:
// obsidian sheet, warm gold grid, sand room fills, gold doors, sky windows).
//
// Coordinate system: model = Revit decimal feet Y-UP. Camera converts to screen
// pixels Y-DOWN:  sx = w/2 + (x - cx) * scale ;  sy = h/2 - (y - cy) * scale.
//
// Drawing order (per the reference renderer):
//   1 sheet background + grid          5 openings (door knockouts + swings)
//   2 zones / floors / room fills      6 fixtures (CAD symbols)
//   3 lower-level dashed underlay      7 room labels + status tint chips
//   4 walls (face strokes + core)      8 dimension chains

import {
  classifyOpening,
  formatFtIn,
  isGlassPanelWall,
  openingModelAngle,
  openingOrientation,
  openingWidthFt,
  roomSpanLabel,
  wallThicknessFt,
  type LevelGeometry,
  type ShellBBox,
  type ShellRoom,
  type ShellComponent,
  type ShellWall,
  type ShellRoomStatus,
} from './shell-types.ts'

export interface ShellCamera {
  /** pixels per model foot */
  scale: number
  /** model-space center of the view */
  cx: number
  cy: number
}

export interface ShellView {
  w: number
  h: number
}

export interface DrawOptions {
  showFixtures: boolean
  showDims: boolean
  /** room number → intent status (drives tint + label chip) */
  statusMap: Map<string, ShellRoomStatus>
  /** room number currently hovered (draw highlight) */
  hoverRoom: string | null
}

// ---- camera ---------------------------------------------------------------

export function fitCamera(bbox: ShellBBox | null, view: ShellView, padFt = 6): ShellCamera {
  if (!bbox || bbox.width_ft <= 0 || bbox.depth_ft <= 0 || view.w <= 0 || view.h <= 0) {
    return { scale: 8, cx: 0, cy: 0 }
  }
  const scale = Math.min((view.w - 2) / (bbox.width_ft + padFt * 2), (view.h - 2) / (bbox.depth_ft + padFt * 2))
  return {
    scale: Math.max(0.5, scale),
    cx: (bbox.min_x + bbox.max_x) / 2,
    cy: (bbox.min_y + bbox.max_y) / 2,
  }
}

export function makeProjector(cam: ShellCamera, view: ShellView) {
  return {
    toScreen: (x: number, y: number): [number, number] => [
      view.w / 2 + (x - cam.cx) * cam.scale,
      view.h / 2 - (y - cam.cy) * cam.scale,
    ],
    toModel: (sx: number, sy: number): [number, number] => [
      cam.cx + (sx - view.w / 2) / cam.scale,
      cam.cy - (sy - view.h / 2) / cam.scale,
    ],
  }
}

// ---- geometry helpers -----------------------------------------------------

export function pointInPoly(px: number, py: number, poly: Array<[number, number]>): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function roundRectPath(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/** Ctx2D = enough of CanvasRenderingContext2D for the renderer (testable with a stub). */
export interface Ctx2D {
  fillStyle: string | CanvasGradient | CanvasPattern
  strokeStyle: string | CanvasGradient | CanvasPattern
  lineWidth: number
  lineCap: CanvasLineCap
  lineJoin: CanvasLineJoin
  globalAlpha: number
  font: string
  textAlign: CanvasTextAlign
  textBaseline: CanvasTextBaseline
  setLineDash(d: number[]): void
  save(): void
  restore(): void
  beginPath(): void
  closePath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean): void
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw?: boolean): void
  rect(x: number, y: number, w: number, h: number): void
  fill(): void
  stroke(): void
  fillRect(x: number, y: number, w: number, h: number): void
  strokeRect(x: number, y: number, w: number, h: number): void
  fillText(text: string, x: number, y: number): void
  measureText(text: string): { width: number }
  translate(x: number, y: number): void
  rotate(a: number): void
  scale(x: number, y: number): void
}

// ---- palette (Empower navy-blue sheet) -------------------------------------

const SHEET_BG = '#020817'
const GRID_1FT = '#0b1528'
const GRID_5FT = 'rgba(41, 174, 255, 0.10)'

const ZONE_FILL: Record<string, string> = {
  living: 'rgba(243, 213, 155, 0.09)',
  garage: 'rgba(91, 124, 153, 0.19)',
  porch: 'rgba(217, 155, 67, 0.13)',
}

const TINT: Record<ShellRoomStatus, { fill: string; edge: string; chip: string; chipText: string }> = {
  '2d_approved': { fill: 'rgba(16, 185, 129, 0.20)', edge: 'rgba(16, 185, 129, 0.55)', chip: 'rgba(6, 78, 59, 0.92)', chipText: '#6ee7b7' },
  confirmed: { fill: 'rgba(16, 185, 129, 0.11)', edge: 'rgba(16, 185, 129, 0.34)', chip: 'rgba(6, 78, 59, 0.85)', chipText: '#a7f3d0' },
  needs_review: { fill: 'rgba(245, 158, 11, 0.15)', edge: 'rgba(245, 158, 11, 0.5)', chip: 'rgba(120, 53, 15, 0.92)', chipText: '#fcd34d' },
  unreviewed: { fill: 'rgba(243, 213, 155, 0.09)', edge: 'rgba(243, 213, 155, 0.0)', chip: 'rgba(12, 12, 12, 0.82)', chipText: 'rgba(236, 229, 213, 0.9)' },
}

// ---- draw pipeline --------------------------------------------------------

export function drawShell(
  ctx: Ctx2D,
  geom: LevelGeometry,
  cam: ShellCamera,
  view: ShellView,
  opts: DrawOptions,
) {
  const proj = makeProjector(cam, view)
  const P = proj.toScreen

  drawSheet(ctx, cam, view, P)
  drawZones(ctx, geom, P)
  drawRoomFills(ctx, geom.rooms, P, opts)
  drawUnderlay(ctx, geom.underlayWalls, P)
  if (opts.showFixtures) drawComponents(ctx, geom.components, cam, P)
  drawWalls(ctx, geom.walls, cam, P)
  drawOpenings(ctx, geom, cam, P)
  drawRoomLabels(ctx, geom.rooms, cam, P, opts)
  if (opts.showDims) drawDims(ctx, geom, cam, view, P)
}

function drawSheet(ctx: Ctx2D, cam: ShellCamera, view: ShellView, P: (x: number, y: number) => [number, number]) {
  ctx.fillStyle = SHEET_BG
  ctx.fillRect(0, 0, view.w, view.h)

  const px1 = cam.scale
  const px5 = 5 * cam.scale
  const [ox, oy] = P(0, 0)
  const grid1 = px1 >= 7 ? px1 : 0
  const grid5 = px5 >= 12 ? px5 : 0
  if (grid1) {
    ctx.strokeStyle = GRID_1FT
    ctx.lineWidth = 1
    for (let x = ((ox % grid1) + grid1) % grid1; x < view.w; x += grid1) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, view.h); ctx.stroke()
    }
    for (let y = ((oy % grid1) + grid1) % grid1; y < view.h; y += grid1) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(view.w, y); ctx.stroke()
    }
  }
  if (grid5) {
    ctx.strokeStyle = GRID_5FT
    ctx.lineWidth = 1
    for (let x = ((ox % grid5) + grid5) % grid5; x < view.w; x += grid5) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, view.h); ctx.stroke()
    }
    for (let y = ((oy % grid5) + grid5) % grid5; y < view.h; y += grid5) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(view.w, y); ctx.stroke()
    }
  }
}

function pathPoly(ctx: Ctx2D, poly: Array<[number, number]>, P: (x: number, y: number) => [number, number]) {
  ctx.beginPath()
  poly.forEach(([x, y], i) => {
    const [sx, sy] = P(x, y)
    if (i === 0) ctx.moveTo(sx, sy)
    else ctx.lineTo(sx, sy)
  })
  ctx.closePath()
}

function drawZones(ctx: Ctx2D, geom: LevelGeometry, P: (x: number, y: number) => [number, number]) {
  for (const z of geom.zones) {
    pathPoly(ctx, z.polygon, P)
    ctx.fillStyle = ZONE_FILL[String(z.kind).toLowerCase()] ?? ZONE_FILL.living
    ctx.fill()
  }
  // upper-level subfloor slabs (light sand fill behind rooms)
  for (const f of geom.floors) {
    const poly = (f.polygon && f.polygon.length >= 3 ? f.polygon : f.bbox_poly) ?? []
    if (poly.length < 3) continue
    const isDeck = /deck|patio|balcony|porch/i.test(String(f.type_name ?? ''))
    pathPoly(ctx, poly as Array<[number, number]>, P)
    ctx.fillStyle = isDeck ? 'rgba(217, 155, 67, 0.13)' : 'rgba(243, 213, 155, 0.08)'
    ctx.fill()
  }
}

function roomStatusKey(r: ShellRoom, statusMap: Map<string, ShellRoomStatus>): ShellRoomStatus | null {
  const n = String(r.number ?? '').trim()
  if (!n) return null
  return statusMap.get(n.toLowerCase()) ?? null
}

function drawRoomFills(
  ctx: Ctx2D,
  rooms: Array<ShellRoom>,
  P: (x: number, y: number) => [number, number],
  opts: DrawOptions,
) {
  for (const r of rooms) {
    const st = roomStatusKey(r, opts.statusMap)
    const zone = String(r.zone ?? '').toLowerCase()
    const base = st ? TINT[st] : null
    ctx.fillStyle = base
      ? base.fill
      : zone === 'garage'
        ? ZONE_FILL.garage
        : zone === 'porch'
          ? ZONE_FILL.porch
          : ZONE_FILL.living
    pathPoly(ctx, r.polygon, P)
    ctx.fill()
    if (base && base.edge) {
      ctx.strokeStyle = base.edge
      ctx.lineWidth = 1.2
      ctx.stroke()
    }
  }
  // hovered room outline (brand blue)
  if (opts.hoverRoom) {
    const r = rooms.find((x) => String(x.number ?? '').trim().toLowerCase() === opts.hoverRoom)
    if (r) {
      pathPoly(ctx, r.polygon, P)
      ctx.strokeStyle = 'rgba(41, 174, 255, 0.85)'
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }
}

function drawUnderlay(ctx: Ctx2D, walls: Array<ShellWall>, P: (x: number, y: number) => [number, number]) {
  if (!walls.length) return
  ctx.save()
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)'
  ctx.lineWidth = 1.3
  ctx.setLineDash([6, 4])
  for (const w of walls) {
    const a = P(w.p1[0], w.p1[1])
    const b = P(w.p2[0], w.p2[1])
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke()
  }
  ctx.restore()
}

/** Wall thickness in px: glass panels are a hairline; everything else is its real thickness with a floor. */
function wallPx(w: ShellWall, scale: number): number {
  return isGlassPanelWall(w)
    ? Math.max(1.5, Math.min(2.4, 0.09 * scale))
    : Math.max(w.is_exterior ? 4.5 : 3.0, wallThicknessFt(w) * scale)
}

/**
 * Double-line walls, three passes over the wall list (reference section 4):
 * (a) every wall body in its face colour, (b) then every non-glass core in
 * dark slate — all bodies before all cores, or corners and tees show a line
 * across them — (c) callout tags (none here: the intent shell has no edited walls).
 */
function drawWalls(
  ctx: Ctx2D,
  walls: Array<ShellWall>,
  cam: ShellCamera,
  P: (x: number, y: number) => [number, number],
) {
  const seg = (w: ShellWall) => {
    const a = P(w.p1[0], w.p1[1])
    const b = P(w.p2[0], w.p2[1])
    ctx.beginPath()
    ctx.moveTo(a[0], a[1])
    ctx.lineTo(b[0], b[1])
    ctx.stroke()
  }
  // (a) wall bodies in the face colour
  for (const w of walls) {
    const glass = isGlassPanelWall(w)
    ctx.lineCap = glass ? 'butt' : 'square'
    ctx.strokeStyle = glass ? '#8fd0f5' : w.is_exterior ? '#eee6d4' : '#8f9299'
    ctx.lineWidth = wallPx(w, cam.scale)
    seg(w)
  }
  // (b) dark slate core over the body; glass and hairline walls have no core
  for (const w of walls) {
    if (isGlassPanelWall(w)) continue
    const pxThick = wallPx(w, cam.scale)
    if (pxThick < 3.6) continue
    const edge = Math.max(0.9, Math.min(1.6, pxThick * 0.2))
    ctx.lineCap = 'square'
    ctx.strokeStyle = w.is_exterior ? '#2c2e34' : '#25272c'
    ctx.lineWidth = pxThick - 2 * edge
    seg(w)
  }
}

/**
 * Doors, cased openings, pocket / sliding / shower doors, windows and overhead
 * bays — drawn in the opening's local frame (x along the wall), mirroring the
 * reference renderer's section 5.
 */
function drawOpenings(
  ctx: Ctx2D,
  geom: LevelGeometry,
  cam: ShellCamera,
  P: (x: number, y: number) => [number, number],
) {
  const wallById = geom.wallById ?? new Map(geom.walls.map((w) => [String(w.id), w] as const))
  for (const o of geom.openings) {
    const { subKind, winStyle } = classifyOpening(o)
    const [cx, cy] = P(o.loc[0], o.loc[1])
    const wFt = openingWidthFt(o, subKind)
    const halfPx = Math.max(5, 0.5 * wFt * cam.scale)
    const ang = openingModelAngle(o, wallById)
    const screenAng = Math.atan2(-Math.sin(ang), Math.cos(ang))

    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(screenAng)

    // wall cut in the sheet colour, sized to the host wall so it never eats into
    // casework standing against the wall (narrow on a shower glass screen)
    const hostWall = o.host_wall_id != null ? wallById.get(String(o.host_wall_id)) : undefined
    const hostPx = hostWall
      ? Math.max(hostWall.is_exterior ? 4.5 : 3.0, wallThicknessFt(hostWall) * cam.scale)
      : Math.max(4.5, 0.55 * cam.scale)
    ctx.strokeStyle = SHEET_BG
    ctx.lineCap = 'butt'
    ctx.lineWidth = subKind === 'shower_door' ? Math.max(3.5, Math.min(5, hostPx + 1)) : Math.max(6, hostPx + 1.6)
    ctx.beginPath()
    ctx.moveTo(-halfPx, 0)
    ctx.lineTo(halfPx, 0)
    ctx.stroke()

    const col = subKind === 'window' ? '#7cc8f8' : '#29aeff'
    ctx.strokeStyle = col
    ctx.lineWidth = 1.5
    const jT = hostPx * 0.5
    // jamb end-ticks across the host wall thickness close the two wall ends at the cut
    const drawJambs = () => {
      ctx.beginPath()
      ctx.moveTo(-halfPx, -jT)
      ctx.lineTo(-halfPx, jT)
      ctx.moveTo(halfPx, -jT)
      ctx.lineTo(halfPx, jT)
      ctx.stroke()
    }
    const ori = openingOrientation(o, ang)
    const swingDir = ori.swing * (o.flipped ? -1 : 1)
    // quarter arc from a leaf tip back to the wall at x = 0 (hinge side decides the sweep)
    const arcFrom = (hingeX: number, r: number, hingeAtMinus: boolean) => {
      ctx.arc(hingeX, 0, r, hingeAtMinus ? 0 : Math.PI, swingDir * Math.PI * 0.5, hingeAtMinus ? swingDir < 0 : swingDir > 0)
    }

    if (subKind === 'window') {
      // frame spans the full wall thickness (both wall faces carry through)
      const winT = Math.max(5, hostPx)
      ctx.strokeRect(-halfPx, -winT * 0.5, halfPx * 2, winT)
      if (winStyle === 'sliding') {
        // two offset sashes that lap at the centre, inside the frame
        const off = Math.max(1.0, winT * 0.2)
        const lap = Math.min(4, halfPx * 0.12)
        ctx.beginPath()
        ctx.moveTo(-halfPx, -off)
        ctx.lineTo(lap, -off)
        ctx.moveTo(-lap, off)
        ctx.lineTo(halfPx, off)
        ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.moveTo(-halfPx, 0)
        ctx.lineTo(halfPx, 0)
        ctx.stroke()
      }
    } else if (subKind === 'garage') {
      ctx.setLineDash([4, 2])
      ctx.strokeRect(-halfPx, -3.5, halfPx * 2, 7)
      ctx.setLineDash([])
    } else if (subKind === 'cased_opening') {
      // framed opening: jambs only, plus a faint dashed header on a wide portal. No leaf, no swing.
      ctx.lineWidth = 1.3
      drawJambs()
      if (wFt >= 5.0) {
        ctx.save()
        ctx.globalAlpha = 0.5
        ctx.lineWidth = 0.9
        ctx.setLineDash([5, 4])
        ctx.beginPath()
        ctx.moveTo(-halfPx, -hostPx * 0.38)
        ctx.lineTo(halfPx, -hostPx * 0.38)
        ctx.moveTo(-halfPx, hostPx * 0.38)
        ctx.lineTo(halfPx, hostPx * 0.38)
        ctx.stroke()
        ctx.restore()
      }
    } else if (subKind === 'pocket') {
      // pocket door: jambs, a thin leaf drawn half open with its other half inside
      // the wall on the pocket side, and the dashed pocket cavity one leaf deep. No swing.
      const pk = ori.pocket * (o.flipped ? -1 : 1)
      const lt = Math.max(1.6, Math.min(3, hostPx * 0.3))
      const fullW = halfPx * 2
      ctx.lineWidth = 1.3
      drawJambs()
      ctx.save()
      ctx.globalAlpha = 0.75
      ctx.lineWidth = 0.9
      ctx.setLineDash([3, 2.5])
      ctx.strokeRect(pk > 0 ? halfPx : -halfPx - fullW, -lt * 0.5 - 1, fullW, lt + 2)
      ctx.restore()
      ctx.fillStyle = col
      ctx.fillRect(pk > 0 ? 0 : -fullW, -lt * 0.5, fullW, lt)
    } else if (subKind === 'shower_door') {
      // frameless glass door: one glass line in the screen plus a short 30° ajar
      // tick at the hinge. No arc.
      const hs = ori.hinge
      const tick = 0.35 * halfPx * 2
      const ajar = Math.PI / 6
      ctx.strokeStyle = 'rgba(165, 225, 250, 0.95)'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(-halfPx, 0)
      ctx.lineTo(halfPx, 0)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(165, 225, 250, 0.75)'
      ctx.lineWidth = 1.0
      ctx.beginPath()
      ctx.moveTo(hs * halfPx, 0)
      ctx.lineTo(hs * halfPx - hs * tick * Math.cos(ajar), swingDir * tick * Math.sin(ajar))
      ctx.moveTo(-halfPx, -2)
      ctx.lineTo(-halfPx, 2)
      ctx.moveTo(halfPx, -2)
      ctx.lineTo(halfPx, 2)
      ctx.stroke()
    } else if (subKind === 'slider') {
      ctx.lineWidth = 1.3
      drawJambs()
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(-halfPx, -2)
      ctx.lineTo(2, -2)
      ctx.moveTo(-2, 2)
      ctx.lineTo(halfPx, 2)
      ctx.stroke()
    } else if (subKind === 'double_door') {
      // double hinged door: twin leaves of half the opening each, hinged at the
      // two jambs, arcs meeting at the centre
      ctx.lineWidth = 1.3
      drawJambs()
      for (const hs of [-1, 1] as const) {
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(hs * halfPx, 0)
        ctx.lineTo(hs * halfPx, swingDir * halfPx)
        ctx.stroke()
        ctx.beginPath()
        ctx.lineWidth = 1.0
        arcFrom(hs * halfPx, halfPx, hs < 0)
        ctx.stroke()
      }
    } else {
      // hinged single door: leaf + 90° swing arc. With scan orientation the hinge
      // end and swing side are the model's and the leaf is the full door width;
      // without it the old look (hinge at −halfPx, 0.82 leaf).
      const hs = ori.hinge
      const r = halfPx * 2 * (ori.fromRevit ? 1.0 : 0.82)
      if (ori.fromRevit) {
        ctx.lineWidth = 1.3
        drawJambs()
        ctx.lineWidth = 1.5
      }
      ctx.beginPath()
      ctx.moveTo(hs * halfPx, 0)
      ctx.lineTo(hs * halfPx, swingDir * r)
      ctx.stroke()
      ctx.beginPath()
      ctx.lineWidth = 1.0
      arcFrom(hs * halfPx, r, hs < 0)
      ctx.stroke()
    }
    ctx.restore()
  }
}

// ---- fixtures (CAD symbols — ported from drawSingleComponent) -------------

function drawComponents(
  ctx: Ctx2D,
  comps: Array<ShellComponent>,
  cam: ShellCamera,
  P: (x: number, y: number) => [number, number],
) {
  for (const c of comps) {
    const [cx, cy] = P(c.loc[0], c.loc[1])
    const cw = Math.max(4, (c.width_ft ?? 2) * cam.scale)
    const cd = Math.max(4, (c.depth_ft ?? 2) * cam.scale)
    const rot = -((c.render_rot_deg ?? 0) * Math.PI) / 180

    let lfx = 0, lfy = 1, hasFront = false
    if (Array.isArray(c.front_dir) && c.front_dir.length === 2) {
      const fl = Math.hypot(c.front_dir[0], c.front_dir[1])
      if (fl > 0.1) {
        const bsx = c.front_dir[0] / fl
        const bsy = -(c.front_dir[1] / fl)
        const cb = Math.cos(-rot), sb = Math.sin(-rot)
        lfx = bsx * cb - bsy * sb
        lfy = bsx * sb + bsy * cb
        hasFront = true
      }
    }
    const swap = hasFront ? Math.abs(lfx) > Math.abs(lfy) : cw > cd
    const aw = swap ? cd : cw
    const ad = swap ? cw : cd
    const ahw = aw * 0.5, ahd = ad * 0.5

    ctx.save()
    ctx.translate(cx, cy)
    if (rot !== 0) ctx.rotate(rot)
    if (c.is_upper_cab) ctx.globalAlpha = 0.55

    const sub = String(c.subtype ?? c.kind ?? '').toLowerCase()
    if (sub === 'toilet') {
      ctx.fillStyle = '#ecfeff'; ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 1.2
      roundRectPath(ctx, -ahw, -ahd, aw * 0.62, ad, 2)
      ctx.fill(); ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(ahw * 0.18, 0, aw * 0.34, ad * 0.42, 0, 0, Math.PI * 2)
      ctx.fill(); ctx.stroke()
    } else if (sub === 'tub') {
      ctx.fillStyle = '#ecfeff'; ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 1.2
      roundRectPath(ctx, -ahw, -ahd, aw, ad, 4); ctx.fill(); ctx.stroke()
      roundRectPath(ctx, -ahw + 5, -ahd + 5, aw - 10, ad - 10, 7)
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.55)'; ctx.stroke()
    } else if (sub === 'shower') {
      ctx.fillStyle = '#ecfeff'; ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 1.2
      ctx.fillRect(-ahw, -ahd, aw, ad); ctx.strokeRect(-ahw, -ahd, aw, ad)
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.5)'
      ctx.beginPath()
      ctx.moveTo(-ahw, -ahd); ctx.lineTo(ahw, ahd)
      ctx.moveTo(-ahw, ahd); ctx.lineTo(ahw, -ahd)
      ctx.stroke()
    } else if (sub === 'sink' || sub === 'vanity') {
      ctx.fillStyle = '#ecfeff'; ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 1.2
      ctx.fillRect(-ahw, -ahd, aw, ad); ctx.strokeRect(-ahw, -ahd, aw, ad)
      ctx.beginPath()
      ctx.ellipse(0, 0, Math.min(ahw, ahd) * 0.62, Math.min(ahw, ahd) * 0.5, 0, 0, Math.PI * 2)
      ctx.fill(); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(0, -ahd); ctx.lineTo(0, -ahd + 4); ctx.stroke()
    } else if (sub === 'range') {
      ctx.fillStyle = '#fff1f2'; ctx.strokeStyle = '#fb7185'; ctx.lineWidth = 1.2
      ctx.fillRect(-ahw, -ahd, aw, ad); ctx.strokeRect(-ahw, -ahd, aw, ad)
      ctx.fillStyle = '#9f1239'
      const br = Math.min(aw, ad) * 0.14
      for (const [bx, by] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) {
        ctx.beginPath(); ctx.ellipse(bx * aw * 0.62, by * ad * 0.62, br, br, 0, 0, Math.PI * 2); ctx.fill()
      }
    } else if (sub === 'refrigerator') {
      ctx.fillStyle = '#f1f5f9'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2
      ctx.fillRect(-ahw, -ahd, aw, ad); ctx.strokeRect(-ahw, -ahd, aw, ad)
      ctx.beginPath(); ctx.moveTo(0, -ahd); ctx.lineTo(0, ahd); ctx.stroke()
    } else if (sub === 'washer_dryer') {
      ctx.fillStyle = '#f1f5f9'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2
      ctx.fillRect(-ahw, -ahd, aw, ad); ctx.strokeRect(-ahw, -ahd, aw, ad)
      ctx.beginPath(); ctx.arc(0, 0, Math.min(ahw, ahd) * 0.55, 0, Math.PI * 2); ctx.stroke()
    } else if (sub === 'island') {
      ctx.fillStyle = '#ede9fe'; ctx.strokeStyle = '#c4b5fd'; ctx.lineWidth = 1.3
      roundRectPath(ctx, -ahw, -ahd, aw, ad, 3); ctx.fill(); ctx.stroke()
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.4)'
      ctx.strokeRect(-ahw + 3, -ahd + 3, aw - 6, ad - 6)
    } else if (sub === 'column') {
      ctx.fillStyle = '#334155'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1
      const r = Math.max(2.5, Math.min(ahw, ahd))
      ctx.fillRect(-r, -r, r * 2, r * 2); ctx.strokeRect(-r, -r, r * 2, r * 2)
    } else if (sub === 'stair') {
      ctx.fillStyle = '#f1f5f9'; ctx.strokeStyle = 'rgba(148, 163, 184, 0.9)'; ctx.lineWidth = 1
      ctx.fillRect(-ahw, -ahd, aw, ad); ctx.strokeRect(-ahw, -ahd, aw, ad)
      const nT = Math.max(3, Math.floor(Math.max(ad, aw) / 9))
      ctx.beginPath()
      if (ad >= aw) {
        for (let i = 1; i < nT; i++) { const y = -ahd + (i / nT) * ad * 2; ctx.moveTo(-ahw, y); ctx.lineTo(ahw, y) }
      } else {
        for (let i = 1; i < nT; i++) { const x = -ahw + (i / nT) * aw * 2; ctx.moveTo(x, -ahd); ctx.lineTo(x, ahd) }
      }
      ctx.stroke()
      // direction arrow (up)
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.4
      ctx.beginPath()
      const ax = ad >= aw ? 0 : ahw - 8
      const ay = ad >= aw ? -ahd + 8 : 0
      ctx.moveTo(ax - 5, ay + 5); ctx.lineTo(ax, ay); ctx.lineTo(ax + 5, ay + 5)
      ctx.stroke()
    } else if (sub === 'fireplace') {
      ctx.fillStyle = '#f1f5f9'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2
      ctx.fillRect(-ahw, -ahd, aw, ad); ctx.strokeRect(-ahw, -ahd, aw, ad)
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)'
      ctx.beginPath(); ctx.arc(0, 0, Math.min(ahw, ahd) * 0.6, 0, Math.PI * 2); ctx.stroke()
    } else {
      // casework default: cabinets & counters (front edge line, thin)
      const up = c.is_upper_cab
      ctx.fillStyle = up ? '#ede9fe' : '#ede9fe'
      ctx.strokeStyle = up ? 'rgba(139, 92, 246, 0.75)' : 'rgba(139, 92, 246, 0.65)'
      ctx.lineWidth = 1.1
      if (up) ctx.setLineDash([3, 2])
      ctx.fillRect(-ahw, -ahd, aw, ad); ctx.strokeRect(-ahw, -ahd, aw, ad)
      ctx.setLineDash([])
      ctx.strokeStyle = up ? 'rgba(139, 92, 246, 0.5)' : 'rgba(139, 92, 246, 0.4)'
      ctx.beginPath(); ctx.moveTo(-ahw, ahd); ctx.lineTo(ahw, ahd); ctx.stroke()
    }

    // small subtype label at low zoom stays off; at high zoom draw tiny text
    if (cam.scale >= 9 && ad > 16) {
      const labels: Record<string, string> = { range: 'R', refrigerator: 'RF', dishwasher: 'DW', sink: 'S', toilet: 'WC', washer_dryer: 'W/D' }
      const lab = labels[sub]
      if (lab) {
        ctx.font = '700 8px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#1c1c1c'
        ctx.fillText(lab, 0, 0)
      }
    }
    ctx.restore()
  }
}

// ---- labels ----------------------------------------------------------------

function drawRoomLabels(
  ctx: Ctx2D,
  rooms: Array<ShellRoom>,
  cam: ShellCamera,
  P: (x: number, y: number) => [number, number],
  opts: DrawOptions,
) {
  ctx.save()
  ctx.lineJoin = 'round'
  for (const r of rooms) {
    const num = String(r.number ?? '').trim()
    if (!num) continue
    if (cam.scale < 2.6) {
      // zoomed way out: just the room number, tiny
      const [cx, cy] = P(r.center?.[0] ?? r.polygon[0][0], r.center?.[1] ?? r.polygon[0][1])
      ctx.font = '700 10px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = 'rgba(236, 229, 213, 0.85)'
      ctx.fillText(num, cx, cy)
      continue
    }
    // tiny rooms (closets) only get labels once zoomed in far enough to fit them
    if ((r.area_sf ?? 0) > 0 && (r.area_sf ?? 0) < 30 && cam.scale < 9) continue
    const [cx, cy] = P(r.center?.[0] ?? r.polygon[0][0], r.center?.[1] ?? r.polygon[0][1])

    const st = roomStatusKey(r, opts.statusMap)
    const tint = st ? TINT[st] : TINT.unreviewed
    const name = String(r.name ?? '').trim()
    const span = roomSpanLabel(r)
    const line1 = `${num}${name && !/^room$/i.test(name) ? ' · ' + name : ''}`
    const line2 = span ? `${span} / ${Math.round(r.area_sf ?? 0)} SF` : `${Math.round(r.area_sf ?? 0)} SF`
    const statusTag = st === '2d_approved' ? '2D ✓' : st === 'confirmed' ? '✓' : st === 'needs_review' ? 'review' : null

    ctx.font = '700 11px sans-serif'
    const w1 = ctx.measureText(line1).width
    ctx.font = '600 9.5px sans-serif'
    const w2 = ctx.measureText(line2).width
    ctx.font = '700 8px sans-serif'
    const w3 = statusTag ? ctx.measureText(statusTag).width + 10 : 0
    const bw = Math.max(w1, w2) + 14
    const bh = 34 + (w3 ? 12 : 0)
    const bx = cx - bw / 2
    const by = cy - bh / 2

    ctx.fillStyle = 'rgba(12, 12, 12, 0.66)'
    roundRectPath(ctx, bx, by, bw, bh, 5)
    ctx.fill()
    if (st && st !== 'unreviewed') {
      ctx.strokeStyle = tint.edge
      ctx.lineWidth = 1
      ctx.stroke()
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '700 11px sans-serif'
    ctx.fillStyle = 'rgba(236, 229, 213, 0.96)'
    ctx.fillText(line1, cx, cy - (w3 ? 9 : 7))
    ctx.font = '600 9.5px sans-serif'
    ctx.fillStyle = 'rgba(41, 174, 255, 0.85)'
    ctx.fillText(line2, cx, cy + (w3 ? 2 : 5))
    if (statusTag) {
      ctx.fillStyle = tint.chip
      roundRectPath(ctx, cx - w3 / 2, cy + 9, w3, 12, 3)
      ctx.fill()
      ctx.font = '700 8px sans-serif'
      ctx.fillStyle = tint.chipText
      ctx.fillText(statusTag, cx, cy + 15)
    }
  }
  ctx.restore()
}

// ---- dimensions ------------------------------------------------------------

function dimLine(ctx: Ctx2D, x1: number, y1: number, x2: number, y2: number, label: string) {
  ctx.strokeStyle = 'rgba(41, 174, 255, 0.75)'
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
  const tick = (x: number, y: number, dx: number, dy: number) => {
    ctx.beginPath()
    ctx.moveTo(x - dx * 4, y - dy * 4)
    ctx.lineTo(x + dx * 4, y + dy * 4)
    ctx.stroke()
  }
  tick(x1, y1, (y2 - y1) / Math.max(1, Math.hypot(x2 - x1, y2 - y1)), (x1 - x2) / Math.max(1, Math.hypot(x2 - x1, y2 - y1)))
  tick(x2, y2, (y2 - y1) / Math.max(1, Math.hypot(x2 - x1, y2 - y1)), (x1 - x2) / Math.max(1, Math.hypot(x2 - x1, y2 - y1)))
  ctx.font = '700 10px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2
  const horizontal = Math.abs(x2 - x1) >= Math.abs(y2 - y1)
  ctx.save()
  ctx.translate(mx, my)
  if (horizontal) ctx.translate(0, -7)
  else {
    ctx.rotate(-Math.PI / 2)
    ctx.translate(0, -7)
  }
  const tw = ctx.measureText(label).width + 10
  ctx.fillStyle = 'rgba(2, 8, 23, 0.9)'
  roundRectPath(ctx, -tw / 2, -8, tw, 15, 3)
  ctx.fill()
  ctx.fillStyle = '#5cc4ff'
  ctx.fillText(label, 0, 0)
  ctx.restore()
}

function drawDims(
  ctx: Ctx2D,
  geom: LevelGeometry,
  cam: ShellCamera,
  view: ShellView,
  P: (x: number, y: number) => [number, number],
) {
  // 1) overall extents from geometry actually on this level
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity
  for (const w of geom.walls) {
    for (const p of [w.p1, w.p2]) {
      if (p[0] < minx) minx = p[0]
      if (p[1] < miny) miny = p[1]
      if (p[0] > maxx) maxx = p[0]
      if (p[1] > maxy) maxy = p[1]
    }
  }
  if (minx === Infinity) return
  const off = 26 // px outside the drawing
  const a = P(minx, miny), b = P(maxx, miny), d = P(minx, maxy)
  // top width chain
  dimLine(ctx, a[0], a[1] - off, b[0], b[1] - off, formatFtIn(maxx - minx))
  // left depth chain
  dimLine(ctx, a[0] - off, a[1], d[0] - off, d[1], formatFtIn(maxy - miny))

  // 2) exterior wall segment dims (only when zoomed in enough to read them)
  if (cam.scale < 5) return
  ctx.font = '700 9px sans-serif'
  for (const w of geom.walls) {
    if (!w.is_exterior) continue
    const pa = P(w.p1[0], w.p1[1])
    const pb = P(w.p2[0], w.p2[1])
    const lenFt = Math.hypot(w.p2[0] - w.p1[0], w.p2[1] - w.p1[1])
    if (lenFt < 3) continue
    const lbl = formatFtIn(lenFt)
    const tw = Math.ceil(ctx.measureText(lbl).width) + 10
    const mx = (pa[0] + pb[0]) / 2, my = (pa[1] + pb[1]) / 2
    // pull the tag toward the outside of the building
    const horiz = Math.abs(pb[0] - pa[0]) >= Math.abs(pb[1] - pa[1])
    const outward = horiz
      ? [0, (my < view.h / 2 ? -1 : 1) * 13]
      : [(mx < view.w / 2 ? -1 : 1) * 13, 0]
    ctx.fillStyle = 'rgba(2, 8, 23, 0.88)'
    roundRectPath(ctx, mx + outward[0] - tw / 2, my + outward[1] - 8, tw, 14, 3)
    ctx.fill()
    ctx.fillStyle = 'rgba(92, 196, 255, 0.95)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(lbl, mx + outward[0], my + outward[1])
  }
}

// ---- hit testing (pointer → room) ------------------------------------------

export function hitRoom(
  geom: LevelGeometry,
  statusMap: Map<string, unknown>,
  sx: number,
  sy: number,
  cam: ShellCamera,
  view: ShellView,
): { room: ShellRoom; number: string } | null {
  const [mx, my] = makeProjector(cam, view).toModel(sx, sy)
  const candidates = geom.rooms.filter((r) => {
    const n = String(r.number ?? '').trim()
    return n && statusMap.has(n.toLowerCase())
  })
  // smallest area first → nested rooms win (bath inside master, etc.)
  const sorted = [...candidates].sort((a, b) => (a.area_sf ?? 1e9) - (b.area_sf ?? 1e9))
  for (const r of sorted) {
    if (pointInPoly(mx, my, r.polygon)) {
      return { room: r, number: String(r.number ?? '').trim() }
    }
  }
  return null
}
