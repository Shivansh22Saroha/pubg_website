import Image from 'next/image';
import Link from 'next/link';
import { FeedbackButton } from '@/components/feedback/FeedbackButton';
import { buttonVariants } from '@/components/ui/button';
import { CreateRoomCta } from '../NavAuth';
import './landing.css';

/**
 * The landing page (UI_UX_SPEC §3.1, 2026-11-29): a still hero built from the battlefield art,
 * then ordinary sections down to the footer. No scroll-driven animation. Static content only.
 */

const LEGEND = [
  { label: 'Drop', sw: 'lp-sw--drop' },
  { label: 'Rotation', sw: 'lp-sw--rot' },
  { label: 'Zone', sw: 'lp-sw--zone' },
  { label: 'Enemy squad', sw: 'lp-sw--enemy' },
] as const;

const FEATURES = [
  {
    title: 'Live drawing',
    body: 'Arrows, zones and enemy markers appear for the whole squad as you draw, with cursors, undo and layers.',
    image: '/landing/live-drawing.webp',
    alt: 'A room on Erangel: a drop at Gatka, two rotation arrows into the zone at School, enemy squad markers and the minimap',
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
    alt: 'Miramar with the grid and two routes, Plan A and Plan B, each with its distance, travel time and heading',
  },
] as const;

const STEPS = [
  ['Open a room.', 'Pick Erangel, Miramar or Rondo and name the board.'],
  ['Send the invite link.', 'Your squad joins from any phone or laptop.'],
  ['Draw the rotation.', 'Everyone sees the drop, the route and the calls as they happen.'],
] as const;

export function Landing() {
  return (
    <div className="lp">
      {/* hero: the art covers the screen; the card sits exactly over the card painted into it */}
      <section className="lp-hero" aria-labelledby="hero">
        <div className="lp-world">
          <picture>
            <source media="(max-width: 699px)" srcSet="/landing/world-sm.webp" />
            <img
              className="lp-art"
              src="/landing/world.webp"
              alt=""
              width={2752}
              height={1424}
              fetchPriority="high"
            />
          </picture>
          <div className="lp-haze" aria-hidden />
          <div className="lp-card">
            <h1 id="hero">
              <span>Plan your </span>
              <span>rotations </span>
              <span>together.</span>
            </h1>
            <p>
              One shared, live tactical map for your squad: drops, rotations and enemy calls on
              Erangel, Miramar and Rondo.
            </p>
            <div className="lp-ctas">
              <CreateRoomCta className="lp-btn" />
              <Link
                href="/explore"
                className={buttonVariants({ variant: 'outline', className: 'lp-btn' })}
              >
                Explore maps
              </Link>
            </div>
            <ul className="lp-legend" aria-label="What the map shows">
              {LEGEND.map((l) => (
                <li key={l.label}>
                  <span aria-hidden className={`lp-sw ${l.sw}`} />
                  {l.label}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="lp-hero-fade" aria-hidden />
      </section>

      <section className="lp-section" aria-labelledby="features">
        <div className="lp-wrap">
          <div className="lp-head">
            <h2 id="features">One room. Every call.</h2>
            <p>Open a room for your squad and plan the match on the same map, at the same time.</p>
          </div>
          <div className="lp-cards">
            {FEATURES.map((f) => (
              <article key={f.title} className="lp-glass lp-feature">
                <Image
                  unoptimized
                  src={f.image}
                  alt={f.alt}
                  width={960}
                  height={600}
                  loading="lazy"
                />
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section" aria-labelledby="start">
        <div className="lp-wrap lp-start">
          <div>
            <h2 id="start">Ready before the plane takes off.</h2>
            <ol className="lp-steps">
              {STEPS.map(([b, s]) => (
                <li key={b}>
                  <b>{b}</b>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </div>
          <Image
            unoptimized
            className="lp-bridge"
            src="/landing/bridge.webp"
            alt="A river bridge on a battle-royale island at dusk"
            width={992}
            height={730}
            loading="lazy"
          />
        </div>
      </section>

      <section className="lp-section lp-close" aria-labelledby="cta">
        <div className="lp-wrap">
          <div className="lp-glass lp-close__panel">
            <h2 id="cta">Next scrim, plan it here.</h2>
            <p>Open a room, send the invite link to your squad and start drawing.</p>
            <CreateRoomCta label="Open a room" className="lp-close__btn" />
          </div>
        </div>
      </section>
      <FeedbackButton />
    </div>
  );
}
