'use client';

import {
  gridRef,
  PUBG_METRES_PER_UNIT,
  terrainHeightAt,
  type TerrainMeta,
} from '@rotationlab/shared';
import { RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BoardMapInfo } from '@/lib/boardMap';
import { withPlayerLabels } from '@/lib/linkedPlayers';
import { prefersReducedMotion } from '@/lib/motion';
import {
  BOOST_MAX,
  BOOST_MIN,
  readBoost,
  useTerrain,
  writeBoost,
  type TerrainData,
} from '@/lib/terrain';
import {
  applyHeights,
  averageTerrain,
  buildGrid,
  marchRay,
  meshSize,
  objectNormals,
  sceneToWorld,
  textureCssWidth,
  type Grid,
} from '@/lib/terrainView';
import { cn } from '@/lib/utils';
import { useBoardStore } from '@/stores/boardStore';
import { usePlayersStore } from '@/stores/playersStore';
import { useSelectionStore } from '@/stores/selectionStore';
import { renderBoardCanvas } from './exportRender';

/** a redraw of the drawings layer waits this long after the last change to the board */
const OVERLAY_DEBOUNCE_MS = 400;
/** the drawings layer's CSS width (×2 px): lines and labels read well from above at this size */
const OVERLAY_CSS = 1024;

type ViewState = 'loading' | 'ready' | 'none' | 'no-webgl';

/** the handle the React side uses to drive the scene */
interface SceneApi {
  setBoost: (b: number) => void;
  /** the map art (drawn once per map / labels choice) */
  setBase: (canvas: HTMLCanvasElement) => void;
  /** grid + drawings on a clear canvas, blended over the art on the GPU */
  setOverlay: (canvas: HTMLCanvasElement) => void;
  reset: () => void;
  probe: (clientX: number, clientY: number) => { label: string; metres: number } | null;
  maxTextureSize: number;
  dispose: () => void;
}

/** any CSS colour (tokens may be oklch) → a Three colour, via a 1×1 canvas */
function cssColor(css: string, fallback: string): THREE.Color {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ctx = c.getContext('2d');
    if (!ctx) return new THREE.Color(fallback);
    ctx.fillStyle = fallback;
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
    return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
  } catch {
    return new THREE.Color(fallback);
  }
}

/** the average colour along an image's top edge: the open sea beyond the map square */
function edgeColor(img: HTMLImageElement | HTMLCanvasElement): THREE.Color | null {
  try {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 4;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, img.width, Math.max(1, img.height / 64), 0, 0, 64, 4);
    const d = ctx.getImageData(0, 0, 64, 4).data;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i] ?? 0;
      g += d[i + 1] ?? 0;
      b += d[i + 2] ?? 0;
    }
    const n = d.length / 4;
    return new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
  } catch {
    return null; // a tainted image (no CORS): keep the default sea
  }
}

