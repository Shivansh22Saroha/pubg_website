/**
 * PROTOTYPE (proto/terrain branch, not shipped): ground-height samples for one map from PUBG's
 * official API, for the 3D terrain experiment.
 *
 *   PUBG_API_KEY=… TERRAIN_MAP=erangel pnpm --filter vehicle-spawns terrain
 *
 * Position pings, damage, kills, pickups, heals, landings and most other events carry the
 * player's x, y and z (cm). Players walk, drive and
 * swim over nearly the whole map, so many matches together sample the ground surface; the lowest
 * readings in each spot are the ground (upper floors, jumps and vaults sit above it). Positions
 * in the plane or on a parachute are dropped here; the gridding step (done offline) takes a low
 * percentile per cell.
 *
 * Output (OUT_DIR, default ./out): terrain-<map>.bin — N records as four packed arrays
 * (Uint16 x, Uint16 y scaled 0..65535 over worldSize; Int32 z in cm; Uint8 kind 0 foot,
 * 1 wheeled vehicle, 2 boat, 3 parachute landing) — and terrain-<map>.json with counts and metadata.
 * No player names, ids or anything else from the match leaves this script.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAPS, MAP_IDS, mapIdForTelemetry, type MapId } from '@rotationlab/shared';
import { NORMAL_MATCH_TYPES } from './telemetry.js';

const API = 'https://api.pubg.com';
const KEY = process.env.PUBG_API_KEY ?? '';
const SHARD = process.env.PUBG_SHARD ?? 'steam';
const MAP = (process.env.TERRAIN_MAP ?? 'erangel') as MapId;
const PER_MAP = Number(process.env.MATCHES_PER_MAP ?? 2000);
const SAMPLE_DAYS = Math.min(14, Math.max(1, Number(process.env.SAMPLE_DAYS ?? 3) || 3));
const PKG_DIR = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = path.resolve(PKG_DIR, process.env.OUT_DIR ?? 'out');
const CONCURRENCY = 4;

if (!KEY) {
  console.error('PUBG_API_KEY is not set');
  process.exit(1);
}
if (!MAP_IDS.includes(MAP)) throw new Error(`bad TERRAIN_MAP ${MAP}`);
if (!/^[a-z-]{2,20}$/.test(SHARD)) throw new Error(`bad PUBG_SHARD ${SHARD}`);

async function api<T>(p: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${p}`, {
      headers: { authorization: `Bearer ${KEY}`, accept: 'application/vnd.api+json' },
    });
    // the key allows a few requests a minute on some endpoints: wait it out, don't give up
    if (res.status === 429 && attempt < 10) {
      const wait = Number(res.headers.get('retry-after')) || 20;
      await new Promise((r) => setTimeout(r, Math.min(60, wait) * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`${p} → HTTP ${res.status}`);
    return (await res.json()) as T;
  }
}

interface Samples {
  data: { relationships: { matches: { data: { id: string }[] } } };
}
interface Match {
  data: { attributes: { mapName: string; matchType: string } };
  included?: { type: string; attributes?: { URL?: string } }[];
}
type Loc = { x?: unknown; y?: unknown; z?: unknown };
interface PosEvent {
  _T?: unknown;
  character?: { location?: Loc };
  vehicle?: { vehicleType?: unknown; vehicleId?: unknown } | null;
  [k: string]: unknown;
}

/** event fields that hold a player with a location (damage, kills, pickups, heals, landings…) */
const ACTORS = [
  'character',
  'attacker',
  'victim',
  'killer',
  'finisher',
  'dBNOMaker',
  'reviver',
] as const;

/** growable packed sample store */
class Store {
  n = 0;
  x = new Uint16Array(1 << 20);
  y = new Uint16Array(1 << 20);
  z = new Int32Array(1 << 20);
  k = new Uint8Array(1 << 20);
  push(x: number, y: number, z: number, k: number) {
    if (this.n === this.x.length) {
      const grow = <T extends Uint16Array | Int32Array | Uint8Array>(a: T): T => {
        const b = new (a.constructor as new (n: number) => T)(a.length * 2);
        b.set(a);
        return b;
      };
      this.x = grow(this.x);
      this.y = grow(this.y);
      this.z = grow(this.z);
      this.k = grow(this.k);
    }
    this.x[this.n] = x;
    this.y[this.n] = y;
    this.z[this.n] = z;
    this.k[this.n] = k;
    this.n++;
  }
}

const AIR = /aircraft|parachute|glider|balloon|heli/i;

