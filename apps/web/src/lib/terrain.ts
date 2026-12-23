'use client';

import {
  decodeTerrain,
  TerrainMetaSchema,
  type MapId,
  type TerrainMeta,
} from '@rotationlab/shared';
import { useEffect, useState } from 'react';
import { prefKeys, readPref, writePref } from '@/lib/prefs';

/**
 * 3D terrain data (FEATURES F26): `public/terrain/<mapId>.{json,bin}`, built from PUBG's API
 * telemetry. Static files on our own origin, validated like any other input; a missing or bad
 * file means "no 3D for this map", never an error screen.
 */
export type TerrainData =
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'ready'; meta: TerrainMeta; heights: Float32Array };

const cache = new Map<MapId, Promise<TerrainData>>();

export function loadTerrain(mapId: MapId): Promise<TerrainData> {
  let p = cache.get(mapId);
  if (!p) {
    p = (async (): Promise<TerrainData> => {
      const metaRes = await fetch(`/terrain/${mapId}.json`, { credentials: 'omit' });
      if (!metaRes.ok) return { status: 'none' };
      const parsed = TerrainMetaSchema.safeParse(await metaRes.json());
      if (!parsed.success || parsed.data.mapId !== mapId) return { status: 'none' };
      const binRes = await fetch(`/terrain/${mapId}.bin`, { credentials: 'omit' });
      if (!binRes.ok) return { status: 'none' };
      try {
        return {
          status: 'ready',
          meta: parsed.data,
          heights: decodeTerrain(parsed.data, await binRes.arrayBuffer()),
        };
      } catch {
        return { status: 'none' };
      }
    })().catch((): TerrainData => {
      cache.delete(mapId); // a network blip: try again next time
      return { status: 'none' };
    });
    cache.set(mapId, p);
  }
  return p;
}

/** loads only when the 3D view opens (2 MB per map; most visits never need it) */
export function useTerrain(mapId: MapId, enabled: boolean): TerrainData {
  const [result, setResult] = useState<{ mapId: MapId; data: TerrainData } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void loadTerrain(mapId).then((data) => {
      if (alive) setResult({ mapId, data });
    });
    return () => {
      alive = false;
    };
  }, [mapId, enabled]);
  return result && result.mapId === mapId ? result.data : { status: 'loading' };
}

/** "Height boost" (vertical exaggeration): PUBG maps look flat at true scale */
export const BOOST_MIN = 1;
export const BOOST_MAX = 4;
export const BOOST_DEFAULT = 2;

export function clampBoost(v: unknown): number {
  if (v === null || v === undefined || v === '') return BOOST_DEFAULT;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return BOOST_DEFAULT;
  return Math.min(BOOST_MAX, Math.max(BOOST_MIN, Math.round(n * 4) / 4));
}

/** remembered per device, like the other map toggles */
export function readBoost(): number {
  return clampBoost(readPref(prefKeys.terrainBoost));
}
export function writeBoost(v: number) {
  writePref(prefKeys.terrainBoost, String(clampBoost(v)));
}
