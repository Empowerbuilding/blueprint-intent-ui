import type { LatLng, LngLat, PointFt, SiteEditorBootstrap, SiteEditorUiSnapshot, SitePlanV2 } from './types'

export const FT_PER_DEG_LAT: number
export const STUDY_ORIGIN_LATLNG: LatLng
export const STUDY_LOT_DEFAULT_WIDTH_FT: number
export const STUDY_LOT_DEFAULT_DEPTH_FT: number

export function ftPerDegLng(latDeg: number): number
export function localFtToLngLat(xFt: number, yFt: number, anchorLng: number, anchorLat: number, rotationDeg?: number, mirrorX?: boolean): LngLat
export function lngLatToEastNorthFt(lng: number, lat: number, anchorLng: number, anchorLat: number): PointFt
export function lngLatToLocalFt(lng: number, lat: number, anchorLng: number, anchorLat: number, rotationDeg?: number, mirrorX?: boolean): PointFt
export function projectFtToLngLat(ptFt: PointFt, originLatLng: LatLng): LngLat
export function lngLatToProjectFt(lngLat: LngLat, originLatLng: LatLng): PointFt
export function ccwDegToCompassBearing(ccwDeg: number): number
export function compassBearingToCcwDeg(compassDeg: number): number
export function polygonAreaSqFt(ringLngLat: LngLat[]): number
export function polygonAreaSqFt2D(ptsFt: PointFt[]): number
export function formatFtIn(valFt: number): string
export function formatBearing(dEastFt: number, dNorthFt: number): string
export function unionParcelRings(ringsLngLat: LngLat[][]): LngLat[][]
export function makeDefaultCivil(): Record<string, unknown>

export interface StudioStateInstance {
  viewMode: 'satellite' | 'cad'
  mapFallbackNotice?: string | null
  toolMode: 'pan' | 'pick_road' | 'draw_power' | 'edit_driveway'
  config: { mapboxToken: string; hasMapboxToken: boolean }
  on(fn: (evt: string, payload?: unknown) => void): () => void
  off(fn: (evt: string, payload?: unknown) => void): void
  emit(evt: string, payload?: unknown): void
  hydrateFromIntentProject(bootstrap: SiteEditorBootstrap): void
  revertToBootstrap(): void
  stampStudyLotDimensions(widthFt: number, depthFt: number): void
  setHousePositionFt(eastFt: number, northFt: number): void
  setCompassBearingDeg(bearingDeg: number): void
  setHouseRotationCcwDeg(ccwDeg: number): void
  centerHouseOnLot(): void
  setSetbacks(partial: { frontFt?: number; sideFt?: number; rearFt?: number }): void
  setFfeDatumFt(val: number): void
  setSurveyOnFile(on: boolean): void
  setRoad(partial: { edgeIndex?: number; surface?: 'asphalt' | 'gravel' | 'concrete'; widthFt?: number; label?: string }): void
  setDriveway(partial: { enabled?: boolean; widthFt?: number; surface?: 'gravel' | 'asphalt' | 'concrete' }): void
  setWaterMode(mode: 'well' | 'street' | 'off'): void
  setSewerMode(mode: 'septic' | 'street' | 'off'): void
  setSepticParams(partial: { septicType?: 'aerobic' | 'conventional'; septicAreaSf?: number }): void
  setElectricalMode(mode: 'underground' | 'overhead' | 'off'): void
  setGasMode(mode: 'street' | 'propane' | 'off'): void
  applyQuickPreset(preset: 'city' | 'rural' | 'clear'): void
  setViewMode(mode: 'satellite' | 'cad'): void
  setToolMode(mode: 'pan' | 'pick_road' | 'draw_power' | 'edit_driveway'): void
  getUiSnapshot(): SiteEditorUiSnapshot
  exportToIntentSitePlan(): SitePlanV2
  destroy(): void
  [key: string]: unknown
}

export function createStudioState(): StudioStateInstance