function createScene(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  meta: TerrainMeta,
  heights: Float32Array,
  small: boolean,
  boost: number,
): SceneApi | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !small,
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }
  // fill rate is what costs on high-density screens: draw a little below their full density
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // a coarse mesh (512² on computers, 256² on phones) carries the shape; the full-detail
  // heights live on as a normal map, so hills and ridges stay sharp in the light
  const n = meshSize(meta.n, small);
  const h = averageTerrain(heights, meta.n, meta.n / n);
  const grid: Grid = { n, sideM: meta.worldSize * PUBG_METRES_PER_UNIT };
  const side = grid.sideM;
  const nn = small ? Math.min(meta.n, 512) : meta.n;
  const normals = new THREE.DataTexture(
    objectNormals(averageTerrain(heights, meta.n, meta.n / nn), nn, side / nn),
    nn,
    nn,
  );
  normals.generateMipmaps = true;
  normals.minFilter = THREE.LinearMipmapLinearFilter;
  normals.magFilter = THREE.LinearFilter;
  normals.needsUpdate = true;

  const bg = cssColor(getComputedStyle(host).backgroundColor, '#0b0f14');
  const scene = new THREE.Scene();
  scene.background = bg;
  const fog = new THREE.Fog(bg, side, side * 2.2);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(45, 1, 10, side * 6);

  // heights at true scale: the boost is a y-scale of the mesh, so the slider rewrites nothing
  const { positions, uvs, index } = buildGrid(grid);
  applyHeights(positions, h, 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  // 1×1 stand-ins keep the shader's map path compiled from the start (no recompile later)
  const blank = new THREE.DataTexture(new Uint8Array([85, 96, 90, 255]), 1, 1);
  blank.needsUpdate = true;
  const clear = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  clear.needsUpdate = true;
  const overlayUniform: { value: THREE.Texture } = { value: clear };
  const mat = new THREE.MeshStandardMaterial({
    map: blank,
    normalMap: normals,
    normalMapType: THREE.ObjectSpaceNormalMap,
    roughness: 1,
    metalness: 0,
  });
  // the drawings layer, mixed over the art by its own alpha
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.overlayMap = overlayUniform;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_pars_fragment>',
        '#include <map_pars_fragment>\nuniform sampler2D overlayMap;',
      )
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\nvec4 rlOverlay = texture2D( overlayMap, vMapUv );\ndiffuseColor.rgb = mix( diffuseColor.rgb, rlOverlay.rgb, rlOverlay.a );',
      );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.y = boost;
  scene.add(mesh);

  const seaMat = new THREE.MeshStandardMaterial({ color: 0x0d2a33, roughness: 1, metalness: 0 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(side * 8, side * 8), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.5;
  scene.add(sea);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2418, 0.9));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.9);
  sun.position.set(-side * 0.5, side * 0.4, -side * 0.3);
  scene.add(sun);

  const controls = new OrbitControls(camera, canvas);
  const reduced = prefersReducedMotion();
  controls.enableDamping = !reduced;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 120;
  controls.maxDistance = side * 2.2;
  controls.screenSpacePanning = false;
  controls.listenToKeyEvents(canvas);

  // draw only when something moved: a still view costs nothing
  let raf = 0;
  const frame = () => {
    raf = 0;
    const moving = controls.update();
    renderer.render(scene, camera);
    if (moving) raf = requestAnimationFrame(frame);
  };
  const invalidate = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  controls.addEventListener('change', () => {
    // haze far away only: it follows the camera, so zoomed-out views stay clear
    const d = camera.position.distanceTo(controls.target);
    fog.near = d * 1.3;
    fog.far = d * 3;
    invalidate();
  });

  const resize = () => {
    const w = host.clientWidth;
    const hh = host.clientHeight;
    if (!w || !hh) return;
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh;
    camera.updateProjectionMatrix();
    invalidate();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const reset = () => {
    // tall, narrow screens: further back and more from above, so the whole island fits
    const portrait = camera.aspect < 0.8;
    const f = portrait ? Math.min(1.7, 0.78 / camera.aspect) : 1;
    if (portrait) camera.position.set(side * 0.11 * f, side * 0.78 * f, side * 0.53 * f);
    else camera.position.set(side * 0.32, side * 0.52, side * 0.76);
    controls.target.set(0, 0, side * 0.04);
    controls.update();
    invalidate();
  };
  reset();

  let boostNow = boost;
  const cell = meta.worldSize / meta.n;
  const groundAt = (x: number, z: number) => {
    const [wx, wy] = sceneToWorld(grid, x, z);
    return terrainHeightAt(heights, meta.n, meta.worldSize, wx, wy) * boostNow;
  };

  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const prep = (t: THREE.Texture) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    return t;
  };
  let base: THREE.Texture | null = null;
  let overlay: THREE.Texture | null = null;

  return {
    maxTextureSize: renderer.capabilities.maxTextureSize,
    setBoost(b) {
      boostNow = b;
      mesh.scale.y = b;
      invalidate();
    },
    setBase(c) {
      const seaColor = edgeColor(c);
      if (seaColor) seaMat.color.copy(seaColor);
      base?.dispose();
      base = prep(new THREE.CanvasTexture(c));
      mat.map = base;
      invalidate();
    },
    setOverlay(c) {
      overlay?.dispose();
      overlay = prep(new THREE.CanvasTexture(c));
      overlayUniform.value = overlay;
      invalidate();
    },
    reset,
    probe(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const hit = marchRay(ray.ray.origin, ray.ray.direction, groundAt, side * 6, cell / 100);
      if (!hit) return null;
      const pt = sceneToWorld(grid, hit.x, hit.z);
      const ref = gridRef(pt, meta.worldSize);
      if (!ref) return null;
      return {
        label: ref.label,
        metres: terrainHeightAt(heights, meta.n, meta.worldSize, pt[0], pt[1]),
      };
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      geo.dispose();
      mat.dispose();
      seaMat.dispose();
      sea.geometry.dispose();
      base?.dispose();
      overlay?.dispose();
      blank.dispose();
      clear.dispose();
      normals.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // hand the GPU memory back now, not at the next GC
    },
  };
}

