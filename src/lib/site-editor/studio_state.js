/**
 * Design Intent Owned Copy — Site Editor State & Planar WGS84 <-> Local-Feet Math
 * Copied on 2026-12-22 from static/app_state.js (sha256: 9e49de341a0cf38a71d345fdf25da6211b92ae141f28c25eef147cc295b4e360).
 * Scoped per editor instance: mounts when the project site editor opens and disposes on close.
 * See src/lib/site-editor/ORIGIN.json.
 */

export const FT_PER_DEG_LAT = 364000.0;
export const STUDY_ORIGIN_LATLNG = [30.28, -98.65]; // [lat, lng]
export const STUDY_LOT_DEFAULT_WIDTH_FT = 250.0;
export const STUDY_LOT_DEFAULT_DEPTH_FT = 348.48; // 250 * 348.48 = 87,120 sf = 2.00 acres

export function ftPerDegLng(latDeg) {
  return FT_PER_DEG_LAT * Math.cos((Number(latDeg) * Math.PI) / 180.0);
}

/** Convert local plan coordinates (xEastFt, yNorthFt) with mirror & clockwise bearing rotation to [lng, lat] */
export function localFtToLngLat(xFt, yFt, anchorLng, anchorLat, rotationDeg = 0, mirrorX = false) {
  const mx = mirrorX ? -xFt : xFt;
  const rad = (-(Number(rotationDeg) || 0) * Math.PI) / 180.0; // clockwise bearing from North
  const rx = mx * Math.cos(rad) - yFt * Math.sin(rad);
  const ry = mx * Math.sin(rad) + yFt * Math.cos(rad);
  const dLat = ry / FT_PER_DEG_LAT;
  const dLng = rx / ftPerDegLng(anchorLat);
  return [anchorLng + dLng, anchorLat + dLat];
}

/** Convert [lng, lat] back to unrotated local East/North feet relative to anchor */
export function lngLatToEastNorthFt(lng, lat, anchorLng, anchorLat) {
  const eastFt = (lng - anchorLng) * ftPerDegLng(anchorLat);
  const northFt = (lat - anchorLat) * FT_PER_DEG_LAT;
  return [eastFt, northFt];
}

/** Inverse of localFtToLngLat: [lng, lat] -> plan-local (xEastFt, yNorthFt) */
export function lngLatToLocalFt(lng, lat, anchorLng, anchorLat, rotationDeg = 0, mirrorX = false) {
  const [eastFt, northFt] = lngLatToEastNorthFt(lng, lat, anchorLng, anchorLat);
  const rad = (-(Number(rotationDeg) || 0) * Math.PI) / 180.0;
  const mx = eastFt * Math.cos(rad) + northFt * Math.sin(rad);
  const yFt = -eastFt * Math.sin(rad) + northFt * Math.cos(rad);
  return [mirrorX ? -mx : mx, yFt];
}

/** Convert project [east_ft, north_ft] around parcel.origin_latlng ([lat0, lng0]) to [lng, lat] */
export function projectFtToLngLat(ptFt, originLatLng) {
  const lat0 = Number(originLatLng?.[0] ?? STUDY_ORIGIN_LATLNG[0]);
  const lng0 = Number(originLatLng?.[1] ?? STUDY_ORIGIN_LATLNG[1]);
  const eastFt = Number(ptFt?.[0] ?? 0);
  const northFt = Number(ptFt?.[1] ?? 0);
  return [lng0 + eastFt / ftPerDegLng(lat0), lat0 + northFt / FT_PER_DEG_LAT];
}

/** Convert [lng, lat] to project [east_ft, north_ft] around parcel.origin_latlng ([lat0, lng0]) */
export function lngLatToProjectFt(lngLat, originLatLng) {
  const lat0 = Number(originLatLng?.[0] ?? STUDY_ORIGIN_LATLNG[0]);
  const lng0 = Number(originLatLng?.[1] ?? STUDY_ORIGIN_LATLNG[1]);
  const lng = Number(lngLat?.[0] ?? lng0);
  const lat = Number(lngLat?.[1] ?? lat0);
  return [(lng - lng0) * ftPerDegLng(lat0), (lat - lat0) * FT_PER_DEG_LAT];
}

export function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

export function roundPtFt(pt) {
  return [round2(pt[0]), round2(pt[1])];
}

export function ccwDegToCompassBearing(ccwDeg) {
  const raw = -(Number(ccwDeg) || 0);
  return ((Math.round(raw * 10) / 10) % 360 + 360) % 360;
}

export function compassBearingToCcwDeg(compassDeg) {
  let ccw = ((-(Number(compassDeg) || 0)) % 360 + 360) % 360;
  if (ccw > 180) ccw -= 360;
  return Math.round(ccw * 10) / 10;
}

/** Polygon area in square feet using local East/North projection */
export function polygonAreaSqFt(ringLngLat) {
  if (!ringLngLat || ringLngLat.length < 3) return 0;
  const pts =
    ringLngLat.length > 3 &&
    ringLngLat[0][0] === ringLngLat[ringLngLat.length - 1][0] &&
    ringLngLat[0][1] === ringLngLat[ringLngLat.length - 1][1]
      ? ringLngLat.slice(0, -1)
      : ringLngLat;
  if (pts.length < 3) return 0;
  const [lon0, lat0] = pts[0];
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = lngLatToEastNorthFt(pts[i][0], pts[i][1], lon0, lat0);
    const nxt = pts[(i + 1) % pts.length];
    const [x2, y2] = lngLatToEastNorthFt(nxt[0], nxt[1], lon0, lat0);
    area2 += x1 * y2 - x2 * y1;
  }
  return Math.abs(area2) * 0.5;
}

export function polygonAreaSqFt2D(ptsFt) {
  if (!Array.isArray(ptsFt) || ptsFt.length < 3) return 0;
  let area2 = 0;
  for (let i = 0; i < ptsFt.length; i++) {
    const [x1, y1] = ptsFt[i];
    const [x2, y2] = ptsFt[(i + 1) % ptsFt.length];
    area2 += x1 * y2 - x2 * y1;
  }
  return Math.abs(area2) * 0.5;
}

export function makeStudyLotVerticesFt(widthFt = STUDY_LOT_DEFAULT_WIDTH_FT, depthFt = STUDY_LOT_DEFAULT_DEPTH_FT) {
  const w = Math.max(40, Number(widthFt) || STUDY_LOT_DEFAULT_WIDTH_FT);
  const d = Math.max(40, Number(depthFt) || STUDY_LOT_DEFAULT_DEPTH_FT);
  const hw = round2(w * 0.5);
  const hd = round2(d * 0.5);
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
}

export function makeRectParcelRingFt(centerLng, centerLat, widthFt, depthFt) {
  const w = Math.max(20, Number(widthFt) || 200);
  const h = Math.max(20, Number(depthFt) || 300);
  const hw = w / 2;
  const hh = h / 2;
  const cornersFt = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
    [-hw, -hh],
  ];
  return {
    wFt: Math.round(w),
    hFt: Math.round(h),
    acres: (w * h) / 43560.0,
    ring: cornersFt.map(([x, y]) => localFtToLngLat(x, y, centerLng, centerLat, 0, false)),
  };
}

export function pointToSegDistFt(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function formatFtIn(valFt) {
  if (valFt === null || valFt === undefined || Number.isNaN(valFt)) return "—";
  const neg = valFt < 0 ? "-" : "";
  const abs = Math.abs(valFt);
  let feet = Math.floor(abs);
  let inches = Math.round((abs - feet) * 12);
  if (inches === 12) {
    feet += 1;
    inches = 0;
  }
  return inches === 0 ? `${neg}${feet}'` : `${neg}${feet}'-${inches}"`;
}

export function formatBearing(dEastFt, dNorthFt) {
  const len = Math.hypot(dEastFt, dNorthFt);
  if (len < 0.05) return "0°";
  const ns = dNorthFt >= 0 ? "N" : "S";
  const ew = dEastFt >= 0 ? "E" : "W";
  const degFromNS = Math.round((Math.atan2(Math.abs(dEastFt), Math.abs(dNorthFt)) * 180) / Math.PI);
  if (degFromNS === 0) return "Due " + ns;
  if (degFromNS === 90) return "Due " + ew;
  return `${ns} ${degFromNS}° ${ew}`;
}

export function signedArea2D(pts) {
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area2 += x1 * y2 - x2 * y1;
  }
  return area2 * 0.5;
}

