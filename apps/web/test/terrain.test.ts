import { afterEach, describe, expect, it } from 'vitest';
import { composeExport, FOOTER_PX, type Ctx, type ExportSources } from '@/lib/exportPng';
import { BOOST_DEFAULT, clampBoost, readBoost, writeBoost } from '@/lib/terrain';
import {
  applyHeights,
  averageTerrain,
  buildGrid,
  marchRay,
  meshSize,
  objectNormals,
  sceneToWorld,
  textureCssWidth,
  worldToScene,
} from '@/lib/terrainView';

afterEach(() => {
  window.localStorage.clear();
});

describe('3D terrain geometry (FEATURES F26)', () => {
  const g = { n: 4, sideM: 8160 };

  it('maps world units (cm, top-left) to scene metres (centre) and back', () => {
    expect(worldToScene(g, 0, 0)).toEqual({ x: -4080, z: -4080 });
    expect(worldToScene(g, 408_000, 816_000)).toEqual({ x: 0, z: 4080 });
    expect(sceneToWorld(g, 0, 4080)).toEqual([408_000, 816_000]);
  });

  it('builds one vertex per cell centre with uv matching the north-up texture', () => {
    const { positions, uvs, index } = buildGrid(g);
    expect(positions.length).toBe(16 * 3);
    expect(index.length).toBe(3 * 3 * 6);
    // first vertex: north-west cell centre, top-left of the texture (v = 1 is the top)
    expect(positions[0]).toBeCloseTo(-3060);
    expect(positions[2]).toBeCloseTo(-3060);
    expect(uvs[0]).toBeCloseTo(0.125);
    expect(uvs[1]).toBeCloseTo(0.875);
    // every index points at a vertex
    expect(Math.max(...index)).toBe(15);
  });

  it('writes boosted heights into y only', () => {
    const { positions } = buildGrid(g);
    applyHeights(
      positions,
      Float32Array.from({ length: 16 }, (_, i) => i),
      2,
    );
    expect(positions[5 * 3 + 1]).toBe(10);
    expect(positions[5 * 3]).toBeCloseTo(-1020);
  });

  it('finds where a ray meets the ground, or nothing when it never does', () => {
    const flat = () => 50;
    const hit = marchRay({ x: 0, y: 1000, z: 0 }, { x: 0, y: -1, z: 0 }, flat, 5000);
    expect(hit?.y).toBeCloseTo(50, 3);
    const slope = (x: number) => x * 0.5;
    const down = Math.SQRT1_2;
    const hit2 = marchRay({ x: 0, y: 400, z: 0 }, { x: down, y: -down, z: 0 }, slope, 5000);
    // y = 400 - t·√½ meets y = 0.5·(t·√½) at t·√½ = 266.67
    expect(hit2?.x).toBeCloseTo(266.67, 1);
    expect(marchRay({ x: 0, y: 100, z: 0 }, { x: 0, y: 1, z: 0 }, flat, 5000)).toBeNull();
  });

  it('uses a 4096 px ground texture where the GPU allows, 2048 on phones', () => {
    expect(textureCssWidth(16384, false)).toBe(2048);
    expect(textureCssWidth(4096, false)).toBe(2048);
    expect(textureCssWidth(2048, false)).toBe(1024);
    expect(textureCssWidth(16384, true)).toBe(1024);
  });
});

describe('lighter mesh, sharp lighting', () => {
  it('averages blocks for the coarse mesh', () => {
    const h = Float32Array.from([1, 3, 5, 7, 2, 2, 6, 6, 0, 0, 0, 0, 4, 4, 8, 8]);
    expect([...averageTerrain(h, 4, 2)]).toEqual([2, 6, 2, 4]);
    expect(averageTerrain(h, 4, 1)).toBe(h);
    expect(() => averageTerrain(h, 4, 3)).toThrow();
  });

  it('uses 512 vertices a side on computers and 256 on phones', () => {
    expect(meshSize(1024, false)).toBe(512);
    expect(meshSize(1024, true)).toBe(256);
    expect(meshSize(128, false)).toBe(128);
  });

  it('packs flat ground as straight up and tilts normals down the slope', () => {
    const flat = objectNormals(new Float32Array(9), 3, 10);
    expect([...flat.slice(0, 4)]).toEqual([128, 255, 128, 255]);
    // ground rising 1 m per 1 m eastward: the normal leans west (−x), 45°
    const ramp = Float32Array.from({ length: 9 }, (_, i) => (i % 3) * 10);
    const centre = objectNormals(ramp, 3, 10).slice(4 * 4, 4 * 4 + 4);
    expect(centre[0]).toBe(Math.round((-Math.SQRT1_2 * 0.5 + 0.5) * 255));
    expect(centre[1]).toBe(Math.round((Math.SQRT1_2 * 0.5 + 0.5) * 255));
    expect(centre[2]).toBe(128);
  });

  it('stores rows south-first to match the mesh uv', () => {
    // only the north row (r = 0) is high: its slope shows in the last texture row
    const h = Float32Array.from([9, 9, 9, 0, 0, 0, 0, 0, 0]);
    const t = objectNormals(h, 3, 1);
    const northRowZ = t[(2 * 3 + 1) * 4 + 2] ?? 0;
    const southRowZ = t[(0 * 3 + 1) * 4 + 2] ?? 0;
    expect(northRowZ).toBeGreaterThan(128); // falls away southward: normal leans +z
    expect(southRowZ).toBe(128);
  });
});

describe('height boost preference', () => {
  it('clamps to 1–4 in quarter steps and defaults to 2', () => {
    expect(clampBoost(null)).toBe(BOOST_DEFAULT);
    expect(clampBoost('nonsense')).toBe(BOOST_DEFAULT);
    expect(clampBoost(9)).toBe(4);
    expect(clampBoost(0)).toBe(1);
    expect(clampBoost('2.6')).toBe(2.5);
  });

  it('is remembered per device', () => {
    expect(readBoost()).toBe(BOOST_DEFAULT);
    writeBoost(3.25);
    expect(readBoost()).toBe(3.25);
  });
});

describe('ground texture = export without the footer', () => {
  it('leaves the credit strip off when the footer is empty', () => {
    const calls: string[] = [];
    const ctx = {
      fillStyle: '',
      font: '',
      textBaseline: 'alphabetic',
      textAlign: 'start',
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      scale: () => undefined,
      drawImage: () => calls.push('image'),
      fillRect: (x: number, y: number, w: number, h: number) =>
        calls.push(`rect ${x},${y},${w},${h}`),
      fillText: (t: string) => calls.push(`text ${t}`),
      beginPath: () => undefined,
      roundRect: () => undefined,
      fill: () => undefined,
      measureText: () => ({ width: 10 }),
    } as unknown as Ctx;
    const s: ExportSources = {
      width: 100,
      height: 100,
      scale: 1,
      images: [],
      grid: null,
      gridLabels: [],
      vectors: [],
      markers: [],
      texts: [],
      footer: '',
    };
    composeExport(ctx, s);
    expect(calls).not.toContain(`rect 0,${100 - FOOTER_PX},100,${FOOTER_PX}`);
    expect(calls.some((c) => c.startsWith('text'))).toBe(false);
  });
});
