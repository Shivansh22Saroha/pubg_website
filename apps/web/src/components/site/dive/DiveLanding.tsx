'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { CreateRoomCta } from '../NavAuth';
import '@/vendor/scrollcraft/scrollcraft.css';
import './dive.css';

/**
 * The landing page as a scroll story (UI_UX_SPEC §3.1, 2026-11-28). Four acts driven by the
 * vendored scroll-craft engine (MIT): a pinned hero that dives from the battlefield art into the
 * real Erangel map and draws a plan on it, a sideways feature rail, the three-step start, and a
 * held close. The page is real markup; the engine only reads `data-sc-*` attributes, and the
 * dive below only writes `transform` / `opacity` / SVG attributes. Static content only: nothing
 * here renders user input.
 */

const FEATURES = [
  {
    title: 'Live drawing',
    body: 'Arrows, zones and enemy markers appear for the whole squad as you draw, with cursors, undo and layers.',
    image: '/landing/live-drawing.webp',
    alt: 'A board on Erangel with a drop marker, a rotation arrow, a zone circle and enemy squad markers',
  },
  {
    title: 'Map pings',
    body: 'Drop a ping into the chat; a click flies everyone to the exact spot on the right board.',
    image: '/landing/map-pings.webp',
    alt: 'The room chat with a map ping chip next to the board it points at',
  },
  {
    title: 'Three maps',
    body: 'Erangel, Miramar and Rondo, zoomable, with a labelled grid, a measure tool and travel-time estimates.',
    image: '/landing/maps.webp',
    alt: 'Miramar with the grid and a measured route showing distance and travel time',
  },
] as const;

const LEGEND = [
  { label: 'Drop', sw: 'dv-sw--drop' },
  { label: 'Rotation', sw: 'dv-sw--rot' },
  { label: 'Zone', sw: 'dv-sw--zone' },
  { label: 'Enemy squad', sw: 'dv-sw--enemy' },
] as const;

const STEPS = [
  ['Open a room.', 'Pick Erangel, Miramar or Rondo and name the board.'],
  ['Send the invite link.', 'Your squad joins from any phone or laptop.'],
  ['Draw the rotation.', 'Everyone sees the drop, the route and the calls as they happen.'],
] as const;

const ROUTE = 'M1056 820 C 1000 700, 930 560, 975 450 S 1180 330, 1330 318';
const CURSOR = 'M0 0 L0 30 L8 22 L14 36 L20 33 L14 20 L25 20 Z';
const COLS = 'ABCDEFGH';

interface ScrollCraftApi {
  destroy?: () => void;
}
declare global {
  interface Window {
    ScrollCraft?: { mount: (root: Element) => ScrollCraftApi };
  }
}