export function cleanOpenRing2D(pts, minStep = 0.05) {
  if (!pts || pts.length < 3) return [];
  const out = [];
  for (const pt of pts) {
    if (!out.length || Math.hypot(pt[0] - out[out.length - 1][0], pt[1] - out[out.length - 1][1]) >= minStep) {
      out.push([pt[0], pt[1]]);
    }
  }
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < minStep) {
    out.pop();
  }
  if (out.length < 3) return [];
  if (signedArea2D(out) < 0) out.reverse();
  return out;
}

export function pointInPoly2D(px, py, openPts) {
  let inside = false;
  for (let i = 0, j = openPts.length - 1; i < openPts.length; j = i++) {
    const [xi, yi] = openPts[i];
    const [xj, yj] = openPts[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function segProperIntersection(a1, a2, b1, b2) {
  const dax = a2[0] - a1[0];
  const day = a2[1] - a1[1];
  const dbx = b2[0] - b1[0];
  const dby = b2[1] - b1[1];
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-7) return null;
  const dx = b1[0] - a1[0];
  const dy = b1[1] - a1[1];
  const t = (dx * dby - dy * dbx) / denom;
  const u = (dx * day - dy * dax) / denom;
  const eps = 1e-5;
  if (t > eps && t < 1 - eps && u > eps && u < 1 - eps) {
    return { t, u, x: a1[0] + t * dax, y: a1[1] + t * day };
  }
  return null;
}

/** Exact planar topological union of 1..N parcel rings in [lng, lat] */
export function unionParcelRings(ringsLngLat) {
  const validInput = (ringsLngLat || []).filter((r) => Array.isArray(r) && r.length >= 4);
  if (!validInput.length) return [];
  if (validInput.length === 1) return [validInput[0].map((p) => [p[0], p[1]])];
  const [lon0, lat0] = validInput[0][0];
  const polys = validInput
    .map((ring) => {
      const open = ring.slice(0, ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? -1 : ring.length);
      return cleanOpenRing2D(open.map(([lng, lat]) => lngLatToEastNorthFt(lng, lat, lon0, lat0)));
    })
    .filter((p) => p.length >= 3);
  if (polys.length <= 1) return [validInput[0].map((p) => [p[0], p[1]])];

  const SNAP = 0.08;
  const canonicalPts = [];
  function snapVertex(x, y) {
    for (const cp of canonicalPts) {
      if (Math.hypot(x - cp[0], y - cp[1]) <= SNAP) return cp;
    }
    const np = [x, y];
    canonicalPts.push(np);
    return np;
  }

  const rawSegs = [];
  for (let pIdx = 0; pIdx < polys.length; pIdx++) {
    const poly = polys[pIdx];
    for (let i = 0; i < poly.length; i++) {
      const a = snapVertex(poly[i][0], poly[i][1]);
      const b = snapVertex(poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1]);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > SNAP) rawSegs.push({ a, b, splits: [0, 1] });
    }
  }
  for (let i = 0; i < rawSegs.length; i++) {
    for (let j = i + 1; j < rawSegs.length; j++) {
      const hit = segProperIntersection(rawSegs[i].a, rawSegs[i].b, rawSegs[j].a, rawSegs[j].b);
      if (hit) {
        rawSegs[i].splits.push(hit.t);
        rawSegs[j].splits.push(hit.u);
      }
    }
  }

  const nodes = [];
  function getNodeId(x, y) {
    const pt = snapVertex(x, y);
    let idx = nodes.indexOf(pt);
    if (idx === -1) {
      nodes.push(pt);
      idx = nodes.length - 1;
    }
    return idx;
  }

  const subSegMap = new Map();
  for (const seg of rawSegs) {
    const ts = seg.splits.slice().sort((a, b) => a - b);
    let prevId = getNodeId(seg.a[0], seg.a[1]);
    for (let k = 1; k < ts.length; k++) {
      const t = ts[k];
      const px = seg.a[0] + t * (seg.b[0] - seg.a[0]);
      const py = seg.a[1] + t * (seg.b[1] - seg.a[1]);
      const curId = getNodeId(px, py);
      if (curId !== prevId) {
        const key = `${prevId}->${curId}`;
        const revKey = `${curId}->${prevId}`;
        if (subSegMap.has(revKey)) {
          const rev = subSegMap.get(revKey);
          rev.count -= 1;
          if (rev.count <= 0) subSegMap.delete(revKey);
        } else {
          const ex = subSegMap.get(key);
          if (ex) ex.count += 1;
          else subSegMap.set(key, { u: prevId, v: curId, count: 1 });
        }
        prevId = curId;
      }
    }
  }

  const exteriorEdges = [];
  for (const edge of subSegMap.values()) {
    const pU = nodes[edge.u];
    const pV = nodes[edge.v];
    const mx = 0.5 * (pU[0] + pV[0]);
    const my = 0.5 * (pU[1] + pV[1]);
    const len = Math.hypot(pV[0] - pU[0], pV[1] - pU[1]);
    if (len < SNAP) continue;
    const nx = -(pV[1] - pU[1]) / len;
    const ny = (pV[0] - pU[0]) / len;
    const eps = 0.15;
    const insideLeft = polys.some((poly) => pointInPoly2D(mx + nx * eps, my + ny * eps, poly));
    const insideRight = polys.some((poly) => pointInPoly2D(mx - nx * eps, my - ny * eps, poly));
    if (insideLeft && !insideRight) exteriorEdges.push({ u: edge.u, v: edge.v, used: false });
  }

  const adj = new Map();
  for (const e of exteriorEdges) {
    if (!adj.has(e.u)) adj.set(e.u, []);
    adj.get(e.u).push(e);
  }
  const loops2D = [];
  for (const startEdge of exteriorEdges) {
    if (startEdge.used) continue;
    const loop = [nodes[startEdge.u]];
    startEdge.used = true;
    let cur = startEdge.v;
    let guard = 0;
    while (cur !== startEdge.u && guard++ < 5000) {
      loop.push(nodes[cur]);
      const candidates = (adj.get(cur) || []).filter((e) => !e.used);
      if (!candidates.length) break;
      const chosen = candidates[0];
      chosen.used = true;
      cur = chosen.v;
    }
    if (cur === startEdge.u && loop.length >= 3 && signedArea2D(loop) > 10) loops2D.push(loop);
  }
  if (!loops2D.length) return [validInput[0].map((p) => [p[0], p[1]])];
  loops2D.sort((a, b) => Math.abs(signedArea2D(b)) - Math.abs(signedArea2D(a)));
  return loops2D.map((loop) => {
    const ring = loop.map(([x, y]) => localFtToLngLat(x, y, lon0, lat0, 0, false));
    ring.push([ring[0][0], ring[0][1]]);
    return ring;
  });
}

export function deriveEdgeCardinal(aFt, bFt, centroidFt = [0, 0]) {
  const mx = 0.5 * (aFt[0] + bFt[0]) - centroidFt[0];
  const my = 0.5 * (aFt[1] + bFt[1]) - centroidFt[1];
  if (Math.abs(mx) >= Math.abs(my)) {
    return mx >= 0 ? "E" : "W";
  }
  return my >= 0 ? "N" : "S";
}

export function makeDefaultCivil() {
  return {
    driveway: {
      enabled: true,
      surface: "gravel",
      widthFt: 16,
      fireApronWidthFt: 20,
      turnaround: "none",
      points: [],
      lf: 0,
      waypoints: [],
      endLngLat: null,
      customDrawn: false,
      curveMidLngLat: null,
      customCurve: false,
      turnAngleDeg: null,
    },
    well: {
      enabled: false,
      lngLat: null,
      sanitaryRadiusFt: 100,
      points: [],
      runLf: 0,
    },
    septic: {
      enabled: false,
      type: "aerobic",
      lngLat: null,
      sprayRadiusFt: 39.1,
      requiredAreaSf: 2500,
      linePoints: [],
      lineLf: 0,
    },
    power: {
      enabled: false,
      type: "underground",
      runLf: 0,
      points: [],
      customPoints: null,
      poleLngLat: null,
      meterLngLat: null,
      meterCustom: false,
    },
    gate: {
      enabled: false,
      lngLat: null,
    },
    water: {
      enabled: false,
      type: "street",
      runLf: 0,
      points: [],
      tapLngLat: null,
      stubLocalFt: null,
      stubLngLat: null,
      stubCustom: false,
    },
    sewer: {
      enabled: false,
      type: "street",
      runLf: 0,
      points: [],
      tapLngLat: null,
      stubLocalFt: null,
      stubLngLat: null,
      stubCustom: false,
    },
    gas: {
      enabled: false,
      type: "street",
      runLf: 0,
      points: [],
      tapLngLat: null,
      stubLocalFt: null,
      stubLngLat: null,
      stubCustom: false,
    },
    propane: {
      enabled: false,
      runLf: 0,
      points: [],
      tankLngLat: null,
    },
  };
}

