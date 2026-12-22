/**
 * Design Intent Owned Copy — Interactive Civil, Driveway & Utility Handles, Trench Routing & Wall Stubs
 * Copied on 2026-12-22 from static/site_civil.js (sha256: 0f58ce15684e1ce78b5e6268eb344cc8119d3e029f762ca13e4d09ffa1860185).
 * Scoped per editor instance: mounts on open and disposes on close.
 * See src/lib/site-editor/ORIGIN.json.
 */

export function distFt(ll1, ll2, math) {
  if (!ll1 || !ll2) return 0;
  const [dx, dy] = math.lngLatToEastNorthFt(ll2[0], ll2[1], ll1[0], ll1[1]);
  return Math.hypot(dx, dy);
}

export function makeCircleRingFt(centerLng, centerLat, radiusFt, math, steps = 48) {
  const ring = [];
  for (let i = 0; i <= steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    const x = Math.cos(ang) * radiusFt;
    const y = Math.sin(ang) * radiusFt;
    ring.push(math.localFtToLngLat(x, y, centerLng, centerLat, 0, false));
  }
  return ring;
}

function lerpPt(p1, p2, t) {
  return [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
}

function bezierPt(p0, p1, p2, t) {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
  ];
}

function okLL(pt) {
  return Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]);
}

function dedupeCtrlFt(ctrl, minFt = 0.5) {
  const out = [];
  for (const pt of ctrl) {
    if (!out.length || Math.hypot(pt[0] - out[out.length - 1][0], pt[1] - out[out.length - 1][1]) >= minFt) {
      out.push([pt[0], pt[1]]);
    }
  }
  return out;
}

export function catmullRomCentripetalFt(ctrlIn, samplesPerSpan = 12) {
  const ctrl = dedupeCtrlFt(ctrlIn, 0.5);
  const n = ctrl.length;
  if (n === 0) return { pts: [], spanStart: [], ctrlCount: 0 };
  if (n === 1) return { pts: [[ctrl[0][0], ctrl[0][1]]], spanStart: [0], ctrlCount: 1 };
  if (n === 2) {
    const pts = [];
    for (let s = 0; s <= samplesPerSpan; s++) {
      pts.push(lerpPt(ctrl[0], ctrl[1], s / samplesPerSpan));
    }
    return { pts, spanStart: [0, samplesPerSpan], ctrlCount: 2 };
  }

  const ext = [
    [2 * ctrl[0][0] - ctrl[1][0], 2 * ctrl[0][1] - ctrl[1][1]],
    ...ctrl,
    [2 * ctrl[n - 1][0] - ctrl[n - 2][0], 2 * ctrl[n - 1][1] - ctrl[n - 2][1]],
  ];

  const alpha = 0.5;
  const knotStep = (a, b) => Math.max(1e-3, Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), alpha));
  const pts = [];
  const spanStart = [];

  for (let i = 0; i < n - 1; i++) {
    spanStart.push(pts.length);
    const p0 = ext[i];
    const p1 = ext[i + 1];
    const p2 = ext[i + 2];
    const p3 = ext[i + 3];
    const t0 = 0;
    const t1 = t0 + knotStep(p0, p1);
    const t2 = t1 + knotStep(p1, p2);
    const t3 = t2 + knotStep(p2, p3);

    const steps = i === n - 2 ? samplesPerSpan : samplesPerSpan - 1;
    for (let s = 0; s <= steps; s++) {
      const u = i === n - 2 ? s / samplesPerSpan : s / samplesPerSpan;
      const t = t1 + (t2 - t1) * u;
      const a1 = lerpPt(p0, p1, (t - t0) / (t1 - t0));
      const a2 = lerpPt(p1, p2, (t - t1) / (t2 - t1));
      const a3 = lerpPt(p2, p3, (t - t2) / (t3 - t2));
      const b1 = lerpPt(a1, a2, (t - t0) / (t2 - t0));
      const b2 = lerpPt(a2, a3, (t - t1) / (t3 - t1));
      const c = lerpPt(b1, b2, (t - t1) / (t2 - t1));
      pts.push(c);
    }
  }
  spanStart.push(pts.length - 1);
  return { pts, spanStart, ctrlCount: n };
}

export function ribbonSidesFt(pts, halfWidthFt) {
  const left = [];
  const right = [];
  const n = pts.length;
  if (n < 2) return { left, right };
  for (let i = 0; i < n; i++) {
    let tx = 0;
    let ty = 0;
    if (i > 0) {
      const dx = pts[i][0] - pts[i - 1][0];
      const dy = pts[i][1] - pts[i - 1][1];
      const l = Math.hypot(dx, dy) || 1;
      tx += dx / l;
      ty += dy / l;
    }
    if (i < n - 1) {
      const dx = pts[i + 1][0] - pts[i][0];
      const dy = pts[i + 1][1] - pts[i][1];
      const l = Math.hypot(dx, dy) || 1;
      tx += dx / l;
      ty += dy / l;
    }
    const tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl;
    const ny = tx / tl;
    left.push([pts[i][0] + nx * halfWidthFt, pts[i][1] + ny * halfWidthFt]);
    right.push([pts[i][0] - nx * halfWidthFt, pts[i][1] - ny * halfWidthFt]);
  }
  return { left, right };
}

// --- Exterior Wall Stub Solver & Slab-Avoiding Trench Router (ported from site_civil.js) ---

const STUB_ROOM_RULES = {
  water: [
    [/mech|mechanical|water\s*heater|utility/i, 100],
    [/mud|laundry/i, 85],
    [/kitchen|pantry/i, 72],
    [/bath/i, 62],
  ],
  sewer: [
    [/bath|restroom|powder|wc/i, 100],
    [/laundry|utility/i, 82],
    [/kitchen/i, 72],
  ],
  gas: [
    [/mech|mechanical|furnace|boiler/i, 100],
    [/kitchen|range/i, 92],
    [/great\s*room|living|fireplace/i, 74],
    [/laundry/i, 66],
  ],
  power: [
    [/garage|shop/i, 100],
    [/mech|utility|mud|laundry/i, 88],
  ],
};

function stubPtInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function ptDistToPolyEdges(x, y, poly) {
  let minD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let u = len2 > 1e-9 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
    u = Math.max(0, Math.min(1, u));
    const d = Math.hypot(x - (ax + dx * u), y - (ay + dy * u));
    if (d < minD) minD = d;
  }
  return minD;
}

function ptCoveredByPorch(x, y, porchPolys, eps = 0.25) {
  for (const pp of porchPolys) {
    if (stubPtInPoly(x, y, pp) || ptDistToPolyEdges(x, y, pp) <= eps) {
      return true;
    }
  }
  return false;
}

export function getEnclosedPerimeterSegments(mf) {
  const zones = Array.isArray(mf?.zones) ? mf.zones : [];
  const living = zones.find((z) => z.zone_type === "living") || zones[0];
  const poly = living?.polygon;
  if (!Array.isArray(poly) || poly.length < 3) return [];
  const porchPolys = zones
    .filter((z) => z.zone_type === "porch" && Array.isArray(z.polygon) && z.polygon.length >= 3)
    .map((z) => z.polygon);

  const segs = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len <= 0.5) continue;
    if (!porchPolys.length) {
      segs.push({ a: [a[0], a[1]], b: [b[0], b[1]], len, idx: i });
      continue;
    }
    const steps = Math.max(8, Math.ceil(len * 2));
    let runStart = null;
    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const mx = a[0] + (b[0] - a[0]) * ((k + 0.5) / steps);
      const my = a[1] + (b[1] - a[1]) * ((k + 0.5) / steps);
      const free = k < steps && !ptCoveredByPorch(mx, my, porchPolys, 0.2);
      if (free && runStart === null) {
        runStart = u;
      } else if (!free && runStart !== null) {
        const sa = [a[0] + (b[0] - a[0]) * runStart, a[1] + (b[1] - a[1]) * runStart];
        const sb = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
        const subLen = Math.hypot(sb[0] - sa[0], sb[1] - sa[1]);
        if (subLen > 0.75) {
          segs.push({ a: sa, b: sb, len: subLen, idx: i });
        }
        runStart = null;
      }
    }
  }
  if (!segs.length) {
    // Fallback if porches completely wrap 100% of living perimeter: use outer porch edges
    for (const pp of porchPolys) {
      for (let i = 0; i < pp.length; i++) {
        const a = pp[i];
        const b = pp[(i + 1) % pp.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len > 0.5 && ptDistToPolyEdges(0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), poly) > 0.25) {
          segs.push({ a: [a[0], a[1]], b: [b[0], b[1]], len, idx: i });
        }
      }
    }
  }
  return segs;
}

