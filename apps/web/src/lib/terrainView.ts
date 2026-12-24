/**
 * Pure geometry for the 3D terrain view (FEATURES F26), kept apart from Three.js so it can be
 * unit-tested. Scene units are metres: x east and z south from the map's centre, y up.
 * World units (cm, origin top-left) stay the source of truth (ARCHITECTURE §5) — the scene is
 * only a projection of them.
 */
import { PUBG_METRES_PER_UNIT } from '@rotationlab/shared';

export interface Grid {
  /** vertices per side (one per terrain cell) */
  n: number;
  /** map side in metres */
  sideM: number;
}

/** world point (cm) → scene x/z (m) */
export function worldToScene(g: Grid, x: number, y: number): { x: number; z: number } {
  return {
    x: x * PUBG_METRES_PER_UNIT - g.sideM / 2,
    z: y * PUBG_METRES_PER_UNIT - g.sideM / 2,
  };
}

/** scene x/z (m) → world point (cm) */
export function sceneToWorld(g: Grid, x: number, z: number): [number, number] {
  return [(x + g.sideM / 2) / PUBG_METRES_PER_UNIT, (z + g.sideM / 2) / PUBG_METRES_PER_UNIT];
}

/**
 * The terrain mesh as plain arrays: one vertex per cell centre, two triangles per square, uv
 * so the full-map texture (row 0 = north) lands where the cells are. `y` is filled by
 * `applyHeights`.
 */
export function buildGrid(g: Grid): {
  positions: Float32Array;
  uvs: Float32Array;
  index: Uint32Array;
} {
  const { n, sideM } = g;
  const positions = new Float32Array(n * n * 3);
  const uvs = new Float32Array(n * n * 2);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      positions[i * 3] = ((c + 0.5) / n - 0.5) * sideM;
      positions[i * 3 + 2] = ((r + 0.5) / n - 0.5) * sideM;
      uvs[i * 2] = (c + 0.5) / n;
      uvs[i * 2 + 1] = 1 - (r + 0.5) / n;
    }
  const index = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let r = 0; r < n - 1; r++)
    for (let c = 0; c < n - 1; c++) {
      const a = r * n + c;
      const b = a + 1;
      const d = a + n;
      const e = d + 1;
      index[k++] = a;
      index[k++] = d;
      index[k++] = b;
      index[k++] = b;
      index[k++] = d;
      index[k++] = e;
    }
  return { positions, uvs, index };
}

/** writes heights (m above water) × boost into the y of each vertex */
export function applyHeights(positions: Float32Array, heights: Float32Array, boost: number) {
  for (let i = 0; i < heights.length; i++) positions[i * 3 + 1] = (heights[i] ?? 0) * boost;
}

/**
 * Where a ray first meets the ground: steps along it until it is below the terrain, then
 * bisects. Cheaper than testing a million triangles and exact enough for a height readout.
 * `groundAt(x, z)` is the boosted ground height in scene units; null if the ray never lands
 * within `maxDist`.
 */
export function marchRay(
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  groundAt: (x: number, z: number) => number,
  maxDist: number,
  step = 10,
): { x: number; y: number; z: number } | null {
  const at = (t: number) => ({
    x: origin.x + dir.x * t,
    y: origin.y + dir.y * t,
    z: origin.z + dir.z * t,
  });
  const below = (t: number) => {
    const p = at(t);
    return p.y <= groundAt(p.x, p.z);
  };
  if (below(0)) return at(0);
  let prev = 0;
  for (let t = step; t <= maxDist; t += step) {
    if (below(t)) {
      let lo = prev;
      let hi = t;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (below(mid)) hi = mid;
        else lo = mid;
      }
      return at(hi);
    }
    prev = t;
  }
  return null;
}

/** the texture's CSS width: 2048 (→ 4096 px at 2×) where the GPU allows, else 1024 */
export function textureCssWidth(maxTextureSize: number, small: boolean): number {
  return !small && maxTextureSize >= 4096 ? 2048 : 1024;
}

/** a coarser grid by averaging `f × f` blocks (smoother than skipping rows) */
export function averageTerrain(heights: Float32Array, n: number, f: number): Float32Array {
  if (f <= 1) return heights;
  if (n % f !== 0) throw new Error('factor must divide the grid');
  const m = n / f;
  const out = new Float32Array(m * m);
  for (let r = 0; r < m; r++)
    for (let c = 0; c < m; c++) {
      let sum = 0;
      for (let dr = 0; dr < f; dr++)
        for (let dc = 0; dc < f; dc++) sum += heights[(r * f + dr) * n + c * f + dc] ?? 0;
      out[r * m + c] = sum / (f * f);
    }
  return out;
}

/**
 * Object-space normals of the full-detail terrain (true scale), packed as RGBA bytes for a
 * normal map. The mesh can then be coarse and the lighting stays sharp; the height boost is a
 * plain y-scale of the mesh, which the renderer applies to these normals itself. Row order is
 * texture order (row 0 = south, v = 0), matching `buildGrid`'s uv.
 */
export function objectNormals(heights: Float32Array, n: number, cellM: number): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  const at = (r: number, c: number) =>
    heights[Math.min(n - 1, Math.max(0, r)) * n + Math.min(n - 1, Math.max(0, c))] ?? 0;
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      // scene x grows with c, scene z with r (south)
      const dx = (at(r, c + 1) - at(r, c - 1)) / (2 * cellM);
      const dz = (at(r + 1, c) - at(r - 1, c)) / (2 * cellM);
      let nx = -dx;
      let ny = 1;
      let nz = -dz;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const o = ((n - 1 - r) * n + c) * 4;
      out[o] = Math.round((nx * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  return out;
}

/** terrain vertices per side for the mesh: lighter on phones; detail comes from the normal map */
export function meshSize(n: number, small: boolean): number {
  const target = small ? 256 : 512;
  return Math.min(n, target);
}
