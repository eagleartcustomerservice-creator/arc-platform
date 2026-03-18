'use client';

import { useRef, useEffect } from 'react';
import { PORTAL_NODES } from '../lib/tesseract/topologyConfig';

export type PortalHealthStatus = 'online' | 'offline' | 'unknown';
export interface PortalHealthMap { [portalId: string]: PortalHealthStatus; }

function portalUrl(port: number): string {
  if (typeof window === 'undefined') return `http://localhost:${port}`;
  const { protocol, hostname } = window.location;
  return `${protocol}//${hostname}:${port}`;
}

export function usePortalHealth(): React.MutableRefObject<PortalHealthMap> {
  const ref = useRef<PortalHealthMap>({});

  useEffect(() => {
    let cancelled = false;
    async function checkAll() {
      const results: PortalHealthMap = {};
      await Promise.all(
        PORTAL_NODES.map(async (p) => {
          try {
            await fetch(portalUrl(p.port), { mode: 'no-cors', signal: AbortSignal.timeout(4000) });
            results[p.id] = 'online';
          } catch { results[p.id] = 'offline'; }
        }),
      );
      if (!cancelled) ref.current = results;
    }
    // First check after a short delay (let servers finish startup)
    const initial = setTimeout(checkAll, 2_000);
    // Then re-check every 30s (was 60s — faster feedback on portal status changes)
    const id = setInterval(checkAll, 30_000);
    return () => { cancelled = true; clearTimeout(initial); clearInterval(id); };
  }, []);

  return ref;
}