/** samples from one telemetry file; returns [kept, droppedAir] */
function collect(events: unknown, world: number, out: Store): [number, number] {
  if (!Array.isArray(events)) return [0, 0];
  let kept = 0;
  let air = 0;
  for (const raw of events) {
    if (typeof raw !== 'object' || raw === null) continue;
    const e = raw as PosEvent;
    const t = typeof e._T === 'string' ? e._T : '';
    if (!t || (/parachute/i.test(t) && t !== 'LogParachuteLanding')) continue;
    // position pings say whether the player is in a vehicle (and drop the plane and parachute)
    let kind = t === 'LogParachuteLanding' ? 3 : 0;
    if (t === 'LogPlayerPosition') {
      const v = e.vehicle;
      const vt = typeof v?.vehicleType === 'string' ? v.vehicleType : '';
      const vid = typeof v?.vehicleId === 'string' ? v.vehicleId : '';
      if (AIR.test(vt) || AIR.test(vid)) {
        air++;
        continue;
      }
      kind = vt === 'FloatingVehicle' ? 2 : vt ? 1 : 0;
    }
    for (const key of ACTORS) {
      const who = e[key];
      if (typeof who !== 'object' || who === null) continue;
      const l = (who as { location?: Loc }).location;
      if (!l || typeof l.x !== 'number' || typeof l.y !== 'number' || typeof l.z !== 'number')
        continue;
      if (!Number.isFinite(l.x) || !Number.isFinite(l.y) || !Number.isFinite(l.z)) continue;
      if (l.x <= 0 || l.y <= 0 || l.x >= world || l.y >= world || l.z < -20_000 || l.z > 150_000)
        continue;
      out.push(
        Math.round((l.x / world) * 65535),
        Math.round((l.y / world) * 65535),
        Math.round(l.z),
        kind,
      );
      kept++;
    }
  }
  return [kept, air];
}

async function main() {
  const world = MAPS[MAP].worldSize;
  const names = MAPS[MAP].telemetryNames;
  const all = new Set<string>();
  for (let day = 0; day < SAMPLE_DAYS; day++) {
    const start = new Date(Date.now() - (day + 1) * 86_400_000).toISOString().slice(0, 19) + 'Z';
    const q = day === 0 ? '' : `?filter[createdAt-start]=${encodeURIComponent(start)}`;
    try {
      const samples = await api<Samples>(`/shards/${SHARD}/samples${q}`);
      for (const m of samples.data.relationships.matches.data)
        if (/^[0-9a-f-]{36}$/.test(m.id)) all.add(m.id);
    } catch (err) {
      console.warn(`samples day ${day}: ${(err as Error).message}`);
    }
  }
  const ids = [...all];
  console.log(
    `${ids.length} sampled matches on ${SHARD} (${SAMPLE_DAYS} day(s)); want ${PER_MAP} on ${MAP}`,
  );

  const store = new Store();
  let used = 0;
  let next = 0;
  let failures = 0;
  const reasons = new Map<string, number>();
  let airTotal = 0;
  async function worker() {
    while (next < ids.length && used < PER_MAP) {
      const id = ids[next++];
      if (!id) break;
      try {
        const m = await api<Match>(`/shards/${SHARD}/matches/${id}`);
        const { mapName, matchType } = m.data.attributes;
        const mapId = mapIdForTelemetry(mapName, { [MAP]: names } as Record<
          MapId,
          readonly string[]
        >);
        if (mapId !== MAP || !NORMAL_MATCH_TYPES.has(matchType)) continue;
        const url = m.included?.find((i) => i.type === 'asset')?.attributes?.URL;
        if (!url || !url.startsWith('https://telemetry-cdn.pubg.com/')) continue;
        if (used >= PER_MAP) break;
        used++;
        const res = await fetch(url, { headers: { 'accept-encoding': 'gzip' } });
        if (!res.ok) throw new Error(`telemetry HTTP ${res.status}`);
        const [, air] = collect(await res.json(), world, store);
        airTotal += air;
        if (used % 25 === 0) console.log(`${used} matches, ${store.n} samples`);
      } catch (err) {
        failures++;
        const why = (err as Error).message.replace(/[0-9a-f-]{36}/g, '<id>');
        reasons.set(why, (reasons.get(why) ?? 0) + 1);
        if (failures <= 20) console.warn(`match ${id}: ${(err as Error).message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  await mkdir(OUT_DIR, { recursive: true });
  const n = store.n;
  const buf = Buffer.concat([
    Buffer.from(store.x.buffer, 0, n * 2),
    Buffer.from(store.y.buffer, 0, n * 2),
    Buffer.from(store.z.buffer, 0, n * 4),
    Buffer.from(store.k.buffer, 0, n),
  ]);
  await writeFile(path.join(OUT_DIR, `terrain-${MAP}.bin`), buf);
  const meta = {
    map: MAP,
    shard: SHARD,
    worldSize: world,
    matches: used,
    samples: n,
    droppedAir: airTotal,
    failures,
    failureReasons: Object.fromEntries([...reasons].sort((a, b) => b[1] - a[1]).slice(0, 8)),
    sampled: ids.length,
    layout: 'Uint16 x[n], Uint16 y[n] (0..65535 over worldSize), Int32 z[n] cm, Uint8 kind[n]',
    generatedAt: new Date().toISOString(),
  };
  await writeFile(path.join(OUT_DIR, `terrain-${MAP}.json`), `${JSON.stringify(meta, null, 2)}\n`);
  console.log(JSON.stringify(meta));
}

main().catch((err: unknown) => {
  console.error((err as Error).message);
  process.exit(1);
});
