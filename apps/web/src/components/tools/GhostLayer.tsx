'use client';

import L from 'leaflet';
import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import { safeColor } from '@/components/map/markerDom';
import { toLatLng } from '@/lib/coords';
import { usePresenceStore, type Ghost } from '@/stores/presenceStore';
import { DRAFT_PANE } from './DraftLayer';

/** Other users' in-progress drawings: 50 % opacity in their presence colour; expire after 3 s. */
export function GhostLayer() {
  const map = useMap();

  useEffect(() => {
    if (!map.getPane(DRAFT_PANE)) map.createPane(DRAFT_PANE).style.zIndex = '450';
    const renderer = L.svg({ pane: DRAFT_PANE });
    const lines = new Map<string, L.Polyline>();
    /** the ghost each line last drew, so unchanged ghosts are not re-projected */
    const drawn = new Map<string, Ghost>();

    const render = () => {
      const { ghosts, users } = usePresenceStore.getState();
      for (const [id, line] of lines) {
        if (!(id in ghosts)) {
          line.remove();
          lines.delete(id);
          drawn.delete(id);
        }
      }
      for (const g of Object.values(ghosts)) {
        if (drawn.get(g.userId) === g) continue;
        drawn.set(g.userId, g);
        const latlngs = g.points.map(toLatLng);
        const existing = lines.get(g.userId);
        if (existing) {
          existing.setLatLngs(latlngs);
          continue;
        }
        lines.set(
          g.userId,
          L.polyline(latlngs, {
            renderer,
            pane: DRAFT_PANE,
            color: safeColor(users[g.userId]?.color, '#38BDF8'),
            weight: g.style.width,
            opacity: 0.5,
            dashArray: g.style.dashed ? `${g.style.width * 2} ${g.style.width * 2}` : undefined,
            interactive: false,
            className: 'rl-ghost',
          }).addTo(map),
        );
      }
    };

    render();
    // cursor moves are the busiest presence updates and never change a ghost: skip them
    const off = usePresenceStore.subscribe((s, prev) => {
      if (s.ghosts !== prev.ghosts) render();
    });
    const prune = setInterval(() => {
      usePresenceStore.getState().pruneGhosts();
    }, 500);
    return () => {
      off();
      clearInterval(prune);
      for (const line of lines.values()) line.remove();
      renderer.remove();
    };
  }, [map]);

  return null;
}
