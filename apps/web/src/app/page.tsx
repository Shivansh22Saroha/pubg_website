import { PRODUCT_NAME } from '@rotationlab/shared';
import type { Metadata } from 'next';
import { DiveLanding } from '@/components/site/dive/DiveLanding';
import { SiteFooter, SiteHeader } from '@/components/site/SiteChrome';

export const metadata: Metadata = {
  title: { absolute: `${PRODUCT_NAME} — plan your rotations together` },
};

/**
 * Landing (UI_UX_SPEC §3.1). Since 2026-11-28 a scroll story: the hero dives from the battlefield
 * art into the Erangel map and draws a plan on it (DiveLanding). Static images only, no map code.
 */
export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-black">
      <SiteHeader overlay />
      <main className="flex-1">
        <DiveLanding />
      </main>
      <SiteFooter />
    </div>
  );
}
