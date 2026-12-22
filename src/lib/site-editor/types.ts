// Provenance: Design Intent owned site-editor types (created 2026-12-22; see ORIGIN.json).

import type { RoomCanvasEntry } from '@/lib/canvas/types'

/** Local project feet [east_ft, north_ft] relative to parcel.origin_latlng ([lat, lng]). */
export type PointFt = [number, number]

/** Mapbox / GeoJSON coordinate order [lng, lat]. */
export type LngLat = [number, number]

/** Site plan origin coordinate order [lat, lng]. */
export type LatLng = [number, number]

export type RoadMode = 'parcel_edge' | 'drawn'
export type RoadSurface = 'asphalt' | 'gravel' | 'concrete'
export type DrivewaySurface = 'gravel' | 'asphalt' | 'concrete'
export type WaterMode = 'well' | 'street' | 'off'
export type SewerMode = 'septic' | 'street' | 'off'
export type SepticSystemType = 'aerobic' | 'conventional'
export type ElectricalMode = 'underground' | 'overhead' | 'off'
export type GasMode = 'street' | 'propane' | 'off'

export interface SitePlanParcel {
  origin_latlng: LatLng
  origin_synthetic?: boolean
  acreage?: number
  source?: string
  provenance?: string
  road_edge_index?: number
  vertices_ft: PointFt[]
  [key: string]: unknown
}

export interface SitePlanRoad {
  mode: RoadMode
  edge_index: number
  surface: RoadSurface
  width_ft: number
  label: string
  centerline_ft: PointFt[] | null
}

export interface SitePlanSetbacks {
  front_ft: number
  side_ft: number
  rear_ft: number
  septic_ft?: number
  source?: string
  [key: string]: unknown
}

export interface SitePlanHouse {
  east_ft: number
  north_ft: number
  rotation_deg: number
  ffe_datum_ft: number
  footprint_ft: PointFt[]
  concrete_aprons_ft?: PointFt[][]
  garage_box_ft?: [number, number, number, number] | null
  garage_face?: string
  allow_non_orthogonal?: boolean
  footprint_source?: Record<string, unknown> | null
  [key: string]: unknown
}

export interface SitePlanDriveway {
  enabled?: boolean
  approach_edge?: string
  width_ft: number
  fire_apron_width_ft?: number
  surface?: DrivewaySurface
  turnaround?: 'none' | 'hammerhead' | 'circle'
  turn_angle_deg?: number | null
  entry_ft?: PointFt | null
  end_ft?: PointFt | null
  waypoints_ft?: PointFt[]
  centerline_ft?: PointFt[]
  shop_spur?: boolean
  spur_points_ft?: PointFt[]
  gate?: { enabled: boolean; point_ft: PointFt | null }
  culvert?: { enabled: boolean; point_ft: PointFt | null; length_ft: number; diameter_in: number }
  [key: string]: unknown
}

export interface SitePlanWater {
  mode: WaterMode
  point_ft: PointFt | null
  sanitary_radius_ft: number
  stub_ft: PointFt | null
  stub_custom: boolean
  points_ft: PointFt[]
}

export interface SitePlanSewer {
  mode: SewerMode
  point_ft: PointFt | null
  stub_ft: PointFt | null
  stub_custom: boolean
  points_ft: PointFt[]
}

export interface SitePlanSeptic {
  enabled: boolean
  system_type: SepticSystemType
  required_area_sf: number
  tank_ft: PointFt | null
  spray_radius_ft: number
  polygon_ft: PointFt[] | null
  [key: string]: unknown
}

export interface SitePlanElectrical {
  mode: ElectricalMode
  point_ft: PointFt | null
  meter_ft: PointFt | null
  meter_custom: boolean
  points_ft: PointFt[]
  points_custom: boolean
}

export interface SitePlanGas {
  mode: GasMode
  point_ft: PointFt | null
  stub_ft: PointFt | null
  stub_custom: boolean
  points_ft: PointFt[]
}

export interface SitePlanUtilities {
  water?: SitePlanWater
  sewer?: SitePlanSewer
  septic?: SitePlanSeptic | null
  electrical?: SitePlanElectrical
  gas?: SitePlanGas
  well?: { point_ft: PointFt; sanitary_radius_ft?: number } | null
  propane?: { point_ft: PointFt } | null
  [key: string]: unknown
}

