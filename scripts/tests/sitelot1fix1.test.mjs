// ORDER sitelot1fix1 (27 December 2026) — road band geometry check (turn tests replaced in sitelot1fix3):
//  (c) The band of the road lies on the road edge of the lot: the same line, the same angle, flush at both ends.

import * as RealReact from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, ok, run } from '../test-support/runner.mjs'
import { BubbleCanvasEditor } from '@/components/canvas/bubbles/BubbleCanvasEditor'
import { seedMichaelStarter } from '@/lib/concept-bubbles/model'

const CAMPFIRE_PARCEL_VERTS = [
  [56.47, -33.35],
  [60.11, 34.48],
  [-59.67, 32.66],
  [-56.82, -35.17],
]

function makeCampfireBootstrap(roadEdgeIndex = 0) {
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
        road_edge_index: roadEdgeIndex,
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
        road_edge_index: roadEdgeIndex,
        source: 'realie',
        vertices_ft: structuredClone(CAMPFIRE_PARCEL_VERTS),
      },
      road: {
        mode: 'parcel_edge',
        edge_index: roadEdgeIndex,
        surface: 'asphalt',
        width_ft: 24,
        label: 'PUBLIC ROAD / R.O.W.',
        centerline_ft: [
          structuredClone(CAMPFIRE_PARCEL_VERTS[roadEdgeIndex]),
          structuredClone(CAMPFIRE_PARCEL_VERTS[(roadEdgeIndex + 1) % 4]),
        ],
      },
      setbacks: {
        front_ft: 25,
        side_ft: 15,
        rear_ft: 25,
        septic_ft: 5,
        source: 'assumption',
      },
      house: {
        east_ft: 0,
        north_ft: 0,
        rotation_deg: 0,
      },
    },
  }
}

function parseSvgPointsToBubbleFt(pointsAttr) {
  return pointsAttr
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((pair) => {
      const [sx, sy] = pair.split(',').map(Number)
      return [sx, -sy]
    })
}

test('sitelot1fix1 (c): the band of the road shares the exact endpoints and angle of the lot road edge, moved outward by band width only', () => {
  const doc = seedMichaelStarter()

  function signedAreaFt(poly) {
    let area2 = 0
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i]
      const b = poly[(i + 1) % poly.length]
      area2 += a[0] * b[1] - b[0] * a[1]
    }
    return area2 * 0.5
  }

  for (const rotationDeg of [0, 33.5]) {
    for (const edgeIdx of [0, 1, 2, 3]) {
      const boot = makeCampfireBootstrap(edgeIdx)
      boot.site_plan.house.rotation_deg = rotationDeg
      const roadWidthFt = boot.site_plan.road.width_ft
      const html = renderToStaticMarkup(
        RealReact.createElement(BubbleCanvasEditor, {
          doc,
          activeStorey: 'L1',
          splitStoreys: false,
          siteBootstrap: boot,
          refusals: [],
          onChangeStorey: () => {},
          onToggleTwoStoreys: () => {},
          onUpdateDoc: () => {},
        }),
      )

      const parcelMatch = html.match(/data-testid="lot-parcel-polygon"[^>]*points="([^"]+)"/)
      const bandMatch = html.match(/data-testid="lot-road-band"[^>]*points="([^"]+)"/)
      const edgeMatch = html.match(
        /data-testid="lot-road-edge"[^>]*x1="([^"]+)"[^>]*y1="([^"]+)"[^>]*x2="([^"]+)"[^>]*y2="([^"]+)"/,
      )
      ok(
        Boolean(parcelMatch && bandMatch && edgeMatch),
        `rot=${rotationDeg} edge=${edgeIdx}: rendered parcel, road band, and road edge`,
      )

      const parcelPts = parseSvgPointsToBubbleFt(parcelMatch[1])
      const bandPts = parseSvgPointsToBubbleFt(bandMatch[1])
      const lineA = [Number(edgeMatch[1]), -Number(edgeMatch[2])]
      const lineB = [Number(edgeMatch[3]), -Number(edgeMatch[4])]

      const lotEdgeA = parcelPts[edgeIdx]
      const lotEdgeB = parcelPts[(edgeIdx + 1) % 4]

      // 1. Exact same endpoints on the lot edge: [bandPts[0], bandPts[1]] and road highlight line equal [lotEdgeA, lotEdgeB]
      ok(
        Math.hypot(bandPts[0][0] - lotEdgeA[0], bandPts[0][1] - lotEdgeA[1]) < 1e-6 &&
          Math.hypot(bandPts[1][0] - lotEdgeB[0], bandPts[1][1] - lotEdgeB[1]) < 1e-6 &&
          Math.hypot(lineA[0] - lotEdgeA[0], lineA[1] - lotEdgeA[1]) < 1e-6 &&
          Math.hypot(lineB[0] - lotEdgeB[0], lineB[1] - lotEdgeB[1]) < 1e-6,
        `rot=${rotationDeg} edge=${edgeIdx}: road band inner edge shares exact endpoints with lot road edge`,
      )

      // 2. Exact same angle and length (never longer than the road edge at either end)
      const rdx = lotEdgeB[0] - lotEdgeA[0]
      const rdy = lotEdgeB[1] - lotEdgeA[1]
      const edgeLen = Math.hypot(rdx, rdy)
      const odx = bandPts[2][0] - bandPts[3][0]
      const ody = bandPts[2][1] - bandPts[3][1]
      const outerLen = Math.hypot(odx, ody)
      const roadAngleDeg = (Math.atan2(rdy, rdx) * 180) / Math.PI
      const outerAngleDeg = (Math.atan2(ody, odx) * 180) / Math.PI
      let angleDiffDeg = Math.abs(roadAngleDeg - outerAngleDeg)
      if (angleDiffDeg > 180) angleDiffDeg = 360 - angleDiffDeg
      ok(
        angleDiffDeg < 1e-4 && Math.abs(outerLen - edgeLen) < 1e-6,
        `rot=${rotationDeg} edge=${edgeIdx}: road band outer edge has exact same angle (${outerAngleDeg.toFixed(6)}° vs ${roadAngleDeg.toFixed(6)}°) and length (${outerLen.toFixed(6)} vs ${edgeLen.toFixed(6)})`,
      )

      // 3. Outer endpoints are lotEdgeA and lotEdgeB moved to the outside by roadWidthFt and by nothing more
      const ux = rdx / edgeLen
      const uy = rdy / edgeLen
      const ccw = signedAreaFt(parcelPts) >= 0
      const outNx = ccw ? uy : -uy
      const outNy = ccw ? -ux : ux
      const capAx = bandPts[3][0] - lotEdgeA[0]
      const capAy = bandPts[3][1] - lotEdgeA[1]
      const capBx = bandPts[2][0] - lotEdgeB[0]
      const capBy = bandPts[2][1] - lotEdgeB[1]
      const alongA = capAx * ux + capAy * uy
      const alongB = capBx * ux + capBy * uy
      const perpA = capAx * outNx + capAy * outNy
      const perpB = capBx * outNx + capBy * outNy
      ok(
        Math.abs(alongA) < 1e-6 &&
          Math.abs(alongB) < 1e-6 &&
          Math.abs(perpA - roadWidthFt) < 1e-6 &&
          Math.abs(perpB - roadWidthFt) < 1e-6,
        `rot=${rotationDeg} edge=${edgeIdx}: outer points moved outside by width only (alongA=${alongA.toExponential(2)}, alongB=${alongB.toExponential(2)}, perpA=${perpA.toFixed(6)}, perpB=${perpB.toFixed(6)})`,
      )
    }
  }
})

await run()
