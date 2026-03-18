'use client';

import { useState, useEffect } from 'react';
import { PORTALS, portalUrl, type PortalDef } from '../lib/atlasConfig';

export interface PortalStatus extends PortalDef {
  status: 'online' | 'offline' | 'unknown';
  url: string;
}

export function useAtlas(): { portals: PortalStatus[]; isLoading: boolean } {
  const [portals, setPortals] = useState<PortalStatus[]>(
    PORTALS.map((p) => ({ ...p, status: 'unknown' as const, url: '' })),
  );
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function checkAll() {
      const results = await Promise.all(
        PORTALS.map(async (p) => {
          const url = portalUrl(p);
          let status: 'online' | 'offline' = 'offline';
          try {
            await fetch(url, { mode: 'no-cors', signal: AbortSignal.timeout(3000) });
            status = 'online';
          } catch { status = 'offline'; }
          return { ...p, status, url };
        }),
      );
      setPortals(results);
      setIsLoading(false);
    }
    checkAll();
    const id = setInterval(checkAll, 60000);
    return () => clearInterval(id);
  }, []);

  return { portals, isLoading };
}
