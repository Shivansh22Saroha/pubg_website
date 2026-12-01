'use client';

import { useEffect } from 'react';
import { prewarmApi } from '@/lib/api';

/**
 * Starts waking the free-tier API as soon as an auth page opens, so it is usually up by the
 * time the form is sent. If it is still booting then, the form's request waits behind the
 * global "Waking the server…" card.
 */
export function Prewarm() {
  useEffect(() => {
    void prewarmApi();
  }, []);
  return null;
}
