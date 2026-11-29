import { PRODUCT_NAME } from '@rotationlab/shared';
import type { Metadata } from 'next';
import { Landing } from '@/components/site/landing/Landing';
import { SiteFooter, SiteHeader } from '@/components/site/SiteChrome';

export const metadata: Metadata = {
  title: { absolute: `${PRODUCT_NAME} — plan your rotations together` },
};

/**
 * Landing (UI_UX_SPEC §3.1): a still hero from the battlefield art, then ordinary sections down
 * to the footer. Static images only, no map code.
 */
export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-black">
      <SiteHeader overlay />
      <main className="flex-1">
        <Landing />
      </main>
      <SiteFooter />
    </div>
  );
}
