import { describe, expect, it } from 'vitest';
import {
  decodeTerrain,
  downsampleTerrain,
  TerrainMetaSchema,
  terrainBinBytes,
  terrainHeightAt,
  type TerrainMeta,
} from '../src/terrain.js';

const meta: TerrainMeta = {
  mapId: 'erangel',
  n: 128,
  worldSize: 816_000,
  minZ: -10,
  maxZ: 90,
  waterLevel: 0,
  matches: 1,
  samples: 1,
  measuredPct: 50,
  generatedAt: '2026-12-23T00:00:00.000Z',
};

function file(fn: (r: number, c: number) => number): ArrayBuffer {
  const buf = new ArrayBuffer(terrainBinBytes(meta));
  const v = new DataView(buf);
  for (let r = 0; r < meta.n; r++)
    for (let c = 0; c < meta.n; c++) v.setUint16((r * meta.n + c) * 2, fn(r, c), true);
  return buf;
}

describe('terrain files', () => {
  it('accepts valid metadata and rejects a flat or oversized grid', () => {
    expect(TerrainMetaSchema.safeParse(meta).success).toBe(true);
    expect(TerrainMetaSchema.safeParse({ ...meta, maxZ: -10 }).success).toBe(false);
    expect(TerrainMetaSchema.safeParse({ ...meta, n: 4096 }).success).toBe(false);
    expect(TerrainMetaSchema.safeParse({ ...meta, mapId: 'sanhok' }).success).toBe(false);
  });

  it('decodes heights above water, clamping the sea floor to 0', () => {
    const h = decodeTerrain(
      meta,
      file((r) => (r === 0 ? 0 : 65535)),
    );
    expect(h[0]).toBe(0); // -10 m is below the water: 0
    expect(h[meta.n]).toBeCloseTo(90, 5);
  });

  it('refuses a file of the wrong size', () => {
    expect(() => decodeTerrain(meta, new ArrayBuffer(10))).toThrow(/wrong size/);
  });

  it('interpolates between cell centres and clamps off the map', () => {
    // height grows 1 m per column
    const h = decodeTerrain(
      { ...meta, minZ: 0, maxZ: 65535 },
      file((_, c) => c),
    );
    const cell = meta.worldSize / meta.n;
    expect(terrainHeightAt(h, meta.n, meta.worldSize, cell * 10.5, 1000)).toBeCloseTo(10, 4);
    expect(terrainHeightAt(h, meta.n, meta.worldSize, cell * 11, 1000)).toBeCloseTo(10.5, 4);
    expect(terrainHeightAt(h, meta.n, meta.worldSize, -5, -5)).toBe(0);
    expect(terrainHeightAt(h, meta.n, meta.worldSize, 1e9, 0)).toBeCloseTo(meta.n - 1, 4);
  });

  it('downsamples every n-th row and column', () => {
    const h = Float32Array.from({ length: 16 }, (_, i) => i);
    expect([...downsampleTerrain(h, 4, 2)]).toEqual([0, 2, 8, 10]);
    expect(downsampleTerrain(h, 4, 1)).toBe(h);
    expect(() => downsampleTerrain(h, 4, 3)).toThrow();
  });
});
