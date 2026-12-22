import type { LngLat } from './types'
import type { StudioStateInstance } from './studio_state'
import type { SiteMapDomRefs, SiteMapInstance } from './site_map'

export function distFt(ll1: LngLat, ll2: LngLat, math: unknown): number
export function makeCircleRingFt(centerLng: number, centerLat: number, radiusFt: number, math: unknown, steps?: number): LngLat[]
export function catmullRomCentripetalFt(ctrlIn: Array<[number, number]>, samplesPerSpan?: number): { pts: Array<[number, number]>; spanStart: number[]; ctrlCount: number }
export function ribbonSidesFt(pts: Array<[number, number]>, halfWidthFt: number): { left: Array<[number, number]>; right: Array<[number, number]> }
export function routeUtilityAroundFootprintLocal(sourceLocalFt: [number, number], stubLocalFt: [number, number], mf: unknown, clearanceFt?: number): Array<[number, number]>

export interface SiteCivilInstance {
  mount(): void
  recalculateCivilGeometry(): void
  startPowerDraw(): void
  undoPowerDrawPoint(): void
  finishPowerDraw(): void
  cancelPowerDraw(): void
  insertPowerBendAfter(segIdx: number): void
  resetPowerBends(): void
  insertDrivewayBendAtSpan(spanIdx: number): void
  resetDrivewayBends(): void
  positionOverlayMarkers(): void
  syncOverlayMarkers(): void
  destroy(): void
}

export function createSiteCivil(studio: StudioStateInstance, siteMap: SiteMapInstance, dom: SiteMapDomRefs): SiteCivilInstance