export function DiveLanding() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let engine: ScrollCraftApi | undefined;
    let raf = 0;
    const stopDive = startDive(root, (id) => (raf = id));

    // The engine is a classic script that sets window.ScrollCraft when it runs. A synchronous
    // require keeps it in this chunk (a dynamic import() would add a chunk script without the
    // CSP nonce) and only runs it in the browser.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('@/vendor/scrollcraft/scrollcraft.js');
    if (window.ScrollCraft) engine = window.ScrollCraft.mount(root);
    return () => {
      cancelAnimationFrame(raf);
      stopDive();
      engine?.destroy?.();
    };
  }, []);

  return (
    <div ref={rootRef} className="sc-root dv">
      <span data-sc-progress aria-hidden />

      {/* 1 · hero hold, then the dive: one pinned world */}
      <section className="dv-dive" data-sc-act="pin" data-sc-span="5.4" aria-labelledby="hero">
        <div data-sc-stage>
          <div className="dv-cam">
            <div className="dv-world" data-dive="world">
              <picture>
                <source media="(max-width: 699px)" srcSet="/landing/world-sm.webp" />
                <img
                  className="dv-base"
                  src="/landing/world.webp"
                  alt=""
                  width={2752}
                  height={1424}
                  fetchPriority="high"
                />
              </picture>
              <picture>
                <source media="(max-width: 699px)" srcSet="/landing/sky-sm.webp" />
                <img
                  className="dv-sky"
                  data-dive="sky"
                  src="/landing/sky.webp"
                  alt=""
                  width={2752}
                  height={470}
                />
              </picture>
              <picture>
                <source media="(max-width: 699px)" srcSet="/landing/strip-sm.webp" />
                <img
                  className="dv-strip"
                  data-dive="strip"
                  src="/landing/strip.webp"
                  alt=""
                  width={2752}
                  height={424}
                />
              </picture>
              <div className="dv-haze" />
              <div className="dv-fade dv-fade--top" />
              <div className="dv-fade dv-fade--bot" />

              {/* the lockup covers the card baked into the art, so it moves with the world */}
              <div className="dv-lockup">
                <h1 id="hero">
                  <span>Plan your </span>
                  <span>rotations </span>
                  <span>together.</span>
                </h1>
                <p>
                  One shared, live tactical map for your squad: drops, rotations and enemy calls on
                  Erangel, Miramar and Rondo.
                </p>
                <div className="dv-ctas">
                  <CreateRoomCta className="dv-btn" />
                  <Link
                    href="/explore"
                    className={buttonVariants({ variant: 'outline', className: 'dv-btn' })}
                  >
                    Explore maps
                  </Link>
                </div>
                <ul className="dv-legend" aria-label="What the map shows">
                  {LEGEND.map((l) => (
                    <li key={l.label}>
                      <span aria-hidden className={`dv-sw ${l.sw}`} />
                      {l.label}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="dv-plane" data-dive="plane" aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element -- 3D plane texture */}
              <img
                src="/landing/hero-erangel.webp"
                alt=""
                width={1920}
                height={1080}
                fetchPriority="low"
              />
              <svg viewBox="0 0 1920 1080">
                <g className="dv-grid">
                  {Array.from({ length: 7 }, (_, i) => (
                    <line key={`c${i}`} x1={(i + 1) * 240} y1={0} x2={(i + 1) * 240} y2={1080} />
                  ))}
                  {Array.from({ length: 4 }, (_, j) => (
                    <line key={`r${j}`} x1={0} y1={(j + 1) * 216} x2={1920} y2={(j + 1) * 216} />
                  ))}
                  {COLS.split('').map((c, i) => (
                    <text key={c} x={i * 240 + 14} y={32}>
                      {c}
                    </text>
                  ))}
                </g>
                <path className="dv-route-glow" data-dive="glow" d={ROUTE} />
                <path className="dv-route" data-dive="route" d={ROUTE} />
                <path data-dive="head" d="M0 -26 L24 0 L0 26 Z" fill="#f5b942" />
                <g data-dive="zone">
                  <circle className="dv-zone" cx={1450} cy={300} r={150} />
                </g>
                <g data-dive="drop">
                  <circle r={34} fill="rgba(245,185,66,.25)" />
                  <circle r={16} fill="#f5b942" stroke="rgba(0,0,0,.85)" strokeWidth={6} />
                </g>
                {(['e1', 'e2'] as const).map((id) => (
                  <g key={id} data-dive={id}>
                    <rect
                      x={-13}
                      y={-13}
                      width={26}
                      height={26}
                      rx={3}
                      transform="rotate(45)"
                      fill="#ff5252"
                      stroke="rgba(0,0,0,.85)"
                      strokeWidth={5}
                    />
                  </g>
                ))}
                {(
                  [
                    ['c1', 'GHOST', 104],
                    ['c2', 'SABER', 98],
                  ] as const
                ).map(([id, name, w]) => (
                  <g key={id} data-dive={id}>
                    <path d={CURSOR} fill="#fff" stroke="#000" strokeWidth={2} />
                    <rect className="dv-tagbox" x={18} y={-34} width={w} height={36} rx={9} />
                    <text className="dv-tagtext" x={32} y={-9}>
                      {name}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
            <div className="dv-vignette" data-dive="vig" />
          </div>

          <div className="dv-copy" data-sc-cue="0.72 1 0.06 0.08">
            <h2>Everything your squad says on comms, on one map.</h2>
            <p>Drop, rotation, zone and enemy calls, drawn live for the whole squad.</p>
          </div>
        </div>
      </section>

      {/* 2 · the features: a sideways rail */}
      <section className="dv-feat" data-sc-act="pan" data-sc-span="4.2" aria-labelledby="features">
        {/* with reduced motion the engine makes this stage a sideways scroller: keep it reachable */}
        <div data-sc-stage tabIndex={0} role="region" aria-label="Features">
          <div className="dv-rail-wrap">
            <div className="dv-rail" data-sc-pan="0.04">
              <div className="dv-rail__lead">
                <h2 id="features">One room. Every call.</h2>
                <p>
                  Open a room for your squad and plan the match on the same map, at the same time.
                </p>
              </div>
              {FEATURES.map((f) => (
                <article key={f.title} className="dv-card">
                  <figure data-sc-tilt="5">
                    {/* eslint-disable-next-line @next/next/no-img-element -- pre-optimised WebP */}
                    <img src={f.image} alt={f.alt} width={960} height={600} loading="lazy" />
                  </figure>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </article>
              ))}
              <div className="dv-rail__note">
                <p>
                  Free to use. <em>Your squad is one link away.</em>
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 · how it starts: an ordinary section, a wipe for the picture */}
      <section className="sc-section dv-start" data-sc-act="flow" aria-labelledby="start">
        <div className="sc-wrap">
          <div className="sc-stack" data-sc-in data-sc-stagger="70">
            <h2 id="start">Ready before the plane takes off.</h2>
            <ol className="dv-steps">
              {STEPS.map(([b, s]) => (
                <li key={b}>
                  <b>{b}</b>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </div>
          <figure data-sc-reveal="left" data-sc-reveal-at="0.1 0.55">
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-optimised WebP */}
            <img
              src="/landing/bridge.webp"
              alt="A river bridge on a battle-royale island at dusk"
              width={992}
              height={730}
              loading="lazy"
            />
          </figure>
        </div>
      </section>

      {/* 4 · the close: holds */}
      <section className="dv-close" data-sc-act="pin" data-sc-span="1.3" aria-labelledby="cta">
        <div data-sc-stage>
          <div className="dv-close__bg" aria-hidden />
          <div className="dv-close__inner">
            <h2 id="cta" data-sc-cue="0.04">
              Next scrim, plan it here.
            </h2>
            <p data-sc-cue="0.08">
              Open a room, send the invite link to your squad and start drawing.
            </p>
            <div data-sc-cue="0.08" data-sc-rise="0">
              <span data-sc-magnet="0.26" className="dv-magnet">
                <CreateRoomCta label="Open a room" className="dv-close-btn" />
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * The dive (the page's signature move). Reads the hero act's `--sc-p` (published by the engine)
 * and moves a camera: push toward the bridge, pitch down, hand over to the real Erangel map as a
 * tilted plane that flattens, then draw the plan. Returns a cleanup.
 */
function startDive(root: HTMLElement, setRaf: (id: number) => void): () => void {
  const q = (k: string) => root.querySelector(`[data-dive="${k}"]`);
  const act = root.querySelector<HTMLElement>('.dv-dive');
  const world = q('world') as HTMLElement | null;
  const sky = q('sky') as HTMLElement | null;
  const strip = q('strip') as HTMLElement | null;
  const plane = q('plane') as HTMLElement | null;
  const vig = q('vig') as HTMLElement | null;
  const route = q('route') as SVGPathElement | null;
  const glow = q('glow') as SVGPathElement | null;
  const head = q('head') as SVGPathElement | null;
  const zone = q('zone') as SVGGElement | null;
  const drop = q('drop') as SVGGElement | null;
  const e1 = q('e1') as SVGGElement | null;
  const e2 = q('e2') as SVGGElement | null;
  const c1 = q('c1') as SVGGElement | null;
  const c2 = q('c2') as SVGGElement | null;
  if (!act || !world || !sky || !strip || !plane || !vig || !route || !glow || !head)
    return () => {};
  if (!zone || !drop || !e1 || !e2 || !c1 || !c2) return () => {};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const L = route.getTotalLength();
  route.style.strokeDasharray = glow.style.strokeDasharray = `${L} ${L}`;

  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
  const ease = (t: number) => t * t * (3 - 2 * t);
  const easeOut = (t: number) => 1 - (1 - t) ** 3;
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  let vw = 0;
  let vh = 0;
  let fit = { s: 1, ox: 0, oy: 0, ps: 1, px: 0, py: 0 };
  const layout = () => {
    vw = innerWidth;
    vh = innerHeight;
    const phone = vw < 700;
    // wide screens: the world covers the screen; phones: scaled so the lockup fits the width
    const s = phone ? (vw - 24) / 760 : Math.max(vw / 2752, vh / 1424);
    const ox = phone ? vw / 2 - 1378 * s : (vw - 2752 * s) / 2;
    const oy = phone ? vh * 0.47 - 686 * s : (vh - 1424 * s) / 2;
    const ps = Math.max(vw / 1920, vh / 1080) * (phone ? 1 : 1.06);
    const fx = phone ? 1190 : 1130;
    fit = { s, ox, oy, ps, px: (960 - fx) * ps, py: (540 - 560) * ps };
  };

  const pop = (el: SVGGElement, v: number, x: number, y: number) => {
    el.setAttribute('transform', `translate(${x} ${y}) scale(${(0.4 + 0.6 * v).toFixed(3)})`);
    el.style.opacity = String(v);
  };

  let last = -1;
  const frame = () => {
    setRaf(requestAnimationFrame(frame));
    const p = parseFloat(act.style.getPropertyValue('--sc-p')) || 0;
    if (last >= 0 && Math.abs(p - last) < 0.0004) return;
    last = p;
    const f = fit;
    const push = ease(seg(p, 0.16, 0.5));
    const pitch = ease(seg(p, 0.36, 0.58));
    const flat = easeOut(seg(p, 0.42, 0.7));

    // world: push toward the bridge, pitch forward, fade
    const fx = 1840;
    const fy = 820;
    const sx = f.s * (reduce ? 1 : lerp(1, 2.3, push));
    const tx = reduce ? f.ox : lerp(f.ox, vw * 0.5 - fx * sx, push);
    const ty = reduce ? f.oy : lerp(f.oy, vh * 0.56 - fy * sx, push);
    const rx = reduce ? 0 : 24 * pitch;
    world.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${sx}) translate(${fx}px, ${fy}px) rotateX(${rx}deg) translate(${-fx}px, ${-fy}px)`;
    const wo = 1 - ease(seg(p, 0.44, 0.6));
    world.style.opacity = String(wo);
    // the lockup's links only take clicks while the world is on screen
    world.style.pointerEvents = wo > 0.5 ? '' : 'none';
    if (!reduce) {
      const hold = seg(p, 0, 0.5);
      sky.style.transform = `translate3d(0, ${hold * 70}px, 0)`;
      strip.style.transform = `translate3d(0, ${-hold * 60}px, 0)`;
    }

    // plane: tilted, large and dark at first, then flat and covering
    const pr = reduce ? 0 : lerp(62, 0, flat);
    const pz = reduce ? 1 : lerp(1.55, 1, flat);
    const pdy = reduce ? 0 : lerp(260, 0, flat);
    plane.style.transform = `translate3d(${f.px}px, ${f.py + pdy}px, 0) scale(${f.ps * pz}) rotateX(${pr}deg)`;
    plane.style.opacity = String(ease(seg(p, 0.4, 0.58)));
    vig.style.opacity = String(ease(seg(p, 0.45, 0.65)));

    // the plan draws itself
    const on = (t: number) => (reduce ? (p > 0.6 ? 1 : 0) : t);
    const d = on(ease(seg(p, 0.68, 0.88)));
    route.style.strokeDashoffset = glow.style.strokeDashoffset = String(L * (1 - d));
    const at = route.getPointAtLength(Math.max(1, L * d));
    const at2 = route.getPointAtLength(Math.max(0, L * d - 6));
    const ang = (Math.atan2(at.y - at2.y, at.x - at2.x) * 180) / Math.PI;
    head.setAttribute('transform', `translate(${at.x} ${at.y}) rotate(${ang})`);
    head.style.opacity = d > 0.02 ? '1' : '0';
    pop(drop, on(easeOut(seg(p, 0.64, 0.7))), 1056, 820);
    const zv = on(easeOut(seg(p, 0.8, 0.88)));
    zone.setAttribute(
      'transform',
      `translate(1450 300) scale(${(0.4 + 0.6 * zv).toFixed(3)}) translate(-1450 -300)`,
    );
    zone.style.opacity = String(zv);
    pop(e1, on(easeOut(seg(p, 0.84, 0.89))), 1262, 548);
    pop(e2, on(easeOut(seg(p, 0.86, 0.91))), 1308, 590);
    // teammates' cursors drift in while the plan is drawn
    const cm = reduce ? 1 : ease(seg(p, 0.66, 0.95));
    c1.setAttribute(
      'transform',
      `translate(${lerp(1500, at.x + 30, cm)} ${lerp(560, at.y + 30, cm)})`,
    );
    c1.style.opacity = String(ease(seg(p, 0.66, 0.74)));
    c2.setAttribute('transform', `translate(${lerp(1120, 1236, cm)} ${lerp(700, 610, cm)})`);
    c2.style.opacity = String(ease(seg(p, 0.7, 0.78)));
  };

  const onResize = () => {
    layout();
    last = -1;
  };
  layout();
  addEventListener('resize', onResize);
  setRaf(requestAnimationFrame(frame));
  return () => {
    removeEventListener('resize', onResize);
  };
}