export function projectLocalPtToPerimeter(xFt, yFt, segments) {
  let best = null;
  for (const s of segments || []) {
    const dx = s.b[0] - s.a[0];
    const dy = s.b[1] - s.a[1];
    const len2 = dx * dx + dy * dy;
    let u = len2 > 1e-9 ? ((xFt - s.a[0]) * dx + (yFt - s.a[1]) * dy) / len2 : 0;
    u = Math.max(0.04, Math.min(0.96, u));
    const px = s.a[0] + dx * u;
    const py = s.a[1] + dy * u;
    const dist = Math.hypot(xFt - px, yFt - py);
    if (!best || dist < best.dist) {
      best = { pt: [px, py], dist, seg: s, t: u * s.len };
    }
  }
  return best || { pt: [xFt, yFt], dist: 0, seg: null, t: 0 };
}

function solveAutoWallStubLocal(kind, mf, srcLocalFt, avoidPtsLocal = []) {
  const segs = getEnclosedPerimeterSegments(mf);
  if (!segs.length) return [0, -20];
  const rooms = Array.isArray(mf?.rooms) ? mf.rooms : [];
  const rules = STUB_ROOM_RULES[kind] || [];

  let bestPt = null;
  let bestScore = -Infinity;

  for (const s of segs) {
    const samples = Math.max(3, Math.ceil(s.len / 4));
    for (let k = 1; k < samples; k++) {
      const u = k / samples;
      const px = s.a[0] + (s.b[0] - s.a[0]) * u;
      const py = s.a[1] + (s.b[1] - s.a[1]) * u;

      const distToSrc = Math.hypot(px - srcLocalFt[0], py - srcLocalFt[1]);
      let score = -distToSrc * 0.45;

      for (const r of rooms) {
        if (!Array.isArray(r.polygon) || r.polygon.length < 3) continue;
        let rw = 0;
        for (const [re, weight] of rules) {
          if (re.test(String(r.name || ""))) {
            rw = Math.max(rw, weight);
          }
        }
        if (rw > 0) {
          // Check proximity of wall point to room polygon
          let minRoomDist = Infinity;
          for (const rp of r.polygon) {
            minRoomDist = Math.min(minRoomDist, Math.hypot(px - rp[0], py - rp[1]));
          }
          if (minRoomDist < 16) {
            score += rw - minRoomDist * 2.2;
          }
        }
      }

      for (const av of avoidPtsLocal) {
        const dAv = Math.hypot(px - av[0], py - av[1]);
        if (dAv < 6) score -= (6 - dAv) * 18;
      }

      if (score > bestScore) {
        bestScore = score;
        bestPt = [px, py];
      }
    }
  }
  return bestPt || projectLocalPtToPerimeter(srcLocalFt[0], srcLocalFt[1], segs).pt;
}

function segOrient(ax, ay, bx, by, cx, cy) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segProperCross(a, b, c, d, eps = 1e-5) {
  const o1 = segOrient(a[0], a[1], b[0], b[1], c[0], c[1]);
  const o2 = segOrient(a[0], a[1], b[0], b[1], d[0], d[1]);
  const o3 = segOrient(c[0], c[1], d[0], d[1], a[0], a[1]);
  const o4 = segOrient(c[0], c[1], d[0], d[1], b[0], b[1]);
  return ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
         ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps));
}

function segCrossesPolyInterior(a, b, poly) {
  const steps = 28;
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const mx = a[0] + (b[0] - a[0]) * t;
    const my = a[1] + (b[1] - a[1]) * t;
    if (stubPtInPoly(mx, my, poly) && ptDistToPolyEdges(mx, my, poly) > 0.15) {
      return true;
    }
  }
  for (let i = 0; i < poly.length; i++) {
    if (segProperCross(a, b, poly[i], poly[(i + 1) % poly.length])) {
      return true;
    }
  }
  return false;
}

function segCrossesAnyObstacle(a, b, polys) {
  for (const poly of polys) {
    if (segCrossesPolyInterior(a, b, poly)) return true;
  }
  return false;
}

export function routeUtilityAroundFootprintLocal(sourceLocalFt, stubLocalFt, mf, clearanceFt = 5.0) {
  const zones = Array.isArray(mf?.zones) ? mf.zones : [];
  const obstaclePolys = zones
    .filter(
      (z) =>
        (z.zone_type === "living" || z.zone_type === "porch") &&
        Array.isArray(z.polygon) &&
        z.polygon.length >= 3
    )
    .map((z) => z.polygon);
  if (!obstaclePolys.length && zones[0]?.polygon?.length >= 3) {
    obstaclePolys.push(zones[0].polygon);
  }
  if (!obstaclePolys.length) {
    return [sourceLocalFt, stubLocalFt];
  }

  if (!segCrossesAnyObstacle(sourceLocalFt, stubLocalFt, obstaclePolys)) {
    return [sourceLocalFt, stubLocalFt];
  }

  // Build candidate detour waypoints around combined house+porch bbox AND each obstacle zone's corners
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const c = Math.max(3.5, clearanceFt);
  const candidates = [];
  for (const poly of obstaclePolys) {
    let zMinX = Infinity, zMaxX = -Infinity, zMinY = Infinity, zMaxY = -Infinity;
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x < zMinX) zMinX = x;
      if (x > zMaxX) zMaxX = x;
      if (y < zMinY) zMinY = y;
      if (y > zMaxY) zMaxY = y;
    }
    candidates.push(
      [zMinX - c, zMinY - c],
      [zMaxX + c, zMinY - c],
      [zMaxX + c, zMaxY + c],
      [zMinX - c, zMaxY + c]
    );
  }
  candidates.push(
    [minX - c, minY - c],
    [maxX + c, minY - c],
    [maxX + c, maxY + c],
    [minX - c, maxY + c]
  );

  // Keep only waypoints strictly outside all obstacle polygons
  const corners = [];
  for (const pt of candidates) {
    const insideAny = obstaclePolys.some(
      (poly) => stubPtInPoly(pt[0], pt[1], poly) || ptDistToPolyEdges(pt[0], pt[1], poly) < 1.0
    );
    if (!insideAny && !corners.some((q) => Math.hypot(q[0] - pt[0], q[1] - pt[1]) < 0.5)) {
      corners.push(pt);
    }
  }

  let bestPath = [sourceLocalFt, stubLocalFt];
  let bestLen = Infinity;
  const pathLen = (pts) => {
    let L = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    }
    return L;
  };

  for (let i = 0; i < corners.length; i++) {
    const p1 = corners[i];
    if (
      !segCrossesAnyObstacle(sourceLocalFt, p1, obstaclePolys) &&
      !segCrossesAnyObstacle(p1, stubLocalFt, obstaclePolys)
    ) {
      const cand = [sourceLocalFt, p1, stubLocalFt];
      const L = pathLen(cand);
      if (L < bestLen) {
        bestLen = L;
        bestPath = cand;
      }
    }
  }
  if (bestLen === Infinity) {
    for (let i = 0; i < corners.length; i++) {
      const p1 = corners[i];
      if (segCrossesAnyObstacle(sourceLocalFt, p1, obstaclePolys)) continue;
      for (let j = 0; j < corners.length; j++) {
        if (i === j) continue;
        const p2 = corners[j];
        if (
          !segCrossesAnyObstacle(p1, p2, obstaclePolys) &&
          !segCrossesAnyObstacle(p2, stubLocalFt, obstaclePolys)
        ) {
          const cand = [sourceLocalFt, p1, p2, stubLocalFt];
          const L = pathLen(cand);
          if (L < bestLen) {
            bestLen = L;
            bestPath = cand;
          }
        }
      }
    }
  }

  return bestPath;
}