function deepClone(obj) {
  return obj === undefined ? undefined : JSON.parse(JSON.stringify(obj));
}

function isNonZeroPt(pt) {
  return (
    Array.isArray(pt) &&
    pt.length >= 2 &&
    Number.isFinite(Number(pt[0])) &&
    Number.isFinite(Number(pt[1])) &&
    (Math.abs(Number(pt[0])) > 1e-3 || Math.abs(Number(pt[1])) > 1e-3)
  );
}

function isFinitePt(pt) {
  return (
    Array.isArray(pt) &&
    pt.length >= 2 &&
    Number.isFinite(Number(pt[0])) &&
    Number.isFinite(Number(pt[1]))
  );
}

function centerPolygonIfUncentered(rawPoly) {
  if (!Array.isArray(rawPoly) || rawPoly.length < 3) {
    return [
      [-21, -24],
      [21, -24],
      [21, 24],
      [-21, 24],
    ];
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of rawPoly) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (minX >= -0.01 && minY >= -0.01) {
    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    return rawPoly.map(([x, y]) => [round2(x - cx), round2(y - cy)]);
  }
  return rawPoly.map(([x, y]) => [Number(x), Number(y)]);
}

function buildEffectiveFootprint(houseObj, houseDetail) {
  const foot =
    Array.isArray(houseObj?.footprint_ft) && houseObj.footprint_ft.length >= 3
      ? houseObj.footprint_ft.map(([x, y]) => [Number(x), Number(y)])
      : centerPolygonIfUncentered(houseDetail?.footprint_ft);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of foot) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const widthFt = Math.max(10, round2(maxX - minX));
  const depthFt = Math.max(10, round2(maxY - minY));

  const zones = [{ zone_type: "living", label: "Living", polygon: foot }];

  const gbox = houseObj?.garage_box_ft || houseDetail?.garage_box_ft;
  if (Array.isArray(gbox) && gbox.length === 4) {
    const [gx0, gy0, gx1, gy1] = gbox.map(Number);
    if (Number.isFinite(gx0) && Number.isFinite(gy0) && Number.isFinite(gx1) && Number.isFinite(gy1)) {
      zones.push({
        zone_type: "garage",
        label: "Garage",
        polygon: [
          [gx0, gy0],
          [gx1, gy0],
          [gx1, gy1],
          [gx0, gy1],
        ],
      });
    }
  }

  const aprons = houseObj?.concrete_aprons_ft || houseDetail?.concrete_aprons_ft || [];
  if (Array.isArray(aprons)) {
    aprons.forEach((ap, idx) => {
      if (Array.isArray(ap) && ap.length >= 3) {
        zones.push({
          zone_type: "porch",
          label: idx === 0 ? "Porch" : `Porch ${idx + 1}`,
          polygon: ap.map(([x, y]) => [Number(x), Number(y)]),
        });
      }
    });
  }

  const wallLines = [];
  for (let i = 0; i < foot.length; i++) {
    wallLines.push([foot[i], foot[(i + 1) % foot.length]]);
  }

  // Convert optional concept rooms [x, y, w, d] (0..W, 0..D) into house-local polygons for smart wall-stub placement
  let detailShiftX = 0;
  let detailShiftY = 0;
  if (Array.isArray(houseDetail?.footprint_ft) && houseDetail.footprint_ft.length >= 3) {
    let dMinX = Infinity, dMaxX = -Infinity, dMinY = Infinity, dMaxY = -Infinity;
    for (const [dx, dy] of houseDetail.footprint_ft) {
      if (dx < dMinX) dMinX = dx;
      if (dx > dMaxX) dMaxX = dx;
      if (dy < dMinY) dMinY = dy;
      if (dy > dMaxY) dMaxY = dy;
    }
    if (dMinX >= -0.01 && minX < -1) {
      detailShiftX = -0.5 * (dMinX + dMaxX);
      detailShiftY = -0.5 * (dMinY + dMaxY);
    }
  }
  const rooms = [];
  if (Array.isArray(houseDetail?.rooms)) {
    for (const r of houseDetail.rooms) {
      if (Array.isArray(r?.polygon_ft) && r.polygon_ft.length >= 3) {
        rooms.push({
          name: String(r.name || r.kind || "Room"),
          polygon: r.polygon_ft.map(([x, y]) => [Number(x) + detailShiftX, Number(y) + detailShiftY]),
        });
      } else if (Array.isArray(r?.rect_ft) && r.rect_ft.length === 4) {
        const [rx, ry, rw, rd] = r.rect_ft.map(Number);
        const x0 = rx + detailShiftX;
        const y0 = ry + detailShiftY;
        rooms.push({
          name: String(r.name || r.kind || "Room"),
          polygon: [
            [x0, y0],
            [x0 + rw, y0],
            [x0 + rw, y0 + rd],
            [x0, y0 + rd],
          ],
        });
      }
    }
  }

  return {
    width_ft: widthFt,
    depth_ft: depthFt,
    garage_face: String(houseObj?.garage_face || houseDetail?.garage_face || "S").toUpperCase(),
    garage_box_ft: Array.isArray(gbox) && gbox.length === 4 ? gbox.map(Number) : null,
    zones,
    wall_lines: wallLines,
    rooms,
  };
}

