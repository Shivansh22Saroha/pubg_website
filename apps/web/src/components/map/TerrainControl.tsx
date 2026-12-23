'use client';

import { Map as MapIcon, Mountain } from 'lucide-react';
import { Hint } from '@/components/ui/hint';
import { cn } from '@/lib/utils';

/**
 * The 2D / 3D switch (FEATURES F26): its own labelled button above the map's zoom stack, so
 * it reads as a change of view rather than one more layer toggle. In 2D it offers "3D"; in 3D
 * it is lit and offers "2D".
 */
export function TerrainControl({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Hint
      label={on ? 'Back to the flat map' : '3D view'}
      description={on ? 'Esc also works' : "See the map's hills and valleys in 3D"}
      side="left"
    >
      <button
        type="button"
        aria-label="3D view"
        aria-pressed={on}
        data-testid="terrain-toggle"
        onClick={() => {
          onChange(!on);
        }}
        className={cn(
          'pointer-events-auto flex h-10 items-center gap-2 rounded-panel px-3.5 text-sm font-semibold tracking-wide transition-[filter,background-color] duration-150 ease-hud focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
          on
            ? 'bg-[linear-gradient(180deg,var(--accent-hi),var(--accent))] text-accent-fg shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_6px_18px_-6px_var(--accent)] hover:brightness-105'
            : 'glass border border-accent/45 text-text hover:bg-surface-2',
        )}
      >
        {on ? (
          <MapIcon className="size-[18px]" />
        ) : (
          <Mountain className="size-[18px] text-accent" />
        )}
        <span>{on ? '2D' : '3D'}</span>
      </button>
    </Hint>
  );
}
