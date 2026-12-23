'use client';

import { Mountain } from 'lucide-react';
import { Hint } from '@/components/ui/hint';
import { cn } from '@/lib/utils';

const hudButton =
  'flex size-8 items-center justify-center rounded-control text-text transition-colors duration-150 ease-hud hover:bg-surface-2';
const pressedButton =
  'bg-[linear-gradient(180deg,var(--accent-hi),var(--accent))] text-accent-fg shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] hover:brightness-105';

/** Map HUD: switch the board between the flat map and the 3D terrain view (FEATURES F26). */
export function TerrainControl({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Hint
      label="3D view"
      description={on ? 'Back to the flat map' : "See the map's hills and valleys in 3D"}
      side="top"
    >
      <button
        type="button"
        aria-label="3D view"
        aria-pressed={on}
        data-testid="terrain-toggle"
        onClick={() => {
          onChange(!on);
        }}
        className={cn(hudButton, on && pressedButton)}
      >
        <Mountain className="size-[18px]" />
      </button>
    </Hint>
  );
}
