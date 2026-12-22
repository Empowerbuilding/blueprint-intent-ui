/**
 * Design Intent Owned Copy — Mapbox GL v3 Satellite / Contours + 2D CAD Grid + Setbacks + House Pad Drag/Rotate
 * Copied on 2026-12-22 from static/site_map.js (sha256: a5b14cca3d2d780176f009431559bb03c0ec747341229f9eaf618f871cab3437).
 * Scoped per editor instance: mounts on open and disposes on close with zero global boot hooks.
 * See src/lib/site-editor/ORIGIN.json.
 */

export const ZONE_COLORS = {
  living: "#e8c468",
  porch: "#4ade80",
  garage: "#5a7d9f",
  lot: "#5cc8ff",
  setback: "#ef6461",
};

const ZONE_DRAW_RANK = { living: 0, garage: 2, porch: 3 };

function zoneDrawRank(zType) {
  const rank = ZONE_DRAW_RANK[String(zType || "living").toLowerCase()];
  return rank === undefined ? 1 : rank;
}

export function iterFootprintZones(mf) {
  if (!mf || !mf.zones) return [];
  let out = [];
  if (Array.isArray(mf.zones)) {
    out = mf.zones.filter((z) => z && Array.isArray(z.polygon) && z.polygon.length >= 3);
  } else {
    for (const [zType, list] of Object.entries(mf.zones)) {
      if (!Array.isArray(list)) continue;
      for (const z of list) {
        if (z && Array.isArray(z.polygon) && z.polygon.length >= 3) {
          out.push({
            zone_type: /\b(lean[- ]?to|breezeway|lanai|veranda|pergola|portico)\b/i.test(
              String(z.label || z.name || "")
            )
              ? "porch"
              : z.zone_type || zType,
            label: z.label || z.name || "",
            polygon: z.polygon,
          });
        }
      }
    }
  }
  return out
    .map((z, idx) => ({ z, idx }))
    .sort((a, b) => zoneDrawRank(a.z.zone_type) - zoneDrawRank(b.z.zone_type) || a.idx - b.idx)
    .map((entry) => entry.z);
}

export function iterFootprintWalls(mf) {
  if (!mf) return [];
  if (Array.isArray(mf.exterior_walls_2d)) {
    return mf.exterior_walls_2d
      .filter((w) => w && Array.isArray(w.p1) && Array.isArray(w.p2))
      .map((w) => [w.p1, w.p2]);
  }
  if (Array.isArray(mf.wall_lines)) {
    return mf.wall_lines.filter((seg) => Array.isArray(seg) && seg.length >= 2);
  }
  return [];
}

function pointInRing2D(x, y, ring) {
  if (!ring || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a * 0.5;
}

/** Offset each edge of a polygon inward by perEdgeOffsetFt[i] and intersect adjacent offset lines */
function computeInsetEnvelopeFt(vertsFt, perEdgeOffsetFt) {
  const n = Array.isArray(vertsFt) ? vertsFt.length : 0;
  if (n < 3) return [];
  const ccw = signedArea(vertsFt) >= 0;
  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = vertsFt[i];
    const b = vertsFt[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const nx = ccw ? -dy / len : dy / len;
    const ny = ccw ? dx / len : -dx / len;
    const off = Math.max(0, Number(perEdgeOffsetFt[i]) || 0);
    lines.push({
      p: [a[0] + nx * off, a[1] + ny * off],
      d: [dx / len, dy / len],
    });
  }
  if (lines.length < 3) return [];
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const prev = lines[(i - 1 + lines.length) % lines.length];
    const cur = lines[i];
    const denom = prev.d[0] * cur.d[1] - prev.d[1] * cur.d[0];
    if (Math.abs(denom) < 1e-6) {
      out.push(cur.p);
    } else {
      const rx = cur.p[0] - prev.p[0];
      const ry = cur.p[1] - prev.p[1];
      const t = (rx * cur.d[1] - ry * cur.d[0]) / denom;
      out.push([prev.p[0] + prev.d[0] * t, prev.p[1] + prev.d[1] * t]);
    }
  }
  return out;
}

let mapboxLoadPromise = null;
function loadMapboxGlFromCdn() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.mapboxgl) return Promise.resolve(window.mapboxgl);
  if (mapboxLoadPromise) return mapboxLoadPromise;

  mapboxLoadPromise = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-intent-mapbox-css="1"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://api.mapbox.com/mapbox-gl-js/v3.2.0/mapbox-gl.css";
      link.dataset.intentMapboxCss = "1";
      document.head.appendChild(link);
    }
    const script = document.createElement("script");
    script.src = "https://api.mapbox.com/mapbox-gl-js/v3.2.0/mapbox-gl.js";
    script.async = true;
    script.onload = () => {
      if (window.mapboxgl) resolve(window.mapboxgl);
      else reject(new Error("mapboxgl unavailable after script load"));
    };
    script.onerror = () => {
      mapboxLoadPromise = null;
      reject(new Error("mapboxgl script load failed"));
    };
    document.head.appendChild(script);
  });
  return mapboxLoadPromise;
}