/** the board's drawings and grid as of now, with hidden layers hidden */
function boardRequest(info: BoardMapInfo) {
  const { view } = useBoardStore.getState();
  const { hiddenLayers } = useSelectionStore.getState();
  return {
    info,
    elements: withPlayerLabels(view.elements, usePlayersStore.getState().byId, new WeakMap()),
    layers: view.layers.map((l) => (hiddenLayers[l.id] ? { ...l, visible: false } : l)),
    rect: { x0: 0, y0: 0, x1: info.worldSize, y1: info.worldSize },
    footer: '',
    gridLabels: false,
  };
}

/**
 * The ground in two layers. The map art is drawn once per map and labels choice, at full
 * sharpness. The grid and drawings are a light, clear layer redrawn shortly after the board
 * changes — no tiles reloaded, a quarter of the pixels re-sent to the GPU.
 */
function useGroundTexture(
  api: SceneApi | null,
  info: BoardMapInfo,
  variant: 'labels' | 'clean',
  grid: boolean,
  small: boolean,
) {
  useEffect(() => {
    if (!api) return;
    let alive = true;
    const css = textureCssWidth(api.maxTextureSize, small);
    renderBoardCanvas({
      ...boardRequest(info),
      variant,
      grid: false,
      cssWidth: css,
      cssHeight: css,
      part: 'base',
    })
      .then((c) => {
        if (alive) api.setBase(c);
      })
      .catch(() => {
        // tiles without CORS: the terrain still shows, with the drawings layer on top
      });
    return () => {
      alive = false;
    };
  }, [api, info, variant, small]);

  useEffect(() => {
    if (!api) return;
    let alive = true;
    let timer = 0;
    let busy = false;
    let again = false;
    const draw = () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      renderBoardCanvas({
        ...boardRequest(info),
        variant,
        grid,
        cssWidth: OVERLAY_CSS,
        cssHeight: OVERLAY_CSS,
        part: 'overlay',
      })
        .then((c) => {
          if (alive) api.setOverlay(c);
        })
        .catch(() => {
          // keep the last drawings layer
        })
        .finally(() => {
          busy = false;
          if (alive && again) {
            again = false;
            schedule();
          }
        });
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, OVERLAY_DEBOUNCE_MS);
    };
    draw();
    const offBoard = useBoardStore.subscribe((s, prev) => {
      if (s.view.elements !== prev.view.elements || s.view.layers !== prev.view.layers) schedule();
    });
    const offSel = useSelectionStore.subscribe((s, prev) => {
      if (s.hiddenLayers !== prev.hiddenLayers) schedule();
    });
    const offPlayers = usePlayersStore.subscribe((s, prev) => {
      if (s.byId !== prev.byId) schedule();
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      offBoard();
      offSel();
      offPlayers();
    };
  }, [api, info, variant, grid]);
}

/**
 * The 3D view of a PUBG board (FEATURES F26): real terrain from match data, the board itself
 * (map art, grid, every drawing) laid over it like a sheet. View only: drawing stays in 2D.
 * Load with next/dynamic (Three.js is only fetched when someone opens 3D).
 */
