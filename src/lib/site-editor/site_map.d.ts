import type { LngLat } from './types'
import type { StudioStateInstance } from './studio_state'

export const ZONE_COLORS: Record<string, string>
export function iterFootprintZones(mf: unknown): Array<{ zone_type: string; label: string; polygon: Array<[number, number]> }>
export function iterFootprintWalls(mf: unknown): Array<[[number, number], [number, number]]>

export interface SiteMapDomRefs {
  viewportEl: HTMLElement | null
  mapboxContainerEl: HTMLElement | null
  localCanvasEl: HTMLCanvasElement | null
  overlayEl: HTMLElement | null
}

export interface SiteMapInstance {
  isLocalFallback: boolean
  attachCivil(civil: unknown): void
  mount(): void
  fitToLot(): void
  zoomBy(factor: number): void
  projectToScreen(lngLat: LngLat): [number, number] | null
  unprojectFromScreen(sx: number, sy: number): LngLat
  refreshAllLayers(): void
  destroy(): void
}

export function createSiteMap(studio: StudioStateInstance, dom: SiteMapDomRefs): SiteMapInstance