export function createSiteMap(studio, dom) {
  const S = studio;
  const cleanups = [];
  let destroyed = false;

  const siteMap = {
    map: null,
    mapLoaded: false,
    isLocalFallback: true,
    showContours: true,
    handleLngLat: null,
    civil: null,
    localDrag: null,
    localCam: {
      centerEastFt: 0,
      centerNorthFt: 0,
      scaleFtPerPx: 0.9,
    },

    attachCivil(civilEngine) {
      this.civil = civilEngine;
    },

    mount() {
      this.fitLocalCameraToLot();
      this.bindLocalCanvasInteractions();
      this.bindResizeObserver();

      const unsub = S.on((evt) => {
        if (destroyed) return;
        if (evt === "view:changed") {
          this.applyViewMode();
        } else if (
          evt === "hydrated" ||
          evt === "reverted" ||
          evt === "parcel:changed" ||
          evt === "house:changed" ||
          evt === "setbacks:changed" ||
          evt === "road:changed"
        ) {
          if (evt === "hydrated" || evt === "reverted" || evt === "parcel:changed") {
            this.fitLocalCameraToLot();
            if (this.map && this.mapLoaded) this.fitMapboxToLot();
          }
          this.refreshAllLayers();
        } else if (evt === "tool:changed") {
          this.renderLocalFallback();
        }
      });
      cleanups.push(unsub);

      this.applyViewMode();
    },

    applyViewMode() {
      if (S.viewMode === "satellite" && S.config.hasMapboxToken) {
        this.mountMapbox();
      } else {
        this.enableLocalFallback();
      }
    },

    fitLocalCameraToLot() {
      const verts = S.parcel.verticesFt || [];
      const cvs = dom.localCanvasEl;
      const rect = dom.viewportEl?.getBoundingClientRect?.() || { width: 920, height: 640 };
      const w = Math.max(360, rect.width || cvs?.clientWidth || 920);
      const h = Math.max(320, rect.height || cvs?.clientHeight || 640);

      let minE = -140, maxE = 140, minN = -190, maxN = 190;
      if (verts.length >= 3) {
        minE = Infinity;
        maxE = -Infinity;
        minN = Infinity;
        maxN = -Infinity;
        for (const [e, n] of verts) {
          if (e < minE) minE = e;
          if (e > maxE) maxE = e;
          if (n < minN) minN = n;
          if (n > maxN) maxN = n;
        }
      }
      const [he, hn] = S.math.lngLatToProjectFt([S.placement.lng, S.placement.lat], S.originLatLng);
      const mf = S.getEffectiveFootprint();
      const padH = Math.max(mf?.width_ft || 42, mf?.depth_ft || 48) * 0.7 + 40;
      minE = Math.min(minE, he - padH);
      maxE = Math.max(maxE, he + padH);
      minN = Math.min(minN, hn - padH);
      maxN = Math.max(maxN, hn + padH);

      const spanE = Math.max(100, (maxE - minE) * 1.35);
      const spanN = Math.max(100, (maxN - minN) * 1.35);
      this.localCam.centerEastFt = 0.5 * (minE + maxE);
      this.localCam.centerNorthFt = 0.5 * (minN + maxN);
      this.localCam.scaleFtPerPx = Math.max(0.18, Math.min(4.5, Math.max(spanE / w, spanN / h)));
    },

    fitToLot() {
      if (!this.isLocalFallback && this.map && this.mapLoaded) {
        this.fitMapboxToLot();
      } else {
        this.fitLocalCameraToLot();
        this.renderLocalFallback();
        if (this.civil) this.civil.positionOverlayMarkers();
      }
    },

    zoomBy(factor) {
      if (!this.isLocalFallback && this.map && this.mapLoaded) {
        const cur = this.map.getZoom();
        this.map.zoomTo(factor < 1 ? cur + 0.65 : cur - 0.65, { duration: 180 });
      } else {
        this.localCam.scaleFtPerPx = Math.max(0.15, Math.min(6.0, this.localCam.scaleFtPerPx * factor));
        this.renderLocalFallback();
        if (this.civil) this.civil.positionOverlayMarkers();
      }
    },

    fitMapboxToLot() {
      if (!this.map || !S.parcel.ring || S.parcel.ring.length < 3) return;
      let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
      for (const [lng, lat] of S.parcel.ring) {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      try {
        this.map.fitBounds(
          [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          { padding: 80, maxZoom: 19.3, duration: 250 }
        );
      } catch {
        // Ignore non-finite bounds
      }
    },

    localLngLatToScreen(lng, lat, w, h) {
      const [eastFt, northFt] = S.math.lngLatToProjectFt([lng, lat], S.originLatLng);
      const sx = w * 0.5 + (eastFt - this.localCam.centerEastFt) / this.localCam.scaleFtPerPx;
      const sy = h * 0.5 - (northFt - this.localCam.centerNorthFt) / this.localCam.scaleFtPerPx;
      return [sx, sy];
    },

    localScreenToLngLat(sx, sy, w, h) {
      const eastFt = this.localCam.centerEastFt + (sx - w * 0.5) * this.localCam.scaleFtPerPx;
      const northFt = this.localCam.centerNorthFt - (sy - h * 0.5) * this.localCam.scaleFtPerPx;
      const [lng, lat] = S.math.projectFtToLngLat([eastFt, northFt], S.originLatLng);
      return { lng, lat };
    },

    projectToScreen(lngLat) {
      if (!Array.isArray(lngLat) || lngLat.length < 2) return null;
      if (!this.isLocalFallback && this.map) {
        const pt = this.map.project([lngLat[0], lngLat[1]]);
        return [pt.x, pt.y];
      }
      const rect = dom.viewportEl?.getBoundingClientRect?.();
      const w = Math.max(300, rect?.width || 900);
      const h = Math.max(300, rect?.height || 620);
      return this.localLngLatToScreen(lngLat[0], lngLat[1], w, h);
    },

    unprojectFromScreen(sx, sy) {
      if (!this.isLocalFallback && this.map) {
        const ll = this.map.unproject([sx, sy]);
        return [ll.lng, ll.lat];
      }
      const rect = dom.viewportEl?.getBoundingClientRect?.();
      const w = Math.max(300, rect?.width || 900);
      const h = Math.max(300, rect?.height || 620);
      const ll = this.localScreenToLngLat(sx, sy, w, h);
      return [ll.lng, ll.lat];
    },

    isLngLatInsideHouse(lngLat, extraPadFt = 0) {
      const mf = S.getEffectiveFootprint();
      if (!mf) return false;
      const [lx, ly] = S.math.lngLatToLocalFt(
        lngLat[0],
        lngLat[1],
        S.placement.lng,
        S.placement.lat,
        S.placement.rotationDeg,
        S.placement.mirrorX
      );
      for (const z of iterFootprintZones(mf)) {
        if (pointInRing2D(lx, ly, z.polygon)) return true;
      }
      const hw = (mf.width_ft || 42) * 0.5 + extraPadFt;
      const hd = (mf.depth_ft || 48) * 0.5 + extraPadFt;
      return Math.abs(lx) <= hw * 0.65 && Math.abs(ly) <= hd * 0.65;
    },

    hitTestParcelEdge(lngLat, maxDistPx = 14) {
      const verts = S.parcel.verticesFt || [];
      if (verts.length < 3) return -1;
      const screenPt = this.projectToScreen(lngLat);
      if (!screenPt) return -1;
      let bestIdx = -1;
      let bestDist = maxDistPx;
      for (let i = 0; i < verts.length; i++) {
        const aLL = S.math.projectFtToLngLat(verts[i], S.originLatLng);
        const bLL = S.math.projectFtToLngLat(verts[(i + 1) % verts.length], S.originLatLng);
        const aS = this.projectToScreen(aLL);
        const bS = this.projectToScreen(bLL);
        if (!aS || !bS) continue;
        const d = S.math.pointToSegDistFt(screenPt[0], screenPt[1], aS[0], aS[1], bS[0], bS[1]);
        if (d <= bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    },

    getPerEdgeSetbacksFt() {
      const verts = S.parcel.verticesFt || [];
      const n = verts.length;
      if (n < 3) return [];
      const roadIdx = ((S.road.edgeIndex % n) + n) % n;
      const rearIdx = n === 4 ? (roadIdx + 2) % 4 : (roadIdx + Math.floor(n / 2)) % n;
      const out = [];
      for (let i = 0; i < n; i++) {
        if (i === roadIdx) out.push(S.setbacks.frontFt);
        else if (i === rearIdx) out.push(S.setbacks.rearFt);
        else out.push(S.setbacks.sideFt);
      }
      return out;
    },

    buildFootprintGeoJSON() {
      const features = [];
      const handleFeatures = [];
      this.handleLngLat = null;
      const mf = S.getEffectiveFootprint();
      if (!mf) {
        return {
          footprintFC: { type: "FeatureCollection", features },
          handleFC: { type: "FeatureCollection", features: handleFeatures },
        };
      }

      const { lng, lat, rotationDeg, mirrorX } = S.placement;

      for (const z of iterFootprintZones(mf)) {
        const ring = z.polygon.map(([x, y]) => S.math.localFtToLngLat(x, y, lng, lat, rotationDeg, mirrorX));
        if (ring.length >= 3) {
          if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) {
            ring.push([ring[0][0], ring[0][1]]);
          }
          features.push({
            type: "Feature",
            properties: {
              feature_kind: "zone",
              zone_type: z.zone_type || "living",
              label: z.label || "",
            },
            geometry: { type: "Polygon", coordinates: [ring] },
          });
        }
      }

      for (const seg of iterFootprintWalls(mf)) {
        const p1 = S.math.localFtToLngLat(seg[0][0], seg[0][1], lng, lat, rotationDeg, mirrorX);
        const p2 = S.math.localFtToLngLat(seg[1][0], seg[1][1], lng, lat, rotationDeg, mirrorX);
        features.push({
          type: "Feature",
          properties: { feature_kind: "wall", is_exterior: true },
          geometry: { type: "LineString", coordinates: [p1, p2] },
        });
      }

      const wRound = Math.round(mf.width_ft || 0);
      const dRound = Math.round(mf.depth_ft || 0);
      if (S.hasActiveSite()) {
        features.push({
          type: "Feature",
          properties: {
            feature_kind: "house_label",
            label: `${S.houseName}\n${wRound}' × ${dRound}'`,
          },
          geometry: { type: "Point", coordinates: [lng, lat] },
        });

        const frontDist = (mf.depth_ft || 40) / 2 + 22;
        const edgePt = S.math.localFtToLngLat(0, -(mf.depth_ft || 40) / 2, lng, lat, rotationDeg, mirrorX);
        const handlePt = S.math.localFtToLngLat(0, -frontDist, lng, lat, rotationDeg, mirrorX);
        this.handleLngLat = handlePt;

        handleFeatures.push({
          type: "Feature",
          properties: { kind: "rot_stem" },
          geometry: { type: "LineString", coordinates: [edgePt, handlePt] },
        });
        handleFeatures.push({
          type: "Feature",
          properties: { kind: "rot_handle" },
          geometry: { type: "Point", coordinates: handlePt },
        });
      }

      return {
        footprintFC: { type: "FeatureCollection", features },
        handleFC: { type: "FeatureCollection", features: handleFeatures },
      };
    },

    computeAndBuildSetbacks() {
      const sbFeatures = [];
      const mf = S.getEffectiveFootprint();
      const vertsFt = S.parcel.verticesFt || [];
      if (!S.hasActiveSite() || !mf || vertsFt.length < 3) {
        S.clearances = { northFt: null, southFt: null, eastFt: null, westFt: null, breaches: [] };
        return {
          raysFC: { type: "FeatureCollection", features: sbFeatures },
          envelopeFt: [],
        };
      }

      const perEdgeReq = this.getPerEdgeSetbacksFt();
      const envelopeFt = computeInsetEnvelopeFt(vertsFt, perEdgeReq);

      const { lng, lat, rotationDeg, mirrorX } = S.placement;
      const housePtsProjectFt = [];
      for (const z of iterFootprintZones(mf)) {
        for (const [lx, ly] of z.polygon) {
          const ll = S.math.localFtToLngLat(lx, ly, lng, lat, rotationDeg, mirrorX);
          housePtsProjectFt.push(S.math.lngLatToProjectFt(ll, S.originLatLng));
        }
      }

      const breaches = [];
      const roadIdx = ((S.road.edgeIndex % vertsFt.length) + vertsFt.length) % vertsFt.length;
      const rearIdx =
        vertsFt.length === 4 ? (roadIdx + 2) % 4 : (roadIdx + Math.floor(vertsFt.length / 2)) % vertsFt.length;
      const insideLot = housePtsProjectFt.every(([px, py]) => S.math.pointInPoly2D(px, py, vertsFt));
      for (let i = 0; i < vertsFt.length; i++) {
        const a = vertsFt[i];
        const b = vertsFt[(i + 1) % vertsFt.length];
        const req = perEdgeReq[i] || 0;
        let minD = Infinity;
        for (const [px, py] of housePtsProjectFt) {
          const d = S.math.pointToSegDistFt(px, py, a[0], a[1], b[0], b[1]);
          if (d < minD) minD = d;
        }
        if (!insideLot || minD + 0.05 < req) {
          const kind = i === roadIdx ? "Front" : i === rearIdx ? "Rear" : "Side";
          breaches.push(`${kind} setback (${Math.max(0, Math.round(minD * 10) / 10)}' < ${req}')`);
        }
      }

      let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
      for (const [e, n] of housePtsProjectFt) {
        if (e < minE) minE = e;
        if (e > maxE) maxE = e;
        if (n < minN) minN = n;
        if (n > maxN) maxN = n;
      }

      const castRay = (ox, oy, dx, dy) => {
        let bestT = null;
        for (let i = 0; i < vertsFt.length; i++) {
          const [ax, ay] = vertsFt[i];
          const [bx, by] = vertsFt[(i + 1) % vertsFt.length];
          const sx = bx - ax;
          const sy = by - ay;
          const denom = dx * sy - dy * sx;
          if (Math.abs(denom) < 1e-9) continue;
          const t = ((ax - ox) * sy - (ay - oy) * sx) / denom;
          const u = ((ax - ox) * dy - (ay - oy) * dx) / denom;
          if (t >= -0.5 && u >= 0 && u <= 1) {
            if (bestT === null || t < bestT) bestT = t;
          }
        }
        return bestT;
      };

      const midE = 0.5 * (minE + maxE);
      const midN = 0.5 * (minN + maxN);
      const dirs = [
        { key: "northFt", tag: "N", ox: midE, oy: maxN, dx: 0, dy: 1 },
        { key: "southFt", tag: "S", ox: midE, oy: minN, dx: 0, dy: -1 },
        { key: "eastFt", tag: "E", ox: maxE, oy: midN, dx: 1, dy: 0 },
        { key: "westFt", tag: "W", ox: minE, oy: midN, dx: -1, dy: 0 },
      ];

      const clearances = { northFt: null, southFt: null, eastFt: null, westFt: null, breaches };
      const minReqAny = Math.min(S.setbacks.frontFt, S.setbacks.sideFt, S.setbacks.rearFt);
      for (const d of dirs) {
        const dist = castRay(d.ox, d.oy, d.dx, d.dy);
        if (dist !== null && dist >= 0) {
          const rounded = Math.round(dist * 10) / 10;
          clearances[d.key] = rounded;
          const pStart = S.math.projectFtToLngLat([d.ox, d.oy], S.originLatLng);
          const pEnd = S.math.projectFtToLngLat([d.ox + d.dx * dist, d.oy + d.dy * dist], S.originLatLng);
          const pMid = [(pStart[0] + pEnd[0]) * 0.5, (pStart[1] + pEnd[1]) * 0.5];
          const violation = rounded < minReqAny || breaches.length > 0;
          sbFeatures.push({
            type: "Feature",
            properties: { violation },
            geometry: { type: "LineString", coordinates: [pStart, pEnd] },
          });
          sbFeatures.push({
            type: "Feature",
            properties: { violation, label: `${d.tag}: ${Math.round(rounded)}'` },
            geometry: { type: "Point", coordinates: pMid },
          });
        }
      }
      S.clearances = clearances;

      return {
        raysFC: { type: "FeatureCollection", features: sbFeatures },
        envelopeFt,
      };
    },

    buildRoadAndEnvelopeGeoJSON(envelopeFt) {
      const roadFeatures = [];
      const verts = S.parcel.verticesFt || [];
      if (verts.length >= 3) {
        const idx = ((S.road.edgeIndex % verts.length) + verts.length) % verts.length;
        const a = verts[idx];
        const b = verts[(idx + 1) % verts.length];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        const ccw = signedArea(verts) >= 0;
        const nx = ccw ? dy / len : -dy / len;
        const ny = ccw ? -dx / len : dx / len;
        const rw = Math.max(12, S.road.widthFt || 20);
        const roadQuadFt = [
          a,
          b,
          [b[0] + nx * rw, b[1] + ny * rw],
          [a[0] + nx * rw, a[1] + ny * rw],
          a,
        ];
        roadFeatures.push({
          type: "Feature",
          properties: { kind: "road_band" },
          geometry: {
            type: "Polygon",
            coordinates: [roadQuadFt.map((pt) => S.math.projectFtToLngLat(pt, S.originLatLng))],
          },
        });
        roadFeatures.push({
          type: "Feature",
          properties: { kind: "road_edge" },
          geometry: {
            type: "LineString",
            coordinates: [
              S.math.projectFtToLngLat(a, S.originLatLng),
              S.math.projectFtToLngLat(b, S.originLatLng),
            ],
          },
        });
      }

      if (Array.isArray(envelopeFt) && envelopeFt.length >= 3) {
        const envLL = envelopeFt.map((pt) => S.math.projectFtToLngLat(pt, S.originLatLng));
        envLL.push([envLL[0][0], envLL[0][1]]);
        roadFeatures.push({
          type: "Feature",
          properties: { kind: "setback_envelope" },
          geometry: { type: "LineString", coordinates: envLL },
        });
      }

      return { type: "FeatureCollection", features: roadFeatures };
    },

    buildTopoGeoJSON() {
      const features = [];
      const contours = S.topo?.contours;
      if (Array.isArray(contours)) {
        for (const c of contours) {
          if (Array.isArray(c?.points_ft) && c.points_ft.length >= 2) {
            features.push({
              type: "Feature",
              properties: {
                major: Boolean(c.major),
                ele: `${Math.round(Number(c.elevation_ft) || 0)}'`,
              },
              geometry: {
                type: "LineString",
                coordinates: c.points_ft.map((pt) => S.math.projectFtToLngLat(pt, S.originLatLng)),
              },
            });
          }
        }
      }
      return { type: "FeatureCollection", features };
    },

    enableLocalFallback() {
      this.isLocalFallback = true;
      if (dom.localCanvasEl) dom.localCanvasEl.classList.remove("hidden");
      if (dom.mapboxContainerEl) dom.mapboxContainerEl.classList.add("hidden");
      this.resizeLocalCanvas();
      this.refreshAllLayers();
    },

    resizeLocalCanvas() {
      const cvs = dom.localCanvasEl;
      const vp = dom.viewportEl;
      if (!cvs || !vp) return;
      const rect = vp.getBoundingClientRect();
      const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
      const w = Math.max(320, rect.width || 900);
      const h = Math.max(300, rect.height || 620);
      cvs.width = Math.round(w * dpr);
      cvs.height = Math.round(h * dpr);
      cvs.style.width = `${w}px`;
      cvs.style.height = `${h}px`;
      this.renderLocalFallback();
      if (this.civil) this.civil.positionOverlayMarkers();
    },

    bindResizeObserver() {
      if (typeof ResizeObserver !== "undefined" && dom.viewportEl) {
        const ro = new ResizeObserver(() => {
          if (destroyed) return;
          if (this.isLocalFallback) this.resizeLocalCanvas();
          else if (this.map) {
            this.map.resize();
            if (this.civil) this.civil.positionOverlayMarkers();
          }
        });
        ro.observe(dom.viewportEl);
        cleanups.push(() => ro.disconnect());
      }
    },

    bindLocalCanvasInteractions() {
      const cvs = dom.localCanvasEl;
      if (!cvs) return;

      const getLocalPoint = (clientX, clientY) => {
        const rect = cvs.getBoundingClientRect();
        const w = Math.max(300, rect.width || 900);
        const h = Math.max(300, rect.height || 620);
        const sx = clientX - rect.left;
        const sy = clientY - rect.top;
        const ll = this.localScreenToLngLat(sx, sy, w, h);
        return { sx, sy, w, h, rect, lngLat: [ll.lng, ll.lat] };
      };

      const onPointerDown = (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        const pt = getLocalPoint(e.clientX, e.clientY);

        if (S.toolMode === "draw_power" && this.civil) {
          this.civil.addPowerDrawPoint(pt.lngLat);
          return;
        }

        if (S.toolMode === "pick_road") {
          const edgeIdx = this.hitTestParcelEdge(pt.lngLat, 40);
          if (edgeIdx >= 0) {
            S.setRoad({ edgeIndex: edgeIdx });
            S.setToolMode("pan");
          }
          return;
        }

        if (S.toolMode === "edit_driveway" && this.civil) {
          if (this.civil.tryInsertDrivewayBendAt(pt.lngLat, 16)) {
            return;
          }
        }

        if (this.handleLngLat) {
          const [hx, hy] = this.localLngLatToScreen(this.handleLngLat[0], this.handleLngLat[1], pt.w, pt.h);
          if (Math.hypot(pt.sx - hx, pt.sy - hy) <= 22) {
            this.localDrag = { mode: "rotate" };
            cvs.setPointerCapture?.(e.pointerId);
            return;
          }
        }

        if (this.isLngLatInsideHouse(pt.lngLat, 4)) {
          this.localDrag = {
            mode: "house",
            startX: e.clientX,
            startY: e.clientY,
            startLng: S.placement.lng,
            startLat: S.placement.lat,
          };
          cvs.setPointerCapture?.(e.pointerId);
          return;
        }

        const hitEdge = this.hitTestParcelEdge(pt.lngLat, 10);
        if (hitEdge >= 0) {
          this.localDrag = {
            mode: "maybe_edge_or_pan",
            edgeIdx: hitEdge,
            startX: e.clientX,
            startY: e.clientY,
            lastX: e.clientX,
            lastY: e.clientY,
            moved: false,
          };
          cvs.setPointerCapture?.(e.pointerId);
          return;
        }

        this.localDrag = {
          mode: "pan",
          lastX: e.clientX,
          lastY: e.clientY,
        };
        cvs.setPointerCapture?.(e.pointerId);
      };

      const onPointerMove = (e) => {
        if (!this.localDrag) return;
        const pt = getLocalPoint(e.clientX, e.clientY);

        if (this.localDrag.mode === "rotate") {
          const [eastFt, northFt] = S.math.lngLatToEastNorthFt(
            pt.lngLat[0],
            pt.lngLat[1],
            S.placement.lng,
            S.placement.lat
          );
          const deg = (Math.atan2(eastFt, northFt) * 180) / Math.PI + 180;
          S.placement.rotationDeg = ((Math.round(deg) % 360) + 360) % 360;
          this.refreshAllLayers();
          S.emit("ui:changed");
          return;
        }

        if (this.localDrag.mode === "house") {
          const dxFt = (e.clientX - this.localDrag.startX) * this.localCam.scaleFtPerPx;
          const dyFt = -(e.clientY - this.localDrag.startY) * this.localCam.scaleFtPerPx;
          S.placement.lng = this.localDrag.startLng + dxFt / S.math.ftPerDegLng(S.originLatLng[0]);
          S.placement.lat = this.localDrag.startLat + dyFt / S.math.FT_PER_DEG_LAT;
          this.refreshAllLayers();
          S.emit("ui:changed");
          return;
        }

        if (this.localDrag.mode === "maybe_edge_or_pan") {
          if (Math.hypot(e.clientX - this.localDrag.startX, e.clientY - this.localDrag.startY) > 5) {
            this.localDrag.moved = true;
          }
          if (!this.localDrag.moved) return;
        }

        if (this.localDrag.mode === "pan" || this.localDrag.mode === "maybe_edge_or_pan") {
          this.localCam.centerEastFt -= (e.clientX - this.localDrag.lastX) * this.localCam.scaleFtPerPx;
          this.localCam.centerNorthFt += (e.clientY - this.localDrag.lastY) * this.localCam.scaleFtPerPx;
          this.localDrag.lastX = e.clientX;
          this.localDrag.lastY = e.clientY;
          this.renderLocalFallback();
          if (this.civil) this.civil.positionOverlayMarkers();
        }
      };

      const onPointerUp = () => {
        if (this.localDrag && this.localDrag.mode === "maybe_edge_or_pan" && !this.localDrag.moved) {
          S.setRoad({ edgeIndex: this.localDrag.edgeIdx });
        }
        this.localDrag = null;
      };

      const onDblClick = () => {
        if (S.toolMode === "draw_power" && this.civil) {
          this.civil.finishPowerDraw();
        }
      };

      const onWheel = (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 1.12 : 0.89;
        this.localCam.scaleFtPerPx = Math.min(6.0, Math.max(0.15, this.localCam.scaleFtPerPx * factor));
        this.renderLocalFallback();
        if (this.civil) this.civil.positionOverlayMarkers();
      };

      cvs.addEventListener("pointerdown", onPointerDown);
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      cvs.addEventListener("dblclick", onDblClick);
      cvs.addEventListener("wheel", onWheel, { passive: false });

      cleanups.push(() => {
        cvs.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        cvs.removeEventListener("dblclick", onDblClick);
        cvs.removeEventListener("wheel", onWheel);
      });
    },

    async mountMapbox() {
      if (!dom.mapboxContainerEl) {
        this.enableLocalFallback();
        return;
      }
      if (this.map && this.mapLoaded) {
        this.isLocalFallback = false;
        dom.localCanvasEl?.classList.add("hidden");
        dom.mapboxContainerEl.classList.remove("hidden");
        this.map.resize();
        this.refreshAllLayers();
        return;
      }
      if (this.map && !this.mapLoaded) {
        try {
          this.map.remove();
        } catch {
          // ignore
        }
        this.map = null;
      }

      const fallbackToCadWithNotice = () => {
        if (destroyed) return;
        if (this._loadTimer) {
          clearTimeout(this._loadTimer);
          this._loadTimer = null;
        }
        if (this.map) {
          try {
            this.map.remove();
          } catch {
            // ignore
          }
          this.map = null;
        }
        this.mapLoaded = false;
        S.mapFallbackNotice = "Satellite imagery is unavailable right now — showing the engineering CAD grid.";
        S.viewMode = "cad";
        this.enableLocalFallback();
        S.emit("ui:changed");
      };

      let mapboxgl;
      try {
        mapboxgl = await loadMapboxGlFromCdn();
      } catch {
        fallbackToCadWithNotice();
        return;
      }
      if (destroyed) return;

      this.isLocalFallback = false;
      dom.localCanvasEl?.classList.add("hidden");
      dom.mapboxContainerEl.classList.remove("hidden");

      try {
        mapboxgl.accessToken = S.config.mapboxToken;
        this.map = new mapboxgl.Map({
          container: dom.mapboxContainerEl,
          style: "mapbox://styles/mapbox/satellite-streets-v12",
          center: [S.placement.lng, S.placement.lat],
          zoom: 18.2,
          pitch: 0,
          bearing: 0,
          antialias: true,
        });
      } catch {
        this.map = null;
        fallbackToCadWithNotice();
        return;
      }

      if (this._loadTimer) clearTimeout(this._loadTimer);
      this._loadTimer = setTimeout(() => {
        this._loadTimer = null;
        if (!destroyed && !this.mapLoaded && !this.isLocalFallback) {
          fallbackToCadWithNotice();
        }
      }, 6000);
      cleanups.push(() => {
        if (this._loadTimer) {
          clearTimeout(this._loadTimer);
          this._loadTimer = null;
        }
      });

      this.map.on("error", (e) => {
        const status = Number(e?.error?.status ?? e?.status ?? 0);
        const msg = String(e?.error?.message || e?.message || "").toLowerCase();
        const authFail =
          status === 401 ||
          status === 403 ||
          msg.includes("access token") ||
          msg.includes("unauthorized") ||
          msg.includes("forbidden") ||
          msg.includes("not authorized");
        const preLoadFail =
          !this.mapLoaded &&
          (status >= 400 || msg.includes("failed to fetch") || msg.includes("style") || !e?.sourceId);
        if (authFail || preLoadFail) {
          fallbackToCadWithNotice();
        }
      });

      this.map.on("load", () => {
        if (destroyed || !this.map) return;
        if (this._loadTimer) {
          clearTimeout(this._loadTimer);
          this._loadTimer = null;
        }
        this.mapLoaded = true;
        S.mapFallbackNotice = null;
        this.setupMapboxLayers();
        this.fitMapboxToLot();
        this.refreshAllLayers();
      });

      this.map.on("move", () => {
        if (!this.isLocalFallback && this.civil) {
          this.civil.positionOverlayMarkers();
        }
      });

      this.bindMapboxInteractions();
    },

    setupMapboxLayers() {
      const m = this.map;
      if (!m) return;
      const emptyFC = { type: "FeatureCollection", features: [] };

      m.addSource("intent-topo-src", { type: "geojson", data: emptyFC });
      m.addLayer({
        id: "intent-topo-line",
        type: "line",
        source: "intent-topo-src",
        paint: {
          "line-color": ["case", ["get", "major"], "#e8c468", "#ffe4a8"],
          "line-width": ["case", ["get", "major"], 1.8, 1.0],
          "line-opacity": ["case", ["get", "major"], 0.75, 0.42],
        },
      });

      m.addSource("intent-parcel-src", { type: "geojson", data: emptyFC });
      m.addLayer({
        id: "intent-parcel-fill",
        type: "fill",
        source: "intent-parcel-src",
        paint: { "fill-color": "#5cc8ff", "fill-opacity": 0.08 },
      });
      m.addLayer({
        id: "intent-parcel-line",
        type: "line",
        source: "intent-parcel-src",
        paint: { "line-color": "#5cc8ff", "line-width": 2.4, "line-dasharray": [3, 2] },
      });

      m.addSource("intent-road-env-src", { type: "geojson", data: emptyFC });
      m.addLayer({
        id: "intent-road-band",
        type: "fill",
        source: "intent-road-env-src",
        filter: ["==", ["get", "kind"], "road_band"],
        paint: { "fill-color": "#94a3b8", "fill-opacity": 0.28 },
      });
      m.addLayer({
        id: "intent-road-edge",
        type: "line",
        source: "intent-road-env-src",
        filter: ["==", ["get", "kind"], "road_edge"],
        paint: { "line-color": "#facc15", "line-width": 4.0 },
      });
      m.addLayer({
        id: "intent-setback-env",
        type: "line",
        source: "intent-road-env-src",
        filter: ["==", ["get", "kind"], "setback_envelope"],
        paint: { "line-color": "#fbbf24", "line-width": 1.5, "line-dasharray": [4, 3], "line-opacity": 0.85 },
      });

      if (this.civil) this.civil.mountMapboxLayers(m);

      m.addSource("intent-setback-rays-src", { type: "geojson", data: emptyFC });
      m.addLayer({
        id: "intent-setback-rays",
        type: "line",
        source: "intent-setback-rays-src",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: {
          "line-color": ["case", ["get", "violation"], "#ef6461", "#38bdf8"],
          "line-width": 1.6,
          "line-dasharray": [2, 2],
        },
      });

      m.addSource("intent-footprint-src", { type: "geojson", data: emptyFC });
      m.addLayer({
        id: "intent-footprint-fill",
        type: "fill",
        source: "intent-footprint-src",
        filter: ["==", ["get", "feature_kind"], "zone"],
        paint: {
          "fill-color": [
            "match",
            ["get", "zone_type"],
            "garage",
            ZONE_COLORS.garage,
            "porch",
            ZONE_COLORS.porch,
            ZONE_COLORS.living,
          ],
          "fill-opacity": 0.86,
        },
      });
      m.addLayer({
        id: "intent-footprint-walls",
        type: "line",
        source: "intent-footprint-src",
        filter: ["==", ["get", "feature_kind"], "wall"],
        paint: { "line-color": "#18130a", "line-width": 2.2 },
      });

      m.addSource("intent-handles-src", { type: "geojson", data: emptyFC });
      m.addLayer({
        id: "intent-rot-stem",
        type: "line",
        source: "intent-handles-src",
        filter: ["==", ["get", "kind"], "rot_stem"],
        paint: { "line-color": "#f5b458", "line-width": 2.5 },
      });
      m.addLayer({
        id: "intent-rot-handle",
        type: "circle",
        source: "intent-handles-src",
        filter: ["==", ["get", "kind"], "rot_handle"],
        paint: {
          "circle-radius": 8.5,
          "circle-color": "#f5b458",
          "circle-stroke-color": "#0b0e14",
          "circle-stroke-width": 2,
        },
      });
    },

    bindMapboxInteractions() {
      const m = this.map;
      if (!m) return;
      let dragState = null;

      m.on("mousedown", (e) => {
        const ll = [e.lngLat.lng, e.lngLat.lat];
        if (S.toolMode === "draw_power" && this.civil) {
          this.civil.addPowerDrawPoint(ll);
          return;
        }
        if (S.toolMode === "pick_road") {
          const idx = this.hitTestParcelEdge(ll, 40);
          if (idx >= 0) {
            S.setRoad({ edgeIndex: idx });
            S.setToolMode("pan");
          }
          return;
        }
        if (this.handleLngLat) {
          const hp = m.project(this.handleLngLat);
          if (Math.hypot(e.point.x - hp.x, e.point.y - hp.y) <= 22) {
            e.preventDefault();
            m.dragPan.disable();
            dragState = { mode: "rotate" };
            return;
          }
        }
        if (this.isLngLatInsideHouse(ll, 3)) {
          e.preventDefault();
          m.dragPan.disable();
          dragState = {
            mode: "house",
            dLng: S.placement.lng - ll[0],
            dLat: S.placement.lat - ll[1],
          };
        }
      });

      m.on("mousemove", (e) => {
        if (!dragState) return;
        const ll = [e.lngLat.lng, e.lngLat.lat];
        if (dragState.mode === "rotate") {
          const [eastFt, northFt] = S.math.lngLatToEastNorthFt(ll[0], ll[1], S.placement.lng, S.placement.lat);
          const deg = (Math.atan2(eastFt, northFt) * 180) / Math.PI + 180;
          S.placement.rotationDeg = ((Math.round(deg) % 360) + 360) % 360;
          this.refreshAllLayers();
          S.emit("ui:changed");
        } else if (dragState.mode === "house") {
          S.placement.lng = ll[0] + dragState.dLng;
          S.placement.lat = ll[1] + dragState.dLat;
          this.refreshAllLayers();
          S.emit("ui:changed");
        }
      });

      const endDrag = () => {
        if (dragState) {
          dragState = null;
          m.dragPan.enable();
        }
      };
      m.on("mouseup", endDrag);

      m.on("click", (e) => {
        const ll = [e.lngLat.lng, e.lngLat.lat];
        if (S.toolMode === "edit_driveway" && this.civil) {
          if (this.civil.tryInsertDrivewayBendAt(ll, 16)) return;
        }
        if (!this.isLngLatInsideHouse(ll, 4)) {
          const hitEdge = this.hitTestParcelEdge(ll, 11);
          if (hitEdge >= 0) {
            S.setRoad({ edgeIndex: hitEdge });
          }
        }
      });

      m.on("dblclick", (e) => {
        if (S.toolMode === "draw_power" && this.civil) {
          e.preventDefault();
          this.civil.finishPowerDraw();
        }
      });
    },

    refreshAllLayers() {
      if (this.civil) {
        this.civil.recalculateCivilGeometry();
      }
      const { raysFC, envelopeFt } = this.computeAndBuildSetbacks();
      const { footprintFC, handleFC } = this.buildFootprintGeoJSON();
      const roadEnvFC = this.buildRoadAndEnvelopeGeoJSON(envelopeFt);
      const topoFC = this.buildTopoGeoJSON();

      if (!this.isLocalFallback && this.map && this.mapLoaded) {
        const parcelFC = {
          type: "FeatureCollection",
          features: S.hasActiveSite()
            ? [
                {
                  type: "Feature",
                  properties: {},
                  geometry: { type: "Polygon", coordinates: [S.parcel.ring] },
                },
              ]
            : [],
        };
        this.map.getSource("intent-topo-src")?.setData(topoFC);
        this.map.getSource("intent-parcel-src")?.setData(parcelFC);
        this.map.getSource("intent-road-env-src")?.setData(roadEnvFC);
        this.map.getSource("intent-setback-rays-src")?.setData(raysFC);
        this.map.getSource("intent-footprint-src")?.setData(footprintFC);
        this.map.getSource("intent-handles-src")?.setData(handleFC);
        if (this.civil) this.civil.refreshMapboxLayers(this.map);
      } else {
        this.renderLocalFallback(envelopeFt, raysFC, footprintFC, handleFC);
      }

      if (this.civil) {
        this.civil.syncOverlayMarkers();
      }
      S.emit("ui:changed");
    },

    renderLocalFallback(preEnvelopeFt, preRaysFC, preFootprintFC, preHandleFC) {
      const cvs = dom.localCanvasEl;
      if (!cvs || !this.isLocalFallback) return;
      const ctx = cvs.getContext("2d");
      if (!ctx) return;
      const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
      const w = cvs.width / dpr;
      const h = cvs.height / dpr;

      const { raysFC, envelopeFt } =
        preEnvelopeFt !== undefined && preRaysFC !== undefined
          ? { envelopeFt: preEnvelopeFt, raysFC: preRaysFC }
          : this.computeAndBuildSetbacks();
      const { footprintFC, handleFC } =
        preFootprintFC !== undefined && preHandleFC !== undefined
          ? { footprintFC: preFootprintFC, handleFC: preHandleFC }
          : this.buildFootprintGeoJSON();

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = "#0e151f";
      ctx.fillRect(0, 0, w, h);

      const toScreen = (lng, lat) => this.localLngLatToScreen(lng, lat, w, h);
      const toScreenFt = (ptFt) => {
        const [lng, lat] = S.math.projectFtToLngLat(ptFt, S.originLatLng);
        return toScreen(lng, lat);
      };

      const stepFt = this.localCam.scaleFtPerPx > 1.8 ? 50 : 25;
      const stepPx = stepFt / this.localCam.scaleFtPerPx;
      if (stepPx >= 12) {
        ctx.strokeStyle = "rgba(90, 125, 165, 0.14)";
        ctx.lineWidth = 1;
        const [origX, origY] = toScreenFt([0, 0]);
        const startX = ((origX % stepPx) + stepPx) % stepPx;
        const startY = ((origY % stepPx) + stepPx) % stepPx;
        for (let x = startX; x < w; x += stepPx) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = startY; y < h; y += stepPx) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
      }

      const contours = S.topo?.contours;
      if (this.showContours && Array.isArray(contours)) {
        for (const c of contours) {
          if (!Array.isArray(c?.points_ft) || c.points_ft.length < 2) continue;
          ctx.beginPath();
          c.points_ft.forEach((pt, idx) => {
            const [sx, sy] = toScreenFt(pt);
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.strokeStyle = c.major ? "rgba(232, 196, 104, 0.36)" : "rgba(232, 196, 104, 0.17)";
          ctx.lineWidth = c.major ? 1.5 : 0.9;
          ctx.stroke();
          if (c.major && c.points_ft.length >= 3) {
            const mid = c.points_ft[Math.floor(c.points_ft.length / 2)];
            const [mx, my] = toScreenFt(mid);
            ctx.font = "600 9.5px sans-serif";
            ctx.fillStyle = "rgba(232, 196, 104, 0.72)";
            ctx.textAlign = "center";
            ctx.fillText(`${Math.round(Number(c.elevation_ft) || 0)}'`, mx, my - 3);
          }
        }
      }

      const verts = S.parcel.verticesFt || [];
      if (verts.length >= 3) {
        const idx = ((S.road.edgeIndex % verts.length) + verts.length) % verts.length;
        const a = verts[idx];
        const b = verts[(idx + 1) % verts.length];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        const ccw = signedArea(verts) >= 0;
        const nx = ccw ? dy / len : -dy / len;
        const ny = ccw ? -dx / len : dx / len;
        const rw = Math.max(12, S.road.widthFt || 20);
        const rPts = [
          a,
          b,
          [b[0] + nx * rw, b[1] + ny * rw],
          [a[0] + nx * rw, a[1] + ny * rw],
        ].map(toScreenFt);

        ctx.beginPath();
        rPts.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)));
        ctx.closePath();
        ctx.fillStyle =
          S.road.surface === "concrete"
            ? "rgba(203, 213, 225, 0.22)"
            : S.road.surface === "gravel"
            ? "rgba(180, 160, 120, 0.22)"
            : "rgba(100, 116, 139, 0.30)";
        ctx.fill();
        ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
        ctx.lineWidth = 1;
        ctx.stroke();

        const c1 = toScreenFt([a[0] + nx * rw * 0.5, a[1] + ny * rw * 0.5]);
        const c2 = toScreenFt([b[0] + nx * rw * 0.5, b[1] + ny * rw * 0.5]);
        ctx.beginPath();
        ctx.moveTo(c1[0], c1[1]);
        ctx.lineTo(c2[0], c2[1]);
        ctx.strokeStyle = "rgba(250, 204, 21, 0.6)";
        ctx.lineWidth = 1.3;
        ctx.setLineDash([8, 6]);
        ctx.stroke();
        ctx.setLineDash([]);

        const rMidX = 0.5 * (c1[0] + c2[0]);
        const rMidY = 0.5 * (c1[1] + c2[1]);
        const roadTitle = S.road.label
          ? `${S.road.label} (${S.road.surface.toUpperCase()})`
          : `ROAD — EDGE ${idx + 1} (${S.road.surface.toUpperCase()})`;
        ctx.font = "bold 10.5px sans-serif";
        const tw = ctx.measureText(roadTitle).width + 14;
        ctx.fillStyle = "rgba(15, 20, 28, 0.92)";
        ctx.fillRect(rMidX - tw * 0.5, rMidY - 9, tw, 18);
        ctx.strokeStyle = "rgba(250, 204, 21, 0.75)";
        ctx.lineWidth = 1;
        ctx.strokeRect(rMidX - tw * 0.5, rMidY - 9, tw, 18);
        ctx.fillStyle = "#fde047";
        ctx.textAlign = "center";
        ctx.fillText(roadTitle, rMidX, rMidY + 3.5);
      }

      const ring = S.parcel.ring || [];
      if (ring.length >= 3) {
        ctx.beginPath();
        ring.forEach(([lng, lat], idx) => {
          const [sx, sy] = toScreen(lng, lat);
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.fillStyle = "rgba(77, 168, 218, 0.08)";
        ctx.fill();
        ctx.strokeStyle = "#5cc8ff";
        ctx.lineWidth = 2.1;
        ctx.setLineDash([7, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (verts.length >= 3) {
          const rIdx = ((S.road.edgeIndex % verts.length) + verts.length) % verts.length;
          const pA = toScreenFt(verts[rIdx]);
          const pB = toScreenFt(verts[(rIdx + 1) % verts.length]);
          ctx.beginPath();
          ctx.moveTo(pA[0], pA[1]);
          ctx.lineTo(pB[0], pB[1]);
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 3.5;
          ctx.stroke();

          const edges = S.getParcelEdgesSummary();
          ctx.font = "600 10px sans-serif";
          ctx.textAlign = "center";
          edges.forEach((ed, i) => {
            const eA = toScreenFt(verts[i]);
            const eB = toScreenFt(verts[(i + 1) % verts.length]);
            const mx = 0.5 * (eA[0] + eB[0]);
            const my = 0.5 * (eA[1] + eB[1]);
            const txt = `E${i + 1}: ${ed.lengthFt}'`;
            const wTxt = ctx.measureText(txt).width + 8;
            ctx.fillStyle = i === rIdx ? "rgba(66, 52, 10, 0.92)" : "rgba(11, 17, 25, 0.85)";
            ctx.fillRect(mx - wTxt * 0.5, my - 7, wTxt, 14);
            ctx.fillStyle = i === rIdx ? "#fde047" : "#93c5fd";
            ctx.fillText(txt, mx, my + 3.5);
          });
        }
      }

      if (Array.isArray(envelopeFt) && envelopeFt.length >= 3) {
        ctx.beginPath();
        envelopeFt.forEach((pt, idx) => {
          const [sx, sy] = toScreenFt(pt);
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.closePath();
        ctx.strokeStyle = S.clearances.breaches.length > 0 ? "rgba(239, 100, 97, 0.9)" : "rgba(251, 191, 36, 0.65)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (this.civil) {
        this.civil.renderOnCanvas2D(ctx, toScreen, this.localCam.scaleFtPerPx);
      }

      for (const rf of raysFC.features) {
        if (rf.geometry.type === "LineString") {
          const [p1, p2] = rf.geometry.coordinates;
          const [x1, y1] = toScreen(p1[0], p1[1]);
          const [x2, y2] = toScreen(p2[0], p2[1]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = rf.properties.violation ? "rgba(239, 100, 97, 0.85)" : "rgba(56, 189, 248, 0.55)";
          ctx.lineWidth = 1.3;
          ctx.setLineDash([3, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (rf.geometry.type === "Point" && rf.properties.label) {
          const [px, py] = toScreen(rf.geometry.coordinates[0], rf.geometry.coordinates[1]);
          ctx.font = "bold 9.5px sans-serif";
          const tw = ctx.measureText(rf.properties.label).width + 8;
          ctx.fillStyle = "rgba(10, 15, 22, 0.88)";
          ctx.fillRect(px - tw * 0.5, py - 7, tw, 14);
          ctx.fillStyle = rf.properties.violation ? "#fca5a5" : "#bae6fd";
          ctx.textAlign = "center";
          ctx.fillText(rf.properties.label, px, py + 3);
        }
      }

      for (const f of footprintFC.features) {
        if (f.properties.feature_kind === "zone") {
          ctx.beginPath();
          f.geometry.coordinates[0].forEach(([lng, lat], idx) => {
            const [sx, sy] = toScreen(lng, lat);
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.fillStyle =
            f.properties.zone_type === "garage"
              ? "rgba(90, 125, 159, 0.86)"
              : f.properties.zone_type === "porch"
              ? "rgba(74, 222, 128, 0.76)"
              : "rgba(232, 196, 104, 0.90)";
          ctx.fill();
          ctx.strokeStyle = "#1c150a";
          ctx.lineWidth = 1.8;
          ctx.stroke();
        } else if (f.properties.feature_kind === "house_label") {
          const [hx, hy] = toScreen(f.geometry.coordinates[0], f.geometry.coordinates[1]);
          const lines = String(f.properties.label || "").split("\n");
          ctx.font = "bold 10.5px sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "#141008";
          lines.forEach((ln, idx) => {
            ctx.fillText(ln, hx, hy + (idx - (lines.length - 1) * 0.5) * 12 + 3);
          });
        }
      }

      for (const hf of handleFC.features) {
        if (hf.properties.kind === "rot_stem") {
          const [p1, p2] = hf.geometry.coordinates;
          const [x1, y1] = toScreen(p1[0], p1[1]);
          const [x2, y2] = toScreen(p2[0], p2[1]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = "#f5b458";
          ctx.lineWidth = 2.4;
          ctx.stroke();
        } else if (hf.properties.kind === "rot_handle") {
          const [hx, hy] = toScreen(hf.geometry.coordinates[0], hf.geometry.coordinates[1]);
          ctx.beginPath();
          ctx.arc(hx, hy, 15, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(245, 180, 88, 0.22)";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(hx, hy, 8.5, 0, Math.PI * 2);
          ctx.fillStyle = "#f5b458";
          ctx.fill();
          ctx.strokeStyle = "#0b0e14";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      const compassX = w - 34;
      const compassY = 38;
      ctx.beginPath();
      ctx.arc(compassX, compassY, 17, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(13, 18, 26, 0.88)";
      ctx.fill();
      ctx.strokeStyle = "rgba(218, 165, 32, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(compassX, compassY - 10);
      ctx.lineTo(compassX - 4.5, compassY + 5);
      ctx.lineTo(compassX, compassY + 2);
      ctx.lineTo(compassX + 4.5, compassY + 5);
      ctx.closePath();
      ctx.fillStyle = "#f5b458";
      ctx.fill();
      ctx.font = "bold 8.5px sans-serif";
      ctx.fillStyle = "#fde68a";
      ctx.textAlign = "center";
      ctx.fillText("N", compassX, compassY + 14);

      ctx.restore();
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
      if (this.map) {
        try {
          this.map.remove();
        } catch {
          // ignore
        }
        this.map = null;
      }
      this.mapLoaded = false;
    },
  };

  return siteMap;
}
