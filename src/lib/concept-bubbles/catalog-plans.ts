// All 55 Barnhaus Catalog Plans (from site_planner_catalog) — Release 1 (bubblesbuild1b).
// Pure data + search filter (Node 24 direct TS import safe).
import type { CatalogPlanSummary } from './types.ts'

export const CATALOG_PLANS_55: readonly CatalogPlanSummary[] = [
  { slug: 'apex', name: 'The Apex', storeys: 1, bedrooms: 4, baths: 3.5, living_sf: 3323, width_ft: 93.3, depth_ft: 49.3 },
  { slug: 'bastion', name: 'The Bastion', storeys: 2, bedrooms: 4, baths: 4.5, living_sf: 3020, width_ft: 90.4, depth_ft: 78.1 },
  { slug: 'bedrock', name: 'Bedrock', storeys: 1, bedrooms: 2, baths: 2.0, living_sf: 2163, width_ft: 109.5, depth_ft: 86.5 },
  { slug: 'blanco_vista', name: 'Blanco Vista', storeys: 1, bedrooms: 3, baths: 2.0, living_sf: 2821, width_ft: 98.3, depth_ft: 74.3 },
  { slug: 'bloom', name: 'The Bloom', storeys: 1, bedrooms: 4, baths: 3.0, living_sf: 2741, width_ft: 53.4, depth_ft: 104.4 },
  { slug: 'boulder_creek', name: 'Boulder Creek', storeys: 2, bedrooms: 3, baths: 2.0, living_sf: 1301, width_ft: 109.8, depth_ft: 74.7 },
  { slug: 'briarwood', name: 'Briarwood', storeys: 1, bedrooms: 3, baths: 2.0, living_sf: 2002, width_ft: 91.2, depth_ft: 59.6 },
  { slug: 'bungalow', name: 'The Bungalow', storeys: 1, bedrooms: 3, baths: 2.0, living_sf: 860, width_ft: 39.7, depth_ft: 33.3 },
  { slug: 'canyon_ridge', name: 'Canyon Ridge', storeys: 1, bedrooms: 4, baths: 4.5, living_sf: 4186, width_ft: 116.0, depth_ft: 66.2 },
  { slug: 'clearwater', name: 'Clearwater', storeys: 1, bedrooms: 3, baths: 3.5, living_sf: 2526, width_ft: 81.5, depth_ft: 93.6 },
  { slug: 'cloud_gate', name: 'The Cloud Gate', storeys: 1, bedrooms: 3, baths: 2.5, living_sf: 2275, width_ft: 89.5, depth_ft: 65.7 },
  { slug: 'copper_ridge', name: 'Copper Ridge', storeys: 1, bedrooms: 3, baths: 4.5, living_sf: 3525, width_ft: 122.8, depth_ft: 66.7 },
  { slug: 'cove_branch', name: 'The Cove Branch', storeys: 1, bedrooms: 3, baths: 2.5, living_sf: 2323, width_ft: 96.7, depth_ft: 60.7 },
  { slug: 'crestview', name: 'Crestview', storeys: 2, bedrooms: 2, baths: 2.5, living_sf: 2616, width_ft: 39.9, depth_ft: 69.8 },
  { slug: 'cypress_creek', name: 'Cypress Creek', storeys: 1, bedrooms: 4, baths: 3.5, living_sf: 2702, width_ft: 71.6, depth_ft: 62.2 },
  { slug: 'evergreen', name: 'The Evergreen', storeys: 2, bedrooms: 1, baths: 2.0, living_sf: 770, width_ft: 95.2, depth_ft: 65.2 },
  { slug: 'farm_modern', name: 'The Farm Modern', storeys: 2, bedrooms: 4, baths: 3.5, living_sf: 3379, width_ft: 111.6, depth_ft: 77.0 },
  { slug: 'generation', name: 'The Generation', storeys: 1, bedrooms: 5, baths: 4.0, living_sf: 4901, width_ft: 126.0, depth_ft: 83.4 },
  { slug: 'highland', name: 'Highland', storeys: 2, bedrooms: 2, baths: 2.0, living_sf: 3100, width_ft: 122.9, depth_ft: 67.0 },
  { slug: 'industry', name: 'The Industry', storeys: 1, bedrooms: 4, baths: 3.0, living_sf: 2208, width_ft: 77.3, depth_ft: 56.3 },
  { slug: 'ironwood', name: 'Ironwood', storeys: 1, bedrooms: 3, baths: 3.0, living_sf: 2564, width_ft: 88.0, depth_ft: 87.0 },
  { slug: 'laiken', name: 'Laiken', storeys: 1, bedrooms: 3, baths: 4.0, living_sf: 3226, width_ft: 121.8, depth_ft: 53.6 },
  { slug: 'live_oak', name: 'Live Oak', storeys: 2, bedrooms: 3, baths: 2.0, living_sf: 3167, width_ft: 80.9, depth_ft: 81.4 },
  { slug: 'manhattan', name: 'The Manhattan', storeys: 1, bedrooms: 3, baths: 2.5, living_sf: 2547, width_ft: 86.8, depth_ft: 64.6 },
  { slug: 'medina_shores', name: 'The Medina Shores', storeys: 1, bedrooms: 2, baths: 2.0, living_sf: 1560, width_ft: 45.6, depth_ft: 42.6 },
  { slug: 'modern_farmhouse', name: 'The Modern Farmhouse', storeys: 2, bedrooms: 4, baths: 2.5, living_sf: 2626, width_ft: 111.6, depth_ft: 77.0 },
  { slug: 'mountain_breeze', name: 'The Mountain Breeze', storeys: 1, bedrooms: 4, baths: 3.0, living_sf: 2784, width_ft: 84.4, depth_ft: 58.9 },
  { slug: 'mystique', name: 'Mystique', storeys: 1, bedrooms: 3, baths: 3.5, living_sf: 3085, width_ft: 104.8, depth_ft: 66.5 },
  { slug: 'nueces', name: 'The Nueces', storeys: 1, bedrooms: 1, baths: 2.0, living_sf: 1502, width_ft: 65.9, depth_ft: 41.6 },
  { slug: 'oakridge', name: 'Oakridge', storeys: 1, bedrooms: 3, baths: 3.5, living_sf: 2511, width_ft: 105.8, depth_ft: 69.0 },
  { slug: 'orlando', name: 'The Orlando', storeys: 1, bedrooms: 3, baths: 2.5, living_sf: 1939, width_ft: 63.1, depth_ft: 54.6 },
  { slug: 'paradiso', name: 'Paradiso', storeys: 1, bedrooms: 3, baths: 3.5, living_sf: 3371, width_ft: 88.3, depth_ft: 92.0 },
  { slug: 'pedernales', name: 'The Pedernales', storeys: 1, bedrooms: 4, baths: 3.5, living_sf: 2973, width_ft: 91.6, depth_ft: 62.2 },
  { slug: 'perch', name: 'The Perch', storeys: 2, bedrooms: 3, baths: 2.5, living_sf: 2471, width_ft: 131.9, depth_ft: 56.4 },
  { slug: 'pure_pastures', name: 'Pure Pastures', storeys: 1, bedrooms: 4, baths: 2.5, living_sf: 2626, width_ft: 91.4, depth_ft: 57.4 },
  { slug: 'ranch_view', name: 'The Ranch View', storeys: 1, bedrooms: 3, baths: 2.0, living_sf: 2306, width_ft: 128.7, depth_ft: 88.9 },
  { slug: 'retreat', name: 'The Retreat', storeys: 2, bedrooms: 5, baths: 2.5, living_sf: 4480, width_ft: 92.8, depth_ft: 104.5 },
  { slug: 'rhone_river', name: 'The Rhone River', storeys: 1, bedrooms: 4, baths: 2.5, living_sf: 2580, width_ft: 68.0, depth_ft: 44.4 },
  { slug: 'saddleback', name: 'Saddleback', storeys: 1, bedrooms: 3, baths: 2.0, living_sf: 2999, width_ft: 88.3, depth_ft: 76.9 },
  { slug: 'serenity', name: 'The Serenity', storeys: 1, bedrooms: 3, baths: 3.0, living_sf: 3136, width_ft: 99.5, depth_ft: 84.8 },
  { slug: 'shadow_creek', name: 'Shadow Creek', storeys: 1, bedrooms: 4, baths: 3.0, living_sf: 3208, width_ft: 135.2, depth_ft: 65.8 },
  { slug: 'shoal', name: 'The Shoal', storeys: 2, bedrooms: 2, baths: 3.0, living_sf: 1816, width_ft: 73.5, depth_ft: 43.2 },
  { slug: 'silverton', name: 'Silverton', storeys: 2, bedrooms: 3, baths: 3.0, living_sf: 4735, width_ft: 121.4, depth_ft: 37.5 },
  { slug: 'spring_creek', name: 'The Spring Creek', storeys: 1, bedrooms: 3, baths: 3.0, living_sf: 2639, width_ft: 90.5, depth_ft: 67.0 },
  { slug: 'spring_mountain', name: 'The Spring Mountain', storeys: 1, bedrooms: 4, baths: 4.5, living_sf: 4649, width_ft: 114.5, depth_ft: 104.1 },
  { slug: 'spur', name: 'The Spur', storeys: 2, bedrooms: 4, baths: 3.5, living_sf: 4700, width_ft: 111.5, depth_ft: 85.3 },
  { slug: 'stonebridge', name: 'Stonebridge', storeys: 2, bedrooms: 4, baths: 3.5, living_sf: 4000, width_ft: 107.0, depth_ft: 70.9 },
  { slug: 'texas_peach', name: 'The Texas Peach', storeys: 1, bedrooms: 1, baths: 2.0, living_sf: 1108, width_ft: 66.2, depth_ft: 32.5 },
  { slug: 'timber_trails', name: 'The Timber Trails', storeys: 1, bedrooms: 5, baths: 5.0, living_sf: 4147, width_ft: 86.8, depth_ft: 49.6 },
  { slug: 'titan', name: 'The Titan', storeys: 2, bedrooms: 5, baths: 3.5, living_sf: 6060, width_ft: 168.1, depth_ft: 110.3 },
  { slug: 'vanaheim', name: 'Vanaheim', storeys: 1, bedrooms: 3, baths: 3.5, living_sf: 3916, width_ft: 118.1, depth_ft: 63.9 },
  { slug: 'vatican', name: 'The Vatican', storeys: 2, bedrooms: 7, baths: 4.5, living_sf: 4420, width_ft: 78.7, depth_ft: 29.5 },
  { slug: 'villa', name: 'The Villa', storeys: 2, bedrooms: 2, baths: 2.5, living_sf: 1995, width_ft: 68.1, depth_ft: 45.8 },
  { slug: 'whiskey', name: 'The Whiskey', storeys: 1, bedrooms: 3, baths: 3.5, living_sf: 2832, width_ft: 107.0, depth_ft: 61.5 },
  { slug: 'york_creek', name: 'The York Creek', storeys: 2, bedrooms: 4, baths: 3.5, living_sf: 3395, width_ft: 103.6, depth_ft: 55.2 },
] as const

export function filterCatalogPlans(
  query: string,
  opts?: { storeys?: number | null; bedrooms?: number | null },
): CatalogPlanSummary[] {
  const q = query.trim().toLowerCase()
  return CATALOG_PLANS_55.filter((p) => {
    if (opts?.storeys && p.storeys !== opts.storeys) return false
    if (opts?.bedrooms && (opts.bedrooms >= 4 ? p.bedrooms < 4 : p.bedrooms !== opts.bedrooms)) return false
    if (!q) return true
    return p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q) || String(p.living_sf).includes(q)
  })
}