export function createSiteCivil(studio, siteMap, dom) {
  const S = studio;
  const cleanups = [];
  let destroyed = false;

  const civil = {
    curveMidPt: null,
    _customCurve: false,
    _driveSpanMids: [],
    _powerDraftPts: [],
    markerEls: [],
    activeMarkerDrag: null,

    mount() {
      const unsub = S.on((evt, payload) => {
        if (destroyed) return;
        if (evt === "hydrated" || evt === "reverted") {
          if (S.civil.driveway.customCurve && okLL(S.civil.driveway.curveMidLngLat)) {
            this.curveMidPt = S.civil.driveway.curveMidLngLat.slice();
            this._customCurve = true;
          } else {
            this.curveMidPt = null;
            this._customCurve = false;
          }
        } else if (evt === "road:changed" && payload?.edgeChanged) {
          // Snap road entry & street utility taps onto the newly chosen road edge
          this.snapRoadAnchorsToSelectedEdge(true);
          siteMap.refreshAllLayers();
        } else if (evt === "civil:changed") {
          siteMap.refreshAllLayers();
        }
      });
      cleanups.push(unsub);

      const onKeyDown = (e) => {
        if (destroyed) return;
        if (e.key === "Escape") {
          if (S.toolMode === "draw_power") {
            this.cancelPowerDraw();
          } else if (S.toolMode !== "pan") {
            S.setToolMode("pan");
          }
        } else if (e.key === "Enter" && S.toolMode === "draw_power") {
          this.finishPowerDraw();
        }
      };
      if (typeof window !== "undefined") {
        window.addEventListener("keydown", onKeyDown);
        cleanups.push(() => window.removeEventListener("keydown", onKeyDown));
      }

      siteMap.refreshAllLayers();
    },

    getSelectedRoadEdgeLL() {
      const verts = S.parcel.verticesFt || [];
      if (verts.length < 3) {
        const c = [S.placement.lng, S.placement.lat];
        return [
          S.math.localFtToLngLat(-100, -150, c[0], c[1], 0, false),
          S.math.localFtToLngLat(100, -150, c[0], c[1], 0, false),
        ];
      }
      const idx = ((S.road.edgeIndex % verts.length) + verts.length) % verts.length;
      return [
        S.math.projectFtToLngLat(verts[idx], S.originLatLng),
        S.math.projectFtToLngLat(verts[(idx + 1) % verts.length], S.originLatLng),
      ];
    },

    projectOntoRoadEdge(targetLL, clampMargin = 0.06) {
      const [aLL, bLL] = this.getSelectedRoadEdgeLL();
      const [bx, by] = S.math.lngLatToEastNorthFt(bLL[0], bLL[1], aLL[0], aLL[1]);
      const [tx, ty] = S.math.lngLatToEastNorthFt(targetLL[0], targetLL[1], aLL[0], aLL[1]);
      const len2 = bx * bx + by * by;
      let u = len2 > 1e-9 ? (tx * bx + ty * by) / len2 : 0.5;
      u = Math.max(clampMargin, Math.min(1 - clampMargin, u));
      return S.math.localFtToLngLat(bx * u, by * u, aLL[0], aLL[1], 0, false);
    },

    pointAlongRoadEdgeOffsetFt(baseLL, offsetAlongFt) {
      const [aLL, bLL] = this.getSelectedRoadEdgeLL();
      const [bx, by] = S.math.lngLatToEastNorthFt(bLL[0], bLL[1], aLL[0], aLL[1]);
      const [px, py] = S.math.lngLatToEastNorthFt(baseLL[0], baseLL[1], aLL[0], aLL[1]);
      const len = Math.hypot(bx, by) || 1;
      let distAlong = (px * bx + py * by) / len + offsetAlongFt;
      distAlong = Math.max(6, Math.min(len - 6, distAlong));
      const u = Math.max(0.05, Math.min(0.95, distAlong / len));
      return S.math.localFtToLngLat(bx * u, by * u, aLL[0], aLL[1], 0, false);
    },

    snapRoadAnchorsToSelectedEdge(forceMove) {
      const houseLL = [S.placement.lng, S.placement.lat];
      if (forceMove || !okLL(S.civil.gate.lngLat)) {
        S.civil.gate.lngLat = this.projectOntoRoadEdge(houseLL, 0.12);
        this._customCurve = false;
        S.civil.driveway.customCurve = false;
        S.civil.driveway.curveMidLngLat = null;
        S.civil.driveway.waypoints = [];
      }
      const gateLL = S.civil.gate.lngLat;
      if (forceMove) {
        if (S.modes.water === "street") S.civil.water.tapLngLat = this.pointAlongRoadEdgeOffsetFt(gateLL, 28);
        if (S.modes.sewer === "street") S.civil.sewer.tapLngLat = this.pointAlongRoadEdgeOffsetFt(gateLL, -28);
        if (S.modes.gas === "street") S.civil.gas.tapLngLat = this.pointAlongRoadEdgeOffsetFt(gateLL, 46);
        if (S.modes.electrical !== "off" && !S.civil.power.customPoints) {
          S.civil.power.poleLngLat = this.pointAlongRoadEdgeOffsetFt(gateLL, -46);
        }
      }
    },

    computeAutoApronLL() {
      const mf = S.getEffectiveFootprint();
      const { lng, lat, rotationDeg, mirrorX } = S.placement;
      if (!mf) return S.math.localFtToLngLat(0, -24, lng, lat, rotationDeg, mirrorX);

      let gx = 0;
      let gy = -(mf.depth_ft || 48) * 0.5 - 4;
      if (Array.isArray(mf.garage_box_ft) && mf.garage_box_ft.length === 4) {
        const [x0, y0, x1, y1] = mf.garage_box_ft;
        const face = String(mf.garage_face || "S").toUpperCase();
        if (face === "E") {
          gx = x1 + 4;
          gy = 0.5 * (y0 + y1);
        } else if (face === "W") {
          gx = x0 - 4;
          gy = 0.5 * (y0 + y1);
        } else if (face === "N") {
          gx = 0.5 * (x0 + x1);
          gy = y1 + 4;
        } else {
          gx = 0.5 * (x0 + x1);
          gy = y0 - 4;
        }
      }
      return S.math.localFtToLngLat(gx, gy, lng, lat, rotationDeg, mirrorX);
    },

    resolveWallStub(kind, stateSlot, srcLL, avoidLocalPts) {
      const mf = S.getEffectiveFootprint();
      const { lng, lat, rotationDeg, mirrorX } = S.placement;
      const segs = getEnclosedPerimeterSegments(mf);

      if (stateSlot.stubCustom && okLL(stateSlot.stubLngLat)) {
        const [lx, ly] = S.math.lngLatToLocalFt(
          stateSlot.stubLngLat[0],
          stateSlot.stubLngLat[1],
          lng,
          lat,
          rotationDeg,
          mirrorX
        );
        const snapped = segs.length ? projectLocalPtToPerimeter(lx, ly, segs).pt : [lx, ly];
        stateSlot.stubLocalFt = snapped;
        stateSlot.stubLngLat = S.math.localFtToLngLat(snapped[0], snapped[1], lng, lat, rotationDeg, mirrorX);
        return { localFt: snapped, lngLat: stateSlot.stubLngLat };
      }

      const srcLocal = okLL(srcLL)
        ? S.math.lngLatToLocalFt(srcLL[0], srcLL[1], lng, lat, rotationDeg, mirrorX)
        : [0, -40];
      const autoLocal = solveAutoWallStubLocal(kind, mf, srcLocal, avoidLocalPts);
      stateSlot.stubLocalFt = autoLocal;
      stateSlot.stubLngLat = S.math.localFtToLngLat(autoLocal[0], autoLocal[1], lng, lat, rotationDeg, mirrorX);
      return { localFt: autoLocal, lngLat: stateSlot.stubLngLat };
    },

    routeToWallStub(srcLL, stubObj) {
      const mf = S.getEffectiveFootprint();
      const { lng, lat, rotationDeg, mirrorX } = S.placement;
      const srcLocal = S.math.lngLatToLocalFt(srcLL[0], srcLL[1], lng, lat, rotationDeg, mirrorX);
      const localChain = routeUtilityAroundFootprintLocal(srcLocal, stubObj.localFt, mf, 5.0);
      const ptsLL = localChain.map(([x, y]) => S.math.localFtToLngLat(x, y, lng, lat, rotationDeg, mirrorX));
      ptsLL[0] = [srcLL[0], srcLL[1]];
      ptsLL[ptsLL.length - 1] = [stubObj.lngLat[0], stubObj.lngLat[1]];
      let lf = 0;
      for (let i = 0; i < ptsLL.length - 1; i++) {
        lf += distFt(ptsLL[i], ptsLL[i + 1], S.math);
      }
      return { points: ptsLL, runLf: Math.round(lf) };
    },

    recalculateCivilGeometry() {
      const houseLL = [S.placement.lng, S.placement.lat];
      const mf = S.getEffectiveFootprint();
      const houseW = mf?.width_ft || 42;
      const houseD = mf?.depth_ft || 48;

      // 1. Road Entry & Curved Driveway
      if (!okLL(S.civil.gate.lngLat)) {
        S.civil.gate.lngLat = this.projectOntoRoadEdge(houseLL, 0.12);
      }
      const gateLL = S.civil.gate.lngLat;
      const autoApronLL = this.computeAutoApronLL();
      const dw = S.civil.driveway;
      const apronLL = okLL(dw.endLngLat) ? dw.endLngLat : autoApronLL;
      this._apronLL = apronLL;

      const way = Array.isArray(dw.waypoints) ? dw.waypoints.filter(okLL) : [];
      dw.waypoints = way;
      const toFt = (ll) => S.math.lngLatToEastNorthFt(ll[0], ll[1], gateLL[0], gateLL[1]);
      const toLL = (pt) => S.math.localFtToLngLat(pt[0], pt[1], gateLL[0], gateLL[1], 0, false);

      let drivePath = [];
      let spanMids = [];
      if (way.length > 0) {
        const ctrlLL = [gateLL, ...way, apronLL];
        const sp = catmullRomCentripetalFt(ctrlLL.map(toFt));
        drivePath = sp.pts.map(toLL);
        if (drivePath.length >= 2) {
          drivePath[0] = gateLL.slice();
          drivePath[drivePath.length - 1] = apronLL.slice();
        }
        for (let i = 0; i < ctrlLL.length - 1; i++) {
          if (sp.ctrlCount === ctrlLL.length && sp.spanStart.length === ctrlLL.length) {
            spanMids.push(drivePath[Math.floor((sp.spanStart[i] + sp.spanStart[i + 1]) / 2)]);
          } else {
            spanMids.push(lerpPt(ctrlLL[i], ctrlLL[i + 1], 0.5));
          }
        }
      } else {
        if (!this._customCurve && dw.customCurve && okLL(dw.curveMidLngLat)) {
          this.curveMidPt = dw.curveMidLngLat.slice();
          this._customCurve = true;
        }
        const midRough = lerpPt(gateLL, apronLL, 0.5);
        const spanFt = Math.max(40, distFt(gateLL, apronLL, S.math));
        if (!this._customCurve || !okLL(this.curveMidPt)) {
          const bowFt = Math.min(10, Math.max(2.5, spanFt * 0.05));
          this.curveMidPt = S.math.localFtToLngLat(bowFt, 0, midRough[0], midRough[1], 0, false);
        }
        const hullPt = [
          2 * this.curveMidPt[0] - 0.5 * (gateLL[0] + apronLL[0]),
          2 * this.curveMidPt[1] - 0.5 * (gateLL[1] + apronLL[1]),
        ];
        for (let i = 0; i <= 18; i++) {
          drivePath.push(bezierPt(gateLL, hullPt, apronLL, i / 18));
        }
        spanMids = [drivePath[9]];
      }
      dw.points = drivePath;
      this._driveSpanMids = spanMids;

      let totalDriveLf = 0;
      for (let i = 0; i < drivePath.length - 1; i++) {
        totalDriveLf += distFt(drivePath[i], drivePath[i + 1], S.math);
      }
      dw.lf = Math.round(totalDriveLf);

      const mainFt = drivePath.map(toFt);
      if (mainFt.length >= 2) {
        const endFt = mainFt[mainFt.length - 1];
        const prevFt = mainFt[mainFt.length - 2];
        dw.turnAngleDeg =
          Math.round(((Math.atan2(endFt[1] - prevFt[1], endFt[0] - prevFt[0]) * 180) / Math.PI) * 10) / 10;
      }

      const usedStubLocals = [];

      // 2. Water (Private Well w/ 100' ring OR Street Water Meter + trench)
      const wl = S.civil.well;
      const wt = S.civil.water;
      wl.points = [];
      wl.runLf = 0;
      wt.points = [];
      wt.runLf = 0;
      if (S.modes.water === "well") {
        if (!okLL(wl.lngLat)) {
          // Place default well inside lot or 65 ft NW of house
          wl.lngLat = this.pickDefaultPointNearHouse(-Math.min(68, houseW + 24), Math.min(62, houseD + 18));
        }
        const stub = this.resolveWallStub("water", wt, wl.lngLat, usedStubLocals);
        usedStubLocals.push(stub.localFt);
        const run = this.routeToWallStub(wl.lngLat, stub);
        wl.points = run.points;
        wl.runLf = run.runLf;
      } else if (S.modes.water === "street") {
        if (!okLL(wt.tapLngLat)) {
          wt.tapLngLat = this.pointAlongRoadEdgeOffsetFt(gateLL, 26);
        }
        const stub = this.resolveWallStub("water", wt, wt.tapLngLat, usedStubLocals);
        usedStubLocals.push(stub.localFt);
        const run = this.routeToWallStub(wt.tapLngLat, stub);
        wt.points = run.points;
        wt.runLf = run.runLf;
      }

      // 3. Sewer (Septic system OR Street Sewer Tap + trench)
      const sp = S.civil.septic;
      const sw = S.civil.sewer;
      sp.linePoints = [];
      sp.lineLf = 0;
      sw.points = [];
      sw.runLf = 0;
      if (S.modes.sewer === "septic") {
        if (!okLL(sp.lngLat)) {
          sp.lngLat = this.pickDefaultPointNearHouse(Math.min(64, houseW + 22), -Math.min(66, houseD + 18));
        }
        const stub = this.resolveWallStub("sewer", sw, sp.lngLat, usedStubLocals);
        usedStubLocals.push(stub.localFt);
        const run = this.routeToWallStub(sp.lngLat, stub);
        sp.linePoints = run.points;
        sp.lineLf = run.runLf;
      } else if (S.modes.sewer === "street") {
        if (!okLL(sw.tapLngLat)) {
          sw.tapLngLat = this.pointAlongRoadEdgeOffsetFt(gateLL, -26);
        }
        const stub = this.resolveWallStub("sewer", sw, sw.tapLngLat, usedStubLocals);
        usedStubLocals.push(stub.localFt);
        const run = this.routeToWallStub(sw.tapLngLat, stub);
        sw.points = run.points;
        sw.runLf = run.runLf;
      }

      // 4. Electrical (Underground Trench OR Overhead Pole Line + Bends + Meter)
      const pw = S.civil.power;
      if (S.modes.electrical !== "off") {
        if (!okLL(pw.poleLngLat)) {
          pw.poleLngLat = this.pointAlongRoadEdgeOffsetFt(gateLL, -42);
        }
        const apronLocalFt = okLL(apronLL)
          ? S.math.lngLatToLocalFt(
              apronLL[0],
              apronLL[1],
              S.placement.lng,
              S.placement.lat,
              S.placement.rotationDeg,
              S.placement.mirrorX
            )
          : null;
        const powerAvoidLocals = apronLocalFt ? [...usedStubLocals, apronLocalFt] : usedStubLocals;
        let meterObj = null;
        if (!okLL(pw.meterLngLat) || !pw.meterCustom) {
          meterObj = this.resolveWallStub(
            "power",
            { stubCustom: false, stubLngLat: null },
            pw.poleLngLat,
            powerAvoidLocals
          );
          pw.meterLngLat = meterObj.lngLat;
          usedStubLocals.push(meterObj.localFt);
        } else {
          const mLocal = S.math.lngLatToLocalFt(
            pw.meterLngLat[0],
            pw.meterLngLat[1],
            S.placement.lng,
            S.placement.lat,
            S.placement.rotationDeg,
            S.placement.mirrorX
          );
          meterObj = { localFt: mLocal, lngLat: pw.meterLngLat };
          usedStubLocals.push(mLocal);
        }
        if (Array.isArray(pw.customPoints) && pw.customPoints.length >= 2) {
          pw.points = pw.customPoints.map((pt) => [pt[0], pt[1]]);
          pw.poleLngLat = pw.points[0].slice();
          pw.meterLngLat = pw.points[pw.points.length - 1].slice();
          let pLf = 0;
          for (let i = 0; i < pw.points.length - 1; i++) {
            pLf += distFt(pw.points[i], pw.points[i + 1], S.math);
          }
          pw.runLf = Math.round(pLf);
        } else {
          const pRun = this.routeToWallStub(pw.poleLngLat, meterObj);
          pw.points = pRun.points;
          pw.runLf = pRun.runLf;
        }
      } else {
        pw.points = [];
        pw.runLf = 0;
      }

      // 5. Gas (Street Gas Tap OR Propane Tank + line)
      const gs = S.civil.gas;
      const pr = S.civil.propane;
      gs.points = [];
      gs.runLf = 0;
      pr.points = [];
      pr.runLf = 0;
      if (S.modes.gas === "propane") {
        if (!okLL(pr.tankLngLat)) {
          pr.tankLngLat = this.pickDefaultPointNearHouse(houseW * 0.5 + 24, 14);
        }
        const stub = this.resolveWallStub("gas", gs, pr.tankLngLat, usedStubLocals);
        const run = this.routeToWallStub(pr.tankLngLat, stub);
        pr.points = run.points;
        pr.runLf = run.runLf;
      } else if (S.modes.gas === "street") {
        if (!okLL(gs.tapLngLat)) {
          gs.tapLngLat = this.pointAlongRoadEdgeOffsetFt(gateLL, 44);
        }
        const stub = this.resolveWallStub("gas", gs, gs.tapLngLat, usedStubLocals);
        const run = this.routeToWallStub(gs.tapLngLat, stub);
        gs.points = run.points;
        gs.runLf = run.runLf;
      }
    },

    pickDefaultPointNearHouse(dEastFt, dNorthFt) {
      const [hE, hN] = S.math.lngLatToProjectFt([S.placement.lng, S.placement.lat], S.originLatLng);
      const verts = S.parcel.verticesFt || [];
      let cand = [hE + dEastFt, hN + dNorthFt];
      if (verts.length >= 3 && !S.math.pointInPoly2D(cand[0], cand[1], verts)) {
        const [cE, cN] = S.getParcelCentroidFt();
        cand = [0.65 * (hE + dEastFt * 0.45) + 0.35 * cE, 0.65 * (hN + dNorthFt * 0.45) + 0.35 * cN];
      }
      return S.math.projectFtToLngLat(cand, S.originLatLng);
    },

    // --- Interactive Power Line Drawing & Bend Editing ---

    startPowerDraw() {
      if (S.modes.electrical === "off") {
        S.setElectricalMode("underground");
      }
      this._powerDraftPts = [];
      S.setToolMode("draw_power");
    },

    addPowerDrawPoint(lngLat) {
      if (!okLL(lngLat)) return;
      this._powerDraftPts.push([lngLat[0], lngLat[1]]);
      if (this._powerDraftPts.length >= 2) {
        S.civil.power.customPoints = this._powerDraftPts.map((p) => p.slice());
        S.civil.power.poleLngLat = this._powerDraftPts[0].slice();
        S.civil.power.meterLngLat = this._powerDraftPts[this._powerDraftPts.length - 1].slice();
        S.civil.power.meterCustom = true;
      }
      siteMap.refreshAllLayers();
    },

    undoPowerDrawPoint() {
      if (this._powerDraftPts.length > 0) {
        this._powerDraftPts.pop();
        if (this._powerDraftPts.length >= 2) {
          S.civil.power.customPoints = this._powerDraftPts.map((p) => p.slice());
        }
        siteMap.refreshAllLayers();
      }
    },

    finishPowerDraw() {
      if (this._powerDraftPts.length >= 2) {
        S.civil.power.customPoints = this._powerDraftPts.map((p) => p.slice());
        S.civil.power.poleLngLat = this._powerDraftPts[0].slice();
        S.civil.power.meterLngLat = this._powerDraftPts[this._powerDraftPts.length - 1].slice();
        S.civil.power.meterCustom = true;
      }
      this._powerDraftPts = [];
      S.setToolMode("pan");
      siteMap.refreshAllLayers();
    },

    cancelPowerDraw() {
      this._powerDraftPts = [];
      S.setToolMode("pan");
      siteMap.refreshAllLayers();
    },

    insertPowerBendAfter(segIdx) {
      const pw = S.civil.power;
      const pts = Array.isArray(pw.points) && pw.points.length >= 2 ? pw.points.map((p) => p.slice()) : [];
      if (segIdx < 0 || segIdx >= pts.length - 1) return;
      const mid = lerpPt(pts[segIdx], pts[segIdx + 1], 0.5);
      pts.splice(segIdx + 1, 0, mid);
      pw.customPoints = pts;
      siteMap.refreshAllLayers();
    },

    removePowerBendAt(ptIdx) {
      const pw = S.civil.power;
      if (!Array.isArray(pw.customPoints) || ptIdx <= 0 || ptIdx >= pw.customPoints.length - 1) return;
      pw.customPoints.splice(ptIdx, 1);
      if (pw.customPoints.length <= 2) {
        pw.poleLngLat = pw.customPoints[0].slice();
        if (pw.meterCustom) {
          pw.meterLngLat = pw.customPoints[pw.customPoints.length - 1].slice();
        }
        pw.customPoints = null;
      }
      siteMap.refreshAllLayers();
    },

    resetPowerBends() {
      const pw = S.civil.power;
      pw.customPoints = null;
      pw.meterCustom = false;
      siteMap.refreshAllLayers();
    },

    // --- Interactive Driveway Bend Editing ---

    insertDrivewayBendAtSpan(spanIdx) {
      const dw = S.civil.driveway;
      const mid = this._driveSpanMids[spanIdx];
      if (!okLL(mid)) return;
      if (!Array.isArray(dw.waypoints) || dw.waypoints.length === 0) {
        dw.waypoints = [mid.slice()];
      } else {
        dw.waypoints.splice(spanIdx, 0, mid.slice());
      }
      dw.customDrawn = true;
      siteMap.refreshAllLayers();
    },

    tryInsertDrivewayBendAt(lngLat, maxDistPx = 16) {
      const dw = S.civil.driveway;
      if (!dw.enabled || !Array.isArray(dw.points) || dw.points.length < 2) return false;
      const clickS = siteMap.projectToScreen(lngLat);
      if (!clickS) return false;
      let bestDist = maxDistPx;
      let hit = false;
      for (let i = 0; i < dw.points.length - 1; i++) {
        const aS = siteMap.projectToScreen(dw.points[i]);
        const bS = siteMap.projectToScreen(dw.points[i + 1]);
        if (!aS || !bS) continue;
        const d = S.math.pointToSegDistFt(clickS[0], clickS[1], aS[0], aS[1], bS[0], bS[1]);
        if (d <= bestDist) {
          bestDist = d;
          hit = true;
        }
      }
      if (!hit) return false;
      dw.waypoints = [...(dw.waypoints || []), [lngLat[0], lngLat[1]]];
      dw.customDrawn = true;
      siteMap.refreshAllLayers();
      return true;
    },

    removeDrivewayBendAt(wayIdx) {
      const dw = S.civil.driveway;
      if (!Array.isArray(dw.waypoints) || wayIdx < 0 || wayIdx >= dw.waypoints.length) return;
      dw.waypoints.splice(wayIdx, 1);
      siteMap.refreshAllLayers();
    },

    resetDrivewayBends() {
      const dw = S.civil.driveway;
      dw.waypoints = [];
      dw.endLngLat = null;
      dw.customDrawn = false;
      dw.customCurve = false;
      dw.curveMidLngLat = null;
      this._customCurve = false;
      this.curveMidPt = null;
      siteMap.refreshAllLayers();
    },

    // --- Mapbox GL GeoJSON Layer Builder ---

    buildCivilGeoJSON() {
      const features = [];
      const dw = S.civil.driveway;
      if (dw.enabled && dw.points.length >= 2) {
        const gateLL = dw.points[0];
        const toFt = (ll) => S.math.lngLatToEastNorthFt(ll[0], ll[1], gateLL[0], gateLL[1]);
        const toLL = (pt) => S.math.localFtToLngLat(pt[0], pt[1], gateLL[0], gateLL[1], 0, false);
        const { left, right } = ribbonSidesFt(dw.points.map(toFt), (dw.widthFt || 16) * 0.5);
        if (left.length >= 2 && right.length >= 2) {
          const ring = [...left, ...right.reverse(), left[0]].map(toLL);
          features.push({
            type: "Feature",
            properties: { kind: "driveway_ribbon" },
            geometry: { type: "Polygon", coordinates: [ring] },
          });
        }
        features.push({
          type: "Feature",
          properties: { kind: "driveway_center" },
          geometry: { type: "LineString", coordinates: dw.points },
        });
      }

      if (S.modes.water === "well" && okLL(S.civil.well.lngLat)) {
        const wellRing = makeCircleRingFt(
          S.civil.well.lngLat[0],
          S.civil.well.lngLat[1],
          S.civil.well.sanitaryRadiusFt || 100,
          S.math
        );
        features.push({
          type: "Feature",
          properties: { kind: "well_ring" },
          geometry: { type: "Polygon", coordinates: [wellRing] },
        });
        if (S.civil.well.points.length >= 2) {
          features.push({
            type: "Feature",
            properties: { kind: "water_line" },
            geometry: { type: "LineString", coordinates: S.civil.well.points },
          });
        }
      } else if (S.modes.water === "street" && S.civil.water.points.length >= 2) {
        features.push({
          type: "Feature",
          properties: { kind: "water_line" },
          geometry: { type: "LineString", coordinates: S.civil.water.points },
        });
      }

      if (S.modes.sewer === "septic" && okLL(S.civil.septic.lngLat)) {
        const sp = S.civil.septic;
        const fieldRing = makeCircleRingFt(sp.lngLat[0], sp.lngLat[1], sp.sprayRadiusFt || 39.1, S.math);
        features.push({
          type: "Feature",
          properties: { kind: "septic_zone" },
          geometry: { type: "Polygon", coordinates: [fieldRing] },
        });
        if (sp.linePoints.length >= 2) {
          features.push({
            type: "Feature",
            properties: { kind: "sewer_line" },
            geometry: { type: "LineString", coordinates: sp.linePoints },
          });
        }
      } else if (S.modes.sewer === "street" && S.civil.sewer.points.length >= 2) {
        features.push({
          type: "Feature",
          properties: { kind: "sewer_line" },
          geometry: { type: "LineString", coordinates: S.civil.sewer.points },
        });
      }

      if (S.modes.electrical !== "off" && S.civil.power.points.length >= 2) {
        features.push({
          type: "Feature",
          properties: {
            kind: S.modes.electrical === "overhead" ? "power_oh" : "power_ug",
          },
          geometry: { type: "LineString", coordinates: S.civil.power.points },
        });
      }

      const gasPts =
        S.modes.gas === "propane"
          ? S.civil.propane.points
          : S.modes.gas === "street"
          ? S.civil.gas.points
          : [];
      if (gasPts.length >= 2) {
        features.push({
          type: "Feature",
          properties: { kind: "gas_line" },
          geometry: { type: "LineString", coordinates: gasPts },
        });
      }

      return { type: "FeatureCollection", features };
    },

    mountMapboxLayers(m) {
      const emptyFC = { type: "FeatureCollection", features: [] };
      m.addSource("intent-civil-src", { type: "geojson", data: emptyFC });

      m.addLayer({
        id: "intent-civil-driveway-fill",
        type: "fill",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "driveway_ribbon"],
        paint: { "fill-color": "#cbd5e1", "fill-opacity": 0.45 },
      });
      m.addLayer({
        id: "intent-civil-well-fill",
        type: "fill",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "well_ring"],
        paint: { "fill-color": "#38bdf8", "fill-opacity": 0.10 },
      });
      m.addLayer({
        id: "intent-civil-well-stroke",
        type: "line",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "well_ring"],
        paint: { "line-color": "#38bdf8", "line-width": 1.8, "line-dasharray": [4, 3] },
      });
      m.addLayer({
        id: "intent-civil-septic-fill",
        type: "fill",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "septic_zone"],
        paint: { "fill-color": "#34d399", "fill-opacity": 0.16 },
      });
      m.addLayer({
        id: "intent-civil-septic-stroke",
        type: "line",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "septic_zone"],
        paint: { "line-color": "#34d399", "line-width": 1.8, "line-dasharray": [3, 2] },
      });
      m.addLayer({
        id: "intent-civil-water-line",
        type: "line",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "water_line"],
        paint: { "line-color": "#38bdf8", "line-width": 2.3, "line-dasharray": [3, 2] },
      });
      m.addLayer({
        id: "intent-civil-sewer-line",
        type: "line",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "sewer_line"],
        paint: { "line-color": "#34d399", "line-width": 2.3, "line-dasharray": [4, 2] },
      });
      m.addLayer({
        id: "intent-civil-power-ug",
        type: "line",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "power_ug"],
        paint: { "line-color": "#ffd24a", "line-width": 2.4, "line-dasharray": [4, 2] },
      });
      m.addLayer({
        id: "intent-civil-power-oh",
        type: "line",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "power_oh"],
        paint: { "line-color": "#fde047", "line-width": 2.6 },
      });
      m.addLayer({
        id: "intent-civil-gas-line",
        type: "line",
        source: "intent-civil-src",
        filter: ["==", ["get", "kind"], "gas_line"],
        paint: { "line-color": "#fbbf24", "line-width": 2.2, "line-dasharray": [2, 2] },
      });
    },

    refreshMapboxLayers(m) {
      m.getSource("intent-civil-src")?.setData(this.buildCivilGeoJSON());
    },

    // --- 2D CAD Grid Renderer (1:1 parity with Mapbox layers) ---

    renderOnCanvas2D(ctx, toScreen) {
      const drawPolyline = (ptsLL, color, width, dash = [], labelText = "") => {
        if (!Array.isArray(ptsLL) || ptsLL.length < 2) return;
        ctx.beginPath();
        ptsLL.forEach(([lng, lat], idx) => {
          const [sx, sy] = toScreen(lng, lat);
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.stroke();
        ctx.setLineDash([]);

        if (labelText) {
          const midIdx = Math.floor((ptsLL.length - 1) * 0.5);
          const pA = toScreen(ptsLL[midIdx][0], ptsLL[midIdx][1]);
          const pB = toScreen(ptsLL[Math.min(ptsLL.length - 1, midIdx + 1)][0], ptsLL[Math.min(ptsLL.length - 1, midIdx + 1)][1]);
          const mx = 0.5 * (pA[0] + pB[0]);
          const my = 0.5 * (pA[1] + pB[1]);
          ctx.font = "bold 9.5px sans-serif";
          const tw = ctx.measureText(labelText).width + 8;
          ctx.fillStyle = "rgba(11, 15, 22, 0.90)";
          ctx.fillRect(mx - tw * 0.5, my - 7, tw, 14);
          ctx.fillStyle = color;
          ctx.textAlign = "center";
          ctx.fillText(labelText, mx, my + 3);
        }
      };

      // 1. Driveway ribbon
      const dw = S.civil.driveway;
      if (dw.enabled && dw.points.length >= 2) {
        const gateLL = dw.points[0];
        const toFt = (ll) => S.math.lngLatToEastNorthFt(ll[0], ll[1], gateLL[0], gateLL[1]);
        const toLL = (pt) => S.math.localFtToLngLat(pt[0], pt[1], gateLL[0], gateLL[1], 0, false);
        const { left, right } = ribbonSidesFt(dw.points.map(toFt), (dw.widthFt || 16) * 0.5);
        if (left.length >= 2 && right.length >= 2) {
          const ring = [...left, ...right.slice().reverse()].map(toLL);
          ctx.beginPath();
          ring.forEach(([lng, lat], idx) => {
            const [sx, sy] = toScreen(lng, lat);
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.closePath();
          ctx.fillStyle =
            dw.surface === "concrete"
              ? "rgba(226, 232, 240, 0.34)"
              : dw.surface === "asphalt"
              ? "rgba(100, 116, 139, 0.44)"
              : "rgba(203, 185, 145, 0.34)";
          ctx.fill();
          ctx.strokeStyle = "rgba(226, 232, 240, 0.65)";
          ctx.lineWidth = 1.3;
          ctx.stroke();
        }
        drawPolyline(dw.points, "rgba(248, 250, 252, 0.45)", 1.1, [5, 5], `${dw.widthFt}' DRV · ${dw.lf} LF`);
      }

      // 2. Water: Private Well 100' ring OR Street Water trench
      if (S.modes.water === "well" && okLL(S.civil.well.lngLat)) {
        const radFt = S.civil.well.sanitaryRadiusFt || 100;
        const ring = makeCircleRingFt(S.civil.well.lngLat[0], S.civil.well.lngLat[1], radFt, S.math);
        ctx.beginPath();
        ring.forEach(([lng, lat], idx) => {
          const [sx, sy] = toScreen(lng, lat);
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.fillStyle = "rgba(56, 189, 248, 0.10)";
        ctx.fill();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        const [topX, topY] = toScreen(ring[12][0], ring[12][1]);
        ctx.font = "bold 9.5px sans-serif";
        ctx.fillStyle = "#7dd3fc";
        ctx.textAlign = "center";
        ctx.fillText(`${radFt}' WELL SANITARY RING`, topX, topY - 5);

        drawPolyline(S.civil.well.points, "#38bdf8", 2.1, [5, 3], `WELL LINE ${S.civil.well.runLf} LF`);
      } else if (S.modes.water === "street") {
        drawPolyline(S.civil.water.points, "#38bdf8", 2.1, [5, 3], `WTR ${S.civil.water.runLf} LF`);
      }

      // 3. Sewer: Septic tank & field/spray OR Street Sewer trench
      if (S.modes.sewer === "septic" && okLL(S.civil.septic.lngLat)) {
        const sp = S.civil.septic;
        if (sp.type === "aerobic") {
          const ring = makeCircleRingFt(sp.lngLat[0], sp.lngLat[1], sp.sprayRadiusFt || 39.1, S.math);
          ctx.beginPath();
          ring.forEach(([lng, lat], idx) => {
            const [sx, sy] = toScreen(lng, lat);
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.fillStyle = "rgba(52, 211, 153, 0.14)";
          ctx.fill();
          ctx.strokeStyle = "#34d399";
          ctx.lineWidth = 1.7;
          ctx.setLineDash([5, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          const reqArea = sp.requiredAreaSf || 2500;
          const hw = Math.sqrt(reqArea * 1.4) * 0.5;
          const hd = (reqArea / Math.max(10, hw * 2)) * 0.5;
          const box = [
            [-hw, -hd],
            [hw, -hd],
            [hw, hd],
            [-hw, hd],
          ].map(([x, y]) => S.math.localFtToLngLat(x, y, sp.lngLat[0], sp.lngLat[1], 0, false));
          ctx.beginPath();
          box.forEach(([lng, lat], idx) => {
            const [sx, sy] = toScreen(lng, lat);
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.closePath();
          ctx.fillStyle = "rgba(52, 211, 153, 0.14)";
          ctx.fill();
          ctx.strokeStyle = "#34d399";
          ctx.lineWidth = 1.7;
          ctx.setLineDash([5, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        drawPolyline(sp.linePoints, "#34d399", 2.1, [5, 3], `OSSF ${sp.lineLf} LF`);
      } else if (S.modes.sewer === "street") {
        drawPolyline(S.civil.sewer.points, "#34d399", 2.1, [5, 3], `SEWER ${S.civil.sewer.runLf} LF`);
      }

      // 4. Electric: Underground dashed trench OR Overhead pole run with pole symbols
      if (S.modes.electrical !== "off" && S.civil.power.points.length >= 2) {
        const isOh = S.modes.electrical === "overhead";
        drawPolyline(
          S.civil.power.points,
          "#ffd24a",
          isOh ? 2.5 : 2.2,
          isOh ? [] : [6, 3],
          `${isOh ? "OH" : "UG"} ELEC ${S.civil.power.runLf} LF`
        );
        if (isOh) {
          // Draw pole circles at intermediate vertices and every ~120 ft on overhead spans
          for (let i = 0; i < S.civil.power.points.length - 1; i++) {
            const a = S.civil.power.points[i];
            const b = S.civil.power.points[i + 1];
            const span = distFt(a, b, S.math);
            const poles = Math.max(1, Math.floor(span / 120));
            for (let p = 0; p < poles; p++) {
              if (i === 0 && p === 0) continue;
              const ll = lerpPt(a, b, p / poles);
              const [px, py] = toScreen(ll[0], ll[1]);
              ctx.beginPath();
              ctx.arc(px, py, 4.5, 0, Math.PI * 2);
              ctx.fillStyle = "#fde047";
              ctx.fill();
              ctx.strokeStyle = "#111827";
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
          }
        }
      }

      // Active power draw preview
      if (S.toolMode === "draw_power" && this._powerDraftPts.length >= 1) {
        drawPolyline(this._powerDraftPts, "#fde047", 2.2, [3, 3]);
      }

      // 5. Gas: Street Gas Tap OR Propane Tank trench
      if (S.modes.gas === "propane") {
        drawPolyline(S.civil.propane.points, "#fbbf24", 2.0, [4, 3], `LP GAS ${S.civil.propane.runLf} LF`);
      } else if (S.modes.gas === "street") {
        drawPolyline(S.civil.gas.points, "#fbbf24", 2.0, [4, 3], `GAS ${S.civil.gas.runLf} LF`);
      }
    },

    // --- Unified Interactive HTML Marker Overlay (works identically on Mapbox & 2D CAD Grid) ---

    clearOverlayMarkers() {
      for (const item of this.markerEls.splice(0)) {
        item.el.remove();
      }
    },

    addOverlayMarker(spec) {
      const overlay = dom.overlayEl;
      if (!overlay || !okLL(spec.lngLat)) return;

      const el = document.createElement("div");
      el.className = `intent-overlay-pin ${spec.className}`;
      el.dataset.marker = spec.id;
      if (spec.title) el.title = spec.title;
      if (spec.html) el.innerHTML = spec.html;
      else if (spec.text) el.textContent = spec.text;

      if (spec.onClick) {
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          spec.onClick(e);
        });
      }
      if (spec.onRemove) {
        el.addEventListener("dblclick", (e) => {
          e.stopPropagation();
          e.preventDefault();
          spec.onRemove();
        });
        el.addEventListener("contextmenu", (e) => {
          e.stopPropagation();
          e.preventDefault();
          spec.onRemove();
        });
      }
      if (spec.onDrag) {
        el.addEventListener("pointerdown", (e) => {
          if (e.button !== undefined && e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          el.setPointerCapture?.(e.pointerId);
          el.classList.add("is-dragging");
          this.activeMarkerDrag = { el, spec, pointerId: e.pointerId };
        });
        el.addEventListener("pointermove", (e) => {
          if (!this.activeMarkerDrag || this.activeMarkerDrag.el !== el) return;
          e.stopPropagation();
          const vpRect = dom.viewportEl?.getBoundingClientRect?.();
          if (!vpRect) return;
          const sx = e.clientX - vpRect.left;
          const sy = e.clientY - vpRect.top;
          const ll = siteMap.unprojectFromScreen(sx, sy);
          spec.onDrag(ll);
        });
        const finish = (e) => {
          if (this.activeMarkerDrag && this.activeMarkerDrag.el === el) {
            e.stopPropagation();
            el.classList.remove("is-dragging");
            this.activeMarkerDrag = null;
          }
        };
        el.addEventListener("pointerup", finish);
        el.addEventListener("pointercancel", finish);
      }

      overlay.appendChild(el);
      this.markerEls.push({ el, getLngLat: () => spec.getLngLat() });
    },

    positionOverlayMarkers() {
      for (const item of this.markerEls) {
        const ll = item.getLngLat();
        const pt = okLL(ll) ? siteMap.projectToScreen(ll) : null;
        if (!pt) {
          item.el.style.display = "none";
        } else {
          item.el.style.display = "";
          item.el.style.left = `${Math.round(pt[0] * 10) / 10}px`;
          item.el.style.top = `${Math.round(pt[1] * 10) / 10}px`;
        }
      }
    },

    syncOverlayMarkers() {
      if (this.activeMarkerDrag) {
        // While dragging a pin, update coordinates in place without recreating DOM nodes
        this.positionOverlayMarkers();
        return;
      }
      this.clearOverlayMarkers();

      // 1. Driveway markers: ROAD ENTRY, bend handles, "+" midpoint handles, APRON end
      const dw = S.civil.driveway;
      if (dw.enabled) {
        this.addOverlayMarker({
          id: "road-entry",
          className: "civil-marker civil-marker-gate",
          lngLat: S.civil.gate.lngLat,
          getLngLat: () => S.civil.gate.lngLat,
          html: '<span class="cm-tag">ROAD ENTRY</span>',
          title: "Drag along road lot line to move driveway entrance",
          onDrag: (ll) => {
            S.civil.gate.lngLat = this.projectOntoRoadEdge(ll, 0.04);
            siteMap.refreshAllLayers();
          },
        });

        if (Array.isArray(dw.waypoints) && dw.waypoints.length > 0) {
          dw.waypoints.forEach((wp, idx) => {
            this.addOverlayMarker({
              id: `driveway-bend-${idx}`,
              className: "driveway-bend-handle",
              lngLat: wp,
              getLngLat: () => S.civil.driveway.waypoints[idx],
              text: String(idx + 1),
              title: "Drag to bend driveway · double-click or right-click to remove bend",
              onDrag: (ll) => {
                S.civil.driveway.waypoints[idx] = ll;
                siteMap.refreshAllLayers();
              },
              onRemove: () => this.removeDrivewayBendAt(idx),
            });
          });
        } else if (okLL(this.curveMidPt)) {
          this.addOverlayMarker({
            id: "driveway-curve-mid",
            className: "civil-marker-curve",
            lngLat: this.curveMidPt,
            getLngLat: () => this.curveMidPt,
            title: "Drag gold handle to curve driveway",
            onDrag: (ll) => {
              this.curveMidPt = ll;
              this._customCurve = true;
              S.civil.driveway.curveMidLngLat = ll.slice();
              S.civil.driveway.customCurve = true;
              siteMap.refreshAllLayers();
            },
          });
        }

        // "+" span midpoints to insert additional bends when editing driveway or when waypoints exist
        if (S.toolMode === "edit_driveway" || (dw.waypoints && dw.waypoints.length > 0)) {
          this._driveSpanMids.forEach((mid, sIdx) => {
            if (!okLL(mid)) return;
            this.addOverlayMarker({
              id: `driveway-plus-${sIdx}`,
              className: "driveway-handle-mid",
              lngLat: mid,
              getLngLat: () => this._driveSpanMids[sIdx],
              text: "+",
              title: "Click + to insert a driveway bend here",
              onClick: () => this.insertDrivewayBendAtSpan(sIdx),
            });
          });
        }

        if (okLL(this._apronLL)) {
          this.addOverlayMarker({
            id: "driveway-apron",
            className: "civil-marker civil-marker-drive-end",
            lngLat: this._apronLL,
            getLngLat: () => this._apronLL,
            html: '<span class="cm-tag">APRON</span>',
            title: "Drag to adjust where driveway meets garage apron",
            onDrag: (ll) => {
              S.civil.driveway.endLngLat = ll;
              siteMap.refreshAllLayers();
            },
          });
        }
      }

      // 2. Water markers: WELL or WTR MTR + wall-snapping WTR IN
      if (S.modes.water === "well" && okLL(S.civil.well.lngLat)) {
        let sepBadge = "";
        if (S.modes.sewer === "septic" && okLL(S.civil.septic.lngLat)) {
          const d = Math.round(distFt(S.civil.well.lngLat, S.civil.septic.lngLat, S.math));
          const ok = d >= (S.civil.well.sanitaryRadiusFt || 100);
          sepBadge = `<span class="cm-sep-badge ${ok ? "clear" : "warn"}">${d}'</span>`;
        }
        this.addOverlayMarker({
          id: "water-well",
          className: "civil-marker civil-marker-well",
          lngLat: S.civil.well.lngLat,
          getLngLat: () => S.civil.well.lngLat,
          html: `<span class="cm-tag">WELL (100')</span>${sepBadge}`,
          title: "Drag private water well (100-ft sanitary clearance ring)",
          onDrag: (ll) => {
            S.civil.well.lngLat = ll;
            siteMap.refreshAllLayers();
          },
        });
      } else if (S.modes.water === "street" && okLL(S.civil.water.tapLngLat)) {
        this.addOverlayMarker({
          id: "water-meter",
          className: "civil-marker civil-marker-water",
          lngLat: S.civil.water.tapLngLat,
          getLngLat: () => S.civil.water.tapLngLat,
          html: '<span class="cm-tag">WTR MTR</span>',
          title: "Drag street water meter / tap",
          onDrag: (ll) => {
            S.civil.water.tapLngLat = ll;
            siteMap.refreshAllLayers();
          },
        });
      }

      if (S.modes.water !== "off" && okLL(S.civil.water.stubLngLat)) {
        this.addOverlayMarker({
          id: "water-stub",
          className: `civil-marker civil-marker-stub civil-marker-water-stub ${S.civil.water.stubCustom ? "is-custom" : ""}`,
          lngLat: S.civil.water.stubLngLat,
          getLngLat: () => S.civil.water.stubLngLat,
          html: '<span class="cm-tag">WTR IN</span>',
          title: "Drag along exterior house wall to move water entry stub",
          onDrag: (ll) => {
            S.civil.water.stubLngLat = ll;
            S.civil.water.stubCustom = true;
            siteMap.refreshAllLayers();
          },
        });
      }

      // 3. Sewer markers: SEPTIC or SEWER + wall-snapping CLEANOUT
      if (S.modes.sewer === "septic" && okLL(S.civil.septic.lngLat)) {
        this.addOverlayMarker({
          id: "sewer-septic",
          className: "civil-marker civil-marker-septic",
          lngLat: S.civil.septic.lngLat,
          getLngLat: () => S.civil.septic.lngLat,
          html: `<span class="cm-tag">SEPTIC (${S.civil.septic.type === "aerobic" ? "ATU" : "CONV"})</span>`,
          title: "Drag septic tank & dispersal zone",
          onDrag: (ll) => {
            S.civil.septic.lngLat = ll;
            siteMap.refreshAllLayers();
          },
        });
      } else if (S.modes.sewer === "street" && okLL(S.civil.sewer.tapLngLat)) {
        this.addOverlayMarker({
          id: "sewer-tap",
          className: "civil-marker civil-marker-sewer",
          lngLat: S.civil.sewer.tapLngLat,
          getLngLat: () => S.civil.sewer.tapLngLat,
          html: '<span class="cm-tag">SEWER</span>',
          title: "Drag street sewer tap",
          onDrag: (ll) => {
            S.civil.sewer.tapLngLat = ll;
            siteMap.refreshAllLayers();
          },
        });
      }

      if (S.modes.sewer !== "off" && okLL(S.civil.sewer.stubLngLat)) {
        this.addOverlayMarker({
          id: "sewer-stub",
          className: `civil-marker civil-marker-stub civil-marker-sewer-stub ${S.civil.sewer.stubCustom ? "is-custom" : ""}`,
          lngLat: S.civil.sewer.stubLngLat,
          getLngLat: () => S.civil.sewer.stubLngLat,
          html: '<span class="cm-tag">CLEANOUT</span>',
          title: "Drag along exterior house wall to move sewer cleanout stub",
          onDrag: (ll) => {
            S.civil.sewer.stubLngLat = ll;
            S.civil.sewer.stubCustom = true;
            siteMap.refreshAllLayers();
          },
        });
      }

      // 4. Electrical markers: PWR POLE, intermediate bends, "+" bend inserters, METER
      if (S.modes.electrical !== "off" && S.civil.power.points.length >= 2) {
        const pts = S.civil.power.points;
        this.addOverlayMarker({
          id: "power-pole",
          className: "civil-marker civil-marker-power",
          lngLat: pts[0],
          getLngLat: () => S.civil.power.points[0],
          html: `<span class="cm-tag">${S.modes.electrical === "overhead" ? "OH POLE" : "PWR POLE"}</span>`,
          title: "Drag electric service pole / transformer source",
          onDrag: (ll) => {
            S.civil.power.poleLngLat = ll;
            if (Array.isArray(S.civil.power.customPoints) && S.civil.power.customPoints.length >= 2) {
              S.civil.power.customPoints[0] = ll;
            }
            siteMap.refreshAllLayers();
          },
        });

        for (let i = 1; i < pts.length - 1; i++) {
          const bendIdx = i;
          this.addOverlayMarker({
            id: `power-bend-${bendIdx}`,
            className: "power-bend-handle",
            lngLat: pts[bendIdx],
            getLngLat: () => S.civil.power.points[bendIdx],
            title: "Drag electric line bend · double-click or right-click to remove",
            onDrag: (ll) => {
              if (!Array.isArray(S.civil.power.customPoints)) {
                S.civil.power.customPoints = S.civil.power.points.map((p) => p.slice());
              }
              S.civil.power.customPoints[bendIdx] = ll;
              siteMap.refreshAllLayers();
            },
            onRemove: () => this.removePowerBendAt(bendIdx),
          });
        }

        for (let i = 0; i < pts.length - 1; i++) {
          const segIdx = i;
          const mid = lerpPt(pts[i], pts[i + 1], 0.5);
          this.addOverlayMarker({
            id: `power-plus-${segIdx}`,
            className: "power-handle-mid",
            lngLat: mid,
            getLngLat: () => {
              const cur = S.civil.power.points;
              return cur[segIdx] && cur[segIdx + 1] ? lerpPt(cur[segIdx], cur[segIdx + 1], 0.5) : null;
            },
            text: "+",
            title: "Click + to add a bend or intermediate pole along electric run",
            onClick: () => this.insertPowerBendAfter(segIdx),
          });
        }

        this.addOverlayMarker({
          id: "power-meter",
          className: "civil-marker civil-marker-power-meter",
          lngLat: pts[pts.length - 1],
          getLngLat: () => S.civil.power.points[S.civil.power.points.length - 1],
          html: '<span class="cm-tag">METER</span>',
          title: "Drag electric meter location",
          onDrag: (ll) => {
            // Snap meter onto house perimeter if dragged within 10 ft of exterior wall
            const mf = S.getEffectiveFootprint();
            const segs = getEnclosedPerimeterSegments(mf);
            let targetLL = ll;
            if (segs.length) {
              const [lx, ly] = S.math.lngLatToLocalFt(
                ll[0],
                ll[1],
                S.placement.lng,
                S.placement.lat,
                S.placement.rotationDeg,
                S.placement.mirrorX
              );
              const proj = projectLocalPtToPerimeter(lx, ly, segs);
              if (proj.dist <= 10) {
                targetLL = S.math.localFtToLngLat(
                  proj.pt[0],
                  proj.pt[1],
                  S.placement.lng,
                  S.placement.lat,
                  S.placement.rotationDeg,
                  S.placement.mirrorX
                );
              }
            }
            S.civil.power.meterLngLat = targetLL;
            S.civil.power.meterCustom = true;
            if (Array.isArray(S.civil.power.customPoints) && S.civil.power.customPoints.length >= 2) {
              S.civil.power.customPoints[S.civil.power.customPoints.length - 1] = targetLL;
            }
            siteMap.refreshAllLayers();
          },
        });
      }

      // 5. Gas markers: PROPANE or GAS TAP + wall-snapping GAS IN
      if (S.modes.gas === "propane" && okLL(S.civil.propane.tankLngLat)) {
        this.addOverlayMarker({
          id: "gas-propane",
          className: "civil-marker civil-marker-gas",
          lngLat: S.civil.propane.tankLngLat,
          getLngLat: () => S.civil.propane.tankLngLat,
          html: '<span class="cm-tag">PROPANE</span>',
          title: "Drag propane tank location",
          onDrag: (ll) => {
            S.civil.propane.tankLngLat = ll;
            siteMap.refreshAllLayers();
          },
        });
      } else if (S.modes.gas === "street" && okLL(S.civil.gas.tapLngLat)) {
        this.addOverlayMarker({
          id: "gas-tap",
          className: "civil-marker civil-marker-gas",
          lngLat: S.civil.gas.tapLngLat,
          getLngLat: () => S.civil.gas.tapLngLat,
          html: '<span class="cm-tag">GAS TAP</span>',
          title: "Drag street gas tap",
          onDrag: (ll) => {
            S.civil.gas.tapLngLat = ll;
            siteMap.refreshAllLayers();
          },
        });
      }

      if (S.modes.gas !== "off" && okLL(S.civil.gas.stubLngLat)) {
        this.addOverlayMarker({
          id: "gas-stub",
          className: `civil-marker civil-marker-stub civil-marker-gas-stub ${S.civil.gas.stubCustom ? "is-custom" : ""}`,
          lngLat: S.civil.gas.stubLngLat,
          getLngLat: () => S.civil.gas.stubLngLat,
          html: '<span class="cm-tag">GAS IN</span>',
          title: "Drag along exterior house wall to move gas entry stub",
          onDrag: (ll) => {
            S.civil.gas.stubLngLat = ll;
            S.civil.gas.stubCustom = true;
            siteMap.refreshAllLayers();
          },
        });
      }

      this.positionOverlayMarkers();
    },

    destroy() {
      destroyed = true;
      for (const fn of cleanups.splice(0)) {
        try {
          fn();
        } catch {
          // ignore
        }
      }
      this.clearOverlayMarkers();
    },
  };

  return civil;
}