export interface SitePlanV2 {
  schema: 'site-plan-canvas/1' | 'site-plan-canvas/2' | string
  project_id?: string
  source?: string
  survey_on_file: boolean
  parcel: SitePlanParcel
  road?: SitePlanRoad
  setbacks: SitePlanSetbacks
  easements?: unknown[]
  house: SitePlanHouse
  driveway: SitePlanDriveway
  utilities: SitePlanUtilities
  structures?: Record<string, unknown>
  clearing?: Record<string, unknown>
  grading?: Record<string, unknown>
  fencing?: Record<string, unknown>
  [key: string]: unknown
}

export interface SiteTopoContour {
  elevation_ft: number
  major?: boolean
  points_ft: PointFt[]
}

export interface SiteTopoData {
  bounds_ft?: [number, number, number, number]
  center?: { east_ft: number; north_ft: number; elevation_ft: number }
  contours?: SiteTopoContour[]
  [key: string]: unknown
}

export interface SiteHouseDetail {
  name?: string
  label?: string
  footprint_ft?: PointFt[]
  concrete_aprons_ft?: PointFt[][]
  garage_box_ft?: [number, number, number, number] | null
  garage_face?: string
  rooms?: Array<{
    code?: string
    name?: string
    kind?: string
    rect_ft?: [number, number, number, number]
    polygon_ft?: PointFt[]
  }>
  [key: string]: unknown
}

export interface SiteEditorBootstrap {
  ok: boolean
  has_address: boolean
  locks_status?: string | { status?: string; locked?: boolean } | null
  mapbox_token?: string | null
  parcel_pull?: Record<string, unknown> | null
  topo?: SiteTopoData | null
  house_detail?: SiteHouseDetail | null
  site_plan?: SitePlanV2 | null
  banner?: string | null
  study_banner?: string | null
}

export interface SiteEditorSaveResponse {
  ok: boolean
  version?: string
  room?: RoomCanvasEntry
  checks?: unknown
  error?: string
  code?: string
}

export interface ParcelEdgeSummary {
  index: number
  lengthFt: number
  bearing: string
  cardinal: 'N' | 'S' | 'E' | 'W'
}

export interface SiteEditorUiSnapshot {
  hasAddress: boolean
  originSynthetic: boolean
  studyLotWidthFt: number
  studyLotDepthFt: number
  acreage: number
  parcelSource: string
  parcelEdges: ParcelEdgeSummary[]
  viewMode: 'satellite' | 'cad'
  hasMapboxToken: boolean
  mapFallbackNotice?: string | null
  toolMode: 'pan' | 'pick_road' | 'draw_power' | 'edit_driveway'
  houseName: string
  houseWidthFt: number
  houseDepthFt: number
  houseEastFt: number
  houseNorthFt: number
  houseRotationCcwDeg: number
  compassBearingDeg: number
  ffeDatumFt: number
  groundElevationFt: number | null
  surveyOnFile: boolean
  setbackFrontFt: number
  setbackSideFt: number
  setbackRearFt: number
  clearances: {
    northFt: number | null
    southFt: number | null
    eastFt: number | null
    westFt: number | null
    breaches: string[]
  }
  road: {
    mode: RoadMode
    edgeIndex: number
    surface: RoadSurface
    widthFt: number
    label: string
  }
  driveway: {
    enabled: boolean
    widthFt: number
    surface: DrivewaySurface
    approachEdge: string
    lf: number
    bendCount: number
  }
  water: {
    mode: WaterMode
    lf: number
    sanitaryRadiusFt: number
    wellClearOfSeptic: boolean
    wellSepticDistFt: number | null
    stubCustom: boolean
  }
  sewer: {
    mode: SewerMode
    septicType: SepticSystemType
    septicAreaSf: number
    sprayRadiusFt: number
    lf: number
    stubCustom: boolean
  }
  electrical: {
    mode: ElectricalMode
    lf: number
    bendCount: number
  }
  gas: {
    mode: GasMode
    lf: number
    stubCustom: boolean
  }
}
