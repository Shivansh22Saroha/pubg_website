import { z } from 'zod';
import { MAP_IDS } from './maps.js';

/**
 * 3D terrain (FEATURES F26). Ground heights for each PUBG map, built offline from PUBG's
 * official API telemetry: players' positions carry a height, and across thousands of matches
 * the lowest readings in each spot trace the ground (packages/vehicle-spawns/scripts/terrain*).
 * Shipped as two static files per map on our own origin:
 *
 *   /terrain/<mapId>.json  — this metadata
 *   /terrain/<mapId>.bin   — `n × n` little-endian Uint16, row 0 = north (y = 0), column 0 =
 *                            west (x = 0); height = minZ + v / 65535 · (maxZ − minZ) metres.
 *
 * Cell (r, c) covers world x ∈ [c, c+1)·worldSize/n, y ∈ [r, r+1)·worldSize/n. PC data: BGMI's
 * versions of the maps follow PC closely, but small changes there won't show.
 */
export const TERRAIN_GRID_MIN = 128;
export const TERRAIN_GRID_MAX = 2048;

export const TerrainMetaSchema = z
  .object({
    mapId: z.enum(MAP_IDS),
    /** cells per side */
    n: z.number().int().min(TERRAIN_GRID_MIN).max(TERRAIN_GRID_MAX),
    /** world units (cm) per side, as in `MAPS` */
    worldSize: z.number().int().positive(),
    /** metres, PUBG's own vertical datum */
    minZ: z.number(),
    maxZ: z.number(),
    /** the sea / river surface, metres; heights are shown relative to it */
    waterLevel: z.number(),
    /** how it was made: matches read, height readings used, share of land measured (%) */
    matches: z.number().int().nonnegative(),
    samples: z.number().int().nonnegative(),
    measuredPct: z.number().min(0).max(100),
    generatedAt: z.iso.datetime(),
  })
  .refine((m) => m.maxZ > m.minZ, { message: 'maxZ must be above minZ' });
export type TerrainMeta = z.infer<typeof TerrainMetaSchema>;

/** bytes a valid `.bin` for this metadata must have */
export function terrainBinBytes(meta: Pick<TerrainMeta, 'n'>): number {
  return meta.n * meta.n * 2;
}

/** heights in metres above `waterLevel` (never below 0), row-major, from the raw file */
export function decodeTerrain(meta: TerrainMeta, raw: ArrayBuffer): Float32Array {
  if (raw.byteLength !== terrainBinBytes(meta)) throw new Error('terrain file has the wrong size');
  const view = new DataView(raw);
  const out = new Float32Array(meta.n * meta.n);
  const span = meta.maxZ - meta.minZ;
  for (let i = 0; i < out.length; i++) {
    const h = meta.minZ + (view.getUint16(i * 2, true) / 65535) * span - meta.waterLevel;
    out[i] = h > 0 ? h : 0;
  }
  return out;
}

/**
 * Height (m above water) at a world point, bilinear between cell centres; points off the map
 * clamp to its edge.
 */
export function terrainHeightAt(
  heights: Float32Array,
  n: number,
  worldSize: number,
  x: number,
  y: number,
): number {
  const fx = Math.min(n - 1, Math.max(0, (x / worldSize) * n - 0.5));
  const fy = Math.min(n - 1, Math.max(0, (y / worldSize) * n - 0.5));
  const c0 = Math.floor(fx);
  const r0 = Math.floor(fy);
  const c1 = Math.min(n - 1, c0 + 1);
  const r1 = Math.min(n - 1, r0 + 1);
  const tx = fx - c0;
  const ty = fy - r0;
  const at = (r: number, c: number) => heights[r * n + c] ?? 0;
  const top = at(r0, c0) * (1 - tx) + at(r0, c1) * tx;
  const bottom = at(r1, c0) * (1 - tx) + at(r1, c1) * tx;
  return top * (1 - ty) + bottom * ty;
}

/** every `step`-th row and column (a lighter mesh for phones); `n` must divide by `step` */
export function downsampleTerrain(heights: Float32Array, n: number, step: number): Float32Array {
  if (step <= 1) return heights;
  if (n % step !== 0) throw new Error('step must divide the grid');
  const m = n / step;
  const out = new Float32Array(m * m);
  for (let r = 0; r < m; r++)
    for (let c = 0; c < m; c++) out[r * m + c] = heights[r * step * n + c * step] ?? 0;
  return out;
}