export default function Terrain3D({
  info,
  variant,
  grid,
  onExit,
}: {
  info: BoardMapInfo;
  variant: 'labels' | 'clean';
  grid: boolean;
  onExit: () => void;
}) {
  const mapId = info.kind === 'pubg' ? info.mapId : 'erangel';
  const terrain: TerrainData = useTerrain(mapId, info.kind === 'pubg');
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [api, setApi] = useState<SceneApi | null>(null);
  const [failed, setFailed] = useState(false);
  const [boost, setBoost] = useState(readBoost);
  const [probe, setProbe] = useState<{ label: string; metres: number } | null>(null);
  const [small] = useState(
    () =>
      typeof window !== 'undefined' && Math.min(window.screen.width, window.screen.height) < 700,
  );
  // the scene is built with the boost of the moment, then follows it through setBoost
  const boostRef = useRef(boost);
  useEffect(() => {
    boostRef.current = boost;
  }, [boost]);

  const meta = terrain.status === 'ready' ? terrain.meta : null;
  const heights = terrain.status === 'ready' ? terrain.heights : null;
  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!meta || !heights || !canvas || !host) return;
    const s = createScene(canvas, host, meta, heights, small, boostRef.current);
    if (!s) {
      setFailed(true);
      return;
    }
    setApi(s);
    return () => {
      setApi(null);
      s.dispose();
    };
  }, [meta, heights, small]);

  useEffect(() => {
    api?.setBoost(boost);
  }, [api, boost]);

  useGroundTexture(api, info, variant, grid, small);

  // Escape goes back to the 2D map (never while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // an open dialog or menu takes Escape first, and so does text being typed; sliders and
      // buttons (the height boost, the toolbar) don't
      if (t?.closest('textarea, [contenteditable="true"], [role="dialog"], [role="menu"]')) return;
      if (
        t instanceof HTMLInputElement &&
        !['range', 'checkbox', 'radio', 'button'].includes(t.type)
      )
        return;
      onExit();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [onExit]);

  const state: ViewState = failed
    ? 'no-webgl'
    : terrain.status === 'none'
      ? 'none'
      : api
        ? 'ready'
        : 'loading';

  const down = useRef<[number, number] | null>(null);
  const panel = 'pointer-events-auto glass rounded-panel';
  return (
    <div
      ref={hostRef}
      data-testid="terrain-3d"
      data-state={state}
      className="absolute inset-0 z-[15] bg-bg"
    >
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="img"
        aria-label={`${info.name} in 3D. Drag to turn, scroll or pinch to zoom, arrow keys to move, tap the ground to read its height. Escape goes back to the flat map.`}
        className="block h-full w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
        onPointerDown={(e) => {
          down.current = [e.clientX, e.clientY];
        }}
        onPointerUp={(e) => {
          const d = down.current;
          down.current = null;
          if (!api || !d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6) return;
          setProbe(api.probe(e.clientX, e.clientY));
        }}
      />
      {state !== 'ready' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center text-sm text-text-muted">
          {state === 'loading' && <p>Loading 3D terrain…</p>}
          {state === 'none' && <p>No 3D terrain for {info.name} yet.</p>}
          {state === 'no-webgl' && (
            <p>3D needs WebGL, which this browser or device has turned off.</p>
          )}
        </div>
      )}
      <div className="pointer-events-none absolute right-[var(--chrome-right,0px)] bottom-[var(--chrome-bottom,0px)] left-[var(--chrome-left,0px)] z-[25] flex flex-wrap items-end gap-2 p-3 pr-28 sm:pr-3">
        <div className={cn(panel, 'flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5')}>
          <output
            data-testid="terrain-probe"
            aria-live="polite"
            className="font-mono text-xs font-medium whitespace-nowrap text-text"
          >
            {probe
              ? `${probe.label} · ${Math.round(probe.metres)} m up`
              : 'Tap the ground for its height'}
          </output>
          <label className="flex items-center gap-2 text-xs text-text-muted">
            Height boost
            <input
              type="range"
              data-testid="terrain-boost"
              min={BOOST_MIN}
              max={BOOST_MAX}
              step={0.25}
              value={boost}
              disabled={state !== 'ready'}
              onChange={(e) => {
                const b = Number(e.target.value);
                setBoost(b);
                writeBoost(b);
              }}
              className="w-24 accent-[var(--accent)]"
            />
            <span className="w-8 font-mono text-text tabular-nums">{boost}×</span>
          </label>
          <button
            type="button"
            aria-label="Reset 3D view"
            onClick={() => api?.reset()}
            disabled={state !== 'ready'}
            className="flex size-8 items-center justify-center rounded-control text-text hover:bg-surface-2 disabled:opacity-40"
          >
            <RotateCcw className="size-4" />
          </button>
        </div>
        {meta && (
          <p className="pointer-events-auto glass rounded-panel px-3 py-1.5 text-[11px] text-text-muted">
            Heights from {meta.matches.toLocaleString('en-IN')} PUBG PC matches
          </p>
        )}
      </div>
    </div>
  );
}