export function createStudioState() {
  const listeners = new Set();

  const studio = {
    math: {
      FT_PER_DEG_LAT,
      ftPerDegLng,
      localFtToLngLat,
      lngLatToEastNorthFt,
      lngLatToLocalFt,
      projectFtToLngLat,
      lngLatToProjectFt,
      polygonAreaSqFt,
      polygonAreaSqFt2D,
      makeRectParcelRingFt,
      makeStudyLotVerticesFt,
      pointToSegDistFt,
      formatFtIn,
      formatBearing,
      signedArea2D,
      cleanOpenRing2D,
      pointInPoly2D,
      segProperIntersection,
      unionParcelRings,
      ccwDegToCompassBearing,
      compassBearingToCcwDeg,
    },

    config: {
      mapboxToken: "",
      hasMapboxToken: false,
    },

    viewMode: "cad", // "satellite" | "cad"
    mapFallbackNotice: null,
    toolMode: "pan", // "pan" | "pick_road" | "draw_power" | "edit_driveway"
    hasAddress: false,
    originLatLng: STUDY_ORIGIN_LATLNG.slice(),
    originSynthetic: true,
    studyLotWidthFt: STUDY_LOT_DEFAULT_WIDTH_FT,
    studyLotDepthFt: STUDY_LOT_DEFAULT_DEPTH_FT,
    verticesedited: false,

    parcel: {
      source: "drawn_study",
      provenance: "drawn_study",
      acres: 2.0,
      verticesFt: makeStudyLotVerticesFt(),
      ring: [],
      outerRings: [],
    },

    topo: null,
    groundElevationFt: null,

    houseName: "Project Concept House",
    effectiveFootprint: null,
    preservedHouse: null,
    preservedRawSitePlan: null,
    bootstrapSnapshot: null,

    placement: {
      lng: STUDY_ORIGIN_LATLNG[1],
      lat: STUDY_ORIGIN_LATLNG[0],
      rotationDeg: 0, // CW compass bearing 0..359
      mirrorX: false,
    },

    ffeDatumFt: 100.0,
    surveyOnFile: false,

    setbacks: {
      frontFt: 25.0,
      sideFt: 15.0,
      rearFt: 25.0,
      septicFt: 5.0,
      source: "assumption",
    },

    clearances: {
      northFt: null,
      southFt: null,
      eastFt: null,
      westFt: null,
      breaches: [],
    },

    road: {
      mode: "parcel_edge",
      edgeIndex: 0,
      surface: "asphalt",
      widthFt: 20.0,
      label: "",
      centerlineFt: null,
    },

    modes: {
      water: "off", // "well" | "street" | "off"
      sewer: "off", // "septic" | "street" | "off"
      electrical: "off", // "underground" | "overhead" | "off"
      gas: "off", // "street" | "propane" | "off"
    },

    civil: makeDefaultCivil(),

    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    off(fn) {
      listeners.delete(fn);
    },

    emit(evt, payload) {
      for (const fn of listeners) {
        try {
          fn(evt, payload);
        } catch (err) {
          console.error("SiteEditor listener error:", err);
        }
      }
    },

    hasActiveSite() {
      return Array.isArray(this.parcel.ring) && this.parcel.ring.length >= 4;
    },

    getEffectiveFootprint() {
      return this.effectiveFootprint;
    },

    syncParcelRingFromVertices() {
      const verts = this.parcel.verticesFt;
      const ring = verts.map((pt) => projectFtToLngLat(pt, this.originLatLng));
      if (ring.length >= 3) {
        ring.push([ring[0][0], ring[0][1]]);
      }
      this.parcel.ring = ring;
      this.parcel.outerRings = ring.length >= 4 ? [ring] : [];
      this.parcel.acres = Math.round((polygonAreaSqFt2D(verts) / 43560.0) * 10000) / 10000;
    },

    getParcelCentroidFt() {
      const verts = this.parcel.verticesFt || [];
      if (!verts.length) return [0, 0];
      let sx = 0;
      let sy = 0;
      for (const [x, y] of verts) {
        sx += x;
        sy += y;
      }
      return [sx / verts.length, sy / verts.length];
    },

    getParcelEdgesSummary() {
      const verts = this.parcel.verticesFt || [];
      if (verts.length < 3) return [];
      const centroid = this.getParcelCentroidFt();
      const out = [];
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i];
        const b = verts[(i + 1) % verts.length];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        out.push({
          index: i,
          lengthFt: Math.round(Math.hypot(dx, dy) * 10) / 10,
          bearing: formatBearing(dx, dy),
          cardinal: deriveEdgeCardinal(a, b, centroid),
        });
      }
      return out;
    },

    hydrateFromIntentProject(bootstrap) {
      this.bootstrapSnapshot = deepClone(bootstrap || {});
      const sp = deepClone(bootstrap?.site_plan || {});
      const pp = bootstrap?.parcel_pull?.parcel || bootstrap?.parcel_pull || {};
      const hd = bootstrap?.house_detail || {};
      this.preservedRawSitePlan = deepClone(sp);

      const rawToken = typeof bootstrap?.mapbox_token === "string" ? bootstrap.mapbox_token.trim() : "";
      const usableToken = rawToken.startsWith("pk.") && rawToken.length > 30;
      this.config.mapboxToken = usableToken ? rawToken : "";
      this.config.hasMapboxToken = usableToken;

      this.hasAddress = Boolean(bootstrap?.has_address);
      const rawOrigin = sp?.parcel?.origin_latlng || pp?.origin_latlng;
      const validOrigin =
        Array.isArray(rawOrigin) &&
        rawOrigin.length >= 2 &&
        Number.isFinite(Number(rawOrigin[0])) &&
        Number.isFinite(Number(rawOrigin[1]));
      this.originLatLng = validOrigin
        ? [Number(rawOrigin[0]), Number(rawOrigin[1])]
        : STUDY_ORIGIN_LATLNG.slice();
      this.originSynthetic = Boolean(
        sp?.parcel?.origin_synthetic ?? (!this.hasAddress && !validOrigin)
      );

      // Default view mode: satellite when address + real Mapbox token exist, else 2D CAD grid
      this.viewMode = this.hasAddress && !this.originSynthetic && usableToken ? "satellite" : "cad";
      this.mapFallbackNotice = usableToken
        ? null
        : "Satellite view is not available yet — editing on the CAD grid.";
      this.toolMode = "pan";
      this.verticesedited = false;

      const rawVerts =
        Array.isArray(sp?.parcel?.vertices_ft) && sp.parcel.vertices_ft.length >= 3
          ? sp.parcel.vertices_ft
          : Array.isArray(pp?.vertices_ft) && pp.vertices_ft.length >= 3
          ? pp.vertices_ft
          : null;

      if (rawVerts) {
        this.parcel.verticesFt = rawVerts.map(([e, n]) => [Number(e), Number(n)]);
        let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
        for (const [e, n] of this.parcel.verticesFt) {
          if (e < minE) minE = e;
          if (e > maxE) maxE = e;
          if (n < minN) minN = n;
          if (n > maxN) maxN = n;
        }
        this.studyLotWidthFt = Math.round(maxE - minE);
        this.studyLotDepthFt = Math.round((maxN - minN) * 10) / 10;
      } else {
        this.studyLotWidthFt = STUDY_LOT_DEFAULT_WIDTH_FT;
        this.studyLotDepthFt = STUDY_LOT_DEFAULT_DEPTH_FT;
        this.parcel.verticesFt = makeStudyLotVerticesFt(this.studyLotWidthFt, this.studyLotDepthFt);
      }
      this.parcel.source = String(
        sp?.parcel?.source || pp?.source || (this.hasAddress ? "realie" : "drawn_study")
      );
      this.parcel.provenance = String(
        sp?.parcel?.provenance || pp?.provenance || this.parcel.source
      );
      this.syncParcelRingFromVertices();
      if (Number.isFinite(Number(sp?.parcel?.acreage)) && Number(sp.parcel.acreage) > 0) {
        this.parcel.acres = Number(sp.parcel.acreage);
      }

      // Topo
      this.topo = bootstrap?.topo || null;
      this.groundElevationFt = Number.isFinite(Number(this.topo?.center?.elevation_ft))
        ? Math.round(Number(this.topo.center.elevation_ft) * 100) / 100
        : null;

      // House footprint & placement
      const baseHouse = sp?.house || {};
      this.effectiveFootprint = buildEffectiveFootprint(baseHouse, hd);
      const defaultFoot = this.effectiveFootprint.zones[0].polygon;
      this.preservedHouse = {
        allow_non_orthogonal: Boolean(baseHouse.allow_non_orthogonal ?? false),
        concrete_aprons_ft: Array.isArray(baseHouse.concrete_aprons_ft)
          ? deepClone(baseHouse.concrete_aprons_ft)
          : Array.isArray(hd.concrete_aprons_ft)
          ? deepClone(hd.concrete_aprons_ft)
          : [],
        footprint_ft: Array.isArray(baseHouse.footprint_ft) && baseHouse.footprint_ft.length >= 3
          ? deepClone(baseHouse.footprint_ft)
          : deepClone(defaultFoot),
        ...(baseHouse.footprint_source !== undefined ? { footprint_source: deepClone(baseHouse.footprint_source) } : {}),
        ...(baseHouse.garage_box_ft !== undefined
          ? { garage_box_ft: deepClone(baseHouse.garage_box_ft) }
          : hd.garage_box_ft !== undefined
          ? { garage_box_ft: deepClone(hd.garage_box_ft) }
          : {}),
        garage_face: String(baseHouse.garage_face || hd.garage_face || "S"),
      };
      // Copy any extra house metadata keys
      for (const [hk, hv] of Object.entries(baseHouse)) {
        if (!(hk in this.preservedHouse) && !["east_ft", "north_ft", "rotation_deg", "ffe_datum_ft"].includes(hk)) {
          this.preservedHouse[hk] = deepClone(hv);
        }
      }

      this.houseName = String(hd?.name || hd?.label || "Concept House");
      const hEast = Number(baseHouse.east_ft) || 0;
      const hNorth = Number(baseHouse.north_ft) || 0;
      const [hLng, hLat] = projectFtToLngLat([hEast, hNorth], this.originLatLng);
      this.placement.lng = hLng;
      this.placement.lat = hLat;
      this.placement.rotationDeg = ccwDegToCompassBearing(Number(baseHouse.rotation_deg) || 0);
      this.placement.mirrorX = false;

      this.ffeDatumFt = Number.isFinite(Number(baseHouse.ffe_datum_ft))
        ? Number(baseHouse.ffe_datum_ft)
        : this.groundElevationFt !== null
        ? round2(this.groundElevationFt + 1.5)
        : 100.0;
      this.surveyOnFile = Boolean(sp?.survey_on_file ?? false);

      // Setbacks
      const sb = sp?.setbacks || {};
      this.setbacks = {
        ...deepClone(sb),
        frontFt: Number.isFinite(Number(sb.front_ft)) ? Number(sb.front_ft) : 25.0,
        sideFt: Number.isFinite(Number(sb.side_ft)) ? Number(sb.side_ft) : 15.0,
        rearFt: Number.isFinite(Number(sb.rear_ft)) ? Number(sb.rear_ft) : 25.0,
        septicFt: Number.isFinite(Number(sb.septic_ft)) ? Number(sb.septic_ft) : 5.0,
        source: String(sb.source || "assumption"),
      };

      // Road
      const rd = sp?.road || {};
      const numEdges = Math.max(1, this.parcel.verticesFt.length);
      const rawEdgeIdx = Number.isInteger(rd.edge_index)
        ? rd.edge_index
        : Number.isInteger(sp?.parcel?.road_edge_index)
        ? sp.parcel.road_edge_index
        : Number.isInteger(pp?.road_edge_index)
        ? pp.road_edge_index
        : 0;
      this.road = {
        mode: rd.mode === "drawn" ? "drawn" : "parcel_edge",
        edgeIndex: ((rawEdgeIdx % numEdges) + numEdges) % numEdges,
        surface: ["asphalt", "gravel", "concrete"].includes(rd.surface) ? rd.surface : "asphalt",
        widthFt: Number(rd.width_ft) > 0 ? Number(rd.width_ft) : 20.0,
        label: String(rd.label ?? ""),
        centerlineFt: Array.isArray(rd.centerline_ft) ? deepClone(rd.centerline_ft) : null,
      };

      // Civil & Utilities
      this.civil = makeDefaultCivil();
      const drv = sp?.driveway || {};
      this.civil.driveway.enabled = drv.enabled !== undefined ? Boolean(drv.enabled) : true;
      this.civil.driveway.widthFt = Number(drv.width_ft) > 0 ? Number(drv.width_ft) : 16.0;
      this.civil.driveway.fireApronWidthFt = Number(drv.fire_apron_width_ft) > 0 ? Number(drv.fire_apron_width_ft) : 20.0;
      this.civil.driveway.surface = ["gravel", "asphalt", "concrete"].includes(drv.surface) ? drv.surface : "gravel";
      this.civil.driveway.turnaround = drv.turnaround || "none";
      if (isFinitePt(drv.entry_ft)) {
        this.civil.gate.lngLat = projectFtToLngLat(drv.entry_ft, this.originLatLng);
        this.civil.gate._hydrated = true;
      }
      if (isFinitePt(drv.end_ft)) {
        this.civil.driveway.endLngLat = projectFtToLngLat(drv.end_ft, this.originLatLng);
      }
      if (Array.isArray(drv.waypoints_ft) && drv.waypoints_ft.length > 0) {
        this.civil.driveway.waypoints = drv.waypoints_ft
          .filter(isFinitePt)
          .map((pt) => projectFtToLngLat(pt, this.originLatLng));
        this.civil.driveway.customDrawn = this.civil.driveway.waypoints.length >= 1;
      } else if (Array.isArray(drv.centerline_ft) && drv.centerline_ft.length >= 3) {
        const cleanCl = drv.centerline_ft.filter(isFinitePt);
        if (cleanCl.length >= 3) {
          if (!isFinitePt(drv.entry_ft)) {
            this.civil.gate.lngLat = projectFtToLngLat(cleanCl[0], this.originLatLng);
            this.civil.gate._hydrated = true;
          }
          if (!isFinitePt(drv.end_ft)) {
            this.civil.driveway.endLngLat = projectFtToLngLat(cleanCl[cleanCl.length - 1], this.originLatLng);
          }
          const midPtFt = cleanCl[Math.floor((cleanCl.length - 1) / 2)];
          this.civil.driveway.curveMidLngLat = projectFtToLngLat(midPtFt, this.originLatLng);
          this.civil.driveway.customCurve = true;
        }
      }

      const ut = sp?.utilities || {};

      // Water (v2 utilities.water or v1 utilities.well)
      let waterMode = "off";
      if (ut.water && ["well", "street", "off"].includes(ut.water.mode)) {
        waterMode = ut.water.mode;
      } else if (ut.well && isNonZeroPt(ut.well.point_ft)) {
        waterMode = "well";
      }
      this.modes.water = waterMode;
      this.civil.well.enabled = waterMode === "well";
      this.civil.water.enabled = waterMode === "street";
      const wPtFt = ut.water?.point_ft || (waterMode === "well" ? ut.well?.point_ft : null);
      if (isFinitePt(wPtFt) && (waterMode !== "off" || isNonZeroPt(wPtFt))) {
        const wLL = projectFtToLngLat(wPtFt, this.originLatLng);
        if (waterMode === "well") {
          this.civil.well.lngLat = wLL;
          this.civil.well._hydrated = true;
        } else if (waterMode === "street") {
          this.civil.water.tapLngLat = wLL;
        }
      }
      this.civil.well.sanitaryRadiusFt = Number(ut.water?.sanitary_radius_ft || ut.well?.sanitary_radius_ft) || 100.0;
      if (isFinitePt(ut.water?.stub_ft)) {
        this.civil.water.stubLngLat = projectFtToLngLat(ut.water.stub_ft, this.originLatLng);
        this.civil.water.stubCustom = Boolean(ut.water.stub_custom ?? true);
      }

      // Sewer / Septic (v2 utilities.sewer + utilities.septic or v1 utilities.septic)
      let sewerMode = "off";
      if (ut.sewer && ["septic", "street", "off"].includes(ut.sewer.mode)) {
        sewerMode = ut.sewer.mode;
      } else if (ut.septic && (ut.septic.enabled || isFinitePt(ut.septic.tank_ft) || isFinitePt(ut.septic.point_ft))) {
        sewerMode = "septic";
      }
      this.modes.sewer = sewerMode;
      this.civil.septic.enabled = sewerMode === "septic";
      this.civil.sewer.enabled = sewerMode === "street";
      const sepObj = ut.septic || {};
      this.civil.septic.type = sepObj.system_type === "conventional" ? "conventional" : "aerobic";
      this.civil.septic.requiredAreaSf = Number(sepObj.required_area_sf) > 0 ? Number(sepObj.required_area_sf) : 2500;
      this.civil.septic.sprayRadiusFt = Number(sepObj.spray_radius_ft) > 0 ? Number(sepObj.spray_radius_ft) : 39.1;
      const sPtFt =
        sewerMode === "septic"
          ? sepObj.tank_ft || ut.sewer?.point_ft
          : ut.sewer?.point_ft;
      if (isFinitePt(sPtFt)) {
        const sLL = projectFtToLngLat(sPtFt, this.originLatLng);
        if (sewerMode === "septic") {
          this.civil.septic.lngLat = sLL;
          this.civil.septic._hydrated = true;
        } else if (sewerMode === "street") {
          this.civil.sewer.tapLngLat = sLL;
        }
      }
      if (isFinitePt(ut.sewer?.stub_ft)) {
        this.civil.sewer.stubLngLat = projectFtToLngLat(ut.sewer.stub_ft, this.originLatLng);
        this.civil.sewer.stubCustom = Boolean(ut.sewer.stub_custom ?? true);
      }

      // Electrical (v2 utilities.electrical or v1 utilities.electrical.point_ft)
      const elObj = ut.electrical || {};
      let elecMode = "off";
      if (["underground", "overhead", "off"].includes(elObj.mode)) {
        elecMode = elObj.mode;
      } else if (isNonZeroPt(elObj.point_ft)) {
        elecMode = "underground";
      }
      this.modes.electrical = elecMode;
      this.civil.power.enabled = elecMode !== "off";
      this.civil.power.type = elecMode === "overhead" ? "overhead" : "underground";
      const ptsLL = Array.isArray(elObj.points_ft)
        ? elObj.points_ft.filter(isFinitePt).map((pt) => projectFtToLngLat(pt, this.originLatLng))
        : [];
      if (isFinitePt(elObj.point_ft) && (elecMode !== "off" || isNonZeroPt(elObj.point_ft))) {
        this.civil.power.poleLngLat = projectFtToLngLat(elObj.point_ft, this.originLatLng);
      } else if (elecMode !== "off" && ptsLL.length >= 1) {
        this.civil.power.poleLngLat = ptsLL[0].slice();
      } else {
        this.civil.power.poleLngLat = null;
      }
      const meterCustom = Boolean(elObj.meter_custom);
      const meterPtLL = isFinitePt(elObj.meter_ft)
        ? projectFtToLngLat(elObj.meter_ft, this.originLatLng)
        : ptsLL.length >= 2
        ? ptsLL[ptsLL.length - 1].slice()
        : null;
      if (meterCustom && meterPtLL) {
        this.civil.power.meterLngLat = meterPtLL;
        this.civil.power.meterCustom = true;
      } else {
        this.civil.power.meterLngLat = null;
        this.civil.power.meterCustom = false;
      }
      if (Boolean(elObj.points_custom) && ptsLL.length >= 2) {
        this.civil.power.customPoints = ptsLL;
        this.civil.power.poleLngLat = ptsLL[0].slice();
        this.civil.power.meterLngLat = ptsLL[ptsLL.length - 1].slice();
      } else {
        this.civil.power.customPoints = null;
      }

      // Gas (v2 utilities.gas or v1 utilities.propane)
      const gasObj = ut.gas || {};
      let gasMode = "off";
      if (["street", "propane", "off"].includes(gasObj.mode)) {
        gasMode = gasObj.mode;
      } else if (ut.propane && isNonZeroPt(ut.propane.point_ft)) {
        gasMode = "propane";
      }
      this.modes.gas = gasMode;
      this.civil.gas.enabled = gasMode === "street";
      this.civil.propane.enabled = gasMode === "propane";
      this.civil.gas.type = gasMode === "propane" ? "propane" : "street";
      const gPtFt = gasObj.point_ft || (gasMode === "propane" ? ut.propane?.point_ft : null);
      if (isFinitePt(gPtFt) && (gasMode !== "off" || isNonZeroPt(gPtFt))) {
        const gLL = projectFtToLngLat(gPtFt, this.originLatLng);
        if (gasMode === "propane") {
          this.civil.propane.tankLngLat = gLL;
        } else if (gasMode === "street") {
          this.civil.gas.tapLngLat = gLL;
        }
      }
      if (isFinitePt(gasObj.stub_ft)) {
        this.civil.gas.stubLngLat = projectFtToLngLat(gasObj.stub_ft, this.originLatLng);
        this.civil.gas.stubCustom = Boolean(gasObj.stub_custom ?? true);
      }

      this.emit("hydrated", this.getUiSnapshot());
    },

    revertToBootstrap() {
      if (this.bootstrapSnapshot) {
        this.hydrateFromIntentProject(this.bootstrapSnapshot);
        this.emit("reverted", this.getUiSnapshot());
      }
    },

    stampStudyLotDimensions(widthFt, depthFt) {
      const w = Math.max(40, Math.min(2500, Number(widthFt) || STUDY_LOT_DEFAULT_WIDTH_FT));
      const d = Math.max(40, Math.min(2500, Number(depthFt) || STUDY_LOT_DEFAULT_DEPTH_FT));
      this.studyLotWidthFt = round2(w);
      this.studyLotDepthFt = round2(d);
      this.parcel.verticesFt = makeStudyLotVerticesFt(this.studyLotWidthFt, this.studyLotDepthFt);
      this.verticesedited = true;
      this.syncParcelRingFromVertices();
      if (this.road.edgeIndex >= this.parcel.verticesFt.length) {
        this.road.edgeIndex = 0;
      }
      this.emit("parcel:changed");
    },

    setHousePositionFt(eastFt, northFt) {
      const [lng, lat] = projectFtToLngLat([Number(eastFt) || 0, Number(northFt) || 0], this.originLatLng);
      this.placement.lng = lng;
      this.placement.lat = lat;
      this.emit("house:changed");
    },

    setCompassBearingDeg(bearingDeg) {
      const norm = ((Number(bearingDeg) || 0) % 360 + 360) % 360;
      this.placement.rotationDeg = Math.round(norm * 10) / 10;
      this.emit("house:changed");
    },

    setHouseRotationCcwDeg(ccwDeg) {
      this.placement.rotationDeg = ccwDegToCompassBearing(ccwDeg);
      this.emit("house:changed");
    },

    centerHouseOnLot() {
      const [ce, cn] = this.getParcelCentroidFt();
      this.setHousePositionFt(ce, cn);
    },

    setSetbacks(partial) {
      if (partial.frontFt !== undefined) this.setbacks.frontFt = Math.max(0, Number(partial.frontFt) || 0);
      if (partial.sideFt !== undefined) this.setbacks.sideFt = Math.max(0, Number(partial.sideFt) || 0);
      if (partial.rearFt !== undefined) this.setbacks.rearFt = Math.max(0, Number(partial.rearFt) || 0);
      this.emit("setbacks:changed");
    },

    setFfeDatumFt(val) {
      if (Number.isFinite(Number(val))) {
        this.ffeDatumFt = round2(Number(val));
        this.emit("house:changed");
      }
    },

    setSurveyOnFile(on) {
      this.surveyOnFile = Boolean(on);
      this.emit("ui:changed");
    },

    setRoad(partial) {
      const numEdges = Math.max(1, this.parcel.verticesFt.length);
      let edgeChanged = false;
      if (partial.edgeIndex !== undefined) {
        const nextIdx = ((Number(partial.edgeIndex) % numEdges) + numEdges) % numEdges;
        edgeChanged = nextIdx !== this.road.edgeIndex;
        this.road.edgeIndex = nextIdx;
        this.road.mode = "parcel_edge";
      }
      if (partial.surface !== undefined && ["asphalt", "gravel", "concrete"].includes(partial.surface)) {
        this.road.surface = partial.surface;
      }
      if (partial.widthFt !== undefined && Number(partial.widthFt) > 0) {
        this.road.widthFt = Number(partial.widthFt);
      }
      if (partial.label !== undefined) {
        this.road.label = String(partial.label).slice(0, 120);
      }
      this.emit("road:changed", { edgeChanged });
    },

    setDriveway(partial) {
      const dw = this.civil.driveway;
      if (partial.enabled !== undefined) dw.enabled = Boolean(partial.enabled);
      if (partial.widthFt !== undefined) dw.widthFt = Math.max(10, Math.min(40, Number(partial.widthFt) || 16));
      if (partial.surface !== undefined && ["gravel", "asphalt", "concrete"].includes(partial.surface)) {
        dw.surface = partial.surface;
      }
      this.emit("civil:changed");
    },

    setWaterMode(mode) {
      if (!["well", "street", "off"].includes(mode)) return;
      this.modes.water = mode;
      this.civil.well.enabled = mode === "well";
      this.civil.water.enabled = mode === "street";
      this.emit("civil:changed");
    },

    setSewerMode(mode) {
      if (!["septic", "street", "off"].includes(mode)) return;
      this.modes.sewer = mode;
      this.civil.septic.enabled = mode === "septic";
      this.civil.sewer.enabled = mode === "street";
      this.emit("civil:changed");
    },

    setSepticParams(partial) {
      if (partial.septicType && ["aerobic", "conventional"].includes(partial.septicType)) {
        this.civil.septic.type = partial.septicType;
      }
      if (partial.septicAreaSf !== undefined) {
        const sf = Math.max(200, Math.min(40000, Number(partial.septicAreaSf) || 2500));
        this.civil.septic.requiredAreaSf = round2(sf);
        this.civil.septic.sprayRadiusFt = round2(Math.sqrt(sf / (2 * Math.PI)));
      }
      this.emit("civil:changed");
    },

    setElectricalMode(mode) {
      if (!["underground", "overhead", "off"].includes(mode)) return;
      this.modes.electrical = mode;
      this.civil.power.enabled = mode !== "off";
      if (mode !== "off") this.civil.power.type = mode;
      this.emit("civil:changed");
    },

    setGasMode(mode) {
      if (!["street", "propane", "off"].includes(mode)) return;
      this.modes.gas = mode;
      this.civil.gas.enabled = mode === "street";
      this.civil.propane.enabled = mode === "propane";
      this.civil.gas.type = mode === "propane" ? "propane" : "street";
      this.emit("civil:changed");
    },

    applyQuickPreset(preset) {
      if (preset === "city") {
        this.civil.driveway.enabled = true;
        this.civil.driveway.surface = "concrete";
        this.setWaterMode("street");
        this.setSewerMode("street");
        this.setElectricalMode("underground");
        this.setGasMode("street");
      } else if (preset === "rural") {
        this.civil.driveway.enabled = true;
        this.civil.driveway.surface = "gravel";
        this.setWaterMode("well");
        this.setSewerMode("septic");
        this.setElectricalMode("overhead");
        this.setGasMode("propane");
      } else if (preset === "clear") {
        this.civil.driveway.enabled = false;
        this.setWaterMode("off");
        this.setSewerMode("off");
        this.setElectricalMode("off");
        this.setGasMode("off");
      }
      this.emit("civil:changed");
    },

    setViewMode(mode) {
      if (mode === "satellite" && !this.config.hasMapboxToken) return;
      if (mode === "satellite") this.mapFallbackNotice = null;
      this.viewMode = mode === "satellite" ? "satellite" : "cad";
      this.emit("view:changed", this.viewMode);
    },

    setToolMode(mode) {
      this.toolMode = mode;
      this.emit("tool:changed", this.toolMode);
    },

    deriveApproachEdge() {
      const edges = this.getParcelEdgesSummary();
      const chosen = edges[this.road.edgeIndex];
      if (chosen) return chosen.cardinal;
      if (this.civil.gate.lngLat) {
        const [ge, gn] = lngLatToProjectFt(this.civil.gate.lngLat, this.originLatLng);
        const [he, hn] = lngLatToProjectFt([this.placement.lng, this.placement.lat], this.originLatLng);
        return deriveEdgeCardinal([ge, gn], [ge, gn], [he, hn]);
      }
      return "S";
    },

    getUiSnapshot() {
      const [hEast, hNorth] = lngLatToProjectFt([this.placement.lng, this.placement.lat], this.originLatLng);
      const ccwDeg = compassBearingToCcwDeg(this.placement.rotationDeg);
      const wellOn = this.modes.water === "well" && this.civil.well.lngLat;
      const sepOn = this.modes.sewer === "septic" && this.civil.septic.lngLat;
      let wellSepticDistFt = null;
      let wellClearOfSeptic = true;
      if (wellOn && sepOn) {
        const [we, wn] = lngLatToProjectFt(this.civil.well.lngLat, this.originLatLng);
        const [se, sn] = lngLatToProjectFt(this.civil.septic.lngLat, this.originLatLng);
        wellSepticDistFt = Math.round(Math.hypot(we - se, wn - sn));
        wellClearOfSeptic = wellSepticDistFt >= (this.civil.well.sanitaryRadiusFt || 100);
      }

      return {
        hasAddress: this.hasAddress,
        originSynthetic: this.originSynthetic,
        studyLotWidthFt: this.studyLotWidthFt,
        studyLotDepthFt: this.studyLotDepthFt,
        acreage: Math.round(this.parcel.acres * 1000) / 1000,
        parcelSource: this.parcel.source,
        parcelEdges: this.getParcelEdgesSummary(),
        viewMode: this.viewMode,
        hasMapboxToken: this.config.hasMapboxToken,
        mapFallbackNotice: this.mapFallbackNotice || null,
        toolMode: this.toolMode,
        houseName: this.houseName,
        houseWidthFt: this.effectiveFootprint?.width_ft || 42,
        houseDepthFt: this.effectiveFootprint?.depth_ft || 48,
        houseEastFt: round2(hEast),
        houseNorthFt: round2(hNorth),
        houseRotationCcwDeg: ccwDeg,
        compassBearingDeg: Math.round(this.placement.rotationDeg * 10) / 10,
        ffeDatumFt: this.ffeDatumFt,
        groundElevationFt: this.groundElevationFt,
        surveyOnFile: this.surveyOnFile,
        setbackFrontFt: this.setbacks.frontFt,
        setbackSideFt: this.setbacks.sideFt,
        setbackRearFt: this.setbacks.rearFt,
        clearances: {
          northFt: this.clearances.northFt,
          southFt: this.clearances.southFt,
          eastFt: this.clearances.eastFt,
          westFt: this.clearances.westFt,
          breaches: this.clearances.breaches.slice(),
        },
        road: {
          mode: this.road.mode,
          edgeIndex: this.road.edgeIndex,
          surface: this.road.surface,
          widthFt: this.road.widthFt,
          label: this.road.label,
        },
        driveway: {
          enabled: Boolean(this.civil.driveway.enabled),
          widthFt: this.civil.driveway.widthFt,
          surface: this.civil.driveway.surface,
          approachEdge: this.deriveApproachEdge(),
          lf: this.civil.driveway.enabled ? this.civil.driveway.lf || 0 : 0,
          bendCount: Array.isArray(this.civil.driveway.waypoints) ? this.civil.driveway.waypoints.length : 0,
        },
        water: {
          mode: this.modes.water,
          lf:
            this.modes.water === "well"
              ? this.civil.well.runLf || 0
              : this.modes.water === "street"
              ? this.civil.water.runLf || 0
              : 0,
          sanitaryRadiusFt: this.civil.well.sanitaryRadiusFt || 100,
          wellClearOfSeptic,
          wellSepticDistFt,
          stubCustom: Boolean(this.civil.water.stubCustom),
        },
        sewer: {
          mode: this.modes.sewer,
          septicType: this.civil.septic.type,
          septicAreaSf: this.civil.septic.requiredAreaSf,
          sprayRadiusFt: this.civil.septic.sprayRadiusFt,
          lf:
            this.modes.sewer === "septic"
              ? this.civil.septic.lineLf || 0
              : this.modes.sewer === "street"
              ? this.civil.sewer.runLf || 0
              : 0,
          stubCustom: Boolean(this.civil.sewer.stubCustom),
        },
        electrical: {
          mode: this.modes.electrical,
          lf: this.modes.electrical !== "off" ? this.civil.power.runLf || 0 : 0,
          bendCount:
            this.modes.electrical !== "off" && Array.isArray(this.civil.power.points)
              ? Math.max(0, this.civil.power.points.length - 2)
              : 0,
        },
        gas: {
          mode: this.modes.gas,
          lf:
            this.modes.gas === "propane"
              ? this.civil.propane.runLf || 0
              : this.modes.gas === "street"
              ? this.civil.gas.runLf || 0
              : 0,
          stubCustom: Boolean(this.civil.gas.stubCustom),
        },
      };
    },

    exportToIntentSitePlan() {
      const raw = deepClone(this.preservedRawSitePlan || {});
      const toPtFt = (ll) => (Array.isArray(ll) && ll.length >= 2 ? roundPtFt(lngLatToProjectFt(ll, this.originLatLng)) : null);
      const toPtsFt = (arr) => (Array.isArray(arr) ? arr.map(toPtFt).filter(Boolean) : []);

      const [hEast, hNorth] = lngLatToProjectFt([this.placement.lng, this.placement.lat], this.originLatLng);
      const ccwRot = compassBearingToCcwDeg(this.placement.rotationDeg);

      // Parcel
      const prevParcel = raw.parcel || {};
      const parcelOut = {
        ...prevParcel,
        origin_latlng: [this.originLatLng[0], this.originLatLng[1]],
        ...(this.originSynthetic ? { origin_synthetic: true } : {}),
        acreage: this.verticesedited || !prevParcel.acreage ? Math.round(this.parcel.acres * 10000) / 10000 : prevParcel.acreage,
        source: this.parcel.source,
        provenance: this.parcel.provenance,
        road_edge_index: this.road.edgeIndex,
        vertices_ft:
          !this.verticesedited && Array.isArray(prevParcel.vertices_ft) && prevParcel.vertices_ft.length >= 3
            ? prevParcel.vertices_ft
            : this.parcel.verticesFt.map(roundPtFt),
      };

      // Road
      const verts = parcelOut.vertices_ft;
      const edgeA = verts[this.road.edgeIndex % verts.length];
      const edgeB = verts[(this.road.edgeIndex + 1) % verts.length];
      const roadOut = {
        mode: this.road.mode,
        edge_index: this.road.edgeIndex,
        surface: this.road.surface,
        width_ft: round2(this.road.widthFt),
        label: this.road.label,
        centerline_ft:
          this.road.mode === "drawn" && Array.isArray(this.road.centerlineFt)
            ? this.road.centerlineFt.map(roundPtFt)
            : edgeA && edgeB
            ? [roundPtFt(edgeA), roundPtFt(edgeB)]
            : null,
      };

      // Setbacks
      const prevSb = raw.setbacks || {};
      const setbacksOut = {
        ...prevSb,
        front_ft: round2(this.setbacks.frontFt),
        side_ft: round2(this.setbacks.sideFt),
        rear_ft: round2(this.setbacks.rearFt),
        septic_ft: round2(this.setbacks.septicFt ?? prevSb.septic_ft ?? 5.0),
        source: this.setbacks.source || prevSb.source || "assumption",
      };

      // House (strictly preserves footprint_ft, concrete_aprons_ft, garage_box_ft, garage_face, footprint_source)
      const houseOut = {
        ...deepClone(this.preservedHouse || {}),
        east_ft: round2(hEast),
        north_ft: round2(hNorth),
        rotation_deg: round2(ccwRot),
        ffe_datum_ft: round2(this.ffeDatumFt),
      };

      // Driveway
      const prevDrv = raw.driveway || {};
      const dw = this.civil.driveway;
      const entryFt = dw.enabled && this.civil.gate.lngLat ? toPtFt(this.civil.gate.lngLat) : prevDrv.entry_ft || null;
      const centerlineFt = dw.enabled ? toPtsFt(dw.points) : [];
      const endFt =
        dw.enabled && dw.endLngLat
          ? toPtFt(dw.endLngLat)
          : centerlineFt.length >= 2
          ? centerlineFt[centerlineFt.length - 1]
          : prevDrv.end_ft || null;
      const drivewayOut = {
        ...prevDrv,
        enabled: Boolean(dw.enabled),
        approach_edge: this.deriveApproachEdge(),
        width_ft: round2(dw.widthFt),
        fire_apron_width_ft: round2(dw.fireApronWidthFt || prevDrv.fire_apron_width_ft || 20.0),
        surface: dw.surface,
        turnaround: prevDrv.turnaround || dw.turnaround || "none",
        turn_angle_deg: dw.turnAngleDeg ?? prevDrv.turn_angle_deg ?? 0.0,
        entry_ft: entryFt,
        end_ft: endFt,
        waypoints_ft: dw.enabled ? toPtsFt(dw.waypoints) : [],
        centerline_ft: centerlineFt,
        shop_spur: Boolean(prevDrv.shop_spur ?? false),
        spur_points_ft: Array.isArray(prevDrv.spur_points_ft) ? prevDrv.spur_points_ft : [],
        gate: prevDrv.gate || { enabled: false, point_ft: null },
        culvert: prevDrv.culvert || { enabled: false, point_ft: null, length_ft: 30.0, diameter_in: 18.0 },
      };

      // Utilities
      const prevUt = raw.utilities || {};

      // Water
      const wMode = this.modes.water;
      const wPointFt =
        wMode === "well"
          ? toPtFt(this.civil.well.lngLat)
          : wMode === "street"
          ? toPtFt(this.civil.water.tapLngLat)
          : null;
      const wStubFt = wMode !== "off" ? toPtFt(this.civil.water.stubLngLat) : null;
      const wPtsFt =
        wMode === "well"
          ? toPtsFt(this.civil.well.points)
          : wMode === "street"
          ? toPtsFt(this.civil.water.points)
          : [];
      const waterOut = {
        mode: wMode,
        point_ft: wPointFt,
        sanitary_radius_ft: round2(this.civil.well.sanitaryRadiusFt || 100.0),
        stub_ft: wStubFt,
        stub_custom: Boolean(this.civil.water.stubCustom),
        points_ft: wPtsFt,
      };

      // Sewer & Septic
      const sMode = this.modes.sewer;
      const sepTankFt = sMode === "septic" ? toPtFt(this.civil.septic.lngLat) : null;
      const sPointFt = sMode === "septic" ? sepTankFt : sMode === "street" ? toPtFt(this.civil.sewer.tapLngLat) : null;
      const sStubFt = sMode !== "off" ? toPtFt(this.civil.sewer.stubLngLat) : null;
      const sPtsFt =
        sMode === "septic"
          ? toPtsFt(this.civil.septic.linePoints)
          : sMode === "street"
          ? toPtsFt(this.civil.sewer.points)
          : [];
      const sewerOut = {
        mode: sMode,
        point_ft: sPointFt,
        stub_ft: sStubFt,
        stub_custom: Boolean(this.civil.sewer.stubCustom),
        points_ft: sPtsFt,
      };

      const reqArea = round2(this.civil.septic.requiredAreaSf || 2500);
      const sprayR = round2(this.civil.septic.sprayRadiusFt || Math.sqrt(reqArea / (2 * Math.PI)));
      let septicPolyFt = null;
      if (sMode === "septic" && sepTankFt) {
        const halfW = round2(Math.sqrt(reqArea * 1.4) * 0.5);
        const halfD = round2((reqArea / Math.max(10, halfW * 2)) * 0.5);
        septicPolyFt = [
          [round2(sepTankFt[0] - halfW), round2(sepTankFt[1] - halfD)],
          [round2(sepTankFt[0] + halfW), round2(sepTankFt[1] - halfD)],
          [round2(sepTankFt[0] + halfW), round2(sepTankFt[1] + halfD)],
          [round2(sepTankFt[0] - halfW), round2(sepTankFt[1] + halfD)],
        ];
      }
      const septicOut = {
        ...(typeof prevUt.septic === "object" && prevUt.septic ? prevUt.septic : {}),
        enabled: sMode === "septic",
        system_type: this.civil.septic.type,
        required_area_sf: reqArea,
        tank_ft: sepTankFt,
        spray_radius_ft: sprayR,
        polygon_ft: septicPolyFt,
      };

      // Electrical
      const eMode = this.modes.electrical;
      const ePtsFt = eMode !== "off" ? toPtsFt(this.civil.power.points) : [];
      const ePoleFt =
        eMode !== "off"
          ? ePtsFt[0] || toPtFt(this.civil.power.poleLngLat)
          : null;
      const eMeterFt =
        eMode !== "off"
          ? ePtsFt[ePtsFt.length - 1] || toPtFt(this.civil.power.meterLngLat)
          : null;
      const electricalOut = {
        mode: eMode,
        point_ft: ePoleFt,
        meter_ft: eMeterFt,
        meter_custom: Boolean(this.civil.power.meterCustom),
        points_ft: ePtsFt,
        points_custom: Boolean(
          Array.isArray(this.civil.power.customPoints) &&
            this.civil.power.customPoints.length >= 2
        ),
      };

      // Gas
      const gMode = this.modes.gas;
      const gPointFt =
        gMode === "propane"
          ? toPtFt(this.civil.propane.tankLngLat)
          : gMode === "street"
          ? toPtFt(this.civil.gas.tapLngLat)
          : null;
      const gStubFt = gMode !== "off" ? toPtFt(this.civil.gas.stubLngLat) : null;
      const gPtsFt =
        gMode === "propane"
          ? toPtsFt(this.civil.propane.points)
          : gMode === "street"
          ? toPtsFt(this.civil.gas.points)
          : [];
      const gasOut = {
        mode: gMode,
        point_ft: gPointFt,
        stub_ft: gStubFt,
        stub_custom: Boolean(this.civil.gas.stubCustom),
        points_ft: gPtsFt,
      };

      const utilitiesOut = {
        ...prevUt,
        water: waterOut,
        well: wMode === "well" && wPointFt ? { point_ft: wPointFt, sanitary_radius_ft: waterOut.sanitary_radius_ft } : null,
        sewer: sewerOut,
        septic: septicOut,
        electrical: electricalOut,
        gas: gasOut,
        propane: gMode === "propane" && gPointFt ? { point_ft: gPointFt } : null,
      };

      return {
        ...raw,
        schema: "site-plan-canvas/2",
        ...(raw.project_id ? { project_id: raw.project_id } : {}),
        source: parcelOut.source,
        survey_on_file: Boolean(this.surveyOnFile),
        parcel: parcelOut,
        road: roadOut,
        setbacks: setbacksOut,
        easements: Array.isArray(raw.easements) ? raw.easements : [],
        house: houseOut,
        driveway: drivewayOut,
        utilities: utilitiesOut,
        structures: raw.structures
          ? {
              ...raw.structures,
              ...(raw.structures.shop
                ? {
                    shop: {
                      ...raw.structures.shop,
                      polygon_ft:
                        Array.isArray(raw.structures.shop.polygon_ft) && raw.structures.shop.polygon_ft.length === 0
                          ? null
                          : raw.structures.shop.polygon_ft ?? null,
                    },
                  }
                : {}),
              ...(raw.structures.pool
                ? {
                    pool: {
                      ...raw.structures.pool,
                      polygon_ft:
                        Array.isArray(raw.structures.pool.polygon_ft) && raw.structures.pool.polygon_ft.length === 0
                          ? null
                          : raw.structures.pool.polygon_ft ?? null,
                      deck_polygon_ft:
                        Array.isArray(raw.structures.pool.deck_polygon_ft) && raw.structures.pool.deck_polygon_ft.length === 0
                          ? null
                          : raw.structures.pool.deck_polygon_ft ?? null,
                    },
                  }
                : {}),
            }
          : {
              shop: { enabled: false, width_ft: 40, depth_ft: 60, east_ft: 80, north_ft: 0, rotation_deg: 0, polygon_ft: null },
              pool: { enabled: false, width_ft: 16, length_ft: 34, east_ft: 0, north_ft: 45, rotation_deg: 0, polygon_ft: null, deck_polygon_ft: null },
            },
        clearing: raw.clearing || { enabled: false, buffer_ft: 36.0, rings_ft: [] },
        grading: raw.grading || {
          min_boundary_buffer_ft: 3.5,
          retaining_wall: { enabled: false, height_ft: 4.0, points_ft: [] },
        },
        fencing: raw.fencing || { enabled: false, inset_ft: 0.0, points_ft: [] },
      };
    },

    destroy() {
      listeners.clear();
    },
  };

  return studio;
}
